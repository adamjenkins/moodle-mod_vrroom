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
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createKit} from '../../sim/numbers/amd/src/kit.js';
import {PARAMS, OUTPUTS, create, digits, nearest, measure, outline, within} from '../../sim/numbers/amd/src/machines/coins.js';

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

/**
 * The machine as it is drawn, in Node (its pictures of figures are not painted).
 *
 * @returns {Object} {words (written so far), sees(name),
 *     boxes(values, seconds) → every box drawn [{ink, x0, x1, y0, y1, back, front}],
 *     at once, or that many seconds after the last time,
 *     films(from, to) → what is seen on the way, a frame each 1/60 s: {cells, plates}, dispose()}
 */
const drawn = () => {
    // What is written on its boards, piece by piece.
    const words = [];
    const pen = new Proxy({}, {get: (t, k) => {
        if (k === 'fillText') {
            return (text) => words.push(text);
        }
        return k === 'measureText' ? () => ({width: 10}) : () => undefined;
    }, set: () => true});
    globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => pen})};
    const parent = new THREE.Group();
    const machine = create(THREE, {parent, kit: createKit(THREE)});
    const matrix = new THREE.Matrix4();
    const [middle, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    const ink = new THREE.Color();
    const it = {
        words,
        sees: (name) => parent.getObjectByName(name).visible,
        place(name) {
            parent.updateMatrixWorld(true);
            const o = parent.getObjectByName(name);
            return Object.assign(o.getWorldPosition(new THREE.Vector3()), {parent: o.position});
        },
        films(from, to) {
            it.boxes({amount: from});
            return Array.from({length: 180}, () => {
                const list = it.boxes({amount: to}, 1 / 60).filter((b) => b.back > 0);
                const deep = (depth) => list.filter((b) => Math.abs(b.front - b.back - depth) < 1e-6);
                // Pieces of the open whole are 36 mm deep, wholes 40 mm.
                return {cells: deep(0.036), plates: deep(0.04)};
            });
        },
        boxes(values, seconds = 0) {
            machine.draw(at(values), seconds, seconds === 0, {});
            const list = [];
            parent.traverse((o) => {
                for (let k = 0; o.isInstancedMesh && o.geometry.type === 'BoxGeometry' && k < o.count; k++) {
                    o.getMatrixAt(k, matrix);
                    matrix.decompose(middle, turn, size);
                    if (o.instanceColor) {
                        o.getColorAt(k, ink);
                    }
                    list.push({ink: o.instanceColor ? ink.toArray() : null,
                        x0: middle.x - size.x / 2, x1: middle.x + size.x / 2, y0: middle.y - size.y / 2,
                        y1: middle.y + size.y / 2, back: middle.z - size.z / 2, front: middle.z + size.z / 2});
                }
            });
            return list;
        },
        handles: machine.handles,
        dispose() {
            machine.dispose();
            delete globalThis.document;
        },
    };
    return it;
};

test('the last hundredth of the bar is always seen: no line, mark or pin stands before it', () => {
    // 2026-12-23: the line at the end of the target was 8 mm wide, a hundredth is 1.84 mm: 5.13 to 5.17 all looked like 5.15.
    const machine = drawn();
    // The bar's pieces: 5 cm deep, before the wall; the lower of the two rows.
    const row = (list) => {
        const pieces = list.filter((b) => Math.abs(b.front - b.back - 0.05) < 1e-6 && b.back > 0);
        const low = Math.min(...pieces.map((b) => b.y0));
        return pieces.filter((b) => b.y0 < low + 1e-6);
    };
    const end = (amount) => Math.max(...row(machine.boxes({amount})).map((b) => b.x1));
    const one = (end(300) - end(100)) / 200;
    const nought = end(100) - 100 * one;
    const hidden = [];
    [{start: 0, first: 375, second: 140}, {start: 515, first: 1000, second: 0}].forEach((job) => {
        for (let amount = job.start + 1; amount < 1000; amount++) {
            const list = machine.boxes({...job, amount});
            const bar = row(list);
            const [from, to] = [nought + (amount - 1) * one, nought + amount * one];
            const before = list.filter((b) => b.front > bar[0].front + 1e-6 && b.y1 > bar[0].y0 + 1e-3 && b.y0 < bar[0].y1 - 1e-3
                && Math.min(b.x1, to) - Math.max(b.x0, from) > one * 0.05);
            // A whole that has just become full has its mark on its own end.
            if (before.length && amount % 100) {
                hidden.push((job.start + '+' + (amount - job.start) + ' = ' + amount / 100));
            }
        }
    });
    machine.dispose();
    assert.deepEqual(hidden, []);
});

/** @var {number} A cell of the open whole (m); one that lies alone is smaller, ten that are a tenth touch. */
const CELL = 0.053;
const middle = (b) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
const single = (b) => b.y1 - b.y0 < CELL * 0.95;

test('a notch of the ones wheel is one whole that comes from its wheel, not a hundred hundredths', () => {
    const machine = drawn();
    const more = machine.films(300, 400);
    assert.equal(Math.max(...more.map((f) => f.cells.length)), 0, 'the open whole stays empty');
    assert.deepEqual([...new Set(more.map((f) => f.plates.length))], [4], 'the fourth whole is there from the first frame on');
    const [x, y] = middle(more[0].plates[3]);
    assert.ok(x < -0.5 && y < 1.2, `it comes up from the ones wheel: ${x.toFixed(2)}, ${y.toFixed(2)}`);
    const less = machine.films(400, 300);
    assert.equal(Math.max(...less.map((f) => f.cells.length)), 0, 'and empty backwards');
    const last = less.filter((f) => f.plates.length === 4).at(-1).plates[3];
    assert.ok(middle(last)[0] < -0.5 && middle(last)[1] < 1.3, 'it goes back down to its wheel');
    assert.equal(less.at(-1).plates.length, 3);
    // With something in the open whole: that stays as it is.
    const beside = machine.films(275, 375);
    assert.deepEqual([...new Set(beside.map((f) => f.cells.length))], [beside.at(-1).cells.length], '0.75 lies there all the time');
    machine.dispose();
});

