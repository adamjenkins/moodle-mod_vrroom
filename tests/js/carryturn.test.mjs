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
 * Turning and putting down a held thing (runtime/builtin carry.js and physics.js, 0.2.6): the turns are about the axes
 * of the frame that turns with the view, a thing is held as it lay, a thing that is not calm is put down exactly as it
 * was held (a cylinder on its side stays on its side and rolls when pushed), and a calm one goes to the nearest square
 * orientation.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createPhysics} = await import('../../runtime/builtin/amd/src/physics.js');
const {createCarry, turnHeld, viewFrame, TURN_STEP, PUSH_SPEEDS} = await import('../../runtime/builtin/amd/src/carry.js');
const RAPIER = (await import('../../runtime/builtin/amd/src/rapier-lazy.js')).default;

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Where a thing's own up axis points.
 *
 * @param {Object} q THREE.Quaternion
 * @returns {Object} THREE.Vector3
 */
const upOf = (q) => UP.clone().applyQuaternion(q);

/**
 * Degrees between two directions.
 *
 * @param {Object} a THREE.Vector3
 * @param {Object} b THREE.Vector3
 * @returns {number}
 */
const degrees = (a, b) => a.angleTo(b) * 180 / Math.PI;

/**
 * A room with a floor and the given things, and its physics.
 *
 * @param {Object[]} things Interactables.
 * @returns {Promise<Object>} {physics, handle}
 */
const world = async(things) => {
    const root = new THREE.Group();
    const items = new Map();
    things.forEach((item) => {
        const group = new THREE.Group();
        group.position.set(...item.position);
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
    return {physics, root};
};

const run = (physics, seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
        physics.step(1 / 60);
    }
};

test('turns are about the held frame: tilt away tips the top ahead, roll right tips it right, turn left turns ahead', () => {
    const q = new THREE.Quaternion();
    turnHeld(THREE, q, 'tiltaway', 90);
    assert.ok(degrees(upOf(q), new THREE.Vector3(0, 0, 1)) < 1e-6, 'top now points ahead (+Z of the frame)');
    turnHeld(THREE, q, 'tiltback', 90);
    assert.ok(degrees(upOf(q), UP) < 1e-6, 'and back');
    turnHeld(THREE, q, 'rollright', 90);
    assert.ok(degrees(upOf(q), new THREE.Vector3(-1, 0, 0)) < 1e-6, 'top to the right (-X of a frame facing +Z)');
    const r = new THREE.Quaternion();
    for (let i = 0; i < 6; i++) {
        turnHeld(THREE, r, 'turnleft', TURN_STEP);
    }
    assert.ok(degrees(new THREE.Vector3(0, 0, 1).applyQuaternion(r), new THREE.Vector3(1, 0, 0)) < 1e-6,
        'six steps of 15 degrees: a quarter turn left');
    // The frame turns with the view about up only: looking down does not tip what is held.
    const f = viewFrame(THREE, new THREE.Vector3(0, -0.9, 0.4).normalize());
    assert.ok(degrees(upOf(f), UP) < 1e-6);
});

test('a cylinder held on its side is put down on its side, and rolls when pushed', async() => {
    const cyl = {id: 'cyl', kind: 'grabbable', shape: 'cylinder', size: [0.3, 0.6, 0.3], position: [0, 0.3, 0],
        physics: {mass: 2}};
    const {physics} = await world([cyl]);
    run(physics, 0.5);
    assert.ok(degrees(upOf(physics.get('cyl').object.quaternion), UP) < 1, 'standing at first');
    assert.equal(physics.take('cyl', 'me'), true);
    const side = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    physics.hold('cyl', [0, 1, 0], [side.x, side.y, side.z, side.w]);
    run(physics, 0.2);
    physics.release('cyl', {put: [0, 0, 0]});
    run(physics, 1);
    const lying = physics.get('cyl').object;
    assert.ok(Math.abs(degrees(upOf(lying.quaternion), UP) - 90) < 2, 'on its side, its axis level');
    assert.ok(lying.position.y < 0.2, 'resting on its side (radius 0.15), not stood up: ' + lying.position.y);
    // Pushed across its axis: it rolls (moves along the floor and turns about its axis) and stays on its side.
    physics.take('cyl', 'me');
    physics.hold('cyl', [0, 0.16, 0], [side.x, side.y, side.z, side.w]);
    run(physics, 0.1);
    physics.release('cyl', {velocity: [PUSH_SPEEDS[0], 0, 0]});
    const before = physics.get('cyl').object.quaternion.clone();
    run(physics, 1);
    const after = physics.get('cyl').object;
    assert.ok(after.position.x > 1, 'it rolled on: ' + after.position.x);
    assert.ok(Math.abs(degrees(upOf(after.quaternion), UP) - 90) < 5, 'still on its side');
    assert.ok(Math.abs(after.quaternion.dot(before)) < 0.99, 'it turned as it rolled');
});

test('a calm rod is put down at the nearest right angle: held at 80 degrees it stands, at 10 it lies', async() => {
    const rod = (id, x) => ({id: id, kind: 'grabbable', shape: 'box', size: [0.1, 0.01, 0.01], position: [x, 0.005, 0],
        physics: {mass: 0.005, calm: true}});
    const {physics} = await world([rod('a', 0), rod('b', 1)]);
    run(physics, 0.3);
    const put = (key, deg, x) => {
        physics.take(key, 'me');
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), deg * Math.PI / 180);
        physics.hold(key, [x, 0.5, 0], [q.x, q.y, q.z, q.w]);
        run(physics, 0.1);
        physics.release(key, {put: [x, 0, 0]});
        run(physics, 0.5);
        // Its long axis (+X of the rod) against up.
        return degrees(new THREE.Vector3(1, 0, 0).applyQuaternion(physics.get(key).object.quaternion), UP);
    };
    assert.ok(put('a', 80, 0) < 3, 'stood on end');
    assert.ok(Math.abs(put('b', 10, 1) - 90) < 3, 'laid flat');
});

