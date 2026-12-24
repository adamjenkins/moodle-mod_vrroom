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
 * The three-phase generator: the Checks of its fact sheet (dev-docs phenomena/facts/09-three-phase-generator.md), each by its
 * number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_generator.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {RINGS, TOP, arrows, during, flux, frequency, slotName, slots, voltage}
    from '../../sim/phenomena/amd/src/generator/model.js';

const {model, start} = await phenomenon('generator');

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
/** The states of one turn of the rotor. */
const cycle = (values = {}, steps = 3600) => Array.from({length: steps}, (_, i) => model.state(i / steps * (set(values).poles + 1),
    set(values)));

const angles = Array.from({length: 3600}, (_, i) => i / 10);

check('C1', 'frequency from speed and poles', () => {
    [[2, 3000, 50], [2, 3600, 60], [4, 1800, 60], [6, 1000, 50], [12, 4000, 400]].forEach(([poles, rpm, hertz]) => {
        near(frequency(poles, rpm), hertz, 1e-9);
    });
    // And in the picture: so many cycles of A's voltage in the time of one turn.
    [0, 1, 2].forEach((poles) => {
        const list = cycle({poles}).map((s) => s.voltage[0]);
        const rises = list.filter((x, i) => x > 1e-9 && list[(i + list.length - 1) % list.length] <= 1e-9).length;
        near(rises / (model.real(set({poles})) * (poles + 1)), at('aflux', {poles}).frequency, 1e-9);
    });
});

check('C2', 'the three voltages add up to nothing at every angle', () => {
    angles.forEach((a) => near(voltage(a, 1).reduce((x, y) => x + y, 0), 0, 1e-9));
    cycle({poles: 1}).forEach((s) => near(s.voltage.reduce((x, y) => x + y, 0), 0, 1e-9));
});

check('C3', 'the table of voltages by where the north pole is', () => {
    [[0, 0, -0.866, 0.866], [30, 0.5, -1, 0.5], [90, 1, -0.5, -0.5], [150, 0.5, 0.5, -1], [210, -0.5, 1, -0.5],
        [330, -0.5, -0.5, 1]].forEach(([deg, ...wanted]) => {
        const s = model.state(deg / 360, start);
        near(s.poles.find((p) => p.north).at, deg, 1e-9);
        s.voltage.forEach((e, i) => near(e / 100, wanted[i], 0.001, `phase ${i} at ${deg}`));
    });
});

check('C4', 'no voltage at the most flux, the most voltage without flux', () => {
    [0, 180].forEach((a) => {
        near(Math.abs(flux(a)[0]), Math.max(...angles.map((x) => Math.abs(flux(x)[0]))), 1e-12);
        near(voltage(a, 1)[0], 0, 1e-12);
    });
    [90, 270].forEach((a) => {
        near(flux(a)[0], 0, 1e-12);
        near(Math.abs(voltage(a, 1)[0]), Math.max(...angles.map((x) => Math.abs(voltage(x, 1)[0]))), 1e-12);
    });
    // The voltage is minus the change of the flux, whichever way it turns.
    [0, 1].forEach((direction) => {
        const v = set({direction});
        [0.1, 0.37, 0.81].forEach((turn) => {
            const [a, b] = [turn - 1e-5, turn + 1e-5].map((x) => model.state(x, v).flux[0]);
            near(-(b - a) / 2e-5 / 2 / Math.PI, model.state(turn, v).voltage[0] / 100, 1e-6);
        });
    });
});

check('C5', 'A, B, C counter-clockwise; A, C, B clockwise', () => {
    [[0, 'ABC'], [1, 'ACB']].forEach(([direction, order]) => [0, 1, 2].forEach((poles) => {
        const list = cycle({direction, poles}).slice(0, 3600 / (poles + 1));
        const top = (i) => list.reduce((best, s, k) => (s.voltage[i] > list[best].voltage[i] ? k : best), 0);
        const peaks = [0, 1, 2].map((i) => [top(i), 'ABC'[i]]);
        assert.equal(peaks.sort((a, b) => a[0] - b[0]).map((p) => p[1]).join(''), order);
        assert.equal(Math.sign(list[1].rotor), direction ? -1 : 1);
    }));
});

