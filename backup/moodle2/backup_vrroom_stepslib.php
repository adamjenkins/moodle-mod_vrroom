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
 * Backup structure step for mod_vrroom.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Defines the structure of vrroom.xml.
 *
 * Activity, scenes, every graph version and the question slots (each with its core question
 * reference) always; with user data, attempts with their question usages and statements.
 * Two columns are written under other names so no XML element contains a child of its own
 * name: vrroom_slots.slot as slotnumber and vrroom_attempts.attempt as attemptnum (as mod_quiz).
 */
class backup_vrroom_activity_structure_step extends backup_questions_activity_structure_step {
    /**
     * Build the element tree.
     *
     * @return backup_nested_element
     */
    protected function define_structure() {
        $userinfo = $this->get_setting_value('userinfo');

        $vrroom = new backup_nested_element('vrroom', ['id'], [
            'name', 'intro', 'introformat', 'runtime', 'template', 'templateconfig', 'graphjson',
            'graphversion', 'grade', 'grademethod', 'maxattempts', 'questionmode', 'retrypenalty', 'completionobjectives',
            'customised', 'livemode', 'livemaxusers', 'liverooms', 'livevideo', 'presenters', 'stagevoice', 'livedance',
            'allowfly', 'allowrun', 'allownoclip', 'allowpoke', 'teachermute', 'onetoone', 'timepressure', 'failgrade',
            'failretry', 'startmood', 'daycycle', 'weather', 'characterai', 'characterhint',
            'timecreated', 'timemodified',
        ]);

        $scenes = new backup_nested_element('scenes');
        $scene = new backup_nested_element('scene', ['id'], [
            'idnumber', 'name', 'sortorder', 'scenejson', 'schemaversion',
        ]);

        $graphs = new backup_nested_element('graphs');
        $graph = new backup_nested_element('graph', ['id'], [
            'version', 'graphjson', 'timecreated',
        ]);

        $slots = new backup_nested_element('slots');
        $slot = new backup_nested_element('slot', ['id'], [
            'slotnumber', 'objectiveid', 'maxmark',
        ]);
        // The reference's itemid is the slot id, read from the parent element (as quiz_slots).
        $this->add_question_references($slot, 'mod_vrroom', 'slot');

        // Slide decks of the rooms' screens (teacher content: kept without user data too; the uploader as a user id).
        $decks = new backup_nested_element('decks');
        $deck = new backup_nested_element('deck', ['id'], [
            'screen', 'title', 'pages', 'state', 'error', 'userid', 'timecreated', 'timemodified',
        ]);

        // Uploaded room packages (.vrpack) the activity keeps its own copy of (teacher content, kept without user data).
        $packages = new backup_nested_element('packages');
        $package = new backup_nested_element('package', ['id'], [
            'packageid', 'version', 'kind', 'title', 'sha256', 'manifest', 'userid', 'timecreated',
        ]);

        $attempts = new backup_nested_element('attempts');
        $attempt = new backup_nested_element('attempt', ['id'], [
            'userid', 'attemptnum', 'state', 'failreason', 'uniqueid', 'slotmap', 'graphversion', 'score',
            'requireddone', 'seed', 'dayseed', 'timestart', 'timefinish', 'timedue', 'timemodified',
        ]);
        // Added before the statements, so each usage precedes its attempt's events in the XML
        // and the restored attempt exists (it is inserted with its new usage id) before them.
        $this->add_question_usages($attempt, 'uniqueid');

        $overrides = new backup_nested_element('overrides');
        $override = new backup_nested_element('override', ['id'], ['userid', 'timepressure', 'groupalone', 'usermodified',
            'timemodified']);

        $events = new backup_nested_element('events');
        $event = new backup_nested_element('event', ['id'], [
            'statementid', 'verb', 'objecttype', 'sceneid', 'objectid', 'relatedid', 'resultjson',
            'clientasserted', 'timestamp', 'timecreated',
        ]);

        $paintings = new backup_nested_element('paintings');
        $painting = new backup_nested_element('painting', ['id'], [
            'sceneid', 'canvasid', 'width', 'height', 'ground', 'surface', 'finished', 'timecreated', 'timemodified',
        ]);
        $strokes = new backup_nested_element('painting_strokes');
        $stroke = new backup_nested_element('painting_stroke', ['id'], ['seq', 'data']);

        // Build the tree.
        $vrroom->add_child($scenes);
        $scenes->add_child($scene);
        $vrroom->add_child($graphs);
        $graphs->add_child($graph);
        $vrroom->add_child($slots);
        $slots->add_child($slot);
        $vrroom->add_child($decks);
        $decks->add_child($deck);
        $vrroom->add_child($packages);
        $packages->add_child($package);
        $vrroom->add_child($attempts);
        $attempts->add_child($attempt);
        $vrroom->add_child($overrides);
        $overrides->add_child($override);
        $attempt->add_child($events);
        $events->add_child($event);
        $attempt->add_child($paintings);
        $paintings->add_child($painting);
        $painting->add_child($strokes);
        $strokes->add_child($stroke);
        // A character brain's data of the attempt (a conversation with an AI character), after its events: the brain's
        // backup_vrroomcharacter_<name>_subplugin::define_attempt_subplugin_structure().
        // Only where the type is registered (mod/vrroom/character/ present): core throws incorrect_subplugin_type otherwise.
        if (\mod_vrroom\local\character\host::type_registered()) {
            $this->add_subplugin_structure('vrroomcharacter', $attempt, true);
        }

        // Sources.
        $vrroom->set_source_table('vrroom', ['id' => backup::VAR_ACTIVITYID]);
        $scene->set_source_table('vrroom_scenes', ['vrroomid' => backup::VAR_PARENTID], 'sortorder ASC, id ASC');
        $graph->set_source_table('vrroom_graphs', ['vrroomid' => backup::VAR_PARENTID], 'version ASC');
        $slot->set_source_table('vrroom_slots', ['vrroomid' => backup::VAR_PARENTID], 'slot ASC');
        $slot->set_source_alias('slot', 'slotnumber');
        $deck->set_source_table('vrroom_decks', ['vrroomid' => backup::VAR_PARENTID], 'id ASC');
        $package->set_source_table('vrroom_packages', ['vrroomid' => backup::VAR_PARENTID], 'id ASC');

        if ($userinfo) {
            $attempt->set_source_table('vrroom_attempts', ['vrroomid' => backup::VAR_PARENTID], 'id ASC');
            $attempt->set_source_alias('attempt', 'attemptnum');
            $event->set_source_table('vrroom_events', ['attemptid' => backup::VAR_PARENTID], 'id ASC');
            $painting->set_source_table('vrroom_paintings', ['attemptid' => backup::VAR_PARENTID], 'id ASC');
            $stroke->set_source_table('vrroom_strokes', ['paintingid' => backup::VAR_PARENTID], 'seq ASC');
            // Students' own settings (user overrides): user data, as a quiz's user overrides are.
            $override->set_source_table('vrroom_overrides', ['vrroomid' => backup::VAR_PARENTID], 'id ASC');
        }

        // Id annotations.
        $attempt->annotate_ids('user', 'userid');
        $override->annotate_ids('user', 'userid');
        $override->annotate_ids('user', 'usermodified');
        $deck->annotate_ids('user', 'userid');
        $package->annotate_ids('user', 'userid');

        // File annotations (none of these areas is keyed by an element id).
        $vrroom->annotate_files('mod_vrroom', 'intro', null);
        $vrroom->annotate_files('mod_vrroom', 'models', null);
        $vrroom->annotate_files('mod_vrroom', 'media', null);
        $vrroom->annotate_files('mod_vrroom', 'environment', null);
        $vrroom->annotate_files('mod_vrroom', 'assets', null);
        // A deck's files are keyed by the deck's id.
        $deck->annotate_files('mod_vrroom', 'decksource', 'id');
        $deck->annotate_files('mod_vrroom', 'deckpages', 'id');
        $package->annotate_files('mod_vrroom', 'packages', 'id');

        // Without "Include files" the rooms' own files stay behind: say so in the backup's log.
        $this->warn_without_files();

        return $this->prepare_activity_structure($vrroom);
    }

    /**
     * Log a warning when "Include files" is off and the activity has files its rooms need.
     *
     * @return void
     */
    protected function warn_without_files(): void {
        global $DB;
        if ($this->get_setting_value('files')) {
            return;
        }
        [$in, $params] = $DB->get_in_or_equal(
            ['packages', 'deckpages', 'models', 'media', 'environment', 'assets'],
            SQL_PARAMS_NAMED
        );
        $params += ['contextid' => $this->task->get_contextid(), 'folder' => '.'];
        $select = "contextid = :contextid AND component = 'mod_vrroom' AND filearea {$in} AND filename <> :folder";
        if ($DB->record_exists_select('files', $select, $params)) {
            $name = $DB->get_field('vrroom', 'name', ['id' => $this->task->get_activityid()]);
            $this->log(get_string('backupwithoutfiles', 'mod_vrroom', $name), backup::LOG_WARNING);
        }
    }
}
