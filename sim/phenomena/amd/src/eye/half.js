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
 * Half a turned body: closed, with a flat cut face, so that each layer of an open organ shows its own colour there.
 *
 * @module     vrroomsim_phenomena/eye/half
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Steps from one cut face round to the other. */
const SIDES = 40;

/**
 * The way across a line at one of its points, to its right as it runs.
 *
 * @param {Array} line [[r, z], ...]
 * @param {number} i
 * @returns {Array} [r, z] of length 1
 */
const across = (line, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const [r, z] = [b[0] - a[0], b[1] - a[1]];
    const long = Math.hypot(r, z) || 1;
    return [z / long, -r / long];
};

/**
 * Half a body turned round an axis. It is given by two lines from its middle outward, equally many points each: its front
 * and its back. A line may differ round the axis: then it is a function of the angle.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number} count Points of each line.
 * @param {Function} place (r, z, angle) to [x, y, z]; the angle goes from 0 to pi for this half.
 * @param {Object} [how]
 * @param {number} [how.sides] Steps round.
 * @param {Function} [how.ripple] (i, angle): more or less of r at point i of the back.
 * @returns {Object} BufferGeometry with form(front, back): give it its shape, as often as one likes
 */
export const half = (THREE, count, place, {sides = SIDES, ripple = null} = {}) => {
    const geometry = new THREE.BufferGeometry();
    const row = sides + 1;
    // Front, back, the closing strip at the outer and at the inner end, two cut faces.
    const points = 2 * count * row + 4 * row + 4 * count;
    const [position, normal] = [0, 1].map(() => new Float32Array(points * 3));
    const corners = [];
    const quad = (a, b, c, d) => corners.push(a, b, c, a, c, d);
    const strip = (first, rows, turned) => {
        for (let i = 0; i < rows - 1; i++) {
            for (let k = 0; k < sides; k++) {
                const [a, b] = [first + i * row + k, first + (i + 1) * row + k];
                if (turned) {
                    quad(a, a + 1, b + 1, b);
                } else {
                    quad(a, b, b + 1, a + 1);
                }
            }
        }
    };
    const [back, outer, inner] = [count * row, 2 * count * row, 2 * count * row + 2 * row];
    const faces = inner + 2 * row;
    strip(0, count, true);
    strip(back, count, false);
    strip(outer, 2, true);
    strip(inner, 2, false);
    for (let i = 0; i < count - 1; i++) {
        const [a, b] = [faces + 2 * i, faces + 2 * count + 2 * i];
        quad(a, a + 2, a + 3, a + 1);
        quad(b, b + 1, b + 3, b + 2);
    }
    geometry.setIndex(corners);
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    const middle = place(0, 0, 0);
    const way = (r, z, angle) => place(r, z, angle).map((x, i) => x - middle[i]);
    const put = (n, at, facing) => {
        position.set(at, n * 3);
        const long = Math.hypot(...facing) || 1;
        normal.set(facing.map((x) => x / long), n * 3);
    };
    geometry.form = (front, behind) => {
        const angles = Array.from({length: row}, (_, k) => Math.PI * k / sides);
        const [fronts, backs] = [front, behind].map((given) => {
            const same = typeof given === 'function' ? null : given;
            return angles.map((angle) => same || given(angle));
        });
        const wide = (i, k) => backs[k][i][0] + (ripple ? ripple(i, angles[k]) : 0);
        angles.forEach((angle, k) => {
            for (let i = 0; i < count; i++) {
                const [f, b] = [across(fronts[k], i), across(backs[k], i)];
                put(i * row + k, place(fronts[k][i][0], fronts[k][i][1], angle), way(f[0], f[1], angle));
                const facing = way(-b[0], -b[1], angle);
                if (ripple) {
                    // The flank of a ridge faces round the axis as well.
                    const steep = (ripple(i, angle + 1e-3) - ripple(i, angle - 1e-3)) / 2e-3 / wide(i, k);
                    way(1, 0, angle + Math.PI / 2).forEach((x, n) => {
                        facing[n] += b[0] * steep * x;
                    });
                }
                put(back + i * row + k, place(wide(i, k), backs[k][i][1], angle), facing);
            }
        });
        [0, sides].forEach((k, side) => {
            const angle = angles[k];
            const zero = way(0, 0, 0);
            const flat = way(1, 0, side ? Math.PI * 1.5 : -Math.PI / 2).map((x, n) => x + zero[n]);
            for (let i = 0; i < count; i++) {
                const n = faces + side * 2 * count + 2 * i;
                put(n, place(fronts[k][i][0], fronts[k][i][1], angle), flat);
                put(n + 1, place(wide(i, k), backs[k][i][1], angle), flat);
            }
        });
        [[outer, count - 1, 1], [inner, 0, -1]].forEach(([first, i, sign]) => {
            angles.forEach((angle, k) => {
                const end = across([fronts[k][i], backs[k][i]], 0);
                const facing = way(-sign * end[0], -sign * end[1], angle);
                put(first + k, place(fronts[k][i][0], fronts[k][i][1], angle), facing);
                put(first + row + k, place(wide(i, k), backs[k][i][1], angle), facing);
            });
        });
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.normal.needsUpdate = true;
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        return geometry;
    };
    return geometry;
};
