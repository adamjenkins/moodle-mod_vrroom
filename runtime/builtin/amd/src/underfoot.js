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
 * Places whose visit task opened while the visitor stood in them. Such a visit counts with their next step inside the place,
 * not at once: a story's "step into the frame" opens when somebody stops talking, and whoever stood there was taken away in
 * that very second. Until the step a notice says that they are there. Leaving and coming back in is an ordinary visit. Pure.
 *
 * @module     vrroomruntime_builtin/underfoot
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far (m, over the floor) from where the task opened is a step: more than a head sways in a headset. */
export const STEP = 0.3;

/**
 * @param {Object} o {say(title): tell the visitor that they stand in the task's place, hush(): take that away again}
 * @returns {Object} {wait(zoneid, title, point), stepped(zoneid, point), waits(zoneid), drop(zoneid), clear()}
 */
export const createUnderfoot = (o) => {
    const waiting = new Map();
    const drop = (zoneid) => {
        if (waiting.delete(zoneid)) {
            o.hush();
        }
    };
    return {
        wait: (zoneid, title, point) => {
            waiting.set(zoneid, [point[0], point[2]]);
            o.say(title, zoneid);
        },
        // Whether the visitor has taken the step now: true once, and then nothing waits here any more.
        stepped: (zoneid, point) => {
            const from = waiting.get(zoneid);
            if (!from || Math.hypot(point[0] - from[0], point[2] - from[1]) < STEP) {
                return false;
            }
            drop(zoneid);
            return true;
        },
        waits: (zoneid) => waiting.has(zoneid),
        drop: drop,
        clear: () => Array.from(waiting.keys()).forEach(drop),
    };
};
