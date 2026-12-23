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
 * to it (side by side, end to end) or centred on the rod below, and never into it; near a tray's wall of fixed props,
 * flush and parallel against it; Alt and items without snap put down exactly where pointed; a headset hand that lets
 * go of a rod just above a surface puts it there, not throws it.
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
 * @param {Object[]} [more] More room meshes.
 * @param {Object[]} [fixedprops] Props with fixed physics (a tray's base and walls; yaw in degrees).
 * @returns {Promise<Object>} {physics, floor}
 */
const world = async(things, more = [], fixedprops = []) => {
    const root = new THREE.Group();
    const items = new Map();
    const props = new Map();
    fixedprops.forEach((prop) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...prop.size), new THREE.MeshBasicMaterial());
        mesh.position.set(...prop.position);
        mesh.quaternion.setFromAxisAngle(UP, (prop.yaw || 0) * Math.PI / 180);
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
    root.updateMatrixWorld(true);
    more.forEach((mesh) => root.add(mesh));
    root.updateMatrixWorld(true);
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => [floor, ...more], walkmesh: () => false,
        people: () => [], onPlate: () => null});
    assert.equal(await physics.load({root: root, items: items, props: props}, {id: 'r', interactables: things,
        props: fixedprops}), true);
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
    // A fixed 16 ms a frame, not the wall clock.
    const clock = {t: 1000};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null,
        surfaces: () => [table], now: () => clock.t});
    const hand = new THREE.Object3D();
    hand.position.set(0, 0.78, 0);
    assert.equal(carry.grab(object, hand), true);
    // The hand shakes a little as it lets go: 1-2 cm over a few frames, faster than a hand at rest.
    [[0, 0.79, 0.01], [0.01, 0.775, 0], [0, 0.785, -0.01]].forEach((p) => {
        clock.t += 16;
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
    // A fixed 16 ms a frame, not the wall clock (a busy-wait made it fail under a loaded parallel run: VR Companion).
    const clock = {t: 1000};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null,
        surfaces: () => [table], now: () => clock.t});
    const hand = new THREE.Object3D();
    hand.position.set(0, 0.78, 0);
    assert.equal(carry.grab(object, hand), true);
    // 10 cm a frame: a throw.
    [[0, 0.79, -0.1], [0, 0.8, -0.2]].forEach((p) => {
        clock.t += 16;
        hand.position.set(...p);
        carry.update();
    });
    carry.letGo(hand);
    assert.ok(Array.isArray(released[0].velocity), 'thrown: ' + JSON.stringify(released[0]));
});

test('a tracked hand that pinches a rod takes it, letting go puts it down, and the pinch is not also a click', async() => {
    const {createXrInput, PINCH_ON} = await import('../../runtime/builtin/amd/src/xrinput.js');
    const controllers = [new THREE.Group(), new THREE.Group()];
    const hands = [new THREE.Group(), new THREE.Group()];
    const renderer = {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: (i) => hands[i], getCamera: () => new THREE.PerspectiveCamera()}};
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera();
    rig.add(camera);
    const pinches = [];
    const letgo = [];
    const selects = [];
    const xr = createXrInput(THREE, renderer, rig, {camera: camera, getTargets: () => [], getBlockers: () => [],
        onPinch: (point, anchor) => {
            pinches.push(point.toArray());
            return true;
        },
        onLetGo: (anchor) => letgo.push(anchor.name),
        onSelect: () => {
            selects.push(1);
            return true;
        }});
    // The right hand, tracked: a wrist, an index tip and a thumb tip.
    const joint = (at) => {
        const j = new THREE.Object3D();
        j.position.set(...at);
        hands[0].add(j);
        return j;
    };
    hands[0].joints = {'wrist': joint([0, 0.9, 0.1]), 'index-finger-tip': joint([0, 0.8, 0]),
        'thumb-tip': joint([0.04, 0.8, 0])};
    controllers[0].dispatchEvent({type: 'connected', data: {hand: {}, handedness: 'right', targetRayMode: 'tracked-pointer'}});
    xr.update(1 / 60);
    assert.deepEqual(pinches, [], 'open: nothing taken');
    hands[0].joints['thumb-tip'].position.set(PINCH_ON / 2, 0.8, 0);
    xr.update(1 / 60);
    assert.equal(pinches.length, 1, 'closed: the pinch takes');
    assert.ok(Math.abs(pinches[0][0] - PINCH_ON / 4) < 1e-6 && Math.abs(pinches[0][1] - 0.8) < 1e-6, 'at the middle of the pinch');
    // The hand's select (the same pinch) does not also click.
    controllers[0].dispatchEvent({type: 'select'});
    assert.deepEqual(selects, []);
    hands[0].joints['thumb-tip'].position.set(0.04, 0.8, 0);
    xr.update(1 / 60);
    assert.deepEqual(letgo, ['vrroom-xr-pinch'], 'open again: lets go');
    controllers[0].dispatchEvent({type: 'select'});
    assert.deepEqual(selects, [], 'the select that ends the pinch is not a click either');
    xr.dispose();
});

