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
 * Physical things (runtime/builtin physics.js with Rapier): rods rest, stand and stack calmly at true size (1 x 1 x 10
 * cm), things fall and are pushed, a plate goes down under its weight and opens its door, a bucket is filled at a tap
 * and poured into a tub, sets are laid out, and only what moved is sent.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createPhysics, settingsOf, snapSquare, plateWeight, hasPhysics, PERSON} =
    await import('../../runtime/builtin/amd/src/physics.js');
const RAPIER = (await import('../../runtime/builtin/amd/src/rapier-lazy.js')).default;

/**
 * A room: a root, items and props as the scenebuilder keeps them, and fixed meshes.
 *
 * @param {Object} doc The scene document's interactables and props.
 * @param {Object[]} fixed [{size: [x, y, z], at: [x, y, z]}] boxes of the room itself
 * @returns {Object} {handle, doc, statics}
 */
const room = (doc, fixed = []) => {
    const root = new THREE.Group();
    const items = new Map();
    const props = new Map();
    const box = (size, at) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
        mesh.position.set(...at);
        return mesh;
    };
    (doc.interactables || []).forEach((item) => {
        const group = new THREE.Group();
        group.position.set(...item.position);
        group.add(item.shape === 'sphere' ? new THREE.Mesh(new THREE.SphereGeometry(item.size[0] / 2, 12, 8))
            : box(item.size, [0, 0, 0]));
        root.add(group);
        items.set(item.id, {item: item, kind: item.kind, group: group});
    });
    (doc.props || []).forEach((prop) => {
        const mesh = box(prop.size, prop.position);
        root.add(mesh);
        props.set(prop.id, {prop: prop, mesh: mesh});
    });
    const statics = fixed.map((f) => box(f.size, f.at));
    statics.forEach((m) => root.add(m));
    root.updateMatrixWorld(true);
    return {handle: {root: root, items: items, props: props}, doc: Object.assign({id: 'r'}, doc), statics: statics};
};

/**
 * Physics over a room, with people and plate events recorded.
 *
 * @param {Object} r room()
 * @param {Object} [extra] more options
 * @returns {Promise<Object>} {physics, plates: [[id, down, first]], people: []}
 */
const simulate = async(r, extra = {}) => {
    const plates = [];
    const people = [];
    const physics = createPhysics(THREE, Object.assign({
        loadEngine: () => RAPIER,
        staticMeshes: () => r.statics,
        walkmesh: () => false,
        people: () => people,
        onPlate: (id, down, first) => plates.push([id, down, first]),
    }, extra));
    assert.equal(await physics.load(r.handle, r.doc), true);
    return {physics, plates, people};
};

const run = (physics, seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
        physics.step(1 / 60);
    }
};

const at = (physics, key) => physics.get(key).object.position.clone();
const tilt = (physics, key) => {
    const q = physics.get(key).object.quaternion;
    return 2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180 / Math.PI;
};

const ROD = {kind: 'grabbable', shape: 'box', physics: {mass: 0.005, calm: true}};
const TABLE = {size: [1.2, 0.04, 0.8], at: [0, 0.73, 0]};
const TOP = 0.75;

test('a 1 x 1 x 10 cm rod rests lying, stands on end, and three stack without creeping or sinking', async() => {
    const r = room({interactables: [
        Object.assign({id: 'lying', size: [0.1, 0.01, 0.01], position: [0, TOP + 0.0055, 0]}, ROD),
        Object.assign({id: 'standing', size: [0.01, 0.1, 0.01], position: [0.2, TOP + 0.0505, 0]}, ROD),
        Object.assign({id: 's1', size: [0.1, 0.01, 0.01], position: [-0.2, TOP + 0.0052, 0]}, ROD),
        Object.assign({id: 's2', size: [0.1, 0.01, 0.01], position: [-0.2, TOP + 0.0154, 0]}, ROD),
        Object.assign({id: 's3', size: [0.1, 0.01, 0.01], position: [-0.2, TOP + 0.0256, 0]}, ROD),
    ]}, [TABLE]);
    const {physics} = await simulate(r);
    const start = Object.fromEntries(physics.keys().map((k) => [k, at(physics, k)]));
    run(physics, 10);
    const report = physics.keys().map((k) => `${k} y=${at(physics, k).y.toFixed(4)} d=${at(physics, k)
        .distanceTo(start[k]).toFixed(4)} tilt=${tilt(physics, k).toFixed(2)}`).join('; ');
    physics.keys().forEach((k) => {
        assert.ok(Math.hypot(at(physics, k).x - start[k].x, at(physics, k).z - start[k].z) < 0.001, 'no creep: ' + report);
        assert.ok(tilt(physics, k) < 1, 'stays square: ' + report);
    });
    // Resting heights: half a rod's section above the table, its half length for the standing one, a centimetre a layer.
    assert.ok(Math.abs(at(physics, 'lying').y - (TOP + 0.005)) < 0.001, report);
    assert.ok(Math.abs(at(physics, 'standing').y - (TOP + 0.05)) < 0.001, report);
    assert.ok(Math.abs(at(physics, 's3').y - at(physics, 's1').y - 0.02) < 0.0015, 'no sinking into the one below: ' + report);
    // And still there a while later (no slow creep).
    const later = Object.fromEntries(physics.keys().map((k) => [k, at(physics, k)]));
    run(physics, 10);
    physics.keys().forEach((k) => assert.ok(at(physics, k).distanceTo(later[k]) < 0.0005, 'still: ' + report));
    // At rest, nothing more is sent than the first time.
    physics.changes(true);
    assert.deepEqual(physics.changes(false), []);
});

