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
 * Tests of rods stage 3, "Seeing" (REVIEW-rods-readiness-2026-12-15): the pointer's point on the wire (codec pt) and
 * its marks (live/pointmarks.js, pointer.js), who holds what in the list view (holdLines()), which rooms keep a phone
 * sharp (render hasCalmThings()), and sitting in a headset (seats.js).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/rodsseeing.test.mjs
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
// Names are made plain text (util.js plainText()) by the browser's parser: tags dropped.
globalThis.DOMParser = globalThis.DOMParser || class {
    parseFromString(html) {
        return {body: {textContent: html.replace(/<[^>]*>/g, '')}};
    }
};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {encode, decode} = await import('../../runtime/builtin/amd/src/live/codec.js');
const {createPointerMark, rayStart, POINTER} = await import('../../runtime/builtin/amd/src/live/pointmarks.js');
const {pointChanged} = await import('../../runtime/builtin/amd/src/live/avatars-lazy.js');
const {createPointer} = await import('../../runtime/builtin/amd/src/pointer.js');
const {holdLines} = await import('../../runtime/builtin/amd/src/listview.js');
const {hasCalmThings} = await import('../../runtime/builtin/amd/src/render.js');
const {createSeats} = await import('../../runtime/builtin/amd/src/seats.js');

const HEAD = [0, 1.2, 0, 0, 0, 0, 1];

/**
 * A pose message through the wire and back.
 *
 * @param {Object} extra Keys added to a plain pose.
 * @returns {Object|null}
 */
const roundTrip = (extra) => decode('pose', encode('pose', {t: 'p', q: 1, ts: 1000, sc: 's1', m: '3d', h: HEAD,
    l: null, r: null, ...extra}));

test('the pointer\'s point travels with a screen person\'s pose, rounded to the millimetre', () => {
    assert.deepEqual(roundTrip({pt: [0.12345, 0.7249, -0.3]}).pt, [0.123, 0.725, -0.3]);
    assert.equal('pt' in roundTrip({}), false, 'no point when not pointing');
});

test('a bad point, or one from a headset, is left out and the pose still counts', () => {
    for (const pt of [[1, 2], [1, 2, 'x'], [1, 2, 2000], 'here', null]) {
        const pose = roundTrip({pt});
        assert.ok(pose, `the pose counts with pt ${JSON.stringify(pt)}`);
        assert.equal('pt' in pose, false, `pt ${JSON.stringify(pt)} left out`);
    }
    const vr = decode('pose', encode('pose', {t: 'p', q: 1, ts: 1000, sc: 's1', m: 'vr', h: HEAD,
        l: [0.2, 1, -0.3, 0, 0, 0, 1], r: null, pt: [0, 0.7, 0]}));
    assert.ok(vr);
    assert.equal('pt' in vr, false, 'a headset shows its hand\'s ray instead');
});

test('a point is sent again when pointing starts or stops, or it moves more than 5 mm', () => {
    assert.equal(pointChanged(null, null), false);
    assert.equal(pointChanged([0, 0.7, 0], null), true);
    assert.equal(pointChanged(null, [0, 0.7, 0]), true);
    assert.equal(pointChanged([0, 0.7, 0], [0.003, 0.7, 0]), false);
    assert.equal(pointChanged([0, 0.7, 0], [0.006, 0.7, 0]), true);
});

test('the others see a ray from beside the person to the point, and a dot there', () => {
    const start = rayStart([1, 1.2, 0, 0, 0, 0, 1]);
    assert.ok(Math.abs(start[1] - (1.2 - POINTER.below)) < 1e-9, 'below the head');
    assert.ok(Math.abs(Math.hypot(start[0] - 1, start[2]) - POINTER.right) < 1e-9, 'to one side');
    const mark = createPointerMark(THREE);
    assert.equal(mark.object.visible, false, 'hidden until shown');
    mark.show(start, [1, 0.72, -0.6]);
    assert.equal(mark.object.visible, true);
    const [ray, dot] = mark.object.children;
    assert.deepEqual(dot.position.toArray(), [1, 0.72, -0.6]);
    assert.ok(ray.visible);
    // The ray's far end (its local y = 1) lands on the dot.
    ray.updateMatrix();
    const end = new THREE.Vector3(0, 1, 0).applyMatrix4(ray.matrix);
    assert.ok(end.distanceTo(dot.position) < 1e-6, `the ray ends at the dot (${end.toArray()})`);
    // Not hit by clicks or rays.
    const hits = [];
    mark.object.traverse((o) => o.raycast(new THREE.Raycaster(), hits));
    assert.equal(hits.length, 0);
    mark.dispose();
});

