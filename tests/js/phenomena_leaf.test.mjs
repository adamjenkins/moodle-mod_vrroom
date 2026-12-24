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
 * The leaf: the Checks of its fact sheet (dev-docs phenomena/facts/25-leaf.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_leaf.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {built, check, phenomenon, solid} from './support/phenomenon.mjs';
import {FIXES, LAG, LIGHT, LONG, SLOWLY, SPLITS, moving, pore, stoma, width} from '../../sim/phenomena/amd/src/leaf/model.js';
import {BLOCK, CELLS, DENSITY, HOLE, LAYERS, LEVELS, PALISADE, SMALL, SPONGY, STOMATA, edges, guard, slit} from
    '../../sim/phenomena/amd/src/leaf/shape.js';
import {BEAN, molecules} from '../../sim/phenomena/amd/src/leaf/scene.js';

const {data, model, start} = await phenomenon('leaf');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

const SETTINGS = Array.from({length: 16}, (_, i) => 5 + i / 2).flatMap((open) => [0, 1].map((tag) => ({open, tag})));

/** From where to where a part goes in a direction, in the part's own frame. */
const range = (node, axis) => {
    let [low, high] = [Infinity, -Infinity];
    node.traverse((o) => {
        const p = o.isMesh && !o.isInstancedMesh && o.geometry.attributes.position;
        for (let i = 0; p && i < p.count; i++) {
            low = Math.min(low, p.getComponent(i, axis));
            high = Math.max(high, p.getComponent(i, axis));
        }
    });
    return [low, high];
};

/** The atoms there are at a time: {C, H, O}, and the oxygen by where it comes from. */
const atoms = (t, kinds) => {
    const count = {C: 0, H: 0, O: 0, water: 0, dioxide: 0};
    molecules(t).filter((one) => one.size && (!kinds || kinds.includes(one.kind))).forEach((one) => one.atoms.forEach((a) => {
        count[a.is]++;
        if (a.is === 'O') {
            count[a.from]++;
        }
    }));
    return count;
};

check('C1', 'from the top: upper epidermis, palisade, spongy cells, lower epidermis, in the picture', async() => {
    const {nodes, dispose} = (await built('leaf')).scene;
    const list = ['upper', 'palisade', 'spongy', 'lower'].map((id) => range(nodes[id], 1));
    list.forEach(([low], i) => assert.ok(!i || list[i - 1][0] >= list[i][1] - 0.01, `${i} ${low}`));
    dispose();
});

check('C2', 'the xylem lies above the phloem', async() => {
    const {nodes, dispose} = (await built('leaf')).scene;
    assert.ok(range(nodes.xylem, 1)[0] > range(nodes.phloem, 1)[1] - 1);
    // Both within the spongy layer.
    assert.ok(range(nodes.phloem, 1)[0] > LAYERS.lower && range(nodes.xylem, 1)[1] < LAYERS.lower + LAYERS.spongy);
    dispose();
});

check('C3', 'pore and stoma have the measured lengths, closed and open', () => {
    [[2, 17, 45], [12.5, 22, 47]].forEach(([w, long, whole]) => assert.deepEqual([pore(w), stoma(w)], [long, whole]));
});

check('C4', 'a guard cell stays 15 micrometres wide, in the picture too', async() => {
    const one = await built('leaf');
    for (const t of [3, 20, 50, 106, 120, 159]) {
        one.at(t / LONG, start);
        const w = width(t, start.open);
        const [low, high] = guard(0, w);
        assert.ok(high - low >= 15 - 1e-9 && high - low <= 16.4);
        near(range(one.scene.nodes.guard, 1)[1], w / 2 + 15, 0.01);
        near(range(one.scene.nodes.guard, 0)[1] * 2, stoma(w), 0.01);
        near(low * 2, w, 1e-9);
    }
    assert.ok(BEAN.scale > 0);
    one.scene.dispose();
});

test('check 4a: the layers are 14, 107, 41 and 9 micrometres high, 171 together; two layers of palisade cells', () => {
    assert.deepEqual(Object.values(LAYERS), [14, 107, 41, 9]);
    assert.equal(LEVELS.top, 171);
    assert.equal(LEVELS.palisade.length, 2);
    near(2 * PALISADE.r, 47, 0.5);
});

check('C5', 'the pore is after one time constant where the sheet says', () => {
    near(moving(23.4, 2, 12.5), 8.64, 0.01);
    near(moving(7.9, 12.5, 2), 5.86, 0.01);
    near(width(LIGHT[0] + LAG + 23.4, 12.5), 8.64, 0.01);
});

check('C6', 'it closes faster than it opens', () => {
    assert.deepEqual([SLOWLY.opening, SLOWLY.closing], [23.4, 7.9]);
});

check('C7', 'all the oxygen set free comes from water, none from carbon dioxide', () => {
    for (let t = 0; t < LONG; t++) {
        const free = atoms(t, ['oxygen']);
        assert.equal(free.dioxide, 0);
        assert.equal(free.water, 2 * model.measure(model.state(t / LONG, start)).oxygen);
    }
});

check('C8', 'no atom is lost: 12 water and 6 carbon dioxide become 2 sugars, 6 oxygen and 6 water', () => {
    const whole = {C: 6, H: 24, O: 24, water: 12, dioxide: 12};
    assert.deepEqual(atoms(0), whole);
    assert.deepEqual(atoms(LONG - 1), whole);
    assert.deepEqual(['oxygen', 'sugar', 'made', 'water',
        'dioxide'].map((kind) => molecules(LONG - 1).filter((one) => one.size && one.kind
        === kind).length), [6, 2, 6, 0, 0]);
});

check('C9', 'two water molecules are split for each oxygen molecule', () => {
    for (let t = 0; t < LONG; t++) {
        const o = model.measure(model.state(t / LONG, start));
        assert.equal(o.split, 2 * o.oxygen);
        assert.equal(12 - molecules(t).filter((one) => one.size && one.kind === 'water').length, o.split);
    }
});

check('C10', 'three carbon dioxide take 9 ATP and 6 NADPH and give one sugar', () => {
    const o = model.measure(model.state((FIXES[2] + 3) / LONG, start));
    assert.deepEqual([o.fixed, o.atp, o.nadph, o.sugar], [3, 9, 6, 1]);
    // Never more NADPH used than the split water can have given: 2 for each oxygen.
    for (let t = 0; t < LONG; t++) {
        const now = model.measure(model.state(t / LONG, start));
        assert.ok(now.nadph <= 2 * now.oxygen);
    }
});

check('C11', 'between palisade cells 15 to 20 % is air, between spongy cells 30 to 35 %', async() => {
    const {nodes, dispose} = (await built('leaf')).scene;
    const each = (id, cells) => solid(nodes[id].children[0]).volume / cells;
    const room = (pitch, high) => pitch ** 2 * Math.sqrt(3) / 2 * high;
    const palisade = 1 - each('palisade', CELLS.palisade.flat().length) / room(PALISADE.pitch, PALISADE.high);
    const spongy = 1 - each('spongy', CELLS.spongy.flat().length) / room(SPONGY.pitch, SPONGY.room);
    assert.ok(palisade >= 0.15 && palisade <= 0.2, `palisade ${palisade}`);
    assert.ok(spongy >= 0.3 && spongy <= 0.35, `spongy ${spongy}`);
    dispose();
});

check('C12', 'a broad bean has 75 stomata below for 65 above', () => {
    assert.deepEqual(DENSITY, {lower: 75, upper: 65});
});

check('C13', 'the open pores would be 1.6 % of the lower side', () => {
    near(75 * Math.PI / 4 * pore(12.5) * 12.5 / 1e6, 0.016, 0.0005);
});

test('in the order: hydrogen ions, potassium, water, the pore; and nothing is made in the dark', () => {
    SETTINGS.forEach((v) => {
        const first = (is) => Array.from({length: 1600}, (_, i) => i / 10).find((t) => is(model.state(t / LONG, v)));
        const list = [(s) => s.flows.hydrogen < 0, (s) => s.flows.potassium > 0, (s) => s.flows.water > 0,
            (s) => s.w > 2.0001].map(first);
        assert.deepEqual(list, list.slice().sort((a, b) => a - b));
        assert.equal(new Set(list).size, 4);
        const back = [(s) => s.t > 100 && s.flows.potassium < 0, (s) => s.t > 100 && s.flows.water < 0].map(first);
        assert.ok(back[0] >= LIGHT[1] && back[1] > back[0]);
        const widths = Array.from({length: 161}, (_, t) => width(t, v.open));
        widths.forEach((w, t) => assert.ok(!t || Math.abs(w - widths[t - 1]) < 1.5 && w >= 2 && w <= v.open));
        near(widths[160], 2, 0.05);
    });
    [...SPLITS, ...FIXES].forEach((t) => assert.ok(t > LIGHT[0] && t < LIGHT[1]));
});

test('the two guard cells never overlap, and touch at both ends', () => {
    for (let w = 2; w <= 12.5; w += 0.5) {
        for (let x = -stoma(w) / 2; x <= stoma(w) / 2; x += 0.25) {
            const [low, high] = guard(x, w);
            assert.ok(low >= 0 && high >= low, `${x} ${w}`);
        }
        assert.equal(guard(pore(w) / 2 + 0.01, w)[0], 0);
    }
});

test('the block is as wide and deep as its cells need', async() => {
    const {nodes, dispose} = (await built('leaf')).scene;
    ['palisade', 'spongy', 'upper', 'lower', 'xylem', 'phloem'].forEach((id) => {
        [[0, BLOCK.wide], [2, BLOCK.deep]].forEach(([axis, most]) => {
            const [low, high] = range(nodes[id], axis);
            assert.ok(low > -1.5 && high < most + 1.5, `${id} ${axis} ${low} ${high}`);
        });
    });
    // No spongy cell in the vein.
    assert.ok(range(nodes.spongy, 0)[1] < range(nodes.xylem, 0)[0]);
    assert.ok(data.parts.length > 10);
    dispose();
});

test('before the light nothing crosses the guard cells; in the light it does', async() => {
    const one = await built('leaf');
    const sizes = (swarm, count) => Array.from({length: count}, (_, i) => Math.abs(swarm.instanceMatrix.array[16 * i]));
    one.at(3 / LONG, start);
    const {ions} = one.scene.nodes;
    // The first six of each are those on their way; the others of potassium are in the cells.
    ions.children.forEach((swarm) => assert.ok(sizes(swarm, 6).every((x) => x < 1e-6)));
    one.at(50 / LONG, start);
    ions.children.forEach((swarm) => assert.ok(sizes(swarm, 6).some((x) => x > 0.1)));
    one.scene.dispose();
});

// What the first reading of the finished pictures found (dev-docs phenomena/machines/leaf/READING.md, no. 1 to 5).

/** How far a swarm's body is from the leaf's inside, and how large it is; those of the bean's pore come first, 6 of each gas. */
const seen = (swarm, i) => ({size: swarm.instanceMatrix.array[16 * i], z: swarm.instanceMatrix.array[16 * i + 14]});

/** Which way the gases pass the bean's pore: above 0 out, below 0 in, of those that are seen now and a little later. */
const passing = (one, kind, t, v) => {
    const at = (x) => {
        one.at(x / LONG, v);
        return Array.from({length: 6}, (_, i) => seen(one.scene.nodes.gases.children[kind], i));
    };
    const [a, b] = [at(t), at(t + 0.05)];
    return a.map((x, i) => (x.size > 0.05 && b[i].size > 0.05 ? Math.sign(b[i].z - x.z) : 0)).filter(Boolean);
};

test('reading 1: in the dark a little oxygen goes in and a little carbon dioxide comes out', async() => {
    const one = await built('leaf');
    [5, 7.5, 12.5].forEach((open) => ['dark', 'close'].forEach((id) => {
        const v = {...start, open};
        const t = model.moments(v)[id] * LONG;
        assert.deepEqual([...new Set(passing(one, 1, t, v))], [-1], `oxygen at "${id}"`);
        assert.deepEqual([...new Set(passing(one, 0, t, v))], [1], `carbon dioxide at "${id}"`);
        // In the light more of both pass, the other way.
        const day = model.moments(v).open * LONG;
        [[1, 1], [0, -1]].forEach(([kind, way]) => {
            const [night, light] = [passing(one, kind, t, v), passing(one, kind, day, v)];
            assert.deepEqual([...new Set(light)], [way]);
            assert.ok(light.length > night.length);
        });
    }));
    one.scene.dispose();
});

test('reading 2: no oxygen comes out before the first is set free, and splitting water does not wait for the pore', async() => {
    const one = await built('leaf');
    for (let t = 0; t < SPLITS[0]; t += 0.25) {
        assert.ok(!passing(one, 1, t, start).includes(1), `oxygen comes out at minute ${t}, the first is set free at ${SPLITS[0]}`);
    }
    assert.ok(SPLITS[0] < LIGHT[0] + LAG, `split at ${SPLITS[0]}, the pore moves from ${LIGHT[0] + LAG} on`);
    one.scene.dispose();
});

test('reading 3: each pore of the block lies where skin cells meet, between two guard cells, with a room behind it', async() => {
    const {THREE, parent, scene: {nodes, dispose}, at} = await built('leaf');
    at(0.6, start);
    const ray = new THREE.Raycaster();
    const hits = (id, from, up, far) => {
        const [a, b] = [from, [from[0], from[1] + up * far, from[2]]].map((p) => nodes[id].localToWorld(new THREE.Vector3(...p)));
        ray.set(a, b.clone().sub(a).normalize());
        ray.far = a.distanceTo(b);
        return ray.intersectObject(nodes[id], true).length;
    };
    parent.updateMatrixWorld(true);
    [['lower', LAYERS.lower, 1], ['upper', LEVELS.top - LAYERS.upper, -1]].forEach(([side, inside, up]) => {
        // The skin's cells, each by its own points.
        const p = nodes[side].children[0].geometry.attributes.position;
        const index = nodes[side].children[0].geometry.index;
        const root = new Map();
        const find = (k) => {
            let r = k;
            while (root.get(r) !== r) {
                r = root.get(r);
            }
            return r;
        };
        const key = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((x) => x.toFixed(2)).join();
        for (let i = 0; i < index.count; i += 3) {
            const three = [0, 1, 2].map((k) => key(index.getX(i + k)));
            three.forEach((k) => root.has(k) || root.set(k, k));
            three.slice(1).forEach((k) => root.set(find(k), find(three[0])));
        }
        STOMATA[side].forEach(([x, z]) => {
            const round = new Set([...root.keys()].filter((k) => {
                const [a, , c] = k.split(',').map(Number);
                return Math.hypot(a - x, c - z) < 14;
            }).map(find));
            assert.ok(round.size >= 3, `${side} ${x} ${z}: ${round.size} skin cell round the pore`);
            [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]].forEach(([dx, dz]) => ['palisade', 'spongy'].forEach((id) => assert.equal(
                hits(id, [x + dx, inside, z + dz], up, 12), 0, `${side} ${x} ${z}: ${id} cell right behind the pore`)));
            const outside = side === 'lower' ? -2 : LEVELS.top + 2;
            assert.deepEqual([-1, 0, 1].map((k) => Number(hits('stomata', [x, outside, z + 6 * k], up, 12) > 0)), [1, 0, 1]);
        });
    });
    dispose();
});

