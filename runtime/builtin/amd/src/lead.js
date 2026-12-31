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
 * "Lead the way" (actions.js, kind walk): how a room character walks someone to a place. No drawing here: characters.js
 * moves the body.
 *
 * Its steps: go (along the walker's paths, a little faster than the one led, so that it stays ahead), wait (they are behind:
 * it turns to them and beckons), show (there: it points the place out, as every point), home (back to its post or its round).
 * Someone nearer the place than the character is never waited for. It gives up on one who stops coming.
 *
 * The one led walks after it themselves, or follows (createLeadFollow(), as one follows a person in a live room) until they
 * press a movement key, use the stick or click.
 *
 * @module     vrroomruntime_builtin/lead
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createFollower} from 'vrroomruntime_builtin/follow';

/**
 * How it leads. Its pace is slow to fast (m/s; a visitor walks at 2.5), down to least while they are further than apart (m)
 * behind, and at least after when they are ahead of it. It waits for
 * one further than behind (m) from it, until they are within near (one who follows stops up to 4 m off), for patience seconds
 * as long as they come no closer (by CLOSER); further off than lost, they are not led any more.
 */
export const LEAD = Object.freeze({slow: 1.1, least: 0.6, after: 2, fast: 2.7, apart: 3.4, behind: 5, near: 4.1, patience: 20,
    lost: 25});

/** Coming this much closer (m) counts as coming. */
const CLOSER = 0.5;

/** Where it stops: this far from a door or a zone, or from a thing or a person, and this far to the side of the way in (m). */
const STOP = Object.freeze({zone: 1.4, thing: 1.3, aside: 1});

/** Round a place that nobody can stand in, the way to it is looked for this far off (m). */
const ROUND = 1.2;

/** Someone nearer its way than close (m) in the next ahead metres is gone round, that wide (m). */
const ROUNDS = Object.freeze({ahead: 2.4, close: 0.7, wide: 1.05});

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * How far somebody is from their guide. On another floor is further than it looks: a height that no stair covers in that distance
 * counts three times. On the same stair it is the distance over the ground, as for one who walks behind (follow.js).
 *
 * @param {number[]} a [x, y, z]
 * @param {number[]} b [x, y, z]
 * @returns {number} m
 */
export const apart = (a, b) => {
    const over = flat(a, b);
    return Math.hypot(over, Math.max(0, Math.abs(a[1] - b[1]) - over) * 3);
};

/**
 * How far a floor point is from a place: from the edge of a zone's box, else from the point itself.
 *
 * @param {number[]} at [x, y, z]
 * @param {Object} place {target: [x, y, z], size: [x, y, z] or null}
 * @returns {number} m
 */
export const gapTo = (at, place) => {
    const half = place.size ? [place.size[0] / 2, place.size[2] / 2] : [0, 0];
    return Math.hypot(Math.max(0, Math.abs(at[0] - place.target[0]) - half[0]),
        Math.max(0, Math.abs(at[2] - place.target[2]) - half[1]));
};

/**
 * How long a way is.
 *
 * @param {number[][]} points [[x, y, z]]
 * @returns {number} m
 */
export const lengthOf = (points) => points.slice(1).reduce((sum, p, i) => sum + flat(points[i], p), 0);

/**
 * Whether a way goes through one of some zones.
 *
 * @param {number[][]} points [[x, y, z]]
 * @param {Object[]} zones [{center, size}]
 * @returns {boolean}
 */
export const crosses = (points, zones) => zones.some((zone) => points.slice(1).some((to, i) => {
    const from = points[i];
    const steps = Math.max(1, Math.ceil(flat(from, to) / 0.2));
    return Array.from({length: steps + 1}, (one, k) => from.map((v, axis) => v + (to[axis] - v) * k / steps))
        .some((at) => [0, 2].every((axis) => Math.abs(at[axis] - zone.center[axis]) <= zone.size[axis] / 2)
            && at[1] + 1 > zone.center[1] - zone.size[1] / 2 && at[1] < zone.center[1] + zone.size[1] / 2);
}));

/**
 * Whether a floor is the one a place is reached from: a zone stands on its floor; a thing may hang on a wall or stand on a
 * table.
 *
 * @param {number} y The floor's height.
 * @param {Object} place {size, floor}
 * @returns {boolean}
 */
const servesFrom = (y, place) => (place.size ? Math.abs(y - place.floor) < 1.5 : y > place.floor - 2.6 && y < place.floor + 1.2);

