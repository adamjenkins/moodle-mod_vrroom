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
 * Tests of closed arrivals (MAVR Overseer, 2026-12-15): a seat, a pole or a teleport pad that would set the visitor down
 * inside a zone a house rule keeps them out of now is refused with the rule's own message, with no strike and no move.
 * Before, the room's own move was excused (3e92b01), so a student could sit their way into the airport's closed halls.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/closedarrivals.test.mjs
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
const {createSlides} = await import('../../runtime/builtin/amd/src/slides.js');
const {rulesOf, createHouseRules} = await import('../../runtime/builtin/amd/src/houserules.js');

// The closed hall: x and z within 2 m of the origin.
const inHall = (p) => Math.abs(p[0]) < 2 && Math.abs(p[2]) < 2;

const SEATS = [
    {name: 'gate_seat_1', position: [0.5, 0.47, 0], yaw: 0, approach: [0.5, 0, 0.6]},
    {name: 'bench_1', position: [5, 0.47, 0], yaw: 0, approach: [5, 0, 0.6]},
];

/**
 * Seats in a room with the closed hall, the visitor standing at a place.
 *
 * @param {number[]} at Where the visitor stands.
 * @param {boolean} xr In a headset.
 * @returns {Object} {seats, did: [[what, ...]], asked: [position]}
 */
const seatsAt = (at, xr = false) => {
    const did = [];
    const asked = [];
    const controls = {getPosition: () => at, getMovement: () => 'walk', isWalking: () => false,
        sit: (point) => did.push(['sit', point]) && true, walkToGoal: (goal) => did.push(['walk', goal]) && true};
    const seats = createSeats(THREE, {controls: controls, camera: new THREE.PerspectiveCamera(), eye: 1.6,
        isXr: () => xr, jump: (position) => did.push(['jump', position]), announce: null, walk: () => null,
        people: () => [], taken: () => new Set(),
        closed: (position) => {
            asked.push(position);
            return inHall(position);
        }});
    seats.setRoom(new THREE.Group(), {seats: SEATS});
    return {seats, did, asked};
};

test('a seat whose standing point is in a closed zone is not taken: no sitting, no walk, no headset jump', () => {
    // Beside it, far from it and in a headset: the three ways a seat is taken (seats.js use()).
    for (const [at, xr] of [[[0.5, 0, 0.7], false], [[0.5, 0, 8], false], [[0.5, 0, 8], true]]) {
        const {seats, did, asked} = seatsAt(at, xr);
        seats.sitOn(1);
        assert.deepEqual(did, [], `from ${at}${xr ? ' in a headset' : ''}: nothing happens`);
        assert.deepEqual(asked, [SEATS[0].approach], 'the standing point is what is asked about');
        assert.equal(seats.current(), 0);
    }
});

test('a seat outside every closed zone is taken as before', () => {
    const near = seatsAt([5, 0, 0.7]);
    near.seats.sitOn(2);
    assert.equal(near.did[0][0], 'sit');
    assert.equal(near.seats.current(), 2);
    const xr = seatsAt([0, 0, 8], true);
    xr.seats.sitOn(2);
    // A headset jumps onto the seat itself, at its floor's height (seats.js sitInHeadset(), main d646f98).
    assert.deepEqual(xr.did, [['jump', [5, 0, 0]]]);
    assert.equal(xr.seats.current(), 2);
});

test('a pole whose foot is in a closed zone does not carry the visitor down', () => {
    const SLIDE = {name: 'fire_pole', trigger: 'fire-pole', axis: [0.5, 0], top: [0.5, 3.6, 0.2], bottom: [0.5, 0, 0.2]};
    for (const closed of [true, false]) {
        const jumps = [];
        const root = new THREE.Group();
        const pole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.6, 0.1));
        pole.name = 'fire-pole';
        root.add(pole);
        const slides = createSlides(THREE, {
            controls: {getPosition: () => [0.5, 3.6, 0.4], isRiding: () => false, getMovement: () => 'walk'},
            camera: new THREE.PerspectiveCamera(), canvas: {style: {}, addEventListener: noop, removeEventListener: noop}, scene3: new THREE.Scene(), isXr: () => true,
            jump: (position) => jumps.push(position), isPaused: () => false, announce: null,
            closed: (position) => closed && inHall(position),
        });
        slides.setRoom(root, {slides: [SLIDE]});
        assert.equal(slides.select(pole), true, 'the click is the pole\'s');
        assert.deepEqual(jumps, closed ? [] : [SLIDE.bottom], closed ? 'closed: no ride down' : 'open: down as before');
    }
});

