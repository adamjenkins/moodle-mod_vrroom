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
 * Page Up and Page Down tilt the view of somebody who walks; and which way one faces at the end of a staircase.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/keylook.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
const heard = {};
globalThis.window = globalThis;
window.addEventListener = (type, run) => {
    (heard[type] = heard[type] || []).push(run);
};
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

const mesh = (corners) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
};
const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
/** A floor between two x and two z, at a height. */
const floor = (x0, x1, z0, z1, y) => quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);

const visitor = (corners, more = {}) => {
    const on = {};
    const canvas = {style: {}, dataset: {}, tabIndex: 0, focus: noop, setPointerCapture: noop, releasePointerCapture: noop,
        hasPointerCapture: () => false, removeEventListener: noop, clientWidth: 1000, clientHeight: 700,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 1000, height: 700}),
        addEventListener: (type, run) => {
            (on[type] = on[type] || []).push(run);
        }};
    const camera = new THREE.PerspectiveCamera(60, 10 / 7, 0.05, 200);
    const drawn = [mesh(corners)].concat(more.drawn || []);
    const root = new THREE.Group();
    root.add(mesh(corners));
    const walk = createWalk(THREE, root);
    const controls = attach(camera, canvas, Object.assign({walkmesh: () => walk, obstacles: () => drawn, isRoom: () => true,
        eyeHeight: 1.6, bounds: {min: [-20, 0, -30], max: [20, 10, 20]}}, more));
    const event = (code) => ({code, key: code, repeat: false, preventDefault: noop});
    return {controls, camera,
        press: (code) => (on.keydown || []).forEach((run) => run(event(code))),
        release: (code) => (heard.keyup || []).forEach((run) => run(event(code))),
        run: (seconds) => {
            for (let t = 0; t < seconds; t += 0.05) {
                controls.update(0.05);
            }
        },
        /** How far up one looks (degrees). */
        tilt: () => {
            camera.updateMatrixWorld(true);
            return Math.asin(camera.getWorldDirection(new THREE.Vector3()).y) * 180 / Math.PI;
        }};
};

test('Page Down looks down while one walks, Page Up up again and stops level; pressed anew it goes on up', () => {
    const v = visitor(floor(-10, 10, 10, -10, 0));
    v.controls.teleport([0, 0, 0], 0);
    v.press('PageDown');
    v.run(0.5);
    v.release('PageDown');
    assert.ok(v.tilt() < -20, 'looks down: ' + v.tilt().toFixed(1));
    v.press('KeyW');
    v.run(0.5);
    v.release('KeyW');
    assert.ok(v.tilt() < -20, 'the view stays as it was put while one walks on: ' + v.tilt().toFixed(1));
    v.press('PageUp');
    v.run(3);
    assert.ok(Math.abs(v.tilt()) < 0.01, 'stops level: ' + v.tilt().toFixed(1));
    v.release('PageUp');
    v.press('PageUp');
    v.run(0.5);
    v.release('PageUp');
    assert.ok(v.tilt() > 20, 'and up: ' + v.tilt().toFixed(1));
});

test('at a lectern the two keys turn the slides and leave the view alone', () => {
    const v = visitor(floor(-10, 10, 10, -10, 0), {pageKeys: () => true});
    v.controls.teleport([0, 0, 0], 0);
    v.press('PageDown');
    v.run(0.5);
    v.release('PageDown');
    assert.ok(Math.abs(v.tilt()) < 0.01, v.tilt().toFixed(1));
});

/** Ground, a stair of 3 m up to z -5, and what is at its top. */
const RISE = 3;
const stair = {foot: [0, 0, 0], head: [0, RISE, -5]};
const ground = [...floor(-1, 1, 12, 0, 0), ...quad([-1, 0, 0], [1, 0, 0], [1, RISE, -5], [-1, RISE, -5])];
const facing = (top, drawn = []) => {
    const v = visitor([...ground, ...top], {stairs: () => [Object.assign({width: 2}, stair)], drawn});
    v.controls.teleport([0, 0, 0.5], 0);
    v.run(0.2);
    assert.equal(v.controls.walkToStairsAt([0, RISE / 2, -2.5]), 'up');
    v.run(12);
    const p = v.controls.getPosition();
    assert.ok(p[1] > RISE - 0.2, 'upstairs: ' + p.map((n) => n.toFixed(2)));
    v.camera.updateMatrixWorld(true);
    const way = v.camera.getWorldDirection(new THREE.Vector3());
    return {ahead: -way.z, side: way.x};
};

test('on a short deck with a view one faces the way one came up, not back down', () => {
    const way = facing(floor(-1, 1, -5, -5.9, RISE));
    assert.ok(way.ahead > 0.9, JSON.stringify(way));
});

const wall = () => {
    const box = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 0.2), new THREE.MeshBasicMaterial());
    box.position.set(0, RISE + 1.5, -6.1);
    box.updateMatrixWorld(true);
    return box;
};

test('with a wall ahead and a corridor to the side one faces the corridor', () => {
    const way = facing(floor(-1, 7, -5, -5.9, RISE), [wall()]);
    assert.ok(way.side > 0.7, JSON.stringify(way));
});

test('at a dead end one turns round rather than face the wall', () => {
    const way = facing(floor(-1, 1, -5, -5.9, RISE), [wall()]);
    assert.ok(way.ahead < -0.5, JSON.stringify(way));
});
