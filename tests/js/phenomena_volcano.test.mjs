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
 * A stratovolcano and its eruption: the checks of the fact sheet 30.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_volcano.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {bind} from '../../sim/phenomena/amd/src/sim.js';
import * as model from '../../sim/phenomena/amd/src/volcano/model.js';

/** Near enough: what the sheet says, and its tolerance. */
const near = (is, wanted, by, what = '') => assert.ok(Math.abs(is - wanted) <= by, `${what} ${is}, not ${wanted} +- ${by}`);
const start = Object.fromEntries(model.PARAMS.map((p) => [p.id, p.start]));
const having = (values) => Object.assign({}, start, values);

const RUNNY = having({thick: 0, gas: 2});
const HELENS = having({story: 1});
/** When something is first so in a cycle. */
const first = (v, is) => {
    for (let turn = 0; turn < 1; turn += 0.001) {
        if (is(model.state(turn, v))) {
            return turn;
        }
    }
    return null;
};

check('C1', 'the slopes of the cone', () => {
    near(model.slope(model.CONE.foot), 10, 0.1);
    near(model.slope(model.CONE.crater), 30, 0.1);
    near(model.cone(model.CONE.crater), 2.5, 1e-6);
    for (let r = model.CONE.crater; r < model.CONE.foot - 0.1; r += 0.05) {
        const drawn = Math.atan((model.cone(r) - model.cone(r + 0.05)) / 0.05) * 180 / Math.PI;
        assert.ok(drawn >= 10 && drawn <= 30, `${drawn} at ${r}`);
        assert.ok(model.slope(r) > model.slope(r + 0.05), 'steeper at the top');
    }
});

check('C2', 'how deep the magma is stored', () => near(model.STORE.top, 6, 0));

check('C3', 'the conduit is narrow', () => {
    for (let depth = 0.5; depth < 6; depth += 0.1) {
        assert.ok(model.conduit(depth) <= 0.04);
    }
    assert.ok(model.conduit(0) > model.conduit(1), 'it opens at the top');
});

check('C4', 'how high the column gets', () => {
    [[1e6, 7.8], [1e7, 13.2], [1e8, 22.2]].forEach(([rock, high]) => near(model.column(rock), high, 0.1, `${rock} kg/s`));
});

check('C5', 'more rock a second, a higher column', () => {
    let before = 0;
    for (let power = 5; power <= 8; power += 0.5) {
        const high = Math.max(...Array.from({length: 100}, (_, i) => model.state(i / 100, having({power})).column));
        assert.ok(high > before);
        before = high;
    }
});

check('C6', 'the cloud spreads well below the top of the column', () => {
    for (const v of [start, HELENS]) {
        const up = model.levels(v).filter((l) => l.from >= 0);
        const high = Math.max(...up.map((l) => l.to));
        const roof = up.find((l) => l.id === 'umbrella');
        near((roof.from + roof.to) / 2 / high, 0.7, 0.1, 'the middle of the cloud');
        assert.ok(roof.to < 0.9 * high, 'a dome of cloud above it');
        const warm = up.find((l) => l.id === 'convection');
        assert.ok(warm.to - warm.from > 0.5 * high, 'most of the height is hot air rising');
    }
});

check('C7', 'where the foam breaks', () => {
    [start, HELENS, having({gas: 7}), having({gas: 4, thick: 1})].forEach((v) => {
        near(model.bubbles(model.breaking(v), v), 0.75, 0.01);
        assert.ok(model.bubbles(model.breaking(v) + 0.3, v) < 0.75);
    });
    assert.equal(model.breaking(RUNNY), null);
});

check('C8', 'what is above what', () => {
    for (const v of [start, HELENS]) {
        const levels = model.levels(v);
        assert.deepEqual(levels.map((l) => l.id), ['dissolved', 'bubbles', 'fragments', 'thrust', 'convection', 'umbrella',
            'top']);
        levels.forEach((l, i) => {
            assert.ok(l.to > l.from, l.id);
            assert.ok(i === 0 || l.from === levels[i - 1].to);
        });
    }
});

check('C9', '18 May 1980, one thing after another', () => {
    const phase = (n) => (s) => model.measure(s, HELENS).height80 === n;
    const at = [(s) => s.quake, (s) => s.slid > 0, (s) => s.blast > 0, phase(0), phase(1), (s) => s.flowing, phase(3),
        (s) => s.share > 0.5 && !s.erupting, (s) => s.dome > 0].map((is) => first(HELENS, is));
    at.forEach((turn, i) => assert.ok(turn !== null && (i === 0 || turn > at[i - 1]), at.join(' ')));
    // The first mudflows come soon, before the flows of ash and rock have ended.
    const mud = first(HELENS, (s) => s.lahars.some((l) => l.grown > 0));
    assert.ok(mud > at[2] && mud < at[5], `${mud}`);
});

