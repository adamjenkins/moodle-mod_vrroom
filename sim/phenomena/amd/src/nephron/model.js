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
 * The numbers of a nephron: what becomes of the fluid on its way from the blood to the urine.
 *
 * Osmolarity in mOsm/L; depth is 0 at the border of cortex and medulla, 1 at the tip of the medulla, below 0 in the cortex (dev-
 * docs phenomena/facts/21-nephron.md).
 *
 * @module     vrroomsim_phenomena/nephron/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'adh', min: 0, max: 1, step: 0.25, start: 1},
];

/** Seconds of one run, and its parts: the fluid's way until, then it stands at the end until the blood's way begins. */
const RUN = 50;
const FLUID = 0.8;
const BLOODY = 0.82;

/** The border of outer and inner medulla: here the ascending limb becomes thick. */
export const THICK = 5 / 17;

/** Percent of the filtered water that goes back to the blood before the connecting tubule. */
export const WATER = {pct: 67, descending: 15, ascending: 0, dct: 0};
const ENTERS = 100 - WATER.pct - WATER.descending;

/** Percent that leaves later by what ADH does: connecting tubule, duct in the cortex; and without ADH, deepest. */
const LATE = {connecting: 8, cortex: 6.4, deepest: 8};
const DEEPEST = 0.6;

/** The tip of the medulla without and with full ADH; the fluid at the border going up, at the macula densa, after the DCT. */
const TIP = [780, 1200];
const [BORDER, MACULA, DILUTE] = [200, 100, 60];

/** How deep the glomerulus lies: just above the medulla. */
const HOME = -0.18;

/** Pressures at the filter in mmHg: the blood pushes out, capsule and blood proteins hold back. */
const PUSH = {blood: 55, capsule: 15, proteins: 30};

/** Filtered in a minute in mL, and mOsm that leave with the urine in a day. */
const FILTERED = 125;
const LOAD = 1078;

/**
 * The fluid's way: each part's share of the way (a drawing choice), and from which depth to which it goes.
 */
export const PARTS = [
    {id: 'capsule', share: 0.05, from: HOME, to: HOME},
    {id: 'pct', share: 0.2, from: HOME, to: 0},
    {id: 'descending', share: 0.15, from: 0, to: 1},
    {id: 'ascending', share: 0.15, from: 1, to: HOME},
    {id: 'dct', share: 0.1, from: HOME, to: -0.45},
    {id: 'connecting', share: 0.08, from: -0.45, to: -0.4},
    {id: 'duct', share: 0.27, from: -0.4, to: 1},
];

/** Where in the cortex the connecting tubule becomes the collecting duct, as a part of the way from the DCT to the medulla. */
const JOINS = 0.4;

/** The blood's way: afferent arteriole, the glomerulus, efferent arteriole, down and up beside the loop, vein. */
export const BLOOD = [
    {id: 'afferent', share: 0.15, from: -0.6, to: HOME},
    {id: 'glomerulus', share: 0.15, from: HOME, to: HOME},
    {id: 'efferent', share: 0.1, from: HOME, to: 0},
    {id: 'vasadown', share: 0.25, from: 0, to: 1},
    {id: 'vasaup', share: 0.25, from: 1, to: 0},
    {id: 'vein', share: 0.1, from: 0, to: -0.6},
];

const mix = (a, b, k) => a + (b - a) * k;

/**
 * How concentrated the tip of the medulla is: less without ADH.
 *
 * @param {number} adh 0 to 1
 * @returns {number}
 */
export const tip = (adh) => mix(...TIP, adh);

/**
 * How concentrated the surroundings of the tubules are.
 *
 * @param {number} d Depth.
 * @param {number} [adh] 0 to 1
 * @returns {number}
 */
export const surroundings = (d, adh = 1) => mix(300, tip(adh), Math.max(0, d));

/**
 * In the descending limb: water leaves until it is like the surroundings.
 *
 * @param {number} d Depth.
 * @param {number} [adh] 0 to 1
 * @returns {number}
 */
export const descending = (d, adh = 1) => surroundings(d, adh);

