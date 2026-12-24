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
 * States of water: the numbers (dev-docs phenomena/facts/26-states-of-water.md).
 *
 * The same 192 molecules as ice, as water and as steam, all at one size. The ice and the water are a film, calculated once with a
 * published model of water (film-lazy.js); the steam flies in straight lines at its true spacing, so most of it is out of sight.
 * A heater adds heat to one gram of water at a steady rate. It rests five times: there one sees how the molecules move, always
 * slowed down equally. In between, time runs much faster. SI units outside; inside angstroms and picoseconds.
 *
 * @module     vrroomsim_phenomena/water/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {chance} from 'vrroomsim_phenomena/strip';
import {BOX, CUTS, DATA, RANGE, RANK} from 'vrroomsim_phenomena/water/film-lazy';

export {BOX};

/** @var {number} How many molecules there are. */
export const COUNT = 192;

export const PARAMS = [
    {id: 'stay', min: 0, max: 5, step: 1, start: 0},
];

/** @var {Object} The free molecule (A, degrees). */
export const MOLECULE = {long: 0.958, angle: 104.48};

/** @var {Object} One gram at 1 atmosphere: J for a degree, J to melt and to boil it, and densities (g/cm3) where they are known. */
export const HEAT = {ice: 2.09, melt: 334, water: 4.186, boil: 2256, steam: 2.02};
export const DENSITY = {ice: 0.9167, cold: 0.99979, hot: 0.95835, steam: 0.00059817};
export const [COLDEST, HOTTEST] = [-20, 120];

/** @var {number} J/g added when the ice is at 0 degrees, melted, at 100 degrees, boiled away, at the end. */
export const STEPS = [-COLDEST * HEAT.ice, HEAT.melt, 100 * HEAT.water, HEAT.boil, (HOTTEST - 100) * HEAT.steam]
    .reduce((list, more) => [...list, list[list.length - 1] + more], [0]).slice(1);

/** @var {number} The heater: J a second for the gram; ps in a second while it rests; how long it rests (s). */
const POWER = 100;
export const SLOW = 0.5;
const REST = 4.9 / SLOW;

/** @var {number} Molecules of steam in a cubic angstrom, at 100 degrees and 1 atmosphere. */
const MASS = 18.0153;
const AVOGADRO = 6.02214076e23;
const THIN = DENSITY.steam / MASS * AVOGADRO * 1e-24;

/** @var {Object} How far one sees, from the sample's corner below on the left behind (A). */
export const VIEW = {low: [BOX[0] / 2 - 40, 0, BOX[2] / 2 - 28], high: [BOX[0] / 2 + 40, 50, BOX[2] / 2 + 28]};

/** @var {Object} What counts as a hydrogen bond: from oxygen to oxygen (A), and how far the hydrogen is off that line (degrees). */
export const BOND = {far: 3.5, angle: 30};

const RAD = Math.PI / 180;

/**
 * The temperature after so much heat.
 *
 * @param {number} heat J/g since the ice was at its coldest.
 * @returns {number} degrees
 */
export const warmth = (heat) => {
    const [warm, molten, hot, gone] = STEPS;
    if (heat < warm) {
        return COLDEST + heat / HEAT.ice;
    }
    if (heat <= molten) {
        return 0;
    }
    if (heat < hot) {
        return (heat - molten) / HEAT.water;
    }
    return heat <= gone ? 100 : 100 + (heat - gone) / HEAT.steam;
};

const share = (x) => Math.min(1, Math.max(0, x));

/** How much of it has melted, and how much has boiled away, after so much heat (0 to 1). */
export const melted = (heat) => share((heat - STEPS[0]) / HEAT.melt);
export const boiled = (heat) => share((heat - STEPS[2]) / HEAT.boil);

// ---- The film: all its pictures one after the other.

