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
 * Places in the ear that was scanned (models/ear.glb, licence in models/ear.md), measured on its surfaces.
 *
 * In mm from the middle of the eardrum: x inward, y up, z forward, as the visitor sees a right ear from the front.
 *
 * @module     vrroomsim_phenomena/ear/shape
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Malleus and incus turn together about a line from the end of the incus' short process through the neck of the malleus, by so
 * many radians when the eardrum is farthest in. The line and how far they turn are drawing choices.
 */
export const HINGE = {at: [-1.58, 5.35, -3.7], way: [0.262, -0.135, 0.956], turn: 0.128};

/** The stapes' footplate in the oval window: its middle, the way into the inner ear, its long axis, how far it goes. */
export const FOOTPLATE = {at: [4.98, 3.37, -2.18], way: [0.907, 0.384, -0.172], 'long': [0.296, -0.292, 0.909], goes: 0.48};

/** The middle of the round window. */
export const ROUND = [5.44, 0.4, -2.96];

/** The point of the eardrum, and the outer end of the bony canal. */
export const UMBO = [1.39, -0.51, -0.14];
export const CANAL = [-11.72, 1.35, -2.15];

/** Where the two outer channels meet, from the base to the tip in equal steps: [x, y, z] towards the axis, then at the outer wall. */
const PATH = [
    [6.97, 0.81, -1.08, 5.28, 0.23, -1.59],
    [7.1, 0.55, -0.94, 5.5, -0.19, -1.51],
    [7.23, 0.29, -0.8, 5.74, -0.6, -1.42],
    [7.39, 0.07, -0.63, 6.02, -0.96, -1.29],
    [7.55, -0.14, -0.44, 6.33, -1.3, -1.14],
    [7.73, -0.31, -0.23, 6.67, -1.6, -0.97],
    [7.91, -0.44, -0.02, 7.04, -1.84, -0.77],
    [8.1, -0.56, 0.21, 7.42, -2.05, -0.55],
    [8.31, -0.64, 0.41, 7.83, -2.18, -0.32],
    [8.52, -0.71, 0.6, 8.24, -2.28, -0.07],
    [8.74, -0.75, 0.79, 8.64, -2.33, 0.19],
    [8.96, -0.77, 0.98, 9.02, -2.35, 0.49],
    [9.18, -0.77, 1.17, 9.4, -2.34, 0.8],
    [9.41, -0.73, 1.36, 9.75, -2.28, 1.13],
    [9.62, -0.66, 1.54, 10.08, -2.16, 1.47],
    [9.83, -0.56, 1.72, 10.39, -2.01, 1.81],
    [10.02, -0.42, 1.89, 10.68, -1.8, 2.14],
    [10.19, -0.25, 2.05, 10.95, -1.55, 2.46],
    [10.35, -0.06, 2.2, 11.19, -1.25, 2.76],
    [10.49, 0.16, 2.34, 11.41, -0.91, 3.04],
    [10.6, 0.4, 2.45, 11.59, -0.52, 3.26],
    [10.67, 0.66, 2.54, 11.74, -0.09, 3.44],
    [10.73, 0.93, 2.61, 11.86, 0.36, 3.58],
    [10.76, 1.2, 2.67, 11.95, 0.83, 3.68],
    [10.75, 1.48, 2.7, 11.98, 1.32, 3.72],
    [10.73, 1.76, 2.7, 11.96, 1.81, 3.74],
    [10.68, 2.03, 2.68, 11.9, 2.29, 3.72],
    [10.61, 2.29, 2.63, 11.79, 2.77, 3.66],
    [10.5, 2.53, 2.55, 11.63, 3.22, 3.55],
    [10.36, 2.73, 2.45, 11.41, 3.63, 3.39],
    [10.2, 2.91, 2.33, 11.15, 3.99, 3.19],
    [10.02, 3.05, 2.2, 10.85, 4.31, 2.96],
    [9.82, 3.15, 2.06, 10.53, 4.57, 2.69],
    [9.61, 3.19, 1.91, 10.17, 4.74, 2.39],
    [9.4, 3.19, 1.78, 9.81, 4.85, 2.07],
    [9.18, 3.14, 1.66, 9.43, 4.88, 1.75],
    [8.98, 3.05, 1.55, 9.05, 4.82, 1.43],
    [8.8, 2.93, 1.46, 8.67, 4.68, 1.13],
    [8.64, 2.78, 1.38, 8.29, 4.47, 0.88],
    [8.51, 2.61, 1.33, 7.93, 4.19, 0.67],
    [8.42, 2.43, 1.29, 7.6, 3.83, 0.51],
    [8.35, 2.24, 1.28, 7.33, 3.42, 0.39],
    [8.32, 2.06, 1.29, 7.13, 2.95, 0.34],
    [8.32, 1.88, 1.32, 6.99, 2.45, 0.35],
    [8.35, 1.72, 1.38, 6.95, 1.94, 0.42],
    [8.38, 1.59, 1.47, 7.01, 1.43, 0.53],
    [8.45, 1.49, 1.56, 7.15, 0.96, 0.71],
    [8.49, 1.4, 1.65, 7.39, 0.55, 0.93],
    [8.54, 1.34, 1.76, 7.7, 0.22, 1.21],
    [8.57, 1.3, 1.89, 8.06, -0.0, 1.52],
    [8.54, 1.26, 2.09, 8.44, -0.1, 1.87],
    [8.52, 1.25, 2.29, 8.8, -0.05, 2.25],
    [8.49, 1.27, 2.5, 9.13, 0.09, 2.63],
    [8.42, 1.29, 2.72, 9.45, 0.33, 2.97],
    [8.41, 1.34, 2.88, 9.7, 0.69, 3.27],
    [8.36, 1.4, 3.05, 9.88, 1.13, 3.5],
    [8.31, 1.49, 3.19, 9.93, 1.63, 3.65],
    [8.28, 1.59, 3.29, 9.82, 2.14, 3.72],
    [8.25, 1.72, 3.3, 9.59, 2.61, 3.68],
    [8.2, 1.83, 3.25, 9.27, 3.01, 3.55],
    [8.17, 1.93, 3.12, 8.87, 3.29, 3.35],
    [8.17, 2.01, 2.91, 8.43, 3.46, 3.11],
    [8.14, 2.04, 2.71, 7.98, 3.48, 2.84],
    [8.09, 2.0, 2.56, 7.55, 3.38, 2.56],
    [8.05, 1.92, 2.44, 7.17, 3.14, 2.3],
    [8.0, 1.81, 2.39, 6.86, 2.77, 2.08],
    [7.96, 1.68, 2.42, 6.67, 2.3, 1.96],
    [7.94, 1.57, 2.48, 6.61, 1.77, 1.95],
    [7.9, 1.46, 2.51, 6.69, 1.27, 2.09],
    [7.88, 1.35, 2.61, 6.91, 0.85, 2.32],
    [7.88, 1.26, 2.76, 7.26, 0.6, 2.62],
];

const minus = (a, b) => a.map((x, i) => x - b[i]);

const unit = (a) => a.map((x) => x / Math.hypot(...a));

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The line where the basilar membrane lies.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @returns {Object} {inner, outer: places at the axis' side and at the outer wall, up: towards the vestibular channel}
 */
export const along = (x) => {
    const far = Math.min(1, Math.max(0, 1 - x)) * (PATH.length - 1);
    const i = Math.min(PATH.length - 2, Math.floor(far));
    const row = PATH[i].map((a, n) => a + (PATH[i + 1][n] - a) * (far - i));
    const [inner, outer] = [row.slice(0, 3), row.slice(3)];
    const onward = minus(PATH[Math.min(PATH.length - 1, i + 2)], PATH[Math.max(0, i - 1)]).map((a, n) => a
        + PATH[Math.min(PATH.length - 1, i + 2)][n + 3] - PATH[Math.max(0, i - 1)][n + 3]);
    // A right ear: with the way to the tip and outward given, up is always on the same side.
    return {inner, outer, up: unit(cross(minus(outer, inner), onward))};
};
