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
 * Salt dissolving in water: the checks of the fact sheet 27.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_salt.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, cost} from './support/phenomenon.mjs';
import * as model from '../../sim/phenomena/amd/src/salt/model.js';

/** Near enough: what the sheet says, and its tolerance. */
const near = (is, wanted, by, what = '') => assert.ok(Math.abs(is - wanted) <= by, `${what} ${is}, not ${wanted} +- ${by}`);
const AT_FIRST = {size: 0, grams: 80, warmth: 25};
const [N, IONS] = [1000, 64];
const at = model.moments(AT_FIRST);
const state = (turn, v = AT_FIRST) => model.state(turn, v);
const file = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
const text = (key) => file.match(new RegExp(`\\['${key}'\\] = '(.*)';`))[1].replaceAll("\\'", "'");
const about = JSON.parse(readFileSync(new URL('../../sim/phenomena/phenomena/salt.json', import.meta.url), 'utf8'));
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const minus = (a, b) => a.map((x, k) => x - b[k]);
const angle = (a, b) => Math.acos(a.reduce((sum, x, k) => sum + x * b[k], 0) / Math.hypot(...a) / Math.hypot(...b)) * 180 / Math.PI;
const ion = (s, n) => Array.from(s.ions.subarray(n * 3, n * 3 + 3));
const oxygen = (s, i) => Array.from(s.place.subarray(i * 3, i * 3 + 3));
const stop = (id) => model.STOPS.find((piece) => piece.stops === id);
/** Looks spread over a stop. */
const during = (id, steps = 8) => Array.from({length: steps}, (_, k) =>
    state((stop(id).at + (k + 0.5) / steps * stop(id).secs) / model.CYCLE));
const dissolved = ['spread', 'sodium', 'chloride', 'glass'].flatMap((id) => during(id, 5));
const crystal = during('crystal', 16);
/** An ion's charge from what it is: the crystal's pattern. */
const kind = (charge) => model.CHARGES.map((q, n) => n).filter((n) => model.CHARGES[n] === charge);

check('C1', 'the crystal: six of the other kind next to each, twelve of its own', () => {
    const places = model.CHARGES.map((_, n) => [0, 1, 2].map((k) => mean(crystal.map((s) => ion(s, n)[k]))));
    const inner = places.map((p, n) => n).filter((n) => [n % 4, Math.floor(n / 4) % 4, Math.floor(n / 16)].every((k) => k === 1 || k === 2));
    assert.equal(inner.length, 8);
    const [others, same] = [[], []];
    inner.forEach((n) => {
        const far = places.map((p, m) => ({m, long: Math.hypot(...minus(p, places[n]))})).filter(({m, long}) => m !== n && long < 4.5);
        const six = far.filter(({m}) => model.CHARGES[m] !== model.CHARGES[n]);
        const twelve = far.filter(({m}) => model.CHARGES[m] === model.CHARGES[n]);
        assert.deepEqual([six.length, twelve.length], [6, 12], `ion ${n}`);
        others.push(...six.map(({long}) => long));
        same.push(...twelve.map(({long}) => long));
    });
    // They tremble: each a little off, all together right.
    near(mean(others), 2.82, 0.03);
    near(mean(same), 3.988, 0.03);
    others.forEach((x) => near(x, 2.82, 0.25));
    near(model.STEP, 2.82, 0.001);
});

check('C2', 'as many sodium as chloride ions, always, in the crystal and in the water together', () => {
    assert.deepEqual([kind(1).length, kind(-1).length], [32, 32]);
    for (let k = 0; k < 120; k++) {
        const s = state((k + 0.4) / 120);
        const out = model.measure(s);
        assert.deepEqual([out.sodiumin + out.sodiumout, out.chloridein + out.chlorideout], [32, 32]);
        assert.ok(s.ions.length === IONS * 3 && s.ions.every(Number.isFinite));
    }
});

check('C3', 'the density follows from the cell', () => near(model.DENSITY, 2.163, 0.0015));

