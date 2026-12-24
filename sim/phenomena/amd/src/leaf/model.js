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
 * A leaf through a time of light: its pores open and close, water is split, carbon dioxide is fixed.
 *
 * @module     vrroomsim_phenomena/leaf/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'open', min: 5, max: 12.5, step: 0.5, start: 12.5},
    {id: 'tag', min: 0, max: 1, step: 1, start: 0},
];

/** One turn, and when the light is on (minutes). */
export const LONG = 160;
export const LIGHT = [10, 110];

/** How long it takes until the pore moves: first hydrogen ions, then potassium, then water, then the cells: a choice (minutes). */
export const LAG = 6;
export const STEPS = {potassium: 2.5, water: 4.5};

/** Below this the pore counts as nearly closed; with so little of its way left it counts as open (micrometres; share). */
const [NEARLY, REST] = [2.3, 0.05];

/** Time constants of the pore: opening, closing (minutes). */
export const SLOWLY = {opening: 23.4, closing: 7.9};

/** The pore when it is closed as far as it closes (micrometres). */
export const SHUT = 2;

/** Seconds on the screen for one turn. */
const SHOWN = 64;

/**
 * When water is split and when carbon dioxide is fixed (minutes): one set of molecules in the time of light, a choice. The first
 * water is split as soon as there is light; the cycle starts more slowly.
 */
export const SPLITS = Array.from({length: 6}, (_, i) => LIGHT[0] + 0.5 + 15 * i);
export const FIXES = Array.from({length: 6}, (_, i) => LIGHT[0] + 8 + 15 * i);

/** So long after the third and the sixth the sugar leaves the cycle. */
export const LEAVES = [FIXES[2] + 2, FIXES[5] + 2];

/** For each carbon dioxide so much is used. */
const COST = {atp: 3, nadph: 2};

/**
 * A pore on its way.
 *
 * @param {number} t Minutes since it began to move.
 * @param {number} from Its width then (micrometres).
 * @param {number} to Its width in the end.
 * @returns {number} micrometres
 */
export const moving = (t, from, to) => to + (from - to) * Math.exp(-t / (to > from ? SLOWLY.opening : SLOWLY.closing));

/**
 * The pore's width.
 *
 * @param {number} t Minutes.
 * @param {number} most The width it goes to in light.
 * @returns {number} micrometres
 */
export const width = (t, most) => {
    const [on, off] = LIGHT.map((x) => x + LAG);
    // It stops opening when the light goes, and closes when the water has begun to leave.
    const at = (x) => (x < on ? SHUT : moving(Math.min(x, LIGHT[1]) - on, SHUT, most));
    return t < off ? at(t) : moving(t - off, at(off), SHUT);
};

/**
 * Which way a gas passes the pores on the whole. In the dark the leaf only respires; in light photosynthesis outweighs that: oxygen
 * from the first splitting on, carbon dioxide from the first fixing on.
 *
 * @param {string} gas oxygen or dioxide
 * @param {number} t Minutes.
 * @returns {number} 1 out of the leaf, -1 into it
 */
export const way = (gas, t) => {
    const works = t >= (gas === 'oxygen' ? SPLITS : FIXES)[0] && t < LIGHT[1];
    return (gas === 'oxygen') === works ? 1 : -1;
};

/**
 * How long the pore is at a width.
 *
 * @param {number} w micrometres
 * @returns {number} micrometres
 */
export const pore = (w) => 17 + 5 * (w - 2) / 10.5;

/**
 * How long the whole stoma is at a width of its pore.
 *
 * @param {number} w micrometres
 * @returns {number} micrometres
 */
export const stoma = (w) => 45 + 2 * (w - 2) / 10.5;

export const rate = () => 1 / SHOWN;

export const real = () => LONG * 60;

export const moments = () => Object.fromEntries(Object.entries({
    dark: 3, split: SPLITS[0] + 0.1, light: LIGHT[0] + STEPS.potassium + 0.2, fix: FIXES[0] + 0.1, swell: LIGHT[0] + LAG + 8,
    sugar: LEAVES[0] + 0.1, open: 106, off: LIGHT[1] + STEPS.potassium + 0.2, close: LIGHT[1] + LAG + 7,
}).map(([id, t]) => [id, t / LONG]));

/**
 * How many molecules have come so far.
 *
 * @param {number} t Minutes.
 * @returns {Object} {split, oxygen, fixed, sugar, made (new water)}
 */
export const ledger = (t) => {
    const count = (list) => list.filter((x) => t >= x).length;
    const [splits, sugar] = [count(SPLITS), count(LEAVES)];
    return {split: 2 * splits, oxygen: splits, fixed: count(FIXES), sugar, made: 3 * sugar};
};

/**
 * What the pore does.
 *
 * @param {number} t Minutes.
 * @param {number} w Its width.
 * @param {number} most The width it goes to in light.
 * @returns {number} 0 nearly closed, 1 opens, 2 closes, 3 open
 */
const poreof = (t, w, most) => {
    const [on, off] = LIGHT.map((x) => x + LAG);
    if (t < on || (t >= off && w < NEARLY)) {
        return 0;
    }
    return t >= off ? 2 : 1 + 2 * Number(most - w <= REST * (most - SHUT));
};

export const state = (turn, v) => {
    const t = (turn - Math.floor(turn)) * LONG;
    const w = width(t, v.open);
    const lit = t >= LIGHT[0] && t < LIGHT[1];
    // How strongly it still moves: what flows into the guard cells, or out of them.
    const since = t - (lit ? LIGHT[0] : LIGHT[1]);
    const moved = Math.abs((lit ? v.open : SHUT) - w) / (v.open - SHUT);
    const rest = since < LAG ? 1 : moved;
    const inward = lit ? 1 : -1;
    const flow = (from) => (since >= from ? inward * rest : 0);
    return {
        t, w, lit, tag: v.tag, share: (w - SHUT) / (12.5 - SHUT),
        // Above 0 into the cells, below 0 out of them.
        flows: {hydrogen: lit ? -1 : 0, potassium: flow(STEPS.potassium), water: flow(STEPS.water)},
        ledger: ledger(t),
        ways: {oxygen: way('oxygen', t), dioxide: way('dioxide', t)},
        // Nearly closed, opens, closes, open.
        pore: poreof(t, w, v.open),
    };
};

export const measure = (s) => ({
    minutes: s.t,
    light: Number(s.lit),
    pore: s.pore,
    width: s.w,
    length: pore(s.w),
    oxygenway: Number(s.ways.oxygen > 0),
    dioxideway: Number(s.ways.dioxide > 0),
    split: s.ledger.split,
    oxygen: s.ledger.oxygen,
    fixed: s.ledger.fixed,
    sugar: s.ledger.sugar,
    atp: COST.atp * s.ledger.fixed,
    nadph: COST.nadph * s.ledger.fixed,
});
