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
const {createCompanion} = await import('../../runtime/builtin/amd/src/companion.js');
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
const controlsOf = (floors, things) => {
    const root = new THREE.Group();
    root.add(...floors);
    const walk = createWalk(THREE, root);
    const canvas = {addEventListener: noop, removeEventListener: noop, getBoundingClientRect: () => ({left: 0, top: 0, width: 800,
        height: 600}), setPointerCapture: noop, releasePointerCapture: noop, focus: noop, style: {},
    classList: {add: noop, remove: noop, contains: () => false}};
    return attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), canvas, {obstacles: () => things,
        walkmesh: () => walk, isRoom: () => true, eyeHeight: 1.6});
};
const canStand = (floors, things) => {
    const controls = controlsOf(floors, things);
    return (at, body) => controls.canStand(at, body);
};
// The grid for somebody of that size, once it is made.
const gridOf = async(controls, body, bounds) => {
    controls.setBounds(bounds);
    const grid = controls.gridFor(body);
    for (let i = 0; i < 400 && !grid.isReady(); i++) {
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.ok(grid.isReady(), 'the grid is made');
    return grid;
};
const BOUNDS = {min: [-16, 0, -36], max: [16, 8, 16]};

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

test('the grid for somebody broad says the same: no narrow bridge, no gap too small, nothing under a beam, a level one too',
    async() => {
        const bridges = await gridOf(controlsOf([floor(10, 10, [0, 0, 10]), floor(1, 8, [0, 0, 1]), floor(3, 8, [8, 0, 1])], []),
            HARRAND, BOUNDS);
        assert.deepEqual([[0, 0, 0], [8, 0, 0], [0, 0, 10]].map((at) => bridges.freeAt(at)), [false, true, true]);
        const rocks = await gridOf(controlsOf([floor(30, 30, [0, 0, 0])], [box([1, 4, 1], [-1.1, 2, 0]), box([1, 4, 1], [1.1, 2, 0]),
            box([6, 0.3, 6], [9, 2.6, 0])]), HARRAND, BOUNDS);
        assert.deepEqual([[0, 0, 0], [9, 0, 0], [0, 0, 8]].map((at) => rocks.freeAt(at)), [false, false, true]);
        const way = rocks.findPath([0, 0, 4], [0, 0, -4]);
        assert.ok(way && way.points.some(([x]) => Math.abs(x) > 2.2), 'round the rocks');
    });

test('bug: a tall one between lamps walks on beside the visitor, round the lamps, and asks no ray for it', async() => {
    const lamps = [-3, -9, -15].flatMap((z) => [box([0.2, 4, 0.2], [3.2, 2, z]), box([0.2, 4, 0.2], [-3.2, 2, z])]);
    const grid = await gridOf(controlsOf([floor(30, 50, [0, 0, -10])], lamps), HARRAND, BOUNDS);
    const rays = THREE.Raycaster.prototype.intersectObjects;
    THREE.Raycaster.prototype.intersectObjects = () => assert.fail('a ray through all of the room');
    try {
        [1.4, 2.5].forEach((speed) => {
            const visitor = {at: [0, 0, 6], yaw: 0, onfoot: true};
            const who = {at: [3, 0, 8], half: HARRAND.half, tall: 4};
            let puts = 0;
            const companion = createCompanion({visitor: () => visitor, fits: (at) => grid.freeAt(at), seen: () => true,
                calm: () => false, stand: noop, way: (from, to) => {
                    const found = grid.findPath(from, to);
                    return found ? found.points.slice(1) : null;
                }, put: (at) => {
                    puts++;
                    who.at = at.slice();
                }, walk: (path, dt, pace) => {
                    const left = Math.hypot(path[0][0] - who.at[0], path[0][2] - who.at[2]);
                    const t = left > 0 ? Math.min(1, pace * dt / left) : 1;
                    who.at = who.at.map((v, i) => v + (path[0][i] - v) * t);
                    const on = t >= 1 ? path.slice(1) : path;
                    return {path: on, there: !on.length};
                }});
            let steps = 0;
            let seen = 0;
            for (let t = 0; t < 1 + 22 / speed; t += 0.033) {
                visitor.at[2] -= t > 1 ? speed * 0.033 : 0;
                companion.step(who, 0.033);
                const aside = Math.abs(Math.atan2(who.at[0] - visitor.at[0], visitor.at[2] - who.at[2])) * 180 / Math.PI;
                steps++;
                seen += Number(aside < 60);
            }
            assert.ok(seen / steps > 0.75, `in the picture ${Math.round(seen / steps * 100)}% of the way at ${speed} m/s`);
            assert.equal(puts, 1, 'on foot all the way');
        });
    } finally {
        THREE.Raycaster.prototype.intersectObjects = rays;
    }
});
