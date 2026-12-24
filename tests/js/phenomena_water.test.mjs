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
 * States of water: the checks of the fact sheet 26.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_water.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check} from './support/phenomenon.mjs';
import * as model from '../../sim/phenomena/amd/src/water/model.js';

/** Near enough: what the sheet says, and its tolerance. */
const near = (is, wanted, by, what = '') => assert.ok(Math.abs(is - wanted) <= by, `${what} ${is}, not ${wanted} +- ${by}`);
const ALL = {stay: 0};
const N = 192;
const at = model.moments(ALL);
/** The round in steps, each a little off a piece's border. */
const round = (steps, v = ALL) => Array.from({length: steps}, (_, i) => model.state((i + 0.37) / steps, v));
const oxygen = (s, i) => Array.from(s.place.subarray(i * 3, i * 3 + 3));
const apart = (a, b) => Math.hypot(...a.map((x, k) => x - b[k]));
/** From one to the other, the piece going on beside itself: it is cut out of more. */
const across = (a, b) => a.map((x, k) => (k === 1 ? b[k] - x : b[k] - x - Math.round((b[k] - x) / model.BOX[k]) * model.BOX[k]));
const angle = (a, b) => Math.acos(a.reduce((sum, x, k) => sum + x * b[k], 0) / Math.hypot(...a) / Math.hypot(...b)) * 180 / Math.PI;
/** The mean places over a stop, so that the trembling is out. */
const resting = (id, steps = 60) => {
    const stop = model.STOPS.find((piece) => piece.rests === id);
    const list = Array.from({length: steps}, (_, k) => model.state((stop.at + (k + 0.5) / steps * stop.secs) / model.CYCLE, ALL));
    const mean = Array.from({length: N}, (_, i) => [0, 1, 2].map((k) =>
        list.reduce((sum, s) => sum + s.place[i * 3 + k], 0) / steps));
    return {list, mean};
};
const ice = resting('ice');
const inIce = ice.mean.map((a, i) => ice.mean.map((b, j) => ({j, way: across(a, b)}))
    .filter(({j, way}) => j !== i && Math.hypot(...way) < 3));

check('C1', 'always the same molecules, each with one oxygen and two hydrogens', async() => {
    round(300).concat([1, 2, 3, 4, 5].flatMap((stay) => round(20, {stay}))).forEach((s) => {
        assert.equal(s.place.length, N * 3);
        assert.ok(s.place.every(Number.isFinite) && s.turned.every(Number.isFinite));
        assert.equal(s.kind.length, N);
    });
    // Drawn: all that is not steam outside the frame.
    const one = await built('water');
    for (const id of Object.keys(at)) {
        one.at(at[id] + 1e-6, ALL);
        const s = model.state(at[id] + 1e-6, ALL);
        const drawn = ['ice', 'water', 'steam'].map((part) => one.scene.nodes[part].children[0].count);
        assert.equal(drawn[0] + drawn[1], s.kind.filter((kind) => kind !== 2).length, id);
        assert.equal(drawn[2], s.seen.filter((is, i) => is && s.kind[i] === 2).length, id);
    }
    one.scene.dispose();
});

check('C2', 'the shape of a molecule', () => round(40).forEach((s) => [0, 50, 191].forEach((i) => {
    const [a, b] = model.hydrogens(s, i).map((h) => h.map((x, k) => x - s.place[i * 3 + k]));
    near(Math.hypot(...a), 0.958, 0.001);
    near(Math.hypot(...b), 0.958, 0.001);
    near(angle(a, b), 104.48, 0.05);
})));

check('C3', 'ice: four neighbours at the corners of a tetrahedron', () => {
    const inner = inIce.map((list, i) => i).filter((i) => ice.mean[i][1] > 3 && ice.mean[i][1] < 17);
    assert.ok(inner.length > 80);
    inner.forEach((i) => assert.equal(inIce[i].length, 4, `molecule ${i}`));
    // They tremble; the mean of all is the sheet's.
    const long = inner.flatMap((i) => inIce[i].map(({way}) => Math.hypot(...way)));
    near(long.reduce((a, b) => a + b) / long.length, 2.765, 0.02, 'distance');
    long.forEach((x) => near(x, 2.765, 0.25, 'one distance'));
    const angles = inner.flatMap((i) => inIce[i].flatMap((a, m) => inIce[i].slice(m + 1).map((b) => angle(a.way, b.way))));
    near(angles.reduce((a, b) => a + b) / angles.length, 109.45, 0.3, 'angle');
});

