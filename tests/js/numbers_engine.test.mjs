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
 * Tests of the engine (vrroomsim_numbers/machines/engine): exact products, the buffer, the way home, and teeth that mesh.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/numbers_engine.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AXLE, CRANK, DARK, GEARS, HAND, MODULE, OUTPUTS, PARAMS, ROUND, TEETH, TRACK, WHEEL, factor, figure, limit,
    measure, mesh, middle, pieceColour, reckon, wayhome} from '../../sim/numbers/amd/src/machines/engine.js';

const TAU = Math.PI * 2;

test('the three jobs come out exactly', () => {
    assert.deepEqual(measure({turns: 8, gear: 0}), {turns: 8, ratio: 0.25, wheel: 2});
    assert.deepEqual(measure({turns: 2.4, gear: 1}), {turns: 2.4, ratio: 0.5, wheel: 1.2});
    assert.deepEqual(measure({turns: 8, gear: 2}), {turns: 8, ratio: 0.6, wheel: 4.8});
    assert.deepEqual(Object.keys(measure({turns: 0, gear: 0})), OUTPUTS);
});

test('every tenth of a turn with every gear is a number without a tail', () => {
    TEETH.forEach((teeth, gear) => {
        for (let k = 0; k <= 100; k++) {
            const got = measure({turns: k / 10, gear}).wheel;
            assert.equal(got, k * teeth * 25 / 10000);
        }
    });
});

test('the locomotive stops at the buffer, and goes home when the gear is exchanged', () => {
    assert.equal(limit({turns: 9, gear: 5}, {turns: 2, gear: 5}).turns, TRACK / 2);
    assert.equal(limit({turns: 9, gear: 0}, {turns: 8, gear: 0}).turns, 9);
    assert.equal(limit({turns: 8, gear: 2}, {turns: 8, gear: 0}).turns, 0);
    // Whole tenths only, so that the board, the locomotive and the panel say the same at the end of the track.
    assert.deepEqual(TEETH.map((teeth, gear) => limit({turns: 10, gear}, {turns: 0, gear}).turns), [10, 10, 8.3, 5, 3.3, 2.5]);
    // A job that sets the gear and the turns together keeps both.
    assert.equal(limit({turns: 2.5, gear: 5}, {turns: 8, gear: 0}).turns, 2.5);
    // The lever a little out of its notch is not another gear yet.
    assert.equal(limit({turns: 3, gear: 1.3}, {turns: 3, gear: 1}).turns, 3);
    assert.equal(limit({turns: -1, gear: 0}, {turns: 0, gear: 0}).turns, 0);
    assert.ok(PARAMS.every((p) => p.start >= p.min && p.start <= p.max));
});

test('with another gear the locomotive starts home from where it stood', () => {
    TEETH.forEach((from, old) => TEETH.forEach((to, gear) => {
        const {turns} = limit({turns: 10, gear: old}, {turns: 0, gear: old});
        const stood = turns * factor(old);
        const starts = wayhome({turns, ratio: factor(old)}, factor(gear));
        assert.ok(Math.abs(starts * factor(gear) - stood) < 1e-9,
            `${factor(old)} to ${factor(gear)}: ${starts * factor(gear)}, not ${stood}`);
        // The board tells the way home truly, too.
        assert.ok(Math.abs(reckon(starts, factor(gear)).wheel - stood) < 0.05 * factor(gear) + 0.001);
    }));
});

test('the middle gear touches both its neighbours, with every gear', () => {
    TEETH.forEach((teeth) => {
        const at = middle(teeth);
        const reach = (x, y) => Math.hypot(at.x - x, at.y - y);
        assert.ok(Math.abs(reach(CRANK.x, CRANK.y) - (teeth + WHEEL) * MODULE) < 1e-9);
        assert.ok(Math.abs(reach(AXLE.x, AXLE.y) - 2 * WHEEL * MODULE) < 1e-9);
        // The crank's gear itself never reaches the wheel gear.
        assert.ok(AXLE.x - CRANK.x > (teeth + WHEEL + 2) * MODULE);
    });
});

test('a tooth stands in a gap where two gears touch, however far they have turned', () => {
    TEETH.forEach((teeth) => [0, 0.013, 1.7, -4.2].forEach((angle) => [0.4, 2.9, -1.1].forEach((towards) => {
        const other = mesh(angle, teeth, WHEEL, towards);
        const one = (towards - angle) * teeth / TAU;
        const two = (towards + Math.PI - other) * WHEEL / TAU;
        const together = ((one + two) % 1 + 1) % 1;
        assert.ok(Math.abs(together - 0.5) < 1e-6, `${teeth} teeth: ${together}`);
    })));
    // One turn of the crank's gear turns the wheel gear by its ratio, the same way round.
    TEETH.forEach((teeth, gear) => {
        const idler = (a) => mesh(a, teeth, WHEEL, 0.7);
        const wheel = (a) => mesh(idler(a), WHEEL, WHEEL, -0.9);
        assert.ok(Math.abs(wheel(TAU) - wheel(0) - TAU * factor(gear)) < 1e-9);
    });
});

test('figures are said without empty noughts', () => {
    assert.deepEqual([2, 0.25, 4.8, 0.575, 1.2000000000000002].map(figure), ['2', '0.25', '4.8', '0.575', '1.2']);
});

test('no gear looks like the turns or the wheel, and every piece of track lets its figure be read', () => {
    const parts = (colour) => [16, 8, 0].map((shift) => Math.floor(colour / 2 ** shift) % 256);
    const apart = (a, b) => Math.hypot(...parts(a).map((x, i) => x - parts(b)[i]));
    const all = [...GEARS, HAND, ROUND];
    all.forEach((one, i) => all.slice(i + 1).forEach((other) => assert.ok(apart(one, other) > 50,
        `${one.toString(16)} and ${other.toString(16)} look alike`)));
    // Contrast as WCAG counts it.
    const light = (colour) => parts(colour).map((x) => x / 255)
        .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
        .reduce((sum, x, i) => sum + x * [0.2126, 0.7152, 0.0722][i], 0);
    TEETH.forEach((teeth, gear) => {
        [0, 1].forEach((k) => assert.ok((light(pieceColour(gear, k)) + 0.05) / (light(DARK) + 0.05) > 4.5,
            `piece ${k} of gear ${gear} is too dark`));
        // And a piece is of its own gear's colour, no other's.
        const near = GEARS.map((colour) => apart(pieceColour(gear, 0), colour));
        assert.equal(near.indexOf(Math.min(...near)), gear);
    });
});
