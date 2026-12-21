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
 * Sliding rods across a table with the mouse (runtime/builtin carry.js towPose() and slide*, physics.js slide() and
 * release({slid}) / release({keep})): the point pressed follows the pointer and the rest trails behind it; walls,
 * fixed things, other rods and the table's edge stop it, a felt mat does not; let go, it keeps its turn.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/roddrag.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createPhysics, CONTACT_GAP} = await import('../../runtime/builtin/amd/src/physics.js');
const {createCarry, towPose, SLIDE_MIDDLE} = await import('../../runtime/builtin/amd/src/carry.js');
const RAPIER = (await import('../../runtime/builtin/amd/src/rapier-lazy.js')).default;

const UP = new THREE.Vector3(0, 1, 0);
const MM = 0.001;

/**
 * A rod of the Rods preset (1 x 1 x 10 cm, calm, snapping), lying along its own X.
 *
 * @param {string} id
 * @param {number[]} position
 * @param {number} [yaw] Degrees about up.
 * @returns {Object} an interactable
 */
const rod = (id, position, yaw = 0) => ({id: id, kind: 'grabbable', shape: 'box', size: [0.1, 0.01, 0.01],
    position: position, yaw: yaw, physics: {mass: 0.005, calm: true, snap: true}});

/**
 * A fixed prop (a tray's wall, a felt mat).
 *
 * @param {string} id
 * @param {number[]} size
 * @param {number[]} position
 * @returns {Object}
 */
const fixed = (id, size, position) => ({id: id, size: size, position: position, yaw: 0, physics: {body: 'fixed'}});

/**
 * A floor, more room meshes and the given things, and their physics.
 *
 * @param {Object[]} things Interactables.
 * @param {Object[]} [more] More room meshes (a table).
 * @param {Object[]} [fixedprops] Props with fixed physics.
 * @returns {Promise<Object>} {physics, root}
 */
const world = async(things, more = [], fixedprops = []) => {
    const root = new THREE.Group();
    const items = new Map();
    const props = new Map();
    fixedprops.forEach((prop) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...prop.size), new THREE.MeshBasicMaterial());
        mesh.position.set(...prop.position);
        root.add(mesh);
        props.set(prop.id, {prop: prop, mesh: mesh});
    });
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
    more.forEach((mesh) => root.add(mesh));
    root.updateMatrixWorld(true);
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => [floor, ...more], walkmesh: () => false,
        people: () => [], onPlate: () => null});
    assert.equal(await physics.load({root: root, items: items, props: props}, {id: 'r', interactables: things,
        props: fixedprops}), true);
    return {physics, root};
};

const run = (physics, seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
        physics.step(1 / 60);
    }
};

const pos = (physics, key) => physics.get(key).object.position.clone();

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
 * Degrees between two yaws of [0, 180).
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
const yawApart = (a, b) => {
    const d = Math.abs(a - b) % 180;
    return Math.min(d, 180 - d);
};

const turnBy = (degrees) => new THREE.Quaternion().setFromAxisAngle(UP, degrees * Math.PI / 180);
const qa = (q) => [q.x, q.y, q.z, q.w];

/**
 * A table top (a room mesh): 60 x 60 cm, its top at 0.75 m.
 *
 * @returns {Object} THREE.Mesh
 */
const table = () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.6), new THREE.MeshBasicMaterial());
    mesh.position.set(0, 0.73, 0);
    return mesh;
};

test('towPose: dragged by its middle, a rod goes along without turning', () => {
    const p = new THREE.Vector3(0, 0.755, 0);
    const q = turnBy(30);
    const out = towPose(THREE, p, q, new THREE.Vector3(0.002, 0.005, 0), new THREE.Vector3(0.1, 0.76, -0.05));
    assert.ok(out.q.angleTo(q) < 1e-9, 'not turned');
    assert.ok(Math.abs(out.p.y - 0.755) < 1e-9, 'its height kept');
    const g = new THREE.Vector3(0.002, 0.005, 0).applyQuaternion(out.q).add(out.p);
    assert.ok(Math.hypot(g.x - 0.1, g.z + 0.05) < 1e-9, 'the point dragged is at the target');
    assert.ok(SLIDE_MIDDLE > 0.002);
});

