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
    accumulate, rebase, dayOf, orbitAt, dayAt, seasonsAt, moonAt, earthAt, readings, SIDEREAL_DAY, gmst, earthBasis,
    surfacePoint, sunHeight, subsolar, moonBasis, moonFacing, viewpointAt, spinOf, SIZES,
    POLARIS, VIEW, FOLLOW, SYNODIC_MONTH, SIDEREAL_MONTH, MONTH_SECONDS, moonAge, solarGap, lunarGap,
    ECLIPSE, TURNS_PER_DAY, JUMP_DAYS, FAST, blurAngle, shownSpin, shadowLength, CORONA, PIN_STICK, SCP, SKY_LABELS, SKY_DISTANCE, labelSide, seasonEvent, skyDirection,
    basisQuaternion, PINLOCK, calendarYear, moonPlace, shadowSizes, lunarEclipseAt, lunarEclipseNear, nextLunarEclipse,
    LUNAR, act, ECLIPSE_LEAD, DATE_RANGE, deltaT, earthShadowAt, SOLAR, solarAt, solarEclipseNear,
    nextSolarEclipse, opening, goTo, groundShadowAt, projection, seasonMoments, seasonMarkers, AXIS_STUB,
    AXIS_LENGTH, sideBlocked} from '../../sim/orrery/amd/src/sim.js';
import {orthoMatrix, orthoHalfHeight, lensMatrix, lensAt, LENS_MS} from '../../runtime/builtin/amd/src/exhibitlens.js';
import {MAX_SIM} from '../../runtime/builtin/amd/src/live/codec.js';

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
    // The tilt is 5.14° on average; the Sun's pull rocks it by about a sixth of a degree.
    const limit = Math.sin((MOON_TILT + 0.25) * Math.PI / 180);
    for (let d = 0; d < 400; d += 0.7) {
        const m = moonAt(d);
        near(Math.hypot(...m), 1, 1e-9, 'unit');
        assert.ok(Math.abs(m[1]) <= limit + 1e-9, `day ${d}: ${m[1]}`);
    }
    const a = moonAt(0);
    const b = moonAt(27.3217);
    near(Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) * 180 / Math.PI, 0, 3, 'back after a month (within its wobble)');
});

test('The clock: a year a minute in the year view, a turn in 20 s in the day view; a new date starts from it', () => {
    assert.equal(ACCUMULATORS, 2);
    assert.deepEqual(PARAMS, ['day', 'view', 'moon', 'latitude', 'heat', 'longitude', 'follow', 'yearspin', 'pinlock',
        'shadows', 'diagram', 'seasons', 'axis']);
    const year = [1, 0, 1, 35.7, 2];
    const day = [1, 1, 1, 35.7, 1];
    near(accumulate([0, 0], year, YEAR_SECONDS)[0], YEAR_DAYS, 1e-9, 'a year');
    assert.equal(accumulate([0, 0], year, YEAR_SECONDS)[1], 0);
    assert.deepEqual(accumulate([5, 0], day, DAY_SECONDS), [5, 1]);
    near(dayOf([YEAR_DAYS + 3, 0], year), YEAR_DAYS + 3, 1e-9, 'running on into the next year');
    assert.deepEqual(rebase([40, 2.5], year, [172, 0, 1, 35.7, 2]), [0, 0]);
    // A new date is a day of the year shown: played on into 2027 (from day 365), back into 2025 (day -365).
    assert.deepEqual(rebase([400, 0], year, [172, 0, 1, 35.7, 2]), [365, 0]);
    assert.deepEqual(rebase([-20, 0], year, [172, 0, 1, 35.7, 2]), [-365, 0]);
    assert.deepEqual(rebase([40, 2.5], year, [1, 1, 1, 35.7, 2]), [40, 2.5]);
    assert.deepEqual(clampValues([0, 0.7, -1, 120, 9]), [1, 1, 0, 90, 2, 139.7, FOLLOW.rideEarth, 0, 0, 1, 0, 0, 0]);
    assert.deepEqual(clampValues([0, 0.7, -1, 120, 9, 200, 7, 0.6, 3, 0.7, 0.6, 2, -1]),
        [1, 1, 0, 90, 2, 180, 5, 1, 1, 1, 1, 1, 0]);
    assert.equal(clampValues([1, 2.2])[1], VIEW.month);
    // The month view: a synodic month a minute.
    near(accumulate([0, 0], [1, VIEW.month], MONTH_SECONDS)[0], SYNODIC_MONTH, 1e-9, 'a month a minute');
});

test('The readouts are the same for the same record, and the record fits the live codec (at most 16 numbers)', () => {
    const values = [180, 0, 1, 35.7, 2];
    const a = readings([0, 0], values);
    const b = readings([0, 0], values.slice());
    assert.deepEqual(a, b);
    near(a.daylight, 14.4, 0.05, 'Tokyo on 29 June');
    assert.deepEqual(a.seasons, ['summer', 'winter']);
    assert.ok(1 + ACCUMULATORS + PARAMS.length <= MAX_SIM);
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

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / Math.hypot(...a) / Math.hypot(...b)))) * 180 / Math.PI;
const wrap = (deg) => ((deg + 540) % 360) - 180;

test('the Earth turns to the true time: the Sun is overhead near longitude 0 at 12:00 UTC, near 180 at 00:00', () => {
    // The equation of time keeps the true subsolar longitude within about 4.1° of the mean (16.5 minutes of time).
    [10, 80, 172, 265, 356].forEach((day) => {
        near(wrap(subsolar(day + 0.5)[1]), 0, 4.2, `noon UTC, day ${day}`);
        near(Math.abs(wrap(subsolar(day)[1])), 180, 4.2, `midnight UTC, day ${day}`);
    });
    // Its latitude is the Sun's declination: the tropics at the solstices.
    near(subsolar(171.5)[0], OBLIQUITY, 0.05, 'June solstice');
    near(subsolar(354.5)[0], -OBLIQUITY, 0.05, 'December solstice');
    // Tokyo (139.7° E) has the Sun near overhead longitude at about 02:41 UTC (11:41 local mean time + the equation).
    near(wrap(subsolar(171 + 2.7 / 24)[1]), 139.7, 4.5, 'Tokyo at about 02:42 UTC');
    // The map keeps the pole on the axis, and the sidereal day is one turn.
    assert.deepEqual(earthBasis(10)[1], AXIS);
    near(wrap(gmst(10 + SIDEREAL_DAY) - gmst(10)), 0, 1e-4, 'one sidereal day, one turn');
    near(angle(surfacePoint(90, 0, 10), AXIS), 0, 1e-4, 'the North Pole on the axis');
});

test('the terminator: the Sun is on the horizon 90° from the subsolar point, and the day sweeps it across the map', () => {
    const d = 171 + 0.5;
    const [lat, lon] = subsolar(d);
    near(sunHeight(lat, lon, d), 90, 1e-6, 'overhead at the subsolar point');
    near(sunHeight(0, wrap(lon + 90), d), 0, 0.1, 'on the horizon 90° east on the equator (dusk)');
    near(sunHeight(0, wrap(lon - 90), d), 0, 0.1, 'on the horizon 90° west (dawn)');
    near(sunHeight(-lat, wrap(lon + 180), d), -90, 1e-6, 'straight down at the antipode');
    // In June the North Pole is lit all day and the South Pole dark.
    [0, 0.25, 0.5, 0.75].forEach((f) => {
        assert.ok(sunHeight(89, 0, 171 + f) > 0, 'midnight sun');
        assert.ok(sunHeight(-89, 0, 171 + f) < 0, 'polar night');
    });
    // Tokyo on 21 June: dark at 15:00 UTC (midnight), high at 03:00 UTC (noon): 90 − (35.7 − 23.44) ≈ 77.7°.
    assert.ok(sunHeight(35.7, 139.7, 171 + 15 / 24) < -20);
    near(sunHeight(35.7, 139.7, 171 + 2.7 / 24), 77.7, 1.2, 'Tokyo at noon on the solstice');
    // The day view: the time runs with the turns; the readouts give the time and the Sun's height at the pin.
    const values = [172, 1, 1, 35.7, 2, 139.7, 0];
    near(spinOf([0, 0.25], values), gmst(171 + 0.25 * SIDEREAL_DAY), 1e-6, 'a quarter turn on: the true spin');
    const r = readings([0, 2.7 / 24 / SIDEREAL_DAY], values);
    assert.equal(r.minutes, 162);
    near(r.sunnow, 77.7, 1.2, 'the readout at noon in Tokyo');
});

