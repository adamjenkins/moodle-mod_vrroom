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
 * Somebody who walks with the visitor (a person's routine "companion", or a rule that sends them to WITH): which people a room
 * has now, and how a companion walks. No drawing here: characters.js moves the body.
 *
 * They come a little behind and to one side, stand when the visitor stands, walk faster when they fall behind, step out of the
 * visitor's way, and are at their side again out of sight when there is no way for them or it has become too long.
 *
 * @module     vrroomruntime_builtin/companion
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Where a rule sends a person who joins the visitor, and one who goes back to their own place (teleport with a character). */
export const WITH = '@visitor';
export const HOME = '@home';

/**
 * How a companion walks: stands so far off (m, and half their width more, and tall for each metre over 1.9 m, or one would see
 * no face), sets off when the visitor is further off than that by off (m), or walks while they are not at their place by lags
 * (m), for where the visitor is in lead (s); as fast as the visitor and faster by catches for each metre to go, slow to fast
 * (m/s); looks for the way again after again (s); steps aside for a visitor nearer than room (m); is lost further off than lost
 * (m; so many places by the visitor are tried for a way there each time) or after stuck (s) without a way, and then stands at
 * the visitor's side again, out of sight or at the latest after late (s). With less movement they come once the visitor has
 * stood for calm (s).
 */
export const STEPS = Object.freeze({apart: 1.5, tall: 1.2, off: 1.3, lags: 0.6, lead: 0.8, catches: 1.5, slow: 0.7, fast: 3.4,
    again: 0.4, room: 0.55, lost: 16, tries: 3, stuck: 2, late: 8, calm: 0.7, still: 0.25});

/**
 * Where they walk, in degrees from the visitor's way, the best first: a little ahead, where the picture ends, to be seen and never
 * in its middle; on their own side, then on the other, then behind. From out of sight they come from behind.
 */
const SIDES = Object.freeze({ahead: [[40, 56, 28, 75, 100, 125], [150, 172]], behind: [[125, 105, 150], [172]]});

/** Taller than this (m) they walk further off. */
const ORDINARY = 1.9;

/**
 * How far off somebody walks.
 *
 * @param {Object} who {half, tall}
 * @returns {number} m
 */
const farOf = (who) => STEPS.apart + who.half + STEPS.tall * Math.max(0, (who.tall || 0) - ORDINARY);

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const listOf = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === 'object') : []);

/**
 * Whether somebody walks with the visitor now.
 *
 * @param {Object} data The person, as the scene has them.
 * @param {Object} places Person id → where a rule sent them last (session.getState().people).
 * @returns {boolean}
 */
export const isWith = (data, places) => {
    const sent = (places || {})[data.id];
    const routine = data.routine || {};
    return sent ? sent === WITH : routine.kind === 'companion' && routine.from !== 'rule';
};

const hasPlace = (room, place) => !!room && listOf(room.spawn).concat(listOf(room.zones)).some((one) => String(one.id) === place);

/**
 * Whether somebody is in a room now: at the visitor's side there, left there, or at their own place in it.
 *
 * @param {Object} data The person.
 * @param {Object} home The room they belong to.
 * @param {Object} room The room.
 * @param {Object[]} rooms All rooms of the activity.
 * @param {Object} places Person id → where a rule sent them last.
 * @returns {boolean}
 */
export const isHere = (data, home, room, rooms, places) => {
    const sent = (places || {})[data.id];
    if (isWith(data, places)) {
        return true;
    }
    if (!sent || sent === HOME || hasPlace(home, sent)) {
        return home === room;
    }
    // Left in some other room, or at a place that is no more: then where they belong.
    return hasPlace(room, sent) || (home === room && !listOf(rooms).some((one) => hasPlace(one, sent)));
};

/**
 * The people of other rooms who are in this one now, each with the figure they have there.
 *
 * @param {Object} room The room.
 * @param {Object[]} rooms All rooms of the activity.
 * @param {Object} places Person id → where a rule sent them last.
 * @returns {Object[]} [{data, home (their room), index (among the people of theirs)}]
 */