test('reading 4: "the guard cells swell" and "the pore closes" show it at every setting', () => {
    SETTINGS.forEach((v) => {
        const w = (id) => model.state(Math.round(model.moments(v)[id] * 1e6) / 1e6, v).w;
        assert.ok(w('swell') > 2 + 0.25 * (v.open - 2), `opens to ${v.open}: ${w('swell')} at "swell"`);
        assert.ok(w('close') < 2 + 0.6 * (v.open - 2) && w('close') > 2.3, `opens to ${v.open}: ${w('close')} at "close"`);
    });
});

test('reading 5: in the sugar no carbon has more than four bonds: it is glyceraldehyde', async() => {
    const one = await built('leaf');
    one.at(159 / LONG, start);
    const swarm = one.scene.nodes.atoms.children[0];
    const place = (i) => Array.from(swarm.instanceMatrix.array.slice(16 * i + 12, 16 * i + 15));
    let n = 0;
    molecules(159).forEach((m) => {
        const atomsof = m.atoms.map((a) => ({is: a.is, at: place(n++), next: []}));
        if (m.kind !== 'sugar') {
            return;
        }
        const nearest = (a, kinds) => atomsof.filter((b) => b !== a && kinds.includes(b.is))
            .sort((x, y) => Math.hypot(...x.at.map((c, i) => c - a.at[i])) - Math.hypot(...y.at.map((c, i) => c - a.at[i])))[0];
        const join = (a, b) => [[a, b], [b, a]].forEach(([x, y]) => x.next.push(y.is));
        const carbon = atomsof.filter((a) => a.is === 'C');
        [0, 1].forEach((i) => join(carbon[i], carbon[i + 1]));
        atomsof.filter((a) => a.is === 'O').forEach((a) => join(a, nearest(a, ['C'])));
        atomsof.filter((a) => a.is === 'H').forEach((a) => join(a, nearest(a, ['C', 'O'])));
        assert.deepEqual(carbon.map((a) => a.next.slice().sort().join('')), ['CHO', 'CCHO', 'CHHO'],
            'what each carbon is joined to');
        // The first oxygen is joined twice to its carbon; the other two carry a hydrogen.
        assert.deepEqual(atomsof.filter((a) => a.is === 'O').map((a) => a.next.join('')).sort(), ['C', 'CH', 'CH']);
    });
    one.scene.dispose();
});

