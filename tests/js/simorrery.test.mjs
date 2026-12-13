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
 * Tests of the Sun, Earth and Moon simulation module (vrroomsim_orrery/sim) on known values: daylight at Tokyo's
 * latitude at the solstices from the formula, the energy at the equator at an equinox, the dates of the equinox,
 * the solstice and the closest and farthest points, the frame of contract C2, the clock in the two views.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/simorrery.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PARAMS, ACCUMULATORS, YEAR_SECONDS, DAY_SECONDS, YEAR_DAYS, OBLIQUITY, AXIS, SOLAR_CONSTANT, MOON_TILT, clampValues,
    accumulate, rebase, dayOf, orbitAt, dayAt, seasonsAt, moonAt, earthAt, readings} from '../../sim/orrery/amd/src/sim.js';

const near = (actual, expected, within, what) => assert.ok(Math.abs(actual - expected) <= within,
    `${what}: ${actual} is not within ${within} of ${expected}`);

/**
 * The day (after 1 January 00:00) on which the Sun's longitude passes a value, to a hundredth of a day.
 *
 * @param {number} longitude Degrees.
 * @returns {number}
 */
const dayOfLongitude = (longitude) => {
    let best = 0;
    let gap = 360;
    for (let d = 0; d < YEAR_DAYS; d += 0.01) {
        const diff = Math.abs(((orbitAt(d).longitude - longitude + 540) % 360) - 180);
        if (diff < gap) {
            gap = diff;
            best = d;
        }
    }
    return best;
};

test('Daylight at 35.7° N (Tokyo) at the solstices, from the formula: 14.4 h and 9.6 h', () => {
    near(dayAt(35.7, OBLIQUITY, 1).daylight, 14.4, 0.05, 'June');
    near(dayAt(35.7, -OBLIQUITY, 1).daylight, 9.6, 0.05, 'December');
    // At an equinox every latitude has 12 hours.
    near(dayAt(35.7, 0, 1).daylight, 12, 1e-9, 'equinox');
    // Beyond the polar circles: no night in the summer, no day in the winter.
    assert.equal(dayAt(80, OBLIQUITY, 1).daylight, 24);
    assert.equal(dayAt(80, -OBLIQUITY, 1).daylight, 0);
});

test('The daily average energy: S₀/π at the equator at an equinox; more in the summer than the winter at 35.7° N', () => {
    near(dayAt(0, 0, 1).insolation, SOLAR_CONSTANT / Math.PI, 1e-6, 'equator, equinox');
    near(SOLAR_CONSTANT / Math.PI, 433.2, 0.1, 'S₀/π');
    const june = dayAt(35.7, OBLIQUITY, 1.0167).insolation;
    const december = dayAt(35.7, -OBLIQUITY, 0.9833).insolation;
    assert.ok(june > 2 * december, `June ${june} W/m² against December ${december} W/m²`);
    // Closer in January yet colder: the distance gives about 7% more, the tilt takes far more away.
    near(1 / 0.9833 ** 2, 1.034, 0.001, 'perihelion factor');
    assert.equal(dayAt(90, -OBLIQUITY, 1).insolation, 0);
});

test('The Sun at noon at 35.7° N: 77.7° in June, 30.9° in December', () => {
    near(dayAt(35.7, OBLIQUITY, 1).noon, 77.74, 0.01, 'June');
    near(dayAt(35.7, -OBLIQUITY, 1).noon, 30.86, 0.01, 'December');
});

test('The orbit: equinox, solstices, closest on about 3 January and farthest on about 4 July', () => {
    // 2026: March equinox 20 March 14:46 UT (day 78.6), June solstice 21 June 08:24 UT (day 171.35), December solstice
    // 21 December 20:50 UT (day 354.87). The mean orbit is good to about a day.
    near(dayOfLongitude(0), 78.6, 1, 'March equinox');
    near(dayOfLongitude(90), 171.35, 1, 'June solstice');
    near(dayOfLongitude(270), 354.87, 1, 'December solstice');
    let closest = 0;
    let farthest = 0;
    for (let d = 0; d < YEAR_DAYS; d += 0.05) {
        if (orbitAt(d).distance < orbitAt(closest).distance) {
            closest = d;
        }
        if (orbitAt(d).distance > orbitAt(farthest).distance) {
            farthest = d;
        }
    }
    near(closest, 2.7, 0.1, 'closest');
    near(farthest, 2.7 + YEAR_DAYS / 2, 0.2, 'farthest');
    near(orbitAt(closest).distance * 149.598, 147.1, 0.1, 'closest, million km');
    near(orbitAt(farthest).distance * 149.598, 152.1, 0.1, 'farthest, million km');
    near(orbitAt(dayOfLongitude(90)).declination, OBLIQUITY, 0.01, 'declination at the June solstice');
});

