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
 * The room composer's uploaded model, for the browser's preview (DESIGN-room-composer.md, "Module contracts, stage 3:
 * an uploaded model"): a .glb read into world-space triangles, its walk floor found from the triangles themselves, the
 * walk floor as a mesh, and the named places checked against it. The server works out the same result itself in
 * \mod_vrroom\local\composer\composer_model; the two must agree exactly on the shared fixtures in
 * tests/fixtures/composer/model-*.json. Change one, change both.
 *
 * Every grid cell is addressed by integer indices (i along x, k along z), c = k * cols + i, and its centre is
 * origin + (index + 0.5) * cell, where the cell size is gridFor()'s (the first of CELLS at which the model's content,
 * contentBounds(), fits in MAX_CELLS; past that, a window round the start). A cell holds up to LAYERS surfaces,
 * highest first; surface l of cell c is entry c * LAYERS + l of the result's heights, free and reached.
 *
 * Comparisons follow composer_walk: an interval "meets" another only when they overlap by more than EPS (the headroom
 * and the body band are both open at their ends), so a 0.3 m step joins and a span that just touches h + 0.3 does
 * not block.
 *
 * This module imports only composer_walk's constants, so the node tests run it directly.
 *
 * @module     mod_vrroom/composer_model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {CELL, CLEAR, BAND, HEAD} from 'mod_vrroom/composer_walk-lazy';

/** The steepest walkable face (degrees from +y). */
export const SLOPE = 35;
/** The most two neighbouring surfaces may differ in height and still join (m). */
export const STEP = 0.35;
/** Candidate heights in one cell closer than this are one surface (m). */
export const SAME = 0.05;
/** The most surfaces kept per cell (the lowest are dropped first). */
export const LAYERS = 4;
/** The most cells (cols x rows) a walk grid may have. */
export const MAX_CELLS = 400000;
/** The cell sizes tried in turn (m): the first at which the content's plan bounds fit in MAX_CELLS is used. */
export const CELLS = [0.05, 0.1, 0.15, 0.2];
/** The margin round the content that the grid covers too, so the floor outside a door is walkable (m). */
export const MARGIN = 5;
/** Content reaches no higher than this above the floor's height (m): above it is scenery (a sky dome). */
export const TALL = 10;
/** The smallest cell of the coarse plan grid that groups the content (m). */
export const GROUP_CELL = 4;
/** The most coarse cells along a side: a larger model gets larger coarse cells. */
const GROUP_SIDE = 256;
/** The height bins (m) of the floor's height when there is no start: the bin with the most floor. */
const HEIGHT_BIN = 0.5;

/** The cosine of SLOPE, as the contract gives it, so the server compares with the same number. */
const MIN_NY = 0.8191520442889918;
/** Tolerance for comparisons (m), and for barycentric coordinates. */
const EPS = 1e-9;
/** How far past a triangle's plan projection a cell centre still takes its span, in cells: half a cell, grown. */
const GROW = 0.71;
/** A face whose unit normal has |ny| above this spans its plane at the cell's corners; else its whole y range. */
const FLAT = 0.1;
/** Two neighbours' heights within this are one run of the walk mesh (m). */
const RUN = 1e-6;
/** The fewest surfaces of a group of unreached floor that is reported. */
const MIN_GROUP = 20;
/** The most unreached groups reported, and the most groups of content left out. */
const MAX_GROUPS = 5;

/** The glTF component types. */
const BYTE = 5120;
const UNSIGNED_BYTE = 5121;
const SHORT = 5122;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_INT = 5125;
const FLOAT = 5126;
/** Bytes per component, by component type. */
const COMPONENT_SIZE = {[BYTE]: 1, [UNSIGNED_BYTE]: 1, [SHORT]: 2, [UNSIGNED_SHORT]: 2, [UNSIGNED_INT]: 4, [FLOAT]: 4};
/** Components per element, by accessor type. */
const TYPE_SIZE = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16};
/** The GLB magic ("glTF"), and the JSON and BIN chunk types, little-endian. */
const GLB_MAGIC = 0x46546C67;
const CHUNK_JSON = 0x4E4F534A;
const CHUNK_BIN = 0x004E4942;

/**
 * A finite number, or a fallback.
 *
 * @param {*} value
 * @param {number} fallback
 * @returns {number}
 */
const num = (value, fallback) => {
    if (typeof value === 'number') {
        return Number.isFinite(value) ? value : fallback;
    }
    if (typeof value === 'string' && value.trim() !== '') {
        const n = Number(value);
        return Number.isFinite(n) ? n : fallback;
    }
    return fallback;
};

/**
 * Round to two decimals, the same way as the server (half away from zero).
 *
 * @param {number} v
 * @returns {number}
 */
const round2 = (v) => (v < 0 ? -1 : 1) * Math.floor(Math.abs(v) * 100 + 0.5) / 100;

/**
 * The grid cell index of a coordinate (as composer_walk's cellOf()).
 *
 * @param {number} v The coordinate.
 * @param {number} origin The grid's origin on that axis.
 * @param {number} [cell] The cell size (m).
 * @returns {number}
 */
const cellOf = (v, origin, cell = CELL) => Math.floor((v - origin) / cell + EPS);

/**
 * The product of two column-major 4 x 4 matrices, a * b, each entry summed in the order k = 0..3.
 *
 * @param {number[]} a
 * @param {number[]} b
 * @returns {number[]}
 */
const multiply = (a, b) => {
    const out = new Array(16);
    for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 4; row++) {
            let sum = 0;
            for (let k = 0; k < 4; k++) {
                sum += a[k * 4 + row] * b[col * 4 + k];
            }
            out[col * 4 + row] = sum;
        }
    }
    return out;
};

/**
 * A node's local transform as a column-major matrix: its 'matrix', or its translation, rotation (a quaternion
 * [x, y, z, w]) and scale composed T * R * S.
 *
 * @param {Object} node A glTF node.
 * @returns {number[]}
 */
