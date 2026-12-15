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
 * Tests of the room composer's uploaded model in the browser (mod_vrroom/composer_model): reading a .glb into
 * world-space triangles, the walk floor found from them, its mesh, snapping a height and the places' problems. The
 * model-*.json fixtures (tests/fixtures/composer) are run against the server's copy by
 * tests/local/composer/composer_model_test.php; each one's "why" derives its numbers by hand.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/composer_model.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {readGlb, modelWalk, modelWalkMesh, modelPlaceProblems, heightAt, gridFor, contentBounds, SLOPE, STEP, SAME, LAYERS,
    MAX_CELLS, CELLS, MARGIN, TALL, GROUP_CELL} from '../../amd/src/composer_model-lazy.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturedir = path.join(here, '..', 'fixtures', 'composer');
const files = fs.readdirSync(fixturedir).filter((f) => f.startsWith('model-') && f.endsWith('.json')).sort();

/**
 * A model fixture by its name.
 *
 * @param {string} name The name without "model-" and ".json".
 * @returns {Object}
 */
const fixture = (name) => JSON.parse(fs.readFileSync(path.join(fixturedir, `model-${name}.json`), 'utf8'));

/**
 * The walk floor of a fixture.
 *
 * @param {Object} f The fixture.
 * @returns {Object} modelWalk()'s result.
 */
const walk = (f) => modelWalk({positions: f.positions, decal: f.decal || []}, f.start);

/**
 * How many entries of a 0/1 array are 1.
 *
 * @param {Uint8Array} values
 * @returns {number}
 */
const ones = (values) => values.reduce((sum, v) => sum + v, 0);

/**
 * Whether two numbers are within a tolerance of each other.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} [tolerance]
 * @returns {boolean}
 */
const close = (a, b, tolerance = 1e-6) => Math.abs(a - b) < tolerance;

/**
 * Asserts two flat lists of numbers are equal within 1e-9.
 *
 * @param {ArrayLike<number>} actual
 * @param {number[]} expected
 * @param {string} message
 * @returns {void}
 */
const sameNumbers = (actual, expected, message) => {
    assert.equal(actual.length, expected.length, `${message}: length`);
    expected.forEach((v, i) => {
        assert.ok(close(actual[i], v, 1e-9), `${message}: [${i}] is ${actual[i]}, expected ${v}`);
    });
};

/**
 * A GLB under construction: its JSON and its binary chunk's pieces.
 *
 * @returns {{json: Object, pieces: Uint8Array[], length: number}}
 */
const newGlb = () => ({
    json: {asset: {version: '2.0'}, scene: 0, scenes: [{nodes: [0]}], nodes: [], meshes: [], materials: [],
        accessors: [], bufferViews: [], buffers: [{byteLength: 0}]},
    pieces: [],
    length: 0,
});

/**
 * Adds bytes to a GLB's binary chunk (4-byte aligned) as a bufferView.
 *
 * @param {Object} g The GLB from newGlb().
 * @param {ArrayBufferView} data The bytes.
 * @param {number} [stride] The bufferView's byteStride.
 * @returns {number} The bufferView's index.
 */
const addView = (g, data, stride) => {
    const bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4);
    padded.set(bytes);
    const view = {buffer: 0, byteOffset: g.length, byteLength: bytes.length};
    if (stride) {
        view.byteStride = stride;
    }
    g.pieces.push(padded);
    g.length += padded.length;
    g.json.buffers[0].byteLength = g.length;
    g.json.bufferViews.push(view);
    return g.json.bufferViews.length - 1;
};

/**
 * Adds an accessor.
 *
 * @param {Object} g The GLB from newGlb().
 * @param {Object} accessor The accessor's JSON.
 * @returns {number} Its index.
 */
const addAccessor = (g, accessor) => {
    g.json.accessors.push(accessor);
    return g.json.accessors.length - 1;
};

/**
 * Adds a FLOAT VEC3 position accessor.
 *
 * @param {Object} g The GLB from newGlb().
 * @param {number[]} values x, y, z per vertex.
 * @returns {number} The accessor's index.
 */
const addPositions = (g, values) => addAccessor(g, {bufferView: addView(g, new Float32Array(values)), componentType: 5126,
    count: values.length / 3, type: 'VEC3'});

/**
 * Adds an index accessor.
 *
 * @param {Object} g The GLB from newGlb().
 * @param {number[]} values The indices.
 * @param {number} componentType 5121, 5123 or 5125.
 * @returns {number} The accessor's index.
 */
