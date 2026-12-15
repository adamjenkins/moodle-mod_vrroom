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
 * The follow view on a portrait phone (phone pass 2026-12-15, follow-1-walking.png, cm 1318 at 390x844): over a
 * shoulder (levels 1 and 2) the own avatar was big and low, and the touch joystick sat on its body. Framed now so the
 * avatar stands clear of the joystick, still a fair size; a landscape screen keeps its framing.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/followportrait.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createSelfView} = await import('../../runtime/builtin/amd/src/selfview.js');

const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The phone of the pass: 390x844 CSS px; the viewer widens a portrait view to MAX_FOV 110 (viewer.js:135, :4075). */
const PHONE = {width: 390, height: 844, fov: 110};

/**
 * The joystick on that screen, in normalised device coordinates: 120 px square, 1rem from the left, its bottom 25% up
 * (styles.css .vrroom-stick).
 */
const STICK = {left: 16 / PHONE.width * 2 - 1, right: 136 / PHONE.width * 2 - 1,
    bottom: 0.25 * 2 - 1, top: (0.25 * PHONE.height + 120) / PHONE.height * 2 - 1};

/** An element that keeps its listeners and attributes. */
const element = () => ({addEventListener: noop, removeEventListener: noop, setAttribute: noop,
    classList: {toggle: noop, add: noop, contains: () => false}});

/**
 * The follow view at a level, the visitor standing at the origin looking towards -Z on level ground.
 *
 * @param {number} level 1 right shoulder, 2 left.
 * @param {Object} camera The viewer's camera (its fov and aspect).
 * @returns {Promise<Object>} The follow camera.
 */
const followCamera = async(level, camera) => {
    const avatar = {group: new THREE.Group(), setGround: noop, sit: noop, stand: noop, update: noop, dispose: noop,
        setPose: noop, setLabelShown: noop};
    const view = createSelfView(THREE, {camera: camera, canvas: element(), stage: element(), followbutton: element(),
        scene: {add: noop}, seatOf: () => null, look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        standing: () => ({position: [0, 0, 0], yaw: 0}), flying: () => false, movement: () => 'walk', reduced: () => true,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me', follow: level,
        saveFollow: noop, announce: noop, strings: {}});
    view.update(1000);
    await wait();
    view.update(1016);
    const c = view.camera();
    c.updateMatrixWorld(true);
    return c;
};

/**
 * The own avatar's box on the screen: head to toe, its shoulders' width.
 *
 * @param {Object} camera The follow camera.
 * @returns {Object} {left, right, bottom, top, hip} (normalised device coordinates)
 */
const avatarBox = (camera) => {
    const points = [];
    [0, 0.95, 1.75].forEach((y) => [-0.25, 0.25].forEach((x) => points.push(new THREE.Vector3(x, y, 0).project(camera))));
    return {left: Math.min(...points.map((p) => p.x)), right: Math.max(...points.map((p) => p.x)),
        bottom: Math.min(...points.map((p) => p.y)), top: Math.max(...points.map((p) => p.y)),
        hip: new THREE.Vector3(0, 0.95, 0).project(camera).y};
};

[1, 2].forEach((level) => {
    test(`portrait phone, follow level ${level}: the avatar clear of the joystick, a fair size, its body above it`, async() => {
        const camera = await followCamera(level, new THREE.PerspectiveCamera(PHONE.fov, PHONE.width / PHONE.height,
            0.05, 100));
        const box = avatarBox(camera);
        const overlaps = box.left < STICK.right && box.right > STICK.left && box.bottom < STICK.top && box.top > STICK.bottom;
        assert.ok(!overlaps, `the avatar ${JSON.stringify(box)} off the joystick ${JSON.stringify(STICK)}`);
        assert.ok(box.hip > STICK.top, `its body (from the hips up) above the joystick: hips ${box.hip}, stick top ${STICK.top}`);
        assert.ok(box.top - box.bottom > 0.3, `still a fair size: ${((box.top - box.bottom) / 2 * 100).toFixed(0)}% of the height`);
        assert.ok(box.top < 0.5 && box.bottom > -0.9, `on the screen, under the toolbar: ${box.bottom}..${box.top}`);
    });
});

test('a landscape screen keeps the follow view\'s framing: a step behind, over the shoulder, a little above', async() => {
    const camera = await followCamera(1, new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 100));
    assert.ok(Math.abs(camera.position.z - 1.3) < 0.01, 'a step behind: ' + camera.position.z);
    assert.ok(Math.abs(camera.position.x - 0.42) < 0.01, 'over the right shoulder: ' + camera.position.x);
    assert.ok(Math.abs(camera.position.y - (1.6 + 0.18)) < 0.01, 'a little above: ' + camera.position.y);
});
