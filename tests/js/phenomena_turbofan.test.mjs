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
 * The turbofan engine: the Checks of its fact sheet (dev-docs phenomena/facts/05-turbofan-engine.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_turbofan.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {PATHS, RATIO, SPEED, WHERE, place} from '../../sim/phenomena/amd/src/turbofan/model.js';
import {AT, BLADES, BURNS, FIXED, FLANGES, RIM, SIZE, WAY, line, rows} from '../../sim/phenomena/amd/src/turbofan/shape.js';
import {COUNT, grains, inside, passage} from '../../sim/phenomena/amd/src/turbofan/air.js';
import {CURVES, SHAFTS, height} from '../../sim/phenomena/amd/src/turbofan/scene.js';

const {data, model, start} = await phenomenon('turbofan');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const RATIOS = Array.from({length: 9}, (_, i) => 1.1 + i);
const SETTINGS = [0, 1].flatMap((path) => RATIOS.map((ratio) => ({path, ratio})));
const INNER = ['fan', 'booster', 'lowturbine', 'innershaft'];
const OUTER = ['compressor', 'highturbine', 'outershaft'];
/** All corners of a node's drawn pieces, in the engine's frame. */
const corners = (node) => {
    const list = [];
    node.traverse((o) => {
        if (o.isMesh && !o.isInstancedMesh && !o.userData.plain) {
            const p = o.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                list.push([p.getX(i), p.getY(i), p.getZ(i)]);
            }
        }
    });
    return list;
};

check('C1', 'one fan, three, nine, one and four rows of blades, in this order', () => {
    const order = ['fan', 'booster', 'compressor', 'highturbine', 'lowturbine'];
    assert.deepEqual(order.map((id) => BLADES[id].length), [1, 3, 9, 1, 4]);
    [...order.slice(0, 3), 'chamber', ...order.slice(3)].reduce((before, id) => {
        assert.ok(AT[id][0] >= before, id);
        return AT[id][1];
    }, 0);
    order.slice(1).forEach((id) => rows(id).forEach(({moves, fixed}, i, all) => {
        // A fixed row behind each moving one of a compressor, before each moving one of a turbine.
        assert.ok(id.endsWith('turbine') ? fixed[1] < moves[0] : moves[1] < fixed[0], `${id} ${i}`);
        assert.ok(!i || Math.min(moves[0], fixed[0]) > Math.max(all[i - 1].moves[1], all[i - 1].fixed[1]));
    }));
});

check('C2', 'the fan has 24 blades', async() => {
    const one = await built('turbofan');
    // Round the tip circle, the drawn blades stand apart.
    const tips = corners(one.scene.nodes.fan).filter(([x, y, z]) => Math.hypot(y, z) > SIZE.fan / 2 - 1 && x < 345)
        .map(([, y, z]) => Math.atan2(z, y) / Math.PI * 180);
    tips.sort((a, b) => a - b);
    assert.equal(tips.filter((a, i) => (i ? a - tips[i - 1] : a + 360 - tips.at(-1)) > 5).length, 24);
    assert.equal(BLADES.fan[0], 24);
    one.scene.dispose();
});

check('C3', 'the high-pressure compressor has the real numbers of blades', () => {
    assert.deepEqual(BLADES.compressor, [38, 53, 60, 68, 75, 82, 82, 80, 76]);
});

check('C4', '76 vanes stand in the bypass duct and never turn', async() => {
    assert.deepEqual([FIXED.vanes, FIXED.struts, FIXED.nozzle, FIXED.fuel, FIXED.igniters], [76, 12, 42, 20, 2]);
    const one = await built('turbofan');
    const still = Object.keys(one.scene.nodes).filter((id) => ![...INNER, ...OUTER, 'air', 'chart'].includes(id));
    [0.1, 0.35, 7.9].forEach((turn) => {
        one.at(turn, {});
        still.forEach((id) => assert.equal(one.scene.nodes[id].rotation.x, 0, id));
    });
    // Behind the cut stands half of them.
    const middles = corners(one.scene.nodes.vanes).map(([, y, z]) => Math.atan2(-z, y) / Math.PI * 180).filter((a) => a > 0);
    assert.equal(new Set(middles.map((a) => Math.floor(a / (360 / 76)))).size, 38);
    one.scene.dispose();
});

