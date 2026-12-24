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
 * The ripple tank: the Checks of its fact sheet (dev-docs phenomena/facts/15-ripple-tank.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_rippletank.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, phenomenon} from './support/phenomenon.mjs';
import {BEST, EVEN, TANK, curve, height, lines, swing, wavelength} from '../../sim/phenomena/amd/src/rippletank/model.js';

const {model, start} = await phenomenon('rippletank');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const set = (values) => Object.assign({}, start, values);
const at = (values = {}, turn = 0) => model.state(turn, set(values));
const size = (x, z, s) => Math.hypot(...swing(x, z, s));
/** Places all over the tank. */
const PLACES = Array.from({length: 60}, (_, i) => [((i * 7) % 39) - 19, ((i * 11) % 38) - 7]);

check('C1', 'ripples at 15 Hz in 5 mm of water', () => near(model.measure(at(), start).length, 15.22, 0.05));

check('C2', 'length and speed for all depths and frequencies of the table', () => {
    [[5, 36.4, 18.2, 44, 22, 55.5, 27.8], [10, 20, 20, 22.2, 22.2, 23.6, 23.6], [15, 14.4, 21.6, 15.2, 22.8, 15.5, 23.2],
        [20, 11.6, 23.1, 11.9, 23.8, 11.9, 23.9], [30, 8.5, 25.6, 8.6, 25.8, 8.6, 25.8]].forEach(([frequency, ...row]) =>
        [3, 5, 10].forEach((depth, i) => {
            const v = set({frequency, depth});
            const o = model.measure(model.state(0, v), v);
            near(o.length, row[2 * i], 0.1, `${frequency} ${depth}`);
            near(o.speed, row[2 * i + 1], 0.1, `${frequency} ${depth}`);
            near(o.speed, frequency * o.length / 10, 1e-9);
        }));
});

check('C3', 'the best depth', () => near(BEST * 1000, 4.72, 0.005));

check('C4', 'where weight and tension do alike', () => near(EVEN * 1000, 17.1, 0.05));

check('C5', 'very long waves in 5 mm of water', () => near(wavelength(0.05, 0.005) * 0.05 * 100, 22.1, 0.05));

check('C6', 'how many lines there are', () => {
    [[2, 2, 3], [4, 6, 5], [6, 8, 7]].forEach(([apart, calm, strong]) => {
        const {lines: all} = at({apart});
        assert.deepEqual([all.calm.length, all.strong.length], [calm, strong]);
    });
});

check('C7', 'dippers nearer than half a ripple: no calm line', () => {
    [[5, 2], [10, 1], [15, 0.5]].forEach(([frequency, apart]) => {
        const s = at({frequency, apart});
        assert.ok(apart < s.length / 2);
        assert.equal(s.lines.calm.length, 0);
    });
});

check('C8', 'the middle line is the strongest, or calm with the dippers opposite', () => {
    const [together, against] = [at(), at({opposite: 1})];
    for (let z = 0; z <= 30; z += 0.5) {
        const one = size(0, z, at({second: 0}));
        near(size(0, z, together), 2 * one, 1e-9);
        near(size(0, z, against), 0, 1e-9);
    }
});

check('C9', 'along a calm line the ways differ by the same half ripples', () => {
    [{}, {apart: 6}, {frequency: 25}].forEach((values) => {
        const s = at(values);
        const {apart} = set(values);
        const right = s.lines.calm.filter((difference) => difference > 0);
        right.forEach((difference, n) => {
            const points = curve(difference, apart, 0.5);
            assert.ok(points.length > 10);
            points.forEach(([x, z]) => {
                const [first, second] = [-1, 1].map((side) => Math.hypot(x - side * apart / 2, z));
                near(first - second, (n + 0.5) * s.length, 1e-9);
                // The two ripples are against each other there: only the difference of their heights is left.
                const [one, other] = s.dippers.map((dipper) => size(x, z, Object.assign({}, s, {dippers: [dipper]})));
                near(size(x, z, s), Math.abs(one - other), 1e-9);
            });
        });
    });
});

check('C10', 'the ripples travel, the calm lines stay', () => {
    // How far the water goes up and down over half a tap, beginning at different moments, along a line across the tank.
    const across = Array.from({length: 361}, (_, i) => -18 + i * 0.1);
    const calmest = (from) => {
        const most = across.map((x) => Math.max(...Array.from({length: 40}, (_, i) =>
            Math.abs(height(x, 15, at({}, from + i / 80))))));
        return across.filter((_, i) => i > 0 && i < 360 && most[i] < most[i - 1] && most[i] <= most[i + 1]);
    };
    const first = calmest(0);
    assert.ok(first.length >= 4);
    [0.13, 0.31, 0.5].forEach((from) => assert.deepEqual(calmest(from), first));
    // And a crest does travel: a quarter of a tap later it is a quarter of a ripple farther out.
    const s = at();
    const crest = (turn) => Array.from({length: 1000}, (_, i) => 10 + i * 0.0015)
        .reduce((best, z) => (height(0, z, at({}, turn)) > height(0, best, at({}, turn)) ? z : best), 10);
    const moved = (crest(0.25) - crest(0) + s.length) % s.length;
    near(moved, s.length / 4, 0.05);
});

