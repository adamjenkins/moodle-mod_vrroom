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
 * Driven pendulums: the Checks of its fact sheet (dev-docs phenomena/facts/14-resonance.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_resonance.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WALLS, built, check, contrast, phenomenon} from './support/phenomenon.mjs';
import {BAR, G, LENGTHS, QUALITY, damping, driven, own, steady} from '../../sim/phenomena/amd/src/resonance/model.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createKit} = await import('../../sim/phenomena/amd/src/kit.js');
const {create} = await import('../../sim/phenomena/amd/src/resonance/scene.js');

const {model, start} = await phenomenon('resonance');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const DEG = 180 / Math.PI;
const W = own(0.5);
const LOSS = damping(20);
/** The worked example: length, swing in mm with the bar at 5 mm, swing in swings of the bar, lag. */
const TABLE = [[0.3, 12.5, 2.49, 4.3], [0.4, 24.5, 4.9, 11.3], [0.45, 45.6, 9.12, 24.2], [0.5, 100, 20, 90],
    [0.55, 43.8, 8.76, 151.2], [0.6, 23.9, 4.79, 163.3], [0.7, 12.3, 2.46, 170.1]];
/** Every setting there is. */
const ALL = LENGTHS.flatMap((_, driver) => QUALITY.map((__, damped) => ({driver, damped})));
/** As the room rounds a moment. */
const rounded = (turn) => Math.round(turn * 1e6) / 1e6;

/** The same pendulum added up from moment to moment, with a mass: m x'' = m w0^2 (s - x) - m G x'. */
const stepped = (until, {w0, w, loss, bar, mass}) => {
    const h = 0.001;
    const change = (t, [x, v]) => [v, (mass * w0 * w0 * (bar * Math.sin(w * t) - x) - mass * loss * v) / mass];
    let s = [0, 0];
    for (let i = 0; i < Math.round(until / h); i++) {
        const on = (d, k) => s.map((x, n) => x + d[n] * k);
        const d1 = change(i * h, s);
        const d2 = change((i + 0.5) * h, on(d1, h / 2));
        const d3 = change((i + 0.5) * h, on(d2, h / 2));
        const d4 = change((i + 1) * h, on(d3, h));
        s = s.map((x, n) => x + h / 6 * (d1[n] + 2 * d2[n] + 2 * d3[n] + d4[n]));
    }
    return s;
};

check('C1', 'how far each swings in the end', () => {
    assert.deepEqual(LENGTHS, TABLE.map(([length]) => length));
    TABLE.forEach(([length, mm, times]) => {
        const end = steady(own(length), W, LOSS);
        near(end.times * 5, mm, mm * 0.01, `${length}`);
        near(end.times, times, times * 0.01, `${length}`);
    });
    // The exhibit's bar goes 3 mm to each side: 60 mm for the matching one.
    near(model.measure(model.state(rounded(model.moments(start).middle), start)).size4, 60, 0.6);
});

check('C2', 'how far each lags behind in the end', () => {
    const o = model.measure(model.state(0, start));
    TABLE.forEach(([length, , , lag], i) => near(o[`lag${i + 1}`], lag, 1, `${length}`));
});

check('C3', 'driven at its own beat, a pendulum lags by a quarter, whatever the damping', () => {
    [0.05, LOSS, 1, 3].forEach((loss) => near(steady(W, W, loss).lag * DEG, 90, 1e-9));
});

check('C4', 'and it swings Q times as far as the bar', () => {
    [5, 10, 20].forEach((quality) => near(steady(W, W, damping(quality)).times, quality, 1e-9));
});

check('C5', 'driven very slowly, it goes with the bar', () => {
    const {times, lag} = steady(W, 1e-4, LOSS);
    near(times, 1, 1e-6);
    near(lag, 0, 1e-4);
});

check('C6', 'in the end all swing at the beat of the bar', () => {
    LENGTHS.forEach((length) => {
        const x = (t) => driven(t, {w0: own(length), w: W, loss: LOSS, bar: BAR})[0];
        // The times it passes its middle on the way to the front, after 100 s.
        const passes = [];
        for (let t = 100; passes.length < 4; t += 0.001) {
            if (x(t) < 0 && x(t + 0.001) >= 0) {
                passes.push(t);
            }
        }
        near((passes[3] - passes[0]) / 3, 1.4187, 0.001, `${length}`);
    });
    near(model.measure(model.state(0, start)).beat, 1.4187, 0.0001);
});

