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

/**
 * Restore structure step for mod_vrroom.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Restores one VR room activity from vrroom.xml.
 *
 * Scene, zone, interactable and objective ids are uuids or template-made strings and graph slots
 * are numbers, so scenes and graphs need no id remapping. Question references are remapped as
 * mod_quiz does, but onto vrroom_slots ids; attempts are inserted only once their question usage
 * has been restored (inform_new_usage_id), as mod_quiz does with quiz_attempts.
 *
 * A backup file is untrusted input: settings are cleaned as the activity form cleans them, scene and
 * graph documents are checked with the same validators as the form and the room editor (a room that
 * fails is rebuilt from its template, see after_execute()), rows that would repeat a unique key are
 * skipped and a statement id that is not a uuid is renewed. Every skip is written to the restore log.
 */
class restore_vrroom_activity_structure_step extends restore_questions_activity_structure_step {
    /** @var string Pattern of a statement id, as the xAPI handler accepts it (lowercase uuid). */
    private const UUID_PATTERN = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/';

    /** @var string A package name of the right shape that no package has (ids are far below it). */
    private const NO_PACKAGE = 'pkg9999999999';

    /** @var int[] Restored room packages: old row id => new row id. */
    private array $packagemap = [];

    /** @var int[] Longest value of each vrroom_events text column (db/install.xml). */
    private const EVENT_LENGTHS = ['verb' => 20, 'objecttype' => 20, 'sceneid' => 36, 'objectid' => 64, 'relatedid' => 72];

    /** @var stdClass|null The attempt read from the XML, waiting for its new usage id. */
    protected $currentattempt = null;

    /** @var int|null New id of the attempt being restored; null while there is none (e.g. user skipped). */
    protected $currentattemptid = null;

    /** @var stdClass|null The painting being restored; null while there is none. */
    protected $currentpainting = null;

    /** @var bool[] Question bank entry id => whether the restoring user may keep it unmapped. */
    private $usableentries = [];

    /**
     * The paths to process.
     *
     * @return restore_path_element[]
     */
    protected function define_structure() {
        $paths = [];
        $userinfo = $this->get_setting_value('userinfo');

        $paths[] = new restore_path_element('vrroom', '/activity/vrroom');
        $paths[] = new restore_path_element('vrroom_scene', '/activity/vrroom/scenes/scene');
        $paths[] = new restore_path_element('vrroom_graph', '/activity/vrroom/graphs/graph');
        $paths[] = new restore_path_element('vrroom_deck', '/activity/vrroom/decks/deck');
        $paths[] = new restore_path_element('vrroom_package', '/activity/vrroom/packages/package');

        $slot = new restore_path_element('vrroom_slot', '/activity/vrroom/slots/slot');
        $paths[] = $slot;
        $this->add_question_references($slot, $paths);

        if ($userinfo) {
            $attempt = new restore_path_element('vrroom_attempt', '/activity/vrroom/attempts/attempt');
            $paths[] = $attempt;
            $this->add_question_usages($attempt, $paths);
            $paths[] = new restore_path_element('vrroom_event', '/activity/vrroom/attempts/attempt/events/event');
            $painting = '/activity/vrroom/attempts/attempt/paintings/painting';
            $paths[] = new restore_path_element('vrroom_painting', $painting);
            $paths[] = new restore_path_element('vrroom_stroke', "{$painting}/painting_strokes/painting_stroke");
            // A character brain's data of the attempt: restore_vrroomcharacter_<name>_subplugin::
            // define_attempt_subplugin_structure(); its rows map the attempt through 'vrroom_attempt' (set when
            // the attempt is inserted, after its question usage, which comes first in the XML).
            if (\mod_vrroom\local\character\host::type_registered()) {
                $this->add_subplugin_structure('vrroomcharacter', $attempt);
            }
            $paths[] = new restore_path_element('vrroom_override', '/activity/vrroom/overrides/override');
        }

        return $this->prepare_activity_structure($paths);
    }

