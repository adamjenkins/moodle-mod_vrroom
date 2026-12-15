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
import {writeGlb, triangleCount, linearColour, mergeGlb, parseGlb, propMatrix} from '../../amd/src/composer_glb-lazy.js';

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

// Stage 4: props merged into a room's .glb.

/**
 * A box-ish prop as meshes: a seat with a picture on it and a plain back, so the prop has two meshes, two
 * materials and one image.
 *
 * @param {number} scale how big it is (so two props differ)
 * @returns {object[]}
 */
const propMeshes = (scale) => [
    {name: 'seat', material: {name: 'fabric', color: '#aa3300', image: {mime: 'image/png', bytes: picture}},
        positions: new Float32Array([0, 0, 0, scale, 0, 0, 0, 0, scale]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1]), indices: new Uint32Array([0, 1, 2])},
    {name: 'back', material: {name: 'wood', color: '#663300'},
        positions: new Float32Array([0, 0, 0, scale, 0, 0, 0, scale, 0, scale, scale, 0]),
        normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3])},
];

/**
 * Asserts every index in a merged file points at something there, and every bufferView lies in the one buffer.
 *
 * @param {object} file what parse() returned
 */
const assertIndicesValid = (file) => {
    const json = file.json;
    assert.equal(json.buffers.length, 1, 'one buffer');
    assert.equal(json.buffers[0].byteLength, file.binLength, 'the buffer is the BIN chunk');
    json.bufferViews.forEach((bv, i) => {
        assert.equal(bv.buffer, 0, `bufferView ${i}'s buffer`);
        assert.equal(bv.byteOffset % 4, 0, `bufferView ${i} is aligned`);
        assert.ok(bv.byteOffset + bv.byteLength <= file.binLength, `bufferView ${i} lies in the buffer`);
    });
    json.accessors.forEach((a, i) => assert.ok(a.bufferView < json.bufferViews.length, `accessor ${i}'s bufferView`));
    json.meshes.forEach((mesh, m) => mesh.primitives.forEach((p) => {
        Object.values(p.attributes).forEach((a) => assert.ok(a < json.accessors.length, `mesh ${m}'s attribute`));
        assert.ok(p.indices < json.accessors.length, `mesh ${m}'s indices`);
        assert.ok(p.material < json.materials.length, `mesh ${m}'s material`);
    }));
    (json.textures || []).forEach((t, i) => {
        assert.ok(t.source < json.images.length, `texture ${i}'s image`);
        assert.ok(t.sampler < json.samplers.length, `texture ${i}'s sampler`);
    });
    (json.images || []).forEach((image, i) => assert.ok(image.bufferView < json.bufferViews.length, `image ${i}`));
    json.materials.forEach((m, i) => {
        const tex = m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorTexture;
        if (tex) {
            assert.ok(tex.index < json.textures.length, `material ${i}'s texture`);
        }
    });
    json.nodes.forEach((n, i) => {
        if (n.mesh !== undefined) {
            assert.ok(n.mesh < json.meshes.length, `node ${i}'s mesh`);
        }
        (n.children || []).forEach((c) => assert.ok(c < json.nodes.length && c !== i, `node ${i}'s child`));
    });
    json.scenes[json.scene].nodes.forEach((n) => assert.ok(n < json.nodes.length, 'a scene root'));
};

test('two placements of one prop share its meshes, materials and picture, each its own node with its matrix', () => {
    const room = writeGlb(buildMeshes(doc, catalogue));
    const base = parse(room).json;
    const prop = writeGlb(propMeshes(0.5));
    const m1 = propMatrix(1, 0, 2, 0);
    const m2 = propMatrix(-1, 3, 0.5, 90);
    const file = parse(mergeGlb(room, [{key: 'rooms/chair', bytes: prop, matrix: m1, name: 'p4-prop'},
        {key: 'rooms/chair', bytes: prop, matrix: m2, name: 'p5-prop'}]));
    const json = file.json;
    assertIndicesValid(file);
    assert.equal(json.meshes.length, base.meshes.length + 2, 'the prop\'s two meshes, once');
    assert.equal(json.materials.length, base.materials.length + 2, 'the prop\'s two materials, once');
    assert.equal(json.images.length, (base.images || []).length + 1, 'the prop\'s picture, once');
    const instances = json.nodes.filter((n) => n.name === 'p4-prop' || n.name === 'p5-prop');
    assert.equal(instances.length, 2);
    assert.deepEqual(instances[0].matrix, m1);
    assert.deepEqual(instances[1].matrix, m2);
    const meshesOf = (node) => node.children.map((c) => json.nodes[c].mesh);
    assert.deepEqual(meshesOf(instances[0]), [base.meshes.length, base.meshes.length + 1]);
    assert.deepEqual(meshesOf(instances[1]), meshesOf(instances[0]), 'both placements draw the same meshes');
    assert.notDeepEqual(instances[0].children, instances[1].children, 'each placement has its own child nodes');
    const roots = json.scenes[json.scene].nodes;
    assert.deepEqual(roots.slice(0, base.scenes[0].nodes.length), base.scenes[0].nodes, 'the room\'s nodes stay first');
    instances.forEach((n) => assert.ok(roots.includes(json.nodes.indexOf(n)), 'a placement is a scene root'));
});

