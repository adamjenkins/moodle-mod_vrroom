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
 * The numbers of a nerve impulse: the equations of Hodgkin and Huxley for the giant axon of a squid, and how fast impulses run
 * (dev-docs phenomena/facts/19-nerve-impulse.md).
 *
 * @module     vrroomsim_phenomena/nerve/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'strength', min: 4, max: 40, step: 2, start: 20},
    {id: 'delay', min: 2, max: 14, step: 0.5, start: 3},
    {id: 'diameter', min: 2, max: 20, step: 1, start: 10},
];

/** At rest, and where sodium, potassium and the leak would come to rest alone (mV). */
const REST = -65;
const REVERSAL = {na: 50, k: -77, leak: -54.387};

/** The most each lets through (mS per square cm). */
const MOST = {na: 120, k: 36, leak: 0.3};

/** The curve and the speed of the running impulse belong to the same temperature (C), axon (micrometres) and speed (m/s). */
const WARM = 18.5;
const SQUID = {diameter: 476, speed: 18.8};

/** Speed in m/s for each micrometre of the outside diameter of a myelinated fibre. */
const MYELINATED = 6;

/** A stretch of myelin is about so many times as long as the fibre's outside diameter: a rule of thumb. */
const STRETCHES = 100;

/** A step of the calculation, and how long a stimulus lasts (ms). */
const STEP = 0.01;
const LASTS = 1;

/** What one run shows: so many ms, with three stimuli, the third one long after the first. */
export const TIME = 32;
export const FIRST = 1;
const THIRD = 20;

/** How many times slower than in truth it is shown: a choice. */
const SLOW = 2000;

/** How much axon is shown (mm), at how many places. */
export const LONG = 100;
const PLACES = 101;

/** How long one place of a nerve fibre is active, for the race (ms). */
const ACTIVE = 1;

/** The share of open second gates of the sodium channels below which a place counts as blocked: a choice (at rest it is 0.6). */
const BLOCKED = 0.3;

/** Coulomb for each mol. */
const FARADAY = 96485;
const AVOGADRO = 6.022e23;

/**
 * The voltage at a place an impulse runs through (mV), from 1 ms before it passes 0, for each 0.05 ms: calculated with the
 * same equations for a whole axon (16 cm of it, radius 0.0238 cm, 35.4 ohm cm, 18.5 C). Its peak is lower than that at the
 * electrode; Hodgkin and Huxley's own is 90.5 mV above rest.
 */
