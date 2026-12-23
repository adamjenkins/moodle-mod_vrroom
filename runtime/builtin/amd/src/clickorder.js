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
 * What a click means where a thing stands before a person: a form, a till or a passport on a counter with a clerk behind it. A
 * person is wide for a click (characters.js), so the click on the thing would open their talk.
 *
 * @module     vrroomruntime_builtin/clickorder
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} A seat nearer to a person than this (m, on the floor plan) is the one they sit on, or stand against. */
const THEIR_SEAT = 0.7;

/**
 * Whether what a click really meets, and can use, goes before the person it also counts for.
 *
 * @param {Object} THREE The library.
 * @param {Object} eye THREE.Vector3: where the visitor looks from.
 * @param {Object} person {along (m from the eye to them), at: [x, y, z] (their place)}
 * @param {Object} met What the click meets, each {distance (m)} or null.
 * @param {Object} [met.thing] A thing of the room, with object: its Object3D.
 * @param {Object} [met.pad] A door's disc on the floor.
 * @param {Object} [met.seat] A seat, with position [x, y, z].
 * @returns {boolean}
 */
export const goesBefore = (THREE, eye, person, {thing = null, pad = null, seat = null}) => {
    const nearer = (one) => !!one && one.distance < person.along;
    // A light or a glass the visitor stands in is round them both, not before the person.
    if (nearer(thing) && !new THREE.Box3().setFromObject(thing.object).containsPoint(eye)) {
        return true;
    }
    return nearer(pad) || (nearer(seat)
        && Math.hypot(seat.position[0] - person.at[0], seat.position[2] - person.at[2]) > THEIR_SEAT);
};