const addIndices = (g, values, componentType) => {
    const Kind = {5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array}[componentType];
    return addAccessor(g, {bufferView: addView(g, new Kind(values)), componentType, count: values.length, type: 'SCALAR'});
};

/**
 * Adds a mesh of primitives.
 *
 * @param {Object} g The GLB from newGlb().
 * @param {Object[]} primitives The primitives' JSON.
 * @returns {number} The mesh's index.
 */
const addMesh = (g, primitives) => {
    g.json.meshes.push({primitives});
    return g.json.meshes.length - 1;
};

/**
 * The GLB's bytes: header, JSON chunk (padded with spaces), BIN chunk (padded with zeros).
 *
 * @param {Object} g The GLB from newGlb().
 * @returns {Uint8Array}
 */
const glbBytes = (g) => {
    let text = JSON.stringify(g.json);
    while (text.length % 4) {
        text += ' ';
    }
    const json = new TextEncoder().encode(text);
    const total = 12 + 8 + json.length + (g.length ? 8 + g.length : 0);
    const out = new Uint8Array(total);
    const view = new DataView(out.buffer);
    view.setUint32(0, 0x46546C67, true);
    view.setUint32(4, 2, true);
    view.setUint32(8, total, true);
    view.setUint32(12, json.length, true);
    view.setUint32(16, 0x4E4F534A, true);
    out.set(json, 20);
    if (g.length) {
        let at = 20 + json.length;
        view.setUint32(at, g.length, true);
        view.setUint32(at + 4, 0x004E4942, true);
        at += 8;
        g.pieces.forEach((piece) => {
            out.set(piece, at);
            at += piece.length;
        });
    }
    return out;
};

/**
 * A GLB with one triangle (0, 0, 0), (1, 0, 0), (0, 0, 1) on node 0, the node's other fields as given.
 *
 * @param {Object} node The node's fields (translation, rotation, scale, matrix).
 * @returns {Uint8Array}
 */
const oneTriangle = (node) => {
    const g = newGlb();
    const mesh = addMesh(g, [{attributes: {POSITION: addPositions(g, [0, 0, 0, 1, 0, 0, 0, 0, 1])}}]);
    g.json.nodes.push(Object.assign({mesh}, node));
    return glbBytes(g);
};

test('the constants are the contract\'s', () => {
    assert.equal(SLOPE, 35);
    assert.equal(STEP, 0.35);
    assert.equal(SAME, 0.05);
    assert.equal(LAYERS, 4);
    assert.equal(MAX_CELLS, 400000);
    assert.deepEqual(CELLS, [0.05, 0.1, 0.15, 0.2]);
    assert.equal(MARGIN, 5);
    assert.equal(TALL, 10);
    assert.equal(GROUP_CELL, 4);
});

test('there are at least nine model fixtures', () => {
    assert.ok(files.length >= 9, `found ${files.length}`);
});

for (const file of files) {
    const f = JSON.parse(fs.readFileSync(path.join(fixturedir, file), 'utf8'));
    test(`model fixture ${file}`, () => {
        assert.equal(typeof f.why, 'string');
        const result = walk(f);
        assert.equal(result.freeCount, f.expect.freeCount, 'freeCount');
        assert.equal(result.reachedCount, f.expect.reachedCount, 'reachedCount');
        assert.deepEqual(result.problems.map((p) => p.code).sort(), [...f.expect.problems].sort(), 'problems');
        const n = result.cols * result.rows * LAYERS;
        assert.equal(result.heights.length, n);
        assert.equal(ones(result.free), result.freeCount, 'free entries');
        assert.equal(ones(result.reached), result.reachedCount, 'reached entries');
        for (let s = 0; s < n; s++) {
            if (result.reached[s]) {
                assert.equal(result.free[s], 1, 'a reached surface is free');
            }
            if (result.free[s]) {
                assert.ok(Number.isFinite(result.heights[s]), 'a free surface has a height');
            }
        }
        // The mesh covers exactly the reached surfaces, every triangle facing up.
        const mesh = modelWalkMesh(result);
        let area = 0;
        for (let t = 0; t < mesh.indices.length; t += 3) {
            const [a, b, c] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]].map((v) => v * 3);
            const p = mesh.positions;
            const up = (p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2]);
            assert.ok(up > 0, 'triangle faces up');
            area += up / 2;
        }
        assert.ok(Math.abs(area - result.reachedCount * result.cell * result.cell) < 1e-3, `area ${area}`);
        result.problems.filter((p) => p.code === 'unreached').forEach((p) => {
            assert.ok(p.cells >= 20);
            assert.equal(p.centre.length, 2);
        });
    });
}

