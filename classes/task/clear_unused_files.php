<?php
// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

namespace mod_vrroom\task;

use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\unused_files;

/**
 * Once a day: delete the room files and editor uploads no activity has used for thirty days (unused_files).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class clear_unused_files extends \core\task\scheduled_task {
    /**
     * Task name shown to administrators.
     *
     * @return string
     */
    public function get_name() {
        return get_string('taskclearunused', 'mod_vrroom');
    }

    /**
     * Look at every activity that has room files, uploads or notes about them.
     *
     * @return void
     */
    public function execute() {
        global $DB;
        $activities = $DB->get_records_sql(
            "SELECT cm.id, cm.instance
               FROM {course_modules} cm
               JOIN {modules} m ON m.id = cm.module AND m.name = :modname
               JOIN {context} ctx ON ctx.instanceid = cm.id AND ctx.contextlevel = :level
              WHERE cm.deletioninprogress = 0
                    AND (EXISTS (SELECT 1 FROM {vrroom_packages} p WHERE p.vrroomid = cm.instance)
                         OR EXISTS (SELECT 1 FROM {vrroom_unused} u WHERE u.vrroomid = cm.instance)
                         OR EXISTS (SELECT 1 FROM {files} f
                                     WHERE f.contextid = ctx.id AND f.component = :component AND f.filearea = :filearea))
           ORDER BY cm.id",
            ['modname' => 'vrroom', 'level' => CONTEXT_MODULE, 'component' => 'mod_vrroom',
                'filearea' => editor_manager::ASSET_AREA]
        );
        $removed = 0;
        foreach ($activities as $cm) {
            try {
                $removed += unused_files::clear((int)$cm->instance, \context_module::instance($cm->id));
            } catch (\Throwable $e) {
                mtrace('VR room: could not clear the unused files of course module ' . (int)$cm->id . ': ' . $e->getMessage());
            }
        }
        if ($removed > 0) {
            mtrace('VR room: ' . $removed . ' files unused for thirty days deleted.');
        }
    }
}