test('towPose: pulled along its length by an end, a rod slides straight', () => {
    const p = new THREE.Vector3(0, 0.755, 0);
    const q = new THREE.Quaternion();
    const out = towPose(THREE, p, q, new THREE.Vector3(0.05, 0, 0), new THREE.Vector3(0.08, 0.755, 0));
    assert.ok(out.q.angleTo(q) < 1e-6, 'not turned: ' + out.q.angleTo(q));
    assert.ok(out.p.distanceTo(new THREE.Vector3(0.03, 0.755, 0)) < 1e-9, 'slid 3 cm along: ' + out.p.toArray());
});

test('towPose: pulled sideways by an end, a rod swings round, the rest trailing behind the point', () => {
    const p = new THREE.Vector3(0, 0.755, 0);
    const q = new THREE.Quaternion();
    const target = new THREE.Vector3(0.05, 0.755, 0.05);
    const out = towPose(THREE, p, q, new THREE.Vector3(0.05, 0, 0), target);
    const g = new THREE.Vector3(0.05, 0, 0).applyQuaternion(out.q).add(out.p);
    assert.ok(Math.hypot(g.x - target.x, g.z - target.z) < 1e-9, 'the end is where it was dragged');
    assert.ok(Math.abs(Math.hypot(out.p.x - target.x, out.p.z - target.z) - 0.05) < 1e-9, 'the middle 5 cm behind it');
    // The middle lies on the line from the target back to where the middle was.
    const back = new THREE.Vector3(-target.x, 0, -target.z).normalize();
    const now = new THREE.Vector3(out.p.x - target.x, 0, out.p.z - target.z).normalize();
    assert.ok(now.distanceTo(back) < 1e-9, 'trailing towards where it was');
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(out.q);
    assert.ok(Math.abs(Math.atan2(-x.z, x.x) * 180 / Math.PI + 45) < 1e-6, 'swung 45° round: '
        + Math.atan2(-x.z, x.x) * 180 / Math.PI);
    assert.ok(Math.abs(out.p.y - 0.755) < 1e-9, 'its height kept');
});

test('slide(): a rod slid into a fixed tray wall stops against it, and slides along it', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0])], [], [fixed('wall', [0.3, 0.04, 0.01], [0, 0.02, 0.05])]);
    run(physics, 0.5);
    assert.equal(physics.take('a', 'me'), true);
    const y = pos(physics, 'a').y;
    const q = qa(physics.get('a').object.quaternion);
    const went = physics.slide('a', [0, y, 0.1], q);
    assert.ok(went, 'slid');
    // The wall's near side is at z 0.045, the rod 5 mm thick each way.
    assert.ok(went.p[2] <= 0.0408 + 1e-6 && went.p[2] > 0.035, 'stopped at the wall, not through it: ' + went.p[2]);
    assert.ok(Math.abs(pos(physics, 'a').z - went.p[2]) < 1e-9, 'held where it went');
    assert.ok(went.top !== null && Math.abs(went.top) < 2 * MM, 'on the floor: ' + went.top);
    // Pulled along the wall and into it: it goes along.
    const along = physics.slide('a', [0.1, y, 0.1], q);
    assert.ok(Math.abs(along.p[0] - 0.1) < 1e-6, 'along the wall: ' + along.p);
    assert.ok(along.p[2] <= 0.0408 + 1e-6, 'still not through it: ' + along.p);
});

test('slide(): a rod turned into a fixed wall is not turned through it', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0.03])], [], [fixed('wall', [0.3, 0.04, 0.01], [0, 0.02, 0.05])]);
    run(physics, 0.5);
    assert.equal(physics.take('a', 'me'), true);
    const p = pos(physics, 'a');
    // Turned 60 degrees where it lies, its ends would be 4 cm into the wall: it is moved but not turned.
    const went = physics.slide('a', [p.x + 0.01, p.y, p.z], qa(turnBy(60)));
    assert.ok(yawOf(physics, 'a') < 10 || yawOf(physics, 'a') > 170, 'not turned into the wall: ' + yawOf(physics, 'a'));
    assert.ok(Math.abs(went.p[0] - (p.x + 0.01)) < 1e-6, 'but moved: ' + went.p);
});

