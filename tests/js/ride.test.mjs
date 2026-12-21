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
 * Riding things (runtime/builtin ride.js, physics.js rideOf() and slide(..., {step, follow})), stage 1 of
 * DESIGN-vehicles-2026-12-22.md: a cart with a ride block is got on, not picked up; W drives it forward along its
 * front at its speed, walls stop it, it climbs a kerb no higher than its step and not a higher one, it steers as it
 * rolls (on the spot only when it spins), and getting off sets the rider down beside it and lets go of it.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/ride.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createPhysics, settingsOf, rideOf, RIDE, CONTACT_GAP} = await import('../../runtime/builtin/amd/src/physics.js');
const {createRide, nextSpeed, nextTurn, ACCEL} = await import('../../runtime/builtin/amd/src/ride.js');
const RAPIER = (await import('../../runtime/builtin/amd/src/rapier-lazy.js')).default;

const UP = new THREE.Vector3(0, 1, 0);
const DT = 1 / 60;

/**
 * A cart 60 cm wide, 50 cm high and 1.2 m long (front +Z), standing on the floor.
 *
 * @param {Object} [ride] Its ride block.
 * @param {number[]} [position]
 * @returns {Object} an interactable
 */
const cart = (ride = {speed: 3, step: 0.1}, position = [0, 0.25, 0]) => ({id: 'cart', kind: 'grabbable', shape: 'box',
    size: [0.6, 0.5, 1.2], position: position, yaw: 0, physics: {mass: 20, ride: ride}});

/**
 * A fixed prop (a wall, a kerb).
 *
 * @param {string} id
 * @param {number[]} size
 * @param {number[]} position
 * @returns {Object}
 */
const fixed = (id, size, position) => ({id: id, size: size, position: position, yaw: 0, physics: {body: 'fixed'}});

/**
 * A floor, the given things and fixed props, their physics, and a ride with stub controls and sync.
 *
 * @param {Object[]} things
 * @param {Object[]} [fixedprops]
 * @param {Object} [opts] {canStand(point), camera (THREE.PerspectiveCamera: the view clicked in), people() (as
 *     physics takes them: [{id, feet, seated}])}
 * @returns {Promise<Object>} {physics, root, ride, controls, said}
 */
const world = async(things, fixedprops = [], opts = {}) => {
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
    root.updateMatrixWorld(true);
    const physics = createPhysics(THREE, {loadEngine: () => RAPIER, staticMeshes: () => [floor], walkmesh: () => false,
        people: opts.people || (() => []), onPlate: () => null});
    assert.equal(await physics.load({root: root, items: items, props: props}, {id: 'r', interactables: things,
        props: fixedprops}), true);
    // Settled on the floor before anyone gets on.
    for (let t = 0; t < 0.5; t += DT) {
        physics.step(DT);
    }
    const said = [];
    const controls = {
        handler: null,
        off: undefined,
        mount(h) {
            this.handler = h;
            return true;
        },
        unmount(point) {
            this.handler = null;
            this.off = point;
            return true;
        },
        canStand: opts.canStand || (() => true),
    };
    const sync = {take: (key) => physics.take(key, 'me'), release: (key, how) => physics.release(key, how)};
    const ride = createRide(THREE, {camera: opts.camera || new THREE.PerspectiveCamera(), physics: physics, sync: sync,
        controls: controls, root: () => root, say: (key) => said.push(key)});
    return {physics, root, ride, controls, said};
};

/**
 * Drive for a while, the physics stepped each frame as the viewer does.
 *
 * @param {Object} w world()
 * @param {Object} input {forward, turn}
 * @param {number} seconds
 * @returns {Object|null} the last drive() result
 */
const drive = (w, input, seconds) => {
    let out = null;
    for (let t = 0; t < seconds - 1e-9; t += DT) {
        out = w.controls.handler.drive(input, DT);
        w.physics.step(DT);
    }
    return out;
};

const pos = (w) => w.physics.get('cart').object.position.clone();

/**
 * The yaw (degrees) of the cart's front (+Z), from the room's +Z, turning left positive.
 *
 * @param {Object} w
 * @returns {number}
 */
const heading = (w) => {
    const f = new THREE.Vector3(0, 0, 1).applyQuaternion(w.physics.get('cart').object.quaternion);
    return Math.atan2(f.x, f.z) * 180 / Math.PI;
};

