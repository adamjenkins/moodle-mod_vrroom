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
 * The shapes of the Wankel engine, in mm: x along the housing's long axis, y up, the shaft's axis in the middle; it turns
 * against the
 * clock.
 *
 * @module     vrroomsim_phenomena/wankel/shape
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {CYCLE, OPEN, SIZE} from 'vrroomsim_phenomena/wankel/model';

export const RAD = Math.PI / 180;

/** Half of the housing's depth. */
export const HALF = SIZE.deep / 2;

/** The rotor's side: an arc through two tips that bulges so far, and so stays clear of the wall. */
const BULGE = 22;
const CHORD = SIZE.tip / 2;
const ROUND = ((SIZE.tip * Math.sqrt(3) / 2) ** 2 + BULGE ** 2) / (2 * BULGE);

/** The hollow in each side: how deep, how far to each side of the middle (degrees), from where to where in the depth. */
export const HOLLOW = {deep: 6, half: 34, z: [-28, 20]};

/** The gears: teeth and pitch radius. */
export const GEARS = {fixed: {teeth: 34, r: 2 * SIZE.off}, ring: {teeth: 51, r: 3 * SIZE.off}};

/**
 * The housing's inner wall.
 *
 * @param {number} t Degrees
 * @returns {number[]} [x, y]
 */
export const wall = (t) => [SIZE.tip * Math.cos(t * RAD) + SIZE.off * Math.cos(3 * t * RAD),
    SIZE.tip * Math.sin(t * RAD) + SIZE.off * Math.sin(3 * t * RAD)];

/**
 * Outward from the wall, at a right angle to it.
 *
 * @param {number} t
 * @returns {number[]}
 */
export const outward = (t) => {
    const [x, y] = [SIZE.tip * Math.cos(t * RAD) + 3 * SIZE.off * Math.cos(3 * t * RAD),
        SIZE.tip * Math.sin(t * RAD) + 3 * SIZE.off * Math.sin(3 * t * RAD)];
    const long = Math.hypot(x, y);
    return [x / long, y / long];
};

/**
 * How far the rotor's side is from its centre.
 *
 * @param {number} a Degrees from the middle of a side, -60 to 60.
 * @param {boolean} [hollow] In the hollow's depth.
 * @returns {number}
 */
export const side = (a, hollow = false) => {
    const back = ROUND - BULGE - CHORD;
    const r = Math.sqrt(ROUND ** 2 - (back * Math.sin(a * RAD)) ** 2) - back * Math.cos(a * RAD);
    // Its ends are steps, a little slanted.
    return r - (hollow ? HOLLOW.deep * Math.max(0, Math.min(1, (HOLLOW.half - Math.abs(a)) / 1.5)) : 0);
};

/**
 * The rotor's centre.
 *
 * @param {number} shaft
 * @returns {number[]}
 */
export const centre = (shaft) => [SIZE.off * Math.cos(shaft * RAD), SIZE.off * Math.sin(shaft * RAD)];

/**
 * Where a place is as the rotor sees it.
 *
 * @param {number} x
 * @param {number} y
 * @param {number} shaft
 * @returns {Object} {r, a (degrees from the rotor's first tip, 0 to 360)}
 */
const seen = (x, y, shaft) => {
    const [cx, cy] = centre(shaft);
    return {r: Math.hypot(x - cx, y - cy), a: ((Math.atan2(y - cy, x - cx) / RAD - shaft / 3) % 360 + 360) % 360};
};

/**
 * In which chamber a place is.
 *
 * @param {number} x
 * @param {number} y
 * @param {number} shaft
 * @param {number} [more] How far from the rotor's side at least.
 * @returns {number} 0 the marked one, 1 the one ahead of it, 2 the next; -1 when the rotor covers it
 */
export const within = (x, y, shaft, more = 0) => {
    const {r, a} = seen(x, y, shaft);
    return r <= side(a % 120 - 60) + more ? -1 : Math.floor(a / 120);
};

/**
 * A place in a chamber: how far along from its rear tip to its front one, and how far from the rotor's side to the wall.
 *
 * @param {number} k The chamber.
 * @param {number} along 0 to 1
 * @param {number} off 0 to 1
 * @param {number} shaft
 * @param {boolean} [hollow]
 * @returns {number[]} [x, y]
 */
