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
 * Tests of walking along the edge of a walk mesh (vrroomruntime_builtin/controls, 0.2.3): a walker held against an edge
 * at an angle slides along it, round the curve cut round a post and round a corner of a cut, and in a nook it stops
 * without going back and forth. The cut round the post has 32 sides, as a room's cut-back walk floor has.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/walkslide.test.mjs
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
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

/**
 * A walk mesh at y 0 of triangles.
 *
 * @param {number[][]} tris [[x, z, x, z, x, z], ...]
 * @returns {Object} the walk API
 */
const walkOf = (tris) => {
    const v = [];
    tris.forEach((t) => v.push(t[0], 0, t[1], t[2], 0, t[3], t[4], 0, t[5]));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry));
    return createWalk(THREE, root);
};

/**
 * The floor of a square of side 2 * half round the origin, less the 32-sided cut of radius r round a post there.
 *
 * @param {number} half Half the square's side.
 * @param {number} r The cut's radius.
 * @returns {number[][]} triangles
 */
const roundPost = (half, r) => {
    const tris = [];
    const n = 32;
    // Where the square's edge is in direction a: each side of the cut is joined to it by two triangles.
    const out = (a) => {
        const c = Math.cos(a);
        const s = Math.sin(a);
        const k = half / Math.max(Math.abs(c), Math.abs(s));
        return [c * k, s * k];
    };
    for (let i = 0; i < n; i++) {
        const a = i * 2 * Math.PI / n;
        const b = (i + 1) * 2 * Math.PI / n;
        const ia = [Math.cos(a) * r, Math.sin(a) * r];
        const ib = [Math.cos(b) * r, Math.sin(b) * r];
        const oa = out(a);
        const ob = out(b);
        tris.push([...ia, ...oa, ...ob], [...ia, ...ob, ...ib]);
    }
    return tris;
};

/**
 * A walker on a walk mesh, keyboard only.
 *
 * @param {Object} walk The walk API.
 * @returns {Object} {walker, hold(code, seconds) → positions every frame}
 */
const walkerOn = (walk) => {
    const listeners = {};
    const canvas = {
        addEventListener: (type, fn) => {
            (listeners['c:' + type] = listeners['c:' + type] || []).push(fn);
        },
        removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        setPointerCapture: noop,
        releasePointerCapture: noop,
        focus: noop,
        style: {},
    };
    window.addEventListener = (type, fn) => {
        (listeners['w:' + type] = listeners['w:' + type] || []).push(fn);
    };
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const walker = attach(camera, canvas, {obstacles: () => [], walkmesh: () => walk, isRoom: () => true});
    const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
    const event = (code) => ({code: code, key: code, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false,
        repeat: false, preventDefault: noop});
    const hold = (code, seconds) => {
        fire('c:keydown', event(code));
        const track = [];
        for (let i = 0; i < Math.round(seconds * 60); i++) {
            walker.update(1 / 60);
            track.push(walker.getPosition());
        }
        fire('w:keyup', event(code));
        return track;
    };
    return {walker, hold};
};

/**
 * The yaw (degrees, as teleport takes it) that walks forward along (dx, dz): forward is (-sin yaw, -cos yaw).
 *
 * @param {number} dx Way in x.
 * @param {number} dz Way in z.
 * @returns {number} degrees
 */
const yawFor = (dx, dz) => Math.atan2(-dx, -dz) * 180 / Math.PI;

test('a walker held against the cut round a post, a little off its middle, goes round it', () => {
    const w = walkerOn(walkOf(roundPost(4, 0.5)));
    const yaw = yawFor(0, -1);
    w.walker.teleport([0.12, 0, 2], yaw);
    const end = w.hold('KeyW', 4).pop();
    assert.ok(end[2] < -1, 'got past the post: ' + JSON.stringify(end));
});

test('a walker held at an angle against a slanting edge slides along it', () => {
    // Floor on the near side of the line x + 2z = 1 (an edge at about 27 degrees to x).
    const w = walkerOn(walkOf([[-5, 3, 5, -2, 5, 4], [-5, 3, 5, 4, -5, 4]]));
    const yaw = yawFor(0.3, -1);
    w.walker.teleport([-1, 0, 2], yaw);
    const track = w.hold('KeyW', 3);
    const end = track.pop();
    assert.ok(end[0] > 1.2, 'slid along the edge: ' + JSON.stringify(end));
    assert.ok(end[0] + 2 * end[2] > 1 - 0.05, 'stayed on the floor');
});

test('a walker held into a nook stops there, without going back and forth', () => {
    // Floor inside a wedge of 60 degrees opening towards +z, its point at the origin; walked straight into the point.
    const w = walkerOn(walkOf([[0, 0, 4 / Math.sqrt(3), 4, -4 / Math.sqrt(3), 4]]));
    const yaw = yawFor(0, -1);
    w.walker.teleport([0.05, 0, 2], yaw);
    const track = w.hold('KeyW', 4);
    const last = track.slice(-60);
    const spread = Math.max(...last.map((p) => Math.hypot(p[0] - last[0][0], p[2] - last[0][2])));
    assert.ok(last[0][2] < 0.6, 'got into the nook: ' + JSON.stringify(last[0]));
    assert.ok(spread < 0.01, 'still in the last second (' + spread.toFixed(3) + ' m)');
});
