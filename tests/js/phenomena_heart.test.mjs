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
 * The heart's numbers against its two fact sheets (dev-docs phenomena/facts/02-heart.md C1 to C32, 02-heart-motion.md K1 to K29).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_heart.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ECG, TRAVEL, blood, measure, moments, pressures, run, state, volumes} from '../../sim/phenomena/amd/src/heart/model.js';
import {PLACES} from '../../sim/phenomena/amd/src/heart/places.js';
import {leaflets, lengths, placed, ringAt, strings, weights} from '../../sim/phenomena/amd/src/heart/scene.js';
import {OUTFLOW} from '../../sim/phenomena/amd/src/heart/valves.js';
import {built, check, solid} from './support/phenomenon.mjs';

const near = (value, wanted, by, what = '') => assert.ok(Math.abs(value - wanted) <= by, `${what} ${value}, wanted ${wanted} +/- ${by}`);
const BEAT = 909;
/** The state at a time (ms), as the room sets it: the turn rounded to a millionth. */
const at = (ms) => state(Math.round((ms / BEAT + 3) * 1e6) / 1e6);
/** Every tenth of a millisecond of a beat, in the middle of each, so that none falls on a change. */
const TIMES = Array.from({length: BEAT * 10}, (_, i) => (i + 0.5) / 10);
const VALVES = ['mitral', 'tricuspid', 'aortic', 'pulmonary'];
/** When each valve opens and shuts, read from the states. */
const events = () => {
    const list = [];
    let before = at(BEAT - 0.05).valve;
    TIMES.forEach((ms) => {
        const now = state(ms / BEAT).valve;
        VALVES.forEach((id) => (now[id] > 0) !== (before[id] > 0) && list.push([id, now[id] > 0 ? 'opens' : 'shuts', ms]));
        before = now;
    });
    return list;
};
const when = (id, what) => events().find((e) => e[0] === id && e[1] === what)[2];

check('C1', 'the phases last 40, 290, 95 and 484 ms, 909 in all', () => {
    const shut = when('mitral', 'shuts');
    const opens = when('aortic', 'opens');
    const ends = when('aortic', 'shuts');
    const fills = when('mitral', 'opens');
    near(opens - shut, 40, 0.3);
    near(ends - opens, 290, 0.3);
    near(fills - ends, 95, 0.3);
    near(BEAT - fills + shut, 484, 0.3);
});

check('C2', 'they fit the measured equations at 66 a minute', () => {
    near(when('aortic', 'opens') - when('mitral', 'shuts'), 39.1, 1);
    near(when('aortic', 'shuts') - when('aortic', 'opens'), 288.6, 2);
    near(when('mitral', 'opens') - when('aortic', 'shuts'), 95.2, 1);
});

check('C3', 'the valves move in their order, each once open and once shut', () => {
    const order = events().map(([id, what]) => `${id} ${what}`);
    assert.equal(order.length, 8);
    const pairs = [0, 2, 4, 6].map((i) => order.slice(i, i + 2).sort());
    assert.deepEqual(pairs, [['mitral shuts', 'tricuspid shuts'], ['aortic opens', 'pulmonary opens'],
        ['aortic shuts', 'pulmonary shuts'], ['mitral opens', 'tricuspid opens']]);
});

check('C4', 'all four valves are shut twice in a beat', () => {
    const shut = TIMES.map((ms) => VALVES.every((id) => state(ms / BEAT).valve[id] === 0));
    assert.equal(shut.filter((now, i) => now && !shut[(i + shut.length - 1) % shut.length]).length, 2);
});

check('C5', 'a ventricle never has its inlet and its outlet open together', () => TIMES.forEach((ms) => {
    const {valve} = state(ms / BEAT);
    assert.ok(!(valve.mitral && valve.aortic) && !(valve.tricuspid && valve.pulmonary), `at ${ms}`);
}));

check('C6', 'the left ventricle holds what the sheet says, eight times in the beat', () => {
    [[0, 145], [40, 145], [185, 80.4], [330, 51], [425, 51], [545, 88.5], [665, 126], [885, 145]].forEach(([ms, ml]) =>
        near(at(ms).volume.lv, ml, 0.1, `at ${ms}`));
});

check('C7', 'both sides give 94 ml a beat', () => {
    near(at(0).volume.lv - at(330).volume.lv, 94, 0.1);
    near(at(0).volume.rv - at(330).volume.rv, 94, 0.1);
});

check('C8', 'the left ventricle gives 64.8 % of what it holds, 6.2 litres a minute', () => {
    const given = at(0).volume.lv - at(330).volume.lv;
    near(given / at(0).volume.lv * 100, 64.8, 0.1);
    near(given / 1000 * 60000 / BEAT, 6.2, 0.05);
});

check('C9', 'with all valves shut a ventricle keeps its volume', () => [[0.1, 39.9], [330.1, 424.9]].forEach(([from, to]) =>
    ['lv', 'rv'].forEach((id) => near(at(to).volume[id], at(from).volume[id], 0.01))));

check('C10', 'the pressures rise to 120 left and 25 right', () => {
    const most = (id) => Math.max(...TIMES.map((ms) => pressures(ms)[id]));
    near(most('lv'), 120, 0.5);
    near(most('rv'), 25, 0.2);
    near(most('ao'), 120, 3);
    near(most('pa'), 25, 1.5);
});

check('C11', 'the pressure in the aorta is lowest, 80, when its valve opens', () => {
    const lowest = TIMES.reduce((best, ms) => (pressures(ms).ao < pressures(best).ao ? ms : best), 200);
    near(lowest, 40, 0.5);
    near(pressures(lowest).ao, 80, 0.1);
});

check('C12', 'the heart sounds fall on the closing of the valves, at 0 and 330 ms', () => {
    near(when('mitral', 'shuts'), 0, 0.2);
    near(when('tricuspid', 'shuts'), 0, 0.2);
    near(when('aortic', 'shuts'), 330, 0.2);
    near(when('pulmonary', 'shuts'), 330, 0.2);
});

/** Where a wave of the drawn ECG starts: the first rise off the line within a window. */
const starts = (from, to) => TIMES.filter((ms) => ms > from && ms < to).find((ms) => Math.abs(state(ms / BEAT).ecg) > 1e-4);

check('C13', 'P at 709, QRS at 859, T from 150 on, while the ventricles eject', () => {
    near(starts(600, 800), 709, 2);
    near(starts(805, 909), 859, 2);
    near(starts(60, 330), 150, 3);
    assert.deepEqual(ECG, {p: 709, qrs: 859, t: 150});
});

check('C30', 'the aortic valve opens 90 ms after the start of the QRS and shuts 380 ms after it', () => {
    near(when('aortic', 'opens') + BEAT - starts(805, 909), 90, 2);
    near(when('aortic', 'shuts') + BEAT - starts(805, 909), 380, 2);
});

check('C31', 'the QRS starts 50 ms before the mitral valve shuts', () => near(BEAT + when('mitral', 'shuts') - starts(805, 909), 50, 2));

check('C29', 'the excitation goes from the sinus node to the ventricles in its order', () => {
    const places = ['sinus', 'atria', 'avnode', 'bundle', 'branches', 'purkinje', 'ventricles'];
    const begins = places.map((id) => TIMES.find((ms) => ms > 600 && state(ms / BEAT).signal[id] > 0));
    begins.slice(1).forEach((ms, i) => assert.ok(ms > begins[i], `${places[i + 1]} at ${ms}, after ${begins[i]}`));
    // 50 ms to the atrioventricular node, 100 through it, 25 to the ventricles, 75 through them (sheet F65).
    near(begins[2] - begins[0], 50, 1);
    near(begins[3] - begins[2], 100, 1);
    near(begins[6] - begins[3], 25, 1);
    near(at(20).signal.ventricles, 70 / 75, 0.01);
});

check('C27', 'the rings travel 14 mm at the septum and 16 at the side, all of it when the ventricles are empty', () => {
    near(at(330).empty * TRAVEL.septal, 14, 0.1);
    near(at(330).empty * TRAVEL.lateral, 16, 0.1);
    near(at(0).empty, 0, 0.001);
});

check('C28', 'seen from the apex the apex turns +10 and the base -3 to -4 degrees', () => {
    const {apex, base} = at(330).twist;
    near(apex, 10, 0.1);
    assert.ok(base <= -3 && base >= -4 && apex - base >= 13 && apex - base <= 14);
});

check('K6', 'a ventricle neither gains nor loses a millilitre while its valves are shut', () => [[0, 40], [330, 425]].forEach(([from, to]) =>
    TIMES.filter((ms) => ms > from && ms < to).forEach((ms) => ['lv', 'rv'].forEach((id) =>
        near(volumes(ms)[id], volumes(from)[id], 0.01)))));

