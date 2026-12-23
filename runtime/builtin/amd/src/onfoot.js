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
 * People a rule sends somewhere on foot: they walk to where they now stand (walk), leave by a door or a frame and are gone as
 * they step through (hide by), or step out of one and walk to their place (show by), or go on as another part from where
 * they stand (show by a person).
 *
 * The state is done at once; the walk is only how this browser shows it. Whoever walks has their new place already as their
 * post (walk.home); when the walk is cut short (another room, a cut scene, another rule), they are there.
 *
 * @module     vrroomruntime_builtin/onfoot
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {lengthOf} from 'vrroomruntime_builtin/lead';

/**
 * How people walk by themselves: m/s of one who hesitates, and of the others at least and at most,
 * the seconds a long way should not take longer than, the last step
 * through a door (m), the longest way walked (m), how long one without a way waits to be out of sight (s), how far off a way
 * may end (m; the last stretch of a way out goes straight into the door), how long a way may take beyond its length (s),
 * how far from its direction somebody sets off (degrees; they turn first, and do not slide sideways), how near to their
 * place they come while someone stands on it (m), how far before the door they stop while they still speak (m),
 * and how soon one without a way looks for one again (s).
 */
export const FOOT = Object.freeze({hesitant: 0.6, slow: 1.2, fast: 2, soon: 14, step: 0.5, far: 40, unseen: 4,
    apart: 0.6, into: 1.7,
    late: 20, turned: 40, beside: 1, says: 0.9, again: 0.25});

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * How a rule's effects let people come, go and move on foot.
 *
 * @param {Object[]} effects
 * @returns {Object} Person id → {walk: true} or {by: id}, and {slow: true} for one who hesitates
 */
export const waysOf = (effects) => {
    const ways = {};
    const slow = (effect) => (effect.slow ? {slow: true} : {});
    effects.forEach((effect) => {
        if (effect.do === 'teleport' && effect.character) {
            // How they come in goes before where to.
            ways[effect.character] = {...ways[effect.character], ...(effect.walk ? {walk: true, ...slow(effect)} : {})};
        } else if ((effect.do === 'show' || effect.do === 'hide') && effect.by) {
            ways[effect.target] = {...ways[effect.target], by: effect.by, ...slow(effect)};
        }
    });
    return ways;
};

/**
 * What a place is called when somebody walks there: as the scene names it, else the zone's own name; none for a start point,
 * for what the scene does not name (hide), and for a house rule's zone, which is named for the rule.
 *
 * @param {Object|null} scene The room.
 * @param {string} id
 * @returns {string} '' when it has no name to say
 */
export const placeCalled = (scene, id) => {
    const list = (key) => (scene && Array.isArray(scene[key]) ? scene[key] : []).filter(Boolean);
    const find = (key) => list(key).find((one) => String(one.id) === String(id));
    const own = find('places') || {};
    const ruled = list('houserules').some((rule) => String(rule.zone) === String(id));
    if (own.hide === true) {
        return '';
    }
    return String(own.name || (!ruled && (find('zones') || {}).name) || '');
};

/**
 * The walks of a room's people.
 *
 * @param {Object} env {path(from, to) → [[x, y, z]] without the first, or null; walkOn(person, dt, pace) → whether they are
 *     there; turn(person, yaw, dt) → whether they face it; bearing(person, point) → yaw; seen(point) → whether the visitor sees
 *     it; free(point) → whether nobody stands there; clear(person) →
 *     whether nobody is in the door they come in by; speaks(person) → whether they still say a line;
 *     talks(person) → whether the visitor talks
 *     to them; listen(person, dt); pose(person); settle(person, home) puts them
 *     at their post; fade(person, comes, seconds); show(person, visible)}
 * @returns {Object} {begin(person, how), end(person), step(person, dt)}
 */
