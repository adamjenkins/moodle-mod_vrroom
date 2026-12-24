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
 * The canal lock: the Checks of its fact sheet (dev-docs phenomena/facts/12-canal-lock.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_canallock.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, phenomenon} from './support/phenomenon.mjs';
import {BOAT, HOLE, LEAF, LOCK, fills, left} from '../../sim/phenomena/amd/src/canallock/model.js';

const {read} = await import('../../sim/phenomena/amd/src/sim.js');
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createKit} = await import('../../sim/phenomena/amd/src/kit.js');
const {create} = await import('../../sim/phenomena/amd/src/canallock/scene.js');

const {model, start} = await phenomenon('canallock');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const set = (values) => Object.assign({}, start, values);
/** As the room rounds a moment. */
const at = (id, values = {}) => model.state(Math.round(model.moments(set(values))[id] * 1e6) / 1e6, set(values));
const cycle = (values = {}, steps = 4000) => Array.from({length: steps}, (_, i) => model.state(i / steps, set(values)));
const TRIES = [0, 1].flatMap((way) => [1.8, 2.4, 3.6].flatMap((rise) => [0.1, 0.3, 0.6].map((opening) => ({way, rise, opening}))));
const AREA = 49.5;
/** Worked by hand: one thing after the other, each for so many seconds of the truth. */
const hands = (list, values = {}) => {
    let [v, turn] = [set(Object.assign({byhand: 1}, values)), 0];
    return list.map(([change, seconds]) => {
        const next = model.limit(Object.assign({}, v, change), v);
        turn = model.rebase(turn, v, next);
        v = next;
        const before = model.state(turn, v);
        // It is shown 15 times faster than it is.
        turn += seconds * model.rate(v) / 15;
        return {v, before, s: model.state(turn, v), o: model.measure(model.state(turn, v), v)};
    });
};

check('C1', 'the worked example fills in 192 s', () => {
    near(LOCK.length * LOCK.wide, AREA, 1e-9);
    near(fills(AREA, 2.4, 0.3), 192.4, 0.5);
    near(model.measure(at('paddles', {way: 1}), set({way: 1})).time, 192.4, 0.5);
});

check('C2', "the book's lock, in feet", () => near(fills(1600, 16, 8, 8.02 ** 2 / 2), 332.5, 0.5));

check('C3', 'after half the time it is three quarters full', () => {
    near(2.4 - left(2.4, fills(AREA, 2.4, 0.3) / 2, 0.3), 1.8, 1e-9);
    [[48, 1.05], [56, 1.2], [96, 1.8], [144, 2.25], [192.4, 2.4]].forEach(([t, risen]) =>
        near(2.4 - left(2.4, t, 0.3), risen, 0.01, `${t} s`));
});

check('C4', 'half full after 0.293 of the time', () => {
    const all = fills(AREA, 2.4, 0.3);
    near(left(2.4, 0.293 * all, 0.3), 1.2, 0.001);
});

check('C5', 'filling and emptying through the same paddles take equally long', () => {
    // By hand: from empty to full, and from full to empty, seen from the levels alone.
    const time = (change, first, done) => {
        for (let seconds = 1; seconds < 500; seconds++) {
            const all = hands([...first, [change, seconds]]);
            if (done(all[all.length - 1].s)) {
                return seconds;
            }
        }
        return null;
    };
    const up = time({toppaddles: 1}, [], (s) => s.level > 2.3999);
    const down = time({toppaddles: 0, bottompaddles: 1}, [[{toppaddles: 1}, 900], [{toppaddles: 0}, 1]], (s) => s.level < 0.0001);
    // The paddles in the ground are half the opening: twice the time.
    near(up, 2 * down, 5);
    near(down, 192, 3);
});

check('C6', 'twice the opening, half the time', () => near(fills(AREA, 2.4, 0.3) / fills(AREA, 2.4, 0.6), 2, 1e-9));

check('C7', 'four times the rise, twice the time', () => near(fills(AREA, 3.6, 0.3) / fills(AREA, 0.9, 0.3), 2, 1e-9));

