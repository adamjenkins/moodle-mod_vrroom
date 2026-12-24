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
 * The nephron: the Checks of its fact sheet (dev-docs phenomena/facts/21-nephron.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_nephron.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {BLOOD, PARTS, WATER, ascending, collecting, cortical, descending, drops, filtered, fluid, net, place, surroundings, urine} from '../../sim/phenomena/amd/src/nephron/model.js';

const {model, start} = await phenomenon('nephron');

/** The state at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.state(model.moments(v)[id], v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

const DEPTHS = Array.from({length: 101}, (_, i) => i / 100);
const ADH = [0, 0.25, 0.5, 0.75, 1];

/** Places all along the fluid's way. */
const WAY = Array.from({length: 1001}, (_, i) => place(PARTS, i / 1000));

const order = (list) => list.map((one) => one.id).filter((id, i, all) => !i || id !== all[i - 1]);

check('C1', 'the fluid goes through the parts in their order', () => {
    const parts = ['capsule', 'pct', 'descending', 'ascending', 'dct', 'connecting', 'duct'];
    assert.deepEqual(order(WAY), parts);
    assert.deepEqual(order(Array.from({length: 800}, (_, i) => model.state(i / 1000, start).here)), parts);
});

check('C2', '300 at the border, 1,200 at the tip, 100 at the macula densa', () => {
    assert.deepEqual([surroundings(0), surroundings(1), descending(1), ascending(1)], [300, 1200, 1200, 1200]);
    ADH.forEach((adh) => near(at('macula', {adh}).fluid.osmolarity, 100, 1e-6));
});

check('C3', 'the fluid going up is always weaker than its surroundings', () => {
    ADH.forEach((adh) => DEPTHS.slice(0, -1).forEach((d) => assert.ok(ascending(d, adh) < surroundings(d, adh))));
    assert.deepEqual([surroundings(0.5), descending(0.5), ascending(0.5)], [750, 750, 700]);
});

check('C4', 'down in the descending limb, up in the ascending, down in the collecting duct', () => {
    WAY.slice(1).forEach((one, i) => {
        const wanted = {descending: 1, ascending: -1, duct: 1}[one.id];
        if (wanted && WAY[i].id === one.id) {
            assert.equal(Math.sign(one.depth - WAY[i].depth), wanted, one.id);
        }
    });
});

check('C5', 'no water leaves the ascending limb or the DCT, whatever the ADH', () => {
    ADH.forEach((adh) => {
        const all = WAY.filter((one) => ['ascending', 'dct'].includes(one.id)).map((one) => fluid(one, adh));
        assert.ok(all.length > 200);
        all.forEach((one) => {
            assert.equal(one.water, 0);
            assert.equal(one.left, 18);
        });
    });
});

check('C6', 'salt leaves the thick ascending limb', () => {
    const thick = WAY.filter((one) => one.id === 'ascending').map((one) => fluid(one, 1)).filter((one) => one.pumped);
    assert.ok(thick.length > 30 && thick.every((one) => one.salt > 0));
    assert.ok(WAY.filter((one) => one.id === 'descending').every((one) => fluid(one, 1).salt === 0));
});

check('C7', 'the urine has 60 without ADH and 1,200 with it, and the more the more', () => {
    const all = ADH.map((adh) => model.state(0, {adh}).urine.osmolarity);
    assert.deepEqual([all[0], all[4]], [60, 1200]);
    assert.ok(all.every((x, i) => !i || x >= all[i - 1]));
});

check('C8', 'no jump where the duct enters the medulla; the water adds up, most of it in the PCT', () => {
    ADH.forEach((adh) => {
        assert.equal(cortical(0, adh), 60);
        near(cortical(1, adh), collecting(0, adh), 1e-9);
    });
    assert.deepEqual([cortical(1, 1), cortical(1, 0)], [300, 60]);
    assert.equal(WATER.pct, 67);
    assert.equal(Math.max(...Object.values(WATER)), 67);
});

check('C9', '10 mmHg push the fluid through the filter, 180 L in a day', () => {
    assert.equal(net(), 10);
    assert.equal(filtered(), 180);
});

check('C10', '0.90 L of urine in a day at 1,200 mOsm/L, 18.0 L at 60', () => {
    near(urine(1200), 0.9, 0.005);
    near(urine(60), 18, 0.05);
});

check('C11', 'the blood goes through the glomerulus between two arterioles, then down and up beside the loop', () => {
    const list = Array.from({length: 180}, (_, i) => model.state(0.8201 + i / 1000, start).blood);
    assert.deepEqual(order(list), ['afferent', 'glomerulus', 'efferent', 'vasadown', 'vasaup', 'vein']);
    assert.deepEqual(order(list), BLOOD.map((one) => one.id));
    const way = (id) => list.filter((one) => one.id === id).map((one) => one.depth);
    assert.ok(way('vasadown')[0] < way('vasadown').at(-1) && way('vasaup')[0] > way('vasaup').at(-1));
});

check('C12', 'capsule, PCT and DCT lie in the cortex, the bottom of the loop in the medulla', () => {
    WAY.filter((one) => ['capsule', 'pct', 'dct', 'connecting'].includes(one.id)).forEach((one) => assert.ok(one.depth <= 0, one.id));
    assert.equal(Math.max(...WAY.filter((one) => one.id === 'descending').map((one) => one.depth)) > 0.99, true);
});

test('the fluid never jumps in concentration on its way', () => {
    ADH.forEach((adh) => WAY.slice(1).forEach((one, i) => {
        const step = Math.abs(fluid(one, adh).osmolarity - fluid(WAY[i], adh).osmolarity);
        assert.ok(step < 15, `${WAY[i].id} to ${one.id}: ${step} at ADH ${adh}`);
    }));
});

test('each named moment shows what its name says', () => {
    const read = (id, values) => model.measure(at(id, values));
    assert.deepEqual(['filtration', 'pct', 'down', 'up', 'connecting', 'duct', 'urine'].map((id) => read(id).part), [0, 1, 2, 3, 5, 6, 6]);
    assert.deepEqual([read('down').water, read('down').salt], [1, 0]);
    assert.deepEqual([read('up').water, read('up').salt], [0, 1]);
    near(read('hairpin').osmolarity, 1200, 1);
    near(read('macula').osmolarity, 100, 1);
    near(read('urine').osmolarity, 1200, 1e-9);
    near(read('urine', {adh: 0}).osmolarity, 60, 1e-9);
    assert.equal(read('vasa').blood, 4);
});

test('at every moment, with every ADH, the readouts that show belong to what is followed, and fit each other', () => {
    for (let adh = 0; adh <= 1; adh += 0.25) {
        const v = {adh};
        for (let turn = 0; turn < 1; turn += 0.0025) {
            const [s, shown] = [model.state(turn, v), model.shows(v, turn)];
            const out = model.measure(s);
            assert.equal(shown.includes('blood'), Boolean(s.blood));
            assert.equal(shown.includes('part'), !s.blood);
            assert.equal(shown.includes('left'), !s.blood);
            assert.equal(shown.includes('blood') && out.blood === 0, false, 'blood is shown and not followed');
            if (!s.blood) {
                // Water leaves only towards what is as concentrated or more, and nowhere without a way through the wall.
                assert.ok(!out.water || out.osmolarity <= out.around + 1e-9, `${s.here.id} ${out.osmolarity} ${out.around}`);
                assert.ok(out.osmolarity <= 1200 && out.osmolarity >= 60 - 1e-9);
                assert.equal(Boolean(out.water), ['pct', 'descending'].includes(s.here.id)
                    || (adh > 0 && ['connecting', 'duct'].includes(s.here.id)) || (s.here.id === 'duct' && s.here.depth >= 0.6), s.here.id);
            }
        }
        // The urine is what comes out at the end of the duct.
        const end = model.measure(at('urine', v));
        near(end.osmolarity, end.urine, 1e-9);
        near(end.volume * end.urine, 1078, 1e-6);
    }
});

test('drops, "left" and the litres of urine are one budget at every ADH', () => {
    const read = (id, v) => model.measure(at(id, v));
    ADH.forEach((adh, i) => {
        const [left, litres, away] = [read('urine', {adh}).left, read('urine', {adh}).volume, drops(adh)];
        near(left, 100 * litres / 180, 0.02, `left at ADH ${adh}`);
        assert.equal(away.length, [90, 97, 98, 99, 99][i], `drops at ADH ${adh}`);
        assert.ok(100 - away.length - left >= 0 && 100 - away.length - left < 1, `${away.length} drops, ${left} left`);
        // On the whole way: as many drops behind one as the readout says that have gone, and it never rises.
        const order = PARTS.map((one) => one.id);
        WAY.slice(1).forEach((one, n) => {
            const gone = 100 - fluid(one, adh).left;
            const behind = away.filter((drop) => order.indexOf(drop.id) < one.index || (drop.id === one.id && drop.k <= one.k)).length;
            // A percent that isn't whole at the end has no drop of its own.
            assert.ok(gone - behind > -0.5 - 1e-6 && gone - behind < 1, `${one.id} ${one.k}: ${gone} gone, ${behind} drops at ADH ${adh}`);
            assert.ok(fluid(one, adh).left <= fluid(WAY[n], adh).left + 1e-9);
        });
    });
});

test('where the drops leave: none in the ascending limb or the DCT, most of the last ones in the cortex, without ADH only deep', () => {
    const count = (adh, id) => drops(adh).filter((one) => one.id === id).length;
    const all = ['pct', 'descending', 'ascending', 'dct', 'connecting', 'duct'];
    assert.deepEqual(all.map((id) => count(1, id)), [67, 15, 0, 0, 8, 9]);
    assert.deepEqual(all.map((id) => count(0, id)), [67, 15, 0, 0, 0, 8]);
    const {from, to} = PARTS[6];
    const depth = (one) => from + (to - from) * one.k;
    const late = drops(1).filter((one) => ['connecting', 'duct'].includes(one.id));
    assert.ok(late.filter((one) => one.id === 'connecting' || depth(one) < 0).length > late.length / 2);
    assert.ok(drops(0).filter((one) => one.id === 'duct').every((one) => depth(one) > 0.6));
});

test('salt is taken back in the connecting tubule and the collecting duct too, at every ADH', () => {
    ADH.forEach((adh) => ['connecting', 'duct'].forEach((id) => assert.equal(model.measure(at(id, {adh})).salt, 1, `${id} at ${adh}`)));
});

test('where salt leaves and water cannot, the fluid becomes more dilute: all the way up and through the DCT', () => {
    ADH.forEach((adh) => {
        const way = WAY.filter((one) => ['ascending', 'dct'].includes(one.id)).map((one) => fluid(one, adh).osmolarity);
        way.slice(1).forEach((x, i) => assert.ok(x < way[i], `${way[i]} to ${x} at ADH ${adh}`));
        near(way.at(-1), 60, 1);
    });
});

test('without ADH the medulla is less concentrated: about 780 at the tip', () => {
    const around = ADH.map((adh) => model.measure(at('hairpin', {adh})).around);
    near(around[0], 780, 1);
    near(around[4], 1200, 1);
    around.slice(1).forEach((x, i) => assert.ok(x > around[i]));
    near(780 / 1200, 1.73 / 2.65, 0.005);
});

test('the glomerulus lies just above the medulla, both arterioles touch the macula densa, no arrow head is in the capsule', async() => {
    const one = await built('nephron');
    const {ways, nodes} = one.scene;
    const middle = ways.ascending(1).y;
    assert.ok(middle > 1.12 && middle < 1.12 + 0.2, `${middle}`);
    const box = new one.THREE.Box3().setFromObject(nodes.macula);
    ['afferent', 'efferent'].forEach((id) => {
        const gap = Math.min(...Array.from({length: 101}, (_, i) => box.distanceToPoint(ways[id](i / 100))));
        assert.ok(gap < 0.011, `${id}: ${gap}`);
    });
    const beads = nodes.fluid.children.find((o) => o.isInstancedMesh);
    const [matrix, where] = [new one.THREE.Matrix4(), new one.THREE.Vector3()];
    one.at(0.3, {adh: 1});
    for (let i = 0; i < beads.count; i++) {
        beads.getMatrixAt(i, matrix);
        where.setFromMatrixPosition(matrix);
        const inside = where.distanceTo(new one.THREE.Vector3(0, middle, 0)) < 0.128;
        assert.ok(!inside || matrix.getMaxScaleOnAxis() < 1e-6, `${i} in the capsule`);
    }
    one.scene.dispose();
});

test('the picture: heights as the depths say, limbs beside each other, the tubule back at its own glomerulus, no gap on the way', async() => {
    const one = await built('nephron');
    const {ways} = one.scene;
    const high = (depth) => 1.12 - 0.97 * depth;
    ['descending', 'ascending', 'duct'].forEach((id) => {
        const {from, to} = PARTS.find((part) => part.id === id);
        [0, 0.3, 0.7, 1].forEach((k) => near(ways[id](k).y, high(from + (to - from) * k), 0.012, `${id} at ${k}`));
    });
    ['vasadown', 'vasaup'].forEach((id) => {
        const {from, to} = BLOOD.find((part) => part.id === id);
        [0, 0.3, 0.7, 1].forEach((k) => near(ways[id](k).y, high(from + (to - from) * k), 0.012, `${id} at ${k}`));
    });
    [PARTS, BLOOD].forEach((list) => list.slice(1).forEach((part, i) => {
        const gap = ways[part.id](0).distanceTo(ways[list[i].id](1));
        assert.ok(gap < 0.012, `${gap} between ${list[i].id} and ${part.id}`);
    }));
    // Coils, corpuscle in the cortex.
    ['capsule', 'pct', 'dct', 'connecting', 'glomerulus'].forEach((id) => [0, 0.2, 0.4, 0.6, 0.8].forEach((k) => assert.ok(ways[id](k).y > 1.12, id)));
    // Descending left of ascending, the duct right of both; the macula densa between where the arterioles come in and go out.
    assert.ok(ways.descending(0.5).x < ways.ascending(0.5).x && ways.ascending(0.5).x < ways.duct(0.6).x);
    const macula = ways.ascending(1);
    assert.ok(ways.afferent(1).y > macula.y && ways.efferent(0).y < macula.y);
    assert.ok(Math.max(ways.afferent(1).distanceTo(macula), ways.efferent(0).distanceTo(macula)) < 0.1);
    // Nothing leaves in the ascending limb or DCT but salt; channels only with ADH.
    one.at(0.1, {adh: 0});
    assert.equal(one.scene.nodes.channels.children[0].count, 0);
    one.at(0.1, {adh: 1});
    assert.ok(one.scene.nodes.channels.children[0].count > 10);
    one.scene.dispose();
});

test('the picture: the same concentration has the same colour, in both limbs and behind them; no wall lies over the fluid', async() => {
    const one = await built('nephron');
    one.at(0.1, {adh: 1});
    const {nodes, ways} = one.scene;
    const core = nodes.fluid.children[0].geometry.attributes;
    // The colour of the fluid's thread nearest to a place, and of the ground at a height.
    const nearest = (attributes, away) => {
        let [best, found] = [Infinity, null];
        for (let i = 0; i < attributes.position.count; i++) {
            const d = away(attributes.position, i);
            if (d < best) {
                [best, found] = [d, [0, 1, 2].map((n) => attributes.color.array[i * 3 + n])];
            }
        }
        return found;
    };
    const thread = (at) => nearest(core, (p, i) => Math.hypot(p.getX(i) - at.x, p.getY(i) - at.y, p.getZ(i) - at.z));
    const ground = (y) => nearest(nodes.medulla.children[0].geometry.attributes, (p, i) => Math.abs(p.getY(i) - y));
    const off = (a, b) => Math.max(...a.map((x, i) => Math.abs(x - b[i])));
    [0.2, 0.5, 0.8].forEach((k) => assert.ok(off(thread(ways.descending(k)), ground(ways.descending(k).y)) < 0.04, `descending at ${k}`));
    assert.ok(off(thread(ways.descending(0.99)), thread(ways.ascending(0.01))) < 0.04, 'at the turn');
    // Going up it is paler than the ground, at the top as pale as the scale's first colour.
    [0.6, 0.8].forEach((k) => assert.ok(thread(ways.ascending(k))[1] > ground(ways.ascending(k).y)[1] + 0.02, `ascending at ${k}`));
    // No colour runs out of the scale.
    [core, nodes.medulla.children[0].geometry.attributes].forEach(({color}) => color.array.forEach((x) => assert.ok(x >= 0 && x <= 1)));
    const darkest = ground(-9);
    assert.ok(off(darkest, thread(ways.descending(1))) < 0.04, 'below the tip as at the tip');
    ['pct', 'descending', 'ascending', 'dct', 'connecting', 'duct'].forEach((id) => assert.equal(nodes[id].children[0].material.side, one.THREE.BackSide));
    // The thin part's wall is outside the fluid too.
    const wall = nodes.ascending.children[0].geometry.attributes.position;
    for (let row = 0; row <= 60; row++) {
        const at = ways.ascending(1 - Math.cos(row / 60 * Math.PI / 2));
        const r = Math.hypot(wall.getX(row * 15) - at.x, wall.getY(row * 15) - at.y, wall.getZ(row * 15) - at.z);
        assert.ok(r > 0.0143 + 0.002, `the wall at ${row}: ${r}`);
    }
    one.scene.dispose();
});

test('with full ADH water alone brings the fluid from 60 to 300 mOsm/L on the way to the border', () => {
    const list = Array.from({length: 4001}, (_, i) => model.state(i / 4001, {adh: 1})).filter((one) => !one.blood && one.here.id === 'duct');
    const border = list.reduce((a, b) => (Math.abs(a.here.depth) < Math.abs(b.here.depth) ? a : b));
    assert.ok(Math.abs(border.fluid.left - 18 * 60 / 300) < 0.05, `${border.fluid.left} left at the border`);
});

test('the picture: the efferent arteriole lies outside the ascending limb, the scale beside the medulla', async() => {
    const one = await built('nephron');
    const {ways, nodes} = one.scene;
    let least = 1;
    for (let i = 0; i <= 100; i++) {
        for (let j = 0; j <= 200; j++) {
            least = Math.min(least, ways.efferent(i / 100).distanceTo(ways.ascending(j / 200)));
        }
    }
    // Lumen 13 µm, its wall, and the arteriole's own radius.
    assert.ok(least > 13 * 0.0011 + 0.007 + 0.011, `${least}`);
    const box = (made) => new one.THREE.Box3().setFromObject(made);
    const medulla = box(nodes.medulla);
    const scale = nodes.fluid.children.find((made) => made.geometry && made.geometry.type === 'PlaneGeometry');
    assert.ok(box(scale).min.x > medulla.max.x, 'clear of the medulla');
    one.scene.dispose();
});