test('the unreached ground of the two-storey model is one group, centred under it', () => {
    const result = walk(fixture('two-storey'));
    const [group] = result.problems.filter((p) => p.code === 'unreached');
    assert.equal(group.cells, 4680);
    // Columns 123..239: centres 4.175..9.975, mean 7.075; rows symmetric about z 0.
    assert.ok(close(group.centre[0], 7.08, 1e-9) || close(group.centre[0], 7.07, 1e-9), `x ${group.centre[0]}`);
    assert.ok(Math.abs(group.centre[1]) < 1e-9);
});

/**
 * Two triangles of a level quad facing up, from (x0, z0) to (x1, z1) at height y.
 *
 * @param {number} x0
 * @param {number} z0
 * @param {number} x1
 * @param {number} z1
 * @param {number} y
 * @returns {number[]} 18 coordinates.
 */
const quad = (x0, z0, x1, z1, y) => [x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0];

test('an unreached part says its height: the ground group under the two-storey slab at 0, a lone slab at 3', () => {
    const [ground] = walk(fixture('two-storey')).problems.filter((p) => p.code === 'unreached');
    assert.ok(close(ground.y, 0, 1e-9), `ground y ${ground.y}`);
    // A 4 x 4 m floor at 0 with the start on it, and a 2 x 2 m slab 3 m up beside it that nothing leads to (a roof).
    const result = modelWalk({positions: [...quad(-2, -2, 2, 2, 0), ...quad(4, -1, 6, 1, 3)], decal: []}, [0, 0, 0]);
    const parts = result.problems.filter((p) => p.code === 'unreached');
    assert.equal(parts.length, 1);
    assert.equal(parts[0].cells, 1600);
    assert.ok(close(parts[0].y, 3, 1e-9), `slab y ${parts[0].y}`);
});

test('readGlb: a translated node moves its triangle, and the bounds follow', () => {
    const out = readGlb(oneTriangle({translation: [1, 2, 3]}));
    sameNumbers(out.triangles.positions, [1, 2, 3, 2, 2, 3, 1, 2, 4], 'positions');
    assert.deepEqual(Array.from(out.triangles.decal), [0]);
    assert.deepEqual(out.bounds, {min: [1, 2, 3], max: [2, 2, 4]});
    assert.deepEqual(out.problems, []);
});

test('readGlb: translation, rotation and scale compose as T * R * S', () => {
    const half = Math.SQRT1_2;
    // A quarter turn about +y takes +x to -z and +z to +x.
    const out = readGlb(oneTriangle({translation: [0, 0, 5], rotation: [0, half, 0, half], scale: [2, 2, 2]}));
    sameNumbers(out.triangles.positions, [0, 0, 5, 0, 0, 3, 2, 0, 5], 'positions');
});

test('readGlb: a node matrix is column-major', () => {
    const out = readGlb(oneTriangle({matrix: [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 4, 0, 10, 20, 30, 1]}));
    sameNumbers(out.triangles.positions, [10, 20, 30, 12, 20, 30, 10, 20, 34], 'positions');
});

test('readGlb: a child is placed in its transformed parent (world = parent * local)', () => {
    const g = newGlb();
    const mesh = addMesh(g, [{attributes: {POSITION: addPositions(g, [0, 0, 0, 1, 0, 0, 0, 0, 1])}}]);
    g.json.nodes.push({translation: [10, 0, 0], scale: [2, 2, 2], children: [1]});
    g.json.nodes.push({translation: [0, 1, 0], mesh});
    const out = readGlb(glbBytes(g));
    sameNumbers(out.triangles.positions, [10, 2, 0, 12, 2, 0, 10, 2, 2], 'positions');
});