check('C10', 'the blast goes north', () => {
    assert.equal(model.state(first(HELENS, (s) => s.blast > 0), HELENS).towards, 'north');
    assert.equal(first(start, (s) => s.blast > 0), null, 'only in 1980');
});

check('C11', 'how hot the flows of ash and rock are', () => {
    const flowing = (v) => model.state(first(v, (s) => s.flowing), v).heat;
    assert.deepEqual(flowing(start), [200, 700]);
    assert.ok(flowing(HELENS)[0] >= 700);
});

check('C12', 'what the summit lost', () => {
    near(model.state(0.9, HELENS).lost, 1314, 0);
    near(model.state(0.9, HELENS).lost * 0.3048, 400, 1);
    assert.equal(model.state(0.1, HELENS).lost, 0);
});

check('C13', 'lava is slower than a flow of ash and rock', () => {
    for (const v of [start, HELENS, RUNNY]) {
        const s = model.state(0.6, v);
        assert.ok(Math.max(...s.lavaspeed) < Math.min(...s.flowspeed));
    }
});

check('C14', '1980: magma stands in the cone, under the bulge, and the slide uncovers it', () => {
    const {CRYPTO} = model;
    const volume = 4 / 3 * Math.PI * Math.pow(CRYPTO.radius, 3);
    near(volume, 0.11, 0.02, 'cubic km');
    const turn = first(HELENS, (s) => s.quake);
    const s = model.state(turn, HELENS);
    assert.equal(s.crypto, 1);
    const deep = (state) => {
        let least = Infinity;
        for (let north = -1; north < 4; north += 0.02) {
            least = Math.min(least, Math.hypot(north - CRYPTO.north, model.ground(north, 0, state) - CRYPTO.up) - CRYPTO.radius);
        }
        return least;
    };
    assert.ok(deep(s) > 0.1 && deep(s) < 0.6, `${deep(s)} km under the surface`);
    assert.ok(Math.abs(CRYPTO.north - model.BULGE.north) < 0.5, 'under the bulge');
    // After the slide the ground there lies lower than the magma's top.
    const after = model.ground(CRYPTO.north, 0, {bulge: 0, slid: 1});
    assert.ok(after < CRYPTO.up + CRYPTO.radius);
    assert.equal(first(start, (state) => state.crypto > 0), null, 'only in 1980');
});

check('C15', '1980: the ash goes east to east-north-east', () => {
    const {wind, drift} = model.state(first(HELENS, (s) => s.flowing), HELENS);
    assert.ok(wind > 0);
    const angle = Math.atan2(drift.north, drift.east) * 180 / Math.PI;
    assert.ok(angle >= 0 && angle <= 45, `${angle} degrees north of east`);
});

check('C16', '1980: mudflows in several valleys, the largest north and then west', () => {
    const {VALLEYS} = model;
    assert.ok(VALLEYS.length > 2);
    const big = VALLEYS.filter((l) => l.largest);
    assert.equal(big.length, 1);
    const [from, far, end] = [big[0].way(0), big[0].way(0.6), big[0].way(1)];
    assert.ok(far[0] > from[0] + 2, 'north');
    assert.ok(end[1] < far[1] - 1.5, 'then west');
    const sides = VALLEYS.filter((l) => !l.largest).map((l) => Math.sign(l.way(1)[1]));
    assert.ok(sides.includes(-1) && sides.includes(1), 'down the west and the east side');
    const s = model.state(model.moments(HELENS).lahar, HELENS);
    assert.ok(s.lahars.every((l) => l.grown > 0.5));
});

check('C17', 'how deep the first bubbles come', () => {
    [[1, 0.4], [3, 2.6], [5, 6.3], [7, 11]].forEach(([gas, deep]) => near(model.firstBubbles(gas), deep, 0.1, `${gas} %`));
    // The magma of 1980 held 4.6 %, whatever the visitor has set.
    near(model.levels(having({story: 1, gas: 1}))[1].from, -model.firstBubbles(4.6), 1e-9);
});