check('K12', 'the base turns a little the other way first; 40 % of the twist is back when the mitral valve opens', () => {
    assert.ok(at(100).twist.base > 0 && at(100).twist.base <= 3);
    const twist = (ms) => at(ms).twist.apex - at(ms).twist.base;
    near(1 - twist(425) / twist(330), 0.4, 0.02);
});

check('K13', 'the phases add up to 909 ms, and each named moment lies in its own', () => {
    assert.deepEqual(Object.entries(moments()).map(([, share]) => state(Math.round(share * 1e6) / 1e6).phase), [0, 1, 2, 3, 4, 5]);
    [[0, 0], [40, 1], [330, 2], [425, 3], [665, 4], [775, 5]].forEach(([ms, phase]) => assert.equal(state((ms + 0.01) / BEAT).phase, phase));
});

check('K14', 'the right side is never behind where the sheet has it ahead', () => {
    assert.ok(when('pulmonary', 'opens') <= when('aortic', 'opens'));
    assert.ok(when('tricuspid', 'opens') <= when('mitral', 'opens'));
    assert.ok(when('aortic', 'shuts') <= when('pulmonary', 'shuts'));
});

check('K27', 'all four spaces together hold least at the end of ejection', () => {
    const all = (ms) => Object.values(volumes(ms)).reduce((a, b) => a + b);
    [[0, 396], [330, 302], [425, 312]].forEach(([ms, ml]) => near(all(ms), ml, 0.6, `at ${ms}`));
    near(TIMES.reduce((best, ms) => (all(ms) < all(best) ? ms : best), 0), 330, 1);
});

check('K28', 'no valve is open against the pressure, and none of a ventricle whose volume rests between two of its phases', () => {
    const sides = {mitral: ['la', 'lv'], tricuspid: ['ra', 'rv'], aortic: ['lv', 'ao'], pulmonary: ['rv', 'pa']};
    TIMES.forEach((ms) => {
        const s = state(ms / BEAT);
        Object.entries(sides).forEach(([id, [before, behind]]) => assert.equal(s.valve[id] > 0, s.pressure[before] > s.pressure[behind],
            `${id} at ${ms}: ${s.pressure[before]} before, ${s.pressure[behind]} behind`));
        if (ms < 40 || (ms > 330 && ms < 425)) {
            assert.ok(VALVES.every((id) => s.valve[id] === 0), `at ${ms}`);
        }
    });
});

check('K29', 'each atrium gets 94 ml from the veins, and none ever runs back anywhere', () => {
    const end = run(BEAT - 1e-6);
    Object.entries(end).forEach(([id, ml]) => near(ml, 94, 0.01, id));
    TIMES.slice(1).forEach((ms, i) => Object.keys(end).forEach((id) =>
        assert.ok(run(ms)[id] - run(TIMES[i])[id] > -1e-9, `${id} runs back at ${ms}`)));
});

test('the timetable of the sheet: all four spaces, row by row, to the millilitre', () => {
    [[137, 107, 131, 48, 72], [250, 57, 81, 70, 100], [330, 51, 75, 72, 103], [378, 51, 75, 75, 106], [425, 51, 75, 77, 109],
        [545, 88, 112, 64, 90], [650, 125, 148, 50, 71], [665, 126, 149, 50, 71], [775, 126, 149, 50, 71], [830, 136, 159, 40, 61],
        [885, 145, 169, 31, 51]].forEach(([ms, ...ml]) => ['lv', 'rv', 'la', 'ra'].forEach((id, i) =>
        near(volumes(ms)[id], ml[i], 0.75, `${id} at ${ms}`)));
});

test('the pressures are those of the sheet at its named points, and never jump', () => {
    [[0, 'lv', 9, 0.5], [0, 'rv', 4, 0.5], [40, 'lv', 80, 0.5], [40, 'rv', 9, 0.3], [40, 'pa', 9, 0.3], [835, 'la', 10, 0.3], [425, 'la', 13, 0.3]]
        .forEach(([ms, id, mmhg, by]) => near(pressures(ms)[id], mmhg, by, `${id} at ${ms}`));
    const mean = (id) => TIMES.reduce((sum, ms) => sum + pressures(ms)[id], 0) / TIMES.length;
    near(mean('la'), 8, 1.5, 'left atrium, mean');
    near(mean('ra'), 3, 1, 'right atrium, mean');
    near(mean('pa'), 15, 2.5, 'pulmonary artery, mean');
    Object.keys(pressures(0)).forEach((id) => TIMES.forEach((ms, i) =>
        near(pressures(ms)[id], pressures(TIMES[(i + TIMES.length - 1) % TIMES.length])[id], 0.5, `${id} jumps at ${ms}`)));
    assert.ok(Object.values(measure(at(0))).every(Number.isFinite));
});

// From here on: what only the drawn heart can get wrong. It is measured as it stands at the moment, in mm.
const one = await built('heart');
const MM = 1 / PLACES.scale;
const show = (ms) => one.at(Math.round((ms / BEAT) * 1e6) / 1e6);
const mesh = (name) => one.parent.getObjectByName(name);
const minus = (a, b) => a.map((x, i) => x - b[i]);
const plus = (a, b, k = 1) => a.map((x, i) => x + b[i] * k);
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const size = (a) => Math.hypot(...a);
const unit = (a) => a.map((x) => x / size(a));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mean = (points) => [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
const ring = (id, ms = 700) => ringAt(id, weights(at(ms)));
const axis = PLACES.axis;
const names = ['tricuspid', 'pulmonary', 'mitral', 'aortic'];
/** The points of a mesh in mm, in the heart's own frame, as it stands now. */
const points = (name) => {
    const m = mesh(name);
    const p = new one.THREE.Vector3();
    return Array.from({length: m.geometry.attributes.position.count}, (_, i) => {
        m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld);
        return [p.x, p.y - PLACES.low, p.z].map((x, k) => x * MM + PLACES.middle[k]);
    });
};
/** The middle of a hollow space before the atria contract, in metres of the room. */
const spaceMiddle = (id) => {
    const m = one.scene.model.getObjectByName(`space${id}`);
    const p = new one.THREE.Vector3();
    m.updateMatrixWorld(true);
    return mean(Array.from({length: m.geometry.attributes.position.count}, (_, i) => p.fromBufferAttribute(m.geometry.attributes.position, i)
        .applyMatrix4(m.matrixWorld).toArray()));
};
const middle = (name) => {
    const all = points(name);
    return [0, 1, 2].map((k) => (Math.min(...all.map((p) => p[k])) + Math.max(...all.map((p) => p[k]))) / 2);
};

check('C14', 'the long axis lies as in the average person', () =>
    [0.67, -0.48, 0.57].forEach((x, i) => near(axis[i], x, 0.05)));

check('C15', 'the valves\' heights: pulmonary, aortic, mitral, tricuspid', () => {
    const y = ['pulmonary', 'aortic', 'mitral', 'tricuspid'].map((id) => ring(id).m[1]);
    assert.deepEqual(y, y.slice().sort((a, b) => b - a));
});

check('C16', 'the pulmonary valve is the foremost, the mitral valve the hindmost', () => {
    const z = names.slice().sort((a, b) => ring(b).m[2] - ring(a).m[2]);
    assert.equal(z[0], 'pulmonary');
    assert.equal(z[3], 'mitral');
});

check('C17', 'the tricuspid valve is to the patient\'s right of the mitral valve', () => assert.ok(ring('tricuspid').m[0] < ring('mitral').m[0]));

check('C19', 'three, three, two and three leaflets', () => {
    const valves = leaflets(at(700), weights(at(700)));
    assert.deepEqual(names.map((id) => valves[id].leaves.length), [3, 3, 2, 3]);
});

check('C21', 'chords only on the two valves between atria and ventricles; each left muscle serves both mitral leaflets', () => {
    const w = weights(at(700));
    const all = strings(leaflets(at(700), w), w);
    assert.deepEqual([...new Set(all.map((c) => c.valve))].sort(), ['mitral', 'tricuspid']);
    ['al', 'pm'].forEach((muscle) => assert.deepEqual([...new Set(all.filter((c) => c.muscle === muscle).map((c) => c.leaf))].sort(),
        ['anterior', 'posterior']));
});

check('C24', 'the pulmonary trunk is in front of the aorta at the valves', () => assert.ok(ring('pulmonary').m[2] > ring('aortic').m[2]));

check('C32', 'the right coronary cusp is the foremost of the aortic valve, the anterior one the farthest from the aorta', () => {
    const place = (id, cusp) => {
        const r = ring(id);
        const a = r.cusps[cusp] * Math.PI / 180;
        return plus(plus(r.m, r.e0, 10 * Math.cos(a)), r.e1, 10 * Math.sin(a));
    };
    const front = ['right', 'left', 'non'].sort((a, b) => place('aortic', b)[2] - place('aortic', a)[2]);
    assert.equal(front[0], 'right');
    const far = ['anterior', 'right', 'left'].sort((a, b) => size(minus(place('pulmonary', b), ring('aortic').m))
        - size(minus(place('pulmonary', a), ring('aortic').m)));
    assert.equal(far[0], 'anterior');
});

