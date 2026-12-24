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
 * The numbers of the brushed DC motor: speed, current and turning effect, and which way each side of a coil is pushed.
 *
 * Seen from the commutator's end: x to the right, y up, z to the viewer; angles grow counter-clockwise from the right.
 * The field runs from left to right as long as it is not turned round (dev-docs phenomena/facts/08-dc-motor.md).
 *
 * @module     vrroomsim_phenomena/dcmotor/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * How many coils there are to choose from; the first is the one loop with a split ring. Only even numbers besides: a coil's two
 * sides lie exactly opposite each other, and with an odd number they would need twice as many slots as there are coils.
 */
export const COILS = [1, 4, 6, 12];

export const PARAMS = [
    {id: 'coils', min: 0, max: COILS.length - 1, step: 1, start: 0},
    {id: 'voltage', min: 12, max: 48, step: 1, start: 48},
    {id: 'load', min: 0, max: 31, step: 0.1, start: 5.1},
    {id: 'supply', min: 0, max: 1, step: 1, start: 0},
    {id: 'field', min: 0, max: 1, step: 1, start: 0},
];

/** The textbook's motor: its resistance (ohm), and its back emf (V) at the speed (rev/min) chosen for it. */
export const RESISTANCE = 0.4;
const RUNNING = {emf: 40, rpm: 1500};

/** The highest voltage: the diagram of torque against speed has its size. */
const MOST = PARAMS.find((p) => p.id === 'voltage').max;

const TURN = 2 * Math.PI;
const RPM = 60 / TURN;

/** Back emf for each rad/s, and torque for each ampere. */
export const K = RUNNING.emf / (RUNNING.rpm / RPM);

/** The ends of the axes of torque against speed: rev/min without a load, and N m at a stand, at the highest voltage. */
export const AXES = {speed: MOST / K * RPM, torque: K * MOST / RESISTANCE};

/** How long it takes to near its speed, in s: a choice; the inertia follows from it. */
const TAU = 0.05;
export const INERTIA = TAU * K * K / RESISTANCE;

/**
 * One run, in s of the truth: switched on without a load, about when the load is put on, how long it stays (at least, and at most
 * for a slow motor), how long far too much load holds it at a stand, and the pause before the next run.
 */
const RUN = {load: 0.4, least: 0.36, most: 1.2, stalled: 0.24, pause: 0.05};

/** So long after the load is put on it runs evenly, and so much of a turn is then to be seen. */
const EVEN = 0.25;
const SEEN = 0.85;

/** The load that stalls it, in the torque it has at a stand. */
const STALL = 2;

/** How much slower than in truth a run is shown. */
const SLOW = 100;

/** A brush covers so much of the ring, and the gap between two segments is so wide, in degrees: choices. */
export const BRUSH = 12;
export const GAP = 6;

/** A pole's face reaches so far to either side of its middle, in degrees: a choice. */
export const FACE = 54;

/** Below this share of the current at a stand there is as good as no push: none is shown. */
const SMALL = 0.01;

const sign = (x) => (Math.abs(x) < 1e-9 ? 0 : Math.sign(x));

/**
 * The current at a speed.
 *
 * @param {number} volts
 * @param {number} w rad/s
 * @returns {number} A
 */
export const current = (volts, w) => (volts - K * w) / RESISTANCE;

/**
 * Some time after a change: J dw/dt = k I - load, solved. A load only holds back; it never drives the motor backward.
 *
 * @param {number} volts
 * @param {number} load N m
 * @param {number} w0 rad/s at the change.
 * @param {number} t s since the change.
 * @returns {Object} {w (rad/s), turned (rad)}
 */
const after = (volts, load, w0, t) => {
    const end = (volts - load * RESISTANCE / K) / K;
    // With more load than it can turn, it slows down to a stand, and stays so.
    const stops = end < 0 ? TAU * Math.log((w0 - end) / -end) : Infinity;
    const s = Math.min(t, stops);
    const gone = 1 - Math.exp(-s / TAU);
    return {w: t >= stops ? 0 : end + (w0 - end) * (1 - gone), turned: end * s + (w0 - end) * TAU * gone};
};

/** So near to upright (the cosine of its side's angle) a coil's brushes touch both its segments: no current is shown in it. */
const UPRIGHT = 0.002;

/**
 * Which way the motor turns: from F = I L x B, so either of the two turned round reverses it, and both do not.
 *
 * @param {Object} v The settings.
 * @returns {number} -1 clockwise, 1 counter-clockwise
 */
const heading = (v) => (v.supply === v.field ? -1 : 1);

/**
 * The two sides of a coil: where they are, which way the current flows in them, and which way that pushes them.
 *
 * @param {number} angle Where its marked side is, in rad.
 * @param {number} flows 1 with + at the right brush, -1 with + at the left one, 0 without a current.
 * @param {number} field 1 from left to right, -1 from right to left.
 * @returns {Array} [{at: [x, y], current (1 to the viewer, -1 away), force (1 up, -1 down)}, ...] the marked side first
 */
