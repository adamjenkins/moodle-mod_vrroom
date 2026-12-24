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
 * Breathing: the Checks of its fact sheet (dev-docs phenomena/facts/16-breathing.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_breathing.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, phenomenon} from './support/phenomenon.mjs';
import {GAS, LUNGS, VOLUMES, air, blood, minute} from '../../sim/phenomena/amd/src/breathing/model.js';

const {model, start} = await phenomenon('breathing');

/** What the readouts say at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.measure(model.state(model.moments(v)[id], v), v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

const QUIET = {breaths: 12, depth: 0};

/** A breath at 12 a minute goes in for 2 s and out for 3 s. */
const [IN, OUT] = [2, 3];

/** Every hundredth of a second of it, without its ends. */
const inward = Array.from({length: 199}, (_, i) => (i + 1) / 100);
const outward = Array.from({length: 299}, (_, i) => IN + (i + 1) / 100);

check('C1', '2,400 mL at rest, 2,900 mL at most', () => {
    near(air(0, QUIET).volume, 2400, 0.001);
    const most = Math.max(...[...inward, IN, ...outward].map((t) => air(t, QUIET).volume));
    near(most, 2900, 0.001);
    near(most - air(IN + OUT, QUIET).volume, 500, 0.001);
});

check('C2', 'no air flows at the start, at the turn and at the end', () => {
    [0, IN, IN + OUT].forEach((t) => near(air(t, QUIET).flow, 0, 1));
    // The flow is how fast the volume changes.
    [...inward, ...outward].forEach((t) => near(air(t, QUIET).flow,
        (air(t + 1e-4, QUIET).volume - air(t - 1e-4, QUIET).volume) / 2e-4, 0.1));
});

check('C3', 'pressure in the alveoli: below that outside while breathing in, above it while breathing out, the same at the ends', () => {
    assert.ok(inward.every((t) => air(t, QUIET).alveolar < 0));
    assert.ok(outward.every((t) => air(t, QUIET).alveolar > 0));
    [0, IN, IN + OUT].forEach((t) => near(air(t, QUIET).alveolar, 0, 1e-9));
});

check('C4', 'it is lowest, -1 mmHg, in the middle of breathing in', () => {
    const lowest = inward.reduce((best, t) => (air(t, QUIET).alveolar < air(best, QUIET).alveolar ? t : best));
    near(lowest, 1, 1e-9);
    near(air(lowest, QUIET).alveolar, -1, 0.001);
});

check('C5', 'the pressure round the lungs is always below that in them, and below that outside', () => {
    [0, ...inward, IN, ...outward, IN + OUT].map((t) => air(t, QUIET)).forEach((a) => {
        assert.ok(a.pleural < a.alveolar);
        assert.ok(a.pleural < 0);
    });
});

check('C6', 'after breathing in it is lower than at rest; lowest a little before; the pull of the lungs is strongest at the end', () => {
    near(air(0, QUIET).pleural, -4, 1e-9);
    assert.ok(air(IN, QUIET).pleural < -4);
    const all = [0, ...inward, IN, ...outward];
    const lowest = all.reduce((best, t) => (air(t, QUIET).pleural < air(best, QUIET).pleural ? t : best));
    assert.ok(lowest > 1 && lowest < IN, `lowest at ${lowest} s`);
    const pull = (t) => air(t, QUIET).alveolar - air(t, QUIET).pleural;
    assert.equal(all.reduce((best, t) => (pull(t) > pull(best) ? t : best)), IN);
});

check('C7', 'the diaphragm is lowest when the lungs are fullest, 2 cm down in a quiet breath', () => {
    const states = Array.from({length: 501}, (_, i) => model.state(i / 500, start));
    const [low, full] = ['lower', 'volume'].map((id) => states.reduce((best, s) => (s[id] > best[id] ? s : best)));
    assert.equal(low, full);
    near(low.lower, 2, 0.001);
    near(states[0].domes.right - low.domes.right, 2, 0.001);
});

check('C8', 'the right dome stands 1 cm higher than the left', () => {
    const {domes} = model.state(0, start);
    near(domes.right - domes.left, 1, 1e-9);
});

check('C9', 'three lobes right, two left; the right bronchus is the shorter', () => {
    assert.deepEqual([LUNGS.right.lobes, LUNGS.left.lobes], [3, 2]);
    assert.deepEqual([LUNGS.right.bronchus, LUNGS.left.bronchus], [2.5, 5]);
});

check('C10', '6,000 mL a minute, of which 4,200 mL reach the alveoli', () => {
    assert.deepEqual(minute(QUIET), {all: 6000, alveoli: 4200});
    near(at('rest').minute, 6, 1e-9);
    near(at('rest').reaching, 4.2, 1e-9);
});

check('C11', 'the blood is within 2 mmHg of the air after a quarter of a second', () => {
    near(blood(0).oxygen, 40, 1e-9);
    near(blood(0).carbon, 45, 1e-9);
    assert.ok(GAS.oxygen.air - blood(0.25).oxygen < 2);
    near(blood(GAS.stay).carbon, 40, 0.01);
});

check('C12', 'the four volumes make 6 L', () => {
    assert.deepEqual(VOLUMES, {residual: 1200, expiratory: 1200, tidal: 500, inspiratory: 3100});
    near(model.state(0.4, {breaths: 12, depth: 1}).volume, 6000, 0.001);
});

check('C13', 'oxygen goes from the air to the blood, carbon dioxide from the blood to the air', () => {
    // -1 is in the air, 1 in the blood; one that has arrived starts again on its own side.
    const step = 0.001;
    for (let turn = 0; turn < 1; turn += 0.01) {
        const [a, b] = [model.state(turn, start), model.state(turn + step, start)];
        a.oxygen.forEach((x, i) => assert.ok(b.oxygen[i] > x || (x > 0.9 && b.oxygen[i] < -0.9)));
        a.carbon.forEach((x, i) => assert.ok(b.carbon[i] < x || (x < -0.9 && b.carbon[i] > 0.9)));
    }
});

test('each named moment shows what its name says, in every breath and at every rate', () => {
    [12, 15, 18].forEach((breaths) => [0, 1, 7].forEach((turn) => {
        const v = {breaths, depth: 0};
        const is = (id) => model.measure(model.state(turn + model.moments(v)[id], v), v);
        assert.deepEqual([is('rest').air, is('rest').alveolar, is('rest').muscles], [0, 0, 0]);
        assert.deepEqual([is('contracts').air, is('contracts').alveolar, is('contracts').muscles], [1, 1, 1]);
        assert.deepEqual([is('flowsin').air, is('flowsin').alveolar], [1, 1]);
        near(is('full').volume, 2.9, 0.0001);
        assert.deepEqual([is('full').air, is('full').alveolar], [0, 0]);
        assert.deepEqual([is('flowsout').air, is('flowsout').alveolar, is('flowsout').muscles], [2, 2, 0]);
        near(is('cellarrives').cell, 40, 0.01);
        near(is('cellarrives').cellcarbon, 45, 0.01);
        near(is('exchanged').cell, 102.8, 0.1);
    }));
});

test('a deep breath takes the diaphragm down 5.5 cm', () => {
    near(at('full', {depth: 1}).diaphragm, 5.5, 0.001);
});