check('C6', 'the voltage between two lines is 1.732 times as high and leads by 30 degrees', () => {
    const list = cycle();
    const top = (get) => list.reduce((best, s, i) => (get(s) > get(list[best]) ? i : best), 0);
    const [line, phase] = [top((s) => s.line), top((s) => s.voltage[0])];
    near(list[line].line / list[phase].voltage[0], 1.732, 0.0005);
    near((phase - line) / 10, 30, 0.11);
    near(at('apeak').linepeak, 173.2, 0.05);
});

check('C7', 'twice the speed: twice the frequency and voltage; twice the field: twice the voltage only', () => {
    const [one, fast, strong] = [{speed: 1500, field: 50}, {speed: 3000, field: 50}, {speed: 1500, field: 100}]
        .map((v) => at('apeak', v));
    near(fast.frequency / one.frequency, 2, 1e-9);
    near(fast.voltagea / one.voltagea, 2, 1e-9);
    near(strong.frequency / one.frequency, 1, 1e-9);
    near(strong.voltagea / one.voltagea, 2, 1e-9);
});

check('C8', 'the power into three equal resistors is steady', () => {
    cycle({load: 1}).forEach((s) => {
        near(s.voltage.reduce((sum, e) => sum + e * e, 0), 1.5 * 100 ** 2, 1e-6);
        near(model.measure(s, set({load: 1})).power, at('aflux', {load: 1}).power, 1e-9);
    });
});

check('C9', 'the slots, counter-clockwise from 30 degrees', () => {
    assert.equal(slots(1).map(slotName).join(' '), "B' A C' B A' C");
    assert.deepEqual(slots(1).map((s) => s.at), [30, 90, 150, 210, 270, 330]);
    // With more poles: so many slots, so far apart, and the two sides of a coil closer together.
    [[2, 12, 90], [3, 18, 60]].forEach(([p, count, apart]) => {
        const list = slots(p);
        assert.equal(list.length, count);
        list.forEach((s, i) => {
            near(s.at, (i + 0.5) * 360 / count, 1e-9);
            assert.equal(slotName(s), slotName(slots(1)[i % 6]));
            near(Math.min(Math.abs(s.at - s.partner), 360 - Math.abs(s.at - s.partner)), apart, 1e-9);
        });
    });
});

check('C10', 'both slip rings go all the way round', () => {
    assert.equal(RINGS.length, 2);
    RINGS.forEach((ring) => assert.equal(ring.to - ring.from, 360));
});

test('4 poles at 1500 and 6 at 1000 rev/min give 50 Hz too, and more poles more cycles a turn', () => {
    [[0, 3000], [1, 1500], [2, 1000]].forEach(([poles, speed]) => near(at('aflux', {poles, speed}).frequency, 50, 1e-9));
});

test('without a load nothing pushes back; with one, torque times speed is the power', () => {
    assert.equal(at('apeak').torque, 0);
    const [slow, fast] = [1200, 3600].map((speed) => at('apeak', {speed, load: 1}));
    near(slow.power / fast.power, slow.torque * 1200 / (fast.torque * 3600), 1e-9);
    assert.ok(slow.torque > 0);
});

test('each named moment shows what its name says', () => {
    [0, 1].forEach((direction) => [0, 1, 2].forEach((poles) => {
        const o = (id) => at(id, {direction, poles});
        near(o('aflux').fluxa, 100, 1e-9);
        ['a', 'b', 'c'].forEach((x) => near(o(`${x}peak`)[`voltage${x}`], o('aflux').phasepeak, 1e-6));
    }));
});

test('the curves and the turning arrows say what the model says', () => {
    [0, 1].forEach((direction) => [0, 1, 2].forEach((poles) => [1000, 3600].forEach((speed) => {
        const v = set({direction, poles, speed, field: 70});
        for (let turn = 0; turn < 1; turn += 0.0371) {
            const s = model.state(turn * (poles + 1), v);
            s.voltage.forEach((e, i) => {
                near(during(turn, v)[i], e, 1e-9);
                near(Math.sin(arrows(turn, v)[i] * Math.PI / 180) * at('aflux', v).phasepeak, e, 1e-9);
                assert.ok(Math.abs(e) <= TOP);
            });
        }
    })));
});

