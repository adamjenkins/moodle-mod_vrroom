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

/** A narrower phone, as wide a view. */
const NARROW = {width: 360, height: 740, fov: 110};

/**
 * The joystick on that screen, in normalised device coordinates: 120 px square, 1rem from the left, its bottom 25% up
 * (styles.css .vrroom-stick).
 *
 * @param {Object} phone {width, height}
 * @returns {Object} {left, right, bottom, top}
 */
const stickOn = (phone) => ({left: 16 / phone.width * 2 - 1, right: 136 / phone.width * 2 - 1,
    bottom: 0.25 * 2 - 1, top: (0.25 * phone.height + 120) / phone.height * 2 - 1});

/** An element that keeps its listeners and attributes. */
const element = () => ({addEventListener: noop, removeEventListener: noop, setAttribute: noop,
    classList: {toggle: noop, add: noop, contains: () => false}});

/**
 * The follow view at a level, the visitor standing at the origin looking towards -Z on level ground.
 *
 * @param {number} level 1 right shoulder, 2 left.
 * @param {Object} camera The viewer's camera (its fov and aspect).
 * @param {number|null} wall Metres to a wall behind the visitor, null for open floor.
 * @returns {Promise<Object>} The follow camera.
 */
const followCamera = async(level, camera, wall = null) => {
    const walls = [];
    if (wall !== null) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(20, 6, 0.2), new THREE.MeshBasicMaterial());
        mesh.position.set(0, 3, wall + 0.1);
        mesh.updateMatrixWorld(true);
        walls.push(mesh);
    }
    const avatar = {group: new THREE.Group(), setGround: noop, sit: noop, stand: noop, update: noop, dispose: noop,
        setPose: noop, setLabelShown: noop};
    const view = createSelfView(THREE, {camera: camera, canvas: element(), stage: element(), followbutton: element(),
        scene: {add: noop}, seatOf: () => null, look: () => ({yaw: 0, pitch: 0}), obstacles: () => walls, isXr: () => false,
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

/**
 * A phone's own camera.
 *
 * @param {Object} phone {width, height, fov}
 * @returns {Object}
 */
const phoneCamera = (phone) => new THREE.PerspectiveCamera(phone.fov, phone.width / phone.height, 0.05, 100);

[PHONE, NARROW].forEach((phone) => [1, 2].forEach((level) => {
    test(`portrait phone ${phone.width}, follow level ${level}: the avatar clear of the joystick, a fair size`, async() => {
        const box = avatarBox(await followCamera(level, phoneCamera(phone)));
        const stick = stickOn(phone);
        const overlaps = box.left < stick.right && box.right > stick.left && box.bottom < stick.top && box.top > stick.bottom;
        assert.ok(!overlaps, `the avatar ${JSON.stringify(box)} off the joystick ${JSON.stringify(stick)}`);
        assert.ok(box.hip > stick.top, `its body (from the hips up) above the joystick: hips ${box.hip}, stick top ${stick.top}`);
        assert.ok(box.top - box.bottom > 0.3, `still a fair size: ${((box.top - box.bottom) / 2 * 100).toFixed(0)}% of the height`);
        assert.ok(box.top < 0.5 && box.bottom > -0.9, `on the screen, under the toolbar: ${box.bottom}..${box.top}`);
    });
}));

/**
 * How far below level a camera looks, in degrees.
 *
 * @param {Object} camera
 * @returns {number}
 */
const down = (camera) => -Math.asin(camera.getWorldDirection(new THREE.Vector3()).y) * 180 / Math.PI;

test('portrait phone, a wall close behind: over the shoulder looking ahead, not down onto the own back', async() => {
    for (const wall of [0.5, 0.7, 1, 1.3]) {
        const camera = await followCamera(1, phoneCamera(PHONE), wall);
        assert.ok(camera.position.z < wall, `in front of the wall at ${wall} m: ${camera.position.z}`);
        assert.ok(down(camera) < 5, `a wall ${wall} m behind: it looks ${down(camera).toFixed(1)} degrees down`);
        const middle = new THREE.Vector3(0, 1.6, 0).project(camera).x;
        assert.ok(middle < -0.3, `a wall ${wall} m behind: the head beside the middle of the view, at ${middle.toFixed(2)}`);
    }
});

test('portrait phone, walking away from a wall: the view changes little by little, no jump', async() => {
    let before = null;
    for (let wall = 0.6; wall < 3.6; wall += 0.1) {
        const now = await followCamera(1, phoneCamera(PHONE), wall);
        if (before) {
            assert.ok(Math.abs(down(now) - down(before)) < 3, `at ${wall.toFixed(1)} m: ${down(before)} to ${down(now)} degrees`);
            assert.ok(now.position.distanceTo(before.position) < 0.25, `at ${wall.toFixed(1)} m: the camera jumped`);
        }
        before = now;
    }
    assert.ok(down(before) > 10, 'and far from it the portrait framing: ' + down(before));
});

test('a landscape screen keeps the follow view\'s framing: a step behind, over the shoulder, a little above', async() => {
    const camera = await followCamera(1, new THREE.PerspectiveCamera(70, 16 / 9, 0.05, 100));
    assert.ok(Math.abs(camera.position.z - 1.3) < 0.01, 'a step behind: ' + camera.position.z);
    assert.ok(Math.abs(camera.position.x - 0.42) < 0.01, 'over the right shoulder: ' + camera.position.x);
    assert.ok(Math.abs(camera.position.y - (1.6 + 0.18)) < 0.01, 'a little above: ' + camera.position.y);
});