/** Parts that have the same angle at all times. */
const together = async(list) => {
    const one = await built('turbofan');
    const seen = new Set();
    for (let turn = 0; turn < 3; turn += 0.13) {
        one.at(turn, {});
        const angles = new Set(list.map((name) => one.scene.nodes[name].rotation.x));
        assert.equal(angles.size, 1);
        angles.forEach((a) => seen.add(a));
    }
    assert.ok(seen.size > 20);
    one.scene.dispose();
};

check('C5', 'fan, low-pressure compressor and low-pressure turbine turn as one', () => together(INNER));

check('C6', 'high-pressure compressor and turbine turn as one', () => together(OUTER));

check('C7', 'the outer shaft turns 2.794 times as fast', () => {
    const [a, b] = [0.2, 0.7].map((turn) => model.state(turn, start));
    near((b.core - a.core) / (b.fan - a.fan), 2.794, 0.001);
    const o = model.measure(a, start);
    assert.deepEqual([o.fanspeed, o.corespeed], [5175, 14460]);
    // As fast as the readout says, so many times slower.
    near((b.fan - a.fan) / 360 / 0.5 * model.rate(start) * 60 * 1400, SPEED.fan, 1e-6);
    near(model.real(start) * model.rate(start) * 1400, 1, 1e-9);
});

check('C8', 'both turn clockwise seen from behind', async() => {
    const one = await built('turbofan');
    const {Vector3} = one.THREE;
    [...INNER, ...OUTER].forEach((id) => {
        const top = (turn) => {
            one.at(turn, {});
            return one.scene.nodes[id].parent.localToWorld(new Vector3(0, 100, 0).applyEuler(one.scene.nodes[id].rotation));
        };
        const [a, b] = [top(0), top(0.002)];
        // Who stands behind (at the right, looking left) has the picture's depth on the right hand.
        assert.ok(b.z < a.z && b.y < a.y, id);
    });
    one.scene.dispose();
});

check('C9', 'core and bypass share make 100 %, 16.4 and 83.6 % in this engine; the grains agree', () => {
    SETTINGS.forEach((v) => {
        const s = model.state(0.3, v);
        const o = model.measure(s, v);
        near(o.core + o.bypass, 100, 1e-9);
        near(o.bypass / o.core, v.ratio, 1e-9);
        near(inside(s.share) / COUNT * 100, o.core, 0.15);
        assert.equal(o.engine, v.ratio === RATIO ? 0 : 1);
        // Counted as they pass the edge.
        const passed = {core: new Set(), bypass: new Set()};
        for (let turn = 0; turn < 1; turn += 0.002) {
            grains(model.state(turn, v)).filter((g) => g.at[0] > 660 && g.at[0] < 790).forEach((g) => passed[g.path].add(g.id));
        }
        assert.deepEqual([passed.core.size, passed.bypass.size], [inside(s.share), COUNT - inside(s.share)]);
    });
    const o = model.measure(model.state(0, start), start);
    near(o.core, 16.4, 0.05);
    near(o.bypass, 83.6, 0.05);
});

check('C10', 'the pressure is highest at the end of the high-pressure compressor', () => {
    const [[most]] = CURVES.pressure.slice().sort((a, b) => b[1] - a[1]);
    assert.equal(most, AT.compressor[1]);
    // A little before it, so that one can read the title while it runs; the curve is at its top there.
    const at = place('core', model.moments(start).compressed);
    assert.ok(at < most);
    near(at, most, 25);
    near(height('pressure', at), height('pressure', most), 0.011);
});

check('C11', 'the temperature is highest at the end of the combustion chamber', () => {
    const [[most]] = CURVES.temperature.slice().sort((a, b) => b[1] - a[1]);
    near(most, AT.chamber[1], 7);
    near(place('core', model.moments(start).hottest), most, 15);
});