const RUNNING = {from: -1, step: 0.05, volts: [
    -64.99, -64.99, -64.99, -64.99, -64.98, -64.97, -64.96, -64.93, -64.88, -64.79, -64.64, -64.38, -63.93, -63.16,
    -61.83, -59.55, -55.65, -49.02, -38.02, -21.05, 0, 17.05, 24.79, 24.84, 20.23, 13.1, 4.82, -3.77, -12.22, -20.33,
    -28.09, -35.57, -42.87, -49.86, -56.14, -61.28, -65.13, -67.89, -69.85, -71.25, -72.26, -72.98, -73.51, -73.89,
    -74.17, -74.37, -74.5, -74.59, -74.65, -74.67, -74.67, -74.65, -74.61, -74.56, -74.49, -74.42, -74.34, -74.25, -74.16,
    -74.05, -73.95, -73.83, -73.72, -73.6, -73.48, -73.35, -73.22, -73.09, -72.96, -72.82, -72.68, -72.54, -72.41, -72.26,
    -72.12, -71.98, -71.84, -71.7, -71.55, -71.41, -71.27, -71.13, -70.98, -70.84, -70.7, -70.56, -70.42, -70.28, -70.14,
    -70, -69.87, -69.73, -69.6, -69.46, -69.33, -69.2, -69.07, -68.94, -68.82, -68.69, -68.57, -68.44, -68.32, -68.2,
    -68.09, -67.97, -67.85, -67.74, -67.63, -67.52, -67.41, -67.3, -67.2, -67.1, -66.99, -66.89, -66.8, -66.7, -66.61,
    -66.51, -66.42, -66.33, -66.25, -66.16, -66.08, -66, -65.92, -65.84, -65.77, -65.69, -65.62, -65.55, -65.48, -65.42,
    -65.35, -65.29, -65.23, -65.17, -65.12, -65.07, -65.01, -64.96, -64.92, -64.87, -64.83, -64.78, -64.75, -64.71,
    -64.67, -64.64, -64.61, -64.58, -64.55, -64.52, -64.5, -64.47, -64.45, -64.43, -64.42, -64.4, -64.39, -64.38, -64.37,
    -64.36, -64.35, -64.34, -64.34, -64.33, -64.33, -64.33, -64.33, -64.33, -64.34, -64.34, -64.35, -64.35, -64.36,
    -64.37, -64.38, -64.39, -64.4, -64.41, -64.42, -64.43, -64.44, -64.46, -64.47, -64.48, -64.5, -64.51, -64.53, -64.54,
    -64.56, -64.57, -64.59, -64.61, -64.62, -64.64, -64.65, -64.67, -64.68, -64.7, -64.71, -64.73, -64.74, -64.76, -64.77,
    -64.78, -64.8, -64.81, -64.82, -64.84, -64.85, -64.86, -64.87, -64.89, -64.9, -64.91, -64.92, -64.93, -64.94, -64.95,
    -64.96, -64.96, -64.97, -64.98, -64.99, -65, -65, -65.01, -65.02, -65.02, -65.03, -65.03, -65.04, -65.04, -65.05,
    -65.05, -65.05, -65.06, -65.06, -65.06, -65.07, -65.07, -65.07, -65.07, -65.07, -65.07, -65.08, -65.08, -65.08,
    -65.08, -65.08, -65.08, -65.08, -65.08, -65.08, -65.08, -65.08, -65.08, -65.08,
]};

const ratio = (x) => (Math.abs(x) < 1e-7 ? 1 - x / 2 : x / (Math.exp(x) - 1));

/**
 * How fast the gates open and close.
 *
 * @param {number} v mV
 * @returns {Object} {m, h, n: [opening, closing] for each ms at 6.3 C}
 */
const gates = (v) => {
    const x = v - REST;
    return {
        m: [ratio((25 - x) / 10), 4 * Math.exp(-x / 18)],
        h: [0.07 * Math.exp(-x / 20), 1 / (Math.exp((30 - x) / 10) + 1)],
        n: [0.1 * ratio((10 - x) / 10), 0.125 * Math.exp(-x / 80)],
    };
};

/**
 * What flows through a patch of membrane.
 *
 * @param {Array} y [v, m, h, n]
 * @returns {Object} {gna, gk (mS per square cm), na, k, leak (microamp per square cm, below 0 inward)}
 */
const flows = (y) => {
    const [v, m, h, n] = y;
    const [gna, gk] = [MOST.na * m ** 3 * h, MOST.k * n ** 4];
    return {gna, gk, na: gna * (v - REVERSAL.na), k: gk * (v - REVERSAL.k), leak: MOST.leak * (v - REVERSAL.leak)};
};

/** The gates where they stay at rest. */
const atRest = () => {
    const g = gates(REST);
    return [REST, ...['m', 'h', 'n'].map((id) => g[id][0] / (g[id][0] + g[id][1]))];
};

/**
 * One patch of membrane after its stimuli, calculated step by step from its start.
 *
 * @param {Object} how {warm (C), pulses: [{at (ms), strength (microamp per square cm), lasts (ms)}, ...], until (ms), step (ms)}
 * @returns {Array} [{t, v, m, h, n, gna, gk, na, k, leak}, ...], one for each step
 */
