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
 * The differential: the Checks of its fact sheet (dev-docs phenomena/facts/10-differential.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_differential.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {CAR, SHAFT, TEETH, cone, contacts, gears, locked, other, paths, turning, vectors}
    from '../../sim/phenomena/amd/src/differential/model.js';
import {TOOTH, bevel} from '../../sim/phenomena/amd/src/differential/scene.js';

const {model, start} = await phenomenon('differential');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const set = (values) => Object.assign({}, start, values);
const at = (id, values = {}) => {
    const v = set(values);
    const s = model.state(model.moments(v)[id], v);
    return Object.assign({s}, model.measure(s, v));
};
/** The states of one cycle. */
const cycle = (values = {}, steps = 3600) => Array.from({length: steps}, (_, i) => model.state(i / steps, set(values)));

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Settings at their ends. */
const TRIES = [1, 7].flatMap((speed) => [5, 25].flatMap((radius) => [0, 1].flatMap((side) => [0, 1]
    .map((ice) => ({speed, radius, side, ice})))));

check('C1', 'the wheels together are always twice as fast as the case', () => {
    TRIES.forEach((v) => cycle(v, 500).forEach((s) => near((s.speeds.left + s.speeds.right) / 2, s.speeds.carrier, 1e-9)));
    // The gears' own way of saying it: what one side gear gains on the case, the other loses, by the spider gears between them.
    cycle().forEach((s) => near(s.turned.left - s.turned.carrier, s.turned.carrier - s.turned.right, 1e-9));
});

check('C2', 'case 4 and one wheel 1 make the other 7', () => {
    assert.equal(other(4, 1), 7);
    assert.equal(gears(1, 7).carrier, 4);
});

check('C3', 'straight on, the spider gears stand still on their pins', () => {
    const {s} = at('straight');
    assert.equal(s.speeds.spider, 0);
    assert.equal(s.speeds.left, s.speeds.right);
    assert.equal(s.speeds.left, s.speeds.carrier);
});

check('C4', 'the worked example of a left turn', () => {
    const o = at('steady');
    [['left', 147.2], ['right', 171.1], ['carrier', 159.2], ['pinion', 636.6]].forEach(([id, wanted]) =>
        near(o[id], wanted, 0.1, id));
    near(o.right / o.left, 1.162, 0.0005);
    near(o.s.speeds.spider, 1.875, 0.0005);
});

check('C5', 'in a left turn the left wheel is the slower one, in a right turn the right one, by the same amounts', () => {
    [5, 10, 25].forEach((radius) => {
        const [left, right] = [0, 1].map((side) => turning(5, radius, side));
        assert.ok(left.left < left.right && right.left > right.right);
        assert.deepEqual([left.left, left.right], [right.right, right.left]);
    });
    
});

check('C6', 'with the case held, one wheel forward turns the other backward', () => {
    TRIES.forEach((v) => {
        const {s} = at('held', v);
        assert.ok(s.speeds.left > 0);
        near(s.speeds.carrier, 0, 1e-9);
        near(s.speeds.left, -s.speeds.right, 1e-9);
    });
});

check('C7', 'both wheels get the same torque, on the ice too', () => {
    TRIES.forEach((v) => cycle(v, 500).filter((s) => !s.locked).forEach((s) => assert.equal(s.torque.left, s.torque.right)));
    const o = at('ice');
    assert.deepEqual([o.lefttorque, o.righttorque], [0, 0]);
    near(at('steady').lefttorque, 200, 1e-9);
});

check('C8', 'the power put in comes out at the wheels', () => {
    const o = at('steady');
    near(o.s.power.shaft, 6667, 1);
    near(o.leftpower, 3083, 1);
    near(o.rightpower, 3583, 1);
    TRIES.forEach((v) => cycle(v, 500).forEach((s) => near(s.power.left + s.power.right, s.power.shaft, 1e-6)));
});

check('C9', 'forward: the tops move forward, and the pinion turns counter-clockwise seen from behind', () => {
    const all = vectors(at('straight').s.speeds);
    // Forward is +x, up +z: the way the top of each goes.
    ['left', 'right', 'carrier', 'ring'].forEach((id) => assert.ok(cross(all[id], [0, 0, 1])[0] > 0, id));
    // From behind, left is at the left hand: counter-clockwise, the top goes to the left (+y).
    assert.ok(cross(all.pinion, [0, 0, 1])[1] > 0);
    // The ring gear is at the pinion's left, and its front edge goes down.
    assert.ok(contacts(at('straight').s.speeds)[0].centres[1][1] > 0);
    assert.ok(cross(all.ring, [1, 0, 0])[2] < 0);
});

check('C10', 'where two gears meet, both move alike', () => {
    cycle({}, 200).forEach((s) => {
        const list = contacts(s.speeds);
        assert.equal(list.length, 5);
        list.forEach(({gears: pair, point, centres, turning: spins}) => {
            const [a, b] = [0, 1].map((i) => cross(spins[i], point.map((x, k) => x - centres[i][k])));
            a.forEach((x, k) => near(x, b[k], 1e-9, pair.join(' and ')));
        });
    });
    // It is no empty truth: they do move there.
    assert.ok(contacts(at('steady').s.speeds).every(({point, centres, turning: spins}) => Math.hypot(...cross(spins[0],
        point.map((x, k) => x - centres[0][k]))) > 1));
});

check('C11', 'with the lock on, wheels and case turn alike', () => {
    TRIES.forEach((v) => {
        const {s} = at('lock', v);
        assert.ok(s.locked);
        assert.deepEqual([s.speeds.left, s.speeds.right, s.speeds.spider], [s.speeds.carrier, s.speeds.carrier, 0]);
    });
    assert.deepEqual([locked(3).left, locked(3).right], [3, 3]);
});

test('the shapes: gear ratio 4, and the pitch cones', () => {
    assert.equal(TEETH.ring / TEETH.pinion, 4);
    [[11, 44, 14.04], [44, 11, 75.96], [16, 24, 33.69], [24, 16, 56.31]].forEach(([a, b, deg]) => near(cone(a, b), deg, 0.005));
    assert.deepEqual([CAR.wheel, CAR.track, SHAFT], [0.3, 1.5, 100]);
});

test('each has turned as far as its speed says, from one round to the next too', () => {
    const v = set({});
    [0.05, 0.17, 0.33, 0.48, 0.71, 0.9, 1.0, 1.2].forEach((turn) => {
        const [a, b] = [turn - 1e-6, turn + 1e-6].map((x) => model.state(x, v).turned);
        const now = model.state(turn, v).speeds;
        ['left', 'right', 'carrier', 'pinion', 'spider'].forEach((id) =>
            near((b[id] - a[id]) / 2e-6 / model.real(v), now[id], 0.02, id));
    });
});

test('each named moment shows what its name says', () => {
    const o = (id, values) => at(id, values);
    assert.ok(o('entering').spider > 0 && o('entering').spider < o('steady').spider);
        const m = o('onewheel');
    assert.equal(m.left, 0);
    near(m.right, 2 * m.carrier, 1e-9);
    assert.ok(m.carrier > 0 && m.s.raised === 1 && m.s.holds.wheel && !m.s.holds.shaft);
    assert.ok(o('held').s.raised === 1 && o('held').s.holds.shaft && !o('held').s.holds.wheel);
    [0, 1].forEach((ice) => {
                const m = o('ice', {ice});
        assert.equal(ice ? m.left : m.right, 0);
        near(ice ? m.right : m.left, 2 * m.carrier, 1e-9);
        assert.equal(m.s.ice, ice);
    });
    assert.equal(o('lock').lock, 1);
});

test('in the picture teeth go into gaps, all round and with each setting', async() => {
    const one = await built('differential');
    const {Matrix4, Vector3} = one.THREE;
    const find = (id) => one.parent.getObjectByName(id);
    const measures = {ring: [44, 11], pinion: [11, 44], left: [24, 16], right: [24, 16], upper: [16, 24], lower: [16, 24]};
    const point = new Vector3();
    // How deep, in modules, corners of one gear are inside the teeth of the other.
    const inside = (a, b) => {
        const g = bevel(...measures[b], 1);
        const [from, to] = [find(a), find(b)];
        const into = new Matrix4().copy(to.matrixWorld).invert().multiply(from.matrixWorld);
        const all = from.geometry.attributes.position;
        // The module, from the gear's own size.
        to.geometry.computeBoundingBox();
        const size = to.geometry.boundingBox.max.x / ((measures[b][0] / 2) + TOOTH.out * Math.cos(g.angle));
        let [deep, close] = [-Infinity, 0];
        for (let i = 0; i < all.count; i++) {
            point.fromBufferAttribute(all, i).applyMatrix4(into);
            const far = point.length() / size;
            const high = (Math.atan2(Math.hypot(point.x, point.z), point.y) - g.angle) * g.far;
            if (far < g.far - 5 || far > g.far + 0.01 || high > TOOTH.out || high < -TOOTH.deep) {
                continue;
            }
            close++;
            const angle = Math.atan2(-point.z, point.x) * g.teeth / (2 * Math.PI) - (['upper', 'lower'].includes(b) ? 0.5 : 0);
            const off = Math.abs(angle - Math.round(angle)) * Math.PI;
            deep = Math.max(deep, TOOTH.half - high * TOOTH.slope - off);
        }
        return {deep, close};
    };
    const pairs = [['pinion', 'ring'], ['upper', 'left'], ['upper', 'right'], ['lower', 'left'], ['lower', 'right']];
    let seen = 0;
    TRIES.slice(0, 6).forEach((v) => [0, 0.013, 0.21, 0.3337, 0.45, 0.61, 0.77, 0.91, 1.37].forEach((turn) => {
        one.at(turn, v);
        pairs.forEach(([a, b]) => [[a, b], [b, a]].forEach(([x, y]) => {
            const {deep, close} = inside(x, y);
            seen += close;
            assert.ok(deep < 0.15, `${x} ${deep} modules into ${y} at ${turn}`);
        }));
    }));
    assert.ok(seen > 500, 'gears that touch');
    one.scene.dispose();
});

test('in the picture all turn as in the model, and the case holds the pin', async() => {
    const one = await built('differential');
    const {Vector3} = one.THREE;
    // The way the top of a part goes, in a short time.
    const top = (id, turn, v, at = [0, 0.1, 0]) => {
        const [a, b] = [turn, turn + 1e-6].map((x) => {
            one.at(x, v);
            const node = one.scene.nodes[id];
            return a0(node, at);
        });
        return b.sub(a).divideScalar(1e-6 * model.real(v));
    };
    // A point that is at this place now, carried on by its part.
    let kept = null;
    const a0 = (node, at) => {
        if (!kept) {
            kept = node.worldToLocal(node.getWorldPosition(new Vector3()).add(new Vector3(...at)));
            return node.localToWorld(kept.clone());
        }
        const now = node.localToWorld(kept.clone());
        kept = null;
        return now;
    };
    ['straight', 'steady', 'onewheel', 'ice', 'held', 'lock'].forEach((id) => {
        const v = set({});
        const turn = model.moments(v)[id];
        const {speeds} = model.state(turn, v);
        [['wheelleft', 'left'], ['sideleft', 'left'], ['axleleft', 'left'], ['wheelright', 'right'], ['sideright', 'right'],
            ['lock', 'right'],
            ['case', 'carrier'], ['ring', 'carrier'], ['pin', 'carrier'], ['spiders', 'carrier']]
            .forEach(([part, by]) => near(-top(part, turn, v).z, 0.1 * speeds[by], 0.01, `${part}, ${id}`));
        // Seen from behind counter-clockwise: the top goes to the left.
        near(-top('driveshaft', turn, v).x, 0.1 * speeds.pinion, 0.05, `pinion, ${id}`);
    });
    one.scene.dispose();
});

test('the ways from above: as long as the wheels roll, round one middle, and none while the car stands', () => {
    TRIES.forEach((v) => {
        const all = set(v);
        ['straight', 'steady', 'lock'].forEach((id) => {
            const s = model.state(model.moments(all)[id], all);
            const way = paths(s, all, 2, 400);
            ['left', 'right'].forEach((side) => {
                const long = way[side].slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - way[side][i][0],
                    p[1] - way[side][i][1]), 0);
                near(long, 2 * s.speeds[side] * CAR.wheel / all.speed, 1e-3, `${side}, ${id}`);
            });
            // The axle stays as long as it is.
            way.left.forEach((p, i) => near(Math.hypot(p[0] - way.right[i][0], p[1] - way.right[i][1]), CAR.track, 1e-9));
        });
        ['ice', 'onewheel', 'held'].forEach((id) => assert.equal(paths(model.state(model.moments(all)[id], all), all, 2, 9),
            null));
    });
    // In a left turn it goes to the left.
    assert.ok(paths(at('steady', {side: 0}).s, set({side: 0}), 2, 9).left[8][0] < -CAR.track / 2);
});