check('C11', 'farther apart, or tapping faster: never fewer calm lines', () => {
    let last = 0;
    for (let apart = 0.5; apart <= 8; apart += 0.5) {
        const n = at({apart}).lines.calm.length;
        assert.ok(n >= last);
        last = n;
    }
    last = 0;
    for (let frequency = 5; frequency <= 30; frequency++) {
        const n = at({frequency}).lines.calm.length;
        assert.ok(n >= last);
        last = n;
    }
});

check('C12', 'left and right are mirror images; with the dippers opposite, with the other sign', () => {
    [0, 0.2, 0.7].forEach((turn) => PLACES.forEach(([x, z]) => {
        near(height(-x, z, at({}, turn)), height(x, z, at({}, turn)), 1e-9);
        near(height(-x, z, at({opposite: 1}, turn)), -height(x, z, at({opposite: 1}, turn)), 1e-9);
        near(size(-x, z, at({opposite: 1})), size(x, z, at({opposite: 1})), 1e-9);
    }));
});

check('C13', 'the lines with the dippers opposite', () => {
    const {lines: all} = at({opposite: 1});
    assert.deepEqual([all.calm.length, all.strong.length], [5, 6]);
});

test('half a tap later crests are troughs', () => {
    PLACES.forEach(([x, z]) => near(height(x, z, at({}, model.moments(start).trough)), -height(x, z, at()), 1e-9));
});

test('on a strong line the water goes up and down; the readout names the place', () => {
    const v = set({across: 0, away: 12});
    assert.equal(model.measure(model.state(0, v), v).place, 1);
    const w = set({across: 0, away: 12, opposite: 1});
    assert.equal(model.measure(model.state(0, w), w).place, 2);
    const heights = [0, 0.25, 0.5, 0.75].map((turn) => height(0, 12, at({}, turn)));
    assert.ok(Math.min(...heights) < -0.1 && Math.max(...heights) > 0.1);
    assert.equal(lines(1.5, 4, 0).strong.length, 5);
    assert.ok(TANK.front > 30);
});

/** Settings and places all over. */
const ALL = [5, 11, 15, 22, 30].flatMap((frequency) => [3, 5, 10].flatMap((depth) => [0.5, 1, 2, 4, 8].flatMap((apart) =>
    [0, 1].map((opposite) => ({frequency, depth, apart, opposite})))));

test('a place is on a line only where that line is', () => {
    let found = 0;
    ALL.forEach((values) => {
        const s = at(values);
        PLACES.concat([[-18, 8], [18, 8], [0, 5]]).forEach(([across, away]) => {
            const v = set(Object.assign({across, away: Math.max(0, away)}, values));
            const {place, calm, strong} = model.measure(model.state(0, v), v);
            const off = Math.hypot(v.across + v.apart / 2, v.away) - Math.hypot(v.across - v.apart / 2, v.away);
            const by = (list) => list.some((difference) => Math.abs(off - difference) < 0.05 * s.length);
            assert.equal(place === 1, by(s.lines.strong));
            assert.equal(place === 2, by(s.lines.calm) && place !== 1);
            assert.ok(place !== 2 || calm > 0);
            assert.ok(place !== 1 || strong > 0);
            found += place < 3 ? 1 : 0;
        });
    });
    assert.ok(found > 50);
    // The reader's example: no calm line at all, so nothing is on one.
    const v = set({frequency: 5, depth: 4, apart: 2, across: -18, away: 8});
    assert.deepEqual([model.measure(model.state(0, v), v).calm, model.measure(model.state(0, v), v).place], [0, 3]);
});

test('without a second dipper there is no number for it', () => {
    const v = set({second: 0});
    const o = model.measure(model.state(0, v), v);
    assert.deepEqual([o.calm, o.strong, o.second, o.off, o.place], [null, null, null, null, 0]);
    assert.ok(o.first > 0 && o.swing > 0);
});

test('which ripples run faster is seen as it is in truth', () => {
    [3, 5, 10].forEach((depth) => {
        const seen = (frequency) => {
            const v = set({frequency, depth});
            return model.rate(v) * model.state(0, v).length;
        };
        // All of them so many times slower than they are.
        [5, 15, 30].forEach((frequency) => {
            const v = set({frequency, depth});
            near(model.measure(model.state(0, v), v).speed / seen(frequency), 30, 1e-9);
        });
        // In shallow water the short ones, in 10 mm the long ones (the sheet's table).
        assert.equal(seen(30) > seen(5), depth < 10);
    });
});