test('Year view held: the pin faces the Sun (noon at its longitude) on every date, or is at midnight', () => {
    [139.7, -74, 0, 151.2].forEach((lon) => {
        for (let t = 0; t < YEAR_DAYS; t += 7.3) {
            const values = [1, VIEW.year, 1, 35.7, 2, lon, 0, 1];
            const turn = spinOf([t, 0], values);
            const d = dayOf([t, 0], values);
            const under = subsolar(d, turn)[1];
            near(Math.abs(((under - lon + 540) % 360) - 180), 0, 1e-6, `the Sun over longitude ${lon} on day ${t}`);
            // The pin's Sun is at its noon height for the date: 90 − |latitude − declination|.
            near(sunHeight(35.7, lon, d, turn), 90 - Math.abs(35.7 - orbitAt(d).declination), 1e-4, 'noon height');
            const midnight = spinOf([t, 0], [1, VIEW.year, 1, 35.7, 2, lon, 0, 2]);
            const far = subsolar(d, midnight)[1];
            near(Math.abs(((far - lon + 360) % 360) - 180), 0, 1e-6, `midnight at longitude ${lon} on day ${t}`);
        }
    });
    // Tokyo and New York are not both at noon: Africa no longer always faces the Sun.
    const tokyo = subsolar(171, spinOf([170, 0], [1, VIEW.year, 1, 35.7, 2, 139.7, 0, 1]))[1];
    const york = subsolar(171, spinOf([170, 0], [1, VIEW.year, 1, 40.7, 2, -74, 0, 1]))[1];
    assert.ok(Math.abs(tokyo - york) > 100);
});

const RAD = Math.PI / 180;

test('Year view, true spin (the default): 366.26 turns a year, smeared by the angle turned each frame', () => {
    const values = [1, VIEW.year, 1, 35.7, 2, 139.7, 0, 0];
    assert.equal(clampValues([1, VIEW.year])[7], 0, 'the true spin by default');
    assert.equal(clampValues([1, VIEW.year])[6], FOLLOW.rideEarth, 'a fresh orrery opens riding with the Earth');
    // Play a whole year (a minute at 1x) in steps of 1/600 s and count the turns by the unwrapped spin.
    let acc = [0, 0];
    let last = spinOf(acc, values);
    let turns = 0;
    for (let i = 0; i < YEAR_SECONDS * 600; i++) {
        acc = accumulate(acc, values, 1 / 600);
        const now = spinOf(acc, values);
        turns += (((now - last) % 360) + 540) % 360 - 180;
        last = now;
    }
    near(turns / 360, YEAR_DAYS * TURNS_PER_DAY, 0.3, 'sidereal turns in a year');
    near(YEAR_DAYS * TURNS_PER_DAY, 366.24, 0.03, 'a year is one more turn than its days');
    near(spinOf([100.3, 0], values), gmst(dayOf([100.3, 0], values)), 1e-9, 'the true angle');
    // The blur per frame at 72 Hz: about 30 degrees at 1x, 120 at 4x, 7.6 at 0.25x (Month at 4x is about 10).
    const frame = (speed) => blurAngle(YEAR_DAYS * speed / YEAR_SECONDS / 72) / RAD;
    near(frame(1), 30.5, 0.3, 'blur at 1x');
    near(frame(4), 122, 1, 'blur at 4x');
    near(frame(0.25), 7.6, 0.1, 'blur at 0.25x');
    near(blurAngle(4 * SYNODIC_MONTH / MONTH_SECONDS / 72) / RAD, 9.9, 0.2, 'Month at 4x');
    assert.equal(blurAngle(0), 0, 'paused: sharp');
    assert.equal(blurAngle(JUMP_DAYS + 1), 0, 'a date moved by its slider: sharp');
    near(blurAngle(1.4), 2 * Math.PI, 1e-12, 'a whole turn at most');
    assert.ok(frame(1) > FAST / RAD, 'the pin\'s stick is hidden at a year a minute');
    // From the pin, too, the Earth is drawn at its true turn (the owner: no view may change the moment); a view locked
    // to the sky stands still while the ground whirls.
    const pinview = [1, VIEW.year, 1, 35.7, 2, 139.7, FOLLOW.pin, 0];
    near(shownSpin([50, 0], pinview), spinOf([50, 0], pinview), 1e-9, 'pin view: the true spin');
    near(shownSpin([50, 0], values), spinOf([50, 0], values), 1e-9, 'otherwise the true spin');
});

test('Month view: the Earth turns at its true rate against the Moon (sidereal day, sidereal and synodic months)', () => {
    const values = [1, VIEW.month, 1, 35.7, 2, 139.7, 0, 0];
    // Play the month view frame by frame (1/60 s) and count the Earth's turns by its unwrapped spin.
    const play = (seconds) => {
        let acc = [0, 0];
        let turns = 0;
        let last = spinOf(acc, values);
        const days = [dayOf(acc, values)];
        for (let i = 0; i < Math.round(seconds * 60); i++) {
            acc = accumulate(acc, values, 1 / 60);
            const now = spinOf(acc, values);
            turns += (((now - last) % 360) + 540) % 360 - 180;
            last = now;
            days.push(dayOf(acc, values));
        }
        return {turns: turns / 360, days: days};
    };
    // Per sidereal month: the period's days over the sidereal day.
    const lap = play(MONTH_SECONDS * SIDEREAL_MONTH / SYNODIC_MONTH);
    near(lap.turns, SIDEREAL_MONTH / SIDEREAL_DAY, 0.01, 'turns per sidereal month');
    // From one new Moon to the next (found from the Moon's age): turns = the days between over the sidereal day, and
    // the days are the synodic month (within the real months' spread of a few tenths of a day).
    const news = [];
    for (let d = 0.05; d < 70; d += 0.05) {
        if (moonAge(d) < moonAge(d - 0.05)) {
            news.push(d);
        }
    }
    assert.ok(news.length >= 2);
    near(news[1] - news[0], SYNODIC_MONTH, 0.6, 'new Moon to new Moon');
    const between = (news[1] - news[0]) / SIDEREAL_DAY;
    near(between, SYNODIC_MONTH / SIDEREAL_DAY, 0.6, 'about 29.6 turns from new Moon to new Moon');
    // At 1×, half a turn a second or so (not too fast to read).
    const second = play(1);
    assert.ok(second.turns > 0.4 && second.turns < 0.6, `turns a second: ${second.turns}`);
});

test('The Moon\'s phases and eclipses fall on their real 2026 dates', () => {
    // New Moon 18 January 2026 19:52 UTC; full Moon 3 January 10:03 UTC.
    assert.ok(Math.min(moonAge(17.83), SYNODIC_MONTH - moonAge(17.83)) < 0.5, `age at new Moon: ${moonAge(17.83)}`);
    near(moonAge(2.42), SYNODIC_MONTH / 2, 0.6, 'full Moon');
    // Total lunar eclipse 3 March 2026, greatest 11:34:52 TD; total solar eclipse 12 August 2026, greatest 17:47:05 TD
    // (NASA, https://eclipse.gsfc.nasa.gov/LEdecade/LEdecade2021.html and .../SEdecade/SEdecade2021.html, read
    // 2026-12-13). TD − UT is about 69 s, so 11:33:43 and 17:45:56 UT: days 61.4818 and 223.7402.
    assert.ok(lunarGap(61.4818) < ECLIPSE.umbra - ECLIPSE.moon + 0.002, `in the umbra: ${lunarGap(61.4818)}`);
    assert.ok(solarGap(223.7402) < ECLIPSE.discs + ECLIPSE.parallax, `the Moon over the Sun: ${solarGap(223.7402)}`);
    // No eclipse at the January new Moon or the January full Moon.
    assert.ok(solarGap(17.83) > ECLIPSE.discs + ECLIPSE.parallax, 'no solar eclipse in January');
    assert.ok(lunarGap(2.42) > ECLIPSE.penumbra + ECLIPSE.moon, 'no lunar eclipse in January');
});

test('the Moon is tidally locked: the same face looks at the Earth all orbit, so it turns once per orbit', () => {
    const start = moonBasis(0)[0];
    let turned = 0;
    let last = start;
    for (let d = 0; d <= 27.32; d += 0.25) {
        const [x, y, z] = moonBasis(d);
        near(moonFacing(d), 0, 1e-6, `the near side faces the Earth on day ${d}`);
        const toEarth = moonAt(d).map((c) => -c);
        near(angle(x, toEarth), 0, 1e-4, 'its map\'s longitude 0 points at the Earth');
        near(dot(x, y), 0, 1e-9, 'square');
        near(dot(y, z), 0, 1e-9, 'square');
        // The far side (longitude 180°) points away from the Earth.
        near(angle(x.map((c) => -c), toEarth), 180, 1e-4, 'the far side away');
        turned += angle(last, x);
        last = x;
    }
    near(turned, 360, 8, 'one turn in a sidereal month');
});

