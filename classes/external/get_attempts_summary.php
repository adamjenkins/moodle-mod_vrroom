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

use context_module;
use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\output\attempts_summary;

/**
 * The current user's own attempts and final grade at an activity, as its page shows them: the room draws the table again
 * when an attempt ends in place. Only the caller's own attempts; the activity page's checks (login, view).
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_attempts_summary extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
        ]);
    }

    /**
     * The current user's attempts summary.
     *
     * @param int $cmid course module id
     * @return array hasattempts, attempts, finalgrade
     */
    public static function execute(int $cmid): array {
        global $DB, $USER;
        ['cmid' => $cmid] = self::validate_parameters(self::execute_parameters(), ['cmid' => $cmid]);
        [, $cm] = get_course_and_cm_from_cmid($cmid, 'vrroom');
        $context = context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/vrroom:view', $context);
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        return attempts_summary::for_user($vrroom, $context, (int)$USER->id);
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'hasattempts' => new external_value(PARAM_BOOL, 'Whether there are attempts to list'),
            'attempts' => new external_multiple_structure(new external_single_structure([
                'attempt' => new external_value(PARAM_INT, 'Attempt number'),
                'state' => new external_value(PARAM_TEXT, 'State, said as on the page'),
                'score' => new external_value(PARAM_TEXT, 'Score, or -'),
                'grade' => new external_value(PARAM_TEXT, 'Grade, or -'),
                'timefinish' => new external_value(PARAM_TEXT, 'When it finished, or -'),
            ])),
            'finalgrade' => new external_value(PARAM_TEXT, 'The final grade line, or empty'),
        ]);
    }
}
