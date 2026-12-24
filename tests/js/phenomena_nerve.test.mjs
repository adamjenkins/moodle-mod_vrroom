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
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {FIRST, TIME, ions, membrane, run, sodiumIn, speed, stretch} from '../../sim/phenomena/amd/src/nerve/model.js';
import {POTASSIUM, SODIUM, gates} from '../../sim/phenomena/amd/src/nerve/scene.js';

const {data, model, start} = await phenomenon('nerve');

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
    [[5, -60.8], [7, 35.2], [10, 39.2], [20, 40.6]].forEach(([strength, peak]) => near(highest(patch([[0, strength]])).v, peak,
        0.5));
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
        const {along} = model.state(t / TIME, start);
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

/** All strengths, with some delays. */
const SETTINGS = Array.from({length: 19}, (_, i) => Array.from({length: 25}, (__, k) => ({strength: 4 + 2 * i, delay: 2 + k / 2,
    diameter: 10}))).flat();

check('C14', 'the myelinated fibre shows no gates, only which gaps are active', async() => {
    const one = await built('nerve');
    one.at(model.moments(start).race, {});
    const names = data.parts.filter((p) => p.layer === 'race').map((p) => p.id);
    assert.deepEqual(names, ['bare', 'myelinated']);
    const swarms = one.scene.nodes.myelinated.children.filter((o) => o.isInstancedMesh);
    assert.equal(swarms.length, 2);
    // Several at the same time, as speed and duration say.
    assert.ok(swarms[1].count > 50 && swarms[1].count <= 61, `${swarms[1].count}`);
    one.scene.dispose();
});

test('a stimulus that starts no impulse changes nothing farther along', () => {
    [{strength: 4}, {strength: 8}].forEach((values) => {
        const v = Object.assign({}, start, values);
        assert.deepEqual(run(v).fires, [false, false, false]);
        for (let turn = 0; turn < 1; turn += 0.005) {
            model.state(turn, v).along.slice(1).forEach((one) => near(one.v, -65, 0.01, `${one.x} mm`));
        }
    });
    // One that comes too soon starts none either: every place has two impulses, not three.
    assert.deepEqual(run(start).fires, [true, false, true]);
    [1, 50, 90].forEach((i) => {
        const list = Array.from({length: 3200}, (_, n) => ({v: model.state(n / 3200, start).along[i].v}));
        assert.equal(spikes(list), 2);
    });
});

test('at every setting each moment shows what its title says', () => {
    SETTINGS.forEach((v) => {
        const {fires, times, list} = run(v);
        const what = JSON.stringify(v);
        const see = (id) => model.state(times[id] / TIME, v);
        assert.equal('weak' in times, !fires[0], what);
        near(see('rest').patch.v, -65, 0.01, what);
        if (!fires[0]) {
            assert.ok(fires.every((one) => !one) && list.every((one) => one.v < 0), what);
            assert.ok(see('weak').stimulus === v.strength, what);
            return;
        }
        assert.ok(times.threshold < times.rise && times.rise < times.peak && times.peak < times.fall, what);
        assert.ok(see('threshold').patch.v < -50 && see('threshold').stimulus, `${what} ${see('threshold').patch.v}`);
        assert.equal(model.measure(see('rise')).sodium, 1);
        assert.ok(see('peak').patch.v > 10 && see('peak').patch.h < 0.45, `${what} ${see('peak').patch.v} ${see('peak').patch.h}`);
        assert.equal(model.measure(see('fall')).potassium, 1);
        assert.ok(see('fall').patch.k + see('fall').patch.na > 0);
        if (times.undershoot) {
            const {patch: low, stimulus} = see('undershoot');
            assert.ok(low.v < -70 && low.n ** 4 > 0.05 && !stimulus, what);
            // Less and less, but still more than at rest.
            const later = model.state((times.undershoot + 0.1) / TIME, v).patch;
            assert.ok(later.k < low.k, what);
            assert.equal(model.measure(see('undershoot')).potassium, 2, what);
        }
        const {along} = see('half');
        const highest = along.reduce((best, one) => (one.x > 20 && one.x < 80 && one.v > best.v ? one : best), {v: -99});
        near(highest.x, 50, 3, what);
        assert.ok(along[42].blocked && along.slice(65).every((one) => Math.abs(one.v + 65) < 1), what);
        near(along[0].v, model.state(times.half / TIME, v).patch.v, 1e-9);
        assert.equal('again' in times, fires[1]);
        assert.equal('soon' in times, !fires[1]);
        if (fires[1]) {
            assert.equal(model.measure(see('again')).second, 0);
            assert.ok(see('again').patch.v > -10 && times.again > FIRST + v.delay, `${what} ${see('again').patch.v}`);
        } else {
            assert.ok(see('soon').stimulus === v.strength, what);
            assert.ok([1, 2].includes(model.measure(see('soon')).second), what);
        }
        assert.equal('third' in times, fires[2]);
        assert.ok(!fires[2] || (see('third').patch.v > -10 && times.third > 20), what);
        // Never beyond the graphs.
        assert.ok(list.every((one) => one.v > -90 && one.v < 60 && one.gna < 40 && one.gk < 40), what);
    });
});

