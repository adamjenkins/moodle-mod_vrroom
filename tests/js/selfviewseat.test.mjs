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
