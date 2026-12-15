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
 * Every seat of every built-in room (environments/builtin/environments.json) ends seated when clicked: from the
 * aisle 3 m away, whether the walk there finds a way (then the arrival sits) or not (then it rides in). The room's
 * furniture is not modelled here (no walk mesh of its own); that is the live sweep's part.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/seatsweep.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createSeats} = await import('../../runtime/builtin/amd/src/seats.js');
const noop = () => undefined;
const rooms = JSON.parse(readFileSync(new URL('../../environments/builtin/environments.json', import.meta.url))).rooms;

/**
 * Click seat `number` of a room's seats from `from`, the walk finding a way or not; returns what happened.
 *
 * @param {Object[]} seats The room's seats.
 * @param {number} number The seat's number.
 * @param {number[]} from Where the visitor stands.
 * @param {boolean} way Whether walkToGoal() finds a way.
 * @returns {string[]} The actions, in order.
 */
const click = (seats, number, from, way) => {
    const did = [];
    let at = from;
    const controls = {getPosition: () => at, getMovement: () => 'walk', isWalking: () => false,
        sit: () => did.push('sit') && true,
        walkToGoal: (goal) => {
            did.push('walk');
            if (way) {
                at = goal;
            }
            return way;
        },
        standUp: () => true};
    const floor = seats[number - 1].approach[1];
    const s = createSeats(THREE, {controls, camera: new THREE.PerspectiveCamera(), eye: 1.6, isXr: () => false,
        jump: noop, announce: null, people: () => [], taken: () => new Set(), walk: () => ({heightAt: () => floor})});
    s.setRoom(new THREE.Group(), {seats});
    s.sitOn(number);
    s.update(0.016);
    return did;
};

Object.entries(rooms).filter(([, room]) => Array.isArray(room.seats) && room.seats.length).forEach(([key, room]) => {
    test(`${key}: each of its ${room.seats.length} seats ends seated when clicked from 3 m away`, () => {
        const missed = [];
        room.seats.forEach((seat, i) => {
            const yaw = Number(seat.yaw) * Math.PI / 180;
            const from = [seat.position[0] + 3 * Math.cos(yaw), seat.approach[1], seat.position[2] - 3 * Math.sin(yaw)];
            [true, false].forEach((way) => {
                const did = click(room.seats, i + 1, from, way);
                if (did[did.length - 1] !== 'sit') {
                    missed.push(`${seat.name} (${way ? 'walk' : 'no way'}: ${did.join(', ') || 'nothing'})`);
                }
            });
        });
        assert.deepEqual(missed, [], `left standing: ${missed.join('; ')}`);
    });
});
