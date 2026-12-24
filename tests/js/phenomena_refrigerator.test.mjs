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
 * The refrigerator: the Checks of its fact sheet (dev-docs phenomena/facts/07-refrigerator.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_refrigerator.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {PARTS, PRESSING, SCALES, STARTS, balance, boiling, carnot, chart, drains, energy, entropy, place, points, round, shade,
    watts}
    from '../../sim/phenomena/amd/src/refrigerator/model.js';

const {model, start} = await phenomenon('refrigerator');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const mix = (a, b, k) => a + (b - a) * k;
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

const ROOMS = [20, 25, 30, 35, 40];

check('C1', 'the parts in the order of the flow', () => {
    // As the marked refrigerant comes through them.
    const list = cycle({}, 6000).filter((s) => s.on).map((s) => PARTS[s.marked.part]);
    assert.deepEqual(list.filter((x, i) => x !== list[i - 1]),
        ['compressor', 'condenser', 'drier', 'capillary', 'evaporator', 'suction']);
});

check('C2', 'what is given out is what is taken in and the work', () => {
    for (let room = 20; room <= 40; room++) {
        const e = energy(room);
        near(e.given - e.taken - e.work, 0, 0.1);
    }
});

check('C3', 'the ideal COP is 3.02, below the best there could be, 3.82', () => {
    near(energy(30).cop, 3.02, 0.02);
    near(carnot(30), 3.82, 0.005);
    ROOMS.forEach((room) => assert.ok(energy(room).cop < carnot(room)));
});

check('C4', 'the two pressures and their ratio', () => {
    const p = points(30);
    assert.equal(p[4].temperature, -25);
    assert.equal(p[3].temperature, 40);
    near(p[4].pressure, 0.584, 1e-9);
    near(p[3].pressure, 5.312, 1e-9);
    near(p[3].pressure / p[4].pressure, 9.1, 0.05);
});

check('C5', 'the share of vapour at points 3, 4 and 5', () => {
    [[3, 0], [4, 0.217], [5, 1]].forEach(([id, wanted]) => near(points(30)[id].vapour, wanted, 0.0005));
});

check('C6', 'the temperatures from the hottest to the coldest', () => {
    const {s} = at('hot');
    const v = set({thermostat: 4});
    // The food space at the thermostat's setting.
    const list = [s.points[2].temperature, s.points[3].temperature, s.temperatures.room, v.thermostat, s.temperatures.freezer,
        s.temperatures.evaporator];
    [81, 40, 30, 4, -18, -25].forEach((wanted, i) => near(list[i], wanted, 0.5));
    list.slice(1).forEach((x, i) => assert.ok(x < list[i]));
});

check('C7', 'as much flows at every place of the loop', () => {
    const flows = Array.from({length: 200}, (_, i) => place(i / 200, 30).flow);
    flows.forEach((x) => assert.equal(x, flows[0]));
    near(flows[0] * 1000, 0.339, 0.0005);
    // And it is the heat of each part divided by what each kg takes or gives.
    const [w, e] = [watts(30), energy(30)];
    [[w.cooling, e.taken], [w.power, e.work], [w.given, e.given]].forEach(([watt, kj]) => near(watt / 1000 / kj, flows[0], 1e-9));
});

check('C8', 'the entropy is the same before and after the compressor', () => {
    near(entropy(points(30)[2].temperature), 2.5646, 0.0002);
});

check('C9', 'with the compressor off there is no power, and the pressures come together', () => {
    const list = cycle().filter((s) => !s.on);
    assert.ok(list.length > 100);
    list.forEach((s, i) => {
        assert.equal(s.power + s.cooling + s.given + s.flow, 0);
        assert.ok(!i || s.apart < list[i - 1].apart);
    });
    assert.ok(list[list.length - 1].apart < 0.01);
});

check('C10', 'with the door open the room gets warmer, by the electrical energy used', () => {
    ROOMS.forEach((room) => [0, 1].forEach((door) => {
        const b = balance(set({room, door}));
        assert.ok(b.gets - b.gives > 0);
        // The sheet's enthalpies are rounded: C2 lets them be 0.1 kJ/kg off, of about 90 for the work.
        near((b.gets - b.gives) / b.used, 1, 2e-3);
    }));
    const [closed, open] = [0, 1].map((door) => {
        const v = set({door});
        return balance(v).used / round(v).seconds;
    });
    assert.ok(open > closed);
});

check('C11', 'the warmer the room, the higher pressure and work, the lower the COP', () => {
    [[20, 30, 4.047, 73, 0.15, 320, 85.2, 405.2, 3.76], [25, 35, 4.648, 77, 0.183, 307.6, 91.6, 399.2, 3.36],
        [30, 40, 5.312, 81, 0.217, 295, 97.8, 392.8, 3.02], [35, 45, 6.044, 85, 0.251, 282.2, 103.8, 386, 2.72],
        [40, 50, 6.849, 89, 0.285, 269.2, 109.6, 378.8, 2.46]].forEach(([room, ...wanted]) => {
        const [p, e] = [points(room), energy(room)];
        const got = [p.condensing, p[2].pressure, p[2].temperature, p[4].vapour, e.taken, e.work, e.given, e.cop];
        [1e-9, 1e-9, 0.5, 0.001, 0.11, 0.11, 0.11, 0.006].forEach((off, i) =>
            near(got[i], wanted[i], off, `room ${room}, column ${i}`));
    });
    for (let room = 21; room <= 40; room++) {
        assert.ok(points(room)[3].pressure > points(room - 1)[3].pressure);
        assert.ok(energy(room).work > energy(room - 1).work);
        assert.ok(energy(room).cop < energy(room - 1).cop);
    }
});

test('the worked example: 100 W of cooling, 33.2 W of power, 133.2 W to the room', () => {
    const w = watts(30);
    near(w.cooling, 100, 1e-9);
    near(w.power, 33.2, 0.06);
    near(w.given, 133.2, 0.06);
});

test('it boils at one temperature, comes to the compressor as vapour only, and condenses at one temperature', () => {
    const list = Array.from({length: 2000}, (_, i) => place(i / 2000, 30));
    list.filter((p) => PARTS[p.part] === 'evaporator').forEach((p) => near(p.temperature, -25, 1e-9));
    list.filter((p) => ['suction', 'compressor'].includes(PARTS[p.part])).forEach((p) => near(p.vapour, 1, 1e-9));
    list.filter((p) => PARTS[p.part] === 'condenser' && p.vapour < 1).forEach((p) => near(p.temperature, 40, 1e-9));
    assert.equal(place(0, 30).part, 0);
    // One closed loop: it ends as it began.
    ['pressure', 'temperature', 'vapour'].forEach((x) => near(place(1 - 1e-9, 30)[x], place(0, 30)[x], 1e-5));
});

test('the colour follows the temperature or the pressure, on one scale for all rooms', () => {
    assert.deepEqual(SCALES, {temperature: [-25, 89], pressure: [0.584, 6.849]});
    const v = (colour, room) => set({colour, room});
    ROOMS.forEach((room) => {
        const [warm, press] = [0, 1].map((colour) => at('boils', v(colour, room)).s);
        const all = Array.from({length: 500}, (_, i) => place(i / 500, room));
        all.forEach((spot) => [warm, press].forEach((s) => assert.ok(shade(spot, s) >= 0 && shade(spot, s) <= 1)));
        const part = (name) => all.filter((spot) => PARTS[spot.part] === name);
        // By temperature: the evaporator is the coldest. By pressure: one colour before the capillary, one after it.
        part('evaporator').forEach((spot) => near(shade(spot, warm), 0, 1e-9));
        part('suction').slice(1).forEach((spot) => assert.ok(shade(spot, warm) > 0));
        part('condenser').concat(part('drier')).forEach((spot) => near(shade(spot, press), shade(part('drier')[0], press), 1e-4));
        part('evaporator').concat(part('suction')).forEach((spot) => near(shade(spot, press), 0, 1e-4));
    });
    // Long after it has stopped, both sides have one colour by pressure.
    const s = model.state(0.9999, v(1, 30));
    near(shade(place(0.2, 30, s.apart), s), shade(place(0.7, 30, s.apart), s), 0.01);
    // It changes the colour only: no reading.
    assert.deepEqual(model.measure(s, v(1, 30)), model.measure(model.state(0.9999, v(0, 30)), v(0, 30)));
});

test('the thermostat holds the food space between its limits; with the door open it never stops', () => {
    [2, 4, 6].forEach((thermostat) => ROOMS.forEach((room) => {
        const list = cycle({thermostat, room}).map((s) => s.food);
        near(Math.max(...list), thermostat + 1, 1e-9);
        near(Math.min(...list), thermostat - 1, 0.01);
    }));
    ROOMS.forEach((room) => {
        const list = cycle({room, door: 1});
        assert.ok(list.every((s) => s.on && s.food > 8 && s.food < room));
    });
});

test('each named moment shows what its name says', () => {
    [20, 30, 40].forEach((room) => [0, 1].forEach((door) => {
        const o = (id) => at(id, {room, door});
        // With the door open the compressor never stops, so nothing is said to start or stop.
        assert.deepEqual(['start', 'stop'].map((id) => id in moments(set({room, door}))), [!door, !door]);
        assert.deepEqual([o('hot').place, o('hot').form], [1, 2]);
        near(o('hot').temperature, points(room)[2].temperature, 0.5);
        assert.ok(o('drops').form === 1 && o('drops').vapour > 95);
        near(o('drops').temperature, points(room).condensing, 1e-6);
        near(o('liquid').vapour, 0, 1e-6);
        assert.deepEqual([o('drop').temperature, o('boils').temperature], [-25, -25]);
        near(o('drop').vapour, 100 * points(room)[4].vapour, 0.05);
        assert.deepEqual(['liquid', 'drop', 'boils', 'dry'].map((id) => PARTS[o(id).place]), ['drier', 'evaporator',
            'evaporator', 'suction']);
        assert.deepEqual([o('liquid').form, o('dry').form], [0, 2]);
        assert.equal(o('boils').form, 1);
        near(o('dry').vapour, 100, 1e-6);
        if (!door) {
            assert.deepEqual([o('start').compressor, o('stop').compressor, o('stop').sides], [1, 0, 1]);
        }
    }));
});

test('the picture: one closed loop, the condenser outside the insulation, the evaporator inside it at the freezer', async() => {
    const {PIPES, WAYS} = await import('../../sim/phenomena/amd/src/refrigerator/scene.js');
    const one = await built('refrigerator');
    PARTS.forEach((id, i) => assert.deepEqual(WAYS[id].at(-1), WAYS[PARTS[(i + 1) % PARTS.length]][0], `${id} joins the next`));
    const box = (id) => new one.THREE.Box3().setFromObject(one.scene.nodes[id]);
    one.at(0);
    const [cabinet, condenser, evaporator, compressor] = ['cabinet', 'condenser', 'evaporator', 'compressor'].map(box);
    near(cabinet.max.x - cabinet.min.x, 0.6, 0.005);
    assert.ok(condenser.min.z > 0.48, 'behind the back');
    assert.ok(evaporator.min.x > cabinet.min.x + 0.04 && evaporator.max.x < cabinet.max.x && evaporator.max.z < 0.48 - 0.04
        && evaporator.min.y > 1.22
        && evaporator.max.y < 1.7);
    assert.ok(compressor.min.y < 0.1 && WAYS.compressor[0][1] < 0.38);
    // Hot vapour in at the top, liquid out at the bottom.
    assert.ok(WAYS.condenser[0][1] > WAYS.condenser.at(-1)[1] + 0.6);
    // The capillary is much thinner than the suction pipe, and touches it along much of its way.
    assert.ok(PIPES.suction > 2 * PIPES.capillary);
    const upright = (way) => way.filter(([x, y]) => x > -0.16 && y > 0.44 && y < 1.5).map(([x]) => x);
    const [thin, thick] = [upright(WAYS.capillary).at(-1), upright(WAYS.suction).at(-1)];
    near(thick - thin, PIPES.suction + 0.0015 + PIPES.capillary, 0.002);
    one.scene.dispose();
});

/** The picture, and where each body of refrigerant is. */
const picture = async() => {
    const one = await built('refrigerator');
    const stage = one.parent.children[0];
    const bodies = stage.children.find((o) => o.isInstancedMesh && o.instanceMatrix.count > 100);
    const matrix = new one.THREE.Matrix4();
    return Object.assign(one, {stage, bodies, read: (swarm = bodies) => Array.from({length: swarm.count}, (_, i) => {
        swarm.getMatrixAt(i, matrix);
        return [...matrix.elements];
    })});
};

test('the picture: of the bodies in the evaporator the drops are the share that is liquid; where all is vapour there is no drop',
    async() => {
    const one = await picture();
    const turn = moments(start).boils;
    one.at(turn);
    const b = one.read();
    const ways = b.map((_, i) => place((i / b.length + model.state(turn, start).flowed) % 1, 30));
    const inside = ways.map((spot, i) => [spot, b[i][0]]).filter(([spot]) => PARTS[spot.part] === 'evaporator');
    const liquid = inside.reduce((sum, [spot]) => sum + 1 - spot.vapour, 0) / inside.length;
    near(inside.filter(([, size]) => size > 0.008).length / inside.length, liquid, 0.05);
    ways.forEach((spot, i) => spot.vapour === 1 && assert.ok(b[i][0] < 0.006));
    one.scene.dispose();
});

test('in the pause refrigerant goes on through the capillary tube, ever more slowly, and stands still in the compressor',
    async() => {
    const one = await picture();
    const stop = model.round(start).on;
    const list = [0.001, 0.1, 0.2, 0.3].map((x) => {
        one.at(stop + x);
        return one.read().map((e) => [e[12], e[13], e[14]]);
    });
    const count = list[0].length;
    const part = (i) => place(i / count, 30).part;
    const moved = (a, b) => list[a].map((p, i) => Math.hypot(...p.map((x, k) => x - list[b][i][k])));
    const [first, second, third] = [moved(0, 1), moved(1, 2), moved(2, 3)];
    first.forEach((x, i) => {
        if (['compressor', 'suction'].includes(PARTS[part(i)])) {
            near(x + second[i] + third[i], 0, 1e-9);
        }
    });
    const some = first.map((_, i) => i).filter((i) => PARTS[part(i)] === 'capillary');
    const mean = (all) => some.reduce((sum, i) => sum + all[i], 0) / some.length;
    assert.ok(mean(first) > mean(second) && mean(second) > mean(third) && mean(third) > 0);
    // Nothing ever runs backward, neither in the pause nor as the condenser fills again.
    for (let i = 0; i < count; i += 7) {
        let before = null;
        for (let turn = 0; turn < 1; turn += 0.0005) {
            const s = model.state(turn, start);
            const way = drains((i / count + s.flowed) % 1, s.drained);
            assert.ok(before === null || way >= before - 1e-9 || before - way > 0.9, `${i} at ${turn}: ${before} to ${way}`);
            before = way;
        }
    }
    one.scene.dispose();
});

test('liquid and vapour together have the boiling temperature of their pressure, everywhere and at every time', () => {
    for (let room = 20; room <= 40; room++) {
        [1, 0.95, 0.8, 0.61, 0.6, 0.4, 0.1, 0].forEach((apart) => {
            for (let way = 0; way < 1; way += 0.002) {
                const spot = place(way, room, apart);
                const {temperature} = boiling(spot.pressure);
                const what = `${PARTS[spot.part]} ${spot.along} room ${room} apart ${apart}`;
                assert.ok(spot.vapour >= 0 && spot.vapour <= 1, what);
                if (spot.vapour < 1) {
                    near(spot.temperature, temperature, 1e-6, what);
                } else {
                    assert.ok(spot.temperature >= temperature - 1e-6, `${what}: ${spot.temperature}, boils at ${temperature}`);
                }
            }
        });
    }
    // The reader's table for the capillary tube, room at 30 degrees.
    [[0.25, 4.13, 30.7, 0.018], [0.5, 2.95, 19.2, 0.048], [0.75, 1.77, 3.4, 0.102], [0.875, 1.18, -7.9, 0.146]]
        .forEach(([along, pressure, temperature, vapour]) => {
        const spot = place(STARTS[3] + along * (STARTS[4] - STARTS[3]), 30);
        near(spot.pressure, pressure, 0.01);
        near(spot.temperature, temperature, 0.2);
        near(spot.vapour, vapour, 0.002);
    });
});

test('the compressor works at one entropy: the line from 1 to 2 bows to the right', () => {
    [[1.766, 49.7, 638.8], [2.948, 64, 661.9], [4.13, 73.8, 677.4]].forEach(([pressure, temperature, h]) => {
        // The place in the pump where this pressure is.
        const spot = place(STARTS[1] * 0.4 * (pressure - 0.584) / (5.312 - 0.584), 30);
        near(spot.temperature, temperature, 0.3);
        near(spot.h, h, 0.5);
    });
    ROOMS.forEach((room) => {
        const p = points(room)[2];
        const end = PRESSING.find(([pressure]) => Math.abs(pressure - p.pressure) < 1e-9);
        near(end[1], p.temperature, 1e-9);
        near(end[2], p.h, 1e-9);
    });
});

test('the dot is on the diagram wherever the marked refrigerant is while the compressor runs, in every room', () => {
    for (let room = 20; room <= 40; room++) {
        cycle({room}, 400).filter((s) => s.on).forEach((s) => assert.ok(chart(s.marked).every(Number.isFinite)));
    }
    [594.6, 601.2, 607.8, 614.3, 620.8].forEach((h, i) => near(points(ROOMS[i]).dew, h, 1e-9));
});

test('the readouts are true with every setting', () => {
    [2, 3, 4, 5, 6].forEach((thermostat) => [20, 27, 30, 40].forEach((room) => [0, 1].forEach((door) => {
        const v = set({thermostat, room, door});
        const list = Array.from({length: 1000}, (_, i) => model.state(i / 1000, v));
        list.forEach((s) => {
            const m = model.measure(s, v);
            assert.equal(m.sides, s.apart > 0.95 ? 0 : (s.apart > 0.02 ? 1 : 2));
            assert.equal(m.advice, m.food <= 4 + 1e-6 ? 0 : 1);
            near(m.given - m.cooling - m.power, 0, 0.05);
        });
        if (!door) {
            // At the end of each pause the pressures are the same.
            assert.equal(model.measure(list.at(-1), v).sides, 2);
        }
    })));
    // As it is set at first the food keeps cold enough.
    assert.ok(cycle({}, 500).every((s) => model.measure(s, start).advice === 0));
});

test('what is warmer than the room looks warm, what is colder looks cold', () => {
    for (let room = 20; room <= 40; room++) {
        const s = model.state(moments(set({room})).boils, set({room}));
        const all = Array.from({length: 500}, (_, i) => place(i / 500, room));
        all.forEach((spot) => assert.equal(Math.sign(shade(spot, s) - 0.5), Math.sign(spot.temperature - room)));
        all.filter((spot) => PARTS[spot.part] === 'condenser').forEach((spot) => assert.ok(shade(spot, s) > 0.68));
        const p = model.state(moments(set({room})).boils, set({room, colour: 1}));
        // By pressure: the high side is above that of the air outside, the low side below it.
        assert.ok(shade(place(0.3, room), p) > 0.8 && shade(place(0.7, room), p) < 0.1);
    }
});

test('another setting lets the round go on at the same place of its running or its pause', () => {
    const [v, w] = [set({}), set({room: 40})];
    const [a, b] = [v, w].map((x) => model.round(x).on);
    near(model.rebase(2 + a / 2, v, w), 2 + b / 2, 1e-9);
    near(model.rebase(2 + a + (1 - a) / 4, v, w), 2 + b + (1 - b) / 4, 1e-9);
    assert.equal(model.rebase(2.3, v, set({colour: 1})), 2.3);
    near(model.rebase(2 + a / 2, v, set({door: 1})), 2.5, 1e-9);
});

test('the picture: an arrow is as many watts everywhere', async() => {
    const {ARROW} = await import('../../sim/phenomena/amd/src/refrigerator/scene.js');
    const one = await picture();
    const long = (swarm) => one.read(swarm).reduce((sum, e) => sum + Math.hypot(e[4], e[5], e[6]), 0) * ARROW;
    [[20, 0], [30, 0], [40, 0], [20, 1], [40, 1]].forEach(([room, door]) => {
        const v = set({room, door});
        const turn = moments(v).boils;
        one.at(turn, {room, door});
        const s = model.state(turn, v);
        const [given, taken, leaking] = one.stage.children.filter((o) => o.isInstancedMesh && [7,
            6].includes(o.instanceMatrix.count));
        [[given, s.given], [taken, s.cooling], [leaking, s.leaks]].forEach(([swarm, watts]) => near(long(swarm), watts, 0.7,
            `room ${room}`));
    });
    one.at(moments(start).stop + 0.1);
    const [given, taken] = one.stage.children.filter((o) => o.isInstancedMesh && [7, 6].includes(o.instanceMatrix.count));
    assert.deepEqual([given.count, taken.count], [0, 0]);
    one.scene.dispose();
});

test('the picture: from where one stands the marked refrigerant is to be seen at each moment that names it', async() => {
    const one = await picture();
    const {THREE} = one;
    const ray = new THREE.Raycaster();
    const eye = new THREE.Vector3(1.5, 1.45, 2.6);
    ['hot', 'drops', 'drop', 'boils', 'dry'].forEach((id) => {
        one.at(moments(start)[id]);
        one.parent.updateMatrixWorld(true);
        const marked = one.stage.children.filter((o) => o.isMesh && !o.isInstancedMesh)
            .find((o) => o.position.length() > 0.5 && o.geometry.attributes.position.count > 300 && Math.abs(o.position.z) > 0.1);
        const at = marked.getWorldPosition(new THREE.Vector3());
        ray.set(eye, at.clone().sub(eye).normalize());
        ray.far = eye.distanceTo(at) - 0.03;
        const walls = [];
        one.scene.nodes.cabinet.traverse((o) => o.isMesh && walls.push(o));
        assert.deepEqual(ray.intersectObjects(walls, false).length, 0, `${id} is hidden`);
    });
    one.scene.dispose();
});

test('one slowing for all settings, and as the room sets it each moment is what its name says', () => {
    [2, 3, 4, 5, 6].forEach((thermostat) => [0, 1].forEach((door) => {
        for (let room = 20; room <= 40; room++) {
            const v = set({thermostat, door, room});
            const has = moments(v);
            const o = (id) => at(id, v);
            const what = JSON.stringify(v);
            const where = {hot: 'condenser', drops: 'condenser', liquid: 'drier', drop: 'evaporator', boils: 'evaporator',
                dry: 'suction'};
            Object.entries(where).forEach(([id, part]) => {
                assert.equal(PARTS[o(id).place], part, `${id} ${what}`);
                assert.equal(o(id).compressor, 1, `${id} ${what}`);
            });
            assert.deepEqual(['hot', 'drops', 'liquid', 'drop', 'boils', 'dry'].map((id) => o(id).form), [2, 1, 0, 1, 1, 2], what);
            assert.ok(o('drops').vapour < 100, what);
            assert.equal('stop' in has, model.round(v).on < 1);
            if ('stop' in has) {
                assert.deepEqual([o('start').compressor, o('stop').compressor], [1, 0], what);
            }
            near(model.rate(v) * model.real(v), model.rate(start) * model.real(start), 1e-9, what);
        }
    }));
});

test('heat flows only from warmer to colder: none at the start, then more as the pressures part; the balance holds all the time',
    () => {
    for (let room = 20; room <= 40; room++) {
        [2, 3, 4, 5, 6].forEach((thermostat) => {
            const v = set({room, thermostat});
            const first = model.state(moments(v).start, v);
            assert.deepEqual([first.on, first.given, first.cooling, first.power], [true, 0, 0, 0]);
            const most = at('boils', v).given;
            let before = 0;
            // The first seconds, and on until the compressor stops.
            for (let turn = 0.0002; turn < model.round(v).on; turn += turn < 0.05 ? 0.0005 : 0.02) {
                const s = model.state(turn, v);
                const what = `room ${room}, at ${turn}`;
                near(s.given - s.cooling - s.power, 0, 0.05, what);
                near(s.given / most, 1, 1);
                assert.ok(s.given >= before && s.given > 0, what);
                before = s.given;
                for (let k = 0.01; k < 1; k += 0.07) {
                    const [out, taken] = [1, 4].map((part) => place(mix(STARTS[part], STARTS[part + 1], k), room, s.apart, s.on));
                    assert.ok(out.temperature > room, `${what}: ${s.given} W given at ${out.temperature} degrees`);
                    assert.ok(taken.temperature < -18, `${what}: ${s.cooling} W taken at ${taken.temperature} degrees`);
                    if (out.vapour < 1 || taken.vapour < 1) {
                        [out, taken].filter((x) => x.vapour < 1).forEach((x) => near(x.temperature,
                            boiling(x.pressure).temperature,
                            1e-6, what));
                    }
                }
            }
            near(before, most, 0.1);
        });
    }
});