/**
 * In the ascending limb: salt leaves, water can't, up to the macula densa.
 *
 * @param {number} d Depth.
 * @param {number} [adh] 0 to 1
 * @returns {number}
 */
export const ascending = (d, adh = 1) => (d > 0 ? mix(BORDER, tip(adh), d) : mix(BORDER, MACULA, Math.min(1, d / HOME)));

/**
 * From the end of the DCT to the medulla.
 *
 * @param {number} c 0 to 1
 * @param {number} adh 0 to 1
 * @returns {number}
 */
export const cortical = (c, adh) => DILUTE + (300 - DILUTE) * adh * c;

/**
 * In the collecting duct in the medulla.
 *
 * @param {number} d Depth.
 * @param {number} adh 0 to 1
 * @returns {number}
 */
export const collecting = (d, adh) => DILUTE + adh * (surroundings(d, adh) - DILUTE);

/**
 * Urine in a day, for the same load.
 *
 * @param {number} osmolarity Of the urine.
 * @returns {number} L
 */
export const urine = (osmolarity) => LOAD / osmolarity;

/**
 * Percent of the filtered water that ends as urine: the litres, once more.
 *
 * @param {number} adh 0 to 1
 * @returns {number}
 */
const passed = (adh) => 100 * urine(collecting(1, adh)) / filtered();

/** What is left to push fluid through the filter, in mmHg. */
export const net = () => PUSH.blood - PUSH.capsule - PUSH.proteins;

/** What is filtered in a day, in L. */
export const filtered = () => FILTERED * 60 * 24 / 1000;

/**
 * Where on a way of several parts one is.
 *
 * @param {Array} parts
 * @param {number} along 0 up to 1
 * @returns {Object} {id, index, k (0 to 1 in this part), depth, down (1 down, -1 up, 0 neither)}
 */
export const place = (parts, along) => {
    let left = Math.min(1, Math.max(0, along));
    let index = 0;
    while (index < parts.length - 1 && left >= parts[index].share - 1e-12) {
        left -= parts[index].share;
        index++;
    }
    const {id, share, from, to} = parts[index];
    const k = Math.min(1, Math.max(0, left / share));
    return {id, index, k, depth: from + (to - from) * k, down: Math.sign(to - from)};
};

/**
 * Percent of the filtered water still in the tubule at a place: the one budget that drops, readouts and litres are taken from.
 *
 * @param {Object} at From place().
 * @param {number} adh 0 to 1
 * @returns {number}
 */
const remains = (at, adh) => {
    const {id, k, depth} = at;
    // How much of its work ADH does: from none to all of it.
    const most = ENTERS - passed(1) - LATE.deepest;
    const works = (ENTERS - passed(adh) - LATE.deepest) / most;
    const medulla = LATE.deepest + most - LATE.connecting - LATE.cortex;
    return {
        capsule: () => 100, pct: () => 100 - WATER.pct * k, descending: () => 100 - WATER.pct - WATER.descending * k,
        ascending: () => ENTERS, dct: () => ENTERS, connecting: () => ENTERS - works * LATE.connecting * k,
        duct: () => ENTERS - works * (LATE.connecting + LATE.cortex * (1 - Math.min(0, depth) / PARTS[6].from)
            + medulla * Math.max(0, depth)) - (1 - works) * LATE.deepest * Math.max(0, depth - DEEPEST) / (1 - DEEPEST),
    }[id]();
};

/**
 * The fluid at a place of its way.
 *
 * @param {Object} at From place().
 * @param {number} adh 0 to 1
 * @returns {Object} {osmolarity, water, salt (what goes out through the wall: 0 none, above it some), left (percent of the
 *     filtered water still in the tubule)}
 */