export const membrane = (how) => {
    const {warm, pulses, until, step} = Object.assign({warm: WARM, pulses: [], until: TIME, step: STEP}, how);
    const phi = 3 ** ((warm - 6.3) / 10);
    const change = (y, stimulus) => {
        const f = flows(y);
        const g = gates(y[0]);
        return [stimulus - f.na - f.k - f.leak,
            ...['m', 'h', 'n'].map((id, i) => phi * (g[id][0] * (1 - y[i + 1]) - g[id][1] * y[i + 1]))];
    };
    const go = (y, d, size) => y.map((x, i) => x + d[i] * size);
    const list = [];
    let y = atRest();
    const steps = Math.round(until / step);
    for (let i = 0; i <= steps; i++) {
        const [v, m, h, n] = y;
        list.push(Object.assign({t: i * step, v, m, h, n}, flows(y)));
        // The stimulus begins and ends between steps.
        const middle = (i + 0.5) * step;
        const stimulus = pulses.reduce((sum, p) => sum + (middle > p.at && middle < p.at + (p.lasts ?? LASTS) ? p.strength : 0),
            0);
        const a = change(y, stimulus);
        const b = change(go(y, a, step / 2), stimulus);
        const c = change(go(y, b, step / 2), stimulus);
        const d = change(go(y, c, step), stimulus);
        y = y.map((x, k) => x + step / 6 * (a[k] + 2 * b[k] + 2 * c[k] + d[k]));
    }
    return list;
};

/**
 * Sodium that came in, beyond what leaks in at rest.
 *
 * @param {Array} list From membrane().
 * @returns {number} Picomoles per square cm
 */
export const sodiumIn = (list) => {
    const step = list[1].t - list[0].t;
    const charge = list.reduce((sum, one) => sum - (one.na - list[0].na) * step, 0);
    return charge * 1e-9 / FARADAY * 1e12;
};

/**
 * As many ions as that is on each square micrometre.
 *
 * @param {number} picomoles Per square cm.
 * @returns {number}
 */
export const ions = (picomoles) => picomoles * 1e-12 * AVOGADRO / 1e8;

/**
 * How fast an impulse runs.
 *
 * @param {number} diameter In micrometres; of a myelinated fibre the outside one.
 * @param {number} myelin 1: with, 0: bare.
 * @returns {number} m/s
 */
export const speed = (diameter, myelin) => (myelin ? MYELINATED * diameter
    : SQUID.speed * Math.sqrt(diameter / SQUID.diameter));

/**
 * How long a stretch of myelin between two gaps is drawn.
 *
 * @param {number} diameter The fibre's outside one in micrometres.
 * @returns {number} mm
 */
export const stretch = (diameter) => STRETCHES * diameter / 1000;

const upward = (list) => list.filter((one, i) => i && one.v >= 0 && list[i - 1].v < 0).map((one) => one.t);

/**
 * How far the voltage is from rest at a place an impulse runs through.
 *
 * @param {number} later ms after it passes 0; below 0 before.
 * @returns {number} mV
 */
const running = (later) => {
    const {from, step, volts} = RUNNING;
    const i = (later - from) / step;
    if (i < 0) {
        return 0;
    }
    const n = Math.floor(i);
    if (n >= volts.length - 1) {
        // What is left dies away.
        return (volts.at(-1) - REST) * Math.exp(volts.length - 1 - i);
    }
    // A smooth curve through the four values around it, so that the peak between two of them is there.
    const [a, b, c, d] = [-1, 0, 1, 2].map((k) => volts[Math.min(volts.length - 1, Math.max(0, n + k))]);
    const s = i - n;
    return b + s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a))) / 2 - REST;
};

/**
 * A place through which impulses run: the voltage as a whole axon has it, the gates as they follow it.
 *
 * @param {number[]} times When the voltage passes 0 there (ms).
 * @returns {Array} As membrane().
 */
export const passing = (times) => {
    const phi = 3 ** ((WARM - 6.3) / 10);
    let open = atRest().slice(1);
    return Array.from({length: Math.round(TIME / STEP) + 1}, (_, i) => {
        const v = times.reduce((sum, t) => sum + running(i * STEP - t), REST);
        const g = gates(v);
        const [m, h, n] = open;
        open = ['m', 'h', 'n'].map((id, k) => {
            const both = g[id][0] + g[id][1];
            const goal = g[id][0] / both;
            return goal + (open[k] - goal) * Math.exp(-phi * both * STEP);
        });
        return Object.assign({t: i * STEP, v, m, h, n}, flows([v, m, h, n]));
    });
};