check('C8', 'no gate moves while the water stands differently on its sides', () => {
    TRIES.forEach((v) => {
        const all = cycle(v);
        all.forEach((s) => {
            assert.ok(s.topgate === 0 || Math.abs(s.rise - s.level) < 0.001);
            assert.ok(s.bottomgates === 0 || Math.abs(s.level) < 0.001);
        });
        assert.ok(all.some((s) => s.topgate === 1) && all.some((s) => s.bottomgates === 1));
    });
    // By hand too: pushed, it stays shut, and opens once the levels are equal.
    const [pushed, filling, full] = hands([[{topgate: 1}, 5], [{toppaddles: 1}, 100], [{}, 500]]);
    assert.deepEqual([pushed.o.topgate, filling.o.topgate, full.o.topgate], [2, 2, 1]);
    assert.equal(pushed.s.topgate, 0);
});

check('C9', 'never paddles or gates open at both ends', () => {
    TRIES.forEach((v) => cycle(v).forEach((s) => {
        assert.ok(!((s.ground || s.gated) && s.bottom));
        assert.ok(!(s.topgate && s.bottomgates));
        assert.ok(!(s.topgate && s.bottom) && !(s.bottomgates && s.ground));
    }));
    const [, both] = hands([[{toppaddles: 1}, 50], [{bottompaddles: 1}, 1]]);
    assert.deepEqual([both.v.toppaddles, both.v.bottompaddles], [1, 0]);
    const [, other] = hands([[{bottomgates: 1}, 5], [{toppaddles: 1}, 1]]);
    assert.deepEqual([other.v.toppaddles, other.v.bottomgates], [0, 1]);
});

check('C10', 'the boat goes up or down by the whole rise', () => {
    TRIES.forEach((v) => {
        const [first, last] = [model.state(0, set(v)), at('after', v)];
        near(last.floats - first.floats, (v.way ? -1 : 1) * v.rise, 1e-9);
        // Never a jump: it passes a gate only where the water is level.
        cycle(v).reduce((a, b) => {
            assert.ok(Math.abs(a.floats - b.floats) < 0.05, `${a.floats} ${b.floats}`);
            return b;
        });
    });
});

check('C11', 'the shut leaves meet upstream of their hinges', () => {
    near(LEAF, 1.157, 0.0005);
    near(LEAF * Math.sin(LOCK.mitre * Math.PI / 180), 0.357, 0.0005);
});

check('C12', 'a boat going up takes more water than one going down, by twice what it pushes away', () => {
    const [up, down] = [0, 1].map((way) => model.measure(model.state(0, set({way})), set({way})).water);
    near(up - down, 2 * BOAT.water, 1e-9);
    near(up, 138.8, 0.05);
    near(down, 98.8, 0.05);
});

check('C13', 'the order, up and down', () => {
    [['enters', 'shut', 'paddles', 'covered', 'level', 'opens', 'leaves', 'after'],
        ['enters', 'shut', 'paddles', 'cill', 'level', 'opens', 'leaves', 'after']].forEach((order, way) => TRIES
        .filter((v) => v.way === way).forEach((v) => {
            const all = model.moments(set(v));
            assert.deepEqual(Object.entries(all).sort((a, b) => a[1] - b[1]).map(([id]) => id), order);
        }));
    // And what the names say is so.
    [0, 1].forEach((way) => {
        const [near1, far1] = way ? ['topgate', 'bottomgates'] : ['bottomgates', 'topgate'];
        const paddles = (s) => (way ? s.bottom : s.ground);
        assert.equal(at('enters', {way})[near1], 1);
        near(at('shut', {way})[near1], 0, 1e-6);
        assert.ok(!paddles(at('shut', {way})) && paddles(at('paddles', {way})));
        near(at('level', {way}).level, way ? 0 : 2.4, 1e-9);
        assert.equal(at('level', {way})[far1], 0);
        assert.equal(at('shut', {way})[near1], 0);
        assert.equal(at('after', {way})[far1], 0);
        near(at('opens', {way})[far1], 0.5, 1e-3);
        assert.equal(at('leaves', {way})[far1], 1);
        near(at('after', {way})[far1], 0, 1e-6);
        assert.ok(!paddles(at('after', {way})));
    });
    const cill = at('cill', {way: 1});
    assert.ok(cill.level < cill.cill && cill.cill - cill.level < 0.2);
});