test('a ball falls to the floor and a person walking into a crate pushes it', async() => {
    const r = room({interactables: [
        {id: 'ball', kind: 'grabbable', shape: 'sphere', size: [0.25, 0.25, 0.25], position: [0, 2, 0], physics: {}},
        {id: 'crate', kind: 'grabbable', shape: 'box', size: [0.4, 0.4, 0.4], position: [3, 0.2, 0], physics: {mass: 5}},
    ]});
    const {physics, people} = await simulate(r);
    run(physics, 2);
    assert.ok(Math.abs(at(physics, 'ball').y - 0.125) < 0.01, 'the ball lies on the floor: ' + at(physics, 'ball').y);
    for (let x = 1.5; x < 3.6; x += 0.02) {
        people.length = 0;
        people.push({id: 'me', feet: [x, 0, 0], seated: false});
        physics.step(1 / 60);
    }
    assert.ok(at(physics, 'crate').x > 3.3, 'pushed along: ' + at(physics, 'crate').x);
});

test('a plate goes down under its weight, opens its door, and closes it when the weight goes', async() => {
    const r = room({
        interactables: [{id: 'crate', kind: 'grabbable', shape: 'box', size: [0.4, 0.4, 0.4], position: [0, 0.5, 0],
            physics: {mass: 5}}],
        props: [{id: 'plate', shape: 'box', size: [1, 0.05, 1], position: [0, 0.025, 0],
            physics: {body: 'fixed', plate: {weight: 3, opens: ['door']}}},
        {id: 'door', shape: 'box', size: [1.2, 2.2, 0.15], position: [4, 1.1, 0]}],
    });
    const {physics, plates} = await simulate(r);
    run(physics, 2);
    assert.deepEqual(plates, [['plate', true, true]]);
    assert.ok(physics.weights().plate >= 5);
    assert.ok(r.handle.props.get('door').mesh.position.y > 1.1 + 2, 'the door rose');
    // Picked up: the plate comes up and the door closes; put back: down again, no longer the first time.
    assert.ok(physics.take('crate', 'me'));
    physics.hold('crate', [2, 1, 0], [0, 0, 0, 1]);
    run(physics, 1.5);
    assert.deepEqual(plates[1], ['plate', false, false]);
    assert.ok(Math.abs(r.handle.props.get('door').mesh.position.y - 1.1) < 0.01, 'the door closed');
    physics.hold('crate', [0, 0.5, 0], [0, 0, 0, 1]);
    physics.release('crate', {});
    run(physics, 2);
    assert.deepEqual(plates[2], ['plate', true, false]);
    // A person standing on it is PERSON kg.
    assert.equal(plateWeight([], 1), PERSON);
});

test('a bucket is filled at the tap, poured into the tub, and the water in the tub weighs on it', async() => {
    const r = room({
        interactables: [{id: 'bucket', kind: 'grabbable', shape: 'box', size: [0.3, 0.3, 0.3], position: [0, 0.15, 0],
            physics: {mass: 1, container: {capacity: 1, fillmass: 1}}}],
        props: [{id: 'tap', shape: 'box', size: [0.1, 0.1, 0.1], position: [2, 1, 0], physics: {body: 'fixed', source: 'water'}},
            {id: 'tub', shape: 'box', size: [0.8, 0.5, 0.8], position: [-2, 0.25, 0],
                physics: {body: 'fixed', container: {}, plate: {weight: 3, opens: []}}}],
    });
    const {physics, plates} = await simulate(r);
    assert.ok(physics.take('bucket', 'me'));
    physics.hold('bucket', [2, 1, 0], [0, 0, 0, 1]);
    run(physics, 0.1);
    assert.equal(physics.get('bucket').fills, 1, 'filled at the tap');
    for (let n = 0; n < 3; n++) {
        physics.setFills('bucket', 1);
        physics.hold('bucket', [-2, 1.2, 0], [0, 0, 0, 1]);
        assert.equal(physics.pour('bucket'), 'tub');
        assert.equal(physics.get('bucket').fills, 0);
    }
    run(physics, 0.2);
    assert.equal(physics.get('tub').fills, 3);
    assert.deepEqual({...physics.state().fills}, {tub: 3});
    assert.deepEqual(plates, [['tub', true, true]]);
    // Nothing in it: nothing to pour.
    assert.equal(physics.pour('bucket'), null);
});