export const inside = (k, along, off, shaft, hollow = false) => {
    const t = shaft / 3 + 120 * (k + along);
    const r = side(120 * along - 60, hollow);
    const [cx, cy] = centre(shaft);
    const [x, y] = wall(t);
    return [(cx + r * Math.cos(t * RAD)) * (1 - off) + x * off, (cy + r * Math.sin(t * RAD)) * (1 - off) + y * off];
};

/**
 * A place in a chamber, moved out of the rotor's bulging side if it lies in it.
 *
 * @param {number[]} place [x, y]
 * @param {number} shaft
 * @param {boolean} [hollow]
 * @returns {number[]} [x, y]
 */
export const clear = ([x, y], shaft, hollow = false) => {
    const {r, a} = seen(x, y, shaft);
    const more = Math.max(1, (side(a % 120 - 60, hollow) + 0.3) / r);
    const [cx, cy] = centre(shaft);
    return [cx + (x - cx) * more, cy + (y - cy) * more];
};

/** The exhaust port in the wall: the front tip of a chamber passes its one end as it opens, the rear tip the other as it shuts. */
export const EXHAUST = [(OPEN.exhaust[0] + 90) / 3 + 120, (OPEN.exhaust[1] + 90) / 3];

/** The spark plugs: the leading one, which the rotor's tip passes last, and the trailing one, as places in the wall. */
export const PLUGS = [[-18, 90.9], [31, 91.3]].map(([x, y]) => {
    let best = 60;
    for (let t = 60; t < 120; t += 0.05) {
        best = Math.hypot(wall(t)[0] - x, wall(t)[1] - y) < Math.hypot(wall(best)[0] - x, wall(best)[1] - y) ? t : best;
    }
    return best;
});

/**
 * An intake port in the flat side wall. Where it may lie follows from when it opens and shuts: it is open to a chamber only
 * between these
 * two. Its outer edge is the outer edge of that area; how wide it is and where it ends are choices.
 *
 * @param {string} which back or front
 * @returns {number[][]} Its outline.
 */
export const intake = (which) => {
    const [opens, shuts] = OPEN[which];
    // Nearer to the wall than this area a tip lets in the chamber behind it, too.
    const free = (a, r) => Array.from({length: 180}, (_, i) => 2 * i).every((psi) => {
        const k = within(r * Math.cos(a * RAD), r * Math.sin(a * RAD), psi + 90);
        const own = (psi + 360 * k) % CYCLE;
        return k < 0 || (own >= opens && own <= shuts);
    });
    // The rotor stands alike after each turn of the shaft; between these two it covers the port.
    const shut = Array.from({length: 25}, (_, i) => shuts + 90 + (opens + 360 - shuts) * i / 24);
    const covered = (a, r) => shut.every((shaft) => within(r * Math.cos(a * RAD), r * Math.sin(a * RAD), shaft) < 0);
    // Between a radius for which something holds and one for which it does not.
    const limit = (holds, yes, no) => Array.from({length: 20}).reduce(([a, b]) => (holds((a + b) / 2) ? [(a + b) / 2, b]
        : [a, (a + b) / 2]), [yes, no])[0];
    const edge = Array.from({length: 21}, (_, i) => -83 + 2 * i).map((a) => {
        const outer = limit((r) => covered(a, r), 60, 125) - 0.02;
        const least = free(a, 60) ? 60 : limit((r) => free(a, r), outer, 60);
        return {a, outer, inner: Math.max(67, outer - 17, least + 0.3)};
    });
    const at = (a, r) => [r * Math.cos(a * RAD), r * Math.sin(a * RAD)];
    return [...edge.map(({a, outer}) => at(a, outer)), ...edge.reverse().map(({a, inner}) => at(a, inner))];
};

/**
 * Whether a place lies in an outline.
 *
 * @param {number[][]} outline
 * @param {number} x
 * @param {number} y
 * @returns {boolean}
 */
export const covers = (outline, x, y) => outline.reduce((odd, [x0, y0], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length];
    return (y0 > y) !== (y1 > y) && x < (x1 - x0) * (y - y0) / (y1 - y0) + x0 ? !odd : odd;
}, false);

export const INTAKE = {back: intake('back'), front: intake('front')};
