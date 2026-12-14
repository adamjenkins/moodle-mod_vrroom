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
 * Tests for the room composer's parts as meshes: boxes of a floor, a wall with a door and a turned sign, the open
 * doorway, and a sign face that looks forward with text that reads left to right.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildMeshes, partBox, colourOf} from '../../amd/src/composer_parts-lazy.js';

const catalogue = JSON.parse(readFileSync(new URL('../../environments/composer/catalogue.json', import.meta.url), 'utf8'));

// A 4 m floor, a wall along x = 2 from z -2 to z 2 with a door in its middle (z 0), a sign at (0, 1) turned 90.
const doc = {
    schema: 'vrroom-composer/1',
    levels: [{name: 'ground', y: 0}],
    parts: [
        {type: 'floor', level: 0, x: 0, z: 0, w: 4, d: 4, rot: 0, style: 'tile'},
        {type: 'wall', level: 0, x1: 2, z1: -2, x2: 2, z2: 2, openings: [{kind: 'door', at: 2}]},
        {type: 'sign', level: 0, x: 0, z: 1, rot: 90, w: 1, text: 'Way in'},
    ],
};

/**
 * Asserts two vectors are equal to within a small tolerance.
 *
 * @param {number[]} actual what came out
 * @param {number[]} expected what should have
 * @param {string} what a label for the failure message
 */
const near = (actual, expected, what) => {
    assert.equal(actual.length, expected.length, what);
    actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-5, `${what}[${i}]: ${v} is not ${expected[i]}`));
};

/**
 * The triangles of a mesh, each as three [x, y, z] corners.
 *
 * @param {object} mesh a mesh from buildMeshes()
 * @returns {number[][][]}
 */
const triangles = (mesh) => {
    const out = [];
    for (let i = 0; i < mesh.indices.length; i += 3) {
        out.push([0, 1, 2].map((k) => {
            const v = mesh.indices[i + k];
            return [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]];
        }));
    }
    return out;
};

/**
 * The cross product of two vectors.
 *
 * @param {number[]} a first
 * @param {number[]} b second
 * @returns {number[]}
 */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The dot product of two vectors.
 *
 * @param {number[]} a first
 * @param {number[]} b second
 * @returns {number}
 */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const meshes = buildMeshes(doc, catalogue);

test('the meshes are named by part and hold typed arrays', () => {
    const names = meshes.map((m) => m.name);
    assert.deepEqual(names, ['p0-floor', 'p1-wall', 'p2-board', 'p2-face']);
    for (const m of meshes) {
        assert.ok(m.positions instanceof Float32Array);
        assert.ok(m.normals instanceof Float32Array);
        assert.ok(m.uvs instanceof Float32Array);
        assert.ok(m.indices instanceof Uint32Array);
        assert.equal(m.positions.length, m.normals.length);
        assert.equal(m.uvs.length / 2, m.positions.length / 3);
        assert.equal(m.indices.length % 3, 0);
        assert.equal(m.part, Number(m.name.slice(1, m.name.indexOf('-'))));
    }
    assert.equal(meshes[0].material.name, 'floor-tile');
    assert.equal(meshes[0].material.color, '#d9d4c7');
});

test('a floor is a slab 0.1 m thick with its top at the level', () => {
    const b = partBox(doc.parts[0], catalogue);
    near(b.min, [-2, -0.1, -2], 'floor min');
    near(b.max, [2, 0, 2], 'floor max');
    const raised = partBox(doc.parts[0], catalogue, 3);
    near(raised.min, [-2, 2.9, -2], 'raised floor min');
    near(raised.max, [2, 3, 2], 'raised floor max');
});

test('a wall runs between its grid points, half its thickness past each end, to its full height', () => {
    const b = partBox(doc.parts[1], catalogue);
    near(b.min, [2 - 0.075, 0, -2 - 0.075], 'wall min');
    near(b.max, [2 + 0.075, 2.6, 2 + 0.075], 'wall max');
});

test('a sign turned 90 lies along z at its mounting height, its face just in front on +x', () => {
    const b = partBox(doc.parts[2], catalogue);
    near(b.min, [-0.015, 1.6, 0.5], 'sign min');
    near(b.max, [0.015 + 0.003, 2.0, 1.5], 'sign max');
});

