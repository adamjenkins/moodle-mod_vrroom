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
 * Walking, running and turning with a headset's thumbsticks (vrroomruntime_builtin/xrinput, controls).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrwalk.test.mjs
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
const BOUNDS = {min: [-20, 0, -20], max: [20, 5, 20]};

/**
 * Somebody in a headset with two controllers, in a room with a wall across it at z = -5.
 *
 * @param {Object} [more] More options of the input.
 * @param {string[]} [hands] The controllers there.
 * @returns {Object} {push(hand, x, y, seconds, pressed), feet(), facing(), rig, input, walks}
 */
const visitor = (more = {}, hands = ['left', 'right']) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 3, 0.2), new THREE.MeshBasicMaterial());
    wall.position.set(0, 1.5, -5);
    wall.updateMatrixWorld(true);
    const canvas = {addEventListener: noop, removeEventListener: noop, focus: noop, style: {}, setPointerCapture: noop,
        releasePointerCapture: noop, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600})};
    window.addEventListener = noop;
    const walker = attach(new THREE.PerspectiveCamera(70, 1, 0.05, 500), canvas, {obstacles: () => [wall], isRoom: () => true});
    walker.setBounds(BOUNDS);
    walker.setAllowedPaces(['walk', 'run']);
    const controllers = [new THREE.Group(), new THREE.Group()];
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    camera.position.set(0.3, 1.6, 0.2);
    rig.add(camera);
    const walks = [];
    const input = createXrInput(THREE, {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => camera}}, rig, {camera: camera, getTargets: () => [],
        getBlockers: () => [wall], bounds: () => BOUNDS, teleportAllowed: () => true,
        walkSpeed: (fast) => walker.footSpeed(fast), walkStep: (feet, dx, dz) => walker.walkFrom(feet, dx, dz),
        onWalk: () => walks.push(1), ...more});
    const pads = hands.map((handedness, i) => {
        const gamepad = {axes: [0, 0, 0, 0], buttons: Array.from({length: 6}, () => ({pressed: false}))};
        controllers[i].dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness, gamepad}});
        return gamepad;
    });
    const at = () => camera.getWorldPosition(new THREE.Vector3());
    return {rig, input, walks, look: (deg) => {
        camera.rotation.y = deg * Math.PI / 180;
        camera.updateMatrixWorld(true);
    }, feet: () => [at().x, rig.position.y, at().z],
        facing: () => {
            const ahead = camera.getWorldDirection(new THREE.Vector3());
            return Math.round(Math.atan2(-ahead.x, -ahead.z) * 180 / Math.PI);
        },
        push: (hand, x, y, seconds, pressed = false, held = false) => {
            const pad = pads[hands.indexOf(hand)];
            pad.axes = [0, 0, x, y];
            pad.buttons[3].pressed = pressed;
            const running = [];
            for (let i = 0; i < Math.round(seconds * 72); i++) {
                input.update(1 / 72);
                running.push(input.isRunning());
            }
            if (!held) {
                pad.axes = [0, 0, 0, 0];
                pad.buttons[3].pressed = false;
                input.update(1 / 72);
            }
            return running.some((one) => one);
        }};
};
const near = (a, b, message) => assert.ok(Math.abs(a - b) < 0.1, `${message}: ${a}, not ${b}`);

test('the right stick walks ahead, back and to either side the way one looks, and never turns', () => {
    const v = visitor();
    v.push('right', 0, -1, 1);
    near(v.feet()[2], 0.2 - 2.5, 'one second ahead');
    near(v.feet()[0], 0.3, 'straight');
    v.push('right', 0, 1, 1);
    near(v.feet()[2], 0.2, 'and back');
    v.push('right', 1, 0, 1);
    near(v.feet()[0], 0.3 + 2.5, 'to the right');
    v.push('right', -1, 0, 1);
    near(v.feet()[0], 0.3, 'to the left');
    near(v.feet()[2], 0.2, 'level with where one was');
    v.push('right', 0.707, -0.707, 1);
    near(Math.hypot(v.feet()[0] - 0.3, v.feet()[2] - 0.2), 2.5, 'across, no faster');
    assert.equal(v.facing(), 0);
    assert.equal(v.walks.length, 5);
});

test('the left stick turns smoothly, further the longer and the harder it is pushed, not in steps', () => {
    const v = visitor();
    v.push('left', 1, 0, 0.1);
    assert.ok(v.facing() < -5 && v.facing() > -13, `a little: ${v.facing()}`);
    v.push('left', 1, 0, 0.9);
    assert.ok(Math.abs(v.facing() + 90) < 3, `a second: ${v.facing()}`);
    v.push('left', -0.625, 0, 1);
    assert.ok(Math.abs(v.facing() + 45) < 3, `half the push back: ${v.facing()}`);
    near(v.feet()[2], 0.2, 'a turn is no step');
    near(v.feet()[0], 0.3, 'a turn is no step');
    v.push('left', 0.4, -1, 1);
    assert.ok(Math.abs(v.facing() + 45) < 3, 'pushed ahead, a little aside: no turn');
    near(Math.hypot(v.feet()[0] - 0.3, v.feet()[2] - 0.2), 2.5, 'it walks ahead');
});

