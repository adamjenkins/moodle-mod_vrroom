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
 * The grains that stand for the gas in the two-stroke engine: where each is at an angle of the crank, and what it is.
 *
 * In mm from the crank's axis: x to the right (the exhaust), y up, z to the viewer. A grain follows from the angle alone: it
 * comes in
 * through the rotary valve, waits in the crankcase, goes up a transfer passage, burns, and leaves by the exhaust.
 *
 * @module     vrroomsim_phenomena/twostroke/gas
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {OPEN, SIZE, depth} from 'vrroomsim_phenomena/twostroke/model';

/** From the crank's axis: the piston's crown at its top, and the cylinder head. */
export const CROWN = SIZE.crank + SIZE.rod + 28;
export const DECK = CROWN + 1;
/** The chamber in the head: a dome so high (a choice); from the piston's pin to its crown and to its skirt's end. */
export const DOME = 12;
export const PISTON = {crown: 28, skirt: 28};
export const BORE = SIZE.bore / 2;

/** The ports' edges: their upper ones follow from when they open; the transfer ports' lower one is a choice. */
export const PORT = {
    exhaust: [CROWN - depth(150), CROWN - depth(OPEN.exhaust[0])], transfer: [100, CROWN - depth(OPEN.transfer[0])],
};

/** The transfer passages, before and behind the cylinder, and the hole of the rotary valve (radii, middle in degrees). */
export const DUCT = {inner: 34, outer: 44, low: 36};
export const HOLE = {inner: 40, outer: 48, middle: 280, half: 15, z: -22};

/** Fresh grains in a turn, those of them that are lost through the exhaust port, and those that stay below. */
export const GRAINS = {all: 150, lost: 32, below: 100};

/**
 * How many burnt grains stay in the cylinder from turn to turn.
 *
 * @param {number} fresh How much of the filling is fresh, 0 to 1.
 * @returns {number}
 */
export const stays = (fresh) => Math.round((GRAINS.all - GRAINS.lost) * (1 - fresh) / fresh);

const RAD = Math.PI / 180;
const PLUG = [0, DECK + DOME - 2, 0];

/** How wide the flame's front is, and how far it goes. */
const FRONT = 8;
const FAR = 41;

/**
 * A number for a grain, always the same, without a pattern one could see.
 *
 * @param {number} i
 * @param {number} k Which of its numbers.
 * @returns {number} 0 to 1
 */
const strewn = (i, k) => {
    const x = Math.sin((i + 1) * 12.9898 + (k + 1) * 78.233) * 43758.5453;
    return x - Math.floor(x);
};
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
const part = (x, from, long) => Math.max(0, Math.min(1, (x - from) / long));

/**
 * How high the chamber's roof is over a place.
 *
 * @param {number} r From the cylinder's axis.
 * @returns {number}
 */
export const roof = (r) => {
    const ball = (BORE ** 2 + DOME ** 2) / (2 * DOME);
    return DECK + DOME - ball + Math.sqrt(ball ** 2 - Math.min(r, BORE) ** 2);
};

/**
 * Some way along a line of points.
 *
 * @param {number[][]} points
 * @param {number} share 0 to 1
 * @returns {number[]}
 */
const along = (points, share) => {
    const long = points.slice(1).map((p, i) => Math.hypot(...p.map((x, k) => x - points[i][k])));
    let left = share * long.reduce((a, b) => a + b, 0);
    let i = 0;
    while (i < long.length - 1 && left > long[i]) {
        left -= long[i++];
    }
    return mix(points[i], points[i + 1], long[i] ? Math.min(1, left / long[i]) : 0);
};

/**
 * A grain's own place above the piston, when nothing flows.
 *
 * @param {number} i
 * @param {number} crown The piston's crown.
 * @returns {number[]}
 */
const settled = (i, crown) => {
    const r = 26 * Math.sqrt(strewn(i, 0));
    const a = Math.PI * strewn(i, 1);
    const high = roof(r) - crown;
    const free = Math.min(1.8, high / 2);
    return [r * Math.cos(a), crown + free + (high - 2 * free) * strewn(i, 2), -r * Math.sin(a)];
};

