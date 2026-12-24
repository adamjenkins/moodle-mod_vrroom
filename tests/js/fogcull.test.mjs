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
 * What the fog hides is not drawn (vrroomruntime_builtin/fogcull), and only that.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {cullByFog} = await import('../../runtime/builtin/amd/src/fogcull.js');

/** A tree of 1 m at a place, drawn with a material. */
const tree = (x, z, material = {}) => {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshStandardMaterial(material));
    mesh.position.set(x, 0, z);
    return mesh;
};
const eyeAt = (x, yaw = 0) => {
    const eye = new THREE.PerspectiveCamera(90, 1, 0.05, 500);
    eye.position.x = x;
    eye.rotation.y = yaw;
    eye.updateMatrixWorld();
    return eye;
};
/** Which of the things are drawn in a frame, as three.js asks; everything is as it was after the frame. */
const drawn = (scene, camera, things) => {
    scene.updateMatrixWorld();
    const before = things.map((thing) => thing.layers.mask);
    scene.onBeforeRender(null, scene, camera, null);
    const seen = things.map((thing) => thing.layers.test(camera.layers));
    scene.onAfterRender(null, scene, camera);
    assert.deepEqual(things.map((thing) => thing.layers.mask), before);
    return seen;
};
const forest = (more = {}) => {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#4f8f5c');
    scene.fog = new THREE.Fog('#4f8f5c', 15, 88);
    Object.assign(scene, more);
    const things = [tree(0, -50), tree(0, -89.5), tree(0, -95), tree(0, -95, {fog: false}),
        tree(0, -95, {blending: THREE.AdditiveBlending, transparent: true})];
    scene.add(...things);
    cullByFog(THREE, scene);
    return {scene: scene, things: things};
};

test('a thing wholly behind the end of the fog is not drawn; one that reaches out of it, has no fog or adds light is', () => {
    const {scene, things} = forest();
    assert.deepEqual(drawn(scene, eyeAt(0), things), [true, true, false, true, true]);
});

test('the fog goes by depth: a thing 95 m off at the edge of the view is not hidden by it', () => {
    const {scene} = forest();
    const aside = tree(-67, -67);
    scene.add(aside);
    assert.deepEqual(drawn(scene, eyeAt(0), [aside]), [true]);
    assert.deepEqual(drawn(scene, eyeAt(0, Math.PI / 4), [aside]), [false]);
});

test('in a headset a thing is left out only when it is behind the fog for both eyes', () => {
    const {scene} = forest();
    // Turned a little outwards, as in some headsets.
    const side = tree(-40, -90.2);
    scene.add(side);
    const [left, right] = [eyeAt(-0.03, 0.05), eyeAt(0.03, -0.05)];
    assert.deepEqual(drawn(scene, left, [side]), [false]);
    assert.deepEqual(drawn(scene, right, [side]), [true]);
    const both = new THREE.ArrayCamera([left, right]);
    assert.deepEqual(drawn(scene, both, [side]), [true]);
});

test('without fog, or before a background of another colour, everything is drawn as before', () => {
    for (const more of [{fog: null}, {background: new THREE.Color('#87ceeb')}, {background: null},
        {fog: new THREE.FogExp2('#4f8f5c', 0.1)}]) {
        const {scene, things} = forest(more);
        assert.deepEqual(drawn(scene, eyeAt(0), things), [true, true, true, true, true]);
    }
});

test('what hangs on a hidden thing is asked for itself, and trees drawn as one count as one', () => {
    const {scene} = forest();
    const far = tree(0, -95);
    const near = tree(0, 60);
    far.add(near);
    const many = new THREE.InstancedMesh(new THREE.SphereGeometry(1), new THREE.MeshStandardMaterial(), 2);
    many.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, -95));
    many.setMatrixAt(1, new THREE.Matrix4().makeTranslation(0, 0, -40));
    scene.add(far, many);
    assert.deepEqual(drawn(scene, eyeAt(0), [far, near, many]), [false, true, true]);
    many.setMatrixAt(1, new THREE.Matrix4().makeTranslation(5, 0, -95));
    many.computeBoundingSphere();
    assert.deepEqual(drawn(scene, eyeAt(0), [many]), [false]);
});
