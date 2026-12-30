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
 * Where a visitor comes in and which way they face: an opening view over a hole in the floor leads to the floor beside the hole,
 * not to the storey above (arrival.js startAtView); an invisible touch panel turns nobody round (controls.js findStart).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/arrivalplace.test.mjs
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
const {startAtView} = await import('../../runtime/builtin/amd/src/arrival.js');

/** A walker on floors, each [x0, z0, x1, z1, y], among obstacles. */
const visitor = (floors, obstacles = []) => {
    const root = new THREE.Group();
    const v = floors.flatMap(([x0, z0, x1, z1, y]) => [x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    root.add(new THREE.Mesh(geometry));
    const walk = createWalk(THREE, root);
    const canvas = {addEventListener: noop, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop,
        focus: noop, style: {}, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600})};
    const walker = attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), canvas,
        {obstacles: () => obstacles, walkmesh: () => walk, isRoom: () => false});
    walker.setBounds({min: [-10, 0, -10], max: [10, 9, 10]});
    return {walker: walker, walk: walk};
};

test('a view over a hole in the lower floor: the visitor stands beside the hole, not on the gallery above', () => {
    // The hole of a tall clock, 1 m square round the middle, and a gallery over it all.
    const {walker, walk} = visitor([[-10, -10, 10, -0.5, 0], [-10, 0.5, 10, 10, 0], [-10, -0.5, -0.5, 0.5, 0], [0.5, -0.5, 10, 0.5, 0],
        [-10, -10, 10, 10, 3.4]]);
    assert.ok(startAtView(THREE, {position: [0, 1.6, 0], look: [0, 1.6, -5]}, {controls: walker, walk: walk, eye: 1.6}));
    assert.ok(Math.abs(walker.getPosition()[1]) < 0.01, `the feet are ${walker.getPosition()[1]} m up`);
});

test('a view a little under its own floor still leads to that floor', () => {
    const {walker, walk} = visitor([[-10, -10, 10, 10, 0.3]]);
    assert.ok(startAtView(THREE, {position: [0, 0, 0], look: [0, 1.6, -5]}, {controls: walker, walk: walk, eye: 1.6}));
    assert.ok(Math.abs(walker.getPosition()[1] - 0.3) < 0.01);
});

test('an invisible touch panel before a window turns nobody round; a wall does', () => {
    const board = (material) => {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
        mesh.position.set(0, 1.5, -0.7);
        mesh.updateMatrixWorld(true);
        return mesh;
    };
    const facing = (material) => visitor([[-10, -10, 10, 10, 0]], [board(material)]).walker.findStart([0, 0, 0], 0, {}).yaw;
    assert.equal(facing(new THREE.MeshBasicMaterial({transparent: true, opacity: 0.004})), 0, 'turned away from an unseen panel');
    assert.notEqual(facing(new THREE.MeshBasicMaterial()), 0);
});