test('readGlb: UNSIGNED_SHORT and UNSIGNED_INT indices, and a primitive with none', () => {
    const quad = [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1];
    const expected = [0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1];
    [5123, 5125, 5121].forEach((type) => {
        const g = newGlb();
        const mesh = addMesh(g, [{attributes: {POSITION: addPositions(g, quad)}, indices: addIndices(g, [0, 1, 2, 2, 1, 3], type),
            mode: 4}]);
        g.json.nodes.push({mesh});
        const out = readGlb(glbBytes(g));
        sameNumbers(out.triangles.positions, expected, `indices of type ${type}`);
        assert.equal(out.triangles.decal.length, 2);
    });
    const g = newGlb();
    const mesh = addMesh(g, [{attributes: {POSITION: addPositions(g, expected)}}]);
    g.json.nodes.push({mesh});
    sameNumbers(readGlb(glbBytes(g)).triangles.positions, expected, 'no indices');
});

test('readGlb: a quantized, normalized SHORT position accessor with a byteStride, under a node scale', () => {
    const g = newGlb();
    // Three vertices of 3 shorts each, padded to 8 bytes per vertex.
    const shorts = new Int16Array([32767, 0, 0, 0, 0, 32767, 0, 0, 0, 0, -32767, 0]);
    const view = addView(g, shorts, 8);
    const position = addAccessor(g, {bufferView: view, componentType: 5122, normalized: true, count: 3, type: 'VEC3'});
    const mesh = addMesh(g, [{attributes: {POSITION: position}}]);
    g.json.nodes.push({mesh, scale: [0.5, 0.5, 0.5]});
    const out = readGlb(glbBytes(g));
    sameNumbers(out.triangles.positions, [0.5, 0, 0, 0, 0.5, 0, 0, 0, -0.5], 'positions');
    assert.deepEqual(out.problems, []);
});