test('the doorway is open from the floor to 2.1 m, with a lintel above it', () => {
    const wall = meshes.find((m) => m.name === 'p1-wall');
    const half = catalogue.wall.door.width / 2;
    let lintel = 0;
    for (const tri of triangles(wall)) {
        const zs = tri.map((p) => p[2]);
        const ys = tri.map((p) => p[1]);
        const inGap = Math.min(...zs) < half - 1e-6 && Math.max(...zs) > -half + 1e-6;
        if (!inGap) {
            continue;
        }
        assert.ok(Math.min(...ys) >= catalogue.wall.door.height - 1e-6,
            `a wall triangle crosses the doorway below 2.1 m: ${JSON.stringify(tri)}`);
        lintel++;
    }
    assert.ok(lintel > 0, 'the lintel is there');
});

test('a sign face is a decal carrying its text, and faces its forward (sin rot, 0, cos rot)', () => {
    const face = meshes.find((m) => m.name === 'p2-face');
    assert.equal(face.material.name, 'decal-sign-2');
    assert.equal(face.material.decal, true);
    assert.equal(face.material.text, 'Way in');
    const board = meshes.find((m) => m.name === 'p2-board');
    assert.equal(board.material.name, 'sign-board');
    assert.notEqual(board.material.decal, true);
    const rot = doc.parts[2].rot * Math.PI / 180;
    const forward = [Math.sin(rot), 0, Math.cos(rot)];
    for (let i = 0; i < face.normals.length; i += 3) {
        near([face.normals[i], face.normals[i + 1], face.normals[i + 2]], forward, 'face normal');
    }
    // The winding is counter-clockwise seen from the front, so the face is not culled from there.
    for (const [a, b, c] of triangles(face)) {
        const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
        assert.ok(dot(n, forward) > 0, 'the triangle faces forward');
    }
});

test('a sign face\'s u grows toward the right of someone reading it, and v grows upwards', () => {
    for (const rot of [0, 90, 180, 270]) {
        const one = {levels: [{y: 0}], parts: [{type: 'sign', level: 0, x: 3, z: -1, rot, w: 2, text: 'Exit'}]};
        const face = buildMeshes(one, catalogue).find((m) => m.name === 'p0-face');
        const r = rot * Math.PI / 180;
        const forward = [Math.sin(r), 0, Math.cos(r)];
        // A reader in front looks along -forward with y up; their right is (-forward) x up.
        const right = cross([-forward[0], 0, -forward[2]], [0, 1, 0]);
        const count = face.positions.length / 3;
        for (let i = 0; i < count; i++) {
            for (let j = 0; j < count; j++) {
                const pi = [face.positions[i * 3], face.positions[i * 3 + 1], face.positions[i * 3 + 2]];
                const pj = [face.positions[j * 3], face.positions[j * 3 + 1], face.positions[j * 3 + 2]];
                const along = dot([pj[0] - pi[0], pj[1] - pi[1], pj[2] - pi[2]], right);
                const du = face.uvs[j * 2] - face.uvs[i * 2];
                const dv = face.uvs[j * 2 + 1] - face.uvs[i * 2 + 1];
                if (along > 1e-6) {
                    assert.ok(du > 0, `rot ${rot}: u falls toward the reader's right`);
                }
                if (pj[1] - pi[1] > 1e-6) {
                    assert.ok(dv > 0, `rot ${rot}: v falls going up`);
                }
            }
        }
    }
});

test('a part\'s colour is its style\'s, else its type\'s', () => {
    assert.equal(colourOf({type: 'wall', style: 'brick'}, catalogue), '#9c5b45');
    assert.equal(colourOf({type: 'wall', style: 'nonesuch'}, catalogue), '#e8e4dc');
    assert.equal(colourOf({type: 'table'}, catalogue), '#8a6a4a');
});

test('a window leaves wall below the sill and above the window, with a glass pane between that is no decal', () => {
    const one = {levels: [{y: 0}], parts: [{type: 'wall', x1: 0, z1: 0, x2: 4, z2: 0, openings: [{kind: 'window', at: 2}]}]};
    const out = buildMeshes(one, catalogue);
    const glass = out.find((m) => m.name === 'p0-glass');
    assert.equal(glass.material.name, 'glass');
    assert.notEqual(glass.material.decal, true);
    const ys = [];
    for (let i = 1; i < glass.positions.length; i += 3) {
        ys.push(glass.positions[i]);
    }
    near([Math.min(...ys), Math.max(...ys)], [0.9, 1.9], 'glass heights');
    const wall = out.find((m) => m.name === 'p0-wall');
    for (const tri of triangles(wall)) {
        const xs = tri.map((p) => p[0]);
        const ty = tri.map((p) => p[1]);
        const inGap = Math.min(...xs) < 2.6 - 1e-6 && Math.max(...xs) > 1.4 + 1e-6;
        if (inGap) {
            assert.ok(Math.max(...ty) <= 0.9 + 1e-6 || Math.min(...ty) >= 1.9 - 1e-6, 'no wall in the window');
        }
    }
});
