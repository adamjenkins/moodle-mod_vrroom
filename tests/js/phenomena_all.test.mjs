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
 * What must be so for every phenomenon (sim/phenomena): its description, its model and its picture agree, and the budget holds.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_all.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NAMES, away, built, cost, phenomenon, solid} from './support/phenomenon.mjs';
import {bind, named, read} from '../../sim/phenomena/amd/src/sim.js';
import {createRest} from '../../sim/phenomena/amd/src/rest.js';

/** The most one may draw and hold (dev-docs phenomena/DESIGN.md section 6); the heart comes from a scan. */
const DRAWS = 60;
const TRIANGLES = {heart: 200000};

/** Readouts no moment's title speaks of: they may change while it stands there. */
const UNSAID = {engine: ['stroke1', 'stroke2', 'stroke3', 'stroke4', 'exhaust'], dcmotor: ['side'], refrigerator: ['sides'],
    steam: ['headstage', 'crankstage'], ear: ['oval', 'round', 'channels'], escapement: ['side'],
    heart: ['signal']};

/**
 * Names whose line ends in the middle of a hole or of a thick body, farther than usual from any surface; the drops of the
 * heart's blood flow past the end of theirs.
 */
const MIDST = {eye: ['pupil', 'nerve'], ear: ['canalouter'], tides: ['moon'], heart: ['blood']};

/** How far beside its part a name's line may end (m): the volcano's clouds are named where they are about to come. */
const BESIDE = {volcano: 0.07};

/** Settings to try: all at first, each at its ends, all at their least and most. */
const tries = (model) => {
    const start = model.PARAMS.map((p) => p.start);
    const ends = model.PARAMS.flatMap((p, i) => [p.min, p.max].map((x) => start.map((s, k) => (k === i ? x : s))));
    // One with few steps at each of them.
    const steps = model.PARAMS.flatMap((p, i) => (p.step && (p.max - p.min) / p.step <= 8
        ? Array.from({length: Math.round((p.max - p.min) / p.step) + 1}, (_, n) => start.map((s, k) => (k === i ? p.min + n * p.step : s)))
        : []));
    return [start, ...ends, ...steps, model.PARAMS.map((p) => p.min), model.PARAMS.map((p) => p.max)].map((values) => named(model, values));
};

/** Each moment of a phenomenon, at the first of those settings that has it: [turn, values]. */
const stops = (model) => {
    const found = new Map();
    tries(model).forEach((v) => Object.entries(model.moments(v)).forEach(([id, at]) => found.has(id) || found.set(id, [at, v])));
    return found;
};

const words = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');

