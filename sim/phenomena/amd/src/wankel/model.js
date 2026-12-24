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
 * The numbers of the Wankel engine, one rotor of the Mazda 13B: one turn of the rotor, in which the shaft turns three times and
 * each of
 * the three chambers goes through all four strokes.
 *
 * Angles are those of the shaft in degrees; a chamber's own angle (psi) counts from where it is smallest and fires
 * (dev-docs phenomena/facts/04-wankel-engine.md).
 *
 * @module     vrroomsim_phenomena/wankel/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'speed', min: 2000, max: 4000, step: 500, start: 3000},
];

/** From the rotor's centre to a tip, how far that centre is off the shaft's, how deep the housing is (mm); the compression. */
export const SIZE = {tip: 105, off: 15, deep: 80, ratio: 9};

/** One chamber's whole cycle, in degrees of the shaft. */
export const CYCLE = 1080;

/**
 * When what is open, as a chamber's own angle: the exhaust, and the intake port in the wall in front, which holds the fixed gear
 * (the secondary one), and in the wall behind, between the two rotors (the primary one).
 */
export const OPEN = {exhaust: [195, 588], front: [572, 860], back: [585, 860]};

/**
 * From when to when a chamber's mixture burns (from before the firing on): an example, as measured on such an engine
 * (F21).
 */
export const BURNS = [-10, 150];

/** How much of it is burnt when, as measured there: [[angle, share], ...]. */
const BURNT = [[-10, 0], [0, 0.04], [20, 0.23], [30, 0.39], [41, 0.5], [60, 0.75], [78, 0.9], [90, 0.93], [150, 1]];

/**
 * When so much of the mixture is burnt.
 *
 * @param {number} share 0 to 1
 * @returns {number} The chamber's own angle, -10 to 150.
 */
export const burntAt = (share) => {
    const i = Math.max(1, BURNT.findIndex(([, part]) => part >= share));
    const [[a, from], [b, to]] = [BURNT[i - 1], BURNT[i]];
    return a + (b - a) * (share - from) / (to - from);
};

/** When the leading and the trailing plug spark, and how long one sees it: 15 degrees apart as measured, the rest an example. */
export const SPARKS = [-14, 1];
const FLASH = 5;

/** How much slower than in truth it is shown. */
const SLOW = 300;

/** What a chamber displaces, and how large it is at its smallest (cm3). */
export const DISPLACES = 3 * Math.sqrt(3) * SIZE.off * SIZE.tip * SIZE.deep / 1000;
export const LEAST = DISPLACES / (SIZE.ratio - 1);

/**
 * How large a chamber is.
 *
 * @param {number} psi Its own angle.
 * @returns {number} cm3
 */
export const volume = (psi) => LEAST + DISPLACES / 2 * (1 - Math.cos(2 * psi / 3 * Math.PI / 180));

export const rate = (v) => v.speed / 60 / 3 / SLOW;

export const real = (v) => 180 / v.speed;

export const moments = () => Object.fromEntries(Object.entries({
    top: 0, half: burntAt(0.5), burnt: 90, exhaust: OPEN.exhaust[0], large: 270, small: 540, intake: OPEN.front[0],
        exhaustshuts: OPEN.exhaust[1],
    full: 810, intakeshuts: OPEN.front[1], spark: CYCLE + BURNS[0],
    // A hair later, so that it has begun however the room rounds it.
}).map(([id, psi]) => [id, (psi + 0.01) / CYCLE]));

/**
 * How long a moment's title is true once it runs on, where that is short.
 *
 * @returns {Object} In turns.
 */
export const lasts = () => Object.fromEntries(Object.entries({top: 5, half: 3, small: 9, intake: 12, spark: 9})
    .map(([id, psi]) => [id, psi / CYCLE]));

/** What goes on in a chamber, as the readout names it. */
export const DOES = {burning: 0, expansion: 1, blowdown: 2, exhaust: 3, late: 4, both: 5, intake: 6, filling: 7, compression: 8,
    again: 9, begins: 10};

/** From which of its angles on a chamber does what. */
const PLAN = [['burning', 0], ['expansion', BURNS[1]], ['blowdown', OPEN.exhaust[0]], ['exhaust', 270], ['late', 540],
    ['again', 550], ['both', OPEN.front[0]], ['intake', OPEN.exhaust[1]], ['filling', 810], ['compression', OPEN.front[1]],
        ['begins',
        CYCLE + BURNS[0]]];

/**
 * One chamber.
 *
 * @param {number} psi Its own angle, 0 to 1080.
 * @returns {Object} {psi, does, volume, open: {exhaust, front, back}, sparks (which of the plugs sparks), burnt (whether what is
 * in
 *     it from the last charge is burnt)}
 */
export const chamber = (psi) => {
    const since = (psi - BURNS[0]) % CYCLE;
    const long = BURNS[1] - BURNS[0];
    return {
        psi, volume: volume(psi), does: DOES[PLAN.filter(([, from]) => psi >= from).at(-1)[0]],
        open: Object.fromEntries(Object.entries(OPEN).map(([id, [from, to]]) => [id, psi >= from && psi < to])),
        sparks: SPARKS.map((from) => (psi - from + CYCLE) % CYCLE < FLASH), burnt: since >= long && psi < OPEN.exhaust[1],
    };
};

export const state = (turn) => {
    const psi = (turn - Math.floor(turn)) * CYCLE;
    return {
        psi,
        // The marked chamber stands on top when it fires: a quarter turn of the shaft from the long axis.
        shaft: psi + 90,
        // The marked one, the one ahead of it, and the next.
        chambers: [0, 1, 2].map((k) => chamber((psi + 360 * k) % CYCLE)),
    };
};

export const measure = (s, v) => {
    const [marked] = s.chambers;
    return {
        does: marked.does,
        volume: marked.volume,
        exhaust: marked.open.exhaust ? 1 : 0,
        intake: (marked.open.back ? 1 : 0) + (marked.open.front ? 1 : 0),
        shaft: s.psi,
        rotor: s.psi / 3,
        rotorspeed: v.speed / 3,
    };
};
