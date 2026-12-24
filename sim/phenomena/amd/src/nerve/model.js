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
    {id: 'strength', min: 0, max: 40, step: 1, start: 20},
    {id: 'delay', min: 2, max: 14, step: 0.5, start: 3},
    {id: 'diameter', min: 2, max: 20, step: 1, start: 10},
    {id: 'myelin', min: 0, max: 1, step: 1, start: 0},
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

/** A step of the calculation, and how long a stimulus lasts (ms). */
const STEP = 0.01;
const LASTS = 1;

/** What one run shows: so many ms, the first stimulus, a third one long after it; then the race takes the rest. */
const TIME = 30;
const FIRST = 1;
const THIRD = 21;
const RUN = 60;
const RACE = 0.82;

/** How much axon is shown (m), and at how many places. */
const LONG = 0.1;
const PLACES = 101;

/** Coulomb for each mol. */
const FARADAY = 96485;
const AVOGADRO = 6.022e23;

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
 * @param {Object} how {warm (C), pulses: [{at (ms), strength (microamp per square cm)}, ...], until (ms), step (ms)}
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
        const stimulus = pulses.reduce((sum, p) => sum + (middle > p.at && middle < p.at + LASTS ? p.strength : 0), 0);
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

/** Curves already calculated: the same settings always give the same. */
const curves = new Map();

/**
 * The curve of a run.
 *
 * @param {Object} v The settings.
 * @returns {Object} {list, times: when its named moments are, in ms}
 */
const curve = (v) => {
    const key = `${v.strength}|${v.delay}`;
    if (!curves.has(key)) {
        const strength = v.strength;
        const list = membrane({pulses: [FIRST, FIRST + v.delay, THIRD].map((at) => ({at, strength}))});
        const best = (of, from, to) => {
            let found = Math.round(from / STEP);
            for (let i = found; i <= Math.round(to / STEP); i++) {
                found = of(i) > of(found) + 1e-12 ? i : found;
            }
            return found * STEP;
        };
        const steep = (i) => list[i + 1].v - list[i].v;
        // Until the second stimulus, or a while after the first.
        const end = FIRST + Math.min(Math.max(v.delay, 2), 8);
        const peak = best((i) => list[i].v, FIRST, end);
        const turning = list.find((one) => one.t > FIRST + 0.05 && one.na + one.k + one.leak < 0);
        const threshold = Math.min(turning ? turning.t : peak, peak);
        const times = {rest: 0.5, threshold, rise: best(steep, threshold, Math.max(threshold, peak - STEP)), peak,
            fall: best((i) => -steep(i), peak, end), undershoot: best((i) => -list[i].v, peak, end + 1),
            second: FIRST + v.delay + 0.7, third: best((i) => list[i].v, THIRD, THIRD + 4)};
        if (curves.size > 40) {
            curves.clear();
        }
        curves.set(key, {list, times});
    }
    return curves.get(key);
};

/**
 * The patch at a time.
 *
 * @param {Array} list
 * @param {number} t ms; before the start all is at rest.
 * @returns {Object}
 */
const when = (list, t) => list[Math.min(list.length - 1, Math.max(0, Math.round(t / STEP)))];

export const rate = () => 1 / RUN;

export const moments = (v) => {
    const {times} = curve(v);
    return Object.assign(Object.fromEntries(Object.entries(times).map(([id, t]) => [id, t / TIME * RACE])), {race: 0.985});
};

export const state = (turn, v) => {
    const at = turn - Math.floor(turn);
    const {list} = curve(v);
    const t = Math.min(TIME, at / RACE * TIME);
    const patch = when(list, t);
    // Every place goes through what the first went through, as much later as the impulse needs to get there.
    const along = Array.from({length: PLACES}, (_, i) => {
        const x = LONG * i / (PLACES - 1);
        const one = when(list, t - x / SQUID.speed * 1000);
        return {x, v: one.v, gna: one.gna, gk: one.gk, na: one.na, k: one.k, h: one.h, n: one.n};
    });
    const [bare, wrapped] = [speed(v.diameter, 0), speed(v.diameter, 1)];
    const gone = Math.min(1, Math.max(0, (at - RACE) / (0.98 - RACE)));
    return {
        at, t, patch, along,
        stimulus: [FIRST, FIRST + v.delay, THIRD].some((from) => t > from && t < from + LASTS) ? v.strength : 0,
        // At the nodes of a myelinated axon potassium gates play a small part: none are shown there.
        gates: {sodium: patch.m, inactivation: patch.h, potassium: v.myelin ? null : patch.n},
        race: {on: at > RACE, bare: gone * bare / wrapped, myelinated: gone},
        speeds: {bare, myelinated: wrapped},
    };
};

/**
 * Which way it flows, in words.
 *
 * @param {number} flow Below 0 inward.
 * @param {number} rest How much there is at rest.
 * @returns {number} 0 hardly, 1 in, 2 out
 */
const way = (flow, rest) => (Math.abs(flow - rest) < 5 ? 0 : 1 + Number(flow > 0));

export const measure = (s, v) => ({
    time: s.t,
    voltage: s.patch.v,
    sodium: way(s.patch.na, -1.22),
    potassium: way(s.patch.k, 4.4),
    gna: s.patch.gna,
    gk: s.patch.gk,
    stimulus: s.stimulus,
    speed: speed(v.diameter, v.myelin),
    bare: s.speeds.bare,
    myelinated: s.speeds.myelinated,
});
