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
 * Uninstall steps for mod_vrroom.
 *
 * Core drops the plugin's tables and its file areas go with the module contexts. What core does
 * not remove is data VR room keeps in core tables: question usages, question references, xAPI
 * states and its user preferences, plus the glb file type the plugin registered at install.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Remove VR room's rows from core tables.
 *
 * @return bool
 */
function xmldb_vrroom_uninstall(): bool {
    global $CFG, $DB;
    require_once($CFG->dirroot . '/question/engine/lib.php');

    // Question usages of every attempt. The ids are read first, so the delete never selects
    // from the table it deletes from.
    $qubaids = $DB->get_fieldset_select('question_usages', 'id', 'component = :component', ['component' => 'mod_vrroom']);
    foreach (array_chunk($qubaids, 500) as $chunk) {
        question_engine::delete_questions_usage_by_activities(new qubaid_list($chunk));
    }

    // Slot references; core never deletes a module's references for it.
    $DB->delete_records('question_references', ['component' => 'mod_vrroom']);

    // Resume positions stored in the core xAPI state store.
    try {
        \core_xapi\handler::create('mod_vrroom')->wipe_states();
    } catch (\Throwable $e) {
        $DB->delete_records('xapi_states', ['component' => 'mod_vrroom']);
    }

    // The plugin's user preferences (core's uninstall leaves them); the names privacy declares.
    [$insql, $params] = $DB->get_in_or_equal(
        ['mod_vrroom_controlsseen', 'mod_vrroom_invertx', 'mod_vrroom_inverty', 'mod_vrroom_locky', 'mod_vrroom_movement',
            'mod_vrroom_followview']
    );
    $DB->delete_records_select('user_preferences', "name $insql", $params);
    // And the story problems teachers dismissed, one preference per activity (mod_vrroom_storydismissed_<cmid>).
    $like = $DB->sql_like_escape(\mod_vrroom\local\story\dismissals::PREFIX) . '%';
    $DB->delete_records_select('user_preferences', $DB->sql_like('name', ':name'), ['name' => $like]);

    // The glb file type, only when this plugin added it.
    if (get_config('mod_vrroom', 'addedglbtype')) {
        try {
            \core_filetypes::delete_type('glb');
        } catch (\Throwable $e) {
            debugging('Could not remove the glb file type: ' . $e->getMessage(), DEBUG_DEVELOPER);
        }
    }

    return true;
}
