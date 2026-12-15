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
 * Who drives a live room's shared actors (the cat, the people who walk between points) and its world (live/worldsync):
 * a teacher previewing first, then the lowest peer id in the room that is driving now (so a student who rejoins cannot
 * take the room from the teacher; REVIEW-rods-readiness-2026-12-15, stage 1). A student already driving keeps the room
 * from one who joins after (incumbentChoice(): ids decide only among those not driving yet), and through a pause of its
 * messages shorter than INCUMBENT_STALE (a stalled frame: never two drivers meanwhile). A candidate that has sent no actor
 * update for STALE ms is passed over for the next one, and a student driving that has sent none for INCUMBENT_STALE ms
 * (left without a word) is replaced by the same rule in every browser; one whose tab went to the background, or that
 * turned slow, says so (aw) and is passed over at once. This browser does not drive while its tab is hidden, nor for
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
 * @var {number} How long (ms) a student already driving may go without a word before another student takes the room
 *     from them: longer than STALE, so a stalled frame or two (a busy phone, a headset, a slow page: about a second seen
 *     on the site) does not hand the room over and back with two drivers meanwhile; a driver that stops says so (aw) and
 *     is passed over at once.
 */
export const INCUMBENT_STALE = 3 * STALE;

/** @var {number} Frames slower than this (ms, averaged) make a browser slow. */
export const SLOW_ENTER = 200;
/** @var {number} A slow browser is fast again only when its frames (averaged) are quicker than this (ms). */
export const SLOW_LEAVE = 120;
/** @var {number} How long (ms) the average must stay past either bound before the flag changes. */
export const SLOW_DWELL = 3000;

/**
 * Whether this browser's frames are too slow to drive a shared room well, without flapping: the frame time is averaged
 * over about a second; the flag turns on when the average has stayed above SLOW_ENTER for SLOW_DWELL ms, and off only
 * when it has stayed below SLOW_LEAVE as long (a browser hovering about one bound keeps its flag).
 *
 * @returns {Object} {sample(dtms, now): boolean (the flag after this frame), slow(): boolean}
 */
export const createSlowMeter = () => {
    let avg = 0;
    let slow = false;
    let since = 0;
    return {
        sample(dtms, now) {
            const d = Math.max(0, Number(dtms) || 0);
            avg = avg ? avg + (d - avg) * Math.min(1, d / 1000) : d;
            const past = slow ? avg < SLOW_LEAVE : avg > SLOW_ENTER;
            if (!past) {
                since = 0;
            } else if (!since) {
                since = now;
            } else if (now - since >= SLOW_DWELL) {
                slow = !slow;
                since = 0;
            }
            return slow;
        },
        slow: () => slow,
    };
};

/**
 * This browser's own choice when its turn comes in the ranking: itself (a teacher: teacherChoice()), or '' to pass.
 * Slow frames give way to a faster browser of the same rank only: a teacher previewing drives slow or not (the rank is
 * why the room is theirs; a slow student would otherwise keep it, rods walk 2026-12-15).
 *
 * @param {Object} c the candidate (this browser)
 * @param {Object} o chooseDriver()'s argument
 * @param {boolean} selfready this browser may drive now
 * @param {boolean} slow its frames are too slow
 * @returns {string} the driver's peer id, or '' to pass over itself
 */
const selfChoice = (c, o, selfready, slow) => {
    if (!selfready || (slow && c.kind !== 'preview')) {
        return '';
    }
    return c.kind === 'preview' ? teacherChoice(o) : incumbentChoice(o) || c.peerid;
};

/**
 * A student already driving keeps the room from a student who is not (yet): a newcomer with a lower id does not take
 * it from them, for it would drive from a world it may not have caught up with (stage 5, 2026-12-15: two students
 * joined near-together, the driver flipped, and the carrier's log snapped back to the woodpile on the new driver's
 * page). Peer ids decide only among those not driving.
 * @param {Object} o chooseDriver()'s argument
 * @returns {string} the student driving now (the lowest id of them), or '' for none (or this browser drives)
 */
const incumbentChoice = (o) => {
    if (o.driving) {
        return '';
    }
    // Given INCUMBENT_STALE, not STALE: a second's pause of a driving student's messages is a stalled frame, not a
    // driver gone (take4 round 8: the room went over and back with two drivers for half a second).
    const driving = (o.peers || []).filter((p) => p.kind !== 'preview' && Number(p.actorsat) > 0
        && o.now - Number(p.actorsat) < INCUMBENT_STALE).map((p) => p.peerid).sort();
    return driving.length ? driving[0] : '';
};

/**
 * A teacher previewing who may drive: itself, unless a student still drives (its world fresh) and it does not yet:
 * then it waits for that student to stop, so there are never two drivers (the student stops on seeing it ready).
 *
 * @param {Object} o chooseDriver()'s argument
 * @returns {string} the driver's peer id
 */
const teacherChoice = (o) => {
    const student = o.driving ? null
        : (o.peers || []).find((p) => p.kind !== 'preview' && o.now - (Number(p.actorsat) || 0) < STALE);
    return student ? student.peerid : o.self;
};

/**
 * Choose the driver.
 *
 * @param {Object} o {self: this browser's peer id, selfkind ('preview': a teacher previewing; else a student), hidden
 *     (its tab is hidden), backat (ms when it came back, 0: never away), peers: [{peerid, kind, actorsat (ms of its last
 *     actor update, 0: none), ready (a teacher previewing whose state says it is ready to drive: rd)}] (the others in
 *     the room), now (ms),
 *     joinedat (ms when this browser came into the room), slowsince (ms since when its frames are too slow, 0: not
 *     slow), driving (this browser drove the room at the last choice)}
 * @returns {string} The driver's peer id; '' when nobody drives (this tab hidden and nobody else).
 */
export const chooseDriver = (o) => {
    const settled = o.now - o.joinedat >= STALE;
    const selfready = !o.hidden && !(o.backat && o.now - o.backat < STALE);
    const slow = Number(o.slowsince) > 0;
    // A teacher previewing before the students, then by peer id: the same order in every browser.
    const rank = (c) => (c.kind === 'preview' ? 0 : 1);
    const others = (o.peers || []).map((p) => ({peerid: p.peerid, kind: p.kind, actorsat: Number(p.actorsat) || 0,
        ready: p.kind === 'preview' && p.ready === true}));
    const candidates = [{peerid: o.self, kind: o.selfkind, me: true}].concat(others).sort((a, b) => rank(a) - rank(b)
        || (a.peerid > b.peerid) - (a.peerid < b.peerid));
    let fallback = '';
    for (const c of candidates) {
        if (c.me) {
            const mine = selfChoice(c, o, selfready, slow);
            if (mine) {
                return mine;
            }
            continue;
        }
        if (c.ready) {
            // A teacher ready to drive: the room is theirs at once, before their first world message.
            return c.peerid;
        }
        if (!settled || o.now - c.actorsat < STALE) {
            return c.peerid;
        }
        // Stale: passed over, but kept in mind when there is nobody else (this tab hidden).
        fallback = fallback || c.peerid;
    }
    // Too slow, and nobody drives in its place: the lowest id of those left drives, slow or not, rather than nobody
    // (every browser here too slow: the room would freeze).
    // A slow driver keeps the room until someone fresher drives (none of the others is driving: no gap, no hand-over to
    // nobody); a slow follower waits SLOW_GRACE for one first.
    const alone = !(o.peers || []).length;
    const keep = alone || o.driving || o.now - o.slowsince >= SLOW_GRACE;
    if (selfready && slow && keep && (!fallback || o.self < fallback)) {
        return o.self;
    }
    return fallback;
};