    /**
     * Restore the activity row.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom($data) {
        global $DB;
        $data = (object)$data;
        $data->course = $this->get_courseid();
        unset($data->id);
        $data->name = core_text::substr((string)($data->name ?? ''), 0, 255);
        // The other settings are cleaned as the activity form and instance_manager clean them.
        $data->grade = max(0, (int)($data->grade ?? 0));
        $grademethod = (int)($data->grademethod ?? 0);
        $grademethods = [
            \mod_vrroom\local\grading\grader::GRADE_HIGHEST,
            \mod_vrroom\local\grading\grader::GRADE_AVERAGE,
            \mod_vrroom\local\grading\grader::GRADE_LAST,
        ];
        $data->grademethod = in_array($grademethod, $grademethods, true)
            ? $grademethod : \mod_vrroom\local\grading\grader::GRADE_HIGHEST;
        // 0 is unlimited; the column holds six digits.
        $data->maxattempts = min(999999, max(0, (int)($data->maxattempts ?? 0)));
        $data->questionmode = \mod_vrroom\local\questions\mode::clean((string)($data->questionmode ?? ''));
        $data->retrypenalty = \mod_vrroom\local\questions\mode::clean_penalty(
            $data->retrypenalty ?? \mod_vrroom\local\questions\mode::DEFAULT_PENALTY
        );
        $data->completionobjectives = empty($data->completionobjectives) ? 0 : 1;
        $data->timepressure = \mod_vrroom\local\attempt\mechanics::clean_timepressure($data->timepressure ?? null);
        $data->failgrade = \mod_vrroom\local\attempt\mechanics::clean_failgrade($data->failgrade ?? null);
        $data->failretry = \mod_vrroom\local\attempt\mechanics::clean_failretry($data->failretry ?? null);
        $data->startmood = \mod_vrroom\local\daylight::clean_startmood($data->startmood ?? null);
        $data->daycycle = \mod_vrroom\local\daylight::clean_daycycle($data->daycycle ?? null);
        $data->weather = \mod_vrroom\local\weather::clean_weather($data->weather ?? null);
        $data->characterai = (int)!empty($data->characterai ?? 1);
        $data->characterhint = (int)!empty($data->characterhint ?? 1);
        $data->customised = max(0, (int)($data->customised ?? 0));
        $data->livemaxusers = min(50, max(2, (int)($data->livemaxusers ?? 6)));
        $data->graphversion = max(0, (int)($data->graphversion ?? 0));
        // Run mode and template are plugin names in char(40) columns. A name this site does not have
        // is kept (the activity page and the template rebuild handle it); one that is no plugin name is not.
        foreach (['runtime' => 'builtin', 'template' => 'gallery'] as $field => $default) {
            $name = clean_param(core_text::substr((string)($data->$field ?? ''), 0, 40), PARAM_PLUGIN);
            if ($name === '' || $name !== (string)($data->$field ?? '')) {
                $this->log("VR room {$field} name is not a plugin name. Using {$default}", backup::LOG_WARNING);
                $name = $name !== '' ? $name : $default;
            }
            $data->$field = $name;
        }
        // A template config that is not a JSON object could never be decoded again: drop it.
        $templateconfig = $data->templateconfig ?? null;
        if ($templateconfig !== null && $templateconfig !== '' && !(json_decode((string)$templateconfig) instanceof stdClass)) {
            $this->log('VR room template settings are not a JSON object. Dropping them', backup::LOG_WARNING);
            $data->templateconfig = null;
        }
        // Live mode 2 needs a run mode that runs several rooms; old backups have no liverooms (one room).
        $multi = \mod_vrroom\local\live_settings::runtime_has_multirooms((string)($data->runtime ?? ''));
        $data->livemode = \mod_vrroom\local\live_settings::clean_mode($data->livemode ?? 0, $multi);
        $data->liverooms = \mod_vrroom\local\live_settings::clean_rooms(
            $data->liverooms ?? \mod_vrroom\local\live_settings::DEFAULT_ROOMS,
            $data->livemode
        );
        // Webcams in live rooms: 0 or 1; backups made before the setting existed allow them (the default).
        $data->livevideo = \mod_vrroom\local\live_settings::clean_video(
            $data->livevideo ?? \mod_vrroom\local\live_settings::DEFAULT_VIDEO
        );

        // Who may present: backups made before the setting existed get teachers only.
        $data->presenters = \mod_vrroom\local\instance_manager::clean_presenters($data->presenters ?? 0);
        // Stage voice: backups made before the setting existed get it on (the default).
        $data->stagevoice = (int)!empty($data->stagevoice ?? 1);
        // Dancing: backups made before the setting existed get it on (the default).
        $data->livedance = (int)!empty($data->livedance ?? 1);
        // Moving and pokes: backups made before a setting existed keep how they moved (movement::clean_restored()).
        \mod_vrroom\local\movement::clean_restored($data);

        $newitemid = $DB->insert_record('vrroom', $data);
        $this->apply_activity_instance($newitemid);
    }

    /**
     * Restore a scene.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_scene($data) {
        global $DB;
        $data = (object)$data;
        $oldid = $data->id;
        unset($data->id);
        $data->vrroomid = $this->get_new_parentid('vrroom');

        // The whole set of rooms is validated in after_execute(); here only what the row needs.
        $scene = json_decode((string)($data->scenejson ?? ''), true);
        $sceneid = is_array($scene) ? ($scene['id'] ?? null) : null;
        if (
            !is_string($sceneid) || preg_match(\mod_vrroom\local\scene\scene_validator::ID_PATTERN, $sceneid) !== 1
                || strlen($sceneid) > \mod_vrroom\local\scene\scene_validator::MAX_SCENE_ID_LENGTH
        ) {
            $this->log('VR room scene ' . $oldid . ' is not a valid scene document. Skipping it', backup::LOG_WARNING);
            return;
        }
        if ($DB->record_exists('vrroom_scenes', ['vrroomid' => $data->vrroomid, 'idnumber' => $sceneid])) {
            $this->log('VR room scene ' . $oldid . ' repeats the room id ' . $sceneid . '. Skipping it', backup::LOG_WARNING);
            return;
        }
        // Actions of a newer version are left out: the validator would refuse them, and every room be rebuilt.
        [$known, $unknown] = \mod_vrroom\local\scene\actions::drop_unknown($scene);
        // So is a tour that does not hold together: its guide keeps the conversation.
        [$known, $tourless] = \mod_vrroom\local\scene\tours::drop_broken($known);
        if ($unknown || $tourless) {
            $data->scenejson = json_encode(
                \mod_vrroom\local\instance_manager::physics_objects($known),
                \mod_vrroom\local\instance_manager::JSON_FLAGS
            );
        }
        if ($unknown) {
            $this->log('VR room scene ' . $oldid . ' asks for actions this version does not know: ' .
                implode(', ', $unknown) . '. Leaving them out', backup::LOG_WARNING);
        }
        if ($tourless) {
            $this->log('VR room scene ' . $oldid . ' has a guided tour that does not match the conversation of: ' .
                implode(', ', $tourless) . '. Leaving the tour out', backup::LOG_WARNING);
        }
        $data->idnumber = $sceneid;
        $data->name = core_text::substr(is_string($scene['name'] ?? null) ? $scene['name'] : (string)($data->name ?? ''), 0, 255);
        $data->sortorder = (int)($data->sortorder ?? 0);
        $data->schemaversion = \mod_vrroom\local\scene\scene_validator::SCHEMA;

        $newitemid = $DB->insert_record('vrroom_scenes', $data);
        $this->set_mapping('vrroom_scene', $oldid, $newitemid);
    }

    /**
     * Restore a graph version.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_graph($data) {
        global $DB;
        $data = (object)$data;
        $oldid = $data->id;
        unset($data->id);
        $data->vrroomid = $this->get_new_parentid('vrroom');
        $data->version = (int)($data->version ?? 0);

        $graph = json_decode((string)($data->graphjson ?? ''), true);
        $errors = is_array($graph) ? \mod_vrroom\local\graph\graph_validator::validate($graph) : ['not a JSON object'];
        if ($data->version < 1 || $errors) {
            $this->log('VR room task graph version ' . $data->version . ' is not valid (' .
                ($errors ? reset($errors) : 'bad version number') . '). Skipping it', backup::LOG_WARNING);
            return;
        }
        if ($DB->record_exists('vrroom_graphs', ['vrroomid' => $data->vrroomid, 'version' => $data->version])) {
            $this->log('VR room task graph version ' . $data->version . ' is repeated. Skipping it', backup::LOG_WARNING);
            return;
        }

        $newitemid = $DB->insert_record('vrroom_graphs', $data);
        $this->set_mapping('vrroom_graph', $oldid, $newitemid);
    }

    /**
     * Restore an uploaded room package (its files follow in after_execute(), by the package's new id; its room is
     * checked again there).
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_package($data) {
        global $DB;
        $data = (object)$data;
        $oldid = $data->id;
        unset($data->id);
        $data->vrroomid = $this->get_new_parentid('vrroom');
        // As large as one that can still be read here, without the names of a model's parts that version 0.2.8 kept.
        $manifest = \mod_vrroom\local\packages\package_store::decode((string)($data->manifest ?? ''));
        $data->manifest = json_encode($manifest, \mod_vrroom\local\packages\package_store::JSON_FLAGS);
        if (
            !is_string($data->packageid ?? null)
                || preg_match(\mod_vrroom\local\scene\environment_registry::ROOM_PATTERN, $data->packageid) !== 1
                || !is_string($data->sha256 ?? null) || preg_match('/^[0-9a-f]{64}$/', $data->sha256) !== 1
                || !in_array($data->kind ?? '', ['room', 'exhibit'], true) || !is_array($manifest)
                || !is_array($manifest[$data->kind] ?? null)
        ) {
            $this->log(
                'VR room package "' . s((string)($data->packageid ?? '')) . '" is not valid. Skipping it',
                backup::LOG_WARNING
            );
            return;
        }
        $data->version = \core_text::substr(clean_param((string)($data->version ?? ''), PARAM_NOTAGS), 0, 20);
        $data->title = \core_text::substr(clean_param((string)($data->title ?? ''), PARAM_TEXT), 0, 255);
        $data->userid = (int)$this->get_mappingid('user', (int)($data->userid ?? 0));
        $data->missing = 0;
        $newid = $DB->insert_record('vrroom_packages', $data);
        $this->set_mapping('vrroom_package', $oldid, $newid, true);
        $this->packagemap[(int)$oldid] = (int)$newid;
    }

    /**
     * Restore a slide deck of a screen (its files follow in after_execute(), by the deck's new id).
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_deck($data) {
        global $DB;
        $data = (object)$data;
        $oldid = $data->id;
        unset($data->id);
        $data->vrroomid = $this->get_new_parentid('vrroom');
        $data->screen = (string)($data->screen ?? '');
        if (
            !\mod_vrroom\local\decks\deck_manager::is_screen_name($data->screen)
                || $DB->record_exists('vrroom_decks', ['vrroomid' => $data->vrroomid, 'screen' => $data->screen])
        ) {
            $this->log(
                'VR room slide deck for screen "' . s($data->screen) . '" is not valid or repeated. Skipping it',
                backup::LOG_WARNING
            );
            return;
        }
        $data->title = \core_text::substr(clean_param((string)($data->title ?? ''), PARAM_TEXT), 0, 255);
        $data->pages = max(0, (int)($data->pages ?? 0));
        $data->state = in_array($data->state ?? '', \mod_vrroom\local\decks\deck_manager::STATES, true)
            ? $data->state : 'preparing';
        $data->error = \core_text::substr(clean_param((string)($data->error ?? ''), PARAM_ALPHANUMEXT), 0, 40);
        $data->userid = (int)$this->get_mappingid('user', (int)($data->userid ?? 0));
        $newitemid = $DB->insert_record('vrroom_decks', $data);
        $this->set_mapping('vrroom_deck', $oldid, $newitemid, true);
    }

    /**
     * Restore a question slot.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_slot($data) {
        global $DB;
        $data = (object)$data;
        $oldid = $data->id;
        unset($data->id);
        if (isset($data->slotnumber)) {
            $data->slot = (int)$data->slotnumber;
            unset($data->slotnumber);
        }
        $data->vrroomid = $this->get_new_parentid('vrroom');
        $data->slot = (int)($data->slot ?? 0);
        $data->objectiveid = (string)($data->objectiveid ?? '');
        $data->maxmark = (float)($data->maxmark ?? 1);
        if (!is_finite($data->maxmark) || $data->maxmark <= 0) {
            $data->maxmark = 1.0;
        }

        // A skipped slot maps to 0, so its question reference is skipped too rather than added to the slot before it.
        if ($data->slot < 1 || !preg_match(\mod_vrroom\local\scene\scene_validator::ID_PATTERN, $data->objectiveid)) {
            $this->log('VR room question slot ' . $data->slot . ' is not valid. Skipping it', backup::LOG_WARNING);
            $this->set_mapping('vrroom_slot', $oldid, 0);
            return;
        }
        if ($DB->record_exists('vrroom_slots', ['vrroomid' => $data->vrroomid, 'slot' => $data->slot])) {
            $this->log('VR room question slot ' . $data->slot . ' is repeated. Skipping it', backup::LOG_WARNING);
            $this->set_mapping('vrroom_slot', $oldid, 0);
            return;
        }

        $newitemid = $DB->insert_record('vrroom_slots', $data);
        $this->set_mapping('vrroom_slot', $oldid, $newitemid);
    }

    /**
     * Restore a question reference of a slot.
     *
     * Core's implementation takes the item id from the quiz slot mapping
     * (restore_stepslib.php process_question_reference); ours points at the new vrroom_slots id.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    public function process_question_reference($data) {
        global $DB;
        $data = (object)$data;
        unset($data->id);
        $data->usingcontextid = $this->get_mappingid('context', $data->usingcontextid);
        $data->itemid = $this->get_new_parentid('vrroom_slot');
        if (!$data->itemid) {
            // Its slot was skipped.
            return;
        }
        // A slot's reference, whatever the file says.
        $data->component = 'mod_vrroom';
        $data->questionarea = 'slot';
        $entry = (int)$this->get_mappingid('question_bank_entry', $data->questionbankentryid);
        if (!$entry) {
            $entry = $this->usable_unmapped_entry((int)$data->questionbankentryid);
        }
        if (!$entry) {
            $this->log('VR room question ' . (int)$data->questionbankentryid . ' is not in the backup and cannot be used'
                . ' by the restoring user here. Skipping its question link', backup::LOG_WARNING);
            return;
        }
        $data->questionbankentryid = $entry;
        $unique = ['usingcontextid' => $data->usingcontextid, 'component' => 'mod_vrroom', 'questionarea' => 'slot',
            'itemid' => $data->itemid];
        if ($DB->record_exists('question_references', $unique)) {
            $this->log(
                'VR room slot ' . $data->itemid . ' has more than one question link. Skipping the repeat',
                backup::LOG_WARNING
            );
            return;
        }
        $DB->insert_record('question_references', $data);
    }

    /**
     * A question bank entry the backup refers to but does not contain: kept only when the backup was
     * made on this site and the restoring user may use that question here, as the activity form and
     * the room editor require (bank::validate_entry()).
     *
     * @param int $entryid Question bank entry id from the backup.
     * @return int The same id, or 0 when it cannot be kept.
     */
    private function usable_unmapped_entry(int $entryid): int {
        if ($entryid <= 0) {
            return 0;
        }
        if (!array_key_exists($entryid, $this->usableentries)) {
            $this->usableentries[$entryid] = $this->task->is_samesite()
                && \mod_vrroom\local\questions\bank::validate_entry($entryid, (int)$this->get_courseid()) === null;
        }
        return $this->usableentries[$entryid] ? $entryid : 0;
    }