const localMatrix = (node) => {
    if (Array.isArray(node.matrix) && node.matrix.length === 16) {
        return node.matrix.map((v) => num(v, 0));
    }
    const t = Array.isArray(node.translation) ? node.translation : [];
    const r = Array.isArray(node.rotation) ? node.rotation : [];
    const s = Array.isArray(node.scale) ? node.scale : [];
    const [tx, ty, tz] = [num(t[0], 0), num(t[1], 0), num(t[2], 0)];
    const [x, y, z, w] = [num(r[0], 0), num(r[1], 0), num(r[2], 0), num(r[3], 1)];
    const [sx, sy, sz] = [num(s[0], 1), num(s[1], 1), num(s[2], 1)];
    const x2 = x + x;
    const y2 = y + y;
    const z2 = z + z;
    const xx = x * x2;
    const xy = x * y2;
    const xz = x * z2;
    const yy = y * y2;
    const yz = y * z2;
    const zz = z * z2;
    const wx = w * x2;
    const wy = w * y2;
    const wz = w * z2;
    return [
        (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
        (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
        (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
        tx, ty, tz, 1,
    ];
};

/**
 * The JSON and the binary chunk of a GLB, or null when it is not one.
 *
 * @param {Uint8Array|ArrayBuffer} bytes
 * @returns {{json: Object, bin: Uint8Array|null}|null}
 */
const parseGlb = (bytes) => {
    let u8 = null;
    if (bytes instanceof Uint8Array) {
        u8 = bytes;
    } else if (bytes instanceof ArrayBuffer) {
        u8 = new Uint8Array(bytes);
    } else if (ArrayBuffer.isView(bytes)) {
        u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    if (!u8 || u8.byteLength < 20) {
        return null;
    }
    const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (view.getUint32(0, true) !== GLB_MAGIC || view.getUint32(4, true) !== 2) {
        return null;
    }
    const total = Math.min(view.getUint32(8, true), u8.byteLength);
    const jsonlength = view.getUint32(12, true);
    if (view.getUint32(16, true) !== CHUNK_JSON || 20 + jsonlength > total) {
        return null;
    }
    let json = null;
    try {
        json = JSON.parse(new TextDecoder('utf-8').decode(u8.subarray(20, 20 + jsonlength)));
    } catch (e) {
        return null;
    }
    if (!json || typeof json !== 'object' || Array.isArray(json)) {
        return null;
    }
    let bin = null;
    const at = 20 + jsonlength;
    if (at + 8 <= total && view.getUint32(at + 4, true) === CHUNK_BIN) {
        const binlength = view.getUint32(at, true);
        if (at + 8 + binlength <= total) {
            bin = u8.subarray(at + 8, at + 8 + binlength);
        }
    }
    return {json, bin};
};

/**
 * An accessor's values as numbers (count * components), normalized values mapped as glTF says, or null when it cannot
 * be read (sparse, no bufferView, an external buffer, out of range, or a component type not in the allowed list).
 *
 * @param {Object} json The glTF JSON.
 * @param {Uint8Array|null} bin The binary chunk.
 * @param {number} index The accessor's index.
 * @param {string} type The accessor type wanted ('VEC3', 'SCALAR').
 * @param {number[]} allowed The component types allowed.
 * @returns {Float64Array|null}
 */
const readAccessor = (json, bin, index, type, allowed) => { // eslint-disable-line complexity
    const accessors = Array.isArray(json.accessors) ? json.accessors : [];
    const acc = accessors[index];
    if (!acc || typeof acc !== 'object' || acc.sparse !== undefined || acc.type !== type
            || !allowed.includes(acc.componentType) || !Number.isInteger(acc.bufferView)) {
        return null;
    }
    const views = Array.isArray(json.bufferViews) ? json.bufferViews : [];
    const bv = views[acc.bufferView];
    const buffers = Array.isArray(json.buffers) ? json.buffers : [];
    if (!bv || typeof bv !== 'object' || !bin || num(bv.buffer, 0) !== 0 || !buffers[0] || buffers[0].uri !== undefined) {
        return null;
    }
    const count = num(acc.count, -1);
    if (!Number.isInteger(count) || count < 0) {
        return null;
    }
    const ncomp = TYPE_SIZE[type];
    const size = COMPONENT_SIZE[acc.componentType];
    const viewstart = num(bv.byteOffset, 0);
    const viewlength = num(bv.byteLength, -1);
    const stride = num(bv.byteStride, 0) || ncomp * size;
    const start = viewstart + num(acc.byteOffset, 0);
    if (viewlength < 0 || viewstart + viewlength > bin.byteLength
            || (count > 0 && start + stride * (count - 1) + ncomp * size > viewstart + viewlength)) {
        return null;
    }
    const data = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
    const norm = acc.normalized === true;
    const out = new Float64Array(count * ncomp);
    for (let e = 0; e < count; e++) {
        for (let j = 0; j < ncomp; j++) {
            const at = start + e * stride + j * size;
            let v = 0;
            switch (acc.componentType) {
                case FLOAT:
                    v = data.getFloat32(at, true);
                    break;
                case BYTE:
                    v = data.getInt8(at);
                    v = norm ? Math.max(v / 127, -1) : v;
                    break;
                case UNSIGNED_BYTE:
                    v = data.getUint8(at);
                    v = norm ? v / 255 : v;
                    break;
                case SHORT:
                    v = data.getInt16(at, true);
                    v = norm ? Math.max(v / 32767, -1) : v;
                    break;
                case UNSIGNED_SHORT:
                    v = data.getUint16(at, true);
                    v = norm ? v / 65535 : v;
                    break;
                default:
                    v = data.getUint32(at, true);
            }
            out[e * ncomp + j] = v;
        }
    }
    return out;
};

/**
 * The root nodes of a glTF's default scene ('scene', else 0). A file with no scenes at all walks the nodes that are no
 * node's child.
 *
 * @param {Object} json The glTF JSON.
 * @returns {number[]}
 */
const rootNodes = (json) => {
    const nodes = Array.isArray(json.nodes) ? json.nodes : [];
    if (Array.isArray(json.scenes)) {
        const scene = json.scenes[Number.isInteger(json.scene) ? json.scene : 0];
        return scene && Array.isArray(scene.nodes) ? scene.nodes.filter((n) => Number.isInteger(n)) : [];
    }
    const children = new Set();
    nodes.forEach((node) => {
        if (node && Array.isArray(node.children)) {
            node.children.forEach((c) => children.add(c));
        }
    });
    return nodes.map((node, index) => index).filter((index) => !children.has(index));
};

/**
 * Read a .glb into world-space triangles: the default scene walked from its root nodes (world = parent * local), every
 * primitive of mode 4 (triangles) with its POSITION (FLOAT, or a BYTE/UNSIGNED_BYTE/SHORT/UNSIGNED_SHORT accessor,
 * normalized or not) and its indices (UNSIGNED_BYTE/SHORT/INT, or none). Other modes are skipped; a primitive that
 * cannot be read (a sparse accessor, a missing bufferView) is skipped with the problem 'unreadable', reported once. A
 * file that is not a GLB at all is 'unreadable' too. The browser reader is for the preview; the server trusts a file
 * only after editor_manager::is_glb().
 *
 * @param {Uint8Array|ArrayBuffer} bytes The file.
 * @returns {{triangles: {positions: Float64Array, decal: Uint8Array}, bounds: {min: number[], max: number[]},
 *     problems: Array<{code: string}>}} positions are x, y, z per vertex, 3 vertices per triangle; decal is 1 per
 *     triangle whose material's name starts "decal-"; bounds are [0, 0, 0] both when there is no triangle
 */
export const readGlb = (bytes) => {
    const positions = [];
    const decal = [];
    const problems = [];
    /**
     * Notes an unreadable primitive or file, once.
     */
    const unreadable = () => {
        if (!problems.length) {
            problems.push({code: 'unreadable'});
        }
    };
    const glb = parseGlb(bytes);
    if (!glb) {
        unreadable();
    } else {
        const {json, bin} = glb;
        const nodes = Array.isArray(json.nodes) ? json.nodes : [];
        const meshes = Array.isArray(json.meshes) ? json.meshes : [];
        const materials = Array.isArray(json.materials) ? json.materials : [];
        const visited = new Set();
        const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        const stack = rootNodes(json).slice().reverse().map((index) => ({index, parent: identity}));
        while (stack.length) {
            const {index, parent} = stack.pop();
            const node = nodes[index];
            if (!node || typeof node !== 'object' || visited.has(index)) {
                continue;
            }
            visited.add(index);
            const m = multiply(parent, localMatrix(node));
            const mesh = Number.isInteger(node.mesh) ? meshes[node.mesh] : null;
            const primitives = mesh && Array.isArray(mesh.primitives) ? mesh.primitives : [];
            primitives.forEach((prim) => {
                if (!prim || typeof prim !== 'object' || num(prim.mode, 4) !== 4) {
                    return;
                }
                const attributes = prim.attributes && typeof prim.attributes === 'object' ? prim.attributes : {};
                if (!Number.isInteger(attributes.POSITION)) {
                    unreadable();
                    return;
                }
                const pos = readAccessor(json, bin, attributes.POSITION, 'VEC3',
                    [FLOAT, BYTE, UNSIGNED_BYTE, SHORT, UNSIGNED_SHORT]);
                if (!pos) {
                    unreadable();
                    return;
                }
                const vertices = pos.length / 3;
                let indices = null;
                if (prim.indices !== undefined) {
                    indices = Number.isInteger(prim.indices)
                        ? readAccessor(json, bin, prim.indices, 'SCALAR', [UNSIGNED_BYTE, UNSIGNED_SHORT, UNSIGNED_INT])
                        : null;
                    if (!indices || indices.some((v) => v >= vertices)) {
                        unreadable();
                        return;
                    }
                }
                const material = Number.isInteger(prim.material) ? materials[prim.material] : null;
                const isdecal = material && typeof material.name === 'string' && material.name.startsWith('decal-') ? 1 : 0;
                const n = indices ? indices.length : vertices;
                const triangles = Math.floor(n / 3);
                for (let t = 0; t < triangles; t++) {
                    for (let v = 0; v < 3; v++) {
                        const at = (indices ? indices[t * 3 + v] : t * 3 + v) * 3;
                        const x = pos[at];
                        const y = pos[at + 1];
                        const z = pos[at + 2];
                        positions.push(m[0] * x + m[4] * y + m[8] * z + m[12],
                            m[1] * x + m[5] * y + m[9] * z + m[13],
                            m[2] * x + m[6] * y + m[10] * z + m[14]);
                    }
                    decal.push(isdecal);
                }
            });
            const children = Array.isArray(node.children) ? node.children : [];
            for (let c = children.length - 1; c >= 0; c--) {
                if (Number.isInteger(children[c])) {
                    stack.push({index: children[c], parent: m});
                }
            }
        }
    }
    const min = [0, 0, 0];
    const max = [0, 0, 0];
    if (positions.length) {
        for (let a = 0; a < 3; a++) {
            min[a] = Infinity;
            max[a] = -Infinity;
        }
        for (let p = 0; p < positions.length; p += 3) {
            for (let a = 0; a < 3; a++) {
                min[a] = Math.min(min[a], positions[p + a]);
                max[a] = Math.max(max[a], positions[p + a]);
            }
        }
    }
    return {triangles: {positions: Float64Array.from(positions), decal: Uint8Array.from(decal)}, bounds: {min, max},
        problems};
};

/**
 * The squared plan distance from a point to a segment.
 *
 * @param {number} px
 * @param {number} pz
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @returns {number}
 */
const segment2 = (px, pz, ax, az, bx, bz) => {
    const dx = bx - ax;
    const dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = 0;
    if (len2 > 0) {
        t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
    }
    const ex = ax + dx * t - px;
    const ez = az + dz * t - pz;
    return ex * ex + ez * ez;
};

/**
 * The plan barycentric coordinates of a point in a triangle, or null when its plan projection has no area.
 *
 * @param {number[]} tri [ax, az, bx, bz, cx, cz]
 * @param {number} px
 * @param {number} pz
 * @returns {number[]|null} [l1, l2, l3]
 */
const barycentric = (tri, px, pz) => {
    const [ax, az, bx, bz, cx, cz] = tri;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) {
        return null;
    }
    const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / d;
    const l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / d;
    return [l1, l2, 1 - l1 - l2];
};

/**
 * Whether barycentric coordinates are inside the triangle (edges included, within EPS).
 *
 * @param {number[]|null} b
 * @returns {boolean}
 */
const inside = (b) => b !== null && b[0] >= -EPS && b[1] >= -EPS && b[2] >= -EPS;

/**
 * Lists of numbers grouped by cell, packed: the entries of cell c are offsets[c] .. offsets[c + 1] - 1.
 *
 * @param {number} n The number of cells.
 * @param {number[]} cells The cell of each entry.
 * @param {Array<number[]>} columns Each column of values, one per entry.
 * @returns {{offsets: Int32Array, columns: Float64Array[]}}
 */
const pack = (n, cells, columns) => {
    const offsets = new Int32Array(n + 1);
    cells.forEach((c) => {
        offsets[c + 1]++;
    });
    for (let c = 0; c < n; c++) {
        offsets[c + 1] += offsets[c];
    }
    const fill = offsets.slice(0, n);
    const out = columns.map(() => new Float64Array(cells.length));
    cells.forEach((c, e) => {
        const at = fill[c]++;
        columns.forEach((col, j) => {
            out[j][at] = col[e];
        });
    });
    return {offsets, columns: out};
};

/**
 * The grid of a model's walk floor (as composer_model::grid_for()): the first cell size of CELLS at which the model's
 * plan bounds fit in MAX_CELLS, origin floor(min / cell) * cell, cols x rows. A model larger still gets a window of at
 * most MAX_CELLS at the last cell size, centred on the start (on the bounds' middle when there is none) and shifted to
 * stay within the bounds: an axis that fits whole is kept whole and the other gets MAX_CELLS / that many cells; when
 * neither fits, both get floor(sqrt(MAX_CELLS)) cells. The window's origin is the full grid's origin plus a whole
 * number of cells, so its cells are the full grid's.
 *
 * @param {Object} bounds The model's bounds {min: [x, y, z], max: [x, y, z]} (or plan vectors [x, z]).
 * @param {number[]|null} start The start [x, y, z], or null.
 * @returns {{cell: number, origin: number[], cols: number, rows: number, cut: boolean}}
 */
export const gridFor = (bounds, start) => {
    const min = bounds && Array.isArray(bounds.min) ? bounds.min : [];
    const max = bounds && Array.isArray(bounds.max) ? bounds.max : [];
    const zi = min.length >= 3 && max.length >= 3 ? 2 : 1;
    const plan = [num(min[0], NaN), num(min[zi], NaN), num(max[0], NaN), num(max[zi], NaN)];
    if (!plan.every((v) => Number.isFinite(v))) {
        return {cell: CELLS[0], origin: [0, 0], cols: 0, rows: 0, cut: false};
    }
    const [lox, loz, hix, hiz] = plan;
    let cell = CELLS[0];
    let x0 = 0;
    let z0 = 0;
    let cols = 0;
    let rows = 0;
    for (cell of CELLS) {
        x0 = Math.floor(lox / cell) * cell;
        z0 = Math.floor(loz / cell) * cell;
        cols = Math.max(0, Math.ceil((hix - x0) / cell - EPS));
        rows = Math.max(0, Math.ceil((hiz - z0) / cell - EPS));
        if (cols * rows <= MAX_CELLS) {
            return {cell, origin: [x0, z0], cols, rows, cut: false};
        }
    }
    const side = Math.floor(Math.sqrt(MAX_CELLS));
    let wc = side;
    let wr = side;
    if (cols <= side) {
        wc = cols;
        wr = Math.min(rows, Math.trunc(MAX_CELLS / cols));
    } else if (rows <= side) {
        wr = rows;
        wc = Math.min(cols, Math.trunc(MAX_CELLS / rows));
    }
    let cx = (lox + hix) / 2;
    let cz = (loz + hiz) / 2;
    if (Array.isArray(start) && start.length >= 3) {
        const sx = num(start[0], NaN);
        const sz = num(start[2], NaN);
        if (Number.isFinite(sx) && Number.isFinite(sz)) {
            cx = sx;
            cz = sz;
        }
    }
    const a = Math.max(0, Math.min(cols - wc, cellOf(cx, x0, cell) - Math.trunc(wc / 2)));
    const b = Math.max(0, Math.min(rows - wr, cellOf(cz, z0, cell) - Math.trunc(wr / 2)));
    return {cell, origin: [x0 + a * cell, z0 + b * cell], cols: wc, rows: wr, cut: true};
};

/**
 * The start [x, y, z] as three finite numbers, or null.
 *
 * @param {number[]|null} start
 * @returns {number[]|null}
 */
const startOf = (start) => {
    if (Array.isArray(start) && start.length >= 3) {
        const s = [num(start[0], NaN), num(start[1], NaN), num(start[2], NaN)];
        if (s.every((v) => Number.isFinite(v))) {
            return s;
        }
    }
    return null;
};

/**
 * A face of the triangles as [its unit normal's y, ax, ay, az, bx, by, bz, cx, cy, cz], or null for a decal or a face
 * with no area (as modelWalk() skips them).
 *
 * @param {Float64Array|number[]} pos The positions (x, y, z per vertex, 3 vertices per face).
 * @param {Uint8Array|number[]} decal 1 per decal face.
 * @param {number} t The face.
 * @returns {number[]|null}
 */
const face = (pos, decal, t) => {
    if (Number(decal[t]) === 1) {
        return null;
    }
    const b = t * 9;
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [pos[b], pos[b + 1], pos[b + 2], pos[b + 3], pos[b + 4], pos[b + 5],
        pos[b + 6], pos[b + 7], pos[b + 8]];
    const ux = bx - ax;
    const uy = by - ay;
    const uz = bz - az;
    const vx = cx - ax;
    const vy = cy - ay;
    const vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (!(len > 0)) {
        return null;
    }
    return [ny / len, ax, ay, az, bx, by, bz, cx, cy, cz];
};

/**
 * The x extent of a face's plan projection between two z values (the face is convex, so its extreme x there are on its
 * edges), or null when it does not reach between them.
 *
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @param {number} cx
 * @param {number} cz
 * @param {number} zlo
 * @param {number} zhi
 * @returns {number[]|null} [xmin, xmax]
 */
const rowSpan = (ax, az, bx, bz, cx, cz, zlo, zhi) => {
    let lo = Infinity;
    let hi = -Infinity;
    [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]].forEach(([px, pz, qx, qz]) => {
        const dz = qz - pz;
        if (dz === 0) {
            if (pz >= zlo && pz <= zhi) {
                lo = Math.min(lo, px, qx);
                hi = Math.max(hi, px, qx);
            }
            return;
        }
        const t0 = (zlo - pz) / dz;
        const t1 = (zhi - pz) / dz;
        const ta = Math.max(0, Math.min(t0, t1));
        const tb = Math.min(1, Math.max(t0, t1));
        if (ta <= tb) {
            const xa = px + (qx - px) * ta;
            const xb = px + (qx - px) * tb;
            lo = Math.min(lo, xa, xb);
            hi = Math.max(hi, xa, xb);
        }
    });
    return lo <= hi ? [lo, hi] : null;
};

/**
 * The plan bounds [x0, z0, x1, z1] of the grid that covers a plan box: the box grown by MARGIN on every side, kept
 * within the model's plan bounds.
 *
 * @param {number[]} box [x0, z0, x1, z1]
 * @param {number[]} model The model's plan bounds [x0, z0, x1, z1].
 * @returns {number[]}
 */
const grown = (box, model) => [Math.max(model[0], box[0] - MARGIN), Math.max(model[1], box[1] - MARGIN),
    Math.min(model[2], box[2] + MARGIN), Math.min(model[3], box[3] + MARGIN)];

/**
 * The cell size of the grid over a plan box grown by MARGIN (within the model), or null when it fits no cell size.
 *
 * @param {number[]} box [x0, z0, x1, z1]
 * @param {number[]} model The model's plan bounds [x0, z0, x1, z1].
 * @returns {number|null}
 */
const cellFor = (box, model) => {
    const g = grown(box, model);
    const grid = gridFor({min: [g[0], g[1]], max: [g[2], g[3]]}, null);
    return grid.cut ? null : grid.cell;
};

/**
 * The plan bounds the walk grid covers: the content's, not the scenery's (DESIGN-room-composer.md, "Stage 3 follow-ups",
 * 1). The server's composer_model::content_bounds() is the same function; see it for the rule in words.
 *
 * @param {Object} triangles readGlb()'s triangles {positions, decal} (or readGlb()'s whole result).
 * @param {number[]|null} start The start's position [x, y, z], or null.
 * @returns {{min: number[], max: number[], problems: Array<{code: string, centre: number[], size: number[]}>}} min and
 *     max are plan vectors [x, z]; [0, 0] both when there is no triangle or a plan coordinate is not finite
 */
export const contentBounds = (triangles, start) => { // eslint-disable-line complexity
    let tri = triangles && typeof triangles === 'object' ? triangles : {};
    if (tri.triangles && typeof tri.triangles === 'object') {
        tri = tri.triangles;
    }
    const pos = tri.positions && typeof tri.positions.length === 'number' ? tri.positions : [];
    const decal = tri.decal && typeof tri.decal.length === 'number' ? tri.decal : [];
    const count = Math.floor(pos.length / 9);
    const none = {min: [0, 0], max: [0, 0], problems: []};
    // The model's plan bounds, decals included, and its lowest point.
    let model = [Infinity, Infinity, -Infinity, -Infinity];
    let lowy = Infinity;
    for (let p = 0; p < count * 9; p += 3) {
        const x = pos[p];
        const z = pos[p + 2];
        if (!Number.isFinite(x) || !Number.isFinite(z)) {
            return none;
        }
        model = [Math.min(model[0], x), Math.min(model[1], z), Math.max(model[2], x), Math.max(model[3], z)];
        if (Number.isFinite(pos[p + 1])) {
            lowy = Math.min(lowy, pos[p + 1]);
        }
    }
    if (!count) {
        return none;
    }
    const whole = {min: [model[0], model[1]], max: [model[2], model[3]], problems: []};
    const begin = startOf(start);

    // The floor's height.
    let floory = 0;
    if (begin) {
        floory = begin[1];
    } else {
        const bins = new Map();
        for (let t = 0; t < count; t++) {
            const f = face(pos, decal, t);
            if (f === null || f[0] < MIN_NY) {
                continue;
            }
            const [, ax, ay, az, bx, by, bz, cx, cy, cz] = f;
            const area = Math.abs((bz - cz) * (ax - cx) + (cx - bx) * (az - cz)) / 2;
            const bin = Math.floor((ay + by + cy) / 3 / HEIGHT_BIN);
            bins.set(bin, (bins.get(bin) ?? 0) + area);
        }
        let best = null;
        bins.forEach((area, bin) => {
            if (best === null || area > bins.get(best) || (area === bins.get(best) && bin < best)) {
                best = bin;
            }
        });
        if (best !== null) {
            floory = (best + 0.5) * HEIGHT_BIN;
        } else {
            floory = Number.isFinite(lowy) ? lowy : 0;
        }
    }
    const bodylow = floory + BAND[0];
    const bodyhigh = floory + TALL;

    // The content faces and their plan bounds.
    const content = [];
    let cbox = [Infinity, Infinity, -Infinity, -Infinity];
    for (let t = 0; t < count; t++) {
        const f = face(pos, decal, t);
        if (f === null || f[0] >= MIN_NY) {
            continue;
        }
        const [, ax, ay, az, bx, by, bz, cx, cy, cz] = f;
        if (Math.max(ay, by, cy) <= bodylow || Math.min(ay, by, cy) >= bodyhigh) {
            continue;
        }
        content.push(t);
        cbox = [Math.min(cbox[0], ax, bx, cx), Math.min(cbox[1], az, bz, cz), Math.max(cbox[2], ax, bx, cx),
            Math.max(cbox[3], az, bz, cz)];
    }
    if (!content.length) {
        return whole;
    }

    // The coarse grid: each face marks its cells; the first cell it marks holds its count and its bounds.
    const coarse = Math.max(GROUP_CELL, Math.max(cbox[2] - cbox[0], cbox[3] - cbox[1]) / GROUP_SIDE);
    const gcols = Math.floor((cbox[2] - cbox[0]) / coarse) + 1;
    const grows = Math.floor((cbox[3] - cbox[1]) / coarse) + 1;
    const gn = gcols * grows;
    const marked = new Uint8Array(gn);
    const faces = new Int32Array(gn);
    const boxes = new Map();
    const grow2 = (coarse * GROW) * (coarse * GROW);
    content.forEach((t) => {
        const [, ax, , az, bx, , bz, cx, , cz] = face(pos, decal, t);
        const tminx = Math.min(ax, bx, cx);
        const tmaxx = Math.max(ax, bx, cx);
        const tminz = Math.min(az, bz, cz);
        const tmaxz = Math.max(az, bz, cz);
        const ia = Math.max(0, Math.floor((tminx - cbox[0]) / coarse) - 1);
        const ib = Math.min(gcols - 1, Math.floor((tmaxx - cbox[0]) / coarse) + 1);
        const ka = Math.max(0, Math.floor((tminz - cbox[1]) / coarse) - 1);
        const kb = Math.min(grows - 1, Math.floor((tmaxz - cbox[1]) / coarse) + 1);
        const plan = [ax, az, bx, bz, cx, cz];
        let first = -1;
        for (let k = ka; k <= kb; k++) {
            const pz = cbox[1] + (k + 0.5) * coarse;
            for (let i = ia; i <= ib; i++) {
                const px = cbox[0] + (i + 0.5) * coarse;
                if (!inside(barycentric(plan, px, pz)) && Math.min(segment2(px, pz, ax, az, bx, bz),
                        segment2(px, pz, bx, bz, cx, cz), segment2(px, pz, cx, cz, ax, az)) > grow2) {
                    continue;
                }
                const g = k * gcols + i;
                marked[g] = 1;
                if (first < 0) {
                    first = g;
                }
            }
        }
        if (first < 0) {
            return;
        }
        faces[first]++;
        const box = boxes.get(first) ?? [Infinity, Infinity, -Infinity, -Infinity];
        boxes.set(first, [Math.min(box[0], tminx), Math.min(box[1], tminz), Math.max(box[2], tmaxx),
            Math.max(box[3], tmaxz)]);
    });

    // The groups: marked cells joined 8 ways, numbered in cell order.
    const label = new Int32Array(gn).fill(-1);
    const groups = [];
    for (let g = 0; g < gn; g++) {
        if (!marked[g] || label[g] >= 0) {
            continue;
        }
        const group = {id: groups.length, faces: 0, box: [Infinity, Infinity, -Infinity, -Infinity], near: Infinity};
        label[g] = group.id;
        const stack = [g];
        while (stack.length) {
            const c = stack.pop();
            group.faces += faces[c];
            const b = boxes.get(c);
            if (b) {
                group.box = [Math.min(group.box[0], b[0]), Math.min(group.box[1], b[1]), Math.max(group.box[2], b[2]),
                    Math.max(group.box[3], b[3])];
            }
            const ci = c % gcols;
            const ck = Math.floor(c / gcols);
            // The eight neighbours and the cell itself, row by row (dk, then di, each from -1 to 1).
            for (let d = 0; d < 9; d++) {
                const mi = ci + (d % 3) - 1;
                const mk = ck + Math.floor(d / 3) - 1;
                if (mi < 0 || mi >= gcols || mk < 0 || mk >= grows) {
                    continue;
                }
                const m = mk * gcols + mi;
                if (marked[m] && label[m] < 0) {
                    label[m] = group.id;
                    stack.push(m);
                }
            }
        }
        groups.push(group);
    }

    /**
     * Each group's squared plan distance from a point to its nearest marked cell centre.
     *
     * @param {number} x
     * @param {number} z
     */
    const nearest = (x, z) => {
        for (let g = 0; g < gn; g++) {
            if (label[g] < 0) {
                continue;
            }
            const dx = cbox[0] + (g % gcols + 0.5) * coarse - x;
            const dz = cbox[1] + (Math.floor(g / gcols) + 0.5) * coarse - z;
            groups[label[g]].near = Math.min(groups[label[g]].near, dx * dx + dz * dz);
        }
    };
    let main = 0;
    if (begin) {
        nearest(begin[0], begin[2]);
        for (let j = 1; j < groups.length; j++) {
            const p = groups[j];
            const q = groups[main];
            if (p.near < q.near || (p.near === q.near && p.faces > q.faces)) {
                main = j;
            }
        }
    } else {
        for (let j = 1; j < groups.length; j++) {
            if (groups[j].faces > groups[main].faces) {
                main = j;
            }
        }
        const mb = groups[main].box;
        nearest((mb[0] + mb[2]) / 2, (mb[1] + mb[3]) / 2);
    }

    // The grid covers the start's group and the start, then each other group that keeps its cell size.
    let box = groups[main].box;
    if (begin) {
        box = [Math.min(box[0], begin[0]), Math.min(box[1], begin[2]), Math.max(box[2], begin[0]),
            Math.max(box[3], begin[2])];
    }
    const cell = cellFor(box, model);
    const included = new Set([main]);
    if (cell !== null) {
        groups.slice().sort((p, q) => (p.near - q.near) || (p.id - q.id)).forEach((group) => {
            if (included.has(group.id)) {
                return;
            }
            const b = group.box;
            const union = [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])];
            if (cellFor(union, model) === cell) {
                box = union;
                included.add(group.id);
            }
        });
    }

    // The groups left out, except those round the start's group.
    const mb = groups[main].box;
    const left = groups.filter((group) => {
        const b = group.box;
        return !included.has(group.id) && !(b[0] <= mb[0] && b[1] <= mb[1] && b[2] >= mb[2] && b[3] >= mb[3]);
    }).map((group) => ({...group, area: (group.box[2] - group.box[0]) * (group.box[3] - group.box[1])}));
    left.sort((p, q) => (q.area - p.area) || (q.faces - p.faces) || (p.id - q.id));
    const problems = left.slice(0, MAX_GROUPS).map((group) => {
        const b = group.box;
        return {code: 'outsidecontent', centre: [round2((b[0] + b[2]) / 2), round2((b[1] + b[3]) / 2)],
            size: [round2(b[2] - b[0]), round2(b[3] - b[1])]};
    });
    const g = grown(box, model);
    return {min: [g[0], g[1]], max: [g[2], g[3]], problems};
};

