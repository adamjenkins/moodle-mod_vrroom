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
/**
 * The numbers of a four-cylinder four-stroke petrol engine (dev-docs phenomena/facts/01-inline-four-engine.md: the F numbers).
 *
 * A cycle is two turns of the crankshaft. It begins with cylinder 1 at the top, at the start of its power stroke. Lengths are in
 * mm, angles in degrees of the crankshaft.
 *
 * @module     vrroomsim_phenomena/engine/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'speed', min: 600, max: 6000, step: 100, start: 1500},
    {id: 'advance', min: 10, max: 50, step: 5, start: 30},
    {id: 'cylinder', min: 1, max: 4, step: 1, start: 1},
];

/** @var {Object} The engine's measures (F8, F9): the crank's radius is half the stroke. */
export const SIZE = {bore: 78, stroke: 83.6, crank: 41.8, rod: 133, ratio: 9};

/** @var {number} One cycle: two turns of the crankshaft (F2). */
const CYCLE = 720;

/** @var {number[]} How far each cylinder's cycle is behind the first one's (F4, F7). */
const BEHIND = [0, 540, 180, 360];

/** @var {Object} When the valves open and close, from the cylinder's own top at the start of its power stroke (F10). */
const VALVES = {
    exhaust: {opens: 180 - 55, closes: 360 + 5},
    intake: {opens: 360 - 5, closes: 540 + 40},
};

/** @var {number} How far a valve opens (mm). Not from a source: drawn so. */
const LIFT = 8;

/** @var {number} So many times slower than in reality it is shown. */
const SLOWER = 100;

/**
 * The pressure in a cylinder (bar) by its own angle, read off a curve for one engine at part load (F21): there is none for other
 * settings than these.
 */
export const EXAMPLE = {
    speed: 1500, advance: 30, highest: 10,
    curve: [[0, 17.9], [5, 20.4], [10, 21.1], [15, 20], [20, 17.6], [25, 15], [30, 12.8], [35, 10.8], [40, 9], [45, 7.7], [50, 6.6],
        [55, 5.5], [60, 4.7], [65, 4.2], [70, 3.8], [75, 3.4], [80, 3], [90, 2.5], [100, 2.15], [110, 1.9], [120, 1.7], [130, 1.5],
        [140, 1.4], [150, 1.3], [160, 1.15], [170, 1.1], [320, 1.1], [330, 1.12], [340, 1.2], [350, 1.2], [355, 1.08],
        [360, 0.75], [368, 0.38],
        [580, 0.38], [600, 0.42], [620, 0.56], [640, 0.8], [660, 1.3], [670, 1.7], [680, 2.3], [690, 3.3], [695, 4], [700, 5.1],
        [705, 7.5], [710, 10.6], [715, 14.2], [720, 17.9]],
};

/** @var {number} How many degrees the flame takes to cross the chamber: 55 in the example (F22), typically 30 to 90 (F15). */
export const FLAME = 55;

/**
 * How far the flame has come from the plug to the wall after so many degrees, read off the same example (F22): it is nearly there
 * long before all is burnt.
 */
export const FRONT = [[0, 0], [20, 0.65], [30, 0.86], [40, 0.96], [FLAME, 1]];

/** @var {number} How many degrees the spark is shown for. */
const SPARK = 8;

const RAD = Math.PI / 180;
const round = (x, k) => Math.round(x * k) / k;
const within = (angle) => ((angle % CYCLE) + CYCLE) % CYCLE;

/**
 * How far a piston is below its top: the crank, the rod and the bore's axis make a triangle.
 *
 * @param {number} a The crank's angle from that top.
 * @returns {number}
 */
export const depth = (a) => SIZE.crank + SIZE.rod - (SIZE.crank * Math.cos(a * RAD)
    + Math.sqrt(SIZE.rod ** 2 - (SIZE.crank * Math.sin(a * RAD)) ** 2));

/**
 * How far a valve is open: smoothly up and down between its two angles.
 *
 * @param {string} which intake or exhaust.
 * @param {number} a The cylinder's own angle.
 * @returns {number}
 */
export const lift = (which, a) => {
    const {opens, closes} = VALVES[which];
    const u = (a - (opens + closes) / 2) / ((closes - opens) / 2);
    return Math.abs(u) < 1 ? LIFT * (1 - u * u) ** 1.5 : 0;
};

/**
 * Whether a valve is open: from the angle at which it begins to.
 *
 * @param {string} which intake or exhaust.
 * @param {number} a The cylinder's own angle.
 * @returns {boolean}
 */
const isOpen = (which, a) => a >= VALVES[which].opens && a < VALVES[which].closes;

/**
 * A cam's outline, for a flat follower: where its edge pushes the valve so far as lift() says, whichever way it is turned.
 *
 * @param {string} which intake or exhaust.
 * @param {number} base The radius where it does not push.
 * @param {number} [steps]
 * @returns {number[][]} [[x, y], ...] against the clock; the nose along y
 */