check('C18', 'the same gas can explode or not: it depends on whether it gets out', () => {
    for (const thick of [1, 2]) {
        const outcomes = [0, 1, 2].map((escape) => model.outcome(having({gas: 5, thick, escape})));
        assert.equal(outcomes[0], 'explosive');
        assert.notEqual(outcomes[2], 'explosive');
    }
    // In quiet magma the bubbles get fewer again near the top.
    const quiet = having({gas: 5, escape: 2});
    assert.ok(model.bubbles(0, quiet) < model.bubbles(model.firstBubbles(5) * 0.4, quiet) * 0.6);
    // Near the middle it says that both can happen.
    const says = new Set();
    for (let gas = 1; gas <= 7; gas += 0.5) {
        [0, 1, 2].forEach((thick) => [0, 1, 2].forEach((escape) => {
            const v = having({gas, thick, escape});
            says.add(model.measure(model.state(0, v), v).outcome);
        }));
    }
    assert.deepEqual([...says].sort(), [0, 1, 2, 3, 4, 5]);
});

check('C19', '1980: how high the cloud is said to be', () => {
    for (let turn = 0; turn < 1; turn += 0.001) {
        const s = model.state(turn, HELENS);
        const out = model.measure(s, HELENS);
        assert.equal(out.column, null, 'no height above the vent');
        if (s.flowing) {
            assert.equal(out.height80, 2, 'low fountains');
            assert.ok(s.share < 0.6 || s.column < 5, `${s.column} km while the flows run`);
        }
    }
    assert.ok(model.HELENS.cloud >= 24 && model.HELENS.again === 19);
});

check('C20', '1980: the dome that lasted', () => {
    near(model.DOMES.helens.wide, 1.08, 0.02);
    near(model.DOMES.helens.high, 0.267, 0.001);
    assert.ok(model.DOMES.own.wide <= 2 * model.CONE.crater, 'the own one fits its crater');
});

test('only the controls that count are offered', () => {
    const {offers} = model;
    assert.deepEqual(offers(HELENS), ['story', 'view']);
    assert.ok(['gas', 'escape', 'thick', 'power', 'wind'].every((id) => offers(start).includes(id)));
    assert.ok(['power', 'wind'].every((id) => !offers(RUNNY).includes(id)));
    // What isn't offered changes nothing.
    for (const [v, id, x] of [[HELENS, 'gas', 1], [HELENS, 'wind', 0],
        [HELENS, 'power', 5], [RUNNY, 'power', 8], [RUNNY, 'wind', 2]]) {
        for (let turn = 0; turn < 1; turn += 0.05) {
            const other = Object.assign({}, v, {[id]: x});
            assert.deepEqual(model.state(turn, other), model.state(turn, v), id);
        }
    }
});

test('1980: as much is gone as slid away, the summit as much lower, the crater open to the north', () => {
    const [before, after] = [{bulge: 0, slid: 0}, {bulge: 0, slid: 1}];
    let [gone, summit] = [0, 0];
    const step = 0.04;
    for (let north = -6; north <= 6; north += step) {
        for (let east = -6; east <= 6; east += step) {
            const left = model.ground(north, east, after);
            gone += (model.ground(north, east, before) - left) * step * step;
            summit = Math.max(summit, left);
        }
    }
    near(gone, 2.5, 0.1, 'cubic km');
    near(2.5 - summit, 0.4, 0.01, 'the summit');
    // From the vent to the north one goes nowhere far up; to the south there is a wall.
    const floor = model.ground(0, 0, after);
    assert.ok(Math.max(...Array.from({length: 60}, (_, i) => model.ground(i / 10, 0, after))) < floor + 0.15);
    assert.ok(model.ground(-1, 0, after) > floor + 0.5);
});

