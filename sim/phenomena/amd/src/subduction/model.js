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
 * A subduction zone: the numbers (dev-docs phenomena/facts/29-subduction.md).
 *
 * The cut face: x is km to the right of the trench, z km down from the trench's floor. The ocean plate comes from the left. A cycle
 * follows one parcel of the sinking plate from the trench to the bottom of the block. On its way it stops once, while one
 * earthquake cycle is shown: that takes centuries, the sinking takes millions of years.
 *
 * @module     vrroomsim_phenomena/subduction/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const RAD = Math.PI / 180;

/** @var {number} The slab's bend: its radius (km), its dip at the trench and at the end of the bend (degrees). A design choice. */
const BEND = 300;
const FIRST = 10;
const LAST = 45;

/** @var {number} How deep the block goes, how thick the plate and its crust are, how deep the other plate's crust reaches (km). */
export const BOTTOM = 300;
export const SLAB = 100;
export const OCEANCRUST = 7;
export const CRUST = 30;

/** @var {number} Where the line of volcanoes stands (km from the trench). A design choice. */
export const VOLCANO = 182;

/** @var {number} How deep the locked contact between the plates reaches, and the deepest earthquakes there are (km). */
export const CONTACT = 60;
export const DEEPEST = 700;

/** @var {number} Where the melting is shown (depth, km). */
export const MELTING = [60, 110];

/** @var {number} The share of the cycle in which the parcel waits and an earthquake cycle is shown. */
const WAIT = [0.08, 0.32];

/** @var {number} In that share: when the contact slips, and how long the plates were locked before (years, an example). */
const SLIP = 0.75;
const LOCKED = 100;

/** @var {number} The path at which the parcel waits (km from the trench): on the locked contact. */
const HALT = 80;

/** @var {number} Seconds one cycle takes at 8 cm a year. */
const SECONDS = 60;

export const PARAMS = [{id: 'speed', min: 2, max: 10, step: 1, start: 8}];

/** @var {number} Where the bend ends (x), and how long it is (km). */
const BENT = BEND * (Math.sin(LAST * RAD) - Math.sin(FIRST * RAD));
const ARC = BEND * (LAST - FIRST) * RAD;

/**
 * How steeply the slab goes down.
 *
 * @param {number} x km from the trench
 * @returns {number} degrees
 */
export const dip = (x) => (x >= BENT ? LAST : Math.max(0, Math.asin(Math.max(0, Math.sin(FIRST * RAD) + x / BEND)) / RAD));

/**
 * How deep the top of the slab is.
 *
 * @param {number} x km from the trench; below 0: the ocean plate before it bends down
 * @returns {number} km
 */
export const slabTop = (x) => BEND * (Math.cos(FIRST * RAD) - Math.cos(dip(x) * RAD)) + Math.max(0, x - BENT);

/**
 * A point of the sinking plate.
 *
 * @param {number} path How far along its top it is from the trench (km).
 * @param {number} [under] How far under its top, square to it (km).
 * @returns {Object} {x, z, dip}
 */
export const inSlab = (path, under = 0) => {
    const bend = Math.min(path, ARC);
    const angle = Math.max(0, FIRST + bend / BEND / RAD);
    // Before the bend the plate lies flat.
    const flat = Math.min(0, path + BEND * FIRST * RAD);
    const straight = Math.max(0, path - ARC);
    return {
        x: BEND * (Math.sin(angle * RAD) - Math.sin(FIRST * RAD)) + flat + straight * Math.cos(LAST * RAD)
            - under * Math.sin(angle * RAD),
        z: BEND * (Math.cos(FIRST * RAD) - Math.cos(angle * RAD)) + straight * Math.sin(LAST * RAD) + under * Math.cos(angle * RAD),
        dip: angle,
    };
};

/**
 * How far along the slab's top a depth is reached.
 *
 * @param {number} z km
 * @returns {number} km from the trench
 */
export const pathTo = (z) => {
    const bent = BEND * (Math.cos(FIRST * RAD) - Math.cos(LAST * RAD));
    return z > bent ? ARC + (z - bent) / Math.sin(LAST * RAD)
        : (Math.acos(Math.cos(FIRST * RAD) - z / BEND) / RAD - FIRST) * RAD * BEND;
};

/** @var {number} The whole path of the parcel, to the bottom of the block (km). */
const WAY = pathTo(BOTTOM);

/**
 * How far the plate goes.
 *
 * @param {number} speed cm a year
 * @param {number} years
 * @returns {number} km
 */
export const moved = (speed, years) => speed * years / 1e5;

/**
 * How long the plate needs from the trench to under the volcanoes.
 *
 * @param {number} speed cm a year
 * @returns {number} years
 */
export const toVolcano = (speed) => pathTo(slabTop(VOLCANO)) * 1e5 / speed;

/**
 * At what temperature mantle rock begins to melt.
 *
 * With water it is much lower; how much is not settled, so that number is for the drawing only and is never shown.
 *
 * @param {number} pressure GPa, 0 to 10
 * @param {boolean} [wet]
 * @returns {number} degrees C
 */
export const melts = (pressure, wet = false) => -5.104 * pressure * pressure + 132.899 * pressure + 1120.661 - (wet ? 400 : 0);

