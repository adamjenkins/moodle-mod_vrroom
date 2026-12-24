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

/** A deep breath is taken once and slowly (s: a drawing choice), then so many quiet ones follow. */
const SLOWLY = 10;
const QUIETS = 4;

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

/** The exchange is over so far along the capillary (F18). */
const OVER = 1 / 3;

/** About how long a molecule is on its way (s): a drawing choice, much longer than in truth. */
const CROSSING = 1.5;

/** Capillaries that are drawn, and molecules of each gas on each side of each. */
export const CAPILLARIES = 3;
const BESIDE = 5;

/**
 * Where the molecules cross: both gases on both sides of each capillary, more of them near its beginning, none after a third of it.
 *
 * @param {number} shift Oxygen and carbon dioxide cross beside each other, not at the same place.
 * @returns {Object[]} [{capillary, side (-1 or 1), along (0 to 1: the way beside the air)}, ...]
 */
const crossings = (shift) => Array.from({length: CAPILLARIES * 2 * BESIDE}, (_, i) => ({
    capillary: Math.floor(i / BESIDE / 2),
    side: Math.floor(i / BESIDE) % 2 ? 1 : -1,
    along: OVER * ((i % BESIDE + 0.5 + shift) / BESIDE) ** 1.3,
}));

export const CROSSINGS = {oxygen: crossings(-0.25), carbon: crossings(0.25)};

/** A quiet and a deep breath: the air of each (mL). */
const SIZES = [VOLUMES.tidal, VOLUMES.tidal + VOLUMES.inspiratory];

/**
 * How long one round lasts: a quiet breath, or a deep one and the quiet ones after it.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
const cycle = (v) => (v.depth ? SLOWLY + QUIETS * 60 / v.breaths : 60 / v.breaths);

/**
 * The breath that is taken at a moment.
 *
 * @param {number} t Seconds from the start of the round.
 * @param {Object} v
 * @returns {Object} {deep (0 or 1), whole (s: how long it is), since (s)}
 */
const breathAt = (t, v) => {
    if (v.depth && t < SLOWLY) {
        return {deep: 1, whole: SLOWLY, since: t};
    }
    const [whole, later] = [60 / v.breaths, t - (v.depth ? SLOWLY : 0)];
    // (The end of the round is the end of its last breath.)
    const before = Math.min(v.depth ? QUIETS - 1 : 0, Math.floor(later / whole));
    return {deep: 0, whole, since: later - before * whole};
};

/**
 * The air at a moment of the breath.
 *
 * @param {number} t Seconds from the start of the round.
 * @param {Object} v
 * @returns {Object} {volume, flow (above 0 inward), alveolar, pleural, recoil, deep, share (of this breath), still}
 */
export const air = (t, v) => {
    const {deep, whole, since} = breathAt(t, v);
    const [half, into, out] = [SIZES[deep] / 2, IN * whole, (1 - IN) * whole];
    const inward = since <= into;
    const angle = Math.PI * (inward ? since / into : (since - into) / out);
    const volume = REST + half * (inward ? 1 - Math.cos(angle) : 1 + Math.cos(angle));
    const flow = (inward ? 1 : -1) * half * Math.PI / (inward ? into : out) * Math.sin(angle);
    const alveolar = -RESISTANCE * flow;
    const recoil = RECOIL.rest + RECOIL.more * (volume - REST) / VOLUMES.tidal;
    // At the two turns of a breath: the least that still counts as flowing is a hundredth of its fastest.
    const still = Math.abs(flow) < 0.01 * half * Math.PI / into;
    return {volume, flow, alveolar, recoil, pleural: alveolar - recoil, deep, share: since / whole, still};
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
 * What is breathed in a minute of quiet breathing, and what of it reaches the alveoli.
 *
 * @param {Object} v The settings.
 * @returns {Object}
 */
export const minute = (v) => ({all: v.breaths * VOLUMES.tidal, alveoli: v.breaths * (VOLUMES.tidal - DEAD)});

/**
 * Where a molecule is that goes by itself from the higher to the lower pressure: -1 in the one with more, 1 in the other.
 *
 * @param {number} phase 0 to 1.
 * @returns {number}
 */
const crosses = (phase) => 2 * phase - 1;

export const rate = (v) => 1 / cycle(v);

export const real = cycle;

/**
 * How large a part of the round the first breath is, whose moments are named.
 *
 * @param {Object} v The settings.
 * @returns {number}
 */
const first = (v) => (v.depth ? SLOWLY : 60 / v.breaths) / cycle(v);

/**
 * The gases are followed in quiet breathing alone: a deep breath thins the carbon dioxide in the alveoli and adds oxygen, so the
 * steady values don't hold then (F37).
 *
 * @param {Object} v
 * @returns {Object}
 */
export const moments = (v) => {
    const breath = {rest: 0, contracts: 0.04, flowsin: IN / 2, full: IN, flowsout: (1 + IN) / 2};
    const named = Object.fromEntries(Object.entries(breath).map(([id, at]) => [id, at * first(v)]));
    return v.depth ? named : Object.assign(named, {cellarrives: NAMED, exchanged: NAMED + GAS.stay * OVER / cycle(v)});
};

/** How long after a turn of the breath it still counts as the turn (shares of the breath). */
const TURNS = 0.001;

/**
 * At a turn the title is true only for a moment: then the air flows again.
 *
 * @param {Object} v
 * @returns {Object}
 */
export const lasts = (v) => ({rest: 0.0008 * first(v), full: 0.0008 * first(v)});

export const state = (turn, v) => {
    const at = turn - Math.floor(turn);
    const now = air(at * cycle(v), v);
    const lower = DOWN[now.deep] * (now.volume - REST) / SIZES[now.deep];
    const part = (x) => x - Math.floor(x);
    // Whole numbers of cells and of crossings in a breath, so that each breath looks like the one before.
    const [cells, often] = [Math.round(cycle(v) / EVERY), Math.round(cycle(v) / CROSSING)];
    // Those that cross beside each other don't start together.
    const way = (list, later) => list.map((_, i) => crosses(part(at * often + i * 0.382 + later)));
    const since = (i) => part(at - NAMED - i / cells + 1e-9) * cycle(v);
    const cell = (u) => Object.assign({u, along: u / GAS.stay}, blood(u));
    return Object.assign(now, {
        at,
        contracted: now.share > TURNS && now.share < IN + TURNS,
        filled: (now.volume - REST) / VOLUMES.tidal,
        // From the left dome at rest.
        domes: {right: DOME - lower, left: -lower + 0},
        lower,
        // The one that is followed, and all that are beside the air now.
        cell: v.depth ? null : cell(since(0)),
        cells: Array.from({length: cells}, (_, i) => since(i)).filter((u) => u < GAS.stay).map(cell),
        // How far each is on its way: air is -1, blood is 1.
        oxygen: way(CROSSINGS.oxygen, 0),
        carbon: way(CROSSINGS.carbon, 0.5).map((x) => -x),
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
    cell: s.cell && s.cell.along < 1 ? s.cell.oxygen : null,
    cellcarbon: s.cell && s.cell.along < 1 ? s.cell.carbon : null,
    // So much is breathed in a minute only if all breaths are quiet.
    minute: v.depth ? null : minute(v).all / 1000,
    reaching: v.depth ? null : minute(v).alveoli / 1000,
});