/**
 * Work out a model's walk floor from its triangles (DESIGN-room-composer.md, "The walk floor"):
 * - candidates: every cell centre inside the plan projection of a non-decal face within SLOPE of +y gives the face's
 *   height there;
 * - spans: every non-decal face adds [ylo, yhi] to each cell it touches (grown by half a cell): its plane at the cell's
 *   corners clamped to its own y range, or its whole y range when it is nearly vertical;
 * - surfaces: per cell, the candidates high to low, merged within SAME, at most LAYERS;
 * - free: no span of the cell meets (h + SAME, h + HEAD), and no span of a cell within CLEAR meets
 *   (h + BAND[0], h + BAND[1]);
 * - reach: a flood fill from the start's surface over free 4-neighbours within STEP.
 * The grid covers contentBounds(): the content round the start, and each group of content left out is reported.
 *
 * @param {Object} triangles readGlb()'s triangles {positions, decal} (readGlb()'s whole result is taken too, and its
 *     problems are carried over).
 * @param {number[]|null} start The start's position [x, y, z].
 * @returns {Object} {cell, origin: [x0, z0], cols, rows, layers: LAYERS, heights: Float32Array (NaN = none), free:
 *     Uint8Array, reached: Uint8Array (each cols * rows * LAYERS, entry c * LAYERS + l), freeCount, reachedCount,
 *     problems: [{code: 'startblocked'} | {code: 'unreached', cells, centre: [x, z], y (mean height)} | {code: 'outsidewindow'} |
 *     {code: 'outsidecontent', centre: [x, z], size: [w, d]} | {code: 'unreadable'}]}
 */
