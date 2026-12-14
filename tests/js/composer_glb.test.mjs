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
 * Tests for the room composer's GLB writer: the file is read back (header, chunks, JSON, accessors and their
 * bounds), everything is 4-byte aligned, and a sign's picture is embedded.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildMeshes} from '../../amd/src/composer_parts-lazy.js';
import {writeGlb, triangleCount, linearColour} from '../../amd/src/composer_glb-lazy.js';

const catalogue = JSON.parse(readFileSync(new URL('../../environments/composer/catalogue.json', import.meta.url), 'utf8'));

const doc = {
    levels: [{y: 0}],
    parts: [
        {type: 'floor', level: 0, x: 0, z: 0, w: 4, d: 4, rot: 0},
        {type: 'wall', level: 0, x1: -2, z1: -2, x2: 2, z2: -2, openings: [{kind: 'window', at: 2}]},
        {type: 'sign', level: 0, x: 0, z: -1.9, rot: 0, w: 1, text: 'Hello'},
        {type: 'floor', level: 0, x: 4, z: 0, w: 4, d: 4, rot: 0},
    ],
};

// Seven bytes, so the image's bufferView needs padding; the PNG signature then three more.
const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a]);

/**
 * The composition's meshes, with a picture on the sign's face.
 *
 * @returns {object[]}
 */
const meshesWithPicture = () => buildMeshes(doc, catalogue).map((m) => (m.material.decal
    ? {...m, material: {...m.material, image: {mime: 'image/png', bytes: picture}}} : m));

/**
 * Reads a .glb back into its header fields, its JSON and its binary chunk.
 *
 * @param {Uint8Array} glb the file
 * @returns {{magic: number, version: number, length: number, jsonLength: number, jsonType: number, json: object,
 *     jsonBytes: Uint8Array, binLength: number, binType: number, bin: DataView, binStart: number}}
 */
const parse = (glb) => {
    const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
    const jsonLength = view.getUint32(12, true);
    const jsonBytes = glb.subarray(20, 20 + jsonLength);
    const out = {
        magic: view.getUint32(0, true),
        version: view.getUint32(4, true),
        length: view.getUint32(8, true),
        jsonLength,
        jsonType: view.getUint32(16, true),
        jsonBytes,
        json: JSON.parse(new TextDecoder().decode(jsonBytes)),
    };
    const at = 20 + jsonLength;
    out.binLength = view.getUint32(at, true);
    out.binType = view.getUint32(at + 4, true);
    out.binStart = at + 8;
    out.bin = new DataView(glb.buffer, glb.byteOffset + at + 8, out.binLength);
    return out;
};

/**
 * The values of a float accessor, flat.
 *
 * @param {object} file what parse() returned
 * @param {number} index the accessor's index
 * @returns {number[]}
 */
const readFloats = (file, index) => {
    const acc = file.json.accessors[index];
    const bv = file.json.bufferViews[acc.bufferView];
    const size = {VEC2: 2, VEC3: 3}[acc.type];
    const out = [];
    for (let i = 0; i < acc.count * size; i++) {
        out.push(file.bin.getFloat32(bv.byteOffset + (acc.byteOffset || 0) + i * 4, true));
    }
    return out;
};

/**
 * The per-component minimum and maximum of flat vectors, as JSON would give them back.
 *
 * @param {ArrayLike<number>} values the values
 * @param {number} size components per vector
 * @returns {{min: number[], max: number[]}}
 */
const extent = (values, size) => {
    const min = new Array(size).fill(Infinity);
    const max = new Array(size).fill(-Infinity);
    for (let i = 0; i < values.length; i++) {
        min[i % size] = Math.min(min[i % size], values[i]);
        max[i % size] = Math.max(max[i % size], values[i]);
    }
    // JSON has no negative zero: compare as the file reads back.
    return {min: min.map((v) => v + 0), max: max.map((v) => v + 0)};
};

test('the header, the chunks and their padding are as glTF 2.0 binary asks', () => {
    const glb = writeGlb(meshesWithPicture(), {generator: 'composer test'});
    assert.ok(glb instanceof Uint8Array);
    const file = parse(glb);
    assert.equal(file.magic, 0x46546c67);
    assert.equal(file.version, 2);
    assert.equal(file.length, glb.length);
    assert.equal(file.jsonType, 0x4e4f534a);
    assert.equal(file.jsonLength % 4, 0);
    assert.equal(file.binType, 0x004e4942);
    assert.equal(file.binLength % 4, 0);
    assert.equal(file.binStart % 4, 0);
    assert.equal(20 + file.jsonLength + 8 + file.binLength, glb.length);
    // The JSON is padded with spaces.
    const text = new TextDecoder().decode(file.jsonBytes);
    assert.match(text, /^\{.*\} *$/s);
    assert.equal(file.json.asset.version, '2.0');
    assert.equal(file.json.asset.generator, 'composer test');
    assert.equal(file.json.buffers.length, 1);
    assert.equal(file.json.buffers[0].byteLength, file.binLength);
    for (const bv of file.json.bufferViews) {
        assert.equal(bv.byteOffset % 4, 0, 'a bufferView starts on a 4-byte boundary');
        assert.ok(bv.byteOffset + bv.byteLength <= file.binLength);
    }
});