test('a notch of the tenths wheel is one tenth, not ten hundredths; one of the hundredths wheel is one hundredth', () => {
    const machine = drawn();
    [[340, 350], [350, 340], [345, 355], [355, 345]].forEach(([from, to]) => {
        const loose = machine.films(from, to).map((f) => f.cells.filter(single).length);
        assert.deepEqual([...new Set(loose)], [to % 10], `${from} to ${to}: only its own hundredths lie alone`);
    });
    const film = machine.films(341, 342);
    assert.deepEqual([...new Set(film.map((f) => f.cells.filter(single).length))], [2]);
    machine.dispose();
});

test('carrying: what fills the open whole leaves it as a whole, and a whole that is broken up goes into it', () => {
    const machine = drawn();
    [[395, 405], [399, 400]].forEach(([from, to]) => {
        const start = machine.films(from, to).find((f) => f.plates.length === 4);
        assert.ok(middle(start.plates[3])[0] > 0.3, `${from} to ${to}: out of the open whole`);
    });
    const broken = machine.films(300, 290).filter((f) => f.plates.length === 3).at(-1);
    assert.ok(middle(broken.plates[2])[0] > 0.3, '3.00 to 2.90: into the open whole');
    machine.dispose();
});

test('the wheels: the front up is more, a tenth of a turn a notch, worth a one, a tenth, a hundredth', () => {
    const machine = drawn();
    assert.deepEqual(machine.handles.map((h) => [h.param, h.kind, h.step]), [100, 10, 1].map((step) => ['amount', 'turn', step]));
    machine.handles.forEach((h) => {
        assert.ok(Math.abs(h.travel * 10 - 2 * Math.PI) < 1e-9);
        // Where the front of the wheel goes as the hand turns it by a notch.
        const front = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(...h.axis), h.travel);
        assert.ok(front.y > 0.5, 'up');
    });
    machine.dispose();
});

const orange = (b) => b.ink && b.ink[0] > 0.5 && b.ink[2] < 0.2 && b.ink[1] > 0.1 && b.ink[1] < 0.4;

test('what was put in since the start is seen: a strip along the bar, from the start to the amount, and its figure', () => {
    // 2026-12-23: 4.85, what a child had put in, was nowhere to be seen.
    const machine = drawn();
    const job = {start: 375, first: 375, second: 140};
    const added = (amount) => machine.boxes({...job, amount}).filter((b) => orange(b) && b.y1 - b.y0 < 0.02);
    const second = machine.boxes({...job, amount: 375}).filter((b) => orange(b) && b.y1 - b.y0 > 0.05);
    assert.equal(second.length, 1, 'the piece to be added, over the bar');
    assert.equal(added(375).length, 0, 'nothing put in yet');
    machine.words.length = 0;
    const [strip, ...more] = added(515);
    assert.equal(more.length, 0);
    assert.ok(strip, 'a strip');
    assert.ok(Math.abs(strip.x0 - second[0].x0) < 1e-6 && Math.abs(strip.x1 - second[0].x1) < 1e-6,
        'it is as long as the piece above it, and lies right under it');
    assert.ok(machine.words.some((text) => /^\+\s?1\.40$/.test(text)), `its figure: ${JSON.stringify(machine.words)}`);
    const half = added(445)[0];
    assert.ok(Math.abs((half.x1 - half.x0) / (strip.x1 - strip.x0) - 0.5) < 1e-3, 'half of it, half as long');
    // Without a start there is nothing to tell apart.
    assert.equal(machine.boxes({amount: 45, first: 60}).filter((b) => orange(b) && b.y1 - b.y0 < 0.02).length, 0);
    const sum = () => machine.sees('sum');
    assert.equal(sum(), false, 'and no empty board for the sum');
    machine.boxes({...job, amount: 400});
    assert.equal(sum(), true);
    // Taken away: from the amount to the start, and not in the colour of what is put in.
    machine.words.length = 0;
    assert.equal(added(345).length, 0);
    assert.ok(machine.words.some((text) => /^[\u2212-]\s?0\.30$/.test(text)), `taken away: ${JSON.stringify(machine.words)}`);
    machine.dispose();
});

test('the outline of what is to be matched is dark: it stands out from blue cells', () => {
    const machine = drawn();
    const round = machine.boxes({amount: 45, first: 60}).filter((b) => Math.abs(b.front - b.back - 0.012) < 1e-6 && b.ink
        && b.x0 > 0.2);
    assert.ok(round.length >= 4);
    round.forEach((b) => assert.ok(Math.max(...b.ink) < 0.12, `dark: ${b.ink.map((c) => c.toFixed(2))}`));
    machine.dispose();
});

test('the point in the window is a decimal point: at the foot of the figures, close behind the ones', () => {
    const machine = drawn();
    const point = machine.place('point');
    const [ones, tenths] = [machine.place('ones'), machine.place('tenths')];
    assert.ok((point.x - ones.x) / (tenths.x - ones.x) < 0.3, 'nearer to the ones');
    // The figures stand 5 cm to either side of the window's middle line.
    assert.ok(point.parent.y < -0.03 && point.parent.y > -0.05, `at their foot: ${point.parent.y}`);
    machine.dispose();
});
