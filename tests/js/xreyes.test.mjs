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
 * The eyes of a headset stay where they are while the room is drawn. three.js puts their place in the room on them for each
 * picture (where the visitor stands, and the headset's own place there); asked for their place the usual way, they forget
 * where the visitor stands. In the orrery that drew the Earth from one place and all that came after it from another: its
 * axis without the Earth, and no board on the hand.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xreyes.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
const context = new Proxy({}, {get: (target, key) => {
    if (key === 'measureText') {
        return (text) => ({width: text.length * 16});
    }
    return key === 'createRadialGradient' ? () => ({addColorStop: noop}) : target[key] || noop;
}, set: () => true});
globalThis.document = {createElement: () => ({getContext: () => context, width: 0, height: 0}),
    createElementNS: () => ({addEventListener: noop, removeEventListener: noop}), documentElement: {lang: 'en'}};
globalThis.window = globalThis;
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const sim = await import('../../sim/orrery/amd/src/sim.js');
const xr = await import('../../runtime/builtin/amd/src/xr.js');

/**
 * A visitor's eyes in a headset, as three.js has them while it draws: its own cameras, in no group, with the place in the room
 * written on them.
 *
 * @returns {Object} {xrcamera, eye, stands: THREE.Vector3 where the eye is in the room, at() → where it says it is}
 */
const headset = () => {
    const rig = new THREE.Matrix4().makeRotationY(1.2).setPosition(-12, -0.7, 0.4);
    const pose = new THREE.Matrix4().makeRotationY(0.3).setPosition(0.1, 1.6, 0.2);
    const eye = new THREE.PerspectiveCamera();
    const xrcamera = new THREE.ArrayCamera([eye]);
    [eye, xrcamera].forEach((camera) => {
        camera.matrix.copy(pose);
        camera.matrix.decompose(camera.position, camera.quaternion, camera.scale);
        camera.matrixWorld.multiplyMatrices(rig, camera.matrix);
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    });
    return {xrcamera, eye, stands: new THREE.Vector3().setFromMatrixPosition(eye.matrixWorld),
        at: () => [eye, xrcamera].map((camera) => new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld))};
};

test('bug: drawing the orrery leaves the eyes of the headset where the visitor is', () => {
    const {xrcamera, eye, stands, at} = headset();
    const scene = new THREE.Scene();
    const parent = new THREE.Group();
    scene.add(parent);
    const run = sim.create(THREE, {parent: parent, wwwroot: '', reducedMotion: true});
    run.draw([0, 0], sim.clampValues([1, 0, 1, 35.7, 2, 139.7, sim.FOLLOW.rideEarth]));
    scene.updateMatrixWorld(true);
    const renderer = {xr: {isPresenting: true, getCamera: () => xrcamera}};
    let asked = 0;
    scene.traverse((node) => {
        if (Object.prototype.hasOwnProperty.call(node, 'onBeforeRender')) {
            asked++;
            node.onBeforeRender(renderer, scene, eye, node.geometry, node.material, null);
            at().forEach((place) => assert.ok(place.distanceTo(stands) < 1e-6,
                `${node.name}: the eye stands at ${stands.toArray()}, and is drawn from ${place.toArray()}`));
        }
    });
    assert.ok(asked >= 3, 'something of it looks at the eye');
    run.dispose();
});

if (xr.holdEyes) {
    test('Whatever a simulation asks the eyes of a headset, they stay where the visitor is', () => {
        const {xrcamera, eye, stands, at} = headset();
        xr.holdEyes(xrcamera);
        [eye, xrcamera].forEach((camera) => {
            assert.ok(camera.getWorldPosition(new THREE.Vector3()).distanceTo(stands) < 1e-6);
            camera.getWorldDirection(new THREE.Vector3());
            camera.updateMatrixWorld(true);
        });
        at().forEach((place) => assert.ok(place.distanceTo(stands) < 1e-6));
    });
}
