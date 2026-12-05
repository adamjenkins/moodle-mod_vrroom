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

namespace mod_vrroom\external;

use core_external\external_api;
use core_external\external_function_parameters;
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\local\reports;
use mod_vrroom\local\runtime\registry;

/**
 * Report a person in a live room to the activity's teachers (the person menu's Report).
 *
 * The person is named by the peer id the live room shows; the run modes map it to the Moodle user
 * (runtime base::user_of_peer()), so a browser never learns or sends a user id.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class report_person extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'peerid' => new external_value(PARAM_ALPHANUMEXT, 'The reported person\'s peer id in the live room'),
            'reason' => new external_value(PARAM_TEXT, 'What happened (plain text, at most 1000 characters)', VALUE_DEFAULT, ''),
        ]);
    }

    /**
     * Store the report and tell the teachers.
     *
     * @param int $cmid course module id
     * @param string $peerid the reported person's peer id
     * @param string $reason what happened
     * @return array
     */
    public static function execute(int $cmid, string $peerid, string $reason = ''): array {
        global $DB, $USER;
        $params = self::validate_parameters(self::execute_parameters(), ['cmid' => $cmid, 'peerid' => $peerid,
            'reason' => $reason]);
        $cm = get_coursemodule_from_id('vrroom', $params['cmid'], 0, false, MUST_EXIST);
        $context = \context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/vrroom:view', $context);
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);

        $userid = null;
        foreach (registry::get_all() as $runtime) {
            $userid = $runtime->user_of_peer($vrroom, $params['peerid']);
            if ($userid !== null) {
                break;
            }
        }
        if ($userid === null) {
            throw new \moodle_exception('reportunknown', 'mod_vrroom');
        }
        reports::create($vrroom, $cm, $context, (int)$USER->id, $userid, $params['reason']);
        return ['reported' => true];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'reported' => new external_value(PARAM_BOOL, 'Whether the report was stored and sent'),
        ]);
    }
}