test('follow views: carried beside the Earth, near the Sun, or at the pin; free flight carries nowhere', () => {
    const year = [172, 0, 1, 35.7, 2, 139.7];
    assert.equal(viewpointAt([0, 0], year.concat([0])), null);
    assert.equal(viewpointAt([0, 0], year).kind, FOLLOW.rideEarth, 'with no follow of its own it rides with the Earth');
    const e = earthAt(orbitAt(171));
    const ride = viewpointAt([0, 0], year.concat([1]));
    assert.equal(ride.kind, 1);
    assert.deepEqual(ride.look, e);
    const away = Math.hypot(...ride.position.map((c, i) => c - e[i]));
    assert.ok(away > SIZES.moonOrbit && away < 4.5, `outside the Moon's orbit, close by: ${away}`);
    assert.ok(Math.hypot(...ride.position) < Math.hypot(...e), 'on the sunny side');
    // Carried along: a later date moves the eyes with the Earth.
    const later = viewpointAt([30, 0], year.concat([1]));
    const e2 = earthAt(orbitAt(201));
    near(Math.hypot(...later.position.map((c, i) => c - e2[i])), away, 1e-9, 'the same distance from the Earth');
    assert.equal(ride.orbit, true);
    assert.deepEqual(ride.anchor, e);
    // Riding with the Moon: carried round with it, looking at it.
    const moon = viewpointAt([0, 0], year.concat([FOLLOW.rideMoon]));
    const mc = e.map((c, i) => c + moonAt(171)[i] * SIZES.moonOrbit);
    assert.deepEqual(moon.anchor, mc);
    assert.deepEqual(moon.look, mc);
    assert.equal(moon.orbit, true);
    // Watching the Moon from the Earth: just off the Earth on the Moon's side, the gaze on the Moon through a month.
    for (let t = 0; t < 30; t += 1.5) {
        const watch = viewpointAt([t, 0], [172, VIEW.month, 1, 35.7, 2, 139.7, FOLLOW.watchMoon]);
        const d = dayOf([t, 0], [172, VIEW.month]);
        const here = earthAt(orbitAt(d));
        const m = moonAt(d);
        const toMoon = here.map((c, i) => c + m[i] * SIZES.moonOrbit);
        near(Math.hypot(...watch.look.map((c, i) => c - toMoon[i])), 0, 1e-9, 'looks at the Moon');
        near(Math.hypot(...watch.position.map((c, i) => c - here[i])), SIZES.earth + 0.12, 1e-9, 'just off the Earth');
        assert.equal(watch.marker, true);
    }
    const sun = viewpointAt([0, 0], year.concat([FOLLOW.sun]));
    near(Math.hypot(...sun.position.map((c, i) => c - e[i])), Math.hypot(4, 0.3), 1e-9, '4 m sunward of the Earth');
    assert.ok(Math.hypot(...sun.position) < Math.hypot(...e) - 3.9, 'between the Sun and the Earth');
    assert.deepEqual(sun.look, e);
    // At the pin (day view), morning, noon and evening in Tokyo: eyes 5 cm over the ground beside the stick, the
    // ground's vertical as up (a level horizon), the stick in view and, while the Sun is low, the Sun too.
    const pinAt = (utc) => {
        const acc = [0, (utc / 24 - 0) / SIDEREAL_DAY];
        const vp = viewpointAt(acc, [173, 1, 1, 35.7, 2, 139.7, FOLLOW.pin]);
        const d = 172 + utc / 24;
        const earth = earthAt(orbitAt(d));
        const ground = surfacePoint(35.7, 139.7, d);
        const pin = earth.map((c, i) => c + ground[i] * SIZES.earth);
        const gaze = vp.look.map((c, i) => c - vp.position[i]);
        const stick = pin.map((c, i) => c + ground[i] * PIN_STICK / 2 - vp.position[i]);
        const radial = vp.position.map((c, i) => c - earth[i]);
        return {vp, gaze, stick, radial, sun: vp.position.map((c) => -c), height: sunHeight(35.7, 139.7, d)};
    };
    [22, 3, 8.5].forEach((utc) => {
        const p = pinAt(utc);
        assert.equal(p.vp.kind, FOLLOW.pin);
        near(Math.hypot(...p.radial), SIZES.earth + 0.05, 1e-9, 'eyes 5 cm over the ground');
        near(angle(p.vp.up, p.radial), 0, 1e-4, 'up is the ground\'s vertical');
        assert.ok(angle(p.gaze, p.stick) <= 30.001, `the stick in view at ${utc}:00 UTC`);
        // Where the Sun and the stick fall in a 70° (vertical) view 1.6 times as wide: the low Sun in the picture, the
        // stick's top and foot as well.
        const f = p.gaze.map((c) => c / Math.hypot(...p.gaze));
        const right = [f[1] * p.vp.up[2] - f[2] * p.vp.up[1], f[2] * p.vp.up[0] - f[0] * p.vp.up[2],
            f[0] * p.vp.up[1] - f[1] * p.vp.up[0]];
        const r = right.map((c) => c / Math.hypot(...right));
        const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        const inFrame = (to) => {
            const z = dot(to, f);
            return z > 0 && Math.abs(Math.atan2(dot(to, r), z)) < 47 * Math.PI / 180
                && Math.abs(Math.atan2(dot(to, u), z)) < 34 * Math.PI / 180;
        };
        assert.ok(inFrame(p.stick), `the stick in the picture at ${utc}:00 UTC`);
        if (p.height > 0 && p.height < 35) {
            assert.ok(inFrame(p.sun), `the low Sun in the picture at ${utc}:00 UTC (height ${p.height})`);
        }
    });
    // At 15:00 UTC (midnight in Tokyo) the view does not face the Sun.
    const night = pinAt(15);
    assert.ok(angle(night.gaze, night.sun) > 90, 'at midnight it does not face the Sun');
    // Polaris is the axis's direction, within its 0.74° from the pole.
    near(angle(POLARIS, AXIS), 0.74, 0.1, 'Polaris and the pole');
});

test('From the pin: the stick\'s shadow is long when the Sun is low and short at noon, never off the globe\'s near side', () => {
    const at = (degrees) => shadowLength(Math.sin(degrees * RAD));
    near(at(30), PIN_STICK / Math.tan(30 * RAD), 1e-9, 'the stick over the tangent of the Sun\'s height');
    near(at(77.4), 0.004, 0.0005, 'short at Tokyo\'s June noon');
    assert.ok(at(10) > 5 * at(60), 'long in the morning and evening');
    assert.ok(at(10) > 5 * PIN_STICK, 'five times the stick when the Sun is 10 degrees up');
    near(at(1), SIZES.earth / 2, 1e-12, 'at most half the globe\'s radius');
    assert.equal(shadowLength(-0.1), 0, 'none at night');
});

test('At the 12 August 2026 eclipse the Sun\'s corona reaches past the Moon\'s disc, seen from the walking eye', () => {
    const d = 223.7402;
    const e = earthAt(orbitAt(d));
    const m = moonAt(d).map((c, i) => e[i] + c * SIZES.moonOrbit);
    const toSun = m.map((c) => -c);
    const k = Math.hypot(...toSun);
    // Eyes behind the Moon on the line from the Sun, where its disc covers the Sun's face (within about 1.4 m; picture
    // 27's walker stood 1 m back).
    [0.8, 1, 1.3].forEach((back) => {
        const eye = m.map((c, i) => c - toSun[i] / k * back);
        const moonR = Math.asin(SIZES.moon / back);
        const sunR = Math.asin(SIZES.sun / Math.hypot(...eye));
        assert.ok(moonR > sunR, `the Moon covers the Sun's face from ${back} m`);
        assert.ok(Math.atan(CORONA * SIZES.sun / Math.hypot(...eye)) > moonR * 1.3, `the corona shows round it from ${back} m`);
    });
});

test('The sky at infinity: Polaris and the south celestial pole lie along the Earth\'s axis from anywhere in the room', () => {
    const angle = (a, b) => Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2])
        / Math.hypot(...a) / Math.hypot(...b))) / RAD;
    const signed = (a, b) => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2])
        / Math.hypot(...a) / Math.hypot(...b))) / RAD;
    near(signed(SCP, AXIS.map((c) => -c)), 0, 0.01, 'the south pole is the axis the other way');
    near(signed(POLARIS, AXIS), 0.74, 0.05, 'Polaris is 0.74 degrees from the pole, as in the real sky');
    const e = earthAt(orbitAt(171));
    const pin = surfacePoint(35.7, 139.7, 171).map((c, i) => e[i] + c * SIZES.earth);
    // The start, beside the Earth and at the pin: the sky is centred on the eye, so the pole's point on it is the eye
    // plus the axis direction (and the axis line, drawn through the Earth, runs towards it).
    [[0, 0, 18], e.map((c, i) => c + [0, 0.3, 2.5][i]), pin].forEach((eye, k) => {
        const north = AXIS.map((c, i) => eye[i] + c * SKY_DISTANCE);
        const south = SCP.map((c, i) => eye[i] + c * SKY_DISTANCE);
        assert.ok(signed(north.map((c, i) => c - eye[i]), AXIS) < 0.5, `the north pole along the axis from eye ${k}`);
        assert.ok(signed(south.map((c, i) => c - eye[i]), AXIS.map((c) => -c)) < 0.5, `the south pole from eye ${k}`);
    });
    // Without it (a sky round the room's centre) the pole would be well off the axis from beside the Earth.
    const beside = e.map((c, i) => c + [0, 0.3, 2.5][i]);
    assert.ok(angle(AXIS.map((c, i) => c * 20 - beside[i]), AXIS) > 20, 'a sky round the room was off by tens of degrees');
    // The labels sit beside what they name, clear of it: 3 to 7 degrees off.
    const cross = [-0.5002, -0.7658, 0.4042];
    const pointers = [-0.3992, -0.6871, 0.6071];
    [[SKY_LABELS.scp, SCP], [SKY_LABELS.crux, cross], [SKY_LABELS.pointers, pointers]].forEach(([label, star]) => {
        const off = signed(label, star);
        assert.ok(off > 3 && off < 7, `a label ${off.toFixed(1)} degrees from what it names`);
    });
});

