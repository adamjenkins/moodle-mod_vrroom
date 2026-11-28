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
 * Tests of the Particles in a box simulation module (vrroomsim_particles/sim): the same gas in every browser, no jump at a
 * change, and readouts that read the ideal gas law (the values in the test gas's fact sheet).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/simparticles.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seeded, hashSeed, accumulate, measure, reflect, clampValues, MAX, WINDOW} from '../../sim/particles/amd/src/sim.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';

// The test gas's box (make.py sim.box size).
const SIZE = [0.596, 0.336, 0.336];
const GAS = seeded(hashSeed('x-gas-test'));

/**
 * The mean and the largest deviation of the pressure over many windows of a long run at fixed values.
 *
 * @param {number[]} values [particles, temperature, volume]
 * @returns {Object} {mean, spread (largest |p - mean| / mean)}
 */
const run = (values) => {
    const list = [];
    for (let t = WINDOW; t <= 1200; t += WINDOW) {
        list.push(measure(GAS, accumulate([0, 0, 0], values, t, SIZE), values, SIZE).pressure);
    }
    const mean = list.reduce((a, b) => a + b, 0) / list.length;
    return {mean, spread: Math.max(...list.map((p) => Math.abs(p - mean) / mean))};
};

test('the seeded gas is the same every time, and differs between exhibits', () => {
    const again = seeded(hashSeed('x-gas-test'));
    assert.deepEqual(Array.from(again.start), Array.from(GAS.start));
    assert.deepEqual(Array.from(again.w), Array.from(GAS.w));
    assert.notDeepEqual(Array.from(seeded(hashSeed('x-gas-other')).w.slice(0, 9)), Array.from(GAS.w.slice(0, 9)));
    assert.equal(hashSeed('a'), 0xe40c292c);
    assert.equal(GAS.start.length, 3 * MAX);
});

test('reflect goes back and forth between the walls', () => {
    assert.equal(reflect(0.25), 0.25);
    assert.equal(reflect(1.25), 0.75);
    assert.equal(reflect(2.25), 0.25);
    assert.equal(reflect(-0.25), 0.25);
});

test('the pressure reads the ideal gas law on average (the fact sheet\'s table), give or take the counting', () => {
    for (const [values, ideal] of [[[150, 300, 1], 100], [[150, 300, 0.5], 200], [[150, 600, 1], 200], [[300, 300, 1], 200],
        [[300, 600, 0.4], 1000]]) {
        const {mean, spread} = run(values);
        assert.ok(Math.abs(mean - ideal) / ideal < 0.03, `${values}: mean ${mean}, ideal ${ideal}`);
        assert.ok(spread < 0.25, `${values}: spread ${spread}`);
        assert.equal(measure(GAS, [0, 0, 0], values, SIZE).ideal, ideal);
    }
});

test('the mean speed is nitrogen\'s at that temperature (about 476 m/s at 300 K)', () => {
    const at300 = measure(GAS, [0, 0, 0], [150, 300, 1], SIZE).meanspeed;
    assert.ok(Math.abs(at300 - 476) / 476 < 0.05, `${at300}`);
    const at600 = measure(GAS, [0, 0, 0], [150, 600, 1], SIZE).meanspeed;
    assert.ok(Math.abs(at600 / at300 - Math.SQRT2) < 0.01, `${at600} / ${at300}`);
});

test('a change does not jump: the accumulators carry on, a smaller volume squeezes the same particles', () => {
    const before = [150, 300, 1];
    const acc = accumulate([0, 0, 0], before, 12.5, SIZE);
    // At the moment of the change the accumulators are the same, so each particle is at the same fraction of the box.
    const after = [150, 300, 0.5];
    const same = accumulate(acc, after, 0, SIZE);
    assert.deepEqual(same, acc);
    // Then the gas moves on at the new values: along x twice as many box lengths a second (the box is half as long).
    const later = accumulate(acc, after, 1, SIZE);
    const step = accumulate(acc, before, 1, SIZE);
    assert.ok(Math.abs((later[0] - acc[0]) / (step[0] - acc[0]) - 2) < 1e-9);
    assert.equal(later[1], step[1]);
});

test('a late joiner with only the record computes the same gas as one who watched all along', () => {
    // Watched: the record changed at 10 s (to 0.6 L) and at 30 s (to 450 K); each change carries the accumulators on.
    const r1 = {s: 10, acc: accumulate([0, 0, 0], [150, 300, 1], 10, SIZE), values: [150, 300, 0.6]};
    const r2 = {s: 30, acc: accumulate(r1.acc, r1.values, 20, SIZE), values: [150, 450, 0.6]};
    const watched = accumulate(r2.acc, r2.values, 17, SIZE);
    // The late joiner gets r2 through the live record (rounded as sent) and computes from it.
    const sent = decode('state', encode('state', {t: 's', m: '3d', sc: 'scene1', mic: 'off', ex: [{i: 'x-gas-test', n: 2,
        t: [47, 1, 1000], l: 0, h: -1, m: -1, v: [r2.s].concat(r2.acc, r2.values)}]})).ex[0].v;
    const joined = accumulate(sent.slice(1, 4), sent.slice(4), 17, SIZE);
    joined.forEach((v, i) => assert.ok(Math.abs(v - watched[i]) < 0.002, `${i}: ${v} vs ${watched[i]}`));
    assert.deepEqual(measure(GAS, joined, sent.slice(4), SIZE).ideal, measure(GAS, watched, r2.values, SIZE).ideal);
});

test('values are kept within the module\'s range', () => {
    assert.deepEqual(clampValues([1000, 5000, 9]), [MAX, 2000, 1]);
    assert.deepEqual(clampValues([]), [150, 300, 1]);
});
