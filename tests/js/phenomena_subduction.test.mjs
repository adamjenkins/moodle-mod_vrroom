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
import {bind} from '../../sim/phenomena/amd/src/sim.js';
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
        [['trench', s.path >= 0], ['water', s.water > 0], ['melting', s.melt > 0], ['crust', s.risen >= 1], ['erupts', s.erupting],
            ['inside', s.inside]].forEach(([id, is]) => is && !seen.includes(id) && seen.push(id));
    }
    assert.deepEqual(seen, ['trench', 'water', 'melting', 'crust', 'erupts', 'inside']);
    for (let speed = 2; speed <= 10; speed++) {
        const at = model.moments(having({speed}));
        assert.deepEqual(Object.keys(at).sort((a, b) => at[a] - at[b]), seen);
    }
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

/** The story of the earthquake, and the turn in it at so many minutes after the slip began. */
const QUAKE = having({story: 1});
const turns = Array.from({length: 1000}, (_, i) => i / 1000);

check('C11', 'the mantle is solid; the melt is drops in the rock over the slab', () => {
    turns.forEach((turn) => assert.equal(model.state(turn, start).mantle, 'solid'));
});

check('C12', 'two stories, each with its clock', () => {
    turns.forEach((turn) => {
        const [long, quake] = [start, QUAKE].map((v) => model.measure(model.state(turn, v), v));
        assert.ok([long.locked, long.saved, long.minutes, quake.depth, quake.dip, quake.age].every((x) => x === null));
        assert.ok([long.depth, long.dip, long.age, quake.saved].every(Number.isFinite));
        // The years come to a hundred, and only then do the minutes run.
        assert.equal(quake.minutes !== null, quake.stage > 6);
        assert.ok(quake.minutes === null ? quake.locked <= 100 : quake.locked === 100);
        assert.ok(long.stage < 6 && quake.stage >= 6);
    });
    assert.deepEqual(model.shows(start), ['stage', 'depth', 'dip', 'age']);
    assert.deepEqual(model.shows(QUAKE), ['stage', 'locked', 'saved', 'minutes']);
    // While the plates are locked no minutes run, so none are named.
    turns.forEach((turn) => assert.equal(model.shows(QUAKE, turn).includes('minutes'), model.state(turn, QUAKE).minutes !== null));
    const s = model.measure(model.state(model.moments(QUAKE).locked, QUAKE), QUAKE);
    near(s.saved, s.locked * 0.08, 1e-9, 'saved up');
});

/** How far a point is from the plate's surface, square to it (km). */
const off = (q) => Math.min(...Array.from({length: 1800}, (_, i) => {
    const top = model.inSlab(i / 4);
    return Math.hypot(top.x - q.x, top.z - q.z);
}));

check('C13', 'the melt is a slanting sheet well off the plate, and water feeds it from 80 to 120 km', () => {
    const list = model.drops();
    list.forEach((d) => assert.ok(d.z < model.slabTop(d.x) && d.z > model.CRUST && off(d) >= 20,
        `${d.x}, ${d.z}: ${off(d)} km off`));
    const mean = (all, id) => all.reduce((sum, q) => sum + q[id], 0) / all.length;
    const [shallow, deep] = [list.filter((d) => d.z < 75), list.filter((d) => d.z > 100)];
    assert.ok(shallow.length > 5 && deep.length > 5 && mean(deep, 'x') > mean(shallow, 'x') + 30);
    assert.ok(Math.min(...list.map((d) => d.z)) < 38, 'to the foot of the crust');
    assert.deepEqual(model.WATER, [80, 120]);
});

check('C14', 'volcanoes erupt now and again, whatever the speed', () => {
    const after = Array.from({length: 9}, (_, i) => having({speed: 2 + i})).map((v) => {
        const all = Array.from({length: 8000}, (_, i) => model.state(i / 8000, v));
        const on = all.map((s) => s.erupting);
        assert.ok(on.filter((x, i) => x && !on[i - 1]).length >= 2, 'more than once');
        return (all.find((s) => s.erupting).years - all.find((s) => s.melt > 0).years) / 1e6;
    });
    after.forEach((time) => near(time, after[0], 0.01));
});

