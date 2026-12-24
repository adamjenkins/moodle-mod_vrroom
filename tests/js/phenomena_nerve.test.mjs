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
 * The nerve impulse: the Checks of its fact sheet (dev-docs phenomena/facts/19-nerve-impulse.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_nerve.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, phenomenon} from './support/phenomenon.mjs';
import {ions, membrane, sodiumIn, speed} from '../../sim/phenomena/amd/src/nerve/model.js';

const {model, start} = await phenomenon('nerve');

/** The state at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.state(model.moments(v)[id], v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

const COLD = 6.3;

/** One patch after pulses [[at, strength], ...]. */
const patch = (pulses, warm = COLD, until = 30) => membrane({warm, until, step: 0.005,
    pulses: pulses.map(([from, strength]) => ({at: from, strength}))});

const highest = (list, id = 'v') => list.reduce((best, one) => (one[id] > best[id] ? one : best));

/** How often the voltage goes up through 0. */
const spikes = (list) => list.filter((one, i) => i && one.v >= 0 && list[i - 1].v < 0).length;

check('C1', 'at rest nothing happens', () => {
    patch([]).forEach((one) => near(one.v, -65, 0.1));
});

check('C2', 'all or nothing: 5 gives no spike, 7, 10 and 20 give nearly the same', () => {
    [[5, -60.8], [7, 35.2], [10, 39.2], [20, 40.6]].forEach(([strength, peak]) => near(highest(patch([[0, strength]])).v, peak, 0.5));
});

check('C3', 'the threshold is 6.90 at 6.3 degrees and 8.88 at 18.5', () => {
    [[COLD, 6.9], [18.5, 8.88]].forEach(([warm, wanted]) => {
        let [low, high] = [5, 12];
        while (high - low > 0.005) {
            const middle = (low + high) / 2;
            if (spikes(patch([[0, middle]], warm))) {
                high = middle;
            } else {
                low = middle;
            }
        }
        near(high, wanted, 0.05);
    });
});

check('C4', 'first the voltage peaks, then the sodium conductance, then the potassium conductance', () => {
    const list = patch([[0, 10]]);
    [['v', 2.5], ['gna', 2.61], ['gk', 4.06]].forEach(([id, t]) => near(highest(list, id).t, t, 0.02, id));
    near(highest(list, 'gna').gna, 31.5, 0.1);
    near(highest(list, 'gk').gk, 12.5, 0.1);
});

check('C5', 'the undershoot goes to -76.2', () => {
    const list = patch([[0, 10]]);
    near(Math.min(...list.map((one) => one.v)), -76.2, 0.3);
});

check('C6', 'sodium that comes in: 3.9 picomoles at 18.5 degrees, 14.4 at 6.3', () => {
    near(sodiumIn(patch([[0, 20]], 18.5)), 3.9, 0.1);
    near(sodiumIn(patch([[0, 20]], COLD)), 14.4, 0.1);
});

check('C7', 'two pulses of 15: one spike when 10 ms apart, two when 15', () => {
    assert.equal(spikes(patch([[0, 15], [10, 15]], COLD, 40)), 1);
    assert.equal(spikes(patch([[0, 15], [15, 15]], COLD, 40)), 2);
});

check('C8', 'two pulses of 40: one spike when 7 ms apart, two when 8', () => {
    assert.equal(spikes(patch([[0, 40], [7, 40]], COLD, 40)), 1);
    assert.equal(spikes(patch([[0, 40], [8, 40]], COLD, 40)), 2);
});

check('C9', '3.7 picomoles are 22,300 ions on a square micrometre', () => {
    near(ions(3.7), 22300, 223);
});

check('C10', 'at the peak sodium flows in and potassium out', () => {
    const {patch: now} = at('peak');
    assert.ok(now.na < 0 && now.k > 0);
    assert.ok(model.state(0.3, start).along.every((one) => one.na <= 0 && one.k >= 0));
});

check('C11', 'what cannot be excited is behind the front, never before it', () => {
    let seen = 0;
    for (let t = 1; t < 12; t += 0.1) {
        const {along} = model.state(t / 30 * 0.82, start);
        // The front: the foremost place where the voltage is above rest by 20 mV.
        const front = along.reduce((far, one, i) => (one.v > -45 ? i : far), -1);
        if (front >= 0) {
            const shut = along.map((one, i) => ({i, shut: one.h < 0.3})).filter((one) => one.shut);
            assert.ok(shut.every((one) => one.i <= front), `ahead of the front at ${t} ms`);
            seen += shut.length;
        }
    }
    assert.ok(seen > 100);
});

check('C12', 'thick myelinated fibres run at 70 m/s or more, thin bare ones at 2.5 or less', () => {
    [12, 16, 20].forEach((d) => assert.ok(speed(d, 1) >= 70));
    [0.2, 1, 1.5].forEach((d) => assert.ok(speed(d, 0) <= 2.5));
});

check('C13', '18.8 m/s in the squid axon, twice that at four times the diameter; 72 and 120 with myelin', () => {
    near(speed(476, 0), 18.8, 1e-9);
    near(speed(4 * 476, 0), 37.6, 1e-9);
    near(speed(12, 1), 72, 1e-9);
    near(speed(20, 1), 120, 1e-9);
});

check('C14', 'the myelinated view shows no potassium gate', () => {
    ['rise', 'peak', 'fall'].forEach((id) => {
        assert.equal(at(id, {myelin: 1}).gates.potassium, null);
        assert.ok(at(id).gates.potassium > 0);
    });
});

test('the named moments follow each other and show what their names say', () => {
    const list = Object.values(model.moments(start));
    assert.ok(list.every((x, i) => !i || x > list[i - 1]), list.join(' '));
    near(at('rest').patch.v, -65, 0.1);
    assert.ok(at('peak').patch.v > 25);
    const read = (id) => model.measure(at(id), start);
    assert.equal(read('rise').sodium, 1);
    assert.equal(read('fall').potassium, 2);
    assert.ok(at('undershoot').patch.v < -70);
    // Too soon: no second impulse. Much later: a new one.
    const {along} = at('second');
    assert.ok(along[0].v < 0);
    assert.ok(at('third').patch.v > 25);
    const {race} = at('race');
    assert.ok(race.on && race.myelinated === 1);
    near(race.bare, speed(10, 0) / speed(10, 1), 1e-9);
});

test('a weak stimulus gives no impulse at any time', () => {
    const v = Object.assign({}, start, {strength: 5});
    for (let turn = 0; turn < 0.82; turn += 0.002) {
        assert.ok(model.state(turn, v).patch.v < -50);
    }
});