test('no name is written twice: the later one would win without a word', () => {
    const keys = [...words.matchAll(/^\$string\['([^']+)'\]/gm)].map((found) => found[1]);
    assert.deepEqual(keys.filter((key, i) => keys.indexOf(key) !== i), []);
});

for (const name of NAMES) {
    test(`${name}: its description and its model agree`, async() => {
        const {data, model} = await phenomenon(name);
        assert.deepEqual(model.PARAMS.map((p) => [p.id, p.min, p.max, p.step, p.start]),
            (data.params || []).map((p) => [p.id, p.min, p.max, p.step, p.default]));
        // The live record holds 16 numbers: the start, the turn, and whether the names show.
        assert.ok(model.PARAMS.length <= 13);
        const outputs = data.outputs.map((o) => o.id);
        assert.ok(outputs.length > 0, 'the list view has nothing but the readouts');
        tries(model).forEach((v) => {
            assert.ok(model.rate(v) > 0 && Number.isFinite(model.rate(v)));
            const moments = model.moments(v);
            // Some may be missing with some settings; there is always one.
            assert.ok(Object.keys(moments).length > 0);
            assert.deepEqual(Object.keys(moments).filter((id) => !data.moments.includes(id)), []);
            Object.values(moments).forEach((at) => assert.ok(at >= 0 && at < 1, `a moment at ${at}`));
            for (let turn = 0; turn < 2; turn += 0.0625) {
                const out = read(model, turn, v);
                data.outputs.forEach(({id, optional}) => assert.ok(Number.isFinite(out[id]) || (optional && out[id] === null),
                    `${id} is ${out[id]} at ${turn} ${JSON.stringify(v)}`));
                data.outputs.filter((o) => o.names && out[o.id] !== null).forEach((o) => assert.ok(Number.isInteger(out[o.id]) && out[o.id] >= 0
                    && out[o.id] < o.names, `${o.id} is ${out[o.id]}`));
            }
        });
        assert.deepEqual([...stops(model).keys()].sort(), [...data.moments].sort(), 'each moment is there with some setting');
    });

    test(`${name}: at a moment, rounded as the room rounds it, stands what begins there`, async() => {
        const {data, model} = await phenomenon(name);
        // What changes at once: values with names, and those there are not always.
        const sudden = data.outputs.filter((o) => o.names || o.optional);
        const kinds = (out) => sudden.map((o) => (o.names || out[o.id] === null ? out[o.id] : 'some'));
        tries(model).forEach((v) => Object.entries(model.moments(v)).forEach(([id, at]) => [0, 1, 7, 200].forEach((n) => {
            const rounded = Math.round((n + at) * 1e6) / 1e6;
            assert.deepEqual(kinds(read(model, rounded, v)), kinds(model.measure(model.state(n + at + 1e-7, v), v)),
                `${id} in round ${n} with ${JSON.stringify(v)}`);
        })));
    });

    test(`${name}: what the panel says the moment is, is so`, async() => {
        const {data, model} = await phenomenon(name);
        const stages = data.stages || [];
        assert.deepEqual(stages.filter((id) => !data.moments.includes(id)), []);
        const named = data.outputs.filter((o) => o.names && !(UNSAID[name] || []).includes(o.id));
        const kinds = (out) => named.map((o) => out[o.id]);
        const module = bind(name);
        const before = globalThis.window;
        globalThis.window = {require: (files, done) => done(model)};
        await module.reader().ready;
        globalThis.window = before;
        tries(model).forEach((v) => {
            const moments = model.moments(v);
            const values = model.PARAMS.map((p) => v[p.id]);
            for (let i = 0; i < 360; i++) {
                const id = module.now([i / 360], values, {stages});
                if (id) {
                    assert.ok(stages.includes(id) || (i / 360 - moments[id] + 1 + 1e-6) % 1 < 0.0201,
                        `${id} is long over at ${i / 360}`);
                    assert.deepEqual(kinds(read(model, i / 360, v)), kinds(read(model, moments[id], v)), `${id} at ${i / 360}`);
                }
            }
        });
    });

    test(`${name}: a readout without a value is not shown`, async() => {
        const {data, model} = await phenomenon(name);
        const module = bind(name);
        const before = globalThis.window;
        globalThis.window = {require: (files, done) => done(model)};
        await module.reader().ready;
        globalThis.window = before;
        tries(model).forEach((v) => {
            const values = model.PARAMS.map((p) => v[p.id]);
            [...Object.values(model.moments(v)), 0.1, 0.35, 0.6, 0.85].forEach((at) => {
                const shows = module.shows(values, [at]) || data.outputs.map((o) => o.id);
                const out = read(model, at, v);
                assert.deepEqual(shows.filter((id) => out[id] === null), [], `at ${at} with ${JSON.stringify(v)}`);
                // And nothing else is missing but what the model itself leaves out.
                const own = model.shows ? model.shows(v, at) : data.outputs.map((o) => o.id);
                assert.deepEqual(own.filter((id) => out[id] !== null && !shows.includes(id)), []);
            });
        });
    });

    test(`${name}: the line of each name ends at its part, however that has turned and moved`, async() => {
        const {model} = await phenomenon(name);
        const one = await built(name);
        const all = [...stops(model).values(), ...[0.1, 0.35, 0.6, 0.85].map((at) => [at, {}])];
        for (const [at, v] of all) {
            one.at(at, v);
            Object.entries(one.scene.tags).filter(([id]) => !(MIDST[name] || []).includes(id)).forEach(([id, {to}]) => {
                const far = away(one.THREE, one.scene.nodes[id], to);
                assert.ok(far === null || far < (BESIDE[name] || 0.05), `${id} at ${at} ${JSON.stringify(v)}: ${far} m beside it`);
            });
        }
        one.scene.dispose();
    });

    test(`${name}: every name it needs is written`, async() => {
        const {data} = await phenomenon(name);
        const own = data.outputs.filter((o) => !['slower', 'faster'].includes(o.id));
        const values = [...(data.params || []), ...data.outputs].flatMap((o) => Array.from({length: o.names || 0},
            (_, i) => `value_${name}_${o.id}_${i}`));
        const keys = [`phenomenon_${name}`, `summary_${name}`, `about_${name}`, ...values,
            ...(data.params || []).map((p) => `param_${name}_${p.id}`), ...own.map((o) => `output_${name}_${o.id}`),
            ...data.moments.map((m) => `moment_${name}_${m}`), ...(data.words || []).map((w) => `word_${name}_${w}`), ...(data.layers || []).map((l) => `layer_${name}_${l.id}`),
            ...(data.parts || []).flatMap((p) => [`part_${name}_${p.id}`, `parttext_${name}_${p.id}`])];
        assert.deepEqual(keys.filter((key) => !words.includes(`$string['${key}'] = '`)), []);
    });

    test(`${name}: its picture has every part, follows from the moment alone, and keeps within the budget`, async() => {
        const {data, model} = await phenomenon(name);
        const one = await built(name);
        const parts = data.parts || [];
        assert.deepEqual(Object.keys(one.scene.nodes || {}).sort(), parts.map((p) => p.id).sort());
        const layers = (data.layers || []).map((l) => l.id);
        assert.ok(layers.length <= 8);
        parts.forEach((p) => assert.ok(layers.includes(p.layer), `${p.id} is in layer ${p.layer}`));
        const places = () => {
            const list = [];
            one.parent.traverse((o) => list.push(...o.matrixWorld.elements.map((x) => Math.round(x * 1e6) / 1e6 + 0), Number(o.visible)));
            return list;
        };
        for (const [at, v] of [[0, {}], ...stops(model).values()]) {
            one.at(at, v);
            const before = places();
            assert.ok(before.every((x) => Number.isFinite(x)));
            assert.ok(cost(one.parent).draws <= DRAWS, `${cost(one.parent).draws} drawn pieces`);
            assert.ok(cost(one.parent).triangles <= (TRIANGLES[name] || 120000), `${cost(one.parent).triangles} triangles`);
            one.at(at + 0.37, v);
            one.at(at, v);
            assert.deepEqual(places(), before, 'the same moment, the same picture');
        }
        const frame = new one.THREE.Group();
        frame.add(one.parent);
        const rest = createRest(one.THREE, frame, one.parent);
        while (!rest.resting()) {
            rest.step();
        }
        assert.ok(cost(frame).draws <= 10, `${cost(frame).draws} drawn pieces at rest`);
        one.scene.dispose();
    });

    test(`${name}: what is cut open is solid`, async() => {
        const {data, model} = await phenomenon(name);
        if (!data.cut) {
            return;
        }
        const one = await built(name);
        const keep = data.cut.keep || [];
        for (const [at, v] of stops(model).values()) {
            one.at(at, v);
            Object.entries(one.scene.nodes).filter(([id]) => !keep.includes(id)).forEach(([id, node]) => node.traverse((o) => {
                if (o.isMesh && !o.userData.plain) {
                    const {open, volume} = solid(o);
                    assert.equal(open, 0, `${id} has ${open} open edges`);
                    assert.ok(volume > 0, `${id} is inside out`);
                }
            }));
        }
        one.scene.dispose();
    });
}
