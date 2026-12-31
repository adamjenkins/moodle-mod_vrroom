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
use mod_vrroom\local\painting\paintings;

/**
 * Read the current user's painting on a canvas of a room, for an attempt of their own.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class open_painting extends external_api {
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
        ]);
    }

    /**
     * Read the painting; a canvas that keeps a person's painting starts with the last one, and nothing is written yet.
     *
     * @param int $attemptid attempt id
     * @param string $sceneid scene id
     * @param string $canvasid canvas id
     * @return array
     */
    public static function execute(int $attemptid, string $sceneid, string $canvasid): array {
        global $USER;
        $params = self::validate_parameters(
            self::execute_parameters(),
            ['attemptid' => $attemptid, 'sceneid' => $sceneid, 'canvasid' => $canvasid]
        );
        self::validate_context(helper::context_for_attempt($params['attemptid']));
        [$attempt] = helper::require_own_attempt($params['attemptid'], (int)$USER->id);
        $painting = paintings::open($attempt, $params['sceneid'], $params['canvasid']);
        return [
            'paintingid' => (int)($painting->id ?? 0),
            'width' => (int)($painting->width ?? 0),
            'height' => (int)($painting->height ?? 0),
            'finished' => (int)($painting->finished ?? 0) === 1,
            'strokes' => $painting ? paintings::json((int)($painting->copyof ?? $painting->id)) : '[]',
        ];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'paintingid' => new external_value(PARAM_INT, 'Painting id; 0 when nothing has been painted in this attempt'),
            'width' => new external_value(PARAM_INT, 'Width in tenths of a millimetre; 0 when nothing has been painted'),
            'height' => new external_value(PARAM_INT, 'Height in tenths of a millimetre; 0 when nothing has been painted'),
            'finished' => new external_value(PARAM_BOOL, 'Whether the visitor said that it is finished'),
            'strokes' => new external_value(PARAM_RAW, 'The strokes, a JSON list'),
        ]);
    }
}
