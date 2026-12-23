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
 * The rounds of a room's people, and the people who only live there: all that can be decided without drawing. characters.js
 * walks them, turns them and plays what is decided here.
 *
 * A round (routine {kind: 'patrol', points, pause, stops}) goes from point to point; stops[i] says what is done at points[i]:
 * {do: a motion of roundmoves.js or a gesture that needs no target, look: the id of a thing, a zone or a person, or
 * [x, y, z], pause: seconds}. All of it may be missing.
 *
 * Giving way: of two whose ways meet the later in the room's list waits; whoever stands is gone round. Nobody goes between two
 * who talk.
 *
 * Somebody with neither a dialogue nor a brain is silent; they may have a line in passing (passing), said once.
 *
 * In a live room the driver sends the number of the stop somebody works at in place of "pausing" (sentState()). The scene says
 * the rest. A browser that does not know such a number shows them standing there.
 *
 * @module     vrroomruntime_builtin/rounds
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {entryOf, lengthOf, needsTarget} from 'vrroomruntime_builtin/actions';
import {ROUND_ACTS} from 'vrroomruntime_builtin/roundmoves';

/** @var {number} The state sent for the first stop that has something to do; the next stops' follow (codec MAX_ACTOR_STATE). */
export const STOP_STATE = 3;

/** @var {number} Most points of a round. */
export const MOST_POINTS = 6;

/** @var {number} The longest line in passing (characters). */
export const PASSING_MOST = 200;

/** @var {number} How near (m) the visitor comes for a line in passing. */
export const PASSING_NEAR = 3;

/** @var {number} How often (s) somebody out of sight is moved on. */
export const COARSE = 0.25;

/** @var {number} The longest (s) one waits for another on a round, and how long after that they go on regardless. */
export const PATIENCE = 3;

/**
 * An act on a round (ms): it begins this long after they came to stand (settle), rests between two (rest, and half as long as
 * the act took), is not begun for less than this (least), and lets go this long before they walk on (soft).
 */
export const ACT = Object.freeze({settle: 500, rest: 1500, least: 1500, soft: 400});

/**
 * Who is drawn: anybody within near (m), else whoever is within this much of the picture's half width and height, however far
 * off. Further off than far (m) they still move in every frame, but their face and the like only in every few (every).
 */
export const SIGHT = Object.freeze({far: 25, every: 3, near: 3, side: 1.35, up: 1.6});

/**
 * Two who walk meet when they come within close (m) of each other in the next soon seconds: so short that the one who goes first
 * is past the other before that one's patience ends.
 */
const MEET = Object.freeze({close: 0.75, soon: 1.2});

/**
 * Somebody who stands is in the way when it goes by nearer than this (close, m; the paths go round people already, and a table
 * beside them may leave no more) in the next bit of it (ahead, m). One who comes this near (last, m) to a point where somebody
 * stands stops there.
 */
const STAND = Object.freeze({close: 0.5, ahead: 2, last: 1.2});

/**
 * A talk in the way: seen this far ahead (m); one this near its line steps out of it; gone round an end this far off (round), and
 * never nearer to it than clear: more than what stops a walker before a visitor (characters.js YIELD).
 */
const TALK = Object.freeze({ahead: 1.2, out: 0.35, round: 1, clear: 0.85});

/** @var {number} People on floors further apart than this (m) do not meet. */
const STOREY = 1.5;

/** @var {number} A thing's place is mostly its foot: whoever does not bend to it looks at least this high above their own (m). */
const LEAST_LOOK = 0.6;

const isPoint = (p) => Array.isArray(p) && p.length === 3 && p.every((v) => Number.isFinite(Number(v)));

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * Whether somebody has nothing to talk about: neither a script nor a brain.
 *
 * @param {Object} data The character.
 * @returns {boolean}
 */
export const isSilent = (data) => !data.dialogue && !data.brain;

/**
 * The line somebody says in passing.
 *
 * @param {Object} data The character.
 * @returns {string} '' for none
 */
