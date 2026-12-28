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
 * How near to the eye things are drawn (vrroomruntime_builtin/nearlimit): farther out high above everything, the camera's own
 * limit close to things, on foot and between frames.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/nearlimit.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createClearance, createNearLimit} from '../../runtime/builtin/amd/src/nearlimit.js';

const FLYING = {flying: true, headset: false, close: false};

/**
 * Wide ground under a sky, and a visitor over it.
 *
 * @param {number} height The eyes' (m).
 * @param {number} [pieces] Pieces of the ground along a side.
 * @returns {Object} {root, rig, camera, limit, to(height), drawn(now, how) → the limit a frame is drawn with}
 */
const scene = (height, pieces = 100) => {
    const root = new THREE.Scene();
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000, pieces, pieces), new THREE.MeshBasicMaterial());
    ground.rotation.x = -Math.PI / 2;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1500), new THREE.MeshBasicMaterial({side: THREE.BackSide}));
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 3000);
    rig.add(camera);
    root.add(ground, sky, rig);
    const limit = createNearLimit(THREE, {root: root, skip: rig});
    const to = (y) => {
        rig.position.y = y;
        root.updateMatrixWorld(true);
    };
    to(height);
    const drawn = (now, how = FLYING) => {
        limit.before(camera, now, how);
        const near = camera.near;
        const seen = camera.projectionMatrix.elements[14];
        limit.after();
        assert.equal(camera.near, 0.05, 'between frames as ever');
        if (!how.headset) {
            // (2 far near / (near - far) is in the projection the frame is drawn with.)
            assert.ok(Math.abs(seen - 2 * 3000 * near / (near - 3000)) < 1e-9);
        }
        return near;
    };
    return {root, rig, camera, limit, to, drawn};
};

test('high up it grows, near the ground and on foot it is the camera\'s own', () => {
    [1, 100].forEach((pieces) => {
        assert.equal(scene(200, pieces).drawn(0), 0.8);
        assert.equal(scene(7, pieces).drawn(0), 0.4);
        assert.equal(scene(3, pieces).drawn(0), 0.05);
    });
    assert.equal(scene(200).drawn(0, {...FLYING, flying: false}), 0.05);
});

test('it is small again before the ground is near, also between two measurements', () => {
    const s = scene(34);
    assert.equal(s.drawn(0), 0.8);
    s.to(4);
    assert.equal(s.drawn(16), 0.05);
    assert.equal(s.drawn(300), 0.05);
    s.to(200);
    assert.equal(s.drawn(600), 0.8);
});

test('something small before the eyes counts, wherever it is; what is hidden does not', () => {
    const s = scene(200);
    const kite = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    kite.position.set(2, 200, 0);
    s.root.add(kite);
    s.to(200);
    assert.equal(s.drawn(0), 0.05);
    kite.visible = false;
    assert.equal(s.drawn(300), 0.8);
    const birds = new THREE.InstancedMesh(kite.geometry, kite.material, 2);
    birds.setMatrixAt(0, new THREE.Matrix4().makeTranslation(500, 0, 0));
    birds.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 201, 2));
    s.root.add(birds);
    s.to(200);
    assert.equal(s.drawn(600), 0.05);
});

test('what darkens the view is never cut off, nor hands in a headset', () => {
    const s = scene(200);
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial());
    veil.position.z = -0.12;
    veil.visible = false;
    s.camera.add(veil);
    assert.equal(s.drawn(0), 0.8);
    veil.visible = true;
    assert.equal(s.drawn(16), 0.1);
    veil.visible = false;
    assert.equal(s.drawn(32, {...FLYING, headset: true}), 0.1);
    assert.equal(s.drawn(48, {...FLYING, close: true}), 0.1);
});

test('the distance is that to the triangles, in the room\'s metres', () => {
    const root = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), new THREE.MeshBasicMaterial());
    ball.scale.setScalar(5);
    root.add(ball);
    root.updateMatrixWorld(true);
    const clear = createClearance(THREE)(root, new THREE.Vector3(0, 12, 0), null, 30);
    assert.ok(Math.abs(clear - 7) < 1e-4, String(clear));
    assert.ok(createClearance(THREE)(root, new THREE.Vector3(), null, 30) > 4.9, 'inside a dome');
    assert.equal(createClearance(THREE)(root, new THREE.Vector3(0, 100, 0), null, 30), 30);
});