check('C12', 'the fan is 1549 mm across, and 2507.5 mm lie between the two flanges, in the picture too', async() => {
    const one = await built('turbofan');
    const {nodes} = one.scene;
    near(2 * Math.max(...corners(nodes.fan).map(([, y, z]) => Math.hypot(y, z))), 1549, 2);
    const front = Math.min(...corners(nodes.fancase).map(([x]) => x));
    const rear = Math.max(...corners(nodes.corecase).map(([x]) => x));
    near(rear - front, 2507.5, 0.5);
    // The spinner stands before it, the nozzle behind it; the frame behind the turbine is within it.
    assert.ok(Math.min(...corners(nodes.fan).map(([x]) => x)) < front - 50);
    assert.ok(Math.max(...corners(nodes.corenozzle).map(([x]) => x)) > rear + 200);
    assert.ok(Math.max(...corners(nodes.lowturbine).map(([x]) => x)) < rear - 50);
    // The engine's height is the front flange's diameter.
    near(2 * Math.max(...corners(nodes.fancase).map(([, y]) => y)), 1829, 1);
    assert.deepEqual([FLANGES[1] - FLANGES[0], RIM * 2], [2507.5, 1829]);
    one.scene.dispose();
});

test('even at the top speed no row moves more than half a gap between two pictures, and one blade a row is marked', async() => {
    const top = data.fastest || 4;
    const turn = model.rate(start) * top / 60;
    const [a, b] = [model.state(0, start), model.state(turn, start)];
    [...INNER, ...OUTER].filter((id) => BLADES[id]).forEach((id) => BLADES[id].forEach((count, i) => {
        const gaps = (OUTER.includes(id) ? b.core - a.core : b.fan - a.fan) / 360 * count;
        assert.ok(gaps <= 0.5, `${id} ${i} moves ${gaps} gaps`);
    }));
    const one = await built('turbofan');
    Object.entries(BLADES).forEach(([id, list]) => {
        const marks = one.scene.nodes[id].children.filter((o) => o.isMesh)[1];
        assert.equal(marks.geometry.attributes.position.count / (id === 'fan' ? 124 : 40), list.length, id);
        assert.ok(marks.material !== one.scene.nodes[id].children[0].material, id);
    });
    one.scene.dispose();
});

test('the passage gets wider through both turbines, and narrower through the compressor', () => {
    const area = (x) => line('outer', x) ** 2 - line('inner', x) ** 2;
    const along = ([from, to]) => Array.from({length: 11}, (_, i) => area(from + (to - from) * i / 10));
    [['highturbine', 1], ['lowturbine', 1], ['compressor', -1]].forEach(([id, way]) => along(AT[id]).forEach((now, i, all) =>
        assert.ok(!i || (now - all[i - 1]) * way > 0, `${id}: ${all[i - 1]} to ${now}`)));
    assert.ok(area(AT.lowturbine[0]) >= area(AT.highturbine[1]));
});

test('the temperature climbs in the chamber only from where the fuel burns', () => {
    near(height('temperature', BURNS[0]), height('temperature', AT.compressor[1]), 0.02);
    assert.ok(height('temperature', BURNS[1]) - height('temperature', BURNS[0]) > 0.3);
});

test('the speeds are those of the real engine only', () => {
    SETTINGS.forEach((v) => {
        const o = model.measure(model.state(0.2, v), v);
        assert.deepEqual([o.fanspeed, o.corespeed], v.ratio === 5.1 ? [5175, 14460] : [null, null]);
    });
});

test('what turns touches nothing that stands still, and the inner shaft runs through the outer one', async() => {
    const one = await built('turbofan');
    const {nodes} = one.scene;
    assert.ok(SHAFTS.inner < SHAFTS.hollow[0]);
    const reach = (id) => corners(nodes[id]).map(([x, y, z]) => [x, Math.hypot(y, z)]);
    reach('fan').filter(([, r]) => r > 700).forEach(([x, r]) => assert.ok(r < line('duct', x) - 4));
    ['booster', 'compressor', 'highturbine', 'lowturbine'].forEach((id) => reach(id)
        .forEach(([x, r]) => assert.ok(r < line('outer', Math.max(AT.split, x)) - 0.5, `${id} at ${x}: ${r}`)));
    OUTER.forEach((id) => reach(id).forEach(([x, r]) => assert.ok(r > SHAFTS.inner + 5, `${id} at ${x}: ${r}`)));
    // Moving and fixed blades each have their own stretch.
    const used = ['booster', 'compressor', 'highturbine', 'lowturbine'].flatMap((id) => rows(id).flatMap(({moves,
        fixed}) => [moves, fixed]))
        .sort(([a], [b]) => a - b);
    used.slice(1).forEach(([from], i) => assert.ok(from > used[i][1]));
    one.scene.dispose();
});