check('C17', 'carbon and oxygen atoms stay in sight at every moment: 6 and 24', () => {
    for (let t = 0; t < LONG; t += 0.25) {
        const {C, O, water, dioxide} = atoms(t);
        assert.deepEqual([C, O, water, dioxide], [6, 24, 12, 12], `minute ${t}`);
    }
});

const words = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
const word = (id) => words.match(new RegExp(`\\$string\\['${id}'\\] = '(.*)';`))[1];

/** What each title says, asked of the state and the readouts. */
const TITLES = {
    dark: ['Dark: the pore is nearly closed', (s, o) => !s.lit && s.w === 2 && o.pore === 0],
    split: ['Light on: water is split, the first oxygen is set free', (s, o) => s.lit && o.split === 2 && o.oxygen === 1
        && s.w === 2 && o.oxygenway === 1],
    light: ['In light hydrogen ions go out of the guard cells, potassium comes in', (s) => s.lit && s.flows.hydrogen < 0
        && s.flows.potassium > 0],
    fix: ['Carbon dioxide is fixed for the first time', (s, o) => o.fixed === 1 && o.dioxideway === 0],
    swell: ['Water follows: the guard cells swell and bow apart', (s, o) => s.flows.water > 0 && o.pore === 1 && s.w > 2.7],
    sugar: ['The first sugar leaves the cycle', (s, o) => o.sugar === 1 && o.fixed === 3 && o.atp === 9 && o.nadph === 6],
    open: ['Pore open: carbon dioxide in, oxygen and water vapour out', (s, o) => s.lit && o.pore === 3 && o.oxygenway === 1
        && o.dioxideway === 0],
    off: ['Light off: potassium leaves the guard cells', (s, o) => !s.lit && s.flows.potassium < 0 && s.flows.hydrogen === 0
        && o.pore === 3],
    close: ['The guard cells go slack: the pore closes', (s, o) => !s.lit && s.flows.water < 0 && o.pore === 2],
};