export const passingLine = (data) => (isSilent(data) && typeof data.passing === 'string'
    ? Array.from(data.passing.trim()).slice(0, PASSING_MOST).join('') : '');

/**
 * Whether a line in passing is said now.
 *
 * @param {Object} now {far (m, how far off the visitor is), up (m, between their floors), seen (whether they are in the
 *     picture), busy (somebody talks, or a caption stands), said (they have said it before)}
 * @returns {boolean}
 */
export const passes = (now) => !now.said && !now.busy && now.seen && now.far <= PASSING_NEAR && Math.abs(now.up) < STOREY;

/**
 * Whether something can be done on a round.
 *
 * @param {*} id
 * @returns {boolean}
 */
export const isAct = (id) => {
    if (typeof id !== 'string') {
        return false;
    }
    const entry = entryOf('gesture', id);
    return Object.prototype.hasOwnProperty.call(ROUND_ACTS, id) || (!!entry && entry.listed !== false && !needsTarget(id));
};

/**
 * What is done at one point.
 *
 * @param {Object|null} stop {do, look, pause}
 * @returns {Object|null} {act ('' for none), ms (how long it takes), look (an id, a point or null), pause (s or null)}
 */
const stopOf = (stop) => {
    if (!stop || typeof stop !== 'object') {
        return null;
    }
    const act = isAct(stop.do) ? stop.do : '';
    const pause = typeof stop.pause === 'number' && stop.pause >= 0 ? stop.pause : null;
    let look = null;
    if (isPoint(stop.look)) {
        look = stop.look.map(Number);
    } else if (typeof stop.look === 'string' && stop.look) {
        look = stop.look;
    }
    return act || look || pause !== null ? {act: act, ms: act ? lengthOf(act) || ROUND_ACTS[act].ms : 0, look: look, pause: pause}
        : null;
};

/**
 * A round as it is walked.
 *
 * @param {Object|null} routine The character's.
 * @returns {Object|null} {points: [[x, y, z]], stops: [stopOf()], pause (s)}; null for no round
 */
export const roundOf = (routine) => {
    if (!routine || routine.kind !== 'patrol' || !Array.isArray(routine.points)) {
        return null;
    }
    const stops = Array.isArray(routine.stops) ? routine.stops : [];
    // Together, so that a point that is none does not move the others' stops.
    const kept = routine.points.map((point, i) => ({point: point, stop: stopOf(stops[i])}))
        .filter(({point}) => Array.isArray(point) && point.length === 3);
    return kept.length < 2 ? null : {points: kept.map(({point}) => point.map(Number)), stops: kept.map(({stop}) => stop),
        pause: Math.max(0, Number(routine.pause) || 6)};
};

/**
 * How long somebody stays at a point.
 *
 * @param {Object} round roundOf()
 * @param {number} index The point's.
 * @returns {number} s
 */
export const pauseAt = (round, index) => {
    const stop = round.stops[index];
    return stop && stop.pause !== null ? stop.pause : round.pause;
};

/**
 * The state the driver of a live room sends for somebody on a round.
 *
 * @param {number} state characters.js STATES
 * @param {number} pausing STATES.pausing
 * @param {Object} round {stops, here (the point they stand at, -1 for none)}
 * @returns {number}
 */
export const sentState = (state, pausing, round) => {
    const stop = state === pausing && round.here >= 0 && round.here < MOST_POINTS ? round.stops[round.here] : null;
    return stop && (stop.act || stop.look) ? STOP_STATE + round.here : state;
};

/**
 * What a state from the driver says: the point somebody pauses at.
 *
 * @param {number} st The state sent.
 * @param {number} pausing characters.js STATES.pausing
 * @param {number[][]} points The round's points.
 * @param {number[]} at Where they are.
 * @returns {number} -1: they do not pause
 */
export const pausesAt = (st, pausing, points, at) => {
    if (st >= STOP_STATE) {
        return st - STOP_STATE < points.length ? st - STOP_STATE : -1;
    }
    return st === pausing ? points.reduce((best, p, i) => (flat(p, at) < flat(points[best], at) ? i : best), 0) : -1;
};