const film = (() => {
    const raw = atob(DATA);
    const total = CUTS.reduce((n, cut) => n + cut.pictures, 0);
    const place = new Float32Array(total * COUNT * 3);
    const turned = new Float32Array(total * COUNT * 4);
    // Up to which picture each molecule is in the film.
    const until = new Array(COUNT).fill(0);
    const begin = {};
    let [byte, first] = [0, 0];
    CUTS.forEach(({id, pictures, all, upto}) => {
        begin[id] = first;
        for (let k = 0; k < pictures; k++) {
            for (let i = 0; i < COUNT; i++) {
                if (!all && upto[i] <= k) {
                    continue;
                }
                const b = Array.from({length: 9}, (_, n) => raw.charCodeAt(byte + n));
                byte += 9;
                const at = (first + k) * COUNT + i;
                [(b[0] << 4) | (b[1] >> 4), ((b[1] & 15) << 8) | b[2], (b[3] << 4) | (b[4] >> 4)].forEach((x, axis) => {
                    place[at * 3 + axis] = RANGE.low[axis] + x / 4095 * RANGE.wide;
                });
                // The number left out is the largest; the four squares together are 1.
                const left = (b[4] >> 2) & 3;
                const rest = [((b[4] & 3) << 9) | (b[5] << 1) | (b[6] >> 7), ((b[6] & 127) << 4) | (b[7] >> 4),
                    ((b[7] & 15) << 7) | (b[8] >> 1)].map((x) => (x / 2047 * 2 - 1) * Math.SQRT1_2);
                rest.splice(left, 0, Math.sqrt(Math.max(0, 1 - rest.reduce((sum, x) => sum + x * x, 0))));
                turned.set(rest, at * 4);
                until[i] = first + k;
            }
        }
        first += pictures;
    });
    return {place, turned, until, begin, total};
})();

/** @var {number} In a melting stretch the last molecule is let go in this picture; then the water comes to rest, in so many seconds;
 * so do the last molecules to boil away. */
const FRONT = 13;
const SETTLE = 0.8;

/**
 * The round, piece by piece: at (s), secs, heat from and to (J/g), pictures from and to; rests: one looks at the molecules there.
 */
export const TIMELINE = (() => {
    const at = film.begin;
    const last = film.total - 1;
    const half = [STEPS[0] + HEAT.melt / 2, STEPS[2] + HEAT.boil / 2];
    const list = [
        {rests: 'ice', heat: [0, 0], pictures: [at.ice, at.ice + 49]},
        {heat: [0, STEPS[0]], pictures: [at.ice + 49, at.melt1]},
        {heat: [STEPS[0], half[0]], pictures: [at.melt1, at.melt1 + FRONT]},
        {secs: SETTLE, fast: true, heat: [half[0], half[0]], pictures: [at.melt1 + FRONT, at.half]},
        {rests: 'half', heat: [half[0], half[0]], pictures: [at.half, at.half + 49]},
        {heat: [half[0], STEPS[1]], pictures: [at.half + 49, at.melt2 + FRONT]},
        {secs: SETTLE, fast: true, heat: [STEPS[1], STEPS[1]], pictures: [at.melt2 + FRONT, at.water]},
        {rests: 'water', heat: [STEPS[1], STEPS[1]], pictures: [at.water, at.water + 49]},
        {heat: [STEPS[1], STEPS[2]], pictures: [at.water + 49, at.boil1]},
        {heat: [STEPS[2], half[1]], pictures: [at.boil1, at.settle]},
        {secs: SETTLE, fast: true, heat: [half[1], half[1]], pictures: [at.settle, at.boil]},
        {rests: 'boil', heat: [half[1], half[1]], pictures: [at.boil, at.boil + 49]},
        {heat: [half[1], STEPS[3]], pictures: [at.boil + 49, last]},
        {secs: SETTLE, fast: true, heat: [STEPS[3], STEPS[3]], pictures: [last, last]},
        {rests: 'steam', heat: [STEPS[3], STEPS[3]], pictures: [last, last]},
        {heat: [STEPS[3], STEPS[4]], pictures: [last, last]},
        {secs: 3, heat: [STEPS[4], STEPS[4]], pictures: [last, last]},
    ];
    let time = 0;
    let clock = 0;
    return list.map((piece) => {
        const heating = piece.heat[1] > piece.heat[0];
        const secs = piece.secs || (heating ? (piece.heat[1] - piece.heat[0]) / POWER : REST);
        // The steam's own clock (ps): quicker while time is.
        const fast = heating || !!piece.fast;
        const made = Object.assign(piece, {at: time, secs, heating, fast, clock, pace: fast ? 16 * SLOW : SLOW});
        time += secs;
        clock += secs * made.pace;
        return made;
    });
})();

/** @var {number} How long a round is (s). */
export const CYCLE = TIMELINE.reduce((sum, piece) => sum + piece.secs, 0);

