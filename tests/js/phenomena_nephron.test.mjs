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
import {check, phenomenon} from './support/phenomenon.mjs';
import {BLOOD, PARTS, WATER, ascending, collecting, cortical, descending, filtered, fluid, net, place, surroundings, urine} from '../../sim/phenomena/amd/src/nephron/model.js';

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

check('C2', '300 at the border, 1,200 at the tip, 100 at the top of the ascending limb', () => {
    assert.deepEqual([surroundings(0), surroundings(1), descending(1), ascending(1), ascending(0)], [300, 1200, 1200, 1200, 100]);
});

check('C3', 'the fluid going up is always weaker than its surroundings', () => {
    DEPTHS.slice(0, -1).forEach((d) => assert.ok(ascending(d) < surroundings(d)));
    assert.deepEqual([surroundings(0.5), descending(0.5), ascending(0.5)], [750, 750, 650]);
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

check('C7', 'the urine has 100 without ADH and 1,200 with it, and the more the more', () => {
    const all = ADH.map((adh) => model.state(0, {adh}).urine.osmolarity);
    assert.deepEqual([all[0], all[4]], [100, 1200]);
    assert.ok(all.every((x, i) => !i || x >= all[i - 1]));
});

check('C8', 'no jump where the duct enters the medulla; the water adds up, most of it in the PCT', () => {
    ADH.forEach((adh) => {
        assert.equal(cortical(0, adh), 100);
        near(cortical(1, adh), collecting(0, adh), 1e-9);
    });
    assert.deepEqual([cortical(1, 1), cortical(1, 0)], [300, 100]);
    assert.equal(Object.values(WATER).reduce((a, b) => a + b, 0), 100);
    assert.equal(WATER.pct, 67);
    assert.equal(Math.max(...Object.values(WATER)), 67);
});

check('C9', '10 mmHg push the fluid through the filter, 180 L in a day', () => {
    assert.equal(net(), 10);
    assert.equal(filtered(), 180);
});

check('C10', '0.90 L of urine in a day at 1,200 mOsm, 10.8 L at 100', () => {
    near(urine(1200), 0.9, 0.005);
    near(urine(100), 10.8, 0.05);
});

check('C11', 'the blood goes through the glomerulus between two arterioles, then down and up beside the loop', () => {
    const list = Array.from({length: 200}, (_, i) => model.state(0.8 + i / 1000, start).blood);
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
    near(read('urine').osmolarity, 1200, 15);
    near(read('urine', {adh: 0}).osmolarity, 100, 1e-9);
    assert.equal(read('vasa').blood, 4);
});