test('P turns the pointer on and off in a live room on a screen, said aloud; it follows the middle of the view', () => {
    const said = [];
    const root = new THREE.Group();
    let live = true;
    let xr = false;
    const pointer = createPointer(THREE, {button: null, root: () => root, surfaceAt: () => [0.1, 0.72, -0.4],
        isLive: () => live, isXr: () => xr, announce: (text) => said.push(text), strings: {on: 'on', off: 'off'}});
    const key = (extra = {}) => pointer.key({code: 'KeyP', repeat: false, preventDefault: noop, ...extra});
    assert.equal(pointer.point(), null, 'off by default');
    assert.equal(key(), true);
    pointer.update();
    assert.deepEqual(pointer.point(), [0.1, 0.72, -0.4]);
    assert.ok(root.children.some((o) => o.visible), 'one\'s own dot is shown');
    assert.equal(key({repeat: true}), true, 'a key held down is taken');
    assert.equal(pointer.active(), true, 'but counts once');
    key();
    assert.equal(pointer.point(), null);
    assert.deepEqual(said, ['on', 'off']);
    // Not in a headset, nor alone.
    xr = true;
    assert.equal(key(), false);
    xr = false;
    live = false;
    assert.equal(key(), false);
    live = true;
    key();
    xr = true;
    pointer.update();
    assert.equal(pointer.active(), false, 'entering a headset turns it off');
    pointer.dispose();
});

test('the list view names who holds which thing, a rod of a set by its set\'s name', () => {
    const scenes = [{id: 's1', interactables: [{id: 'rods', name: 'Red rods'}], props: [{id: 'bowl', name: '<b>Bowl</b>'}]}];
    const names = {p1: 'Aroha', p2: 'Tama'};
    const lines = holdLines([['rods#3', 'p1'], ['bowl', 'p2'], ['jar', 'p1'], ['rods#4', 'gone']], scenes,
        (id) => names[id] || '');
    assert.deepEqual(lines, [{key: 'rods#3', name: 'Aroha', thing: 'Red rods'}, {key: 'bowl', name: 'Tama', thing: 'Bowl'},
        {key: 'jar', name: 'Aroha', thing: 'jar'}]);
    assert.deepEqual(holdLines(null, scenes, () => 'x'), []);
});

test('a room keeps a phone sharp when it has calm things that move', () => {
    assert.equal(hasCalmThings({interactables: [{id: 'rods', physics: {calm: true}}]}), true);
    assert.equal(hasCalmThings({physics: {calm: true}, props: [{id: 'ball', physics: {}}]}), true);
    assert.equal(hasCalmThings({physics: {calm: true}, props: [{id: 'ball', physics: {calm: false}}]}), false);
    assert.equal(hasCalmThings({interactables: [{id: 'shelf', physics: {calm: true, body: 'fixed'}}]}), false);
    assert.equal(hasCalmThings({interactables: [{id: 'sign'}]}), false);
    assert.equal(hasCalmThings(null), false);
});

/**
 * Seats in a headset: a camera standing in for the head, and a jump that puts it over the point given (as the rig's
 * moveHeadTo() does) unless told to stay.
 *
 * @returns {Object} {seats, camera, jumps, changes, said, xr}
 */
