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
 * The numbers of a narrow canal lock: water, paddles, gates and a boat.
 *
 * Metres, seconds; x along the lock from the upper pound to the lower one, 0 at the top gate; heights from the lower pound's water
 * (dev-docs phenomena/facts/12-canal-lock.md).
 *
 * @module     vrroomsim_phenomena/canallock/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'way', min: 0, max: 1, step: 1, start: 0},
    {id: 'rise', min: 1.8, max: 3.6, step: 0.1, start: 2.4},
    {id: 'opening', min: 0.1, max: 0.6, step: 0.05, start: 0.3},
    {id: 'byhand', min: 0, max: 1, step: 1, start: 0},
    {id: 'toppaddles', min: 0, max: 1, step: 1, start: 0},
    {id: 'gatepaddles', min: 0, max: 1, step: 1, start: 0},
    {id: 'topgate', min: 0, max: 1, step: 1, start: 0},
    {id: 'bottompaddles', min: 0, max: 1, step: 1, start: 0},
    {id: 'bottomgates', min: 0, max: 1, step: 1, start: 0},
];

const G = 9.80665;
/** How much of an opening the water uses. */
const USES = 0.6;

/** The chamber, the ledge under the top gate (its length, and how far its top is below the upper water), the shut leaves' angle. */
export const LOCK = {length: 22.5, wide: 2.2, cill: 1.5, under: 1, mitre: 18};
/** The opening of a paddle in the top gate: its middle above the cill, and half its height; so far below the upper water it is. */
export const HOLE = {middle: 0.35, half: 0.275};
const JET = LOCK.under - HOLE.middle;
/** The lock's water covers it, with a hand's breadth to spare, when it is so far below the upper water. */
const COVERED = JET - HOLE.half - 0.075;

/** The boat, and the water it pushes away (m3). */
export const BOAT = {length: 17.4, wide: 2.08, draught: 0.6, water: 20};

const AREA = LOCK.length * LOCK.wide;

/** One bottom leaf, from its hinge to where the two meet. */
export const LEAF = LOCK.wide / 2 / Math.cos(LOCK.mitre * Math.PI / 180);

/** Where the boat lies in the chamber (its middle): clear of the ledge and of the leaves' way. */
const IN = (LOCK.cill + LOCK.length - LEAF) / 2;
/** And in the upper and the lower pound. */
const ABOVE = -11.5;
const BELOW = LOCK.length + 9.5;

/** How long a gate takes, with a moment of rest before and after it moves, and how long the boat takes, s. */
const GATE = 25;
const PAUSE = 3;
const SAIL = 70;

/** How much faster than in truth it is shown. */
const FAST = 15;

/**
 * How long a lock takes to fill or to empty.
 *
 * @param {number} area Of the chamber.
 * @param {number} rise
 * @param {number} opening Of the paddles.
 * @param {number} [g]
 * @returns {number}
 */
export const fills = (area, rise, opening, g = G) => 2 * area * Math.sqrt(rise) / (USES * opening * Math.sqrt(2 * g));

/**
 * What is still to go, after some time with open paddles.
 *
 * @param {number} from The difference of the levels at first.
 * @param {number} t
 * @param {number} opening
 * @returns {number} m
 */
export const left = (from, t, opening) => from * Math.max(0, 1 - t / fills(AREA, from, opening)) ** 2;

// Up: the paddles in the ground alone, half of the opening, until the water covers those in the gate (by then the lock is more
// than half full); then these too.
const covers = (v) => fills(AREA, v.rise, v.opening / 2) * (1 - Math.sqrt(COVERED / v.rise));

/**
 * How long it takes to fill, first with the one half of the paddles, then with all.
 *
 * @param {Object} v
 * @returns {number}
 */
const filling = (v) => covers(v) + fills(AREA, COVERED, v.opening);

/**
 * The water in the chamber while it fills so.
 *
 * @param {number} t
 * @param {Object} v
 * @returns {number} Above the lower pound.
 */
const filled = (t, v) => v.rise - (t < covers(v) ? left(v.rise, t, v.opening / 2) : left(COVERED, t - covers(v), v.opening));