test('slide(): a rod is slid over a felt mat 4 mm thick, not stopped at it', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0])], [], [fixed('mat', [0.3, 0.004, 0.3], [0.3, 0.002, 0])]);
    run(physics, 0.5);
    assert.equal(physics.take('a', 'me'), true);
    const y = pos(physics, 'a').y;
    const went = physics.slide('a', [0.3, y, 0], qa(physics.get('a').object.quaternion));
    assert.ok(Math.abs(went.p[0] - 0.3) < 1e-6, 'onto the mat: ' + went.p);
    // A box collider is at least 3 mm each way from its middle (physics.js colliderDesc()), so the 4 mm mat's top is
    // at 5 mm in the physics: still lower than the 6 mm a slide steps over.
    assert.ok(went.top > 0.0035 && went.top < 0.0055, 'the mat is the top under it: ' + went.top);
});

test('slide(): a rod slid off a table stops at its edge, and stays on the table when let go', async() => {
    const {physics} = await world([rod('a', [0, 0.755, 0])], [table()]);
    run(physics, 0.5);
    const y = pos(physics, 'a').y;
    assert.ok(Math.abs(y - 0.755) < 2 * MM, 'on the table: ' + y);
    assert.equal(physics.take('a', 'me'), true);
    const went = physics.slide('a', [0.6, y, 0], qa(physics.get('a').object.quaternion));
    // The table's edge is at x 0.3: the rod's middle stops there, not beyond.
    assert.ok(went.p[0] <= 0.3 + 1e-6 && went.p[0] > 0.28, 'at the edge: ' + went.p);
    assert.ok(Math.abs(went.top - 0.75) < 1 * MM, 'still over the table top: ' + went.top);
    physics.release('a', {put: [went.p[0], went.top, went.p[2]], slid: true});
    run(physics, 2);
    assert.ok(pos(physics, 'a').y > 0.74, 'still on the table: ' + pos(physics, 'a').toArray());
});

test('slide(): a rod slid into another rod stops against it, without pushing it, and put down lies flush beside it', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0]), rod('b', [0, 0.005, 0.03])]);
    run(physics, 0.5);
    const before = pos(physics, 'b');
    assert.equal(physics.take('a', 'me'), true);
    const y = pos(physics, 'a').y;
    const q = qa(physics.get('a').object.quaternion);
    for (let i = 1; i <= 60; i++) {
        physics.slide('a', [0, y, Math.min(0.08, 0.002 * i)], q);
        physics.step(1 / 60);
    }
    const a = pos(physics, 'a');
    const b = pos(physics, 'b');
    // Pushed by a held rod, a calm rod was left asleep 3 mm inside it (VR Assign's run, 2026-12-22): it stops instead.
    assert.ok(b.z - a.z >= 0.010 - 0.2 * MM, 'not into it: ' + a.toArray() + ' / ' + b.toArray());
    assert.ok(b.z - a.z < 0.012, 'up against it: ' + a.toArray() + ' / ' + b.toArray());
    assert.ok(b.distanceTo(before) < 0.3 * MM, 'the other is where it was: ' + before.toArray() + ' to ' + b.toArray());
    const went = physics.slide('a', [a.x, a.y, a.z], q);
    physics.release('a', {put: [a.x, went.top, a.z], slid: true});
    run(physics, 1);
    const rel = pos(physics, 'b').sub(pos(physics, 'a'));
    assert.ok(Math.abs(rel.z - 0.010 - CONTACT_GAP) < 0.3 * MM, 'flush beside it: ' + rel.z);
});

test('slide(): a rod lying on another is slid over it and off its end onto the floor beside', async() => {
    const {physics} = await world([rod('low', [0, 0.005, 0]), rod('top', [0, 0.015, 0], 90)]);
    run(physics, 0.5);
    assert.ok(pos(physics, 'top').y > 0.012, 'lying across the other: ' + pos(physics, 'top').toArray());
    assert.equal(physics.take('top', 'me'), true);
    const p = pos(physics, 'top');
    const went = physics.slide('top', [p.x + 0.03, p.y, p.z], qa(physics.get('top').object.quaternion));
    assert.ok(Math.abs(went.p[0] - (p.x + 0.03)) < 1e-6, 'slid along over it: ' + went.p);
});