check('C4', 'how large the ions are, beside each other and beside water', async() => {
    near(model.RADIUS.chloride / model.RADIUS.sodium, 1.77, 0.01);
    near(model.RADIUS.sodium, 1.02, 1e-9);
    near(model.RADIUS.chloride, 1.81, 1e-9);
    // Two water molecules side by side in the liquid: 2.80 A.
    near(2 * model.RADIUS.oxygen, 2.8, 1e-9);
    // And as drawn, with both settings.
    const one = await built('salt');
    for (const size of [0, 1]) {
        one.at(at.crystal, {size});
        const wide = ['sodium', 'chloride', 'near'].map((id) => {
            const mesh = one.scene.nodes[id].children.filter((o) => o.isInstancedMesh)[id === 'near' ? 1 : 0];
            mesh.geometry.computeBoundingBox();
            const {max, min} = mesh.geometry.boundingBox;
            const matrix = new one.THREE.Matrix4();
            let most = 0;
            for (let i = 0; i < mesh.count; i++) {
                mesh.getMatrixAt(i, matrix);
                most = Math.max(most, matrix.getMaxScaleOnAxis());
            }
            return (max.y - min.y) / 2 * most / model.SCALE / model.DRAWN[size];
        });
        // (The sign stands out a little.)
        near(wide[0], 1.02, 0.1);
        near(wide[1], 1.81, 0.16);
        near(wide[2], 1.4, 0.02);
    }
    one.scene.dispose();
});

check('C5', 'water at a sodium ion: its oxygen towards it', () => {
    const [far, white] = [[], []];
    let [close, towards] = [0, 0];
    dissolved.forEach((s) => kind(1).forEach((n) => model.counted(s.at[n]).forEach((one) => {
        far.push(one.oxygen);
        white.push(one.hydrogen, one.other);
        if (one.oxygen < 2.7) {
            close++;
            towards += one.oxygen < one.hydrogen ? 1 : 0;
        }
    })));
    near(mean(far), 2.34, 0.14, 'to the oxygen');
    near(mean(white), 2.97, 0.14, 'to the hydrogens');
    // They tremble and turn: now and then one stands crosswise for a moment. Hardly ever at the ion one looks at closely.
    assert.ok(towards > 0.98 * close, `${towards} of ${close}`);
    const watched = dissolved.flatMap((s) => model.counted(s.at[model.SODIUM]));
    assert.ok(watched.filter((one) => one.oxygen < one.hydrogen).length > 0.95 * watched.length);
});

check('C6', 'water at a chloride ion: one hydrogen towards it, nearly straight', () => {
    const all = dissolved.flatMap((s) => kind(-1).flatMap((n) => model.counted(s.at[n]).map((one) => Object.assign({
        bend: angle(minus(ion(s, n), one.h), minus(oxygen(s, one.i), one.h))}, one))));
    near(mean(all.map((one) => one.hydrogen)), 2.19, 0.16, 'to the hydrogen');
    near(mean(all.map((one) => one.oxygen)), 3.16, 0.11, 'to the oxygen');
    assert.ok(mean(all.map((one) => one.bend)) > 150, `${mean(all.map((one) => one.bend))} degrees`);
    // The other one points away: farther off than the oxygen.
    assert.ok(mean(all.map((one) => one.other)) > mean(all.map((one) => one.oxygen)) + 0.2);
    assert.ok(all.filter((one) => one.other > one.oxygen).length > 0.85 * all.length);
});

check('C7', 'how many water molecules stand round an ion that is by itself', () => {
    const count = (n) => mean(dissolved.map((s) => model.counted(s.at[n]).length));
    const alone = (n) => dissolved.every((s) => model.ionsAt(s, n).length === 0);
    // (Others meet now and then, and part again: they count while they are apart.)
    const [sodium, chloride] = [1, -1].map((q) => kind(q).flatMap((n) => dissolved
        .filter((s) => model.ionsAt(s, n).length === 0).map((s) => model.counted(s.at[n]).length)));
    assert.ok(sodium.length > 200 && chloride.length > 200, `${sodium.length}, ${chloride.length} by themselves`);
    near(mean(sodium), 5.3, 0.8);
    near(mean(chloride), 6, 1.1);
    // The two one looks at closely: as the text says, five or six, and about six, and never with another ion at them.
    assert.ok(alone(model.SODIUM) && alone(model.CHLORIDE));
    near(count(model.SODIUM), 5.5, 0.6);
    near(count(model.CHLORIDE), 6, 0.8);
    // Also from beginning to end of the stops at which one looks at them.
    [['sodium', 5, 6], ['chloride', 5, 7]].forEach(([id, least, most]) => {
        const stop = model.STOPS.find((piece) => piece.stops === id);
        for (let k = 0; k <= 40; k++) {
            const count = model.measure(state((stop.at + stop.secs * k / 40 * 0.999) / model.CYCLE))[`${id}waters`];
            assert.ok(count >= least && count <= most, `${count} at ${id}, ${k}`);
        }
    });
});

