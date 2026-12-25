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
 * A room's sun or moon that the fog leaves out: skydisc.js, what the fog may leave undrawn before it (fogcull.js) and its
 * fields in the room editor (editor_skydisc-lazy.js).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildEnvironment, viewDistance} from '../../runtime/builtin/amd/src/environment.js';
import {discOf} from '../../runtime/builtin/amd/src/skydisc.js';
import {applyDisc, discFields, shownDisc} from '../../amd/src/editor_skydisc-lazy.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const near = (is, wanted, what, by = 0.01) => assert.ok(Math.abs(is - wanted) < by, `${what}: ${is}, not ${wanted}`);

/** A land with a dome of 200 m round it, 40 m off the middle. */
const land = async(disc, dome = true) => {
    const model = new THREE.Group();
    if (dome) {
        const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 64, 32), new THREE.MeshBasicMaterial({side: THREE.BackSide}));
        sky.name = 'sky';
        sky.position.x = 40;
        model.add(sky);
    }
    const env = {type: 'pack', pack: 'p', room: 'r', url: 'room.glb', bounds: {min: [-9, 0, -9], max: [9, 0, 9]}, disc: disc};
    const built = await buildEnvironment(THREE, env, {loadAsync: () => Promise.resolve({scene: model, animations: []})});
    const mesh = built.group.getObjectByName('vrroom-skydisc');
    return {group: built.group, mesh: mesh};
};
const eyeAt = (x, y, z) => {
    const eye = new THREE.PerspectiveCamera(90, 1, 0.05, 1000);
    eye.position.set(x, y, z);
    eye.updateMatrixWorld();
    return eye;
};
/** Where an eye sees the disc: its direction, distance and half its width. */
const seen = ({group, mesh}, eye) => {
    group.updateMatrixWorld(true);
    mesh.onBeforeRender(null, null, eye);
    const at = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).sub(eye.position);
    const front = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
    return {distance: at.length(), direction: at.clone().normalize(), front: front,
        half: Math.atan(new THREE.Vector3().setFromMatrixScale(mesh.matrixWorld).x / at.length()) * 180 / Math.PI};
};

test('A disc keeps within its limits, and what is no disc is none', () => {
    assert.deepEqual(discOf({disc: {yaw: 400, size: 3, soft: '1', color: 'red'}}),
        {color: '#fff1d6', yaw: 180, height: 20, size: 3, soft: 0.2});
    [undefined, null, false, [], 'sun'].forEach((disc) => assert.equal(discOf({disc: disc}), null));
    assert.equal(discOf(null), null);
});

test('The disc stands in its direction from every place, before the dome, and faces the eye', async() => {
    const room = await land({yaw: 90, height: 30, size: 8});
    for (const [x, y, z] of [[0, 1.6, 0], [150, 1.6, 60], [-120, 30, -50]]) {
        const is = seen(room, eyeAt(x, y, z));
        // 90 degrees to the left of -Z is -X.
        near(is.direction.x, -Math.cos(Math.PI / 6), 'x');
        near(is.direction.y, 0.5, 'y');
        near(is.direction.z, 0, 'z');
        near(is.front.dot(is.direction), -1, 'faces the eye');
        near(is.half, 4, 'half its size');
        const point = is.direction.clone().multiplyScalar(is.distance).add(new THREE.Vector3(x - 40, y, z));
        assert.ok(point.length() < 199.5, `inside the dome (${point.length()})`);
        assert.ok(point.length() > 180, `and near it (${point.length()})`);
    }
});

test('Without a dome the disc is behind all else, yet before the end of what is drawn', async() => {
    const is = seen(await land({yaw: 0, height: 10}, false), eyeAt(0, 1.6, 0));
    assert.ok(is.distance > 900 && is.distance < 1000);
});

