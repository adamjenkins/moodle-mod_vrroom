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
 * A stratovolcano and its eruption: the numbers (dev-docs phenomena/facts/30-volcano.md).
 *
 * Two stories: an eruption by the visitor's settings, and Mount St. Helens on 18 May 1980. Lengths in km; heights above the foot of
 * the cone, depths below it. The steps of a story are not to scale in time. Which moments there are depends on what happens.
 *
 * @module     vrroomsim_phenomena/volcano/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {Object} The cone: its height, the radius of its foot and of its crater (km). A design choice, true to scale. */
export const CONE = {height: 2.5, foot: 6, crater: 0.25};

/** @var {number[]} The slope at the foot and at the crater (degrees). */
const SLOPES = [10, 30];

/** @var {Object} The magma's store under the volcano: top and bottom (km down), radius at its top and at its widest. */
export const STORE = {top: 6, bottom: 14, neck: 0.2, radius: 0.5};

/** @var {number} The conduit's radius at depth (km), and how many times wider it is drawn. */
const CONDUIT = 0.04;
export const WIDER = 4;

/** @var {number} The share of bubbles at which the foam breaks in the drawing: a classic rule, not a law. */
export const BREAKS = 0.75;

/** @var {number} The gas dissolved in the magma of 18 May 1980 (% by weight), whatever the visitor has set. */
const GAS80 = 4.6;

/** @var {number[]} How much of its gas a magma keeps on the way up: by how easily the gas gets out, and by how thick it is. */
const KEPT = [0.85, 0.5, 0.15];
const HOLDS = [0.6, 1, 1.2];

/** @var {number[]} The gas kept (% by weight) from which a magma may explode, from which it does here, and from which it must. */
const SCORES = [1.7, 2.4, 3.1];

/** @var {Object} How fast things go (km an hour), and how hot flows of ash and rock are (degrees C): from, to. */
export const FLOWS = {lava: [1, 5], own: {speed: [80, 130], heat: [200, 700]}, helens: {speed: [80, 130], heat: [700, 700]}};

/**
 * Mount St. Helens: the summit before and after (feet), which way the side went; the top of the first cloud and of the last tall
 * column (km, taken as above sea level), the rock erupted a second in the tall column (kg).
 *
 * @var {Object}
 */
export const HELENS = {before: 9677, after: 8363, towards: 'north', cloud: 24, again: 19, rock: 1.94e7};

/** @var {number} How high the low fountains are drawn (km): a choice, no number was found. */
const FOUNTAIN = 2;

/** @var {Object} The magma that had risen into the cone by May 1980: 0.11 cubic km, drawn as a ball (km). */
export const CRYPTO = {north: 0.85, up: 1.6, radius: 0.297};

/** @var {Object} The domes: how wide and how high (km). That of 1980 to 1986 is measured, the other fits its crater. */
export const DOMES = {helens: {wide: 1.08, high: 0.267}, own: {wide: 0.48, high: 0.24}};

/** @var {Object} The way the ash of 1980 went: east-north-east, as a direction. */
const ASH80 = {north: Math.sin(Math.PI / 8), east: Math.cos(Math.PI / 8)};

// A smooth way through points [north, east] (km), by the share (0 to 1) of it.
const through = (points) => (t) => {
    const at = Math.min(1, Math.max(0, t)) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(at));
    const f = at - i;
    const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]];
    return [0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * f + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * f * f
        + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * f * f * f));
};

/**
 * The valleys the mudflows of 1980 took, as far as the block goes: ways of [north, east] (km). The largest, in the North Fork
 * Toutle, ran north and then west.
 *
 * @var {Object[]}
 */
export const VALLEYS = [
    {id: 'northfork', largest: true, way: through([[2.2, 0.1], [4, 0.3], [5.8, 0], [6.7, -1.4], [6.6, -2.6], [7, -3.8]])},
    {id: 'southfork', largest: false, way: through([[1.5, -1.4], [2.1, -2.2], [2.5, -3], [3.2, -3.8]])},
    {id: 'smith', largest: false, way: through([[0.4, 1.5], [0.7, 3], [0.2, 4.6], [0.5, 6.4]])},
    {id: 'muddy', largest: false, way: through([[-0.9, 1.3], [-1.9, 2.6], [-2.6, 4.4], [-4, 6.4]])},
];

/** @var {Function} The way the slide of 1980 took: north, then most of it west, down the same valley. Far beyond the block. */
export const SLIDE = through([[1.4, 0], [3, 0.1], [4.8, 0], [5.9, -0.9], [6, -2.3], [6.1, -3.8]]);