test('at every setting each title is true at its moment, rounded to a millionth, and as long as it stands', () => {
    assert.deepEqual(Object.keys(TITLES).sort(), data.moments.slice().sort());
    SETTINGS.forEach((v) => {
        const all = Object.entries(model.moments(v)).sort((a, b) => a[1] - b[1]);
        assert.deepEqual(all.map(([id]) => id), data.moments);
        all.forEach(([id, at], i) => {
            const [title, is] = TITLES[id];
            assert.equal(word(`moment_leaf_${id}`), title);
            const until = Math.min(at + 0.0201, i + 1 < all.length ? all[i + 1][1] : 1);
            for (let turn = Math.round(at * 1e6) / 1e6; turn < until; turn += 0.001) {
                [turn, turn + 7].forEach((x) => {
                    const s = model.state(x, v);
                    assert.ok(is(s, model.measure(s)), `${id} at ${s.t} ${JSON.stringify(v)}`);
                });
            }
        });
    });
});

test('at every setting and minute the cards and readouts are true', () => {
    // The sentences that say what is so at some time; whoever changes one looks here again.
    [['guard', 'they grow longer and hardly thicker'], ['guard', 'In light it opens. In the dark it closes'],
        ['ions', 'In light the guard cells pump hydrogen ions out. Potassium ions come in, and water follows. In the dark'],
        ['gases', 'In light, once photosynthesis runs, carbon dioxide goes in and oxygen comes out.'],
        ['gases', 'in the dark a little oxygen goes in and a little carbon dioxide comes out'],
        ['atoms', 'all the oxygen gas comes from the water, none from the carbon dioxide'],
        ['rubisco', 'one molecule at a time'], ['rubisco', 'The fixed carbon is drawn beside the cycle until a sugar leaves.']]
        .forEach(([id, text]) => assert.ok(word(`parttext_leaf_${id}`).includes(text), text));
    SETTINGS.forEach((v) => {
        let before = null;
        for (let i = 0; i < 10 * LONG; i++) {
            const s = model.state(i / 10 / LONG, v);
            const t = s.t;
            const o = model.measure(s);
            const say = `minute ${t} ${JSON.stringify(v)}`;
            assert.ok(o.width >= 2 && o.width <= v.open && o.length >= 17 && o.length <= 22, say);
            assert.equal(o.light, Number(t >= LIGHT[0] && t < LIGHT[1]), say);
            if (before) {
                const grows = o.width - before.width;
                // "Opens" and "Closes" only while it does, "Nearly closed" only when it is.
                assert.ok(o.pore !== 1 || before.pore !== 1 || grows > 0, say);
                assert.ok(o.pore !== 2 || before.pore !== 2 || grows < 0, say);
                assert.ok(grows <= 0 || before.light, `opens in the dark: ${say}`);
                assert.ok(o.fixed - before.fixed <= 1, say);
                // Longer, and never thicker.
                assert.ok(grows <= 0 || stoma(o.width) > stoma(before.width), say);
            }
            assert.ok(o.pore !== 0 || o.width < 2.3, say);
            assert.ok(o.pore !== 3 || o.width > 0.94 * v.open, say);
            // In the dark it only respires; oxygen comes out once some is set free, carbon dioxide goes in once some is fixed.
            assert.equal(o.oxygenway, Number(!!o.light && o.oxygen > 0), say);
            assert.equal(o.dioxideway, Number(!(o.light && o.fixed > 0)), say);
            // What is fixed waits by the cycle, or has left as sugar.
            assert.equal(molecules(t).filter((m) => m.kind === 'fixed' && m.size).length, o.fixed - 3 * o.sugar, say);
            assert.deepEqual([o.atp, o.nadph], [3 * o.fixed, 2 * o.fixed], say);
            assert.ok(o.fixed <= o.oxygen && 3 * o.sugar <= o.fixed, say);
            before = o;
        }
    });
});

