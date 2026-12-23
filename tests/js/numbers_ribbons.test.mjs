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
 * The ribbon stall's machine (sim/numbers): its amounts, and what may not be.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {PARAMS, OUTPUTS, limit, measure, named, written} from '../../sim/numbers/amd/src/machines/ribbons.js';

const start = Object.fromEntries(PARAMS.map((p) => [p.id, p.start]));
const of = (values) => measure({...start, ...values});

test('every start is a step of its parameter, and every output is a number', () => {
    PARAMS.forEach((p) => {
        const steps = (p.start - p.min) / p.step;
        assert.ok(Math.abs(steps - Math.round(steps)) < 1e-9 && p.start <= p.max, p.id);
    });
    const now = of({});
    assert.deepEqual(Object.keys(now), OUTPUTS);
    assert.ok(Object.values(now).every(Number.isFinite));
});

test('the crossing is the product, in panes one can count', () => {
    const half = of({across: 0.5, up: 0.75});
    assert.deepEqual([half.panes, half.of, half.product], [3, 8, 0.375]);
    const swapped = of({across: 0.75, up: 0.5});
    assert.deepEqual([swapped.panes, swapped.of], [3, 8]);
    for (let a = 0; a <= 12; a++) {
        for (let b = 0; b <= 12; b++) {
            const now = of({across: a / 12, up: b / 12});
            assert.ok(Math.abs(now.panes / now.of - a * b / 144) < 1e-9, `${a}/12 x ${b}/12`);
        }
    }
});

test('a blind held between two places counts as the nearer one', () => {
    assert.deepEqual(named(0.51), {num: 1, den: 2});
    assert.deepEqual(named(0.7), {num: 2, den: 3});
    assert.deepEqual(named(0), {num: 0, den: 1});
    assert.deepEqual(named(1), {num: 1, den: 1});
});

test('how many pieces fit: whole ribbons, parts, and a rest', () => {
    const all = of({length: 3, size: 1, roll: 3});
    assert.deepEqual([all.piece, all.turns, all.rest], [0.25, 12, 0]);
    const part = of({length: 0.75, size: 0, roll: 0.75});
    assert.deepEqual([part.piece, part.turns, part.rest], [0.125, 6, 0]);
    assert.equal(of({length: 1.75, size: 2, roll: 1.75}).turns, 3.5);
    assert.equal(of({length: 3, size: 1, roll: 1}).rest, 2);
});

test('the wheel stops at the ribbon\'s end; an exchanged wheel starts again, unless a job sets both', () => {
    assert.equal(limit({...start, roll: 3, length: 1.5}).roll, 1.5);
    const before = {...start, roll: 2, size: 1};
    assert.equal(limit({...before, size: 0}, before).roll, 0);
    assert.equal(limit({...before, size: 0, roll: 0.5}, before).roll, 0.5);
    assert.equal(limit({...before, roll: 2.5}, before).roll, 2.5);
});

test('amounts are written whole, mixed or as a fraction in its simplest form', () => {
    assert.equal(written(3), 3);
    assert.deepEqual(written(0.75), {num: 3, den: 4});
    assert.deepEqual(written(1.5), {whole: 1, num: 1, den: 2});
    assert.deepEqual(written(0.125), {num: 1, den: 8});
});