export const modelWalk = (triangles, start) => { // eslint-disable-line complexity
    let tri = triangles && typeof triangles === 'object' ? triangles : {};
    const carried = [];
    if (tri.triangles && typeof tri.triangles === 'object') {
        (Array.isArray(tri.problems) ? tri.problems : []).forEach((p) => {
            if (p && p.code === 'unreadable' && !carried.length) {
                carried.push({code: 'unreadable'});
            }
        });
        tri = tri.triangles;
    }
    const pos = tri.positions && typeof tri.positions.length === 'number' ? tri.positions : [];
    const decal = tri.decal && typeof tri.decal.length === 'number' ? tri.decal : [];
    const count = Math.floor(pos.length / 9);
    const result = {cell: CELL, origin: [0, 0], cols: 0, rows: 0, layers: LAYERS, heights: new Float32Array(0),
        free: new Uint8Array(0), reached: new Uint8Array(0), freeCount: 0, reachedCount: 0, problems: []};
    const begin = startOf(start);
    // The plan bounds of the whole model.
    const lo = [Infinity, Infinity];
    const hi = [-Infinity, -Infinity];
    for (let p = 0; p < count * 9; p += 3) {
        lo[0] = Math.min(lo[0], pos[p]);
        hi[0] = Math.max(hi[0], pos[p]);
        lo[1] = Math.min(lo[1], pos[p + 2]);
        hi[1] = Math.max(hi[1], pos[p + 2]);
    }
    if (!count || !lo.every((v) => Number.isFinite(v)) || !hi.every((v) => Number.isFinite(v))) {
        result.problems.push({code: 'startblocked'}, ...carried);
        return result;
    }
    // The grid covers the content, not the scenery (contentBounds()).
    const content = contentBounds({positions: pos, decal}, begin);
    const grid = gridFor(content, begin);
    const cell = grid.cell;
    const [x0, z0] = grid.origin;
    const cols = grid.cols;
    const rows = grid.rows;
    const n = cols * rows;
    const wx1 = x0 + cols * cell;
    const wz1 = z0 + rows * cell;
    const grow2 = (cell * GROW) * (cell * GROW);
    result.cell = cell;
    result.origin = [x0, z0];
    result.cols = cols;
    result.rows = rows;
    const candcells = [];
    const candh = [];
    const spancells = [];
    const spanlo = [];
    const spanhi = [];
    let outside = false;
    for (let t = 0; t < count; t++) {
        if (Number(decal[t]) === 1) {
            continue;
        }
        const b = t * 9;
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = [pos[b], pos[b + 1], pos[b + 2], pos[b + 3], pos[b + 4], pos[b + 5],
            pos[b + 6], pos[b + 7], pos[b + 8]];
        const ux = bx - ax;
        const uy = by - ay;
        const uz = bz - az;
        const vx = cx - ax;
        const vy = cy - ay;
        const vz = cz - az;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        if (!(len > 0)) {
            continue;
        }
        const unity = ny / len;
        const tminx = Math.min(ax, bx, cx);
        const tmaxx = Math.max(ax, bx, cx);
        const tminz = Math.min(az, bz, cz);
        const tmaxz = Math.max(az, bz, cz);
        const ymin = Math.min(ay, by, cy);
        const ymax = Math.max(ay, by, cy);
        const plan = [ax, az, bx, bz, cx, cz];
        const walkable = unity >= MIN_NY;
        if (walkable && grid.cut && (tminx < x0 - EPS || tmaxx > wx1 + EPS || tminz < z0 - EPS
                || tmaxz > wz1 + EPS)) {
            outside = true;
        }
        const ia = Math.max(0, Math.floor((tminx - x0) / cell) - 1);
        const ib = Math.min(cols - 1, Math.ceil((tmaxx - x0) / cell) + 1);
        const ka = Math.max(0, Math.floor((tminz - z0) / cell) - 1);
        const kb = Math.min(rows - 1, Math.ceil((tmaxz - z0) / cell) + 1);
        const reachx = cell * GROW + cell;
        for (let k = ka; k <= kb; k++) {
            const sz0 = z0 + k * cell;
            const sz1 = z0 + (k + 1) * cell;
            if (sz1 < tminz - EPS || sz0 > tmaxz + EPS) {
                continue;
            }
            const pz = z0 + (k + 0.5) * cell;
            // Only the cells whose centres may be within GROW cells of the face along this row (a cell to spare).
            const across = rowSpan(ax, az, bx, bz, cx, cz, pz - reachx, pz + reachx);
            if (across === null) {
                continue;
            }
            const i0 = Math.max(ia, Math.floor((across[0] - reachx - x0) / cell) - 1);
            const i1 = Math.min(ib, Math.ceil((across[1] + reachx - x0) / cell) + 1);
            for (let i = i0; i <= i1; i++) {
                const sx0 = x0 + i * cell;
                const sx1 = x0 + (i + 1) * cell;
                if (sx1 < tminx - EPS || sx0 > tmaxx + EPS) {
                    continue;
                }
                const px = x0 + (i + 0.5) * cell;
                const bary = barycentric(plan, px, pz);
                const isin = inside(bary);
                const c = k * cols + i;
                if (walkable && isin) {
                    candcells.push(c);
                    candh.push(bary[0] * ay + bary[1] * by + bary[2] * cy);
                }
                const d2 = isin ? 0 : Math.min(segment2(px, pz, ax, az, bx, bz), segment2(px, pz, bx, bz, cx, cz),
                    segment2(px, pz, cx, cz, ax, az));
                if (d2 > grow2) {
                    continue;
                }
                let slo = ymin;
                let shi = ymax;
                if (Math.abs(unity) > FLAT) {
                    const ys = [[sx0, sz0], [sx1, sz0], [sx1, sz1], [sx0, sz1]]
                        .map(([qx, qz]) => ay - (nx * (qx - ax) + nz * (qz - az)) / ny);
                    slo = Math.min(ymax, Math.max(ymin, Math.min(...ys)));
                    shi = Math.min(ymax, Math.max(ymin, Math.max(...ys)));
                }
                spancells.push(c);
                spanlo.push(slo);
                spanhi.push(shi);
            }
        }
    }
    const spans = pack(n, spancells, [spanlo, spanhi]);
    const cands = pack(n, candcells, [candh]);
    const [slos, shis] = spans.columns;
    const [hs] = cands.columns;
    const heights = new Float64Array(n * LAYERS).fill(NaN);
    for (let c = 0; c < n; c++) {
        const list = Array.from(hs.subarray(cands.offsets[c], cands.offsets[c + 1])).sort((p, q) => q - p);
        let l = 0;
        let top = NaN;
        for (const h of list) {
            if (l >= LAYERS) {
                break;
            }
            if (l === 0 || top - h >= SAME) {
                heights[c * LAYERS + l] = h;
                top = h;
                l++;
            }
        }
    }
    /**
     * Whether any span of a cell meets the open interval (a, b), by more than EPS.
     *
     * @param {number} c The cell.
     * @param {number} a
     * @param {number} b
     * @returns {boolean}
     */
    const meets = (c, a, b) => {
        for (let e = spans.offsets[c]; e < spans.offsets[c + 1]; e++) {
            if (shis[e] > a + EPS && slos[e] < b - EPS) {
                return true;
            }
        }
        return false;
    };
    // The cells within CLEAR of a cell (centre to centre), in cells, as composer_model::walk() counts them.
    const ratio = CLEAR / cell;
    const reach = Math.floor(ratio + EPS);
    const around = [];
    for (let dk = -reach; dk <= reach; dk++) {
        for (let di = -reach; di <= reach; di++) {
            if (di * di + dk * dk <= ratio * ratio + 1e-6) {
                around.push([di, dk]);
            }
        }
    }
    const free = new Uint8Array(n * LAYERS);
    let freecount = 0;
    for (let k = 0; k < rows; k++) {
        for (let i = 0; i < cols; i++) {
            const c = k * cols + i;
            for (let l = 0; l < LAYERS; l++) {
                const h = heights[c * LAYERS + l];
                if (Number.isNaN(h) || meets(c, h + SAME, h + HEAD)) {
                    continue;
                }
                const blocked = around.some(([di, dk]) => {
                    const mi = i + di;
                    const mk = k + dk;
                    return mi >= 0 && mi < cols && mk >= 0 && mk < rows && meets(mk * cols + mi, h + BAND[0], h + BAND[1]);
                });
                if (!blocked) {
                    free[c * LAYERS + l] = 1;
                    freecount++;
                }
            }
        }
    }
    result.heights = Float32Array.from(heights);
    result.free = free;
    result.freeCount = freecount;
    const seen = new Uint8Array(n * LAYERS);
    /**
     * Flood-fill the free surfaces from one, joining 4-neighbours within STEP, marking them with a value.
     *
     * @param {number} from The first surface (c * LAYERS + l).
     * @param {number} mark The value to mark them with.
     * @returns {{count: number, sx: number, sy: number, sz: number}} The surfaces marked, the sums of their cells' centres
     *     and of their heights.
     */
    const fill = (from, mark) => {
        const stack = [from];
        seen[from] = mark;
        let filled = 0;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        while (stack.length) {
            const node = stack.pop();
            const c = Math.floor(node / LAYERS);
            const h = heights[node];
            const i = c % cols;
            const k = (c - i) / cols;
            filled++;
            sx += x0 + (i + 0.5) * cell;
            sy += h;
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
            next.forEach((m) => {
                for (let l = 0; l < LAYERS; l++) {
                    const other = m * LAYERS + l;
                    if (free[other] === 1 && seen[other] === 0 && Math.abs(heights[other] - h) <= STEP + EPS) {
                        seen[other] = mark;
                        stack.push(other);
                    }
                }
            });
        }
        return {count: filled, sx, sy, sz};
    };
    let startnode = -1;
    if (begin && n > 0) {
        const i = cellOf(begin[0], x0, cell);
        const k = cellOf(begin[2], z0, cell);
        if (i >= 0 && i < cols && k >= 0 && k < rows) {
            const c = k * cols + i;
            let gap = Infinity;
            for (let l = 0; l < LAYERS; l++) {
                const g = Math.abs(heights[c * LAYERS + l] - begin[1]);
                if (free[c * LAYERS + l] === 1 && g <= STEP + EPS && g < gap) {
                    gap = g;
                    startnode = c * LAYERS + l;
                }
            }
        }
    }
    const reached = new Uint8Array(n * LAYERS);
    result.reached = reached;
    if (startnode < 0) {
        result.problems.push({code: 'startblocked'});
    } else {
        result.reachedCount = fill(startnode, 1).count;
        for (let s = 0; s < n * LAYERS; s++) {
            if (seen[s] === 1) {
                reached[s] = 1;
            }
        }
        const groups = [];
        for (let s = 0; s < n * LAYERS; s++) {
            if (free[s] === 1 && seen[s] === 0) {
                const group = fill(s, 2);
                if (group.count >= MIN_GROUP) {
                    groups.push(group);
                }
            }
        }
        groups.sort((p, q) => q.count - p.count);
        groups.slice(0, MAX_GROUPS).forEach((g) => {
            result.problems.push({code: 'unreached', cells: g.count, centre: [round2(g.sx / g.count), round2(g.sz / g.count)],
                y: round2(g.sy / g.count)});
        });
    }
    if (outside) {
        result.problems.push({code: 'outsidewindow'});
    }
    result.problems.push(...content.problems, ...carried);
    return result;
};