test('Seen from the Sun while playing, the Earth\'s label keeps its side: no flicker (WCAG 2.3.1, at most 3 changes a second)', () => {
    const values = [172, VIEW.month, 1, 35.7, 0, 139.7, FOLLOW.sun, 0];
    let acc = [0, 0];
    let state = {};
    let changes = 0;
    let flips = 0;
    let last = null;
    const dt = 1 / 72;
    for (let i = 0; i < 720; i++) {
        acc = accumulate(acc, values, dt);
        const view = viewpointAt(acc, values);
        const e = earthAt(orbitAt(dayOf(acc, values)));
        // The label's place: above the Earth (lift), as the viewer draws it.
        const at = [e[0], e[1] + 0.5, e[2]];
        const before = state.target;
        state = labelSide(state, view.position.map((c, k) => c - at[k]), at.map((c) => -c), [0, 1, 0], dt);
        if (before !== undefined && state.target !== before) {
            changes++;
        }
        if (last !== null && Math.abs(state.shown - last) > 0.25) {
            flips++;
        }
        last = state.shown;
    }
    assert.ok(changes <= 1, `the side changed ${changes} times in 10 s`);
    assert.equal(flips, 0, 'never jumps: it slides');
});

test('The 2026 equinoxes and solstices fall at their real times (USNO: 20 Mar 14:46, 21 Jun 08:24, 23 Sep 00:05, 21 Dec 20:50 UT)', () => {
    const real = [78 + (14 + 46 / 60) / 24, 171 + (8 + 24 / 60) / 24, 265 + (0 + 5 / 60) / 24, 354 + (20 + 50 / 60) / 24];
    real.forEach((day, k) => {
        // Where the Sun's longitude crosses k × 90 degrees, by bisection a few days either side.
        let lo = day - 3;
        let hi = day + 3;
        const past = (d) => ((orbitAt(d).longitude - k * 90 + 540) % 360) - 180 >= 0;
        for (let i = 0; i < 50; i++) {
            const mid = (lo + hi) / 2;
            if (past(mid)) {
                hi = mid;
            } else {
                lo = mid;
            }
        }
        assert.ok(Math.abs(lo - day) < 0.05, `event ${k} at day ${lo.toFixed(3)}, really ${day.toFixed(3)}`);
    });
});

test('On the solstice and equinox days the label names the event, judged by the shown time\'s calendar day', () => {
    assert.equal(seasonEvent(171.1), 1, 'the June solstice day, before the moment');
    assert.equal(seasonEvent(171.9), 1, 'the June solstice day, after it');
    assert.equal(seasonEvent(170.9), null);
    assert.equal(seasonEvent(172.1), null);
    assert.equal(seasonEvent(78.2), 0);
    assert.equal(seasonEvent(265.5), 2);
    assert.equal(seasonEvent(354.5), 3);
    // 2027: 22 December (02:42 UT), day 720.
    assert.equal(seasonEvent(720.5), 3, 'the next year too');
    assert.equal(seasonEvent(719.5), null);
});

test('The date label keeps clear of the sky\'s labels: a covered place is passed over, by the same slow, smooth moves', () => {
    // The Sun to the eye's left, so its own side is the right (1).
    const toEye = [0, 0, 5];
    const toSun = [-10, 0, 0];
    const up = [0, 1, 0];
    let state = labelSide({}, toEye, toSun, up, 0);
    assert.equal(state.target, 1, 'away from the Sun');
    state = labelSide({}, toEye, toSun, up, 0, {1: true});
    assert.equal(state.target, -1, 'its side covered: the other side');
    state = labelSide({}, toEye, toSun, up, 0, {1: true, '-1': true});
    assert.equal(state.target, 0, 'both sides covered: above');
    state = labelSide({}, toEye, toSun, up, 0, {1: true, '-1': true, 0: true});
    assert.equal(state.target, 2, 'and below');
    // Moving there: not at once, held for a second, then sliding.
    let s = labelSide({}, toEye, toSun, up, 0);
    let jumps = 0;
    let last = [s.shown, s.shownY];
    for (let i = 0; i < 2 * 72; i++) {
        s = labelSide(s, toEye, toSun, up, 1 / 72, {1: true, '-1': true});
        if (Math.hypot(s.shown - last[0], s.shownY - last[1]) > 0.1) {
            jumps++;
        }
        last = [s.shown, s.shownY];
    }
    assert.equal(s.target, 0);
    near(s.shownY, 1, 1e-9, 'above, after the hold and the slide');
    assert.equal(jumps, 0);
});

test('Polaris\'s label sits below its ring along the sky, clear of it', () => {
    const d = skyDirection(POLARIS, 5.5);
    const p = POLARIS.map((c) => c / Math.hypot(...POLARIS));
    const off = Math.acos(Math.min(1, d[0] * p[0] + d[1] * p[1] + d[2] * p[2])) / RAD;
    near(off, 5.5, 1e-6, 'its angle from the star');
    assert.ok(d[1] < POLARIS[1], 'lower on the sky');
    near(Math.hypot(...d), 1, 1e-9);
});

test('Played backwards: a month at -1x takes the date and the Moon\'s age back a month; there and back is where it began', () => {
    const values = [10, VIEW.month, 1, 35.7, 0, 139.7, FOLLOW.rideEarth, 0];
    const start = [0, 0];
    // MONTH_SECONDS of the clock at -1x: a synodic month back, from 10 January 2026 into December 2025.
    const back = accumulate(start, values, -MONTH_SECONDS);
    near(dayOf(back, values), 9 - SYNODIC_MONTH, 1e-9, 'the date a month back, across the year\'s start');
    assert.equal(calendarYear(dayOf(back, values)).year, 2025);
    near(readings(back, values).moonage, readings(start, values).moonage, 0.6, 'the same phase a month back, in 2025');
    // From 10 May as well.
    const may = values.slice();
    may[0] = 130;
    near(readings(accumulate(start, may, -MONTH_SECONDS), may).moonage, readings(start, may).moonage, 0.6,
        'the same phase, a month back');
    // Half a month back: the Moon's age half a synodic month less (round the month).
    const half = accumulate(start, may, -MONTH_SECONDS / 2);
    const ageNow = readings(start, may).moonage;
    const ageHalf = readings(half, may).moonage;
    near(((ageNow - ageHalf) % SYNODIC_MONTH + SYNODIC_MONTH) % SYNODIC_MONTH, SYNODIC_MONTH / 2, 1.5,
        'half a month younger (the true Moon: its speed varies along its orbit)');
    // Forwards then backwards for the same time, in each view: back where it began.
    [VIEW.year, VIEW.day, VIEW.month].forEach((view) => {
        const v = values.slice();
        v[1] = view;
        const there = accumulate(start, v, 37.5);
        const again = accumulate(there, v, -37.5);
        near(again[0], start[0], 1e-9, `the days, view ${view}`);
        near(again[1], start[1], 1e-9, `the turns, view ${view}`);
    });
    // In the year view, backwards and across 1 January.
    near(dayOf(accumulate(start, [3, VIEW.year, 1, 35.7, 0, 139.7, 1, 0], -YEAR_SECONDS * 5 / YEAR_DAYS), [3, VIEW.year, 1, 35.7,
        0, 139.7, 1, 0]), -3, 1e-9, 'five days back from 3 January: 29 December 2025');
    // The spin's blur is the same each way, and none while paused.
    assert.equal(blurAngle(0), 0, 'paused: no blur');
    near(blurAngle(-0.2), blurAngle(0.2), 1e-12, 'the same smear played backwards');
});