test('a merged prop keeps its picture and its vertices, and a second prop\'s indices are moved past the first\'s', () => {
    const room = writeGlb(buildMeshes(doc, catalogue));
    const small = writeGlb(propMeshes(0.5));
    const large = writeGlb(propMeshes(2));
    const file = parse(mergeGlb(room, [{key: 'a', bytes: small, matrix: propMatrix(0, 0, 0, 0)},
        {key: 'b', bytes: large, matrix: propMatrix(1, 0, 0, 180)}]));
    const json = file.json;
    assertIndicesValid(file);
    // The room's own meshes then a's two then b's two.
    const count = json.meshes.length;
    const seatOfB = json.meshes[count - 2];
    const seatOfA = json.meshes[count - 4];
    assert.deepEqual(readFloats(file, seatOfA.primitives[0].attributes.POSITION), [0, 0, 0, 0.5, 0, 0, 0, 0, 0.5]);
    assert.deepEqual(readFloats(file, seatOfB.primitives[0].attributes.POSITION), [0, 0, 0, 2, 0, 0, 0, 0, 2]);
    assert.ok(seatOfB.primitives[0].attributes.POSITION > seatOfA.primitives[0].attributes.POSITION);
    // B's seat material has its own texture, whose image's bytes are the picture.
    const material = json.materials[seatOfB.primitives[0].material];
    const texture = json.textures[material.pbrMetallicRoughness.baseColorTexture.index];
    const image = json.images[texture.source];
    const bv = json.bufferViews[image.bufferView];
    const bytes = new Uint8Array(file.bin.buffer, file.bin.byteOffset + bv.byteOffset, bv.byteLength);
    assert.deepEqual([...bytes], [...picture]);
    assert.equal(image.mimeType, 'image/png');
    assert.notEqual(material.pbrMetallicRoughness.baseColorTexture.index, json.materials[seatOfA.primitives[0].material]
        .pbrMetallicRoughness.baseColorTexture.index, 'each prop keeps its own texture');
});

test('a merged file reads back as glTF 2.0 binary, and a prop that cannot be read is left out', () => {
    const room = writeGlb(buildMeshes(doc, catalogue));
    const merged = mergeGlb(room, [{key: 'bad', bytes: new Uint8Array([1, 2, 3, 4]), matrix: propMatrix(0, 0, 0, 0)}]);
    const again = parseGlb(merged);
    assert.equal(again.json.asset.version, '2.0');
    assert.equal(again.json.meshes.length, parse(room).json.meshes.length);
    assert.equal(merged.length % 4, 0);
    assert.equal(new DataView(merged.buffer).getUint32(8, true), merged.length);
});

test('a prop\'s matrix turns its front (+z) to forward(rot) = (sin rot, 0, cos rot) and moves it to its place', () => {
    /**
     * A point through a column-major matrix.
     *
     * @param {number[]} m the matrix
     * @param {number[]} p the point
     * @returns {number[]}
     */
    const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
    near3(apply(propMatrix(2, 1, 3, 0), [0, 0, 1]), [2, 1, 4]);
    near3(apply(propMatrix(2, 1, 3, 90), [0, 0, 1]), [3, 1, 3]);
    near3(apply(propMatrix(2, 1, 3, 180), [0, 0, 1]), [2, 1, 2]);
    near3(apply(propMatrix(2, 1, 3, 270), [0, 0, 1]), [1, 1, 3]);
    // Local +x is (cos, 0, -sin): at 90 it points to -z.
    near3(apply(propMatrix(0, 0, 0, 90), [1, 0, 0]), [0, 0, -1]);
});

/**
 * Asserts two points are equal to within a small tolerance.
 *
 * @param {number[]} actual what came out
 * @param {number[]} expected what should have
 */
function near3(actual, expected) {
    actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-9, `${actual} is not ${expected}`));
}
