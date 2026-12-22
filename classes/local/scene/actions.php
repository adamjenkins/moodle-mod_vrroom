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

namespace mod_vrroom\local\scene;

/**
 * The names of the actions a room's data may ask for. The library itself (names, steps, timings, needs) is the viewer's
 * (vrroomruntime_builtin/actions); this is the server's list of the same names, for checking what is stored.
 * tests/js/actionslibrary.test.mjs fails when the two differ.
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
final class actions {
    /** @var string[] What someone does while speaking. */
    public const GESTURES = ['wave', 'point', 'nod', 'shake', 'shrug', 'beckon', 'handover'];

    /** @var string[] Dances and flourishes of the whole body. */
    public const MOVES = ['wave', 'hattip', 'dab', 'horseride', 'macarena', 'letters', 'chicken', 'zombie', 'moonwalk',
        'twist', 'runningman', 'charleston', 'cancan', 'sprinkler', 'robot', 'disco', 'shuffle', 'spin', 'jump'];

    /** @var string[] What one person does to another in a scene. */
    public const ACTS = ['armhold', 'push', 'fall', 'standup', 'heldwalk', 'shove', 'stumble'];
}
