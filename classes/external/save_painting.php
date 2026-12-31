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
use mod_vrroom\local\attempt\attempt_manager;
use mod_vrroom\local\painting\paintings;

/**
 * Keep strokes of the current user's painting, in their own running attempt.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class save_painting extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'attemptid' => new external_value(PARAM_INT, 'Attempt id'),
            'sceneid' => new external_value(PARAM_ALPHANUMEXT, 'Scene id'),
            'canvasid' => new external_value(PARAM_ALPHANUMEXT, 'Id of the canvas in the scene'),
            'from' => new external_value(PARAM_INT, 'How many of the strokes kept so far stay'),
            'strokes' => new external_value(PARAM_RAW, 'The strokes that follow them, a JSON list'),
            'finished' => new external_value(PARAM_BOOL, 'Whether the visitor says that it is finished', VALUE_DEFAULT, false),
        ]);
    }

    /**
     * Keep the strokes.
     *
     * @param int $attemptid attempt id
     * @param string $sceneid scene id
     * @param string $canvasid canvas id
     * @param int $from how many strokes stay
     * @param string $strokes JSON list
     * @param bool $finished whether it is finished
     * @return array
     */
    public static function execute(
        int $attemptid,
        string $sceneid,
        string $canvasid,
        int $from,
        string $strokes,
        bool $finished = false
    ): array {
        global $USER;
        $params = self::validate_parameters(self::execute_parameters(), [
            'attemptid' => $attemptid,
            'sceneid' => $sceneid,
            'canvasid' => $canvasid,
            'from' => $from,
            'strokes' => $strokes,
            'finished' => $finished,
        ]);
        self::validate_context(helper::context_for_attempt($params['attemptid']));
        [$attempt] = attempt_manager::require_own_open_attempt($params['attemptid'], (int)$USER->id);
        $painting = paintings::save(
            $attempt,
            $params['sceneid'],
            $params['canvasid'],
            $params['from'],
            $params['strokes'],
            $params['finished']
        );
        return ['paintingid' => (int)($painting->id ?? 0), 'kept' => (int)$painting->strokes];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'paintingid' => new external_value(PARAM_INT, 'Painting id; 0 when nothing is kept yet'),
            'kept' => new external_value(PARAM_INT, 'How many strokes are kept now; less than from: some are missing'),
        ]);
    }
}