test('From the pin the view is held on the Earth: its turn as a quaternion, 360.99 degrees a solar day, locked to the sky by default', () => {
    // A quaternion's turn of a vector.
    const turned = ([x, y, z, w], v) => {
        const t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
        return [v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2],
            v[2] + w * t[2] + x * t[1] - y * t[0]];
    };
    [0, 37.5, 123.4, 200, 359.9].forEach((turn) => {
        const b = earthBasis(171.3, turn);
        const q = basisQuaternion(b);
        near(Math.hypot(...q), 1, 1e-12, 'a unit quaternion');
        [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((axis, i) => {
            const got = turned(q, axis);
            near(Math.hypot(...got.map((c, k) => c - b[i][k])), 0, 1e-9, `the room's axis ${i} goes to the Earth's at ${turn}`);
        });
    });
    const values = (lock) => [173, VIEW.day, 1, 35.7, 2, 139.7, FOLLOW.pin, 0, lock];
    assert.equal(clampValues(values(undefined).slice(0, 8))[8], PINLOCK.sky, 'an older record: locked to the sky');
    assert.equal(clampValues(values(1))[8], PINLOCK.earth);
    // The day view turns the Earth once in DAY_SECONDS (a sidereal day), so a quarter of a solar day (from noon to noon)
    // turns it, and a view locked to it, by a quarter of 360.9856 degrees.
    const acc = [0, 0.1];
    const a = viewpointAt(acc, values(PINLOCK.earth));
    const b = viewpointAt(accumulate(acc, values(PINLOCK.earth), DAY_SECONDS * TURNS_PER_DAY / 4), values(PINLOCK.earth));
    assert.equal(a.body.lock, PINLOCK.earth);
    assert.equal(viewpointAt(acc, values(PINLOCK.sky)).body.lock, PINLOCK.sky);
    const relative = Math.abs(a.body.turn[0] * b.body.turn[0] + a.body.turn[1] * b.body.turn[1]
        + a.body.turn[2] * b.body.turn[2] + a.body.turn[3] * b.body.turn[3]);
    near(2 * Math.acos(Math.min(1, relative)) * 180 / Math.PI, 360.98564736629 / 4, 1e-4, 'a quarter day\'s turn');
    assert.deepEqual(a.body.centre, earthAt(orbitAt(dayOf(acc, values(0)))), 'held on the Earth\'s centre');
    // The other follow views are not held on a body.
    [FOLLOW.rideEarth, FOLLOW.rideMoon, FOLLOW.sun, FOLLOW.watchMoon].forEach((follow) => {
        assert.equal(viewpointAt(acc, [173, VIEW.day, 1, 35.7, 2, 139.7, follow, 0, 0]).body, undefined);
    });
});

test('The date runs on past 1 January both ways: the year shows, and the Moon\'s phase and the spin go on unbroken', async() => {
    const {simShown} = await import('../../runtime/builtin/amd/src/exhibit.js');
    const orrery = await import('../../sim/orrery/amd/src/sim.js');
    // The calendar: 2026 is days 0 to 364, 2027 from 365, 2025 from -365; 2028 is a leap year.
    assert.deepEqual(calendarYear(0), {year: 2026, start: 0, day: 1});
    assert.deepEqual(calendarYear(364.9), {year: 2026, start: 0, day: 365});
    assert.deepEqual(calendarYear(365.2), {year: 2027, start: 365, day: 1});
    assert.deepEqual(calendarYear(-0.1), {year: 2025, start: -365, day: 365});
    assert.deepEqual(calendarYear(365 + 365 + 365.5), {year: 2028, start: 730, day: 366});
    // Play the month view across 1 January 2027 forwards, and across 1 January 2026 backwards, a frame at a time: the
    // Moon's age moves on by the frame's share of a month (minus a whole month at a new Moon), never jumping.
    [[355, 1], [10, -1]].forEach(([from, way]) => {
        const values = [from, VIEW.month, 1, 35.7, 0, 139.7, FOLLOW.rideEarth, 0, 0];
        let acc = [0, 0];
        let age = moonAge(dayOf(acc, values));
        let worst = 0;
        let crossed = false;
        const first = calendarYear(dayOf(acc, values)).year;
        for (let i = 0; i < MONTH_SECONDS * 60 / 2; i++) {
            acc = accumulate(acc, values, way / 60);
            const now = moonAge(dayOf(acc, values));
            let step = now - age;
            step -= Math.round(step / SYNODIC_MONTH) * SYNODIC_MONTH;
            worst = Math.max(worst, Math.abs(step - way * SYNODIC_MONTH / MONTH_SECONDS / 60));
            age = now;
            crossed = crossed || calendarYear(dayOf(acc, values)).year !== first;
        }
        assert.ok(crossed, `the year changed (${way > 0 ? 'forwards' : 'backwards'})`);
        assert.ok(worst < 0.003, `the Moon's phase unbroken across 1 January (worst ${worst} days a frame)`);
    });
    // The Earth's turn the same just before and after midnight on 31 December (no jump in the spin).
    const v = [365, VIEW.year, 1, 35.7, 0, 139.7, FOLLOW.rideEarth, 0, 0];
    const before = spinOf([0.9999, 0], v);
    const after = spinOf([1.0001, 0], v);
    const turned = ((after - before) % 360 + 360) % 360;
    near(turned, 0.0002 * 360.9856, 1e-3, 'the Earth turns on through midnight into 2027');
    // The shown date control: a day of the year it is in.
    assert.equal(simShown(orrery, [1, 0], v)[0], 1, '1 January 2027 shows day 1');
});

/**
 * A moment as days after 1 January 2026 00:00 UTC.
 *
 * @param {number} y Year.
 * @param {number} mo Month (1-12).
 * @param {number} d Day.
 * @param {string} hms 'hh:mm:ss' UTC.
 * @returns {number}
 */
const utc = (y, mo, d, hms) => {
    const [h, m, sec] = hms.split(':').map(Number);
    return (Date.UTC(y, mo - 1, d, h, m, sec) - Date.UTC(2026, 0, 1)) / 86400000;
};

// NASA's figures, read from F. Espenak's plots (eclipse.gsfc.nasa.gov/LEplot/LEplot2001/LE2026Mar03T.pdf and
// LE2027Feb20N.pdf, contacts in UT, Danjon's rule); the Moon's horizontal parallax at greatest eclipse from the same.
test('The total lunar eclipse of 3 March 2026: all seven contacts within a minute and a half of NASA\'s, its magnitudes', () => {
    const e = lunarEclipseNear(utc(2026, 3, 3, '11:33:37'));
    assert.equal(e.kind, LUNAR.total);
    const nasa = {P1: '08:44:22', U1: '09:50:00', U2: '11:04:26', U3: '12:02:45', U4: '13:17:10', P4: '14:22:59'};
    Object.entries(nasa).forEach(([k, hms]) => near(e.contacts[k] * 1440, utc(2026, 3, 3, hms) * 1440, 1.5, k + ' (min)'));
    near(e.greatest * 1440, utc(2026, 3, 3, '11:33:37') * 1440, 1.5, 'greatest (min)');
    near(e.umbral, 1.1507, 0.01, 'umbral magnitude');
    near(e.penumbral, 2.1838, 0.01, 'penumbral magnitude');
    // The Moon's distance: horizontal parallax 57\' 18.7".
    near(Math.asin(6378.14 / moonPlace(e.greatest).distance) * 180 / Math.PI * 60, 57 + 18.7 / 60, 0.05, 'parallax (arcmin)');
    // In the umbra at greatest, red; out of it before U1; in the penumbra only between P1 and U1.
    assert.equal(lunarEclipseAt(e.greatest).kind, LUNAR.total);
    assert.equal(lunarEclipseAt(e.contacts.U1 - 0.01).kind, LUNAR.penumbral);
    assert.equal(lunarEclipseAt(e.contacts.P1 - 0.01).kind, LUNAR.none);
});

test('The penumbral lunar eclipse of 20 February 2027: P1 and P4 within a minute of NASA\'s, never in the umbra', () => {
    const e = lunarEclipseNear(utc(2027, 2, 20, '23:12:50'));
    assert.equal(e.kind, LUNAR.penumbral);
    near(e.contacts.P1 * 1440, utc(2027, 2, 20, '21:12:20') * 1440, 1, 'P1 (min)');
    near(e.greatest * 1440, utc(2027, 2, 20, '23:12:50') * 1440, 1, 'greatest (min)');
    near(e.contacts.P4 * 1440, utc(2027, 2, 21, '01:13:19') * 1440, 1, 'P4 (min)');
    ['U1', 'U2', 'U3', 'U4'].forEach((k) => assert.equal(e.contacts[k], null, k));
    near(e.penumbral, 0.9266, 0.01, 'penumbral magnitude');
    near(e.umbral, -0.0569, 0.01, 'umbral magnitude');
    near(Math.asin(6378.14 / moonPlace(e.greatest).distance) * 180 / Math.PI * 60, 60 + 21.5 / 60, 0.05, 'parallax (arcmin)');
});

test('"Next lunar eclipse" goes to an hour before the next one begins, in the day view, the Moon and its shadow shown', () => {
    const values = [1, VIEW.year, 0, 35.7, 2, 139.7, FOLLOW.rideEarth, 0, 0];
    const first = act('nexteclipse', [0, 0], values);
    const march = lunarEclipseNear(utc(2026, 3, 3, '11:33:37'));
    near(dayOf(first.acc, first.values) * 86400, (march.contacts.P1 - ECLIPSE_LEAD) * 86400, 1, 'an hour before P1 (s)');
    assert.equal(first.values[0], 62, 'the date control: 3 March');
    assert.deepEqual([first.values[1], first.values[2], first.values[9]], [VIEW.day, 1, 1]);
    assert.deepEqual(first.values.slice(3, 9), values.slice(3, 9), 'the rest as it was');
    // Again: the one after (the partial eclipse of 28 August 2026), not the same one.
    const second = act('nexteclipse', first.acc, first.values);
    const next = nextLunarEclipse(march.contacts.P4);
    near(dayOf(second.acc, second.values), next.contacts.P1 - ECLIPSE_LEAD, 1e-6, 'the next one');
    assert.equal(calendarYear(next.greatest).day, 240);
    assert.equal(next.kind, LUNAR.partial);
    // Backwards from April 2026: 3 March.
    near(nextLunarEclipse(100, -1).greatest, march.greatest, 1e-6, 'the last one before');
    assert.equal(act('other', [0, 0], values), null);
    // Shadow sizes at the Moon on 3 March 2026 (NASA: umbra radius 0.6983 deg, penumbra 1.2361 deg).
    const sizes = shadowSizes(march.greatest);
    near(sizes.umbra * 180 / Math.PI, 0.6983, 0.002, 'umbra radius (deg)');
    near(sizes.penumbra * 180 / Math.PI, 1.2361, 0.002, 'penumbra radius (deg)');
});

