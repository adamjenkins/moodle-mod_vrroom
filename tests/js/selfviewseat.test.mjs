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
 * Tests of the floor See yourself gives the own seated avatar (selfview.js placeAvatar, seats.js seatOf): the floor
 * under the seat (its approach's height), to setGround() and sit(), never null. Left to the avatar's own estimate, a
 * floor kept from an earlier, higher place (a seat or a dance upstairs) planted the feet above the hips (2026-11-29:
 * the feet were in the face).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/selfviewseat.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createSelfView} = await import('../../runtime/builtin/amd/src/selfview.js');
const {createSeats} = await import('../../runtime/builtin/amd/src/seats.js');

const wait = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * A stand-in avatar that records what it is told.
 *
 * @returns {Object}
 */
const recorder = () => {
    const calls = [];
    return {calls, group: new THREE.Group(), setGround: (y) => calls.push(['ground', y]), sit: (w) => calls.push(['sit', w]),
        setPose: noop, update: noop, stand: noop, dispose: noop};
};

const viewOn = (seat) => {
    const avatar = recorder();
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null,
        scene: {add: noop}, seatOf: () => seat, look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me'});
    view.setSeated(true);
    view.toggleFollow();
    return {view, avatar};
};

test('seated in See yourself, the own avatar is given the floor under the seat', async() => {
    for (const [top, floor] of [[0.47, 0], [3.3, 2.8], [4.12, 3.6]]) {
        const {avatar} = viewOn({position: [1, top, 2], yaw: 0, floor: floor});
        await wait();
        const ground = avatar.calls.filter((c) => c[0] === 'ground').map((c) => c[1]);
        const sat = avatar.calls.find((c) => c[0] === 'sit');
        assert.deepEqual(ground, [floor], `seat ${top}: setGround`);
        assert.equal(sat[1].ground, floor, `seat ${top}: sit's ground`);
        assert.ok(sat[1].ground < top, 'the floor is under the seat');
    }
});

test('a seat\'s floor is its approach\'s height (seats.js seatOf)', () => {
    const seats = createSeats(THREE, {controls: {}, camera: new THREE.PerspectiveCamera(), eye: 1.6, isXr: () => false,
        jump: noop, announce: null, walk: () => null, people: () => [], taken: () => new Set()});
    seats.setRoom(new THREE.Group(), {seats: [
        {name: 'chairs_1', position: [-3, 0.47, 1.2], yaw: 90, approach: [-2.4, 0, 1.2]},
        {name: 'window_seat_2', position: [3.55, 3.3, -4.2], yaw: 0, approach: [3.55, 2.8, -3.6]}]});
    assert.deepEqual(seats.seatOf(1), {position: [-3, 0.47, 1.2], yaw: 90, floor: 0, back: false, wide: false,
        audience: false});
    assert.equal(seats.seatOf(2).floor, 2.8);
    assert.equal(seats.seatOf(3), null);
});

test('See yourself tells the own avatar it flies only while it stands aloft (a dance in the air), once per change', async() => {
    const told = [];
    let flying = true;
    const avatar = Object.assign(recorder(), {setFlying: (on) => told.push(on), move: () => 60000, stopMove: noop});
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    let seat = {position: [0, 0.47, 0], yaw: 0, floor: 0};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null,
        scene: {add: noop}, seatOf: () => seat, look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me',
        standing: () => ({position: [0, 5, 0], yaw: 0}), flying: () => flying});
    // Seated: never flying, whatever the movement mode.
    view.setSeated(true);
    view.toggleFollow();
    await wait();
    view.update(1);
    view.update(2);
    assert.deepEqual(told, [false]);
    // Standing, dancing in the air while flying: told once; landing: told once more.
    view.toggleFollow();
    view.setSeated(false);
    seat = null;
    await view.dance('wave');
    view.update(3);
    view.update(4);
    assert.deepEqual(told, [false, true]);
    flying = false;
    view.update(5);
    assert.deepEqual(told, [false, true, false]);
    view.stopDance();
});

