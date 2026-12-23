// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * A direction for the light at every corner of a loaded model.
 *
 * Some models come with corners whose normal has length zero or is not a number (the tip of a flat shape, a triangle
 * without area). The graphics card makes every normal one long; from such a one it gets no number at all, and the broken
 * pixels show as black squares. This plugin of GLTFLoader looks at the normals once, when the model has been read and
 * before anything is drawn, and gives the bad ones the direction of the triangles they belong to. Every other corner
 * keeps its own, and a model without the fault is not touched.
 *
 * @module     vrroomruntime_builtin/normals
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** A normal shorter than a ten-thousandth is bad (this is its square), and so is one that is not a number. */
const LEAST = 1e-8;

/** What the number one is stored as in normals packed into whole numbers. */
const ONE = {Int8Array: 127, Int16Array: 32767};

/**
 * Where an attribute's numbers lie: on their own, or between other data.
 *
 * @param {Object} attribute A BufferAttribute or an InterleavedBufferAttribute.
 * @returns {Object} {array, stride, offset}
 */
const layout = (attribute) => (attribute.isInterleavedBufferAttribute
    ? {array: attribute.data.array, stride: attribute.data.stride, offset: attribute.offset}
    : {array: attribute.array, stride: attribute.itemSize, offset: 0});

/**
 * The corners whose normal the light cannot use.
 *
 * @param {Object} normal The normals' attribute.
 * @returns {number[]}
 */
const badCorners = (normal) => {
    const {array, stride, offset} = layout(normal);
    const one = ONE[array.constructor.name] || 1;
    const least = LEAST * one * one;
    const bad = [];
    for (let i = 0, k = offset; i < normal.count; i++, k += stride) {
        const length = array[k] * array[k] + array[k + 1] * array[k + 1] + array[k + 2] * array[k + 2];
        // Written so that a length which is not a number is bad as well.
        if (!(length >= least && length < Infinity)) {
            bad.push(i);
        }
    }
    return bad;
};

/**
 * Add the triangles of one geometry to the bad corners they touch.
 *
 * @param {Object} geometry The geometry.
 * @param {Map<number, Object>} corners The bad corners: {sum, best, area}, best being the largest triangle's direction.
 */
const addTriangles = (geometry, corners) => {
    const position = geometry.attributes.position;
    if (!position) {
        return;
    }
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const corner = (n) => (index ? index.getX(n) : n);
    const point = (i) => [position.getX(i), position.getY(i), position.getZ(i)];
    for (let n = 0; n + 2 < count; n += 3) {
        const three = [corner(n), corner(n + 1), corner(n + 2)];
        const touched = three.filter((i, k) => corners.has(i) && three.indexOf(i) === k);
        if (!touched.length) {
            continue;
        }
        const [a, b, c] = three.map(point);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        // As long as twice the triangle's area: a larger triangle counts more.
        const across = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const area = Math.hypot(...across);
        if (!(area > 0 && area < Infinity)) {
            continue;
        }
        touched.forEach((i) => {
            const at = corners.get(i);
            across.forEach((x, k) => {
                at.sum[k] += x;
            });
            if (area > at.area) {
                at.area = area;
                at.best = across;
            }
        });
    }
};

/**
 * Give the bad corners of these geometries a direction.
 *
 * Parts of a model can share their corners, so all its geometries are looked at together.
 *
 * @param {Object[]} geometries The geometries of one model, triangles only.
 * @returns {number} How many corners were bad.
 */
export const mendNormals = (geometries) => {
    const sharing = new Map();
    new Set(geometries).forEach((geometry) => {
        const normal = geometry.attributes.normal;
        if (normal) {
            sharing.set(normal, [...(sharing.get(normal) || []), geometry]);
        }
    });
    let mended = 0;
    sharing.forEach((parts, normal) => {
        const bad = badCorners(normal);
        if (!bad.length) {
            return;
        }
        const corners = new Map(bad.map((i) => [i, {sum: [0, 0, 0], best: [0, 1, 0], area: 0}]));
        parts.forEach((geometry) => addTriangles(geometry, corners));
        const {array, stride, offset} = layout(normal);
        const one = ONE[array.constructor.name] || 0;
        corners.forEach(({sum, best, area}, i) => {
            // The two sides of one sheet cancel each other out: then the largest triangle decides. None at all: up.
            const way = Math.hypot(...sum) > area / 1000 ? sum : best;
            const length = Math.hypot(...way);
            way.forEach((x, k) => {
                array[offset + i * stride + k] = one ? Math.round(x / length * one) : x / length;
            });
        });
        normal.needsUpdate = true;
        mended += bad.length;
    });
    return mended;
};

/**
 * Register the plugin on a GLTFLoader.
 *
 * @param {Object} loader A GLTFLoader.
 * @returns {Object} The loader.
 */
export const register = (loader) => loader.register(() => ({
    name: 'VRROOM_normals',
    afterRoot: (gltf) => {
        const geometries = [];
        (gltf.scenes || []).forEach((scene) => scene.traverse((o) => {
            if (o.isMesh) {
                geometries.push(o.geometry);
            }
        }));
        mendNormals(geometries);
        return null;
    },
}));