/**
 * The shortest stimulus of a strength that starts an impulse: when it ends, the threshold is reached.
 *
 * @param {number} strength One that starts an impulse when it lasts as long as ours do.
 * @returns {number} ms
 */
const shortest = (strength) => {
    let [low, high] = [0, Math.round(LASTS / STEP)];
    while (high - low > 1) {
        const middle = Math.round((low + high) / 2);
        const starts = upward(membrane({pulses: [{at: 0, strength, lasts: middle * STEP}], until: 8})).length > 0;
        [low, high] = starts ? [low, middle] : [middle, high];
    }
    return high * STEP;
};

/** Runs already calculated: the same settings always give the same. */
const runs = new Map();

/**
 * The run of some settings.
 *
 * @param {Object} v The settings.
 * @returns {Object} {list: the place that is stimulated, quiet: the impulses alone, as they run on, fires: which
 *     of the three start one, second: what comes of the second (0 an impulse, 1 none at any strength, 2 a stronger one would
 *     start one, null when the strength starts none at all), times: when its named moments are (ms)}
 */
export const run = (v) => {
    const key = `${v.strength}|${v.delay}`;
    if (runs.has(key)) {
        return runs.get(key);
    }
    const all = [FIRST, FIRST + v.delay, THIRD].map((at) => ({at, strength: v.strength}));
    const list = membrane({pulses: all});
    // A stimulus starts an impulse when there is one more with it than without it.
    let [kept, quiet] = [[], membrane({})];
    const fires = all.map((pulse) => {
        const now = membrane({pulses: [...kept, pulse]});
        const more = upward(now).length > upward(quiet).length;
        [kept, quiet] = more ? [[...kept, pulse], now] : [kept, quiet];
        return more;
    });
    // Whether the strongest one there is would start one where the second does not.
    const helped = () => upward(membrane({pulses: [all[0], {at: all[1].at, strength: PARAMS[0].max}], until: THIRD})).length > 1;
    let second = null;
    if (fires[0]) {
        second = fires[1] ? 0 : 1 + Number(helped());
    }
    // On its way an impulse no longer shows what started it.
    quiet = passing(upward(quiet));
    // How far ions have come in an open channel: the farther the voltage is from where they would rest, the faster.
    let [na, k] = [0, 0];
    list.forEach((one) => {
        na += Math.max(0, REVERSAL.na - one.v) * STEP;
        k += Math.max(0, one.v - REVERSAL.k) * STEP;
        one.passed = {na, k};
    });
    const best = (of, from, to) => {
        let found = Math.round(from / STEP);
        for (let i = found; i <= Math.round(to / STEP); i++) {
            found = of(i) > of(found) + 1e-12 ? i : found;
        }
        return found * STEP;
    };
    const steep = (i) => list[i + 1].v - list[i].v;
    const top = (from) => best((i) => list[i].v, from, from + 3.5);
    const times = {rest: 0.5};
    if (fires[0]) {
        const peak = best((i) => list[i].v, FIRST, FIRST + 3);
        const threshold = FIRST + shortest(v.strength);
        const fall = best((i) => -steep(i), peak, peak + 1);
        Object.assign(times, {threshold, rise: best(steep, threshold, peak - STEP), peak, fall});
        const undershoot = best((i) => -list[i].v, fall, fall + 2);
        // Only where the next stimulus does not cut it off.
        if (undershoot < FIRST + v.delay - 0.15) {
            times.undershoot = undershoot;
        }
        times.half = peak + LONG / 2 / SQUID.speed;
        times[fires[1] ? 'again' : 'soon'] = fires[1] ? top(FIRST + v.delay) : FIRST + v.delay + 0.08;
        if (fires[2]) {
            times.third = top(THIRD);
        }
    } else {
        times.weak = FIRST + 0.95;
    }
    if (runs.size > 40) {
        runs.clear();
    }
    runs.set(key, {list, quiet, fires, second, times});
    return runs.get(key);
};

