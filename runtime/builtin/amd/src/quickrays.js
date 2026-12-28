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
 * Rays at large shapes: only the triangles near the ray are tested.
 *
 * three.js tests a ray against every triangle of a mesh whose box it meets, however short the ray is. A room is drawn in a few
 * large pieces, and whoever walks in it stands inside their boxes: each step, and each look of the gaze, tested nearly the
 * whole room. Here a mesh gets a box round each run of RUN triangles, as they lie in its index; a ray then tests only the runs
 * whose box it meets within its reach. What it finds is what it found before: the same triangles, tested by three.js itself,
 * in the same order.
 *
 * It hooks in where three.js has done its own rough tests (Mesh._computeIntersections), so the material, both sides of a face,
 * a part that turns or is hidden, near and far stay three.js's business. A shape that changes gets new boxes once; one that
 * changes again is tested as before. Shapes that bend in the shader (skin, morphs) and copies in one piece are left alone, as
 * are meshes with several materials.
 *
 * No DOM, no three.js import: the meshes bring what is needed.
 *
 * @module     vrroomruntime_builtin/quickrays
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Triangles in a run: fewer mean more boxes to pass, more mean more triangles behind each. */
export const RUN = 128;

/** @var {number} Meshes with fewer triangles than this are tested as they are. */
export const LEAST = 3 * RUN;

/** @var {number} A box is this much larger than its triangles (part of the shape's size): a ray along a face still meets it. */
const SLACK = 1e-5;

/**
 * What tells whether a geometry is still the one its boxes were made for.
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @returns {Array} [position, its version, index, its version]
 */
const stateOf = (geometry) => {
    const {position} = geometry.attributes;
    return [position, position.isInterleavedBufferAttribute ? position.data.version : position.version, geometry.index,
        geometry.index ? geometry.index.version : 0];
};

/** @var {Map} What a whole number stands for where places are packed (glTF's normalized integers): one is this many of them. */
const PACKED = new Map([[Int8Array, 127], [Uint8Array, 255], [Int16Array, 32767], [Uint16Array, 65535]]);

/**
 * How a geometry's places lie in memory.
 *
 * @param {Object} position THREE.BufferAttribute, or an interleaved one
 * @returns {Object} {numbers, stride, offset, one (a number of 1 stands for 1 / one)}
 */
const layout = (position) => {
    const shared = position.isInterleavedBufferAttribute ? position.data : null;
    const numbers = (shared || position).array;
    return {numbers: numbers, stride: shared ? shared.stride : position.itemSize, offset: shared ? position.offset : 0,
        one: position.normalized ? PACKED.get(numbers.constructor) || 1 : 1};
};

/**
 * The boxes of a geometry's runs. Made while a room loads, on phones too: hence plain loops, one axis after the other.
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @returns {Float32Array} Six numbers a run: least x, y, z, greatest x, y, z
 */
export const boxesOf = (geometry) => {
    const {position} = geometry.attributes;
    const order = geometry.index ? geometry.index.array : null;
    const count = order ? order.length : position.count;
    const {numbers, stride, offset, one} = layout(position);
    const boxes = new Float32Array(Math.ceil(count / (RUN * 3)) * 6);
    let largest = 0;
    for (let k = 0; k < boxes.length; k++) {
        const axis = k % 6;
        if (axis > 2) {
            continue;
        }
        const from = Math.floor(k / 6) * RUN * 3;
        const to = Math.min(count, from + RUN * 3);
        let least = Infinity;
        let most = -Infinity;
        for (let i = from; i < to; i++) {
            const x = numbers[(order ? order[i] : i) * stride + offset + axis];
            if (x < least) {
                least = x;
            }
            if (x > most) {
                most = x;
            }
        }
        boxes[k] = least / one;
        boxes[k + 3] = most / one;
        largest = Math.max(largest, -least / one, most / one);
    }
    for (let k = 0; k < boxes.length; k++) {
        boxes[k] += k % 6 < 3 ? -largest * SLACK : largest * SLACK;
    }
    return boxes;
};

/** @var {WeakMap} The boxes made, by geometry: {state, boxes, changes}. */
const kept = new WeakMap();

/**
 * The boxes of a large geometry's runs, made once for whoever asks (quicken(), the near limit). One that changes again and again
 * has none.
 *
 * @param {Object} geometry THREE.BufferGeometry
 * @returns {Float32Array|null} boxesOf(), or null for a small or a changing shape
 */
export const runBoxes = (geometry) => {
    const {index, attributes} = geometry;
    if ((index ? index.count : attributes.position.count) < LEAST * 3) {
        return null;
    }
    const known = kept.get(geometry);
    const state = stateOf(geometry);
    if (known && state.every((x, i) => x === known.state[i])) {
        return known.boxes;
    }
    const changes = known ? known.changes + 1 : 0;
    const boxes = changes > 1 ? null : boxesOf(geometry);
    kept.set(geometry, {state: state, boxes: boxes, changes: changes});
    return boxes;
};

