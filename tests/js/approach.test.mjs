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
 * The walk up to a station clicked from afar (approach.js), with the room's own controls.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const noop = () => undefined;
const page = {reduced: false};
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: page.reduced, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {createApproach} = await import('../../runtime/builtin/amd/src/approach.js');

/** The helmet on the wall of the fire station: what is looked at, and the side it is seen from. */
const HELMET = {look: [-7.83, 1.93, 5.15], floor: 0, ground: [-7.83, 0, 5.15], front: [0, -1], strict: false};

/**
 * Walk up to the helmet with the room's own controls.
 *
 * @param {number[]} from Where the visitor stands, [x, y, z].
 * @param {number} yaw The way they look (degrees).
 * @param {Object} [more] {during(fire): once, as the turn at the end begins, frame (seconds, 1/30), walk: the floor (none: endless),
 *     view: what is walked up to (the helmet), bounds: the room's}
 * @returns {Object} {opened: how often, off: degrees off the helmet as it opened, seconds}
 */
const walkUp = (from, yaw, more = {}) => {
    const view = more.view || HELMET;
    const listeners = {};
    const canvas = {addEventListener: (type, fn) => (listeners[type] = listeners[type] || []).push(fn), removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}), setPointerCapture: noop,
        releasePointerCapture: noop, focus: noop, style: {}, classList: {add: noop, remove: noop, contains: () => false}};
    const controls = attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), canvas, {obstacles: () => [], walkmesh: () => more.walk || null,
        isRoom: () => true, eyeHeight: 1.6, bounds: more.bounds || {min: [-12, 0, -60], max: [12, 6, 14]}});
    const result = {opened: 0, off: null, seconds: 0};
    const approach = createApproach({controls: controls, isRoom: (room) => room === 'fire station', open: () => {
        const at = controls.getPosition();
        const want = Math.atan2(at[0] - view.look[0], at[2] - view.look[2]) * 180 / Math.PI;
        result.opened++;
        result.off = Math.abs(((controls.getYaw() - want + 540) % 360 + 360) % 360 - 180);
    }});
    controls.teleport(from, yaw);
    assert.equal(controls.walkToView(view, {}), true);
    approach.begin('helmet', 'fire station', view);
    const frame = more.frame || 1 / 30;
    let {during} = more;
    for (let i = 0; i < 4000 && !result.opened; i++) {
        controls.update(frame);
        result.seconds += frame;
        if (during && !controls.isWalking() && controls.isTurning()) {
            during((type, x) => (listeners[type] || []).forEach((fn) => fn({pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1,
                isPrimary: true, clientX: x, clientY: 300, movementX: 0, movementY: 0, preventDefault: noop, stopPropagation: noop})));
            during = null;
        }
        approach.update(frame);
    }
    return result;
};

test('a station clicked from afar opens once one faces it, whether a turn is needed or not', () => {
    for (const [from, yaw] of [[[-2.6, 0, 4.4], 0], [[-7.8, 0, -4], 180], [[-7.6, 0, 2.6], 0], [[-7.8, 0, 2.6], 180]]) {
        const {opened, off} = walkUp(from, yaw);
        assert.equal(opened, 1, 'from ' + from);
        assert.ok(off < 1, `${off} degrees off from ${from}`);
    }
});

test('with less motion asked for it opens as one arrives; one\'s own mouse in the turn does not keep it shut', () => {
    page.reduced = true;
    assert.equal(walkUp([-2.6, 0, 4.4], 0).opened, 1);
    page.reduced = false;
    assert.equal(walkUp([-2.6, 0, 4.4], 0, {during: (fire) => {
        fire('pointerdown', 400);
        fire('pointermove', 460);
    }}).opened, 1);
});

test('bug: it opens after a long walk too, and on a slow computer', () => {
    const long = walkUp([-7.8, 0, -45], 180);
    assert.ok(long.seconds > 10, 'the walk took ' + long.seconds + ' s');
    assert.equal(long.opened, 1);
    // One picture every second and a half: the walk goes on in small steps, and takes a minute by the clock.
    assert.equal(walkUp([-2.6, 0, 4.4], 0, {frame: 1.5}).opened, 1);
});

/**
 * A level floor from the wall's foot into the room.
 *
 * @param {number} wall Its edge (x).
 * @param {number} y Its height.
 * @returns {Object} the walk API
 */
const floorTo = (wall, y) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([wall, y, -10, wall, y, 13, 9, y, 13, wall, y, -10, 9, y, 13,
        9, y, -10], 3));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry));
    return createWalk(THREE, root);
};