test('the pores of the block open with the bean\'s, and stay within their holes', async() => {
    assert.ok(Math.abs(slit(12.5) / SMALL.pore - 12.5 / 22) < 1e-9 && Math.abs(slit(2) / SMALL.pore - 2 / 17) < 1e-9);
    for (let w = 2; w <= 12.5; w += 0.5) {
        for (let x = -10.4; x <= 10.4; x += 0.4) {
            const [low, high] = edges(x, slit(w), [SMALL.pore, SMALL.stoma], SMALL.cell);
            assert.ok(low >= 0 && high >= low - 1e-9 && high <= HOLE[1] * Math.sqrt(1 - (x / HOLE[0]) ** 2) + 0.05, `${x} ${w}`);
        }
    }
});

test('at every setting the gases at the pore go the way the readouts say', async() => {
    const one = await built('leaf');
    SETTINGS.filter((v) => v.tag === 0).forEach((v) => {
        for (let t = 0; t < LONG; t += 1.3) {
            const o = model.measure(model.state(t / LONG, v));
            [[1, o.oxygenway, SPLITS[0]], [0, o.dioxideway, FIXES[0]]].forEach(([kind, out, from]) => {
                // What was on its way when it changed is gone two minutes later.
                if ([from, LIGHT[1]].every((x) => t < x - 0.05 || t > x + 2)) {
                    passing(one, kind, t, v).forEach((way) => assert.equal(way, out ? 1 : -1, `gas ${kind} at ${t} ${v.open}`));
                }
            });
            assert.ok(passing(one, 2, t, v).every((way) => way === 1));
        }
    });
    ['dark', 'off', 'close'].forEach((id) => assert.equal(passing(one, 1, model.moments(start)[id] * LONG, start).join(),
        '-1', id));
    one.scene.dispose();
});

