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
use core_external\external_multiple_structure;
use core_external\external_single_structure;
use core_external\external_value;
use mod_vrroom\local\decks\deck_manager;

/**
 * The slide decks of an activity's screens, for the room editor (with a deck to take away first, optionally).
 *
 * The editor asks for them while a deck is being prepared (every few seconds), and to remove a screen's deck.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
class editor_decks extends external_api {
    /**
     * Parameters.
     *
     * @return external_function_parameters
     */
    public static function execute_parameters(): external_function_parameters {
        return new external_function_parameters([
            'cmid' => new external_value(PARAM_INT, 'Course module id'),
            'remove' => new external_value(PARAM_ALPHANUMEXT, 'A screen whose deck is taken away first', VALUE_DEFAULT, ''),
        ]);
    }

    /**
     * The decks (after taking one away, when asked).
     *
     * @param int $cmid course module id
     * @param string $remove screen name, or ''
     * @return array
     */
    public static function execute(int $cmid, string $remove = ''): array {
        global $DB;
        $params = self::validate_parameters(self::execute_parameters(), ['cmid' => $cmid, 'remove' => $remove]);
        [, $cm] = get_course_and_cm_from_cmid($params['cmid'], 'vrroom');
        $context = \context_module::instance($cm->id);
        self::validate_context($context);
        require_capability('mod/vrroom:manage', $context);
        $vrroom = $DB->get_record('vrroom', ['id' => $cm->instance], '*', MUST_EXIST);
        if ($params['remove'] !== '') {
            deck_manager::delete($vrroom, $context, $params['remove']);
        }
        $decks = [];
        foreach (deck_manager::get_decks((int)$vrroom->id) as $deck) {
            $decks[] = deck_manager::describe($deck, $context);
        }
        return ['decks' => $decks];
    }

    /**
     * Return structure.
     *
     * @return external_single_structure
     */
    public static function execute_returns(): external_single_structure {
        return new external_single_structure([
            'decks' => new external_multiple_structure(new external_single_structure([
                'id' => new external_value(PARAM_INT, 'Deck id'),
                'screen' => new external_value(PARAM_ALPHANUMEXT, 'Screen slot name'),
                'title' => new external_value(PARAM_TEXT, 'Uploaded file name(s)'),
                'state' => new external_value(PARAM_ALPHA, 'preparing, ready or failed'),
                'error' => new external_value(PARAM_TEXT, 'Why it failed, or empty'),
                'pages' => new external_value(PARAM_INT, 'Number of pages'),
                'pageurl' => new external_value(PARAM_RAW, 'Page URL with {n} for the page number, or empty'),
            ])),
        ]);
    }
}