check('C7', 'the longer, the more it lags', () => {
    ALL.forEach((v) => {
        const {all} = model.state(0, v);
        all.slice(1).forEach((p, i) => assert.ok(p.lag > all[i].lag));
    });
});

check('C8', 'the one whose length matches swings widest', () => {
    // With more damping than the exhibit offers, a neighbour can swing as wide.
    LENGTHS.forEach((_, i) => QUALITY.forEach((__, damped) => {
        const v = {driver: i, damped};
        assert.equal(model.measure(model.state(0, v)).widest, i);
        const {all} = model.state(model.moments(v).steady, v);
        assert.ok(all.every((p, k) => k === i || p.size < all[i].size));
    }));
});

check('C9', 'twice the damping, half the swing at resonance', () => {
    near(steady(W, W, LOSS).times / steady(W, W, 2 * LOSS).times, 2, 1e-9);
});

check('C10', 'the mass of the bob changes nothing', () => {
    [0.005, 0.5].forEach((mass) => [0.45, 0.5].forEach((length) => {
        const how = {w0: own(length), w: W, loss: LOSS, bar: BAR};
        const [x, v] = stepped(12, Object.assign({mass}, how));
        const mine = driven(12, how);
        near(mine[0], x, 1e-8);
        near(mine[1], v, 1e-7);
    }));
});

check('C11', 'however it starts, after 60 s it is the same swing', () => {
    LENGTHS.forEach((length) => {
        const how = {w0: own(length), w: W, loss: LOSS, bar: BAR};
        const size = steady(how.w0, W, LOSS).times * BAR;
        for (let t = 60; t < 62; t += 0.05) {
            near(driven(t, Object.assign({x: size / 2, v: 0.01}, how))[0], driven(t, how)[0], 0.01 * size, `${length}`);
        }
    });
});

check('C12', 'the matching one has 63 percent of its swing after 9 s', () => {
    const {all} = model.state(9.03 / model.real(start), start);
    const [x, v] = driven(9.03, {w0: W, w: W, loss: LOSS, bar: BAR});
    near(Math.hypot(x, v / W) / all[3].end, 0.63, 0.02);
    // Within the last swing it was never wider than that, and hardly less.
    near(all[3].size / all[3].end, 0.63, 0.05);
});

check('C13', 'no string ever leans by 15 degrees in the end', () => {
    ALL.forEach((v) => LENGTHS.forEach((length) => {
        const {times, lag} = steady(own(length), own(LENGTHS[v.driver]), damping(QUALITY[v.damped]));
        // The bob from the bar, both swinging: the longest it gets.
        const lean = Math.hypot(times * Math.cos(lag) - 1, times * Math.sin(lag)) * BAR / length * DEG;
        assert.ok(lean < 15, `${lean} ${JSON.stringify([v, length])}`);
    }));
});

test('nor on the way there', () => {
    ALL.filter((v) => v.damped === 0).forEach((v) => {
        for (let turn = 0; turn < 1; turn += 0.0005) {
            model.state(turn, v).all.forEach((p) => assert.ok(Math.abs(p.lean) * DEG < 15));
        }
    });
});

test('each named moment shows what its name says', () => {
    const at = (id) => model.state(rounded(model.moments(start)[id]), start);
    assert.ok(at('start').all.every((p) => p.x === 0));
    // At first all swing about equally: the widest not twice the narrowest.
    const early = at('early').all.map((p) => p.size);
    assert.ok(Math.max(...early) < 4 * Math.min(...early), early.join(' '));
    // After 20 s the matching one is ahead, with every setting, and one sees it.
    ALL.forEach((v) => {
        const {all} = model.state(rounded(model.moments(v).leads), v);
        assert.ok(all.every((p, k) => k === v.driver || p.size < 0.96 * all[v.driver].size), JSON.stringify(v));
    });
    at('steady').all.forEach((p) => near(p.size, p.end, 0.05 * p.end, `${p.length}`));
    // The bar in its middle, going to the right: the matching one is at the left, the shortest near its middle, the longest too.
    const s = at('middle');
    near(s.bar, 0, 1e-5);
    near(s.all[3].x, -s.all[3].end, 0.01 * s.all[3].end);
    [0, 6].forEach((i) => assert.ok(Math.abs(s.all[i].x) < 0.25 * s.all[i].end));
});

