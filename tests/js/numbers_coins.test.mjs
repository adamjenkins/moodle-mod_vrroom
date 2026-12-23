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
 * @returns {Object} {boxes(values) → every box drawn [{x0, x1, y0, y1, back, front}], dispose()}
 */
const drawn = () => {
    const pen = new Proxy({}, {get: (t, k) => (k === 'measureText' ? () => ({width: 10}) : () => undefined), set: () => true});
    globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => pen})};
    const parent = new THREE.Group();
    const machine = create(THREE, {parent, kit: createKit(THREE)});
    const matrix = new THREE.Matrix4();
    const [middle, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    return {
        boxes(values) {
            machine.draw(at(values), 0, true, {});
            const list = [];
            parent.traverse((o) => {
                for (let k = 0; o.isInstancedMesh && o.geometry.type === 'BoxGeometry' && k < o.count; k++) {
                    o.getMatrixAt(k, matrix);
                    matrix.decompose(middle, turn, size);
                    list.push({x0: middle.x - size.x / 2, x1: middle.x + size.x / 2, y0: middle.y - size.y / 2,
                        y1: middle.y + size.y / 2, back: middle.z - size.z / 2, front: middle.z + size.z / 2});
                }
            });
            return list;
        },
        dispose() {
            machine.dispose();
            delete globalThis.document;
        },
    };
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