/**
 * Which passage a grain takes.
 *
 * @param {number} i
 * @returns {number} 1 the one toward the viewer, -1 the one behind
 */
const passage = (i) => (i % 2 ? 1 : -1);

/**
 * A grain's own place in the crankcase.
 *
 * @param {number} i
 * @returns {number[]}
 */
const waiting = (i) => {
    const r = 10 + 36 * Math.sqrt(strewn(i, 0));
    const a = (145 + 250 * strewn(i, 1)) * RAD;
    return [r * Math.cos(a), r * Math.sin(a), -5 + 12 * strewn(i, 2)];
};

/**
 * When a grain leaves the crankcase, comes out of the transfer port, and enters the crankcase again.
 *
 * @param {number} i
 * @returns {Object} {leaves, crosses, enters, gone (when it is at the exhaust port, if it is lost)}
 */
export const times = (i) => {
    const enters = 224 + 115 * strewn(i, 1);
    if (i < GRAINS.lost) {
        // From the bottom on until the exhaust port shuts, most of them late.
        const gone = 180 + 72 * ((i + 0.5) / GRAINS.lost) ** 0.6;
        const crosses = Math.min(229, gone - 30 - 15 * strewn(i, 3));
        return {leaves: crosses - 10, crosses, enters, gone};
    }
    const leaves = 120.5 + 100 * strewn(i, 3);
    return {leaves, crosses: leaves + 10, enters, gone: null};
};

/** How long a grain takes round the whole loop in the cylinder, and through the exhaust, in degrees. */
const LOOP = 60;
const OUT = 12;
/** Where the exhaust duct ends. */
export const END = 88;

/**
 * A grain that comes into the cylinder: toward the wall away from the exhaust, up, over and down again.
 *
 * @param {number} i
 * @param {number} angle
 * @param {number} crown
 * @returns {number[]|null}
 */
const looping = (i, angle, crown) => {
    const {leaves, crosses, gone} = times(i);
    const side = passage(i);
    const x = -13 + 20 * strewn(i, 2);
    // Between the crown and the port's upper edge.
    const door = (Math.max(crown, PORT.transfer[0]) + PORT.transfer[1]) / 2;
    const [near, off] = [(strewn(i, 0) - 0.5) * 8, (strewn(i, 1) - 0.5) * 8];
    if (angle < crosses) {
        const from = waiting(i);
        return along([from, [x, 41, side * 15], [x, 41, side * 39], [x, door, side * 39], [x, door, side * BORE]],
            part(angle, leaves, crosses - leaves));
    }
    const over = Math.max(crown + 2, door);
    const points = [[x, door, side * BORE], [-20 + near / 2, over + 1, side * 5 - 6], [-24 + near / 2, 128 + near, -8 + off],
        [-14 + near, 150 + off / 2, -8 + off], [6 + near, 150 + off / 2, -8 + off], [21 + near / 2, 130 + near, -8 + off],
        [25, Math.max(crown + 2, 112), -5]];
    if (i < GRAINS.lost) {
        if (angle >= gone + OUT) {
            return null;
        }
        const out = (Math.max(crown, PORT.exhaust[0]) + PORT.exhaust[1]) / 2;
        return angle < gone ? along(points, part(angle, crosses, gone - crosses)) : along([[25, Math.max(crown + 2, 112), -5],
            [BORE, out,
            -4],
            [END, 109, -4]], part(angle, gone, OUT));
    }
    // The first go farthest round; then each finds its own place, all by the time the exhaust port shuts.
    const share = 0.85 * (1 - strewn(i, 3)) + 0.08;
    const there = crosses + LOOP * share;
    const at = along(points, Math.min(share, (angle - crosses) / LOOP));
    return mix([at[0], Math.max(crown + 1.6, at[1]), at[2]], settled(i, crown), part(angle, there, OPEN.exhaust[1] - there));
};

/**
 * A burnt grain on its way out.
 *
 * @param {number} i
 * @param {number} angle
 * @param {number} crown
 * @returns {number[]|null}
 */
