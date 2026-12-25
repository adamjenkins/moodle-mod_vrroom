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
 * Tests for stairs: flights found in a walk mesh, joined across a half-landing, clicks on them, where they lead.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flightsFromWalk, roomStairs, stairAt, stairTarget} from '../../runtime/builtin/amd/src/stairs.js';

/**
 * A quad as two triangles.
 *
 * @param {number[][]} c four corners in order
 * @returns {number[]}
 */
const quad = (c) => [...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]];

// Ground floor (y 0), a ramp from z 0 to z -4 rising to 2.8 (a 35° flight, 1 m wide), and the landing (y 2.8).
const ground = quad([[-3, 0, 3], [3, 0, 3], [3, 0, 0], [-3, 0, 0]]);
const ramp = quad([[0, 0, 0], [1, 0, 0], [1, 2.8, -4], [0, 2.8, -4]]);
const landing = quad([[-3, 2.8, -4], [3, 2.8, -4], [3, 2.8, -7], [-3, 2.8, -7]]);

test('a flight is found in a walk mesh: foot, head, width', () => {
    const flights = flightsFromWalk(ground.concat(ramp, landing));
    assert.equal(flights.length, 1);
    const f = flights[0];
    assert.deepEqual(f.foot.map((v) => Math.round(v * 10) / 10), [0.5, 0, 0]);
    assert.deepEqual(f.head.map((v) => Math.round(v * 10) / 10), [0.5, 2.8, -4]);
    assert.ok(Math.abs(f.width - 1) < 0.01);
});

test('a click on the flight, beside it or under it is a click on the stairs; the floor beyond is not', () => {
    const stairs = roomStairs(undefined, ground.concat(ramp, landing));
    assert.ok(stairAt(stairs, [0.5, 1.4, -2]), 'on the treads');
    assert.ok(stairAt(stairs, [1.3, 1.6, -2]), 'the rail beside it');
    assert.ok(stairAt(stairs, [0.5, 1.0, -2]), 'the underside');
    assert.equal(stairAt(stairs, [0.5, 0, -2]), null, 'the floor well below its high part');
    assert.equal(stairAt(stairs, [0.5, 2.8, -6]), null, 'the landing beyond');
    assert.equal(stairAt(stairs, [-2.5, 0, 2]), null, 'the floor far away');
    // A declared flight counts its nodes too.
    const declared = roomStairs([{name: 'main', foot: [0.5, 0, 0], head: [0.5, 2.8, -4], width: 1, nodes: ['Rail']}], null);
    assert.ok(stairAt(declared, [9, 9, 9], ['Room', 'Rail']));
});

test('up from below, down from above, towards the clicked end from part way', () => {
    const [s] = roomStairs(undefined, ground.concat(ramp, landing));
    const up = stairTarget(s, [-2, 0, 2], [0.5, 1.4, -2]);
    assert.equal(up.dir, 'up');
    assert.ok(up.goal[1] > 2.7 && up.goal[2] < -4.5, 'on the landing past the head');
    const down = stairTarget(s, [-2, 2.8, -6], [0.5, 1.4, -2]);
    assert.equal(down.dir, 'down');
    assert.ok(down.goal[1] < 0.1 && down.goal[2] > 0.5, 'on the floor past the foot');
    assert.equal(stairTarget(s, [0.5, 1.4, -2], [0.5, 2.2, -3.2]).dir, 'up');
    assert.equal(stairTarget(s, [0.5, 1.4, -2], [0.5, 0.6, -0.8]).dir, 'down');
});

test('two flights across a half-landing are one staircase', () => {
    const lower = quad([[0, 0, 0], [1, 0, 0], [1, 1.4, -2], [0, 1.4, -2]]);
    const half = quad([[0, 1.4, -2], [2.5, 1.4, -2], [2.5, 1.4, -3], [0, 1.4, -3]]);
    const upper = quad([[1.5, 1.4, -2], [2.5, 1.4, -2], [2.5, 2.8, 0], [1.5, 2.8, 0]]);
    const stairs = roomStairs(undefined, ground.concat(lower, half, upper));
    assert.equal(stairs.length, 1);
    assert.equal(stairs[0].flights.length, 2);
    assert.ok(Math.abs(stairs[0].head[1] - 2.8) < 0.01);
});

