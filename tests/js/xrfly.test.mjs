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
 * "Fly" in a headset stops at walls, floors and roofs as on a screen and slides along them, measured at the visitor's head; "Fly
 * through walls" goes through; whoever has put their head into something always gets out (controls.js flyFrom(), xrinput.js).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrfly.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/page.mjs';

const {createXrInput} = await import('../../runtime/builtin/amd/src/xrinput.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const noop = () => undefined;
const BOUNDS = {min: [-20, 0, -20], max: [20, 9, 20]};

/** A box of the room: its size and its middle. */
const box = (size, at) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    mesh.position.set(...at);
    mesh.updateMatrixWorld(true);
    return mesh;
};
// A house: a wall across it at z = -5 (its near face at -4.9), a floor at 0 and a roof at 6.
const house = () => [box([40, 9, 0.2], [0, 4.5, -5]), box([40, 0.2, 40], [0, -0.1, 0]), box([40, 0.2, 40], [0, 6.1, 0])];

/**
 * Somebody in a headset who flies, their eyes 1.6 m up and 0.3 m beside the middle of their room.
 *
 * @param {Object} [how] {hands, mode, things, calm}
 * @returns {Object}
 */
const flier = ({hands = ['left', 'right'], mode = 'fly', things = house(), calm = false} = {}) => {
    window.addEventListener = noop;
    const canvas = {addEventListener: noop, removeEventListener: noop, focus: noop, style: {}, setPointerCapture: noop,
        releasePointerCapture: noop, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600})};
    const walker = attach(new THREE.PerspectiveCamera(70, 1, 0.05, 500), canvas, {obstacles: () => things, isRoom: () => true,
        // On foot a large piece of the room may be left out; a flier is stopped by it.
        covered: () => true});
    walker.setBounds(BOUNDS);
    walker.setAllowedPaces(['walk', 'run', 'fly', 'noclip']);
    walker.setMovement(mode, false);
    const controllers = [new THREE.Group(), new THREE.Group()];
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    camera.position.set(0.3, 1.6, 0);
    rig.add(camera);
    const input = createXrInput(THREE, {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => camera}}, rig, {camera: camera, getTargets: () => [],
        getBlockers: () => [], bounds: () => BOUNDS, teleportAllowed: () => true, reducedMotion: () => calm,
        movement: () => walker.getMovement(), flyStep: (head, floor, move) => walker.flyFrom(head, floor, move)});
    const pads = hands.map((handedness, i) => {
        const gamepad = {axes: [0, 0, 0, 0], buttons: Array.from({length: 6}, () => ({pressed: false}))};
        controllers[i].dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness, gamepad}});
        return gamepad;
    });
    const wait = (seconds) => {
        for (let i = 0; i < Math.round(seconds * 72); i++) {
            input.update(1 / 72);
        }
    };
    return {walker, rig, wait, head: () => camera.getWorldPosition(new THREE.Vector3()).toArray(),
        push: (hand, x, y, seconds) => {
            const pad = pads[hands.indexOf(hand)];
            pad.axes = [0, 0, x, y];
            wait(seconds);
            pad.axes = [0, 0, 0, 0];
            wait(1 / 72);
        },
        // With their own feet, in half a second.
        step: (dx, dz) => {
            for (let i = 0; i < 36; i++) {
                camera.position.x += dx / 36;
                camera.position.z += dz / 36;
                input.update(1 / 72);
            }
        }};
};
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 0.05, `${message}: ${a.toFixed(2)}, not ${b}`);

test('"Fly" stops before a wall, with either controller alone too, and for somebody who wants less movement', () => {
    [{}, {hands: ['right']}, {hands: ['left']}, {calm: true}].forEach((how) => {
        const v = flier(how);
        v.push((how.hands || ['right'])[0], 0, -1, 3);
        near(v.head()[2], -4.6, `the head before the wall, ${JSON.stringify(how)}`);
    });
});

test('it slides along the wall', () => {
    const v = flier();
    v.push('right', 0.707, -0.707, 2);
    // Aslant one comes a little nearer than head-on, as on a screen: 0.3 m are kept the way one flies.
    assert.ok(v.head()[2] > -4.75 && v.head()[2] < -4.5, `before the wall: ${v.head()[2]}`);
    assert.ok(v.head()[0] > 5, `along it: ${v.head()[0]}`);
});

test('up it stops under the roof, down on the floor', () => {
    const v = flier();
    v.push('left', 0, -1, 3);
    near(v.head()[1], 5.8, 'the eyes under the roof');
    v.push('left', 0, 1, 3);
    near(v.rig.position.y, 0, 'on the floor');
});

test('a beam at the height of the eyes stops them', () => {
    const v = flier({things: [box([40, 0.3, 0.2], [0, 1.6, -3])]});
    v.push('right', 0, -1, 2);
    near(v.head()[2], -2.6, 'the head');
});

test('"Fly through walls" goes through, up and down too', () => {
    const v = flier({mode: 'noclip'});
    v.push('right', 0, -1, 2);
    near(v.head()[2], -10, 'through the wall');
    v.push('left', 0, -1, 2);
    near(v.head()[1], 11.6, 'through the roof');
});

test('who walks their own head into a wall, or through it, is not moved; the stick only brings them back', () => {
    [-0.4, -0.9].forEach((far) => {
        const v = flier();
        v.push('right', 0, -1, 3);
        const from = v.rig.position.toArray();
        v.step(0, far);
        v.wait(1);
        assert.deepEqual(v.rig.position.toArray(), from, 'not pushed');
        v.push('right', 0, -1, 1);
        assert.deepEqual(v.rig.position.toArray(), from, 'no way on into it');
        v.push('right', 0, 1, 1);
        assert.ok(v.head()[2] > -2, `out again: ${v.head()[2]}`);
        v.push('right', 0, -1, 3);
        near(v.head()[2], -4.6, 'and the wall stops them as before');
    });
});

test('who steps round a corner of a wall with their own feet flies on from there', () => {
    const v = flier({things: [box([4, 9, 0.2], [2, 4.5, -5])]});
    v.push('right', 0, -1, 3);
    v.step(-1, 0);
    v.step(0, -1.5);
    v.step(1, 0);
    v.push('right', 0, -1, 1);
    assert.ok(v.head()[2] < -9, `on: ${v.head()[2]}`);
});

test('who changes to "Fly" within something gets out of it, and does not get back in', () => {
    const v = flier({mode: 'noclip', things: [box([6, 9, 6], [0, 4.5, -8])]});
    v.push('right', 0, -1, 1.5);
    near(v.head()[2], -7.5, 'in the rock');
    v.walker.setMovement('fly', false);
    v.push('right', 0, 1, 1.5);
    assert.ok(v.head()[2] > -1, `out: ${v.head()[2]}`);
    v.push('right', 0, -1, 3);
    near(v.head()[2], -4.7, 'stopped before it');
});

test('who stands with the legs in a table can go every way but down', () => {
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([x, y]) => {
        const v = flier({things: [box([2, 0.9, 2], [0.3, 0.45, 0])]});
        v.push('right', x, y, 1);
        assert.ok(Math.hypot(v.head()[0] - 0.3, v.head()[2]) > 3, `${x} ${y}: ${v.head()}`);
    });
    const up = flier({things: [box([2, 1.3, 2], [0.3, 0.65, 0])]});
    up.push('left', 0, -1, 0.5);
    near(up.head()[1], 4.1, 'up');
});