// NASA's Five Millennium Canon (F. Espenak, eclipse.gsfc.nasa.gov/LEcat5/LE1801-1900.html ... LE2101-2200.html and
// SEcat5/SE1801-1900.html ... SE2101-2200.html, read 2026-12-13): the first lunar and the first solar eclipse of each
// decade, [year, month, day, TD of greatest eclipse, ΔT (s), type]. Every one of the 1873 in those pages was checked
// the same way on 2026-12-13: the greatest moment within 1.1 min of NASA's; three borderline lunar types differ (umbral
// magnitudes within 0.006 of 0 or 1: 1856 Oct 13, 1890 Nov 26, 2155 Sep 11).
const NASA_LUNAR = [
    [1801, 3, 30, '05:24:05', 13, 'T+'], [1810, 3, 21, '02:54:49', 12, 'N'], [1820, 3, 29, '18:42:43', 12, 'P'],
    [1830, 3, 9, '13:42:57', 7, 'T-'], [1840, 2, 17, '14:02:34', 5, 'P'], [1850, 1, 28, '01:06:06', 7, 'N'],
    [1860, 2, 7, '02:29:45', 8, 'P'], [1870, 1, 17, '14:46:33', 1, 'T-'], [1880, 6, 22, '13:50:27', -5, 'T'],
    [1890, 1, 6, '05:21:26', -6, 'N'], [1900, 6, 13, '03:27:37', -2, 'Nx'], [1910, 5, 24, '05:34:16', 11, 'T'],
    [1920, 5, 3, '01:51:08', 21, 'T'], [1930, 4, 13, '05:58:54', 24, 'P'], [1940, 3, 23, '19:48:19', 24, 'N'],
    [1950, 4, 2, '20:44:34', 29, 'T'], [1960, 3, 13, '08:28:21', 33, 'T-'], [1970, 2, 21, '08:30:43', 40, 'P'],
    [1980, 3, 1, '20:46:03', 51, 'N'], [1990, 2, 9, '19:12:02', 57, 'T'], [2000, 1, 21, '04:44:34', 64, 'T'],
    [2010, 6, 26, '11:39:34', 67, 'P'], [2020, 1, 10, '19:11:11', 72, 'N'], [2030, 6, 15, '18:34:34', 78, 'P'],
    [2040, 5, 26, '11:46:22', 85, 'T-'], [2050, 5, 6, '22:32:02', 94, 'T'], [2060, 4, 15, '21:37:04', 114, 'N'],
    [2070, 4, 25, '09:21:24', 135, 'Nx'], [2080, 4, 4, '11:23:38', 157, 'T'], [2090, 3, 15, '23:48:31', 180, 'T'],
    [2100, 2, 24, '15:05:11', 203, 'N'], [2110, 3, 6, '13:37:20', 227, 'N'], [2120, 2, 14, '15:17:20', 251, 'T'],
    [2130, 1, 24, '09:10:19', 276, 'P'], [2140, 1, 4, '09:55:16', 302, 'N'], [2150, 1, 13, '08:31:35', 328, 'P'],
    [2160, 6, 18, '19:10:10', 350, 'P'], [2170, 5, 30, '00:55:17', 372, 'T+'], [2180, 5, 9, '16:05:58', 395, 'P'],
    [2190, 4, 20, '08:03:22', 418, 'N'], [2200, 4, 30, '04:44:34', 442, 'P']];
const NASA_SOLAR = [
    [1801, 3, 14, '15:45:35', 13, 'P'], [1810, 4, 4, '01:41:19', 12, 'A'], [1820, 3, 14, '13:37:15', 12, 'T'],
    [1830, 2, 23, '05:04:13', 7, 'P'], [1840, 3, 4, '03:58:22', 5, 'A'], [1850, 2, 12, '06:29:37', 7, 'A'],
    [1860, 1, 23, '00:27:31', 8, 'A'], [1870, 1, 31, '15:26:25', 1, 'P'], [1880, 1, 11, '22:34:25', -5, 'T'],
    [1890, 6, 17, '09:55:05', -6, 'A'], [1900, 5, 28, '14:53:56', -2, 'T'], [1910, 5, 9, '05:42:13', 11, 'T'],
    [1920, 5, 18, '06:14:55', 21, 'P'], [1930, 4, 28, '19:03:34', 24, 'H'], [1940, 4, 7, '20:21:21', 24, 'A'],
    [1950, 3, 18, '15:32:01', 29, 'A-'], [1960, 3, 27, '07:25:07', 33, 'P'], [1970, 3, 7, '17:38:30', 40, 'T'],
    [1980, 2, 16, '08:54:01', 51, 'T'], [1990, 1, 26, '19:31:24', 57, 'A'], [2000, 2, 5, '12:50:27', 64, 'P'],
    [2010, 1, 15, '07:07:39', 67, 'A'], [2020, 6, 21, '06:41:15', 72, 'Am'], [2030, 6, 1, '06:29:13', 78, 'A'],
    [2040, 5, 11, '03:43:02', 85, 'P'], [2050, 5, 20, '20:42:50', 94, 'H'], [2060, 4, 30, '10:10:00', 114, 'T'],
    [2070, 4, 11, '02:36:09', 135, 'T'], [2080, 3, 21, '12:20:15', 157, 'P'], [2090, 3, 31, '03:38:08', 180, 'P'],
    [2100, 3, 10, '22:28:11', 203, 'A'], [2110, 2, 18, '23:31:35', 227, 'A'], [2120, 1, 30, '11:09:56', 251, 'P'],
    [2130, 2, 8, '12:35:23', 276, 'T'], [2140, 1, 20, '00:23:11', 302, 'A'], [2150, 6, 25, '00:17:25', 329, 'T'],
    [2160, 6, 4, '16:58:36', 350, 'T'], [2170, 5, 16, '01:18:33', 372, 'P'], [2180, 5, 24, '14:34:28', 395, 'A'],
    [2190, 5, 4, '10:56:30', 418, 'A'], [2200, 4, 14, '15:49:57', 442, 'T']];

test('Eclipses from 1800 to 2200 fall within two minutes of NASA\'s catalogue, lunar ones of NASA\'s type', () => {
    const ut = ([y, mo, d, td, dt]) => (Date.UTC(y, mo - 1, d, ...td.split(':').map(Number)) - dt * 1000
        - Date.UTC(2026, 0, 1)) / 86400000;
    const kinds = {N: LUNAR.penumbral, P: LUNAR.partial, T: LUNAR.total};
    let worst = 0;
    NASA_LUNAR.forEach((row) => {
        const e = lunarEclipseNear(ut(row));
        assert.ok(e, `${row[0]}: found`);
        worst = Math.max(worst, Math.abs(e.greatest - ut(row)) * 1440);
        assert.equal(e.kind, kinds[row[5][0]], `${row.slice(0, 3).join(' ')}: ${row[5]}`);
    });
    NASA_SOLAR.forEach((row) => {
        // The least gap between the Sun and the Moon seen from the Earth's centre, near NASA's greatest eclipse.
        let lo = ut(row) - 0.5;
        let hi = ut(row) + 0.5;
        for (let i = 0; i < 60; i++) {
            const a = lo + (hi - lo) / 3;
            const b = hi - (hi - lo) / 3;
            if (solarGap(a) < solarGap(b)) {
                hi = b;
            } else {
                lo = a;
            }
        }
        worst = Math.max(worst, Math.abs((lo + hi) / 2 - ut(row)) * 1440);
    });
    assert.ok(worst < 2, `worst ${worst.toFixed(2)} min`);
    // ΔT as NASA's catalogue gives it at the ends and now.
    near(deltaT(ut([1801, 1, 1, '00:00:00', 0])), 13, 1, 'ΔT 1801');
    near(deltaT(ut([2026, 3, 3, '00:00:00', 0])), 75, 1, 'ΔT 2026');
    near(deltaT(ut([2200, 12, 1, '00:00:00', 0])), 443, 2, 'ΔT 2200');
});

test('The date stays within 1800 to 2200: played past either end it stops there', () => {
    const values = [1, VIEW.year, 1, 35.7, 2, 139.7, FOLLOW.rideEarth, 0, 0];
    near(dayOf([DATE_RANGE[1] + 500, 0], values), DATE_RANGE[1], 1e-9, 'the end of 2200');
    near(dayOf([DATE_RANGE[0] - 500, 0], values), DATE_RANGE[0], 1e-9, '1 January 1800');
    assert.equal(calendarYear(DATE_RANGE[1]).year, 2200);
    assert.equal(calendarYear(DATE_RANGE[0]).year, 1800);
    near(dayOf([1000, 0], values), 1000, 1e-9, 'inside: as it is');
});

