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
 * Tests of the pizza machine's arithmetic: amounts in 24ths, cuts, adding and taking away (node --test).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test'; import assert from 'node:assert/strict'; import {counted, CUTS, measure, OUTPUTS, PARAMS, state, WHOLE} from '../../sim/numbers/amd/src/machines/pizza.js';
const v = (n, first, second, take = 0) => ({cut: CUTS.indexOf(n), first, second, take});
test('a quarter and a half are three quarters', () => assert.deepEqual(measure(v(4, .25, .5)), {first: .25, second: .5, cut: 4, sum: .75, fits: 1}));
test('in halves a quarter is no whole piece', () => assert.equal(measure(v(2, .25, .5)).fits, 0));
test('three quarters less an eighth are five eighths, only from eighths on', () => { const s = state(v(8, .75, .125, 1)); assert.deepEqual(counted(s.total, s.n), {num: 5, den: 8}); assert.equal(measure(v(8, .75, .125, 1)).sum, .625); assert.equal(measure(v(4, .75, .125, 1)).fits, 0); });
test('a third and a quarter need twelfths', () => { CUTS.forEach((n) => assert.equal(measure(v(n, 1 / 3, .25)).fits, n === 12 ? 1 : 0)); const s = state(v(12, 1 / 3, .25)); assert.deepEqual(counted(s.total, 12), {num: 7, den: 12}); });
test('a value between two steps, as a hand gives it, is counted whole', () => assert.equal(measure(v(4, .2553, .49)).first, .25));
test('more cannot be taken than is there', () => { const s = state(v(4, .25, .5, 1)); assert.equal(s.enough, false); assert.equal(s.total, 0); assert.equal(measure(v(4, .25, .5, 1)).fits, 0); });
test('every output is a number at every setting', () => { for (let c = 0; c < 6; c++) for (let a = 0; a <= WHOLE; a++) for (let b = 0; b <= WHOLE; b += 3) for (const t of [0, 1]) { const m = measure({cut: c, first: a / WHOLE, second: b / WHOLE, take: t}); OUTPUTS.forEach((o) => assert.ok(Number.isFinite(m[o]))); } });
test('the parameters start in their steps', () => PARAMS.forEach((p) => assert.ok(Math.abs((p.start - p.min) / p.step - Math.round((p.start - p.min) / p.step)) < 1e-9)));