test('one node per mesh, named as the mesh, and one material per material name', () => {
    const meshes = meshesWithPicture();
    const file = parse(writeGlb(meshes));
    assert.deepEqual(file.json.nodes.map((n) => n.name), meshes.map((m) => m.name));
    assert.deepEqual(file.json.scenes[file.json.scene].nodes, meshes.map((m, i) => i));
    const names = [...new Set(meshes.map((m) => m.material.name))];
    assert.deepEqual(file.json.materials.map((m) => m.name), names);
    // Two floors share 'floor-default'.
    assert.equal(file.json.meshes[0].primitives[0].material, file.json.meshes[meshes.length - 1].primitives[0].material);
    for (const m of file.json.materials) {
        assert.equal(m.pbrMetallicRoughness.metallicFactor, 0);
        assert.equal(m.pbrMetallicRoughness.roughnessFactor, 0.85);
    }
    const floor = file.json.materials.find((m) => m.name === 'floor-default');
    const linear = linearColour(catalogue.parts.floor.colour);
    floor.pbrMetallicRoughness.baseColorFactor.slice(0, 3).forEach((v, i) => assert.ok(Math.abs(v - linear[i]) < 1e-9));
    // sRGB #b0 is 0.4342 linear; white stays 1, black 0.
    assert.ok(Math.abs(linearColour('#b0b0b0')[0] - 0.4342) < 1e-3);
    assert.deepEqual(linearColour('#ffffff'), [1, 1, 1]);
    assert.deepEqual(linearColour('#000000'), [0, 0, 0]);
});

test('accessors count the vertices and carry their min and max', () => {
    const meshes = meshesWithPicture();
    const file = parse(writeGlb(meshes));
    meshes.forEach((mesh, i) => {
        const prim = file.json.meshes[i].primitives[0];
        const vertices = mesh.positions.length / 3;
        const pos = file.json.accessors[prim.attributes.POSITION];
        assert.equal(pos.count, vertices);
        assert.equal(pos.type, 'VEC3');
        const expect = extent(mesh.positions, 3);
        assert.deepEqual(pos.min, expect.min);
        assert.deepEqual(pos.max, expect.max);
        assert.deepEqual(readFloats(file, prim.attributes.POSITION), Array.from(mesh.positions));
        const nor = file.json.accessors[prim.attributes.NORMAL];
        assert.equal(nor.count, vertices);
        assert.deepEqual(nor.min, extent(mesh.normals, 3).min);
        assert.deepEqual(nor.max, extent(mesh.normals, 3).max);
        const uv = file.json.accessors[prim.attributes.TEXCOORD_0];
        assert.equal(uv.count, vertices);
        assert.equal(uv.type, 'VEC2');
        // glTF's v runs down the image: the writer stores 1 - v.
        const written = readFloats(file, prim.attributes.TEXCOORD_0);
        written.forEach((v, k) => assert.ok(Math.abs(v - (k % 2 ? 1 - mesh.uvs[k] : mesh.uvs[k])) < 1e-6));
        assert.deepEqual(uv.min, extent(written, 2).min);
        assert.deepEqual(uv.max, extent(written, 2).max);
        const idx = file.json.accessors[prim.indices];
        assert.equal(idx.count, mesh.indices.length);
        assert.equal(idx.componentType, 5123, 'small meshes use UNSIGNED_SHORT indices');
        assert.equal(prim.mode, 4);
    });
    assert.equal(triangleCount(meshes), meshes.reduce((s, m) => s + m.indices.length / 3, 0));
});

test('a material with an image embeds it, with a white base colour', () => {
    const file = parse(writeGlb(meshesWithPicture()));
    assert.equal(file.json.images.length, 1);
    const image = file.json.images[0];
    assert.equal(image.mimeType, 'image/png');
    const bv = file.json.bufferViews[image.bufferView];
    assert.equal(bv.byteLength, picture.length);
    const bytes = [];
    for (let i = 0; i < bv.byteLength; i++) {
        bytes.push(file.bin.getUint8(bv.byteOffset + i));
    }
    assert.deepEqual(bytes, Array.from(picture));
    const face = file.json.materials.find((m) => m.name === 'decal-sign-2');
    assert.deepEqual(face.pbrMetallicRoughness.baseColorFactor, [1, 1, 1, 1]);
    const texture = file.json.textures[face.pbrMetallicRoughness.baseColorTexture.index];
    assert.equal(texture.source, 0);
    assert.ok(file.json.samplers[texture.sampler]);
    // The padding after the 7-byte image is zeros.
    const end = bv.byteOffset + bv.byteLength;
    for (let i = end; i < Math.ceil(end / 4) * 4; i++) {
        assert.equal(file.bin.getUint8(i), 0);
    }
});

test('a mesh with more than 65535 vertices gets UNSIGNED_INT indices', () => {
    const count = 70000;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        positions[i * 3] = i;
    }
    const indices = new Uint32Array([0, 1, count - 1]);
    const file = parse(writeGlb([{name: 'big', material: {name: 'm', color: '#ffffff'}, positions, indices}]));
    const acc = file.json.accessors[file.json.meshes[0].primitives[0].indices];
    assert.equal(acc.componentType, 5125);
    assert.deepEqual(acc.max, [count - 1]);
    assert.equal(file.json.meshes[0].primitives[0].attributes.NORMAL, undefined);
    assert.equal(triangleCount([{indices}]), 1);
});
