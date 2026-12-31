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
 * How a tour's guide gets to a stop (tour.js for one visitor, tourcrew.js for a whole live room): it finds the way once it is
 * known where to stand there, waits for those who come on foot, and looks for another way when it is stopped.
 *
 * A walk is a plain object {guide (characters.js guideOf()), data (the character), tour (tourOf()), stop, line, way, sought,
 * looked, stood, tried, stuck, waits}: the caller keeps its own things on it too.
 *
 * @module     vrroomruntime_builtin/tourwalk
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {LEAD, paceWith} from 'vrroomruntime_builtin/lead';

/**
 * How it walks: its pace when it carries (m/s), and running (tour.pace): on stairs slower (stairs: up or down more than steep of
 * the next look-ahead metres, looked at every so many), and the last metres to a stop slower and slower (easing, so many 1/s);
 * stopped on its way for stuck (s) it looks for another way, once, and then
 * speaks from where it is; it stands still at most look (s) while where to stand at the next stop is still being worked out: a
 * busy computer gets little of that done a frame.
 */
export const WALK = Object.freeze({pace: 1.35, run: 3.2, stairs: 1.8, steep: 0.15, ahead: 2, every: 0.3, easing: 1.2,
    stuck: 8, look: 1});

/**
 * How steep the floor is over the next metres of a way, or right at the feet (the last steps of a stair): up and down, m a metre.
 *
 * @param {number[]} at
 * @param {number[][]} path
 * @param {Function} floorAt (x, z, y) → the floor's height near y, or null.
 * @returns {number}
 */
const steepness = (at, path, floorAt) => {
    let here = at;
    let climbs = 0;
    let gone = 0;
    let first = 0;
    for (const to of path) {
        const flat = Math.hypot(to[0] - here[0], to[2] - here[2]);
        for (let left = flat; left > 0.01 && gone < WALK.ahead; left -= WALK.every) {
            const share = Math.min(1, WALK.every / left);
            const x = here[0] + (to[0] - here[0]) * share;
            const z = here[2] + (to[2] - here[2]) * share;
            const floor = floorAt(x, z, here[1]);
            const y = Number.isFinite(floor) ? floor : here[1];
            climbs += Math.abs(y - here[1]);
            gone += Math.min(left, WALK.every);
            first = here === at ? climbs / gone : first;
            here = [x, y, z];
        }
        if (gone >= WALK.ahead) {
            break;
        }
    }
    return gone > 0 ? Math.max(first, climbs / gone) : 0;
};

/**
 * How fast a guide who runs goes now.
 *
 * @param {number[]} at Its feet.
 * @param {number[][]} path The way still before it, [[x, y, z]].
 * @param {Function|null} [floorAt] (x, z, y) → the floor's height near y, or null: a stair between two corners of the way.
 * @returns {number} m/s
 */
export const runningPace = (at, path, floorAt = null) => {
    let left = 0;
    let climbs = 0;
    let near = 0;
    let from = at;
    path.forEach((to) => {
        const flat = Math.hypot(to[0] - from[0], to[2] - from[2]);
        if (left < WALK.ahead) {
            // Of a long piece only what comes next.
            const share = flat > 0 ? Math.min(1, (WALK.ahead - left) / flat) : 1;
            climbs += Math.abs(to[1] - from[1]) * share;
            near += flat * share;
        }
        left += flat;
        from = to;
    });
    const steep = Math.max(near > 0 ? climbs / near : 0, floorAt ? steepness(at, path, floorAt) : 0);
    const most = steep > WALK.steep ? WALK.stairs : WALK.run;
    return Math.min(most, WALK.pace + left * WALK.easing);
};

/**
 * The lines of a stop in the order they are said: its own, and up to three by first replies on the way to the next stop, or to
 * the end.
 *
 * @param {Object} lines The dialogue's lines.
 * @param {Object} tour tourOf()
 * @param {number} stop
 * @returns {string[]} Line ids.
 */
