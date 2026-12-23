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
 * Tests of the orrery's dates and times in the user's time zone (vrroomsim_orrery/sim setZone(), clockTexts()): the
 * total solar eclipse of 12 August 2026 and the moment of 3 March 2026 11:34 UTC read in Tokyo and Sydney, the date
 * control's day of the year where the user is, and the moment itself unchanged across zones.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/simorreryzone.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test, afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {setZone, clockTexts, zoneOffset, localDay, fromLocalDay, goTo, shown, rebase, dayOf, act,
    clampValues, PARAMS} from '../../sim/orrery/amd/src/sim.js';
import {zoneShown} from '../../runtime/builtin/amd/src/exhibit.js';

/** @var {number} 3 March 2026 11:34 UTC: days after 1 January 2026 00:00 UTC. */
const MOMENT = (Date.UTC(2026, 2, 3, 11, 34) - Date.UTC(2026, 0, 1)) / 86400000;

const values = () => clampValues(PARAMS.map((p) => p.default));

afterEach(() => setZone('UTC'));

test('A Tokyo user sees 3 March 2026 at 20:34 JST, with 11:34 UTC beside it', () => {
    assert.equal(setZone('Asia/Tokyo'), 'Asia/Tokyo');
    const texts = clockTexts('en');
    assert.equal(texts.time(MOMENT), '20:34 JST');
    assert.equal(texts.utc(MOMENT), '11:34 UTC');
    assert.equal(texts.date(MOMENT), 'March 3');
    assert.equal(texts.full(MOMENT), 'March 3, 2026, 20:34 JST');
});

test('A Sydney user (summer time) sees 22:34 AEDT; in winter 21:34 AEST', () => {
    setZone('Australia/Sydney');
    const texts = clockTexts('en');
    assert.equal(texts.time(MOMENT), '22:34 AEDT');
    assert.equal(zoneOffset(MOMENT) * 24, 11);
    const july = (Date.UTC(2026, 6, 3, 11, 34) - Date.UTC(2026, 0, 1)) / 86400000;
    assert.equal(texts.time(july), '21:34 AEST');
});

test('Late in the UTC day is the next day in Tokyo: the date and the date control follow the user', () => {
    // 12 August 2026 17:46 UTC (the eclipse's greatest moment, about) is 13 August 02:46 in Tokyo.
    const t = (Date.UTC(2026, 7, 12, 17, 46) - Date.UTC(2026, 0, 1)) / 86400000;
    setZone('UTC');
    assert.equal(clockTexts('en').date(t), 'August 12');
    assert.equal(shown(goTo(t, values()).acc, goTo(t, values()).values)[0], 224);
    setZone('Asia/Tokyo');
    assert.equal(clockTexts('en').date(t), 'August 13');
    const to = goTo(t, values());
    assert.equal(to.values[0], 225);
    assert.equal(shown(to.acc, to.values)[0], 225);
    // The moment itself is the same in every zone.
    assert.ok(Math.abs(dayOf(to.acc, to.values) - t) < 1e-9);
});

test('The moment is unchanged across zones: Now, and the instant the record holds', () => {
    const now = Date.UTC(2026, 2, 3, 11, 34);
    const moments = ['UTC', 'Asia/Tokyo', 'Australia/Sydney', 'America/New_York'].map((zone) => {
        setZone(zone);
        const to = act('now', [0, 0], values(), now);
        return dayOf(to.acc, to.values);
    });
    moments.forEach((m) => assert.ok(Math.abs(m - MOMENT) < 1e-9, `${m} is not ${MOMENT}`));
});

test('Setting the date control starts that day at midnight where the user is', () => {
    setZone('Asia/Tokyo');
    const v = values();
    const to = goTo(MOMENT, v);
    const after = to.values.slice();
    after[0] = 100;
    const acc = rebase(to.acc, to.values, after);
    const t = dayOf(acc, after);
    // 10 April 2026 00:00 JST is 9 April 15:00 UTC.
    assert.ok(Math.abs(t - ((Date.UTC(2026, 3, 9, 15) - Date.UTC(2026, 0, 1)) / 86400000)) < 1e-6, `${t}`);
    assert.equal(clockTexts('en').time(t), '00:00 JST');
    assert.equal(shown(acc, after)[0], 100);
    // In UTC as before: 1 January's start of the year plus the day.
    setZone('UTC');
    assert.deepEqual(rebase(to.acc, to.values, after), [0, 0]);
});

test('Local days go back to moments across a change of offset; an unknown zone leaves UTC', () => {
    setZone('America/New_York');
    for (const t of [MOMENT, 67.3, 307.9, 400.25]) {
        assert.ok(Math.abs(fromLocalDay(localDay(t)) - t) < 1e-9, `${t}`);
    }
    assert.equal(setZone('Nowhere/Atlantis'), 'UTC');
    assert.equal(clockTexts('en').time(MOMENT), '11:34 UTC');
});

test('The exhibit uses the user\'s Moodle zone, else the browser\'s', () => {
    assert.equal(zoneShown('Asia/Tokyo'), 'Asia/Tokyo');
    assert.equal(zoneShown(''), Intl.DateTimeFormat().resolvedOptions().timeZone);
    assert.equal(zoneShown(undefined), Intl.DateTimeFormat().resolvedOptions().timeZone);
});
