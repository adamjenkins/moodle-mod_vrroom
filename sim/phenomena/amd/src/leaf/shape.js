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
 * The shapes of a leaf's cells, in micrometres.
 *
 * @module     vrroomsim_phenomena/leaf/shape
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {pore, stoma} from 'vrroomsim_phenomena/leaf/model';

/** The block of leaf: how wide, how deep; its layers from the top. */
export const BLOCK = {wide: 240, deep: 131};
export const LAYERS = {upper: 14, palisade: 107, spongy: 41, lower: 9};

/** A palisade cell: radius, how high its caps are, from one to the next; two layers of them. */
export const PALISADE = {r: 23.7, cap: 5, pitch: 48, high: LAYERS.palisade / 2};

/** A spongy cell: lobed and flat; two layers of them. */
export const SPONGY = {r: 31.4, lobe: 0.1, edge: 5, pitch: 70.8, high: 19.4, room: LAYERS.spongy / 2};

/** The vein, in the spongy layer: a choice. */
export const VEIN = {x: 218, r: 19};

/**
 * The stomata of the block: a pore so long, the whole so long, each guard cell so wide; where they are: where skin cells meet, with
 * a room without cells behind. How wide the pore is, is a choice: as wide for its length as the bean's.
 */
export const SMALL = {pore: 9, stoma: 21, cell: 6};
export const STOMATA = {upper: [[48, 65.5], [144, 65.5]], lower: [[96, 32.75], [96, 98.25]]};
export const slit = (w) => SMALL.pore * w / pore(w);

/** The skin's cells: how many each way; the hole in them round a pore, half its length and width. */
export const SKIN = {across: 5, deep: 4, gap: 0.6};
export const HOLE = [10.7, 8.9];

/** Stomata for each square millimetre of a broad bean leaf. */
export const DENSITY = {lower: 75, upper: 65};

/** A guard cell of the broad bean is so wide. */
export const GUARD = 15;

const row = (odd) => (odd ? 0.5 : 0);

/**
 * Where the cells are, layer by layer from below: [x, z]. In the upper palisade layer the two cells under the pores are missing;
 * the lower spongy cells leave a passage free above the pores.
 */
const upright = [5, 4, 5].flatMap((count, k) => Array.from({length: count}, (_, i) => [PALISADE.pitch * (i + 0.5 + row(k % 2)),
    24 + k * PALISADE.pitch * Math.sqrt(3) / 2]));
export const CELLS = {
    palisade: [upright, upright.filter(([x, z]) => !STOMATA.upper.some(([a, b]) => Math.hypot(x - a, z - b) < 5))],
    spongy: [[34.6, 161.5].flatMap((x) => [35, 96.3].map((z) => [x, z])), [0, 1].flatMap((k) => [0, 1].map((i) => [SPONGY.pitch * (i
        + 0.5 + row(k)) + 17, 35 + k * SPONGY.pitch * Math.sqrt(3) / 2]))],
};

/** Heights: the middles of what lies in the layers, from the leaf's lower side. */
const floor = LAYERS.lower + LAYERS.spongy;
export const LEVELS = {
    palisade: [floor + 0.5 * PALISADE.high, floor + 1.5 * PALISADE.high],
    spongy: [LAYERS.lower + 0.5 * SPONGY.room, LAYERS.lower + 1.5 * SPONGY.room],
    vein: LAYERS.lower + LAYERS.spongy / 2, upper: floor + LAYERS.palisade + LAYERS.upper / 2, lower: LAYERS.lower / 2,
    top: floor + LAYERS.palisade + LAYERS.upper,
};

/**
 * A profile round an upright axis: a cylinder with rounded caps.
 *
 * @param {number} r Radius.
 * @param {number} high Its whole height.
 * @param {number} cap The height of a cap.
 * @param {number} edge How far in from its radius the rounding begins; for a dome the radius.
 * @returns {number[][]} [[radius, height], ...] from the bottom up
 */
export const profile = (r, high, cap, edge) => {
    const arc = Array.from({length: 6}, (_, i) => i / 5 * Math.PI / 2)
        .map((a) => [r - edge + edge * Math.sin(a), high / 2 - cap + cap * Math.cos(a)]);
    const upper = edge < r ? [[0, high / 2], ...arc] : arc;
    return [...upper.map(([x, y]) => [x, -y]), ...upper.slice().reverse()];
};

/** Over how much of its length the pore's edge is rounded into the join of the cells: a choice. */
const ROUNDED = 0.1;

/**
 * Between which heights a guard cell lies, seen from outside. The edge at the pore runs smoothly into the join of the two cells.
 *
 * @param {number} x Along the pore, from its middle.
 * @param {number} w The pore's width.
 * @param {number[]} long How long the pore is, and the whole stoma.
 * @param {number} wide How wide a guard cell is.
 * @returns {number[]} The edge at the pore, the outer edge
 */
export const edges = (x, w, long, wide) => {
    const [inner, outer] = long.map((l) => Math.max(0, 1 - (2 * x / l) ** 2));
    return [w / 2 * inner ** 2 * (1 + ROUNDED) / (inner + ROUNDED), (w / 2 + wide) * Math.sqrt(outer)];
};

/**
 * The same for the broad bean.
 *
 * @param {number} x Along the pore, from its middle.
 * @param {number} w The pore's width.
 * @returns {number[]} The edge at the pore, the outer edge
 */
export const guard = (x, w) => edges(x, w, [pore(w), stoma(w)], GUARD);