test('the blades lean so that a compressor pushes the air backward and the gas pushes a turbine round', async() => {
    const one = await built('turbofan');
    // Each blade is a bent box of 40 corners, joined one after the other. How far its front edge is ahead as the engine turns
    // (over the top into the depth), and how far its middle is ahead of its two edges.
    const look = (list) => {
        const middle = [0, 1, 2].map((k) => list.reduce((sum, p) => sum + p[k], 0) / list.length);
        const r = Math.hypot(middle[1], middle[2]);
        const ahead = ([, y, z]) => ((y - middle[1]) * middle[2] - (z - middle[2]) * middle[1]) / r;
        const mean = (part) => part.reduce((sum, p) => sum + ahead(p), 0) / part.length;
        const order = list.slice().sort((a, b) => a[0] - b[0]);
        const [front, rear] = [mean(order.slice(0, 8)), mean(order.slice(-8))];
        return {lean: front - rear, bend: mean(order.slice(8, -8)) - (front + rear) / 2};
    };
    const blades = (list) => Array.from({length: list.length / 40}, (_, i) => look(list.slice(40 * i, 40 * i + 40)));
    // The hollow side of a compressor's blade is in front: its middle stays behind its edges. A turbine's the other way.
    [['booster', -1], ['compressor', -1], ['highturbine', 1], ['lowturbine', 1]].forEach(([id, side]) => {
        const [all, marks] = one.scene.nodes[id].children.map(corners);
        const count = BLADES[id].reduce((a, b) => a + b) - BLADES[id].length;
        const list = [...blades(all.slice(-40 * count)), ...blades(marks)];
        assert.equal(list.length, count + BLADES[id].length);
        assert.ok(list.every(({lean, bend}) => lean > 4 && bend * side > 0), `${id} ${JSON.stringify(list[0])}`);
    });
    const still = blades(corners(one.scene.nodes.stators));
    assert.ok(still.every(({lean}) => lean < -2));
    one.scene.dispose();
});

test('air stays in its passage, moves without a jump and is hot only behind the fuel nozzles', () => {
    SETTINGS.filter(({ratio}) => [1.1, 5.1, 9.1].includes(ratio)).forEach((v) => {
        const last = new Map();
        for (let n = 0; n <= 1200; n++) {
            const s = model.state(n / 1000, v);
            const seen = new Set();
            grains(s).forEach((g) => {
                const [x, y, z] = g.at;
                const [from, to] = passage(g.path, x, s.share);
                const what = `${g.path} ${g.id} at ${n}: ${g.at}`;
                assert.ok(Math.hypot(y, z) > from && Math.hypot(y, z) < to && z <= 0, what);
                if (g.path === 'core' && g.kind !== 'marked') {
                    assert.equal(g.kind, x < BURNS[0] ? 'air' : (x < BURNS[1] ? 'burning' : 'gas'), what);
                } else {
                    assert.ok(['bypass', 'marked'].includes(g.kind), what);
                }
                const was = last.get(g.id);
                if (was && was.n === n - 1 && was.at[0] <= x) {
                    assert.ok(Math.hypot(...g.at.map((c, i) => c - was.at[i])) < 14, `${what}, before ${was.at}`);
                }
                last.set(g.id, {n, at: g.at});
                seen.add(g.id);
            });
            assert.equal(grains(s).filter((g) => g.kind === 'marked').length, s.x === null ? 0 : 1);
        }
    });
    assert.ok(BURNS[0] > AT.chamber[0] && BURNS[1] < AT.chamber[1]);
    // The core jet is faster than the ring.
    const fast = (path) => (place(path, 0.8) - place(path, 0.79));
    assert.ok(fast('core') > 0 && place('core', 0.995) - place('core', 0.985) > 1.2 * fast('bypass'));
});