check('C8', 'the first to leave is a chloride ion at a corner', () => {
    const [first] = model.ORDER;
    assert.equal(model.CHARGES[first], -1);
    assert.ok([first % 4, Math.floor(first / 4) % 4, Math.floor(first / 16)].every((k) => k === 0 || k === 3));
    // Each one has free sides when it goes, and the kinds leave about by turns.
    const gone = new Set();
    let more = 0;
    model.ORDER.forEach((n) => {
        const beside = model.SITES.filter((site, m) => !gone.has(m) && Math.abs(Math.hypot(...minus(site, model.SITES[n])) - model.STEP) < 0.1);
        assert.ok(beside.length <= 4, `ion ${n} has ${beside.length}`);
        gone.add(n);
        more += model.CHARGES[n];
        assert.ok(Math.abs(more) <= 3, `${more} more of one kind`);
    });
});

check('C9', 'how much salt water can take', () => {
    [[0, 35.65], [25, 35.96], [100, 38.99]].forEach(([t, g]) => near(model.soluble(t), g, 0.005));
    for (let t = 1; t <= 100; t++) {
        assert.ok(model.soluble(t) > model.soluble(t - 1));
    }
    // The independent source: 60 and 80 degrees.
    near(model.soluble(60), 37.06, 0.1);
    near(model.soluble(80), 37.98, 0.1);
});

check('C10', '80 g in 200 g of water', () => {
    const out = model.measure(state(0));
    near(out.dissolved, 71.9, 0.05);
    near(out.solid, 8.1, 0.05);
});

check('C11', 'the heat', () => {
    const card = text('parttext_salt_glass');
    assert.ok(card.includes(`${model.HEAT} kilojoules`), card);
    // To part the ions: 773 to 787 kJ for a mole, as the sources have it. They disagree by more than what is left: no numbers.
    assert.equal(model.HEAT, 3.9);
    [773, 787].forEach((apart) => near(apart / model.HEAT, 200, 3));
    assert.ok(card.includes('about 200 times as much') && !/7[678]\d/.test(card), card);
});

check('C12', 'one slowing at every stop, and it is the one that is said', () => {
    model.STOPS.forEach((piece) => {
        assert.equal(model.measure(state((piece.at + 1) / model.CYCLE)).pace, 0);
        // The film's own pictures are 0.2 ps apart there.
        near(piece.secs * 0.5, (piece.pictures[1] - piece.pictures[0]) * 0.2, 0.011, piece.stops);
    });
    near(1 / 0.5e-12, 2e12, 1);
});

check('C13', 'nothing comes from nowhere: all molecules and ions are drawn all the time, and none jumps', async() => {
    const one = await built('salt');
    const drawn = (part, k) => one.scene.nodes[part].children.filter((o) => o.isInstancedMesh)[k].count;
    const steps = 500;
    let before = null;
    for (let k = 0; k <= steps; k++) {
        const s = state(k / steps * 0.99999);
        if (k % 10 === 0) {
            one.at(k / steps * 0.99999, AT_FIRST);
            assert.equal(drawn('near', 0) + drawn('far', 0), N);
            assert.deepEqual([drawn('sodium', 0), drawn('chloride', 0)], [32, 32]);
            assert.equal(drawn('near', 1) * 2, drawn('near', 2));
            assert.ok(cost(one.parent).triangles <= 120000, `${cost(one.parent).triangles} triangles`);
        }
        assert.ok(s.place.every(Number.isFinite) && s.turned.every(Number.isFinite));
        if (before) {
            // In the film's time: no molecule comes in on the other side of the piece.
            for (let i = 0; i < N; i++) {
                assert.ok(Math.hypot(...minus(oxygen(s, i), oxygen(before, i))) < 6, `molecule ${i} at ${s.time}`);
            }
        }
        before = s;
    }
    one.scene.dispose();
});

