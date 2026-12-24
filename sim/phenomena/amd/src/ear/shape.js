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
 * many radians when the eardrum is farthest in. That line is the classical axis, between their two ligaments; how far they turn
 * is a drawing choice.
 */
export const HINGE = {at: [-1.58, 5.35, -3.7], way: [0.262, -0.135, 0.956], turn: 0.128};

/** The stapes' footplate in the oval window: its middle, the way into the inner ear, its long axis, how far it goes. */
export const FOOTPLATE = {at: [4.98, 3.37, -2.18], way: [0.907, 0.384, -0.172], 'long': [0.296, -0.292, 0.909], goes: 0.48};

/** The middle of the round window. */
export const ROUND = [5.44, 0.4, -2.96];

/** The point of the eardrum, and the smooth line round it where it is held. */
export const UMBO = [1.39, -0.51, -0.14];
export const RING = [
    [-2.01, 4.51, -0.1],
    [-2.26, 3.9, -1.22],
    [-2.39, 3.06, -2.11],
    [-2.43, 2.16, -2.84],
    [-2.32, 1.23, -3.47],
    [-2.0, 0.25, -3.98],
    [-1.45, -0.76, -4.21],
    [-0.76, -1.71, -4.09],
    [-0.04, -2.52, -3.63],
    [0.59, -3.19, -2.94],
    [1.14, -3.78, -2.1],
    [1.63, -4.28, -1.1],
    [2.04, -4.58, 0.11],
    [2.28, -4.48, 1.43],
    [2.25, -3.87, 2.65],
    [1.92, -2.86, 3.49],
    [1.4, -1.72, 3.83],
    [0.85, -0.67, 3.81],
    [0.41, 0.24, 3.67],
    [0.08, 1.15, 3.58],
    [-0.26, 2.19, 3.45],
    [-0.67, 3.29, 3.07],
    [-1.15, 4.21, 2.28],
    [-1.63, 4.65, 1.14],
];

/** The middle of the ear canal, from the eardrum outward; the scan ends at the row so many, from there on it is drawn. */
export const CANAL = [
    [0.0, -0.73, 0.04],
    [-2.4, 0.81, -0.04],
    [-4.8, 1.52, -0.72],
    [-7.2, 1.58, -2.27],
    [-9.6, 1.33, -3.42],
    [-12.35, 1.48, -2.86],
    [-15.51, 1.48, -2.4],
    [-18.98, 0.87, -3.32],
    [-22.86, 0.0, -4.95],
];
export const SCANNED = 4;

