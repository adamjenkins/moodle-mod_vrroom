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
 * Looking up to somebody much taller as a talk with them opens (runtime/builtin controls.js lookUp(), lookBack()): only when
 * their face is above the picture and the view is level, no further than it needs, back again after the talk unless the
 * visitor has looked elsewhere; for somebody who asks for less movement at once, without a turn.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/lookup.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
let calm = false;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: calm, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

/**
 * A visitor at the origin who looks along -z, eyes at 1.6 m, in a view 70 degrees high.
 *
 * @param {Object} [options] More for the controls.
 * @returns {Object} {controls, camera, run(seconds)}
 */
const visitor = (options = {}) => {
    const canvas = {addEventListener: noop, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}), focus: noop, style: {},
        classList: {add: noop, remove: noop, contains: () => false}};
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const controls = attach(camera, canvas, {obstacles: () => [], walkmesh: () => null, isRoom: () => true, eyeHeight: 1.6,
        ...options});
    controls.setLook(0, 0);
    return {controls: controls, camera: camera, run: (seconds) => {
        for (let t = 0; t < seconds; t += 0.05) {
            controls.update(0.05);
        }
    }};
};
const FACE = [0, 3.4, -2];

beforeEach(() => {
    calm = false;
});

test('the view looks up until a face above the picture is in it, with room over the head, and back after the talk', () => {
    const {controls, camera, run} = visitor();
    assert.equal(controls.lookUp(FACE), true);
    assert.equal(controls.isTurning(), true);
    run(1);
    assert.equal(controls.isTurning(), false);
    camera.updateMatrixWorld(true);
    const seen = new THREE.Vector3(...FACE).project(camera);
    assert.ok(seen.y > 0.2 && seen.y < 0.6, `the face is at ${seen.y} of the upper half`);
    controls.lookBack();
    run(1);
    assert.ok(Math.abs(controls.getPitch()) < 0.01);
});

test('it stays as it is for a face in the picture, and in a view the visitor has tilted', () => {
    const {controls} = visitor();
    assert.equal(controls.lookUp([0, 1.9, -2]), false);
    controls.setLook(0, -12);
    assert.equal(controls.lookUp(FACE), false);
    assert.ok(Math.abs(controls.getPitch() + 12) < 0.01);
});

test('a visitor who looked elsewhere during the talk keeps that view after it', () => {
    const {controls, run} = visitor();
    controls.lookUp(FACE);
    run(1);
    controls.setLook(20, 5);
    controls.lookBack();
    run(1);
    assert.ok(Math.abs(controls.getPitch() - 5) < 0.01);
});

test('with less movement the view is there at once, without a turn, and back at once after the talk', () => {
    calm = true;
    const {controls, camera, run} = visitor();
    assert.equal(controls.lookUp(FACE), false, 'nothing to wait for');
    assert.equal(controls.isTurning(), false);
    run(0.05);
    camera.updateMatrixWorld(true);
    const seen = new THREE.Vector3(...FACE).project(camera);
    assert.ok(seen.y > 0.2 && seen.y < 0.6, `the face is at ${seen.y} of the upper half`);
    controls.lookBack();
    assert.equal(controls.isTurning(), false);
    assert.ok(Math.abs(controls.getPitch()) < 0.01);
});

test('no view moves by itself where dragging does not tilt', () => {
    const level = visitor({lockY: true});
    assert.equal(level.controls.lookUp(FACE), false);
    assert.ok(Math.abs(level.controls.getPitch()) < 0.01);
});