test('the picture: in each slot lies the winding the model says, and its ends pass outside the rotor', async() => {
    const {ROTOR, WIRE} = await import('../../sim/phenomena/amd/src/generator/scene.js');
    const one = await built('generator');
    const {THREE} = one;
    const ray = new THREE.Raycaster();
    const ids = ['windinga', 'windingb', 'windingc'];
    [0, 1, 2].forEach((poles) => {
        one.at(0.13, {poles});
        const shown = ids.map((id) => one.scene.nodes[id].children.find((o) => o.visible));
        const middle = one.scene.nodes.shaft.position;
        slots(poles + 1).forEach((slot) => {
            const deg = slot.at * Math.PI / 180;
            ray.set(new THREE.Vector3(middle.x + WIRE.at * Math.cos(deg), middle.y + WIRE.at * Math.sin(deg), 2),
                new THREE.Vector3(0, 0, -1));
            assert.equal(shown.indexOf(ray.intersectObjects(shown, false)[0].object), slot.phase,
                `${slotName(slot)} at ${slot.at}`);
        });
        shown.forEach((o) => {
            const p = o.geometry.attributes.position;
            const least = Math.min(...Array.from({length: p.count}, (_, i) => Math.hypot(p.getX(i), p.getY(i))));
            assert.ok(least > ROTOR + 0.01, `${least}`);
        });
        ['rotor', 'fieldcoil'].forEach((id) => {
            const p = one.scene.nodes[id].children.find((o) => o.visible);
            p.traverse((o) => o.isMesh && Array.from({length: o.geometry.attributes.position.count}, (_,
                i) => Math.hypot(o.geometry.attributes
                .position.getX(i), o.geometry.attributes.position.getY(i))).forEach((far) => assert.ok(far <= ROTOR + 1e-6,
                    `${id} ${far}`)));
        });
    });
    one.scene.dispose();
});

test('the picture: the slip rings are whole, and the dots and crosses follow the current', async() => {
    const one = await built('generator');
    const {THREE} = one;
    one.at(0.2, {load: 1});
    const ring = one.scene.nodes.sliprings.children[0];
    const middle = one.scene.nodes.shaft.position;
    const ray = new THREE.Raycaster();
    [-0.37, -0.45].forEach((z) => {
        for (let deg = 0; deg < 360; deg += 5) {
            const [x, y] = [Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180)];
            ray.set(new THREE.Vector3(middle.x + x, middle.y + y, middle.z + z), new THREE.Vector3(-x, -y, 0));
            near(1 - ray.intersectObject(ring)[0].distance, 0.062, 0.0005);
        }
    });
    const [toward, away] = one.parent.children.filter((o) => o.isInstancedMesh && o.instanceMatrix.count === 18);
    const matrix = new THREE.Matrix4();
    const seen = (swarm) => Array.from({length: swarm.count}, (_, i) => {
        swarm.getMatrixAt(i, matrix);
        const deg = Math.atan2(matrix.elements[13] - middle.y, matrix.elements[12] - middle.x) * 180 / Math.PI;
        return Math.round((deg + 360) % 360);
    }).sort((a, b) => a - b);
    // N facing slot A: A toward the viewer, A' away; B and C the other way round.
    one.at(0.25, {load: 1});
    assert.deepEqual([seen(toward), seen(away)], [[30, 90, 150], [210, 270, 330]]);
    one.at(0.25, {load: 0});
    assert.deepEqual([toward.count, away.count], [0, 0]);
    one.scene.dispose();
});

test('as the room sets it, each moment is what its name says, with every setting', () => {
    for (let speed = 1000; speed <= 3600; speed += 100) {
        [0, 1, 2].forEach((poles) => [0, 1].forEach((direction) => [0, 1].forEach((load) => [50, 75, 100].forEach((field) => {
            const v = {speed, poles, direction, load, field};
            const what = JSON.stringify(v);
            const o = (id) => at(id, v);
            assert.deepEqual(Object.keys(moments(set(v))).sort(), ['aflux', 'apeak', 'bpeak', 'cpeak']);
            const most = o('aflux').phasepeak;
            near(o('aflux').voltagea, 0, 1e-9, what);
            near(Math.abs(o('aflux').fluxa), field, 1e-9, what);
            // A north pole is there, on the axis of A.
            assert.ok(o('aflux').s.poles.some((p) => p.north && Math.abs(Math.sin(p.at * Math.PI / 360)) < 1e-9), what);
            ['a', 'b', 'c'].forEach((x) => near(o(`${x}peak`)[`voltage${x}`] / most, 1, 1e-6, `${x} ${what}`));
            // One slowing for all settings.
            near(1 / model.rate(set(v)) / model.real(set(v)), 400, 1e-6, what);
        }))));
    }
});

