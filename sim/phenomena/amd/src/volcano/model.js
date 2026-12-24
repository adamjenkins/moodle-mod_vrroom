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

export const moments = (v) => Object.assign({}, stepsOf(v));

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
        step: Object.keys(steps).filter((id) => steps[id] <= share).pop(),
        bubbles: grown('bubbles', 0.1), foam: grown('foam', 0.03) * ends,
        // 1980: the earthquake, the bulge on the north side (m), the slide and the blast.
        quake: helens && share >= QUAKE && share < steps.slides, bulge: 140 * grown('bulge', 0.1),
        slid: grown('slides', 0.04), blast: grown('blast', 0.05), towards: helens ? HELENS.towards : null,
        lost: helens && share >= steps.slides ? HELENS.before - HELENS.after : 0,
        // The column: how high it stands now (km), how far its cloud has spread, how strong it is.
        column: high * grown('column', 0.07) * ends, umbrella: grown('umbrella', 0.12), wind: v.wind,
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
    stage: STAGES.indexOf(s.step), outcome: OUTCOMES.indexOf(s.kind), column: s.column,
});
