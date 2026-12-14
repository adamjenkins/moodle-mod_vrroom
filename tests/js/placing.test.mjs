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
 * Placing like a hand (runtime/builtin physics.js and carry.js): a rod put down near another snaps parallel and flush
 * to it (side by side, end to end) or centred on the rod below, and never into it; Alt and items without snap put down
 * exactly where pointed; a headset hand that lets go of a rod just above a surface puts it there, not throws it.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createPhysics, CONTACT_GAP} = await import('../../runtime/builtin/amd/src/physics.js');
const {createCarry} = await import('../../runtime/builtin/amd/src/carry.js');
const RAPIER = (await import('../../runtime/builtin/amd/src/rapier-lazy.js')).default;

const UP = new THREE.Vector3(0, 1, 0);
const MM = 0.001;

/**
 * A rod of the Rods preset (1 x 1 x 10 cm, calm, snapping), lying along its own X.
 *
 * @param {string} id
 * @param {number[]} position
 * @param {number} [yaw] Degrees about up.
 * @param {Object} [physics] More physics settings.
 * @returns {Object} an interactable
 */
const rod = (id, position, yaw = 0, physics = {}) => ({id: id, kind: 'grabbable', shape: 'box', size: [0.1, 0.01, 0.01],
    position: position, yaw: yaw, physics: Object.assign({mass: 0.005, calm: true, snap: true}, physics)});

/**
 * A floor and the given things, and their physics.
 *
 * @param {Object[]} things Interactables (yaw in degrees).
 * @returns {Promise<Object>} {physics, floor}
 */
const world = async(things) => {
    const root = new THREE.Group();
    const items = new Map();
    things.forEach((item) => {
        const group = new THREE.Group();
        group.position.set(...item.position);
        group.quaternion.setFromAxisAngle(UP, (item.yaw || 0) * Math.PI / 180);
        group.add(new THREE.Mesh(new THREE.BoxGeometry(...item.size), new THREE.MeshBasicMaterial()));
        root.add(group);
        items.set(item.id, {item: item, kind: item.kind, group: group});
    });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(40, 0.2, 40), new THREE.MeshBasicMaterial());
    floor.position.set(0, -0.1, 0);
    root.add(floor);
    root.updateMatrixWorld(true);
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => [floor], walkmesh: () => false,
        people: () => [], onPlate: () => null});
    assert.equal(await physics.load({root: root, items: items, props: new Map()}, {id: 'r', interactables: things}), true);
    return {physics, floor};
};

const run = (physics, seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
        physics.step(1 / 60);
    }
};

const pos = (physics, key) => physics.get(key).object.position.clone();

/**
 * Degrees between two yaws of [0, 180) (a rod turned half round lies the same way).
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
const yawApart = (a, b) => {
    const d = Math.abs(a - b) % 180;
    return Math.min(d, 180 - d);
};

/**
 * Yaw (degrees) of a body's long axis (its own X), from the room's X, in [0, 180).
 *
 * @param {Object} physics
 * @param {string} key
 * @returns {number}
 */
const yawOf = (physics, key) => {
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(physics.get(key).object.quaternion);
    return ((Math.atan2(-x.z, x.x) * 180 / Math.PI) + 360) % 180;
};

/**
 * Where b is in a's frame (along a's length, up, across a).
 *
 * @param {Object} physics
 * @param {string} a
 * @param {string} b
 * @returns {Object} THREE.Vector3
 */
const inFrameOf = (physics, a, b) => pos(physics, b).sub(pos(physics, a))
    .applyQuaternion(physics.get(a).object.quaternion.clone().invert());

/**
 * Hold a body at a yaw and put it down on a surface point.
 *
 * @param {Object} physics
 * @param {string} key
 * @param {number[]} point
 * @param {number} yaw Degrees.
 * @param {Object} [how] More of release()'s how ({free}).
 */
const putAt = (physics, key, point, yaw, how = {}) => {
    assert.equal(physics.take(key, 'me'), true);
    const q = new THREE.Quaternion().setFromAxisAngle(UP, yaw * Math.PI / 180);
    physics.hold(key, [point[0], 0.4, point[2]], [q.x, q.y, q.z, q.w]);
    run(physics, 0.1);
    physics.release(key, Object.assign({put: point}, how));
};

