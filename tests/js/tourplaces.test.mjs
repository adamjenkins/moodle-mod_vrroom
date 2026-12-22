// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Tests of where a guided tour's riders stand at a stop (vrroomruntime_builtin/tourplaces): twenty of them, each on a place
 * of their own, where they can stand and see the guide and what it shows (DESIGN-guided-tour A3).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/tourplaces.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PLACES, passes, tourPlaces} from 'vrroomruntime_builtin/tourplaces';

const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const CLASS = 20;
// A painting on the wall at z 0, the guide 1.6 m before it.
const PAINTING = {guide: [0, 0, 1.6], shows: [0, 1.5, 0]};

/**
 * What must hold of any stop: as many places as asked for, a body apart, none on the guide.
 *
 * @param {Object[]} places
 * @param {Object} stop
 * @param {number} count
 */
const sound = (places, stop, count) => {
    assert.equal(places.length, count);
    places.forEach((one, i) => {
        assert.ok(far(one.at, stop.guide) >= PLACES.first - 1e-9, `place ${i} is off the guide`);
        places.slice(i + 1).forEach((other, k) => assert.ok(far(one.at, other.at) >= PLACES.apart - 1e-9,
            `places ${i} and ${i + 1 + k}: ${far(one.at, other.at)} m apart`));
    });
};

/**
 * How many see what is shown past the guide and everyone else's head.
 *
 * @param {Object[]} places
 * @param {Object} stop
 * @returns {number}
 */
const sighted = (places, stop) => places.filter((one) => [stop.guide].concat(places.filter((p) => p !== one).map((p) => p.at))
    .every((who) => passes(one.at, stop.shows, who) >= PLACES.head - 1e-9)).length;

/**
 * The angle (degrees) between the guide and what it shows, as seen from a place.
 *
 * @param {Object} one
 * @param {Object} stop
 * @returns {number}
 */
const between = (one, stop) => {
    const [a, b] = [stop.guide, stop.shows].map((q) => Math.atan2(q[0] - one.at[0], q[2] - one.at[2]));
    return Math.abs(((a - b) * 180 / Math.PI + 540) % 360 - 180);
};

test('a class of twenty before a painting: a place each, near, seeing the guide and the painting', () => {
    const places = tourPlaces(PAINTING, CLASS, {canStand: (p) => p[2] > 0.3});
    sound(places, PAINTING, CLASS);
    const distances = places.map((one) => far(one.at, PAINTING.guide));
    assert.ok(Math.max(...distances) <= 4, `the farthest ${Math.max(...distances)} m from the guide`);
    places.forEach((one, i) => {
        assert.ok(one.at[2] > PAINTING.guide[2], `place ${i} is on the side of the guide away from the painting`);
        assert.ok(between(one, PAINTING) <= 50, `place ${i}: both in view, ${between(one, PAINTING)}° apart`);
    });
    assert.equal(sighted(places, PAINTING), CLASS, 'every one sees the painting past the guide and everyone\'s head');
});

test('one alone, and a pair, stand nearest and see past the guide', () => {
    [1, 2].forEach((count) => {
        const places = tourPlaces(PAINTING, count);
        sound(places, PAINTING, count);
        places.forEach((one) => assert.ok(Math.abs(far(one.at, PAINTING.guide) - PLACES.first) < 1e-9));
        assert.equal(sighted(places, PAINTING), count);
    });
});

test('a place depends on its number only: someone who comes later moves nobody, and every browser agrees', () => {
    const all = tourPlaces(PAINTING, CLASS);
    for (let count = 1; count < CLASS; count++) {
        assert.deepEqual(tourPlaces(PAINTING, count), all.slice(0, count));
    }
});

test('nobody is put where one cannot stand, or behind a wall', () => {
    // A bench before the painting, and a wall along x 2 with another room behind it.
    const bench = (p) => Math.abs(p[0]) < 1.2 && Math.abs(p[2] - 3.4) < 0.5;
    const places = tourPlaces(PAINTING, CLASS, {canStand: (p) => !bench(p) && Math.abs(p[0] - 2) > 0.3, reaches: (p) => p[0] < 2});
    sound(places, PAINTING, CLASS);
    places.forEach((one) => assert.ok(!bench(one.at) && one.at[0] < 1.7, JSON.stringify(one.at)));
});

test('a class in a corridor two metres wide stands along it', () => {
    const stop = {guide: [0, 0, 0], shows: [0, 1.5, -1.6]};
    const places = tourPlaces(stop, CLASS, {canStand: (p) => Math.abs(p[0]) <= 0.75});
    sound(places, stop, places.length);
    assert.ok(places.length >= CLASS - 4, `${places.length} places`);
});

test('a room with no space for all gives those it has, and none twice', () => {
    const places = tourPlaces(PAINTING, CLASS, {canStand: (p) => far(p, PAINTING.guide) < 1.7});
    assert.ok(places.length > 0 && places.length < CLASS);
    sound(places, PAINTING, places.length);
    assert.deepEqual(tourPlaces(PAINTING, CLASS, {canStand: () => false}), []);
});

test('it works whichever way the thing is from the guide, and beside it, not only straight behind', () => {
    [[5, 1, 0], [-3, 0.5, 3], [0.2, 2, 6]].forEach((shows) => {
        const stop = {guide: [1, 3.8, 1], shows: shows};
        const places = tourPlaces(stop, CLASS);
        sound(places, stop, CLASS);
        assert.ok(places.every((one) => one.at[1] === 3.8), 'on the guide\'s floor');
        assert.ok(sighted(places, stop) >= 18, `${sighted(places, stop)} see ${shows}`);
    });
});

test('a line that points at nothing: all round the guide, the first before its face, looking at it', () => {
    const stop = {guide: [0, 0, 0], shows: null, faces: 90};
    const places = tourPlaces(stop, CLASS);
    sound(places, stop, CLASS);
    assert.ok(places[0].at[0] > 1.4, 'before its face (+X)');
    assert.deepEqual(places[7].look, [0, 0, 0]);
    assert.ok(places.some((one) => one.at[0] < 0), 'and behind it when it fills up');
});