export const guestsOf = (room, rooms, places) => listOf(rooms)
    .filter((home) => home !== room && String(home.id) !== String(room.id))
    .flatMap((home) => listOf(home.characters).map((data, index) => ({data, home, index}))
        .filter(({data}) => isHere(data, home, room, rooms, places)));

/**
 * Points along a way, half a metre apart.
 *
 * @param {number[]} from [x, y, z]
 * @param {number[][]} points The way's corners, the first left out.
 * @returns {number[][]}
 */
export const stepsOf = (from, points) => points.flatMap((to, i) => {
    const start = i ? points[i - 1] : from;
    const n = Math.max(1, Math.ceil(flat(start, to) / 0.5));
    return Array.from({length: n}, (_, k) => start.map((v, axis) => v + (to[axis] - v) * (k + 1) / n));
});

/** Thrown by fits() and way() when this frame's time for looking is used up: what is known is kept, and the next goes on. */
export const LATER = new Error('later');

/** How a way for somebody wide is looked for: from cell to cell (m) of one grid for all of the room, at so many at most. */
const WIDE = Object.freeze({cell: 0.7, most: 300});

/**
 * A way for somebody wider than the walker's own paths are made for: round a lamp where a slim one goes close by.
 *
 * @param {number[]} from [x, y, z]
 * @param {number[]} to [x, y, z]
 * @param {Function} stands ([x, y, z]) → whether they fit there
 * @param {Function} [floor] (x, z, y) → the floor's height near y
 * @returns {number[][]|null} The way's corners, the first left out; null when there is none near by
 */
export const wideWay = (from, to, stands, floor = (x, z, y) => y) => {
    let left = WIDE.most;
    const known = new Map();
    const free = (at) => {
        const key = at.map((v) => Math.round(v * 20)).join();
        if (!known.has(key)) {
            left--;
            known.set(key, left >= 0 && stands(at));
        }
        return known.get(key);
    };
    const clear = (a, b) => stepsOf(a, [b]).every(free);
    if (!free(to)) {
        return null;
    }
    const cells = new Map([['from', {i: Math.round(from[0] / WIDE.cell), j: Math.round(from[2] / WIDE.cell), at: from, gone: 0,
        by: null, done: false}]]);
    const next = () => Array.from(cells.values()).filter((one) => !one.done)
        .reduce((best, one) => (!best || one.gone + flat(one.at, to) < best.gone + flat(best.at, to) ? one : best), null);
    for (let one = next(); one && known.size < WIDE.most; one = next()) {
        one.done = true;
        if (flat(one.at, to) < WIDE.cell * 1.5 && clear(one.at, to)) {
            const way = [to];
            for (let back = one; back.by; back = back.by) {
                way.unshift(back.at);
            }
            // Straight wherever they can.
            const short = [];
            for (let at = from, k = 0; k < way.length; k++) {
                if (k === way.length - 1 || !clear(at, way[k + 1])) {
                    short.push(way[k]);
                    at = way[k];
                }
            }
            return left >= 0 ? short : null;
        }
        for (let turn = 0; turn < 8; turn++) {
            const i = one.i + Math.round(Math.cos(turn * Math.PI / 4));
            const j = one.j + Math.round(Math.sin(turn * Math.PI / 4));
            const x = i * WIDE.cell;
            const z = j * WIDE.cell;
            const y = floor(x, z, one.at[1]);
            const at = [x, Number.isFinite(y) ? y : one.at[1], z];
            const gone = one.gone + flat(one.at, at);
            const there = cells.get(i + ',' + j);
            if ((!there || (!there.done && gone < there.gone)) && clear(one.at, at)) {
                cells.set(i + ',' + j, {i: i, j: j, at: at, gone: gone, by: one, done: false});
            }
        }
    }
    return null;
};