test('what the readouts say of the marked air is what the curves and the parts show, at every place', () => {
    const names = Object.fromEntries(Object.entries(WHERE).map(([id, i]) => [i, id]));
    SETTINGS.forEach((v) => {
        for (let turn = 0.0005; turn < 1; turn += 0.001) {
            const s = model.state(turn, v);
            const o = model.measure(s, v);
            const where = names[o.where];
            if (Array.isArray(AT[where]) && s.x !== null) {
                assert.ok(s.x >= AT[where][0] - 25 && s.x < AT[where][1] + 65, `${where} at ${s.x}`);
            }
            if (v.path === 1) {
                assert.ok(['before', 'fan', 'split', 'duct', 'vanes', 'behind'].includes(where));
            }
            ['pressure', 'temperature'].forEach((id) => {
                if (o[id] === null || Math.abs(s.x - BURNS[0]) < 2 || !Array.isArray(AT[where]) || s.x < AT[where][0] + 2 || s.x > AT[where][1] - 2) {
                    return;
                }
                const slope = height(id, s.x + 1) - height(id, s.x - 1);
                const wanted = id === 'pressure' ? [1, 1, -1, -1][o[id]] : [1, 1, 1, -1, 0][o[id]];
                assert.ok(wanted ? slope * wanted > 0 : Math.abs(slope) < 1e-9, `${id} in ${where} at ${s.x}: ${slope}`);
            });
        }
    });
    // Almost the same in the chamber; there the temperature rises most.
    assert.ok(height('pressure', 1664) - height('pressure', 1940) < 0.06);
});

test('at each named moment the marked air is where its title says', () => {
    const wanted = {inlet: 'before', fan: 'fan', split: 'split', booster: 'booster', compressed: 'compressor', hottest: 'chamber',
        highturbine: 'highturbine', lowturbine: 'lowturbine', jet: 'nozzle', vanes: 'vanes', ring: 'duct'};
    const all = new Set();
    [0, 1].forEach((path) => {
        const v = {path, ratio: 5.1};
        Object.entries(model.moments(v)).forEach(([id, at]) => {
            all.add(id);
            const s = model.state(Math.round(at * 1e6) / 1e6, v);
            assert.equal(s.where, wanted[id], id);
            assert.equal(s.path, PATHS[path]);
        });
    });
    assert.deepEqual([...all].sort(), data.moments.slice().sort());
    assert.ok(WAY[0] < 0 && WAY[1] > SIZE.whole);
});

test('the marked air is never hidden: at each named moment it is there, and nothing is drawn over it', async() => {
    const one = await built('turbofan');
    const marks = one.scene.nodes.air.children.filter((o) => !o.isInstancedMesh);
    assert.equal(marks.length, 2);
    marks.forEach((o) => assert.ok(!o.material.depthTest && o.renderOrder > 3));
    [0, 1].forEach((path) => Object.entries(model.moments({path, ratio: 5.1})).forEach(([id, at]) => {
        one.at(at, {path, ratio: 5.1});
        assert.ok(marks[0].visible, id);
    }));
    // Nothing else shares that paint.
    const others = [];
    one.scene.nodes.chart.traverse((o) => o.isMesh && others.push(o.material));
    assert.ok(!others.includes(marks[0].material));
    one.scene.dispose();
});

test('while it runs at 1x no title of a moment goes before a tenth of a second is over', () => {
    SETTINGS.forEach((v) => {
        const lasts = model.lasts(v);
        Object.keys(model.moments(v)).forEach((id) => assert.ok(lasts[id] / model.rate(v) > 0.1,
            `${id} ${lasts[id] / model.rate(v)}`));
    });
});

test('the lines of the names stand still while the parts turn under them', async() => {
    const one = await built('turbofan');
    const ends = (turn) => {
        one.at(turn);
        return Object.entries(one.scene.tags).map(([id, {to}]) => [id,
            one.scene.nodes[id].localToWorld(new one.THREE.Vector3(...to))]);
    };
    const first = ends(0);
    [0.013, 0.2, 0.37, 0.71].forEach((turn) => ends(turn).forEach(([id, end], i) => assert.ok(end.distanceTo(first[i][1]) < 1e-6,
        `${id} at ${turn}: ${end.distanceTo(first[i][1])} m away`)));
    one.scene.dispose();
});
