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
 * Tests of where a model room's start goes by default (mod_vrroom/composer_floor largestFloor(), DESIGN-room-composer.md
 * "Stage 3 follow-ups" 2): the middle of the largest connected free floor of a walk result. The walk results here are
 * written by hand (0.5 m cells, origin 0), so each expected point is worked out in its test's comment.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/composer_floor.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {largestFloor} from '../../amd/src/composer_floor-lazy.js';

/**
 * A hand-made walk result of 0.5 m cells from the origin, one layer unless the plan gives more.
 *
 * @param {Array<Array<number|null|Array<number|null>>>} plan Rows (z) of cells (x): a free surface's height, null for
 *     none, or an array of heights (several layers, highest first; null for a layer that is not free).
 * @returns {Object} A result shaped as modelWalk()'s.
 */
const result = (plan) => {
    const rows = plan.length;
    const cols = plan[0].length;
    const layers = Math.max(1, ...plan.flat().map((v) => (Array.isArray(v) ? v.length : 1)));
    const heights = new Float32Array(cols * rows * layers).fill(NaN);
    const free = new Uint8Array(cols * rows * layers);
    plan.forEach((row, k) => row.forEach((value, i) => {
        (Array.isArray(value) ? value : [value]).forEach((h, l) => {
            if (h !== null) {
                heights[(k * cols + i) * layers + l] = h;
                free[(k * cols + i) * layers + l] = 1;
            }
        });
    }));
    return {cell: 0.5, origin: [0, 0], cols, rows, layers, heights, free, reached: new Uint8Array(cols * rows * layers),
        freeCount: free.reduce((a, b) => a + b, 0), reachedCount: 0, problems: [{code: 'startblocked'}]};
};

test('the start goes on the larger of two free floors, in its middle', () => {
    // Columns 0-1 (6 cells at y 0) and columns 3-7 (15 cells at y 1), with column 2 not free between them. The larger
    // group's cell centres are x 1.75..3.75 (mean 2.75) and z 0.25..1.25 (mean 0.75); the cell under (2.75, 0.75) is
    // i 5, k 1, in the group.
    const _ = null;
    const walk = result([
        [0, 0, _, 1, 1, 1, 1, 1],
        [0, 0, _, 1, 1, 1, 1, 1],
        [0, 0, _, 1, 1, 1, 1, 1],
    ]);
    const floor = largestFloor(walk, 0.05);
    assert.deepEqual(floor.position, [2.75, 1, 0.75]);
    assert.equal(floor.count, 15);
    assert.equal(floor.area, 3.75);
});

test('the smaller floor is not chosen though it comes first, and the order of the groups does not matter', () => {
    // The same two floors the other way round: the larger (15 cells at y 0) first, then the smaller (6 cells at y 1).
    const _ = null;
    const walk = result([
        [0, 0, 0, 0, 0, _, 1, 1],
        [0, 0, 0, 0, 0, _, 1, 1],
        [0, 0, 0, 0, 0, _, 1, 1],
    ]);
    // Centres x 0.25..2.25 (mean 1.25), z mean 0.75.
    assert.deepEqual(largestFloor(walk, 0.05).position, [1.25, 0, 0.75]);
});

test('floors side by side are two groups when their heights differ by more than a step', () => {
    // No gap, but a 1 m rise between column 1 and column 2: the walk does not join them, so neither does the start.
    const walk = result([
        [0, 0, 1, 1, 1],
        [0, 0, 1, 1, 1],
    ]);
    const floor = largestFloor(walk, 0.05);
    assert.equal(floor.count, 6);
    assert.deepEqual(floor.position, [1.75, 1, 0.5]);
});

test('a floor under another is a group of its own, and the larger one is chosen', () => {
    // Two layers: a 3 x 2 upper floor at y 3 over part of a 4 x 2 ground at y 0 (8 cells). The ground is larger.
    const _ = null;
    const walk = result([
        [[3, 0], [3, 0], [3, 0], [_, 0]],
        [[3, 0], [3, 0], [3, 0], [_, 0]],
    ]);
    const floor = largestFloor(walk, 0.05);
    assert.equal(floor.count, 8);
    // Centres x mean 1, z mean 0.5: the cell under it is i 2, k 1, whose ground surface is in the group.
    assert.deepEqual(floor.position, [1, 0, 0.5]);
});

test('a ring of floor puts the start on the ring, nearest its middle', () => {
    // A 3 x 3 ring round a cell with no floor: its middle (0.75, 0.75) is off the floor, so the start goes to the first
    // cell nearest it (the one in front of it, i 1, k 0, centre 0.75, 0.25).
    const _ = null;
    const walk = result([
        [0, 0, 0],
        [0, _, 0],
        [0, 0, 0],
    ]);
    const floor = largestFloor(walk, 0.05);
    assert.equal(floor.count, 8);
    assert.deepEqual(floor.position, [0.75, 0, 0.25]);
});

test('a walk with no free floor, or no walk, has no largest floor', () => {
    const _ = null;
    assert.equal(largestFloor(result([[_, _], [_, _]]), 0.05), null);
    assert.equal(largestFloor(null), null);
    assert.equal(largestFloor({cell: 0.5, origin: [0, 0], cols: 0, rows: 0, layers: 4, heights: new Float32Array(0),
        free: new Uint8Array(0)}), null);
});