/**
 * A place at the visitor's side.
 *
 * @param {Object} visitor {at: [x, y, z], way (radians: where they go or, before they have gone anywhere, look; 0 is along -z)}
 * @param {Object} who {at, half (half their width, m), tall (m)}
 * @param {Function} fits (point, half) → whether somebody so wide can stand there
 * @param {string} from 'ahead', or 'behind' for one who comes from out of sight
 * @returns {number[]|null}
 */
export const besideVisitor = (visitor, who, fits, from = 'ahead') => {
    const ahead = [-Math.sin(visitor.way), -Math.cos(visitor.way)];
    const right = [-ahead[1], ahead[0]];
    const across = (who.at[0] - visitor.at[0]) * right[0] + (who.at[2] - visitor.at[2]) * right[1];
    // The side they are on already: they do not cross behind the visitor for nothing.
    const sides = across < 0 ? [-1, 1] : [1, -1];
    const far = farOf(who);
    const places = SIDES[from].flatMap((list) => sides.flatMap((side) => list.map((degrees) => {
        const a = degrees * Math.PI / 180;
        return [0, 2].map((axis, i) => visitor.at[axis] + (ahead[i] * Math.cos(a) + right[i] * Math.sin(a) * side) * far);
    })));
    const found = places.find(([x, z]) => fits([x, visitor.at[1], z], who.half));
    return found ? [found[0], visitor.at[1], found[1]] : null;
};

/**
 * The walk of one companion.
 *
 * @param {Object} env {visitor() → {at, yaw (radians), onfoot (false: rides, flies or sits)}, fits(point, half), way(from, to, who)
 *     → [[x, y, z]] without the first or null: no way that is wide and high enough, seen(point) → whether the visitor sees it,
 *     walk(path, dt, pace) → {path, there}: walks on along it, put(point, yaw): stands there at once, stand(dt, point): stands and
 *     looks at a point, calm() → whether less movement is asked for}
 * @returns {Object} {start(), comes(), step(who {at, half}, dt) → 'walk', 'stand' or 'lost'}
 */