    /**
     * Restore a student's own settings (a user override): for a student restored with the course, once per student,
     * its time pressure cleaned as the form cleans it.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_override($data) {
        global $DB;
        $data = (object)$data;
        $data->vrroomid = $this->get_new_parentid('vrroom');
        $data->userid = (int)$this->get_mappingid('user', (int)($data->userid ?? 0), 0);
        if (!$data->userid || $DB->record_exists('vrroom_overrides', ['vrroomid' => $data->vrroomid, 'userid' => $data->userid])) {
            return;
        }
        $data->usermodified = (int)$this->get_mappingid('user', (int)($data->usermodified ?? 0), 0);
        $data->timepressure = \mod_vrroom\local\attempt\mechanics::clean_timepressure($data->timepressure ?? null);
        $data->groupalone = empty($data->groupalone) ? 0 : 1;
        $data->timemodified = (int)($data->timemodified ?? 0);
        $oldid = (int)($data->id ?? 0);
        unset($data->id);
        // Mapped, so the override events in the restored logs point at the restored row.
        $this->set_mapping('vrroom_override', $oldid, $DB->insert_record('vrroom_overrides', $data));
    }

    /**
     * Read an attempt; it is inserted when its question usage has been restored.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_attempt($data) {
        global $DB;
        $data = (object)$data;
        $this->currentattempt = null;
        $this->currentattemptid = null;

        $data->vrroomid = $this->get_new_parentid('vrroom');
        if (isset($data->attemptnum)) {
            $data->attempt = (int)$data->attemptnum;
            unset($data->attemptnum);
        }

        $olduserid = $data->userid;
        $data->userid = $this->get_mappingid('user', $olduserid, 0);
        if (!$data->userid) {
            $this->log('Mapped user ID not found for user ' . $olduserid . ', VR room ' . $data->vrroomid .
                ', attempt ' . $data->attempt . '. Skipping VR room attempt', backup::LOG_INFO);
            return;
        }
        $data->attempt = (int)($data->attempt ?? 0);
        $unique = ['vrroomid' => $data->vrroomid, 'userid' => $data->userid, 'attempt' => $data->attempt];
        if ($DB->record_exists('vrroom_attempts', $unique)) {
            $this->log(
                'VR room attempt ' . $data->attempt . ' of user ' . $olduserid . ' is repeated. Skipping it',
                backup::LOG_WARNING
            );
            return;
        }

        $this->currentattempt = clone($data);
    }

    /**
     * Insert the waiting attempt with its new question usage id.
     *
     * @param int $newusageid the new question_usages id
     * @return void
     */
    protected function inform_new_usage_id($newusageid) {
        global $DB;
        $data = $this->currentattempt;
        if ($data === null) {
            return;
        }
        $this->currentattempt = null;

        $oldid = $data->id;
        unset($data->id);
        $data->uniqueid = $newusageid;
        self::clean_attempt($data);

        $newitemid = $DB->insert_record('vrroom_attempts', $data);
        $this->currentattemptid = (int)$newitemid;
        // Logs and events map attempt ids through this.
        $this->set_mapping('vrroom_attempt', $oldid, $newitemid, false);
    }

