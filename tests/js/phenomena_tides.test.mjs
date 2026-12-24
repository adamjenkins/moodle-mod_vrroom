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

import assert from 'node:assert/strict';
import {check} from './support/phenomenon.mjs';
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
    const list = highs((h) => model.state(h / model.MONTH, MOONONLY).now, 60);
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