/**
 * How far along a ray it enters a box.
 *
 * @param {Object} o The ray's origin.
 * @param {Object} d Its direction.
 * @param {Float32Array} boxes
 * @param {number} k Where the box begins there.
 * @returns {number} 0 from inside, -1 when it misses the box
 */
const entry = (o, d, boxes, k) => {
    let from = 0;
    let to = Infinity;
    for (let axis = 0; axis < 3; axis++) {
        const start = axis === 0 ? o.x : axis === 1 ? o.y : o.z; // eslint-disable-line no-nested-ternary
        const along = axis === 0 ? d.x : axis === 1 ? d.y : d.z; // eslint-disable-line no-nested-ternary
        const least = boxes[k + axis];
        const most = boxes[k + axis + 3];
        if (Math.abs(along) < 1e-12) {
            if (start < least || start > most) {
                return -1;
            }
        } else {
            const a = (least - start) / along;
            const b = (most - start) / along;
            from = Math.max(from, Math.min(a, b));
            to = Math.min(to, Math.max(a, b));
            if (from > to) {
                return -1;
            }
        }
    }
    return from;
};

/**
 * How many metres of the room one unit of a mesh's own frame is, along a direction there.
 *
 * @param {number[]} m The mesh's matrixWorld elements.
 * @param {Object} d The direction (a unit long in the mesh's frame).
 * @returns {number}
 */
const stretch = (m, d) => Math.hypot(m[0] * d.x + m[4] * d.y + m[8] * d.z, m[1] * d.x + m[5] * d.y + m[9] * d.z,
    m[2] * d.x + m[6] * d.y + m[10] * d.z);

/**
 * Whether a mesh can have boxes.
 *
 * @param {Object} mesh
 * @returns {boolean}
 */
const isLarge = (mesh) => {
    if (!mesh.isMesh || mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.isBatchedMesh || !mesh.geometry
            || !mesh.geometry.attributes || !mesh.geometry.attributes.position
            || Object.keys(mesh.geometry.morphAttributes || {}).length
            || typeof mesh._computeIntersections !== 'function'
            // Somebody has made it untouchable, or has a test of their own; or it has its boxes.
            || Object.prototype.hasOwnProperty.call(mesh, 'raycast')
            || Object.prototype.hasOwnProperty.call(mesh, '_computeIntersections')) {
        return false;
    }
    const {index} = mesh.geometry;
    return (index ? index.count : mesh.geometry.attributes.position.count) >= LEAST * 3;
};

/**
 * Give the large meshes of an object their boxes.
 *
 * @param {Object} object THREE.Object3D: a room, a model
 * @returns {number} How many meshes got them
 */
export const quicken = (object) => {
    let made = 0;
    object.traverse((mesh) => {
        if (!isLarge(mesh)) {
            return;
        }
        const whole = mesh._computeIntersections;
        let geometry = mesh.geometry;
        let state = stateOf(geometry);
        let boxes = runBoxes(geometry);
        let changes = 0;
        mesh._computeIntersections = function(raycaster, found, ray) {
            const now = this.geometry;
            const here = stateOf(now);
            if (now !== geometry || here.some((x, i) => x !== state[i])) {
                changes++;
                geometry = now;
                state = here;
                boxes = changes > 1 ? null : boxesOf(now);
            }
            if (!boxes || Array.isArray(this.material)) {
                whole.call(this, raycaster, found, ray);
                return;
            }
            const range = now.drawRange;
            const {start, count} = range;
            const end = start + count;
            const reach = (raycaster.far + 1e-4) / (stretch(this.matrixWorld.elements, ray.direction) || 1);
            // Runs side by side go in one piece.
            let from = -1;
            const test = (to) => {
                range.start = Math.max(from, start);
                range.count = Math.min(to, end) - range.start;
                if (range.count > 0) {
                    whole.call(this, raycaster, found, ray);
                }
                from = -1;
            };
            try {
                for (let k = 0, at = 0; k < boxes.length; k += 6, at += RUN * 3) {
                    const way = entry(ray.origin, ray.direction, boxes, k);
                    const met = way >= 0 && way <= reach;
                    if (met && from < 0) {
                        from = at;
                    } else if (!met && from >= 0) {
                        test(at);
                    }
                }
                if (from >= 0) {
                    test(boxes.length / 6 * RUN * 3);
                }
            } finally {
                range.start = start;
                range.count = count;
            }
        };
        made++;
    });
    return made;
};