/**
 * A surface's height from a result (a JS result's Float32Array with NaN, or the server's array with null).
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} s The surface's index (c * LAYERS + l).
 * @returns {number} NaN when there is none
 */
const heightOf = (result, s) => {
    const h = result.heights ? result.heights[s] : undefined;
    return typeof h === 'number' ? h : NaN;
};

/**
 * Whether a surface is reached (a Uint8Array, or the server's string of 0 and 1).
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} s The surface's index.
 * @returns {boolean}
 */
const reachedAt = (result, s) => {
    const r = result.reached;
    if (typeof r === 'string') {
        return r.charAt(s) === '1';
    }
    return Boolean(r) && Number(r[s]) === 1;
};

/**
 * The layers per cell of a result.
 *
 * @param {Object} result modelWalk()'s result.
 * @returns {number}
 */
const layersOf = (result) => (Number.isInteger(result.layers) && result.layers > 0 ? result.layers : LAYERS);

/**
 * Where a row's run of reached surfaces ends: from column j on, while the next cell has an unused reached surface
 * within RUN of the previous one's height (each one taken is marked used).
 *
 * @param {Object} result modelWalk()'s result.
 * @param {Uint8Array} used The surfaces already drawn.
 * @param {number} cols The grid's columns.
 * @param {number} layers Surfaces per cell.
 * @param {number} k The row.
 * @param {number} j The first column after the run's first cell.
 * @param {number} h The run's first height.
 * @returns {number} The first column not in the run.
 */