/**
 * Where drops of melt are shown: in the wedge, above the slab, under the other plate's crust.
 *
 * @returns {Object[]} {x, z}
 */
export const drops = () => {
    const list = [];
    for (let i = 0; i < 60; i++) {
        // Scattered, and the same each time.
        const [one, two] = [i * 0.7548776662 % 1, i * 0.5698402910 % 1];
        const x = 168 + one * 24;
        const low = Math.min(MELTING[1], slabTop(x) - 8);
        list.push({x: x, z: MELTING[0] + (low - MELTING[0]) * two});
    }
    return list;
};

/**
 * The earthquakes that are shown.
 *
 * @returns {Object[]} {x, z, where ('contact', 'slab', 'crust')}
 */
export const quakes = () => {
    const list = [];
    for (let i = 0; i < 24; i++) {
        const at = inSlab(pathTo(2 + (CONTACT - 4) * i / 23));
        list.push({x: at.x, z: at.z, where: 'contact'});
    }
    for (let i = 0; i < 30; i++) {
        const at = inSlab(pathTo(72 + (BOTTOM - 90) * i / 29), 5 + i * 11 % 30);
        list.push({x: at.x, z: at.z, where: 'slab'});
    }
    for (let i = 0; i < 6; i++) {
        list.push({x: 150 + i * 14, z: 5 + i * 5 % 14, where: 'crust'});
    }
    return list;
};

/**
 * Where in the cycle the parcel is at a place of its path.
 *
 * @param {number} path km
 * @returns {number} 0 to 1
 */
const shareAt = (path) => (path <= HALT ? path / HALT * WAIT[0] : WAIT[1] + (path - HALT) / (WAY - HALT) * (0.96 - WAIT[1]));

/**
 * Where the parcel is.
 *
 * @param {number} share of the cycle
 * @returns {number} km
 */
const pathAt = (share) => {
    if (share <= WAIT[0]) {
        return share / WAIT[0] * HALT;
    }
    return share <= WAIT[1] ? HALT : Math.min(WAY, HALT + (share - WAIT[1]) / (0.96 - WAIT[1]) * (WAY - HALT));
};

/** @var {Object} The stages, by how deep the parcel is (km): water leaves it step by step, not at one depth. */
const WATER = 65;
const WEDGE = 90;
const INCRUST = 130;
const ERUPTS = 165;
const DEEPQUAKE = 220;

export const rate = (v) => v.speed / 8 / SECONDS;

// Each when it is well under way: then there is something to see.
export const moments = () => ({
    trench: 0,
    locked: WAIT[0] + (WAIT[1] - WAIT[0]) * SLIP * 0.85,
    slips: WAIT[0] + (WAIT[1] - WAIT[0]) * (SLIP + 0.03),
    water: shareAt(pathTo(85)),
    melting: shareAt(pathTo(112)),
    crust: shareAt(pathTo(155)),
    erupts: shareAt(pathTo(190)),
    deepquake: shareAt(pathTo(DEEPQUAKE + 5)),
});

export const state = (turn, v) => {
    const share = turn % 1;
    const path = pathAt(share);
    const parcel = inSlab(path);
    const waits = share > WAIT[0] && share < WAIT[1];
    const shown = waits ? (share - WAIT[0]) / (WAIT[1] - WAIT[0]) : 0;
    const locked = waits && shown < SLIP;
    const slipped = waits && !locked;
    const strain = locked ? shown / SLIP : 0;
    const since = slipped ? (shown - SLIP) / (1 - SLIP) : 0;
    // How much of the push the slip has still to give back; while the plates are locked the edge is dragged down.
    const left = slipped ? 1 - since : 0;
    const grown = (from, to) => Math.min(1, Math.max(0, (parcel.z - from) / (to - from)));
    return {
        share: share, path: path, parcel: parcel, years: path * 1e5 / v.speed,
        // The earthquake cycle: how much slip is saved up (m); what the edge of the upper plate and the coast do (-1 to 1).
        cycle: waits, locked: locked, saved: strain * v.speed / 100 * LOCKED, quake: since,
        edge: left - strain,
        coast: strain - left,
        // What the water sets going, 0 to 1 each.
        water: grown(WATER, 110), melt: grown(WEDGE, 115), risen: grown(105, INCRUST), stored: grown(INCRUST, ERUPTS),
        erupting: parcel.z >= ERUPTS && parcel.z < DEEPQUAKE, deepquake: parcel.z >= DEEPQUAKE && parcel.z < DEEPQUAKE + 15,
        mantle: 'solid',
    };
};

/** @var {string[]} What happens now, by its number. */
export const STAGES = ['sinks', 'locked', 'slips', 'water', 'melting', 'crust', 'erupts', 'deep'];

const stageOf = (s) => {
    if (s.cycle) {
        return s.locked ? 1 : 2;
    }
    if (s.deepquake) {
        return 7;
    }
    if (s.erupting) {
        return 6;
    }
    if (s.risen >= 1) {
        return s.stored < 1 ? 5 : 0;
    }
    if (s.melt > 0) {
        return 4;
    }
    return s.water > 0 ? 3 : 0;
};

export const measure = (s) => ({
    stage: stageOf(s), depth: s.parcel.z, dip: s.parcel.dip, age: s.years / 1e6, saved: s.cycle ? s.saved : null,
});
