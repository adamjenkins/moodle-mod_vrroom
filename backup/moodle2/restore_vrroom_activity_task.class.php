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
     * Once the whole course is restored: a house rule that waits on a course activity ({activity: cmid}) waits on the
     * restored copy of it. An activity the backup did not hold keeps its id (the same course when duplicating; elsewhere
     * it is never met, and the editor shows it as no longer in the course).
     *
     * @return void
     */
    public function after_restore() {
        global $DB;
        $vrroomid = (int)$this->get_activityid();
        foreach ($DB->get_records('vrroom_scenes', ['vrroomid' => $vrroomid], '', 'id, scenejson') as $row) {
            $scene = json_decode((string)$row->scenejson, true);
            if (!is_array($scene) || !is_array($scene['houserules'] ?? null)) {
                continue;
            }
            $changed = false;
            foreach ($scene['houserules'] as $r => $rule) {
                foreach (is_array($rule['until'] ?? null) ? $rule['until'] : [] as $c => $condition) {
                    if (!is_array($condition) || !is_int($condition['activity'] ?? null)) {
                        continue;
                    }
                    $map = restore_dbops::get_backup_ids_record($this->get_restoreid(), 'course_module', $condition['activity']);
                    if ($map && (int)$map->newitemid > 0 && (int)$map->newitemid !== $condition['activity']) {
                        $scene['houserules'][$r]['until'][$c]['activity'] = (int)$map->newitemid;
                        $changed = true;
                    }
                }
            }
            if ($changed) {
                $DB->set_field(
                    'vrroom_scenes',
                    'scenejson',
                    json_encode($scene, \mod_vrroom\local\instance_manager::JSON_FLAGS),
                    ['id' => $row->id]
                );
            }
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
