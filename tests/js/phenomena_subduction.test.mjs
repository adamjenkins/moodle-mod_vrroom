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
 * A subduction zone: the checks of the fact sheet 29.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_subduction.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import * as model from '../../sim/phenomena/amd/src/subduction/model.js';

/** Near enough: what the sheet says, and its tolerance. */
const near = (is, wanted, by, what = '') => assert.ok(Math.abs(is - wanted) <= by, `${what} ${is}, not ${wanted} +- ${by}`);
const start = Object.fromEntries(model.PARAMS.map((p) => [p.id, p.start]));
const having = (values) => Object.assign({}, start, values);

check('C1', 'how deep the top of the slab is', () => {
    [[0, 0], [100, 36.9], [160, 83.3], [182, 105]].forEach(([x, z]) => near(model.slabTop(x), z, 1, `at ${x} km`));
    // The same line, followed along the plate.
    [20, 60, 105, 250].forEach((z) => {
        const at = model.inSlab(model.pathTo(z));
        near(at.z, z, 0.01);
        near(model.slabTop(at.x), z, 0.01);
    });
});

check('C2', 'the slab only gets steeper', () => {
    near(model.dip(0), 10, 0.01);
    near(model.dip(400), 45, 0.01);
    for (let x = 1; x < 400; x++) {
        assert.ok(model.dip(x) >= model.dip(x - 1));
        // What the line does, not only what is said of it.
        near(Math.atan(model.slabTop(x) - model.slabTop(x - 1)) * 180 / Math.PI, model.dip(x - 0.5), 0.2);
    }
});

check('C3', 'the slab under the volcanoes', () => {
    const deep = model.slabTop(model.VOLCANO);
    near(deep, 105, 1);
    assert.ok(deep >= 72 && deep <= 173);
});

check('C4', 'a million years at 8 cm a year', () => near(model.moved(8, 1e6), 80, 1e-9));

check('C5', 'from the trench to under the volcanoes', () => {
    near(model.toVolcano(8) / 1e6, 2.7, 0.1);
    // The parcel that is shown needs as long.
    let turn = 0;
    while (model.state(turn, having({speed: 8})).parcel.x < model.VOLCANO) {
        turn += 0.0005;
    }
    near(model.state(turn, having({speed: 8})).years / 1e6, 2.7, 0.1);
});

check('C6', 'dry mantle rock begins to melt', () => {
    [[1, 1248], [2, 1366], [3, 1473]].forEach(([p, t]) => near(model.melts(p), t, 1, `at ${p} GPa`));
});

check('C7', 'with water it melts at less', () => {
    for (let p = 0; p <= 10; p += 0.5) {
        assert.ok(model.melts(p, true) < model.melts(p));
    }
});

check('C8', 'what comes after what', () => {
    const seen = [];
    for (let turn = 0; turn < 1; turn += 0.002) {
        const s = model.state(turn, start);
        [['trench', s.path >= 0], ['water', s.water > 0], ['melting', s.melt > 0], ['crust', s.risen >= 1], ['erupts', s.erupting]]
            .forEach(([id, is]) => is && !seen.includes(id) && seen.push(id));
    }
    assert.deepEqual(seen, ['trench', 'water', 'melting', 'crust', 'erupts']);
    const at = model.moments(start);
    seen.reduce((before, id) => {
        assert.ok(at[id] > before, id);
        return at[id];
    }, -1);
});

check('C9', 'no earthquake too deep, or deep outside the slab', () => {
    model.quakes().forEach((q) => {
        assert.ok(q.z <= 700);
        if (q.z > 70) {
            // Under the slab's top there, and not further from it than the slab is thick.
            assert.ok(q.z >= model.slabTop(q.x), `at ${q.x}, ${q.z}`);
            const under = Math.min(...Array.from({length: 900}, (_, i) => {
                const top = model.inSlab(i / 2);
                return Math.hypot(top.x - q.x, top.z - q.z);
            }));
            assert.ok(under <= model.SLAB);
        }
    });
});

check('C10', 'earthquakes between the plates', () => {
    const between = model.quakes().filter((q) => q.where === 'contact');
    assert.ok(between.length > 0);
    between.forEach((q) => {
        assert.ok(q.z >= 0 && q.z <= 60);
        near(q.z, model.slabTop(q.x), 0.1);
    });
});

check('C11', 'the mantle is solid; the melt is drops in the rock over the slab', () => {
    for (let turn = 0; turn < 1; turn += 0.01) {
        assert.equal(model.state(turn, start).mantle, 'solid');
    }
    model.drops().forEach((d) => {
        assert.ok(d.z < model.slabTop(d.x) && d.z > model.CRUST, `at ${d.x}, ${d.z}`);
        assert.ok(d.z >= 60 && d.z <= 110);
    });
});

test('the picture: one scale both ways, the slab where the numbers put it, water and melt over it', async() => {
    const one = await built('subduction');
    const {nodes} = one.at(model.moments(start).erupts, {});
    const box = (o) => new one.THREE.Box3().setFromObject(o);
    const mantle = box(nodes.mantle);
    const km = (mantle.max.x - mantle.min.x) / 540;
    const [left, level] = [mantle.min.x + 140 * km, mantle.min.y + 300 * km];
    // The contact, as drawn: 60 km down at 134 km from the trench.
    const contact = box(nodes.contact);
    near((contact.max.x - left) / km, 134, 1.5, 'the end of the contact');
    near((level - contact.min.y) / km, 60, 1.5, 'how deep it is');
    const line = nodes.contact.children[0].geometry.attributes.position;
    for (let i = 0; i < line.count; i += 2) {
        const [x, z] = [(line.getX(i) + line.getX(i + 1)) / 2, level - (line.getY(i) + line.getY(i + 1)) / 2];
        near(z / km, model.slabTop(Math.max(0, (x - left) / km)), 0.6, `the contact at ${(x - left) / km} km`);
    }
    // The bodies in the rock.
    const matrix = new one.THREE.Matrix4();
    const places = (made) => Array.from({length: made.count}, (_, i) => {
        made.getMatrixAt(i, matrix);
        const e = matrix.elements;
        return {size: Math.hypot(e[0], e[1]), x: (e[12] - left) / km, z: (level - e[13]) / km};
    }).filter((q) => q.size > 0);
    [nodes.water, nodes.melt].forEach((node) => {
        const list = places(node.children[0]);
        assert.ok(list.length > 20);
        list.forEach((q) => assert.ok(q.z < model.slabTop(q.x) && q.z > 30, `${q.x}, ${q.z}: over the slab, under the crust`));
    });
    near(places(nodes.magma.children[0]).reduce((sum, q, _, all) => sum + q.x / all.length, 0), model.VOLCANO, 4, 'the magma');
    // Dragged down while it is locked; in the earthquake the edge springs up and the coast drops.
    const height = (turn, x) => {
        one.at(turn, {});
        const top = nodes.overplate.children[2].geometry.attributes.position;
        const near2 = Array.from({length: top.count / 2}, (_, i) => i * 2)
            .reduce((best, i) => (Math.abs(top.getX(i) - left - x * km) < Math.abs(top.getX(best) - left - x * km) ? i : best));
        return top.getY(near2);
    };
    const at = model.moments(start);
    assert.ok(height(at.locked, 32) < height(0, 32) && height(at.slips, 32) > height(0, 32));
    assert.ok(height(at.locked, 120) > height(0, 120) && height(at.slips, 120) < height(0, 120));
    one.scene.dispose();
});

test('a moment is the same after the room has rounded it (exhibit.js SIM_ROUND: a millionth)', async() => {
    const {data} = await phenomenon('subduction');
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
