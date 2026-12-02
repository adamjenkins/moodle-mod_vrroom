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
 * Who drives a live room's shared actors (the cat, the people who walk between points): the lowest peer id in the
 * room that is driving now. A candidate that has sent no actor update for STALE ms is passed over for the next one,
 * so a driver that left without a word, or whose tab went to the background and stopped stepping, is replaced within
 * about a second by the same rule in every browser. This browser does not drive while its tab is hidden, nor for
 * STALE ms after it comes back (it follows the one that took over first, so nothing jumps), and a browser that has
 * only just come into the room passes nobody over yet.
 *
 * @module     vrroomruntime_builtin/live/driver
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How long (ms) without an actor update before a driver is passed over. */
export const STALE = 1000;
/**
 * @var {number} How long (ms) a browser whose frames are too slow lets a faster one take over before it drives anyway,
 *     when nobody else does.
 */
export const SLOW_GRACE = 2 * STALE;

/**
 * Choose the driver.
 *
 * @param {Object} o {self: this browser's peer id, hidden (its tab is hidden), backat (ms when it came back, 0: never
 *     away), peers: [{peerid, actorsat (ms of its last actor update, 0: none)}] (the others in the room), now (ms),
 *     joinedat (ms when this browser came into the room), slowsince (ms since when its frames are too slow, 0: not
 *     slow)}
 * @returns {string} The driver's peer id; '' when nobody drives (this tab hidden and nobody else).
 */
export const chooseDriver = (o) => {
    const settled = o.now - o.joinedat >= STALE;
    const selfready = !o.hidden && !(o.backat && o.now - o.backat < STALE);
    const slow = Number(o.slowsince) > 0;
    const candidates = [{peerid: o.self, me: true}].concat((o.peers || []).map((p) => ({peerid: p.peerid,
        actorsat: Number(p.actorsat) || 0}))).sort((a, b) => (a.peerid > b.peerid) - (a.peerid < b.peerid));
    let fallback = '';
    for (const c of candidates) {
        if (c.me) {
            if (selfready && !slow) {
                return c.peerid;
            }
            continue;
        }
        if (!settled || o.now - c.actorsat < STALE) {
            return c.peerid;
        }
        // Stale: passed over, but kept in mind when there is nobody else (this tab hidden).
        fallback = fallback || c.peerid;
    }
    // Too slow, and nobody drives in its place: after SLOW_GRACE ms (time for a faster browser to take over), the
    // lowest id of those left drives, slow or not, rather than nobody (every browser here too slow: the room would freeze).
    const alone = !(o.peers || []).length;
    if (selfready && slow && (alone || o.now - o.slowsince >= SLOW_GRACE) && (!fallback || o.self < fallback)) {
        return o.self;
    }
    return fallback;
};