/** @var {Object[]} Where the heater rests: ice, half melted, water, half boiled away, steam. */
export const STOPS = TIMELINE.filter((piece) => piece.rests);

/** One stop alone: there and back again, for ever. */
const BACK = 2 * REST;

export const rate = (v) => 1 / (v.stay ? BACK : CYCLE);

/**
 * The second of the round one sees.
 *
 * @param {number} turn
 * @param {Object} v
 * @returns {number}
 */
const timeOf = (turn, v) => {
    if (!v.stay) {
        return turn % 1 * CYCLE;
    }
    const gone = turn % 1 * BACK;
    return STOPS[v.stay - 1].at + Math.min(REST - 0.001, gone <= REST ? gone : BACK - gone);
};

/**
 * Another choice begins at its stop, where one is if it is the same.
 *
 * @param {number} turn
 * @param {Object} before
 * @param {Object} next
 * @returns {number}
 */
export const rebase = (turn, before, next) => {
    if (before.stay === next.stay) {
        return turn;
    }
    const time = timeOf(turn, before);
    if (!next.stay) {
        return time / CYCLE;
    }
    const gone = time - STOPS[next.stay - 1].at;
    return gone >= 0 && gone <= REST ? gone / BACK : 0;
};

const pieceAt = (time) => TIMELINE.reduce((found, piece) => (time >= piece.at - 2e-4 ? piece : found), TIMELINE[0]);

export const moments = (v) => {
    if (v.stay) {
        return {[STOPS[v.stay - 1].rests]: 0};
    }
    const after = (k) => TIMELINE.find((piece) => piece.heating && piece.heat[0] === STEPS[k]).at;
    const stops = Object.fromEntries(STOPS.map((piece) => [piece.rests, piece.at / CYCLE]));
    return Object.assign(stops, {meltstart: after(0) / CYCLE, boilstart: after(2) / CYCLE});
};

/**
 * A title goes when the heater goes on again, or what began is well under way.
 *
 * @param {Object} v
 * @returns {Object} {moment: turns}
 */
export const lasts = (v) => (v.stay ? {} : Object.assign({meltstart: 1 / CYCLE, boilstart: 2 / CYCLE},
    Object.fromEntries(STOPS.map((piece) => [piece.rests, (REST - 0.01) / CYCLE]))));

// ---- The steam.

/** @var {number} J for each degree and mole. */
const GAS = 8.314;

/**
 * How many of all molecules of a gas are slower (Maxwell and Boltzmann).
 *
 * @param {number} speed m/s
 * @param {number} kelvin
 * @returns {number} 0 to 1
 */
const slower = (speed, kelvin) => {
    const most = Math.sqrt(2 * GAS * kelvin / (MASS / 1000));
    // Added up in steps, each at its middle.
    const n = 60;
    let sum = 0;
    for (let i = 0; i < n; i++) {
        const x = (i + 0.5) / n * speed / most;
        sum += x * x * Math.exp(-x * x);
    }
    return 4 / Math.sqrt(Math.PI) * sum * speed / most / n;
};

/** @var {number[]} The molecules' speeds as steam at 100 degrees (m/s), from the slowest: spread as in a gas. */
export const SPEEDS = Array.from({length: COUNT}, (_, i) => {
    let [low, high] = [0, 4000];
    for (let k = 0; k < 40; k++) {
        const middle = (low + high) / 2;
        [low, high] = slower(middle, 373.15) < (i + 0.5) / COUNT ? [middle, high] : [low, middle];
    }
    return low;
});

const direction = (i, k) => {
    const up = chance(i, k) * 2 - 1;
    const round = chance(i, k + 1) * 2 * Math.PI;
    const flat = Math.sqrt(1 - up * up);
    return [flat * Math.cos(round), up, flat * Math.sin(round)];
};

/** @var {number} How fast a molecule of steam tumbles (radians a ps): as much energy in it as in its flight. */
const TUMBLE = (() => {
    const [h, o] = [1.008, 15.9994];
    const [wide, high] = [Math.sin, Math.cos].map((f) => MOLECULE.long * f(MOLECULE.angle / 2 * RAD));
    const flat = 2 * h * wide * wide;
    const tall = 2 * h * o / (2 * h + o) * high * high;
    // The mean of its three moments of inertia (kg m2).
    const mean = (flat + tall + flat + tall) / 3 * 1.66054e-27 * 1e-20;
    return Math.sqrt(3 * 1.380649e-23 * 373.15 / mean) * 1e-12;
})();

