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
 * Tests of who holds a seat, and which place of a two-place seat a click takes (owner, 2026-11-29: "Avatars shouldn't
 * be able to sit on other avatars"): a seat a live peer or one of the room's characters sits on is taken (seats.js
 * takenSeats, occupantOf); one person a seat among the characters, and a character meant for a seat a visitor holds when
 * the room loads stands beside it (characters.js setRoom, seats(), besideSeat); a click on a seat of two places takes
 * the place nearest it (placeOn).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/seatoccupancy.test.mjs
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
const element = () => ({className: '', classList: {add: noop, remove: noop, toggle: noop}, setAttribute: noop,
    append: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, style: {}, dataset: {},
    querySelector: () => null, replaceChildren: noop, textContent: '', focus: noop, contains: () => false});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = document.createElement || element;

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {takenSeats, occupantOf, placeOn} = await import('../../runtime/builtin/amd/src/seats.js');
const {createCharacters, besideSeat, placeOf} = await import('../../runtime/builtin/amd/src/characters.js');

const SEATS = ['window_seat_1', 'window_seat_2', 'chairs_5'];
const numberOf = (name) => SEATS.indexOf(name) + 1;

test('a seat is taken when a character sits on it, when a peer does, and when both do', () => {
    assert.deepEqual([...takenSeats([], new Map([['window_seat_1', 'Teenager']]), numberOf)], [1]);
    assert.deepEqual([...takenSeats([3], new Map(), numberOf)], [3]);
    assert.deepEqual([...takenSeats([3], new Map([['window_seat_1', 'Teenager']]), numberOf)].sort(), [1, 3]);
    assert.equal(takenSeats([], new Map([['gone_seat', 'Someone']]), numberOf).size, 0, 'a seat the room lacks');
    assert.equal(takenSeats([2], new Map([['window_seat_2', 'Teenager']]), numberOf).size, 1, 'both on one seat');
    // The refusal names the character; a peer's seat is refused without a name.
    assert.equal(occupantOf(1, new Map([['window_seat_1', 'Teenager']]), numberOf), 'Teenager');
    assert.equal(occupantOf(3, new Map([['window_seat_1', 'Teenager']]), numberOf), '');
    // The window seat is two places: the one next to the teenager is free.
    assert.equal(takenSeats([], new Map([['window_seat_1', 'Teenager']]), numberOf).has(2), false);
});

const environment = {seats: [
    {name: 'window_seat_1', position: [2.95, 3.3, -4.2], yaw: 0, approach: [2.95, 2.8, -3.6]},
    {name: 'window_seat_2', position: [3.55, 3.3, -4.2], yaw: 0, approach: [3.55, 2.8, -3.6]},
]};
const person = (id, seat) => ({id: id, name: id, place: {spot: 'seat:' + seat, position: [0, 0, 0]},
    routine: {kind: 'sit'}, dialogue: {start: 'a', lines: {a: {text: 'Hello.'}}}});
const characters = (held) => {
    const c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element(), stage: element(),
        position: () => [0, 0, 0], announce: noop, record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => new Promise(noop), findPath: () => null, drives: () => true, publish: noop, people: () => [],
        seatHeld: (name) => held.includes(name)});
    return c;
};

test('one person a seat: a second character meant for a taken seat stands beside it', () => {
    const c = characters([]);
    c.setRoom(new THREE.Group(), {environment: environment, characters: [person('Teenager', 'window_seat_1'),
        person('Cousin', 'window_seat_1'), person('Aunt', 'window_seat_2')]});
    assert.deepEqual([...c.seats()], [['window_seat_1', 'Teenager'], ['window_seat_2', 'Aunt']]);
    const cousin = c.state().find((q) => q.id === 'Cousin');
    assert.deepEqual(cousin.at, environment.seats[0].approach, 'standing at the seat\'s approach');
});

test('a character meant for a seat a visitor holds when the room loads stands beside it, and holds no seat', () => {
    const c = characters(['window_seat_1']);
    c.setRoom(new THREE.Group(), {environment: environment, characters: [person('Teenager', 'window_seat_1')]});
    assert.equal(c.seats().size, 0);
    const place = besideSeat(placeOf(person('Teenager', 'window_seat_1'), environment));
    assert.deepEqual([place.seated, place.position, place.floor], [false, [2.95, 2.8, -3.6], 2.8]);
});

test('a seat of two places (the window seat, a sofa): a click takes the place nearest it', () => {
    const seats = [{name: 'stools_1', position: [-3, 0.65, -1.25]},
        {name: 'window_seat_1', position: [2.95, 3.3, -4.2]}, {name: 'window_seat_2', position: [3.55, 3.3, -4.2]}];
    assert.equal(placeOn(seats, [1, 2], [3.5, 3.35, -4.1]), 2, 'the right half');
    assert.equal(placeOn(seats, [1, 2], [2.9, 3.35, -4.3]), 1, 'the left half');
    assert.equal(placeOn(seats, [], [0, 0, 0]), -1);
});