/**
 * The way to a place, up to where its guide stops: in front of it, and to one side when there is room, never in a doorway.
 *
 * @param {number[]} from The character's feet.
 * @param {Object} place {target, size, stop (how far off it ends, m; if left out as for any place or thing)}
 * @param {Function} findPath (from, to) → {points} or null (controls.findPathBetween())
 * @param {Function} canStand (point) → boolean
 * @returns {number[][]|null} The points to walk ([] when it is there already), or null: no way on foot.
 */
export const wayTo = (from, place, findPath, canStand) => {
    const stop = place.stop || (place.size ? STOP.zone : STOP.thing);
    if (gapTo(from, place) <= stop && servesFrom(from[1], place)) {
        return [];
    }
    const goal = [place.target[0], place.floor, place.target[2]];
    const round = Array.from({length: 8}, (one, i) => {
        const a = i * Math.PI / 4;
        const reach = ROUND + (place.size ? Math.max(place.size[0], place.size[2]) / 2 : 0);
        return [goal[0] + Math.cos(a) * reach, goal[1], goal[2] + Math.sin(a) * reach];
    }).sort((a, b) => flat(a, from) - flat(b, from));
    let points = null;
    [goal].concat(round).some((to) => {
        const found = findPath(from, to);
        const some = found && Array.isArray(found.points) && found.points.length > 1 ? found.points : null;
        // Not one that ends on the floor below.
        points = some && servesFrom(some[some.length - 1][1], place) ? some : null;
        return !!points;
    });
    if (!points) {
        return null;
    }
    // Back from the end to where it is far enough off.
    let way = points.map((p) => p.slice());
    while (way.length > 1 && gapTo(way[way.length - 2], place) < stop) {
        way.pop();
    }
    const end = way[way.length - 1];
    if (way.length > 1 && gapTo(end, place) < stop) {
        const before = way[way.length - 2];
        let low = 0;
        let high = 1;
        for (let i = 0; i < 12; i++) {
            const t = (low + high) / 2;
            const at = before.map((v, k) => v + (end[k] - v) * t);
            if (gapTo(at, place) < stop) {
                high = t;
            } else {
                low = t;
            }
        }
        way[way.length - 1] = before.map((v, k) => v + (end[k] - v) * low);
    }
    const last = way[way.length - 1];
    const dx = place.target[0] - last[0];
    const dz = place.target[2] - last[2];
    const length = Math.hypot(dx, dz) || 1;
    // The side it comes from first: the one led comes from there too, and it does not cross in front of them.
    const beside = (s, off) => [last[0] - dz / length * off * s, last[1], last[2] + dx / length * off * s];
    const side = [1, -1].sort((s, t) => flat(beside(t, 1), points[0]) - flat(beside(s, 1), points[0]))
        .flatMap((s) => [STOP.aside, STOP.aside * 0.75].map((off) => [s, off]))
        .find(([s, off]) => canStand(beside(s, off)) && canStand(beside(s, off / 2)));
    if (side) {
        way = way.concat([beside(...side)]);
    }
    return way.slice(1);
};

/**
 * A way that goes round whoever stands in the next bit of it: seen in time, not when nose to nose.
 *
 * @param {number[]} at Where the walker is.
 * @param {number[][]} path Its way from there.
 * @param {number[][]} others Everyone's feet.
 * @param {Function} canStand (point) → boolean
 * @returns {number[][]|null} The new way, or null: nobody is in it, or there is no room beside them.
 */
export const roundThem = (at, path, others, canStand) => {
    let gone = 0;
    let from = at;
    for (let i = 0; i < path.length && gone < ROUNDS.ahead; i++) {
        const to = path[i];
        const long = flat(from, to);
        for (let along = 0; along <= long && gone + along < ROUNDS.ahead; along += 0.15) {
            const t = long > 0 ? along / long : 0;
            const here = from.map((v, axis) => v + (to[axis] - v) * t);
            const met = others.find((q) => Math.abs(q[1] - here[1]) < 1.5 && flat(q, here) < ROUNDS.close
                // Coming nearer, not going from them.
                && flat(q, here) < flat(q, at) - 0.05);
            if (met) {
                const dx = (to[0] - from[0]) / (long || 1);
                const dz = (to[2] - from[2]) / (long || 1);
                const side = (met[0] - at[0]) * dz - (met[2] - at[2]) * dx > 0 ? 1 : -1;
                const beside = [-side, side].map((s) => [met[0] + dz * ROUNDS.wide * s, here[1], met[2] - dx * ROUNDS.wide * s])
                    .find((q) => canStand(q) && others.every((o) => flat(o, q) > ROUNDS.close));
                const rest = path.slice(i).filter((q, k, all) => k === all.length - 1 || flat(q, met) > ROUNDS.wide);
                return beside ? [beside].concat(rest) : null;
            }
        }
        gone += long;
        from = to;
    }
    return null;
};