test('See yourself hands the own avatar what the visitor holds, again when it changes or its object is replaced', async() => {
    const told = [];
    const rod = {name: 'rod'};
    let held = [];
    const avatar = Object.assign(recorder(), {setHeldObjects: (list) => told.push(list.map((h) => h.object))});
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null,
        scene: {add: noop}, seatOf: () => ({position: [0, 0.47, 0], yaw: 0, floor: 0}), look: () => ({yaw: 0, pitch: 0}),
        obstacles: () => [], isXr: () => false, loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        selflook: {}, name: 'Me', held: () => held});
    view.setSeated(true);
    view.toggleFollow();
    await wait();
    view.update(1);
    held = [{key: 'rod-1', object: rod}];
    view.update(2);
    view.update(3);
    const rebuilt = {name: 'rod rebuilt'};
    held = [{key: 'rod-1', object: rebuilt}];
    view.update(4);
    held = [];
    view.update(5);
    assert.deepEqual(told, [[], [rod], [rebuilt], []]);
});

/**
 * A room with a box of the given size, its middle at the given point.
 *
 * @param {number[]} size [w, h, d].
 * @param {number[]} at [x, y, z].
 * @param {Object} [room] The group to add to.
 * @returns {Object} The group.
 */
const withBox = (size, at, room = new THREE.Group()) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshBasicMaterial());
    mesh.position.set(at[0], at[1], at[2]);
    room.add(mesh);
    return room;
};

const seatsIn = (room, list) => {
    const seats = createSeats(THREE, {controls: {}, camera: new THREE.PerspectiveCamera(), eye: 1.6, isXr: () => false,
        jump: noop, announce: null, walk: () => null, people: () => [], taken: () => new Set()});
    seats.setRoom(room, {seats: list});
    return seats;
};

test('a table in front of a seat is found: its top and its near edge along the facing, within reach only', () => {
    // A 0.75 m table whose near edge is 0.35 m in front of a chair facing +z (yaw 0), one 0.9 m away, one behind.
    const room = withBox([1.2, 0.04, 0.8], [0, 0.73, 0.75]);
    withBox([1.2, 0.04, 0.8], [5, 0.73, 1.3], room);
    withBox([1.2, 0.04, 0.8], [-5, 0.73, -0.75], room);
    // A table facing a chair turned to +x (yaw 90): near edge 0.3 m away.
    withBox([0.8, 0.04, 1.2], [10.7, 0.73, 0], room);
    // A bar at 1.05 m in front of a 0.78 m stool facing -z (yaw 180), edge 0.2 m away.
    withBox([2, 0.05, 0.5], [20, 1.03, -0.45], room);
    // Only a thin rail 0.3 m ahead (no second step): no table.
    withBox([1.2, 0.03, 0.02], [30, 0.7, 0.3], room);
    // The table hidden: no table.
    withBox([1.2, 0.04, 0.8], [40, 0.73, 0.75], room).children.at(-1).visible = false;
    const seats = seatsIn(room, [
        {name: 'a', position: [0, 0.45, 0], yaw: 0, approach: [0, 0, -0.5]},
        {name: 'far', position: [5, 0.45, 0], yaw: 0, approach: [5, 0, -0.5]},
        {name: 'behind', position: [-5, 0.45, 0], yaw: 0, approach: [-5, 0, -0.5]},
        {name: 'side', position: [10, 0.45, 0], yaw: 90, approach: [9.5, 0, 0]},
        {name: 'bar', position: [20, 0.78, 0], yaw: 180, approach: [20, 0, 0.5]},
        {name: 'rail', position: [30, 0.45, 0], yaw: 0, approach: [30, 0, -0.5]},
        {name: 'hidden', position: [40, 0.45, 0], yaw: 0, approach: [40, 0, -0.5]}]);
    const a = seats.seatOf(1).table;
    assert.ok(Math.abs(a.top - 0.75) < 1e-6, 'top');
    assert.ok(a.near >= 0.35 && a.near <= 0.4, `near ${a.near}`);
    assert.equal(seats.seatOf(2).table, undefined, 'too far');
    assert.equal(seats.seatOf(3).table, undefined, 'behind');
    const side = seats.seatOf(4).table;
    assert.ok(side && side.near >= 0.3 && side.near <= 0.35, 'turned seat');
    const bar = seats.seatOf(5).table;
    assert.ok(bar && Math.abs(bar.top - 1.055) < 1e-6 && bar.near >= 0.2 && bar.near <= 0.25, 'bar');
    assert.equal(seats.seatOf(6).table, undefined, 'a rail');
    assert.equal(seats.seatOf(7).table, undefined, 'hidden');
});