const headset = () => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(2, 1.25, 2);
    const jumps = [];
    const changes = [];
    const said = [];
    const state = {xr: true, stay: false};
    const seats = createSeats(THREE, {controls: {getPosition: () => [0, 0, 0], getMovement: () => 'walk'}, camera, eye: 1.6,
        isXr: () => state.xr, announce: (text) => said.push(text), walk: () => null, people: () => [],
        taken: () => new Set(), onChange: (number) => changes.push(number),
        jump: (position, yaw) => {
            jumps.push([position, yaw]);
            if (!state.stay) {
                camera.position.set(position[0], 1.25, position[2]);
            }
        }});
    seats.setRoom(new THREE.Group(), {seats: [
        {name: 'kaiako_1', position: [0, 0.47, -0.95], yaw: 0, approach: [0.168, 0, -1.578]}]});
    camera.updateMatrixWorld(true);
    return {seats, camera, jumps, changes, said, state};
};

test('in a headset a seat puts the head over it, facing its way, and the others are told the seat', () => {
    const {seats, camera, jumps, changes} = headset();
    seats.sitOn(1);
    assert.deepEqual(jumps, [[[0, 0, -0.95], 180]], 'over the seat, the floor under it, facing the table');
    assert.equal(seats.current(), 1, 'seated: the pose carries s');
    assert.deepEqual(changes, [1]);
    camera.updateMatrixWorld(true);
    seats.update(1 / 60);
    camera.position.x += 0.3;
    camera.updateMatrixWorld(true);
    seats.update(1 / 60);
    assert.equal(seats.current(), 1, 'leaning 30 cm stays seated');
    camera.position.x += 0.4;
    camera.updateMatrixWorld(true);
    seats.update(1 / 60);
    assert.equal(seats.current(), 0, 'stepping away stands up');
    assert.deepEqual(changes, [1, 0]);
});

test('in a headset a seat waits for the head to arrive, and leaving the headset stands up', () => {
    const {seats, state} = headset();
    state.stay = true;
    seats.sitOn(1);
    for (let i = 0; i < 120; i++) {
        seats.update(1 / 60);
    }
    assert.equal(seats.current(), 1, 'still seated during the fade');
    for (let i = 0; i < 100; i++) {
        seats.update(1 / 60);
    }
    assert.equal(seats.current(), 0, 'never arrived: let go after 3 s');

    const other = headset();
    other.seats.sitOn(1);
    other.seats.update(1 / 60);
    other.state.xr = false;
    other.seats.update(1 / 60);
    assert.equal(other.seats.current(), 0);
});

test('a teacher previewing, flying across the room, takes the kaiako seat (sits down, not left standing)', () => {
    const sits = [];
    const changes = [];
    const controls = {getPosition: () => [3, 1.2, 3], getMovement: () => 'fly', walkToGoal: () => false,
        sit: (point, yaw, onLeave, via, pitch) => {
            sits.push({point, yaw, via, pitch});
            return true;
        }};
    const seats = createSeats(THREE, {controls, camera: new THREE.PerspectiveCamera(), eye: 1.6, isXr: () => false,
        announce: () => null, walk: () => null, people: () => [], taken: () => new Set(),
        onChange: (number) => changes.push(number), jump: () => null});
    seats.setRoom(new THREE.Group(), {seats: [
        {name: 'kaiako_1', position: [0, 0.47, -0.95], yaw: 0, pitch: -25, approach: [0.168, 0, -1.578]}]});
    seats.sitOn(1);
    assert.equal(sits.length, 1, 'the seat takes a flier there');
    // By the spot in front of the seat (its declared standing point is behind it: seats.js frontSpot(), owner 2026-12-15
    // "they should sit down from the front of the chair, not from the back"); the flier comes from in front, so no detour.
    assert.equal(sits[0].via.length, 1, 'one point on the way');
    assert.ok(sits[0].via[0][2] > -0.95 + 0.2, `by the spot in front of the seat, not behind it: ${sits[0].via[0]}`);
    assert.equal(sits[0].pitch, -25);
    assert.deepEqual(changes, [1], 'the others are told the seat');
});