/**
 * Where a thing or a place of the room is to be looked at. (A person may walk: characters.js looks where they are.)
 *
 * @param {string|number[]} ref An id, or a point.
 * @param {Object} scene {interactables, zones}
 * @param {number[]} feet Of the one who looks.
 * @param {boolean} low Whether they bend to it.
 * @returns {number[]|null} [x, y, z], or null: the room has no such thing
 */
export const lookPoint = (ref, scene, feet, low = false) => {
    if (isPoint(ref)) {
        return ref.map(Number);
    }
    const find = (key, place) => (Array.isArray(scene && scene[key]) ? scene[key] : [])
        .find((one) => one && String(one.id) === String(ref) && isPoint(one[place]));
    const thing = find('interactables', 'position');
    if (thing) {
        const at = thing.position.map(Number);
        return low ? at : [at[0], Math.max(at[1], feet[1] + LEAST_LOOK), at[2]];
    }
    const zone = find('zones', 'center');
    return zone ? zone.center.map(Number) : null;
};

/**
 * What becomes of an act in this frame.
 *
 * @param {Object} t The round: {acting (when the act playing is over, 0 for none), again (when the next may begin), times (how
 *     many there were in this pause), until (when they walk on)}; times in ms
 * @param {Object} stop stopOf()
 * @param {number} nowms
 * @returns {string} 'start', 'end' (let go of it) or ''
 */
export const actStep = (t, stop, nowms) => {
    if (nowms < t.acting) {
        return nowms >= t.until - ACT.soft ? 'end' : '';
    }
    // The first is worth beginning if it cannot be ended; another only when there is time for all of it.
    const needs = t.times ? stop.ms : Math.min(stop.ms, ACT.least);
    return stop.act && nowms >= t.again && t.until - nowms >= needs ? 'start' : '';
};

/**
 * When the act after this one may begin.
 *
 * @param {number} nowms When this one begins.
 * @param {number} ms How long it takes.
 * @returns {number}
 */
export const nextAct = (nowms, ms) => nowms + ms * 1.5 + ACT.rest;

/**
 * Whether two come too near to each other as they go now.
 *
 * @param {Object} me {x, y, z, vx, vz (m/s)}
 * @param {Object} other The same.
 * @returns {boolean}
 */
export const meet = (me, other) => {
    const px = other.x - me.x;
    const pz = other.z - me.z;
    const vx = other.vx - me.vx;
    const vz = other.vz - me.vz;
    const speed = vx * vx + vz * vz;
    const nearing = -(px * vx + pz * vz);
    if (Math.abs(other.y - me.y) >= STOREY || speed < 1e-6 || nearing <= 0) {
        return false;
    }
    const t = Math.min(MEET.soon, nearing / speed);
    return Math.hypot(px + vx * t, pz + vz * t) < MEET.close;
};

/**
 * Who gives way: whether somebody on a round waits for others who walk. The later in the room's list does.
 *
 * @param {Object} me {order (the place in the room's list), x, y, z, vx, vz (as they would go on now)}
 * @param {Object[]} others The same of the others; whoever stands has no speed. An order below 0 goes before everybody.
 * @returns {boolean}
 */
export const givesWay = (me, others) => others.some((other) => (other.vx !== 0 || other.vz !== 0) && other.order < me.order
    && meet(me, other));

/**
 * How far a point is from the line between two people.
 *
 * @param {number[]} at
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number} m
 */
const fromLine = (at, a, b) => {
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const long = dx * dx + dz * dz;
    const t = long > 0 ? Math.max(0, Math.min(1, ((at[0] - a[0]) * dx + (at[2] - a[2]) * dz) / long)) : 0;
    return Math.hypot(at[0] - a[0] - dx * t, at[2] - a[2] - dz * t);
};

/**
 * Which side of the line from a to b a point is on.
 *
 * @param {number[]} a
 * @param {number[]} b
 * @param {number[]} p
 * @returns {number} Its sign says it; 0: on the line
 */
const sideOf = (a, b, p) => (b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]);

