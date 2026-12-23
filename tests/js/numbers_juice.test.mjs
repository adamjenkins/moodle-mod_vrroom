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
import {colourOf, create, measure, OUTPUTS, PARAMS} from '../../sim/numbers/amd/src/machines/juice.js';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createKit} from '../../sim/numbers/amd/src/kit.js';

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

test('the cups are sent to the screen when they change, not at every frame', () => {
    const pen = new Proxy({}, {get: (o, k) => (k in o ? o[k] : () => ({width: 10})), set: (o, k, x) => {
        o[k] = x;
        return true;
    }});
    globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => pen})};
    const parent = new THREE.Group();
    const it = create(THREE, {parent, kit: createKit(THREE)});
    const sent = () => {
        let all = 0;
        parent.traverse((o) => {
            all += o.isInstancedMesh ? o.instanceMatrix.version : 0;
        });
        return all;
    };
    const row = {red: 2, yellow: 3, size: 2};
    it.draw(row, 0.016, false);
    const before = sent();
    for (let k = 0; k < 10; k++) {
        it.draw(row, 0.016, false);
    }
    assert.equal(sent(), before, 'ten frames without a change');
    [{red: 2.4}, {yellow: 4}, {size: 3}].forEach((change) => {
        const was = sent();
        it.draw(Object.assign(row, change), 0.016, false);
        assert.ok(sent() > was, JSON.stringify(change));
    });
    delete globalThis.document;
});

test('a thumb finds both grips: 16 cm and more across and upright, and they never touch', () => {
    const pen = new Proxy({}, {get: (o, k) => (k in o ? o[k] : () => ({width: 10})), set: (o, k, x) => {
        o[k] = x;
        return true;
    }});
    globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => pen})};
    const parent = new THREE.Group();
    const it = create(THREE, {parent, kit: createKit(THREE)});
    it.draw({red: 0, yellow: 0, size: 1}, 0, true);
    parent.updateMatrixWorld(true);
    delete globalThis.document;
    const boxes = it.handles.filter((h) => h.kind === 'slide').map((h) => {
        const red = [];
        h.object.traverse((o) => o.isMesh && o.material.emissive && o.material.emissive.getHex() === 0xff5a30 && red.push(o));
        assert.equal(red.length, 1);
        return new THREE.Box3().setFromObject(red[0]);
    });
    boxes.forEach((box) => {
        const size = box.getSize(new THREE.Vector3());
        assert.ok(size.x >= 0.16 && size.y >= 0.16, `${size.x.toFixed(3)} x ${size.y.toFixed(3)}`);
        assert.ok(box.min.z > 0.3, 'before the bench, not in it');
    });
    assert.ok(boxes[0].max.x < boxes[1].min.x, 'apart when both rows are empty');
});

test('every row that is not the sample looks different from it, 3 : 4 and 5 : 7 as well', () => {
    const far = (a, b) => Math.hypot(...colourOf(a).map((c, i) => c - colourOf(b)[i]));
    for (let red = 0; red <= PARAMS[0].max; red++) {
        for (let yellow = 0; yellow <= PARAMS[1].max; yellow++) {
            const m = measure({red, yellow, size: 1});
            if (m.all && !m.same) {
                assert.ok(far(0.4, m.ratio) > 0.065, `${red} : ${yellow} is ${far(0.4, m.ratio).toFixed(3)} away`);
            }
        }
    }
});

test('the sample is above one\'s own mixture in the ball, not beside it over the red pipe', () => {
    const pen = new Proxy({}, {get: (o, k) => (k in o ? o[k] : () => ({width: 10})), set: (o, k, x) => {
        o[k] = x;
        return true;
    }});
    globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => pen})};
    const parent = new THREE.Group();
    const it = create(THREE, {parent, kit: createKit(THREE)});
    it.draw({red: 4, yellow: 0, size: 1}, 0, true);
    delete globalThis.document;
    parent.updateMatrixWorld(true);
    const halves = [];
    parent.traverse((o) => o.isMesh && o.material.side === THREE.DoubleSide && halves.push(o));
    assert.equal(halves.length, 2);
    const [sample, mine] = halves.sort((a, b) => b.material.color.g - a.material.color.g)
        .map((o) => new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()));
    assert.ok(Math.abs(sample.x - mine.x) < 1e-3, `beside each other: ${sample.x.toFixed(3)} and ${mine.x.toFixed(3)}`);
    assert.ok(sample.y > mine.y + 0.1);
});
