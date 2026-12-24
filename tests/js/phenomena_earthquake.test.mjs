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
 * Earthquake waves through the Earth: the checks of the fact sheet 31.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_earthquake.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import * as model from '../../sim/phenomena/amd/src/earthquake/model.js';

/** Near enough: what the sheet says, and its tolerance. */
const near = (is, wanted, by, what = '') => assert.ok(Math.abs(is - wanted) <= by, `${what} ${is}, not ${wanted} +- ${by}`);
const start = Object.fromEntries(model.PARAMS.map((p) => [p.id, p.start]));
const having = (values) => Object.assign({}, start, values);

check('C1', 'P comes before S wherever both come', () => {
    for (let d = 1; d <= 180; d++) {
        const [p, s] = [model.arrival('p', d), model.arrival('s', d)];
        assert.ok(!p || !s || p.time < s.time, `at ${d} degrees`);
    }
});

check('C2', 'P at 30, 60 and 90 degrees', () => {
    [[30, 6.2], [60, 10.1], [90, 13.0]].forEach(([d, t]) => near(model.arrival('p', d).time, t, 0.1, `P at ${d}`));
});

check('C3', 'S at 30, 60 and 90 degrees', () => {
    [[30, 11.2], [60, 18.4], [90, 23.9]].forEach(([d, t]) => near(model.arrival('s', d).time, t, 0.1, `S at ${d}`));
});

check('C4', 'S minus P at 60 degrees', () => {
    near(model.arrival('s', 60).time - model.arrival('p', 60).time, 8.2, 0.1);
});

check('C5', 'P through the centre', () => near(model.arrival('p', 180).time, 20.2, 0.1));

check('C6', 'no S in the outer core', () => {
    for (let depth = 2892; depth < 5149; depth += 50) {
        assert.equal(model.speed('s', depth), 0);
    }
    for (let p = 1; p < 1990; p += 7) {
        const ray = model.trace('s', p);
        assert.ok(!ray || ray.points.every((q) => q.r >= 3480 - 1e-6), `S with p ${p}`);
    }
    // What is drawn, too.
    model.fan().s.forEach((ray) => assert.ok(ray.points.every((q) => q.r >= 3480 - 1e-6)));
});

check('C7', 'the last direct S', () => near(model.edges().s, 103, 0.5));

check('C8', 'the last direct P', () => near(model.edges().p, 97.8, 0.5));

check('C9', 'the first P through the outer core', () => near(model.edges().outer, 144.7, 0.7));

check('C10', 'r sin(i) / v is the same all along a ray', () => {
    for (const ray of [...model.fan().p, ...model.fan().s]) {
        for (let i = 1; i < ray.points.length; i++) {
            const [a, b] = [ray.points[i - 1], ray.points[i]];
            const turn = (b.angle - a.angle) * Math.PI / 180;
            const r = (a.r + b.r) / 2;
            // Near the lowest point, and in the innermost shell, a piece is too curved to read an angle from.
            if (Math.min(a.r, b.r) < 100 || Math.abs(a.r - b.r) < 5 || turn > 0.03) {
                continue;
            }
            const x = [a, b].map((q, k) => [q.r * Math.sin(k * turn), q.r * Math.cos(k * turn)]);
            const long = Math.hypot(x[1][0] - x[0][0], x[1][1] - x[0][1]);
            // The angle to the vertical in the middle of the piece, by the area the piece and the centre span.
            const sine = a.r * b.r * Math.sin(turn) / long / r;
            const v = (long / (b.t - a.t)) / 60;
            assert.ok(Math.abs(r * sine / v / ray.p - 1) < 0.001, `${ray.wave} ${ray.p}: ${r * sine / v} at ${r}`);
        }
    }
});

check('C11', 'P bends towards the vertical at the edge of the core', () => {
    near(model.bent(30), 17.1, 0.1);
    assert.ok(model.bent(30) < 30);
});

check('C12', 'the cores beside the Earth', () => {
    near(model.CORE / model.EARTH, 0.546, 0.0005);
    near(model.INNER / model.EARTH, 0.192, 0.0005);
});

check('C13', 'the shadows as they are named', () => {
    assert.deepEqual(model.SHADOWS, {p: [104, 140], s: [104, 180]});
    // In the P shadow the model has no direct one, only what creeps round the core; in the S shadow none at all.
    assert.equal(model.record(110).way, 'creeping');
    near(model.record(105).p - model.record(100).p, 5 * 4.45 / 60, 0.01, 'five degrees of creeping');
    assert.equal(model.record(100).way, 'creeping');
    assert.equal(model.record(120).way, 'inner');
    for (let d = 105; d <= 180; d += 5) {
        assert.equal(model.record(d).s, null);
    }
    // What the cards say.
    const words = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
    assert.match(words, /parttext_earthquake_pshadow'\] = 'From about 104 to 140 degrees /);
    assert.match(words, /parttext_earthquake_sshadow'\] = 'Beyond about 104 degrees /);
});