    /**
     * Keep a restored attempt's values to what the activity itself writes: a known state, a score
     * between 0 and 1, a 0/1 flag and a slot map of numbers to numbers.
     *
     * @param stdClass $data attempt row, changed in place
     * @return void
     */
    private static function clean_attempt(stdClass $data): void {
        $manager = \mod_vrroom\local\attempt\attempt_manager::class;
        $states = [$manager::STATE_INPROGRESS, $manager::STATE_FINISHED, $manager::STATE_FAILED, $manager::STATE_ABANDONED];
        if (!in_array((string)($data->state ?? ''), $states, true)) {
            $data->state = $manager::STATE_ABANDONED;
        }
        // A fail reason is text a room wrote; only a failed attempt keeps one.
        $reason = $data->state === $manager::STATE_FAILED ? trim(clean_param((string)($data->failreason ?? ''), PARAM_TEXT)) : '';
        $data->failreason = $reason === '' ? null : core_text::substr($reason, 0, 255);
        if (isset($data->score) && $data->score !== '' && $data->score !== null) {
            $score = (float)$data->score;
            $data->score = is_finite($score) ? min(1.0, max(0.0, $score)) : null;
        } else {
            $data->score = null;
        }
        $data->requireddone = empty($data->requireddone) ? 0 : 1;
        $data->graphversion = max(0, (int)($data->graphversion ?? 0));
        foreach (['seed', 'dayseed', 'timestart', 'timefinish', 'timedue', 'timemodified'] as $field) {
            $data->$field = max(0, (int)($data->$field ?? 0));
        }
        $slotmap = json_decode((string)($data->slotmap ?? ''), true);
        $clean = [];
        foreach (is_array($slotmap) ? $slotmap : [] as $slot => $usageslot) {
            if (is_numeric($slot) && (int)$slot > 0 && is_numeric($usageslot) && (int)$usageslot > 0) {
                $clean[(string)(int)$slot] = (int)$usageslot;
            }
        }
        $data->slotmap = json_encode((object)$clean);
    }