const runEnd = (result, used, cols, layers, k, j, h) => {
    let prev = h;
    let more = true;
    while (more && j < cols) {
        more = false;
        for (let m = 0; m < layers; m++) {
            const t = (k * cols + j) * layers + m;
            if (!used[t] && reachedAt(result, t) && Math.abs(heightOf(result, t) - prev) <= RUN) {
                used[t] = 1;
                prev = heightOf(result, t);
                more = true;
                j++;
                break;
            }
        }
    }
    return j;
};

/**
 * The walk floor as a mesh: one quad per reached surface at its height (two triangles, counter-clockwise seen from
 * above, so their normals point up), merged into runs along a row (+x) while the next cell has a reached surface
 * within 1e-6 of the previous one's height. Rows in order of k, runs in order of their first cell, then of its layer.
 *
 * @param {Object} result modelWalk()'s result.
 * @returns {{positions: Float32Array, normals: Float32Array, indices: Uint32Array}}
 */
export const modelWalkMesh = (result) => {
    const positions = [];
    const indices = [];
    const cols = Math.max(0, Math.trunc(num(result && result.cols, 0)));
    const rows = Math.max(0, Math.trunc(num(result && result.rows, 0)));
    const layers = result && cols && rows ? layersOf(result) : 0;
    const [x0, z0] = layers ? result.origin : [0, 0];
    const cell = layers ? num(result.cell, CELL) : CELL;
    const used = new Uint8Array(cols * rows * layers);
    for (let s = 0; s < used.length; s++) {
        if (used[s] || !reachedAt(result, s)) {
            continue;
        }
        used[s] = 1;
        const c = Math.floor(s / layers);
        const k = Math.floor(c / cols);
        const i = c - k * cols;
        const h = heightOf(result, s);
        const j = runEnd(result, used, cols, layers, k, i + 1, h);
        const xa = x0 + i * cell;
        const xb = x0 + j * cell;
        const za = z0 + k * cell;
        const zb = z0 + (k + 1) * cell;
        const base = positions.length / 3;
        positions.push(xa, h, za, xb, h, za, xb, h, zb, xa, h, zb);
        indices.push(base, base + 3, base + 2, base, base + 2, base + 1);
    }
    const normals = new Float32Array(positions.length);
    for (let v = 1; v < normals.length; v += 3) {
        normals[v] = 1;
    }
    return {positions: new Float32Array(positions), normals, indices: new Uint32Array(indices)};
};