/**
 * What a guide does next.
 *
 * @param {Object} lead {step: go, wait, show or home; waited (s), closest (m)}: changed here.
 * @param {Object} now {gap (m, to the one led; null when they are gone), ahead (whether they are nearer the place than it),
 *     arrived (its way is walked), shown (its point is over), dt (s)}
 * @returns {string} The step from now on; lead.fresh is true in the frame it starts.
 */
export const nextStep = (lead, now) => {
    const to = (step) => {
        lead.fresh = lead.step !== step;
        lead.step = step;
        lead.waited = 0;
        lead.closest = now.gap;
        return step;
    };
    lead.fresh = false;
    if (lead.step === 'home') {
        return 'home';
    }
    if (now.gap === null || (now.gap > LEAD.lost && !now.ahead)) {
        return to('home');
    }
    if (lead.step === 'show') {
        return now.shown ? to('home') : 'show';
    }
    if (now.arrived) {
        // There first, it waits for them before it points; one who does not come is not pointed at nothing.
        if (now.gap <= LEAD.behind || now.ahead) {
            return to('show');
        }
    } else if (now.ahead || now.gap <= (lead.step === 'wait' ? LEAD.near : LEAD.behind)) {
        return lead.step === 'go' ? 'go' : to('go');
    }
    if (lead.step !== 'wait') {
        return to('wait');
    }
    if (now.gap < lead.closest - CLOSER) {
        lead.closest = now.gap;
        lead.waited = 0;
    }
    lead.waited += now.dt;
    return lead.waited > LEAD.patience ? to('home') : 'wait';
};

/**
 * How fast it walks with someone: as they do, a little faster when they are close behind and slower as they fall back, so that
 * it stays about LEAD.apart ahead without stopping for them.
 *
 * @param {number} theirs How fast they walk (m/s).
 * @param {number} gap How far behind they are (m).
 * @param {boolean} [ahead] Whether they are ahead of it, perhaps there already: it does not dawdle.
 * @returns {number} m/s
 */
export const paceWith = (theirs, gap, ahead = false) => (ahead ? Math.max(LEAD.after, Math.min(LEAD.fast, theirs))
    : Math.max(gap > LEAD.apart ? LEAD.least : LEAD.slow, Math.min(LEAD.fast, theirs + (LEAD.apart - gap))));

/**
 * Walk after a character that leads the way, as one follows a person: only because the visitor chose to.
 *
 * @param {Object} env {controls, placeOf(id) → its feet or null, leads(id) → whether it leads this visitor now, onEnd()}
 * @returns {Object} {start(id), stop(), following() → id or '', tick(nowms)}
 */
export const createLeadFollow = (env) => {
    const follower = createFollower();
    let who = '';
    const stop = () => {
        const was = who;
        who = '';
        if (was && typeof env.onEnd === 'function') {
            env.onEnd(was);
        }
    };
    return {
        start(id) {
            follower.reset();
            who = String(id);
        },
        stop: stop,
        following: () => who,
        tick(nowms) {
            if (!who) {
                return;
            }
            const at = env.leads(who) ? env.placeOf(who) : null;
            const step = at ? follower.step(at, env.controls.getPosition(), nowms, env.controls.isWalking()) : null;
            if (!at || (step && step.do === 'jump')) {
                // Over, or out of reach on foot: nobody is put anywhere.
                stop();
            } else if (step && step.do === 'walk') {
                env.controls.walkToGoal(step.goal, {nojump: true});
            } else if (step && step.do === 'face') {
                const here = env.controls.getPosition();
                env.controls.setLook(Math.atan2(-(step.at[0] - here[0]), -(step.at[2] - here[2])) * 180 / Math.PI,
                    env.controls.getLook().pitch * 180 / Math.PI);
            }
        },
    };
};