test('when the bar stops, nothing jumps, and all have come to rest before the next run', () => {
    const v = start;
    const stop = (model.real(v) - 45) / model.real(v);
    const [a, b] = [stop - 1e-7, stop + 1e-7].map((turn) => model.state(turn, v).all.map((p) => p.x));
    a.forEach((x, i) => near(x, b[i], 1e-5));
    model.state(1 - 1e-9, v).all.forEach((p) => assert.ok(p.size < 0.0005));
    assert.ok(G > 9.8);
});

test('the swing to each side is as far as the pendulum really goes, and never jumps', () => {
    ALL.forEach((v) => {
        const round = 2 * Math.PI / own(LENGTHS[v.driver]);
        const all = model.real(v);
        let before = null;
        for (let t = 0; t < all; t += 0.05) {
            const {all: now} = model.state(t / all, v);
            now.forEach((p, i) => {
                assert.ok(p.size >= Math.abs(p.x) - 1e-9);
                // 0.05 s is at most a fifth of a quarter swing: from rest, no step is larger than the pendulum's own way.
                const was = before ? before[i].size : p.size;
                assert.ok(Math.abs(p.size - was) < 0.4 * Math.max(p.size, was) + 1e-4, `${t} ${i}`);
            });
            before = now;
        }
        // Around the stop of the bar, too: against the largest distance of many looks.
        [2.9, 6, all - 45 - 0.01, all - 45 + 0.01, all - 44.5].forEach((t) => model.state(t / all, v).all.forEach((p, i) => {
            let most = 0;
            for (let back = 0; back <= round; back += 0.004) {
                most = Math.max(most, Math.abs(model.state((t - back) / all, v).all[i].x));
            }
            near(p.size, most, 0.0002, `${JSON.stringify(v)} ${t} ${i}`);
        }));
    });
});

test('once settled all keep the beat of the bar, whatever is chosen; left alone each has its own', () => {
    ALL.forEach((v) => {
        const all = model.real(v);
        const round = 2 * Math.PI / own(LENGTHS[v.driver]);
        const at = (t) => model.state(t / all, v).all;
        at(50).forEach((p, i) => near(at(50 + round)[i].x, p.x, 0.03 * p.end + 1e-5));
        LENGTHS.forEach((length, i) => {
            const own2 = 2 * Math.PI / Math.sqrt(own(length) ** 2 - damping(QUALITY[v.damped]) ** 2 / 4);
            const [a, b] = [at(all - 40)[i].x, at(all - 40 + own2)[i].x];
            near(b, a * Math.exp(-damping(QUALITY[v.damped]) * own2 / 2), 1e-9);
        });
    });
});

test('the ring stays round the string of the matching pendulum', async () => {
    const parent = new THREE.Group();
    const made = await create(THREE, {parent, kit: createKit(THREE), words: {}});
    ALL.forEach((values) => {
        const v = Object.assign({}, start, values);
        for (let turn = 0; turn < 1; turn += 0.003) {
            made.draw(model.state(rounded(turn), v), v);
            parent.updateMatrixWorld(true);
            const string = made.nodes.strings.children[v.driver];
            const ring = made.nodes.match.children[0];
            const along = new THREE.Vector3(0, -1, 0).applyQuaternion(string.getWorldQuaternion(new THREE.Quaternion()));
            const from = ring.getWorldPosition(new THREE.Vector3()).sub(string.getWorldPosition(new THREE.Vector3()));
            const beside = from.clone().addScaledVector(along, -from.dot(along)).length();
            assert.ok(beside < 0.001, `${beside} m beside it: ${JSON.stringify(values)}, ${turn}`);
        }
    });
    made.dispose();
});

test('what is thin can be told from a light wall and from a dark one', async() => {
    const one = await built('resonance');
    [...one.scene.nodes.strings.children, one.scene.nodes.reach.children[0]].forEach(({material}) => WALLS.forEach((wall) =>
        assert.ok(contrast(material.color.getHex(), wall) > 2.5, `${material.color.getHexString()} on ${wall.toString(16)}`)));
    one.scene.dispose();
});