test('a pinch takes the rod whose box is nearest the fingers, within 2 cm, and not one someone else holds', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.2, 0.5);
    camera.updateMatrixWorld(true);
    const mk = (x) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.01));
        m.position.set(x, 0.755, 0);
        m.updateMatrixWorld(true);
        return m;
    };
    const a = mk(0);
    const b = mk(0.2);
    const bodies = {a: {key: 'a', object: a, holder: 'peer-2', carry: true, calm: true}, b: {key: 'b', object: b, holder: '',
        carry: true, calm: true}};
    const physics = {active: () => true, carryables: () => [a, b], keyOf: (o) => (o === a ? 'a' : 'b'), get: (k) => bodies[k],
        hold: () => null};
    const taken = [];
    const sync = {take: (k) => {
        taken.push(k);
        bodies[k].holder = 'me';
        return true;
    }, release: () => null};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null, surfaces: () => []});
    const anchor = new THREE.Object3D();
    assert.equal(carry.pinch(new THREE.Vector3(0.1, 0.77, 0), anchor), false, 'a is held by someone else; b is 5 cm off');
    assert.equal(carry.pinch(new THREE.Vector3(0.16, 0.77, 0), anchor), true, 'the end of b, 1 cm above it');
    assert.deepEqual(taken, ['b']);
});

/**
 * A carry over stand-in physics with the given rods (meshes at x), taking and releasing recorded.
 *
 * @param {number[]} xs
 * @param {number[]} [look] Where the view looks.
 * @returns {Object} {carry, bodies, taken, released, held}
 */
const twoCarry = (xs, look = [0, 0.75, 0]) => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(look[0], 1.2, 0.5);
    camera.lookAt(...look);
    camera.updateMatrixWorld(true);
    const bodies = {};
    xs.forEach((x, i) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.01));
        m.position.set(x, 0.755, 0);
        m.updateMatrixWorld(true);
        bodies['r' + i] = {key: 'r' + i, object: m, holder: '', carry: true, calm: true};
    });
    const held = {};
    const physics = {active: () => true, carryables: () => Object.values(bodies).map((b) => b.object),
        keyOf: (o) => Object.keys(bodies).find((k) => bodies[k].object === o) || null, get: (k) => bodies[k],
        hold: (k, p) => {
            held[k] = p;
        }};
    const taken = [];
    const released = [];
    const sync = {take: (k) => {
        taken.push(k);
        bodies[k].holder = 'me';
        return true;
    }, release: (k, how) => {
        released.push([k, how]);
        bodies[k].holder = '';
    }};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null, surfaces: () => []});
    return {carry, bodies, taken, released, held};
};

test('two headset hands hold a rod each; each hand lets go of its own', () => {
    const {carry, bodies, released, held} = twoCarry([0, 0.2]);
    const left = new THREE.Object3D();
    left.position.set(-0.2, 1, 0);
    const right = new THREE.Object3D();
    right.position.set(0.2, 1, 0);
    assert.equal(carry.grab(bodies.r0.object, left), true);
    assert.equal(carry.grab(bodies.r1.object, right), true);
    assert.deepEqual(released, [], 'taking with the other hand keeps the first');
    carry.update();
    assert.deepEqual(Object.keys(held).sort(), ['r0', 'r1'], 'both follow their hands');
    assert.ok(Math.abs(held.r0[0] + 0.2) < 1e-6 && Math.abs(held.r1[0] - 0.2) < 1e-6);
    carry.letGo(left);
    assert.deepEqual(released.map((r) => r[0]), ['r0'], 'the left hand lets go of its own');
    assert.equal(carry.holding(), 'r1', 'the right hand still holds');
    carry.letGo(right);
    assert.deepEqual(released.map((r) => r[0]), ['r0', 'r1']);
    assert.equal(carry.holding(), null);
});