test('P and S come to every near station, later the further it is', () => {
    let last = {p: 0, s: 0};
    for (let d = 1; d <= 103; d++) {
        const at = model.record(d);
        ['p', 's'].forEach((wave) => {
            assert.ok(at[wave] !== null, `no ${wave} at ${d}`);
            assert.ok(at[wave] > last[wave], `${wave} at ${d} after ${at[wave]}, at ${d - 1} after ${last[wave]}`);
        });
        last = at;
    }
    // Minutes and seconds from the reading of 24 December 2026 (its own ray program, for an earthquake at the surface).
    [[5, 'p', 1, 13.4], [5, 's', 2, 12.3], [10, 's', 4, 15.6]].forEach(([d, wave, min, sec]) =>
        near(model.record(d)[wave], min + sec / 60, 1.5 / 60, `${wave} at ${d}`));
});

test('the paths that are drawn reach to where the shadows begin', () => {
    const last = (wave) => Math.max(...model.fan()[wave].filter((r) => r.ends === 'surface' && r.through === 'mantle')
        .map((r) => r.distance));
    near(last('s'), 103, 0.6);
    near(last('p'), 98, 0.6);
});

test('only what is shown counts as come', () => {
    [[0, {p: true, s: false}], [1, {p: false, s: true}], [2, {p: true, s: true}]].forEach(([waves, came]) =>
        assert.deepEqual(model.state(0.9, having({waves})).came, came));
});

test('what the station writes comes on a path that is drawn', () => {
    for (let d = 5; d <= 180; d += 5) {
        const [at, path] = [model.record(d), model.path(d)];
        ['p', 's'].forEach((wave) => {
            assert.equal(at[wave] === null, path[wave] === null, `${wave} at ${d}`);
            if (path[wave]) {
                const end = path[wave].distance;
                near(end > 180 ? 360 - end : end, d, 0.05, `${wave} comes up`);
                near(path[wave].time, at[wave], 0.01, `${wave} at ${d} after`);
            }
        });
    }
    // With one wave shown the pen writes that one.
    const only = model.state(0.9, having({waves: 0}));
    assert.ok(only.writes.p > 0 && only.writes.s === null);
    // In the P shadow, where the inner core sends some, paths are drawn all the way.
    const up = model.fan().faint.filter((ray) => ray.through === 'inner').map((ray) => ray.distance);
    assert.ok(Math.min(...up) < 120 && Math.max(...up) > 140);
});

test('the picture: the earthquake on top, the station at its distance, S outside the core, both sides alike', async() => {
    const one = await built('earthquake');
    const {nodes} = one.at(26 / 30, {station: 90});
    const middle = nodes.mantle.getWorldPosition(new one.THREE.Vector3());
    const at = (o) => o.getWorldPosition(new one.THREE.Vector3()).sub(middle);
    const quake = at(nodes.quake.children[0]);
    const globe = quake.y;
    near(quake.x, 0, 1e-6);
    near(at(nodes.station).x, globe, 1e-6, 'the station');
    near(at(nodes.station).y, 0, 1e-6);
    const reach = (mesh) => {
        const p = mesh.geometry.attributes.position;
        const all = Array.from({length: p.count}, (_, i) => [p.getX(i), p.getY(i)]);
        return {deep: Math.min(...all.map(([x, y]) => Math.hypot(x, y))) / globe, left: Math.min(...all.map(([x]) => x)),
            right: Math.max(...all.map(([x]) => x)), low: Math.min(...all.map(([, y]) => y)) / globe};
    };
    const [p, s] = [reach(nodes.pwaves.children[0]), reach(nodes.swaves.children[0])];
    near(s.deep, 0.546, 0.005, 'the deepest S');
    near(s.left, -s.right, 1e-6);
    near(p.left, -p.right, 1e-6);
    near(p.low, -1, 0.01, 'P at the far side');
    // The cores as they are drawn beside the Earth.
    const wide = (node) => new one.THREE.Box3().setFromObject(node).getSize(new one.THREE.Vector3()).x / 2 / globe;
    near(wide(nodes.outercore), 0.546, 0.002);
    near(wide(nodes.innercore), 0.192, 0.002);
    // An earthquake at another place takes everything with it.
    one.at(0.5, {station: 90, place: 90});
    near(at(nodes.quake.children[0]).x, globe, 1e-6);
    near(at(nodes.station).y, -globe, 1e-6);
    one.scene.dispose();
});

test('a moment is the same after the room has rounded it (exhibit.js SIM_ROUND: a millionth)', async() => {
    const {data} = await phenomenon('earthquake');
    const said = (v, turn) => {
        const out = model.measure(model.state(turn, v), v);
        return data.outputs.filter((o) => o.id in out).map((o) => (o.names || out[o.id] === null ? out[o.id] : 'a number'));
    };
    const all = model.PARAMS.flatMap((p) => Array.from({length: Math.round((p.max - p.min) / p.step) + 1}, (_, n) =>
        Object.assign({}, start, {[p.id]: p.min + n * p.step})));
    for (const v of all) {
        for (const [id, at] of Object.entries(model.moments(v))) {
            const now = said(v, at);
            for (const near of [-2e-6, -1e-6, 0, 1e-6, 2e-6].map((d) => Math.round((at + d) * 1e6) / 1e6).filter((x) => x >= 0)) {
                assert.deepEqual(said(v, near), now, `${id} at ${near} ${JSON.stringify(v)}`);
            }
        }
    }
});