    /**
     * Restore a painting of the attempt being restored; its strokes follow.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_painting($data) {
        global $DB;
        $this->currentpainting = null;
        if ($this->currentattemptid === null) {
            return;
        }
        $data = (object)$data;
        $canvases = \mod_vrroom\local\scene\room_canvases::class;
        $most = (int)($canvases::SIZE[1] * 10000);
        $ok = preg_match('/^[A-Za-z0-9_-]{1,36}$/D', (string)$data->sceneid) === 1
            && preg_match('/^[A-Za-z0-9_-]{1,64}$/D', (string)$data->canvasid) === 1
            && (int)$data->width > 0 && (int)$data->width <= $most && (int)$data->height > 0 && (int)$data->height <= $most;
        $key = ['attemptid' => $this->currentattemptid, 'sceneid' => $data->sceneid, 'canvasid' => $data->canvasid];
        if (!$ok || $DB->record_exists('vrroom_paintings', $key)) {
            $this->log('VR room painting with values that cannot be. Skipping it', backup::LOG_WARNING);
            return;
        }
        $row = (object)($key + [
            'vrroomid' => $this->get_new_parentid('vrroom'),
            'userid' => $DB->get_field('vrroom_attempts', 'userid', ['id' => $this->currentattemptid]),
            'width' => (int)$data->width,
            'height' => (int)$data->height,
            'ground' => $canvases::is_colour($data->ground) ? $data->ground : $canvases::GROUND,
            'surface' => in_array($data->surface, $canvases::SURFACES, true) ? $data->surface : $canvases::SURFACES[0],
            'strokes' => 0,
            'points' => 0,
            'finished' => empty($data->finished) ? 0 : 1,
            'timecreated' => (int)$data->timecreated,
            'timemodified' => (int)$data->timemodified,
        ]);
        $row->id = $DB->insert_record('vrroom_paintings', $row);
        $this->set_mapping('vrroom_painting', $data->id, $row->id);
        $this->currentpainting = $row;
    }

    /**
     * Restore a stroke of the painting being restored, checked as one that a browser sends.
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_stroke($data) {
        global $DB;
        $painting = $this->currentpainting;
        if ($painting === null || $painting->strokes >= \mod_vrroom\local\scene\room_canvases::MAX_STROKES) {
            return;
        }
        try {
            $stroke = \mod_vrroom\local\painting\strokes::check(
                json_decode((string)((object)$data)->data, true),
                $painting->width,
                $painting->height
            );
        } catch (moodle_exception $e) {
            $this->log('VR room stroke of a painting with values that cannot be. Skipping it', backup::LOG_WARNING);
            return;
        }
        $points = \mod_vrroom\local\painting\strokes::points($stroke, max($painting->width, $painting->height));
        if ($painting->points + $points > \mod_vrroom\local\painting\strokes::MAX_ALL_POINTS) {
            return;
        }
        $DB->insert_record(
            'vrroom_strokes',
            ['paintingid' => $painting->id, 'seq' => $painting->strokes, 'data' => json_encode($stroke)],
            false
        );
        $painting->strokes++;
        $painting->points += $points;
        $DB->update_record('vrroom_paintings', [
            'id' => $painting->id,
            'strokes' => $painting->strokes,
            'points' => $painting->points,
        ]);
    }

    /**
     * Restore a statement of the attempt being restored.
     *
     * Statement ids are unique site-wide; a restore into the same site (course duplication)
     * would collide with the original rows, so a colliding id gets a fresh uuid, as does an id
     * that is not a uuid (the xAPI handler accepts uuids only).
     *
     * @param array|stdClass $data element data
     * @return void
     */
    protected function process_vrroom_event($data) {
        global $DB;
        if ($this->currentattemptid === null) {
            // The attempt was skipped (no mapped user) or has no usage in the backup.
            return;
        }
        $data = (object)$data;
        unset($data->id);
        $data->attemptid = $this->currentattemptid;
        foreach (self::EVENT_LENGTHS as $field => $length) {
            if (isset($data->$field) && core_text::strlen((string)$data->$field) > $length) {
                $this->log(
                    'VR room statement with a ' . $field . ' longer than ' . $length . ' characters. Skipping it',
                    backup::LOG_WARNING
                );
                return;
            }
        }
        // The vocabulary the activity itself writes (vrroom-vocab/1).
        $knownverb = array_key_exists((string)($data->verb ?? ''), \mod_vrroom\local\xapi\iri::VERBS);
        $knowntype = in_array((string)($data->objecttype ?? ''), \mod_vrroom\local\xapi\iri::OBJECT_TYPES, true);
        if (!$knownverb || !$knowntype) {
            $this->log('VR room statement with an unknown verb or object type. Skipping it', backup::LOG_WARNING);
            return;
        }
        $data->clientasserted = empty($data->clientasserted) ? 0 : 1;
        // A piece as the handler accepts one (<id> or <id>#<n>); anything else is dropped.
        $related = (string)($data->relatedid ?? '');
        $data->relatedid = preg_match('/^[A-Za-z0-9_-]{1,64}(#[1-9][0-9]{0,4})?$/D', $related) === 1 ? $related : null;
        $data->resultjson = self::clean_result($data->resultjson ?? null);
        $data->statementid = strtolower((string)($data->statementid ?? ''));
        if (
            preg_match(self::UUID_PATTERN, $data->statementid) !== 1
                || $DB->record_exists('vrroom_events', ['statementid' => $data->statementid])
        ) {
            $data->statementid = strtolower(\core\uuid::generate());
        }
        $DB->insert_record('vrroom_events', $data);
    }

    /**
     * A restored statement result as the activity stores one: a JSON object whose fraction, if any,
     * lies between 0 and 1; anything else is dropped.
     *
     * @param mixed $resultjson stored result
     * @return string|null
     */
    private static function clean_result($resultjson): ?string {
        if ($resultjson === null || $resultjson === '') {
            return null;
        }
        $result = json_decode((string)$resultjson, true);
        if (!is_array($result)) {
            return null;
        }
        if (array_key_exists('fraction', $result)) {
            $fraction = is_numeric($result['fraction']) ? (float)$result['fraction'] : null;
            $result['fraction'] = $fraction !== null && is_finite($fraction) ? min(1.0, max(0.0, $fraction)) : null;
        }
        return json_encode($result, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    /**
     * Restore the file areas, let the template remap the question bank entries named in its
     * stored config, then make sure the restored room is valid.
     *
     * Times are not shifted: attempt times keep their original values (as in Phase 1), so an
     * attempt's deadline stays consistent with its start.
     *
     * @return void
     */
    protected function after_execute() {
        global $DB;
        parent::after_execute();

        $this->add_related_files('mod_vrroom', 'intro', null);
        $this->add_related_files('mod_vrroom', 'models', null);
        $this->add_related_files('mod_vrroom', 'media', null);
        $this->add_related_files('mod_vrroom', 'environment', null);
        $this->add_related_files('mod_vrroom', 'assets', null);
        $this->add_related_files('mod_vrroom', 'decksource', 'vrroom_deck');
        $this->add_related_files('mod_vrroom', 'deckpages', 'vrroom_deck');
        $this->add_related_files('mod_vrroom', 'packages', 'vrroom_package');

        $vrroomid = $this->get_new_parentid('vrroom');
        if (!$vrroomid) {
            return;
        }
        // A deck that was still being prepared is prepared again.
        foreach ($DB->get_records('vrroom_decks', ['vrroomid' => $vrroomid, 'state' => 'preparing'], '', 'id') as $deck) {
            $task = new \mod_vrroom\task\render_deck();
            $task->set_custom_data(['deckid' => (int)$deck->id]);
            \core\task\manager::queue_adhoc_task($task, true);
        }
        $this->check_packages($vrroomid);
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroomid], '*', MUST_EXIST);
        $this->remap_packages($vrroom);
        $this->remap_template_config($vrroom);
        $this->check_room($vrroom);
    }