test('rideOf(): defaults, limits, and nothing without a block', () => {
    assert.equal(rideOf(undefined), null);
    assert.equal(rideOf('yes'), null);
    const d = rideOf({});
    assert.deepEqual(d.seat, RIDE.seat);
    assert.equal(d.speed, RIDE.speed);
    assert.equal(d.reverse, RIDE.speed / 3);
    assert.equal(d.turn, RIDE.turn);
    assert.equal(d.spin, false);
    assert.equal(d.step, RIDE.step);
    assert.equal(d.off, null);
    const big = rideOf({speed: 500, reverse: 900, turn: 9999, step: 3, seat: [0, 'x', 1], off: [1, 0, 0], spin: true});
    assert.equal(big.speed, RIDE.most);
    assert.equal(big.reverse, RIDE.most, 'never faster backwards than forwards');
    assert.equal(big.turn, 360);
    assert.equal(big.step, RIDE.mostStep);
    assert.deepEqual(big.seat, RIDE.seat, 'a seat that is not three numbers is the default');
    assert.deepEqual(big.off, [1, 0, 0]);
    assert.equal(big.spin, true);
});

test('settingsOf(): a thing with a ride block is ridden, not carried; a fixed one is neither', () => {
    const s = settingsOf(cart());
    assert.ok(s.ride);
    assert.equal(s.carry, false);
    const f = settingsOf({id: 'x', physics: {body: 'fixed', ride: {}}});
    assert.equal(f.ride, null);
});

test('physics: rideables() lists the cart and carryables() does not; it can be taken (to be ridden)', async() => {
    const w = await world([cart()]);
    assert.equal(w.physics.rideables().length, 1);
    assert.equal(w.physics.carryables().length, 0);
    assert.ok(w.physics.get('cart').ride);
    assert.equal(w.physics.take('cart', 'me'), true);
});

test('nextSpeed() and nextTurn(): it speeds up at ACCEL to its speed, steers only as it rolls, unless it spins', () => {
    const r = rideOf({speed: 3, turn: 60});
    assert.ok(Math.abs(nextSpeed(0, 1, r, 0.1) - ACCEL * 0.1) < 1e-9);
    assert.equal(nextSpeed(2.99, 1, r, 0.1), 3);
    assert.ok(nextSpeed(0, -1, r, 10) === -1, 'backwards at its reverse speed');
    assert.equal(nextSpeed(1, 0, r, 10), 0, 'no key: it stops');
    assert.equal(nextTurn(0, 1, r, 1), 0, 'standing still, a bicycle does not turn');
    assert.ok(Math.abs(nextTurn(3, 1, r, 1) - Math.PI / 3) < 1e-9, 'rolling, at its turn rate');
    assert.ok(nextTurn(-3, 1, r, 1) < 0, 'backwards, the other way round');
    assert.ok(Math.abs(nextTurn(0, 1, rideOf({turn: 60, spin: true}), 1) - Math.PI / 3) < 1e-9, 'one that spins turns');
});

/**
 * A camera at a walker's eyes (1.6 m) on the floor at z, looking along -Z, as the viewer's 1280 × 720 view.
 *
 * @param {number} z
 * @returns {Object} THREE.PerspectiveCamera
 */
const eyesAt = (z) => {
    const camera = new THREE.PerspectiveCamera(70, 1280 / 720, 0.05, 500);
    camera.position.set(0, 1.6, z);
    camera.lookAt(0, 1.6, z - 1);
    camera.updateMatrixWorld(true);
    return camera;
};

/**
 * Where a point of the room is on the view, as a click there gives it (normalised device coordinates).
 *
 * @param {Object} camera
 * @param {number[]} point
 * @returns {Object} {x, y}
 */
const ndcOf = (camera, point) => {
    const v = new THREE.Vector3(...point).project(camera);
    return {x: v.x, y: v.y};
};

test('a click on the cart gets on when the cart is within reach, wherever on it the click lands', async() => {
    // A student arrives 3 m behind the cart (cm 1655: start point z 23, the cart at z 20) and clicks the middle of its
    // top, the most of it they see: 3.2 m along the click, though the cart's near edge is 2.6 m from their eyes. Before,
    // the reach was measured along the click (raycaster.far) and the click did nothing (VR Companion, real browser,
    // 2026-12-22); a click on its front face got on.
    const camera = eyesAt(3);
    const w = await world([cart()], [], {camera: camera});
    const top = [0, 0.5, 0];
    assert.ok(camera.position.distanceTo(new THREE.Vector3(...top)) > 3, 'the top is beyond 3 m along the click');
    assert.equal(w.ride.click(ndcOf(camera, top)), true, 'the click is the ride\'s');
    assert.ok(w.ride.riding(), 'got on');
});