test('readGlb: a primitive of lines (mode 1) is skipped without a problem', () => {
    const g = newGlb();
    const lines = addPositions(g, [0, 0, 0, 5, 5, 5, 6, 6, 6]);
    const tris = addPositions(g, [0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const mesh = addMesh(g, [{attributes: {POSITION: lines}, mode: 1}, {attributes: {POSITION: tris}}]);
    g.json.nodes.push({mesh});
    const out = readGlb(glbBytes(g));
    sameNumbers(out.triangles.positions, [0, 0, 0, 1, 0, 0, 0, 0, 1], 'positions');
    assert.deepEqual(out.problems, []);
});

test('readGlb: sparse accessors and a missing bufferView skip their primitives with one unreadable problem', () => {
    const g = newGlb();
    const good = addPositions(g, [0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const sparse = addPositions(g, [0, 0, 0, 2, 0, 0, 0, 0, 2]);
    g.json.accessors[sparse].sparse = {count: 1, indices: {bufferView: 0, componentType: 5123},
        values: {bufferView: 0}};
    const noview = addAccessor(g, {componentType: 5126, count: 3, type: 'VEC3'});
    const mesh = addMesh(g, [{attributes: {POSITION: sparse}}, {attributes: {POSITION: good}},
        {attributes: {POSITION: noview}}]);
    g.json.nodes.push({mesh});
    const out = readGlb(glbBytes(g));
    sameNumbers(out.triangles.positions, [0, 0, 0, 1, 0, 0, 0, 0, 1], 'positions');
    assert.deepEqual(out.problems, [{code: 'unreadable'}]);
});

test('readGlb: a triangle whose material is named decal-* is marked', () => {
    const g = newGlb();
    g.json.materials = [{name: 'decal-poster'}, {name: 'wall'}];
    const a = addPositions(g, [0, 0, 0, 1, 0, 0, 0, 0, 1]);
    const b = addPositions(g, [0, 1, 0, 1, 1, 0, 0, 1, 1]);
    const mesh = addMesh(g, [{attributes: {POSITION: a}, material: 0}, {attributes: {POSITION: b}, material: 1},
        {attributes: {POSITION: a}}]);
    g.json.nodes.push({mesh});
    assert.deepEqual(Array.from(readGlb(glbBytes(g)).triangles.decal), [1, 0, 0]);
});

test('readGlb: bytes that are not a GLB are unreadable, and the walk carries that over', () => {
    const out = readGlb(new TextEncoder().encode('not a glb at all, not at all'));
    assert.equal(out.triangles.positions.length, 0);
    assert.deepEqual(out.bounds, {min: [0, 0, 0], max: [0, 0, 0]});
    assert.deepEqual(out.problems, [{code: 'unreadable'}]);
    assert.deepEqual(modelWalk(out, [0, 0, 0]).problems.map((p) => p.code), ['startblocked', 'unreadable']);
});

test('a GLB read in the browser walks the same as its triangles', () => {
    const f = fixture('wall-gap');
    const g = newGlb();
    const mesh = addMesh(g, [{attributes: {POSITION: addPositions(g, f.positions)}}]);
    g.json.nodes.push({mesh});
    const result = modelWalk(readGlb(glbBytes(g)), f.start);
    assert.equal(result.freeCount, f.expect.freeCount);
    assert.equal(result.reachedCount, f.expect.reachedCount);
});

test('heightAt snaps to the reached surface nearest the hint', () => {
    const result = walk(fixture('two-storey'));
    assert.equal(heightAt(result, -1, 0, 5), 0, 'the ground is the only surface there');
    assert.equal(heightAt(result, 8, 0, 0), 3, 'the ground under the slab is not reached: the slab');
    // x 3.01 is in column 100 (centre 3.025), ramp j 60: 0.0075 + 0.025 * 60.
    assert.ok(close(heightAt(result, 3.01, 0, 1.5), 1.5075), 'on the ramp');
    // x 1.01 is in column 60 (centre 1.025, ramp j 20, 0.5075); the ground there is not free.
    assert.ok(close(heightAt(result, 1.01, 0, 0), 0.5075), 'the ramp, though the hint is the ground');
    assert.equal(heightAt(result, 50, 0, 0), null, 'off the grid');
    const steps = walk(fixture('steps'));
    assert.equal(heightAt(steps, 2.0, 0, 0.7), null, 'the upper step is not reached');
    assert.ok(close(heightAt(steps, 0.5, 0, 0), 0.3), 'the middle step');
    assert.ok(close(heightAt(steps, 0.5, 0, undefined), 0.3), 'no hint: the highest');
});

test('modelWalkMesh: one quad per row on a flat floor, two where a row has two heights', () => {
    const flat = modelWalkMesh(walk(fixture('flat-floor')));
    assert.equal(flat.indices.length, 80 * 6, 'one quad per row');
    assert.equal(flat.positions.length, 80 * 12);
    for (let v = 1; v < flat.positions.length; v += 3) {
        assert.equal(flat.positions[v], 0);
    }
    const steps = modelWalkMesh(walk(fixture('steps')));
    assert.equal(steps.indices.length, 2 * 40 * 6, 'the lower floor and the middle step in each of 40 rows');
    const heights = new Set();
    for (let v = 1; v < steps.positions.length; v += 3) {
        heights.add(Math.round(steps.positions[v] * 1000) / 1000);
    }
    assert.deepEqual([...heights].sort(), [0, 0.3]);
    // The ramp of the two-storey model changes height every cell: a quad per ramp cell.
    const storey = modelWalkMesh(walk(fixture('two-storey')));
    // Per row: the ground run (i 0..39), 120 ramp cells (the merged 40..41 too), the slab run (160..239).
    assert.equal(storey.indices.length, (1 + 120 + 1) * 40 * 6);
});

test('modelPlaceProblems: a seat by its approach, a zone by its centre, a spot by position, screens not at all (they hang above the floor)', () => {
    const result = walk(fixture('steps'));
    const places = [
        {kind: 'start', name: 'start', position: [-1, 0, 0]},
        {kind: 'seat', name: 'seat_ok', position: [2, 0.7, 0], approach: [0.5, 0.3, 0]},
        {kind: 'seat', name: 'seat_up', position: [0.5, 0.3, 0], approach: [2, 0.7, 0]},
        {kind: 'zone', name: 'zone_low', min: [-1.5, 0, -0.5], max: [-0.5, 2, 0.5]},
        {kind: 'zone', name: 'zone_up', min: [1.8, 0.7, -0.5], max: [2.4, 2.7, 0.5]},
        {kind: 'screen', name: 'screen_low', position: [-1, 0, 0.5]},
        {kind: 'screen', name: 'screen_high', position: [-1, 1.6, 0.5]},
        {kind: 'spot', name: 'spot_on_step', position: [-1, 0.3, 0]},
        {kind: 'pa', name: 'pa_off', position: [9, 0, 0]},
        {kind: 'other', name: 'ignored', position: [9, 0, 0]},
    ];
    assert.deepEqual(modelPlaceProblems(result, places),
        ['seat_up', 'zone_up', 'pa_off'].map((name) => ({code: 'placeunreached', name})));
});

test('gridFor: the first cell size at which the plan fits MAX_CELLS, and a window past the last (as grid_for)', () => {
    const small = gridFor({min: [-2, 0, -2], max: [2, 1, 2]}, [0, 0, 0]);
    assert.equal(small.cell, 0.05);
    assert.equal(small.cut, false);
    assert.ok(small.cols >= 80 && small.cols <= 81, `cols ${small.cols}`);
    // The campsite's walk floor, 84 x 98 m: too many cells at 0.05 and 0.1 m, fits at 0.15 m (about 560 x 654).
    const campsite = gridFor({min: [-42, 0, -49], max: [42, 5, 49]}, null);
    assert.equal(campsite.cell, 0.15);
    assert.equal(campsite.cut, false);
    // 120 x 120 m: 600 x 600 cells at 0.2 m.
    const large = gridFor({min: [0, 0, 0], max: [120, 5, 120]}, null);
    assert.equal(large.cell, 0.2);
    assert.equal(large.cut, false);
    assert.ok(large.cols * large.rows <= MAX_CELLS);
    // Larger still: a square window of floor(sqrt(MAX_CELLS)) cells a side, the start inside it.
    const huge = gridFor({min: [-150, 0, -150], max: [150, 5, 150]}, [100, 0, -100]);
    assert.equal(huge.cell, 0.2);
    assert.equal(huge.cut, true);
    assert.equal(huge.cols, 632);
    assert.equal(huge.rows, 632);
    assert.ok(huge.origin[0] >= -150.2 && huge.origin[0] <= 100 && huge.origin[0] + 632 * 0.2 > 100);
    assert.ok(huge.origin[1] <= -100 && huge.origin[1] + 632 * 0.2 > -100);
    // A long strip: the narrow axis is kept whole, the long one gets the rest.
    const strip = gridFor({min: [0, 0, 0], max: [0.4, 1, 500000]}, [0.2, 0, 250000]);
    assert.equal(strip.cut, true);
    assert.equal(strip.cols, 2);
    assert.equal(strip.rows, 200000);
});

/**
 * Adds a quad as two triangles (a, b, c and a, c, d) to a list of positions.
 *
 * @param {number[]} positions The positions, appended to.
 * @param {number[]} a
 * @param {number[]} b
 * @param {number[]} c
 * @param {number[]} d
 */
const addQuad = (positions, a, b, c, d) => {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
};

/**
 * Adds a walkable ground at y 0, facing up.
 *
 * @param {number[]} positions The positions, appended to.
 * @param {number} x0
 * @param {number} z0
 * @param {number} x1
 * @param {number} z1
 */
const addGround = (positions, x0, z0, x1, z1) => addQuad(positions, [x0, 0, z0], [x0, 0, z1], [x1, 0, z1], [x1, 0, z0]);

/**
 * Adds a wall from one plan point to another (a vertical plane), 3 m high unless told otherwise.
 *
 * @param {number[]} positions The positions, appended to.
 * @param {number} xa
 * @param {number} za
 * @param {number} xb
 * @param {number} zb
 * @param {number} [y0] Its bottom.
 * @param {number} [y1] Its top.
 */
const addWall = (positions, xa, za, xb, zb, y0 = 0, y1 = 3) =>
    addQuad(positions, [xa, y0, za], [xb, y0, zb], [xb, y1, zb], [xa, y1, za]);

/**
 * Adds a square building of four 3 m walls, with a 1.2 m door in the middle of its east or west wall.
 *
 * @param {number[]} positions The positions, appended to.
 * @param {number} x0 Its west wall.
 * @param {number} z0 Its south wall.
 * @param {number} size Its side.
 * @param {string} door 'east' or 'west'.
 */
const addBuilding = (positions, x0, z0, size, door) => {
    const x1 = x0 + size;
    const z1 = z0 + size;
    const zm = z0 + size / 2;
    addWall(positions, x0, z0, x1, z0);
    addWall(positions, x0, z1, x1, z1);
    [[x0, 'west'], [x1, 'east']].forEach(([x, side]) => {
        if (side === door) {
            addWall(positions, x, z0, x, zm - 0.6);
            addWall(positions, x, zm + 0.6, x, z1);
        } else {
            addWall(positions, x, z0, x, z1);
        }
    });
};

/**
 * Adds a ring of 24 vertical panels round a plan point, as a sky's rim.
 *
 * @param {number[]} positions The positions, appended to.
 * @param {number} cx
 * @param {number} cz
 * @param {number} radius
 * @param {number} y0 Its bottom.
 * @param {number} y1 Its top.
 */
const addRing = (positions, cx, cz, radius, y0, y1) => {
    for (let s = 0; s < 24; s++) {
        const a = 2 * Math.PI * s / 24;
        const b = 2 * Math.PI * (s + 1) / 24;
        addWall(positions, cx + radius * Math.cos(a), cz + radius * Math.sin(a), cx + radius * Math.cos(b),
            cz + radius * Math.sin(b), y0, y1);
    }
};

/**
 * The codes of a result's problems.
 *
 * @param {Object} result modelWalk()'s or contentBounds()'s result.
 * @returns {string[]}
 */
const codes = (result) => result.problems.map((p) => p.code);

test('two buildings 40 m apart, both fitting at the start\'s cell size: both are in the grid (as composer_model_test)', () => {
    const positions = [];
    addGround(positions, -20, -20, 80, 20);
    addBuilding(positions, 0, -3, 6, 'east');
    addBuilding(positions, 46, -3, 6, 'west');
    const triangles = {positions, decal: []};
    const bounds = contentBounds(triangles, [3, 0, 0]);
    assert.deepEqual(bounds.problems, []);
    // Both buildings (x 0..52, z -3..3) and 5 m round them.
    sameNumbers(bounds.min, [-5, -8], 'min');
    sameNumbers(bounds.max, [57, 8], 'max');
    const result = modelWalk(triangles, [3, 0, 0]);
    assert.equal(result.cell, 0.05);
    assert.ok(result.cols * result.rows <= MAX_CELLS);
    assert.ok(!codes(result).includes('outsidecontent'));
    assert.ok(!codes(result).includes('startblocked'));
    assert.ok(heightAt(result, 49, 0, 0) === 0, 'inside the other building, through both doors');
});

test('two buildings 40 m apart, the other too far for the start\'s cell size: it is named (as composer_model_test)', () => {
    const positions = [];
    addGround(positions, -20, -20, 80, 20);
    addBuilding(positions, 0, -5, 10, 'east');
    addBuilding(positions, 50, -5, 10, 'west');
    const triangles = {positions, decal: []};
    const notice = {code: 'outsidecontent', centre: [55, 0], size: [10, 10]};
    const bounds = contentBounds(triangles, [5, 0, 0]);
    assert.deepEqual(bounds.problems, [notice]);
    sameNumbers(bounds.min, [-5, -10], 'min');
    sameNumbers(bounds.max, [15, 10], 'max');
    const result = modelWalk(triangles, [5, 0, 0]);
    assert.equal(result.cell, 0.05);
    assert.deepEqual(result.problems.filter((p) => p.code === 'outsidecontent'), [notice]);
    assert.ok(heightAt(result, 12, 0, 0) === 0, 'outside the door');
    assert.equal(heightAt(result, 55, 0, 0), null, 'the other building is off the grid');
    // With no start: the group of the most faces (the first on a tie).
    const nostart = contentBounds(triangles, null);
    assert.deepEqual(nostart.problems, [notice]);
    sameNumbers(nostart.min, [-5, -10], 'min with no start');
    sameNumbers(nostart.max, [15, 10], 'max with no start');
});

[['above', 50, 80], ['down to the ground', -30, 35]].forEach(([name, y0, y1]) => {
    test(`a 300 m sky ring (${name}) and a 500 m ground plane do not widen the grid (as composer_model_test)`, () => {
        const positions = [];
        addGround(positions, -250, -250, 250, 250);
        addBuilding(positions, 0, -5, 10, 'east');
        addRing(positions, 5, 0, 150, y0, y1);
        const triangles = {positions, decal: []};
        const bounds = contentBounds(triangles, [5, 0, 0]);
        assert.deepEqual(bounds.problems, []);
        sameNumbers(bounds.min, [-5, -10], 'min');
        sameNumbers(bounds.max, [15, 10], 'max');
        const result = modelWalk(triangles, [5, 0, 0]);
        assert.equal(result.cell, 0.05);
        assert.ok(result.cols <= 401 && result.rows <= 401, `${result.cols} x ${result.rows}`);
        ['outsidecontent', 'outsidewindow', 'startblocked'].forEach((code) => {
            assert.ok(!codes(result).includes(code), code);
        });
    });
});