check('C14', 'the shape of a molecule', () => dissolved.slice(0, 4).forEach((s) => [0, 500, 999].forEach((i) => {
    const [a, b] = model.hydrogens(s, i).map((h) => minus(h, oxygen(s, i)));
    near(Math.hypot(...a), 0.958, 0.001);
    near(angle(a, b), 104.48, 0.05);
})));

check('C15', 'all dissolved: the ions are spread through the whole piece', () => {
    // In each eighth of it there are ions, and none of the pairs of the crystal are left as they were.
    during('spread', 4).forEach((s) => {
        const eighths = new Array(8).fill(0);
        model.CHARGES.forEach((_, n) => {
            eighths[ion(s, n).reduce((sum, x, k) => sum + (x > model.EDGE / 2 ? 2 ** k : 0), 0)]++;
        });
        assert.ok(Math.min(...eighths) >= 3 && Math.max(...eighths) <= 14, eighths.join());
    });
    assert.equal(model.measure(during('spread')[0]).stage, 2);
});

test('what is said holds with every setting', () => {
    const settings = [0, 1].flatMap((size) => Array.from({length: 12}, (_, g) => (g + 1) * 10)
        .flatMap((grams) => Array.from({length: 21}, (_, t) => ({size, grams, warmth: t * 5}))));
    assert.equal(settings.length, 504);
    settings.forEach((v) => {
        const out = model.measure(state(at.half, v));
        const most = model.soluble(v.warmth) * 2;
        near(out.most, most, 1e-9);
        near(out.dissolved, Math.min(v.grams, most), 1e-9);
        near(out.dissolved + out.solid, v.grams, 1e-9);
        assert.equal(out.full, v.grams > most ? 1 : 0);
        // No border case, where "saturated" and "could take more" would both be half true.
        assert.ok(Math.abs(v.grams - most) > 0.5, `${v.grams} g at ${v.warmth}`);
    });
    // The settings themselves reach the readouts, and change nothing of the film.
    const a = model.measure(state(at.half, {size: 1, grams: 120, warmth: 0}));
    near(a.solid, 120 - 71.3, 1e-9);
    const b = model.measure(state(at.half));
    ['stage', 'sodiumin', 'sodiumwaters', 'chloridefar'].forEach((id) => assert.equal(a[id], b[id]));
});

test('what the titles say is so, from their beginning to their end', () => {
    const left = {crystal: [64, 64], first: [63, 63], half: [32, 32], few: [8, 8], spread: [0, 0], sodium: [0, 0], chloride: [0, 0], glass: [0, 0]};
    Object.entries(at).forEach(([id, turn]) => [0, 0.5, 1].forEach((part) => {
        // As the room rounds it.
        const s = state(Math.round((turn + part * model.lasts()[id]) * 1e6) / 1e6 + (part ? -2e-6 : 1e-9));
        const out = model.measure(s);
        const n = out.sodiumin + out.chloridein;
        assert.ok(n >= left[id][0] && n <= left[id][1], `${id}: ${n} left`);
        assert.equal(out.pace, 0, id);
        if (id === 'sodium') {
            assert.ok(out.sodiumwaters >= 4 && out.sodiumwaters <= 7 && out.sodiumfar < 260, `${out.sodiumwaters}, ${out.sodiumfar}`);
        }
        if (id === 'chloride') {
            assert.ok(out.chloridewaters >= 5 && out.chloridewaters <= 8 && out.chloridefar < 260, `${out.chloridewaters}, ${out.chloridefar}`);
        }
    }));
});