test('the race: both start together, whatever the stimulus; at its moment the myelinated one is at the end', () => {
    for (let diameter = 2; diameter <= 20; diameter++) {
        [4, 20].forEach((strength) => {
            const v = {strength, delay: 3, diameter};
            const {race} = model.state(model.moments(v).race, v);
            assert.equal(race.myelinated[1], 100);
            near(race.bare[1], (model.moments(v).race * TIME - FIRST) * speed(diameter, 0), 1e-9);
            assert.ok(race.bare[1] < 40);
        });
    }
});

test('one slowing for all: 2000 times', () => {
    near(1 / model.rate(start) / model.real(start), 2000, 1e-6);
});

test('as many of the drawn gates are open as the calculation says, and ions pass only open channels', async() => {
    const one = await built('nerve');
    for (let t = 0; t < 8; t += 0.05) {
        const {patch: now} = model.state(t / TIME, start);
        const {na, k} = gates(now);
        const sum = (list) => list.reduce((a, b) => a + b, 0) / list.length;
        near(sum(na.map(([a]) => a)), now.m ** 3, 0.09, `slides at ${t}`);
        near(sum(na.map(([, b]) => b)), now.h, 0.09, `balls at ${t}`);
        near(sum(k), now.n ** 4, 0.09, `potassium at ${t}`);
        one.at(t / TIME, {});
        const [sodium, potassium] = one.scene.nodes.ions.children;
        [[sodium, 39, na.map(([a, b]) => Math.min(a, b))], [potassium, 40, k]].forEach(([swarm, from,
            list]) => list.forEach((wide, i) => {
            for (let j = 0; j < 3; j++) {
                const size = swarm.instanceMatrix.array[(from + 3 * i + j) * 16];
                assert.ok(wide ? size <= 1 : size === 0, `${i} at ${t}`);
            }
        }));
    }
    assert.equal(new Set(SODIUM.map(([a]) => a)).size + new Set(POTASSIUM).size, 12);
    one.scene.dispose();
});

test('sodium goes in and potassium out through the channels, and both graphs show the same time', async() => {
    const one = await built('nerve');
    const heights = (id, from) => Array.from({length: 18}, (_, i) => {
        const {array} = one.scene.nodes.ions.children[id].instanceMatrix;
        return [array[(from + i) * 16], array[(from + i) * 16 + 13]];
    });
    const {times} = run(start);
    [[0, 39, times.rise, -1], [1, 40, times.fall, 1]].forEach(([id, from, t, side]) => {
        one.at(t / TIME, {});
        const before = heights(id, from);
        one.at((t + 0.01) / TIME, {});
        const moved = heights(id, from).map(([size, y], i) => [size, y - before[i][1]]).filter(([size, d]) => size > 0.2
            && Math.abs(d) < 0.1);
        assert.ok(moved.length > 1 && moved.every(([, d]) => d * side > 0), JSON.stringify(moved));
    });
    one.scene.dispose();
});

/** Every pair of strength and delay that the sliders offer. */
const offered = (id) => {
    const {min, max, step} = data.params.find((p) => p.id === id);
    return Array.from({length: Math.round((max - min) / step) + 1}, (_, i) => min + i * step);
};

test('reading 2 and 4: at every pair offered there is a stimulus, and "too soon" is said only where a shorter delay fails too',
    () => {
    const wrong = [];
    offered('strength').forEach((strength) => {
        if (!strength) {
            wrong.push('strength 0 is no stimulus');
        }
        let worked = null;
        offered('delay').forEach((delay) => {
            const {fires, times} = run({strength, delay, diameter: 10});
            worked = fires[1] ? worked ?? delay : worked;
            if ('soon' in times && worked !== null) {
                wrong.push(`${strength} after ${delay} ms, though it works after ${worked}`);
            }
        });
    });
    assert.deepEqual(wrong, []);
});