check('C20', 'papillary muscles: two on the left, three on the right; seen from the apex the left ones at 2 to 3 and 6 to 7 o\'clock', () => {
    // (rw: no muscle, but where the septal leaflet's own cords stand on the septum.)
    assert.deepEqual(Object.keys(PLACES.tips).filter((id) => id !== 'rw').sort(), ['al', 'pm', 'ra', 'rp', 'rs']);
    // Seen from the apex: one looks against the axis, the front wall (up and forward) on top.
    const m = plus(ring('mitral').m, axis, 21);
    const top = unit(minus([0, 1, 1], axis.map((x) => x * dot([0, 1, 1], axis))));
    const right = cross(axis.map((x) => -x), top);
    const seen = (p) => [dot(minus(p, m), right), dot(minus(p, m), top)];
    const heart = seen(ring('tricuspid').m);
    const [al, pm] = ['al', 'pm'].map((id) => seen(mean(PLACES.tips[id].rest)));
    assert.ok(heart[0] < -25, 'the right heart is on the viewer\'s left');
    assert.ok(al[0] > 5 && al[0] > Math.abs(al[1]) * 0.8, `the anterolateral muscle on the viewer's right: ${al}`);
    assert.ok(pm[1] < -5 && al[1] > pm[1] + 5, `the posteromedial one below: ${pm}`);
    // And in the body: the anterolateral one farther to the patient's left and higher.
    assert.ok(mean(PLACES.tips.al.rest)[0] > mean(PLACES.tips.pm.rest)[0] + 8 && mean(PLACES.tips.al.rest)[1] > mean(PLACES.tips.pm.rest)[1] + 5);
});

check('C18', 'of the four spaces\' centres the right ventricle\'s is farthest forward, the left atrium\'s farthest back', () => {
    show(700);
    const z = Object.fromEntries(['lv', 'rv', 'la', 'ra'].map((id) => [id, spaceMiddle(id)[2]]));
    const order = Object.keys(z).sort((p, q) => z[q] - z[p]);
    assert.equal(order[0], 'rv', JSON.stringify(z));
    assert.equal(order[3], 'la', JSON.stringify(z));
});

check('C23', 'from the patient\'s right to left: superior vena cava, aorta, pulmonary trunk', () => {
    show(700);
    const high = ring('pulmonary').m[1] + 12;
    const at2 = (name, more = () => true) => mean(points(name).filter((p) => Math.abs(p[1] - high) < 6 && more(p)))[0];
    const [cava, aorta, trunk] = [at2('ra'), at2('ao', (p) => p[2] > -12), at2('pt', (p) => p[2] > 5)];
    assert.ok(cava < aorta && aorta < trunk, `${cava}, ${aorta}, ${trunk}`);
});

check('K9', 'the rings travel: septum 14, mitral side 16, tricuspid side 25 mm', () => {
    const way = (id, pick) => {
        const [full, empty] = [ring(id, 0), ring(id, 330)];
        const i = full.points.map((p, k) => [pick(minus(p, full.m)), k]).sort((a, b) => b[0] - a[0]).slice(0, 5).map((x) => x[1]);
        return i.reduce((sum, k) => sum + dot(minus(empty.points[k], full.points[k]), axis), 0) / i.length;
    };
    const across = unit(minus(ring('mitral').m, ring('tricuspid').m));
    near(way('mitral', (p) => -dot(p, across)), 14, 2, 'septal');
    near(way('mitral', (p) => dot(p, across)), 16, 2, 'mitral side');
    near(way('tricuspid', (p) => -dot(p, across)), 25, 3, 'tricuspid side');
});

check('K10', 'the apex hardly moves along the axis', () => {
    const apex = (ms) => placed(PLACES.apex, weights(at(ms)))[0];
    assert.ok(Math.abs(dot(minus(apex(330), apex(0)), axis)) < 4);
});

check('K7', 'the ventricles\' muscle keeps its volume through the beat', () => {
    const ml = [0, 137, 330, 425, 545, 700].map((ms) => {
        show(ms);
        const {open, volume} = solid(mesh('wall'));
        assert.equal(open, 0);
        return volume;
    });
    ml.forEach((v) => near(v / ml[5], 1, 0.03));
});

const allLeaves = (ms) => leaflets(at(ms), weights(at(ms)));

check('K17', 'no gap between the edges of a shut valve', () => {
    [[20, names], [185, ['mitral', 'tricuspid']], [329, ['mitral', 'tricuspid']], [545, ['aortic', 'pulmonary']], [700, ['aortic', 'pulmonary']]]
        .forEach(([ms, ids]) => ids.forEach((id) => {
            const edges = allLeaves(ms)[id].leaves.map((l) => l.points.map((p) => p[p.length - 1]));
            // From each point of an edge to the nearest line of another leaflet's edge.
            const gap = (p, line) => Math.min(...line.slice(1).map((b, i) => {
                const a = line[i];
                const ab = minus(b, a);
                const k = Math.min(1, Math.max(0, dot(minus(p, a), ab) / (dot(ab, ab) || 1)));
                return size(minus(p, plus(a, ab, k)));
            }));
            edges.forEach((edge, i) => edge.forEach((p) => {
                const d = Math.min(...edges.filter((_, k) => k !== i).map((line) => gap(p, line)));
                assert.ok(d <= 0.3, `${id} at ${ms}: ${d.toFixed(2)} mm`);
            }));
        }));
});

check('K19', 'the mitral ring: 28.5 by 33 mm, its saddle 7.6 mm high', () => {
    const r = ring('mitral');
    const wide = (e) => Math.max(...r.points.map((p) => dot(minus(p, r.m), e))) - Math.min(...r.points.map((p) => dot(minus(p, r.m), e)));
    near(wide(r.e0), 28.5, 4);
    near(wide(r.e1), 33, 5);
    near(wide(r.n), 7.6, 3);
});

check('K20', 'the planes of the aortic and the mitral ring stand 136 degrees to each other', () => {
    const angle = 180 - Math.acos(Math.abs(dot(ring('mitral', 0).n, ring('aortic', 0).n))) * 180 / Math.PI;
    near(angle, 136, 13);
});

/** The free opening of a valve: the area its leaflets' edges leave, seen along the ring's axis (cm2). */
const opening = (id, ms) => {
    const {ring: r, leaves} = allLeaves(ms)[id];
    const flat = leaves.flatMap((l) => l.points.flat()).map((p) => [dot(minus(p, r.m), r.e0), dot(minus(p, r.m), r.e1)]);
    // For each direction the innermost point of the leaflets, from the middle of the ring.
    const near2 = Array(72).fill(Infinity);
    flat.forEach(([x, y]) => {
        const i = Math.floor((Math.atan2(y, x) / Math.PI + 1) * 36) % 72;
        near2[i] = Math.min(near2[i], Math.hypot(x, y));
    });
    const known = near2.map((x, i) => (Number.isFinite(x) ? x : near2[(i + 1) % 72]));
    return known.reduce((sum, x) => sum + x * x * Math.PI / 72, 0) / 100;
};

check('K15', 'the aortic valve opens to about 3.6 cm2', () => near(opening('aortic', 137), 3.5, 0.5));

check('K16', 'the tricuspid valve opens to about 4.8 cm2', () => near(opening('tricuspid', 545), 4.8, 1.6));

check('K18', 'the shut aortic cusps lie on each other for about 3.1 mm in the middle', () => {
    const strips = allLeaves(700).aortic.leaves.map((l) => l.points[10]);
    const fine = strips.map((line) => line.slice(1).flatMap((b, i) => Array.from({length: 40}, (_, k) =>
        plus(line[i], minus(b, line[i]), k / 40))));
    const touching = fine[0].filter((p) => Math.min(...fine[1].map((q) => size(minus(p, q)))) < 0.3);
    near(size(minus(touching[touching.length - 1], touching[0])), 3.1, 1);
});

check('K21b', 'while its valve is shut a chord is taut: the muscle shortens as the ring comes down', () => {
    const long = lengths();
    for (let ms = 0; ms < 330; ms += 30) {
        const w = weights(at(ms));
        // (Not the septal leaflet's own chords, which stand on the septum: no muscle there takes up the slack.)
        strings(allLeaves(ms), w).forEach((c, i) => {
            const straight = size(minus(c.to, c.from));
            const share = {al: 0.95, pm: 0.95}[c.muscle] || 0.88;
            assert.ok(c.muscle === 'rw' || straight >= long[i] * share, `${c.muscle} to ${c.leaf} at ${ms}: ${straight.toFixed(1)}, it is ${long[i].toFixed(1)} long`);
        });
    }
});

