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
 * Tests of what a click means where a thing stands before a person (viewer.js thingBefore(), characters click()): a form, a till
 * or a passport on a counter with a clerk behind it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/clickorder.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const order = await import('../../runtime/builtin/amd/src/clickorder.js').catch(() => ({}));

const noop = () => undefined;
const EYE = [0, 1.6, 0];

/**
 * A stylist at [0, 0, -2], the visitor at the origin looking at the book, and things in the room.
 *
 * @param {THREE.Mesh[]} things What a click can use.
 * @returns {Promise<Object>} {click(point) → whether the person took it, talks()}
 */
const salon = async(things) => {
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    camera.position.set(...EYE);
    camera.lookAt(0, 1.1, -2);
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    things.forEach((mesh) => mesh.updateMatrixWorld(true));
    const stage = new El('div');
    const ray = new THREE.Raycaster();
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => [0, 0, 0],
        announce: noop, record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => Promise.resolve({createAvatar: () => ({group: new THREE.Group(), setPose: noop, update: noop,
            lookAt: noop, dispose: noop, setTalking: noop, stand: noop, sit: noop})}),
        thingBefore: (ndc, along, at) => {
            ray.setFromCamera(new THREE.Vector2(ndc.x, ndc.y), camera);
            const hit = ray.intersectObjects(things, true)[0];
            return order.goesBefore(THREE, new THREE.Vector3(...EYE), {along: along, at: at},
                {thing: hit ? {distance: hit.distance, object: hit.object} : null});
        }});
    c.setRoom(new THREE.Group(), {characters: [{id: 'ana', name: 'Ana', place: {position: [0, 0, -2]},
        dialogue: {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}}}]});
    await new Promise((resolve) => setTimeout(resolve, 5));
    const bubble = stage.querySelector('.vrroom-npc-bubble');
    return {click: (point) => c.click(new THREE.Vector3(...point).project(camera)), talks: () => !bubble.classList.contains('d-none')};
};
const box = (size, at, material = {}) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial(material));
    mesh.position.set(...at);
    return mesh;
};
const BOOK = [0, 1.05, -1.5];

test('a style book on the counter, somebody 0.5 m behind it: a click on the book is the book\'s', async() => {
    const room = await salon([box([0.3, 0.06, 0.22], BOOK)]);
    assert.deepEqual([room.click(BOOK), room.talks()], [false, false]);
});

test('beside the book, or with the thing behind them, the person has the click', async() => {
    const room = await salon([box([0.3, 0.06, 0.22], BOOK)]);
    assert.deepEqual([room.click([0, 1.45, -2]), room.talks()], [true, true], 'their face over the book');
    const behind = await salon([box([1, 1, 0.1], [0, 1.4, -3])]);
    assert.deepEqual([behind.click([0, 1.4, -2]), behind.talks()], [true, true], 'a poster on the wall behind them');
});

test('a light or a glass the visitor stands in is not in the way of a talk', async() => {
    const room = await salon([box([9, 9, 3], [0, 1, 0], {side: THREE.DoubleSide})]);
    assert.deepEqual([room.click([0, 1.4, -2]), room.talks()], [true, true]);
});

test('a door\'s disc on the floor before somebody; a chair before them, but not the one they sit on', () => {
    const eye = new THREE.Vector3(...EYE);
    const ana = {along: 2.4, at: [0, 0, -2]};
    const before = (what) => order.goesBefore(THREE, eye, ana, what);
    assert.equal(before({pad: {distance: 2}}), true);
    assert.equal(before({pad: {distance: 3}}), false);
    assert.equal(before({seat: {distance: 1.5, position: [0, 0.45, -1]}}), true);
    assert.equal(before({seat: {distance: 1.9, position: [0, 0.45, -1.95]}}), false);
    assert.equal(before({}), false);
});
