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
 * A small glTF 2.0 binary (.glb) writer for the room composer (three.js r186 as bundled has no exporter). No
 * imports, so tests/js/composer_glb.test.mjs runs it in Node.
 *
 * - One buffer; per mesh, one bufferView each for POSITION, NORMAL, TEXCOORD_0 (when the mesh has uvs) and the
 *   indices, every one starting on a 4-byte boundary, accessors with min and max.
 * - One node per mesh, named as the mesh; one material per distinct material name (the first mesh that names
 *   it decides its colour): metallic 0, roughness 0.85, the colour turned from sRGB to linear. A material with
 *   an image {mime, bytes} gets it embedded, with a white base colour.
 * - Mesh UVs come with v upwards (composer_parts-lazy.js, the way three.js draws a canvas); glTF puts v = 0 at the
 *   top of an image, so TEXCOORD_0 is written as (u, 1 - v) and an upright picture stays upright.
 *
 * @module     mod_vrroom/composer_glb
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** glTF component types. */
const FLOAT = 5126;
const UNSIGNED_SHORT = 5123;
const UNSIGNED_INT = 5125;

/** GlTF bufferView targets. */
const ARRAY_BUFFER = 34962;
const ELEMENT_ARRAY_BUFFER = 34963;

/** GLB magic ('glTF'), and the JSON and BIN chunk types, as little-endian uint32. */
const MAGIC = 0x46546c67;
const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;

/** The roughness of every material. */
const ROUGHNESS = 0.85;

/**
 * The number of triangles in a list of meshes.
 *
 * @param {Array<{indices: ArrayLike<number>}>} meshes the meshes
 * @returns {number}
 */
export const triangleCount = (meshes) => (Array.isArray(meshes) ? meshes : [])
    .reduce((sum, mesh) => sum + Math.floor(((mesh && mesh.indices) ? mesh.indices.length : 0) / 3), 0);

/**
 * One sRGB channel (0-1) as linear.
 *
 * @param {number} c the sRGB value
 * @returns {number}
 */
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/**
 * A '#rrggbb' (or '#rgb') colour as linear [r, g, b], grey when it cannot be read.
 *
 * @param {string} colour the colour
 * @returns {number[]}
 */
export const linearColour = (colour) => {
    let hex = String(colour || '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{3}$/i.test(hex)) {
        hex = hex.split('').map((ch) => ch + ch).join('');
    }
    if (!/^[0-9a-f]{6}$/i.test(hex)) {
        hex = '808080';
    }
    return [0, 2, 4].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
};

/**
 * The next multiple of 4.
 *
 * @param {number} n a byte count
 * @returns {number}
 */
const pad4 = (n) => Math.ceil(n / 4) * 4;

/**
 * Bytes as a Uint8Array, whatever view or buffer they came in.
 *
 * @param {Uint8Array|ArrayBuffer|ArrayBufferView} bytes the bytes
 * @returns {Uint8Array}
 */
const asBytes = (bytes) => {
    if (bytes instanceof Uint8Array) {
        return bytes;
    }
    if (bytes instanceof ArrayBuffer) {
        return new Uint8Array(bytes);
    }
    if (ArrayBuffer.isView(bytes)) {
        return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }
    return new Uint8Array(0);
};

/**
 * The per-component minimum and maximum of a flat array of vectors.
 *
 * @param {ArrayLike<number>} values the values
 * @param {number} size components per vector
 * @returns {{min: number[], max: number[]}}
 */
const bounds = (values, size) => {
    const min = new Array(size).fill(Infinity);
    const max = new Array(size).fill(-Infinity);
    for (let i = 0; i < values.length; i += size) {
        for (let k = 0; k < size; k++) {
            const v = values[i + k];
            if (v < min[k]) {
                min[k] = v;
            }
            if (v > max[k]) {
                max[k] = v;
            }
        }
    }
    return {min, max};
};

/**
 * Writes meshes as one glTF 2.0 binary file.
 *
 * @param {Array<{name: string, material: {name: string, color: string, decal?: boolean, opacity?: number,
 *     image?: {mime: string, bytes: Uint8Array|ArrayBuffer}}, positions: Float32Array, normals?: Float32Array,
 *     uvs?: Float32Array, indices: Uint32Array|Uint16Array|number[]}>} meshes the meshes
 * @param {{generator?: string}} [options] what to name as the file's generator
 * @returns {Uint8Array} the .glb file
 */