test('The frame (contract C2): the Earth on +z in June, on −x in March; its axis leans to the Sun in June', () => {
    const june = earthAt(orbitAt(dayOfLongitude(90)));
    assert.ok(june[2] > 13.7 && Math.abs(june[0]) < 0.05, `June: ${june}`);
    const march = earthAt(orbitAt(dayOfLongitude(0)));
    assert.ok(march[0] < -13.7 && Math.abs(march[2]) < 0.05, `March: ${march}`);
    for (const d of [10, 100, 200, 300]) {
        const orbit = orbitAt(d);
        const e = earthAt(orbit);
        const r = Math.hypot(...e);
        // The Sun as seen from the Earth, against the axis: sin δ.
        const dot = -(e[0] * AXIS[0] + e[1] * AXIS[1] + e[2] * AXIS[2]) / r;
        near(Math.asin(dot) * 180 / Math.PI, orbit.declination, 1e-9, `declination on day ${d}`);
        assert.equal(e[1], 0);
    }
    near(AXIS[1], 0.9175, 0.0001, 'axis y');
    near(AXIS[2], -0.3978, 0.0001, 'axis z');
});

test('The seasons in each hemisphere are opposite', () => {
    assert.deepEqual(seasonsAt(10), ['spring', 'autumn']);
    assert.deepEqual(seasonsAt(100), ['summer', 'winter']);
    assert.deepEqual(seasonsAt(200), ['autumn', 'spring']);
    assert.deepEqual(seasonsAt(300), ['winter', 'summer']);
});

test('The Moon stays within its 5.14° of the Earth\'s orbit and goes round in a sidereal month', () => {
    const limit = Math.sin(MOON_TILT * Math.PI / 180);
    for (let d = 0; d < 400; d += 0.7) {
        const m = moonAt(d);
        near(Math.hypot(...m), 1, 1e-9, 'unit');
        assert.ok(Math.abs(m[1]) <= limit + 1e-9, `day ${d}: ${m[1]}`);
    }
    const a = moonAt(0);
    const b = moonAt(27.3217);
    near(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], 1, 0.0005, 'back after a month');
});

test('The clock: a year a minute in the year view, a turn in 20 s in the day view; a new date starts from it', () => {
    assert.equal(ACCUMULATORS, 2);
    assert.deepEqual(PARAMS, ['day', 'view', 'moon', 'latitude', 'heat']);
    const year = [1, 0, 1, 35.7, 2];
    const day = [1, 1, 1, 35.7, 1];
    near(accumulate([0, 0], year, YEAR_SECONDS)[0], YEAR_DAYS, 1e-9, 'a year');
    assert.equal(accumulate([0, 0], year, YEAR_SECONDS)[1], 0);
    assert.deepEqual(accumulate([5, 0], day, DAY_SECONDS), [5, 1]);
    near(dayOf([YEAR_DAYS + 3, 0], year), 3, 1e-9, 'within one year');
    assert.deepEqual(rebase([40, 2.5], year, [172, 0, 1, 35.7, 2]), [0, 2.5]);
    assert.deepEqual(rebase([40, 2.5], year, [1, 1, 1, 35.7, 2]), [40, 2.5]);
    assert.deepEqual(clampValues([0, 0.7, -1, 120, 9]), [1, 1, 0, 90, 2]);
});

test('The readouts are the same for the same record, and the record fits the live codec (at most 12 numbers)', () => {
    const values = [180, 0, 1, 35.7, 2];
    const a = readings([0, 0], values);
    const b = readings([0, 0], values.slice());
    assert.deepEqual(a, b);
    near(a.daylight, 14.4, 0.05, 'Tokyo on 29 June');
    assert.deepEqual(a.seasons, ['summer', 'winter']);
    assert.ok(1 + ACCUMULATORS + PARAMS.length <= 12);
});

test('The panel\'s date slider follows the running clock in the year view, and a set date starts from itself', async() => {
    const {simShown} = await import('../../runtime/builtin/amd/src/exhibit.js');
    const orrery = await import('../../sim/orrery/amd/src/sim.js');
    const values = [1, 0, 1, 35.7, 2];
    // 100 days run on from 1 January: the slider reads 11 April (day 101), not the start day.
    assert.equal(simShown(orrery, [100, 0], values)[0], 101);
    // Past the end of the year it comes round again.
    assert.equal(simShown(orrery, [YEAR_DAYS + 9, 0], values)[0], 10);
    // The other parameters are shown as they are.
    assert.deepEqual(simShown(orrery, [100, 0], values).slice(1), values.slice(1));
    // Dragging the slider to 21 June sets the date there: the days run again from 0.
    const set = [172, 0, 1, 35.7, 2];
    assert.equal(simShown(orrery, rebase([100, 0], values, set), set)[0], 172);
});

test('A degree sign follows its number with no space; a unit in letters keeps its space', async() => {
    const {withUnit} = await import('../../runtime/builtin/amd/src/exhibitreadouts.js');
    assert.equal(withUnit(66.94, '°'), '66.9°');
    assert.equal(withUnit(35.7, '°'), '35.7°');
    assert.equal(withUnit(14.43, 'h'), '14.4 h');
    assert.equal(withUnit(342, 'W/m²'), '342 W/m²');
    assert.equal(withUnit(150.2, 'million km'), '150 million km');
    assert.equal(withUnit(12, ''), '12');
    assert.equal(withUnit('June 21', ''), 'June 21');
});
