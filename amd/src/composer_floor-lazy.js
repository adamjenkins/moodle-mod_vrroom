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
 * Where a model room's start goes by default (DESIGN-room-composer.md, "Stage 3 follow-ups", 2): on the largest
 * connected free floor of the model's walk, not the model's middle. The groups are found from a walk result
 * (mod_vrroom/composer_model modelWalk(), worked out from any start or none): free surfaces joined as the walk joins
 * them (4-neighbours, both free, heights within the walk's STEP). The start goes in the middle of the largest group:
 * the group's mean cell centre when that cell is in the group, else the group's cell nearest it.
 *
 * This module imports only composer_model's constants, so the node tests run it directly.
 *
 * @module     mod_vrroom/composer_floor
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {LAYERS, STEP as JOIN} from 'mod_vrroom/composer_model-lazy';

/** Tolerance for comparisons (m), as composer_model's. */
const EPS = 1e-9;

/**
 * Round to three decimals.
 *
 * @param {number} v
 * @returns {number}
 */
const round3 = (v) => Math.round(v * 1000) / 1000 || 0;

/**
 * A surface's height from a walk result (a Float32Array with NaN, or the server's array with null), or NaN.
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} s The surface (c * layers + l).
 * @returns {number}
 */
const heightOf = (result, s) => {
    const h = result.heights[s];
    return typeof h === 'number' && Number.isFinite(h) ? h : NaN;
};

/**
 * Whether a surface of a walk result is free (a 0/1 array, or the server's string of 0/1).
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} s The surface.
 * @returns {boolean}
 */
const isFree = (result, s) => Number(result.free[s]) === 1 && !Number.isNaN(heightOf(result, s));

/**
 * The largest connected free floor of a model's walk, and the point in its middle where a start can go.
 *
 * @param {Object} result modelWalk()'s result: {cell, origin: [x0, z0], cols, rows, layers, heights, free}.
 * @param {number} [step] Put the point on this step (m) when the stepped point is still on the group; 0 for none.
 * @returns {{position: number[], count: number, area: number}|null} The start's position [x, y, z], how many free
 *     surfaces the group has and their area (m²); null when the walk has no free floor
 */
export const largestFloor = (result, step = 0) => { // eslint-disable-line complexity
    if (!result || !(result.cell > 0) || !Array.isArray(result.origin) || !result.heights || !result.free) {
        return null;
    }
    const cols = Number(result.cols) || 0;
    const rows = Number(result.rows) || 0;
    const layers = Number.isInteger(result.layers) && result.layers > 0 ? result.layers : LAYERS;
    const cell = result.cell;
    const [x0, z0] = result.origin;
    const total = cols * rows * layers;
    if (!total || result.heights.length < total || result.free.length < total) {
        return null;
    }
    // The group of each surface (0 = none yet), and the stack of the flood fill (each surface is pushed at most once).
    const group = new Int32Array(total);
    const stack = new Int32Array(total);
    let best = {id: 0, count: 0, sx: 0, sz: 0};
    let id = 0;
    for (let first = 0; first < total; first++) {
        if (group[first] !== 0 || !isFree(result, first)) {
            continue;
        }
        id++;
        let top = 0;
        stack[top++] = first;
        group[first] = id;
        let count = 0;
        let sx = 0;
        let sz = 0;
        while (top > 0) {
            const s = stack[--top];
            const c = Math.floor(s / layers);
            const i = c % cols;
            const k = (c - i) / cols;
            const h = heightOf(result, s);
            count++;
            sx += x0 + (i + 0.5) * cell;
            sz += z0 + (k + 0.5) * cell;
            const next = [];
            if (i > 0) {
                next.push(c - 1);
            }
            if (i < cols - 1) {
                next.push(c + 1);
            }
            if (k > 0) {
                next.push(c - cols);
            }
            if (k < rows - 1) {
                next.push(c + cols);
            }
            // Every surface of the four neighbours, cell by cell and layer by layer.
            const others = next.flatMap((m) => Array.from({length: layers}, (_, l) => m * layers + l));
            for (const other of others) {
                if (group[other] === 0 && isFree(result, other) && Math.abs(heightOf(result, other) - h) <= JOIN + EPS) {
                    group[other] = id;
                    stack[top++] = other;
                }
            }
        }
        // The first group found wins a tie, so the answer does not depend on anything but the result.
        if (count > best.count) {
            best = {id, count, sx, sz};
        }
    }
    if (!best.id) {
        return null;
    }
    const cx = best.sx / best.count;
    const cz = best.sz / best.count;
    /**
     * The group's surface under a plan point (the highest when it has more than one there), or -1.
     *
     * @param {number} x
     * @param {number} z
     * @returns {number}
     */
    const memberAt = (x, z) => {
        const i = Math.floor((x - x0) / cell + EPS);
        const k = Math.floor((z - z0) / cell + EPS);
        if (i < 0 || i >= cols || k < 0 || k >= rows) {
            return -1;
        }
        let found = -1;
        for (let l = 0; l < layers; l++) {
            const s = (k * cols + i) * layers + l;
            if (group[s] === best.id && (found < 0 || heightOf(result, s) > heightOf(result, found))) {
                found = s;
            }
        }
        return found;
    };
    /**
     * A point on the step, or the point itself when there is no step.
     *
     * @param {number} v
     * @returns {number}
     */
    const stepped = (v) => (step > 0 ? round3(Math.round(v / step) * step) : v);
    /**
     * The answer for a point on a surface of the group.
     *
     * @param {number} x
     * @param {number} z
     * @param {number} s The surface.
     * @returns {{position: number[], count: number, area: number}}
     */
    const answer = (x, z, s) => ({position: [round3(x), round3(heightOf(result, s)), round3(z)], count: best.count,
        area: best.count * cell * cell});
    // The middle of the group, when it is on the group.
    let s = memberAt(stepped(cx), stepped(cz));
    if (s >= 0) {
        return answer(stepped(cx), stepped(cz), s);
    }
    // Else the group's cell nearest the middle (a ring or an L has its middle off the floor).
    let near = -1;
    let gap = Infinity;
    for (let t = 0; t < total; t++) {
        if (group[t] !== best.id) {
            continue;
        }
        const c = Math.floor(t / layers);
        const i = c % cols;
        const k = (c - i) / cols;
        const dx = x0 + (i + 0.5) * cell - cx;
        const dz = z0 + (k + 0.5) * cell - cz;
        if (dx * dx + dz * dz < gap) {
            gap = dx * dx + dz * dz;
            near = t;
        }
    }
    const c = Math.floor(near / layers);
    const i = c % cols;
    const k = (c - i) / cols;
    const px = x0 + (i + 0.5) * cell;
    const pz = z0 + (k + 0.5) * cell;
    s = memberAt(stepped(px), stepped(pz));
    if (s >= 0) {
        return answer(stepped(px), stepped(pz), s);
    }
    return answer(px, pz, near);
};