// ---- What stays with a molecule: its neighbours in the ice, a ring, and the one that is marked.

const iceMean = Array.from({length: COUNT}, (_, i) => [0, 1, 2].map((axis) => {
    let sum = 0;
    for (let k = 0; k < 50; k++) {
        sum += film.place[((film.begin.ice + k) * COUNT + i) * 3 + axis];
    }
    return sum / 50;
}));
const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** @var {number[][]} Each molecule's neighbours in the ice, as far as they are in the sample. */
export const NEXT = iceMean.map((a) => iceMean.map((b, j) => j).filter((j) => iceMean[j] !== a && apart(a, iceMean[j]) < 3.1));

/** @var {boolean[]} Whether it is still ice when half has melted. */
const late = RANK.map((rank) => rank >= COUNT / 2);

/** @var {number[]} One ring of six that lies across the open channel, near the visitor: its molecules in order. */
export const RING = (() => {
    const found = [];
    const go = (way) => {
        const end = way[way.length - 1];
        if (way.length === 6) {
            if (NEXT[end].includes(way[0])) {
                found.push(way);
            }
            return;
        }
        NEXT[end].filter((j) => !way.includes(j) && late[j]).forEach((j) => go([...way, j]));
    };
    late.forEach((is, i) => is && go([i]));
    const deep = (way) => way.map((i) => iceMean[i][2]);
    const middle = (way, axis) => way.reduce((sum, i) => sum + iceMean[i][axis], 0) / 6;
    const score = (way) => middle(way, 2) - 0.3 * Math.abs(middle(way, 0) - BOX[0] * 0.3) - 0.3 * Math.abs(middle(way, 1) - 6);
    return found.filter((way) => Math.max(...deep(way)) - Math.min(...deep(way)) < 1.6)
        .reduce((best, way) => (score(way) > score(best) + 1e-6 ? way : best));
})();

/** @var {number} The molecule one can follow: with four neighbours in the ice, the last of such to boil away. */
export const MARKED = late.map((is, i) => i).filter((i) => late[i] && NEXT[i].length === 4 && !RING.includes(i)
    && NEXT[i].every((j) => late[j]) && iceMean[i][2] > BOX[2] / 2)
    .reduce((best, i) => (film.until[i] > film.until[best] ? i : best));

const flights = Array.from({length: COUNT}, (_, i) => {
    // (Which speed belongs to which: scattered over them, 5 and 192 have no common divisor.)
    const speed = SPEEDS[i === MARKED ? 30 : (i * 5 + 7) % COUNT];
    return {way: direction(i, 1).map((x) => x * speed * 0.01), from: [3, 4, 5].map((k) => chance(i, k)), axis: direction(i, 6),
        angle: chance(i, 8) * 2 * Math.PI};
});
// The marked one is taken along so that it is in sight when the heater rests at the steam.
const steamStop = STOPS[4];
const ASIDE = [BOX[0] / 2 + 14, 27, BOX[2] / 2 + 8];

/** Folded at both ends: what flies to a wall comes back from it. */
const fold = (x, long) => {
    const y = ((x % (2 * long)) + 2 * long) % (2 * long);
    return y > long ? 2 * long - y : y;
};

/**
 * Where a molecule of steam is.
 *
 * @param {number} i
 * @param {number} clock ps
 * @param {number} long The side of the cube that all steam there is fills (A).
 * @param {number} floor Where the cube begins (A).
 * @returns {number[]} A
 */
const flying = (i, clock, long, floor) => {
    const {way, from} = flights[i];
    const corner = [BOX[0] / 2 - long / 2, floor, BOX[2] / 2 - long / 2];
    return corner.map((low, axis) => {
        const start = i === MARKED ? ASIDE[axis] - low - way[axis] * (steamStop.clock + REST * SLOW / 2) : from[axis] * long;
        return low + fold(start + way[axis] * clock, long);
    });
};

/** When (s) each molecule leaves the film. */
const leaves = film.until.map((picture) => {
    if (picture >= film.total) {
        return Infinity;
    }
    const piece = TIMELINE.find((p) => picture >= p.pictures[0] && picture < p.pictures[1])
        || TIMELINE[TIMELINE.indexOf(STOPS[4]) - 2];
    return piece.at + (picture - piece.pictures[0]) / (piece.pictures[1] - piece.pictures[0]) * piece.secs;
});

