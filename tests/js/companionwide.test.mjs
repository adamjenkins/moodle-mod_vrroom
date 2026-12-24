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
 * Where a wide or tall companion can stand (vrroomruntime_builtin/controls canStand with a body): not on a way narrower than they
 * are, not between things too close for them, not under what is too low; a visitor can.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/companionwide.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');

const HARRAND = {half: 0.7, height: 3.4};
const mesh = (geometry, at) => {
    const one = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    one.position.set(...at);
    one.updateMatrixWorld(true);
    return one;
};
const floor = (wide, deep, at) => mesh(new THREE.PlaneGeometry(wide, deep).rotateX(-Math.PI / 2), at);
const box = (size, at) => mesh(new THREE.BoxGeometry(...size), at);
const canStand = (floors, things) => {
    const root = new THREE.Group();
    root.add(...floors);
    const walk = createWalk(THREE, root);
    const canvas = {addEventListener: noop, removeEventListener: noop, getBoundingClientRect: () => ({left: 0, top: 0, width: 800,
        height: 600}), setPointerCapture: noop, releasePointerCapture: noop, focus: noop, style: {},
    classList: {add: noop, remove: noop, contains: () => false}};
    const controls = attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), canvas, {obstacles: () => things,
        walkmesh: () => walk, isRoom: () => true, eyeHeight: 1.6});
    return (at, body) => controls.canStand(at, body);
};

test('a footbridge narrower than they are is no way for them; a broad one is', () => {
    const can = canStand([floor(10, 10, [0, 0, 10]), floor(1, 8, [0, 0, 1]), floor(3, 8, [8, 0, 1])], []);
    assert.equal(can([0, 0, 0]), true, 'the visitor crosses it');
    assert.equal(can([0, 0, 0], HARRAND), false);
    assert.equal(can([8, 0, 0], HARRAND), true);
    assert.equal(can([0, 0, 10], HARRAND), true);
});

test('between two rocks and under a beam only who fits', () => {
    const can = canStand([floor(30, 30, [0, 0, 0])], [box([1, 4, 1], [-1.1, 2, 0]), box([1, 4, 1], [1.1, 2, 0]),
        box([6, 0.3, 6], [9, 2.6, 0])]);
    assert.equal(can([0, 0, 0]), true);
    assert.equal(can([0, 0, 0], HARRAND), false, 'too narrow');
    assert.equal(can([9, 0, 0]), true);
    assert.equal(can([9, 0, 0], HARRAND), false, 'too low');
    assert.equal(can([9, 0, 0], {half: 0.7, height: 1.8}), true);
    assert.equal(can([0, 0, 8], HARRAND), true);
});