/**
 * A point in a's frame (along, up, across) as a room point.
 *
 * @param {Object} physics
 * @param {string} a
 * @param {number[]} v
 * @returns {number[]}
 */
const nextTo = (physics, a, v) => pos(physics, a).add(new THREE.Vector3(...v).applyQuaternion(physics.get(a).object.quaternion))
    .toArray();

test('a rod put down a little into the side of another lies flush and parallel beside it, and the other stays put', async() => {
    // The other lies turned 20 degrees from the room; the one put down is held 7 degrees off it, 3 mm into it.
    const {physics} = await world([rod('a', [0, 0.005, 0], 20), rod('b', [1, 0.005, 1])]);
    run(physics, 0.5);
    const before = pos(physics, 'a');
    const point = nextTo(physics, 'a', [0.004, 0, 0.007]);
    putAt(physics, 'b', [point[0], 0, point[2]], 27);
    run(physics, 2);
    const rel = inFrameOf(physics, 'a', 'b');
    assert.ok(yawApart(yawOf(physics, 'b'), yawOf(physics, 'a')) < 0.5,
        'parallel to the other, not to the room: ' + yawOf(physics, 'b') + ' against ' + yawOf(physics, 'a'));
    // Flush: touching but for the two contact skins (CONTACT_GAP, 1 mm), which keep the solver from parting them.
    assert.ok(Math.abs(Math.abs(rel.z) - 0.010 - CONTACT_GAP) < 0.3 * MM,
        'flush beside it (1 cm apart, centre to centre): ' + rel.z);
    assert.ok(Math.abs(rel.x) < 0.5 * MM, 'ends lined up (4 mm off is within reach of the snap): ' + rel.x);
    assert.ok(pos(physics, 'a').distanceTo(before) < 0.3 * MM, 'the other was not pushed: '
        + pos(physics, 'a').distanceTo(before));
});

test('a rod put down a little into the end of another lies end to end with it, in line', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0]), rod('b', [1, 0.005, 1])]);
    run(physics, 0.5);
    const before = pos(physics, 'a');
    // 4 mm into its end and 3 mm across.
    putAt(physics, 'b', [0.096, 0, 0.003], 4);
    run(physics, 2);
    const rel = inFrameOf(physics, 'a', 'b');
    assert.ok(Math.abs(rel.x - 0.100 - CONTACT_GAP) < 0.3 * MM, 'end to end (10 cm apart, centre to centre): ' + rel.x);
    assert.ok(Math.abs(rel.z) < 0.5 * MM, 'in line: ' + rel.z);
    assert.ok(yawApart(yawOf(physics, 'b'), yawOf(physics, 'a')) < 0.5, 'parallel');
    assert.ok(pos(physics, 'a').distanceTo(before) < 0.3 * MM, 'the other was not pushed');
});

test('a rod put down on top of another, a little off, is centred on it and stays there', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0], 30), rod('b', [1, 0.005, 1])]);
    run(physics, 0.5);
    const point = nextTo(physics, 'a', [0.004, 0.005, 0.003]);
    putAt(physics, 'b', point, 41);
    run(physics, 3);
    const rel = inFrameOf(physics, 'a', 'b');
    assert.ok(Math.abs(rel.x) < 0.5 * MM && Math.abs(rel.z) < 0.5 * MM, 'centred on the one below: ' + rel.toArray());
    assert.ok(Math.abs(rel.y - 0.010) < 1 * MM, 'resting on it: ' + rel.y);
    assert.ok(yawApart(yawOf(physics, 'b'), yawOf(physics, 'a')) < 0.5, 'lying along it');
});