test('a click on a cart out of reach does not get on, however near the point clicked looks', async() => {
    const camera = eyesAt(4);
    const w = await world([cart()], [], {camera: camera});
    // Its near edge is 3.6 m from the eyes.
    assert.equal(w.ride.click(ndcOf(camera, [0, 0.25, 0.6])), false);
    assert.equal(w.ride.riding(), null);
});

test('getting on: the eyes go to its seat; W drives it forward along its front at its speed', async() => {
    const w = await world([cart({speed: 3, step: 0.1, seat: [0, 1.2, -0.2]})]);
    const before = pos(w);
    assert.equal(w.ride.mount('cart'), true);
    assert.ok(w.controls.handler, 'the controls are handed the drive');
    assert.ok(w.said.includes('rideon'));
    assert.ok(Math.abs(w.controls.handler.eye.y - (before.y + 1.2)) < 1e-6, 'eyes at the seat');
    assert.ok(Math.abs(w.controls.handler.yaw) < 1e-6, 'facing its front');
    const out = drive(w, {forward: 1, turn: 0}, 2);
    const after = pos(w);
    // 1.2 s speeding up to 3 m/s (1.8 m), then 0.8 s at 3 m/s (2.4 m).
    assert.ok(after.z - before.z > 3.8 && after.z - before.z < 4.4, 'went 4.2 m: ' + (after.z - before.z));
    assert.ok(Math.abs(after.x - before.x) < 1e-3, 'straight');
    assert.ok(Math.abs(w.ride.riding().speed - 3) < 1e-6);
    assert.ok(Math.abs(out.eye.z - (after.z - 0.2)) < 1e-6 && Math.abs(out.eye.y - (after.y + 1.2)) < 1e-6,
        'the eyes ride along at the seat: ' + out.eye.toArray());
    assert.equal(w.physics.get('cart').holder, 'me');
});

test('a wall stops it, short of the wall, and its speed drops to nothing', async() => {
    const w = await world([cart()], [fixed('wall', [4, 1, 0.2], [0, 0.5, 3])]);
    w.ride.mount('cart');
    drive(w, {forward: 1, turn: 0}, 4);
    const front = pos(w).z + 0.6;
    assert.ok(front <= 2.9 + 1e-3, 'not into the wall: front at ' + front);
    assert.ok(front > 2.7, 'up to it: front at ' + front);
    assert.ok(Math.abs(w.ride.riding().speed) < 0.5, 'stopped: ' + w.ride.riding().speed);
});

test('a kerb lower than its step is driven up onto; a higher one stops it', async() => {
    const low = await world([cart()], [fixed('kerb', [4, 0.08, 20], [0, 0.04, 11.5])]);
    low.ride.mount('cart');
    drive(low, {forward: 1, turn: 0}, 3);
    const bottom = pos(low).y - 0.25;
    assert.ok(pos(low).z > 2, 'over the kerb: ' + pos(low).z);
    assert.ok(Math.abs(bottom - (0.08 + CONTACT_GAP)) < 2e-3, 'on top of it: bottom at ' + bottom);
    const high = await world([cart()], [fixed('kerb', [4, 0.3, 4], [0, 0.15, 3.5])]);
    high.ride.mount('cart');
    drive(high, {forward: 1, turn: 0}, 3);
    assert.ok(pos(high).z + 0.6 <= 1.5 + 1e-3, 'stopped at the high kerb: front at ' + (pos(high).z + 0.6));
    assert.ok(pos(high).y < 0.3, 'not up it');
});

