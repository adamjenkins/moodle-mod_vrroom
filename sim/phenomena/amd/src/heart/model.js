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
 * One beat of an average healthy man's heart, 66 a minute, as numbers: volumes, pressures, valves, movement, excitation.
 *
 * The corners (volumes, phase lengths, pressures at named points, travel, twist) are measured values from the literature; every
 * value between them is calculated. t = 0 is the closing of the mitral valve. A valve is open while the pressure before it is
 * higher than the pressure behind it: nothing else opens or shuts it.
 *
 * @module     vrroomsim_phenomena/heart/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {Object[]} Nothing to set: the heart beats at 66 a minute. How fast one watches it is the exhibit's own setting. */
export const PARAMS = [];

/** @var {number} One beat (ms). */
export const BEAT = 909;

/** @var {number} So many times slower than in truth it runs at the exhibit's own speed. */
const SLOW = 10;

/** @var {Object} When things change (ms): the valves, the end of early filling, the contraction of the atria. */
const T = {tense: 0, eject: 40, relax: 330, fill: 425, filled: 665, atria: 775, emptied: 885};

/** @var {number} What each ventricle gives in a beat (ml). */
const STROKE = 94;

/** @var {Object} Volumes (ml): filled, before the atria contract; for the atria: smallest, before they contract, largest. */
const VOLUME = {
    lv: {full: 145, before: 126}, rv: {full: 169, before: 149},
    la: {least: 31, before: 50, most: 77}, ra: {least: 51, before: 71, most: 109},
};

/** @var {number} The share of their filling the atria have while the ventricles empty (chosen). */
const DRAWN = 0.9;

/** @var {Object} Pressures at some moments (mmHg). Those not listed follow from their neighbour's (see pressures()). */
const PRESSURE = {
    lv: [[0, 9], [40, 80], [165, 120], [250, 113], [330, 97], [425, 13]],
    rv: [[0, 4], [40, 9], [165, 25], [250, 21], [330, 14], [425, 5]],
    la: [[0, 9], [60, 9.5], [130, 5], [330, 10], [425, 13], [545, 7], [700, 8], [775, 8], [835, 10], [909, 9]],
    ra: [[0, 4], [60, 4], [130, 1.5], [330, 4], [425, 5], [545, 2], [700, 2.8], [775, 3], [835, 4.5], [909, 4]],
    ao: [[330, 97], [355, 100], [500, 94], [909, 81.5], [949, 80]],
    pa: [[330, 14], [355, 15], [500, 12.5], [909, 9.4], [949, 9]],
};

/** @var {Object} The turn of apex and base (degrees), seen from the apex, against the clock positive. */
const TWIST = {
    apex: [[0, 0], [40, 0], [330, 10], [425, 6], [665, 0], [909, 0]],
    base: [[0, 0], [100, 2], [330, -3.5], [425, -2.1], [665, 0], [909, 0]],
};

/** @var {Object} How far each place moves towards the apex when the ventricles are empty; the apex itself moves up (mm). */
export const TRAVEL = {septal: 14, lateral: 16, inferior: 17, anterior: 14, aortic: 14, tricuspid: 25, apex: 1.5};

/** @var {number[]} How long a valve's leaflets take to open and to shut (ms; chosen). */
const MOVES = {out: [30, 40], into: [55, 24]};

/**
 * The excitation: [when it comes, when it has passed] (ms; the second may lie in the next beat). The ventricles' is the QRS.
 */
const SIGNAL = {
    sinus: [684, 709], atria: [709, 799], avnode: [734, 834], bundle: [834, 842], branches: [842, 851], purkinje: [851, 859],
    ventricles: [859, 934],
};

/** @var {number[][]} The ECG's waves: middle (ms), half its width (ms), height (a share of the R wave; drawn, not measured). */
const WAVES = [[754, 45, 0.13], [869, 10, -0.08], [889, 16, 1], [912, 14, -0.18], [240, 90, 0.28]];

/** @var {Object} Where the waves begin (ms). */
export const ECG = {p: 709, qrs: 859, t: 150};

/** @var {Object} The named moments (ms), each well inside its phase. */
const MOMENTS = {tensing: 20, ejection: 137, relaxing: 378, filling: 545, pause: 700, atria: 830};

const ease = (x) => {
    const k = Math.min(1, Math.max(0, x));
    return (1 - Math.cos(Math.PI * k)) / 2;
};

/**
 * A smooth line through points that never goes beyond its neighbours (cubic pieces after Fritsch and Carlson).
 *
 * @param {number[][]} points [[ms, value], ...]
 * @param {number} t
 * @returns {number}
 */