/**
 * The crater of 1980 (km): how far it reaches from the old summit, east-west 1.9 and north-south 2.9 in all, open to the north.
 * Its floor is as high as the volume that slid away asks for, and as measured.
 *
 * @var {Object}
 */
export const SCAR = {east: 0.95, south: -0.95, north: 1.95, floor: 1.45};

/** @var {number} How high the new vent of 1980 stands above sea level (km): on the crater's floor. */
const VENT80 = HELENS.before * 0.3048 / 1000 - (CONE.height - SCAR.floor);

/** @var {Object} The bulge of 1980: how far north of the summit, how wide (km). */
export const BULGE = {north: 1.2, wide: 0.5};

/** @var {number} Seconds a story takes. */
const SECONDS = 60;

export const PARAMS = [
    {id: 'story', min: 0, max: 1, step: 1, start: 0},
    {id: 'view', min: 0, max: 1, step: 1, start: 0},
    {id: 'gas', min: 1, max: 7, step: 0.5, start: 5},
    {id: 'escape', min: 0, max: 2, step: 1, start: 0},
    {id: 'thick', min: 0, max: 2, step: 1, start: 2},
    {id: 'power', min: 5, max: 8, step: 0.5, start: 7},
    {id: 'wind', min: 0, max: 2, step: 1, start: 1},
];

/** @var {string[]} What can come of it. */
export const OUTCOMES = ['explosive', 'lava', 'dome'];

const RAD = Math.PI / 180;
const LOW = Math.tan(SLOPES[0] * RAD);
const HIGH = Math.tan(SLOPES[1] * RAD);

/** @var {number} How the slope grows from the foot to the crater, so that the cone gets as high as it is. */
const HOLLOW = (HIGH - LOW) / (CONE.height / (CONE.foot - CONE.crater) - LOW) - 1;

/**
 * How steep the cone is.
 *
 * @param {number} r km from its middle
 * @returns {number} degrees
 */
export const slope = (r) => {
    const inward = Math.min(1, Math.max(0, (CONE.foot - r) / (CONE.foot - CONE.crater)));
    return Math.atan(LOW + (HIGH - LOW) * Math.pow(inward, HOLLOW)) / RAD;
};

/**
 * How high the cone is.
 *
 * @param {number} r km from its middle, from the crater's rim outward
 * @returns {number} km
 */
export const cone = (r) => {
    const wide = CONE.foot - CONE.crater;
    const inward = Math.min(1, Math.max(0, (CONE.foot - r) / wide));
    return wide * (LOW * inward + (HIGH - LOW) * Math.pow(inward, HOLLOW + 1) / (HOLLOW + 1));
};

/**
 * How high the ground is, with what 1980 did to it.
 *
 * @param {number} north km from the middle of the cone; in the visitor's own eruption any way is like any other
 * @param {number} east km
 * @param {Object} s {bulge (m), slid (0 to 1)}
 * @returns {number} km above the foot of the cone
 */
export const ground = (north, east, s) => {
    const r = Math.hypot(north, east);
    const inside = Math.min(1, r / CONE.crater);
    const before = cone(Math.max(r, CONE.crater)) - 0.2 * (1 - inside * inside);
    if (!s.bulge && !s.slid) {
        return before;
    }
    // Pushed outward: as much higher as the slope is steep.
    const near = Math.exp(-(Math.pow(north - BULGE.north, 2) + east * east) / (BULGE.wide * BULGE.wide));
    const swollen = before + s.bulge / 1000 * near * Math.tan(slope(r) * RAD);
    // The summit's height is what is left of its rim.
    const lower = Math.min(before, CONE.height - (HELENS.before - HELENS.after) * 0.3048 / 1000);
    const wide = (SCAR.north - SCAR.south) / 2;
    const out = Math.hypot((north - (SCAR.north + SCAR.south) / 2) / wide, east / SCAR.east);
    const wall = Math.min(1, Math.max(0, (out - 0.75) / 0.25));
    // No wall in the north: there it is open.
    const mouth = north > 0.5 ? Math.min(1, Math.max(0, (0.9 - Math.abs(east) / SCAR.east) / 0.3)) : 0;
    const after = Math.min(lower, SCAR.floor + Math.max(0, lower - SCAR.floor) * wall * (1 - mouth));
    return swollen + (after - swollen) * s.slid;
};

/**
 * How wide the conduit is at a depth: it opens to a flared vent at the top.
 *
 * @param {number} depth km under the vent
 * @returns {number} radius, km
 */