check('C15', 'the ground stays changed after the slip', () => {
    const at = model.moments(QUAKE);
    const lift = (turn, x) => model.lift(x, model.state(turn, QUAKE));
    assert.ok(lift(at.locked, 42) < 0 && lift(at.locked, 150) > 0);
    near(-lift(at.locked, 150) / lift(at.locked, 42), 0.8 / 1.8, 0.03);
    [at.wave, at.after, 0.9999].forEach((turn) => {
        assert.ok(lift(turn, 42) - lift(at.locked, 42) > 0.8 * model.HEAVE);
        assert.ok(lift(turn, 150) - lift(at.locked, 150) < -0.8 * model.HEAVE * 0.8 / 1.8);
        near(lift(turn, 42), lift(at.after, 42), 1e-9);
    });
    // The next hundred years begin where this one ended.
    near(lift(0, 42), lift(0.99999, 42), 1e-3);
});

check('C16', 'the tsunami: down first at the near coast, faster seawards', () => {
    const coast = Array.from({length: 300}, (_, i) => model.wave(model.COAST - 6, i / 10));
    const [low, high] = [coast.findIndex((h) => h < -0.05), coast.findIndex((h) => h > 0.05)];
    assert.ok(low >= 0 && high > low, `down at ${low / 10}, up at ${high / 10} minutes`);
    // Where the top of each half is after 6 and after 9 minutes.
    const top = (from, to, minutes) => Array.from({length: 2000}, (_, i) => from + (to - from) * i / 1999)
        .reduce((best, x) => (model.wave(x, minutes) > model.wave(best, minutes) ? x : best));
    const sea = top(-500, 20, 6) - top(-500, 20, 9);
    const land = top(60, model.COAST, 9) - top(60, model.COAST, 6);
    assert.ok(sea > land && land > 0, `${sea} and ${land} km in three minutes`);
    near(sea * 1000 / 180, Math.sqrt(9.81 * 4440), 25, 'metres a second over the flat sea floor');
});

check('C17', 'the pace is even, and is what the text says', () => {
    const YEAR = 3.156e7;
    [2, 5, 8, 10].forEach((speed) => {
        const v = having({speed});
        const pace = (a, b) => (model.state(b, v).years - model.state(a, v).years) * YEAR / ((b - a) / model.rate(v));
        [[0, 0.1], [0.3, 0.4], [0.8, 0.9]].forEach(([a, b]) => near(pace(a, b) / 1e12, 4, 0.3, `at ${speed} cm a year`));
        const w = having({speed, story: 1});
        const [a, b] = [0.1, 0.2].map((turn) => model.measure(model.state(turn, w), w).locked);
        near((b - a) * YEAR / (0.1 / model.rate(w)) / 1e6, 158, 5);
        const [c, d] = [0.8, 0.9].map((turn) => model.measure(model.state(turn, w), w).minutes);
        near((d - c) * 60 / (0.1 / model.rate(w)), 120, 1);
    });
});

check('C18', 'earthquakes in the bend near the trench', () => {
    const list = model.quakes().filter((q) => q.where === 'slab' && q.x < 30);
    assert.ok(list.length >= 3);
    list.forEach((q) => assert.ok(q.z <= 50 && q.z > model.slabTop(q.x)));
});

check('C19', 'ground and wave go with the slip that was saved up', () => {
    // 1.8 m up and 0.8 m down for 8 m of slip, drawn 1,500 times too big (km).
    [[2, 0.45, 0.2], [8, 1.8, 0.8], [10, 2.25, 1]].forEach(([speed, up, down]) => {
        const v = having({story: 1, speed});
        const [last, after] = [model.moments(v).locked, model.moments(v).after].map((turn) => model.state(turn, v));
        assert.ok(last.minutes === null && after.minutes > 20);
        const most = (from, to) => Math.max(...Array.from({length: to - from}, (_, i) =>
            Math.abs(model.lift(from + i, after) - model.lift(from + i, last)))) / 1.5 * last.locked / 100;
        const part = Math.pow(last.locked / 100, 2);
        near(most(10, 90), up * part, 0.08 * up, `up at ${speed} cm a year`);
        near(most(130, 180), down * part, 0.08 * down, `down at ${speed} cm a year`);
        const highest = (minutes, by) => Math.max(...Array.from({length: 200}, (_, i) => model.wave(i / 2, minutes, by)));
        near(highest(5, speed / 8) / highest(5, 1), speed / 8, 1e-6, 'the wave');
    });
    assert.equal(model.TIMES, 1500);
});

