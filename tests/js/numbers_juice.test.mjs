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
 * Tests of the mixer's arithmetic: rows of red and yellow cups, their ratio and the mixture's colour (node --test).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {colourOf, measure, OUTPUTS, PARAMS} from '../../sim/numbers/amd/src/machines/juice.js';

test('two red to three yellow is the sample, in one row and in four', () => {
    assert.deepEqual(measure({red: 2, yellow: 3, size: 1}), {red: 2, yellow: 3, all: 5, ratio: 0.4, same: 1});
    assert.deepEqual(measure({red: 2, yellow: 3, size: 4}), {red: 8, yellow: 12, all: 20, ratio: 0.4, same: 1});
});

test('four red need six yellow for the same colour', () => {
    for (let yellow = 0; yellow <= PARAMS[1].max; yellow++) {
        assert.equal(measure({red: 4, yellow, size: 1}).same, yellow === 6 ? 1 : 0, String(yellow));
    }
});

test('more rows never change the colour', () => {
    for (let red = 0; red <= PARAMS[0].max; red++) {
        for (let yellow = 0; yellow <= PARAMS[1].max; yellow++) {
            const one = measure({red, yellow, size: 1});
            [2, 3, 4].forEach((size) => assert.equal(measure({red, yellow, size}).ratio, one.ratio));
        }
    }
});

test('an empty mixer is no mixture, and every output is a number', () => {
    const none = measure({red: 0, yellow: 0, size: 3});
    assert.deepEqual([none.all, none.ratio, none.same], [0, 0, 0]);
    OUTPUTS.forEach((o) => assert.ok(Number.isFinite(none[o])));
});

test('the more red, the redder: green falls all the way, and neighbours of the sample are told from it', () => {
    let before = 2;
    for (let share = 0; share <= 1.0001; share += 0.05) {
        const [, green] = colourOf(share);
        assert.ok(green < before);
        before = green;
    }
    const far = (a, b) => Math.hypot(...colourOf(a).map((c, i) => c - colourOf(b)[i]));
    [3 / 7, 3 / 8, 2 / 4, 2 / 6].forEach((other) => assert.ok(far(0.4, other) > 0.03, String(other)));
});