test('Shift and a click on another rod holds that one too, beside the first; putting down goes one at a time', () => {
    // The view looks at r1, in the middle of the view.
    const {carry, released, held} = twoCarry([0, 0.3], [0.3, 0.755, 0]);
    assert.equal(carry.take('r0'), true);
    assert.equal(carry.click({x: 0, y: 0, shift: true}), true, 'a click with Shift on r1');
    assert.deepEqual(released, [], 'the first is kept');
    carry.update();
    assert.deepEqual(Object.keys(held).sort(), ['r0', 'r1'], 'both held');
    // 20 cm, but for where on r1 the click met it (its top face, near the middle: held by that point).
    assert.ok(Math.abs(new THREE.Vector3(...held.r0).distanceTo(new THREE.Vector3(...held.r1)) - 0.2) < 0.01,
        'the second rides 20 cm aside');
    carry.drop();
    carry.drop();
    assert.deepEqual(released.map((r) => r[0]).sort(), ['r0', 'r1']);
    assert.equal(carry.holding(), null);
});

test('a rod held by an avatar is held in a pinch (thin every way but one); a crate in a fist', async() => {
    const {heldItems, HELD, gestureWeights} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');
    const mesh = (size) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(...size));
        m.updateMatrixWorld(true);
        return m;
    };
    const [rodheld, crate] = heldItems(THREE, [{object: mesh([0.1, 0.01, 0.01]), key: 'r'}, {object: mesh([0.3, 0.3, 0.3])}]);
    assert.equal(rodheld.thin, true, 'a 1 cm rod');
    assert.equal(crate.thin, false);
    assert.ok(HELD.thin > 0.01 && HELD.thin <= 0.03);
    assert.deepEqual(gestureWeights(3, 1), [0, 0, 1], 'the pinch gesture (code 3) is the pinch shape');
});

test('a rod pinched at its end is held there: it does not jump to put its centre in the fingers', () => {
    const {carry, held} = twoCarry([0, 0.2]);
    const anchor = new THREE.Object3D();
    // The end of r1 (centre at x 0.2), 1 cm above it.
    anchor.position.set(0.16, 0.765, 0);
    anchor.updateMatrixWorld(true);
    assert.equal(carry.pinch(new THREE.Vector3(0.16, 0.765, 0), anchor), true);
    carry.update();
    assert.ok(new THREE.Vector3(...held.r1).distanceTo(new THREE.Vector3(0.2, 0.755, 0)) < 1e-6,
        'still where it lay, held at its end: ' + held.r1);
    // The hand moves 10 cm up: the rod goes with it, the same way off the fingers.
    anchor.position.y += 0.1;
    anchor.updateMatrixWorld(true);
    carry.update();
    assert.ok(new THREE.Vector3(...held.r1).distanceTo(new THREE.Vector3(0.2, 0.855, 0)) < 1e-6, 'moved with the hand: '
        + held.r1);
});

test('a rod clicked near its end is held by that point in front of the view, not by its centre', () => {
    // The view looks at a point 4 cm from r1's end (r1 lies from x 0.15 to 0.25).
    const {carry, held} = twoCarry([0, 0.2], [0.24, 0.76, 0]);
    assert.equal(carry.click({x: 0, y: 0}), true, 'a click on r1');
    carry.update();
    // The hold point in front of the view: 0.7 m ahead along the view and 0.25 m below it (carry.js HOLD_AHEAD,
    // HOLD_BELOW). Held as it lay, the clicked point is there and the centre 4 cm towards x minus of it.
    const eye = new THREE.Vector3(0.24, 1.2, 0.5);
    const holdpoint = eye.clone().addScaledVector(new THREE.Vector3(0.24, 0.76, 0).sub(eye).normalize(), 0.7);
    holdpoint.y -= 0.25;
    const rod = new THREE.Vector3(...held.r1);
    assert.ok(Math.abs(holdpoint.x - rod.x - 0.04) < 0.003, 'the centre 4 cm from the hold point, along the rod: '
        + rod.toArray() + ' against ' + holdpoint.toArray());
});