const emptying = (v) => fills(AREA, v.rise, v.opening);

/** What is done one after the other, and how long each takes; the last two make the lock ready for the next boat. */
const STEPS = [
    ['enters', () => SAIL], ['shut', () => GATE], ['fill', filling, emptying], ['opens', () => GATE], ['leaves', () => SAIL],
    ['after', () => GATE], ['back', emptying, filling], ['ready', () => GATE],
];

const long = (step, v) => (v.way && step[2] ? step[2] : step[1])(v);
const begins = (id, v) => STEPS.slice(0, STEPS.findIndex(([name]) => name === id)).reduce((sum, step) => sum + long(step, v), 0);
const round = (v) => STEPS.reduce((sum, step) => sum + long(step, v), 0);

const smooth = (k) => k * k * (3 - 2 * k);

// How far a gate has moved, so long after its step began.
const moved = (t) => smooth(Math.max(0, Math.min(1, (t - PAUSE) / (GATE - 2 * PAUSE))));

/**
 * Worked by hand, at this turn the water stands alike on both sides, and a gate that is pushed begins to move. With all shut, the
 * turn says how full the lock is: this much for a full one. It hardly moves on.
 */
const FULL = 0.9;
const STILL = 1e-9;

/**
 * What is open when both ends were asked for: the top.
 *
 * @param {Object} v
 * @returns {string} '' for none
 */
const open = (v) => ((v.toppaddles || v.gatepaddles) && 'top') || (v.bottompaddles && 'bottom') || '';

/**
 * How long the top paddles, worked by hand, still take to fill the lock.
 *
 * Above the water of the lock, the opening in the gate shoots out as much as the upper water alone presses through it.
 *
 * @param {number} off How far the water is below the upper pound.
 * @param {Object} v
 * @returns {number} s
 */
const still = (off, v) => {
    const all = 2 * AREA / (USES * v.opening * Math.sqrt(2 * G));
    const [ground, gate] = [v.toppaddles, v.gatepaddles];
    // Half the opening is in the ground, half in the gate.
    const under = (x) => 2 * Math.sqrt(x) * all / (ground + gate);
    if (!gate || off <= JET) {
        return under(off);
    }
    const [root, jet] = [Math.sqrt(off), Math.sqrt(JET)];
    return under(JET) + all * (ground ? 2 * (root - jet - jet * Math.log((root + jet) / (2 * jet))) : (off - JET) / jet);
};

/**
 * How far below the upper pound the water is, so long before the lock is full: still() the other way about.
 *
 * @param {number} t
 * @param {Object} v
 * @returns {number}
 */
const below = (t, v) => {
    let [low, high] = [0, v.rise];
    for (let i = 0; i < 40; i++) {
        const middle = (low + high) / 2;
        [low, high] = still(middle, v) < t ? [middle, high] : [low, middle];
    }
    return t > 0 ? (low + high) / 2 : 0;
};

const byhand = (v) => (open(v) === 'top' ? still(v.rise, v) : emptying(v));

/**
 * How high the water stands, worked by hand.
 *
 * @param {number} turn
 * @param {Object} v
 * @returns {number} m
 */
const height = (turn, v) => {
    const done = Math.min(1, turn / FULL);
    return {top: () => v.rise - below((1 - done) * byhand(v), v), bottom: () => v.rise * (1 - done) ** 2,
        '': () => v.rise * done}[open(v)]();
};

export const real = (v) => {
    if (v.byhand && !open(v)) {
        // Nothing runs: gates and paddles still move as much faster as always.
        return FAST / STILL;
    }
    return v.byhand ? byhand(v) / FULL : round(v);
};

export const rate = (v) => (v.byhand && !open(v) ? STILL : FAST / real(v));

/**
 * When the ledge begins to show, going down.
 *
 * @param {Object} v
 * @returns {number}
 */
const shows = (v) => fills(AREA, v.rise, v.opening) * (1 - Math.sqrt((v.rise - LOCK.under) / v.rise));