test('release({slid}): a rod slid to a turn keeps that turn; a put the old way is squared to the room', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0]), rod('b', [1, 0.005, 1])]);
    run(physics, 0.5);
    assert.equal(physics.take('a', 'me'), true);
    const y = pos(physics, 'a').y;
    const went = physics.slide('a', [0, y, 0], qa(turnBy(30)));
    physics.release('a', {put: [went.p[0], went.top, went.p[2]], slid: true});
    run(physics, 2);
    assert.ok(yawApart(yawOf(physics, 'a'), 30) < 1, 'kept at 30°: ' + yawOf(physics, 'a'));
    assert.ok(Math.abs(pos(physics, 'a').y - 0.005) < 2 * MM, 'lying on the floor: ' + pos(physics, 'a').y);
    // The same turn put down by a click is squared, as before.
    assert.equal(physics.take('b', 'me'), true);
    physics.hold('b', [1, 0.3, 1], qa(turnBy(30)));
    physics.release('b', {put: [1, 0, 1]});
    run(physics, 2);
    assert.ok(yawApart(yawOf(physics, 'b'), 0) < 1, 'squared: ' + yawOf(physics, 'b'));
});

test('release({keep}): the pose a visitor worked out is kept as it is (the live room\'s driver)', async() => {
    const {physics} = await world([rod('a', [0, 0.005, 0])]);
    run(physics, 0.5);
    assert.equal(physics.take('a', 'peer'), true);
    physics.hold('a', [0.2, 0.0052, 0.1], qa(turnBy(37)));
    physics.release('a', {keep: true});
    run(physics, 1);
    assert.ok(yawApart(yawOf(physics, 'a'), 37) < 1, 'not squared to the room: ' + yawOf(physics, 'a'));
    assert.ok(pos(physics, 'a').distanceTo(new THREE.Vector3(0.2, 0.005, 0.1)) < 2 * MM, 'where it was put: '
        + pos(physics, 'a').toArray());
});

/**
 * A camera over the table, looking down at its middle.
 *
 * @returns {Object} THREE.PerspectiveCamera
 */
const overTable = () => {
    const camera = new THREE.PerspectiveCamera(60, 4 / 3, 0.05, 100);
    camera.position.set(0, 1.25, 0.45);
    camera.lookAt(0, 0.75, 0);
    camera.updateMatrixWorld(true);
    return camera;
};

/**
 * Where a room point is in the view (-1..1).
 *
 * @param {Object} camera
 * @param {number[]} point
 * @returns {Object} {x, y}
 */
const ndcOf = (camera, point) => {
    const v = new THREE.Vector3(...point).project(camera);
    return {x: v.x, y: v.y};
};

/**
 * Carrying on real physics, with the sync doing what worldsync does alone in a room.
 *
 * @param {Object} physics
 * @param {Object} camera
 * @param {Object[]} surfaces
 * @returns {Object} {carry, said}
 */
const carrying = (physics, camera, surfaces) => {
    const said = [];
    const sync = {take: (k) => physics.take(k, 'me'), release: (k, how) => physics.release(k, how)};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: (k) => said.push(k),
        surfaces: () => surfaces, now: () => 0});
    return {carry, said};
};