test('one goes round a bend: a turn on the way turns the way', () => {
    const v = visitor();
    v.push('right', 0, -1, 0.1, false, true);
    v.push('left', 1, 0, 1, false);
    const from = v.feet();
    v.push('right', 0, -1, 0.4);
    near(v.feet()[0] - from[0], 1, 'ahead is where one looks now');
});

test('somebody who asks for less movement turns in steps', () => {
    const v = visitor({reducedMotion: () => true});
    v.push('left', 1, 0, 1);
    assert.equal(v.facing(), -30);
    v.push('left', 1, 0, 1);
    assert.equal(v.facing(), -60);
});

test('with one controller the stick goes ahead and turns, whichever hand it is in', () => {
    for (const hand of ['left', 'right']) {
        const v = visitor({}, [hand]);
        v.push(hand, 0, -1, 1);
        near(v.feet()[2], 0.2 - 2.5, 'ahead');
        v.push(hand, 1, 0, 1);
        assert.ok(Math.abs(v.facing() + 90) < 3, `round: ${v.facing()}`);
        near(v.feet()[0], 0.3, 'without a step');
    }
});

test('a stick pressed in is faster, half a push slower, and a wall stops', () => {
    const v = visitor();
    assert.equal(v.push('right', 0, -1, 0.5, true), true, 'dimmed at the edge');
    near(v.feet()[2], 0.2 - 2.5, 'twice as fast');
    const slow = visitor();
    assert.equal(slow.push('right', 0, -0.575, 1), false);
    near(slow.feet()[2], 0.2 - 1.25, 'half the push');
    v.push('right', 0, -1, 5, true);
    assert.ok(v.feet()[2] > -4.9 && v.feet()[2] < -4, `before the wall: ${v.feet()[2]}`);
});

test('flying: the right stick goes ahead, back and aside, the left one up, down and round', () => {
    const v = visitor({movement: () => 'fly', bounds: () => ({min: [-50, 0, -50], max: [50, 40, 50]})});
    const flown = (hand, x, y, seconds = 0.5) => {
        const from = v.feet();
        v.push(hand, x, y, seconds);
        return v.feet().map((part, i) => Math.round((part - from[i]) * 10) / 10 + 0);
    };
    assert.deepEqual(flown('left', 0, -1), [0, 2.5, 0], 'up');
    assert.deepEqual(flown('left', 0, 0.5), [0, -1.3, 0], 'down, half the push');
    assert.deepEqual(flown('right', 1, 0), [2.5, 0, 0], 'to the right');
    assert.deepEqual(flown('right', -1, 0), [-2.5, 0, 0], 'to the left');
    assert.deepEqual(flown('right', 0, -1), [0, 0, -2.5], 'ahead');
    assert.deepEqual(flown('right', 0, 1), [0, 0, 2.5], 'back');
    assert.equal(v.facing(), 0, 'without a turn');
    assert.deepEqual(flown('left', -1, 0, 1), [0, 0, 0], 'a turn goes nowhere');
    assert.ok(Math.abs(v.facing() - 90) < 3, `round to the left: ${v.facing()}`);
    assert.equal(flown('right', 0, -1)[0], -2.5, 'ahead is where one looks now');
});

test('one can look round on the way; the next push goes where one looks then', () => {
    const v = visitor();
    v.push('right', 0, -1, 0.4, false, true);
    v.look(90);
    v.push('right', 0, -1, 0.4);
    near(v.feet()[2], 0.2 - 2, 'straight on');
    near(v.feet()[0], 0.3, 'not towards what one looks at');
    v.push('right', 0, -1, 0.4);
    near(v.feet()[0], 0.3 - 1, 'the next push');
});

test('nobody walks where they may not, or who only rests a thumb on the stick', () => {
    const carried = visitor({walkAllowed: () => false});
    carried.push('left', 0, -1, 1);
    near(carried.feet()[2], 0.2, 'carried along');
    const photo = visitor({teleportAllowed: () => false, turnAllowed: () => true});
    photo.push('left', 0, -1, 1);
    near(photo.feet()[2], 0.2, 'in a 360° photo');
    photo.push('right', 1, 0, 1);
    assert.ok(Math.abs(photo.facing() + 90) < 3, 'where either stick turns');
    const resting = visitor();
    resting.push('left', 0, -0.1, 1);
    near(resting.feet()[2], 0.2, 'resting');
    assert.equal(resting.walks.length, 0);
});
