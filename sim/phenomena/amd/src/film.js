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
 * Films of molecules that were calculated beforehand (water, salt): how their packed numbers are read.
 *
 * @module     vrroomsim_phenomena/film
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Reads whole numbers of any number of bits, one after the other.
 *
 * @param {string} data Base64
 * @returns {Function} (bits, up to 40) => the next number
 */
export const reader = (data) => {
    const raw = atob(data);
    let [byte, held, have] = [0, 0, 0];
    return (bits) => {
        while (have < bits) {
            held = held * 256 + raw.charCodeAt(byte++);
            have += 8;
        }
        have -= bits;
        const value = Math.floor(held / 2 ** have);
        held -= value * 2 ** have;
        return value;
    };
};

/**
 * Reads how something is turned: which of the four numbers of the quaternion is the largest, then the other three.
 *
 * @param {Function} take From reader()
 * @param {number} bits Of each of the three.
 * @returns {number[]} x, y, z, w
 */
export const readTurn = (take, bits) => {
    const left = take(2);
    const rest = [0, 1, 2].map(() => (take(bits) / (2 ** bits - 1) * 2 - 1) * Math.SQRT1_2);
    // The four squares together are 1.
    rest.splice(left, 0, Math.sqrt(Math.max(0, 1 - rest.reduce((sum, x) => sum + x * x, 0))));
    return rest;
};

/**
 * A smooth way through four places, from the second to the third.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} c
 * @param {number} d
 * @param {number} u 0 to 1
 * @returns {number}
 */
export const smooth = (a, b, c, d, u) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