check('C4', 'the ice rules: two hydrogens near, one on each link', () => {
    const s = ice.list[30];
    const on = new Map();
    for (let i = 0; i < N; i++) {
        const to = model.hydrogens(s, i).map((h) => {
            const way = h.map((x, k) => x - s.place[i * 3 + k]);
            return inIce[i].reduce((best, q) => (angle(way, q.way) < angle(way, best.way) ? q : best)).j;
        });
        if (inIce[i].length === 4) {
            assert.notEqual(to[0], to[1], `molecule ${i}`);
        }
        to.forEach((j) => {
            const link = [i, j].sort((a, b) => a - b).join();
            on.set(link, (on.get(link) || 0) + 1);
        });
    }
    // At the top and the bottom, where the ice is cut, a hydrogen may point out of it.
    [...on].filter(([link]) => link.split(',').every((i) => ice.mean[i][1] > 3 && ice.mean[i][1] < 17))
        .forEach(([link, n]) => assert.equal(n, 1, link));
});

check('C5', 'the cell of the crystal', () => {
    const cell = model.BOX[0] / 4 * model.BOX[1] / 3 * model.BOX[2] / 2 / 2;
    near(cell, 130.5, 0.05);
    near(4 * 18.0153 / 6.02214076e23 / cell * 1e24, 0.917, 0.001);
    near(N / (model.BOX[0] * model.BOX[1] * model.BOX[2]) * 1000, 30.6, 0.1);
});

check('C6', 'water takes less room than ice', () => {
    near(1 / model.measure(model.state(at.water + 1e-6, ALL)).room, 1.091, 0.001);
    // And in the film: the water's top lies lower.
    const top = ({mean}) => mean.reduce((sum, place) => sum + place[1], 0) / N;
    assert.ok(top(resting('water', 20)) < top(ice), `${top(resting('water', 20))} beside ${top(ice)}`);
});

check('C7', 'steam beside water', () => {
    const hot = model.room(model.STEPS[2]);
    const steam = model.room(model.STEPS[3]);
    near(steam / hot, 1602, 1);
    near(Math.cbrt(steam / hot), 11.7, 0.01);
    // As it is drawn: so many molecules in so large a cube.
    const s = model.state(at.steam + 1e-6, ALL);
    near(Math.cbrt(s.long ** 3 / N), 36.8, 0.1, 'spacing');
    const drawn = resting('steam', 40).list.map((q) => q.seen.filter(Boolean).length);
    const mean = drawn.reduce((a, b) => a + b) / 40;
    const box = model.VIEW.high.reduce((v, x, k) => v * (x - model.VIEW.low[k]), 1);
    near(mean, box * 0.02e-3, 2, 'in the frame');
});

check('C8', 'the liquid: neighbours within 3.3 angstroms, none too near', () => {
    ['water', 'half', 'boil'].forEach((id) => {
        const counts = [];
        const wider = [];
        const distances = new Array(60).fill(0);
        resting(id, 20).list.forEach((s) => {
            const wet = Array.from({length: N}, (_, i) => i).filter((i) => s.kind[i] !== 2);
            const heights = wet.map((i) => s.place[i * 3 + 1]).sort((a, b) => a - b);
            const top = heights[heights.length - 9];
            wet.forEach((i) => {
                const all = wet.filter((j) => j !== i).map((j) => Math.hypot(...across(oxygen(s, i), oxygen(s, j))));
                assert.ok(Math.min(...all) > 2.35, `${id}: ${Math.min(...all)}`);
                const y = s.place[i * 3 + 1];
                if (s.kind[i] === 1 && y > 3.5 && y < top - 3.5) {
                    counts.push(all.filter((x) => x < 3.3).length);
                    wider.push(all.filter((x) => x < 3.5).length);
                    all.filter((x) => x < 5).forEach((x) => {
                        distances[Math.floor(x / 0.1)] += 1 / x / x;
                    });
                }
            });
        });
        const [mean, more] = [counts, wider].map((all) => all.reduce((a, b) => a + b, 0) / all.length);
        // Half melted there is only a thin layer beside the ice, whose molecules have 4: a little nearer to that.
        assert.ok(mean > (id === 'half' ? 4.04 : 4.1) && mean < 4.5, `${id}: ${mean} of ${counts.length}`);
        // In ice there is none between 3.3 and 3.5; in water there is.
        assert.ok(more > mean + 0.25, `${id}: ${more} within 3.5`);
        near((distances.indexOf(Math.max(...distances)) + 0.5) / 10, 2.8, 0.11, 'most likely distance');
    });
});