export const camOutline = (which, base, steps = 72) => {
    const {opens, closes} = VALVES[which];
    // The cam turns half as fast as the crank (F3).
    const half = (closes - opens) / 4 * RAD;
    return Array.from({length: steps}, (_, i) => {
        const t = (i / steps * 2 - 1) * Math.PI;
        const u = t / half;
        const on = Math.abs(u) < 1;
        const out = base + (on ? LIFT * (1 - u * u) ** 1.5 : 0);
        const slope = on ? -3 * LIFT * u * Math.sqrt(1 - u * u) / half : 0;
        // The line that touches it at this angle is `out` from the axis; its edge is where such lines meet.
        return [-Math.sin(t) * out - Math.cos(t) * slope, Math.cos(t) * out - Math.sin(t) * slope];
    });
};

/**
 * Whether the settings are those the pressure is known for.
 *
 * @param {Object} v The settings.
 * @returns {boolean}
 */
const isExample = (v) => v.speed === EXAMPLE.speed && v.advance === EXAMPLE.advance;

/**
 * A value read off a curve.
 *
 * @param {number[][]} curve [[angle, value], ...]
 * @param {number} a The angle.
 * @returns {number}
 */
const read = (curve, a) => {
    const i = Math.max(1, curve.findIndex(([angle]) => angle >= a));
    const [[from, low], [to, high]] = [curve[i - 1], curve[i]];
    return low + (high - low) * (a - from) / (to - from);
};

/**
 * The pressure in the example.
 *
 * @param {number} a The cylinder's own angle.
 * @returns {number} (bar)
 */
export const pressure = (a) => read(EXAMPLE.curve, a);

/**
 * The readouts that count: a pressure only where it is known.
 *
 * @param {Object} v The settings.
 * @returns {string[]}
 */
export const shows = (v) => ['stroke1', 'stroke2', 'stroke3', 'stroke4', 'angle', 'piston', 'intake', 'exhaust',
    ...(isExample(v) ? ['pressure'] : []), 'slower'];

/**
 * Cycles a second here: the engine's own (two turns each), slowed down.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
export const rate = (v) => v.speed / 60 / 2 / SLOWER;

/**
 * Seconds a cycle takes in reality.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
export const real = (v) => 120 / v.speed;

/**
 * The moments of the cylinder one follows.
 *
 * @param {Object} v The settings.
 * @returns {Object} {id: share of the cycle}
 */
export const moments = (v) => {
    const at = (a) => within(a + BEHIND[v.cylinder - 1]) / CYCLE;
    return Object.assign({burn: at(0)}, isExample(v) ? {pressure: at(EXAMPLE.highest)} : {}, {
        blowdown: at(VALVES.exhaust.opens), bottom: at(180), opens: at(VALVES.intake.opens),
        closed: at(VALVES.intake.closes), spark: at(CYCLE - v.advance),
    });
};

/**
 * Where everything is.
 *
 * @param {number} turn Cycles gone by.
 * @param {Object} v The settings.
 * @returns {Object} {angle, cam (degrees), cylinders: [{angle (its own), stroke (0 power, 1 exhaust, 2 intake, 3 compression),
 *     down (mm below the top), intake, exhaust (mm open), spark, flame (0 to 1: how far it has come while it crosses the
 *     chamber, else 0),
 *     burnt (whether the gas is), cooled (0 to 1: how far the burnt gas has expanded on its way to the opening valve)}]}
 */
export const state = (turn, v) => {
    // (A moment that is no round share of a turn must not fall just before its angle.)
    const angle = round(within(turn * CYCLE), 1e6) % CYCLE;
    return {
        angle: angle,
        cam: angle / 2,
        cylinders: BEHIND.map((behind) => {
            const a = within(angle - behind);
            const since = within(a - (CYCLE - v.advance));
            return {
                angle: a, stroke: Math.floor(a / 180), down: depth(a), intake: lift('intake', a), exhaust: lift('exhaust', a),
                spark: since < SPARK, flame: since < FLAME ? read(FRONT, since) : 0,
                burnt: since >= FLAME && a < VALVES.exhaust.closes,
                cooled: a < VALVES.exhaust.opens ? depth(a) / depth(VALVES.exhaust.opens) : 1,
            };
        }),
    };
};

/**
 * What the readouts say.
 *
 * @param {Object} s One of state().
 * @param {Object} v The settings.
 * @returns {Object}
 */
export const measure = (s, v) => {
    const one = s.cylinders[v.cylinder - 1];
    return Object.assign({angle: Math.round(one.angle) % CYCLE, pressure: isExample(v) ? round(pressure(one.angle), 10) : null,
        piston: round(one.down, 10),
        intake: isOpen('intake', one.angle) ? 1 : 0, exhaust: isOpen('exhaust', one.angle) ? 1 : 0},
    Object.fromEntries(s.cylinders.map((c, i) => [`stroke${i + 1}`, c.stroke])));
};
