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
 * Sitting down from the front of a chair (owner, 2026-12-15: "When a person is sitting on a chair, they should sit down
 * from the front of the chair, not from the back." ... "if there's something blocking the front of the chair, then they
 * can come in from the side" ... "this is visible in the click in the room, because you can see the traced out line of
 * the path"). In the SIST courtyard 36 of 48 seats declare their standing point 0.63 m behind the seat; a click walked
 * there (the dotted line round the back) and rode into the seat over the backrest. Every way into a seat (the walk's
 * goal, the ride from near by, a flier's ride) and out of it ends in front of the seat or beside it, never behind, and
 * no straight stretch of it passes through the chair or its table.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/seatfront.test.mjs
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
const element = () => ({className: '', classList: {add: noop, remove: noop, toggle: noop, contains: () => false},
    setAttribute: noop, append: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, style: {},
    dataset: {}, querySelector: () => null, querySelectorAll: () => [], replaceChildren: noop, textContent: '', focus: noop,
    contains: () => false, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})});
document.createElement = document.createElement || element;

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createSeats} = await import('../../runtime/builtin/amd/src/seats.js');

const DEG = Math.PI / 180;

/**
 * A chair in a room's own frame: a seat (top 0.45 m) of 0.45 × 0.45 m with a backrest behind it, turned to face yaw
 * (degrees, as a seat's: 0 faces +z); a table in front of it if asked. The boxes are in plan, in the chair's frame.
 *
 * @param {number[]} at The seat's point [x, z].
 * @param {number} yaw Degrees.
 * @param {Object} options {table: distance (m) from the seat's point to the table's near edge, or 0 for none}
 * @returns {Object} {group, boxes: {seat, back, table}: [minAhead, maxAhead, minSide, maxSide]}
 */
const chair = (at, yaw, options = {}) => {
    const group = new THREE.Group();
    group.position.set(at[0], 0, at[1]);
    group.rotation.y = yaw * DEG;
    const box = (w, h, d, x, y, z) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
        m.position.set(x, y, z);
        group.add(m);
    };
    const boxes = {seat: [-0.225, 0.225, -0.225, 0.225], back: [-0.3, -0.225, -0.225, 0.225]};
    box(0.45, 0.05, 0.45, 0, 0.425, 0);
    box(0.45, 0.5, 0.06, 0, 0.7, -0.255);
    // Legs, so a floor ray under the seat meets the chair.
    box(0.45, 0.4, 0.45, 0, 0.2, 0);
    box(0.45, 0.9, 0.06, 0, 0.45, -0.255);
    if (options.table) {
        const near = options.table;
        box(1.2, 0.04, 0.8, 0, 0.74, near + 0.4);
        box(1.2, 0.7, 0.8, 0, 0.35, near + 0.4);
        boxes.table = [near, near + 0.8, -0.6, 0.6];
    }
    return {group, boxes};
};

/**
 * The visitor taking a seat from a place: what the seats asked of the controls.
 *
 * @param {Object} seat The seat as a room declares it.
 * @param {Object} built chair()'s.
 * @param {number[]} from Where the visitor is [x, y, z].
 * @param {string} movement 'walk' or 'fly'.
 * @param {number} clearance How far (m) the walk mesh keeps from furniture.
 * @param {boolean} way Whether the walk finds a way to its goal (walkToGoal()'s answer).
 * @returns {Object} {did: [['walk', goal] | ['sit', point, via] | ['stand', point]], seats}
 */
const take = (seat, built, from, movement = 'walk', clearance = 0, way = true) => {
    const did = [];
    const root = new THREE.Group();
    root.add(built.group);
    // The walk mesh: the floor, with no floor where furniture stands.
    const inside = (x, z) => Object.values(built.boxes).some((b) => {
        const [ahead, side] = local(seat, [x, 0, z]);
        return ahead > b[0] - clearance && ahead < b[1] + clearance && side > b[2] - clearance && side < b[3] + clearance;
    });
    const controls = {getPosition: () => from, getMovement: () => movement, isWalking: () => false,
        sit: (point, yaw, onLeave, via) => did.push(['sit', point, via]) && true,
        walkToGoal: (goal) => did.push(['walk', goal]) && way,
        standUp: (point) => did.push(['stand', point]) && true};
    const seats = createSeats(THREE, {controls: controls, camera: new THREE.PerspectiveCamera(), eye: 1.6,
        isXr: () => false, jump: noop, announce: null, people: () => [], taken: () => new Set(),
        walk: () => ({heightAt: (x, z) => (inside(x, z) ? null : 0)})});
    seats.setRoom(root, {seats: [seat]});
    seats.sitOn(1);
    return {did, seats};
};

/**
 * A room point in a seat's frame: [ahead (along its facing), side].
 *
 * @param {Object} seat {position, yaw}.
 * @param {number[]} p [x, y, z].
 * @returns {number[]}
 */
const local = (seat, p) => {
    const yaw = seat.yaw * DEG;
    const dx = p[0] - seat.position[0];
    const dz = p[2] - seat.position[2];
    return [dx * Math.sin(yaw) + dz * Math.cos(yaw), dx * Math.cos(yaw) - dz * Math.sin(yaw)];
};