check('K21', 'the chords keep their length', () => {
    const long = lengths();
    for (let ms = 5; ms < BEAT; ms += 10) {
        const w = weights(at(ms));
        strings(allLeaves(ms), w).forEach((c, i) => {
            const straight = size(minus(c.to, c.from));
            assert.ok(straight <= long[i] * 1.05, `${c.muscle} to ${c.leaf} at ${ms}: ${straight.toFixed(1)}, it is ${long[i].toFixed(1)} long`);
        });
    }
});

check('K22', 'the tips of the left papillary muscles are 22 to 23.5 mm from the ring', () => {
    const r = ring('mitral', 0);
    ['al', 'pm'].forEach((id) => placed(PLACES.tips[id], weights(at(0))).forEach((tip) =>
        near(Math.min(...r.points.map((p) => size(minus(p, tip)))), 22.7, 4.75, id)));
});

test('a body of blood passes a valve only while that is open', () => {
    const seen = (turn) => Object.entries(blood(turn)).flatMap(([side, list]) => list.map(([number, place, share]) => [side, number, place, share]));
    const valves = {left: [null, 'mitral', 'aortic'], right: [null, 'tricuspid', 'pulmonary']};
    let before = seen(2);
    for (let i = 1; i <= 303; i++) {
        const now = seen(2 + i / 303);
        const s = state(2 + (i - 0.5) / 303);
        ['left', 'right'].forEach((side) => [1, 2].forEach((place) => {
            const past = (list) => list.filter((d) => d[0] === side && d[2] > place).map((d) => d[1]);
            const passed = past(now).length > 0 && past(now)[0] !== past(before)[0];
            assert.ok(!passed || s.valve[valves[side][place]] > 0 || i % 303 < 2, `${side} ${place} at ${i}`);
        }));
        before = now;
    }
});

/** A hollow space, in ml, as it is drawn at a time. */
const space = (id, ms) => {
    const m = one.scene.model.getObjectByName(`space${id}`);
    weights(at(ms)).forEach((x, i) => {
        m.morphTargetInfluences[i] = x;
    });
    const {open, volume} = solid(m);
    assert.equal(open, 0);
    return Math.abs(volume) * (m.scale.x * MM) ** 3 / 1000;
};

/** What is drawn against the sheet, at some times: [ms, ml]. */
const holds = (id, list, by) => list.forEach(([ms, ml]) => near(space(id, ms), ml, ml * by, `${id} at ${ms}`));

check('K1', 'both ventricles give 94 ml a beat, as numbers and, within 3 ml, as drawn; the two differ by 1 ml at most', () => {
    const given = (of) => ['lv', 'rv'].map((id) => of(id, 0) - of(id, 330));
    const [numbers, drawn] = [given((id, ms) => volumes(ms)[id]), given(space)];
    numbers.forEach((ml) => near(ml, 94, 0.5, 'the numbers'));
    drawn.forEach((ml) => near(ml, 94, 3, 'the drawing'));
    [numbers, drawn].forEach(([left, right]) => near(left, right, 1, 'left against right'));
});
check('K2', 'the drawn left ventricle holds 145, 51 and 126 ml', () => holds('lv', [[0, 145], [330, 51], [700, 126]], 0.05));
check('K3', 'the drawn right ventricle holds 169, 75 and 149 ml', () => holds('rv', [[0, 169], [330, 75], [700, 149]], 0.05));
check('K4', 'the drawn left atrium holds 31, 77 and 50 ml', () => holds('la', [[0, 31], [425, 77], [700, 50]], 0.1));
check('K5', 'the drawn right atrium holds 51, 109 and 71 ml', () => holds('ra', [[0, 51], [425, 109], [700, 71]], 0.1));

test('between the corners, too, the drawn ventricles hold what the readouts say', () => [90, 137, 185, 250, 378, 480, 545, 600, 830]
    .forEach((ms) => ['lv', 'rv'].forEach((id) => near(space(id, ms), volumes(ms)[id], volumes(ms)[id] * 0.07 + 2, `${id} at ${ms}`))));

/** Thickness of a wall half-way down, on rays from the middle of its space: the middle one of those that hit it. */
const across = (id, ms, wanted, share = 0.5) => {
    show(ms);
    const {THREE} = one;
    const wall = mesh('wall');
    const cavity = one.scene.model.getObjectByName(`space${id}`);
    space(id, ms);
    cavity.updateMatrixWorld(true);
    const p = new THREE.Vector3();
    const all = Array.from({length: cavity.geometry.attributes.position.count}, (_, i) => cavity.getVertexPosition(i, p)
        .applyMatrix4(cavity.matrixWorld).toArray());
    const deep = all.map((q) => dot(q, axis));
    const level = Math.min(...deep) * (1 - share) + Math.max(...deep) * share;
    const from = mean(all.filter((q, i) => Math.abs(deep[i] - level) < 0.05));
    const one1 = unit(cross(axis, [0, 1, 0]));
    const two = cross(axis, one1);
    const caster = new THREE.Raycaster();
    wall.material.side = THREE.DoubleSide;
    const found = [];
    for (let a = 0; a < 360; a += 10) {
        const dir = plus(one1.map((x) => x * Math.cos(a * Math.PI / 180)), two, Math.sin(a * Math.PI / 180));
        if (wanted(dir)) {
            caster.set(new THREE.Vector3(...from), new THREE.Vector3(...dir));
            const hits = caster.intersectObject(wall);
            if (hits.length > 1) {
                found.push((hits[1].distance - hits[0].distance) * MM);
            }
        }
    }
    wall.material.side = THREE.FrontSide;
    assert.ok(found.length > 4);
    return found;
};
const median = (list) => list.slice().sort((a, b) => a - b)[Math.floor(list.length / 2)];
const thick = (id, ms, wanted) => median(across(id, ms, wanted));
/** The right wall at five levels between apex and base, all rays together: at one level alone a few rays decide. */
const LEVELS = [0.3, 0.4, 0.5, 0.6, 0.7];
const rightWall = (ms) => LEVELS.map((share) => across('rv', ms, (d) => dot(d, toRight) > 0.2, share));
const toRight = unit(minus(PLACES.rings.tricuspid.rest[0], PLACES.rings.mitral.rest[0]));

test('the right wall is 3 mm filled and 5.1 mm emptied (M23, each within its spread), and thickens at every level', () => {
    const [filled, emptied] = [rightWall(0), rightWall(330)];
    near(median(filled.flat()), 3, 0.9, 'filled');
    near(median(emptied.flat()), 5.1, 1, 'emptied');
    LEVELS.forEach((share, i) => assert.ok(median(emptied[i]) > median(filled[i]) * 1.15,
        `at ${share}: ${median(filled[i]).toFixed(1)} to ${median(emptied[i]).toFixed(1)} mm`));
});

test('the rings of the right side shrink, and no more than measured: the pulmonary one to 0.77 of its area (M64), the tricuspid one by 35 % (M51)', () => {
    const area = (id, ms) => {
        const {points: p, m} = ring(id, ms);
        return size(p.map((q, i) => cross(minus(q, m), minus(p[(i + 1) % p.length], m))).reduce((a, b) => plus(a, b))) / 2;
    };
    [['pulmonary', 0.77], ['tricuspid', 0.65]].forEach(([id, least]) => {
        const share = area(id, 330) / area(id, 0);
        assert.ok(share >= least && share < 0.97, `${id} ${share}`);
    });
});

test('the file stays below 3 MB', () => {
    const bytes = readFileSync(new URL('../../sim/phenomena/models/heart.glb', import.meta.url)).length;
    assert.ok(bytes < 2.96e6, `${bytes} bytes`);
});

check('C22', 'the left wall is about three times as thick as the right one', () => {
    const ratio = thick('lv', 0, (d) => dot(d, toRight) < 0) / thick('rv', 0, (d) => dot(d, toRight) > 0.2);
    assert.ok(ratio >= 1.4 && ratio <= 3.6, `${ratio}`);
});

check('K8', 'the left wall thickens by about 60 %', () => {
    const more = thick('lv', 330, (d) => dot(d, toRight) < 0) / thick('lv', 0, (d) => dot(d, toRight) < 0) - 1;
    assert.ok(more >= 0.5 && more <= 1, `${more}`);
});

check('K11', 'the drawn heart turns: apex +10, base -3 to -4 degrees, seen from the apex', () => {
    const turned = (list, w0, w1) => {
        const [a, b] = [placed(list, w0), placed(list, w1)];
        const [ma, mb] = [mean(a), mean(b)];
        const flat = (p, m) => {
            const d = minus(p, m);
            return minus(d, axis.map((x) => x * dot(d, axis)));
        };
        // Against the clock for one who looks against the axis: positive about the axis itself.
        return a.reduce((sum, p, i) => {
            const [u, v] = [flat(p, ma), flat(b[i], mb)];
            return sum + Math.asin(dot(cross(u, v), axis) / size(u) / size(v)) * 180 / Math.PI;
        }, 0) / a.length;
    };
    const [from, to] = [weights(at(0)), weights(at(330))];
    near(turned(PLACES.levels.apex, from, to), 10, 2, 'apex');
    near(turned(PLACES.levels.base, from, to), -3.5, 2, 'base');
});