test('steering: A turns it left as it rolls; standing still it does not turn, unless it spins', async() => {
    const w = await world([cart({speed: 3, turn: 60})]);
    w.ride.mount('cart');
    const out = drive(w, {forward: 0, turn: 1}, 1);
    assert.ok(Math.abs(heading(w)) < 0.01, 'standing still: ' + heading(w));
    assert.equal(out.turned, 0);
    drive(w, {forward: 1, turn: 1}, 2);
    assert.ok(heading(w) > 30, 'turned left as it rolled: ' + heading(w));
    assert.ok(pos(w).x > 0.3, 'and went off to the left (+X): ' + pos(w).x);
    const s = await world([cart({speed: 3, turn: 60, spin: true})]);
    s.ride.mount('cart');
    let turned = 0;
    for (let t = 0; t < 1 - 1e-9; t += DT) {
        turned += s.controls.handler.drive({forward: 0, turn: 1}, DT).turned;
        s.physics.step(DT);
    }
    assert.ok(Math.abs(heading(s) - 60) < 1, 'one that spins turns on the spot: ' + heading(s));
    assert.ok(Math.abs(turned * 180 / Math.PI - 60) < 1, 'and says how far, for the view: ' + turned);
});

test('getting off: X sets the rider down beside it, where a person fits, and lets go of it', async() => {
    const w = await world([cart()]);
    w.ride.mount('cart');
    drive(w, {forward: 1, turn: 0}, 1);
    const at = pos(w);
    assert.equal(w.ride.key({code: 'KeyX', repeat: false, preventDefault: () => null}), true);
    assert.equal(w.ride.riding(), null);
    assert.ok(Array.isArray(w.controls.off), 'set down at a point');
    assert.ok(Math.abs(Math.abs(w.controls.off[0] - at.x) - 0.75) < 1e-3, 'beside it: ' + w.controls.off);
    assert.ok(Math.abs(w.controls.off[1]) < 0.01, 'on the floor: ' + w.controls.off);
    assert.ok(!w.physics.get('cart').holder, 'let go');
    assert.ok(w.said.includes('rideoff'));
    assert.equal(w.ride.key({code: 'KeyX', repeat: false, preventDefault: () => null}), false, 'X is the carrying\'s again');
});

test('getting off: no room beside it keeps the rider on, and says so; an off point is used when it fits', async() => {
    const w = await world([cart({speed: 3, off: [0, 0, -1.2]})], [], {canStand: () => false});
    w.ride.mount('cart');
    assert.equal(w.ride.getOff(), false);
    assert.ok(w.ride.riding());
    assert.ok(w.said.includes('ridenoroom'));
    const v = await world([cart({speed: 3, off: [0, 0, -1.2]})]);
    v.ride.mount('cart');
    const at = pos(v);
    v.ride.getOff();
    assert.ok(Math.abs(v.controls.off[2] - (at.z - 1.2)) < 1e-3 && Math.abs(v.controls.off[0] - at.x) < 1e-3,
        'at its off point, behind: ' + v.controls.off);
});

test('getting off leaves the cart where it stopped: the rider\'s own body does not shove it', async() => {
    // The viewer gives physics a capsule for the walker at their feet (viewer.js people(): controls.getPosition()), so
    // people push things. Riding, the feet are under the seat, inside the cart; on getting off the cart was let go and
    // the capsule swept from inside it to the set-down point beside it in the same step, throwing it 5.8 m (VR
    // Companion, cm 1655 in a real browser, 2026-12-22).
    const me = {feet: [0, 0, -3], seated: false};
    const w = await world([cart({speed: 3, step: 0.1, seat: [0, 1.2, -0.2]})], [], {
        people: () => [{id: 'me', feet: me.feet, seated: me.seated}]});
    for (let t = 0; t < 0.5; t += DT) {
        w.physics.step(DT);
    }
    assert.equal(w.ride.mount('cart'), true);
    for (let t = 0; t < 1.5; t += DT) {
        const out = w.controls.handler.drive({forward: 1, turn: 0}, DT);
        me.feet = [out.eye.x, out.eye.y - 1.6, out.eye.z];
        w.physics.step(DT);
    }
    // Coast to a stop, still on.
    for (let t = 0; t < 1.5; t += DT) {
        const out = w.controls.handler.drive({forward: 0, turn: 0}, DT);
        me.feet = [out.eye.x, out.eye.y - 1.6, out.eye.z];
        w.physics.step(DT);
    }
    const stopped = pos(w);
    assert.equal(w.ride.getOff(), true);
    me.feet = w.controls.off;
    for (let t = 0; t < 2; t += DT) {
        w.physics.step(DT);
    }
    const after = pos(w);
    assert.ok(after.distanceTo(stopped) < 0.05, 'the cart moved ' + after.distanceTo(stopped).toFixed(3) + ' m: from '
        + stopped.toArray().map((v) => v.toFixed(3)) + ' to ' + after.toArray().map((v) => v.toFixed(3)));
});