test('the guard cells are solid, their outside out, in the bean and in the block', async() => {
    const one = await built('leaf');
    [3, 24, 106].forEach((t) => {
        one.at(t / LONG, start);
        ['guard', 'stomata'].forEach((id) => {
            const {open, volume} = solid(one.scene.nodes[id].children[0]);
            assert.ok(open === 0 && volume > 0, `${id} ${open} ${volume}`);
        });
    });
    one.scene.dispose();
});

test('potassium inside the guard cells is drawn over their glass, so it keeps the colour it has outside', async() => {
    const {nodes, dispose} = (await built('leaf')).scene;
    const [cell, ion] = [nodes.guard.children[0], nodes.ions.children[1]];
    assert.ok(cell.material.transparent && !cell.material.depthWrite);
    assert.ok(ion.material.transparent && ion.material.opacity === 1 && ion.renderOrder > cell.renderOrder);
    dispose();
});

test('no crease: the edge of the pore runs smoothly into the join of the two cells', () => {
    [2, 5, 12.5].forEach((w) => {
        const end = pore(w) / 2;
        const slope = (x) => (guard(x + 0.01, w)[0] - guard(x - 0.01, w)[0]) / 0.02;
        assert.ok(Math.abs(slope(end - 0.02)) < 0.35, `${w}: ${slope(end - 0.02)}`);
    });
});