test('a set lays out its copies in a row, each its own body', async() => {
    const r = room({interactables: [Object.assign({id: 'rod', size: [0.1, 0.01, 0.01], position: [0, 0.005, 0]},
        ROD, {physics: {mass: 0.005, calm: true, set: {count: 3, spacing: [0, 0, 0.02]}}})]});
    const {physics} = await simulate(r);
    assert.deepEqual(physics.keys(), ['rod', 'rod#1', 'rod#2']);
    assert.ok(Math.abs(at(physics, 'rod#2').z - 0.04) < 1e-6);
    physics.dispose();
    assert.equal(r.handle.root.children.filter((c) => c.userData.vrroomCopy).length, 0, 'the copies go with the room');
});

test('settings take their defaults; calm things are put down square; the scene check', () => {
    const s = settingsOf({kind: 'grabbable', shape: 'sphere', physics: {}});
    assert.equal(s.shape, 'sphere');
    assert.equal(s.body, 'dynamic');
    assert.equal(s.carry, true);
    assert.equal(settingsOf({physics: {body: 'fixed'}}).carry, false);
    assert.equal(settingsOf({physics: {}}, {calm: true}).calm, true);
    const near = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.05, Math.PI / 2 + 0.08, 0));
    const square = snapSquare(THREE, near);
    const want = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0));
    assert.ok(Math.abs(Math.abs(square.dot(want)) - 1) < 1e-6);
    assert.equal(snapSquare(THREE, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.6, 0, 0))), null);
    assert.equal(hasPhysics({interactables: [{id: 'a'}]}), false);
    assert.equal(hasPhysics({props: [{id: 'a', physics: {}}]}), true);
});

test('a follower shows where the authority says and does not simulate', async() => {
    const r = room({interactables: [{id: 'ball', kind: 'grabbable', shape: 'sphere', size: [0.2, 0.2, 0.2],
        position: [0, 2, 0], physics: {}}]});
    const {physics} = await simulate(r);
    physics.setAuthority(false);
    run(physics, 1);
    assert.ok(at(physics, 'ball').y > 1.99, 'a follower does not let it fall by itself');
    physics.apply([['ball', 1, 0.1, 0, 0, 0, 0, 1, 1]]);
    run(physics, 1);
    assert.ok(at(physics, 'ball').distanceTo(new THREE.Vector3(1, 0.1, 0)) < 0.01);
    // Someone else holds it: shown where they hold it at once.
    physics.setHolds([['ball', 'peer-b']], 'peer-a');
    physics.apply([['ball', 2, 1, 0, 0, 0, 0, 1, 0]]);
    assert.ok(at(physics, 'ball').distanceTo(new THREE.Vector3(2, 1, 0)) < 1e-6);
    assert.deepEqual(physics.holds(), [['ball', 'peer-b']]);
});

test('I4: a reset puts every thing back where it stood when the room was built, sets too', async() => {
    const r = room({interactables: [{id: 'ball', kind: 'grabbable', shape: 'sphere', size: [0.2, 0.2, 0.2],
        position: [0, 2, 0], physics: {}}, Object.assign({id: 'rod', size: [0.1, 0.01, 0.01], position: [3, 0.005, 0]},
        ROD, {physics: {mass: 0.005, calm: true, set: {count: 2, spacing: [0, 0, 0.02]}}})]});
    const {physics} = await simulate(r);
    run(physics, 1);
    physics.take('rod', 'me');
    physics.hold('rod', [5, 1, 5], [0, 0, 0, 1]);
    physics.release('rod', {});
    run(physics, 1);
    assert.ok(at(physics, 'ball').y < 0.2, 'it fell');
    // Built again as it is now (entering the room again): things stay where they are.
    await physics.load(r.handle, r.doc);
    assert.ok(at(physics, 'ball').y < 0.2);
    // Reset.
    await physics.load(r.handle, r.doc, {restart: true});
    assert.ok(at(physics, 'ball').distanceTo(new THREE.Vector3(0, 2, 0)) < 1e-6, 'the ball is back');
    assert.ok(at(physics, 'rod').distanceTo(new THREE.Vector3(3, 0.005, 0)) < 1e-6, 'the rod is back');
    assert.ok(Math.abs(at(physics, 'rod#1').z - 0.02) < 1e-6, 'its copy is laid out from the start again');
});

