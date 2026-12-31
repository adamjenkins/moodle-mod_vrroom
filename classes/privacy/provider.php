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

namespace mod_vrroom\privacy;

use core_privacy\local\metadata\collection;
use core_privacy\local\request\approved_contextlist;
use core_privacy\local\request\approved_userlist;
use core_privacy\local\request\contextlist;
use core_privacy\local\request\helper;
use core_privacy\local\request\transform;
use core_privacy\local\request\userlist;
use core_privacy\local\request\writer;
use mod_vrroom\local\attempt\event_store;
use mod_vrroom\local\launch\scene_formatter;
use mod_vrroom\local\questions\usage;
use mod_vrroom\local\painting\paintings;
use mod_vrroom\local\painting\strokes;
use mod_vrroom\local\story\dismissals;

/**
 * Privacy provider for mod_vrroom.
 *
 * Personal data: the user's attempts (vrroom_attempts), the statements recorded during them
 * (vrroom_events), what they painted (vrroom_paintings, vrroom_strokes), the answers stored by the
 * question engine (one usage per attempt) and the user's last position in a room (core xAPI state
 * store, item id = module context id); for a teacher, who uploaded a room screen's slide deck
 * (vrroom_decks.userid; deleting it keeps the deck, without the uploader).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class provider implements
    \core_privacy\local\metadata\provider,
    \core_privacy\local\request\core_userlist_provider,
    \core_privacy\local\request\plugin\provider,
    \core_privacy\local\request\user_preference_provider {
    /** @var string[] The user preferences VR room stores. */
    private const PREFERENCES = ['mod_vrroom_controlsseen', 'mod_vrroom_headsetseen', 'mod_vrroom_invertx', 'mod_vrroom_inverty',
        'mod_vrroom_locky', 'mod_vrroom_middlering', 'mod_vrroom_movement', 'mod_vrroom_followview', 'mod_vrroom_autosend'];

    /** @var string This component. */
    private const COMPONENT = 'mod_vrroom';

    /**
     * Describe the personal data VR room stores.
     *
     * @param collection $collection the collection to add to
     * @return collection
     */
    public static function get_metadata(collection $collection): collection {
        foreach (self::PREFERENCES as $name) {
            $collection->add_user_preference($name, 'privacy:metadata:preference:' . $name);
        }
        // One per activity: mod_vrroom_storydismissed_<cmid> (dismissals).
        $collection->add_user_preference('mod_vrroom_storydismissed', 'privacy:metadata:preference:mod_vrroom_storydismissed');
        $collection->add_database_table('vrroom_attempts', [
            'userid' => 'privacy:metadata:vrroom_attempts:userid',
            'attempt' => 'privacy:metadata:vrroom_attempts:attempt',
            'state' => 'privacy:metadata:vrroom_attempts:state',
            'failreason' => 'privacy:metadata:vrroom_attempts:failreason',
            'score' => 'privacy:metadata:vrroom_attempts:score',
            'requireddone' => 'privacy:metadata:vrroom_attempts:requireddone',
            'brains' => 'privacy:metadata:vrroom_attempts:brains',
            'seed' => 'privacy:metadata:vrroom_attempts:seed',
            'dayseed' => 'privacy:metadata:vrroom_attempts:dayseed',
            'timestart' => 'privacy:metadata:vrroom_attempts:timestart',
            'timefinish' => 'privacy:metadata:vrroom_attempts:timefinish',
            'timedue' => 'privacy:metadata:vrroom_attempts:timedue',
            'timemodified' => 'privacy:metadata:vrroom_attempts:timemodified',
        ], 'privacy:metadata:vrroom_attempts');

        $collection->add_database_table('vrroom_events', [
            'verb' => 'privacy:metadata:vrroom_events:verb',
            'statementid' => 'privacy:metadata:vrroom_events:statementid',
            'objecttype' => 'privacy:metadata:vrroom_events:objecttype',
            'sceneid' => 'privacy:metadata:vrroom_events:sceneid',
            'objectid' => 'privacy:metadata:vrroom_events:objectid',
            'relatedid' => 'privacy:metadata:vrroom_events:relatedid',
            'resultjson' => 'privacy:metadata:vrroom_events:resultjson',
            'clientasserted' => 'privacy:metadata:vrroom_events:clientasserted',
            'timestamp' => 'privacy:metadata:vrroom_events:timestamp',
            'timecreated' => 'privacy:metadata:vrroom_events:timecreated',
        ], 'privacy:metadata:vrroom_events');

        $collection->add_database_table('vrroom_paintings', [
            'userid' => 'privacy:metadata:vrroom_paintings:userid',
            'attemptid' => 'privacy:metadata:vrroom_paintings:attemptid',
            'sceneid' => 'privacy:metadata:vrroom_paintings:sceneid',
            'canvasid' => 'privacy:metadata:vrroom_paintings:canvasid',
            'finished' => 'privacy:metadata:vrroom_paintings:finished',
            'timecreated' => 'privacy:metadata:vrroom_paintings:timecreated',
            'timemodified' => 'privacy:metadata:vrroom_paintings:timemodified',
        ], 'privacy:metadata:vrroom_paintings');

        $collection->add_database_table('vrroom_strokes', [
            'data' => 'privacy:metadata:vrroom_strokes:data',
        ], 'privacy:metadata:vrroom_strokes');

        $collection->add_database_table('vrroom_decks', [
            'userid' => 'privacy:metadata:vrroom_decks:userid',
            'title' => 'privacy:metadata:vrroom_decks:title',
            'timemodified' => 'privacy:metadata:vrroom_decks:timemodified',
        ], 'privacy:metadata:vrroom_decks');
        $collection->add_database_table('vrroom_packages', [
            'userid' => 'privacy:metadata:vrroom_packages:userid',
            'title' => 'privacy:metadata:vrroom_packages:title',
            'timecreated' => 'privacy:metadata:vrroom_packages:timecreated',
        ], 'privacy:metadata:vrroom_packages');

        $collection->add_database_table('vrroom_reports', [
            'reporterid' => 'privacy:metadata:vrroom_reports:reporterid',
            'reportedid' => 'privacy:metadata:vrroom_reports:reportedid',
            'reason' => 'privacy:metadata:vrroom_reports:reason',
            'timecreated' => 'privacy:metadata:vrroom_reports:timecreated',
            'handled' => 'privacy:metadata:vrroom_reports:handled',
        ], 'privacy:metadata:vrroom_reports');

        $collection->add_database_table('vrroom_overrides', [
            'userid' => 'privacy:metadata:vrroom_overrides:userid',
            'timepressure' => 'privacy:metadata:vrroom_overrides:timepressure',
            'groupalone' => 'privacy:metadata:vrroom_overrides:groupalone',
            'usermodified' => 'privacy:metadata:vrroom_overrides:usermodified',
            'timemodified' => 'privacy:metadata:vrroom_overrides:timemodified',
        ], 'privacy:metadata:vrroom_overrides');

        $collection->add_subsystem_link('core_message', [], 'privacy:metadata:core_message');
        $collection->add_subsystem_link('core_question', [], 'privacy:metadata:core_question');
        $collection->add_subsystem_link('core_xapi', [], 'privacy:metadata:core_xapi');
        // Character brains keep their own data per attempt (a conversation with an AI character) and describe it.
        $collection->add_plugintype_link('vrroomcharacter', [], 'privacy:metadata:vrroomcharacter');

        return $collection;
    }

    /**
     * The module contexts in which the user has VR room data.
     *
     * @param int $userid user id
     * @return contextlist
     */
    public static function get_contexts_for_userid(int $userid): contextlist {
        global $DB;
        $contextlist = new contextlist();
        $sql = "SELECT ctx.id
                  FROM {context} ctx
                  JOIN {course_modules} cm ON cm.id = ctx.instanceid AND ctx.contextlevel = :contextlevel
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_attempts} a ON a.vrroomid = cm.instance
                 WHERE a.userid = :userid";
        $contextlist->add_from_sql($sql, [
            'contextlevel' => CONTEXT_MODULE,
            'modname' => 'vrroom',
            'userid' => $userid,
        ]);
        // Slide decks the user uploaded.
        $sql = "SELECT ctx.id
                  FROM {context} ctx
                  JOIN {course_modules} cm ON cm.id = ctx.instanceid AND ctx.contextlevel = :contextlevel
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_decks} d ON d.vrroomid = cm.instance
                 WHERE d.userid = :userid";
        $contextlist->add_from_sql($sql, [
            'contextlevel' => CONTEXT_MODULE,
            'modname' => 'vrroom',
            'userid' => $userid,
        ]);

        // Room packages the user uploaded: into an activity, or to the site library (the system context).
        $sql = "SELECT ctx.id
                  FROM {context} ctx
                  JOIN {course_modules} cm ON cm.id = ctx.instanceid AND ctx.contextlevel = :contextlevel
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_packages} p ON p.vrroomid = cm.instance
                 WHERE p.userid = :userid";
        $contextlist->add_from_sql($sql, ['contextlevel' => CONTEXT_MODULE, 'modname' => 'vrroom', 'userid' => $userid]);

        // Reports the user made, or that were made about them.
        $sql = "SELECT ctx.id
                  FROM {context} ctx
                  JOIN {course_modules} cm ON cm.id = ctx.instanceid AND ctx.contextlevel = :contextlevel
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_reports} r ON r.vrroomid = cm.instance
                 WHERE r.reporterid = :reporterid OR r.reportedid = :reportedid";
        $contextlist->add_from_sql($sql, ['contextlevel' => CONTEXT_MODULE, 'modname' => 'vrroom', 'reporterid' => $userid,
            'reportedid' => $userid]);
        // The user's own settings (a user override), or overrides they set as a teacher.
        $sql = "SELECT ctx.id
                  FROM {context} ctx
                  JOIN {course_modules} cm ON cm.id = ctx.instanceid AND ctx.contextlevel = :contextlevel
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_overrides} o ON o.vrroomid = cm.instance
                 WHERE o.userid = :userid OR o.usermodified = :usermodified";
        $contextlist->add_from_sql($sql, ['contextlevel' => CONTEXT_MODULE, 'modname' => 'vrroom', 'userid' => $userid,
            'usermodified' => $userid]);
        if ($DB->record_exists('vrroom_packages', ['vrroomid' => 0, 'userid' => $userid])) {
            $contextlist->add_system_context();
        }

        \core_xapi\privacy\provider::add_contexts_for_userid($contextlist, $userid, self::COMPONENT);

        return $contextlist;
    }

    /**
     * The users who have VR room data in a context.
     *
     * @param userlist $userlist the userlist to add to
     * @return void
     */
    public static function get_users_in_context(userlist $userlist): void {
        $context = $userlist->get_context();
        if ($context instanceof \context_system) {
            // Who uploaded room packages to the site library.
            $userlist->add_from_sql('userid', "SELECT userid FROM {vrroom_packages} WHERE vrroomid = 0 AND userid > 0", []);
            return;
        }
        if (!$context instanceof \context_module) {
            return;
        }
        $sql = "SELECT a.userid
                  FROM {course_modules} cm
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_attempts} a ON a.vrroomid = cm.instance
                 WHERE cm.id = :cmid";
        $userlist->add_from_sql('userid', $sql, ['modname' => 'vrroom', 'cmid' => $context->instanceid]);
        $sql = "SELECT d.userid
                  FROM {course_modules} cm
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_decks} d ON d.vrroomid = cm.instance
                 WHERE cm.id = :cmid AND d.userid > 0";
        $userlist->add_from_sql('userid', $sql, ['modname' => 'vrroom', 'cmid' => $context->instanceid]);

        $sql = "SELECT p.userid
                  FROM {course_modules} cm
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                  JOIN {vrroom_packages} p ON p.vrroomid = cm.instance
                 WHERE cm.id = :cmid AND p.userid > 0";
        $userlist->add_from_sql('userid', $sql, ['modname' => 'vrroom', 'cmid' => $context->instanceid]);

        foreach (['userid', 'usermodified'] as $field) {
            $sql = "SELECT o.{$field}
                      FROM {course_modules} cm
                      JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                      JOIN {vrroom_overrides} o ON o.vrroomid = cm.instance
                     WHERE cm.id = :cmid AND o.{$field} > 0";
            $userlist->add_from_sql($field, $sql, ['modname' => 'vrroom', 'cmid' => $context->instanceid]);
        }
        foreach (['reporterid', 'reportedid'] as $field) {
            $sql = "SELECT r.{$field}
                      FROM {course_modules} cm
                      JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                      JOIN {vrroom_reports} r ON r.vrroomid = cm.instance
                     WHERE cm.id = :cmid";
            $userlist->add_from_sql($field, $sql, ['modname' => 'vrroom', 'cmid' => $context->instanceid]);
        }

        \core_xapi\privacy\provider::add_userids_for_context($userlist);
    }

    /**
     * Export the user's VR room preferences (reversed and locked dragging, controls guide dismissed, the chosen pace,
     * speech sent by itself, story problems dismissed).
     *
     * @param int $userid the user
     * @return void
     */
    public static function export_user_preferences(int $userid): void {
        foreach (self::PREFERENCES as $name) {
            $value = get_user_preferences($name, null, $userid);
            if ($value !== null) {
                if ($name === 'mod_vrroom_movement') {
                    $shown = get_string('pace_' . scene_formatter::pace((string)$value), self::COMPONENT);
                } else if ($name === 'mod_vrroom_followview') {
                    $shown = get_string('followview_' . scene_formatter::follow($value), self::COMPONENT);
                } else {
                    $shown = transform::yesno((bool)$value);
                }
                writer::export_user_preference(
                    self::COMPONENT,
                    $name,
                    $shown,
                    get_string('privacy:metadata:preference:' . $name, self::COMPONENT)
                );
            }
        }
        // The story problems the user dismissed, activity by activity (one preference each).
        foreach (get_user_preferences(null, null, $userid) as $name => $value) {
            $cmid = dismissals::cmid_of((string)$name);
            if ($cmid !== null) {
                writer::export_user_preference(
                    self::COMPONENT,
                    $name,
                    implode('; ', json_decode(dismissals::clean($value), true)),
                    get_string('privacy:metadata:preference:mod_vrroom_storydismissed', self::COMPONENT)
                );
            }
        }
    }

    /**
     * Export the user's data in the approved contexts.
     *
     * @param approved_contextlist $contextlist the approved contexts
     * @return void
     */
    public static function export_user_data(approved_contextlist $contextlist): void {
        global $CFG, $DB;
        require_once($CFG->dirroot . '/question/engine/lib.php');

        $user = $contextlist->get_user();
        $userid = (int)$user->id;

        foreach ($contextlist->get_contexts() as $context) {
            if ($context instanceof \context_system) {
                // Room packages uploaded to the site library.
                self::export_packages($context, 0, $userid);
                continue;
            }
            $vrroomid = self::get_vrroomid($context);
            if ($vrroomid === null) {
                continue;
            }

            $contextdata = helper::get_context_data($context, $user);
            writer::with_context($context)->export_data([], $contextdata);
            helper::export_context_files($context, $user);

            $states = \core_xapi\privacy\provider::get_xapi_states_for_user($userid, self::COMPONENT, (int)$context->id);
            if ($states) {
                writer::with_context($context)->export_data(
                    [get_string('privacy:xapistate', 'core_xapi')],
                    (object)$states
                );
            }

            $attempts = $DB->get_records('vrroom_attempts', ['vrroomid' => $vrroomid, 'userid' => $userid], 'attempt ASC');
            foreach ($attempts as $attempt) {
                self::export_attempt($context, $userid, $attempt);
            }

            self::export_packages($context, $vrroomid, $userid);
            self::export_reports($context, $vrroomid, $userid);
            $override = $DB->get_record('vrroom_overrides', ['vrroomid' => $vrroomid, 'userid' => $userid]);
            if ($override) {
                $pressure = \mod_vrroom\local\attempt\mechanics::clean_timepressure($override->timepressure);
                writer::with_context($context)->export_data([get_string('privacy:override', self::COMPONENT)], (object)[
                    'timepressure' => \mod_vrroom\local\attempt\mechanics::timepressure_options()[$pressure],
                    'groupalone' => transform::yesno(!empty($override->groupalone)),
                    'timemodified' => transform::datetime($override->timemodified),
                ]);
            }
            // The settings this user set as a teacher for students (usermodified): what they set and when, not for whom
            // (that is the students' data).
            $set = $DB->get_records('vrroom_overrides', ['vrroomid' => $vrroomid, 'usermodified' => $userid], 'timemodified ASC');
            if ($set) {
                $options = \mod_vrroom\local\attempt\mechanics::timepressure_options();
                writer::with_context($context)->export_data([get_string('privacy:overridesset', self::COMPONENT)], (object)[
                    'overrides' => array_values(array_map(fn($o) => (object)[
                        'timepressure' => $options[\mod_vrroom\local\attempt\mechanics::clean_timepressure($o->timepressure)],
                        'groupalone' => transform::yesno(!empty($o->groupalone)),
                        'timemodified' => transform::datetime($o->timemodified),
                    ], $set)),
                ]);
            }
            $decks = $DB->get_records('vrroom_decks', ['vrroomid' => $vrroomid, 'userid' => $userid], 'screen ASC');
            if ($decks) {
                writer::with_context($context)->export_data([get_string('privacy:decks', self::COMPONENT)], (object)[
                    'decks' => array_values(array_map(fn($d) => (object)[
                        'screen' => $d->screen,
                        'title' => $d->title,
                        'timemodified' => transform::datetime($d->timemodified),
                    ], $decks)),
                ]);
            }
        }
    }

    /**
     * Export the reports the user made in an activity (about whom, why, when, whether dealt with), and that reports were
     * made about them (when, whether dealt with; never who made them or what they wrote).
     *
     * @param \context $context module context
     * @param int $vrroomid the activity
     * @param int $userid the user
     * @return void
     */
    private static function export_reports(\context $context, int $vrroomid, int $userid): void {
        global $DB;
        $made = $DB->get_records('vrroom_reports', ['vrroomid' => $vrroomid, 'reporterid' => $userid], 'timecreated ASC');
        $about = $DB->get_records('vrroom_reports', ['vrroomid' => $vrroomid, 'reportedid' => $userid], 'timecreated ASC');
        if (!$made && !$about) {
            return;
        }
        $data = (object)[
            'made' => array_values(array_map(fn($r) => (object)[
                'reported' => ($reported = \core_user::get_user((int)$r->reportedid)) ? fullname($reported) : '',
                'reason' => $r->reason,
                'timecreated' => transform::datetime($r->timecreated),
                'handled' => transform::yesno((int)$r->handled === 1),
            ], $made)),
            'about' => array_values(array_map(fn($r) => (object)[
                'timecreated' => transform::datetime($r->timecreated),
                'handled' => transform::yesno((int)$r->handled === 1),
            ], $about)),
        ];
        writer::with_context($context)->export_data([get_string('privacy:reports', self::COMPONENT)], $data);
    }

    /**
     * Export the paintings of an attempt: when each was made, its strokes, and the picture.
     *
     * @param \context $context module context
     * @param string[] $subcontext where the attempt is exported
     * @param int $attemptid the attempt
     * @return void
     */
    private static function export_paintings(\context $context, array $subcontext, int $attemptid): void {
        global $DB;
        $n = 0;
        foreach ($DB->get_records(paintings::TABLE, ['attemptid' => $attemptid], 'id ASC') as $painting) {
            $n++;
            $strokes = paintings::strokes((int)$painting->id);
            $path = array_merge($subcontext, [get_string('privacy:paintingpath', self::COMPONENT, $n)]);
            writer::with_context($context)->export_data($path, (object)[
                'scene' => $painting->sceneid,
                'canvas' => $painting->canvasid,
                'finished' => transform::yesno((int)$painting->finished === 1),
                'timecreated' => transform::datetime($painting->timecreated),
                'timemodified' => transform::datetime($painting->timemodified),
                'strokes' => $strokes,
            ]);
            writer::with_context($context)->export_custom_file($path, 'painting.svg', strokes::svg($painting, $strokes));
        }
    }

    /**
     * Export one attempt: its data, its statements and its question usage.
     *
     * @param \context $context module context
     * @param int $userid the user being exported (the attempt owner)
     * @param \stdClass $attempt vrroom_attempts row
     * @return void
     */
    private static function export_attempt(\context $context, int $userid, \stdClass $attempt): void {
        $subcontext = [get_string('privacy:attemptpath', 'mod_vrroom', $attempt->attempt)];

        $data = (object)[
            'attempt' => (int)$attempt->attempt,
            'state' => (string)$attempt->state,
            'failreason' => $attempt->failreason === null ? null : format_string(
                $attempt->failreason,
                true,
                ['context' => $context]
            ),
            'score' => $attempt->score === null ? null : (float)$attempt->score,
            'requireddone' => transform::yesno((int)$attempt->requireddone === 1),
            'brains' => $attempt->brains ?? null,
            'seed' => (int)($attempt->seed ?? 0),
            'dayseed' => (int)($attempt->dayseed ?? 0),
            'timestart' => transform::datetime($attempt->timestart),
            'timefinish' => empty($attempt->timefinish) ? null : transform::datetime($attempt->timefinish),
            'timedue' => empty($attempt->timedue) ? null : transform::datetime($attempt->timedue),
            'timemodified' => empty($attempt->timemodified) ? null : transform::datetime($attempt->timemodified),
        ];
        writer::with_context($context)->export_data($subcontext, $data);
        self::export_paintings($context, $subcontext, (int)$attempt->id);

        $statements = [];
        foreach (event_store::get_rows((int)$attempt->id) as $row) {
            $statements[] = (object)[
                'statementid' => (string)$row->statementid,
                'verb' => (string)$row->verb,
                'objecttype' => (string)$row->objecttype,
                'sceneid' => $row->sceneid,
                'objectid' => $row->objectid,
                'relatedid' => $row->relatedid,
                'result' => $row->resultjson === null ? null : json_decode($row->resultjson),
                'clientasserted' => transform::yesno((int)$row->clientasserted === 1),
                'timestamp' => transform::datetime($row->timestamp),
                'timecreated' => transform::datetime($row->timecreated),
            ];
        }
        if ($statements) {
            writer::with_context($context)->export_related_data(
                $subcontext,
                'statements',
                (object)['statements' => $statements]
            );
        }

        // A character brain's own data of the attempt (a conversation and its turns), below the attempt.
        if ($context instanceof \context_module) {
            \mod_vrroom\local\character\host::export_attempt($context, $attempt, $subcontext);
        }

        if (!empty($attempt->uniqueid)) {
            $options = usage::display_options(true);
            $options->context = $context;
            \core_question\privacy\provider::export_question_usage(
                $userid,
                $context,
                $subcontext,
                (int)$attempt->uniqueid,
                $options,
                true
            );
        }
    }

    /**
     * Delete every user's data in a context.
     *
     * @param \context $context the context
     * @return void
     */
    public static function delete_data_for_all_users_in_context(\context $context): void {
        global $DB;
        if ($context instanceof \context_system) {
            // The site library's packages stay; who uploaded them is forgotten.
            self::forget_deck_uploaders(0, null);
            return;
        }
        $vrroomid = self::get_vrroomid($context);
        if ($vrroomid === null) {
            return;
        }
        self::delete_attempts($vrroomid, null);
        $DB->delete_records('vrroom_reports', ['vrroomid' => $vrroomid]);
        $DB->delete_records('vrroom_overrides', ['vrroomid' => $vrroomid]);
        \core_xapi\privacy\provider::delete_states_for_all_users($context, self::COMPONENT);
        self::forget_deck_uploaders($vrroomid, null);
    }

    /**
     * Delete one user's data in the approved contexts.
     *
     * @param approved_contextlist $contextlist the approved contexts
     * @return void
     */
    public static function delete_data_for_user(approved_contextlist $contextlist): void {
        $userid = (int)$contextlist->get_user()->id;
        foreach ($contextlist->get_contexts() as $context) {
            if ($context instanceof \context_system) {
                self::forget_deck_uploaders(0, [$userid]);
                continue;
            }
            $vrroomid = self::get_vrroomid($context);
            if ($vrroomid === null) {
                continue;
            }
            self::delete_attempts($vrroomid, [$userid]);
            self::delete_reports($vrroomid, [$userid]);
            self::delete_overrides($vrroomid, [$userid]);
            self::forget_deck_uploaders($vrroomid, [$userid]);
            // Scoped to this context: the state item id is the module context id.
            \core_xapi\privacy\provider::delete_states_for_user($contextlist, self::COMPONENT, (int)$context->id);
        }
    }

    /**
     * Delete the data of several users in one context.
     *
     * @param approved_userlist $userlist the approved users in a context
     * @return void
     */
    public static function delete_data_for_users(approved_userlist $userlist): void {
        $context = $userlist->get_context();
        if ($context instanceof \context_system) {
            self::forget_deck_uploaders(0, array_map('intval', $userlist->get_userids()) ?: [0]);
            return;
        }
        $vrroomid = self::get_vrroomid($context);
        if ($vrroomid === null) {
            return;
        }
        $userids = array_map('intval', $userlist->get_userids());
        if (!$userids) {
            return;
        }
        self::delete_attempts($vrroomid, $userids);
        self::delete_reports($vrroomid, $userids);
        self::delete_overrides($vrroomid, $userids);
        self::forget_deck_uploaders($vrroomid, $userids);
        \core_xapi\privacy\provider::delete_states_for_userlist($userlist, (int)$context->id);
    }

    /**
     * Delete some students' own settings (user overrides) in an activity, and forget them as the teacher who set others
     * (the student keeps their setting).
     *
     * @param int $vrroomid the activity
     * @param int[] $userids the users
     * @return void
     */
    private static function delete_overrides(int $vrroomid, array $userids): void {
        global $DB;
        [$in, $params] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'ov');
        $DB->delete_records_select(
            'vrroom_overrides',
            "vrroomid = :vrroomid AND userid {$in}",
            ['vrroomid' => $vrroomid] + $params
        );
        $DB->set_field_select(
            'vrroom_overrides',
            'usermodified',
            0,
            "vrroomid = :vrroomid AND usermodified {$in}",
            ['vrroomid' => $vrroomid] + $params
        );
    }

    /**
     * Delete the reports some users made or that were made about them, in an activity.
     *
     * @param int $vrroomid the activity
     * @param int[] $userids the users
     * @return void
     */
    private static function delete_reports(int $vrroomid, array $userids): void {
        global $DB;
        [$in1, $params1] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'rep');
        [$in2, $params2] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'red');
        $DB->delete_records_select(
            'vrroom_reports',
            "vrroomid = :vrroomid AND (reporterid {$in1} OR reportedid {$in2})",
            array_merge(['vrroomid' => $vrroomid], $params1, $params2)
        );
    }

    /**
     * The vrroom id behind a module context, or null when the context is not a VR room activity.
     *
     * @param \context $context the context
     * @return int|null
     */
    private static function get_vrroomid(\context $context): ?int {
        global $DB;
        if (!$context instanceof \context_module) {
            return null;
        }
        $sql = "SELECT cm.instance
                  FROM {course_modules} cm
                  JOIN {modules} m ON m.id = cm.module AND m.name = :modname
                 WHERE cm.id = :cmid";
        $instance = $DB->get_field_sql($sql, ['modname' => 'vrroom', 'cmid' => $context->instanceid]);
        return $instance === false ? null : (int)$instance;
    }

    /**
     * Delete attempts with their question usages and statements.
     *
     * Direct deletes only: privacy requests must not trigger regrades or events.
     *
     * @param int $vrroomid vrroom id
     * @param int[]|null $userids users, or null for everyone
     * @return void
     */
    private static function delete_attempts(int $vrroomid, ?array $userids): void {
        global $DB;
        $select = 'vrroomid = :vrroomid';
        $params = ['vrroomid' => $vrroomid];
        if ($userids !== null) {
            [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED, 'user');
            $select .= " AND userid {$insql}";
            $params += $inparams;
        }
        $attempts = $DB->get_records_select('vrroom_attempts', $select, $params, '', 'id, uniqueid');
        if (!$attempts) {
            return;
        }
        $qubaids = [];
        foreach ($attempts as $attempt) {
            if (!empty($attempt->uniqueid)) {
                $qubaids[] = (int)$attempt->uniqueid;
            }
        }
        usage::delete($qubaids);
        event_store::delete_for_attempts(array_keys($attempts));
        $DB->delete_records_select('vrroom_attempts', $select, $params);
    }

    /**
     * Forget who uploaded slide decks and room packages: they are the activity's (or the library's) content and stay;
     * the uploader becomes 0.
     *
     * @param int $vrroomid the activity
     * @param int[]|null $userids the users, or null for all
     * @return void
     */
    private static function forget_deck_uploaders(int $vrroomid, ?array $userids): void {
        global $DB;
        $select = 'vrroomid = :vrroomid';
        $params = ['vrroomid' => $vrroomid];
        if ($userids !== null) {
            [$insql, $inparams] = $DB->get_in_or_equal($userids, SQL_PARAMS_NAMED);
            $select .= " AND userid {$insql}";
            $params += $inparams;
        }
        $DB->set_field_select('vrroom_decks', 'userid', 0, $select, $params);
        $DB->set_field_select('vrroom_packages', 'userid', 0, $select, $params);
    }

    /**
     * Export the room packages a user uploaded to an activity (or, for vrroomid 0, to the site library).
     *
     * @param \context $context the context
     * @param int $vrroomid the activity, or 0
     * @param int $userid the user
     * @return void
     */
    private static function export_packages(\context $context, int $vrroomid, int $userid): void {
        global $DB;
        $packages = $DB->get_records('vrroom_packages', ['vrroomid' => $vrroomid, 'userid' => $userid], 'id ASC');
        if (!$packages) {
            return;
        }
        writer::with_context($context)->export_data([get_string('privacy:packages', self::COMPONENT)], (object)[
            'packages' => array_values(array_map(fn($p) => (object)[
                'title' => $p->title,
                'package' => $p->packageid . ' ' . $p->version,
                'timecreated' => transform::datetime($p->timecreated),
            ], $packages)),
        ]);
    }
}
