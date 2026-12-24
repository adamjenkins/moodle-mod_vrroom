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
 * The DC motor: the Checks of its fact sheet (dev-docs phenomena/facts/08-dc-motor.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_dcmotor.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {COILS, K, RESISTANCE, current, gaps, pull, sides}
    from '../../sim/phenomena/amd/src/dcmotor/model.js';

const {model, start} = await phenomenon('dcmotor');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const set = (values) => Object.assign({}, start, values);
/** The moments as the room sets them: to a millionth. */
const moments = (v) => Object.fromEntries(Object.entries(model.moments(v)).map(([id, turn]) => [id,
    Math.round(turn * 1e6) / 1e6]));
const at = (id, values = {}) => {
    const v = set(values);
    const s = model.state(moments(v)[id], v);
    return Object.assign({s}, model.measure(s, v));
};
/** The states of one cycle. */
const cycle = (values = {}, steps = 3600) => Array.from({length: steps}, (_, i) => model.state(i / steps, set(values)));

const RPM = 30 / Math.PI;
/** The states while it runs, close enough together to follow the turning. */
const running = (values = {}) => cycle(values, 8000).filter((s) => s.on && Math.abs(s.w) > 1);

check('C1', 'clockwise from the commutator end with N left, S right and + on the right brush', () => {
    const s = model.state(0, start);
    // Its poles: a field to the right comes from a north pole on the left.
    assert.equal(s.field, 1);
    assert.deepEqual(s.brushes.map((b) => [b.at[0], b.sign]), [[1, 1], [-1, -1]]);
    // Flat: the right side's current goes away and it is pushed down, the left side's comes back and it is pushed up.
    assert.deepEqual(s.coils[0].map((c) => [Math.round(c.at[0]), c.current, c.force]), [[1, -1, -1], [-1, 1, 1]]);
    const list = running();
    list.slice(1).forEach((b, i) => assert.ok(b.angle < list[i].angle));
});

check('C2', 'the supply or the field swapped turns it round, both together do not', () => {
    const way = (supply, field) => {
        const v = set({supply, field});
        const [a, b] = [0.1, 0.1001].map((turn) => model.state(turn, v));
        // The forces agree with the turning: the turning effect of both sides about the shaft.
        const moment = a.coils[0].reduce((sum, c) => sum + c.at[0] * c.force, 0);
        assert.equal(Math.sign(moment), Math.sign(b.angle - a.angle));
        return Math.sign(b.angle - a.angle);
    };
    assert.deepEqual([way(0, 0), way(1, 0), way(0, 1), way(1, 1)], [-1, 1, 1, -1]);
});

check('C3', 'the turning effect keeps one direction; nothing with the loop upright, most when it is flat', () => {
    running().forEach((s) => assert.ok(s.coils[0].reduce((sum, c) => sum + c.at[0] * c.force, 0) <= 0));
    // Theta is between the loop's normal and the field: the marked side is a quarter turn from it.
    [[0, 0], [180, 0], [90, 1], [270, 1]].forEach(([theta, wanted]) => near(pull((theta - 90) * Math.PI / 180, 1), wanted, 1e-9));
    near(at('flat').share, 100, 1e-6);
    near(at('upright').share, 0, 0.01);
});

check('C4', 'the current in a side turns round twice a turn, with the loop upright', () => {
    const flips = [];
    for (let deg = 0.5; deg < 360; deg++) {
        const [a, b] = [deg, deg + 1].map((x) => sides(x * Math.PI / 180, 1, 1)[0].current);
        if (a !== b) {
            flips.push(deg + 0.5);
        }
    }
    assert.deepEqual(flips, [90, 270]);
});

check('C5', 'mean and evenness of the turning effect', () => {
    const over = (coils) => Array.from({length: 7200}, (_, i) => pull(i * Math.PI / 3600, coils));
    near(over(1).reduce((a, b) => a + b, 0) / 7200 / Math.max(...over(1)), 0.637, 0.0005);
    [[3, 0.866], [4, 0.707], [5, 0.951], [6, 0.866], [12, 0.966]].forEach(([coils, wanted]) => {
        near(Math.min(...over(coils)) / Math.max(...over(coils)), wanted, 0.0005, `${coils} coils`);
    });
});

check('C6', '20 A at 1500 rev/min, 120 A at a stand, none at 1800', () => {
    [[1500, 20], [0, 120], [1800, 0]].forEach(([rpm, amps]) => near(current(48, rpm / RPM), amps, 1e-9));
    near(at('switchon').current, 120, 1e-9);
    const steady = at('steady', {load: 5.093});
    near(steady.current, 20, 0.05);
    near(steady.speed, 1500, 1);
});

check('C7', '960 W taken in are 800 W of work and 160 W of heat', () => {
    const o = at('steady', {load: 5.093});
    near(o.supplied, 960, 2);
    near(o.power, 800, 2);
    near(o.heat, 160, 1);
    cycle().forEach((s) => {
        const m = model.measure(s, start);
        near(m.supplied, m.power + m.heat, 1e-6);
    });
});

check('C8', 'speed and torque lie on one straight line at one voltage', () => {
    [12, 30, 48].forEach((voltage) => running({voltage}).forEach((s) => {
        near(s.torque / (K * voltage / RESISTANCE) + Math.abs(s.w) / (voltage / K), 1, 1e-9);
    }));
});

check('C9', 'as many segments as coils; two for the one loop', () => {
    COILS.forEach((coils, i) => {
        const s = model.state(0.1, set({coils: i}));
        assert.equal(s.coils.length, coils);
        assert.equal(s.segments, coils === 1 ? 2 : coils);
    });
});

check('C10', 'the two sides of a loop are pushed as hard one way as the other', () => {
    cycle({coils: 3}).forEach((s) => s.coils.forEach(([a, b]) => assert.equal(a.force + b.force, 0)));
});

test('the speed is what the turned angle says, and the load slows it and draws more current', () => {
    const v = set({});
    [0.05, 0.2, 0.36, 0.45, 0.6, 0.74, 0.76].forEach((turn) => {
        const [a, b] = [turn - 1e-6, turn + 1e-6].map((x) => model.state(x, v).angle);
        near((b - a) / (2e-6 * model.real(v)), model.state(turn, v).w, 0.01);
    });
    const free = model.measure(model.state(0.39 / model.real(v), v), v);
    const loaded = at('steady');
    assert.ok(loaded.speed < free.speed && loaded.emf < free.emf && loaded.current > free.current && loaded.torque > free.torque);
    // More load than it can turn: it stands long before the still greater load comes.
    const much = set({load: 31});
    const stalled = model.measure(model.state(0.7 / model.real(much), much), much);
    assert.equal(stalled.speed, 0);
    near(stalled.current, 120, 1e-9);
});

test('with several coils every slot holds two coil sides, and both carry current the same way', () => {
    [4, 6, 12].forEach((coils) => {
        const chosen = COILS.indexOf(coils);
        assert.ok(chosen > 0);
        cycle({coils: chosen}, 500).filter((s) => s.on).forEach((s) => {
            const all = s.coils.flatMap((pair, coil) => pair.map((side, which) => Object.assign({coil, which}, side)));
            const slots = [];
            all.forEach((side) => {
                const slot = slots.find((x) => Math.hypot(x[0].at[0] - side.at[0], x[0].at[1] - side.at[1]) < 1e-6);
                if (slot) {
                    slot.push(side);
                } else {
                    slots.push([side]);
                }
            });
            // As many slots as coils and segments; coil k shares its slots with coil k + n/2.
            assert.equal(slots.length, coils);
            assert.equal(s.segments, coils);
            slots.forEach((slot) => {
                assert.equal(slot.length, 2);
                assert.equal(Math.abs(slot[0].coil - slot[1].coil), coils / 2);
                assert.notEqual(slot[0].which, slot[1].which);
                // Away from the changeover, which is with the coil upright.
                if (Math.abs(slot[0].at[0]) > 1e-6 && s.amps > 0.011 * 48 / RESISTANCE) {
                    assert.notEqual(slot[0].current, 0);
                    assert.equal(slot[0].current, slot[1].current);
                }
            });
        });
    });
    // An odd number would not fit: the sides of 3 or 5 coils need twice as many slots.
    assert.deepEqual(COILS, [1, 4, 6, 12]);
});

test('a gap is at each brush when a coil stands upright, and at no other time', () => {
    COILS.forEach((coils, i) => {
        assert.equal(gaps(coils).length, Math.max(2, coils));
        // Close enough together to see each gap pass.
        cycle({coils: i}, 4000).filter((s) => s.on).forEach((s) => {
            const off = Math.min(...s.coils.map((pair) => Math.abs(Math.asin(Math.max(-1, Math.min(1,
                pair[0].at[0]))) * 6 * RPM)));
            // A brush of 12 degrees touches both segments while the gap of 6 is less than 3 degrees from its middle.
            if (Math.abs(off - 3) > 1e-3) {
                assert.deepEqual(s.bridged, [off < 3, off < 3], `${coils} coils, ${off} degrees from upright`);
            }
        });
    });
});

test('with more coils there is one moment for the switching of the first, and the others go on pushing', () => {
    assert.ok(!('switched' in moments(start)));
    [1, 2, 3].forEach((coils) => {
        const v = set({coils});
        assert.deepEqual(Object.keys(moments(v)), ['switchon', 'loaded', 'switched', 'steady', 'stall']);
        const o = at('switched', {coils});
        assert.equal(o.side, 0);
        assert.ok(o.s.bridged.every(Boolean));
        assert.ok(o.share > 65, `${o.share}`);
    });
});

test('stalled: no motion, no back emf, the most current and torque, no mechanical power', () => {
    const o = at('stall');
    assert.ok(o.s.stalled);
    assert.deepEqual([o.speed, o.turning, o.emf, o.power], [0, 0, 0, 0]);
    // 48 V across 0.4 ohm, and 0.2546 N m for each ampere.
    near(o.current, 120, 1e-9);
    near(o.torque, 30.56, 0.01);
    near(o.heat, 5760, 1e-6);
    near(o.share, 100, 0.01);
    [12, 24, 48].forEach((voltage) => [0, 5.1, 31].forEach((load) => [0, 1].forEach((supply) => {
        const v = {voltage, load, supply};
        const most = Math.max(...running(v).map((s) => s.torque));
        const m = at('stall', v);
        assert.equal(m.speed, 0);
        near(m.current, voltage / 0.4, 1e-9);
        assert.ok(m.torque >= most);
        // It has come to a stand before, and stays where it is.
        near(model.state(moments(set(v)).stall - 0.02, set(v)).angle, m.s.angle, 1e-9);
    })));
});

test('each named moment shows what its name says, at any voltage and either way round', () => {
    [12, 48].forEach((voltage) => [0, 1].forEach((supply) => {
        const o = (id) => at(id, {voltage, supply});
        near(o('flat').share, 100, 0.001);
        near(o('falling').share, 70.7, 0.1);
        near(o('upright').share, 0, 0.01);
        assert.ok(o('upright').s.bridged.every(Boolean) && !o('flat').s.bridged.some(Boolean));
        assert.equal(o('reversed').s.coils[0][0].force, -o('falling').s.coils[0][0].force);
        assert.ok(['loaded', 'flat', 'falling', 'upright', 'reversed'].every((id) => o(id).s.loaded && !o(id).s.stalled));
    }));
});

/** The motor's picture, and what a ray toward the shaft meets first at an angle (degrees, against the clock from the right). */
const picture = async() => {
    const one = await built('dcmotor');
    const {THREE} = one;
    const ray = new THREE.Raycaster();
    const AXIS = one.scene.nodes.shaft.position.y;
    return Object.assign(one, {AXIS,
        meets(id, angle, z, from) {
            const [x, y] = [Math.cos(angle / 6 / RPM), Math.sin(angle / 6 / RPM)];
            ray.set(new THREE.Vector3(x * from, AXIS + y * from, z), new THREE.Vector3(-x, -y, 0));
            const shown = [];
            one.scene.nodes[id].traverseVisible((o) => o.isMesh && shown.push(o));
            const hit = ray.intersectObjects(shown, false)[0];
            return hit ? from - hit.distance : 0;
        },
        middle: (id) => new THREE.Box3().setFromObject(one.scene.nodes[id].children[0]).getCenter(new THREE.Vector3()),
    });
};

test('the picture: north on the left, swapped with the field; brushes left and right that stand still', async() => {
    const one = await picture();
    [0, 1].forEach((field) => {
        one.at(moments(start).steady, {field});
        assert.equal(Math.sign(one.middle('north').x), field ? 1 : -1);
        assert.equal(Math.sign(one.middle('south').x), field ? -1 : 1);
    });
    const brushes = new one.THREE.Box3().setFromObject(one.scene.nodes.brushes.children[0]);
    near(brushes.min.x, -brushes.max.x, 1e-6);
    near((brushes.min.y + brushes.max.y) / 2, one.AXIS, 1e-6);
    one.scene.dispose();
});

test('the picture: as many segments as in the model, and the gaps at the brushes with the coil upright', async() => {
    const one = await picture();
    COILS.forEach((coils, i) => {
        const v = set({coils: i});
        const moment = i ? 'switched' : 'upright';
        one.at(moments(v)[moment], {coils: i});
        // From outside: copper at 0.07, between two segments one sees the dark inside at 0.035.
        const rim = Array.from({length: 720}, (_, k) => one.meets('commutator', k / 2, 0.33, 0.15) > 0.06);
        assert.equal(rim.filter((copper, k) => copper && !rim[(k + 719) % 720]).length, Math.max(2, coils), `${coils} coils`);
        [0, 180].forEach((brush) => assert.ok(!rim[brush * 2], `copper in the middle of the brush at ${brush}`));
        one.at(moments(v).switchon, {coils: i});
    });
    one.scene.dispose();
});

test('the picture: each side of a coil is where the model says, as many slots as coils, and all turns together', async() => {
    const one = await picture();
    [0.1, 0.31, 0.6].forEach((turn) => COILS.forEach((coils, i) => {
        one.at(turn, {coils: i});
        const s = model.state(turn, set({coils: i}));
        const angle = s.angle * 6 * RPM;
        s.coils.forEach(([a]) => {
            const wire = one.meets('coil', Math.atan2(a.at[1], a.at[0]) * 6 * RPM, -0.1, 0.29);
            assert.ok(wire > 0.19, `${coils} coils: a wire at ${wire}`);
        });
        if (coils > 1) {
            const rim = Array.from({length: 720}, (_, k) => one.meets('core', angle + k / 2 + 0.01, -0.1, 0.29) > 0.24);
            assert.equal(rim.filter((iron, k) => !iron && rim[(k + 719) % 720]).length, coils);
        }
        near(one.scene.nodes.commutator.rotation.z, s.angle, 1e-9);
        near(one.scene.nodes.coil.rotation.z, s.angle, 1e-9);
    }));
    one.scene.dispose();
});

test('the picture: every wire with a current is pushed along the rim, as much as it adds to the turning effect', async() => {
    const one = await picture();
    const matrix = new one.THREE.Matrix4();
    [1, 2, 3].forEach((i) => ['steady', 'switched', 'loaded'].forEach((id) => {
        const v = set({coils: i});
        one.at(moments(v)[id], {coils: i});
        const s = model.state(moments(v)[id], v);
        const all = s.coils.filter(([side]) => side.force);
        // Two coils share the slots that are upright then.
        assert.equal(all.length, COILS[i] - (id === 'switched' ? 2 : 0));
        // Where a wire adds next to nothing there is no arrow.
        const pushed = all.filter(([side]) => Math.abs(side.at[0]) >= 0.1);
        const arrows = one.parent.children.find((o) => o.isInstancedMesh && o.instanceMatrix.count === 12);
        assert.equal(arrows.count, pushed.length);
        const lengths = pushed.map(([side], k) => {
            arrows.getMatrixAt(k, matrix);
            const [tail, tip] = [0, 0.14].map((y) => new one.THREE.Vector3(0, y, 0).applyMatrix4(matrix));
            assert.equal(Math.sign(tip.y - tail.y), side.force);
            // Along the rim, and round the shaft the way the motor turns.
            const [from, to] = [tail, tip].map((p) => p.clone().sub(new one.THREE.Vector3(0, one.AXIS, 0)));
            const along = to.clone().sub(from);
            near(along.x * side.at[0] + along.y * side.at[1], 0, 1e-5);
            assert.equal(Math.sign(from.x * to.y - from.y * to.x), Math.sign(s.w));
            // Nowhere before the commutator, whose radius is 0.07, or behind it.
            for (let k2 = 0; k2 <= 1; k2 += 0.1) {
                const y = tail.y + k2 * (tip.y - tail.y) - one.AXIS;
                assert.ok(Math.hypot(tail.x, y) > 0.08, `${COILS[i]} coils, ${id}: ${Math.hypot(tail.x, y)}`);
            }
            return along.length();
        });
        // All arrows together say what the curve and the meter say.
        near(lengths.reduce((a, b) => a + b, 0) / 0.14, pull(s.angle, COILS[i]), 0.1 * (all.length - pushed.length) + 1e-3);
    }));
    one.scene.dispose();
});

test('the picture: with an iron core the field runs to the shaft at the north pole and away from it at the south pole',
    async() => {
    const one = await picture();
    const matrix = new one.THREE.Matrix4();
    [0, 1].forEach((field) => {
        one.at(moments(start).steady, {coils: 2, field});
        const arrows = one.parent.children.filter((o) => o.isInstancedMesh && o.instanceMatrix.count === 6)[1];
        assert.equal(arrows.count, 6);
        for (let i = 0; i < 6; i++) {
            arrows.getMatrixAt(i, matrix);
            const [tail, tip] = [0, 0.05].map((y) => new one.THREE.Vector3(0, y, 0).applyMatrix4(matrix)
                .sub(new one.THREE.Vector3(0, one.AXIS, 0)).setZ(0));
            near(tail.x * tip.y - tail.y * tip.x, 0, 1e-6, 'along the radius');
            const north = Math.sign(tail.x) === Math.sign(one.middle('north').x);
            assert.equal(tip.length() < tail.length(), north);
            assert.ok([tail, tip].every((p) => p.length() > 0.245 && p.length() < 0.3), 'in the gap');
        }
    });
    one.scene.dispose();
});

test('no current, no push: grey wires, no arrow, no dot on the curve, and no moment that names a push', async() => {
    const one = await picture();
    COILS.forEach((_, coils) => {
        const v = set({coils, load: 0});
        const names = Object.keys(moments(v));
        assert.deepEqual(names, ['switchon', 'steady', 'stall']);
        one.at(moments(v).steady, {coils, load: 0});
        const s = model.state(moments(v).steady, v);
        assert.ok(s.coils.flat().every((side) => side.current === 0 && side.force === 0));
        assert.equal(model.measure(s, v).share, 0);
        assert.equal(model.measure(s, v).side, 0);
        assert.equal(one.parent.children.find((o) => o.isInstancedMesh && o.instanceMatrix.count === 12).count, 0);
        // The supply is still on.
        assert.deepEqual(s.brushes.map((b) => b.sign), [1, -1]);
        // Just before the load comes on, too.
        const w = set({coils});
        assert.equal(model.measure(model.state(moments(w).loaded - 0.01 / model.real(w) - 1e-4, w), w).side, 0);
    });
    // As soon as one of the loop's moments is offered, enough current flows.
    for (let load = 0; load < 1; load += 0.05) {
        [12, 48].forEach((voltage) => {
            const v = set({load, voltage});
            ['flat', 'falling', 'reversed'].filter((id) => id in moments(v)).forEach((id) => {
                assert.ok(at(id, {load, voltage}).current >= 0.01 * voltage / RESISTANCE);
                assert.notEqual(at(id, {load, voltage}).side, 0);
            });
        });
    }
    one.scene.dispose();
});

test('another setting starts the motor again from a stand; the same settings let it run on', () => {
    const v = set({});
    [['load', 29], ['voltage', 20], ['coils', 2], ['supply', 1]].forEach(([id, value]) => {
        const turn = model.rebase(3.75, v, set({[id]: value}));
        assert.equal(turn, 3);
        assert.equal(model.state(turn, set({[id]: value})).w, 0);
    });
    assert.equal(model.rebase(3.75, v, set({})), 3.75);
});

test('the angle on the curve only grows, whichever way the motor turns, and the turning effect falls at the moment that says so',
    () => {
    [0, 1].forEach((supply) => {
        const list = running({supply});
        list.slice(1).forEach((b, i) => {
            const step = b.along - list[i].along;
            assert.ok(step > 0 || step < -0.5, `${list[i].along} to ${b.along}`);
        });
        const v = set({supply});
        const t = moments(v).falling;
        const [a, b] = [t, t + 1e-4].map((turn) => model.state(turn, v));
        assert.ok(b.along > a.along && b.share < a.share);
    });
});

test('the moments of the turning loop are in the even run with the load: a push goes with a current', () => {
    [12, 30, 48].forEach((voltage) => [1, 5.1].forEach((load) => {
        ['flat', 'falling', 'upright', 'reversed'].forEach((id) => near(at(id, {voltage, load}).torque, load,
            0.02 * K * voltage / 0.4, id));
    }));
    near(at('flat').current, 20, 0.6);
});

test('a moment is offered only where it is so', () => {
    [12, 24, 48].forEach((voltage) => [0, 0.1, 5.1, 7.6, 10, 20, 30.5, 31].forEach((load) => COILS.forEach((_, coils) => {
        const v = set({voltage, load, coils});
        const has = moments(v);
        const can = K * voltage / RESISTANCE;
        assert.equal('steady' in has, load < can, `steady at ${voltage} V, ${load} N m`);
        assert.equal('loaded' in has, load > 0);
        if ('steady' in has) {
            assert.ok(at('steady', v).speed > 0);
        }
        if ('loaded' in has) {
            const [a, b] = [has.loaded, has.loaded + 1e-3].map((turn) => Math.abs(model.state(turn, v).w));
            assert.ok(b < a, 'it slows down');
        }
        if (!load || load >= can) {
            assert.ok(['flat', 'falling', 'upright', 'reversed', 'switched'].every((id) => !(id in has)));
        }
    })));
});

test('switched on and stalled: the coils stand where they pull their most, however many there are', () => {
    COILS.forEach((_, coils) => [12, 48].forEach((voltage) => [0, 5.1, 7.5, 31].forEach((load) => [0, 1].forEach((field) => {
        ['switchon', 'stall'].forEach((id) => near(at(id, {coils, voltage, load, field}).share, 100, 0.01,
            `${COILS[coils]} ${id}`));
    }))));
});

test('torque against speed: at half the voltage both ends are half as far, and the dot is on the line', () => {
    [[48, 1], [24, 0.5], [12, 0.25]].forEach(([voltage, most]) => running({voltage}).forEach((s) => {
        near(s.line.most, most, 1e-12);
        near(s.line.speed + s.line.torque, most, 1e-9);
    }));
});

test('as the room sets it, each moment is what its name says, with every setting', () => {
    let seen = 0;
    COILS.forEach((_, coils) => [0, 1].forEach((supply) => {
        for (let voltage = 12; voltage <= 48; voltage += 2) {
            for (let load = 0; load <= 31; load += 0.3) {
                const v = set({coils, supply, voltage, load: Math.round(load * 10) / 10});
                const has = moments(v);
                const o = (id) => at(id, v);
                const what = JSON.stringify(v);
                assert.equal(o('stall').speed, 0, what);
                assert.ok(o('stall').s.stalled, what);
                assert.equal(o('switchon').speed, 0, what);
                near(o('switchon').current, voltage / RESISTANCE, 1e-6, what);
                if ('steady' in has) {
                    assert.ok(o('steady').speed > 0, what);
                }
                if ('loaded' in has) {
                    assert.ok(o('loaded').s.loaded, what);
                }
                if ('flat' in has) {
                    near(o('flat').share, 100, 0.05, what);
                }
                if ('falling' in has) {
                    near(o('falling').share, 70.7, 1, what);
                }
                if ('upright' in has) {
                    near(o('upright').share, 0, 0.5, what);
                    assert.ok(o('upright').s.bridged.every(Boolean) && o('upright').side === 0, what);
                }
                if ('reversed' in has) {
                    assert.equal(o('reversed').s.coils[0][0].force, -o('falling').s.coils[0][0].force, what);
                    assert.notEqual(o('reversed').s.coils[0][0].force, 0, what);
                }
                if ('switched' in has) {
                    assert.ok(o('switched').s.bridged.every(Boolean) && o('switched').side === 0 && o('switched').share > 60,
                        what);
                }
                seen += Object.keys(has).length;
            }
        }
    }));
    assert.ok(seen > 40000, `${seen}`);
});