test('The disc takes no fog, covers nothing, catches no ray and does not make the room wider', async() => {
    const room = await land({yaw: 0});
    const {material} = room.mesh;
    assert.equal(material.fog, false);
    assert.equal(material.depthWrite, false);
    assert.equal(material.depthTest, true);
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(0, Math.sin(0.35), -Math.cos(0.35)));
    seen(room, eyeAt(0, 1.6, 0));
    assert.equal(ray.intersectObject(room.mesh).length, 0);
    assert.equal(viewDistance(THREE, room.group), viewDistance(THREE, (await land(false)).group));
    assert.equal((await land(false)).mesh, undefined);
    const hall = await buildEnvironment(THREE, {type: 'preset', shape: {kind: 'courtyard', radius: 9}, disc: {}});
    assert.ok(hall.group.getObjectByName('vrroom-skydisc'));
});

test('Where the fog ends in the background a thing covers the disc only as much as it is still seen', async() => {
    const {group, mesh} = await land({yaw: 0, height: 5, size: 6, soft: 0.3});
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#b98452');
    scene.fog = new THREE.Fog('#b98452', 11, 66);
    scene.add(group);
    const {uniforms, defines} = mesh.material;
    const fog = () => {
        mesh.onBeforeRender(null, scene, eyeAt(0, 1.6, 0));
        return [uniforms.fogged.value, uniforms.fognear.value, uniforms.fogfar.value];
    };
    assert.deepEqual(fog(), [1, 11, 66]);
    // Another sky: a hill keeps its shape before it and covers the sun.
    scene.background = new THREE.Color('#88aaff');
    assert.deepEqual(fog(), [0, 0, 0]);
    scene.background = scene.fog = null;
    assert.deepEqual(fog(), [0, 0, 0]);
    // The layers, from the nearest: the first n of them make n parts of the whole, also at the soft edge.
    const count = Number(defines.LAYERS);
    const layers = Array.from(new Set(mesh.geometry.getAttribute('layer').array));
    assert.deepEqual(layers, Array.from({length: count}, (none, i) => i + 1));
    assert.equal(mesh.geometry.getIndex().count, count * 48 * 3);
    [1, 0.4].forEach((all) => layers.reduce((under, layer) => {
        const now = under + (1 - under) * all / (count - all * (layer - 1));
        near(now, all * layer / count, `layer ${layer} of ${all}`, 1e-9);
        return now;
    }, 0));
});

const field = (id, label, path, type, extra) => Object.assign({id: id, path: path, type: type}, extra);

test('In the editor a scene follows its room until somebody changes the disc', () => {
    const room = {disc: {yaw: 30, height: 12, size: 9, color: '#ffcc88', soft: 0.5}};
    const env = {type: 'pack'};
    assert.equal(discFields(env, room, {}, field).length, 6);
    assert.equal(shownDisc(env, room).yaw, 30);
    assert.ok(applyDisc(env, room, 'size', '14'));
    assert.deepEqual(env.disc, {...room.disc, size: 14});
    assert.equal(room.disc.size, 9);
    assert.ok(applyDisc(env, room, 'on', false));
    assert.equal(env.disc, false);
    assert.equal(discFields(env, room, {}, field).length, 1);
    assert.equal(applyDisc(env, room, 'size', '14'), false);
    assert.ok(applyDisc(env, room, 'on', true));
    assert.equal('disc' in env, false);
});

test('In the editor a room without a disc gets one, and wrong values are not stored', () => {
    const env = {type: 'preset'};
    assert.equal(discFields(env, null, {}, field)[0].checked, false);
    assert.ok(applyDisc(env, null, 'on', true));
    assert.deepEqual(env.disc, {color: '#fff1d6', yaw: 0, height: 20, size: 6, soft: 0.2});
    [['yaw', '181'], ['size', ''], ['size', '0'], ['soft', 'x'], ['color', 'red'], ['nothing', '1']]
        .forEach(([key, raw]) => assert.equal(applyDisc(env, null, key, raw), false, key));
    assert.ok(applyDisc(env, null, 'color', '#FF0000'));
    assert.equal(env.disc.color, '#ff0000');
    applyDisc(env, null, 'on', false);
    assert.deepEqual(env, {type: 'preset'});
});