    /**
     * Check each restored package again, from its original file (a backup could carry a manifest and files no upload ever
     * checked); a package that fails is removed, with a warning. One whose files did not come at all
     * (a backup without files) is taken from the same package on this site, or kept as lost (lost_files).
     *
     * @param int $vrroomid The restored activity.
     * @return void
     */
    protected function check_packages(int $vrroomid): void {
        global $DB;
        $context = \context_module::instance($this->task->get_moduleid());
        $fs = get_file_storage();
        foreach ($DB->get_records('vrroom_packages', ['vrroomid' => $vrroomid]) as $row) {
            $came = !$fs->is_area_empty($context->id, 'mod_vrroom', 'packages', $row->id);
            $errors = $this->check_package($row, $context);
            if ($errors && (!$came || empty($this->task->get_info()->include_files)) && $this->keep_lost($row, $context)) {
                continue;
            }
            if ($errors) {
                $this->log('VR room package "' . s($row->packageid) . '" failed its checks: ' . s(implode('; ', $errors))
                    . '. Removing it', backup::LOG_WARNING);
                $fs->delete_area_files($context->id, 'mod_vrroom', 'packages', $row->id);
                $DB->delete_records('vrroom_packages', ['id' => $row->id]);
                unset($this->packagemap[array_search((int)$row->id, $this->packagemap, true)]);
            }
        }
        \mod_vrroom\local\scene\environment_registry::reset_caches();
    }

    /**
     * Keep a restored package whose files did not come: whole again when this site has the same package, else marked as lost.
     *
     * @param stdClass $row The restored package.
     * @param \context_module $context The activity.
     * @return bool False when its manifest is not one the rooms' names can be read from.
     */
    protected function keep_lost(stdClass $row, \context_module $context): bool {
        try {
            if ($row->kind === 'exhibit') {
                $manifest = \mod_vrroom\local\packages\package_store::decode($row->manifest);
                \mod_vrroom\local\packages\exhibit_view::event_ids('x', $manifest);
            }
        } catch (\Throwable $e) {
            return false;
        }
        \mod_vrroom\local\packages\lost_files::mark((int)$row->id, $context);
        if (!\mod_vrroom\local\packages\lost_files::find((int)$row->id, $context)) {
            $this->log('VR room package "' . s($row->packageid) . '" came without its files', backup::LOG_WARNING);
        }
        return true;
    }

    /**
     * Check a restored package again, whole: its kept original file (/_package/) must be the bytes recorded (SHA-256) and pass
     * the package reader. What was read replaces the manifest and the files the backup had beside it; the site licence chosen
     * when it was uploaded stays.
     *
     * @param stdClass $row The restored package.
     * @param \context_module $context The activity.
     * @return string[] Why it fails, or [].
     * @throws \moodle_exception When the server's disk is full: the restore stops, for the package itself may be good.
     */
    protected function check_package(stdClass $row, \context_module $context): array {
        $read = \mod_vrroom\local\packages\package_store::read_again($row, $context);
        if (!$read['ok']) {
            return array_map(fn($e) => ltrim($e['file'] . ': ' . $e['message'], ': '), $read['errors']) ?: ['not a package'];
        }
        try {
            \mod_vrroom\local\packages\package_store::replace(
                (int)$row->id,
                $read,
                $read['zip'],
                (int)$row->userid,
                $context
            );
        } finally {
            \mod_vrroom\local\packages\package_store::clear_work($read);
        }
        return [];
    }