// The triangles of some parts, and whether a line from a point meets one of them.
const triangles = (names) => names.map((name) => {
    const [at, {index}] = [points(name), mesh(name).geometry];
    return Array.from({length: index.count / 3}, (_, i) => [0, 1, 2].map((k) => at[index.getX(3 * i + k)]));
}).flat();
const meets = (from, way, [a, b, c], reach = 25) => {
    const [u, v] = [minus(b, a), minus(c, a)];
    const h = cross(way, v);
    const det = dot(u, h);
    if (Math.abs(det) < 1e-9) {
        return false;
    }
    const s = minus(from, a);
    const x = dot(s, h) / det;
    const q = cross(s, u);
    const y = dot(way, q) / det;
    const far = dot(v, q) / det;
    return x >= 0 && y >= 0 && x + y <= 1 && far > 0 && far < reach;
};

/** How far a point is from a triangle. */
const apart = (p, [a, b, c]) => {
    const n = cross(minus(b, a), minus(c, a));
    const above = dot(minus(p, a), n) / size(n);
    const foot = plus(p, unit(n), -above);
    const sides = [[a, b], [b, c], [c, a]];
    if (sides.every(([d, e]) => dot(cross(minus(e, d), minus(foot, d)), n) >= 0)) {
        return Math.abs(above);
    }
    return Math.min(...sides.map(([d, e]) => {
        const [way, to] = [minus(e, d), minus(p, d)];
        return size(minus(to, way.map((x) => x * Math.max(0, Math.min(1, dot(to, way) / dot(way, way))))));
    }));
};

/** Tells of a point whether it is inside a closed body. */
const within = (body) => {
    const way = unit([0.31, 0.87, 0.38]);
    const e = unit(cross(way, [1, 0, 0]));
    const f = cross(way, e);
    // The body's triangles, sorted into columns along one direction.
    const columns = new Map();
    const side = 3;
    body.forEach((t) => {
        const [x, y] = [e, f].map((axis) => t.map((p) => Math.floor(dot(p, axis) / side)));
        for (let i = Math.min(...x); i <= Math.max(...x); i++) {
            for (let j = Math.min(...y); j <= Math.max(...y); j++) {
                const key = `${i},${j}`;
                columns.set(key, [...(columns.get(key) || []), t]);
            }
        }
    });
    return (p) => {
        const column = columns.get([e, f].map((axis) => Math.floor(dot(p, axis) / side)).join()) || [];
        return column.filter((t) => meets(p, way, t, Infinity)).length % 2 === 1;
    };
};

/** How deep each of the points inside a closed body lies in it, in mm. */
const depths = (body, list) => list.filter(within(body)).map((p) => Math.min(...body.map((t) => apart(p, t))));

test('no leaflet of the two inlet valves dips into the wall, at any moment', () => {
    for (let ms = 0; ms < BEAT; ms += 15) {
        show(ms);
        const wall = triangles(['wall']);
        ['mitral', 'tricuspid'].forEach((id) => allLeaves(ms)[id].leaves.forEach((leaf) => {
            const deep = depths(wall, leaf.points.flat());
            assert.ok(Math.max(0, ...deep) < 0.3,
                `${id} ${leaf.id} at ${ms} ms: ${deep.length} points, up to ${Math.max(0, ...deep).toFixed(1)} mm deep`);
        }));
    }
});

/** The points of a mesh that belong to its faces. */
const used = (name) => {
    const all = points(name);
    return [...new Set(mesh(name).geometry.index.array)].map((i) => all[i]);
};

test('both coronary arteries begin at the aorta, each at its own cusp, and the left one goes round the mitral ring too', () => [0, 330, 700].forEach((ms) => {
    show(ms);
    const art = used('art');
    const r = ring('aortic', ms);
    const middle = mean(r.points);
    const aorta = triangles(['ao']).filter((t) => size(minus(t[0], middle)) < 40);
    const starts = art.filter((p) => size(minus(p, middle)) < 30 && aorta.some((t) => apart(p, t) < 1));
    ['left', 'right'].forEach((cusp) => {
        const way = r.cusps[cusp] * Math.PI / 180;
        const side = plus(r.e0.map((x) => x * Math.cos(way)), r.e1, Math.sin(way));
        const mine = starts.filter((p) => {
            const out = minus(p, middle);
            return dot(unit(plus(out, r.n, -dot(out, r.n))), side) > 0.6;
        });
        assert.ok(mine.length, `no artery begins at the ${cusp} cusp at ${ms} ms`);
    });
    // The circumflex artery: beside the outer, left third of the mitral ring.
    const mitral = ring('mitral', ms);
    const outer = mitral.points.filter((p) => dot(minus(p, mitral.m), mitral.e0) < 0.5 * size(minus(p, mitral.m)) && p[0] > mitral.m[0]);
    assert.ok(outer.length > 4);
    const beside = outer.filter((p) => art.some((q) => size(minus(p, q)) < 16));
    assert.ok(beside.length > outer.length * 0.6, `an artery beside ${beside.length} of ${outer.length} points of the ring at ${ms} ms`);
}));

test('the great cardiac vein lies beside the front artery between the ventricles, and goes on round the left side', () => {
    show(700);
    const [art, vein] = [used('art'), used('vein')];
    // The front of the heart, level by level.
    [20, 10, 0, -10, -20].forEach((y) => {
        const near2 = vein.filter((p) => Math.abs(p[1] - y) < 5 && p[2] > 10 && art.some((q) => size(minus(p, q)) < 6));
        assert.ok(near2.length, `no vein beside an artery on the front, ${y} mm up`);
    });
});

// Every named vessel with its course before the atria contract, and what it hangs on: written with heart.glb by the same script.
const VESSELS = JSON.parse(readFileSync(new URL('../fixtures/heart-vessels.json', import.meta.url), 'utf8'));

/** For each triangle of a mesh the loose piece it belongs to; points at the same place count as one. */
const loosePieces = (list) => {
    const parent = new Map();
    const top = (k) => {
        while (parent.get(k) !== k) {
            k = parent.get(k);
        }
        return k;
    };
    const keys = list.map((t) => t.map((p) => p.map((x) => x.toFixed(2)).join()));
    keys.flat().forEach((k) => parent.set(k, k));
    keys.forEach(([a, b, c]) => {
        parent.set(top(b), top(a));
        parent.set(top(c), top(a));
    });
    return keys.map(([a]) => top(a));
};

test('every named vessel is there from its origin to its end, in one piece with what it hangs on', () => {
    show(700);
    const missing = [];
    ['art', 'vein'].forEach((tree) => {
        const faces = triangles([tree]);
        const piece = loosePieces(faces);
        const found = new Map();
        VESSELS.filter((v) => v.tree === tree).forEach((v) => {
            // The first points of a root lie inside the aorta or the atrium, and are not drawn. The file's coarser mesh
            // takes up to 3.5 mm from a thin end, nothing in between.
            const pieces = v.line.map((p, i) => {
                const best = faces.reduce((b, t, k) => {
                    if (size(minus(t[0], p)) > 16) {
                        return b;
                    }
                    const d = apart(p, t);
                    return d < b.d ? {d, k} : b;
                }, {d: Infinity, k: -1});
                return best.d < v.r[i] + (i === v.line.length - 1 ? 3.5 : 2.3) ? piece[best.k] : null;
            }).slice(v.on ? 0 : 3);
            const gone = pieces.filter((x) => x === null).length;
            if (gone || new Set(pieces).size !== 1) {
                missing.push(`${v.name}: ${gone} of ${pieces.length} places without it, ${new Set(pieces).size} pieces`);
            }
            found.set(v.name, pieces[pieces.length - 1]);
            if (v.on && found.get(v.on) !== pieces[0]) {
                missing.push(`${v.name} is loose from ${v.on}`);
            }
        });
        assert.equal(new Set(piece).size, tree === 'art' ? 2 : 1, `loose pieces of ${tree}`);
    });
    assert.deepEqual(missing, []);
    assert.ok(VESSELS.length > 80);
});

test('the circumflex artery\'s branches come from the circumflex artery, the diagonal ones from the front artery', () => {
    const root = (v) => (v.on ? root(VESSELS.find((x) => x.name === v.on)) : v.name);
    const from = (word) => [...new Set(VESSELS.filter((v) => v.tree === 'art' && v.on && v.name.includes(word)).map(root))];
    assert.deepEqual(from('Circumflex'), ['circumflex']);
    assert.deepEqual(from('Diagonal'), ['anterior interventricular']);
    assert.deepEqual(from('right coronary'), ['right']);
});