test('the moments come in every cycle of the voltages, not only in the first of a turn', () => {
    [0, 1, 2].forEach((poles) => [0, 1].forEach((direction) => {
        const v = set({poles, direction});
        const has = moments(v);
        // So many cycles in the time of one turn of the rotor.
        near(60 / v.speed / model.real(v), poles + 1, 1e-9);
        for (let n = 0; n < 3 * (poles + 1); n++) {
            ['a', 'b', 'c'].forEach((x) => near(model.measure(model.state(n + has[`${x}peak`], v), v)[`voltage${x}`],
                100 * (poles + 1), 1e-3, `${x} in cycle ${n}`));
            near(model.measure(model.state(n + has.aflux, v), v).voltagea, 0, 1e-3);
        }
    }));
});

test('turned the other way, or with other poles, the rotor goes on from where it is', () => {
    const round = (deg) => ((deg % 360) + 360) % 360;
    [0, 1, 2].forEach((a) => [0, 1, 2].forEach((b) => [0, 1].forEach((from) => [0, 1].forEach((to) => {
        const [v, w] = [set({poles: a, direction: from}), set({poles: b, direction: to})];
        [0, 0.25, 1.4, 2.9, 7.3].forEach((turn) => {
            const next = model.rebase(turn, v, w);
            assert.ok(next >= 0);
            near(Math.cos((model.state(next, w).rotor - model.state(turn, v).rotor) * Math.PI / 180), 1, 1e-9,
                `${turn}: ${round(model.state(turn, v).rotor)}`);
        });
    }))));
    assert.equal(model.rebase(7.3, start, set({speed: 1200, load: 1})), 7.3);
});

test('the letters beside the dots: the higher voltage has the higher letter, and none lies on another', async() => {
    const {apart} = await import('../../sim/phenomena/amd/src/generator/scene.js');
    [50, 100].forEach((field) => [1000, 3600].forEach((speed) => cycle({field, speed}, 720).forEach((s) => {
        const at = apart(s.voltage.map((e) => e / 800), 0.048);
        [[0, 1], [1, 2], [0, 2]].forEach(([i, k]) => {
            assert.ok(Math.abs(at[i] - at[k]) >= 0.048 - 1e-9);
            if (Math.abs(s.voltage[i] - s.voltage[k]) > 1e-9) {
                assert.equal(Math.sign(at[i] - at[k]), Math.sign(s.voltage[i] - s.voltage[k]));
            }
        });
    })));
});

test('with every setting there is something to see: arrows long enough, and signs with the load on', async() => {
    const one = await built('generator');
    const [toward, away] = one.parent.children.filter((o) => o.isInstancedMesh && o.instanceMatrix.count === 18);
    [0, 1, 2].forEach((poles) => {
        const v = set({poles, speed: model.PARAMS[0].min, field: model.PARAMS[2].min, load: 1});
        assert.ok(at('apeak', v).phasepeak >= 16);
        one.at(moments(v).apeak, v);
        assert.equal(toward.count + away.count, 6 * (poles + 1));
    });
    one.scene.dispose();
});

test('six poles at 1000 rev/min, the least speed there is, give 50 Hz', () => {
    assert.equal(model.PARAMS.find((p) => p.id === 'speed').min, 1000);
    near(at('apeak', {poles: 2, speed: 1000}).frequency, 50, 1e-9);
});

test('a turning arrow has a head of at most 40 % of its length, with every setting', async() => {
    const one = await built('generator');
    const arrowsOf = [];
    one.scene.nodes.phasors.traverse((o) => o.set && o.children.length === 2 && arrowsOf.push(o));
    assert.equal(arrowsOf.length, 3);
    [50, 75, 100].forEach((field) => [1000, 1500, 3600].forEach((speed) => [0, 1, 2].forEach((poles) => {
        one.at(0.13, {field, speed, poles});
        arrowsOf.forEach(({children: [shaft, head]}) => {
            head.geometry.computeBoundingBox();
            const {min, max} = head.geometry.boundingBox;
            const tall = (max.y - min.y) * head.scale.y;
            assert.ok(tall <= 0.4 * head.position.y + 1e-9, `${tall} of ${head.position.y}`);
            near(shaft.scale.y + tall, head.position.y, 1e-6);
        });
    })));
    one.scene.dispose();
});