/**
 * Whether a straight step goes over the line between two who talk. Up to their line counts; along it does not: there one of the
 * two is in the way, not their talk.
 *
 * @param {number[]} from
 * @param {number[]} to
 * @param {number[]} a
 * @param {number[]} b
 * @returns {boolean}
 */
const cuts = (from, to, a, b) => {
    const before = sideOf(a, b, from);
    return before !== 0 && before * sideOf(a, b, to) <= 0 && sideOf(from, to, a) * sideOf(from, to, b) <= 0;
};

/**
 * Whether somebody who steps aside would come between two who talk.
 *
 * @param {number[]} at Where the walker is.
 * @param {number[]} to Where the step ends.
 * @param {number[][]} talk The feet of the two.
 * @returns {boolean}
 */
export const stepsBetween = (at, to, [a, b]) => Math.abs(a[1] - at[1]) < STOREY
    && (fromLine(to, a, b) < TALK.out || cuts(at, to, a, b));

/**
 * Whether a way goes between two who talk, in its next bit.
 *
 * @param {number[]} at Where the walker is.
 * @param {number[][]} path The way from there.
 * @param {number[][]} talk The feet of the two.
 * @returns {number} The index of the point of the way it goes to as it does; -1: it does not, or the walker stands between them
 *     already, and walks out
 */
export const betweenThem = (at, path, [a, b]) => {
    if (Math.abs(a[1] - at[1]) >= STOREY || fromLine(at, a, b) < TALK.out) {
        return -1;
    }
    let left = TALK.ahead;
    let from = at;
    for (let i = 0; i < path.length && left > 0; i++) {
        const long = flat(from, path[i]);
        const k = long > left ? left / long : 1;
        const to = [from[0] + (path[i][0] - from[0]) * k, 0, from[2] + (path[i][2] - from[2]) * k];
        if (cuts(from, to, a, b)) {
            return i;
        }
        left -= long;
        from = path[i];
    }
    return -1;
};

/**
 * Whether somebody who stands is in the next bit of a way. Not one the walker touches already (they walk apart), nor one at its
 * very end (isTaken()).
 *
 * @param {number[]} at Where the walker is.
 * @param {number[][]} path The way from there.
 * @param {number[]} other The feet of the one who stands.
 * @returns {boolean}
 */
export const inTheWay = (at, path, other) => {
    if (!path.length || Math.abs(other[1] - at[1]) >= STOREY || flat(other, at) < STAND.close
            || flat(other, path[path.length - 1]) < STAND.close) {
        return false;
    }
    let left = STAND.ahead;
    let from = at;
    for (let i = 0; i < path.length && left > 0; i++) {
        const long = flat(from, path[i]);
        const k = long > left ? left / long : 1;
        const to = [from[0] + (path[i][0] - from[0]) * k, 0, from[2] + (path[i][2] - from[2]) * k];
        if (fromLine(other, from, to) < STAND.close) {
            return true;
        }
        left -= long;
        from = path[i];
    }
    return false;
};

/**
 * Whether somebody stands already where a walker is about to stop: then the walker stops here, beside them.
 *
 * @param {number[]} at Where the walker is.
 * @param {number[][]} path The way from there.
 * @param {number[]} other The feet of the one who stands.
 * @returns {boolean}
 */
export const isTaken = (at, path, other) => path.length > 0 && Math.abs(other[1] - at[1]) < STOREY
    && flat(other, path[path.length - 1]) < STAND.close && flat(at, path[path.length - 1]) < STAND.last;

/**
 * Whether one can walk straight from one point to another.
 *
 * @param {number[]} from
 * @param {number[]} to
 * @param {Function} canStand (point) → boolean
 * @returns {boolean}
 */
const isFree = (from, to, canStand) => {
    const steps = Math.max(1, Math.ceil(flat(from, to) / 0.3));
    for (let i = 1; i <= steps; i++) {
        if (!canStand(from.map((v, axis) => v + (to[axis] - v) * i / steps))) {
            return false;
        }
    }
    return true;
};