export const createOnFoot = (env) => {
    /**
     * The way, found in the first frame of the walk: by then the room is as the rule has left it.
     *
     * @param {Object} person
     * @param {Object} walk
     */
    const plan = (person, walk) => {
        const found = flat(person.at, walk.goal) < 0.05 ? [] : env.path(person.at, walk.goal);
        const end = found && found.length ? found[found.length - 1] : person.at;
        const short = flat(end, walk.goal);
        if (!found || short > (walk.leaves ? FOOT.into : FOOT.apart)) {
            walk.jump = 0;
            return;
        }
        walk.path = short > 0.02 ? found.concat([walk.goal.slice()]) : found;
        const length = lengthOf([person.at].concat(walk.path));
        if (length > FOOT.far) {
            walk.jump = 0;
            return;
        }
        walk.pace = walk.slow ? FOOT.hesitant : Math.min(FOOT.fast, Math.max(FOOT.slow, length / FOOT.soon));
        walk.left = length / walk.pace + FOOT.late;
        if (walk.comes && walk.path.length) {
            person.facing = env.bearing(person, walk.path[0]);
            env.pose(person);
        }
    };

    /**
     * End a walk where it leads to.
     *
     * @param {Object} person
     */
    const end = (person) => {
        const walk = person.walk;
        if (walk) {
            person.walk = null;
            env.settle(person, walk.home);
        }
    };

    /**
     * One frame of somebody without a way: they look for one again, and else change place while the visitor looks elsewhere, at
     * the latest after a while.
     *
     * @param {Object} person
     * @param {Object} walk
     * @param {number} dt Seconds.
     */
    const jump = (person, walk, dt) => {
        walk.jump += dt;
        walk.look += dt;
        if (walk.look >= FOOT.again && !walk.path) {
            // A door may have opened meanwhile.
            const waited = walk.jump;
            Object.assign(walk, {jump: null, look: 0});
            plan(person, walk);
            if (walk.jump === null) {
                return;
            }
            walk.jump = waited;
        }
        if (walk.jump >= FOOT.unseen || !(env.seen(person.at) || (!walk.leaves && env.seen(walk.goal)))) {
            end(person);
        }
    };

    /**
     * Somebody comes in, once the one before them is out of the door: two who come by one door come one after the other.
     *
     * @param {Object} person
     * @param {Object} walk
     * @param {number} dt Seconds.
     * @returns {boolean} Whether they are in the room now.
     */
    const enter = (person, walk, dt) => {
        walk.held += dt;
        if (walk.held < FOOT.unseen && !env.clear(person)) {
            env.show(person, false);
            return false;
        }
        walk.held = null;
        env.show(person, true);
        env.fade(person, true, FOOT.step / (walk.slow ? FOOT.hesitant : FOOT.slow));
        return true;
    };

    /**
     * One frame at the end of the way; it may have ended a little short, when they went round someone.
     *
     * @param {Object} person
     * @param {Object} walk
     * @param {number} dt Seconds.
     */
    const arrive = (person, walk, dt) => {
        if (walk.leaves) {
            end(person);
            return;
        }
        if (flat(person.at, walk.goal) > 0.05) {
            walk.path = [walk.goal.slice()];
            return;
        }
        if (env.turn(person, walk.home.facing, dt)) {
            end(person);
        }
    };

    /**
     * One frame of a walk that has a way.
     *
     * @param {Object} person
     * @param {Object} walk
     * @param {number} dt Seconds.
     */
    const go = (person, walk, dt) => {
        const next = walk.path.find((point) => flat(point, person.at) > 0.05);
        if (!walk.off && next) {
            // They turn first, and set off once they look where they go.
            const want = env.bearing(person, next);
            env.turn(person, want, dt);
            walk.off = Math.abs(((want - person.facing + 540) % 360) - 180) < FOOT.turned;
            return;
        }
        // Someone stands on their place: they wait beside it for the last steps, and nothing else waits for that.
        walk.near = !walk.leaves && flat(person.at, walk.goal) < FOOT.beside && !env.free(walk.goal);
        if (walk.near) {
            env.turn(person, walk.home.facing, dt);
            return;
        }
        if (walk.leaves && !walk.fades && env.speaks(person) && lengthOf([person.at].concat(walk.path)) <= FOOT.says) {
            // They finish what they say before they step through.
            walk.off = false;
            env.listen(person, dt);
            return;
        }
        walk.left -= dt;
        if (!next || env.walkOn(person, dt, walk.pace)) {
            arrive(person, walk, dt);
            return;
        }
        if (walk.leaves && !walk.fades && lengthOf([person.at].concat(walk.path)) <= FOOT.step) {
            walk.fades = true;
            env.fade(person, false, FOOT.step / walk.pace);
        }
        if (walk.left <= 0) {
            walk.jump = 0;
        }
    };

    return {
        end: end,

        /**
         * Set somebody off who stands at their new post already.
         *
         * @param {Object} person
         * @param {Object} how {from: {at, facing}, home: {at, facing, seated, floor, seat}, goal ([x, y, z]: where the way
         *     ends), leaves, comes, slow}
         */
        begin(person, how) {
            Object.assign(person, {at: how.from.at.slice(), facing: how.from.facing, seated: false, near: 0});
            person.walk = {home: how.home, goal: how.goal.slice(), leaves: !!how.leaves, comes: !!how.comes,
                slow: !!how.slow, path: null, pace: 0,
                left: 0, blocked: 0, walks: false, off: !!how.comes, fades: false,
                near: false, jump: null, look: 0, held: how.comes ? 0 : null};
            env.pose(person);
            if (how.comes) {
                enter(person, person.walk, 0);
            }
        },

        /**
         * One frame.
         *
         * @param {Object} person Somebody on a walk.
         * @param {number} dt Seconds.
         */
        step(person, dt) {
            const walk = person.walk;
            walk.walks = false;
            if (walk.held !== null && !enter(person, walk, dt)) {
                return;
            }
            if (!walk.leaves && env.talks(person)) {
                // They stop for whoever talks to them, and turn to go on afterwards.
                walk.off = false;
                env.listen(person, dt);
                return;
            }
            if (!walk.path && walk.jump === null) {
                plan(person, walk);
            }
            if (walk.jump !== null) {
                jump(person, walk, dt);
            } else {
                go(person, walk, dt);
            }
        },
    };
};
