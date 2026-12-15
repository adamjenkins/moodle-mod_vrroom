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
 * doorway, and a sign face that looks forward with text that reads left to right. Stage 2: a flight of stairs as its
 * step boxes, a floor cut around a stairwell, and the railings.
 *
 * The parts module imports the walk module by its Moodle name, so run from the repository root with
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/composer_parts.test.mjs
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

// Stage 2: an 8 x 8 ground floor, a floor over all of it on level 1 at y 3, and a wooden flight between them at the
// centre rising along +z (17 risers, 5.1 m long: foot edge at z -2.55, head edge at z 2.55, x -0.6 to 0.6).
const upstairs = {
    schema: 'vrroom-composer/1',
    levels: [{name: 'ground', y: 0}, {name: 'upstairs', y: 3}],
    parts: [
        {type: 'floor', level: 0, x: 0, z: 0, w: 8, d: 8, rot: 0},
        {type: 'floor', level: 1, x: 0, z: 0, w: 8, d: 8, rot: 0},
        {type: 'stairs', level: 0, to: 1, x: 0, z: 0, rot: 0, w: 1.2, style: 'wood'},
    ],
};
const upmeshes = buildMeshes(upstairs, catalogue);

test('a flight of stairs is its step boxes in its own colour, with a railing each side', () => {
    const steps = upmeshes.find((m) => m.name === 'p2-stairs');
    assert.ok(steps, 'the steps are drawn');
    assert.equal(steps.part, 2);
    assert.equal(steps.material.name, 'stairs-wood');
    assert.equal(steps.material.color, catalogue.parts.stairs.styles.wood);
    // 17 boxes of 6 faces of 4 corners.
    assert.equal(steps.positions.length / 3, 17 * 24);
    const ys = [];
    const zs = [];
    for (let v = 0; v < steps.positions.length; v += 3) {
        ys.push(steps.positions[v + 1]);
        zs.push(steps.positions[v + 2]);
    }
    near([Math.min(...ys), Math.max(...ys)], [0, 3], 'steps from the ground to the upper level');
    near([Math.min(...zs), Math.max(...zs)], [-2.55, 2.55], 'steps along the flight');
    const rail = upmeshes.find((m) => m.name === 'p2-rail');
    assert.equal(rail.material.name, 'rail');
    assert.equal(rail.material.color, catalogue.rail.colour);
    assert.equal(rail.positions.length / 3, 2 * 17 * 24);
});

test('a floor on the level a flight rises to is cut around the stairwell', () => {
    const upper = upmeshes.find((m) => m.name === 'p1-floor');
    for (const tri of triangles(upper)) {
        const xs = tri.map((p) => p[0]);
        const zs = tri.map((p) => p[2]);
        const inside = Math.min(...xs) > -0.6 + 1e-6 && Math.max(...xs) < 0.6 - 1e-6
            && Math.min(...zs) > -2.55 + 1e-6 && Math.max(...zs) < 2.55 - 1e-6;
        assert.ok(!inside, `a floor triangle inside the stairwell: ${JSON.stringify(tri)}`);
        tri.forEach((p) => assert.ok(p[1] >= 2.9 - 1e-6 && p[1] <= 3 + 1e-6, 'the slab is below the upper level'));
    }
    // Four slabs around the hole, the ground's floor whole as in stage 1.
    assert.equal(upper.positions.length / 3, 4 * 24);
    const ground = upmeshes.find((m) => m.name === 'p0-floor');
    assert.equal(ground.positions.length / 3, 24);
});

test('the upper level\'s open edges get railings, drawn as one mesh with the rail material', () => {
    const rails = upmeshes.find((m) => m.name === 'rails');
    assert.ok(rails, 'the edge railings are drawn');
    assert.equal(rails.part, -1);
    assert.equal(rails.level, 1, 'the railing mesh carries the level it guards');
    assert.equal(rails.material.name, 'rail');
    assert.equal(rails.material.color, '#a3aab1', 'railings are a light metal grey, not near-black');
    let top = -Infinity;
    let bottom = Infinity;
    for (let v = 1; v < rails.positions.length; v += 3) {
        top = Math.max(top, rails.positions[v]);
        bottom = Math.min(bottom, rails.positions[v]);
    }
    near([bottom, top], [3, 4], 'one metre high on the upper level');
    // The one-level room has no railings.
    assert.ok(!meshes.some((m) => m.material.name === 'rail'));
});

test('every mesh carries its level, for the view to hide and fade', () => {
    assert.ok(upmeshes.every((m) => Number.isInteger(m.level)), 'every mesh has a level');
    assert.equal(upmeshes.find((m) => m.name === 'p0-floor').level, 0);
    assert.equal(upmeshes.find((m) => m.name === 'p1-floor').level, 1);
    upmeshes.filter((m) => m.part === 2).forEach((m) => {
        assert.equal(m.level, 0, 'a flight belongs to the level at its foot');
    });
});

