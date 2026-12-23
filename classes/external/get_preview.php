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

namespace mod_vrroom\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\local\editor\editor_manager;
use mod_vrroom\local\runtime\registry;

/**
 * Launch descriptor for a teacher preview (no attempt, nothing recorded).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_preview extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            // Raw: JSON, decoded and checked whole before anything of it is used (editor_manager::draft()).
            'documentjson' => new external_value(
                PARAM_RAW,
                'Unsaved room editor document (vrroom-editdoc/1) to preview instead of what is stored; never stored',
                VALUE_DEFAULT,
                ''
            ),
        ]);
    }

    /**
     * Build the preview launch.
     *
     * @param int $cmid course module id
     * @param string $documentjson unsaved edits to preview (the room editor's draft), or '' for what is stored
     * @return array
     */
    public static function execute(int $cmid, string $documentjson = ''): array {
        global $DB, $USER;
        ['cmid' => $cmid, 'documentjson' => $documentjson] = self::validate_parameters(
            self::execute_parameters(),
            ['cmid' => $cmid, 'documentjson' => $documentjson]
        );

        [, $cm] = get_course_and_cm_from_cmid($cmid, 'vrroom');
        $context = \context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/vrroom:manage', $context);

        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        // A draft is checked as the editor's save checks it (mod/vrroom:manage, checked above as editor_save checks it)
        // and only previewed: nothing of it is stored.
        $draft = $documentjson !== '' ? editor_manager::draft($cm, $context, $vrroom, $documentjson) : null;
        $runtime = registry::get((string)$vrroom->runtime);
        $readiness = $runtime->readiness();
        if (!$readiness->ready) {
            throw new \moodle_exception('runtimenotready', 'mod_vrroom', '', s($readiness->message));
        }
        try {
            // A run mode that cannot preview a draft previews what is stored (its launch says previewdraft: false).
            $descriptor = $draft !== null && $runtime->supports_draft_preview()
                ? $runtime->preview_draft($cm, $USER, $draft) : $runtime->preview($cm, $USER);
        } catch (\coding_exception $e) {
            throw new \moodle_exception('errornopreview', 'mod_vrroom');
        }
        return ['launchjson' => json_encode($descriptor->to_array())];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'launchjson' => new external_value(PARAM_RAW, 'JSON launch descriptor'),
        ]);
    }
}