export const conduit = (depth) => CONDUIT + (CONE.crater * 0.6 - CONDUIT) * Math.pow(Math.max(0, 1 - depth / 0.4), 2);

/**
 * How high a column gets, by an average formula fitted to 130 eruptions (real ones differ by about half).
 *
 * @param {number} rock kg a second
 * @returns {number} km above the vent
 */
export const column = (rock) => 0.345 * Math.pow(rock, 0.226);

/**
 * How much gas a magma still has when it nears the vent, thickness reckoned in: for the drawing, not a law.
 *
 * @param {Object} v
 * @returns {number}
 */
const kept = (v) => v.gas * KEPT[v.escape] * HOLDS[v.thick];

/**
 * What comes of a magma: a rule of thumb. How much gas it has does not settle it; whether the gas gets out does.
 *
 * @param {Object} v
 * @returns {string} of OUTCOMES
 */
export const outcome = (v) => {
    if (v.story === 1 || kept(v) >= SCORES[1]) {
        return 'explosive';
    }
    return v.thick === 2 ? 'dome' : 'lava';
};

/**
 * How much water a melt holds under a pressure (Gonnermann and Manga 2012, equation 4.1, water only).
 *
 * @param {number} p MPa
 * @returns {number} % by weight, at 870 degrees C
 */
const dissolves = (p) => (354.94 * Math.sqrt(p) + 9.623 * p - 1.5223 * Math.pow(p, 1.5)) / 1143.15 + 0.0012439 * Math.pow(p, 1.5);

/**
 * How deep the first bubbles come: where the melt can no longer hold its water. Rock of 2,500 kg a cubic metre lies on it.
 *
 * @param {number} gas % by weight
 * @returns {number} km under the vent
 */
export const firstBubbles = (gas) => {
    let [low, high] = [0, 500];
    for (let i = 0; i < 50; i++) {
        const mid = (low + high) / 2;
        [low, high] = dissolves(mid) < gas ? [mid, high] : [low, mid];
    }
    return low / (2.5 * 9.81);
};

const gasOf = (v) => (v.story === 1 ? GAS80 : v.gas);

/**
 * The share of bubbles in the rising magma. For the drawing.
 *
 * @param {number} depth km under the vent
 * @param {Object} v
 * @param {boolean} [quiet] The gas gets out on the way (the dome after an explosive eruption); else as the magma is.
 * @returns {number} 0 to 1
 */
export const bubbles = (depth, v, quiet = outcome(v) !== 'explosive') => {
    const up = Math.min(1, Math.max(0, 1 - depth / firstBubbles(gasOf(v))));
    // Where the gas gets out the bubbles grow fewer again towards the vent.
    return quiet ? 0.5 * up * (1 - 0.9 * up * up) : 0.95 * Math.pow(up, 1.5);
};

/**
 * How deep the foam breaks into pieces.
 *
 * @param {Object} v
 * @returns {number|null} km under the vent; null when it doesn't
 */
export const breaking = (v) => (outcome(v) === 'explosive'
    ? firstBubbles(gasOf(v)) * (1 - Math.pow(BREAKS / 0.95, 1 / 1.5)) : null);

/**
 * What is above what, from the store to the top of the cloud.
 *
 * @param {Object} v
 * @param {number} [high] How high the column stands (km above the vent); else its height at its strongest.
 * @returns {Object[]} {id, from, to}: km above the vent, below 0: under it
 */
export const levels = (v, high = column(v.story === 1 ? HELENS.rock : Math.pow(10, v.power))) => {
    const vent = CONE.height;
    const first = -firstBubbles(gasOf(v));
    const under = {id: 'dissolved', from: -(STORE.bottom + vent), to: first};
    const breaks = breaking(v);
    if (breaks === null) {
        return [under, {id: 'bubbles', from: first, to: 0}];
    }
    // The jet at the foot is short; the cloud spreads where it is as heavy as the air, and its middle shoots higher.
    return [under, {id: 'bubbles', from: first, to: -breaks}, {id: 'fragments', from: -breaks, to: 0},
        {id: 'thrust', from: 0, to: 0.05 * high}, {id: 'convection', from: 0.05 * high, to: 0.63 * high},
        {id: 'umbrella', from: 0.63 * high, to: 0.77 * high}, {id: 'top', from: 0.77 * high, to: high}];
};

