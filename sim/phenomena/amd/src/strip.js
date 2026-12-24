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
 * Bands of quads that can change their shape while they are looked at: cut faces, ribbons on the ground, lines.
 *
 * @module     vrroomsim_phenomena/strip
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * What makes them.
 *
 * @param {Object} THREE three.js namespace.
 * @returns {Object} {strip(count, material, facing, run), dispose()}
 */
export const createStrips = (THREE) => {
    const own = [];
    return {
        /**
         * A band between pairs of points.
         *
         * @param {number} count How many pairs.
         * @param {Object} material
         * @param {number[]} facing Its normal, the same all over.
         * @param {number} [run] It is broken after each so many pairs.
         * @returns {Object} THREE.Mesh with pair(i, a, b) (two points, m), tint(i, colour), facing(i, normal)
         *     and upTo(share) (how far it is drawn)
         */
        strip(count, material, facing, run = count) {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
            geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 6).map((_, i) => facing[i % 3]), 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 6).fill(1), 3));
            geometry.setIndex(Array.from({length: count - 1}, (_, i) => i).filter((i) => (i + 1) % run)
                .flatMap((i) => [0, 2, 1, 1, 2, 3].map((k) => i * 2 + k)));
            const all = geometry.index.count / 6;
            own.push(geometry);
            const made = new THREE.Mesh(geometry, material);
            made.frustumCulled = false;
            made.userData.plain = true;
            made.pair = (i, a, b) => {
                geometry.attributes.position.setXYZ(i * 2, ...a);
                geometry.attributes.position.setXYZ(i * 2 + 1, ...b);
                geometry.attributes.position.needsUpdate = true;
            };
            made.tint = (i, colour) => {
                [0, 1].forEach((k) => geometry.attributes.color.setXYZ(i * 2 + k, colour.r, colour.g, colour.b));
                geometry.attributes.color.needsUpdate = true;
            };
            // Another normal for one pair, where a band goes round a corner.
            made.facing = (i, normal) => {
                [0, 1].forEach((k) => geometry.attributes.normal.setXYZ(i * 2 + k, ...normal));
                geometry.attributes.normal.needsUpdate = true;
            };
            made.upTo = (share) => {
                // (The resting copy goes by the index alone, not by the draw range.)
                geometry.index.count = Math.round(Math.min(1, Math.max(0, share)) * all) * 6;
            };
            return made;
        },
        dispose() {
            own.forEach((geometry) => geometry.dispose());
        },
    };
};

/**
 * A number from 0 to 1 that is always the same for the same i and k: scattered, but the same picture each time.
 *
 * @param {number} i
 * @param {number} k
 * @returns {number}
 */
export const chance = (i, k) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
};