    /**
     * Point the restored rooms and the template's config at the restored packages' new ids (pkg<old> → pkg<new>).
     *
     * A package the backup does not hold (pkg<old> unmapped) is kept when it is a site library package here (an
     * activity can use one without a copy of its own: the escape template's form offers the library's rooms and keeps
     * their key). Any other would name whatever package has that number on this site, so it becomes NO_PACKAGE: a name
     * of the right shape that resolves to nothing (the room shows as missing).
     *
     * @param stdClass $vrroom The restored vrroom row (templateconfig is updated in place).
     * @return void
     */
    protected function remap_packages(stdClass $vrroom): void {
        global $DB;
        $prefix = \mod_vrroom\local\scene\environment_registry::PACKAGE_PREFIX;
        $map = function (string $pack) use ($prefix): string {
            if (preg_match('/^' . $prefix . '(\d+)$/', $pack, $m) !== 1) {
                return $pack;
            }
            if (isset($this->packagemap[(int)$m[1]])) {
                return $prefix . $this->packagemap[(int)$m[1]];
            }
            $row = \mod_vrroom\local\packages\package_store::get((int)$m[1]);
            return $row && (int)$row->vrroomid === 0 ? $pack : self::NO_PACKAGE;
        };
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id], '', 'id, scenejson') as $row) {
            $scene = json_decode($row->scenejson, true);
            if (!is_array($scene)) {
                continue;
            }
            $changed = false;
            if (($scene['environment']['type'] ?? null) === 'pack' && is_string($scene['environment']['pack'] ?? null)) {
                $pack = $map($scene['environment']['pack']);
                $changed = $pack !== $scene['environment']['pack'];
                $scene['environment']['pack'] = $pack;
            }
            // Exhibits placed in the room.
            foreach (is_array($scene['interactables'] ?? null) ? $scene['interactables'] : [] as $i => $item) {
                if (is_array($item) && ($item['kind'] ?? null) === 'exhibit' && is_string($item['package'] ?? null)) {
                    $scene['interactables'][$i]['package'] = $map($item['package']);
                    $changed = $changed || $scene['interactables'][$i]['package'] !== $item['package'];
                }
            }
            if ($changed) {
                $json = json_encode(\mod_vrroom\local\instance_manager::physics_objects($scene));
                $DB->set_field('vrroom_scenes', 'scenejson', $json, ['id' => $row->id]);
            }
        }
        $config = json_decode((string)$vrroom->templateconfig, true);
        if (is_array($config) && is_string($config['environment'] ?? null) && str_contains($config['environment'], '/')) {
            [$pack, $room] = explode('/', $config['environment'], 2);
            if ($map($pack) === $pack) {
                return;
            }
            $config['environment'] = $map($pack) . '/' . $room;
            $vrroom->templateconfig = json_encode($config, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            $DB->set_field('vrroom', 'templateconfig', $vrroom->templateconfig, ['id' => $vrroom->id]);
        }
    }

    /**
     * Let the template remap the question bank entries named in its stored config.
     *
     * @param stdClass $vrroom The restored vrroom row (templateconfig is updated in place).
     * @return void
     */
    protected function remap_template_config(stdClass $vrroom): void {
        global $DB;
        if ($vrroom->templateconfig === null || $vrroom->templateconfig === '') {
            return;
        }
        $config = json_decode($vrroom->templateconfig, false);
        if (!$config instanceof stdClass) {
            return;
        }
        try {
            $template = \mod_vrroom\local\template\registry::get((string)$vrroom->template);
        } catch (\moodle_exception $e) {
            // The template is not installed on this site: its config stays as it was.
            return;
        }
        $changed = $template->remap_question_entries(
            $config,
            fn(int $old): int => (int)($this->get_mappingid('question_bank_entry', $old)
                ?: $this->usable_unmapped_entry($old))
        );
        if ($changed) {
            // Same flags as instance_manager, so link markers awaiting decoding stay intact.
            $vrroom->templateconfig = json_encode($config, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
            $DB->set_field('vrroom', 'templateconfig', $vrroom->templateconfig, ['id' => $vrroom->id]);
        }
    }

    /**
     * Make sure the restored rooms and the current task graph pass the validators.
     *
     * The graph versions were validated one by one when read. When the activity's graph version
     * names none of them, the activity's own graph copy (vrroom.graphjson) becomes a new version if
     * it is valid, otherwise the latest restored version is used. When the rooms together fail
     * scene_validator::validate_set() or no valid graph is left, the room is rebuilt from its
     * template as the activity form would build it; without a template that compiles, a plain room
     * with no tasks is stored instead. Attempts whose graph version was not restored are moved to
     * the current version, so they can still be replayed.
     *
     * @param stdClass $vrroom The restored vrroom row.
     * @return void
     */
    protected function check_room(stdClass $vrroom): void {
        global $DB;

        // The task graph.
        $versions = $DB->get_records_menu('vrroom_graphs', ['vrroomid' => $vrroom->id], 'version ASC', 'version, graphjson');
        $graphok = isset($versions[(int)$vrroom->graphversion]);
        if (!$graphok && $vrroom->graphjson !== null && $vrroom->graphjson !== '') {
            $graph = json_decode((string)$vrroom->graphjson, true);
            if (is_array($graph) && !\mod_vrroom\local\graph\graph_validator::validate($graph)) {
                $this->log('VR room graph version ' . $vrroom->graphversion . ' was not restored. Storing the ' .
                    'activity\'s current graph as a new version', backup::LOG_WARNING);
                $this->store_graph($vrroom, (string)$vrroom->graphjson);
                $graphok = true;
            }
        }
        if (!$graphok && $versions) {
            $this->log('VR room graph version ' . $vrroom->graphversion . ' was not restored. Using version ' .
                array_key_last($versions), backup::LOG_WARNING);
            $vrroom->graphversion = (int)array_key_last($versions);
            $graphok = true;
        }
        if ($graphok) {
            // The activity's copy of the current graph is the stored version.
            $vrroom->graphjson = $DB->get_field(
                'vrroom_graphs',
                'graphjson',
                ['vrroomid' => $vrroom->id, 'version' => $vrroom->graphversion],
                MUST_EXIST
            );
            $DB->update_record('vrroom', (object)[
                'id' => $vrroom->id,
                'graphjson' => $vrroom->graphjson,
                'graphversion' => $vrroom->graphversion,
            ]);
        }

        // The rooms.
        $scenes = [];
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $vrroom->id], 'sortorder ASC, id ASC') as $row) {
            $scenes[] = json_decode($row->scenejson, true);
        }
        $errors = \mod_vrroom\local\scene\scene_validator::validate_set($scenes);
        if (!$errors && $graphok && !\mod_vrroom\local\packages\lost_files::packages((int)$vrroom->id)) {
            // Not while a package's files are missing: what its room or exhibit has cannot be known then, and the rooms are
            // whole again when it comes. Each part may be valid on its own and still not fit together: the editor's checks.
            $errors = $this->cross_check($vrroom, $scenes);
        }
        if ($errors) {
            $this->log('VR room rooms are not valid (' . reset($errors) . ')', backup::LOG_WARNING);
        }

        if ($errors || !$graphok) {
            if (!$this->rebuild_from_template($vrroom)) {
                $this->store_plain_room($vrroom, (bool)$errors, !$graphok);
            }
        }

        // Attempts played under a graph version that was not restored.
        $moved = $DB->count_records_select(
            'vrroom_attempts',
            'vrroomid = :vrroomid AND graphversion NOT IN (SELECT version FROM {vrroom_graphs} WHERE vrroomid = :vrroomid2)',
            ['vrroomid' => $vrroom->id, 'vrroomid2' => $vrroom->id]
        );
        if ($moved) {
            $this->log('VR room: ' . $moved . ' attempt(s) named a graph version that was not restored. Moving them to ' .
                'version ' . $vrroom->graphversion, backup::LOG_WARNING);
            $DB->execute(
                'UPDATE {vrroom_attempts} SET graphversion = :version
                  WHERE vrroomid = :vrroomid
                        AND graphversion NOT IN (SELECT version FROM {vrroom_graphs} WHERE vrroomid = :vrroomid2)',
                ['version' => $vrroom->graphversion, 'vrroomid' => $vrroom->id, 'vrroomid2' => $vrroom->id]
            );
        }
    }

    /**
     * What the room editor checks before it saves, on the restored activity: the tasks name zones,
     * objects and start points that exist, and the question tasks have their slots. A file the rooms use that was
     * not restored is only logged: the activity's page names it (lost_files), and the rooms stay as they were made.
     *
     * @param stdClass $vrroom The restored vrroom row.
     * @param array $scenes Its decoded rooms, valid as a set.
     * @return string[] Problems; [] = consistent.
     */
    protected function cross_check(stdClass $vrroom, array $scenes): array {
        $graph = json_decode((string)$vrroom->graphjson, true);
        if (!is_array($graph)) {
            return ['the task graph cannot be decoded'];
        }
        $context = \context_module::instance($this->task->get_moduleid());
        $bindings = [];
        foreach (\mod_vrroom\local\questions\slots::get_slots((int)$vrroom->id, $context) as $slot) {
            $bindings[] = [
                'slot' => (int)$slot->slot,
                'questionbankentryid' => (int)$slot->questionbankentryid,
                'maxmark' => round((float)$slot->maxmark, 7),
            ];
        }
        // The activity's id: its own exhibit packages give the parts a task may name (without it only the site library's
        // were looked at, and a task on a part of the activity's exhibit rebuilt the room from its template, 2026-12-16).
        $problems = array_column(\mod_vrroom\local\editor\editor_manager::cross_check_details(
            $scenes,
            $graph,
            $bindings,
            $context,
            (int)$vrroom->id
        ), 'debug');
        $fs = get_file_storage();
        foreach (\mod_vrroom\local\editor\editor_manager::file_refs($scenes) as $ref) {
            $file = $fs->get_file(
                $context->id,
                'mod_vrroom',
                (string)$ref['area'],
                (int)($ref['itemid'] ?? 0),
                (string)($ref['filepath'] ?? '/'),
                (string)$ref['filename']
            );
            if (!$file || $file->is_directory()) {
                $this->log('VR room file "' . s((string)$ref['filename']) . '" was not restored', backup::LOG_WARNING);
            }
        }
        return $problems;
    }

    /**
     * Rebuild the rooms, the task graph and the question slots from the activity's template.
     *
     * The compiled activity is checked as instance_manager checks it before anything is written.
     *
     * @param stdClass $vrroom The restored vrroom row (graphjson and graphversion are updated in place).
     * @return bool False when the template is not installed or does not give a valid room.
     */
    protected function rebuild_from_template(stdClass $vrroom): bool {
        global $DB;
        try {
            $context = context_module::instance($this->task->get_moduleid());
            $template = \mod_vrroom\local\template\registry::get((string)$vrroom->template);
            $config = \mod_vrroom\local\instance_manager::decode_config($vrroom->templateconfig) ?? new stdClass();
            $compiled = $template->compile($config, $context);
        } catch (\Throwable $e) {
            $this->log(
                'VR room cannot be rebuilt from its template ' . $vrroom->template . ' (' . $e->getMessage() . ')',
                backup::LOG_WARNING
            );
            return false;
        }

        $errors = \mod_vrroom\local\scene\scene_validator::validate_set(array_values($compiled->scenes));
        $errors = array_merge($errors, \mod_vrroom\local\graph\graph_validator::validate($compiled->graph));
        $seen = [];
        foreach ($compiled->slots as $binding) {
            $slot = (int)($binding['slot'] ?? 0);
            $objectiveid = (string)($binding['objectiveid'] ?? '');
            if (
                $slot < 1 || isset($seen[$slot]) || (int)($binding['questionbankentryid'] ?? 0) <= 0
                    || !preg_match(\mod_vrroom\local\scene\scene_validator::ID_PATTERN, $objectiveid)
            ) {
                $errors[] = 'question slot ' . $slot . ' is not valid';
            }
            $seen[$slot] = true;
        }
        if ($errors) {
            $this->log(
                'VR room template ' . $vrroom->template . ' gives no valid room (' . reset($errors) . ')',
                backup::LOG_WARNING
            );
            return false;
        }

        if (!$DB->record_exists('vrroom_graphs', ['vrroomid' => $vrroom->id, 'version' => (int)$vrroom->graphversion])) {
            // No valid graph is left: version 0 makes apply_compiled() store the template's graph.
            $vrroom->graphversion = 0;
        }
        \mod_vrroom\local\instance_manager::apply_compiled($vrroom, $context, $compiled);
        $DB->set_field('vrroom', 'customised', 0, ['id' => $vrroom->id]);
        $this->log('VR room rebuilt from its template ' . $vrroom->template, backup::LOG_WARNING);
        return true;
    }

    /**
     * Store a plain room and an empty task graph, for an activity whose template cannot rebuild it.
     *
     * @param stdClass $vrroom The restored vrroom row (graphjson and graphversion are updated in place).
     * @param bool $scenes Replace the rooms.
     * @param bool $graph Store an empty task graph as a new version.
     * @return void
     * @throws restore_step_exception When even the plain room does not validate.
     */
    protected function store_plain_room(stdClass $vrroom, bool $scenes, bool $graph): void {
        global $DB;
        if ($scenes) {
            $preset = \mod_vrroom\local\scene\presets::get('gallery-hall');
            $scene = [
                'schema' => \mod_vrroom\local\scene\scene_validator::SCHEMA,
                'id' => \core\uuid::generate(),
                'name' => trim((string)$vrroom->name) !== '' ? (string)$vrroom->name : 'VR room',
                'environment' => ['type' => 'preset', 'preset' => 'gallery-hall', 'shape' => $preset['shape'] ?? null],
                'spawn' => [['id' => 'start', 'position' => [0, 0, 0], 'yaw' => 0]],
                'zones' => [],
                'props' => [],
                'interactables' => [],
            ];
            $errors = \mod_vrroom\local\scene\scene_validator::validate_set([$scene]);
            if ($errors) {
                throw new restore_step_exception('vrroom_invalid_scene', reset($errors));
            }
            $DB->delete_records('vrroom_scenes', ['vrroomid' => $vrroom->id]);
            $DB->insert_record('vrroom_scenes', (object)[
                'vrroomid' => $vrroom->id,
                'idnumber' => $scene['id'],
                'name' => core_text::substr($scene['name'], 0, 255),
                'sortorder' => 0,
                'scenejson' => json_encode($scene, \mod_vrroom\local\instance_manager::JSON_FLAGS),
                'schemaversion' => \mod_vrroom\local\scene\scene_validator::SCHEMA,
            ]);
            // A plain room is no editor work: a later save of the form may build it from the template.
            $DB->set_field('vrroom', 'customised', 0, ['id' => $vrroom->id]);
            $this->log('VR room rooms replaced by a plain room', backup::LOG_WARNING);
        }
        if ($graph) {
            $empty = ['schema' => \mod_vrroom\local\graph\graph_validator::SCHEMA, 'objectives' => []];
            $this->store_graph($vrroom, json_encode($empty, \mod_vrroom\local\instance_manager::JSON_FLAGS));
            $this->log('VR room task graph replaced by an empty one', backup::LOG_WARNING);
        }
    }

    /**
     * Store a graph as the activity's next graph version and make it the current one.
     *
     * @param stdClass $vrroom The restored vrroom row (graphjson and graphversion are updated in place).
     * @param string $graphjson The graph document.
     * @return void
     */
    protected function store_graph(stdClass $vrroom, string $graphjson): void {
        global $DB;
        $version = (int)$DB->get_field_sql('SELECT MAX(version) FROM {vrroom_graphs} WHERE vrroomid = ?', [$vrroom->id]);
        $version = max($version, (int)$vrroom->graphversion) + 1;
        $DB->insert_record('vrroom_graphs', (object)[
            'vrroomid' => $vrroom->id,
            'version' => $version,
            'graphjson' => $graphjson,
            'timecreated' => time(),
        ]);
        $vrroom->graphjson = $graphjson;
        $vrroom->graphversion = $version;
        $DB->update_record('vrroom', (object)['id' => $vrroom->id, 'graphjson' => $graphjson, 'graphversion' => $version]);
    }
}