/** @var {Object} The steps of each story and where in the cycle each begins. */
const STEPS = {
    helens: {stored: 0, bubbles: 0.06, bulge: 0.12, slides: 0.24, blast: 0.28, cloud: 0.34, column: 0.42, umbrella: 0.48,
        flows: 0.56, again: 0.7, lahar: 0.78, dome: 0.87},
    explosive: {stored: 0, bubbles: 0.12, foam: 0.24, column: 0.3, umbrella: 0.42, flows: 0.56, lahar: 0.76},
    lava: {stored: 0, bubbles: 0.15, lava: 0.35},
    dome: {stored: 0, bubbles: 0.15, dome: 0.4},
};

/** @var {number} 1980: when the earthquake, the first mudflows and the largest one come; when the ash stops (own, 1980). */
const QUAKE = 0.23;
const MUD = 0.36;
const DRAINS = 0.62;
const ENDS = {own: 0.72, helens: 0.78};

/** @var {number[][]} 1980: how high the column stands (km above the vent), and how far its cloud has spread, by the share. */
const HIGHS = [[0.34, 0], [0.385, HELENS.cloud - VENT80], [0.42, HELENS.cloud - VENT80], [0.445, column(HELENS.rock)],
    [0.56, column(HELENS.rock)], [0.585, FOUNTAIN], [0.7, FOUNTAIN], [0.735, HELENS.again - VENT80], [1, HELENS.again - VENT80]];
const SPREADS = [[0.35, 0], [0.41, 1], [0.56, 1], [0.585, 0], [0.715, 0], [0.75, 1], [1, 1]];

const between = (table, share) => {
    const i = table.findIndex(([at]) => at > share);
    if (i <= 0) {
        return i ? table[table.length - 1][1] : table[0][1];
    }
    const [[a, x], [b, y]] = [table[i - 1], table[i]];
    return x + (y - x) * (share - a) / (b - a);
};

const stepsOf = (v) => STEPS[v.story === 1 ? 'helens' : outcome(v)];

export const rate = () => 1 / SECONDS;

/**
 * The settings that count: the others are not offered.
 *
 * @param {Object} v
 * @returns {string[]} Their ids
 */
export const offers = (v) => (v.story === 1 ? ['story', 'view']
    : ['story', 'view', 'gas', 'escape', 'thick', ...(outcome(v) === 'explosive' ? ['power', 'wind'] : [])]);

// Each when its step is well under way, not when it begins: then there is something to see.
export const moments = (v) => {
    const steps = Object.entries(stepsOf(v));
    const next = (i) => (i + 1 < steps.length ? steps[i + 1][1] : 1);
    return Object.fromEntries(steps.map(([id, at], i) => [id, at + (id === 'flows' ? 0.5 : 0.7) * (next(i) - at)]));
};

/**
 * How long a moment's title is true: until the next step begins.
 *
 * @param {Object} v
 * @returns {Object} {moment: turns}
 */
export const lasts = (v) => {
    const begins = [...Object.values(stepsOf(v)), 1];
    return Object.fromEntries(Object.entries(moments(v)).map(([id, at]) => [id, begins.find((next) => next > at) - at - 0.0001]));
};