export const moments = (v) => {
    if (v.byhand) {
        // However long it has run: soon after the end of what is open, the lock is full or empty.
        return {top: {full: 0.99}, bottom: {empty: 0.99}, '': {empty: 0, full: FULL}}[open(v)];
    }
    const at = (id, more = 0) => (begins(id, v) + more) / round(v);
    return Object.assign({
        enters: at('enters', SAIL / 2), shut: at('shut', GATE - 1), paddles: at('fill', 5), level: at('opens', 1),
        opens: at('opens', GATE / 2), leaves: at('leaves', SAIL / 2), after: at('after', GATE - 1),
    }, v.way ? {cill: at('fill', shows(v) + 5)} : {covered: at('fill', covers(v) + 3)});
};

/**
 * How long a moment's title is true, in turns: the gates are shut until the paddles are opened, and then
 * until a gate moves.
 *
 * @param {Object} v The settings.
 * @returns {Object}
 */
export const lasts = (v) => {
    const all = round(v);
    return v.byhand ? {full: 0.009, empty: 0.009} : {enters: 33 / all, shut: 0.99 / all, level: 1 / all,
        opens: (GATE / 2 - 0.1) / all, leaves: 33 / all, after: 0.99 / all};
};

/**
 * What cannot be: paddles or gates open at both ends.
 *
 * @param {Object} next
 * @param {Object} before
 * @returns {Object}
 */
export const limit = (next, before) => {
    const kept = Object.assign({}, next);
    const [top, bottom] = [['toppaddles', 'gatepaddles', 'topgate'], ['bottompaddles', 'bottomgates']];
    const any = (ids, v) => ids.some((id) => v[id]);
    if (any(top, kept) && any(bottom, kept)) {
        // What was opened last stays shut.
        (any(top, before) ? bottom : top).forEach((id) => {
            kept[id] = 0;
        });
    }
    return kept;
};

// By hand, the water stays as high as it is when something is opened or shut.
export const rebase = (turn, before, next) => {
    if (!next.byhand) {
        return before.byhand ? 0 : turn;
    }
    const now = Math.min(1, (before.byhand ? height(turn, before) : state(turn, before).level) / before.rise);
    return FULL * {top: () => 1 - still((1 - now) * next.rise, next) / byhand(next), bottom: () => 1 - Math.sqrt(now),
        '': () => now}[open(next)]();
};

/** Levels that differ by less than this are equal, m. */
const EQUAL = 1e-3;

/**
 * The lock worked by hand: the boat lies in it all the time.
 *
 * @param {number} turn
 * @param {Object} v
 * @returns {Object}
 */
const byHand = (turn, v) => {
    const level = height(turn, v);
    // Who pushes a gate moves it only once the water stands alike on both sides.
    const swung = open(v) ? Math.max(0, Math.min(1, (turn - FULL) * real(v) / GATE)) : 1;
    const gate = (asked, off) => (asked && off < EQUAL ? smooth(swung) : 0);
    return {
        step: 8, level, boat: IN,
        ground: v.toppaddles, gated: v.gatepaddles, bottom: open(v) === 'bottom' ? 1 : 0,
        topgate: gate(v.topgate, v.rise - level),
        bottomgates: v.topgate || open(v) === 'top' ? 0 : gate(v.bottomgates, level),
        // Pushed in vain only while the water stands higher on its one side.
        pushed: {top: v.topgate && v.rise - level >= EQUAL ? 1 : 0, bottom: v.bottomgates && level >= EQUAL ? 1 : 0},
    };
};

/**
 * How high the water in the chamber stands during a step.
 *
 * @param {string} id
 * @param {number} t Since the step began.
 * @param {Object} v
 * @returns {number}
 */
const stands = (id, t, v) => {
    // Up it is filled for the boat, and emptied for the next one; down the other way about.
    const [first, then] = v.way ? [v.rise, 0] : [0, v.rise];
    if (id === 'fill' || id === 'back') {
        return (id === 'fill') === !v.way ? filled(t, v) : left(v.rise, t, v.opening);
    }
    return ['opens', 'leaves', 'after'].includes(id) ? then : first;
};