test('M7: setState with a plate and a container called "constructor" reads only what was sent', async() => {
    const r = room({
        interactables: [{id: 'constructor', kind: 'grabbable', shape: 'box', size: [0.3, 0.3, 0.3], position: [3, 0.15, 0],
            physics: {mass: 1, container: {capacity: 2, fillmass: 1}}}],
        props: [{id: 'toString', shape: 'box', size: [1, 0.05, 1], position: [0, 0.025, 0],
            physics: {body: 'fixed', plate: {weight: 3, opens: []}}}],
    });
    const {physics, plates} = await simulate(r);
    physics.setAuthority(false);
    // Plain objects, as a careless caller would pass: their inherited names are not plates or fills.
    physics.setState({plates: {}, fills: {}});
    assert.deepEqual(plates, [], 'no plate pressed by an inherited name');
    assert.deepEqual(Object.keys(physics.state().plates), []);
    assert.equal(physics.get('constructor').fills, 0, 'no fills from Object.prototype.constructor');
    // What was really sent is taken.
    physics.setState({plates: {toString: 1}, fills: {constructor: 2}});
    assert.deepEqual(plates, [['toString', true, true]]);
    assert.equal(physics.get('constructor').fills, 2);
    physics.setState({plates: {}, fills: {}});
    assert.deepEqual(plates.at(-1), ['toString', false, false]);
    assert.equal(physics.get('constructor').fills, 0);
});

test('I4: a reset with a thing held, a door open and a bucket filled puts all of them back', async() => {
    const r = room({
        interactables: [
            {id: 'crate', kind: 'grabbable', shape: 'box', size: [0.4, 0.4, 0.4], position: [2, 0.2, 0], physics: {mass: 5}},
            {id: 'bucket', kind: 'grabbable', shape: 'box', size: [0.3, 0.3, 0.3], position: [-2, 0.15, 0],
                physics: {mass: 1, container: {capacity: 1, fillmass: 1}}},
            {id: 'ball', kind: 'grabbable', shape: 'sphere', size: [0.2, 0.2, 0.2], position: [0, 0.1, 3], physics: {}},
        ],
        props: [{id: 'plate', shape: 'box', size: [1, 0.05, 1], position: [0, 0.025, 0],
            physics: {body: 'fixed', plate: {weight: 3, opens: ['door']}}},
        {id: 'door', shape: 'box', size: [1.2, 2.2, 0.15], position: [4, 1.1, -3]}],
    });
    const {physics} = await simulate(r);
    // The crate onto the plate: the door opens.
    assert.ok(physics.take('crate', 'me'));
    physics.hold('crate', [0, 0.5, 0], [0, 0, 0, 1]);
    physics.release('crate', {});
    run(physics, 2);
    assert.ok(r.handle.props.get('door').mesh.position.y > 1.1 + 2, 'the door rose');
    physics.setFills('bucket', 1);
    // The ball is in someone's hand, far from where it started.
    assert.ok(physics.take('ball', 'peer-b'));
    physics.hold('ball', [1, 1.5, 1], [0, 0, 0, 1]);
    await physics.load(r.handle, r.doc, {restart: true});
    assert.deepEqual(physics.holds(), [], 'nobody holds anything');
    assert.ok(at(physics, 'ball').distanceTo(new THREE.Vector3(0, 0.1, 3)) < 1e-6, 'the held ball is back');
    assert.ok(at(physics, 'crate').distanceTo(new THREE.Vector3(2, 0.2, 0)) < 1e-6, 'the crate is back');
    assert.ok(Math.abs(r.handle.props.get('door').mesh.position.y - 1.1) < 1e-6, 'the door is shut');
    assert.equal(physics.get('bucket').fills, 0, 'the bucket is empty');
    assert.deepEqual({...physics.state().fills}, {});
    assert.deepEqual(Object.keys(physics.state().plates), [], 'the plate is up');
    // And it stays that way: the door does not open again by itself.
    run(physics, 1);
    assert.ok(Math.abs(r.handle.props.get('door').mesh.position.y - 1.1) < 0.01);
});