test('getting off as in the room: turned, steered, at rest, the rider glided off over SIT_TIME; the cart stays put', async() => {
    // VR Assign's live check (cm 1655, 2026-12-22, mod_vrroom 0c851ea7): the cart (yaw 180) driven 0.35 m with a turn
    // to the left, at rest 3 s, then Get off; 3 s later it had moved 0.157 m, mostly sideways. Unlike the test above the
    // viewer's controls do not jump the walker to the off point: unmount() glides them there from the seat over
    // SIT_TIME (0.6 s, controls.js rideAlong), so their feet pass the cart's side; and the browser drew about 10 frames a
    // second there (a software renderer), so each frame moved the capsule several substeps' worth at once. Traced live:
    // the cart jumped 4.7 cm at the release and 7 cm more as the walker glided out.
    const me = {feet: [0, 0, 3]};
    const w = await world([cart({speed: 3, turn: 60, step: 0.1, seat: [0, 1.2, -0.2]}, [0, 0.25, 0])], [], {
        people: () => [{id: 'me', feet: me.feet, seated: false}]});
    w.physics.get('cart').object.quaternion.setFromAxisAngle(UP, Math.PI);
    assert.equal(w.ride.mount('cart'), true);
    const ride = (input, seconds) => {
        for (let t = 0; t < seconds - 1e-9; t += DT) {
            const out = w.controls.handler.drive(input, DT);
            me.feet = [out.eye.x, out.eye.y - 1.6, out.eye.z];
            w.physics.step(DT);
        }
    };
    ride({forward: 1, turn: 0}, 0.4);
    ride({forward: 1, turn: 1}, 0.3);
    ride({forward: 0, turn: 0}, 3);
    const stopped = pos(w);
    const from = me.feet.slice();
    assert.equal(w.ride.getOff(), true);
    const to = w.controls.off;
    assert.ok(Array.isArray(to), 'set down somewhere');
    const FRAME = 0.1;
    for (let t = FRAME; t < 3 + 1e-9; t += FRAME) {
        const k = Math.min(1, t / 0.6);
        me.feet = from.map((v, i) => v + (to[i] - v) * k);
        w.physics.step(FRAME);
    }
    const after = pos(w);
    assert.ok(after.distanceTo(stopped) < 0.03, 'the cart moved ' + after.distanceTo(stopped).toFixed(3) + ' m: from '
        + stopped.toArray().map((v) => v.toFixed(3)) + ' to ' + after.toArray().map((v) => v.toFixed(3)));
});

test('on a screen a Get off button shows while riding and gets off; the thing ridden is under the view', async() => {
    // From the seat the cart is under the view (screenOf y 2273 on a 720 view, cm 1655, 2026-12-22): a click on it, the
    // only way the room offered besides X, cannot be made. The bar (shell.mustache vrroom-ridebar) has a Get off button.
    const w = await world([cart({speed: 3, step: 0.1, seat: [0, 1.2, -0.2]})]);
    const classes = new Set(['d-none']);
    const listeners = [];
    const bar = {
        classList: {toggle: (c, on) => (on ? classes.add(c) : classes.delete(c))},
        addEventListener: (type, f) => listeners.push(f),
        removeEventListener: () => null,
    };
    w.ride.bindBar(bar);
    assert.ok(classes.has('d-none'), 'hidden before getting on');
    assert.equal(w.ride.mount('cart'), true);
    assert.ok(!classes.has('d-none'), 'shown while riding');
    const button = {closest: (selector) => (selector === '[data-ride="off"]' ? button : null)};
    listeners.forEach((f) => f({target: button}));
    assert.equal(w.ride.riding(), null, 'the button got off');
    assert.ok(w.controls.off, 'set down beside it');
    assert.ok(classes.has('d-none'), 'hidden again');
});

test('a teleport (the controls let go) gets off without setting the rider down again', async() => {
    const w = await world([cart()]);
    w.ride.mount('cart');
    const h = w.controls.handler;
    w.controls.handler = null;
    h.onLeave('teleport');
    assert.equal(w.ride.riding(), null);
    assert.equal(w.controls.off, undefined, 'not put anywhere by the ride');
    assert.ok(!w.physics.get('cart').holder);
});