check('C9', 'how fast the steam is', () => {
    near(model.SPEEDS.reduce((a, b) => a + b) / N, 662, 4);
    near(Math.sqrt(model.SPEEDS.reduce((a, b) => a + b * b, 0) / N), 719, 6);
    // What is drawn flies so fast: angstroms in a picosecond, slowed down as said.
    const [a, b] = [0.1, 0.2].map((secs) => model.state((model.STOPS[4].at + 5 + secs) / model.CYCLE, ALL));
    const speeds = Array.from({length: N}, (_, i) => apart(oxygen(a, i), oxygen(b, i)) / (0.1 * model.SLOW) * 100);
    near(speeds.reduce((x, y) => x + y) / N, 662, 15, 'drawn');
});

check('C10', 'heat and temperature', () => {
    near(model.STEPS[4], 3090.8, 0.05);
    const known = [[0, -20], [41.8, 0], [200, 0], [375.8, 0], [794.4, 100], [2000, 100], [3050.4, 100], [3090.8, 120]];
    known.forEach(([heat, degrees]) =>
        near(model.warmth(heat), degrees, 0.01, `at ${heat}`));
    round(2000).forEach((s) => {
        if (s.melted > 0 && s.melted < 1) {
            assert.equal(s.warmth, 0);
        }
        if (s.boiled > 0 && s.boiled < 1) {
            assert.equal(s.warmth, 100);
        }
    });
});

check('C11', 'boiling takes 6.75 times as long as melting', () => {
    const took = (what) => model.TIMELINE
        .filter((piece) => piece.heating && what(model.state((piece.at + piece.secs / 2) / model.CYCLE, ALL)))
        .reduce((sum, piece) => sum + piece.secs, 0);
    near(took((s) => s.boiled > 0 && s.boiled < 1) / took((s) => s.melted > 0 && s.melted < 1), 6.75, 0.01);
});

check('C12', 'one slowing at every stop, and it is the one that is said', () => {
    model.STOPS.forEach((stop) => {
        // 49 steps of the film, 0.12 ps each (the film's own clock, read in OpenMM), at half a picosecond a second.
        near(stop.secs * 0.5, 49 * 0.12, 1e-9);
        assert.equal(stop.pace, 0.5);
        assert.equal(model.measure(model.state((stop.at + 1) / model.CYCLE, ALL)).pace, 0);
        assert.ok(stop.rests === 'steam' || stop.pictures[1] - stop.pictures[0] === 49);
    });
    near(1 / (0.5e-12), 2e12, 1);
});

check('C13', 'nothing jumps, and the round never runs backwards', () => {
    const steps = Math.round(model.CYCLE * 100);
    let before = model.state(0, ALL);
    for (let k = 1; k < steps; k++) {
        const s = model.state(k / steps, ALL);
        const rests = !s.fast && !before.fast;
        assert.ok(s.heat >= before.heat);
        for (let i = 0; i < N; i++) {
            const step = apart(oxygen(s, i), oxygen(before, i));
            // A hundredth of a second: at rest hardly anything; while it heats a molecule flies off within half a second.
            assert.ok(step < (rests ? 0.2 : 12), `molecule ${i} by ${step} at ${s.time} s`);
            assert.ok(s.kind[i] >= before.kind[i], 'none freezes or condenses');
        }
        before = s;
    }
    // One stop alone runs there and back.
    [1, 2, 3, 4, 5].forEach((stay) => {
        assert.ok(Array.from({length: 101}, (_, k) => k / 100).every((turn) => !model.state(turn, {stay}).fast), 'always at rest');
        const [a, b] = [0.999999, 1.000001].map((turn) => model.state(turn, {stay}));
        assert.ok(Array.from({length: N}, (_, i) => apart(oxygen(a, i), oxygen(b, i))).every((x) => x < 0.01));
    });
});