check('C20', 'the wave grows where the water gets shallow, and sinks to nothing on the land', () => {
    const crest = (minutes) => Math.max(...Array.from({length: 600}, (_, i) => model.wave(60 + i / 7, minutes)));
    // As the fourth root of the depth it began in over the depth here.
    const heights = [5, 8, 10, 12].map(crest);
    heights.slice(1).forEach((h, i) => assert.ok(h > heights[i], `${heights}`));
    assert.ok(crest(12) / crest(5) > 1.25 && crest(12) / crest(5) < 2);
    // No step at the shore.
    for (let minutes = 0; minutes < 30; minutes += 0.25) {
        for (let x = model.COAST - 12; x < model.COAST + 12; x += 0.5) {
            assert.ok(Math.abs(model.wave(x, minutes) - model.wave(x + 0.5, minutes)) < 0.7, `at ${x} km after ${minutes} minutes`);
        }
        near(model.wave(model.COAST + 8, minutes), 0, 1e-9);
    }
    // It does not die down as it arrives: at the shore line it is no lower than 5 km out.
    const most = (x) => Math.max(...Array.from({length: 300}, (_, i) => model.wave(x, i / 10)));
    const [shore, before] = [most(model.COAST), most(model.COAST - 5)];
    assert.ok(shore >= before - 0.01, `${shore} at the shore, ${before} before it`);
    const on = Math.max(...Array.from({length: 120}, (_, i) => model.wave(model.COAST + 2, i / 4)));
    assert.ok(on > 0.5, `it runs up onto the land: ${on}`);
});

check('C21', 'what is said of the wave is what one sees', () => {
    const at = model.moments(QUAKE);
    const said = (turn) => model.STAGES[model.measure(model.state(turn, QUAKE)).stage];
    assert.deepEqual([at.wave, at.arrives, at.after].map(said), ['wave', 'arrives', 'after']);
    // Both halves are in the near view (-45 to 162 km) at the moment "Tsunami".
    const minutes = model.state(at.wave, QUAKE).minutes;
    assert.ok(Math.max(...Array.from({length: 40}, (_, i) => model.wave(-42 + i, minutes))) > 0.8);
    assert.ok(Math.max(...Array.from({length: 40}, (_, i) => model.wave(65 + i, minutes))) > 0.8);
    // The first wave stands at the shore when it is said to arrive; when none is there any more, none is said to run.
    assert.ok(model.wave(model.COAST - 3, model.state(at.arrives, QUAKE).minutes) > 1);
    turns.map((turn) => model.state(turn, QUAKE)).filter((s) => s.minutes !== null).forEach((s) => {
        const high = Math.max(...Array.from({length: 190}, (_, i) => Math.abs(model.wave(-40 + i, s.minutes))));
        const stage = model.STAGES[model.measure(s).stage];
        assert.ok(['slips', 'after'].includes(stage) || high > 0.5, `${stage}, ${s.minutes} minutes: ${high}`);
    });
});

check('C22', 'water and magma stand still in the story of the earthquake', () => {
    const seen = new Set(turns.map((turn) => model.state(turn, QUAKE).seconds));
    assert.equal(seen.size, 1);
    assert.ok(new Set(turns.map((turn) => model.state(turn, start).seconds)).size > 900);
    // It opens in the near view.
    assert.equal(model.PARAMS.find((p) => p.id === 'view').start, 1);
    assert.equal(model.state(0, start).view, 0);
    assert.equal(model.state(0, QUAKE).view, 1);
});