/**
 * Whether a straight stretch between two room points passes through a box (in the seat's frame, in plan).
 *
 * @param {Object} seat {position, yaw}.
 * @param {number[]} a [x, y, z].
 * @param {number[]} b [x, y, z].
 * @param {number[]} box [minAhead, maxAhead, minSide, maxSide].
 * @returns {boolean}
 */
const crosses = (seat, a, b, box) => {
    const p = local(seat, a);
    const q = local(seat, b);
    for (let k = 0; k <= 200; k++) {
        const t = k / 200;
        const ahead = p[0] + (q[0] - p[0]) * t;
        const side = p[1] + (q[1] - p[1]) * t;
        if (ahead > box[0] + 1e-6 && ahead < box[1] - 1e-6 && side > box[2] + 1e-6 && side < box[3] - 1e-6) {
            return true;
        }
    }
    return false;
};

// A SIST courtyard seat as round 12 declares it (benches_1): yaw 90 (faces +x), its standing point 0.63 m behind it.
const SIST = {name: 'benches_1', position: [-3.45, 0.45, 14.196], yaw: 90, approach: [-4.078, 0.03, 14.028]};

/**
 * The checks on whatever the seats asked for: a walk's goal in front of the seat (or beside it), not behind; a ride's
 * stretches (from, via, the seat) through neither the backrest nor a table, and only the last into the seat.
 *
 * @param {string} what The case.
 * @param {Object} seat The seat.
 * @param {Object} built chair()'s.
 * @param {number[]} from Where the visitor was.
 * @param {Array} did take()'s.
 */
const checkWay = (what, seat, built, from, did) => {
    assert.equal(did.length, 1, `${what}: one walk or one sitting, not ${JSON.stringify(did)}`);
    const [kind, point, via] = did[0];
    if (kind === 'walk') {
        const [ahead, side] = local(seat, point);
        assert.ok(ahead >= 0.2 || (Math.abs(side) >= 0.45 && ahead > -0.1), `${what}: the walk goes to ${ahead.toFixed(2)} m `
            + `ahead of the seat, ${side.toFixed(2)} m to the side: behind it`);
        Object.entries(built.boxes).forEach(([name, b]) => assert.ok(!(ahead > b[0] && ahead < b[1] && side > b[2]
            && side < b[3]), `${what}: the walk's goal is inside the ${name}`));
        return;
    }
    const path = [from, ...(Array.isArray(via) && via.length && Array.isArray(via[0]) ? via : (via ? [via] : [])), point];
    for (let i = 1; i < path.length; i++) {
        Object.keys(built.boxes).filter((n) => n !== 'seat').forEach((n) => assert.ok(!crosses(seat, path[i - 1], path[i],
            built.boxes[n]), `${what}: the ride from ${local(seat, path[i - 1]).map((v) => v.toFixed(2))} to `
            + `${local(seat, path[i]).map((v) => v.toFixed(2))} (ahead, side) goes through the ${n}`));
        if (i < path.length - 1) {
            assert.ok(!crosses(seat, path[i - 1], path[i], built.boxes.seat), `${what}: the ride goes over the seat before `
                + 'sitting on it');
        }
    }
};

/**
 * A room point at a place in a seat's frame.
 *
 * @param {Object} seat {position, yaw}.
 * @param {number} ahead m along the facing.
 * @param {number} side m to the side.
 * @param {number} y Height.
 * @returns {number[]} [x, y, z]
 */
const at = (seat, ahead, side, y = 0.03) => {
    const yaw = seat.yaw * DEG;
    return [seat.position[0] + ahead * Math.sin(yaw) + side * Math.cos(yaw), y,
        seat.position[2] + ahead * Math.cos(yaw) - side * Math.sin(yaw)];
};

test('a SIST courtyard seat clicked from behind: the way in ends in front of it, never over the backrest', () => {
    const built = chair([SIST.position[0], SIST.position[2]], SIST.yaw);
    [['from 1 m behind', at(SIST, -1, 0)], ['from 3 m behind', at(SIST, -3, 0.4)], ['from behind and beside',
        at(SIST, -0.8, 0.9)], ['from in front', at(SIST, 1.0, 0.2)]].forEach(([what, from]) => {
        checkWay(what, SIST, built, from, take(SIST, built, from).did);
    });
});

test('a flier coming from behind rides round the chair into the seat, not through the backrest', () => {
    const built = chair([SIST.position[0], SIST.position[2]], SIST.yaw);
    const from = at(SIST, -1.5, 0.2, 1.2);
    checkWay('a flier from behind', SIST, built, from, take(SIST, built, from, 'fly').did);
});

test('a chair at a table: the way in comes from the side, never through the table or the chair', () => {
    const seat = {name: 'rods_1', position: [0, 0.45, 0], yaw: 0, approach: [0, 0, -0.6]};
    const built = chair([0, 0], 0, {table: 0.3});
    [['from behind', at(seat, -1.2, 0)], ['from across the table', at(seat, 2.0, 0)], ['beside', at(seat, 0, 1.2)]]
        .forEach(([what, from]) => checkWay(what, seat, built, from, take(seat, built, from).did));
});