export const state = (turn, v) => { // eslint-disable-line complexity
    const share = turn % 1;
    const steps = stepsOf(v);
    const kind = outcome(v);
    const helens = v.story === 1;
    const bursts = kind === 'explosive';
    // How far a step has come, 0 to 1, in a share of the cycle.
    const grown = (id, long) => (id in steps ? Math.min(1, Math.max(0, (share - steps[id]) / long)) : 0);
    const stops = helens ? ENDS.helens : ENDS.own;
    const ends = bursts ? 1 - Math.min(1, Math.max(0, (share - stops + 0.015) / 0.015)) : 0;
    const begins = helens ? steps.blast : steps.foam;
    const erupting = bursts && share >= begins && ends > 0;
    const full = helens ? between(HIGHS, share) : column(Math.pow(10, v.power));
    const heat = helens ? FLOWS.helens : FLOWS.own;
    const slid = grown('slides', 0.025);
    const mud = (long, from) => Math.min(1, Math.max(0, (share - from) / long));
    const vent = ground(0, 0, {bulge: 0, slid: slid});
    // 1980: the magma stands in the cone, under the floor of the crater that will come, before it reaches the vent.
    const inside = helens ? (SCAR.floor - 0.05 + STORE.top) / (CONE.height + STORE.top) : 0.8;
    const risen = Math.max(inside * grown('bubbles', 0.1), ...['foam', 'blast', 'dome', 'lava'].map((id) => grown(id, 0.03)));
    return {
        share: share, kind: kind, helens: helens, view: v.view, levels: levels(v, bursts ? full : 0),
        breaks: erupting ? breaking(v) : null, vent: vent,
        step: Object.keys(steps).filter((id) => steps[id] <= share).pop(),
        // It may go either way: the gas it keeps is near the middle.
        either: !helens && kept(v) > SCORES[0] && kept(v) < SCORES[2],
        // How far the magma has risen in its conduit (0: in the store, 1: at the vent), and whether what is there has set.
        risen: risen,
        // How high it stands (km above the foot of the cone).
        magma: Math.min(vent, risen === 1 ? vent : (CONE.height + STORE.top) * risen - STORE.top),
        set: bursts && share >= stops && !('dome' in steps && share >= steps.dome),
        bubbles: grown('bubbles', 0.1), erupting: erupting,
        // The gas gets out on the way: always in quiet magma, and in the dome that comes after an explosive eruption.
        quiet: !bursts || ('dome' in steps && share >= steps.dome),
        // 1980: the earthquake, the bulge on the north side (m) and the magma under it, the slide and the blast.
        quake: helens && share >= QUAKE && share < steps.slides, bulge: 140 * grown('bulge', 0.1),
        crypto: grown('bulge', 0.1) * (1 - grown('blast', 0.05)),
        slid: slid, blast: grown('blast', 0.05), blasting: helens && share >= steps.blast && share < steps.cloud,
        towards: helens ? HELENS.towards : null,
        lost: helens && share >= steps.slides ? HELENS.before - HELENS.after : 0,
        // The column: how high it stands now (km above the vent), how far its cloud has spread, how strong it is.
        column: ends > 0 ? full * (helens ? 1 : grown('column', 0.07)) : 0, ends: ends,
        umbrella: helens ? between(SPREADS, share) : grown('umbrella', 0.12),
        // Which way the wind blows, and how strong (0 to 2). In 1980 it was that day's.
        wind: helens ? 2 : Number(bursts) * v.wind, drift: helens ? ASH80 : {north: 0, east: 1},
        // From the flows of 1980 clouds of ash rose, and it fell from them too.
        ash: (helens ? Math.max(between(SPREADS, share), Number(share >= steps.flows)) : grown('umbrella', 0.12)) * ends,
        // Flows of ash and rock, up to 8 km out; mud; lava; the dome.
        flow: 8 * grown('flows', 0.08),
        flowing: 'flows' in steps && share >= steps.flows && share < (helens ? steps.again : ENDS.own),
        flowspeed: heat.speed, heat: heat.heat,
        lahar: grown('lahar', 0.12),
        lahars: helens ? VALLEYS.map(({id, largest}) => ({id: id, grown: largest ? mud(0.2, DRAINS) : mud(0.16, MUD)})) : [],
        lava: grown('lava', 0.5), lavaspeed: FLOWS.lava, dome: grown('dome', helens ? 0.12 : 0.5),
    };
};

/** @var {string[]} The steps, by their numbers in the readout. */
export const STAGES = ['stored', 'bubbles', 'bulge', 'slides', 'blast', 'foam', 'column', 'umbrella', 'flows', 'lahar', 'dome',
    'lava', 'cloud', 'again'];

/** @var {Object} 1980: which height the readout gives with which step (4: no cloud), and which time. */
const PHASES = {cloud: 0, column: 1, umbrella: 1, flows: 2, again: 3};
const TIMES = {slides: 1, blast: 2, cloud: 3, column: 4, umbrella: 4, flows: 5, again: 6, lahar: 7, dome: 8};

/**
 * The readouts that count: each story has its own.
 *
 * @param {Object} v
 * @returns {string[]} Their ids
 */
export const shows = (v) => (v.story === 1 ? ['stage', 'time', 'height80']
    : ['stage', 'outcome', ...(outcome(v) === 'explosive' ? ['column'] : [])]);

export const measure = (s) => ({
    stage: s.helens && s.step === 'dome' ? STAGES.length : STAGES.indexOf(s.step),
    // Near the middle both can happen, and it says which happens here.
    outcome: s.helens && s.step === 'dome' ? OUTCOMES.indexOf('dome') : OUTCOMES.indexOf(s.kind) + (s.either ? 3 : 0),
    column: s.helens ? null : s.column || null,
    time: s.helens ? TIMES[s.step] || 0 : null,
    height80: s.helens ? (s.erupting && PHASES[s.step]) || (s.erupting && s.step === 'cloud' ? 0 : 4) : null,
});
