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
 * A click on a seat while sitting on another, or while standing up (MAVR Overseer, 2026-12-15: "the ride-in fallback goes
 * over the seat backs ... fix the route so it walks via the aisle"). Watched live in the raked lecture hall (cm 1152):
 * seated in row 2, a click on a seat in row 1 rode straight there over the backrests (the walk starts from the walker's
 * place on the chair, where there is no floor, so it found no way); a click during the stand-up, or just after it, did
 * nothing at all. Now the seated visitor stands up first and walks from there, and a click during a ride waits for it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/seatswitch.test.mjs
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
const {createSeats} = await import('../../runtime/builtin/amd/src/seats.js');

// Two rows facing -Z (as a lecture hall's): seat 1 in the row behind, seat 2 in the row in front, each with its standing
// point in front of it.
const ROWS = [
    {position: [0, 0.8, 0], approach: [0.4, 0, -0.3], yaw: -180},
    {position: [0, 0.8, -1.3], approach: [0.4, 0, -1.6], yaw: -180},
];

/**
 * The seats with stand-in controls: a ride (sitting down, standing up) is under way until ended by hand; a walk finds a
 * way from any floor point but none from a seat (the walker's place on a chair has no floor under it).
 *
 * @returns {Object} {seats, did: [['walk', goal] | ['sit', point] | ['stand', point]], endRide()}
 */
const room = () => {
    const did = [];
    const state = {at: [0.4, 0, 0.6], riding: false, seated: false};
    const controls = {
        getPosition: () => state.at.slice(),
        getMovement: () => 'walk',
        isWalking: () => false,
        isRiding: () => state.riding,
        isSeated: () => state.seated,
        sit: (point) => {
            did.push(['sit', point]);
            state.at = point.slice();
            state.riding = true;
            state.seated = true;
            return true;
        },
        standUp: (point) => {
            did.push(['stand', point]);
            state.at = point.slice();
            state.riding = true;
            state.seated = false;
            return true;
        },
        walkToGoal: (goal) => {
            did.push(['walk', goal]);
            return !state.seated;
        },
    };
    const seats = createSeats(THREE, {controls: controls, camera: new THREE.PerspectiveCamera(), eye: 1.6,
        isXr: () => false, jump: noop, announce: null, people: () => [], taken: () => new Set(),
        walk: () => ({heightAt: () => 0})});
    seats.setRoom(new THREE.Group(), {seats: ROWS});
    return {seats, did, endRide: () => {
        state.riding = false;
        seats.update(0.016);
    }};
};

test('seated in the row behind, a click on a seat in front stands up first and walks there, never riding over the seats',
    () => {
        const r = room();
        // Sit on seat 1 from its standing point.
        r.seats.sitOn(1);
        r.endRide();
        assert.equal(r.seats.current(), 1);
        r.did.length = 0;
        r.seats.sitOn(2);
        assert.deepEqual(r.did.map((d) => d[0]), ['stand'], `first, stand up (did: ${JSON.stringify(r.did)})`);
        r.endRide();
        assert.deepEqual(r.did.map((d) => d[0]), ['stand', 'walk'], `then walk (did: ${JSON.stringify(r.did)})`);
        assert.deepEqual(r.did[1][1], ROWS[1].approach, 'to seat 2\'s standing point');
        assert.equal(r.seats.current(), 0, 'not seated yet: walking');
    });

test('a click on a seat while standing up waits for the stand-up and then walks there (it did nothing)', () => {
    const r = room();
    r.seats.sitOn(1);
    r.endRide();
    r.seats.standUp();
    r.did.length = 0;
    // Mid stand-up.
    r.seats.sitOn(2);
    assert.deepEqual(r.did, [], 'nothing during the ride');
    r.endRide();
    assert.deepEqual(r.did.map((d) => d[0]), ['walk'], `then the walk (did: ${JSON.stringify(r.did)})`);
    assert.deepEqual(r.did[0][1], ROWS[1].approach);
});
