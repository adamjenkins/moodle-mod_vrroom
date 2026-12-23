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
 * Tests of the least size of what one can click (vrroomruntime_builtin/leastsize).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/leastsize.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {LEAST, leastSize, nearSmall} = await import('../../runtime/builtin/amd/src/leastsize.js');

// A phone held sideways; the visitor stands 1.3 m before the quill on Newton's table and looks at it.
const PHONE = {width: 844, height: 390};
const thing = (name, size, at) => {
    const object = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    object.position.set(...at);
    object.updateMatrixWorld(true);
    return {name: name, object: object};
};
const viewOf = (at, more = {}) => {
    const camera = new THREE.PerspectiveCamera(70, PHONE.width / PHONE.height);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(...at);
    camera.updateMatrixWorld();
    return {camera: camera, ...PHONE, least: LEAST.finger, far: 6, seen: () => true, ...more};
};
const px = (x, y) => ({x: x / PHONE.width * 2, y: -y / PHONE.height * 2});
const QUILL = [0, 0.78, -1.3];

test('a quill on a table is under ten pixels high on a phone, and a finger beside it still takes it', () => {
    const quill = thing('quill', [0.306, 0.034, 0.077], QUILL);
    const view = viewOf(QUILL);
    const edge = new THREE.Vector3(QUILL[0], QUILL[1], QUILL[2] - 0.0385).project(view.camera).y * PHONE.height / 2;
    assert.ok(edge > 2 && edge < 10, `${edge} px from its middle to its edge`);
    assert.equal(nearSmall(THREE, px(0, 18), view, [quill]).thing.name, 'quill');
    assert.equal(nearSmall(THREE, px(0, -18), view, [quill]).thing.name, 'quill');
    assert.equal(nearSmall(THREE, px(0, 40), view, [quill]), null, 'not from anywhere');
    assert.equal(nearSmall(THREE, px(60, 0), view, [quill]), null, 'it is long enough: no more to its sides');
    assert.equal(nearSmall(THREE, px(0, 18), viewOf(QUILL, {least: LEAST.mouse}), [quill]), null, 'a mouse is finer');
    assert.equal(nearSmall(THREE, px(0, 0), viewOf(QUILL, {least: LEAST.mouse}), [quill]).thing.name, 'quill');
});

test('of two the nearer one; not one behind a wall, out of reach, behind the visitor, or large enough', () => {
    const quill = thing('quill', [0.306, 0.034, 0.077], QUILL);
    const card = thing('card', [0.26, 0.012, 0.11], [0, 0.78, -1.05]);
    const view = viewOf(QUILL);
    assert.equal(nearSmall(THREE, px(0, 5), view, [card, quill]).thing.name, 'quill');
    assert.equal(nearSmall(THREE, px(0, 5), viewOf(QUILL, {seen: (at) => at.z > -1.2}), [card, quill])?.thing.name || 'card', 'card');
    assert.equal(nearSmall(THREE, px(0, 5), viewOf(QUILL, {far: 1}), [quill]), null);
    assert.equal(nearSmall(THREE, px(0, 0), view, [thing('behind', [0.1, 0.1, 0.1], [0, 1.6, 2])]), null);
    assert.equal(nearSmall(THREE, px(0, 100), view, [thing('chest', [1, 1, 1], [0, 0.5, -3])]), null);
});

test('without a page the finer size', () => assert.equal(leastSize(), LEAST.mouse));
