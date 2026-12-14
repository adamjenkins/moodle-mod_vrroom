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
 * Web services of the VR room built-in viewer run mode (live room signalling).
 *
 * @package    vrroomruntime_builtin
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

defined('MOODLE_INTERNAL') || die();

$functions = [
    'vrroomruntime_builtin_live_join' => [
        'classname' => \vrroomruntime_builtin\external\live_join::class,
        'description' => 'Join or start a live room of a VR room activity (or of the user\'s group) and return the people in it.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
    'vrroomruntime_builtin_live_poll' => [
        'classname' => \vrroomruntime_builtin\external\live_poll::class,
        'description' => 'Keep a live room presence alive and collect the connection messages addressed to it.',
        'type' => 'write',
        'ajax' => true,
        'readonlysession' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
    'vrroomruntime_builtin_room_state' => [
        'classname' => \vrroomruntime_builtin\external\room_state::class,
        'description' => 'The server\'s replay of the live room the caller\'s own attempt is in, for a browser that drives it.',
        'type' => 'read',
        'ajax' => true,
        'readonlysession' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
    'vrroomruntime_builtin_live_rooms' => [
        'classname' => \vrroomruntime_builtin\external\live_rooms::class,
        'description' => 'List the live rooms of a VR room activity (or of one of the user\'s groups) with their occupancy.',
        'type' => 'read',
        'ajax' => true,
        'readonlysession' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
    'vrroomruntime_builtin_live_send' => [
        'classname' => \vrroomruntime_builtin\external\live_send::class,
        'description' => 'Pass connection messages to other people in the same live room.',
        'type' => 'write',
        'ajax' => true,
        'readonlysession' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
    'vrroomruntime_builtin_live_remove' => [
        'classname' => \vrroomruntime_builtin\external\live_remove::class,
        'description' => 'A teacher removes a person from their live room until it empties.',
        'type' => 'write',
        'ajax' => true,
        'capabilities' => 'mod/vrroom:moderate',
    ],
    'vrroomruntime_builtin_live_leave' => [
        'classname' => \vrroomruntime_builtin\external\live_leave::class,
        'description' => 'Leave a live room.',
        'type' => 'write',
        'ajax' => true,
        'readonlysession' => true,
        'capabilities' => 'mod/vrroom:view',
    ],
];