/**
 * The reached surface of the cell under a plan point nearest a height: used to snap a clicked place onto the floor.
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} x
 * @param {number} z
 * @param {number} [yhint] The height wanted; when it is not a number, the highest reached surface.
 * @returns {number|null} null when the cell has no reached surface or is off the grid
 */
export const heightAt = (result, x, z, yhint) => {
    if (!result || !Number.isFinite(x) || !Number.isFinite(z) || !Array.isArray(result.origin)) {
        return null;
    }
    const cell = num(result.cell, CELL);
    const i = cellOf(x, num(result.origin[0], 0), cell);
    const k = cellOf(z, num(result.origin[1], 0), cell);
    if (i < 0 || i >= result.cols || k < 0 || k >= result.rows) {
        return null;
    }
    const layers = layersOf(result);
    const c = k * result.cols + i;
    let best = null;
    let gap = Infinity;
    for (let l = 0; l < layers; l++) {
        const s = c * layers + l;
        if (!reachedAt(result, s)) {
            continue;
        }
        const h = heightOf(result, s);
        if (!Number.isFinite(yhint)) {
            return h;
        }
        const g = Math.abs(h - yhint);
        if (g < gap) {
            gap = g;
            best = h;
        }
    }
    return best;
};

/**
 * Whether a point is on reached floor: its cell has a reached surface within STEP of its y.
 *
 * @param {Object} result modelWalk()'s result.
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @returns {boolean}
 */
