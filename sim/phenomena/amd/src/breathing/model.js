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
 * The numbers of breathing: air in the lungs, the pressures that move it, and the two gases between air and blood.
 *
 * Volumes in mL, pressures in mmHg against the air outside, heights in cm, times in seconds; an adult at rest
 * (dev-docs phenomena/facts/16-breathing.md).
 *
 * @module     vrroomsim_phenomena/breathing/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'breaths', min: 12, max: 18, step: 1, start: 12},
    {id: 'depth', min: 0, max: 1, step: 1, start: 0},
];

/** What an average man's lungs hold. */
export const VOLUMES = {residual: 1200, expiratory: 1200, tidal: 500, inspiratory: 3100};

/** After a quiet breath out. */
const REST = VOLUMES.residual + VOLUMES.expiratory;

/** Air that only fills the pipes. */
const DEAD = 150;

/** The part of a breath that goes in. */
const IN = 0.4;

/** The pressure in the alveoli is so much for each mL/s: 1 mmHg when a quiet breath at 12 a minute flows fastest. */
const RESISTANCE = 1 / (250 * Math.PI / 2);

/** The lungs pull inward by so much at rest, and by so much more for each 500 mL: known is only that it grows. */
const RECOIL = {rest: 4, more: 2};

/** How far the diaphragm goes down in a quiet and in a deep breath, and how much higher its right dome is. */
const DOWN = [2, 5.5];
const DOME = 1;

/** The lobes of each lung, and how long its main bronchus is, in cm. The person's own right and left. */
export const LUNGS = {right: {lobes: 3, bronchus: 2.5}, left: {lobes: 2, bronchus: 5}};

/** The gases: in the alveoli, in the blood that arrives, and the time a red cell is beside the air. */
export const GAS = {oxygen: {air: 104, arrives: 40}, carbon: {air: 40, arrives: 45}, stay: 0.75, settles: 0.0625};

/** Red cells enter the capillary about so often (s); the one whose moments are named enters at this share of the breath. */
const EVERY = 0.15;
const NAMED = 0.5;

/** Molecules of each gas on their way, and about how long each takes (s): a drawing choice. */
const CROSSING = 1.5;
const MOLECULES = 12;

/**
 * The air of one breath.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
const breath = (v) => VOLUMES.tidal + (v.depth ? VOLUMES.inspiratory : 0);

/**
 * How long one breath lasts.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
const cycle = (v) => 60 / v.breaths;

/**
 * The air at a moment of the breath.
 *
 * @param {number} t Seconds from its start.
 * @param {Object} v
 * @returns {Object} {volume, flow (above 0 inward), alveolar, pleural, recoil}
 */
export const air = (t, v) => {
    const [half, into, out] = [breath(v) / 2, IN * cycle(v), (1 - IN) * cycle(v)];
    const inward = t <= into;
    const angle = Math.PI * (inward ? t / into : (t - into) / out);
    const volume = REST + half * (inward ? 1 - Math.cos(angle) : 1 + Math.cos(angle));
    const flow = (inward ? 1 : -1) * half * Math.PI / (inward ? into : out) * Math.sin(angle);
    const alveolar = -RESISTANCE * flow;
    const recoil = RECOIL.rest + RECOIL.more * (volume - REST) / VOLUMES.tidal;
    return {volume, flow, alveolar, recoil, pleural: alveolar - recoil};
};

/**
 * The gases in the blood, so long after it reached the alveoli. That they get there is measured, the curve is a drawing choice.
 *
 * @param {number} u Seconds.
 * @returns {Object} {oxygen, carbon} mmHg
 */
export const blood = (u) => {
    const [left, {oxygen, carbon}] = [Math.exp(-u / GAS.settles), GAS];
    return {oxygen: oxygen.air + (oxygen.arrives - oxygen.air) * left, carbon: carbon.air + (carbon.arrives - carbon.air) * left};
};

/**
 * What is breathed in a minute, and what of it reaches the alveoli.
 *
 * @param {Object} v The settings.
 * @returns {Object}
 */
export const minute = (v) => ({all: v.breaths * breath(v), alveoli: v.breaths * (breath(v) - DEAD)});

/**
 * Where a molecule is that goes by itself from the higher to the lower pressure: -1 in the one with more, 1 in the other.
 *
 * @param {number} phase 0 to 1.
 * @returns {number}
 */
const crosses = (phase) => 2 * phase - 1;

export const rate = (v) => v.breaths / 60;

export const real = cycle;

export const moments = (v) => {
    return {rest: 0, contracts: 0.04, flowsin: IN / 2, full: IN, flowsout: (1 + IN) / 2, cellarrives: NAMED,
        exchanged: NAMED + GAS.stay / 3 / cycle(v)};
};

/** How long after a turn of the breath it still counts as the turn (turns). */
const TURNS = 0.001;

/** At a turn the title is true only for a moment: then the air flows again. */
const stands = 0.0008;
export const lasts = () => ({rest: stands, full: stands});

export const state = (turn, v) => {
    const at = turn - Math.floor(turn);
    const now = air(at * cycle(v), v);
    const lower = DOWN[v.depth] * (now.volume - REST) / breath(v);
    const part = (x) => x - Math.floor(x);
    // Whole numbers of cells and of crossings in a breath, so that each breath looks like the one before.
    const [cells, crossings] = [Math.round(cycle(v) / EVERY), Math.round(cycle(v) / CROSSING)];
    const since = (i) => part(at - NAMED - i / cells + 1e-9) * cycle(v);
    const cell = (u) => Object.assign({u, along: u / GAS.stay}, blood(u));
    return Object.assign(now, {
        at,
        // At the two turns of a breath: the least that still counts as flowing is a hundredth of the fastest.
        still: Math.abs(now.flow) < 0.01 * breath(v) / 2 * Math.PI / (IN * cycle(v)),
        contracted: at > TURNS && at < IN + TURNS,
        filled: (now.volume - REST) / VOLUMES.tidal,
        // From the left dome at rest.
        domes: {right: DOME - lower, left: -lower + 0},
        lower,
        // The one that is followed, and all that are beside the air now.
        cell: cell(since(0)),
        cells: Array.from({length: cells}, (_, i) => since(i)).filter((u) => u < GAS.stay).map(cell),
        // How far each is on its way: air is -1, blood is 1.
        oxygen: Array.from({length: MOLECULES}, (_, i) => crosses(part(at * crossings + i / MOLECULES))),
        carbon: Array.from({length: MOLECULES}, (_, i) => -crosses(part(at * crossings + (i + 0.5) / MOLECULES))),
    });
};

/**
 * A sign as one of three words.
 *
 * @param {number} x
 * @param {boolean} still
 * @returns {number} 0: none, 1: below, 2: above
 */
const words = (x, still) => (still ? 0 : [1, 0, 2][Math.sign(x) + 1]);

export const measure = (s, v) => ({
    volume: s.volume / 1000,
    air: words(-s.flow, s.still),
    muscles: s.contracted ? 1 : 0,
    alveolar: words(s.alveolar, s.still),
    diaphragm: s.lower,
    // Only while the cell that is followed is beside the air.
    cell: s.cell.along < 1 ? s.cell.oxygen : null,
    cellcarbon: s.cell.along < 1 ? s.cell.carbon : null,
    minute: minute(v).all / 1000,
    reaching: minute(v).alveoli / 1000,
});