export const writeGlb = (meshes, options = {}) => {
    const list = (Array.isArray(meshes) ? meshes : [])
        .filter((m) => m && m.positions && m.positions.length >= 3 && m.indices && m.indices.length >= 3);
    const json = {
        asset: {version: '2.0', generator: String((options && options.generator) || 'mod_vrroom composer')},
        scene: 0,
        scenes: [{}],
        buffers: [],
        bufferViews: [],
        accessors: [],
    };
    const pieces = [];
    let length = 0;
    /**
     * Reserves an aligned run of the binary chunk and records its bufferView.
     *
     * @param {number} bytelength how many bytes
     * @param {number|undefined} target the bufferView's target, if any
     * @returns {{view: number, data: DataView, offset: number}} the bufferView's index and where to write
     */
    const reserve = (bytelength, target) => {
        const offset = length;
        const data = new DataView(new ArrayBuffer(pad4(bytelength)));
        pieces.push({offset, data});
        length += data.byteLength;
        const view = {buffer: 0, byteOffset: offset, byteLength: bytelength};
        if (target !== undefined) {
            view.target = target;
        }
        json.bufferViews.push(view);
        return {view: json.bufferViews.length - 1, data, offset};
    };
    /**
     * Writes a float attribute and its accessor.
     *
     * @param {ArrayLike<number>} values the values, flat
     * @param {number} size components per vector (2 or 3)
     * @param {function(number, number): number} [map] changes a value given it and its component index
     * @returns {number} the accessor's index
     */
    const floats = (values, size, map) => {
        const count = Math.floor(values.length / size);
        const out = new Float32Array(count * size);
        for (let i = 0; i < count * size; i++) {
            out[i] = map ? map(values[i], i % size) : values[i];
        }
        const {view, data} = reserve(out.byteLength, ARRAY_BUFFER);
        out.forEach((v, i) => data.setFloat32(i * 4, v, true));
        const {min, max} = bounds(out, size);
        json.accessors.push({bufferView: view, componentType: FLOAT, count, type: size === 3 ? 'VEC3' : 'VEC2', min, max});
        return json.accessors.length - 1;
    };
    const materials = new Map();
    /**
     * The index of a material, adding it the first time its name is seen.
     *
     * @param {object} material {name, color, opacity?, image?}
     * @returns {number}
     */
    const materialIndex = (material) => {
        const m = material || {};
        const name = String(m.name || 'default');
        if (materials.has(name)) {
            return materials.get(name);
        }
        json.materials = json.materials || [];
        const opacity = Number.isFinite(m.opacity) ? Math.max(0, Math.min(1, m.opacity)) : 1;
        const pbr = {baseColorFactor: [...linearColour(m.color), opacity], metallicFactor: 0, roughnessFactor: ROUGHNESS};
        const bytes = m.image ? asBytes(m.image.bytes) : null;
        if (bytes && bytes.length) {
            const {view, data} = reserve(bytes.length);
            new Uint8Array(data.buffer).set(bytes);
            json.images = json.images || [];
            json.textures = json.textures || [];
            if (!json.samplers) {
                // Linear filtering, clamped at the edges: a sign's text does not bleed in from the far side.
                json.samplers = [{magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071}];
            }
            json.images.push({bufferView: view, mimeType: String(m.image.mime || 'image/png')});
            json.textures.push({sampler: 0, source: json.images.length - 1});
            pbr.baseColorFactor = [1, 1, 1, opacity];
            pbr.baseColorTexture = {index: json.textures.length - 1};
        }
        const out = {name, pbrMetallicRoughness: pbr};
        if (opacity < 1) {
            out.alphaMode = 'BLEND';
        }
        json.materials.push(out);
        materials.set(name, json.materials.length - 1);
        return json.materials.length - 1;
    };
    list.forEach((mesh) => {
        const vertices = Math.floor(mesh.positions.length / 3);
        const attributes = {POSITION: floats(mesh.positions, 3)};
        if (mesh.normals && mesh.normals.length === vertices * 3) {
            attributes.NORMAL = floats(mesh.normals, 3);
        }
        if (mesh.uvs && mesh.uvs.length === vertices * 2) {
            attributes.TEXCOORD_0 = floats(mesh.uvs, 2, (v, k) => (k === 1 ? 1 - v : v));
        }
        const count = mesh.indices.length - (mesh.indices.length % 3);
        let smallest = Infinity;
        let largest = 0;
        for (let i = 0; i < count; i++) {
            smallest = Math.min(smallest, mesh.indices[i]);
            largest = Math.max(largest, mesh.indices[i]);
        }
        // 65535 is the primitive restart value for UNSIGNED_SHORT, so it may not be used as an index.
        const short = largest < 65535;
        const {view, data} = reserve(count * (short ? 2 : 4), ELEMENT_ARRAY_BUFFER);
        for (let i = 0; i < count; i++) {
            if (short) {
                data.setUint16(i * 2, mesh.indices[i], true);
            } else {
                data.setUint32(i * 4, mesh.indices[i], true);
            }
        }
        json.accessors.push({bufferView: view, componentType: short ? UNSIGNED_SHORT : UNSIGNED_INT, count,
            type: 'SCALAR', min: [smallest], max: [largest]});
        const indices = json.accessors.length - 1;
        json.meshes = json.meshes || [];
        json.nodes = json.nodes || [];
        json.meshes.push({name: String(mesh.name || ''), primitives: [{attributes, indices,
            material: materialIndex(mesh.material), mode: 4}]});
        json.nodes.push({name: String(mesh.name || ''), mesh: json.meshes.length - 1});
    });
    if (json.nodes) {
        json.scenes[0].nodes = json.nodes.map((n, i) => i);
    }
    if (length > 0) {
        json.buffers.push({byteLength: length});
    } else {
        delete json.buffers;
        delete json.bufferViews;
        delete json.accessors;
    }
    const jsonbytes = new TextEncoder().encode(JSON.stringify(json));
    const jsonlength = pad4(jsonbytes.length);
    const total = 12 + 8 + jsonlength + (length > 0 ? 8 + length : 0);
    const out = new Uint8Array(total);
    const head = new DataView(out.buffer);
    head.setUint32(0, MAGIC, true);
    head.setUint32(4, 2, true);
    head.setUint32(8, total, true);
    head.setUint32(12, jsonlength, true);
    head.setUint32(16, CHUNK_JSON, true);
    out.set(jsonbytes, 20);
    out.fill(0x20, 20 + jsonbytes.length, 20 + jsonlength);
    if (length > 0) {
        const at = 20 + jsonlength;
        head.setUint32(at, length, true);
        head.setUint32(at + 4, CHUNK_BIN, true);
        for (const piece of pieces) {
            out.set(new Uint8Array(piece.data.buffer), at + 8 + piece.offset);
        }
    }
    return out;
};