test('the picture: one scale both ways, the slab where the numbers put it, water and melt over it', async() => {
    const one = await built('subduction');
    const {nodes} = one.scene;
    const box = (o) => {
        const all = new one.THREE.Box3();
        o.traverseVisible((q) => q.isMesh && !q.isInstancedMesh && all.expandByObject(q, true));
        return all;
    };
    const matrix = new one.THREE.Matrix4();
    [[0.0031, -140, 400, 300], [0.0085, -45, 162, 72]].forEach(([km, first, last, foot], view) => {
        const quake = {story: 1, view};
        const at = model.moments(having(quake));
        one.at(at.locked, quake);
        const mantle = ['mantle', 'oceanplate', 'overplate'].reduce((all, id) => all.union(box(nodes[id])), new one.THREE.Box3());
        near((mantle.max.x - mantle.min.x) / km, last - first, 1, 'how wide');
        const [left, level] = [mantle.min.x - first * km, mantle.min.y + foot * km];
        const contact = box(nodes.contact);
        near((contact.max.x - left) / km, 134, 1.5, 'the end of the contact');
        near((level - contact.min.y) / km, 60, 1.5, 'how deep it is');
        // The ground: up at the edge and down at the coast in the slip, and so it stays.
        const height = (turn, x) => {
            one.at(turn, quake);
            const top = nodes.overplate.children[view].children[2].geometry.attributes.position;
            return top.getY(Array.from({length: top.count / 2}, (_, i) => i * 2).reduce((best, i) =>
                (Math.abs(top.getX(i) - left - x * km) < Math.abs(top.getX(best) - left - x * km) ? i : best))) / km;
        };
        near(height(at.after, 42) - height(at.locked, 42), 1.8 * 1.5 * 0.9, 0.35, 'the edge');
        near(height(at.after, 150) - height(at.locked, 150), -0.8 * 1.5 * 0.9, 0.15, 'the coast');
    });
    // Locked: the edge goes down and the coast up; in the slip the other way round; then nothing moves.
    const quake = model.moments(QUAKE);
    const ways = (turn) => {
        one.at(turn, {story: 1});
        const seen = [];
        nodes.heave.traverseVisible((o) => o.userData.way && seen.push([o.userData.at, Math.sign(o.userData.way)]));
        return seen;
    };
    assert.deepEqual(ways(quake.locked), [['edge', -1], ['coast', 1]]);
    assert.deepEqual(ways(quake.slips), [['edge', 1], ['coast', -1]]);
    assert.deepEqual(ways(quake.after), []);
    const drawn = (id) => {
        let any = false;
        nodes[id].traverseVisible((o) => {
            any = any || Boolean(o.isMesh);
        });
        return any;
    };
    [[quake.locked, true, false], [quake.slips, false, true], [quake.after, false, true]].forEach(([turn, ago, before]) => {
        one.at(turn, {story: 1});
        assert.deepEqual([drawn('ago'), drawn('before')], [ago, before]);
    });
    const at = model.moments(start);
    const km = 0.0031;
    one.at(at.erupts, {});
    const places = (made) => Array.from({length: made.count}, (_, i) => {
        made.getMatrixAt(i, matrix);
        const e = matrix.elements;
        return {size: Math.hypot(e[0], e[1]), x: e[12] / km + 130, z: (1.12 - e[13]) / km};
    }).filter((q) => q.size > 0);
    const water = places(nodes.water.children[0].children[0]);
    assert.ok(water.length > 20);
    water.forEach((q) => assert.ok(q.z < model.slabTop(q.x) + 0.5 && q.z > 60, `water at ${q.x}, ${q.z}`));
    const melt = places(nodes.melt.children[0].children[0]);
    assert.ok(melt.length > 40);
    melt.forEach((q) => assert.ok(off(q) >= 19.9, `melt ${off(q)} km off the plate`));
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
    for (const v of [...all, ...all.map((v) => Object.assign({}, v, {story: 1}))]) {
        for (const [id, at] of Object.entries(model.moments(v))) {
            const now = said(v, at);
            for (const near of [-2e-6, -1e-6, 0, 1e-6, 2e-6].map((d) => Math.round((at + d) * 1e6) / 1e6).filter((x) => x >= 0)) {
                assert.deepEqual(said(v, near), now, `${id} at ${near} ${JSON.stringify(v)}`);
            }
        }
    }
});

test('a title goes before it gets untrue', () => [2, 8, 10].forEach((speed) => {
    const [long, quake] = [having({speed}), having({speed, story: 1})];
    const stage = (turn, v) => model.STAGES[model.measure(model.state(turn, v)).stage];
    assert.ok(model.state(model.moments(long).erupts + model.lasts(long).erupts, long).erupting);
    assert.equal(stage(model.moments(quake).slips + model.lasts(quake).slips, quake), 'slips');
    // The stages: until the next moment.
    const at = model.moments(quake);
    assert.ok(stage(at.wave, quake) === 'wave' && stage(at.arrives - 0.03, quake) === 'wave' && stage(0.9999, quake) === 'after');
}));

check('C23', 'the title of a moment goes when the reading says something else', async() => {
    const {data} = await phenomenon('subduction');
    const module = bind('subduction');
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
