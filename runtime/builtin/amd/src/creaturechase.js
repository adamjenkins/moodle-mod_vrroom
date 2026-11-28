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
 * When a creature is being chased, and where it runs to (pure functions, with node tests; used by creatures.js).
 *
 * Someone is chasing when, on the creature's floor, they are within NEAR metres and coming closer faster than the
 * creature's `chase` speed (measured over WINDOW ms), or when they stay within its `flee` distance for more than
 * LINGER ms. A refuge is the best of the candidate places a path reaches: on another floor first, then the farthest
 * from the chaser; a candidate whose path passes within PASS metres of the chaser is never taken.
 *
 * @module     vrroomruntime_builtin/creaturechase
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Within this (m) an approach counts as a chase. */
export const NEAR = 3;
/** @var {number} Milliseconds over which the approach speed is measured. */
export const WINDOW = 500;
/** @var {number} Milliseconds someone may stay within the flee distance before it counts as a chase. */
export const LINGER = 4000;
/** @var {number} A refuge's path must keep this far (m) from the chaser. */
export const PASS = 1;
/** @var {number} Someone this far (m) above or below is on another floor and chases nobody. */
export const OTHER_FLOOR = 1.5;

/**
 * Distance on the floor plane.
 *
 * @param {number[]} a [x, y, z]
 * @param {number[]} b [x, y, z]
 * @returns {number}
 */
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * Watch the people round one creature.
 *
 * @param {Object} speeds {chase (m/s), flee (m)}
 * @returns {Object} {see(people, at, nowms) → the chaser's position or null, reset()}
 */
export const createChaseWatch = (speeds) => {
    const chase = Number(speeds && speeds.chase) || 1;
    const flee = Number(speeds && speeds.flee) || 2.5;
    // Per person: samples [[nowms, distance]] over the last WINDOW, and since when they have been within flee.
    const watched = new Map();
    return {
        see(people, at, nowms) {
            let chaser = null;
            const seen = new Set();
            (people || []).forEach(({id, pos}) => {
                if (!Array.isArray(pos) || Math.abs(pos[1] - at[1]) > OTHER_FLOOR) {
                    return;
                }
                seen.add(id);
                const d = flat(pos, at);
                const w = watched.get(id) || {samples: [], near: null};
                w.samples.push([nowms, d]);
                while (w.samples.length > 1 && nowms - w.samples[0][0] > WINDOW) {
                    w.samples.shift();
                }
                if (d >= flee) {
                    w.near = null;
                } else if (w.near === null) {
                    w.near = nowms;
                }
                watched.set(id, w);
                const first = w.samples[0];
                const span = (nowms - first[0]) / 1000;
                const approach = span >= WINDOW / 2000 ? (first[1] - d) / span : 0;
                if ((d < NEAR && approach > chase) || (w.near !== null && nowms - w.near > LINGER)) {
                    if (!chaser || d < flat(chaser, at)) {
                        chaser = pos.slice();
                    }
                }
            });
            Array.from(watched.keys()).forEach((id) => {
                if (!seen.has(id)) {
                    watched.delete(id);
                }
            });
            return chaser;
        },
        reset() {
            watched.clear();
        },
    };
};

/**
 * The best refuge among candidates.
 *
 * @param {Object[]} candidates [{end: [x, y, z], points: [[x, y, z]], length}] places a path reaches
 * @param {number[]} chaser The chaser's feet.
 * @param {number} floorY The creature's floor now.
 * @returns {Object|null} the chosen candidate
 */
export const pickRefuge = (candidates, chaser, floorY) => {
    let best = null;
    let bestscore = -Infinity;
    (candidates || []).forEach((c) => {
        const passes = c.points.some((p) => Math.abs(p[1] - chaser[1]) < OTHER_FLOOR && flat(p, chaser) < PASS);
        if (passes) {
            return;
        }
        const otherfloor = Math.abs(c.end[1] - floorY) > OTHER_FLOOR;
        const score = (otherfloor ? 1000 : 0) + flat(c.end, chaser);
        if (score > bestscore) {
            best = c;
            bestscore = score;
        }
    });
    return best;
};
