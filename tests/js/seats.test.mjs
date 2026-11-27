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
 * Tests of seats: where a visitor stands up (vrroomruntime_builtin/seats) and the seat key s of a live pose
 * (vrroomruntime_builtin/live/codec, "seats1").
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/seats.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {freeSpot, seatNear, SEATED_EYE} from '../../runtime/builtin/amd/src/seats.js';
import {decode, encode, MAX_SEAT} from '../../runtime/builtin/amd/src/live/codec.js';

/** A flat floor at y 0 for |x|, |z| <= 5, nothing beyond. */
const FLOOR = {heightAt: (x, z) => (Math.abs(x) <= 5 && Math.abs(z) <= 5 ? 0 : null)};

test('standing up goes to the standing point when it is free', () => {
    assert.deepEqual(freeSpot([1, 0, 1], FLOOR, []), [1, 0, 1]);
    assert.equal(SEATED_EYE, 0.8);
});

test('standing up never lands on someone: the nearest free floor point instead', () => {
    const spot = freeSpot([1, 0, 1], FLOOR, [[1, 1]]);
    assert.ok(Math.hypot(spot[0] - 1, spot[2] - 1) <= 0.5 + 1e-9, 'close by');
    assert.ok(Math.hypot(spot[0] - 1, spot[2] - 1) >= 0.25 - 1e-9, 'not on the person');
    assert.equal(spot[1], 0);
});

test('standing up off the floor moves onto the floor', () => {
    const spot = freeSpot([5.2, 0, 0], FLOOR, []);
    assert.ok(Math.abs(spot[0]) <= 5 && FLOOR.heightAt(spot[0], spot[2]) === 0);
});

test('a clicked point near a seat without a trigger node is that seat; one with a trigger is not found this way', () => {
    const seats = [
        {name: 'a', position: [0, 0.45, 0], approach: [0, 0, 0.6], yaw: 0},
        {name: 'b', position: [2, 0.45, 0], approach: [2, 0, 0.6], yaw: 0, trigger: 'chair-b'},
    ];
    assert.equal(seatNear(seats, [0.2, 0.45, 0.1]), 0);
    assert.equal(seatNear(seats, [2, 0.45, 0]), -1);
    assert.equal(seatNear(seats, [1, 0.45, 0]), -1);
    // Upstairs above a seat is not that seat.
    assert.equal(seatNear(seats, [0, 3.5, 0]), -1);
});

/**
 * A pose message with overrides.
 *
 * @param {Object} overrides
 * @returns {Object}
 */
const pose = (overrides = {}) => Object.assign({
    t: 'p', q: 5, ts: 1000, sc: 'scene1', m: '3d', h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null,
}, overrides);

test('a pose carries the seat number 1..400; standing or a bad value leaves it out', () => {
    assert.equal(MAX_SEAT, 400);
    assert.equal(decode('pose', encode('pose', pose({s: 1}))).s, 1);
    assert.equal(decode('pose', encode('pose', pose({s: 400}))).s, 400);
    for (const s of [undefined, 0, 401, -1, 2.5, '3', null]) {
        const decoded = decode('pose', encode('pose', pose({s: s})));
        assert.ok(decoded, String(s));
        assert.equal('s' in decoded, false, String(s));
    }
});