/** How long it takes from the water to its flight (s). */
const OFF = 0.5;

// A smooth way through four pictures of the film.
const smooth = (a, b, c, d, u) => b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));

const turnBy = (axis, angle) => [...axis.map((x) => x * Math.sin(angle / 2)), Math.cos(angle / 2)];

/**
 * Where all molecules are, and how they are turned.
 *
 * @param {number} time s
 * @param {Object} piece Of the timeline.
 * @param {number} heat J/g
 * @returns {Object} {place, turned, kind (0 ice, 1 water, 2 steam), long}
 */
const molecules = (time, piece, heat) => {
    const place = new Float32Array(COUNT * 3);
    const turned = new Float32Array(COUNT * 4);
    const kind = new Uint8Array(COUNT);
    const [first, last] = piece.pictures;
    const picture = first + share((time - piece.at) / piece.secs) * (last - first);
    const clock = piece.clock + (time - piece.at) * piece.pace;
    const gone = boiled(heat) * COUNT;
    const long = Math.cbrt(Math.max(1, gone) / THIN);
    const floor = (COUNT - gone) * MASS / AVOGADRO / DENSITY.hot * 1e24 / (BOX[0] * BOX[2]) + Math.min(3, (COUNT - gone) * 0.3);
    const molten = melted(heat) * COUNT;
    for (let i = 0; i < COUNT; i++) {
        const end = film.until[i];
        const p = Math.min(picture, end);
        const k = Math.min(Math.floor(p), Math.max(first, Math.min(last, end) - 1));
        const u = p - k;
        // Pictures of this stretch only: outside it they follow at other intervals.
        const four = [k - 1, k, k + 1, k + 2].map((n) => Math.max(Math.min(first, end), Math.min(last, end, n)) * COUNT + i);
        for (let axis = 0; axis < 3; axis++) {
            place[i * 3 + axis] = smooth(...four.map((n) => film.place[n * 3 + axis]), u);
        }
        const [q, r] = [four[1], four[2]].map((n) => film.turned.subarray(n * 4, n * 4 + 4));
        const same = q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3] < 0 ? -1 : 1;
        for (let n = 0; n < 4; n++) {
            turned[i * 4 + n] = q[n] * (1 - u) + r[n] * same * u;
        }
        if (time > leaves[i]) {
            const off = share((time - leaves[i]) / OFF);
            const there = flying(i, clock, long, floor);
            // First up, away from the water, then into its flight.
            for (let axis = 0; axis < 3; axis++) {
                const start = place[i * 3 + axis];
                const above = start + (axis === 1 ? 12 : 0);
                place[i * 3 + axis] = (1 - off) * (1 - off) * start + 2 * off * (1 - off) * above + off * off * there[axis];
            }
            const now = turnBy(flights[i].axis, flights[i].angle + TUMBLE * SLOW * time);
            const way = now.reduce((sum, x, n) => sum + x * turned[i * 4 + n], 0) < 0 ? -1 : 1;
            for (let n = 0; n < 4; n++) {
                turned[i * 4 + n] = turned[i * 4 + n] * (1 - off) + now[n] * way * off;
            }
            kind[i] = 2;
        } else {
            kind[i] = RANK[i] < molten ? 1 : 0;
        }
        const size = Math.hypot(...turned.subarray(i * 4, i * 4 + 4));
        for (let n = 0; n < 4; n++) {
            turned[i * 4 + n] /= size;
        }
    }
    return {place, turned, kind, long};
};

const [WIDE, HIGH] = [Math.sin, Math.cos].map((f) => MOLECULE.long * f(MOLECULE.angle / 2 * RAD));

/**
 * Where a molecule's two hydrogens are.
 *
 * @param {Object} s A state.
 * @param {number} i
 * @returns {number[][]} A
 */
export const hydrogens = ({place, turned}, i) => {
    const [x, y, z, w] = turned.subarray(i * 4, i * 4 + 4);
    return [WIDE, -WIDE].map((a) => [
        place[i * 3] + (1 - 2 * (y * y + z * z)) * a + 2 * (x * y - w * z) * HIGH,
        place[i * 3 + 1] + 2 * (x * y + w * z) * a + (1 - 2 * (x * x + z * z)) * HIGH,
        place[i * 3 + 2] + 2 * (x * z - w * y) * a + 2 * (y * z + w * x) * HIGH,
    ]);
};