export const createCompanion = (env) => {
    let path = null;
    let looked = 0;
    let lost = 0;
    let last = null;
    let speed = 0;
    let way = null;
    let stood = 0;
    let fresh = true;
    let going = false;
    let goal = null;
    let stale = false;
    let route = null;
    // What is being looked for: where the visitor and they were as it began.
    let asked = null;

    const watch = (visitor, dt) => {
        const by = last ? flat(visitor.at, last) : 0;
        const now = dt > 0 && by < 3 ? by / dt : 0;
        speed += (Math.min(STEPS.fast, now) - speed) * Math.min(1, dt * 4);
        if (last && by > 0.003 && by < 3) {
            way = Math.atan2(-(visitor.at[0] - last[0]), -(visitor.at[2] - last[2]));
        } else if (way === null || by >= 3) {
            way = visitor.yaw;
        }
        stood = now > STEPS.still ? 0 : stood + dt;
        last = visitor.at.slice();
    };

    const spend = (dt) => (env.spend ? env.spend(dt) : undefined);

    // Where to walk now, and how: false when it takes longer than this frame has.
    const look = () => {
        const {ahead, here, who, near} = asked;
        let tries = near ? STEPS.tries : 0;
        let found = null;
        const reached = (point, half) => {
            if (tries <= 0 || !env.fits(point, half)) {
                return false;
            }
            tries--;
            found = env.way(who.at, point, who);
            return !!found;
        };
        try {
            // One they can walk to; else any, to be put there.
            goal = besideVisitor(ahead, who, reached) || besideVisitor(here, who, reached)
                || besideVisitor(ahead, who, env.fits) || besideVisitor(here, who, env.fits);
        } catch (e) {
            if (e !== LATER) {
                throw e;
            }
            return false;
        }
        route = found;
        asked = null;
        return true;
    };

    // At their side at once: with the visitor's own arrival, or while nobody sees it.
    const appear = (visitor, who, from) => {
        spend(null);
        const place = besideVisitor({at: visitor.at, way: way}, who, env.fits, from);
        if (place) {
            asked = null;
            env.put(place, visitor.yaw);
            path = null;
            lost = 0;
        }
        return !!place;
    };

    return {
        /** They are to be at the visitor's side at once: a room is entered. */
        start() {
            path = null;
            asked = null;
            last = null;
            way = null;
            fresh = true;
        },

        /** They are in the room and join the visitor now: they walk over. */
        comes() {
            fresh = false;
        },

        /**
         * One frame.
         *
         * @param {Object} who {at, half, tall}
         * @param {number} dt Seconds.
         * @returns {string} 'walk', 'stand' or 'lost' (they wait where they are)
         */
        step(who, dt) {
            const visitor = env.visitor();
            if (!visitor.onfoot) {
                // They wait where one got on, and come after it.
                path = null;
                last = null;
                env.stand(dt, visitor.at);
                return 'stand';
            }
            watch(visitor, dt);
            if (fresh) {
                fresh = !appear(visitor, who);
                return fresh ? 'lost' : 'stand';
            }
            const far = farOf(who);
            const moves = speed > STEPS.still;
            const gap = Math.hypot(flat(visitor.at, who.at), (visitor.at[1] - who.at[1]) * 2);
            const crowds = gap < STEPS.room + who.half && moves;
            // Where they want to be: for a visitor who walks, where that one is in a moment.
            const by = moves ? speed * STEPS.lead : 0;
            const ahead = {at: [visitor.at[0] - Math.sin(way) * by, visitor.at[1], visitor.at[2] - Math.cos(way) * by], way: way};
            looked -= dt;
            if (looked <= 0) {
                asked = asked || {ahead: ahead, here: {at: visitor.at.slice(), way: way}, near: gap <= STEPS.lost,
                    who: {at: who.at.slice(), half: who.half, tall: who.tall}};
                spend(dt);
                stale = look();
                looked = stale ? STEPS.again : 0;
            }
            going = moves && (going || (!!goal && flat(goal, who.at) > STEPS.lags));
            if (!path && !lost && !crowds && !going && gap <= far + STEPS.off) {
                // Looking where the visitor looks.
                env.stand(dt, [visitor.at[0] - Math.sin(visitor.yaw) * 8, visitor.at[1] + 1.4,
                    visitor.at[2] - Math.cos(visitor.yaw) * 8]);
                return 'stand';
            }
            if (env.calm()) {
                if (stood >= STEPS.calm) {
                    appear(visitor, who);
                }
                env.stand(dt, visitor.at);
                return 'stand';
            }
            if (stale) {
                stale = false;
                path = route;
            } else if (!path && goal && !lost && flat(goal, who.at) <= STEPS.lags) {
                // There already: on in a moment.
                env.stand(dt, visitor.at);
                return 'walk';
            }
            if (!path) {
                lost += dt;
                // Not in every frame: a place is dear to look at.
                if ((lost >= STEPS.stuck || gap > STEPS.lost) && looked === STEPS.again) {
                    spend(null);
                    const place = besideVisitor({at: visitor.at, way: way}, who, env.fits, 'behind');
                    const unseen = !env.seen(who.at) && !!place && !env.seen(place);
                    if ((unseen || lost >= STEPS.late) && appear(visitor, who, 'behind')) {
                        return 'stand';
                    }
                }
                env.stand(dt, visitor.at);
                return 'lost';
            }
            lost = 0;
            const pace = Math.max(STEPS.slow, Math.min(STEPS.fast, (moves ? speed : 0)
                + (goal ? flat(goal, who.at) - by : 0) * STEPS.catches));
            const moved = env.walk(path, dt, pace);
            path = moved.there ? null : moved.path;
            return 'walk';
        },
    };
};
