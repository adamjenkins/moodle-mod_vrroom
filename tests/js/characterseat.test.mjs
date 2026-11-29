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

/**
 * Tests of where a seated character's eyes and feet are (vrroomruntime_builtin/characters placeOf and eyeOf): on a
 * seat of the room, its eyes are SEATED_EYE above the seat, as a seated visitor's are (seats.js sits a visitor with
 * the eye at seat.position[1] + SEATED_EYE), and its feet on the floor the seat stands on; a character at a role-play
 * place or a place of its own is where it was.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterseat.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {placeOf, eyeOf} from '../../runtime/builtin/amd/src/characters.js';
import {SEATED_EYE} from '../../runtime/builtin/amd/src/seats.js';

const near = (a, b) => Math.abs(a - b) < 1e-9;

test('a character on a seat of the room has a seated visitor\'s eye height, and its feet on the floor', () => {
    for (const height of [0.42, 0.47, 0.6]) {
        const env = {seats: [{name: 'chair_1', position: [1, height, 2], yaw: 90, approach: [1.6, 0, 2]}]};
        const place = placeOf({place: {spot: 'seat:chair_1', position: [9, 9, 9]}}, env);
        assert.equal(place.seated, true);
        // The visitor on the same seat: the eye at the seat's point plus SEATED_EYE (seats.js).
        const visitor = env.seats[0].position[1] + SEATED_EYE;
        assert.ok(near(eyeOf(place.position, place.seated), visitor), `seat ${height}: ${eyeOf(place.position, true)}`);
        assert.ok(eyeOf(place.position, true) < 1.45, `seat ${height}: a seated head, not a standing one`);
        assert.equal(place.floor, 0);
    }
});

test('a seat on an upper floor: its floor is its approach\'s; a seat with no approach, 0.45 m under it', () => {
    const env = {seats: [{name: 'sofa_2', position: [3.5, 4.12, 1.33], yaw: 90, approach: [2.9, 3.6, 1.33]},
        {name: 'bench_1', position: [0, 0.46, 0], yaw: 0}]};
    const upstairs = placeOf({place: {spot: 'seat:sofa_2'}}, env);
    assert.ok(near(eyeOf(upstairs.position, true), 4.12 + SEATED_EYE));
    assert.equal(upstairs.floor, 3.6);
    const bench = placeOf({place: {spot: 'seat:bench_1'}}, env);
    assert.ok(near(bench.floor, 0.01));
});

test('a character at a role-play place or a place of its own is unchanged: standing, eyes 1.6 m above its feet', () => {
    const env = {roleplay: [{name: 'checkin', a: {position: [-8.4, 0, 8.1], yaw: 0}, b: {position: [-8.4, 0, 5.85], yaw: 180}}],
        seats: []};
    const side = placeOf({place: {spot: 'roleplay:checkin:b'}}, env);
    assert.deepEqual([side.seated, side.floor], [false, 0]);
    assert.ok(near(eyeOf(side.position, side.seated), 1.6));
    const own = placeOf({place: {position: [2, 3.06, -1], yaw: 45}}, env);
    assert.deepEqual([own.seated, own.floor], [false, 3.06]);
    assert.ok(near(eyeOf(own.position, own.seated), 3.06 + 1.6));
    // A seat the room no longer has: the character stands at its stored place.
    const gone = placeOf({place: {spot: 'seat:chair_9', position: [1, 0, 1], yaw: 0}}, env);
    assert.deepEqual([gone.seated, gone.position], [false, [1, 0, 1]]);
});
