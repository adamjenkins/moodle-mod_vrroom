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
 * The tides: the checks of the fact sheet 32.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_tides.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {built, check} from './support/phenomenon.mjs';
import * as model from '../../sim/phenomena/amd/src/tides/model.js';

/** Near enough: what the sheet says, and its tolerance. */
const near = (is, wanted, by, what = '') => assert.ok(Math.abs(is - wanted) <= by, `${what} ${is}, not ${wanted} +- ${by}`);
const start = Object.fromEntries(model.PARAMS.map((p) => [p.id, p.start]));
const having = (values) => Object.assign({}, start, values);

const MOONONLY = having({pull: 0});
/** The times of high water of a curve (h), a minute apart. */
const highs = (at, hours) => {
    const list = [];
    for (let i = 1; i < hours * 60; i++) {
        if (at(i / 60) > at((i - 1) / 60) && at(i / 60) >= at((i + 1) / 60)) {
            list.push(i / 60);
        }
    }
    return list;
};

check('C1', "the Moon's tidal pull", () => near(model.moonPull(), 1.10e-6, 1.1e-8));

check('C2', 'the Sun beside the Moon', () => near(model.sunPull() / model.moonPull(), 0.46, 0.005));

check('C3', 'the ideal ocean under the Moon', () => {
    [[0, 0.36], [90, -0.18], [180, 0.36]].forEach(([angle, high]) => {
        near(model.moonHeight(angle), high, 0.01, `at ${angle}`);
        near(model.ideal(angle, 0, 0, MOONONLY), high, 0.01, `drawn at ${angle}`);
    });
});

check('C4', 'spring beside neap', () => {
    const at = model.moments(start);
    const of = (id) => model.state(at[id], start).range;
    near(of('newmoon') / of('first'), 2.7, 0.05);
    near(of('full') / of('last'), 2.7, 0.05);
});

check('C5', 'the Moon near and far', () => near(model.moonPull(363300) / model.moonPull(405500), 1.39, 0.01));

check('C6', 'from high water to high water with the Moon alone', () => {
    const list = highs((h) => model.state(h / model.CYCLE, MOONONLY).now, 60);
    list.slice(1).forEach((h, i) => near(h - list[i], 12 + 25 / 60, 1 / 60 + 1e-6));
    assert.ok(list.length >= 4);
});

check('C7', 'the pull sideways', () => {
    [0, 90, 180].forEach((angle) => near(model.sideways(angle), 0, 1e-15));
    const all = Array.from({length: 181}, (_, angle) => Math.abs(model.sideways(angle)));
    const most = Math.max(...all);
    assert.deepEqual(all.map((x, angle) => (x > most * (1 - 1e-9) ? angle : null)).filter((x) => x !== null), [45, 135]);
    // Towards the nearer of the two places.
    assert.ok(model.sideways(45) > 0 && model.sideways(135) < 0);
});

check('C8', 'from spring tide to spring tide', () => near(model.springs(), 14.77, 0.02));

check('C9', 'a long wave over 4000 m', () => near(model.waveSpeed(4000), 198, 1));

check('C10', 'how deep the sea would have to be', () => near(model.depthNeeded() / 1000, 20.5, 0.5));

check('C11', 'which way high water runs round', () => {
    const highest = (hours, half) => {
        const all = Array.from({length: 360}, (_, a) =>
            model.basin(Math.cos(a * Math.PI / 180), Math.sin(a * Math.PI / 180), hours, half));
        return all.indexOf(Math.max(...all));
    };
    // From the east shore to the north shore: counter-clockwise, seen from above.
    near(highest(0, 0), 0, 1);
    near(highest(12.42 / 4, 0), 90, 1);
    near(highest(12.42 / 4, 1), 270, 1);
});

check('C12', 'the still point', () => {
    for (let hours = 0; hours < 30; hours += 0.5) {
        near(model.basin(0, 0, hours, 0), 0, 1e-12);
    }
});

check('C13', 'Boston at spring and at neap', () => {
    const ranges = [];
    // Range by range over a month, from the curve of the Moon's and the Sun's part.
    for (let from = 0; from < 709; from += 1) {
        const all = Array.from({length: 250}, (_, i) => model.curve(0, from + i / 20, ['M2', 'S2']));
        ranges.push(Math.max(...all) - Math.min(...all));
    }
    near(Math.max(...ranges), 3.16, 0.01);
    near(Math.min(...ranges), 2.33, 0.01);
});

check('C14', 'high waters in a day by the Moon', () => {
    const days = 29 * 24 / model.LUNARDAY;
    const count = (port) => highs((h) => model.curve(port, h), 29 * 24).length / days;
    near(count(0), 2, 0.05);
    near(count(2), 1, 0.15);
});