test('with another setting the car stays at its place in the round, and the parts jump less than if it began anew', () => {
    const jump = (a, b) => Math.max(...Object.keys(a).map((id) => Math.abs((b[id] - a[id]) / 2 / Math.PI
        - Math.round((b[id] - a[id]) / 2 / Math.PI)) * 360));
    const [found, anew] = [[], []];
    const pairs = [[{}, {speed: 5.5}], [{speed: 1}, {speed: 7}], [{}, {radius: 11}], [{}, {side: 1}], [{}, {ice: 1}],
        [{speed: 7, radius: 25}, {speed: 6.5, radius: 25}], [{side: 1, ice: 1}, {speed: 2, side: 1, ice: 1}]];
    pairs.forEach(([a, b]) => [0.05, 0.31, 0.62, 2.8, 1234.5].forEach((turn) => {
        const next = model.rebase(turn, set(a), set(b));
        near(next % 1, turn % 1, 1e-9);
        const was = model.state(turn, set(a)).turned;
        found.push(jump(was, model.state(next, set(b)).turned));
        anew.push(jump(was, model.state(turn % 1, set(b)).turned));
    }));
    found.forEach((x, i) => assert.ok(x <= anew[i] + 1e-6));
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    assert.ok(mean(found) < 0.6 * mean(anew), `${mean(found)} degrees, ${mean(anew)} anew`);
});