test('a sprite over a seat or its table (a label, a sign) is not a surface and never stops seatOf (5.3 site, 2026-12-15: '
    + 'in the airport, seated See yourself froze; three.js Sprite.raycast threw on the seat rays, which have no camera)', () => {
    const room = withBox([1.2, 0.04, 0.8], [0, 0.73, 0.75]);
    /**
     * A sprite (0.6 m) at a point in the room.
     *
     * @param {number[]} at [x, y, z]
     */
    const sprite = (at) => {
        const s = new THREE.Sprite(new THREE.SpriteMaterial());
        s.position.set(at[0], at[1], at[2]);
        s.scale.set(0.6, 0.6, 1);
        room.add(s);
    };
    // Over the table's top and over the seat, where the downward and the backward rays look.
    sprite([0, 1.0, 0.6]);
    sprite([0, 0.9, -0.2]);
    const seats = seatsIn(room, [{name: 'a', position: [0, 0.45, 0], yaw: 0, approach: [0, 0, -0.5]}]);
    let seat = null;
    assert.doesNotThrow(() => {
        seat = seats.seatOf(1);
    });
    assert.ok(seat.table && Math.abs(seat.table.top - 0.75) < 1e-6, 'the table under the sprite: ' + JSON.stringify(seat.table));
});

test('See yourself sits the own avatar at its table, gives it idle life and lets the layer watch it', async() => {
    const watched = [];
    const idle = [];
    const avatar = Object.assign(recorder(), {setIdle: (on) => idle.push(on)});
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    const layer = {watchSelf: (a) => watched.push(a)};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null,
        scene: {add: noop}, seatOf: () => ({position: [0, 0.45, 0], yaw: 0, floor: 0, table: {top: 0.75, near: 0.35},
            back: true, wide: false, audience: true}),
        look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me', avatars: () => layer});
    view.setSeated(true);
    view.toggleFollow();
    await wait();
    const sat = avatar.calls.find((c) => c[0] === 'sit')[1];
    assert.deepEqual([sat.table, sat.back, sat.wide, sat.audience], [{top: 0.75, near: 0.35}, true, false, true]);
    assert.deepEqual(idle, [true]);
    assert.deepEqual(watched, [avatar]);
    view.dispose();
    assert.deepEqual(watched, [avatar, null], 'unwatched before it goes');
    // No layer (not live), or an avatar without these calls: nothing breaks.
    const plain = viewOn({position: [0, 0.45, 0], yaw: 0, floor: 0});
    await wait();
    assert.equal(plain.avatar.calls.find((c) => c[0] === 'sit')[1].table, undefined);
    plain.view.dispose();
});

test('a seat\'s backrest and a wide seat are found; a chair\'s arms, a post or a wall far behind are not', () => {
    // A chair facing +z: seat top at 0.45 (0.45 wide), backrest 0.1 m behind rising to 0.9.
    const room = withBox([0.45, 0.04, 0.45], [0, 0.43, 0]);
    withBox([0.45, 0.45, 0.03], [0, 0.675, -0.12], room);
    // A bench 1.6 m long, no back.
    withBox([1.6, 0.04, 0.4], [5, 0.43, 0], room);
    // An armchair: a 0.5 m seat with arms 0.2 m higher at either side, a back.
    withBox([0.5, 0.04, 0.5], [10, 0.43, 0], room);
    withBox([0.1, 0.25, 0.5], [9.7, 0.55, 0], room);
    withBox([0.1, 0.25, 0.5], [10.3, 0.55, 0], room);
    withBox([0.7, 0.5, 0.05], [10, 0.7, -0.2], room);
    // A stool with a single thin post behind, and a stool by a wall 0.6 m behind.
    withBox([0.35, 0.04, 0.35], [15, 0.43, 0], room);
    withBox([0.03, 0.6, 0.03], [15, 0.7, -0.15], room);
    withBox([0.35, 0.04, 0.35], [20, 0.43, 0], room);
    withBox([2, 2, 0.1], [20, 1, -0.65], room);
    // A sofa turned to face +x (yaw 90): 1.8 m long, its back 0.25 m behind.
    withBox([0.6, 0.04, 1.8], [25, 0.43, 0], room);
    withBox([0.1, 0.5, 1.8], [24.75, 0.7, 0], room);
    const seats = seatsIn(room, [
        {name: 'chair', position: [0, 0.45, 0], yaw: 0, approach: [0, 0, 0.6]},
        {name: 'bench', position: [5, 0.45, 0], yaw: 0, approach: [5, 0, 0.6]},
        {name: 'armchair', position: [10, 0.45, 0], yaw: 0, approach: [10, 0, 0.6]},
        {name: 'post', position: [15, 0.45, 0], yaw: 0, approach: [15, 0, 0.6]},
        {name: 'wall', position: [20, 0.45, 0], yaw: 0, approach: [20, 0, 0.6]},
        {name: 'sofa', position: [25, 0.45, 0], yaw: 90, approach: [25.6, 0, 0]}]);
    const shape = (n) => [seats.seatOf(n).back, seats.seatOf(n).wide];
    assert.deepEqual(shape(1), [true, false], 'chair');
    assert.deepEqual(shape(2), [false, true], 'bench');
    assert.deepEqual(shape(3), [true, false], 'armchair');
    assert.deepEqual(shape(4), [false, false], 'a post');
    assert.deepEqual(shape(5), [false, false], 'a wall far behind');
    assert.deepEqual(shape(6), [true, true], 'sofa');
});

