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
 * The fixed room under physical things (runtime/builtin physics.js with Rapier): a thing carried far from where the
 * things started still lands on the floor there, one lost below the room goes back to its start, an opened door lets
 * things through, a large set builds at once, and a stopped physics builds nothing.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createPhysics, FALL, BOUND} = await import('../../runtime/builtin/amd/src/physics.js');
const RAPIER = (await import('../../runtime/builtin/amd/src/rapier-lazy.js')).default;

/**
 * A room as the scenebuilder keeps it.
 *
 * @param {Object} doc interactables and props
 * @returns {Object} {handle, doc}
 */
const room = (doc) => {
    const root = new THREE.Group();
    const items = new Map();
    const props = new Map();
    (doc.interactables || []).forEach((item) => {
        const group = new THREE.Group();
        group.position.set(...item.position);
        group.add(item.shape === 'sphere' ? new THREE.Mesh(new THREE.SphereGeometry(item.size[0] / 2, 12, 8))
            : new THREE.Mesh(new THREE.BoxGeometry(...item.size)));
        root.add(group);
        items.set(item.id, {item: item, kind: item.kind, group: group});
    });
    (doc.props || []).forEach((prop) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...prop.size));
        mesh.position.set(...prop.position);
        root.add(mesh);
        props.set(prop.id, {prop: prop, mesh: mesh});
    });
    root.updateMatrixWorld(true);
    return {handle: {root: root, items: items, props: props}, doc: Object.assign({id: 'r'}, doc)};
};

/**
 * A walk-mesh room's floor: 40 x 40 m in 1 m squares (each square its own triangles, as a model's floor is).
 *
 * @param {Object} root The room's root.
 * @returns {Object} THREE.Mesh
 */
const floor = (root) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(40, 0.1, 40, 40, 1, 40));
    mesh.position.set(0, -0.05, 0);
    root.add(mesh);
    root.updateMatrixWorld(true);
    return mesh;
};

const run = (physics, seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
        physics.step(1 / 60);
    }
};

const at = (physics, key) => physics.get(key).object.position.clone();

const BALL = {id: 'ball', kind: 'grabbable', shape: 'sphere', size: [0.2, 0.2, 0.2], position: [0, 0.1, 0], physics: {}};

test('I2: a thing dropped 10 m from where the things started lands on the floor there', async() => {
    const r = room({interactables: [Object.assign({}, BALL)]});
    const statics = [floor(r.handle.root)];
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => statics, walkmesh: () => true});
    assert.equal(await physics.load(r.handle, r.doc), true);
    assert.ok(physics.take('ball', 'me'));
    physics.hold('ball', [10, 1, 3], [0, 0, 0, 1]);
    physics.release('ball', {});
    run(physics, 2);
    assert.ok(Math.abs(at(physics, 'ball').y - 0.1) < 0.01, 'it lies on the floor: ' + at(physics, 'ball').y);
    assert.ok(Math.abs(at(physics, 'ball').x - 10) < 0.1, 'where it was dropped: ' + at(physics, 'ball').x);
    // Put down further still, on the floor at the far side.
    assert.ok(physics.take('ball', 'me'));
    physics.hold('ball', [-15, 1, -15], [0, 0, 0, 1]);
    physics.release('ball', {put: [-15, 0, -15]});
    run(physics, 2);
    assert.ok(Math.abs(at(physics, 'ball').y - 0.1) < 0.01, 'put down there, it stays: ' + at(physics, 'ball').y);
});

test('I2: a thing sent far below the floor or past the bound goes back to where it started', async() => {
    const r = room({interactables: [Object.assign({}, BALL, {position: [1, 0.1, 2]})]});
    const statics = [floor(r.handle.root)];
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => statics, walkmesh: () => true});
    await physics.load(r.handle, r.doc);
    run(physics, 0.5);
    const home = at(physics, 'ball');
    [[1, -0.1 - FALL - 5, 2], [BOUND + 10, 1, 0]].forEach((place) => {
        assert.ok(physics.take('ball', 'me'));
        physics.hold('ball', place, [0, 0, 0, 1]);
        physics.release('ball', {velocity: [0, -5, 0]});
        physics.step(1 / 60);
        assert.ok(at(physics, 'ball').distanceTo(home) < 0.01, 'back from ' + place + ': ' + at(physics, 'ball').toArray());
        run(physics, 1);
        assert.ok(at(physics, 'ball').distanceTo(home) < 0.01, 'and rests there');
    });
});

/**
 * A ball rolled at a door some plate opens, with the door in the room's fixed meshes as the viewer lists it.
 *
 * @param {boolean} press Whether a crate weighs the plate down.
 * @returns {Promise<Object>} {x: where the ball got to, door: the door's height}
 */