test('taking a rod out of the tray to a hand below and aside does not knock the rods round it away', async() => {
    // A tray's two layers of pairs: 10 cm long (x), 1 cm wide, pairs 11 mm apart (z), the upper layer on the lower.
    // The rods table's case: a click takes an upper rod and holds it in front of the view, 30 cm aside and below the
    // tray's top, so a sweep from the tray to there cuts through the rods under and beside it.
    const {physics} = await world([
        rod('l0', [0, 0.005, 0], 0, {calm: true}), rod('l1', [0, 0.005, 0.011], 0, {calm: true}),
        rod('u0', [0, 0.0152, 0], 0, {calm: true}), rod('u1', [0, 0.0152, 0.011], 0, {calm: true})]);
    run(physics, 1);
    const before = new Map(['l0', 'l1', 'u1'].map((k) => [k, pos(physics, k)]));
    assert.equal(physics.take('u0', 'me'), true);
    for (let t = 0; t < 1; t += 1 / 60) {
        physics.hold('u0', [-0.2, 0.006, -0.2], [0, 0, 0, 1]);
        physics.step(1 / 60);
    }
    run(physics, 1);
    before.forEach((at, k) => {
        const moved = pos(physics, k).distanceTo(at);
        assert.ok(moved < 2 * MM, `${k} stays where it lay; it moved ${(moved * 1000).toFixed(1)} mm`);
    });
});

/**
 * A round table top, radius 0.5 m, its top at 0.75 m, centred on the room's origin (128 sides: its rim is within
 * 0.15 mm of a circle).
 *
 * @returns {Object} THREE.Mesh
 */
const roundTable = () => {
    const table = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 128), new THREE.MeshBasicMaterial());
    table.position.set(0, 0.73, 0);
    return table;
};

/**
 * The corners of a body's box, in the room, level (x, z).
 *
 * @param {Object} physics
 * @param {string} key
 * @returns {number[][]}
 */
const footprint = (physics, key) => {
    const e = physics.get(key);
    const out = [];
    const size = [0.1, 0.01, 0.01];
    [-1, 1].forEach((x) => [-1, 1].forEach((z) => {
        const v = new THREE.Vector3(x * size[0] / 2, 0, z * size[2] / 2).applyQuaternion(e.object.quaternion)
            .add(e.object.position);
        out.push([v.x, v.z]);
    }));
    return out;
};

test('a rod put down 1 cm from a round table\'s rim, 20 degrees off, lies along the rim, flush and all on the table', async() => {
    // At 30 degrees round the table: the rim's tangent there is 30 + 90 degrees from the room's X (yaw 120, or 300).
    const round = 30 * Math.PI / 180;
    const radius = 0.5 - 0.005 - 0.01;
    const point = [Math.cos(round) * radius, 0.75, -Math.sin(round) * radius];
    const {physics} = await world([rod('b', [0, 0.005, 2])], [roundTable()]);
    run(physics, 0.3);
    putAt(physics, 'b', point, 120 + 20);
    run(physics, 2);
    assert.ok(yawApart(yawOf(physics, 'b'), 120) < 2, 'along the rim (yaw 120): ' + yawOf(physics, 'b').toFixed(2));
    const reach = footprint(physics, 'b').map((c) => Math.hypot(c[0], c[1]));
    assert.ok(Math.max(...reach) <= 0.5, 'all on the table, nothing over the rim: ' + Math.max(...reach).toFixed(4));
    assert.ok(Math.max(...reach) >= 0.496, 'flush with the rim (its ends at the edge): ' + Math.max(...reach).toFixed(4));
    assert.ok(Math.abs(pos(physics, 'b').y - 0.755) < 2 * MM, 'lying on the table top: ' + pos(physics, 'b').y.toFixed(4));
});

test('a rod put down hanging over the rim is set back on the table', async() => {
    const {physics} = await world([rod('b', [0, 0.005, 2])], [roundTable()]);
    run(physics, 0.3);
    // Pointing straight out over the rim (yaw 0 at the table's +x side), its centre 3 cm in: 2 cm of it overhangs.
    putAt(physics, 'b', [0.47, 0.75, 0], 0);
    run(physics, 2);
    const reach = footprint(physics, 'b').map((c) => Math.hypot(c[0], c[1]));
    assert.ok(Math.max(...reach) <= 0.5, 'set back on the table: ' + Math.max(...reach).toFixed(4));
    assert.ok(pos(physics, 'b').y > 0.7, 'still on the table, not fallen off: ' + pos(physics, 'b').y.toFixed(3));
});

test('a rod put down in the middle of a round table is left where it is put, squared to the room as before', async() => {
    const {physics} = await world([rod('c', [0.2, 0.005, 2])], [roundTable()]);
    run(physics, 0.3);
    putAt(physics, 'c', [-0.1, 0.75, 0.05], 33);
    run(physics, 2);
    assert.ok(Math.hypot(pos(physics, 'c').x + 0.1, pos(physics, 'c').z - 0.05) < 2 * MM, 'it stayed where it was put: '
        + pos(physics, 'c').toArray().map((v) => v.toFixed(4)));
    // Settling on this 128-sided test top turns it about 3 degrees, the same with no edge code at all (run 2026-12-15).
    assert.ok(yawApart(yawOf(physics, 'c'), 0) < 5, 'and squared to the room: ' + yawOf(physics, 'c').toFixed(2));
});

