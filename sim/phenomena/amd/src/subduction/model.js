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
 * The cut face: x is km to the right of the trench, z km down from the trench's floor. The ocean plate comes from the left. There
 * are two stories, each with its own clock: one parcel of the sinking plate on its way from the trench to the bottom of the block
 * (millions of years), and one great earthquake (a hundred years while the plates are locked, then minutes).
 *
 * @module     vrroomsim_phenomena/subduction/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {chance} from 'vrroomsim_phenomena/strip';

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

/** @var {number[]} How deep the plate is where the water leaves it that feeds the melt (km). */
export const WATER = [80, 120];

/** @var {number[][]} The middle of the sheet of melt, [x, z] (km): along with the plate, then up to the foot of the crust. */
const SHEET = [[240, 125], [185, 60], [VOLCANO, 34]];

/** @var {number} How far from the middle of the sheet drops are shown (km). */
const HALF = 6.5;

/** @var {number} The sea above the trench's floor, and where the coast is (km). Design choices. */
export const SEA = 9;
export const COAST = 145;

/** @var {number} How many times too far the ground is shown to move, and the wave too high. */
export const TIMES = 1500;

/** @var {number} How far the ground moves for 8 m of slip (m): at the edge, at the coast; and that as it is drawn (km). */
const MOVES = [1.8, 0.8];
const SAVED = 8;
export const HEAVE = MOVES[0] * TIMES / 1000;

/** @var {number} How long the plates were locked (years, an example), how long the slip takes, how long it is shown (minutes). */
const LOCKED = 100;
const RUPTURE = 2.5;
const AFTER = 30;

/** @var {number} Seconds of each story: the long way at 8 cm a year; the locked years, and from the slip on. */
const SECONDS = 50;
const YEARS = 20;
const MINUTES = 15;

/** @var {number} The share of its story in which the plates are locked; the share of the long one in which the parcel sinks. */
const SLIP = YEARS / (YEARS + MINUTES);
const SINKS = 0.96;

/** @var {number} How much too early something counts as come: the room rounds a moment to a millionth of the turn. */
const NEAR = 1e-5;

export const PARAMS = [
    {id: 'story', min: 0, max: 1, step: 1, start: 0},
    {id: 'view', min: 0, max: 1, step: 1, start: 1},
    {id: 'speed', min: 2, max: 10, step: 1, start: 8},
];

/**
 * Which of them count: the near view shows the trench and the coast, where nothing of the long story happens.
 *
 * @param {Object} v
 * @returns {string[]}
 */
export const offers = (v) => (v.story ? ['story', 'view', 'speed'] : ['story', 'speed']);

/**
 * Which readouts count: each story has its own clock, and the minutes only run from the slip on.
 *
 * @param {Object} v
 * @param {number} [turn] Without it: all that may count.
 * @returns {string[]}
 */
export const shows = (v, turn = SLIP) => (v.story
    ? ['stage', 'locked', 'saved', ...(turn % 1 >= SLIP - NEAR ? ['minutes'] : [])] : ['stage', 'depth', 'dip', 'age']);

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
 * Where drops of melt are shown: in a sheet that slants along with the plate, well off it, up to the foot of the crust.
 *
 * @returns {Object[]} {x, z}
 */
export const drops = () => {
    const parts = SHEET.slice(1).map((b, i) => ({from: SHEET[i], to: b, far: Math.hypot(b[0] - SHEET[i][0], b[1] - SHEET[i][1])}));
    const all = parts.reduce((sum, p) => sum + p.far, 0);
    return Array.from({length: 84}, (_, i) => {
        // Scattered, and the same each time.
        const [one, two] = [(i + chance(i, 1)) / 84, chance(i, 2)];
        const first = one * all < parts[0].far;
        const {from, to, far} = parts[Number(!first)];
        const t = (one * all - (first ? 0 : parts[0].far)) / far;
        const beside = (two * 2 - 1) * HALF * (first ? 1 : 1 - 0.4 * t);
        return {
            x: from[0] + (to[0] - from[0]) * t + beside * (from[1] - to[1]) / far,
            z: from[1] + (to[1] - from[1]) * t + beside * (to[0] - from[0]) / far,
        };
    });
};

/**
 * How deep the ground of the other plate lies, at rest.
 *
 * @param {number} x km from the trench
 * @returns {number} km below the trench's floor (above it: less than 0)
 */
export const ground = (x) => (x < COAST ? -SEA * Math.pow(Math.max(0, x) / COAST, 0.75)
    : -SEA - 0.9 * Math.min(1, (x - COAST) / 40));

const hump = (x, middle, wide) => Math.exp(-Math.pow((x - middle) / wide, 2));

