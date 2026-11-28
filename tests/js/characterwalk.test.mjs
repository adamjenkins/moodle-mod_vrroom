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
 * Tests of characters walking between points (G3: vrroomruntime_builtin/characters walkAlong) and of the live actors
 * they travel with (live/codec MAX_ACTORS, oversized poses trimmed rather than lost).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterwalk.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {walkAlong, WALK, STATES} from '../../runtime/builtin/amd/src/characters.js';
import {encode, decode, MAX_ACTORS, LIMITS} from '../../runtime/builtin/amd/src/live/codec.js';

test('walking along a path: the distance goes along the points in turn, facing the way it goes', () => {
    const path = [[1, 0, 0], [1, 0, 2]];
    let r = walkAlong(path, [0, 0, 0], 0.5);
    assert.deepEqual(r.at, [0.5, 0, 0]);
    assert.equal(r.points.length, 2);
    assert.equal(r.arrived, false);
    assert.ok(Math.abs(r.heading - Math.PI / 2) < 1e-9, 'facing +x');
    r = walkAlong(path, [0, 0, 0], 1.5);
    assert.deepEqual(r.at, [1, 0, 0.5]);
    assert.equal(r.points.length, 1);
    assert.ok(Math.abs(r.heading) < 1e-9, 'facing +z');
    r = walkAlong(path, [0, 0, 0], 10);
    assert.deepEqual(r.at, [1, 0, 2]);
    assert.equal(r.arrived, true);
    assert.equal(WALK, 1.1);
    assert.deepEqual(STATES, {still: 0, walking: 1, pausing: 2});
});

test('up to 12 actors travel with a pose (6 cats and 6 walking people), and a pose too large drops actors, not itself', () => {
    assert.equal(MAX_ACTORS, 12);
    const pose = (actors) => ({t: 'p', q: 1, ts: 1000, m: '3d', sc: 'scene1', h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null,
        a: actors});
    const twelve = Array.from({length: 12}, (v, i) => [`np${i}`, 1.25, 0, -3.5, 90, 1]);
    assert.equal(decode('pose', encode('pose', pose(twelve))).a.length, 12);
    const long = Array.from({length: 12}, (v, i) => [`a-very-long-cat-name-${i}`.slice(0, 24), 123.45, 10.5, -321.25, -179, 31]);
    const text = encode('pose', pose(long));
    assert.ok(text, 'still sent');
    assert.ok(text.length <= LIMITS.pose);
    assert.ok(decode('pose', text).a.length >= 1);
});