const words = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
/** What the readout says the car does. */
const says = (o) => words.match(new RegExp(`value_differential_doing_${o.doing}'\\] = '(.*)';`))[1];
/** All it says and shows over a round, with all kinds of settings. */
const said = () => TRIES.concat({}).flatMap((v) => cycle(v, 1100).map((s) => Object.assign({s, v: set(v)}, model.measure(s,
    set(v)))));

test('it says that the drive shaft is held only while the shaft stands still', () => {
    const list = said().filter((o) => /shaft held/.test(says(o)));
    assert.ok(list.length > 100);
    list.forEach((o) => near(o.pinion, 0, 1e-9, 'rev/min'));
});

test('it says that it drives with the lock only while the lock is in and both wheels turn alike', () => {
    const list = said().filter((o) => /with the lock/.test(says(o)));
    assert.ok(list.length > 100);
    list.forEach((o) => {
        assert.equal(o.lock, 1);
        near(o.left, o.right, 1e-9);
    });
    // Nor is the lock anywhere near in while they do not.
    said().filter((o) => o.s.lock > 0).forEach((o) => near(o.left, o.right, 1e-9));
});

check('C12', 'the lock is shown where it helps: one wheel on ice, and all torque goes to the other', () => {
    [0, 1].forEach((ice) => {
        const [without, along] = ['ice', 'lock'].map((id) => at(id, {ice}));
        const [grips, slips] = ice ? ['left', 'right'] : ['right', 'left'];
        assert.deepEqual([along[`${grips}torque`], along[`${slips}torque`]], [400, 0]);
        assert.deepEqual([without.car, without[`${grips}torque`], without[`${slips}torque`]], [null, 0, 0]);
        near(along.car, 5, 1e-9);
        assert.equal(along.s.ice, ice);
    });
});

