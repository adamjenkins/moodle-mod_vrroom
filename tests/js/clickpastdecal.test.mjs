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
 * A decal is a picture, not a wall: a click on the floor beyond one walks there (vrroomruntime_builtin/controls).
 *
 * Found at the post office door of the linked-rooms street (2026-12-22): four steps up to a raised doorway, and
 * across the doorway, at the foot of the front wall, the room kit's skirting shadow strip (an upright unlit
 * "decal-strip" quad, 0.34 m high). From the pavement, a click on the floor in the doorway started no walk: its ray
 * passed under the strip's top edge, and the strip, being in the viewer's obstacle list like any room mesh, hid the
 * floor point (controls walkMeshPoint, CLICKSLACK). Clicks on the steps, whose rays end before the strip, walked.
 * util isDecal() already kept decals out of carrying and the creatures' way; now the walker's obstacles too.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/clickpastdecal.test.mjs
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

/** @var {number} The doorway's floor height: four steps up. */
const RISE = 0.6;
/** @var {number} The front wall's inner face (z): the doorway runs from here (in) to WALL + 0.3 (out). */
const WALL = -2.9;

/**
 * The walk mesh: pavement at y 0 (z 0 to 6), the steps' ramp up to RISE (z 0 to -1.2), the landing, and the doorway
 * floor beyond (to z -7), 4 m wide.
 *
 * @returns {Object} the walk API
 */
const walkMesh = () => {
    const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
    const v = [
        ...quad([-2, 0, 6], [2, 0, 6], [2, 0, 0], [-2, 0, 0]),
        ...quad([-2, 0, 0], [2, 0, 0], [2, RISE, -1.2], [-2, RISE, -1.2]),
        ...quad([-2, RISE, -1.2], [2, RISE, -1.2], [2, RISE, -7], [-2, RISE, -7]),
    ];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry));
    return createWalk(THREE, root);
};

/**
 * An upright strip across the doorway at the wall's inner face, 0.34 m high from the doorway floor, as the room kit
 * draws its skirting shadow (studio.py: an unlit quad of a "decal-strip" material).
 *
 * @param {string} name The material's name.
 * @returns {Object} THREE.Mesh
 */
const strip = (name) => {
    const material = new THREE.MeshBasicMaterial({transparent: true});
    material.name = name;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(8, 0.34), material);
    mesh.position.set(0, RISE + 0.17, WALL);
    mesh.updateMatrixWorld(true);
    return mesh;
};

/**
 * The front wall either side of the 2 m doorway and above it (to 3 m): what a click cannot see through.
 *
 * @returns {Object[]} THREE.Mesh
 */
const wall = () => [[-2.5, 3], [2.5, 3]].map(([x, w]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, 3, 0.3), new THREE.MeshBasicMaterial());
    mesh.position.set(x, RISE + 1.5, WALL + 0.15);
    mesh.updateMatrixWorld(true);
    return mesh;
});

/**
 * A visitor standing at a spot, facing -z, who clicks a floor point and walks for a while.
 *
 * @param {Object[]} obstacles The obstacle meshes, as the viewer gives them.
 * @param {number[]} from Where the visitor stands [x, y, z].
 * @param {number[]} target The clicked floor point.
 * @returns {Object} {route: the route right after the click, or null; at: [x, y, z] after 8 s}
 */
const clickWalk = (obstacles, from, target) => {
    const canvas = {
        addEventListener: noop,
        removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        setPointerCapture: noop,
        releasePointerCapture: noop,
        focus: noop,
        style: {},
    };
    const walk = walkMesh();
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const walker = attach(camera, canvas, {obstacles: () => obstacles, walkmesh: () => walk, isRoom: () => true});
    walker.setBounds({min: [-20, -1, -20], max: [20, 4, 20]});
    walker.teleport(from, 0);
    walker.update(1 / 60);
    const ndc = new THREE.Vector3(...target).project(camera);
    walker.click({x: ndc.x, y: ndc.y});
    const route = walker.getRoute();
    for (let i = 0; i < 480; i++) {
        walker.update(1 / 60);
    }
    const p = walker.getPosition();
    return {route: route, at: Array.isArray(p) ? p : [p.x, p.y, p.z]};
};

test('a click on the doorway floor beyond a decal strip walks up the steps and in', () => {
    const {route, at} = clickWalk([...wall(), strip('decal-strip-0')], [0, 0, 2.2], [0, RISE, -4.9]);
    assert.ok(route, 'the click starts a walk');
    assert.ok(Math.abs(at[2] + 4.9) < 0.3 && Math.abs(at[1] - RISE) < 0.05, 'in the doorway: ' + at.map((n) => n.toFixed(2)));
});

test('a click on the steps walks up them (as before)', () => {
    const {route} = clickWalk([...wall(), strip('decal-strip-0')], [0, 0, 2.2], [0, 0.3, -0.6]);
    assert.ok(route, 'the click starts a walk');
});

test('the same strip made of a real material still hides the floor beyond it (as before)', () => {
    const {route, at} = clickWalk([...wall(), strip('skirting-board')], [0, 0, 2.2], [0, RISE, -4.9]);
    assert.equal(route, null, 'no walk to a floor point behind a solid thing');
    assert.ok(Math.abs(at[2] - 2.2) < 0.01, 'the walker stays');
});
