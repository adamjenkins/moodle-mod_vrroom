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
 * Tests of the room composer's walk floor and safety pass in the browser (mod_vrroom/composer_walk). The same
 * fixtures (tests/fixtures/composer) are run against the server's copy by tests/local/composer/composer_walk_test.php.
 *
 * Run from the repository root: node --test tests/js/composer_walk.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {floors, obstacles, computeWalk, walkMesh, placeProblems, CELL} from '../../amd/src/composer_walk-lazy.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturedir = path.join(here, '..', 'fixtures', 'composer');
const files = fs.readdirSync(fixturedir).filter((f) => f.endsWith('.json')).sort();
const catalogue = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'environments', 'composer', 'catalogue.json'),
    'utf8'));

/**
 * A fixture's catalogue: "default" is environments/composer/catalogue.json.
 *
 * @param {Object} fixture
 * @returns {Object}
 */
const catalogueOf = (fixture) => (fixture.catalogue === 'default' ? catalogue : fixture.catalogue);

/**
 * The start position of a composition.
 *
 * @param {Object} doc
 * @returns {number[]|null}
 */
const startOf = (doc) => {
    const start = (doc.places || []).find((p) => p.kind === 'start');
    return start ? start.position : null;
};

/**
 * Run the whole pass on a fixture.
 *
 * @param {Object} fixture
 * @returns {Object} computeWalk()'s result.
 */
const run = (fixture) => {
    const doc = fixture.composition;
    const cat = catalogueOf(fixture);
    return computeWalk(floors(doc, cat), obstacles(doc, cat), startOf(doc));
};

test('there are at least five composer fixtures', () => {
    assert.ok(files.length >= 5, `found ${files.length}`);
});

for (const file of files) {
    const fixture = JSON.parse(fs.readFileSync(path.join(fixturedir, file), 'utf8'));
    test(`fixture ${file}`, () => {
        const result = run(fixture);
        const expect = fixture.expect;
        assert.equal(result.freeCount, expect.freeCount, 'freeCount');
        assert.equal(result.reachedCount, expect.reachedCount, 'reachedCount');
        assert.deepEqual(result.problems.map((p) => p.code), expect.problems, 'problems');
        let reached = 0;
        result.reached.forEach((v) => {
            reached += v;
        });
        assert.equal(reached, result.reachedCount, 'reached cells');
        if (expect.placeProblems) {
            const names = placeProblems(result, fixture.composition.places).map((p) => p.name);
            assert.deepEqual(names, expect.placeProblems, 'placeProblems');
        }
        // The mesh covers exactly the reached cells, all facing up.
        const mesh = walkMesh(result, 0);
        assert.equal(mesh.indices.length % 6, 0);
        let area = 0;
        for (let t = 0; t < mesh.indices.length; t += 3) {
            const [a, b, c] = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]].map((v) => v * 3);
            const p = mesh.positions;
            const ux = p[b] - p[a];
            const uz = p[b + 2] - p[a + 2];
            const vx = p[c] - p[a];
            const vz = p[c + 2] - p[a + 2];
            // The y of (u x v) is uz * vx - ux * vz: positive when the triangle faces up.
            const up = uz * vx - ux * vz;
            assert.ok(up > 0, 'triangle faces up');
            area += up / 2;
        }
        assert.ok(Math.abs(area - result.reachedCount * CELL * CELL) < 1e-3, `area ${area}`);
        result.problems.filter((p) => p.code === 'unreached').forEach((p) => {
            assert.ok(p.cells > 0);
            assert.equal(p.centre.length, 2);
        });
    });
}

test('a part turned 90 degrees swaps its width and depth in plan', () => {
    const doc = {levels: [{y: 0}], parts: [{type: 'table', x: 1, z: 2, w: 2, d: 0.8, rot: 90}]};
    const [box] = obstacles(doc, catalogue);
    assert.ok(Math.abs(box.min[0] - 0.6) < 1e-9 && Math.abs(box.max[0] - 1.4) < 1e-9);
    assert.ok(Math.abs(box.min[2] - 1) < 1e-9 && Math.abs(box.max[2] - 3) < 1e-9);
    assert.equal(box.min[1], 0);
    assert.ok(Math.abs(box.max[1] - 0.75) < 1e-9);
});

test('a hung sign and screen block the body band at their own height; floors are not obstacles', () => {
    const doc = {parts: [{type: 'floor', x: 0, z: 0, w: 4, d: 4}, {type: 'sign', x: 0, z: 0},
        {type: 'screen', x: 0, z: 0}]};
    const boxes = obstacles(doc, catalogue);
    assert.equal(boxes.length, 2);
    const [sign, screen] = boxes;
    assert.ok(Math.abs(sign.min[1] - 1.6) < 1e-9 && Math.abs(sign.max[1] - 2.0) < 1e-9, 'the sign is centred at 1.8 m');
    assert.ok(Math.abs(screen.min[1] - 1.15) < 1e-9 && Math.abs(screen.max[1] - 2.05) < 1e-9, 'the screen at 1.6 m');
});

test('a door leaves the floor open to 2.1 m, a window leaves boxes below the sill and above its top', () => {
    const door = obstacles({parts: [{type: 'wall', x1: 0, z1: 0, x2: 4, z2: 0, openings: [{kind: 'door', at: 2}]}]},
        catalogue);
    assert.equal(door.length, 3);
    const lintel = door.find((b) => b.min[0] > 1 && b.max[0] < 3);
    assert.ok(Math.abs(lintel.min[1] - 2.1) < 1e-9 && Math.abs(lintel.max[1] - 2.6) < 1e-9);
    const win = obstacles({parts: [{type: 'wall', x1: 0, z1: 0, x2: 0, z2: 4, openings: [{kind: 'window', at: 2}]}]},
        catalogue);
    assert.equal(win.length, 4);
    const inside = win.filter((b) => b.min[2] > 1 && b.max[2] < 3).sort((p, q) => p.min[1] - q.min[1]);
    assert.equal(inside.length, 2);
    assert.ok(Math.abs(inside[0].max[1] - 0.9) < 1e-9);
    assert.ok(Math.abs(inside[1].min[1] - 1.9) < 1e-9);
    win.forEach((b) => {
        assert.ok(Math.abs(b.max[0] - b.min[0] - 0.15) < 1e-9, 'the catalogue thickness');
    });
});

test('a start off the floor is blocked', () => {
    const doc = {levels: [{y: 0}], parts: [{type: 'floor', x: 0, z: 0, w: 2, d: 2}]};
    const result = computeWalk(floors(doc, catalogue), [], [5, 0, 5]);
    assert.deepEqual(result.problems.map((p) => p.code), ['startblocked']);
    assert.equal(result.reachedCount, 0);
});
