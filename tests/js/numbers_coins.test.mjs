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
 * The coin shop's machine (vrroomsim_numbers/machines/coins): its amounts are whole hundredths, a carry and a borrow come by
 * themselves, what it measures is exact, and each wheel takes the nearest way to its figure.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/numbers_coins.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PARAMS, OUTPUTS, digits, nearest, measure, outline, within} from '../../sim/numbers/amd/src/machines/coins.js';

const at = (values) => Object.assign(Object.fromEntries(PARAMS.map((p) => [p.id, p.start])), values);

test('an amount in figures, with the carry and the borrow', () => {
    assert.deepEqual(digits(375), [3, 7, 5]);
    assert.deepEqual(digits(395 + 10), [4, 0, 5]);
    assert.deepEqual(digits(699 + 1), [7, 0, 0]);
    assert.deepEqual(digits(300 - 10), [2, 9, 0]);
    assert.deepEqual(digits(1000), [10, 0, 0]);
    assert.deepEqual([digits(-5), digits(1200), digits('x')], [[0, 0, 0], [10, 0, 0], [0, 0, 0]]);
});

test('what it measures, for the shop\'s three jobs', () => {
    assert.deepEqual(measure(at({amount: 515, first: 375, second: 140})), {total: 5.15, added: 5.15, target: 5.15, gap: 0});
    assert.deepEqual(measure(at({amount: 1000, start: 515, first: 1000})), {total: 10, added: 4.85, target: 10, gap: 0});
    assert.deepEqual(measure(at({amount: 45, first: 60})), {total: 0.45, added: 0.45, target: 0.6, gap: 0.15});
    assert.deepEqual(Object.keys(measure(at({}))), OUTPUTS);
    assert.equal(measure(at({amount: 515})).gap, 0, 'nothing is missing where nothing is to be matched');
});

test('no amount is off by a hair: every hundredth from 0 to 10', () => {
    for (let amount = 0; amount <= 1000; amount++) {
        const {total, gap} = measure(at({amount: amount, first: 1000}));
        assert.equal(total, Number((amount / 100).toFixed(2)));
        assert.equal(gap, Number(((1000 - amount) / 100).toFixed(2)));
    }
});

test('a wheel takes the nearest way: on past nine, back past nought, and not at all when another is turned', () => {
    assert.equal(nearest(9, 0), 10);
    assert.equal(nearest(10, 9), 9);
    assert.equal(nearest(20, 9), 19);
    assert.equal(nearest(15, 5), 15);
    assert.equal(nearest(-1, 0), 0);
});

test('the outline of what is to be matched goes once round its cells', () => {
    for (let count = 1; count <= 100; count++) {
        const pieces = outline(count);
        // Every corner joins two pieces: a closed line.
        const ends = new Map();
        pieces.forEach(([x, y, tox, toy]) => [[x, y], [tox, toy]].forEach((end) => {
            ends.set(String(end), (ends.get(String(end)) || 0) + 1);
        }));
        assert.ok([...ends.values()].every((many) => many === 2), `${count}: ${JSON.stringify(pieces)}`);
    }
});

test('the open whole shows where the target ends, to the hundredth, in the whole it ends in and in no other', () => {
    // 5.13 is not 5.15: two cells are missing (2026-12-23: on the bar both looked the same).
    assert.equal(within(515, 513) - 13, 2);
    assert.equal(within(515, 517) - 17, -2);
    assert.deepEqual([within(515, 499), within(515, 500), within(515, 600)], [0, 15, 0]);
    assert.deepEqual([within(60, 45), within(0, 45)], [60, 0]);
    assert.deepEqual([within(1000, 515), within(1000, 900), within(1000, 1000)], [0, 100, 0]);
});