check('C16', 'the heap in the glass: as much as stays solid, none when all is dissolved', async() => {
    const one = await built('salt');
    const heap = (v) => {
        one.at(at.glass, v);
        const box = new one.THREE.Box3();
        one.scene.nodes.solid.children.filter((o) => o.visible).forEach((o) => box.expandByObject(o, true));
        return box.isEmpty() ? null : box.getSize(new one.THREE.Vector3());
    };
    for (let grams = 10; grams <= 120; grams += 10) {
        for (let warmth = 0; warmth <= 100; warmth += 25) {
            const out = model.measure(state(at.glass, {size: 0, grams, warmth}));
            const {wide, high, layer} = model.heap(out.solid);
            near(Math.PI * wide * wide * (high / 3 + layer) * model.LOOSE, out.solid, 1e-6);
            // It lies in the glass, below the water's top.
            assert.ok(wide <= model.TUMBLER.wide && high + layer < model.GLASS / (Math.PI * model.TUMBLER.wide ** 2));
            const drawn = heap({grams, warmth});
            assert.equal(drawn !== null, out.solid > 0);
            assert.equal(one.scene.tags.solid.at[1] > 0, out.solid > 0, 'its name');
        }
    }
    // 8 g and 49 g: told apart at a glance.
    const [little, much] = [heap({grams: 80, warmth: 25}), heap({grams: 120, warmth: 0})];
    assert.ok(much.x > 1.4 * little.x && much.y > 1.7 * little.y, `${little.toArray()} and ${much.toArray()}`);
    one.scene.dispose();
});

test('the readouts: those of an ion and of the glass only while one looks at it, and no two of one name', () => {
    const groups = Object.fromEntries(about.outputs.map((o) => [o.id, o.group]));
    const wanted = {sodium: ['sodium'], chloride: ['chloride'], glass: ['glass']};
    for (let k = 0; k < 400; k++) {
        const turn = (k + 0.5) / 400;
        const [ids, stops] = [model.shows(AT_FIRST, turn), state(turn).stops];
        const seen = about.outputs.filter((o) => ids.includes(o.id));
        assert.equal(seen.length, ids.length);
        assert.deepEqual([...new Set(seen.map((o) => groups[o.id]).filter(Boolean))], wanted[stops] || ['crystal', 'water'], `${stops}`);
        const names = seen.map((o) => text(`output_salt_${o.id}`));
        assert.equal(new Set(names).size, names.length, names.join());
        // One without a heading stands before the first heading, not under it.
        const first = seen.findIndex((o) => o.group);
        assert.ok(seen.slice(first).every((o) => o.group));
    }
    // Also at each moment, as the room rounds it.
    Object.entries(at).forEach(([id, turn]) => {
        const seen = model.shows(AT_FIRST, Math.round(turn * 1e6) / 1e6 + 1e-9).map((one) => groups[one]).filter(Boolean);
        assert.deepEqual([...new Set(seen)], wanted[id] || ['crystal', 'water'], id);
    });
});

test('the texts say what is shown', () => {
    // From the first ion on, when most are still in the crystal, the card is there.
    const place = text('parttext_salt_place');
    assert.ok(place.startsWith('Ions that leave') && place.includes('When all have left, it is the same 32') && place.includes('part again'));
    assert.equal(text('part_salt_place'), "The crystal's place at the start");
    assert.equal(text('word_salt_salt'), 'Salt (g for 100 g of water)');
    const all = text('about_salt');
    ['held firmly', 'and where it goes, was not', 'nor how fast the ions spread', 'pass through each other', 'begins again with the crystal',
        '0.85 of its charge'].forEach((one) => assert.ok(all.includes(one), one));
    assert.ok(!all.includes('lightly'));
    ['sodium', 'chloride'].forEach((id) => assert.ok(text(`parttext_salt_${id}close`).includes('dashed lines show')));
    assert.ok(text('parttext_salt_sodiumclose').includes('234 to 238') && /219 .*316/.test(text('parttext_salt_chlorideclose')));
    assert.ok(text('value_salt_size_1').includes('water farther away stays thin'));
    assert.ok(text('parttext_salt_chloride').includes('In computer models'));
});