export const sides = (angle, flows, field) => [angle, angle + Math.PI].map((a) => {
    // The segment follows its side round; the right brush feeds whichever side is on the right.
    const i = Math.abs(Math.cos(a)) < UPRIGHT ? 0 : -Math.sign(Math.cos(a)) * flows + 0;
    return {at: [Math.cos(a), Math.sin(a)], current: i, force: i * field + 0};
});

/**
 * Where the gaps between the segments are, from the first coil's marked side: so that a brush is at one when a coil stands
 * upright.
 *
 * @param {number} coils
 * @returns {number[]} degrees
 */
export const gaps = (coils) => {
    const count = Math.max(2, coils);
    return Array.from({length: count}, (_, i) => 90 + i * 360 / count);
};

/**
 * The turning effect of the coils, each counted as 1 when it lies flat along the field.
 *
 * @param {number} angle Where the first coil's marked side is, in rad.
 * @param {number} coils
 * @returns {number}
 */
export const pull = (angle, coils) => Array.from({length: coils}, (_, i) => Math.abs(Math.cos(angle + i * TURN / coils)))
    .reduce((a, b) => a + b, 0);

/**
 * The most the coils pull at any angle: with a coil's side straight on, or halfway between two.
 *
 * @param {number} coils
 * @returns {number}
 */
const most = (coils) => Math.max(...Array.from({length: 4 * coils}, (_, i) => pull(i * TURN / 4 / coils, coils)));

/**
 * The turning effect over one turn, for the curve beside the motor.
 *
 * @param {number} coils
 * @returns {number[]} At each degree from 0 to 360, 1 at its most
 */
export const curve = (coils) => Array.from({length: 361}, (_, i) => pull(i * TURN / 360, coils) / most(coils));

/**
 * Where the first coil lies when it is switched on, so that the coils pull their most: flat along the field, its marked side on
 * the
 * right, or halfway between two slots.
 *
 * @param {number} coils
 * @returns {number} rad
 */
export const first = (coils) => (pull(Math.PI / coils, coils) > pull(0, coils) + 1e-9 ? Math.PI / coils : 0);

/**
 * When what happens in a run. The load is put on at such a moment that in the end the motor stands where its coils pull their
 * most.
 *
 * @param {Object} v The settings.
 * @returns {Object} {load, stall, off, end} in s
 */
const plan = (v) => {
    const evenly = Math.max(0, (v.voltage - v.load * RESISTANCE / K) / K);
    const held = evenly ? Math.min(RUN.most, Math.max(RUN.least, EVEN + SEEN * TURN / evenly + 0.03)) : RUN.least;
    const coils = COILS[v.coils];
    // From one angle of the most pull to the next.
    const step = coils === 1 ? Math.PI : TURN / coils;
    const stands = (load) => {
        const free = after(v.voltage, 0, 0, load);
        const slow = after(v.voltage, v.load, free.w, held);
        return free.turned + slow.turned + after(v.voltage, STALL * K * v.voltage / RESISTANCE, slow.w, RUN.stalled).turned;
    };
    const target = Math.ceil(stands(RUN.load) / step - 1e-9) * step;
    let [low, high] = [RUN.load, RUN.load + 1.1 * step * K / v.voltage];
    for (let i = 0; i < 50; i++) {
        const middle = (low + high) / 2;
        [low, high] = stands(middle) < target ? [middle, high] : [low, middle];
    }
    const off = high + held + RUN.stalled;
    return {load: high, stall: high + held, off, end: off + RUN.pause};
};

/**
 * Where a run is after some time.
 *
 * @param {number} t s of the truth since it was switched on.
 * @param {Object} v The settings.
 * @param {Object} p Its plan.
 * @returns {Object} {on, loaded, stalled, w, turned}
 */
const run = (t, v, p) => {
    if (t >= p.off) {
        return {on: false, loaded: false, stalled: false, w: 0, turned: 0};
    }
    const free = after(v.voltage, 0, 0, Math.min(t, p.load));
    if (t < p.load) {
        return Object.assign({on: true, loaded: false, stalled: false}, free);
    }
    const held = after(v.voltage, v.load, free.w, Math.min(t, p.stall) - p.load);
    const turned = free.turned + held.turned;
    if (t < p.stall) {
        return {on: true, loaded: true, stalled: false, w: held.w, turned};
    }
    const last = after(v.voltage, STALL * K * v.voltage / RESISTANCE, held.w, t - p.stall);
    return {on: true, loaded: true, stalled: true, w: last.w, turned: turned + last.turned};
};

/**
 * Whether enough current flows for a push.
 *
 * @param {Object} now What run() gives.
 * @param {Object} v The settings.
 * @returns {boolean}
 */
const pushes = (now, v) => current(v.voltage, now.w) >= SMALL * v.voltage / RESISTANCE;

export const real = (v) => plan(v).end;

/**
 * With another setting the motor starts again from a stand: it doesn't jump into the middle of another run.
 *
 * @param {number} turn
 * @param {Object} before The settings.
 * @param {Object} next
 * @returns {number} The turn to go on from
 */