/**
 * How far the ground is up (km, as it is drawn).
 *
 * @param {number} x km from the trench
 * @param {Object} s {strain (0: at rest, 1: 8 m of slip saved up)}
 * @returns {number}
 */
export const lift = (x, s) => HEAVE * s.strain * (hump(x, 150, 22) * MOVES[1] / MOVES[0]
    - hump(x, 42, 28) * Math.min(1, Math.max(0, x) / 12));

/** @var {number} How far it runs over the land and sinks to nothing (km). A design choice. */
const RUNSOUT = 5;

/**
 * How deep the sea is.
 *
 * @param {number} x km from the trench
 * @returns {number} km
 */
const depth = (x) => Math.max(0.05, SEA + Math.min(ground(x), slabTop(x)));

/** @var {Object[]|null} How long a wave takes from the trench (minutes, less than 0 to the left): {x, t}. */
let times = null;

/**
 * The way of a wave over the sea.
 *
 * @returns {Object[]}
 */
const table = () => {
    if (!times) {
        const minutes = (x) => 1000 / Math.sqrt(9.81 * 1000 * depth(x)) / 60;
        times = [{x: 0, t: 0}];
        for (let x = 0; x > -700; x--) {
            times.unshift({x: x - 1, t: times[0].t - minutes(x - 0.5)});
        }
        for (let x = 0; x < COAST; x++) {
            times.push({x: x + 1, t: times[times.length - 1].t + minutes(x + 0.5)});
        }
    }
    return times;
};

const between = (list, from, to, value) => {
    const i = list.findIndex((q) => q[from] >= value);
    if (i <= 0) {
        return list[i ? list.length - 1 : 0][to];
    }
    const [a, b] = [list[i - 1], list[i]];
    return a[to] + (b[to] - a[to]) * (value - a[from]) / (b[from] - a[from]);
};

/**
 * How high the sea is over its level (km, as it is drawn: TIMES too high). It starts as the floor's own movement and splits in
 * two halves; each goes as fast as the water is deep, and grows as the fourth root of the depth it comes from over the depth
 * where it is (Green's law), at most to twice its height. Behind the shore it runs up a little and sinks to nothing.
 *
 * @param {number} x km from the trench
 * @param {number} minutes since the slip began
 * @param {number} [strain] What was saved up before (1: 8 m of slip).
 * @returns {number}
 */
export const wave = (x, minutes, strain = 1) => {
    const way = table();
    const [first, last] = [way[0], way[way.length - 1]];
    if (minutes <= 0 || x >= COAST + RUNSOUT) {
        return 0;
    }
    const here = between(way, 'x', 't', Math.min(x, COAST));
    const up = Math.min(1, minutes / RUPTURE);
    const runs = Math.min(1, (COAST + RUNSOUT - x) / RUNSOUT);
    return runs * [-1, 1].reduce((sum, to) => {
        const t = here + to * Math.max(0, minutes - RUPTURE / 2);
        if (t < first.t || t > last.t) {
            return sum;
        }
        const from = between(way, 't', 'x', t);
        const grows = Math.min(2, Math.pow(depth(from) / depth(Math.min(x, COAST)), 0.25));
        return sum - lift(from, {strain: strain}) * grows * up / 2;
    }, 0);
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
    // Where the plate bends down, near the trench.
    [[-34, 14], [-14, 32], [2, 10], [14, 24]].forEach(([path, under]) => {
        const at = inSlab(path, under);
        list.push({x: at.x, z: at.z, where: 'slab'});
    });
    for (let i = 0; i < 6; i++) {
        list.push({x: 150 + i * 14, z: 5 + i * 5 % 14, where: 'crust'});
    }
    return list;
};

/** @var {number} Seconds after rock began to melt: magma is in the crust, volcanoes erupt; after how many again, for how many. */
const INCRUST = 3;
const ERUPTS = 8;
const AGAIN = 5;
const BURST = 2.4;

/** @var {number} In the story of the earthquake water and magma stand still, as they are after so many seconds. */
const STILL = 3;

/** @var {number[]} Minutes after the slip: the first wave comes to the coast; it is over there. */
const COMES = [14, 18];

/** @var {number} How deep the parcel is when rock above begins to melt, and at the earthquake inside the plate (km). */
const MELTS = 100;
const INSIDE = [220, 238];

/**
 * How long the long story takes. The plate's speed sets it, so that its clock runs alike at every speed.
 *
 * @param {Object} v
 * @returns {number} seconds
 */
const takes = (v) => (v.story ? YEARS + MINUTES : SECONDS * 8 / v.speed);

