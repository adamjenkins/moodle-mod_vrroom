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
import {createChaseWatch, chooseRefuge, creatureInstances} from '../../runtime/builtin/amd/src/creaturechase.js';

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

test('a refuge whose path passes the chaser is never taken; one alone is taken', () => {
    const chaser = [2, 0, 0];
    const near = {end: [-6, 0, 0], points: [[0, 0, 0], [-6, 0, 0]], length: 6};
    const past = {end: [10, 0, 0], points: [[0, 0, 0], [2, 0, 0.5], [10, 0, 0]], length: 10};
    assert.equal(chooseRefuge([past], chaser, Math.random), null);
    assert.equal(chooseRefuge([near, past], chaser, Math.random), near);
});

test('the nearest refuge is never chosen; the rest about evenly', () => {
    const chaser = [0, 0, 5];
    const at = (x, length) => ({end: [x, 0, -5], points: [[0, 0, 0], [x, 0, -5]], length: length});
    const four = [at(1, 3), at(2, 6), at(3, 9), at(4, 12)];
    const counts = new Map(four.map((c) => [c, 0]));
    let seed = 7;
    const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 3000; i++) {
        const c = chooseRefuge(four, chaser, rnd);
        counts.set(c, counts.get(c) + 1);
    }
    assert.equal(counts.get(four[0]), 0, 'the nearest is dropped');
    four.slice(1).forEach((c) => assert.ok(Math.abs(counts.get(c) - 1000) < 120, `about a third: ${counts.get(c)}`));
    // Five or more: the nearest two are dropped.
    const six = [at(1, 3), at(2, 4), at(3, 9), at(4, 12), at(5, 15), at(6, 18)];
    const seen = new Set();
    for (let i = 0; i < 2000; i++) {
        seen.add(chooseRefuge(six, chaser, rnd));
    }
    assert.ok(!seen.has(six[0]) && !seen.has(six[1]));
    assert.equal(seen.size, 4);
});

test('a room has one cat by default; a teacher may choose 0 to 6, each with its own coat', () => {
    const cat = {name: 'cat', kind: 'cat', coat: 'ginger', home: [0, 0, 0], perches: []};
    assert.deepEqual(creatureInstances([cat], undefined).map((c) => [c.name, c.coat]), [['cat', 'ginger']]);
    assert.deepEqual(creatureInstances([cat], []), []);
    const six = creatureInstances([cat], Array.from({length: 7}, () => ({template: 'cat', coat: 'surprise'})));
    assert.deepEqual(six.map((c) => c.name), ['cat', 'cat-2', 'cat-3', 'cat-4', 'cat-5', 'cat-6']);
    assert.equal(new Set(six.map((c) => c.coat)).size, 6, 'surprise gives six different coats');
    assert.equal(six[0].coat, 'ginger', 'the first keeps the room\'s own coat');
    const chosen = creatureInstances([cat], [{template: 'cat', coat: 'black'}, {template: 'cat'}, {template: 'dog'}]);
    assert.deepEqual(chosen.map((c) => [c.name, c.coat]), [['cat', 'black'], ['cat-2', 'tabby']]);
});