test('the boat lies clear of the ledge and of the leaves', () => {
    const {boat} = at('paddles');
    assert.ok(boat - BOAT.length / 2 > LOCK.cill);
    assert.ok(boat + BOAT.length / 2 < LOCK.length - LEAF);
    assert.ok(LOCK.under > BOAT.draught);
});

/** Every rise with some openings, both ways. */
const ALL = [0, 1].flatMap((way) => Array.from({length: 19}, (_, i) => 1.8 + i * 0.1).flatMap((rise) => [0.1, 0.3, 0.6]
    .map((opening) => ({way, rise, opening}))));

test('the paddle in the ground is first; that in the gate opens only half full and under water', () => {
    ALL.forEach((v) => cycle(v, 1500).forEach((s) => {
        if (s.gated) {
            assert.ok(s.ground && s.level > s.rise / 2 && s.level > s.cill + HOLE.middle + HOLE.half, JSON.stringify(v));
        }
        assert.equal(model.measure(s).gatepaddles, s.gated);
    }));
    ALL.filter((v) => !v.way).forEach((v) => assert.deepEqual([at('paddles', v).gated, at('covered', v).gated], [0, 1]));
});

test('what is called shut says shut, what is called level is level, at every setting', () => {
    ALL.forEach((v) => {
        const [near1, far1] = v.way ? ['topgate', 'bottomgates'] : ['bottomgates', 'topgate'];
        const says = (id) => model.measure(at(id, v));
        assert.deepEqual([says('shut')[near1], says('paddles')[near1], says('after')[far1]], [0, 0, 0], JSON.stringify(v));
        assert.deepEqual([says('level')[near1], says('level')[far1]], [0, 0], JSON.stringify(v));
        near(says('level').level, v.way ? 0 : v.rise, 1e-9);
        assert.deepEqual([says('enters')[near1], says('opens')[far1], says('leaves')[far1]], [1, 1, 1]);
        const paddles = says('after');
        assert.deepEqual([paddles.toppaddles, paddles.gatepaddles, paddles.bottompaddles], [0, 0, 0]);
    });
});

test('by hand: the wrong order can be done, and is named', () => {
    const [early, later, full] = hands([[{gatepaddles: 1}, 20], [{toppaddles: 1}, 230], [{topgate: 1}, 900]]);
    assert.deepEqual([early.o.gatepaddles, later.o.gatepaddles, full.o.gatepaddles], [2, 1, 1]);
    // The jet runs as the upper water alone presses it: with the same strength until the water covers it.
    near(early.before.flow, 0.6 * 0.15 * Math.sqrt(2 * 9.80665 * 0.65), 1e-6);
    near(early.s.flow, early.before.flow, 1e-6);
    // What is reckoned for the level is what has come through: added up step by step.
    [{gatepaddles: 1}, {toppaddles: 1, gatepaddles: 1}, {toppaddles: 1}].forEach((change) => {
        const v = set(Object.assign({byhand: 1}, change));
        let level = 0;
        const step = 0.05;
        const all = model.real(v) * 0.9;
        for (let t = 0; t < all * 0.95; t += step) {
            const off = 2.4 - level;
            level += step * 0.6 * 0.15 * Math.sqrt(2 * 9.80665) * ((v.toppaddles ? Math.sqrt(off) : 0)
                + (v.gatepaddles ? Math.sqrt(Math.min(off, 0.65)) : 0)) / AREA;
        }
        near(model.state(Math.ceil(all * 0.95 / step) * step / model.real(v), v).level, level, 0.003, JSON.stringify(change));
    });
});