check('C15', 'the two oceans are never mixed', () => {
    const [one, two] = [model.state(0.3, start), model.state(0.3, having({ocean: 1}))];
    assert.ok(one.scene === 'ideal' && one.land === false && one.global === true);
    assert.ok(two.scene === 'real' && two.land === true && two.global === false);
    assert.equal(two.range, undefined);
    assert.equal(one.curve, undefined);
});

test('the sideways pull of the picture is that of the sheet, and the slope of the water', () => {
    const list = model.bodies(0, MOONONLY);
    for (let angle = 0; angle < 360; angle += 15) {
        const {side} = model.water(model.towards(angle, 0), list);
        near(Math.hypot(...side), Math.abs(model.sideways(angle)), 1e-12, `at ${angle}`);
        near(side[1], 0, 1e-15, 'none to the north');
    }
});

/** All settings of the ideal ocean, in a few steps. */
const all = [0, 1, 2].flatMap((pull) => [363300, 384400, 405500].flatMap((away) => [-20, -10, 0, 15, 20].flatMap((tilt) =>
    [0, 30].map((north) => having({pull, away, tilt, north})))));

test('at each named moment the water at the place is as high or low as it says, with all settings', () => {
    all.forEach((v) => {
        const at = model.moments(v);
        const level = (turn) => model.state(turn, v).now;
        const step = 0.3 / model.CYCLE;
        [['low', -1], ['far', 1], ['near', 1]].forEach(([id, way]) => [-1, 1].forEach((side) =>
            assert.ok(way * (level(at[id]) - level(at[id] + side * step)) > 0, `${id} ${JSON.stringify(v)}`)));
        assert.ok(at.low < at.far && at.far < at.near);
        assert.equal('first' in at, v.pull === 2, 'spring and neap need both');
    });
});

test('spring tides are larger than neap tides, with all settings', () => all.filter((v) => v.pull === 2).forEach((v) => {
    const of = (id) => model.state(model.moments(v)[id], v).range;
    assert.ok(Math.min(of('newmoon'), of('full')) > Math.max(of('first'), of('last')), JSON.stringify(v));
}));

test('two unequal high waters: the Moon off the equator, and the place too', () => {
    const highest = (v) => ['far', 'near'].map((id) => model.state(model.moments(v)[id], v).now);
    const unequal = (v) => Math.abs(highest(v)[0] - highest(v)[1]);
    near(unequal(having({pull: 0, tilt: 20})), 0, 1e-4);
    near(unequal(having({pull: 0, north: 30})), 0, 1e-4);
    assert.ok(unequal(having({pull: 0, tilt: 20, north: 30})) > 0.1);
});

test('nothing jumps when a cycle begins anew', () => {
    const [last, first] = [1 - 1e-9, 0].map((turn) => model.state(turn, start));
    near(Math.abs((last.place - first.place + 540) % 360 - 180), 0, 0.01);
    near(Math.abs((last.phase - first.phase + 540) % 360 - 180), 0, 1);
});

test('each setting that is offered changes something, and each readout that is shown has a number', () => {
    [...all, ...[0, 1].flatMap((half) => [0, 1].map((span) => having({ocean: 1, half, span, port: 2})))].forEach((v) => {
        const seen = (values) => JSON.stringify([0.013, 0.031].map((turn) => model.state(turn, values)));
        model.offers(v).forEach((id) => {
            const {min, max} = model.PARAMS.find((p) => p.id === id);
            assert.notEqual(seen(v), seen(Object.assign({}, v, {[id]: v[id] === max ? min : max})), `${id} ${JSON.stringify(v)}`);
        });
        const out = model.measure(model.state(0.2, v));
        Object.entries(out).forEach(([id, value]) => assert.equal(value !== null, model.shows(v).includes(id), id));
    });
});

test('the picture: high water of the basin is where the readout says, and the globe has no land', async() => {
    const one = await built('tides');
    one.at(0.1, {});
    assert.equal(one.scene.nodes.land.visible, false);
    for (const half of [0, 1]) {
        for (let turn = 0; turn < 0.01; turn += 0.0007) {
            one.at(turn, {ocean: 1, half});
            assert.equal(one.scene.nodes.ocean.visible, false);
            const water = one.scene.nodes.basin.children[0];
            const s = model.state(turn, having({ocean: 1, half}));
            const a = s.turned * Math.PI / 180;
            const at = (angle) => new one.THREE.Vector3(Math.cos(angle) * 0.5, 0, -Math.sin(angle) * 0.5)
                .applyMatrix4(water.matrixWorld).y;
            assert.ok(at(a) > at(a + 0.2) && at(a) > at(a - 0.2), `half ${half}, ${s.turned} degrees`);
        }
    }
    one.scene.dispose();
});
