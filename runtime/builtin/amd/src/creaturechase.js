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
 * within PASS metres of the chaser is never taken, nor one another fleeing creature is already running to.
 *
 * Creatures get round each other (passStep(), each frame of a walk; the owner's report 2026-11-29: two cats running
 * away kept running into each other): one behind another going the same way follows single file; one meeting another
 * head-on, or one standing in its way, steps to its own right (both do, so they pass), else to its left; where there
 * is no room to step aside (a doorway, the stairs) the one that gives way (a calm one to a fleeing one, else the higher
 * index) backs off until it can, and the other waits. No step ever ends within TOUCH metres of another creature. Should
 * a walk still make no progress for STALL ms (createStallWatch()), the creature chooses another way.
 *
 * @module     vrroomruntime_builtin/creaturechase
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {coatsOf, templateOf} from 'vrroomruntime_builtin/creatureways';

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
/** @var {number} Two creatures closer than this (m) would stand in each other; brushing past is a little more. */
export const TOUCH = 0.3;
/** @var {number} A creature this close ahead (m) is in the way. */
export const LOOK = 0.8;
/** @var {number} Single file: the gap (m) kept to one going the same way ahead. */
export const GAP = 0.45;
/** @var {number} A walk that gets no further than PROGRESS m in this many ms is stalled. */
export const STALL = 500;
/** @var {number} See STALL. */
export const PROGRESS = 0.05;
/** @var {number} Two refuges closer than this (m) on one floor are the same place. */
export const SAME_PLACE = 1.2;
/** @var {number} A path point this close (m) counts as reached (a creature pushed off its line need not touch it). */
export const REACHED = 0.3;
/** @var {number} Creatures this far apart in height (m) are on different floors or stair flights. */
const OTHER_LEVEL = 0.5;
/** @var {number} Passing: others within this height (m) count, so two on one stair flight see each other. */
const SAME_FLIGHT = 1;

/**
 * Distance in space (on a stair flight two creatures a step apart in height are that much further apart).
 *
 * @param {number[]} a [x, y, z]
 * @param {number[]} b [x, y, z]
 * @returns {number}
 */
const spatial = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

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
 * @param {number[][]} [taken] Where other fleeing creatures are running to.
 * @returns {Object|null} the chosen candidate
 */
export const chooseRefuge = (candidates, chaser, rnd, taken = []) => {
    const safe = (candidates || []).filter((c) => !c.points.some((p) => Math.abs(p[1] - chaser[1]) < OTHER_FLOOR
        && flat(p, chaser) < PASS));
    // Not where another creature is already running (when anywhere else is left).
    const free = safe.filter((c) => !(taken || []).some((t) => Math.abs(t[1] - c.end[1]) < OTHER_LEVEL
        && flat(t, c.end) < SAME_PLACE));
    const clear = free.length ? free : safe;
    if (clear.length <= 1) {
        return clear[0] || null;
    }
    const sorted = clear.slice().sort((a, b) => a.length - b.length);
    const rest = sorted.slice(sorted.length >= 5 ? 2 : 1);
    return rest[Math.min(rest.length - 1, Math.floor(rnd() * rest.length))];
};

/** @var {number} Most creatures in a room. */
export const MAX_CREATURES = 6;

/**
 * The creatures of a room: the room's templates (its manifest's 'creatures': kind, home, perches, behaviour) and
 * the activity's choice for this room (the scene's 'creatures': [{template, coat}], 0 to MAX_CREATURES; absent: one
 * of each template). Each gets a key for live rooms (the template's name, then -2, -3, ...) and a coat: the one
 * chosen, else (or for "surprise") the template's for the first and coats not used yet for the others, so cats differ.
 * The scene can also place an animal of its own, in any room: {kind, position, coat, perches, says} (creatureways).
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
    const templateFor = (w) => templateOf(w) || list.find((t) => w && t.name === w.template);
    // The coats taken, each kind for itself.
    const mark = (template, coat) => template.kind + ':' + coat;
    const used = new Set(wanted.map((w) => ({w: w, template: templateFor(w)}))
        .filter(({w, template}) => template && coatsOf(template.kind).includes(w.coat))
        .map(({w, template}) => mark(template, w.coat)));
    const out = [];
    wanted.forEach((w) => {
        const template = templateFor(w);
        if (!template) {
            return;
        }
        const n = (counts.get(template.name) || 0) + 1;
        counts.set(template.name, n);
        const base = template.name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+/, '').slice(0, 20) || 'cat';
        const key = n === 1 ? base : base + '-' + n;
        const coats = coatsOf(template.kind);
        let coat = coats.includes(w.coat) ? w.coat : null;
        if (!coat) {
            const free = (x) => !used.has(mark(template, x));
            const first = n === 1 && coats.includes(template.coat) && free(template.coat) ? template.coat : null;
            coat = first || coats.find(free) || coats[out.length % coats.length];
            used.add(mark(template, coat));
        }
        out.push(Object.assign({}, template, {name: key, coat: coat, index: out.length}));
    });
    return out;
};

/**
 * Who gives way: a calm creature to a fleeing one, else the higher index to the lower.
 *
 * @param {Object} a {index, fleeing}
 * @param {Object} b {index, fleeing}
 * @returns {boolean} whether a gives way to b
 */