/**
 * A place at a time.
 *
 * @param {Array} list
 * @param {number} t ms; before the start all is at rest.
 * @returns {Object}
 */
const when = (list, t) => list[Math.min(list.length - 1, Math.max(0, Math.round(t / STEP)))];

export const rate = () => 1000 / TIME / SLOW;

export const real = () => TIME / 1000;

export const moments = (v) => Object.fromEntries(Object.entries(Object.assign({}, run(v).times,
    // The myelinated fibre's impulse has come to the end.
    {race: FIRST + LONG / speed(v.diameter, 1) + 0.05})).map(([id, t]) => [id, t / TIME]));

/** What flows through sodium and potassium channels at rest (microamp per square cm). */
const STILL = {na: -1.22, k: 4.4};

/**
 * Whether clearly more sodium flows in than at rest.
 *
 * @param {number} flow
 * @returns {number} 0 hardly, 1 it does
 */
const inflow = (flow) => Number(STILL.na - flow >= 5);

/**
 * Whether clearly more potassium flows out than at rest.
 *
 * @param {number} flow
 * @returns {number} 0 hardly, 1 it does, 2 a little
 */
const outflow = (flow) => {
    const more = flow - STILL.k;
    if (more >= 5) {
        return 1;
    }
    return more >= 1 ? 2 : 0;
};

/**
 * How long a moment's title is true once it runs on: a tenth of a millisecond, or until what flows changes.
 *
 * @param {Object} v
 * @returns {Object} In turns.
 */
export const lasts = (v) => {
    const {list, times} = run(v);
    const named = (one) => `${inflow(one.na)} ${outflow(one.k)} ${one.t > FIRST + v.delay}`;
    return Object.fromEntries(Object.entries(moments(v)).filter(([id]) => id !== 'rest').map(([id, at]) => {
        const first = Math.round((times[id] ?? at * TIME) / STEP);
        const until = list.findIndex((one, i) => i > first && named(one) !== named(list[first]));
        return [id, (Math.min(0.1, until < 0 ? 0.1 : (until - first - 0.6) * STEP)) / TIME];
    }));
};

/**
 * Where a fibre of the race is active.
 *
 * @param {number} t ms
 * @param {number} fast m/s, which is mm for each ms
 * @returns {number[]} From, to (mm); the same twice when nowhere.
 */
const active = (t, fast) => [t - FIRST - ACTIVE, t - FIRST].map((x) => Math.min(LONG, Math.max(0, x * fast)));

export const state = (turn, v) => {
    const t = (turn - Math.floor(turn)) * TIME;
    const {list, quiet} = run(v);
    const patch = when(list, t);
    // Each place goes through what an impulse is, as much later as it needs to get there. A stimulus that starts none changes
    // only the place where it is given.
    const along = Array.from({length: PLACES}, (_, i) => {
        const x = LONG * i / (PLACES - 1);
        const one = i ? when(quiet, t - x / SQUID.speed) : patch;
        return {x, v: one.v, na: one.na, k: one.k, h: one.h, blocked: one.h < BLOCKED};
    });
    const speeds = {bare: speed(v.diameter, 0), myelinated: speed(v.diameter, 1)};
    return {
        t, patch, along, speeds, stretch: stretch(v.diameter),
        second: t > FIRST + v.delay ? run(v).second : null,
        stimulus: [FIRST, FIRST + v.delay, THIRD].some((from) => t > from && t < from + LASTS) ? v.strength : 0,
        race: Object.fromEntries(Object.entries(speeds).map(([id, fast]) => [id, active(t, fast)])),
    };
};

export const measure = (s) => ({
    time: s.t,
    voltage: s.patch.v,
    sodium: inflow(s.patch.na),
    potassium: outflow(s.patch.k),
    gna: s.patch.gna,
    gk: s.patch.gk,
    stimulus: s.stimulus,
    second: s.second,
    bare: s.speeds.bare,
    myelinated: s.speeds.myelinated,
    stretch: s.stretch,
});