test('in a turn no car is pushed sideways with more than half its weight, and none rolls round a wheel that stands', () => {
    const [speed, radius] = ['speed', 'radius'].map((id) => model.PARAMS.find((p) => p.id === id));
    for (let r = radius.min; r <= radius.max; r += radius.step) {
        for (let x = speed.min; x <= speed.max; x += speed.step) {
            const {s} = at('steady', {speed: x, radius: r});
            const car = s.speeds.carrier * CAR.wheel;
            assert.ok(car * car / r <= 0.5 * 9.81 + 1e-9, `${x} m/s, ${r} m: ${car * car / r} m/s2`);
        }
    }
    said().filter((o) => paths(o.s, o.v, 2, 3)).forEach((o) => assert.ok(o.left > 0 && o.right > 0));
});

test('a speed of the car is given only while it rolls', () => {
    said().forEach((o) => assert.equal(o.car === null, !paths(o.s, o.v, 2, 3)));
    near(at('straight').car, 5, 1e-9);
});

test('in the picture the lock is clear of the case when it is off, and touches it when it is on', async() => {
    const one = await built('differential');
    const box = (id) => new one.THREE.Box3().setFromObject(one.scene.nodes[id]);
    const gap = (id) => {
        one.at(model.moments(start)[id], {});
        return box('lock').min.x - box('case').max.x;
    };
    assert.ok(gap('steady') > 0.03);
    assert.ok(Math.abs(gap('lock')) < 0.001);
    one.scene.dispose();
});
