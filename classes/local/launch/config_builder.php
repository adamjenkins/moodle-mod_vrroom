<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

namespace mod_vrroom\local\launch;

use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\attempt\event_store;
use mod_vrroom\local\attempt\hint_manager;
use mod_vrroom\local\grading\grader;
use mod_vrroom\local\graph\evaluator;
use mod_vrroom\local\graph\graph_validator;
use mod_vrroom\local\graph\shuffles;
use mod_vrroom\local\instance_manager;
use mod_vrroom\local\questions\mode;
use mod_vrroom\local\scene\activity_gates;
use mod_vrroom\local\xapi\iri;

/**
 * Builds the vrroom-launch/1 configuration a client run mode starts from.
 *
 * Every piece of teacher content leaves the server formatted: hotspot text as format_text()
 * HTML, names and titles through format_string() (tags stripped, entities decoded, because the
 * client escapes them in its templates), and file references with a pluginfile URL. Hint texts
 * never travel inside the graph: only the hints already requested in the attempt are sent, in
 * the separate `hints` key. Scenes are formatted by scene_formatter, which other plugins use too.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class config_builder {
    /** @var string Launch config schema. */
    public const SCHEMA = 'vrroom-launch/1';

    /** @var string xAPI state id of the resume position before it was kept per attempt; resume_stateid() gives the current one. */
    public const RESUME_STATEID = 'vrroom-resume';

    /**
     * How a person's own avatar looks, and its name as others see it.
     *
     * @param \stdClass $user The person.
     * @param \context_module $context The activity.
     * @return array ['appearance' => JSON, 'picture' => URL, 'assets' => JSON, 'name' => string]
     */
    private static function own_look(\stdClass $user, \context_module $context): array {
        $looks = \mod_vrroom\hook\avatar_appearance::looks([['peerid' => 'self', 'userid' => (int)$user->id]], $context);
        return ($looks['self'] ?? ['appearance' => '', 'picture' => '', 'assets' => ''])
            + ['name' => fullname($user, has_capability('moodle/site:viewfullnames', $context))];
    }

    /**
     * Build the launch config (§4.5).
     *
     * @param \cm_info $cm course module
     * @param \context_module $context module context
     * @param \stdClass $vrroom vrroom row
     * @param \stdClass|null $attempt attempt row, or null for a teacher preview
     * @param \stdClass $user the user launching
     * @param array|null $draft a teacher preview of unsaved edits: [scenes, graph] (editor_manager::draft()), else null
     * @return array
     */
    public static function build(
        \cm_info $cm,
        \context_module $context,
        \stdClass $vrroom,
        ?\stdClass $attempt,
        \stdClass $user,
        ?array $draft = null
    ): array {
        global $CFG;

        $preview = $attempt === null;
        $graphversion = $preview ? (int)$vrroom->graphversion : (int)$attempt->graphversion;
        // A draft is only ever previewed: an attempt runs on what is stored.
        $draft = $preview ? $draft : null;
        $graph = $draft !== null ? $draft[1] : instance_manager::get_graph((int)$vrroom->id, $graphversion);
        $evaluatoroptions = mode::evaluator_options($vrroom);
        // A preview has an order of its own each time it is opened.
        $seeds = $preview ? ['own' => shuffles::new_seed(), 'shared' => shuffles::new_seed()]
            : attempt_manager::seeds_option($attempt, $graph)['seeds'] ?? [];

        $scenes = [];
        $documents = $draft !== null ? $draft[0] : instance_manager::get_scenes((int)$vrroom->id);
        foreach ($documents as $scene) {
            $prepared = scene_formatter::prepare_scene($scene, $context);
            // Characters a brain runs here carry its launch config, never its persona or goal (DESIGN vrroomcharacter_ai).
            if (!empty($prepared['characters']) && is_array($prepared['characters'])) {
                $prepared['characters'] = \mod_vrroom\local\character\host::prepare_characters(
                    \mod_vrroom\local\scene\room_characters::of($scene),
                    $cm,
                    $attempt,
                    $prepared['characters']
                );
            }
            $scenes[] = $prepared;
        }
        if (!$preview) {
            \mod_vrroom\local\character\host::remember_launch($attempt, $scenes);
        }

        if ($preview) {
            $events = [];
            $hintoptions = [];
            $result = (new evaluator($graph, $evaluatoroptions + ['seeds' => $seeds]))->evaluate([]);
            $state = attempt_manager::build_state(0, 'preview', $graphversion, $result, 0, 0);
            $slotmap = [];
        } else {
            $events = event_store::get_events((int)$attempt->id);
            // Meters run down until now (time pressure applied), as the attempt's evaluation does.
            // A rule's condition may hang on the room clock or an activity: the hints are counted as the attempt is.
            $attemptoptions = attempt_manager::evaluator_options($attempt, $graph);
            $hintoptions = graph_validator::rule_conditions($graph) || graph_validator::starts_again($graph) || $seeds
                ? $attemptoptions : [];
            $result = (new evaluator($graph, $attemptoptions))->evaluate($events);
            $state = attempt_manager::build_state(
                (int)$attempt->id,
                (string)$attempt->state,
                $graphversion,
                $result,
                count($events),
                (int)($attempt->timedue ?? 0)
            ) + ['serverendings' => event_store::server_endings((int)$attempt->id)];
            $slotmap = json_decode((string)$attempt->slotmap, true) ?: [];
        }

        $questions = [];
        foreach ($graph['objectives'] ?? [] as $objective) {
            if (($objective['type'] ?? '') !== 'answer_question') {
                continue;
            }
            $slot = (int)$objective['slot'];
            $questions[] = [
                'slot' => $slot,
                'objectiveid' => (string)$objective['id'],
                'available' => !$preview && array_key_exists((string)$slot, $slotmap),
            ];
        }

        $allowed = \mod_vrroom\local\movement::allowed($vrroom);
        return [
            'schema' => self::SCHEMA,
            'preview' => $preview,
            'cmid' => (int)$cm->id,
            'contextid' => (int)$context->id,
            'courseid' => (int)$cm->course,
            'userid' => (int)$user->id,
            'attemptid' => $preview ? 0 : (int)$attempt->id,
            'attemptnumber' => $preview ? 0 : (int)$attempt->attempt,
            'activityiri' => iri::activity((int)$cm->id),
            'actor' => [
                'objectType' => 'Agent',
                'account' => ['homePage' => $CFG->wwwroot, 'name' => (string)$user->id],
            ],
            'extbase' => iri::EXT_BASE,
            'verbs' => iri::VERBS,
            'maxbatch' => self::get_maxbatch(),
            'startscene' => $scenes ? (string)$scenes[0]['id'] : '',
            'scenes' => $scenes,
            'graph' => hint_manager::strip_texts($graph),
            'hints' => (object)hint_manager::launch_hints($graph, $events, $context, $hintoptions),
            'state' => $state,
            'events' => $events,
            'questions' => $questions,
            'resume' => [
                'activityid' => \core_xapi\iri::generate((string)$context->id, 'activity'),
                // Per attempt: a new attempt starts at the start point, not where the last one ended.
                // A preview saves no position.
                'stateid' => $preview ? '' : self::resume_stateid((int)$attempt->id),
            ],
            'finishurl' => (new \moodle_url('/mod/vrroom/view.php', ['id' => $cm->id]))->out(false),
            'questionmode' => [
                'mode' => $evaluatoroptions['retry'] ? mode::RETRY : mode::ONCE,
                'retrypenalty' => $evaluatoroptions['retrypenalty'],
            ],
            // How fast the room's meters run down for this user (0..1): their override, else the activity's, as the
            // server's evaluation of the attempt applies it.
            'timepressure' => \mod_vrroom\local\attempt\overrides::effective_timepressure($vrroom, (int)$user->id) / 100.0,
            // What the orders of the graph's shuffles are worked out from (only in a graph with some).
            ...(empty($graph['shuffles']) ? [] : ['seeds' => $seeds]),
            // Whether this user can do group tasks (together) alone: their override, as the server's evaluation applies it.
            'groupalone' => \mod_vrroom\local\attempt\overrides::effective_groupalone($vrroom, (int)$user->id),
            // The time of day in rooms that have times of day (daylight): the start, the minutes of a day (0: still)
            // and the server time the day is counted from: the attempt's start, so a fresh attempt begins at the start
            // time of day and a resumed one carries on (0 in a preview: the viewer counts from the page's start). In a
            // live room the viewer takes the room's shared start instead, so everyone there sees the same time.
            'daylight' => [
                'start' => \mod_vrroom\local\daylight::clean_startmood($vrroom->startmood ?? null),
                'cycle' => \mod_vrroom\local\daylight::clean_daycycle($vrroom->daycycle ?? null),
                'since' => $preview ? 0 : (int)$attempt->timestart,
            ],
            // The weather (a weather or a season; '' clear): drawn only in a room that declares it (room_looks weathers).
            'weather' => \mod_vrroom\local\weather::clean_weather($vrroom->weather ?? null),
            'look' => scene_formatter::look($user),
            // The visitor's own avatar and the name on its plate, for "See yourself".
            'selflook' => self::own_look($user, $context),
            // The course activities this person has completed that the room's conditions wait on (this course only).
            'activitiesdone' => activity_gates::completed($cm, $documents, (int)$user->id, $graph),
            // A preview's panel names the activities its conditions wait on (keyed by id: a JSON object).
            ...($preview ? ['activitynames' => (object)activity_gates::names($cm, $documents, $graph)] : []),
            // How the lines of the script are read aloud (a character brain's reader()), or null: silent.
            'reader' => \mod_vrroom\local\character\host::reader($cm),
            // Slide decks on the rooms' screens, by screen slot name (deck_manager::describe()), and who may page
            // them in a live room.
            'decks' => self::decks($vrroom, $context),
            'presenters' => (int)($vrroom->presenters ?? 0),
            // Whether a speaker on a stage is heard by the whole room (live/stage).
            'stagevoice' => (int)!empty($vrroom->stagevoice ?? 1),
            // Whether people may dance for the others to see (live rooms; alone one always may).
            'livedance' => (int)!empty($vrroom->livedance ?? 1),
            'canpresent' => has_capability('mod/vrroom:present', $context, $user),
            // How visitors may move besides walking (movement::allowed(): the settings capped by the graph's limit).
            'movement' => [
                'run' => in_array('run', $allowed, true),
                'fly' => in_array('fly', $allowed, true),
                'noclip' => in_array('noclip', $allowed, true),
            ],
            // Before 0.2.6: whether visitors may fly (through walls), for a viewer still cached from then.
            'allowfly' => (int)in_array('noclip', $allowed, true),
            // Whether avatars react to pokes (VR avatar's poke): the setting "Avatars react to pokes".
            'allowpoke' => (int)!empty($vrroom->allowpoke ?? 1),
            // The person menu in a live room (0.2.6): whether this person may moderate (bring, gather, mute for everyone,
            // remove), whether teachers may mute one another, and whether one-to-one talks are allowed.
            'canmoderate' => has_capability('mod/vrroom:moderate', $context, $user),
            'teachermute' => (int)!empty($vrroom->teachermute ?? 0),
            'onetoone' => (int)!empty($vrroom->onetoone ?? 1),
            'personreports' => (new \moodle_url('/mod/vrroom/personreports.php', ['id' => $cm->id]))->out(false),
            // Whether this person may put a room's things, plates and doors back to the start for everyone (0.2.6).
            'canresetroom' => has_capability('mod/vrroom:manage', $context, $user),
            // How solid an avatar flying through walls looks, in percent (site setting, 30 to 90; VR avatar's ghost).
            'ghostopacity' => min(90, max(30, (int)(get_config('mod_vrroom', 'ghostopacity') ?: 50))),
            // The user's time zone (IANA; the site's when the profile says "server time zone"): a simulation shows its
            // dates and times in it (the orrery's 20:34 JST), its moments staying in UTC.
            'timezone' => \core_date::get_user_timezone($user),
            // The activity's template (the viewer's default movement depended on it before allowfly).
            'template' => (string)($vrroom->template ?? ''),
            // The finish card in the room: the escape time counts from the attempt's start, the grade is
            // the score times the activity's maximum grade, and "Back to the course page" goes here.
            'timestart' => $preview ? 0 : (int)$attempt->timestart,
            'grademax' => (int)($vrroom->grade ?? 0),
            // Which attempt counts for the grade (the finish card says so under the grade): '' when only one
            // attempt is allowed, so there is nothing to choose between.
            'grademethod' => self::grade_method_name($vrroom),
            'courseurl' => (new \moodle_url('/course/view.php', ['id' => $cm->course]))->out(false),
            // Whether the page carries the browser tests' hooks (root.vrroomTest): see test_hooks().
            'testhooks' => self::test_hooks(),
        ];
    }

    /**
     * Whether a room's page carries the browser tests' hooks (root.vrroomTest, which can act for the visitor, read the
     * people in a live room and move them): only on a Behat site, or where config.php sets $CFG->vrroomtesthooks (a
     * test site's own browser runs). Never just because developer debugging is on: sites switch it on to trace a
     * problem, and the hooks would then let any visitor act for themselves from the browser console.
     *
     * @return bool
     */
    public static function test_hooks(): bool {
        global $CFG;
        return (defined('BEHAT_SITE_RUNNING') && BEHAT_SITE_RUNNING) || !empty($CFG->vrroomtesthooks);
    }

    /**
     * The activity's grading method as a name for the viewer: highest, average or last; '' when only one
     * attempt is allowed.
     *
     * @param \stdClass $vrroom The vrroom row.
     * @return string
     */
    private static function grade_method_name(\stdClass $vrroom): string {
        if ((int)($vrroom->maxattempts ?? 0) === 1) {
            return '';
        }
        $names = [
            grader::GRADE_HIGHEST => 'highest',
            grader::GRADE_AVERAGE => 'average',
            grader::GRADE_LAST => 'last',
        ];
        return $names[(int)($vrroom->grademethod ?? grader::GRADE_HIGHEST)] ?? 'highest';
    }

    /**
     * The xAPI state id of an attempt's resume position (where the student last stood in the 3D room).
     *
     * One state per attempt, so a new attempt never starts where an earlier one ended; the state is
     * removed when its attempt is finished or deleted. Core's state web services take the state id
     * as PARAM_ALPHAEXT (letters, '-' and '_' only), so the attempt id is written with the letters
     * a to j for the digits 0 to 9: attempt 244 is 'vrroom-resume-cee'.
     *
     * @param int $attemptid attempt id
     * @return string
     */
    public static function resume_stateid(int $attemptid): string {
        return self::RESUME_STATEID . '-' . strtr((string)$attemptid, '0123456789', 'abcdefghij');
    }

    /**
     * The attempt id of a resume state id made by resume_stateid().
     *
     * @param string $stateid xAPI state id
     * @return int|null the attempt id, or null when the state id is not one of an attempt's resume position
     */
    public static function attemptid_from_resume_stateid(string $stateid): ?int {
        if (!preg_match('/^' . preg_quote(self::RESUME_STATEID, '/') . '-([b-j][a-j]{0,9})$/', $stateid, $matches)) {
            return null;
        }
        return (int)strtr($matches[1], 'abcdefghij', '0123456789');
    }

    /**
     * The batch limit for clients.
     *
     * @return int
     */
    public static function get_maxbatch(): int {
        $max = (int)get_config('mod_vrroom', 'maxbatch');
        return $max > 0 ? $max : 50;
    }

    /**
     * The activity's slide decks for the viewer, by screen name (an empty object when there are none).
     *
     * @param \stdClass $vrroom the activity
     * @param \context $context its context
     * @return object
     */
    private static function decks(\stdClass $vrroom, \context $context): object {
        $decks = [];
        if (!empty($vrroom->id)) {
            foreach (\mod_vrroom\local\decks\deck_manager::get_decks((int)$vrroom->id) as $screen => $deck) {
                $decks[$screen] = \mod_vrroom\local\decks\deck_manager::describe($deck, $context);
            }
        }
        return (object)$decks;
    }
}