test('standing up: back to the spot in front of the seat, not behind it', () => {
    const built = chair([SIST.position[0], SIST.position[2]], SIST.yaw);
    const {did, seats} = take(SIST, built, at(SIST, 0.6, 0));
    assert.equal(did[0][0], 'sit');
    seats.standUp();
    const stand = did.find((d) => d[0] === 'stand');
    assert.ok(stand, 'stood up');
    assert.ok(local(SIST, stand[1])[0] >= 0.2, `stood up ${local(SIST, stand[1])[0].toFixed(2)} m ahead of the seat`);
});

/**
 * The rods table: the middle of seven chairs 0.85 m apart along x, facing +z, the table's near edge 0.3 m in front.
 *
 * @returns {Object} {seat, built}
 */
const rodsRow = () => {
    const seat = {name: 'rods_4', position: [0, 0.45, 0], yaw: 0, approach: [0, 0, -0.63]};
    const built = chair([0, 0], 0, {table: 0.3});
    built.boxes.table = [0.3, 1.1, -3.2, 3.2];
    [-3, -2, -1, 1, 2, 3].forEach((k) => {
        const other = chair([k * 0.85, 0], 0);
        built.group.add(other.group);
        other.group.position.set(k * 0.85, 0, 0);
        built.boxes[`chair ${k}`] = [-0.3, 0.225, k * 0.85 - 0.225, k * 0.85 + 0.225];
    });
    built.group.children.filter((c) => c.geometry && c.geometry.parameters.width === 1.2).forEach((c) => {
        c.scale.x = 6.4 / 1.2;
    });
    return {seat, built};
};

test('the rods table: seven chairs 0.85 m apart at a table, no free front: in by the gap beside the chair, or round the '
    + 'backrest\'s end, never through a chair or the table', () => {
    const {seat, built} = rodsRow();
    [['from behind', at(seat, -1.2, 0)], ['from behind and beside', at(seat, -1.0, 1.5)], ['from across the table',
        at(seat, 2.0, 0)], ['from the end of the row', at(seat, 0.2, 4.0)]]
        .forEach(([what, from]) => {
            const {did} = take(seat, built, from);
            checkWay(`rods table, ${what}`, seat, built, from, did);
            if (did[0][0] === 'walk') {
                const goal = local(seat, did[0][1]);
                assert.ok(goal[0] < 0.3, `rods table, ${what}: the walk's goal is ${goal[0].toFixed(2)} m ahead: under the table`);
            }
        });
    // Arrived at the walk's goal, the ride in: none of it through a chair, the backrest or the table.
    const goal = take(seat, built, at(seat, -1.2, 0)).did[0][1];
    const {did} = take(seat, built, goal);
    assert.equal(did[0][0], 'sit', `at the goal ${local(seat, goal).map((v) => v.toFixed(2))} the visitor sits`);
    checkWay('rods table, the ride in from the goal', seat, built, goal, did);
});

test('the rods table with no free floor beside the chair (a walk mesh 0.25 m clear of furniture): from the room\'s '
    + 'point behind, the ride goes round the backrest\'s end, not over it, and not through the next chair', () => {
    const {seat, built} = rodsRow();
    const behind = [seat.approach[0], 0, seat.approach[2]];
    const {did} = take(seat, built, at(seat, -2, 0.1), 'walk', 0.25);
    assert.equal(did[0][0], 'walk');
    const goal = local(seat, did[0][1]);
    assert.ok(Math.hypot(goal[0] - local(seat, behind)[0], goal[1] - local(seat, behind)[1]) < 0.05,
        `nothing free in front or beside: the walk goes to the room's point behind, not ${goal.map((v) => v.toFixed(2))}`);
    const there = take(seat, built, did[0][1], 'walk', 0.25).did;
    assert.equal(there[0][0], 'sit', 'there, the visitor sits');
    checkWay('rods table, round the backrest', seat, built, did[0][1], there);
});

test('a lecture-hall seat in a tight raked row (rows 0.9 m apart, seats 0.55 m apart) clicked from the row behind, where '
    + 'the walk finds no way down: the visitor still ends seated (the old ride in), never left standing', () => {
    // Seat 4 of seven in a row facing +z, the row behind 0.9 m back and 0.33 m up; the row in front 0.9 m ahead.
    const seat = {name: 'seats_4', position: [0, 0.8, 0], yaw: 0, approach: [0.4, 0.33, 0.3]};
    const built = chair([0, 0], 0);
    [-3, -2, -1, 1, 2, 3].forEach((k) => {
        built.boxes[`seat ${k}`] = [-0.3, 0.225, k * 0.55 - 0.225, k * 0.55 + 0.225];
    });
    [-0.9, 0.9].forEach((row) => {
        built.boxes[`row ${row}`] = [row - 0.3, row + 0.225, -2, 2];
    });
    const {did} = take(seat, built, [0, 0.66, -0.6], 'walk', 0, false);
    assert.deepEqual(did.map((d) => d[0]), ['walk', 'sit'], 'no way on foot: it rides in, as before the change');
});