test('reading 3: a stimulus stopped at the threshold starts an impulse, one stopped a little earlier does not', () => {
    // A stimulus that ends early: the same one taken away again from then on.
    const stopped = (strength, end) => membrane({until: 9, pulses: Array.from({length: 9}, (_, k) => [{at: FIRST + k, strength},
        {at: end + k, strength: -strength}]).flat()});
    const wrong = offered('strength').filter((strength) => strength > 8).flatMap((strength) => {
        const {threshold} = run({strength, delay: 14, diameter: 10}).times;
        return [[0, 1], [-0.02, 0]].filter(([off, wanted]) => spikes(stopped(strength, threshold + off)) !== wanted)
            .map(([off]) => `${strength}: stopped ${off} ms from the threshold`);
    });
    assert.deepEqual(wrong, []);
});

check('C15', 'reading 11: the impulse on its way has the height and the foot that the cable gives it', () => {
    const list = Array.from({length: 3200}, (_, n) => model.state(n / 3200, Object.assign({}, start, {delay: 14})).along[50]);
    near(Math.max(...list.map((one) => one.v)), 25.5, 0.5, 'peak');
    near(Math.min(...list.map((one) => one.v)), -74.7, 0.5, 'lowest');
    const {along} = at('half', {delay: 14});
    const front = along.findLastIndex((one) => one.v >= 0);
    [[6, 2.7, 1.5], [10, 0.3, 0.3]].forEach(([ahead, above, off]) => near(along[front + ahead].v + 65, above, off,
        `${ahead} mm ahead`));
});

check('C16', 'reading 9: a stretch of myelin is drawn 100 times as long as the fibre is thick', async() => {
    [[2, 0.2], [10, 1], [20, 2]].forEach(([diameter, wanted]) => near(stretch(diameter), wanted, 1e-9));
    const one = await built('nerve');
    [2, 3, 10, 19, 20].forEach((diameter) => {
        one.at(model.moments({strength: 20, delay: 3, diameter}).race, {diameter});
        const [sleeves, gaps] = one.scene.nodes.myelinated.children.filter((o) => o.isInstancedMesh);
        near(sleeves.count, Math.ceil(100 / stretch(diameter) - 1e-6), 0);
        const middle = (i) => sleeves.instanceMatrix.array[16 * i + 12];
        near((middle(1) - middle(0)) / 0.018, stretch(diameter), 1e-3);
        assert.ok(gaps.count >= 55 && gaps.count <= 62 || stretch(diameter) * 60 > 100, `${diameter}: ${gaps.count}`);
    });
    one.scene.dispose();
});

test('reading 5: why the second stimulus fails: blocked channels while nothing helps, then a voltage below rest', () => {
    const seen = [0, 0, 0];
    SETTINGS.filter((v) => v.strength >= 10).forEach((v) => {
        const {list, second} = run(v);
        const one = list[Math.round((FIRST + v.delay) / 0.01)];
        seen[second]++;
        assert.ok(second !== 1 || one.h < 0.35, `${JSON.stringify(v)} blocked: ${one.h}`);
        // Still below rest, or potassium channels still open.
        assert.ok(second !== 2 || (one.h > 0.32 && one.v < -67), `${JSON.stringify(v)} ${one.h} ${one.v}`);
        assert.ok(second !== 2 || v.strength < 12 || one.gk > 1.2 * list[0].gk, `${JSON.stringify(v)} ${one.gk}`);
    });
    assert.ok(seen.every((n) => n > 5), `${seen}`);
});

test('reading 1: at the electrode the peak grows with the stimulus, farther along it does not', () => {
    const top = (strength, i) => Math.max(...Array.from({length: 600}, (_, n) => model.state(n / 3200, {strength, delay: 14,
        diameter: 10}).along[i].v));
    assert.ok(top(40, 0) > top(10, 0) + 5);
    near(top(40, 20), top(10, 20), 0.5);
});

test('second reading: "too soon" is shown as the second stimulus begins, with the blocked zone still at the electrode', () => {
    const late = SETTINGS.filter((v) => 'soon' in run(v).times).filter((v) => {
        const after = run(v).times.soon - FIRST - v.delay;
        return after < 0.05 || after > 0.1;
    });
    assert.equal(late.length, 0, `${late.length} settings, the first ${JSON.stringify(late[0])}`);
    assert.ok(at('soon', {strength: 20, delay: 2}).along[0].blocked);
});
