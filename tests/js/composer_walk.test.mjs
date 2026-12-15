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
 * A fixture's expect block may give freeCount, reachedCount, problems (codes of the walk's and the stairs' problems,
 * compared sorted), placeProblems (names), settledApproaches (name => the approach settleSeats() gives that seat),
 * settledPlaceProblems (names, after settleSeats()), reachedLevels (sorted indices of the levels with a reached cell) and
 * flightsReached (how many flights have a reached cell). A key that is absent is not asserted.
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
import {floors, obstacles, computeWalk, walkMesh, placeProblems, CELL, surfaces, railings, stairsOf, stairProblems,
    layerY, STEPUP, LANDING, RAIL_T, RAIL_H, settleSeats} from '../../amd/src/composer_walk-lazy.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixturedir = path.join(here, '..', 'fixtures', 'composer');
// The model-*.json fixtures are an uploaded model's (composer_model.test.mjs), not compositions.
const files = fs.readdirSync(fixturedir).filter((f) => f.endsWith('.json') && !f.startsWith('model-')).sort();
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
    return computeWalk(surfaces(doc, cat), obstacles(doc, cat), startOf(doc));
};

/**
 * The number of reached cells of a layer.
 *
 * @param {Object} layer A layer of computeWalk()'s result.
 * @returns {number}
 */
const reachedIn = (layer) => {
    let count = 0;
    layer.reached.forEach((v) => {
        count += v;
    });
    return count;
};

/**
 * Whether two numbers are within 1e-6 of each other.
 *
 * @param {number} a
 * @param {number} b
 * @returns {boolean}
 */
const close = (a, b) => Math.abs(a - b) < 1e-6;

/**
 * The plain stairs-up room of the stage 2 tests: an 8 x 10 ground floor, a floor over its north half on level 1 at
 * y 3, and a flight between them at (4, 4.5) rising along +z.
 *
 * @param {Object} [changes] Fields to change on the flight.
 * @returns {Object} The composition.
 */
const stairsRoom = (changes = {}) => ({
    levels: [{name: 'ground', y: 0}, {name: 'upstairs', y: 3}],
    parts: [
        {type: 'floor', level: 0, x: 4, z: 5, w: 8, d: 10, rot: 0},
        {type: 'floor', level: 1, x: 4, z: 7.5, w: 8, d: 5, rot: 0},
        Object.assign({type: 'stairs', level: 0, to: 1, x: 4, z: 4.5, rot: 0, w: 1.2}, changes),
    ],
    places: [{kind: 'start', name: 'start', position: [2, 0, 1], yaw: 180}],
});

test('there are at least five composer fixtures', () => {
    assert.ok(files.length >= 5, `found ${files.length}`);
});

