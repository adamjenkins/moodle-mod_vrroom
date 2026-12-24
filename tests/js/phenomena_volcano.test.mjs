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
import {built, check} from './support/phenomenon.mjs';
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

check('C6', 'most of the column is hot air rising', () => {
    const up = model.levels(start).filter((l) => l.from >= 0);
    const high = Math.max(...up.map((l) => l.to));
    const warm = up.find((l) => l.id === 'convection');
    near((warm.to - warm.from) / high, 0.9, 0.02);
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
        assert.deepEqual(levels.map((l) => l.id), ['dissolved', 'bubbles', 'fragments', 'thrust', 'convection', 'umbrella']);
        levels.forEach((l, i) => {
            assert.ok(l.to > l.from, l.id);
            assert.ok(i === 0 || l.from === levels[i - 1].to);
        });
    }
});

check('C9', '18 May 1980, one thing after another', () => {
    const at = [(s) => s.quake, (s) => s.slid > 0, (s) => s.blast > 0, (s) => s.column > 0, (s) => s.flow > 0, (s) => s.peak,
        (s) => s.peak === false && s.flow > 0 && s.share > 0.65 && s.column === 0].map((is) => first(HELENS, is));
    at.forEach((turn, i) => assert.ok(turn !== null && (i === 0 || turn > at[i - 1]), at.join(' ')));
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

test('the picture is true to scale: the column over the cone, the store under it; 1980 goes north, to the right', async() => {
    const one = await built('volcano');
    const box = (o) => new one.THREE.Box3().setFromObject(o);
    const cone = box(one.at(0, {}).nodes.cone);
    const km = (cone.max.x - cone.min.x) / 16.8;
    const {nodes} = one.scene;
    const foot = one.THREE.MathUtils.clamp(cone.max.y - 2.5 * km, 0, 2);
    near((foot - box(nodes.store).max.y) / km, 6, 0.1, 'the top of the store');
    near((foot - box(nodes.store).min.y) / km, 14, 0.1, 'its foot');
    assert.ok((box(nodes.store).max.x - box(nodes.store).min.x) / km <= 1.01, 'at most 1 km wide');
    // Where the bodies of a swarm are.
    const places = (made) => {
        const matrix = new one.THREE.Matrix4();
        return Array.from({length: made.count}, (_, i) => {
            made.getMatrixAt(i, matrix);
            const e = matrix.elements;
            return {size: e[0], x: e[12] / km, y: (e[13] - foot) / km};
        }).filter((q) => q.size > 0);
    };
    const helens = {story: 1};
    one.at(model.moments(helens).umbrella, helens);
    const roof = places(nodes.umbrella.children[0]).map((q) => q.y);
    near(roof.reduce((a, b) => a + b, 0) / roof.length, model.HELENS.column + 1, 1, 'the cloud of 1980');
    one.at(model.moments(helens).blast, helens);
    [nodes.blast, nodes.slide].forEach((node) => assert.ok(places(node.children[0]).every((q) => q.x > 0), 'to the north'));
    one.at(model.moments(helens).flows, helens);
    const flow = places(nodes.flow.children[nodes.flow.children.length - 1]).map((q) => q.x);
    assert.ok(Math.min(...flow) > 0 && Math.max(...flow) <= 8.1);
    one.scene.dispose();
});
