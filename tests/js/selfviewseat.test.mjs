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
 * floor kept from an earlier, higher place (a seat or a dance upstairs) planted the feet above the hips (owner,
 * 2026-11-29: "My feet end up in my face").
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
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null, button: null,
        scene: {add: noop}, seatOf: () => seat, look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me'});
    view.setSeated(true);
    view.toggle();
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
    assert.deepEqual(seats.seatOf(1), {position: [-3, 0.47, 1.2], yaw: 90, floor: 0});
    assert.equal(seats.seatOf(2).floor, 2.8);
    assert.equal(seats.seatOf(3), null);
});

test('See yourself tells the own avatar it flies only while it stands aloft (a dance in the air), once per change', async() => {
    const told = [];
    let flying = true;
    const avatar = Object.assign(recorder(), {setFlying: (on) => told.push(on), move: () => 60000, stopMove: noop});
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    let seat = {position: [0, 0.47, 0], yaw: 0, floor: 0};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null, button: null,
        scene: {add: noop}, seatOf: () => seat, look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me',
        standing: () => ({position: [0, 5, 0], yaw: 0}), flying: () => flying});
    // Seated: never flying, whatever the movement mode.
    view.setSeated(true);
    view.toggle();
    await wait();
    view.update(1);
    view.update(2);
    assert.deepEqual(told, [false]);
    // Standing, dancing in the air while flying: told once; landing: told once more.
    view.toggle();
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
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null, button: null,
        scene: {add: noop}, seatOf: () => ({position: [0, 0.47, 0], yaw: 0, floor: 0}), look: () => ({yaw: 0, pitch: 0}),
        obstacles: () => [], isXr: () => false, loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        selflook: {}, name: 'Me', held: () => held});
    view.setSeated(true);
    view.toggle();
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

test('See yourself sits the own avatar at its table, gives it idle life and lets the layer watch it', async() => {
    const watched = [];
    const idle = [];
    const avatar = Object.assign(recorder(), {setIdle: (on) => idle.push(on)});
    const element = {addEventListener: noop, removeEventListener: noop, classList: {toggle: noop}, setAttribute: noop};
    const layer = {watchSelf: (a) => watched.push(a)};
    const view = createSelfView(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element, stage: null, button: null,
        scene: {add: noop}, seatOf: () => ({position: [0, 0.45, 0], yaw: 0, floor: 0, table: {top: 0.75, near: 0.35}}),
        look: () => ({yaw: 0, pitch: 0}), obstacles: () => [], isXr: () => false,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), selflook: {}, name: 'Me', avatars: () => layer});
    view.setSeated(true);
    view.toggle();
    await wait();
    assert.deepEqual(avatar.calls.find((c) => c[0] === 'sit')[1].table, {top: 0.75, near: 0.35});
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
