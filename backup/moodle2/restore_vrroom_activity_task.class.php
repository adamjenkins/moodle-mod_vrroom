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
 * Restore task for mod_vrroom.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

require_once($CFG->dirroot . '/mod/vrroom/backup/moodle2/restore_vrroom_stepslib.php');

/**
 * Provides the steps to restore one VR room activity.
 */
class restore_vrroom_activity_task extends restore_activity_task {
    /**
     * No specific settings for this activity.
     *
     * @return void
     */
    protected function define_my_settings() {
    }

    /**
     * One structure step.
     *
     * @return void
     */
    protected function define_my_steps() {
        $this->add_step(new restore_vrroom_activity_structure_step('vrroom_structure', 'vrroom.xml'));
    }

    /**
     * Once the whole course is restored: a condition that waits on a course activity ({activity: cmid}) waits on the
     * restored copy of it, wherever it stands (a house rule's until and from, a person's dialogue starts, a screen's
     * entries, a rule's when in every version of the tasks, at any depth of not, all and any: id_paths). An activity
     * the backup did not hold keeps its id (the same course when duplicating; elsewhere it is never met, and the editor
     * shows it as no longer in the course). A scene or a version of the tasks with no such condition is not written again.
     * The settings name the questions the slots use.
     *
     * @return void
     */
    public function after_restore() {
        global $DB;
        $vrroomid = (int)$this->get_activityid();
        $restoreid = $this->get_restoreid();
        $this->follow_original_questions($vrroomid);
        $cmid = function ($old) use ($restoreid) {
            if (!is_int($old)) {
                return $old;
            }
            $map = restore_dbops::get_backup_ids_record($restoreid, 'course_module', $old);
            return $map && (int)$map->newitemid > 0 ? (int)$map->newitemid : $old;
        };
        $scene = \mod_vrroom\local\scene\id_paths::SCENE;
        $graph = \mod_vrroom\local\scene\id_paths::GRAPH;
        $places = [
            ['vrroom_scenes', 'scenejson', $scene, ['vrroomid' => $vrroomid]],
            ['vrroom_graphs', 'graphjson', $graph, ['vrroomid' => $vrroomid]],
            ['vrroom', 'graphjson', $graph, ['id' => $vrroomid]],
        ];
        foreach ($places as [$table, $field, $type, $where]) {
            foreach ($DB->get_records($table, $where, '', "id, {$field}") as $row) {
                $doc = json_decode((string)$row->{$field}, true);
                if (!is_array($doc)) {
                    continue;
                }
                $mapped = \mod_vrroom\local\scene\id_paths::map($doc, $type, ['activity' => $cmid]);
                if ($mapped !== $doc) {
                    $json = json_encode($mapped, \mod_vrroom\local\instance_manager::JSON_FLAGS);
                    $DB->set_field($table, $field, $json, ['id' => $row->id]);
                }
            }
        }
    }

    /**
     * Questions in a bank the backup did not hold, on the site it was made on: core has by now pointed the slots back at the
     * original questions and cleared their temporary copies away (restore_move_module_questions_categories). The room's
     * settings still name the copies; they name what the slots use.
     *
     * @param int $vrroomid The restored activity.
     * @return void
     */
    private function follow_original_questions(int $vrroomid): void {
        global $DB;
        $vrroom = $DB->get_record('vrroom', ['id' => $vrroomid], 'id, template, templateconfig');
        $config = $vrroom ? json_decode((string)$vrroom->templateconfig) : null;
        if (!$config instanceof stdClass) {
            return;
        }
        $used = $DB->get_fieldset_sql(
            "SELECT DISTINCT qr.questionbankentryid
               FROM {question_references} qr
               JOIN {vrroom_slots} s ON s.id = qr.itemid
              WHERE qr.component = :component AND qr.questionarea = :area AND s.vrroomid = :vrroomid",
            ['component' => 'mod_vrroom', 'area' => 'slot', 'vrroomid' => $vrroomid]
        );
        // The number of each original's copy => the original.
        $originals = [];
        foreach ($used as $entryid) {
            $copy = restore_dbops::get_backup_ids_record($this->get_restoreid(), 'question_bank_entry', $entryid);
            if ($copy && (int)$copy->newitemid > 0) {
                $originals[(int)$copy->newitemid] = (int)$entryid;
            }
        }
        // A copy that a slot does use stays.
        $originals = array_diff_key($originals, array_flip($used));
        if (!$originals) {
            return;
        }
        try {
            $template = \mod_vrroom\local\template\registry::get((string)$vrroom->template);
        } catch (\moodle_exception $e) {
            // The template is not installed on this site: its settings stay as they were.
            return;
        }
        if ($template->remap_question_entries($config, fn(int $id): int => $originals[$id] ?? $id)) {
            $DB->set_field(
                'vrroom',
                'templateconfig',
                json_encode($config, \mod_vrroom\local\instance_manager::JSON_FLAGS),
                ['id' => $vrroomid]
            );
        }
    }

    /**
     * Content that the link decoder processes.
     *
     * Backup encodes links in every text it writes, so the JSON columns that can hold teacher
     * text (station texts in the template config, hotspot texts in scenes) are decoded too.
     *
     * @return restore_decode_content[]
     */
    public static function define_decode_contents() {
        return [
            new restore_decode_content('vrroom', ['intro', 'templateconfig', 'graphjson'], 'vrroom'),
            new restore_decode_content('vrroom_scenes', ['scenejson'], 'vrroom_scene'),
            new restore_decode_content('vrroom_graphs', ['graphjson'], 'vrroom_graph'),
        ];
    }

    /**
     * Link decoding rules.
     *
     * @return restore_decode_rule[]
     */
    public static function define_decode_rules() {
        return [
            new restore_decode_rule('VRROOMVIEWBYID', '/mod/vrroom/view.php?id=$1', 'course_module'),
            new restore_decode_rule('VRROOMINDEX', '/mod/vrroom/index.php?id=$1', 'course'),
        ];
    }

    /**
     * Restore log rules for the activity (legacy log entries).
     *
     * @return restore_log_rule[]
     */
    public static function define_restore_log_rules() {
        return [
            new restore_log_rule('vrroom', 'add', 'view.php?id={course_module}', '{vrroom}'),
            new restore_log_rule('vrroom', 'update', 'view.php?id={course_module}', '{vrroom}'),
            new restore_log_rule('vrroom', 'view', 'view.php?id={course_module}', '{vrroom}'),
        ];
    }

    /**
     * Restore log rules for the course (legacy log entries not linked to an instance).
     *
     * @return restore_log_rule[]
     */
    public static function define_restore_log_rules_for_course() {
        return [
            new restore_log_rule('vrroom', 'view all', 'index.php?id={course}', null),
        ];
    }
}