test('a rod put down near the edge of a felt mat 4 mm thick on the table is left where it is put: the mat is not an edge', async() => {
    const mat = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.004, 128), new THREE.MeshBasicMaterial());
    mat.position.set(0, 0.752, 0);
    const {physics} = await world([rod('c', [0.2, 0.005, 2])], [roundTable(), mat]);
    run(physics, 0.3);
    putAt(physics, 'c', [0.285, 0.754, 0], 0);
    run(physics, 1);
    assert.ok(Math.abs(pos(physics, 'c').x - 0.285) < 3 * MM && Math.abs(pos(physics, 'c').z) < 3 * MM,
        'not moved to the mat\'s edge: ' + pos(physics, 'c').toArray().map((v) => v.toFixed(4)));
});

/**
 * A decal over the table, as the rods room has: a 1.6 m square of translucent light 1.2 cm over a 1 m round top (the
 * room kit's "decal-" material, a picture, not a thing).
 *
 * @returns {Object} THREE.Mesh
 */
const lightPool = () => {
    const material = new THREE.MeshBasicMaterial({transparent: true, opacity: 0.28});
    material.name = 'decal-pool-0';
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), material);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(0, 0.762, 0);
    return pool;
};

test('a decal over the table (a pool of light) is not a surface: a rod put on it rests on the table under it', async() => {
    // Put down at the decal's height, past the table's rim (where an old click on the decal put it).
    const {physics} = await world([rod('b', [0, 0.005, 2]), rod('c', [0.2, 0.005, 2])], [roundTable(), lightPool()]);
    run(physics, 0.3);
    putAt(physics, 'b', [0.1, 0.762, 0.1], 0);
    putAt(physics, 'c', [0.65, 0.762, 0], 90);
    run(physics, 2);
    assert.ok(Math.abs(pos(physics, 'b').y - 0.755) < 2 * MM, 'on the table top, not on the decal: ' + pos(physics, 'b').y.toFixed(4));
    assert.ok(pos(physics, 'c').y < 0.5, 'past the rim it falls, not lying on light in mid-air: ' + pos(physics, 'c').y.toFixed(4));
});

test('a click puts a rod down on the table under a decal, not on the decal', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.2, 0.5);
    camera.lookAt(0, 0.75, 0);
    camera.updateMatrixWorld(true);
    const table = roundTable();
    table.updateMatrixWorld(true);
    const pool = lightPool();
    pool.updateMatrixWorld(true);
    const object = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.01));
    object.position.set(0, 0.9, 0);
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
        surfaces: () => [pool, table]});
    assert.equal(carry.grab(object), true);
    carry.click({x: 0, y: 0});
    assert.equal(released.length, 1, 'put down');
    assert.ok(Math.abs(released[0].put[1] - 0.75) < 1 * MM, 'on the table top, under the decal: ' + released[0].put);
});

test('a click puts a thing down on the table, not on something a rule has hidden there', () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.2, 0.5);
    camera.lookAt(0, 0.75, 0);
    camera.updateMatrixWorld(true);
    const table = roundTable();
    table.updateMatrixWorld(true);
    // As a room's thing is hidden: its group, not each mesh in it.
    const hidden = new THREE.Group();
    hidden.add(new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.26)));
    hidden.position.set(0, 0.78, 0);
    hidden.visible = false;
    hidden.updateMatrixWorld(true);
    const object = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.01, 0.01));
    object.position.set(0, 0.9, 0);
    object.updateMatrixWorld(true);
    const body = {key: 'r', object: object, holder: '', carry: true, calm: true, snap: false,
        box: new THREE.Box3(new THREE.Vector3(-0.05, -0.005, -0.005), new THREE.Vector3(0.05, 0.005, 0.005))};
    const physics = {active: () => true, get: () => body, keyOf: () => 'r', hold: (k, p) => object.position.set(...p)};
    const released = [];
    const sync = {take: () => {
        body.holder = 'me';
        return true;
    }, release: (k, how) => released.push(how)};
    const carry = createCarry(THREE, {camera: camera, physics: physics, sync: sync, say: () => null,
        surfaces: () => [hidden, table]});
    assert.equal(carry.grab(object), true);
    carry.click({x: 0, y: 0});
    assert.equal(released.length, 1, 'put down');
    assert.ok(Math.abs(released[0].put[1] - 0.75) < 1 * MM, 'on the table top: ' + released[0].put);
});