test('audience seating reaches seatOf as given per seat (resolved on the server), else false', () => {
    const seats = seatsIn(new THREE.Group(), [
        {name: 'row1_1', position: [0, 0.45, 0], yaw: 0, approach: [0, 0, -0.5], audience: true},
        {name: 'row1_2', position: [1, 0.45, 0], yaw: 0, approach: [1, 0, -0.5], audience: false},
        {name: 'stool', position: [2, 0.45, 0], yaw: 0, approach: [2, 0, -0.5]}]);
    assert.deepEqual([1, 2, 3].map((n) => seats.seatOf(n).audience), [true, false, false]);
});

test('standing up after See yourself sat the own avatar, the Dance menu gets the standing moves, not the chair\'s wave', async() => {
    const made = [];
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    const model = {createAvatar: () => {
        const avatar = recorder();
        let sat = false;
        avatar.sit = () => {
            sat = true;
        };
        avatar.moves = () => (sat ? ['wave'] : ['wave', 'hattip', 'dab']);
        made.push(avatar);
        return avatar;
    }};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null,
        scene: {add: noop}, seatOf: () => ({position: [0, 0.45, 0], yaw: 0, floor: 0}), look: () => ({yaw: 0, pitch: 0}),
        obstacles: () => [], isXr: () => false, loadModel: () => Promise.resolve(model), selflook: {}, name: 'Me',
        standing: () => ({position: [0, 0, 1], yaw: 0})});
    view.setSeated(true);
    view.toggleFollow();
    await wait();
    assert.deepEqual(await view.moves(), ['wave'], 'seated');
    view.setSeated(false);
    assert.deepEqual(await view.moves(), ['wave', 'hattip', 'dab'], 'stood up');
    assert.equal(made.length, 2, 'a fresh avatar');
    assert.deepEqual(await view.moves(), ['wave', 'hattip', 'dab']);
    assert.equal(made.length, 2, 'made once');
    view.dispose();
});

test('in a headset one\'s own avatar dances before the visitor, turned to them, and is gone after it', async() => {
    const put = [];
    const avatar = Object.assign(recorder(), {move: () => 1000, stopMove: noop, setPose: (pose) => put.push(pose.h)});
    avatar.group.visible = false;
    const at = {position: [0, 0, -2.2], yaw: Math.PI};
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null, scene: {add: noop},
        seatOf: () => null, look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => true, mirror: () => at,
        standing: () => ({position: [0, 0, 0], yaw: 0}), loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        selflook: {}, name: 'Me'});
    assert.equal(await view.dance('spin'), 1000);
    view.update(16);
    assert.ok(avatar.group.visible && view.dancing());
    assert.equal(view.active(), false, 'the view stays the visitor\'s own');
    const last = put[put.length - 1];
    assert.deepEqual(last.slice(0, 3), [0, 1.6, -2.2]);
    assert.ok(Math.abs(Math.abs(last[4]) - 1) < 1e-6, 'turned round');
    view.stopDance();
    assert.equal(avatar.group.visible, false);
});
