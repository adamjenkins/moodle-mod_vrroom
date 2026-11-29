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
 * When a creature is being chased, where it runs to, and which creatures a room has (pure functions, with node tests;
 * used by creatures.js).
 *
 * Someone is chasing when, on the creature's floor, they are within NEAR metres and coming closer faster than the
 * creature's `chase` speed (measured over WINDOW ms), or when they stay within its `flee` distance for more than
 * LINGER ms. A refuge is one of the candidate places a path reaches (chooseRefuge()); a candidate whose path passes
 * within PASS metres of the chaser is never taken.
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
 * Choose a refuge (the owner's rule, 2026-11-28): of the candidate places a path really reaches without passing
 * within PASS metres of the chaser, drop the nearest by path (the nearest two when there are five or more, so the
 * creature does not just hop round the corner), then take one of the rest at random, each with an equal chance. A
 * single candidate is taken as it is.
 *
 * @param {Object[]} candidates [{end: [x, y, z], points: [[x, y, z]], length, ...}] places a path reaches
 * @param {number[]} chaser The chaser's feet.
 * @param {Function} rnd () → [0, 1)
 * @returns {Object|null} the chosen candidate
 */
export const chooseRefuge = (candidates, chaser, rnd) => {
    const clear = (candidates || []).filter((c) => !c.points.some((p) => Math.abs(p[1] - chaser[1]) < OTHER_FLOOR
        && flat(p, chaser) < PASS));
    if (clear.length <= 1) {
        return clear[0] || null;
    }
    const sorted = clear.slice().sort((a, b) => a.length - b.length);
    const rest = sorted.slice(sorted.length >= 5 ? 2 : 1);
    return rest[Math.min(rest.length - 1, Math.floor(rnd() * rest.length))];
};

/** @var {string[]} Coats a cat can have (VR Avatar's live/creature-lazy.js). */
export const COATS = ['tabby', 'black', 'ginger', 'tuxedo', 'calico', 'grey', 'siamese'];

/** @var {number} Most creatures in a room. */
export const MAX_CREATURES = 6;

/**
 * The creatures of a room: the room's templates (its manifest's 'creatures': kind, home, perches, behaviour) and
 * the activity's choice for this room (the scene's 'creatures': [{template, coat}], 0 to MAX_CREATURES; absent: one
 * of each template). Each gets a key for live rooms (the template's name, then -2, -3, ...) and a coat: the one
 * chosen, else (or for "surprise") the template's for the first and coats not used yet for the others, so cats differ.
 *
 * @param {Object[]} templates The room's creature templates.
 * @param {Object[]|undefined} chosen The scene's creatures.
 * @returns {Object[]} defs: the template's keys plus name (the key) and coat
 */
export const creatureInstances = (templates, chosen) => {
    const list = Array.isArray(templates) ? templates.filter((t) => t && typeof t.name === 'string') : [];
    const wanted = Array.isArray(chosen) ? chosen.slice(0, MAX_CREATURES)
        : list.map((t) => ({template: t.name}));
    const counts = new Map();
    const used = new Set(wanted.map((w) => (w && COATS.includes(w.coat) ? w.coat : null)).filter(Boolean));
    const out = [];
    wanted.forEach((w) => {
        const template = list.find((t) => w && t.name === w.template);
        if (!template) {
            return;
        }
        const n = (counts.get(template.name) || 0) + 1;
        counts.set(template.name, n);
        const base = template.name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, 20) || 'cat';
        const key = n === 1 ? base : base + '-' + n;
        let coat = COATS.includes(w.coat) ? w.coat : null;
        if (!coat) {
            const first = n === 1 && COATS.includes(template.coat) && !used.has(template.coat) ? template.coat : null;
            coat = first || COATS.find((x) => !used.has(x)) || COATS[out.length % COATS.length];
            used.add(coat);
        }
        out.push(Object.assign({}, template, {name: key, coat: coat, index: out.length}));
    });
    return out;
};