const rollAtDoor = async(press) => {
    const r = room({
        interactables: [
            {id: 'crate', kind: 'grabbable', shape: 'box', size: [0.4, 0.4, 0.4], position: press ? [-2, 0.3, -3] : [-2, 0.2, 3],
                physics: {mass: 5}},
            Object.assign({}, BALL, {position: [1, 0.1, 0]}),
        ],
        props: [{id: 'plate', shape: 'box', size: [1, 0.05, 1], position: [-2, 0.025, -3],
            physics: {body: 'fixed', plate: {weight: 3, opens: ['door']}}},
        {id: 'door', shape: 'box', size: [0.15, 2.2, 1.2], position: [4, 1.1, 0]}],
    });
    const statics = [r.handle.props.get('door').mesh];
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => statics, walkmesh: () => false});
    await physics.load(r.handle, r.doc);
    run(physics, 2);
    assert.ok(physics.take('ball', 'me'));
    physics.hold('ball', [1, 0.1, 0], [0, 0, 0, 1]);
    physics.release('ball', {velocity: [4, 0, 0]});
    run(physics, 2);
    return {x: at(physics, 'ball').x, door: r.handle.props.get('door').mesh.position.y};
};

test('M1: a ball rolled at an open door passes through; at a closed door it stops', async() => {
    const open = await rollAtDoor(true);
    assert.ok(open.door > 1.1 + 2, 'the door rose: ' + open.door);
    assert.ok(open.x > 5, 'through the open door: ' + open.x);
    const shut = await rollAtDoor(false);
    assert.ok(Math.abs(shut.door - 1.1) < 1e-6, 'the door is shut');
    assert.ok(shut.x < 4, 'stopped by the closed door: ' + shut.x);
});

test('I4: a set of 2000 copies builds at once, each with the first one\'s box, and goes again with the room', async() => {
    const rods = (count) => room({interactables: [{id: 'rod', kind: 'grabbable', shape: 'box', size: [0.1, 0.01, 0.01],
        position: [0, 0.005, 0], physics: {mass: 0.005, calm: true, set: {count, spacing: [0, 0, 0.02]}}}]});
    const build = async(count) => {
        const p = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => [], walkmesh: () => false});
        const r = rods(count);
        const began = performance.now();
        await p.load(r.handle, r.doc);
        return {physics: p, took: performance.now() - began, r};
    };
    // A guard for scale, not a benchmark (it failed on a busy machine at 1275 ms against 1000, 2026-12-15): the set
    // grows in about linear time (2000 at most 30 times 200; per-copy work that grows with the set would be about
    // 100 times), which a machine shared by parallel builds does not change; and a generous ceiling.
    (await build(200)).physics.dispose();
    const small = await build(200);
    small.physics.dispose();
    const {physics, took, r} = await build(2000);
    assert.equal(physics.keys().length, 2000);
    assert.ok(took < Math.max(30 * small.took, 50), `2000 built in ${Math.round(took)} ms, 200 in ${Math.round(small.took)} ms`);
    assert.ok(took < 10000, 'built in ' + Math.round(took) + ' ms');
    const want = new THREE.Box3(new THREE.Vector3(-0.05, -0.005, -0.005), new THREE.Vector3(0.05, 0.005, 0.005));
    ['rod', 'rod#1', 'rod#1999'].forEach((key) => {
        const box = physics.get(key).box;
        assert.ok(box.min.distanceTo(want.min) < 1e-6 && box.max.distanceTo(want.max) < 1e-6, key + ' box');
    });
    assert.notEqual(physics.get('rod#1').box, physics.get('rod#2').box, 'each copy its own box');
    assert.ok(Math.abs(at(physics, 'rod#1999').z - 1999 * 0.02) < 1e-6);
    const gone = performance.now();
    physics.dispose();
    assert.ok(performance.now() - gone < 5000, 'removed at once');
    assert.equal(r.handle.root.children.filter((c) => c.userData.vrroomCopy).length, 0, 'the copies go with the room');
    assert.equal(r.handle.root.children.length, 1);
});

test('M7: a set of containers shows one water each, and the water is freed with the room', async() => {
    const r = room({interactables: [{id: 'cup', kind: 'grabbable', shape: 'box', size: [0.1, 0.1, 0.1],
        position: [0, 0.05, 0], physics: {container: {capacity: 1}, set: {count: 3, spacing: [0.2, 0, 0]}}}]});
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => [], walkmesh: () => false});
    await physics.load(r.handle, r.doc);
    const waters = [];
    physics.keys().forEach((key) => {
        const found = [];
        physics.get(key).object.traverse((node) => (node.userData.vrroomWater ? found.push(node) : null));
        assert.equal(found.length, 1, key + ' has one water');
        waters.push(found[0]);
    });
    const freed = [];
    waters.forEach((w) => {
        w.geometry.addEventListener('dispose', () => freed.push('geometry'));
        w.material.addEventListener('dispose', () => freed.push('material'));
    });
    physics.dispose();
    assert.equal(freed.length, 6, 'geometry and material of each');
    assert.ok(waters.every((w) => !w.parent));
});

test('M6: a closed physics builds nothing, even when its engine arrives after closing', async() => {
    const r = room({interactables: [Object.assign({}, BALL)]});
    let arrive = null;
    const physics = createPhysics(THREE, {loadEngine: () => new Promise((resolve) => {
        arrive = resolve;
    }), staticMeshes: () => [], walkmesh: () => false});
    const waiting = physics.load(r.handle, r.doc);
    physics.close();
    arrive(RAPIER);
    assert.equal(await waiting, false);
    assert.equal(physics.active(), false);
    assert.equal(await physics.load(r.handle, r.doc), false, 'a load after closing builds nothing');
    assert.equal(physics.active(), false);
});