check('C14', 'what counts as a hydrogen bond', () => {
    const s = model.state(at.water + 0.01, ALL);
    s.bonds.forEach(({from, to, h}) => {
        const way = oxygen(s, to).map((x, k) => x - s.place[from * 3 + k]);
        assert.ok(Math.hypot(...way) <= 3.5 && angle(h.map((x, k) => x - s.place[from * 3 + k]), way) <= 30.01);
    });
    assert.ok(s.bonds.length > 200);
    // In the water they change, in the ice they stay.
    const links = (q) => new Set(q.bonds.map(({from, to}) => `${from}-${to}`));
    const changed = (id) => {
        const {list} = resting(id, 10);
        const [a, b] = [links(list[0]), links(list[9])];
        return [...a].filter((x) => !b.has(x)).length / a.size;
    };
    assert.ok(changed('water') > 0.05 && changed('ice') < 0.05, `${changed('water')}, ${changed('ice')}`);
});

check('C15', 'the ring and the marked molecule', () => {
    assert.equal(new Set(model.RING).size, 6);
    model.RING.forEach((i, k) => near(apart(ice.mean[i], ice.mean[model.RING[(k + 1) % 6]]), 2.765, 0.25));
    // Puckered: by turns in front and behind.
    const deep = model.RING.map((i) => ice.mean[i][2]);
    const middle = deep.reduce((a, b) => a + b) / 6;
    deep.forEach((z, k) => assert.ok((z - middle) * (deep[(k + 1) % 6] - middle) < 0));
    assert.equal(model.NEXT[model.MARKED].length, 4);
    // It is seen at every stop, and ice, water and steam by turns.
    const kinds = model.STOPS.map((stop) => resting(stop.rests, 20).list.map((s) => {
        assert.ok(s.seen[model.MARKED], stop.rests);
        return s.kind[model.MARKED];
    })[0]);
    assert.deepEqual(kinds, [0, 0, 1, 1, 2]);
    round(400).forEach((s) => assert.ok(!s.crystal || model.RING.every((i) => s.kind[i] === 0)));
});

test('what is said holds with every choice', () => {
    const names = {ice: 0, half: 1, water: 2, boil: 3, steam: 4};
    [0, 1, 2, 3, 4, 5].forEach((stay) => Object.entries(model.moments({stay})).forEach(([id, turn]) => {
        // As the room rounds it.
        const s = model.state(Math.round(turn * 1e6) / 1e6 + 1e-9, {stay});
        const out = model.measure(s);
        if (id in names) {
            assert.equal(out.state, names[id], `${id} with ${stay}`);
            assert.equal(out.pace, 0);
            if (stay) {
                round(50, {stay}).forEach((q) => assert.equal(model.measure(q).state, names[id]));
            } else {
                assert.equal(model.measure(model.state(turn + model.lasts(ALL)[id], ALL)).state, names[id]);
            }
        } else {
            [0.1 / model.CYCLE, model.lasts(ALL)[id]].forEach((more) =>
                assert.equal(model.measure(model.state(turn + more, ALL)).warmth, id === 'meltstart' ? 0 : 100));
        }
    }));
    // The room it takes is said only where the density is known.
    round(500).forEach((s) =>
        assert.equal(model.shows(ALL, s.time / model.CYCLE).includes('room'), model.measure(s).room !== null));
    near(model.measure(model.state(at.steam + 1e-6, ALL)).cube, 5.31, 0.02);
    // The parts of the film that are ice and water agree with the heat.
    round(300).forEach((s) => near(s.kind.filter((kind) => kind === 2).length, s.boiled * N, 14, `steam at ${s.time}`));
});

test('another choice begins where one is', () => {
    const turn = (model.STOPS[2].at + 3) / model.CYCLE;
    near(model.state(model.rebase(turn, ALL, {stay: 3}), {stay: 3}).time, model.STOPS[2].at + 3, 1e-6);
    near(model.state(model.rebase(0.1, {stay: 3}, ALL), ALL).time, model.state(0.1, {stay: 3}).time, 1e-6);
    near(model.state(model.rebase(turn, ALL, {stay: 1}), {stay: 1}).time, 0, 1e-6);
});

check('C16', 'steam: while one looks closely no two molecules come through each other', () => {
    model.TIMELINE.filter((piece) => !piece.fast).forEach((piece) => {
        for (let k = 0; k <= 120; k++) {
            const s = model.state((piece.at + piece.secs * k / 120 * 0.9999) / model.CYCLE, ALL);
            const steam = Array.from({length: N}, (_, i) => i).filter((i) => s.kind[i] === 2);
            steam.forEach((i) => {
                for (let j = 0; j < N; j++) {
                    const [x, y, z] = [0, 1, 2].map((axis) => s.place[i * 3 + axis] - s.place[j * 3 + axis]);
                    if (j !== i && x * x + y * y + z * z < 9) {
                        assert.fail(`${i} and ${j}: ${Math.sqrt(x * x + y * y + z * z)} A at ${s.time} s`);
                    }
                }
            });
        }
    });
});