export const fluid = (at, adh) => {
    const {id, k, depth} = at;
    // On the way through the cortex the connecting tubule is the first part, the collecting duct the rest.
    const inCortex = id === 'connecting' ? JOINS * k : JOINS + (1 - JOINS) * (1 - Math.min(0, depth) / PARTS[6].from);
    const osmolarity = {
        capsule: () => 300, pct: () => 300,
        descending: () => descending(depth, adh), ascending: () => ascending(depth, adh), dct: () => mix(MACULA, DILUTE, k),
        connecting: () => cortical(inCortex, adh),
        duct: () => (depth < 0 ? cortical(inCortex, adh) : collecting(depth, adh)),
    }[id]();
    return {
        osmolarity,
        // Without ADH some water still leaves the deepest duct.
        water: {pct: 1, descending: 1, connecting: adh, duct: adh || (depth >= DEEPEST ? 1 : 0)}[id] || 0,
        // In the thin part, deep down, salt leaves too; only the thick part pumps it.
        salt: {pct: 1, ascending: 1, dct: 1, connecting: 1, duct: 1}[id] || 0,
        pumped: id === 'ascending' && depth < THICK,
        glucose: {capsule: 1, pct: 1 - k}[id] || 0,
        left: remains(at, adh),
    };
};

/**
 * The drops of water that leave, one for each whole percent of the filtered water, each where the budget reaches it.
 *
 * @param {number} adh 0 to 1
 * @returns {Object[]} {id: the part, k: how far along it (0 to 1)}
 */
export const drops = (adh) => Array.from({length: Math.floor(100 - passed(adh) + 1e-9)}, (_, i) => {
    let [low, high] = [0, 1];
    for (let n = 0; n < 40; n++) {
        const middle = (low + high) / 2;
        [low, high] = 100 - remains(place(PARTS, middle), adh) < i + 0.5 ? [middle, high] : [low, middle];
    }
    const {id, k} = place(PARTS, high);
    return {id, k};
});

export const rate = () => 1 / RUN;

/**
 * When the fluid, or the blood, is at a place of its way.
 *
 * @param {Array} parts
 * @param {string} id
 * @param {number} k How far in that part, 0 to 1.
 * @returns {number} 0 to 1 of that way
 */
const way = (parts, id, k) => {
    const index = parts.findIndex((one) => one.id === id);
    return parts.slice(0, index).reduce((sum, one) => sum + one.share, 0) + parts[index].share * k;
};

export const moments = () => ({
    filtration: 0.01,
    pct: FLUID * way(PARTS, 'pct', 0.5),
    down: FLUID * way(PARTS, 'descending', 0.5),
    hairpin: FLUID * way(PARTS, 'ascending', 0),
    up: FLUID * way(PARTS, 'ascending', 0.65),
    macula: FLUID * way(PARTS, 'dct', 0),
    connecting: FLUID * way(PARTS, 'connecting', 0.5),
    duct: FLUID * way(PARTS, 'duct', 0.6),
    urine: FLUID,
    vasa: BLOODY + (1 - BLOODY) * way(BLOOD, 'vasadown', 0.5),
});

/**
 * The readouts that count: those of what is followed now, the fluid or the blood.
 *
 * @param {Object} v The settings.
 * @param {number} turn
 * @returns {string[]}
 */
export const shows = (v, turn) => {
    const at = turn - Math.floor(turn);
    return [...(at < BLOODY ? ['part', 'osmolarity', 'around', 'water', 'salt', 'left'] : ['blood']), 'urine', 'volume'];
};

export const state = (turn, v) => {
    const at = turn - Math.floor(turn);
    const here = place(PARTS, Math.min(at / FLUID, 1));
    const blood = at < BLOODY ? null : place(BLOOD, (at - BLOODY) / (1 - BLOODY));
    const end = collecting(1, v.adh);
    return {
        at, here, blood, fluid: fluid(here, v.adh), surroundings: surroundings(here.depth, v.adh),
        urine: {osmolarity: end, litres: urine(end)},
        // Where the fluid and the blood stand on their ways, 0 to 1; both go on flowing, whichever is followed.
        flows: {fluid: at / FLUID, blood: (at - BLOODY) / (1 - BLOODY)},
    };
};

export const measure = (s) => ({
    part: s.here.index,
    osmolarity: s.fluid.osmolarity,
    around: s.surroundings,
    water: s.fluid.water > 0 ? 1 : 0,
    salt: s.fluid.salt,
    left: s.fluid.left,
    urine: s.urine.osmolarity,
    volume: s.urine.litres,
    blood: s.blood ? s.blood.index + 1 : 0,
});