/**
 * The way round one of two who talk: from the walker's side in a bow behind their back, and on from there.
 *
 * @param {number[]} at Where the walker is.
 * @param {number[]} end The feet of the one gone round.
 * @param {number[]} other The feet of the other.
 * @param {Function} canStand (point) → boolean
 * @param {Function} onward (point) → the way on from there [[x, y, z]]
 * @returns {number[][]|null} null: no room, or the way on goes between them or too near
 */
const roundEnd = (at, end, other, canStand, onward) => {
    const long = flat(end, other);
    const out = [(end[0] - other[0]) / long, (end[2] - other[2]) / long];
    // Square to their line, on the walker's side.
    const side = (at[0] - end[0]) * -out[1] + (at[2] - end[2]) * out[0] < 0 ? -1 : 1;
    const bow = [0, 1, 2, 3, 4].map((i) => {
        const along = Math.cos(i * Math.PI / 4) * TALK.round * side;
        const back = Math.sin(i * Math.PI / 4) * TALK.round;
        return [end[0] - out[1] * along + out[0] * back, at[1], end[2] + out[0] * along + out[1] * back];
    });
    const isClear = (from, to) => fromLine(end, from, to) >= Math.min(TALK.clear, flat(from, end) - 0.01)
        && !cuts(from, to, end, other);
    // The first points are left out where the way to a later one is clear.
    const first = Math.max(0, [0, 1, 2].filter((i) => isClear(at, bow[i])).pop() || 0);
    const way = [];
    let from = at;
    for (let i = first; i < bow.length; i++) {
        if (!isFree(from, bow[i], canStand)) {
            return null;
        }
        way.push(bow[i]);
        from = bow[i];
        // From behind their back on, the way may be clear.
        const rest = i < 2 ? [] : onward(from);
        if (rest.length && isClear(bow[i], rest[0]) && rest.every((p, k) => !k || isClear(rest[k - 1], p))) {
            return way.concat(rest);
        }
    }
    return null;
};

/**
 * The way round two who talk: behind the back of the nearer one there is room behind. Only the bow round them is tried with
 * canStand(), which is dear; the way on from there is the room's own (onward).
 *
 * @param {number[]} at Where the walker is.
 * @param {number[]} then The point beyond their line that the walker goes to.
 * @param {number[][]} talk The feet of the two.
 * @param {Function} canStand (point) → boolean
 * @param {Function} [onward] (point) → the way on from there [[x, y, z]]; straight to then without it
 * @returns {number[][]|null} null: no way round, so wait
 */
export const roundTalk = (at, then, [a, b], canStand, onward = () => [then]) => {
    if (flat(a, b) < 0.05 || fromLine(then, a, b) < TALK.out) {
        return null;
    }
    const ends = flat(b, at) < flat(a, at) ? [[b, a], [a, b]] : [[a, b], [b, a]];
    return roundEnd(at, ...ends[0], canStand, onward) || roundEnd(at, ...ends[1], canStand, onward);
};

/**
 * Where somebody steps aside to: to their right, else to their left.
 *
 * @param {number[]} at
 * @param {number} facing Their yaw (degrees, as an item's rotation y).
 * @param {number} far How far (m).
 * @param {Function} canStand (point) → boolean
 * @returns {number[]|null} null: no room on either side
 */
export const asideOf = (at, facing, far, canStand) => {
    const yaw = facing * Math.PI / 180;
    return [1, -1].map((s) => [at[0] + s * Math.cos(yaw) * far, at[1], at[2] - s * Math.sin(yaw) * far])
        .find((p) => canStand(p)) || null;
};

/**
 * Whether somebody is worth drawing.
 *
 * @param {number} far How far off they are (m).
 * @param {Object} seen Their middle in the picture: {x, y (-1 to 1 within it), z (over 1: behind the view)}
 * @returns {boolean}
 */
export const inSight = (far, seen) => far <= SIGHT.near || (seen.z < 1 && Math.abs(seen.x) < SIGHT.side
    && Math.abs(seen.y) < SIGHT.up);