export const stopLines = (lines, tour, stop) => {
    const next = tour.stops[stop + 1] ? tour.stops[stop + 1].line : null;
    const found = [tour.stops[stop].line];
    while (found.length < 4) {
        const [first] = ((lines[found[found.length - 1]] || {}).replies || []);
        if (!first || typeof first.next !== 'string' || first.next === next || !lines[first.next] || found.includes(first.next)) {
            break;
        }
        found.push(first.next);
    }
    return found;
};

/**
 * The guide's walks of a room.
 *
 * @param {Object} env {showing (tourride.js createShowing()) or null, changed(walk) (it is stuck, or no longer)}
 * @returns {Object} {setOut(walk, stop), prepare(walk, first), go(walk, dt, sees) → whether it is there, or as near as it gets}
 */
export const createTourWalk = (env) => {
    const lineOf = (walk) => walk.data.dialogue.lines[walk.tour.stops[walk.stop].line] || {};
    const goalOf = (walk) => walk.tour.stops[walk.stop].at || lineOf(walk).point;

    /**
     * Find the way to the stop, once it is known where to stand there; after WALK.look that is worked out at once.
     *
     * @param {Object} walk
     * @param {number} dt Seconds.
     * @returns {boolean} false while that is still being looked for
     */
    const seek = (walk, dt) => {
        const shows = walk.tour.stops[walk.stop].at ? null : walk.guide.target(lineOf(walk).point);
        walk.looked += dt;
        if (shows && env.showing && walk.looked < WALK.look && !env.showing.ready(shows)) {
            return false;
        }
        walk.sought = true;
        walk.way = walk.guide.wayTo(goalOf(walk));
        walk.stuck = !walk.way;
        env.changed(walk);
        return true;
    };

    return {
        setOut(walk, stop) {
            Object.assign(walk, {stop: stop, line: walk.tour.stops[stop].line, way: null, sought: false, looked: 0, stood: 0,
                tried: false, stuck: false, waits: false});
        },

        /**
         * Begin to look for where to stand at each stop from one on.
         *
         * @param {Object} walk
         * @param {number} first
         */
        prepare(walk, first) {
            if (!env.showing) {
                return;
            }
            env.showing.forget();
            let from = walk.guide.at();
            walk.tour.stops.slice(first).filter((stop) => !stop.at).forEach((stop) => {
                const shows = walk.guide.target((walk.data.dialogue.lines[stop.line] || {}).point);
                if (shows) {
                    env.showing.prepare(shows, from);
                    from = shows;
                }
            });
        },

        /**
         * Walk on for a frame.
         *
         * @param {Object} walk
         * @param {number} dt Seconds.
         * @param {Function|null} sees (way) → {gap (m), pace (m/s), ahead} of those who come on foot; null when it carries them
         * @returns {boolean}
         */
        go(walk, dt, sees) {
            if (!walk.sought && !seek(walk, dt)) {
                walk.guide.stand(dt);
                return false;
            }
            if (!walk.way) {
                return true;
            }
            const seen = sees ? sees(walk.way) : {gap: 0, ahead: false};
            if (sees && !seen.ahead && seen.gap > (walk.waits ? LEAD.near : LEAD.behind)) {
                // They are behind: it stands, turns to them and beckons, once, and waits as long as they like.
                walk.guide.wait(!walk.waits, dt);
                walk.waits = true;
                return false;
            }
            walk.waits = false;
            const at = walk.guide.at();
            const carries = walk.tour.pace === 'run' ? runningPace(at, walk.way.path, walk.guide.floor) : WALK.pace;
            const there = walk.guide.walk(walk.way, dt, sees ? paceWith(seen.pace, seen.gap, seen.ahead) : carries);
            const now = walk.guide.at();
            walk.stood = Math.hypot(now[0] - at[0], now[2] - at[2]) > 0.001 ? 0 : walk.stood + dt;
            if (!there && walk.stood > WALK.stuck) {
                walk.way = walk.tried ? null : walk.guide.wayTo(goalOf(walk));
                walk.stuck = walk.tried || !walk.way;
                walk.tried = true;
                walk.stood = 0;
                env.changed(walk);
            }
            return there;
        },
    };
};