const through = (points, t) => {
    const last = points.length - 1;
    if (t <= points[0][0]) {
        return points[0][1];
    }
    if (t >= points[last][0]) {
        return points[last][1];
    }
    const slope = (i) => (points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]);
    const lean = (i) => {
        if (i === 0 || i === last || slope(i - 1) * slope(i) <= 0) {
            return 0;
        }
        return 2 * slope(i - 1) * slope(i) / (slope(i - 1) + slope(i));
    };
    const i = points.findIndex((p) => p[0] > t) - 1;
    const wide = points[i + 1][0] - points[i][0];
    const x = (t - points[i][0]) / wide;
    return points[i][1] * (1 + 2 * x) * (1 - x) ** 2 + points[i + 1][1] * x * x * (3 - 2 * x)
        + wide * x * (1 - x) * (lean(i) * (1 - x) - lean(i + 1) * x);
};

/**
 * How much of the stroke is out, from 0 to 1.
 *
 * @param {number} t The moment in the beat, in ms.
 * @returns {number}
 */
const given = (t) => {
    const s = Math.min(1, Math.max(0, (t - T.eject) / (T.relax - T.eject)));
    return 6 * s ** 2 - 8 * s ** 3 + 3 * s ** 4;
};

const early = (t) => ease((t - T.fill) / (T.filled - T.fill));
const late = (t) => ease((t - T.atria) / (T.emptied - T.atria));

/**
 * The volumes of the four hollow spaces (ml), papillary muscles and chords counted in.
 *
 * @param {number} t ms
 * @returns {Object} {lv, rv, la, ra}
 */
export const volumes = (t) => {
    const ventricle = ({full, before}) => full - STROKE * given(t)
        + (before - full + STROKE) * early(t) + (full - before) * late(t);
    const atrium = ({least, before, most}) => least
        + (most - least) * (DRAWN * given(t) + (1 - DRAWN) * ease((t - T.relax) / (T.fill - T.relax)))
        - (most - before) * early(t) - (before - least) * late(t);
    return {lv: ventricle(VOLUME.lv), rv: ventricle(VOLUME.rv), la: atrium(VOLUME.la), ra: atrium(VOLUME.ra)};
};

/**
 * The pressures (mmHg). While a valve is open the two sides differ little: more, the faster the blood runs.
 *
 * @param {number} t ms
 * @returns {Object} {lv, ao, la, rv, pa, ra}
 */
export const pressures = (t) => {
    const p = {la: through(PRESSURE.la, t), ra: through(PRESSURE.ra, t)};
    const s = (t - T.eject) / (T.relax - T.eject);
    const push = s > 0 && s < 1 ? 27 / 4 * s * (1 - s) ** 2 : 0;
    const x = (t - T.fill) / (BEAT - T.fill);
    // Early in the filling, during the contraction of the atria, and hardly anything between.
    const bump = (from, to) => (t > from && t < to ? Math.sin(Math.PI * (t - from) / (to - from)) : 0);
    const suck = x > 0 && x < 1 ? 0.2 * Math.sin(Math.PI * x) + 2 * bump(T.fill, T.filled) + bump(T.atria, T.emptied) * 0.8 : 0;
    p.lv = t < T.fill ? through(PRESSURE.lv, t) : p.la - suck;
    p.rv = t < T.fill ? through(PRESSURE.rv, t) : p.ra - suck / 2;
    const after = t < T.eject ? t + BEAT : t;
    p.ao = t >= T.eject && t < T.relax ? p.lv - 2 * push : through(PRESSURE.ao, after);
    p.pa = t >= T.eject && t < T.relax ? p.rv - push : through(PRESSURE.pa, after);
    return p;
};

/**
 * How far a valve is open: 0 shut, 1 as far as it goes.
 *
 * @param {number} t
 * @param {number} before Pressure before it.
 * @param {number} behind Pressure behind it.
 * @param {number} from When it opens.
 * @param {number} to When it is shut.
 * @param {number[]} moves
 * @returns {number}
 */
const opened = (t, before, behind, from, to, moves) => (before - behind > 1e-9
    ? Math.min(ease((t - from) / moves[0]), ease((to - t) / moves[1])) : 0);

/**
 * Everything at a moment.
 *
 * @param {number} turn Beats gone by.
 * @returns {Object} {turn, t (ms), volume, pressure, valve (0 to 1), empty (share of the stroke that is out), twist {apex, base},
 *     signal {place: 0 before, up to 1}, ecg, phase, stage}
 */