/** @var {number} The test tray's turn from the room (degrees). */
const TRAY_YAW = 25;

/**
 * A tray of fixed props, as the editor builds one from boxes: a base 30 x 20 cm, 1 cm thick (its top at 1 cm), and a
 * wall 4 cm high along each long side, their inner faces 9 cm from the middle; turned 25 degrees from the room.
 *
 * @returns {Object[]} props
 */
const tray = () => {
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, TRAY_YAW * Math.PI / 180);
    const at = (v) => new THREE.Vector3(...v).applyQuaternion(turn).toArray();
    const prop = (id, size, position) => ({id: id, shape: 'box', size: size, position: at(position), yaw: TRAY_YAW,
        physics: {body: 'fixed'}});
    return [prop('base', [0.3, 0.01, 0.2], [0, 0.005, 0]), prop('near', [0.3, 0.04, 0.01], [0, 0.02, -0.095]),
        prop('far', [0.3, 0.04, 0.01], [0, 0.02, 0.095])];
};

/**
 * A point in the tray's frame (along, up, across) as a room point, or a room point in the tray's frame.
 *
 * @param {number[]} v
 * @param {boolean} [back] From the room to the tray.
 * @returns {number[]}
 */
const trayPoint = (v, back = false) => new THREE.Vector3(...v).applyQuaternion(new THREE.Quaternion()
    .setFromAxisAngle(UP, (back ? -1 : 1) * TRAY_YAW * Math.PI / 180)).toArray();

test('a rod put down a little into a tray\'s wall (fixed props) lies flush and parallel against it, on the tray', async() => {
    const {physics} = await world([rod('b', [1, 0.005, 1])], [], tray());
    run(physics, 0.3);
    // 3 mm into the near wall (its inner face at -9 cm), 2 cm along from the middle, held 8 degrees off the tray.
    putAt(physics, 'b', trayPoint([0.02, 0.01, -0.087]), TRAY_YAW + 8);
    run(physics, 2);
    const rel = trayPoint(pos(physics, 'b').toArray(), true);
    assert.ok(yawApart(yawOf(physics, 'b'), TRAY_YAW) < 0.5, 'parallel to the wall: ' + yawOf(physics, 'b').toFixed(2));
    assert.ok(Math.abs(rel[2] - (-0.09 + 0.005 + CONTACT_GAP)) < 0.3 * MM, 'flush against the wall: ' + rel[2].toFixed(5));
    assert.ok(Math.abs(rel[0] - 0.02) < 1 * MM, 'where it was put along the wall: ' + rel[0].toFixed(5));
    assert.ok(Math.abs(rel[1] - 0.015) < 1 * MM, 'lying on the tray\'s base: ' + rel[1].toFixed(5));
});

test('a rod put down well inside a tray of fixed props is left where it is put, squared to the room as before', async() => {
    const {physics} = await world([rod('b', [1, 0.005, 1])], [], tray());
    run(physics, 0.3);
    const point = trayPoint([-0.03, 0.01, 0.01]);
    putAt(physics, 'b', point, 3);
    run(physics, 2);
    assert.ok(Math.hypot(pos(physics, 'b').x - point[0], pos(physics, 'b').z - point[2]) < 1 * MM, 'it stayed where it was put: '
        + pos(physics, 'b').toArray().map((v) => v.toFixed(4)));
    assert.ok(yawApart(yawOf(physics, 'b'), 0) < 0.5, 'and squared to the room: ' + yawOf(physics, 'b').toFixed(2));
});

test('a rod put down 2 mm beside a fixed felt mat 4 mm thick is left where it is put: a mat is not a wall', async() => {
    const mat = {id: 'mat', shape: 'box', size: [0.4, 0.004, 0.3], position: [0, 0.002, 0], physics: {body: 'fixed'}};
    const {physics} = await world([rod('b', [1, 0.005, 1])], [], [mat]);
    run(physics, 0.3);
    putAt(physics, 'b', [0, 0, -0.157], 0);
    run(physics, 1);
    assert.ok(Math.abs(pos(physics, 'b').z + 0.157) < 0.5 * MM, 'not moved against the mat: ' + pos(physics, 'b').z.toFixed(5));
});