test('bug: a marker high on a wall, where the floor does not reach under it, opens too', () => {
    // The fire station's helmet hangs at 1.93 m, over a rack: a station counts on its floor 1.3 m under its marker.
    const helmet = {...HELMET, floor: 0.63, ground: [-7.83, 0.63, 5.15], front: [-1, 0]};
    const {opened, off} = walkUp([-2.6, 0, 4.4], 0, {walk: floorTo(-7.35, 0), view: helmet});
    assert.equal(opened, 1);
    assert.ok(off < 1, `${off} degrees off`);
    // Upstairs the same.
    const above = {...helmet, look: [-7.83, 5.53, 5.15], floor: 4.23, ground: [-7.83, 4.23, 5.15]};
    assert.equal(walkUp([-2.6, 3.6, 4.4], 0, {walk: floorTo(-7.35, 3.6), view: above}).opened, 1);
});

/** Places over furniture in the two-storey gallery: x, z, their floor, the one under them, where the visitor stands. */
const PLACES = [[1.75, -6.25, 0, 3.6, [1.75, 0, -2]], [-9, -4.5, 3.6, 0, [-8.5, 3.6, 2.5]]];

/**
 * Level floors, one over the other.
 *
 * @param {number[][]} plates [minx, maxx, minz, maxz, y] each.
 * @returns {Object} the walk API
 */
const floorsOf = (plates) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(plates.flatMap(([a, b, c, d, y]) => [a, y, c, a, y, d, b, y, d,
        a, y, c, b, y, d, b, y, c]), 3));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry));
    return createWalk(THREE, root);
};

test('bug: a marker over a hole in its floor is not taken for one of the storey below', () => {
    // The beacon on the roof of the Dragon's Keep: no floor within a metre of it but the hall's, 4.59 m further down.
    const walk = floorsOf([[-2, 9, -30, -22, 21.25], [3.7, 5.4, -25.1, -22, 25.84]]);
    const bounds = {min: [-20, 0, -40], max: [20, 40, 10]};
    for (const height of [27.7, 27.84]) {
        const floor = height - 1.3;
        const view = {look: [3.749, height, -26.192], floor: floor, ground: [3.749, floor, -26.192], front: null, strict: false};
        assert.equal(walkUp([4.6, 25.84, -22.4], 0, {walk: walk, view: view, bounds: bounds}).opened, 1, 'at ' + height);
    }
});

test('bug: a marker over furniture opens on either level of the two-storey gallery', async() => {
    const buf = readFileSync(new URL('../../environments/builtin/rooms/twostorey-gallery/walk.glb', import.meta.url));
    const gltf = await new Promise((resolve, reject) => new THREE.GLTFLoader()
        .parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', resolve, reject));
    const walk = createWalk(THREE, gltf.scene);
    const bounds = {min: [-10, 0, -7], max: [10, 8, 7]};
    for (const [x, z, floor, other, from] of PLACES) {
        assert.ok(Math.abs(walk.heightAt(x, z, floor) - other) < 0.1, 'only the other level is under it');
        const view = {look: [x, floor + 1.5, z], floor: floor + 0.2, ground: [x, floor + 0.2, z], front: null, strict: false};
        assert.equal(walkUp(from, 0, {walk: walk, view: view, bounds: bounds}).opened, 1, 'on the floor at ' + floor);
    }
});

test('a marker so high that no floor is near where its own was thought to be keeps the one under it', () => {
    const view = {look: [0, 4.2, 0], floor: 2.9, ground: [0, 2.9, 0], front: null, strict: false};
    assert.equal(walkUp([4, 0, 3], 0, {walk: floorsOf([[-9, 9, -9, 9, 0]]), view: view}).opened, 1);
});

test('bug: with no way up to a marker\'s storey one is taken there, not walked to the place under it', () => {
    const walk = floorsOf([[-9, 9, -9, 9, 0], [-9, 9, -9, 9, 3.6]]);
    const view = {look: [0, 5, 0], floor: 3.7, ground: [0, 3.7, 0], front: null, strict: false};
    assert.equal(walkUp([4, 0, 3], 0, {walk: walk, view: view}).opened, 1, 'from below');
    const below = {look: [0, 1.4, 0], floor: 0.1, ground: [0, 0.1, 0], front: null, strict: false};
    assert.equal(walkUp([4, 3.6, 3], 0, {walk: walk, view: below}).opened, 1, 'from above');
});