test('the vessels lie on the ventricles: they pass under the left auricle, not over its root', () => {
    show(700);
    const wall = triangles(['wall']);
    // Beside the outlets the arteries leave the aorta, and the coronary sinus ends in the right atrium: not counted.
    const starts = VESSELS.filter((v) => !v.on && !v.name.includes('great') && !v.name.includes('circumflex')
        && !v.name.includes('anterior')).map((v) => v.line[0]);
    ['art', 'vein'].forEach((name) => {
        const off = used(name).filter((p) => starts.every((q) => size(minus(p, q)) > 18)).map((p) => {
            const close = wall.filter((t) => size(minus(t[0], p)) < 20);
            return close.length ? Math.min(...close.map((t) => apart(p, t))) : 20;
        });
        assert.ok(Math.max(...off) < 7, `${name}: up to ${Math.max(...off).toFixed(1)} mm from the ventricles`);
    });
});

test('no artery or vein of the heart sinks out of sight into the muscle: some of its surface lies outside all along', () => {
    show(700);
    const hidden = within(triangles(['wall']));
    const buried = [];
    ['art', 'vein'].forEach((tree) => {
        const faces = triangles([tree]);
        // On long faces more than the corners: each side's middle and the face's own.
        const skin = faces.flatMap(([a, b, c]) => [a, b, c, mean([a, b]), mean([b, c]), mean([c, a]), mean([a, b, c])]);
        const seen = skin.filter((p) => !hidden(p));
        VESSELS.filter((v) => v.tree === tree).forEach((v) => {
            // Both ends are left out: a beginning lies in what it comes from, a thin end is shortened by the file's coarser mesh.
            const gone = v.line.filter((p, i) => i > 1 && i < v.line.length - 2
                && !seen.some((q) => size(minus(p, q)) < v.r[i] + 1.2)).length;
            if (gone) {
                buried.push(`${v.name}: ${gone} of ${v.line.length} places`);
            }
        });
    });
    assert.deepEqual(buried, []);
});

test('the left atrium\'s measured space holds the auricle too (M29)', () => {
    show(700);
    // The auricle's tip: the foremost place of the left atrium's wall.
    const tip = used('la').reduce((best, p) => (p[2] > best[2] ? p : best));
    const m = one.scene.model.getObjectByName('spacela');
    space('la', 700);
    const p = new one.THREE.Vector3();
    m.updateMatrixWorld(true);
    const all = Array.from({length: m.geometry.attributes.position.count}, (_, i) => {
        m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld);
        return [p.x, p.y - PLACES.low, p.z].map((x, k) => x * MM + PLACES.middle[k]);
    });
    const {index} = m.geometry;
    const gap = Math.min(...Array.from({length: index.count / 3}, (_, i) =>
        apart(tip, [0, 1, 2].map((k) => all[index.getX(3 * i + k)]))));
    assert.ok(gap < 8, `the space ends ${gap.toFixed(1)} mm before the auricle's tip`);
});

test('no holes in the walls of the two great arteries: from their middle there is tissue in every direction', () => {
    show(700);
    const tissue = triangles(['ao', 'pt', 'fib', 'wall', 'la', 'ra', 'sept']);
    ['pulmonary', 'aortic'].forEach((id) => {
        const {points: rim, n: axis} = ring(id, 700);
        const middle = mean(rim);
        const e = unit(minus(rim[0], middle));
        const f = cross(axis, e);
        [6, 8, 10, 12, 14].forEach((up) => {
            const from = plus(middle, axis, up);
            const close = tissue.filter((t) => size(minus(t[0], from)) < 32);
            for (let a = 0; a < 360; a += 6) {
                const way = plus(e.map((x) => x * Math.cos(a * Math.PI / 180)), f, Math.sin(a * Math.PI / 180));
                assert.ok(close.some((t) => meets(from, way, t)), `${id}: a hole ${up} mm above the ring at ${a} degrees`);
            }
        });
    });
});

test('no slits in the walls of the two atria: from inside there is tissue in every direction, but for the mouths of their veins', () => {
    show(700);
    const tissue = triangles(['ao', 'pt', 'fib', 'wall', 'la', 'ra', 'sept']);
    // Where the veins are cut off, in mm.
    const ends = {la: [[11.8, 46, -45.2], [13, 19, -57.9], [-75.3, 11.6, -23.5], [-70.2, -7.6, -41.2]], ra: [[-64, 61.5, 11.6], [-36.6, -57.4, -7.7]]};
    const open = [];
    // From the middle, and from 8 mm to each side of it: a slit is seen only along its own direction.
    const steps = [[0, 0, 0], [8, 0, 0], [-8, 0, 0], [0, 8, 0], [0, -8, 0], [0, 0, 8], [0, 0, -8]];
    ['la', 'ra'].flatMap((id) => steps.map((step) => [id, step])).forEach(([id, step]) => {
        const from = plus(spaceMiddle(id).map((x, k) => (x - (k === 1 ? PLACES.low : 0)) * MM + PLACES.middle[k]), step);
        // The tissue sorted by direction, in cells of 3 degrees; then one line in each degree.
        const turned = (p) => [Math.acos(Math.max(-1, Math.min(1, p[1] / size(p)))), Math.atan2(p[2], p[0])].map((x) => x * 180 / Math.PI);
        const cells = new Map();
        tissue.forEach((t) => {
            const at = t.map((p) => minus(p, from));
            const [down, round] = [at.map((p) => turned(p)[0]), at.map((p) => turned(p)[1])];
            const pole = Math.max(...round) - Math.min(...round) > 180 || Math.min(...down) < 12 || Math.max(...down) > 168;
            const [a, b] = pole ? [-180, 180] : [Math.min(...round) - 2, Math.max(...round) + 2];
            for (let i = Math.floor((Math.min(...down) - 2) / 3); i <= Math.floor((Math.max(...down) + 2) / 3); i++) {
                for (let j = Math.floor(a / 3); j <= Math.floor(b / 3); j++) {
                    const key = `${i},${j}`;
                    if (!cells.has(key)) {
                        cells.set(key, []);
                    }
                    cells.get(key).push(t);
                }
            }
        });
        for (let down = 3; down < 177; down++) {
            for (let round = -180; round < 180; round += 1 / Math.sin(down * Math.PI / 180)) {
                const [d, r] = [down, round].map((x) => x * Math.PI / 180);
                const way = [Math.sin(d) * Math.cos(r), Math.cos(d), Math.sin(d) * Math.sin(r)];
                const leaves = ends[id].some((m) => dot(minus(m, from), way) > 0
                    && size(minus(minus(m, from), way.map((x) => x * dot(minus(m, from), way)))) < (id === 'la' ? 9.5 : 14));
                const cell = cells.get(`${Math.floor(down / 3)},${Math.floor(round / 3)}`) || [];
                if (!leaves && !cell.some((t) => meets(from, way, t, Infinity))) {
                    open.push(`${id} ${down}/${Math.round(round)}`);
                }
            }
        }
    });
    assert.deepEqual(open, []);
});

test('the left ventricle is closed by its own muscle and fibrous tissue all round the mitral ring, not by the atrium\'s wall', () => {
    show(700);
    const tissue = triangles(['ao', 'fib', 'wall', 'sept', 'pap']);
    const {points: rim, n} = ring('mitral', 700);
    const middle = mean(rim);
    const aortic = ring('aortic', 700);
    const valve = mean(aortic.points);
    const wide = Math.min(...aortic.points.map((p) => size(minus(p, valve))));
    // A line may leave through the aortic valve.
    const leaves = (from, way) => {
        const far = dot(minus(valve, from), aortic.n) / dot(way, aortic.n);
        return far > 0 && size(minus(plus(from, way, far), valve)) < wide;
    };
    const into = dot(minus(mean(points('pap')), middle), n) > 0 ? 1 : -1;
    const open = [];
    rim.forEach((p, i) => {
        const [next, out] = [rim[(i + 1) % rim.length], minus(p, middle)];
        const side = unit(plus(out, n, -dot(out, n)));
        [0, 0.5].forEach((part) => [2, 2.5, 3, 3.5, 4, 4.5, 5].forEach((far) => {
            // From inside the ventricle, under the ring's opening, past the outside of the ring.
            const from = plus(plus(middle, minus(p, middle), 0.6), n, 9 * into);
            const way = unit(minus(plus(plus(p, minus(next, p), part), side, far), from));
            if (!leaves(from, way) && !tissue.some((t) => meets(from, way, t))) {
                open.push(`${i + part}: ${far} mm`);
            }
        }));
    });
    assert.equal(open.length, 0, open.join(', '));
});