export const givesWay = (a, b) => (a.fleeing === b.fleeing ? a.index > b.index : !a.fleeing);

/**
 * One frame of a creature's walk among the others: where it steps (see the module's note).
 *
 * @param {Object} self {pos [x, y, z], index, fleeing}
 * @param {Object[]} others [{pos, index, fleeing, moving, heading [x, z] (unit, the way it faces)}]
 * @param {number[]} next The next point of its path.
 * @param {number} step How far (m) it may go this frame.
 * @param {Function} free (point) → whether the creature may stand there (the creatures' nav grid).
 * @returns {Object} {to: [x, y, z] (where it is after the frame), how: 'go'|'follow'|'side'|'back'|'wait'}
 */
export const passStep = (self, others, next, step, free) => {
    const pos = self.pos;
    const dx = next[0] - pos[0];
    const dz = next[2] - pos[2];
    const d = Math.hypot(dx, dz);
    if (d < 1e-6) {
        return {to: next.slice(), how: 'go'};
    }
    const fx = dx / d;
    const fz = dz / d;
    const level = (others || []).filter((o) => Math.abs(o.pos[1] - pos[1]) < SAME_FLIGHT);
    // A step never ends inside another creature (moving away from one already too close is allowed), measured in
    // space so that two on a stair flight a step apart in height do not count as touching. Along the path the path is
    // trusted; a step off it must land on free floor.
    const height = next[1] - pos[1];
    const at = (p) => [p[0], pos[1] + (d > 1e-6 ? height * Math.min(1, flat(p, pos) / d) : 0), p[2]];
    const apart = (p) => level.every((o) => spatial(at(p), o.pos) >= TOUCH || spatial(at(p), o.pos) > spatial(pos, o.pos));
    const ok = (p) => apart(p) && free(p);
    const along = (k) => [pos[0] + fx * k, pos[1], pos[2] + fz * k];
    const {ahead, blocker} = frontOf(level, pos, fx, fz);
    const go = along(Math.min(step, d));
    if (!ahead && apart(go)) {
        return {to: go, how: 'go'};
    }
    const o = blocker ? blocker.o : null;
    // Single file behind one going the same way.
    if (ahead && o.moving && o.heading && o.heading[0] * fx + o.heading[1] * fz > 0.5) {
        const room = Math.max(0, Math.min(step, d, ahead.f - GAP));
        return {to: along(room), how: room > 0 ? 'follow' : 'wait'};
    }
    const aside = sideStep(pos, fx, fz, step, ok);
    if (aside) {
        return {to: aside, how: 'side'};
    }
    // No room to step aside: the one that gives way backs off; the other comes on as far as it can without touching,
    // so it follows the one backing off out of the narrow place.
    if (o && givesWay(self, o)) {
        const back = backOff(pos, o.pos, blocker.d, fx, fz, step, ok);
        return back ? {to: back, how: 'back'} : {to: pos.slice(), how: 'wait'};
    }
    const room = o ? Math.min(step, d, blocker.f - TOUCH - 0.02) : 0;
    if (room > 0 && apart(along(room))) {
        return {to: along(room), how: 'follow'};
    }
    return {to: pos.slice(), how: 'wait'};
};

/**
 * The creatures in front of one walking the way (fx, fz): the nearest in its lane (ahead) and the nearest in front at
 * all (blocker, the one to give way to when it cannot step aside).
 *
 * @param {Object[]} level The others on its level.
 * @param {number[]} pos Where it is.
 * @param {number} fx Its way, x.
 * @param {number} fz Its way, z.
 * @returns {Object} {ahead, blocker}: each {o, f (how far along its way), side, d} or undefined
 */