const shareAt = (path) => path / WAY * SINKS;

export const rate = (v) => 1 / takes(v);

// Each when it is well under way: then there is something to see.
/** @var {number} Minutes after the slip began: its moment. */
const SHAKES = 1.6;

export const moments = (v) => {
    if (v.story) {
        const after = (minutes) => SLIP + (1 - SLIP) * minutes / AFTER;
        return {locked: SLIP * 0.9, slips: after(SHAKES), wave: after(5), arrives: after(15.5), after: after(25)};
    }
    const melting = (seconds) => shareAt(pathTo(MELTS)) + seconds / takes(v);
    return {
        trench: 0,
        water: shareAt(pathTo(96)),
        melting: melting(INCRUST - 0.4),
        crust: melting(ERUPTS - 1),
        erupts: melting(ERUPTS + 1.4),
        inside: shareAt(pathTo((INSIDE[0] + INSIDE[1]) / 2)),
    };
};

/**
 * How long a moment's title is true, where that is short.
 *
 * @param {Object} v
 * @returns {Object} {moment: turns}
 */
export const lasts = (v) => (v.story ? {slips: (1 - SLIP) * (RUPTURE - SHAKES) / AFTER * 0.95} : {
    water: shareAt(pathTo(MELTS)) - shareAt(pathTo(96)) - 0.0001,
    melting: 0.35 / takes(v), crust: 0.95 / takes(v), erupts: 0.95 / takes(v),
    inside: shareAt(pathTo(INSIDE[1])) - shareAt(pathTo((INSIDE[0] + INSIDE[1]) / 2)) - 0.0001,
});

export const state = (turn, v) => {
    const share = turn % 1;
    const quake = v.story === 1;
    const path = quake ? 0 : Math.min(WAY, share / SINKS * WAY);
    const parcel = inSlab(path);
    const minutes = quake && share >= SLIP - NEAR ? Math.max(0, share - SLIP) / (1 - SLIP) * AFTER : null;
    const years = quake ? Math.min(1, share / SLIP) * LOCKED : null;
    const slipped = minutes === null ? 0 : Math.min(1, minutes / RUPTURE);
    // Seconds since rock began to melt. In the story of the earthquake water and melt are there all the time.
    const since = quake ? ERUPTS - 0.5 : (share - shareAt(pathTo(MELTS))) * takes(v);
    const grown = (x, from, to) => Math.min(1, Math.max(0, (x - from) / (to - from)));
    return {
        share: share, quake: quake, view: quake ? v.view : 0, path: path, parcel: parcel, years: path * 1e5 / v.speed,
        // The earthquake: how many years the plates were locked; how much slip is saved up (m);
        // minutes since it began; what the ground has of its strain, and what it had just before the slip.
        locked: years, saved: quake ? years * v.speed / 100 * (1 - slipped) : null, minutes: minutes,
        strain: quake ? years * v.speed / 100 / SAVED * (1 - slipped) : 0,
        sprung: v.speed * LOCKED / 100 / SAVED, slipping: minutes !== null && minutes < RUPTURE,
        // What the water sets going, 0 to 1 each.
        water: quake ? 1 : grown(parcel.z, ...WATER), melt: grown(since, 0, INCRUST - 0.6),
        risen: grown(since, INCRUST - 1.5, INCRUST + 1),
        stored: grown(since, INCRUST, ERUPTS - 1), seconds: quake ? STILL : share * takes(v),
        since: since, erupting: !quake && since >= ERUPTS - NEAR * takes(v) && (since - ERUPTS) % AGAIN < BURST,
        inside: !quake && parcel.z >= INSIDE[0] && parcel.z < INSIDE[1],
        mantle: 'solid',
    };
};

/** @var {string[]} What happens now, by its number. */
export const STAGES = ['trench', 'water', 'melting', 'crust', 'erupts', 'inside', 'locked', 'slips', 'wave',
    'arrives', 'after'];

const stageOf = (s) => {
    if (s.quake) {
        return s.minutes === null ? 6 : 7 + Number(!s.slipping) + COMES.filter((at) => s.minutes >= at - 0.001).length;
    }
    if (s.inside) {
        return 5;
    }
    if (s.since >= 0) {
        return 2 + Number(s.since >= INCRUST) + Number(s.since >= ERUPTS - NEAR);
    }
    return Number(s.water > 0);
};

export const measure = (s) => ({
    stage: stageOf(s),
    depth: s.quake ? null : s.parcel.z, dip: s.quake ? null : s.parcel.dip, age: s.quake ? null : s.years / 1e6,
    locked: s.locked, saved: s.saved, minutes: s.minutes,
});