test('the picture is true to scale at both sizes; 1980 goes north, to the left, and its ash away from the visitor', async() => {
    const one = await built('volcano');
    const {nodes} = one.scene;
    const foot = 0.8;
    const box = (o) => {
        const all = new one.THREE.Box3();
        o.traverseVisible((q) => q.isMesh && !q.isInstancedMesh && all.expandByObject(q, true));
        return all;
    };
    const matrix = new one.THREE.Matrix4();
    // Where the bodies of the swarms in a part are (km), of those that are shown.
    const places = (node, km) => {
        const list = [];
        node.traverseVisible((made) => made.isInstancedMesh && Array.from({length: made.count}, (_, i) => {
            made.getMatrixAt(i, matrix);
            const e = matrix.elements;
            return e[0] > 0 && list.push({x: e[12] / km, y: (e[13] - foot) / km, z: e[14] / km});
        }));
        return list;
    };
    const mean = (list, id) => list.reduce((sum, q) => sum + q[id], 0) / list.length;
    const at = model.moments(HELENS);
    for (const view of [0, 1]) {
        const km = [0.05, 0.2][view];
        const v = {story: 1, view};
        one.at(0, {view});
        near((box(nodes.cone).max.y - foot) / km, 2.5, 0.01, 'the cone');
        assert.equal(nodes.store.children[view].children.length > 0, view === 0);
        one.at(at.bulge, v);
        const magma = box(nodes.crypto);
        assert.ok(magma.min.x / km < -0.9 && magma.max.y < foot + 2.2 * km, 'in the north side');
        assert.ok(magma.max.y > foot + 1.8 * km);
        one.at(at.blast, v);
        assert.ok(places(nodes.blast, km).every((q) => q.x < 0), 'the blast goes north');
        assert.ok([1, -1].every((k) => places(nodes.blast, km).some((q) => q.z * k > 1)), 'half the way round');
        assert.ok(mean(places(nodes.flow, km).concat({x: 0}), 'x') <= 0);
        one.at(at.flows, v);
        assert.ok(mean(places(nodes.flow, km), 'x') < -1);
        assert.ok(Math.max(...places(nodes.column, km).map((q) => q.y)) < 6, 'low fountains');
        one.at(at.lahar, v);
        const mud = box(nodes.lahar);
        assert.ok(mud.max.z / km > 1.5 && mud.min.z / km < -2, 'on the west and the east side');
        // Nothing sticks out of the frame at the larger size.
        for (const moment of Object.values(at)) {
            one.at(moment, v);
            ['column', 'umbrella', 'flow', 'blast', 'ash', 'lahar'].forEach((id) => places(nodes[id], km).forEach((q) =>
                assert.ok(foot + q.y * km < 2.3 && Math.abs(q.x * km) < 1, `${id} at ${q.x}, ${q.y}`)));
        }
    }
    one.at(at.umbrella, HELENS);
    const s = model.state(at.umbrella, HELENS);
    const roof = places(nodes.umbrella, 0.05);
    near((mean(roof, 'y') - s.vent) / s.column, 0.7, 0.05, 'the level of the cloud');
    assert.ok(mean(roof, 'z') < -1 && mean(roof, 'x') < 0, 'east to east-north-east');
    one.scene.dispose();
});

check('C21', 'the magma in the conduit does not sink while the side slides', () => {
    const at = model.moments(HELENS);
    let before = -100;
    for (let turn = at.bulge; turn < at.blast; turn += 0.001) {
        const {magma, vent} = model.state(turn, HELENS);
        assert.ok(magma >= before - 1e-9 && magma <= vent, `${magma} km at ${turn}`);
        before = magma;
    }
});

check('C19', 'heights of 1980 from sea level, drawn from the new vent', () => {
    const at = model.moments(HELENS);
    // The new vent: as much lower than the old summit as the crater's floor is, above sea level.
    const vent = 9677 * 0.3048 / 1000 - (2.5 - model.state(at.dome, HELENS).vent);
    near(vent, 1.9, 0.05);
    near(model.state(0.4, HELENS).column + vent, 24, 0.01);
    near(model.state(0.76, HELENS).column + vent, 19, 0.01);
    near(model.state(at.umbrella, HELENS).column + vent, 17.2, 0.1);
});

check('C9', 'the largest mudflow begins some hours after the slide, while the flows still run', () => {
    const turns = Array.from({length: 1000}, (_, i) => i / 1000);
    const largest = model.VALLEYS.find((one) => one.largest).id;
    const begins = turns.find((turn) => model.state(turn, HELENS).lahars.find((one) => one.id === largest).grown > 0);
    const s = model.state(begins, HELENS);
    assert.ok(s.flowing, `begins in ${s.step}`);
    assert.ok(model.state(model.moments(HELENS).lahar, HELENS).lahars.every((one) => one.grown === 1));
});

check('C22', 'each story has its own readouts', () => {
    assert.deepEqual(model.shows(HELENS), ['stage', 'time', 'height80']);
    assert.deepEqual(model.shows(start), ['stage', 'outcome', 'column']);
    assert.deepEqual(model.shows(RUNNY), ['stage', 'outcome']);
    for (let turn = 0; turn < 1; turn += 0.01) {
        const out = model.measure(model.state(turn, HELENS), HELENS);
        assert.ok(model.shows(HELENS).every((id) => Number.isInteger(out[id])), `at ${turn}`);
    }
});