/**
 * How high the boat floats: in the pounds as high as these are, in the chamber as the water there.
 *
 * @param {Object} s
 * @param {number} rise
 * @returns {number}
 */
const floats = (s, rise) => {
    if (s.boat < -BOAT.length / 2) {
        return rise;
    }
    return s.boat > LOCK.length + BOAT.length / 2 ? 0 : s.level;
};

/**
 * The lock worked for a boat that comes, goes up or down, and leaves.
 *
 * @param {number} turn
 * @param {Object} v
 * @returns {Object}
 */
const guided = (turn, v) => {
    let t = (turn - Math.floor(turn)) * round(v);
    let step = 0;
    while (step < STEPS.length - 1 && t >= long(STEPS[step], v)) {
        t -= long(STEPS[step], v);
        step++;
    }
    const id = STEPS[step][0];
    const k = Math.min(1, t / long(STEPS[step], v));
    const [from, to] = v.way ? [ABOVE, BELOW] : [BELOW, ABOVE];
    const boat = {enters: from + (IN - from) * smooth(k), leaves: IN + (to - IN) * smooth(k), after: to, back: to, ready: to};
    // The gate the boat comes through, and the one it leaves by.
    const behind = {enters: 1, shut: 1 - moved(t), ready: moved(t)}[id] || 0;
    const before = {opens: moved(t), leaves: 1, after: 1 - moved(t)}[id] || 0;
    // Paddles stay up until the gate there is shut again, or the water stands alike.
    const works = ['fill', 'opens', 'leaves'].includes(id) || (id === 'after' && k < 0.5);
    const again = id === 'back' || (id === 'ready' && k < 0.5);
    const [top, bottom] = v.way ? [again, works] : [works, again];
    const alone = id === (v.way ? 'back' : 'fill') && t < covers(v);
    return {
        step, level: stands(id, t, v),
        boat: id in boat ? boat[id] : IN,
        ground: +top, gated: +(top && !alone), bottom: +bottom,
        topgate: v.way ? behind : before, bottomgates: v.way ? before : behind,
        pushed: {top: 0, bottom: 0},
    };
};

/**
 * How long it takes to fill or empty the lock; worked by hand with all shut, nothing runs.
 *
 * @param {Object} v
 * @returns {?number} s
 */
const takes = (v) => {
    if (v.byhand) {
        return open(v) ? byhand(v) : null;
    }
    return v.way ? emptying(v) : filling(v);
};

export const state = (turn, v) => {
    const s = v.byhand ? byHand(turn, v) : guided(turn, v);
    const flow = (opening, off) => USES * opening * Math.sqrt(2 * G * Math.max(0, off));
    const [off, hole] = [v.rise - s.level, v.opening / 2];
    const through = [s.ground * flow(hole, off), s.gated * flow(hole, Math.min(off, JET)), s.bottom * flow(v.opening, s.level)];
    return Object.assign(s, {
        rise: v.rise,
        // Through the ground, the top gate and the bottom gates.
        through, flow: through[0] + through[1] + through[2],
        // The opening in the top gate is not yet under the water of the lock.
        early: s.gated && s.level < v.rise - JET + HOLE.half ? 1 : 0,
        floats: floats(s, v.rise),
        cill: v.rise - LOCK.under,
        // The upper pound gives a lockful, and what the boat pushes away: it flows down with a boat that goes up out of the lock.
        water: AREA * v.rise + (v.way ? -1 : 1) * BOAT.water,
        time: takes(v),
    });
};

export const measure = (s) => {
    const gate = (at, pushed) => (at > 0.01 ? 1 : 2 * pushed);
    return {
        doing: s.step,
        level: s.level,
        above: s.rise - s.level,
        flow: s.flow,
        toppaddles: s.ground,
        gatepaddles: s.gated + s.early,
        topgate: gate(s.topgate, s.pushed.top),
        bottompaddles: s.bottom,
        bottomgates: gate(s.bottomgates, s.pushed.bottom),
        cill: s.level < s.cill ? 1 : 0,
        time: s.time,
        water: s.water,
    };
};