test('by hand: the water holds a gate shut only while it stands higher on one side', () => {
    [1.8, 2.4, 3.6].forEach((rise) => [0.1, 0.3, 0.6].forEach((opening) => {
        [[{toppaddles: 1, topgate: 1}, 'full', 'topgate'], [{gatepaddles: 1, topgate: 1}, 'full', 'topgate'],
            [{bottompaddles: 1, bottomgates: 1}, 'empty', 'bottomgates']].forEach(([change, id, gate]) => {
            const v = Object.assign({byhand: 1, rise, opening}, change);
            const s = at(id, v);
            near(s.level, id === 'full' ? rise : 0, 1e-6);
            assert.equal(model.measure(s)[gate], 1, JSON.stringify(v));
            for (let turn = 0; turn < 1.5; turn += 0.01) {
                const now = model.state(turn, set(v));
                const off = gate === 'topgate' ? now.rise - now.level : now.level;
                assert.equal(model.measure(now)[gate] === 2, off >= 1e-3, `${turn}`);
            }
        });
    }));
});

test('on its way the boat touches nothing', async () => {
    const parent = new THREE.Group();
    const made = await create(THREE, {parent, kit: createKit(THREE), words: {}});
    const {boat, topgate, bottomgates, beams, toppaddles, gatepaddles, bottompaddles, cill, ground, marker, culvert} = made.nodes;
    const boxes = (node) => {
        const list = [];
        node.traverse((o) => o.isMesh && o.visible && list.push(new THREE.Box3().setFromObject(o)));
        return list;
    };
    // Each leg of the table under it all is far below; the ground's blocks are boxes.
    [0, 1].forEach((way) => [1.8, 2.4, 3.6].forEach((rise) => {
        const v = set({way, rise});
        for (let turn = 0; turn < 1; turn += 0.004) {
            const s = model.state(turn, v);
            // While a gate swings the boat lies still, well away from it (another test).
            if ((s.topgate > 0 && s.topgate < 1) || (s.bottomgates > 0 && s.bottomgates < 1)) {
                continue;
            }
            made.draw(s, v);
            parent.updateMatrixWorld(true);
            const hull = boxes(boat).map((box) => box.expandByScalar(-1e-5));
            [topgate, bottomgates, beams, toppaddles, gatepaddles, bottompaddles, cill, ground, marker, culvert].forEach((node) =>
                boxes(node).forEach((box) => assert.ok(!hull.some((one) => one.intersectsBox(box)),
                    `${Object.keys(made.nodes).find((id) => made.nodes[id] === node)} at ${turn}, way ${way}, rise ${rise}`)));
        }
    }));
    made.dispose();
});

test('one round goes over into the next, and by hand the water never jumps', () => {
    TRIES.forEach((v) => near(model.state(1 - 1e-9, set(v)).level, model.state(0, set(v)).level, 1e-6));
    const all = hands([[{toppaddles: 1}, 40], [{toppaddles: 0}, 1000], [{bottompaddles: 1}, 30], [{bottompaddles: 0}, 1000]]);
    all.slice(1).forEach(({before}, i) => near(before.level, all[i].s.level, 1e-6));
    // Shut, it stays.
    near(all[1].s.level, all[0].s.level, 1e-4);
    assert.ok(all[2].s.level < all[1].s.level);
});

test('by hand with all shut nothing runs: no time is told, and the speed is the usual one', () => {
    [1.8, 2.4, 3.6].forEach((rise) => [{}, {topgate: 1}, {bottomgates: 1}].forEach((change) => [0, 0.45, 0.9].forEach((turn) => {
        const out = read(model, turn, set(Object.assign({byhand: 1, rise}, change)));
        assert.deepEqual([out.faster, out.time], [15, null]);
    })));
    ['toppaddles', 'gatepaddles', 'bottompaddles'].forEach((id) => {
        const out = read(model, 0.2, set({byhand: 1, [id]: 1}));
        assert.ok(out.faster === 15 && out.time > 100, id);
    });
});
