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
 * Riding in the controls (runtime/builtin controls.js mount(), unmount(), isMounted()): while mounted, W and S go
 * forward and back and A and D steer the ride (the drive handler), the eyes are where it says and the view turns as
 * it turns; a teleport gets off; unmount sets the walker down.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/ridecontrols.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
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

/**
 * Controls on a stub canvas, and a ride handler that records its input and moves 1 m forward (+Z) a second.
 *
 * @returns {Object} {controls, camera, handler, inputs, left, key(code, up)}
 */
const rider = () => {
    const listeners = {};
    const canvas = {
        addEventListener: (type, fn) => {
            (listeners[type] = listeners[type] || []).push(fn);
        },
        removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        setPointerCapture: noop,
        releasePointerCapture: noop,
        focus: noop,
        style: {},
        classList: {add: noop, remove: noop, contains: () => false},
    };
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const controls = attach(camera, canvas, {obstacles: () => [], walkmesh: () => null, isRoom: () => true,
        eyeHeight: 1.6});
    const inputs = [];
    const left = [];
    const eye = new THREE.Vector3(2, 1.2, 0);
    const handler = {
        eye: eye.clone(),
        yaw: 0,
        drive: (input, dt) => {
            inputs.push(input);
            eye.z += dt;
            return {eye: eye.clone(), turned: input.turn * 0.01};
        },
        onLeave: (reason) => left.push(reason),
    };
    const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
    // A key down on the canvas; up, by the canvas losing focus (keyup is the window's, a no-op here), which lets go of all.
    const key = (code, up = false) => (up ? fire('blur', {}) : fire('keydown', {code: code, repeat: false,
        preventDefault: noop}));
    return {controls, camera, handler, inputs, left, key, eye, fire};
};

test('mount: the eyes go to the seat, facing its front, and the walker is mounted', () => {
    const r = rider();
    assert.equal(r.controls.mount(r.handler), true);
    assert.equal(r.controls.isMounted(), true);
    r.controls.update(1 / 60);
    r.camera.updateMatrixWorld(true);
    const at = r.camera.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(at.x - 2) < 1e-6 && Math.abs(at.y - 1.2) < 1e-6, 'at the seat: ' + at.toArray());
    const look = r.camera.getWorldDirection(new THREE.Vector3());
    assert.ok(look.z > 0.99, 'looking along its front (+Z): ' + look.toArray());
});

test('mounted: W drives forward, S back, A steers left, D right; the view turns with it and the eyes follow', () => {
    const r = rider();
    r.controls.mount(r.handler);
    r.key('KeyW');
    r.controls.update(1 / 60);
    assert.deepEqual(r.inputs[r.inputs.length - 1], {forward: 1, turn: 0});
    r.key('KeyW', true);
    r.key('KeyS');
    r.controls.update(1 / 60);
    assert.deepEqual(r.inputs[r.inputs.length - 1], {forward: -1, turn: 0});
    r.key('KeyS', true);
    r.key('KeyA');
    const before = r.controls.getLook().yaw;
    r.controls.update(1 / 60);
    assert.deepEqual(r.inputs[r.inputs.length - 1], {forward: 0, turn: 1});
    assert.ok(Math.abs(r.controls.getLook().yaw - before - 0.01) < 1e-9, 'the view turned as the ride did');
    r.key('KeyA', true);
    r.key('KeyD');
    r.controls.update(1 / 60);
    assert.deepEqual(r.inputs[r.inputs.length - 1], {forward: 0, turn: -1});
    r.camera.updateMatrixWorld(true);
    assert.ok(Math.abs(r.camera.getWorldPosition(new THREE.Vector3()).z - r.eye.z) < 1e-6, 'the eyes are where it says');
    assert.equal(r.controls.isSeated(), false, 'a W while riding does not ask to stand up from a seat');
});

test('a teleport gets off (the ride is told); unmount sets the walker down at a point with a short ride', () => {
    const r = rider();
    r.controls.mount(r.handler);
    r.controls.teleport([0, 0, 0], 0);
    assert.equal(r.controls.isMounted(), false);
    assert.deepEqual(r.left, ['teleport']);
    const s = rider();
    s.controls.mount(s.handler);
    assert.equal(s.controls.unmount([3, 0, 0]), true);
    assert.equal(s.controls.isMounted(), false);
    for (let i = 0; i < 120; i++) {
        s.controls.update(1 / 60);
    }
    s.camera.updateMatrixWorld(true);
    const at = s.camera.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(at.x - 3) < 0.01 && Math.abs(at.z) < 0.01, 'set down there: ' + at.toArray());
    assert.equal(s.left.length, 0, 'getting off by the ride does not tell the ride again');
});

test('a drive that returns null (got off) ends the mount', () => {
    const r = rider();
    r.controls.mount(Object.assign({}, r.handler, {drive: () => null}));
    r.controls.update(1 / 60);
    assert.equal(r.controls.isMounted(), false);
});

test('a walk to somebody ends with a turn to them: the controls say so until the view rests', () => {
    const r = rider();
    r.controls.teleport([0, 0, 0], 0);
    assert.equal(r.controls.isTurning(), false);
    assert.equal(r.controls.walkToGoal([0, 0, -1.5], {face: [3, 1.5, -1.5], nojump: true}), true);
    let frames = 0;
    while (r.controls.isWalking() && frames++ < 600) {
        r.controls.update(1 / 60);
    }
    // The walk is over and the turn begins: here a talk opened, a quarter turn away from the one talked to.
    const away = () => Math.abs(r.controls.getYaw() - -90);
    assert.ok(away() > 45, 'still facing ' + r.controls.getYaw());
    assert.equal(r.controls.isTurning(), true);
    while (r.controls.isTurning() && frames++ < 700) {
        r.controls.update(1 / 60);
    }
    assert.ok(away() < 2, 'at rest facing ' + r.controls.getYaw());
});

test('the visitor\'s own mouse breaks the turn off: it is over, so nobody waits for it', () => {
    const r = rider();
    r.controls.teleport([0, 0, 0], 0);
    r.controls.walkToGoal([0, 0, -1.5], {face: [3, 1.5, -1.5], nojump: true});
    for (let frames = 0; r.controls.isWalking() && frames < 600; frames++) {
        r.controls.update(1 / 60);
    }
    assert.equal(r.controls.isTurning(), true);
    const pointer = (x) => ({pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true, clientX: x, clientY: 300,
        movementX: 0, movementY: 0, preventDefault: noop, stopPropagation: noop});
    r.fire('pointerdown', pointer(400));
    r.fire('pointermove', pointer(440));
    r.controls.update(1 / 60);
    assert.equal(r.controls.isTurning(), false);
});