test('the front of the mitral ring is joined to the aortic ring by fibrous tissue (F34)', () => {
    show(700);
    const all = points('fib');
    const [mitral, aortic] = [ring('mitral', 700).points, ring('aortic', 700).points];
    const nearest = (p, list) => list.reduce((best, q) => (size(minus(p, q)) < size(minus(p, best)) ? q : best));
    const front = mitral.map((p) => [p, nearest(p, aortic)]).sort((a, b) => size(minus(...a)) - size(minus(...b))).slice(0, 5);
    // Which piece of the tissue each point belongs to.
    const {index} = mesh('fib').geometry;
    const home = all.map((x, i) => i);
    const root = (i) => {
        while (home[i] !== i) {
            home[i] = home[home[i]];
            i = home[i];
        }
        return i;
    };
    for (let i = 0; i < index.count; i += 3) {
        [1, 2].forEach((k) => (home[root(index.getX(i))] = root(index.getX(i + k))));
    }
    const piece = (p) => root(all.indexOf(nearest(p, all)));
    front.forEach(([p, q]) => {
        const ways = [0, 0.3, 0.5, 0.7, 1].map((k) => plus(p, minus(q, p), k));
        assert.equal(new Set(ways.map(piece)).size, 1, 'the tissue between the rings is in pieces');
        ways.forEach((x) => assert.ok(size(minus(x, nearest(x, all))) < 4));
    });
});

check('C25', 'three arteries leave the arch: brachiocephalic, left common carotid, left subclavian, from right to left', () => {
    show(700);
    // The arch's branches where a level plane cuts all three whole, below their slanting ends.
    const all = points('ao');
    const tall = all.map((p) => dot(p, PLACES.up));
    const high = Math.max(...tall) - 10;
    const {index} = mesh('ao').geometry;
    // Each closed line the plane cuts out of the tubes: its points hang together by the triangles they share.
    const home = new Map();
    const root = (x) => (home.get(x) === x ? x : root(home.get(x)));
    const where = new Map();
    for (let i = 0; i < index.count; i += 3) {
        const cut = [[0, 1], [1, 2], [2, 0]].map((e) => e.map((k) => index.getX(i + k)).sort((x, y) => x - y))
            .filter(([p, q]) => (tall[p] - high) * (tall[q] - high) < 0).map(([p, q]) => {
                const id = `${p}-${q}`;
                if (!home.has(id)) {
                    home.set(id, id);
                    where.set(id, plus(all[p], minus(all[q], all[p]), (high - tall[p]) / (tall[q] - tall[p])));
                }
                return id;
            });
        if (cut.length === 2) {
            home.set(root(cut[0]), root(cut[1]));
        }
    }
    const loops = {};
    where.forEach((p, id) => (loops[root(id)] = loops[root(id)] || []).push(p));
    // A tube has an outside and an inside: two lines round one middle. The wider one counts.
    const tubes = [];
    Object.values(loops).map((list) => {
        const m = mean(list);
        return {m, wide: 2 * list.reduce((sum, p) => sum + size(minus(p, m)), 0) / list.length};
    }).sort((x, y) => y.wide - x.wide).forEach((loop) => {
        if (!tubes.some((other) => size(minus(other.m, loop.m)) < other.wide / 2)) {
            tubes.push(loop);
        }
    });
    tubes.sort((x, y) => x.m[0] - y.m[0]);
    assert.equal(tubes.length, 3, JSON.stringify(tubes));
    assert.ok(tubes[0].wide > tubes[1].wide && tubes[0].wide > tubes[2].wide, 'the first is the widest');
});

test('the arch of the aorta runs backward and to the left (F53): about 60 degrees to the body\'s frontal plane, and the descending part stands left of the left atrium\'s middle', () => {
    show(700);
    const all = points('ao');
    const low = 50;
    // A level plane cuts the aorta twice: the ascending part in front, the descending one behind.
    const slice = all.filter((p) => Math.abs(p[1] - low) < 6);
    const [front, back] = [slice.filter((p) => p[2] > -25), slice.filter((p) => p[2] < -45)].map((list) => [0, 2].map((k) =>
        (Math.min(...list.map((p) => p[k])) + Math.max(...list.map((p) => p[k]))) / 2));
    const angle = Math.atan2(front[1] - back[1], back[0] - front[0]) * 180 / Math.PI;
    // One study with CT of 55 people: 58.1 +- 8.3, from 30 to 77.6.
    assert.ok(angle > 50 && angle < 67, `${angle.toFixed(1)} degrees; ascending ${front}, descending ${back}`);
    assert.ok(back[0] - (spaceMiddle('la')[0] * MM + PLACES.middle[0]) > 5, `descending ${back[0]}`);
    // In front of it the left lung artery and the left lung veins: near, but nothing goes through anything.
    const behind = all.filter((p) => p[2] < -40);
    ['la', 'pt'].forEach((id) => {
        const least = Math.min(...points(id).filter((p) => p[0] > -25 && p[2] < 0).map((p) => Math.min(...behind.map((q) => size(minus(p, q))))));
        assert.ok(least > 1.5 && least < 25, `${id}: ${least.toFixed(1)} mm`);
    });
});

test('a ridge on the front wall of the right outflow goes with that wall: none is left hanging before the tricuspid valve', () => {
    show(700);
    const all = points('pap');
    const {index} = mesh('pap').geometry;
    const home = all.map((_, i) => i);
    const root = (x) => {
        while (home[x] !== x) {
            x = home[x] = home[home[x]];
        }
        return x;
    };
    for (let i = 0; i < index.count; i += 3) {
        [1, 2].forEach((k) => (home[root(index.getX(i))] = root(index.getX(i + k))));
    }
    const pieces = {};
    all.forEach((p, i) => (pieces[root(i)] = pieces[root(i)] || []).push(p));
    const {m, n} = ring('pulmonary');
    Object.values(pieces).forEach((list) => {
        const under = dot(minus(m, mean(list)), n);
        assert.ok(under < 0 || under > 34 || size(minus(mean(list), m)) > 40, `${list.length} points at ${mean(list).map(Math.round)}`);
    });
});

test('the venae cavae are blue like the pulmonary artery, the right atrium itself is not', () => {
    const {geometry, material} = mesh('ra');
    assert.ok(Array.isArray(material) && geometry.groups.length === 2);
    assert.equal(material[1].color.getHex(), mesh('pt').material.color.getHex());
    assert.notEqual(material[0].color.getHex(), material[1].color.getHex());
    show(700);
    const all = points('ra');
    const heights = geometry.groups.map(({start, count}) => Array.from({length: count}, (_, i) => all[geometry.index.getX(start + i)][1]));
    const [atrium, veins] = heights;
    assert.equal(geometry.groups[1].start + geometry.groups[1].count, geometry.index.count);
    // Both ends are vein, and between the two seams there is none.
    assert.ok(Math.max(...veins) > Math.max(...atrium) + 10 && Math.min(...veins) < Math.min(...atrium) + 1);
    const [top, bottom] = [Math.max(...atrium), Math.min(...atrium)];
    assert.ok(!veins.some((y) => y < top - 14 && y > bottom + 14), 'a patch of the vein\'s colour on the atrium');
    // Each seam is one even line: its points lie in one plane.
    const [atriumPoints, two] = geometry.groups.map(({start, count}) => new Set(Array.from({length: count}, (_, i) => geometry.index.getX(start + i))));
    const seam = [...atriumPoints].filter((i) => two.has(i)).map((i) => all[i]);
    [seam.filter((p) => p[1] > 0), seam.filter((p) => p[1] <= 0)].forEach((list) => {
        assert.ok(list.length > 12);
        const farthest = (far) => list.reduce((best, p) => (far(p) > far(best) ? p : best));
        const p = list[0];
        const q = farthest((x) => size(minus(x, p)));
        const r = farthest((x) => size(cross(minus(x, p), minus(q, p))));
        const n = unit(cross(minus(q, p), minus(r, p)));
        const off = Math.max(...list.map((x) => Math.abs(dot(minus(x, p), n))));
        assert.ok(off < 1, `a seam's points lie up to ${off.toFixed(1)} mm off its plane`);
    });
});

test('the wall between the atria lies between them: outside it shows as a narrow groove, not as a collar round the right lung veins', () => {
    show(700);
    const rest = triangles(['la', 'ra', 'ao', 'pt', 'wall', 'fib', 'vein', 'sept']);
    // What of it is seen from outside: from there nothing stands before it.
    const seen = triangles(['sept']).reduce((sum, [a, b, c]) => {
        const n = cross(minus(b, a), minus(c, a));
        const from = plus(mean([a, b, c]), unit(n), 0.05);
        return sum + (rest.some((t) => meets(from, unit(n), t, 200)) ? 0 : size(n) / 2);
    }, 0) / 100;
    assert.ok(seen < 4, `${seen.toFixed(1)} cm2 of it are seen from outside`);
});

