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

/**
 * The machine with a paper for its canvases: what is written on the sign above.
 *
 * @returns {Promise<Function>} (values) → the figures and signs, in the order they were written
 */
const signOf = async() => {
    const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
    const {createKit} = await import('../../sim/numbers/amd/src/kit.js');
    const {create} = await import('../../sim/numbers/amd/src/machines/ribbons.js');
    const papers = [];
    const before = globalThis.document;
    globalThis.document = {createElement: () => {
        const canvas = {width: 1, height: 1, texts: []};
        const pen = new Proxy({}, {
            get: (own, k) => {
                if (k === 'clearRect') {
                    return () => canvas.texts.splice(0);
                }
                if (k === 'fillText') {
                    return (text) => canvas.texts.push(text);
                }
                return k === 'measureText' ? () => ({width: 10}) : own[k] || (() => undefined);
            },
            set: (own, k, value) => Reflect.set(own, k, value),
        });
        canvas.getContext = () => pen;
        papers.push(canvas);
        return canvas;
    }};
    const machine = create(THREE, {parent: new THREE.Group(), kit: createKit(THREE)});
    globalThis.document = before;
    // The sign is the only paper with a × at the start: 1/4 × 2/3 = 2/12.
    machine.draw(start, 0, true);
    const sign = papers.find((paper) => paper.texts.includes('×') && paper.texts.includes('='));
    return (values) => {
        machine.draw({...start, part: 1, ...values}, 0, true);
        return sign.texts.join(' ');
    };
};

test('a ribbon pulled shorter and let go between two marks keeps its wheel at the end', () => {
    // The hand holds the ribbon's end at 1.40 (nearer to 1.5 than to 1.25) and lets go: the length settles on 1.5.
    let now = {...start, length: 3, size: 1, roll: 3};
    [2.9, 2.2, 1.62, 1.4].forEach((length) => {
        now = limit({...now, length}, now);
        assert.equal(measure(now).rest, 0, `held at ${length}`);
    });
    now = limit({...now, length: 1.5}, now);
    assert.deepEqual([now.roll, measure(now).turns, measure(now).rest], [1.5, 6, 0]);
    // Down to 0.40 and up again to 3: the wheel stays behind, but on one of its own steps.
    now = limit({...now, length: 0.4}, now);
    now = limit({...now, length: 3}, now);
    assert.equal(now.roll * 8, Math.round(now.roll * 8));
    // Let go at every place there is: on a step, never past the end.
    for (let held = 0; held <= 3; held += 0.01) {
        const settled = Math.round(held * 4) / 4;
        const after = limit({...limit({...start, length: held, roll: 3}, start), length: settled});
        assert.ok(after.roll <= settled && Math.abs(after.roll * 8 - Math.round(after.roll * 8)) < 1e-9, `let go at ${held}`);
        assert.ok(after.roll >= settled - 1 / 8 - 1e-9, `the wheel stays near the end, let go at ${held}`);
    }
});

test('the sign never says a false sum: a ribbon held between two marks has no name yet', async() => {
    const says = await signOf();
    assert.equal(says({length: 3, size: 1, roll: 3}), '3 ÷ 1 4 = 12');
    assert.equal(says({length: 3, size: 1, roll: 2}), '3 ÷ 1 4');
    assert.equal(says({length: 0.75, size: 2, roll: 0.75}), '3 4 ÷ 1 2 = 1 1 2');
    // Held at 1.40 with the wheel at its end: not "1 3/8 ÷ 1/4 = 5 5/8".
    assert.equal(says({length: 1.4, size: 1, roll: 1.4}), '÷ 1 4');
    assert.equal(says({length: 1.4, size: 0, roll: 1.4}), '÷ 1 8');
    // Every place the hand may hold it at: what is said is true.
    const value = (words) => words.length === 3 ? Number(words[0]) + words[1] / words[2] : words[0] / (words[1] || 1);
    for (let hundredths = 1; hundredths <= 300; hundredths++) {
        for (let size = 0; size < 4; size++) {
            const text = says({length: hundredths / 100, size, roll: hundredths / 100});
            if (text.includes('=')) {
                const [sum, answer] = text.split(' = ');
                const [whole, piece] = sum.split(' ÷ ');
                assert.equal(value(whole.split(' ')) / value(piece.split(' ')), value(answer.split(' ')), text);
            }
        }
    }
});
