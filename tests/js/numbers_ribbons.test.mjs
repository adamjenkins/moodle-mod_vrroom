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
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {settled, usable} from '../../runtime/builtin/amd/src/handles.js';
import {run} from '../../sim/numbers/amd/src/sim.js';
import * as machine from '../../sim/numbers/amd/src/machines/ribbons.js';

const start = Object.fromEntries(PARAMS.map((p) => [p.id, p.start]));
const of = (values) => measure({...start, ...values});
/** Where a blind rests: halves, thirds and quarters. */
const RESTS = [0, 1 / 4, 1 / 3, 1 / 2, 2 / 3, 3 / 4, 1];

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
    RESTS.forEach((a) => RESTS.forEach((b) => {
        const now = of({across: a, up: b});
        assert.ok(Math.abs(now.panes / now.of - a * b) < 1e-9, `${a} x ${b}`);
        assert.ok(now.of <= 16, `${a} x ${b}: ${now.of} panes are too many to count`);
    }));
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

test('the windows\' sign names what the blinds show, and has no answer while one is on its way', async() => {
    const says = await signOf();
    assert.equal(says({part: 0, across: 1 / 2, up: 3 / 4}), '1 2 × 3 4 = 3 8');
    assert.equal(says({part: 0, across: 0.45, up: 3 / 4}), '× 3 4 =');
    assert.equal(says({part: 0, across: 0.45, up: 0.6}), '× =');
});

test('a blind comes to rest only at halves, thirds and quarters', () => {
    const near = (x, y) => Math.abs(x - y) < 1e-6;
    // The hand holds it a little past one half and lets go: the engine settles it on 7/12, which nobody can count.
    [[0.55, 0.5], [0.6, 2 / 3], [0.44, 0.5], [0.4, 1 / 3], [0.07, 0], [0.96, 1], [0.17, 0.25]].forEach(([held, rest]) => {
        ['across', 'up'].forEach((id) => {
            const before = limit({...start, [id]: held}, start);
            const after = limit({...before, [id]: settled({min: 0, max: 1, grain: 1 / 12}, held)}, before)[id];
            assert.ok(near(after, rest), `${id} let go at ${held}: ${after}, not ${rest}`);
        });
    });
    // By the keyboard, a twelfth a time: each press goes on to the next rest, up and down, and never sticks.
    let now = {...start, across: 0};
    const way = [];
    for (let press = 0; press < 12 && now.across < 1; press++) {
        now = limit({...now, across: Math.min(1, now.across + 1 / 12)}, now);
        way.push(now.across);
    }
    assert.ok(way.length === 6 && way.every((x, i) => near(x, RESTS[i + 1])), String(way));
    for (let i = 5; i >= 0; i--) {
        now = limit({...now, across: now.across - 1 / 12}, now);
        assert.ok(near(now.across, RESTS[i]), `down to ${RESTS[i]}: ${now.across}`);
    }
});

test('panes are cut only where both blinds rest; on the way the crossing is one piece', async() => {
    const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
    const {createKit} = await import('../../sim/numbers/amd/src/kit.js');
    const {create} = await import('../../sim/numbers/amd/src/machines/ribbons.js');
    const parent = new THREE.Group();
    const kit = createKit(THREE);
    const machine = create(THREE, {parent, kit});
    const green = [];
    parent.traverse((o) => {
        if (o.isInstancedMesh && o.material.color.getHex() === new THREE.Color(kit.SUM).getHex()) {
            green.push(o);
        }
    });
    assert.equal(green.length, 1);
    const panes = (across, up) => {
        machine.draw({...start, across, up}, 0, true);
        return green[0].count;
    };
    assert.equal(panes(1 / 2, 3 / 4), 3);
    assert.equal(panes(3 / 4, 2 / 3), 6);
    // Held between two rests, one blind or both: no slivers.
    assert.equal(panes(0.58, 3 / 4), 1);
    assert.equal(panes(0.42, 0.56), 1);
    assert.equal(panes(0, 0.56), 0);
});

test('a hand that moves is never laid back, only a blind that is let go', () => {
    let now = {...start, across: 0.25};
    for (let k = 1; k <= 4000; k++) {
        const wanted = 0.25 + k / 8000;
        now = limit({...now, across: wanted}, now);
        assert.ok(Math.abs(now.across - wanted) < 1e-9, `held at ${wanted}, laid to ${now.across}`);
    }
});

test('the wheel comes to rest after a whole piece or at the end of the ribbon, never in the middle of a piece', async() => {
    await signOf();
    const works = run(THREE, machine, new THREE.Group());
    const roll = usable(works.handles, PARAMS).find((handle) => handle.param === 'roll');
    const letgo = (values, held) => {
        works.draw([], PARAMS.map((p) => ({...start, part: 1, ...values})[p.id]), {still: true});
        return settled(roll, held);
    };
    // Three wholes and the quarter wheel, let go a little before the end: at the end, not at eleven pieces and a half.
    assert.equal(letgo({length: 3, size: 1}, 2.875), 3);
    for (let size = 0; size < 4; size++) {
        for (let quarters = 0; quarters <= 12; quarters++) {
            const length = quarters / 4;
            for (let held = 0; held <= length + 1e-9; held += 0.03125) {
                const rest = letgo({length, size}, held);
                const turns = rest / [0.125, 0.25, 0.5, 1][size];
                assert.ok(rest <= length, `ribbon ${length}, wheel ${size}, let go at ${held}: ${rest}`);
                assert.ok(rest === length || turns === Math.round(turns), `ribbon ${length}, wheel ${size}, let go at ${held}: ${turns} pieces`);
            }
        }
    }
});

test('A step of the roll\'s slider goes on to the next whole piece, or to the ribbon\'s end', () => {
    const step = (values, by) => {
        const now = {...start, part: 1, length: 3, size: 1, ...values};
        return limit({...now, roll: now.roll + by / 8}, now).roll;
    };
    assert.equal(step({roll: 2.75}, 1), 3);
    assert.equal(step({roll: 3}, -1), 2.75);
    assert.equal(step({roll: 1, size: 3}, 1), 2);
    assert.equal(step({roll: 1, size: 3}, -1), 0);
    // The wheel does not fit: the last stop is the ribbon's end.
    assert.equal(step({roll: 1.5, length: 1.75, size: 2}, 1), 1.75);
    assert.equal(step({roll: 1.75, length: 1.75, size: 2}, -1), 1.5);
    // The smallest wheel has a piece at every step.
    assert.equal(step({roll: 1, size: 0}, 1), 1.125);
});

test('A job puts the roll anywhere, and a hand on its way is not moved on', () => {
    const now = {...start, part: 1, length: 3, size: 1, roll: 0};
    assert.equal(limit({...now, roll: 2.875}, now).roll, 2.875);
    assert.equal(limit({...now, part: 0, roll: 0.125}, now).roll, 0.125);
    assert.equal(limit({...now, roll: 0.125}).roll, 0.125);
    assert.equal(limit({...now, roll: 0.125}, {...now, roll: 0.12}).roll, 0.125);
});