test('carry: a drag on a rod\'s end slides it across the table by that end, swinging it round, and it stays turned', async() => {
    const top = table();
    const {physics} = await world([rod('a', [0, 0.755, 0])], [top]);
    run(physics, 0.5);
    const camera = overTable();
    const {carry, said} = carrying(physics, camera, [top]);
    const end = ndcOf(camera, [0.045, 0.76, 0]);
    assert.equal(carry.canSlide(end), true, 'a rod lying free under the pointer can be slid');
    assert.equal(carry.slideStart(end), true);
    assert.equal(physics.get('a').holder, 'me', 'taken');
    assert.equal(carry.sliding(), true);
    assert.equal(carry.holdingInView(), false, 'not held in front of the view');
    assert.ok(said.includes('carrysliding'));
    // Pulled 8 cm sideways (towards the viewer) by its end.
    const target = [0.045, 0.76, 0.08];
    carry.slideTo(ndcOf(camera, target));
    for (let i = 0; i < 60; i++) {
        carry.update();
        physics.step(1 / 60);
    }
    const body = physics.get('a').object;
    const grip = new THREE.Vector3(0.045, 0.005, 0).applyQuaternion(body.quaternion).add(body.position);
    assert.ok(Math.hypot(grip.x - target[0], grip.z - target[2]) < 3 * MM, 'the end followed the pointer: '
        + grip.toArray());
    assert.ok(yawApart(yawOf(physics, 'a'), 0) > 15, 'swung round: ' + yawOf(physics, 'a'));
    const turned = yawOf(physics, 'a');
    assert.equal(carry.slideEnd(), true);
    assert.equal(physics.get('a').holder, '', 'let go');
    assert.equal(carry.sliding(), false);
    run(physics, 2);
    assert.ok(yawApart(yawOf(physics, 'a'), turned) < 1, 'it keeps its turn: ' + yawOf(physics, 'a') + ' against ' + turned);
    assert.ok(Math.abs(pos(physics, 'a').y - 0.755) < 2 * MM, 'lying on the table: ' + pos(physics, 'a').y);
});

test('carry: the wheel turns a slid rod about the point it is dragged by', async() => {
    const top = table();
    const {physics} = await world([rod('a', [0, 0.755, 0])], [top]);
    run(physics, 0.5);
    const camera = overTable();
    const {carry} = carrying(physics, camera, [top]);
    assert.equal(carry.slideStart(ndcOf(camera, [0.045, 0.76, 0])), true);
    const body = physics.get('a').object;
    const grip = () => new THREE.Vector3(0.045, 0.005, 0).applyQuaternion(body.quaternion).add(body.position);
    const before = grip();
    assert.equal(carry.wheel({deltaY: -100}), true, 'the wheel is used');
    assert.ok(yawApart(yawOf(physics, 'a'), 15) < 0.5, 'a notch turns it 15°: ' + yawOf(physics, 'a'));
    // grip() is the point aimed at in the rod as it was placed; the rod settled a hair off that, and carry turns it about
    // the point the ray met (0.07 mm apart in VR Assign's run).
    assert.ok(Math.hypot(grip().x - before.x, grip().z - before.z) < 0.3 * MM, 'about the point dragged: ' + Math.hypot(grip().x - before.x, grip().z - before.z) + ' ' + yawOf(physics, 'a'));
    carry.slideEnd();
});

test('carry: a click on a rod still picks it up; no drag starts on what is not a calm thing lying free', async() => {
    const top = table();
    const {physics} = await world([rod('a', [0, 0.755, 0])], [top]);
    run(physics, 0.5);
    const camera = overTable();
    const {carry} = carrying(physics, camera, [top]);
    const middle = ndcOf(camera, [0, 0.76, 0]);
    assert.equal(carry.click(middle), true);
    assert.equal(carry.holdingInView(), true, 'picked up, as before');
    assert.equal(carry.canSlide(middle), false, 'nothing is slid while something is held');
    assert.equal(carry.canSlide({x: 0.95, y: 0.95}), false, 'nothing there');
});

test('carry: someone else holding the rod: the drag is carrying\'s (no look round), but nothing is slid', async() => {
    const top = table();
    const {physics} = await world([rod('a', [0, 0.755, 0])], [top]);
    run(physics, 0.5);
    const camera = overTable();
    const said = [];
    // Free here, but the shared rule says it is someone else's.
    const sync = {take: () => false, release: () => null};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: (k) => said.push(k),
        surfaces: () => [top], now: () => 0});
    assert.equal(carry.slideStart(ndcOf(camera, [0.045, 0.76, 0])), true);
    assert.equal(carry.sliding(), false);
    assert.ok(said.includes('carryheld'));
});