test('a short flight (both ends within reach of each other): from its foot up, from its head down', () => {
    const low = quad([[-3, 0, 3], [3, 0, 3], [3, 0, 0], [-3, 0, 0]]);
    const steps = quad([[0, 0, 0], [1, 0, 0], [1, 0.6, -1], [0, 0.6, -1]]);
    const stage = quad([[-3, 0.6, -1], [3, 0.6, -1], [3, 0.6, -4], [-3, 0.6, -4]]);
    const [s] = roomStairs(undefined, low.concat(steps, stage));
    assert.equal(stairTarget(s, [0.5, 0, 1.5], [0.5, 0.3, -0.5]).dir, 'up');
    assert.equal(stairTarget(s, [0.5, 0.6, -2], [0.5, 0.3, -0.5]).dir, 'down');
    assert.equal(stairTarget(s, [0.5, 0.3, -0.5], [0.5, 0.1, -0.2]).dir, 'down');
});

test('half way up a flight that rises exactly 2 x LEVEL, the click decides, not rounding', () => {
    // A declared flight from y 0.3 to y 1.5 (1.2 m): half way up the walker is 0.6 m (LEVEL) from both ends, and
    // 0.9 - 0.3 is 0.6000000000000001 in floating point, which made the walker "at the head" and always went down.
    for (const base of [0, 0.3, 0.7, 1.1]) {
        const [s] = roomStairs([{name: 'main', foot: [0, base, 0], head: [0, base + 1.2, -2], width: 1, nodes: []}], null);
        const walker = [0, base + 0.6, -1];
        assert.equal(stairTarget(s, walker, [0, base + 1.0, -1.6]).dir, 'up', `from y ${base}: a click above goes up`);
        assert.equal(stairTarget(s, walker, [0, base + 0.2, -0.4]).dir, 'down', `from y ${base}: a click below goes down`);
    }
});

test('bug: part way up a short slope the click decides, however near one end is in height', () => {
    const [s] = roomStairs([{foot: [0, 0, 0], head: [0, 1.4, 3.5], width: 2}], null);
    const dir = (walker, click, on = s) => stairTarget(on, walker, click).dir;
    assert.equal(dir([0, 0.9, 2.25], [0, 1.3, 3.25]), 'up');
    assert.equal(dir([0, 0.5, 1.25], [0, 0.1, 0.25]), 'down');
    // A path up a bank in Antler Road.
    const [bank] = roomStairs([{foot: [31.617, 4.356, 59.035], head: [36.178, 5.908, 58.027], width: 2}], null);
    assert.equal(dir([33.898, 4.797, 58.531], [32.301, 4.639, 58.884], bank), 'down');
    // Its ground sags under the straight line from foot to head.
    assert.equal(dir([33.37, 4.62, 58.65], [32.59, 4.46, 58.82], bank), 'down');
    // Who stands at an end, before it, past it or beside the slope, still goes to the other one from any click on it.
    [[0, 0, -0.5], [0, 0.1, 0.25], [3, 0, 2]].forEach((walker) => [0.1, 1.7, 3.4].forEach((z) =>
        assert.equal(dir(walker, [0, z * 0.4, z]), 'up', `${walker} to ${z}`)));
    [[0, 1.4, 4], [0, 1.3, 3.25], [3, 1.4, 2]].forEach((walker) => [0.1, 1.7, 3.4].forEach((z) =>
        assert.equal(dir(walker, [0, z * 0.4, z]), 'down', `${walker} to ${z}`)));
});

test('bug: on stairs that turn back, a click on the upper flight is measured on that flight', () => {
    const [s] = roomStairs([{foot: [0, 0, 0], head: [0, 1.4, -3], width: 1.2},
        {foot: [1.6, 1.4, -3], head: [1.6, 2.8, 0], width: 1.2}], null);
    assert.equal(s.flights.length, 2);
    assert.equal(stairTarget(s, [1.6, 2.1, -1.5], [1.6, 2.52, -0.6]).dir, 'up');
    assert.equal(stairTarget(s, [1.6, 2.1, -1.5], [1.6, 1.68, -2.4]).dir, 'down');
    assert.equal(stairTarget(s, [0, 0.7, -1.5], [0, 0.28, -0.6]).dir, 'down');
});

test('a long gentle street with low treads is a slope, a real staircase is not', async() => {
    const {isSlope} = await import('../../runtime/builtin/amd/src/stairs.js');
    const level = () => 0;
    // Laddertop's street: 14 degrees, its treads level. Then the gentlest staircase of the rooms that come with the plugin: 26.
    const [street] = roomStairs([{foot: [0, 0, 0], head: [0, 1.8, -7.2], width: 3}], null);
    const [stair] = roomStairs([{foot: [0, 0, 0], head: [0, 0.6, -1.22], width: 2}], null);
    // A stepped mountain path of 22 degrees.
    const [path] = roomStairs([{foot: [0, 0, 0], head: [0, 2.3, -5.7], width: 2}], null);
    assert.equal(isSlope(street, level), true);
    assert.equal(isSlope(path, level), true);
    assert.equal(isSlope(stair, level), false);
});