test('a flight\'s pick box is its whole footprint, from its level to the top of its railings', () => {
    const b = partBox(upstairs.parts[2], catalogue, 0, upstairs);
    near(b.min, [-0.6, 0, -2.55], 'stairs min');
    near(b.max, [0.6, 4, 2.55], 'stairs max');
    // Without the composition, the flight rises the catalogue's level step (3 m).
    const guess = partBox(upstairs.parts[2], catalogue, 0);
    near(guess.max, [0.6, 4, 2.55], 'stairs max, no composition');
    const turned = partBox(Object.assign({}, upstairs.parts[2], {rot: 90}), catalogue, 0, upstairs);
    near(turned.min, [-2.55, 0, -0.6], 'turned stairs min');
});

test('ceilings and the roof are drawn only when a level asks for them, and nothing else changes', () => {
    const none = JSON.parse(JSON.stringify(upstairs));
    none.levels[0].ceiling = 'none';
    const plain = buildMeshes(upstairs, catalogue);
    assert.deepEqual(buildMeshes(none, catalogue), plain, 'a level with no ceiling draws exactly as before');
    assert.ok(!plain.some((m) => m.ceiling), 'no ceiling unless chosen');

    const covered = JSON.parse(JSON.stringify(upstairs));
    covered.levels[0].ceiling = 'flat';
    covered.levels[1].ceiling = 'flat';
    const meshes = buildMeshes(covered, catalogue);
    assert.deepEqual(meshes.filter((m) => !m.ceiling), plain, 'the rest of the room is unchanged');

    const ceiling = meshes.find((m) => m.name === 'ceiling-0');
    assert.ok(ceiling && ceiling.ceiling, 'the ground level gets a ceiling');
    assert.equal(ceiling.level, 0);
    assert.equal(ceiling.part, -1);
    assert.equal(ceiling.material.color, catalogue.ceiling.colour);
    for (const tri of triangles(ceiling)) {
        tri.forEach((p) => assert.ok(p[1] < 2.9 && p[1] > 2.8, 'just under the upper floor slab'));
        const xs = tri.map((p) => p[0]);
        const zs = tri.map((p) => p[2]);
        const inside = Math.min(...xs) > -0.6 + 1e-6 && Math.max(...xs) < 0.6 - 1e-6
            && Math.min(...zs) > -2.55 + 1e-6 && Math.max(...zs) < 2.55 - 1e-6;
        assert.ok(!inside, 'the ceiling is cut round the flight that climbs through it');
    }

    const roof = meshes.find((m) => m.name === 'roof');
    assert.ok(roof && roof.ceiling, 'the top level\'s choice is the roof');
    assert.equal(roof.level, 1);
    let low = Infinity;
    let wide = 0;
    for (let i = 0; i < roof.positions.length; i += 3) {
        low = Math.min(low, roof.positions[i + 1]);
        wide = Math.max(wide, Math.abs(roof.positions[i]), Math.abs(roof.positions[i + 2]));
    }
    near([low], [3 + catalogue.wall.height], 'the roof sits on the top of the top level\'s walls');
    near([wide], [4], 'the roof covers the floors');
});

// Stage 4: a prop from a room pack, 0.6 wide (x), 0.9 high and 0.4 deep (z) in its own frame.
const propcatalogue = {...catalogue, props: [{key: 'rooms/chairwood', name: 'Wooden chair', category: 'seating',
    size: [0.6, 0.9, 0.4], obstacle: true, seats: [{position: [0, 0.45, 0], yaw: 0}], triangles: 800, bytes: 40000,
    url: 'http://example.invalid/chairwood.glb'}]};

test('a prop\'s pick box is its catalogue size at rot 0, its w and d swapped in plan at rot 90, on its level', () => {
    const part = {type: 'prop', prop: 'rooms/chairwood', level: 0, x: 2, z: 1, rot: 0};
    const flat = partBox(part, propcatalogue, 0);
    near(flat.min, [1.7, 0, 0.8], 'rot 0 min');
    near(flat.max, [2.3, 0.9, 1.2], 'rot 0 max');
    const turned = partBox({...part, rot: 90}, propcatalogue, 3);
    near(turned.min, [1.8, 3, 0.7], 'rot 90 min');
    near(turned.max, [2.2, 3.9, 1.3], 'rot 90 max');
    near(partBox({...part, rot: 270}, propcatalogue, 0).min, [1.8, 0, 0.7], 'rot 270 min');
    assert.equal(partBox({...part, prop: 'rooms/nosuchprop'}, propcatalogue, 0), null, 'an unknown prop has no box');
});

test('a prop gives no meshes of its own: its model is drawn by the view and merged into room.glb', () => {
    const withprop = {levels: [{y: 0}], parts: [{type: 'floor', level: 0, x: 0, z: 0, w: 4, d: 4, rot: 0},
        {type: 'prop', prop: 'rooms/chairwood', level: 0, x: 0, z: 0, rot: 0}]};
    const names = buildMeshes(withprop, propcatalogue).map((m) => m.name);
    assert.ok(names.some((n) => n.startsWith('p0-')), 'the floor is drawn');
    assert.ok(!names.some((n) => n.startsWith('p1-')), 'the prop is not');
});