test('The Earth\'s shadow across the Moon\'s way: the Moon wholly in the umbra at greatest eclipse on 3 March 2026', () => {
    // NASA: greatest 11:33:43 TD, gamma −0.3765 (the Moon's centre south of the shadow's).
    const total = earthShadowAt(61 + (11 * 3600 + 33 * 60 + 43 - 75) / 86400);
    assert.ok(total.beyond);
    assert.equal(total.kind, LUNAR.total);
    assert.ok(Math.hypot(...total.moon) + total.radius < total.umbra, 'wholly in the umbra');
    assert.ok(total.moon[1] < 0, 'south of the centre');
    // 29 June 2026 23:57 UTC, a full Moon with no eclipse: 4° north, clear of the penumbra.
    const miss = earthShadowAt((Date.UTC(2026, 5, 29, 23, 57) - Date.UTC(2026, 0, 1)) / 86400000);
    assert.equal(miss.kind, LUNAR.none);
    assert.ok(Math.hypot(...miss.moon) - miss.radius > miss.penumbra);
});

// NASA's Five Millennium Canon of solar eclipses (SEcat5/SE2001-2100.html, read 2026-12-13): [year, month, day, TD of
// greatest eclipse, ΔT (s), type, latitude, longitude (east +) of greatest eclipse, magnitude]. All 929 eclipses of
// 1801-2200 were checked the same way on 2026-12-13: greatest within 1.2 min, the place within 2.6° (the Earth taken
// as a sphere; the worst near the poles), 8 borderline types differ (hybrids barely annular at an end, annulars of
// magnitude 0.9999).
const NASA_SUN = [
    [2026, 8, 12, '17:47:06', 75, 'T', 65, -25, 1.0386],
    [2024, 10, 2, '18:46:13', 74, 'A', -22, -114, 0.9326],
    [2023, 4, 20, '04:17:56', 73, 'H', -10, 126, 1.0132],
    [2025, 9, 21, '19:43:04', 75, 'P', -61, 154, 0.8550],
    [2028, 7, 22, '02:56:40', 77, 'T', -16, 127, 1.0560],
];

test('Solar eclipses: NASA\'s greatest moment, place, kind and magnitude; partial off the path', () => {
    const ut = ([y, mo, d, td, dt]) => (Date.UTC(y, mo - 1, d, ...td.split(':').map(Number)) - dt * 1000
        - Date.UTC(2026, 0, 1)) / 86400000;
    const kinds = {P: SOLAR.partial, A: SOLAR.annular, T: SOLAR.total, H: SOLAR.hybrid};
    NASA_SUN.forEach((row) => {
        const name = row.slice(0, 3).join('-');
        const e = solarEclipseNear(ut(row));
        assert.ok(e, `${name}: found`);
        near(e.greatest, ut(row), 1.5 / 1440, `${name}: greatest`);
        assert.equal(e.kind, kinds[row[5]], `${name}: kind`);
        near(e.latitude, row[6], 1, `${name}: latitude`);
        near(((e.longitude - row[7] + 540) % 360) - 180, 0, 1.2, `${name}: longitude`);
        near(e.at.magnitude, row[8], 0.01, `${name}: magnitude`);
        // At the place of greatest eclipse the pin sees its kind (a hybrid is total there).
        const seen = {P: SOLAR.partial, A: SOLAR.annular, T: SOLAR.total, H: SOLAR.total}[row[5]];
        assert.equal(solarAt(e.greatest, e.latitude, e.longitude).kind, seen, `${name}: seen there`);
    });
    // 12 August 2026 from Paris (48.9° N, 2.4° E), off the path of totality: partial at most, and deep.
    let paris = 0;
    for (let k = -0.2; k < 0.2; k += 0.001) {
        const seen = solarAt(ut(NASA_SUN[0]) + k, 48.86, 2.35);
        assert.ok(seen.kind <= SOLAR.partial, 'Paris: partial at most');
        paris = Math.max(paris, seen.up ? seen.magnitude : 0);
    }
    assert.ok(paris > 0.85 && paris < 1, `Paris ${paris}`);
    // Sydney (33.9° S, 151.2° E) on 22 July 2028 at about 04:03 UT: total (it lies on the path).
    assert.equal(solarAt(ut(NASA_SUN[4]) + 0.046, -33.87, 151.21).kind, SOLAR.total);
});

test('"Next solar eclipse" goes to the greatest moment with the pin at its place, in the view from the pin', () => {
    const values = [1, VIEW.year, 0, 35.7, 2, 139.7, FOLLOW.rideEarth, 0, 0, 0];
    const to = act('nextsolar', [100, 0], values);
    const t = dayOf(to.acc, to.values);
    const e = nextSolarEclipse(100);
    near(t, e.greatest, 1e-6, 'the moment');
    // 12 August 2026.
    assert.equal(new Date(Date.UTC(2026, 0, 1) + t * 86400000).toISOString().slice(0, 10), '2026-08-12');
    assert.deepEqual([to.values[1], to.values[2], to.values[6], to.values[9]], [VIEW.day, 1, FOLLOW.pin, 1]);
    near(to.values[3], 65.2, 1, 'latitude');
    assert.equal(solarAt(t, to.values[3], to.values[5]).kind, SOLAR.total);
});

// NASA's catalogue (LEcat5, SEcat5 2001-2100), every eclipse from 2026 to 2035, the date of greatest eclipse (TD).
const NASA_LUNAR_DATES = [
    '2026-03-03', '2026-08-28', '2027-02-20', '2027-07-18', '2027-08-17', '2028-01-12', '2028-07-06', '2028-12-31',
    '2029-06-26', '2029-12-20', '2030-06-15', '2030-12-09', '2031-05-07', '2031-06-05', '2031-10-30', '2032-04-25',
    '2032-10-18', '2033-04-14', '2033-10-08', '2034-04-03', '2034-09-28', '2035-02-22', '2035-08-19'];
const NASA_SOLAR_DATES = [
    '2026-02-17', '2026-08-12', '2027-02-06', '2027-08-02', '2028-01-26', '2028-07-22', '2029-01-14', '2029-06-12',
    '2029-07-11', '2029-12-05', '2030-06-01', '2030-11-25', '2031-05-21', '2031-11-14', '2032-05-09', '2032-11-03',
    '2033-03-30', '2033-09-23', '2034-03-20', '2034-09-12', '2035-03-09', '2035-09-02'];

test('"Next lunar eclipse" and "Next solar eclipse" step through every eclipse from 2026 to 2035, none skipped', () => {
    const date = (t) => new Date(Date.UTC(2026, 0, 1) + t * 86400000).toISOString().slice(0, 10);
    const lunar = [];
    for (let e = nextLunarEclipse(-1); e && date(e.greatest) < '2036'; e = nextLunarEclipse(e.contacts.P4 + 0.01)) {
        lunar.push(date(e.greatest));
    }
    assert.deepEqual(lunar, NASA_LUNAR_DATES);
    const solar = [];
    for (let e = nextSolarEclipse(-1); e && date(e.greatest) < '2036'; e = nextSolarEclipse(e.greatest + 0.01)) {
        solar.push(date(e.greatest));
    }
    assert.deepEqual(solar, NASA_SOLAR_DATES);
});

test('A teacher opens the room at a moment: opens_with.sim year and hour with its day, the pin beside them', () => {
    // 22 July 2028 (day 204 of a leap year) at 04:03 UTC, in Sydney: total there.
    const values = clampValues([204, VIEW.day, 1, -33.87, 2, 151.21, FOLLOW.pin, 0, 0, 1]);
    const to = opening({day: 204, year: 2028, hour: 4.05, latitude: -33.87, longitude: 151.21, follow: 4}, values);
    const t = dayOf(to.acc, to.values);
    assert.equal(new Date(Date.UTC(2026, 0, 1) + t * 86400000).toISOString().slice(0, 16), '2028-07-22T04:03');
    assert.equal(solarAt(t, to.values[3], to.values[5]).kind, SOLAR.total);
    // The hour alone: that hour of the day in 2026; neither: as it was.
    near(dayOf(opening({hour: 12}, clampValues([62])).acc, clampValues([62])), 61.5, 1e-9, 'noon on 3 March 2026');
    assert.equal(opening({day: 5}, clampValues([5])), null);
});

test('During a solar eclipse the view from the pin faces the Sun, even high overhead (2 October 2024, annular)', () => {
    // Greatest 18:46:13 TD, ΔT 74 s, at 22° S 114° W with the Sun 69° up (NASA).
    const t = (Date.UTC(2024, 9, 2, 18, 45, 0) - Date.UTC(2026, 0, 1)) / 86400000;
    const values = clampValues([1, VIEW.day, 1, -21.9, 2, -114.4, FOLLOW.pin, 0, 0, 1]);
    const to = goTo(t, values);
    const view = viewpointAt(to.acc, to.values);
    const look = view.look.map((c, i) => c - view.position[i]);
    const sun = view.position.map((c) => -c);
    const angle = Math.acos(look.reduce((a, c, i) => a + c * sun[i], 0) / Math.hypot(...look) / Math.hypot(...sun));
    near(angle, 0, 1e-6, 'facing the Sun');
    assert.equal(solarAt(t, -21.9, -114.4).kind, SOLAR.annular);
});