export const state = (turn) => {
    const t = (turn % 1) * BEAT;
    const pressure = pressures(t);
    const volume = volumes(t);
    const into = (atrium, ventricle) => opened(t, pressure[atrium], pressure[ventricle], T.fill, BEAT, MOVES.into);
    const out = (ventricle, artery) => opened(t, pressure[ventricle], pressure[artery], T.eject, T.relax, MOVES.out);
    const signal = {};
    let stage = 0;
    Object.entries(SIGNAL).forEach(([place, [from, to]], i) => {
        const since = t < to - BEAT ? t + BEAT : t;
        signal[place] = Math.min(1, Math.max(0, (since - from) / (to - from)));
        if (since >= from && since < to) {
            stage = i + 1;
        }
    });
    const ecg = WAVES.reduce((sum, [middle, half, high]) => {
        const away = Math.abs(((t - middle) % BEAT + 1.5 * BEAT) % BEAT - BEAT / 2);
        return sum + (away < half ? high * (1 + Math.cos(Math.PI * away / half)) / 2 : 0);
    }, 0);
    return {
        turn, t, volume, pressure, signal, stage, ecg,
        valve: {mitral: into('la', 'lv'), tricuspid: into('ra', 'rv'), aortic: out('lv', 'ao'), pulmonary: out('rv', 'pa')},
        empty: (VOLUME.lv.full - volume.lv) / STROKE,
        twist: {apex: through(TWIST.apex, t), base: through(TWIST.base, t)},
        phase: [T.eject, T.relax, T.fill, T.filled, T.atria, BEAT].findIndex((end) => t < end),
    };
};

/**
 * How much blood has run through each valve, and into each atrium from the veins, since the beat began (ml).
 *
 * @param {number} t ms
 * @returns {Object} {mitral, tricuspid, aortic, pulmonary, lungs (into the left atrium), body (into the right)}
 */
export const run = (t) => {
    const now = volumes(t);
    const first = volumes(0);
    const out = STROKE * given(t);
    const mitral = now.lv - first.lv + out;
    const tricuspid = now.rv - first.rv + out;
    return {
        mitral, tricuspid, aortic: out, pulmonary: out,
        lungs: now.la - first.la + mitral, body: now.ra - first.ra + tricuspid,
    };
};

/** @var {number} So much blood one drawn body stands for (ml): 47 of them are one stroke. */
export const DROP = 2;

/** @var {number} How far along the artery the blood is drawn (ml). */
const ALONG = 70;

/** @var {number} How far back into the veins (ml). */
const BACK = 24;

/**
 * Where the drawn bodies of blood are. Each side is a queue: what comes from the veins pushes on nothing, what a valve lets through
 * moves on, and none overtakes another. So no body can pass a valve but with the volume that runs through it.
 *
 * @param {number} turn Beats gone by.
 * @returns {Object} {left, right}: [[number of the body, place (0 vein, 1 atrium, 2 ventricle, 3 artery), share of the way]]
 */
export const blood = (turn) => {
    const t = (turn % 1) * BEAT;
    const now = volumes(t);
    const gone = run(t);
    const side = (entered, atrium, ventricle) => {
        const list = [];
        const out = entered - atrium - ventricle;
        const borders = [entered + BACK, entered, entered - atrium, out, out - ALONG];
        // Numbered from the beat's own start, so that they are the same in every beat.
        for (let i = Math.floor(borders[0] / DROP); i * DROP > borders[4]; i--) {
            const place = borders.findIndex((b, k) => k > 0 && i * DROP >= b) - 1;
            if (place >= 0) {
                const number = (i % (STROKE / DROP) + STROKE / DROP) % (STROKE / DROP);
                list.push([number, place, (borders[place] - i * DROP) / (borders[place] - borders[place + 1])]);
            }
        }
        return list;
    };
    return {left: side(gone.lungs, now.la, now.lv), right: side(gone.body, now.ra, now.rv)};
};

/**
 * What the readouts say.
 *
 * @param {Object} s From state().
 * @returns {Object}
 */
export const measure = (s) => ({
    phase: s.phase, time: s.t,
    inflow: s.valve.mitral > 0 ? 1 : 0, outflow: s.valve.aortic > 0 ? 1 : 0,
    lv: s.volume.lv, rv: s.volume.rv, la: s.volume.la, ra: s.volume.ra,
    plv: s.pressure.lv, pao: s.pressure.ao, pla: s.pressure.la, prv: s.pressure.rv, ppa: s.pressure.pa, pra: s.pressure.ra,
    signal: s.stage,
});

/** Beats for each second of the exhibit's clock. */
export const rate = () => 1000 / BEAT / SLOW;

/** How many seconds a beat takes in truth. */
export const real = () => BEAT / 1000;

/** The named moments: where in the beat each is. */
export const moments = () => Object.fromEntries(Object.entries(MOMENTS).map(([id, ms]) => [id, ms / BEAT]));