test('the house rules refuse a place inside a zone closed now, with the rule\'s own words and no strike', () => {
    const RULE = {id: 'hr-security', name: 'Security', zone: 'airside', until: [{ending: 'officer-ok'}],
        enforcers: [], roles: [], strikes: 3, warnings: ['Through security first, please.', 'Last warning.'],
        reset: {show: 'fade', landing: '', line: ''}};
    const events = [];
    const said = [];
    let feet = [8, 0, 0];
    const rules = createHouseRules({
        rules: () => rulesOf({houserules: [RULE]}),
        events: () => events,
        completed: () => new Set(),
        zone: () => ({id: 'airside', center: [0, 1, 0], size: [4, 2, 4]}),
        inside: (zone, p) => inHall(p),
        feet: () => feet,
        record: (verb, id) => events.push({verb: verb, type: 'rule', id: id}),
        placeOf: () => null,
        warn: (rule, text) => said.push([rule.id, text]),
        back: noop,
        reset: noop,
        now: () => 0,
        busy: () => false,
    });
    assert.equal(rules.closes([0.5, 0, 0.6]), true, 'closed, for whoever carries them');
    assert.deepEqual(said, [], 'without a word');
    assert.equal(rules.refuses([0.5, 0, 0.6]), true, 'a seat in the closed hall');
    assert.deepEqual(said, [['hr-security', 'Through security first, please.']]);
    assert.deepEqual(events, [], 'no strike');
    assert.equal(rules.refuses([5, 0, 0.6]), false, 'outside the hall');
    // Already inside the hall (the room put them there): a seat in the same hall is no way in, so it is allowed.
    feet = [1, 0, 1];
    assert.equal(rules.refuses([0.5, 0, 0.6]), false, 'already inside');
    // Cleared (someone in an enforcer's role let them through: the rule's interacted event): the hall is open.
    feet = [8, 0, 0];
    events.push({verb: 'interacted', type: 'rule', id: 'hr-security'});
    said.length = 0;
    assert.equal(rules.refuses([0.5, 0, 0.6]), false, 'cleared');
    assert.deepEqual(said, []);
});

test('a warning said by an enforcer out of earshot is left to the page\'s notice, so it is seen at all', async() => {
    // The gate seat refused at the airport (2026-12-15, landing walk): the student clicked it from the hall, 4.8 m from the
    // officer; the officer's bubble opened and closed at the next frame (characters.js AWAY), and nothing was seen.
    const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
    let feet = [2.5, 0, 9.5];
    const model = {createAvatar: () => ({group: new THREE.Group(), update: () => undefined})};
    const c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element(), stage: element(),
        position: () => feet, announce: () => undefined, record: () => undefined, isXr: () => false,
        onPosts: () => undefined, loadModel: () => Promise.resolve(model), findPath: () => null, drives: () => true,
        publish: () => undefined, people: () => []});
    c.setRoom(new THREE.Group(), {environment: {}, characters: [{id: 'c-officer', name: 'Security officer',
        place: {position: [2.6, 0, 4.7]}, dialogue: {start: 'a', lines: {a: {text: 'Hello.'}}}}]});
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(c.warn('c-officer', 'Stop! You can\'t go through there.'), false, 'out of earshot: the notice says it');
    feet = [2.6, 0, 6.2];
    assert.equal(c.warn('c-officer', 'Stop! You can\'t go through there.'), true, 'near: the officer says it');
});