test('carrying keeps a thing as it lay, turns it with the keys and the bar, and pushes it away', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.6, 5);
    camera.updateMatrixWorld(true);
    const object = new THREE.Object3D();
    object.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);
    object.updateMatrixWorld(true);
    const holds = [];
    const released = [];
    const body = {key: 'cyl', object: object, holder: '', carry: true};
    const physics = {active: () => true, get: () => body, keyOf: () => 'cyl', hold: (k, p, q) => holds.push(q)};
    const sync = {take: () => {
        body.holder = 'me';
        return true;
    }, release: (k, how) => released.push(how)};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null});
    assert.equal(carry.take('cyl'), true);
    carry.update();
    const held = new THREE.Quaternion(...holds.at(-1));
    assert.ok(Math.abs(Math.abs(held.dot(object.quaternion)) - 1) < 1e-6, 'held as it lay (on its side)');
    const key = (code, shift = false) => carry.key({code: code, shiftKey: shift, repeat: false, preventDefault: () => null});
    assert.equal(key('KeyI', true), true);
    carry.update();
    const tipped = new THREE.Quaternion(...holds.at(-1));
    assert.ok(Math.abs(degrees(upOf(tipped), upOf(object.quaternion)) - 90) < 1e-4, 'Shift+I: a right angle');
    assert.equal(key('KeyT'), false, 'T is left to push-to-talk');
    assert.equal(key('KeyE'), false, 'E is left to stepping sideways');
    assert.equal(carry.dragTurn(50, 0), true);
    assert.equal(carry.wheel({deltaY: -100, shiftKey: false}), true);
    assert.equal(key('KeyV'), true);
    assert.equal(carry.holding(), null);
    const v = new THREE.Vector3(...released.at(-1).velocity);
    assert.ok(Math.abs(v.length() - PUSH_SPEEDS[0]) < 1e-6 && v.z > 2.9, 'pushed ahead: ' + v.toArray());
});

test('X finds a thing lying on the floor just ahead, even though it is far below the view', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(-1, 1.6, 8.5);
    camera.lookAt(-1, 1.6, 0);
    camera.updateMatrixWorld(true);
    const object = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.6));
    object.position.set(-1, 0.15, 7.67);
    object.updateMatrixWorld(true);
    const behind = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3));
    behind.position.set(-1, 0.15, 9.3);
    behind.updateMatrixWorld(true);
    const body = {key: 'cyl', object: object, holder: '', carry: true};
    const physics = {active: () => true, carryables: () => [behind, object],
        keyOf: (o) => (o === object ? 'cyl' : 'behind'), get: (k) => (k === 'cyl' ? body : {holder: '', object: behind}),
        hold: () => null};
    const taken = [];
    const sync = {take: (k) => {
        taken.push(k);
        body.holder = 'me';
        return true;
    }, release: () => null};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null});
    assert.equal(carry.key({code: 'KeyX', shiftKey: false, repeat: false, preventDefault: () => null}), true);
    assert.deepEqual(taken, ['cyl'], 'the one ahead at the feet, not the nearer one behind');
});

test('people on a plate built as a unit box scaled to its size are weighed (the room builder makes props so)', async() => {
    const {PERSON} = await import('../../runtime/builtin/amd/src/physics.js');
    const root = new THREE.Group();
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    plate.scale.set(1.4, 0.05, 1.4);
    plate.position.set(2, 0.025, -1.5);
    root.add(plate);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(40, 0.2, 40), new THREE.MeshBasicMaterial());
    floor.position.set(0, -0.1, 0);
    root.add(floor);
    root.updateMatrixWorld(true);
    const people = [];
    const pressed = [];
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => [floor], walkmesh: () => false,
        people: () => people, onPlate: (id, down) => pressed.push([id, down])});
    const prop = {id: 'plate-two', shape: 'box', size: [1.4, 0.05, 1.4], position: [2, 0.025, -1.5],
        physics: {body: 'fixed', plate: {weight: 2 * PERSON, opens: []}}};
    assert.equal(await physics.load({root: root, items: new Map(), props: new Map([['plate-two', {prop: prop, mesh: plate}]])},
        {id: 'r', props: [prop]}), true);
    people.push({id: 'me', feet: [2, 0, -1.5], seated: false});
    run(physics, 0.3);
    assert.equal(physics.weights()['plate-two'], PERSON, 'one person on it');
    assert.deepEqual(pressed, [], 'not enough');
    people.push({id: 'b', feet: [2.4, 0, -1.2], seated: false});
    run(physics, 0.3);
    assert.deepEqual(pressed, [['plate-two', true]], 'two people press it');
});
