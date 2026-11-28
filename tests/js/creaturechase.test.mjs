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
 * Tests for creaturechase: who chases a creature, and where it runs.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createChaseWatch, pickRefuge} from '../../runtime/builtin/amd/src/creaturechase.js';

const CAT = [0, 0, 0];

/**
 * Walk someone towards the cat at a speed, sampling every 100 ms.
 *
 * @param {Object} watch A chase watch.
 * @param {number} from Starting distance (m).
 * @param {number} speed m/s.
 * @param {number} ms How long.
 * @param {number} [y] Their floor.
 * @returns {Array|null} the last answer
 */
const approach = (watch, from, speed, ms, y = 0) => {
    let answer = null;
    for (let t = 0; t <= ms; t += 100) {
        answer = watch.see([{id: 'me', pos: [from - speed * t / 1000, y, 0]}], CAT, t);
    }
    return answer;
};

test('walking up quickly is a chase; strolling up is not', () => {
    assert.notEqual(approach(createChaseWatch({chase: 1, flee: 2.5}), 4, 1.5, 1200), null);
    assert.equal(approach(createChaseWatch({chase: 1, flee: 2.5}), 4, 0.6, 1500), null);
});

test('someone on another floor chases nobody', () => {
    assert.equal(approach(createChaseWatch({chase: 1, flee: 2.5}), 4, 1.5, 1200, 2.8), null);
});

test('staying close for more than four seconds is a chase', () => {
    const watch = createChaseWatch({chase: 1, flee: 2.5});
    let answer = null;
    for (let t = 0; t <= 4500; t += 100) {
        answer = watch.see([{id: 'me', pos: [2, 0, 0]}], CAT, t);
        if (t < 4000) {
            assert.equal(answer, null, `not yet at ${t} ms`);
        }
    }
    assert.deepEqual(answer, [2, 0, 0]);
});

test('a refuge on another floor wins; one whose path passes the chaser is never taken', () => {
    const chaser = [2, 0, 0];
    const near = {end: [-6, 0, 0], points: [[0, 0, 0], [-6, 0, 0]], length: 6};
    const upstairs = {end: [5, 2.8, 5], points: [[0, 0, 0], [0, 0, 3], [5, 2.8, 5]], length: 9};
    const past = {end: [10, 0, 0], points: [[0, 0, 0], [2, 0, 0.5], [10, 0, 0]], length: 10};
    assert.equal(pickRefuge([near, upstairs, past], chaser, 0), upstairs);
    assert.equal(pickRefuge([near, past], chaser, 0), near);
    assert.equal(pickRefuge([past], chaser, 0), null);
});