test('the heater: said to be on just while heat is added', () => {
    [0, 1, 2, 3, 4, 5].forEach((stay) => {
        const v = {stay};
        for (let k = 0; k < 400; k++) {
            const [a, b] = [0, 1e-4].map((more) => model.measure(model.state((k + 0.37) / 400 + more, v)));
            // (Not across the border of a stop.)
            if (stay || Math.abs(model.TIMELINE.reduce((best, piece) => Math.min(best, Math.abs(piece.at - (k + 0.37) / 400 * model.CYCLE)), 9)) > 0.02) {
                assert.equal(a.heater, b.heat > a.heat ? 0 : 1, `at ${(k + 0.37) / 400} with ${stay}`);
            }
        }
    });
});

test('ice: the four neighbours can be seen through the marked molecule\'s ball, and water has its name when there is some', async() => {
    const one = await built('water');
    one.at(at.ice, ALL);
    const [ball] = one.scene.nodes.marked.children;
    // The board's name stands above the board, not below what one sees of it from where one starts.
    assert.ok(one.scene.tags.curve.at[1] > 0.55, `${one.scene.tags.curve.at}`);
    assert.ok(ball.material.opacity <= 0.2, `${ball.material.opacity}`);
    // Four links and the six edges between the neighbours.
    assert.deepEqual(one.scene.nodes.four.children.filter((o) => o.visible).map((o) => o.count).sort(), [4, 6]);
    one.at(at.steam, ALL);
    assert.ok(ball.material.opacity > 0.3);
    one.at(Math.round(at.meltstart * 1e6) / 1e6, ALL);
    assert.ok(one.scene.tags.water.at[1] < 0, 'no water yet');
    one.at(at.half, ALL);
    assert.ok(one.scene.tags.water.at[1] > 0);
    one.scene.dispose();
});

test('the texts agree with each other and with what is shown', () => {
    const file = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
    const text = (key) => file.match(new RegExp(`\\['${key}'\\] = '(.*)';`))[1].replaceAll("\\'", "'");
    const [about, summary, curve, steam, water, outline] = ['about_water', 'summary_water', 'parttext_water_curve',
        'parttext_water_steam', 'parttext_water_water', 'parttext_water_outline'].map(text);
    // Boiling: bubbles inside, and why there are none here.
    [about, steam].forEach((one) => assert.ok(one.includes('in bubbles') && one.includes('leave only at the top')));
    assert.ok(steam.includes('steam, not air') && steam.includes('evaporation'));
    // Melting takes no more room, so its heat is not for pulling the molecules apart.
    assert.ok(curve.includes('its fixed pattern breaks up') && !curve.includes('pulling the molecules away'));
    // The heater rests.
    [about, summary, curve].forEach((one) => assert.doesNotMatch(one, /all the time|heater goes on/));
    [about, curve].forEach((one) => assert.ok(one.includes('heater rests at') && one.includes('1 atmosphere')));
    assert.ok(about.includes('was chosen for this exhibit') && about.includes('pass through each other'));
    assert.ok(water.includes('packed a little more tightly') && !water.includes('closer than in ice'));
    // Half melted the piece's top is still about where the ice's was; when all has melted it is lower.
    const top = (id) => {
        const heights = resting(id, 20).mean.map((place) => place[1]).sort((a, b) => b - a).slice(0, 16);
        return heights.reduce((a, b) => a + b) / 16;
    };
    assert.ok(Math.abs(top('half') - top('ice')) < 0.5 && top('water') < top('ice') - 1.2);
    assert.ok(outline.includes('not quite settled') && about.includes('once more for a moment at 120 °C'));
    const four = text('parttext_water_four');
    assert.ok(four.includes('thick ones go to the four neighbours') && four.includes('only along the thick ones'));
    assert.deepEqual([0, 1].map((k) => text(`value_water_heater_${k}`)), ['On', 'Off']);
    assert.ok(outline.startsWith('When all the ice has melted') && outline.includes("Half melted you can't see this yet"));
});
