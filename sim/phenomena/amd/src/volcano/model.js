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

/** @var {number} How much gas (% by weight) counts as much. */
const MUCH = 4;

/** @var {Object} How fast things go (km an hour), and how hot flows of ash and rock are (degrees C): from, to. */
export const FLOWS = {lava: [1, 5], own: {speed: [80, 130], heat: [200, 700]}, helens: {speed: [80, 130], heat: [700, 700]}};

/** @var {Object} Mount St. Helens: the summit before and after (feet), the column (km), which way the side went. */
export const HELENS = {before: 9677, after: 8363, column: 24, towards: 'north'};

/**
 * The crater of 1980 (km): how far it reaches from the old summit, east-west 1.9 and north-south 2.9 in all, open to the north.
 * Its floor is as high as the volume that slid away asks for.
 *
 * @var {Object}
 */
export const SCAR = {east: 0.95, south: -0.95, north: 1.95, floor: 1.45};

/** @var {Object} The bulge of 1980: how far north of the summit, how wide (km). */
export const BULGE = {north: 1.2, wide: 0.5};

/** @var {number} Seconds a story takes. */
const SECONDS = 60;

export const PARAMS = [
    {id: 'story', min: 0, max: 1, step: 1, start: 0},
    {id: 'gas', min: 1, max: 7, step: 0.5, start: 5},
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
 * What comes of a magma: a rule of thumb.
 *
 * @param {Object} v
 * @returns {string} of OUTCOMES
 */
export const outcome = (v) => {
    if (v.story === 1 || (v.gas >= MUCH && v.thick > 0)) {
        return 'explosive';
    }
    return v.thick === 2 ? 'dome' : 'lava';
};

/**
 * How deep the first bubbles come: the more gas, the deeper. For the drawing.
 *
 * @param {number} gas % by weight
 * @returns {number} km under the vent
 */
const firstBubbles = (gas) => 1 + gas * 0.6;

/**
 * The share of bubbles in the rising magma. For the drawing.
 *
 * @param {number} depth km under the vent
 * @param {Object} v
 * @returns {number} 0 to 1
 */
export const bubbles = (depth, v) => {
    const share = Math.pow(Math.max(0, 1 - depth / firstBubbles(v.gas)), 1.5);
    // Runny magma lets its gas go, and one with little gas never foams.
    return outcome(v) === 'explosive' ? 0.95 * share : 0.4 * share;
};

/**
 * How deep the foam breaks into pieces.
 *
 * @param {Object} v
 * @returns {number|null} km under the vent; null when it doesn't
 */
export const breaking = (v) => (outcome(v) === 'explosive'
    ? firstBubbles(v.gas) * (1 - Math.pow(BREAKS / 0.95, 1 / 1.5)) : null);

/**
 * What is above what, from the store to the top of the cloud.
 *
 * @param {Object} v
 * @returns {Object[]} {id, from, to}: km above the vent, below 0: under it
 */
export const levels = (v) => {
    const vent = CONE.height;
    const first = -firstBubbles(v.gas);
    const under = {id: 'dissolved', from: -(STORE.bottom + vent), to: first};
    const breaks = breaking(v);
    if (breaks === null) {
        return [under, {id: 'bubbles', from: first, to: 0}];
    }
    const high = v.story === 1 ? HELENS.column : column(Math.pow(10, v.power));
    // The jet at the foot is short: most of the height is hot air rising.
    return [under, {id: 'bubbles', from: first, to: -breaks}, {id: 'fragments', from: -breaks, to: 0},
        {id: 'thrust', from: 0, to: 0.05 * high}, {id: 'convection', from: 0.05 * high, to: 0.95 * high},
        {id: 'umbrella', from: 0.95 * high, to: high}];
};

/** @var {Object} The steps of each story and where in the cycle each begins. */
const STEPS = {
    helens: {stored: 0, bubbles: 0.08, bulge: 0.14, slides: 0.26, blast: 0.3, foam: 0.36, column: 0.4, umbrella: 0.48, flows: 0.56,
        lahar: 0.74, dome: 0.86},
    explosive: {stored: 0, bubbles: 0.12, foam: 0.24, column: 0.3, umbrella: 0.42, flows: 0.56, lahar: 0.76},
    lava: {stored: 0, bubbles: 0.15, lava: 0.35},
    dome: {stored: 0, bubbles: 0.15, dome: 0.4},
};

/** @var {number} When the earthquake of 1980 comes, when its eruption is strongest, and when the ash stops. */
const QUAKE = 0.25;
const PEAK = 0.62;
const ENDS = 0.72;

const stepsOf = (v) => STEPS[v.story === 1 ? 'helens' : outcome(v)];

export const rate = () => 1 / SECONDS;

// Each when its step is well under way, not when it begins: then there is something to see.
export const moments = (v) => {
    const steps = Object.entries(stepsOf(v));
    const next = (i) => (i + 1 < steps.length ? steps[i + 1][1] : 1);
    return Object.fromEntries(steps.map(([id, at], i) => [id, at + (id === 'flows' ? 0.5 : 0.7) * (next(i) - at)]));
};

export const state = (turn, v) => {
    const share = turn % 1;
    const steps = stepsOf(v);
    const kind = outcome(v);
    const helens = v.story === 1;
    // How far a step has come, 0 to 1, in a share of the cycle.
    const grown = (id, long) => (id in steps ? Math.min(1, Math.max(0, (share - steps[id]) / long)) : 0);
    const ends = kind === 'explosive' ? 1 - Math.min(1, Math.max(0, (share - ENDS + 0.03) / 0.03)) : 0;
    const high = kind === 'explosive' ? levels(v)[5].to : 0;
    const heat = helens ? FLOWS.helens : FLOWS.own;
    return {
        share: share, kind: kind, helens: helens, levels: levels(v),
        breaks: breaking(v), vent: ground(0, 0, {bulge: 0, slid: grown('slides', 0.04)}),
        step: Object.keys(steps).filter((id) => steps[id] <= share).pop(),
        // How far the magma has risen in its conduit (0: in the store, 1: at the vent).
        risen: Math.max(0.8 * grown('bubbles', 0.1), ...['foam', 'column', 'dome', 'lava'].map((id) => grown(id, 0.03))),
        bubbles: grown('bubbles', 0.1), foam: grown('foam', 0.03) * ends,
        // 1980: the earthquake, the bulge on the north side (m), the slide and the blast.
        quake: helens && share >= QUAKE && share < steps.slides, bulge: 140 * grown('bulge', 0.1),
        slid: grown('slides', 0.04), blast: grown('blast', 0.05), blasting: helens && share >= steps.blast && share < steps.foam,
        towards: helens ? HELENS.towards : null,
        lost: helens && share >= steps.slides ? HELENS.before - HELENS.after : 0,
        // The column: how high it stands now (km), how far its cloud has spread, how strong it is.
        column: ends > 0 ? high * grown('column', 0.07) : 0, ends: ends, umbrella: grown('umbrella', 0.12),
        // 1980 goes without the wind: the visitor's setting is not that day's.
        wind: helens ? 0 : v.wind,
        peak: helens && share >= PEAK && share < ENDS - 0.03,
        ash: grown('umbrella', 0.12) * ends,
        // Flows of ash and rock, up to 8 km out; mud; lava; the dome.
        flow: 8 * grown('flows', 0.08), flowing: 'flows' in steps && share >= steps.flows && share < ENDS,
        flowspeed: heat.speed, heat: heat.heat,
        lahar: grown('lahar', 0.12), lava: grown('lava', 0.5), lavaspeed: FLOWS.lava, dome: grown('dome', helens ? 0.12 : 0.5),
    };
};

/** @var {string[]} The steps, by their numbers in the readout. */
export const STAGES = ['stored', 'bubbles', 'bulge', 'slides', 'blast', 'foam', 'column', 'umbrella', 'flows', 'lahar', 'dome',
    'lava'];

export const measure = (s) => ({
    stage: STAGES.indexOf(s.step), outcome: OUTCOMES.indexOf(s.kind), column: s.column || null,
});