export const rebase = (turn, before, next) => (PARAMS.some(({id}) => before[id] !== next[id]) ? Math.floor(turn) : turn);

export const rate = (v) => 1 / (real(v) * SLOW);

/**
 * When, once it runs evenly with its load, the first coil has turned so far beyond lying flat along the field.
 *
 * @param {number} beyond In turns, from 0 up to a half.
 * @param {Object} v The settings.
 * @param {Object} p Its plan.
 * @returns {number|null} s; null if it turns too slowly to come there
 */
const when = (beyond, v, p) => {
    const half = Math.PI;
    const from = heading(v) * first(COILS[v.coils]);
    const target = Math.ceil((run(p.load + EVEN, v, p).turned + from) / half) * half + beyond * TURN - from;
    let [low, high] = [p.load + EVEN, p.stall - 0.01];
    if (run(high, v, p).turned < target) {
        return null;
    }
    for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        [low, high] = run(middle, v, p).turned < target ? [middle, high] : [low, middle];
    }
    return high;
};

/**
 * What there is to stop at. With the one loop its turning effect falls to nothing and comes again; with more coils the others go
 * on
 * pushing while one is switched. Only what is so with these settings: nothing slows down without a load, and nothing runs with
 * more load than the motor can turn.
 *
 * @param {Object} v The settings.
 * @returns {Object} {id: turn}
 */
export const moments = (v) => {
    const p = plan(v);
    const runs = run(p.stall - 0.005, v, p).w > 0;
    const turning = runs && v.load > 0 ? Object.entries(v.coils ? {switched: 0.25} : {flat: 0, falling: 0.125, upright: 0.25,
        reversed: 0.3})
        .map(([id, beyond]) => [id, when(beyond, v, p)])
        // Where there is a push to be seen.
        .filter(([, t]) => t !== null && pushes(run(t, v, p), v)) : [];
    return Object.fromEntries([
        ['switchon', 0],
        ['loaded', v.load > 0 ? p.load + 0.01 : null],
        ...turning,
        ['steady', runs ? p.stall - 0.005 : null],
        ['stall', p.off - 0.005],
    ].filter(([, t]) => t !== null).map(([id, t]) => [id, t / p.end]));
};

export const state = (turn, v) => {
    const p = plan(v);
    const now = run((turn - Math.floor(turn)) * p.end, v, p);
    const coils = COILS[v.coils];
    const angle = first(coils) + heading(v) * now.turned;
    const plus = v.supply ? -1 : 1;

    const field = v.field ? -1 : 1;
    const amps = now.on ? current(v.voltage, now.w) : 0;
    const flows = now.on && pushes(now, v) ? plus : 0;
    const angles = Array.from({length: coils}, (_, i) => angle + i * TURN / coils);
    const list = angles.map((a) => sides(a, flows, field));
    const segments = Math.max(2, coils);
    const open = gaps(coils).map((x) => angle * 360 / TURN + x);
    // Whether a gap is so near to the middle of a brush that it touches both segments.
    const bridged = [0, 180].map((brush) => open.some((x) => Math.abs(Math.cos((x - brush) * TURN / 360)
        - 1) < 1 - Math.cos((BRUSH - GAP) / 2 * TURN / 360)));
    return {
        on: now.on, loaded: now.loaded, stalled: now.stalled, angle,
        // The same angle counted the way it turns, in turns from 0 up to 1: it only grows, whichever way that is.
        along: ((heading(v) * angle / TURN) % 1 + 1) % 1,
        w: heading(v) * now.w + 0, field,
        coils: list,
        segments,
        // The brushes stand still, at the right and at the left; the sign of the supply each is joined to.
        brushes: [1, -1].map((side) => ({at: [side, 0], sign: now.on ? side * plus : 0})),
        bridged,
        amps, emf: K * now.w,
        torque: K * amps,
        // What of the most that this winding can do the coils do at this angle.
        share: flows ? pull(angle, coils) / most(coils) : 0,
        // Whether enough current flows for a push.
        pushed: flows !== 0,
        volts: now.on ? v.voltage : 0,
        // In shares of the most speed and the most torque there are at the highest voltage; the line reaches as far as `most`.
        line: {speed: K * now.w / MOST, torque: amps * RESISTANCE / MOST, most: v.voltage / MOST},
    };
};

/**
 * Above, below or neither, as the numbers of the words for it.
 *
 * @param {number} x
 * @returns {number} 1 above, 2 below, 0 neither
 */
const word = (x) => [2, 0, 1][sign(x) + 1];

export const measure = (s, v) => ({
    speed: Math.abs(s.w) * RPM,
    turning: Math.abs(s.w) < 1e-6 ? 0 : [1, 0, 2][sign(s.w) + 1],
    current: s.amps,
    emf: s.emf,
    torque: s.torque,
    share: 100 * s.share,
    side: word(s.coils[0][0].force),
    supplied: s.volts * s.amps,
    heat: s.amps * s.amps * RESISTANCE,
    power: s.torque * Math.abs(s.w),
    coils: COILS[v.coils],
    segments: s.segments,
});