const frontOf = (level, pos, fx, fz) => {
    const front = level.map((o) => {
        const ox = o.pos[0] - pos[0];
        const oz = o.pos[2] - pos[2];
        return {o: o, f: ox * fx + oz * fz, side: ox * -fz + oz * fx, d: Math.hypot(ox, oz)};
    }).filter((a) => a.f > 0 && a.d < LOOK).sort((a, b) => a.d - b.d);
    const ahead = front.filter((a) => Math.abs(a.side) < TOUCH + 0.1).sort((a, b) => a.f - b.f)[0];
    return {ahead, blocker: ahead || front[0]};
};

/**
 * A step aside: to its own right first (two meeting head-on both do, so they pass), then to its left.
 *
 * @param {number[]} pos Where it is.
 * @param {number} fx Its way, x.
 * @param {number} fz Its way, z.
 * @param {number} step How far it may go.
 * @param {Function} ok (point) → whether it may step there.
 * @returns {number[]|null}
 */
const sideStep = (pos, fx, fz, step, ok) => {
    for (const sign of [1, -1]) {
        const p = [pos[0] + fx * step * 0.4 - sign * fz * step * 0.9, pos[1], pos[2] + fz * step * 0.4 + sign * fx * step * 0.9];
        if (ok(p)) {
            return p;
        }
    }
    return null;
};

/**
 * A step back to let another by: the way it came first (out of a doorway or down a stair the way it went in), then
 * away from the other, straight or a little to either side.
 *
 * @param {number[]} pos Where it is.
 * @param {number[]} other Where the other is.
 * @param {number} dist How far away the other is.
 * @param {number} fx Its way, x.
 * @param {number} fz Its way, z.
 * @param {number} step How far it may go.
 * @param {Function} ok (point) → whether it may step there.
 * @returns {number[]|null}
 */
const backOff = (pos, other, dist, fx, fz, step, ok) => {
    const bx = -(other[0] - pos[0]) / (dist || 1);
    const bz = -(other[2] - pos[2]) / (dist || 1);
    for (const [u, v] of [[-fx, -fz], [bx, bz], [bx - bz * 0.7, bz + bx * 0.7], [bx + bz * 0.7, bz - bx * 0.7]]) {
        const n = Math.hypot(u, v) || 1;
        const p = [pos[0] + u / n * step * 0.8, pos[1], pos[2] + v / n * step * 0.8];
        if (ok(p)) {
            return p;
        }
    }
    return null;
};

/**
 * Notice a walk that has stopped getting anywhere: the path still to go (pathLeft()) has not got PROGRESS metres
 * shorter than its best for STALL ms. Going back and forth on a narrow stair, or backing off to let another by,
 * makes no progress, so it counts as stalled too.
 *
 * @returns {Object} {see(left, nowms, walking) → whether it is stalled, reset()}
 */
export const createStallWatch = () => {
    let best = null;
    return {
        see(left, nowms, walking) {
            if (!walking) {
                best = null;
                return false;
            }
            if (!best || left <= best.left - PROGRESS) {
                best = {left: left, at: nowms};
                return false;
            }
            return nowms - best.at >= STALL;
        },
        reset() {
            best = null;
        },
    };
};

/**
 * How far a creature still has to go: to its next path point, then along the rest of its path.
 *
 * @param {number[]} pos Where it is.
 * @param {number[][]} path The points still to go.
 * @returns {number} metres
 */
export const pathLeft = (pos, path) => {
    let left = 0;
    let from = pos;
    (path || []).forEach((p) => {
        left += spatial(from, p);
        from = p;
    });
    return left;
};

/**
 * Drop the path points a creature has reached: within REACHED metres (it may have been pushed off its line while
 * passing another, and turning back to touch the point would make the two dance round it). The last point stays until
 * it is reached exactly.
 *
 * @param {number[][]} path The points still to go.
 * @param {number[]} pos Where it is.
 */
export const dropReached = (path, pos) => {
    if (!path) {
        return;
    }
    let n = 0;
    while (n < path.length - 1 && Math.hypot(path[n][0] - pos[0], path[n][2] - pos[2]) < REACHED
            && Math.abs(path[n][1] - pos[1]) < OTHER_LEVEL) {
        n++;
    }
    path.splice(0, n);
};