/**
 * The hydrogen bonds between the molecules that are not steam.
 *
 * @param {Object} s {place, turned, kind}
 * @returns {Object[]} {from (whose hydrogen it is), to, h (where that hydrogen is, A)}
 */
const bondsOf = (s) => {
    const list = [];
    const near = Math.cos(BOND.angle * RAD);
    const {place, kind} = s;
    for (let i = 0; i < COUNT; i++) {
        if (kind[i] === 2) {
            continue;
        }
        const own = hydrogens(s, i);
        for (let j = 0; j < COUNT; j++) {
            const [x, y, z] = [0, 1, 2].map((axis) => place[j * 3 + axis] - place[i * 3 + axis]);
            const long = x * x + y * y + z * z;
            if (j === i || kind[j] === 2 || long > BOND.far * BOND.far) {
                continue;
            }
            own.forEach((h) => {
                const along = (h[0] - place[i * 3]) * x + (h[1] - place[i * 3 + 1]) * y + (h[2] - place[i * 3 + 2]) * z;
                if (along >= near * MOLECULE.long * Math.sqrt(long)) {
                    list.push({from: i, to: j, h});
                }
            });
        }
    }
    return list;
};

/**
 * How much room a gram takes (cm3), where the density is known: not between 0 and 100 degrees, nor above 100.
 *
 * @param {number} heat J/g
 * @returns {number|null}
 */
export const room = (heat) => {
    const [warm, molten, hot, gone] = STEPS;
    if (heat > 0 && heat < warm || heat > molten && heat < hot || heat > gone) {
        return null;
    }
    if (heat <= molten) {
        return (1 - melted(heat)) / DENSITY.ice + melted(heat) / DENSITY.cold;
    }
    return (1 - boiled(heat)) / DENSITY.hot + boiled(heat) / DENSITY.steam;
};

const heatOf = (time, piece) => piece.heat[0] + share((time - piece.at) / piece.secs) * (piece.heat[1] - piece.heat[0]);

/**
 * The readouts that count now: the room only where the density is known.
 *
 * @param {Object} v
 * @param {number} [turn]
 * @returns {string[]} Their ids
 */
export const shows = (v, turn = 0) => {
    const time = timeOf(turn, v);
    return ['state', 'warmth', 'heat', ...(room(heatOf(time, pieceAt(time))) === null ? [] : ['room', 'cube']), 'pace'];
};

export const state = (turn, v) => {
    const time = timeOf(turn, v);
    const piece = pieceAt(time);
    const heat = heatOf(time, piece);
    const s = Object.assign({time, heat, fast: piece.fast, warmth: warmth(heat), melted: melted(heat), boiled: boiled(heat),
        rests: piece.rests || null}, molecules(time, piece, heat));
    const inside = (i) => VIEW.low.every((low, axis) => s.place[i * 3 + axis] >= low && s.place[i * 3 + axis] <= VIEW.high[axis]);
    // The ring and the four neighbours are shown as long as they are ice.
    return Object.assign(s, {seen: Array.from(s.kind, (kind, i) => kind !== 2 || inside(i)), bonds: bondsOf(s),
        crystal: [...RING, MARKED, ...NEXT[MARKED]].every((i) => s.kind[i] === 0)});
};

export const measure = (s) => {
    const takes = room(s.heat);
    const some = [s.melted < 1, s.melted > 0 && s.boiled < 1, s.boiled > 0];
    return {
        // Ice, ice and water, water, water and steam, steam.
        state: some[0] ? (some[1] ? 1 : 0) : (some[1] ? (some[2] ? 3 : 2) : 4),
        warmth: s.warmth, heat: s.heat,
        // Beside the ice; and the side of a cube of all of them, as large as they are drawn here (m).
        room: takes === null ? null : takes * DENSITY.ice,
        cube: takes === null ? null : Math.cbrt(takes * COUNT * MASS / AVOGADRO) * 1e8 * SCALE,
        pace: s.fast ? 1 : 0,
    };
};

/** @var {number} How large it is drawn: m for an angstrom, 250 million times. */
export const SCALE = 0.025;