check('C23', 'each sign at the edge of the block is seen at some time', async() => {
    const one = await built('volcano');
    const seen = new Set();
    const all = new Set();
    for (const v of [{}, {view: 1}, {story: 1}, {story: 1, view: 1}]) {
        for (let turn = 0; turn < 1; turn += 0.01) {
            one.at(turn, v);
            one.parent.traverse((o) => o.name.startsWith('sign-') && all.add(o.name));
            one.parent.traverseVisible((o) => o.name.startsWith('sign-') && seen.add(o.name));
        }
    }
    assert.deepEqual([...seen].sort(), ['sign-blast', 'sign-column', 'sign-conduit', 'sign-flow', 'sign-lahar', 'sign-slide']);
    assert.deepEqual([...all].sort(), [...seen].sort());
    one.scene.dispose();
});

test('a moment is the same after the room has rounded it (exhibit.js SIM_ROUND: a millionth)', async() => {
    const {data} = await phenomenon('volcano');
    const said = (v, turn) => {
        const out = model.measure(model.state(turn, v), v);
        return data.outputs.filter((o) => o.id in out).map((o) => (o.names || out[o.id] === null ? out[o.id] : 'a number'));
    };
    const all = model.PARAMS.flatMap((p) => Array.from({length: Math.round((p.max - p.min) / p.step) + 1}, (_, n) =>
        Object.assign({}, start, {[p.id]: p.min + n * p.step})));
    for (const v of [...all, ...all.map((v) => Object.assign({}, v, {story: 1}))]) {
        for (const [id, at] of Object.entries(model.moments(v))) {
            const now = said(v, at);
            for (const near of [-2e-6, -1e-6, 0, 1e-6, 2e-6].map((d) => Math.round((at + d) * 1e6) / 1e6).filter((x) => x >= 0)) {
                assert.deepEqual(said(v, near), now, `${id} at ${near} ${JSON.stringify(v)}`);
            }
        }
    }
});

test('1980 ends with a dome and says so', () => {
    const v = having({story: 1});
    assert.equal(model.measure(model.state(model.moments(v).blast, v), v).outcome, 0);
    assert.equal(model.measure(model.state(model.moments(v).dome, v), v).outcome, 2);
});

test('1980: nothing of the magma and no boulder hangs over the ground', async() => {
    const one = await built('volcano');
    const {nodes} = one.scene;
    const matrix = new one.THREE.Matrix4();
    const at = model.moments(HELENS);
    for (const view of [0, 1]) {
        const km = [0.05, 0.2][view];
        // From the slide to the dome, and a little beyond each moment.
        for (let turn = at.slides; turn < 1; turn += 0.004) {
            const v = having({story: 1, view});
            one.at(turn, v);
            const s = model.state(turn, v);
            const over = (x, y, z) => (y - 0.8) / km - model.ground(-x / km, -z / km, s);
            nodes.crypto.traverseVisible((o) => {
                const points = o.isMesh && o.geometry.getAttribute('position');
                for (let i = 0; points && i < points.count; i++) {
                    const p = new one.THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(o.matrixWorld);
                    assert.ok(over(p.x, p.y, p.z) < 0.05, `magma ${over(p.x, p.y, p.z)} km over the ground at ${turn}`);
                }
            });
            nodes.lahar.traverseVisible((o) => o.isInstancedMesh && Array.from({length: o.count}, (_, i) => {
                o.getMatrixAt(i, matrix);
                const e = matrix.elements;
                // The mud of the three smaller valleys is 0.05 km thick, the largest one lies on the rubble of the slide.
                const [size, valley] = [e[0] / km, model.VALLEYS[i % model.VALLEYS.length]];
                return e[0] > 0 && !valley.largest && assert.ok(over(e[12], e[13], e[14]) <= 0.055 + size,
                    `boulder ${over(e[12], e[13], e[14])} km over the ground, size ${size}`);
            }));
        }
    }
    one.scene.dispose();
});

check('C24', 'the title of a moment goes when the reading says something else', async() => {
    const {data} = await phenomenon('volcano');
    const module = bind('volcano');
    const before = globalThis.window;
    globalThis.window = {require: (files, done) => done(model)};
    await module.reader().ready;
    globalThis.window = before;
    const start = Object.fromEntries(model.PARAMS.map((p) => [p.id, p.start]));
    const tries = [start, ...model.PARAMS.flatMap((p) => [p.min, p.max].map((x) => Object.assign({}, start, {[p.id]: x})))];
    const stage = (turn, v) => model.measure(model.state(turn, v), v).stage;
    tries.forEach((v) => {
        const moments = model.moments(v);
        const values = model.PARAMS.map((p) => v[p.id]);
        for (let i = 0; i < 720; i++) {
            const id = module.now([i / 720], values, {stages: data.stages || []});
            if (id) {
                assert.equal(stage(i / 720, v), stage(moments[id] + 1e-7, v), `${id} at ${i / 720} of ${JSON.stringify(v)}`);
            }
        }
    });
});
