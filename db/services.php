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
 * External functions of mod_vrroom.
 *
 * Browser statements do not have a VR room function: they go through core_xapi_statement_post
 * with component mod_vrroom, handled by \mod_vrroom\xapi\handler.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$functions = [
    'mod_vrroom_start_attempt' => [
        'classname' => \mod_vrroom\external\start_attempt::class,
        'description' => 'Start or resume the current user\'s attempt and return its launch descriptor.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    'mod_vrroom_get_preview' => [
        'classname' => \mod_vrroom\external\get_preview::class,
        'description' => 'Return a preview launch descriptor for teachers; nothing is recorded.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:manage',
    ],
    'mod_vrroom_get_attempts_summary' => [
        'classname' => \mod_vrroom\external\get_attempts_summary::class,
        'description' => 'Return the current user\'s own attempts and final grade, as the activity page shows them.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
    'mod_vrroom_get_attempt_state' => [
        'classname' => \mod_vrroom\external\get_attempt_state::class,
        'description' => 'Return the server evaluation of the current user\'s attempt.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    'mod_vrroom_get_question' => [
        'classname' => \mod_vrroom\external\get_question::class,
        'description' => 'Render an unlocked question of the current user\'s open attempt.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    'mod_vrroom_submit_question' => [
        'classname' => \mod_vrroom\external\submit_question::class,
        'description' => 'Submit a response to a question of the current user\'s open attempt.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    'mod_vrroom_finish_attempt' => [
        'classname' => \mod_vrroom\external\finish_attempt::class,
        'description' => 'Finish the current user\'s open attempt and update grade and completion.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    'mod_vrroom_editor_load' => [
        'classname' => \mod_vrroom\external\editor_load::class,
        'description' => 'Load the room editor document of an activity.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:manage',
    ],
    'mod_vrroom_check_story' => [
        'classname' => \mod_vrroom\external\check_story::class,
        'description' => 'The story checker: the problems of an activity\'s story, saved or as being edited.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:manage',
    ],
    'mod_vrroom_editor_save' => [
        'classname' => \mod_vrroom\external\editor_save::class,
        'description' => 'Validate and save the room editor document of an activity.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:manage',
    ],
    'mod_vrroom_editor_upload_picture' => [
        'classname' => \mod_vrroom\external\editor_upload_picture::class,
        'description' => 'Store a picture dropped on one of the room\'s picture slots in the room editor.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:manage',
    ],
    'mod_vrroom_editor_decks' => [
        'classname' => \mod_vrroom\external\editor_decks::class,
        'description' => 'The slide decks of an activity\'s screens, for the room editor (optionally taking one away).',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:manage',
    ],
    'mod_vrroom_report_person' => [
        'classname' => \mod_vrroom\external\report_person::class,
        'description' => 'Report a person in a live room to the activity\'s teachers.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
    'mod_vrroom_request_hint' => [
        'classname' => \mod_vrroom\external\request_hint::class,
        'description' => 'Reveal the next hint of an objective in the current user\'s open attempt.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    // Painting on a canvas.
    'mod_vrroom_open_painting' => [
        'classname' => \mod_vrroom\external\open_painting::class,
        'description' => 'Read the current user\'s painting on a canvas, for an attempt of their own.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    'mod_vrroom_save_painting' => [
        'classname' => \mod_vrroom\external\save_painting::class,
        'description' => 'Keep strokes of the current user\'s painting, in their own running attempt.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    'mod_vrroom_get_painting' => [
        'classname' => \mod_vrroom\external\get_painting::class,
        'description' => 'Read a painting: one\'s own, or, for those who see the reports, a visitor\'s.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:view, mod/vrroom:viewreports',
    ],
    'mod_vrroom_get_question_view' => [
        'classname' => \mod_vrroom\external\get_question_view::class,
        'description' => 'Return a plain-text view of a true/false or multiple-choice question for in-world panels.',
        'type' => 'read',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:attempt',
    ],
    // The room composer (compose.php, DESIGN-room-composer).
    'mod_vrroom_composer_save' => [
        'classname' => \mod_vrroom\external\composer_save::class,
        'description' => 'Save a room made with the room composer as a room package of the activity.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:manage, mod/vrroom:uploadpackage',
    ],
];