test('Alt, or an item without snap, puts a rod down exactly where pointed, squared to the room as before', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0]), rod('b', [1, 0.005, 1]), rod('c', [2, 0.005, 2], 0, {snap: false})]);
    run(physics, 0.5);
    // 6 mm clear of a's end and 3 mm across: no overlap, nothing to push.
    putAt(physics, 'b', [0.106, 0, 0.003], 4, {free: true});
    run(physics, 1);
    assert.ok(Math.abs(pos(physics, 'b').x - 0.106) < 0.3 * MM && Math.abs(pos(physics, 'b').z - 0.003) < 0.3 * MM,
        'Alt: where pointed ' + pos(physics, 'b').toArray());
    putAt(physics, 'c', [-0.106, 0, -0.003], 4);
    run(physics, 1);
    assert.ok(Math.abs(pos(physics, 'c').x + 0.106) < 0.3 * MM && Math.abs(pos(physics, 'c').z + 0.003) < 0.3 * MM,
        'no snap: where pointed ' + pos(physics, 'c').toArray());
    assert.ok(yawApart(yawOf(physics, 'c'), 0) < 0.5, 'squared to the room');
});

test('a headset hand that lets go of a rod just above the table, still a little shaky, puts it down there', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.2, 0.5);
    camera.lookAt(0, 0.75, 0);
    camera.updateMatrixWorld(true);
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.8), new THREE.MeshBasicMaterial());
    table.position.set(0, 0.73, 0);
    table.updateMatrixWorld(true);
    const object = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.01));
    object.position.set(0, 0.78, 0);
    object.updateMatrixWorld(true);
    const body = {key: 'r', object: object, holder: '', carry: true, calm: true, snap: true,
        box: new THREE.Box3(new THREE.Vector3(-0.05, -0.005, -0.005), new THREE.Vector3(0.05, 0.005, 0.005))};
    const physics = {active: () => true, get: () => body, keyOf: () => 'r', hold: (k, p) => object.position.set(...p)};
    const released = [];
    const sync = {take: () => {
        body.holder = 'me';
        return true;
    }, release: (k, how) => released.push(how)};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null,
        surfaces: () => [table]});
    const hand = new THREE.Object3D();
    hand.position.set(0, 0.78, 0);
    assert.equal(carry.grab(object, hand), true);
    // The hand shakes a little as it lets go: 1-2 cm over a few frames, faster than a hand at rest.
    [[0, 0.79, 0.01], [0.01, 0.775, 0], [0, 0.785, -0.01]].forEach((p) => {
        const until = performance.now() + 12;
        while (performance.now() < until) {
            // A frame's time passes.
        }
        hand.position.set(...p);
        carry.update();
    });
    carry.letGo(hand);
    assert.equal(released.length, 1);
    assert.ok(Array.isArray(released[0].put), 'put on the table, not thrown: ' + JSON.stringify(released[0]));
    assert.ok(Math.abs(released[0].put[1] - 0.75) < 1 * MM, 'on the table top: ' + released[0].put);
});

test('a headset hand that flings a rod still throws it', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.2, 0.5);
    camera.updateMatrixWorld(true);
    const table = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.04, 0.8), new THREE.MeshBasicMaterial());
    table.position.set(0, 0.73, 0);
    table.updateMatrixWorld(true);
    const object = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.01));
    object.position.set(0, 0.78, 0);
    object.updateMatrixWorld(true);
    const body = {key: 'r', object: object, holder: '', carry: true, calm: true, snap: true,
        box: new THREE.Box3(new THREE.Vector3(-0.05, -0.005, -0.005), new THREE.Vector3(0.05, 0.005, 0.005))};
    const physics = {active: () => true, get: () => body, keyOf: () => 'r', hold: (k, p) => object.position.set(...p)};
    const released = [];
    const sync = {take: () => {
        body.holder = 'me';
        return true;
    }, release: (k, how) => released.push(how)};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null,
        surfaces: () => [table]});
    const hand = new THREE.Object3D();
    hand.position.set(0, 0.78, 0);
    assert.equal(carry.grab(object, hand), true);
    // 10 cm a frame: a throw.
    [[0, 0.79, -0.1], [0, 0.8, -0.2]].forEach((p) => {
        const until = performance.now() + 12;
        while (performance.now() < until) {
            // A frame's time passes.
        }
        hand.position.set(...p);
        carry.update();
    });
    carry.letGo(hand);
    assert.ok(Array.isArray(released[0].velocity), 'thrown: ' + JSON.stringify(released[0]));
});