/** Where the two outer channels meet, from the base to the tip in equal steps: [x, y, z] towards the axis, then outside. */
const PATH = [
    [6.97, 0.81, -1.08, 5.28, 0.23, -1.59],
    [7.09, 0.58, -0.96, 5.48, -0.14, -1.52],
    [7.2, 0.34, -0.84, 5.67, -0.51, -1.45],
    [7.33, 0.15, -0.69, 5.92, -0.83, -1.34],
    [7.47, -0.05, -0.54, 6.17, -1.15, -1.22],
    [7.62, -0.2, -0.36, 6.46, -1.42, -1.07],
    [7.77, -0.36, -0.18, 6.76, -1.68, -0.92],
    [7.94, -0.46, 0.02, 7.09, -1.87, -0.74],
    [8.1, -0.56, 0.22, 7.43, -2.06, -0.55],
    [8.29, -0.63, 0.39, 7.79, -2.16, -0.34],
    [8.47, -0.7, 0.56, 8.15, -2.26, -0.13],
    [8.66, -0.74, 0.72, 8.5, -2.32, 0.1],
    [8.86, -0.77, 0.89, 8.85, -2.35, 0.35],
    [9.05, -0.78, 1.06, 9.18, -2.36, 0.61],
    [9.25, -0.76, 1.23, 9.5, -2.32, 0.9],
    [9.44, -0.72, 1.39, 9.81, -2.27, 1.19],
    [9.63, -0.65, 1.55, 10.09, -2.16, 1.49],
    [9.81, -0.57, 1.71, 10.37, -2.02, 1.78],
    [9.98, -0.45, 1.86, 10.62, -1.84, 2.08],
    [10.14, -0.31, 2.0, 10.86, -1.63, 2.36],
    [10.29, -0.15, 2.14, 11.09, -1.4, 2.64],
    [10.41, 0.04, 2.26, 11.29, -1.1, 2.88],
    [10.52, 0.23, 2.37, 11.47, -0.79, 3.11],
    [10.62, 0.45, 2.47, 11.63, -0.44, 3.3],
    [10.68, 0.68, 2.55, 11.76, -0.06, 3.45],
    [10.73, 0.92, 2.61, 11.86, 0.34, 3.58],
    [10.75, 1.16, 2.66, 11.94, 0.75, 3.66],
    [10.76, 1.4, 2.69, 11.97, 1.18, 3.71],
    [10.74, 1.65, 2.7, 11.98, 1.6, 3.73],
    [10.72, 1.89, 2.69, 11.94, 2.03, 3.74],
    [10.66, 2.12, 2.66, 11.86, 2.46, 3.7],
    [10.59, 2.34, 2.61, 11.76, 2.87, 3.64],
    [10.49, 2.55, 2.55, 11.61, 3.26, 3.54],
    [10.36, 2.73, 2.45, 11.42, 3.62, 3.4],
    [10.22, 2.89, 2.34, 11.19, 3.95, 3.23],
    [10.07, 3.02, 2.23, 10.94, 4.24, 3.03],
    [9.9, 3.11, 2.11, 10.65, 4.47, 2.79],
    [9.72, 3.17, 1.99, 10.35, 4.66, 2.54],
    [9.53, 3.2, 1.86, 10.04, 4.8, 2.27],
    [9.34, 3.19, 1.75, 9.71, 4.87, 1.99],
    [9.16, 3.13, 1.64, 9.38, 4.87, 1.7],
    [8.98, 3.05, 1.55, 9.05, 4.82, 1.43],
    [8.82, 2.94, 1.46, 8.71, 4.71, 1.16],
    [8.67, 2.82, 1.4, 8.38, 4.54, 0.93],
    [8.55, 2.67, 1.34, 8.05, 4.3, 0.73],
    [8.46, 2.52, 1.3, 7.75, 4.01, 0.58],
    [8.39, 2.36, 1.28, 7.49, 3.67, 0.46],
    [8.34, 2.19, 1.28, 7.27, 3.29, 0.38],
    [8.32, 2.03, 1.29, 7.1, 2.87, 0.34],
    [8.32, 1.88, 1.32, 6.99, 2.43, 0.35],
    [8.34, 1.74, 1.38, 6.95, 1.98, 0.41],
    [8.38, 1.62, 1.45, 6.99, 1.54, 0.5],
    [8.43, 1.52, 1.53, 7.1, 1.12, 0.64],
    [8.47, 1.44, 1.61, 7.27, 0.73, 0.82],
    [8.51, 1.37, 1.7, 7.51, 0.4, 1.04],
    [8.55, 1.33, 1.79, 7.8, 0.14, 1.3],
    [8.57, 1.29, 1.92, 8.13, -0.03, 1.58],
    [8.54, 1.26, 2.1, 8.46, -0.1, 1.89],
    [8.52, 1.25, 2.28, 8.78, -0.06, 2.22],
    [8.5, 1.26, 2.46, 9.07, 0.06, 2.56],
    [8.43, 1.28, 2.67, 9.36, 0.24, 2.87],
    [8.42, 1.32, 2.81, 9.6, 0.52, 3.15],
    [8.38, 1.36, 2.96, 9.79, 0.88, 3.38],
    [8.34, 1.43, 3.09, 9.91, 1.29, 3.56],
    [8.3, 1.5, 3.22, 9.92, 1.74, 3.68],
    [8.28, 1.6, 3.29, 9.8, 2.18, 3.72],
    [8.25, 1.71, 3.3, 9.6, 2.6, 3.68],
    [8.21, 1.81, 3.26, 9.33, 2.95, 3.57],
    [8.18, 1.9, 3.16, 8.99, 3.22, 3.42],
    [8.17, 1.98, 3.01, 8.61, 3.4, 3.21],
    [8.16, 2.03, 2.81, 8.22, 3.48, 2.99],
    [8.13, 2.03, 2.65, 7.83, 3.47, 2.75],
    [8.08, 1.99, 2.53, 7.46, 3.34, 2.5],
    [8.04, 1.91, 2.44, 7.13, 3.11, 2.27],
    [8.0, 1.81, 2.39, 6.87, 2.78, 2.08],
    [7.96, 1.7, 2.42, 6.69, 2.36, 1.97],
    [7.95, 1.59, 2.46, 6.61, 1.91, 1.94],
    [7.91, 1.5, 2.5, 6.65, 1.46, 2.03],
    [7.87, 1.4, 2.55, 6.78, 1.04, 2.2],
    [7.85, 1.31, 2.71, 7.03, 0.74, 2.42],
    [7.84, 1.28, 2.93, 7.36, 0.57, 2.69],
    [7.84, 1.34, 3.13, 7.73, 0.55, 2.96],
    [7.8, 1.39, 3.24, 8.04, 0.67, 3.3],
    [7.76, 1.39, 3.33, 8.27, 0.94, 3.62],
    [7.74, 1.41, 3.36, 8.36, 1.37, 3.8],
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