for (const file of files) {
    const fixture = JSON.parse(fs.readFileSync(path.join(fixturedir, file), 'utf8'));
    test(`fixture ${file}`, () => {
        const result = run(fixture);
        const expect = fixture.expect;
        const doc = fixture.composition;
        if (expect.freeCount !== undefined) {
            assert.equal(result.freeCount, expect.freeCount, 'freeCount');
        }
        if (expect.reachedCount !== undefined) {
            assert.equal(result.reachedCount, expect.reachedCount, 'reachedCount');
        }
        if (expect.problems !== undefined) {
            const codes = [...result.problems, ...stairProblems(doc, catalogueOf(fixture), result)].map((p) => p.code);
            assert.deepEqual(codes.sort(), [...expect.problems].sort(), 'problems');
        }
        let reached = 0;
        result.layers.forEach((layer) => {
            reached += reachedIn(layer);
        });
        assert.equal(reached, result.reachedCount, 'reached cells');
        if (expect.placeProblems !== undefined) {
            const names = placeProblems(result, doc.places).map((p) => p.name);
            assert.deepEqual(names, expect.placeProblems, 'placeProblems');
        }
        const settled = settleSeats(result, doc.places);
        if (expect.settledApproaches !== undefined) {
            Object.entries(expect.settledApproaches).forEach(([name, approach]) => {
                assert.deepEqual(settled.find((p) => p.name === name).approach, approach, `settled approach of ${name}`);
            });
        }
        if (expect.settledPlaceProblems !== undefined) {
            assert.deepEqual(placeProblems(result, settled).map((p) => p.name), expect.settledPlaceProblems,
                'settledPlaceProblems');
        }
        if (expect.reachedLevels !== undefined) {
            const levels = result.layers.filter((l) => l.kind === 'level' && reachedIn(l) > 0).map((l) => l.level);
            assert.deepEqual(levels.sort((a, b) => a - b), expect.reachedLevels, 'reachedLevels');
        }
        if (expect.flightsReached !== undefined) {
            const flights = result.layers.filter((l) => l.kind === 'flight' && reachedIn(l) > 0).length;
            assert.equal(flights, expect.flightsReached, 'flightsReached');
        }
        // The mesh covers exactly the reached cells, all facing up.
        const mesh = walkMesh(result);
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

test('a prop blocks with its pack\'s box, turned with its rot, and a rug (obstacle false) does not', () => {
    const cat = Object.assign({}, catalogue, {props: [
        {key: 'rooms/sofa', size: [2.2, 0.82, 0.92], obstacle: true, seats: []},
        {key: 'rooms/rug', size: [2, 0.012, 1.4], obstacle: false, seats: []}]});
    const doc = {levels: [{y: 0}], parts: [{type: 'prop', prop: 'rooms/sofa', x: 1, z: 2, rot: 90},
        {type: 'prop', prop: 'rooms/rug', x: 0, z: 0, rot: 0}, {type: 'prop', prop: 'rooms/gone', x: 3, z: 3, rot: 0}]};
    const boxes = obstacles(doc, cat);
    assert.equal(boxes.length, 1);
    const [box] = boxes;
    assert.ok(Math.abs(box.min[0] - 0.54) < 1e-9 && Math.abs(box.max[0] - 1.46) < 1e-9, `x ${box.min[0]}..${box.max[0]}`);
    assert.ok(Math.abs(box.min[2] - 0.9) < 1e-9 && Math.abs(box.max[2] - 3.1) < 1e-9, `z ${box.min[2]}..${box.max[2]}`);
    assert.ok(Math.abs(box.max[1] - 0.82) < 1e-9);
});

test('a hung sign and screen block the body band at their own height; floors are not obstacles', () => {
    const doc = {parts: [{type: 'floor', x: 0, z: 0, w: 4, d: 4}, {type: 'sign', x: 0, z: 0},
        {type: 'screen', x: 0, z: 0}]};
    const all = obstacles(doc, catalogue);
    // The floor is there only as its own level's slab (an obstacle to other surfaces, never to its own level).
    assert.deepEqual(all.filter((b) => b.owner !== undefined).map((b) => b.owner), ['level:0']);
    const boxes = all.filter((b) => b.owner === undefined);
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

test('one-level rooms: surfaces() and stage 1\'s floors() give the same walk floor', () => {
    files.forEach((file) => {
        const fixture = JSON.parse(fs.readFileSync(path.join(fixturedir, file), 'utf8'));
        const doc = fixture.composition;
        if ((doc.parts || []).some((p) => p.type === 'stairs') || (doc.levels || []).length > 1) {
            return;
        }
        const cat = catalogueOf(fixture);
        const a = computeWalk(surfaces(doc, cat), obstacles(doc, cat), startOf(doc));
        const b = computeWalk(floors(doc, cat), obstacles(doc, cat), startOf(doc));
        assert.equal(a.freeCount, b.freeCount, file);
        assert.equal(a.reachedCount, b.reachedCount, file);
        assert.deepEqual(Array.from(a.reached), Array.from(b.reached), file);
        assert.deepEqual(a.problems, b.problems, file);
        assert.equal(railings(doc, cat).length, 0, `${file}: no railings on the ground`);
    });
});

test('a flight rising 3.0 m has 17 risers of 0.1765, a going of 0.3 and is 5.1 m long', () => {
    const doc = {levels: [{y: 0}, {y: 3}], parts: [{type: 'floor', x: 0, z: 0, w: 4, d: 4},
        {type: 'stairs', level: 0, to: 1, x: 0, z: 0, rot: 0, w: 1.2}]};
    const [f] = stairsOf(doc, catalogue);
    assert.equal(f.index, 0);
    assert.equal(f.part, 1);
    assert.equal(f.n, 17);
    assert.ok(Math.abs(f.rise - 3 / 17) < 1e-9 && Math.abs(f.rise - 0.1765) < 1e-4, `riser ${f.rise}`);
    assert.ok(f.rise >= 0.15 && f.rise <= 0.18);
    assert.equal(f.going, 0.3);
    assert.ok(close(f.len, 5.1), `len ${f.len}`);
    assert.deepEqual(f.axis, [0, 1]);
    assert.ok(close(f.foot[0], 0) && close(f.foot[1], -2.55), 'foot');
    assert.ok(close(f.head[0], 0) && close(f.head[1], 2.55), 'head');
    assert.equal(f.y0, 0);
    assert.equal(f.y1, 3);
    assert.ok(close(f.rect.min[0], -0.6) && close(f.rect.max[0], 0.6), 'rect across');
    assert.ok(close(f.rect.min[1], -2.55) && close(f.rect.max[1], 2.55), 'rect along');
    // Turned 90, it rises along +x and its footprint turns with it.
    const [g] = stairsOf({levels: doc.levels, parts: [{type: 'stairs', level: 0, to: 1, x: 0, z: 0, rot: 90, w: 1.2}]},
        catalogue);
    assert.deepEqual(g.axis, [1, 0]);
    assert.ok(close(g.rect.min[0], -2.55) && close(g.rect.max[1], 0.6), 'turned rect');
    // Its steps: 17 boxes standing on the ground, the last one's top at the upper level.
    const steps = obstacles(doc, catalogue).filter((b) => b.owner === 'flight:0');
    assert.equal(steps.length, 17);
    steps.forEach((b, i) => {
        assert.equal(b.min[1], 0);
        assert.ok(close(b.max[1], (i + 1) * 3 / 17), `step ${i} top`);
        assert.equal(b.part, 1);
    });
});

test('an upper floor loses the stairwell, in its surface and in its slabs', () => {
    const doc = {levels: [{y: 0}, {y: 3}], parts: [
        {type: 'floor', level: 0, x: 0, z: 0, w: 8, d: 8},
        {type: 'floor', level: 1, x: 0, z: 0, w: 8, d: 8},
        {type: 'stairs', level: 0, to: 1, x: 0, z: 0, rot: 0, w: 1.2},
    ]};
    const list = surfaces(doc, catalogue);
    assert.deepEqual(list.map((s) => s.id), ['level:0', 'level:1', 'flight:0']);
    const upper = list[1];
    assert.equal(upper.y, 3);
    assert.equal(upper.rects.length, 4);
    const hole = {min: [-0.6, -2.55], max: [0.6, 2.55]};
    let area = 0;
    upper.rects.forEach((r) => {
        area += (r.max[0] - r.min[0]) * (r.max[1] - r.min[1]);
        const overlap = r.min[0] < hole.max[0] - 1e-9 && r.max[0] > hole.min[0] + 1e-9
            && r.min[1] < hole.max[1] - 1e-9 && r.max[1] > hole.min[1] + 1e-9;
        assert.ok(!overlap, `a piece overlaps the stairwell: ${JSON.stringify(r)}`);
    });
    assert.ok(close(area, 64 - 1.2 * 5.1), `area ${area}`);
    // The ground keeps its whole floor (the flight stands on it).
    assert.equal(list[0].rects.length, 1);
    const slabs = obstacles(doc, catalogue).filter((b) => b.owner && b.owner.startsWith('level:'));
    assert.equal(slabs.filter((b) => b.owner === 'level:0').length, 1);
    const upperslabs = slabs.filter((b) => b.owner === 'level:1');
    assert.equal(upperslabs.length, 4);
    upperslabs.forEach((b) => {
        assert.ok(close(b.min[1], 2.9) && close(b.max[1], 3), 'a slab 0.1 m thick below the level');
    });
});

test('railings guard an upper level\'s open edges and the flight\'s sides, but not the flight\'s head', () => {
    const doc = stairsRoom();
    const rails = railings(doc, catalogue);
    rails.forEach((r) => assert.equal(r.kind, 'rail'));
    const edges = rails.filter((r) => r.part === -1);
    const sides = rails.filter((r) => r.part === 2);
    assert.equal(edges.length + sides.length, rails.length);
    edges.forEach((r) => {
        assert.ok(close(r.min[1], 3) && close(r.max[1], 3 + RAIL_H), 'a level rail stands on the level');
        const thin = Math.min(r.max[0] - r.min[0], r.max[2] - r.min[2]);
        assert.ok(close(thin, RAIL_T), 'RAIL_T thick');
    });
    // The open east edge (x 8) has one rail along its whole length, just inside the edge.
    const east = edges.filter((r) => close(r.max[0], 8) && close(r.min[0], 8 - RAIL_T));
    assert.equal(east.length, 1);
    assert.ok(close(east[0].min[2], 5) && close(east[0].max[2], 10), 'merged along the edge');
    // The stairwell's sides (x 3.4 and 4.6, z 5 to 7.05) are guarded from the floor beside them.
    assert.ok(edges.some((r) => close(r.min[0], 3.4 - RAIL_T) && close(r.max[0], 3.4) && close(r.max[2], 7.05)),
        'west side of the stairwell');
    assert.ok(edges.some((r) => close(r.min[0], 4.6) && close(r.max[0], 4.6 + RAIL_T) && close(r.max[2], 7.05)),
        'east side of the stairwell');
    // No level rail crosses the head edge (z 7.05, x 3.4 to 4.6), where the flight comes up.
    edges.forEach((r) => {
        const acrosshead = r.min[2] < 7.05 + 1e-6 && r.max[2] > 7.05 - 1e-6 && r.min[0] < 4.6 - 1e-6 && r.max[0] > 3.4 + 1e-6;
        assert.ok(!acrosshead, `a rail at the flight's head: ${JSON.stringify(r)}`);
    });
    // The flight's sides: one box per step on each side, from the step's top up RAIL_H.
    assert.equal(sides.length, 2 * 17);
    sides.forEach((r, i) => {
        const step = Math.floor(i / 2);
        assert.ok(close(r.min[1], (step + 1) * 3 / 17) && close(r.max[1], (step + 1) * 3 / 17 + RAIL_H));
        assert.ok(close(r.max[0] - r.min[0], RAIL_T));
    });
    // All railings are obstacles, with no owner.
    const boxes = obstacles(doc, catalogue).filter((b) => b.kind === 'rail');
    assert.equal(boxes.length, rails.length);
    boxes.forEach((b) => assert.equal(b.owner, undefined));
});

test('a walker steps between layers that meet within STEPUP, and not further', () => {
    /**
     * Two side-by-side level surfaces, the second raised.
     *
     * @param {number} up How far the second is above the first.
     * @returns {Array<Object>}
     */
    const surfacesAt = (up) => [
        {id: 'level:0', kind: 'level', level: 0, y: 0, rects: [{min: [0, 0], max: [2, 1]}]},
        {id: 'level:1', kind: 'level', level: 1, y: up, rects: [{min: [2, 0], max: [4, 1]}]},
    ];
    const joined = computeWalk(surfacesAt(STEPUP), [], [1, 0, 0.5]);
    assert.deepEqual(joined.problems, []);
    assert.equal(joined.reachedCount, joined.freeCount);
    assert.equal(joined.reachedCount, 80 * 20);
    const apart = computeWalk(surfacesAt(STEPUP + 0.05), [], [1, 0, 0.5]);
    assert.equal(apart.reachedCount, 40 * 20);
    assert.deepEqual(apart.problems.map((p) => [p.code, p.cells, p.level]), [['unreached', 800, 1]]);
});

test('the flight joins the ground at its foot and the upper level at its head', () => {
    const doc = stairsRoom();
    const result = run({composition: doc, catalogue: 'default'});
    assert.deepEqual(result.problems, []);
    assert.deepEqual(result.layers.map((l) => [l.id, reachedIn(l) > 0]),
        [['level:0', true], ['level:1', true], ['flight:0', true]]);
    // The ground under the flight is not floor; the flight's ramp is.
    const ground = result.layers[0];
    const i = Math.floor((4 - result.origin[0]) / CELL);
    const k = Math.floor((4.5 - result.origin[1]) / CELL);
    assert.equal(ground.free[k * result.cols + i], 0);
    assert.equal(result.layers[2].reached[k * result.cols + i], 1);
    assert.ok(Math.abs(layerY(result.layers[2], 4, 4.5) - 1.5) < 1e-9, 'half way up');
    // The walk mesh's ramp quads slope from the ground to the upper level.
    const mesh = walkMesh(result, 0.01);
    const ys = [];
    for (let v = 1; v < mesh.positions.length; v += 3) {
        ys.push(mesh.positions[v]);
    }
    assert.ok(Math.min(...ys) === 0 && Math.abs(Math.max(...ys) - 3) < 1e-6, 'the mesh spans both levels');
    assert.ok(ys.some((y) => y > 1 && y < 2), 'the ramp is there');
    assert.deepEqual(stairProblems(doc, catalogue, result), []);
    // Places upstairs are checked against the upper level, not the ground below it.
    assert.deepEqual(placeProblems(result, [{kind: 'spot', name: 'up', position: [6, 3, 8.5]},
        {kind: 'spot', name: 'wrongheight', position: [6, 1.5, 8.5]}]).map((p) => p.name), ['wrongheight']);
});

test('a flight whose head lands on no floor has no landing at its head', () => {
    const doc = stairsRoom();
    doc.parts.splice(1, 1);
    const result = run({composition: doc, catalogue: 'default'});
    assert.deepEqual(stairProblems(doc, catalogue, result), [{code: 'stairlanding', name: 'stairs_1', end: 'head'}]);
    // Moved so its foot is at the ground's edge, the foot has no landing either.
    const edge = stairsRoom({z: 2.55});
    const second = run({composition: edge, catalogue: 'default'});
    assert.deepEqual(stairProblems(edge, catalogue, second).map((p) => p.end), ['foot']);
    assert.ok(LANDING > 0);
});

test('a flight rising exactly 1.2 m is refused, and so is one that does not rise', () => {
    const doc = {levels: [{y: 0}, {y: 1.2}], parts: [{type: 'floor', level: 0, x: 0, z: 0, w: 10, d: 10},
        {type: 'floor', level: 1, x: 0, z: 0, w: 10, d: 10}, {type: 'stairs', level: 0, to: 1, x: 0, z: 0, rot: 0, w: 1.2}],
    places: []};
    const result = computeWalk(surfaces(doc, catalogue), obstacles(doc, catalogue), [-4, 0, -4]);
    const codes = stairProblems(doc, catalogue, result).map((p) => p.code);
    assert.ok(codes.includes('stairexact'), codes.join());
    const bad = {levels: [{y: 0}, {y: 3}], parts: [{type: 'stairs', level: 1, to: 0, x: 0, z: 0},
        {type: 'stairs', level: 0, to: 5, x: 0, z: 0}]};
    assert.deepEqual(stairProblems(bad, catalogue, computeWalk([], [], null)),
        [{code: 'stairbadlevels', name: 'stairs_1'}, {code: 'stairbadlevels', name: 'stairs_2'}]);
    assert.deepEqual(stairsOf(bad, catalogue), []);
});