const leaving = (i, angle, crown) => {
    const u = strewn(i, 0);
    // Many leave at once when the port opens, the rest while fresh gas comes in.
    const from = u < 0.4 ? 105.2 + u * 40 : 122 + (u - 0.4) * 165;
    const start = settled(i, crown);
    const long = 3 + Math.hypot(start[0] - BORE, start[1] - 112, start[2]) / 5;
    const out = (Math.max(crown, PORT.exhaust[0]) + PORT.exhaust[1]) / 2;
    if (angle < from + long) {
        return mix(start, [BORE, out, -10 * strewn(i, 1)], part(angle, from, long) ** 1.5);
    }
    return angle < from + long + OUT ? along([[BORE, out, -10 * strewn(i, 1)], [50, 109, -8], [END, 109, -8]],
        part(angle, from + long, OUT)) : null;
};

/**
 * A grain that comes in through the rotary valve.
 *
 * @param {number} i
 * @param {number} angle
 * @returns {number[]|null} null before
 */
const entering = (i, angle) => {
    const {enters} = times(i);
    if (angle < enters) {
        return null;
    }
    const a = (HOLE.middle + (strewn(i, 2) - 0.5) * 16) * RAD;
    const r = 44 + (strewn(i, 3) - 0.5) * 4;
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    const end = waiting(i);
    return along([[x, y, -58], [x, y, HOLE.z], [x, y, -8], end], part(angle, enters, 9 + 8 * strewn(i, 0)));
};

/**
 * All grains.
 *
 * @param {Object} s What state() gives.
 * @returns {Array} [{kind (fresh, burning or burnt), at: [x, y, z], id, above (in the cylinder, or gone from there)}]
 */
export const grains = (s) => {
    const {angle} = s;
    const crown = CROWN - s.down;
    const list = [];
    const put = (id, kind, at, above) => at && list.push({id, kind, at, above});
    for (let i = 0; i < GRAINS.all; i++) {
        const {leaves} = times(i);
        // In the crankcase, from one turn into the next.
        if (angle < leaves) {
            put(i, 'fresh', waiting(i), false);
        } else if (angle < OPEN.exhaust[1] || i < GRAINS.lost) {
            // (What was lost is still on its way out of the duct when the port has shut.)
            const at = looping(i, angle, crown);
            put(i, 'fresh', at, angle >= times(i).crosses);
        }
        put(i, 'fresh', entering(i, angle), false);
        // (Of those that were lost nothing burns.)
        if (i < GRAINS.lost) {
            continue;
        }
        if (angle >= OPEN.exhaust[0] && s.burnt) {
            put(i, 'burnt', leaving(i, angle, crown), true);
        } else if (s.burnt) {
            put(i, 'burnt', settled(i, crown), true);
        } else if (angle >= OPEN.exhaust[1] || s.flame !== null) {
            const at = settled(i, crown);
            // The front goes out from the plug; behind it all is burnt.
            const front = s.flame === null ? 0 : FAR * s.flame;
            const far = Math.hypot(...at.map((x, k) => x - PLUG[k]));
            const burning = far > front - FRONT ? 'burning' : 'burnt';
            put(i, far > front ? 'fresh' : burning, at, true);
        }
    }
    // Burnt gas that stays behind, mixed among the rest.
    for (let i = 0; i < stays(s.fresh); i++) {
        put(2000 + i, 'burnt', settled(2000 + i, crown), true);
    }
    for (let i = 0; i < GRAINS.below; i++) {
        const u = [0, 1, 2].map((k) => strewn(i + 500, k));
        // Some fill the passages, others the room under the piston (the lower it comes, the closer they are), most the crankcase.
        if (i >= 40) {
            put(1000 + i, 'fresh', waiting(1000 + i), false);
            continue;
        }
        put(1000 + i, 'fresh', i < 12 ? [-15 + 24 * u[0], DUCT.low + 6 + 60 * u[1], (i % 2 ? 1 : -1) * (36 + 5 * u[2])]
            : [-24 + 48 * u[0], 46 + (crown - 10 - 46) * u[1], -4 - 18 * u[2]], false);
    }
    return list;
};

/** How far the flame's front goes beyond the farthest grain when it has crossed: all is burnt then. */
export const CROSSED = FAR - FRONT;