const onReached = (result, x, y, z) => {
    if (!Number.isFinite(y)) {
        return false;
    }
    const h = heightAt(result, x, z, y);
    return h !== null && Math.abs(h - y) <= STEP + EPS;
};

/**
 * The named places that are not on reached floor: the start, spots and the PA by their position (not screens, which
 * hang above the floor, as in composer_walk), each seat by its approach point (its position when it has none) and
 * each zone by its centre at the height of its min corner.
 *
 * @param {Object} result modelWalk()'s result.
 * @param {Array} places The composition's places.
 * @returns {Array<{code: string, name: string}>}
 */
export const modelPlaceProblems = (result, places) => {
    const out = [];
    (Array.isArray(places) ? places : []).forEach((place) => {
        if (!place || typeof place !== 'object') {
            return;
        }
        let point = null;
        if (['start', 'spot', 'pa'].includes(place.kind)) {
            point = place.position;
        } else if (place.kind === 'seat') {
            point = Array.isArray(place.approach) ? place.approach : place.position;
        } else if (place.kind === 'zone') {
            if (Array.isArray(place.min) && Array.isArray(place.max) && place.min.length >= 3 && place.max.length >= 3) {
                point = [(num(place.min[0], NaN) + num(place.max[0], NaN)) / 2, num(place.min[1], NaN),
                    (num(place.min[2], NaN) + num(place.max[2], NaN)) / 2];
            }
        } else {
            return;
        }
        const ok = Array.isArray(point) && point.length >= 3
            && onReached(result, num(point[0], NaN), num(point[1], NaN), num(point[2], NaN));
        if (!ok) {
            out.push({code: 'placeunreached', name: String(place.name ?? '')});
        }
    });
    return out;
};