check('C26', 'four pulmonary veins into the left atrium; two venae cavae and the coronary sinus into the right one', () => {
    assert.equal(PLACES.ways.lungs.length, 4);
    assert.equal(PLACES.ways.body.length, 2);
    show(700);
    const ra = points('ra');
    const nearest = Math.min(...points('vein').map((p) => Math.min(...ra.map((q) => size(minus(p, q))))));
    assert.ok(nearest < 2, `the coronary sinus is ${nearest} mm from the right atrium`);
});

check('K23', 'the veins\' mouths: four, 11 to 13 mm on their short side', () => {
    assert.equal(PLACES.mouths.length, 4);
    PLACES.mouths.forEach((mm) => assert.ok(mm >= 9 && mm <= 15, `${mm}`));
});

check('K24', 'the moderator band crosses from the septum to the foot of the front papillary muscle on the outer wall, as long as single hearts\' are (11.3 to 24.3 mm)', () => {
    assert.ok(PLACES.band.free >= 11.3 && PLACES.band.free <= 24.3, `${PLACES.band.free}`);
    assert.ok(PLACES.band.muscle < 1.5, `its end is ${PLACES.band.muscle} mm from the muscle`);
    assert.ok(PLACES.band.foot > 16, `the muscle's foot is only ${PLACES.band.foot} mm from the left ventricle's space`);
});

check('K25', 'the oval fossa is 12 by 14 mm', () => {
    near(PLACES.fossa[0], 12, 3.6);
    near(PLACES.fossa[1], 14, 3.6);
});

check('K26', 'the posterior interventricular artery comes from the right coronary artery', () => {
    assert.equal(PLACES.posterior, 'right');
});

test('through the whole beat nothing goes through anything: no cusp outside its artery, no aorta in the right ventricle, no ring laid bare', () => {
    const wrong = [];
    for (let ms = 0; ms < BEAT; ms += 20) {
        show(ms);
        // The hollow of the right ventricle: a hidden mesh, so set to this moment first.
        space('rv', ms);
        const m0 = one.scene.model.getObjectByName('spacerv');
        const v = new one.THREE.Vector3();
        m0.updateMatrixWorld(true);
        const all = Array.from({length: m0.geometry.attributes.position.count}, (_, i) => {
            m0.getVertexPosition(i, v).applyMatrix4(m0.matrixWorld);
            return [v.x, v.y - PLACES.low, v.z].map((x, k) => x * MM + PLACES.middle[k]);
        });
        const {index} = m0.geometry;
        const hollow = Array.from({length: index.count / 3}, (_, i) => [0, 1, 2].map((k) => all[index.getX(3 * i + k)]));
        // From the middle line of the artery to a cusp one may meet the wall's inner face, but not its outer face too.
        [['aortic', 'ao'], ['pulmonary', 'pt']].forEach(([id, artery]) => {
            const {m, n} = ring(id, ms);
            const tube = triangles([artery]).filter((t) => size(minus(t[0], m)) < 40);
            // The wall's triangles sorted by their side of the middle line, in twelfths of the round.
            const e = unit(cross(n, [1, 0, 0]));
            const turn = (q) => Math.atan2(dot(q, cross(n, e)), dot(q, e)) / Math.PI * 6 + 6;
            const sides = Array.from({length: 13}, () => []);
            tube.forEach((t) => {
                const [least, most] = [Math.min, Math.max].map((f) => f(...t.map((p) => Math.floor(turn(minus(p, m))))));
                for (let i = 0; i < 13; i++) {
                    if (most - least > 5 || (i >= least - 1 && i <= most + 1)) {
                        sides[i].push(t);
                    }
                }
            });
            const far = allLeaves(ms)[id].leaves.flatMap((leaf) => leaf.points.flat()).map((p) => {
                const h = dot(minus(p, m), n);
                const from = plus(m, n, h);
                const way = minus(p, from);
                const inner = sides[Math.floor(turn(way))].filter((t) => meets(from, unit(way), t, size(way)));
                return h > 1 && size(way) > 1 && inner.length > 1 ? Math.min(...tube.map((t) => apart(p, t))) : 0;
            });
            if (Math.max(...far) > 0.3) {
                wrong.push(`${ms} ms: ${far.filter((x) => x > 0.3).length} points of the ${id} cusps up to ${Math.max(...far).toFixed(1)} mm outside`);
            }
        });
        const {m} = ring('aortic', ms);
        const root = used('ao').filter((p) => size(minus(p, m)) < 45);
        const deep = depths(hollow, root).filter((x) => x > 0.3);
        if (deep.length) {
            wrong.push(`${ms} ms: ${deep.length} points of the aorta up to ${Math.max(...deep).toFixed(1)} mm in the right ventricle`);
        }
        // The fibrous ring of the tricuspid valve lies in the groove between atrium and ventricle, which must not be pulled open:
        // the points of the ring that can be seen from outside, along three ways, are to stay about as few as in the resting heart.
        const three = ring('tricuspid', ms);
        // What may cover it, sorted into cubes of 9 mm; a point asks its neighbourhood only.
        const cubes = new Map();
        const cube = (p) => p.map((x) => Math.floor(x / 9));
        triangles(['wall', 'ra', 'sept', 'art', 'vein', 'ao', 'la']).filter((t) => size(minus(t[0], three.m)) < 60).forEach((t) => {
            const key = cube(t[0]).join();
            cubes.set(key, [...(cubes.get(key) || []), t]);
        });
        const covered = (p, way) => {
            // Along the way outward, step by step, with the cubes round each step.
            const asked = new Set();
            return [0, 9, 18].some((far) => {
                const [x, y, z] = cube(plus(p, way, far));
                return [-1, 0, 1].some((a) => [-1, 0, 1].some((b) => [-1, 0, 1].some((c) => {
                    const key = [x + a, y + b, z + c].join();
                    if (asked.has(key)) {
                        return false;
                    }
                    asked.add(key);
                    return (cubes.get(key) || []).some((t) => meets(p, way, t));
                })));
            });
        };
        const bare = used('fib').filter((p) => three.points.some((q) => size(minus(p, q)) < 13)).filter((p) => {
            const out = minus(p, three.m);
            const way = unit(plus(out, three.n, -dot(out, three.n)));
            return [0, 0.5, -0.5].every((k) => !covered(p, unit(plus(way, three.n, k))));
        }).length;
        if (bare > 45) {
            wrong.push(`${ms} ms: the tricuspid ring is laid bare: ${bare} of its points can be seen from outside`);
        }
    }
    assert.deepEqual(wrong, []);
});

test('the cusps of both arteries hang on their artery\'s wall, corners and feet, through the whole beat', () => {
    const wrong = [];
    for (let ms = 0; ms < BEAT; ms += 20) {
        show(ms);
        const all = allLeaves(ms);
        [['aortic', 'ao'], ['pulmonary', 'pt']].forEach(([valve, artery]) => {
            const {m} = ring(valve, ms);
            const near = triangles([artery, 'fib', 'wall']).filter((t) => size(minus(t[0], m)) < 45 &&
                size(cross(minus(t[1], t[0]), minus(t[2], t[0]))) > 1e-6);
            const held = within(triangles(['fib']));
            const own = triangles([artery]).filter((t) => size(minus(t[0], m)) < 45 &&
                size(cross(minus(t[1], t[0]), minus(t[2], t[0]))) > 1e-6);
            all[valve].leaves.forEach(({id, points}) => {
                // Only the triangles close by are measured; with none within 4 mm it is far enough off to be named.
                const off = (p, wall) => Math.min(4, ...wall.filter((t) => [0, 1, 2].every((k) =>
                    Math.min(t[0][k], t[1][k], t[2][k]) < p[k] + 4 && Math.max(t[0][k], t[1][k], t[2][k]) > p[k] - 4))
                    .map((t) => apart(p, t)));
                // The corner is the top end of the first and of the last strip; it hangs on the artery itself.
                const corners = [points[0], points[points.length - 1]].map((strip) => strip[strip.length - 1])
                    .map((p) => off(p, own));
                // The feet: the hinge, along which each strip begins, on the artery or on the ring and muscle it stands on;
                // a foot within the ring's own tissue is held by it.
                const feet = points.map((strip) => (held(strip[0]) ? 0 : off(strip[0], near)));
                if (process.env.CORNERS) {
                    console.log('C', ms, valve, id, ...corners.map((x) => x.toFixed(1)), 'feet', ...feet.map((x) => x.toFixed(1)));
                }
                corners.filter((x) => x > 0.6).forEach((x) =>
                    wrong.push(`${ms} ms: ${valve} valve, ${id} cusp's corner ${x.toFixed(1)} mm off the wall`));
                feet.filter((x) => x > 1).forEach((x) =>
                    wrong.push(`${ms} ms: ${valve} valve, ${id} cusp's foot ${x.toFixed(1)} mm off the wall`));
            });
        });
    }
    assert.deepEqual(wrong, []);
});