test('The Moon\'s shadow on the ground: the umbra at the place of greatest eclipse, the penumbra about 7000 km across', () => {
    // 12 August 2026 at greatest eclipse (17:47:06 TD): the umbra on the point of greatest eclipse, near Iceland.
    const t = (Date.UTC(2026, 7, 12, 17, 47, 6) - 75000 - Date.UTC(2026, 0, 1)) / 86400000;
    const e = solarEclipseNear(t);
    const there = groundShadowAt(e.greatest, e.latitude, e.longitude);
    assert.ok(there.umbra < 0 && there.r < -there.umbra, 'inside the umbra (total)');
    // The umbra 131 km across the axis there; on the ground, with the Sun 26° up (NASA), stretched to 1/sin 26° of that:
    // NASA's path is 294 km wide. The penumbra some 7000 km across.
    near(-there.umbra * 2 * 6378.14 / Math.sin(26 * Math.PI / 180), 294, 15, 'path width (km)');
    near(there.penumbra * 2 * 6378.14, 7000, 1000, 'penumbra width (km)');
    // Paris: in the penumbra, not the umbra.
    const paris = groundShadowAt(e.greatest + 0.03, 48.86, 2.35);
    assert.ok(paris.r < paris.penumbra && paris.r > -paris.umbra, 'Paris in the penumbra only');
    // 2 October 2024, annular: the antumbra (umbra above 0) on the point of greatest eclipse.
    const a = solarEclipseNear((Date.UTC(2024, 9, 2, 18, 45) - Date.UTC(2026, 0, 1)) / 86400000);
    const ring = groundShadowAt(a.greatest, a.latitude, a.longitude);
    assert.ok(ring.umbra > 0 && ring.r < ring.umbra, 'inside the antumbra (annular)');
});


/**
 * Where a frame point falls on the screen through a camera at eye looking at a point (up the room's y), with a
 * projection (16 elements, column-major): normalised device x, y.
 *
 * @param {number[]} p The point.
 * @param {number[]} eye The eye.
 * @param {number[]} at What it looks at.
 * @param {number[]} m The projection.
 * @returns {number[]}
 */
const onScreen = (p, eye, at, m) => {
    const sub = (a, b) => a.map((c, i) => c - b[i]);
    const unit = (a) => a.map((c) => c / Math.hypot(...a));
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const back = unit(sub(eye, at));
    const right = unit(cross([0, 1, 0], back));
    const up = cross(back, right);
    const r = sub(p, eye);
    const v = [dot(r, right), dot(r, up), dot(r, back), 1];
    const out = [0, 1, 2, 3].map((row) => [0, 1, 2, 3].reduce((sum, col) => sum + m[col * 4 + row] * v[col], 0));
    return [out[0] / out[3], out[1] / out[3]];
};

test('Season markers: the equinoxes and solstices of the year shown, each with its axis stub', () => {
    const moments = seasonMoments(2026);
    const iso = (t) => new Date(Date.UTC(2026, 0, 1) + t * 86400000).toISOString().slice(0, 16);
    // 2026: March equinox 20 March 14:46 UTC, June solstice 21 June 08:24, September 23 September 00:05, December 21
    // December 20:50 (USNO); the orrery's Sun (orbitAt(), about 0.005°) puts them within ten minutes.
    const usno = ['2026-03-20T14:46', '2026-06-21T08:24', '2026-09-23T00:05', '2026-12-21T20:50'];
    moments.forEach((t, k) => near((Date.parse(`${iso(t)}Z`) - Date.parse(`${usno[k]}Z`)) / 60000, 0, 10, `event ${k}`));
    const markers = seasonMarkers(2026);
    assert.deepEqual(markers.map((m) => m.event), [0, 1, 2, 3]);
    markers.forEach((m) => {
        // The stub runs through the Earth's centre along the axis, AXIS_STUB radii each way (1.5 diameters in all).
        const length = Math.hypot(...m.stub[0].map((c, i) => c - m.stub[1][i]));
        near(length, 2 * AXIS_STUB * SIZES.earth, 1e-9, 'stub length');
        near(length / (2 * SIZES.earth), 1.5, 1e-9, 'diameters');
        near(Math.hypot(...m.centre), SIZES.orbit * orbitAt(m.moment).distance, 1e-9, 'on the orbit');
    });
    assert.equal(AXIS_LENGTH.short, 0);
});

test('In the diagram view the four markers\' axis stubs are parallel on the screen, from above the plane', () => {
    assert.equal(projection([1, 0, 1, 35.7, 2, 139.7, 1, 0, 0, 1, 1, 1, 0]), 'orthographic');
    assert.equal(projection([1, 0, 1, 35.7, 2, 139.7, 1, 0, 0, 1, 0, 1, 0]), 'perspective');
    assert.equal(projection([1, 0, 1]), 'perspective', 'an older record has no diagram value');
    const markers = seasonMarkers(2026);
    const fov = 60;
    const aspect = 16 / 9;
    // From above the plane of the orbit, off to one side and looking down at the Sun (as the owner saw it).
    for (const eye of [[0, 30, 6], [8, 22, -10], [-12, 40, 3]]) {
        const at = [0, 0, 0];
        const distance = Math.hypot(...eye);
        const ortho = orthoMatrix(orthoHalfHeight(distance, fov), aspect, 0.05, 500);
        const f = 1 / Math.tan(fov * Math.PI / 360);
        const persp = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, -500.05 / 499.95, -1, 0, 0, -2 * 500 * 0.05 / 499.95, 0];
        const angles = (m) => markers.map((mk) => {
            const a = onScreen(mk.stub[0], eye, at, m);
            const b = onScreen(mk.stub[1], eye, at, m);
            return Math.atan2((b[1] - a[1]), (b[0] - a[0]) * aspect) / RAD;
        });
        const spread = (list) => Math.max(...list) - Math.min(...list);
        assert.ok(spread(angles(ortho)) <= 0.5, `diagram view from ${eye}: ${angles(ortho)}`);
        // With perspective they are not (the owner's report: the axis seems to swing through the year).
        assert.ok(spread(angles(persp)) > 0.5, `perspective from ${eye}: ${angles(persp)}`);
        // Halfway the lens is between them; at the end it is the orthographic one.
        assert.deepEqual(lensMatrix(persp, ortho, 1), ortho);
        assert.deepEqual(lensMatrix(persp, ortho, 0), persp);
    }
    assert.equal(lensAt(0, 1, LENS_MS), 1);
    assert.equal(lensAt(0, 1, LENS_MS / 2), 0.5);
    assert.equal(lensAt(0, 1, 0, true), 1, 'reduced motion or a headset: at once');
});

test('The annotations change no instant: the diagram view, season markers and the axis length', () => {
    const before = clampValues([200, 0, 1, 35.7, 2, 139.7, 1, 0, 0, 1, 0, 0, 0]);
    const acc = [12.345678, 3.25];
    for (const [index, value] of [[10, 1], [11, 1], [12, 1]]) {
        const after = before.slice();
        after[index] = value;
        assert.deepEqual(rebase(acc, before, after), acc, `parameter ${index}`);
        assert.equal(dayOf(rebase(acc, before, after), after), dayOf(acc, before));
        assert.deepEqual(accumulate(acc, after, 1.5), accumulate(acc, before, 1.5));
        assert.equal(clampValues(after)[index], value);
    }
    // Off and short unless set; an older record (ten values) reads them so.
    assert.deepEqual(clampValues([1, 0, 1, 35.7, 2, 139.7, 1, 0, 0, 1]).slice(10), [0, 0, 0]);
});

test('A label\'s place beside what it names is blocked where it would run off the screen', () => {
    // The Overseer, 2026-12-13: the Earth's date label ("April 10") was cut off at the left edge of the view.
    assert.equal(sideBlocked([-1.2, 0.2, -0.8, 0.4], [], null), true, 'off the left edge');
    assert.equal(sideBlocked([0.8, 0.2, 1.1, 0.4], [], null), true, 'off the right edge');
    assert.equal(sideBlocked([0.1, 0.9, 0.4, 1.05], [], null), true, 'off the top');
    assert.equal(sideBlocked(null, [], null), true, 'behind the eye');
    assert.equal(sideBlocked([-0.5, 0.2, -0.1, 0.4], [], null), false, 'inside');
    assert.equal(sideBlocked([-0.5, 0.2, -0.1, 0.4], [[-0.3, 0.3, 0.2, 0.5]], null), true, 'over a sky name');
    assert.equal(sideBlocked([-0.5, 0.2, -0.1, 0.4], [null], [-0.2, 0.1, 0.1, 0.3]), true, 'over the Moon');
    // All four places blocked: labelSide() keeps the one it wanted.
    const all = {'-1': true, 0: true, 1: true, 2: true};
    assert.equal(labelSide({}, [0, 0, 1], [1, 0, 0], [0, 1, 0], 0, all).target, -1);
});
