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
use mod_vrroom\output\report_overview;

/**
 * Read a painting: one's own, or that of somebody whose attempts one may see in the report.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class get_painting extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'paintingid' => new external_value(PARAM_INT, 'Painting id'),
        ]);
    }

    /**
     * Read the painting.
     *
     * @param int $paintingid painting id
     * @return array
     */
    public static function execute(int $paintingid): array {
        global $DB, $USER;
        $params = self::validate_parameters(self::execute_parameters(), ['paintingid' => $paintingid]);
        $painting = $DB->get_record(paintings::TABLE, ['id' => $params['paintingid']]);
        if (!$painting) {
            throw new \moodle_exception('errornopainting', 'mod_vrroom');
        }
        // Whose it is and where it belongs is the attempt's word, never the request's.
        self::validate_context(helper::context_for_attempt((int)$painting->attemptid));
        $attempt = attempt_manager::get_attempt((int)$painting->attemptid);
        [$vrroom, $cm, $context] = attempt_manager::load_activity($attempt);
        if ((int)$attempt->userid === (int)$USER->id) {
            require_capability('mod/vrroom:view', $context);
        } else {
            require_capability('mod/vrroom:viewreports', $context);
            report_overview::require_attempt_in_groups(get_course($vrroom->course), $cm, $attempt);
            \mod_vrroom\event\painting_viewed::create([
                'objectid' => $painting->id,
                'relateduserid' => (int)$attempt->userid,
                'context' => $context,
                'other' => ['attemptid' => (int)$attempt->id],
            ])->trigger();
        }
        $user = \core_user::get_user((int)$attempt->userid);
        return [
            'width' => (int)$painting->width,
            'height' => (int)$painting->height,
            'ground' => (string)$painting->ground,
            'surface' => (string)$painting->surface,
            'title' => paintings::names((int)$vrroom->id, $context)["{$painting->sceneid} {$painting->canvasid}"]
                ?? get_string('painting', 'mod_vrroom'),
            'by' => $user ? fullname($user, has_capability('moodle/site:viewfullnames', $context)) : '',
            'strokes' => paintings::json((int)$painting->id),
        ];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'width' => new external_value(PARAM_INT, 'Width in tenths of a millimetre'),
            'height' => new external_value(PARAM_INT, 'Height in tenths of a millimetre'),
            'ground' => new external_value(PARAM_RAW, 'Colour of the ground, #rrggbb'),
            'surface' => new external_value(PARAM_ALPHA, 'canvas, paper or board'),
            'title' => new external_value(PARAM_RAW, 'What the canvas is called, plain text (shown with textContent)'),
            'by' => new external_value(PARAM_RAW, 'Who painted it, plain text (shown with textContent)'),
            'strokes' => new external_value(PARAM_RAW, 'The strokes, a JSON list'),
        ]);
    }
}
