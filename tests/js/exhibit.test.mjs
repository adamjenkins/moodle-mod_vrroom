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
 * Tests of exhibits' shared clock, their event ids, their readouts and the live state's exhibit records
 * (vrroomruntime_builtin/exhibit, exhibitreadouts and the ex key of vrroomruntime_builtin/live/codec).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibit.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {clockAt, eventId, newer, insideSceneId, insideEventId, openingRate, simElapsed, carrySim, openingSim} from
    '../../runtime/builtin/amd/src/exhibit.js';
import {LIMITS, MAX_EXHIBITS, encode, decode, isSceneId} from '../../runtime/builtin/amd/src/live/codec.js';
import {valueAt, shown, rangeOf} from '../../runtime/builtin/amd/src/exhibitreadouts.js';

const ID = 'x-5b0e8f3c-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

test('the clock runs from its phase at its rate and loops', () => {
    const record = {phase: 0.5, rate: 1, t0: 10000};
    assert.equal(clockAt(record, 2, 10000), 0.5);
    assert.equal(clockAt(record, 2, 11000), 1.5);
    assert.equal(clockAt(record, 2, 12000), 0.5);
    // Half speed, paused, backwards.
    assert.equal(clockAt({phase: 0, rate: 0.5, t0: 0}, 2, 1000), 0.5);
    assert.equal(clockAt({phase: 1.25, rate: 0, t0: 0}, 2, 99999), 1.25);
    assert.equal(clockAt({phase: 0.25, rate: -1, t0: 0}, 2, 500), 1.75);
});

test('a late joiner lands where everyone else is', () => {
    // A presenter started playing at speed 1 from 0.0 at their 1000 ms; this browser's clock is 250 ms ahead.
    const record = {phase: 0, rate: 1, t0: 1000 + 250};
    assert.equal(Math.round(clockAt(record, 2, 3700 + 250) * 1000) / 1000, 0.7);
});

test('the newest record wins by its counter, then by its sender', () => {
    assert.ok(newer({n: 2, from: 'a'}, {n: 1, from: 'z'}));
    assert.ok(!newer({n: 1, from: 'z'}, {n: 2, from: 'a'}));
    assert.ok(newer({n: 3, from: 'b'}, {n: 3, from: 'a'}));
    assert.ok(!newer({n: 3, from: 'a'}, {n: 3, from: 'b'}));
    assert.ok(newer({n: 0, from: 'a'}, null));
});

test('event ids are the server\'s (exhibit_view::event_id) and never longer than 64 characters', () => {
    assert.equal(eventId(ID, 'part', 'OutletValve'), `${ID}-part-outletvalve`);
    assert.equal(eventId(ID, 'marker', 'delivery'), `${ID}-marker-delivery`);
    assert.equal(eventId('x-1', 'part', 'Inlet Valve.002'), 'x-1-part-inlet-valve-002');
    const long = eventId(ID, 'marker', 'a-very-long-marker-name-that-goes-on');
    assert.ok(long.length <= 64, long);
    assert.ok(!long.endsWith('-'));
    assert.equal(eventId('x-1', 'part', '***'), 'x-1-part-part');
});

const state = (changes = {}) => Object.assign({t: 's', m: '3d', sc: 'scene1', mic: 'off'}, changes);
const record = (changes = {}) => Object.assign({i: ID, n: 4, t: [1.25, 0.5, 1795850000000], l: 3, h: 2, m: 1}, changes);

test('three exhibit records travel beside a slide within the state limit', () => {
    const three = [record(), record({i: 'x-b', n: 9}), record({i: 'x-c', t: [0, 0, 0], h: -1, m: -1})];
    const text = encode('state', state({sl: {s: 'screen', p: 2}, ex: three}));
    assert.ok(text, 'encoded');
    assert.ok(text.length <= LIMITS.state);
    assert.deepEqual(decode('state', text).ex, three);
});

test('bad exhibit records are left out, the state still counts, at most MAX_EXHIBITS travel', () => {
    for (const ex of [[record({i: 'bad id'})], [record({n: 1.5})], [record({t: [1, 99, 0]})], [record({t: [4000, 1, 0]})],
        [record({t: [1, 1]})], [record({t: [1, 1, -5]})], [record({l: 256})], [record({h: 64})], [record({m: 20})], 'x', null]) {
        const decoded = decode('state', encode('state', state({ex: ex})));
        assert.ok(decoded, JSON.stringify(ex));
        assert.equal('ex' in decoded, false, JSON.stringify(ex));
    }
    const many = Array.from({length: MAX_EXHIBITS + 2}, (v, i) => record({i: 'x-' + i}));
    assert.equal(decode('state', encode('state', state({ex: many}))).ex.length, MAX_EXHIBITS);
    // Numbers are rounded as they travel.
    assert.deepEqual(decode('state', encode('state', state({ex: [record({t: [1.23456, 0.33333, 7]})]}))).ex[0].t,
        [1.235, 0.333, 7]);
});

test('the cutting plane, explode and x-ray travel with the record (slice 3), each optional', () => {
    const full = record({p: -0.05, a: 0.75, x: 1});
    assert.deepEqual(decode('state', encode('state', state({ex: [full]}))).ex[0], full);
    // Without them the record still counts (an older browser's), and "not cut, not exploded" is left out.
    assert.deepEqual(decode('state', encode('state', state({ex: [record({p: null, a: 0, x: 0})]}))).ex[0], record());
    for (const bad of [{p: 99}, {p: 'x'}, {a: 2}, {a: -0.1}, {x: 300}, {x: 1.5}]) {
        assert.equal('ex' in decode('state', encode('state', state({ex: [record(bad)]}))), false, JSON.stringify(bad));
    }
    const three = [record({p: 0.123, a: 0.5, x: 3}), record({i: 'x-b', p: -0.2, a: 1, x: 255}), record({i: 'x-c', p: 0, a: 0.25})];
    const text = encode('state', state({sl: {s: 'screen', p: 2}, ex: three}));
    assert.ok(text && text.length <= LIMITS.state, 'three full records fit');
});

// The test pump's pressure (make.py).
const PRESSURE = [[0, 100], [0.1, 82], [0.5, 66], [0.9, 82], [0.95, 120], [1.0, 240], [1.5, 252], [1.9, 240], [2.0, 100]];

test('a readout is read off its table at the moment, linearly between rows (slice 4)', () => {
    assert.equal(valueAt(PRESSURE, 1.0), 240);
    assert.equal(valueAt(PRESSURE, 0.3), 74);
    assert.equal(valueAt(PRESSURE, 1.25), 246);
    // Outside the table: its ends; no table: nothing.
    assert.equal(valueAt(PRESSURE, -1), 100);
    assert.equal(valueAt(PRESSURE, 5), 100);
    assert.equal(valueAt([], 1), null);
    // Two browsers at the same shared moment read the same value.
    const record = {phase: 0.5, rate: 1, t0: 5000};
    assert.equal(valueAt(PRESSURE, clockAt(record, 2, 5500)), valueAt(PRESSURE, clockAt(record, 2, 5500)));
    assert.equal(valueAt(PRESSURE, clockAt(record, 2, 5500)), 240);
});

test('a readout is shown with at most three figures, and its dial spans round numbers', () => {
    assert.equal(shown(240), '240');
    assert.equal(shown(61.333), '61.3');
    assert.equal(shown(0.125), '0.125');
    assert.equal(shown(null), '-');
    assert.deepEqual(rangeOf(PRESSURE), [0, 300]);
    assert.deepEqual(rangeOf([[0, 5], [1, 5]]), [5, 6]);
});

test('an inside\'s room id fits a live pose and its event id is the server\'s (slice 5)', () => {
    const scene = insideSceneId(ID);
    assert.ok(isSceneId(scene), scene);
    assert.ok(scene.startsWith('in-'));
    assert.notEqual(insideSceneId(ID), insideSceneId('x-5b0e8f3c-1c2d-4e5f-8a9b-0c1d2e3f4a5c'));
    assert.equal(insideEventId('x-1'), 'x-1-inside');
    assert.ok(insideEventId('x'.repeat(80)).length <= 64);
});

test('a group\'s places round an exhibit: a front arc, a back row in its gaps, the presenter beside it', async() => {
    const {placesFor, choosePlace, levelDistance, ROW_GAP} = await import('../../runtime/builtin/amd/src/exhibitplaces.js');
    // The test pump: 0.8 x 1.2 x 0.6 m on the floor, framed from 1.7 m, its gauge board on the right.
    const places = placesFor([0.8, 1.2, 0.6], 0, 1.7, 1);
    assert.equal(places.front.length, 5);
    assert.equal(places.back.length, 4);
    places.front.forEach((p) => assert.ok(Math.abs(Math.hypot(p.x, p.z) - 1.7) < 1e-9));
    // Neighbours at least two people apart; the back row where a level view takes it all in.
    const gap = Math.hypot(places.front[1].x - places.front[0].x, places.front[1].z - places.front[0].z);
    assert.ok(gap >= ROW_GAP - 1e-9, String(gap));
    assert.ok(Math.abs(Math.hypot(places.back[0].x, places.back[0].z) - levelDistance([0.8, 1.2, 0.6], 0)) < 1e-9);
    // Each looks at the middle: yaw θ looks toward (−sin θ, −cos θ).
    const p = places.front[0];
    assert.ok(Math.abs(-Math.sin(p.yaw) * Math.hypot(p.x, p.z) + p.x) < 1e-9);
    // The presenter on the side away from the board.
    assert.ok(places.presenter.x < 0);
    // Who goes where: the presenter's place; a level view the back row; else the nearest in front.
    const free = [...places.front, ...places.back, places.presenter];
    assert.equal(choosePlace(free, [0, 0, 5], {presenter: true}).row, 'presenter');
    assert.equal(choosePlace(free, [0, 0, 5], {level: true}).row, 'back');
    const front = choosePlace(free, [2, 0, 5], {});
    assert.equal(front.row, 'front');
    assert.ok(front.x > 0);
    assert.equal(choosePlace([], [0, 0, 0], {}), null);
});

test('a simulation opened paused stays paused; otherwise it runs, and an animation runs only when told to', () => {
    assert.equal(openingRate({paused: true}, true, 1), 0);
    assert.equal(openingRate({}, true, 2), 2);
    assert.equal(openingRate({paused: false}, true, 1), 1);
    assert.equal(openingRate({}, false, 1), 0);
    assert.equal(openingRate({paused: true}, false, 1), 0);
    assert.equal(openingRate({paused: false}, false, 3), 3);
});

test('A simulation\'s time runs backwards with a negative rate: its step from the start is negative, round the loop too', () => {
    const loop = 3600;
    // Forwards: 10 s on from a start at 100 s, and across the loop's end.
    assert.equal(simElapsed(110, 100, loop, 1), 10);
    assert.equal(simElapsed(5, 3595, loop, 1), 10);
    // Backwards (a rate of -1 from a start at 100 s): 10 s back, and back across the loop's start.
    assert.equal(simElapsed(90, 100, loop, -1), -10);
    assert.equal(simElapsed(3595, 5, loop, -1), -10);
    // The clock itself runs back: 30 s at -0.5 is 15 s back, wrapped into the loop.
    const record = {phase: 10, rate: -0.5, t0: 0};
    assert.equal(clockAt(record, loop, 30000), 3595);
    assert.equal(simElapsed(clockAt(record, loop, 30000), 10, loop, -0.5), -15);
    // Paused at the start: nothing.
    assert.equal(simElapsed(100, 100, loop, 0), 0);
});

test('A received simulation record keeps each person\'s own choices, and one from another version of the module is not taken', async () => {
    const {simFromRecord} = await import('../../runtime/builtin/amd/src/exhibit.js');
    // The orrery's parameters as the page gives them (9: the last, the pin's lock, added 2026-12-13), local ones its own.
    const ids = ['day', 'view', 'moon', 'latitude', 'heat', 'longitude', 'follow', 'yearspin', 'pinlock'];
    const local = ['heat', 'follow', 'pinlock'];
    const params = ids.map((id) => ({id, min: -1000, max: 1000, default: id === 'follow' ? 1 : 0, local: local.includes(id)}));
    const own = [172, 1, 1, 35.7, 0, 139.7, 4, 0, 1];
    // A record from someone on the same version: [start, days, turns, ...values], the local ones sent as defaults.
    const got = simFromRecord(params, [12, 171.5, 3.25, 172, 2, 1, 35.7, 0, 139.7, 1, 0, 0], own, 2);
    assert.deepEqual(got, {s: 12, acc: [171.5, 3.25], values: [172, 2, 1, 35.7, 0, 139.7, 4, 0, 1]},
        'the shared values taken, this person\'s heat map, follow view and lock kept');
    // No values of one's own yet: the starting values (defaults) for the local ones.
    assert.equal(simFromRecord(params, [12, 171.5, 3.25, 172, 2, 1, 35.7, 0, 139.7, 1, 0, 0], null, 2).values[6], 1);
    // A record from someone whose page has the module before the lock was added (8 values): read with 9, its turns
    // would be taken as the date and every value shifted by one. It is not taken; the exhibit keeps its own record.
    assert.equal(simFromRecord(params, [12, 171.5, 3.25, 172, 2, 1, 35.7, 0, 139.7, 1, 0], own, 2), null,
        'a record with the wrong number of accumulators is not taken');
    // Before the module has loaded (its accumulator count not known yet) it is read as before.
    assert.deepEqual(simFromRecord(params, [12, 171.5, 3.25, 172, 2, 1, 35.7, 0, 139.7, 1, 0, 0], own).acc, [171.5, 3.25]);
});

test('Changing anything but the date keeps the moment shown, to the second, paused or playing (the owner\'s eclipse jumped months)', async() => {
    const orrery = await import('../../sim/orrery/amd/src/sim.js');
    const {dayOf, VIEW, accumulate} = orrery;
    const loop = 3600;
    // Paused on 3 March 2026 11:34 UTC in the month view; the pause left the clock at a moment between milliseconds.
    const values = [62, VIEW.month, 1, 35.7, 2, 139.7, 1, 0, 0, 0];
    const pausedAt = 41.2341234;
    let sim = {s: pausedAt, acc: [(11 * 60 + 34) / 1440, 0], values: values};
    const instant = (r) => dayOf(r.acc, r.values) * 86400;
    const start = instant(sim);
    // The panel's time of a change: the clock now, to the millisecond (exhibit.js changeSim()).
    const t = Math.round(clockAt({phase: pausedAt, rate: 0, t0: 0}, loop, 5000) * 1000) / 1000;
    const changes = [[1, VIEW.day], [1, VIEW.year], [1, VIEW.month], [6, 0], [6, 4], [8, 1], [7, 2], [7, 0], [4, 0],
        [2, 0], [2, 1], [3, -33.9], [5, 151.2], [9, 1], [9, 0]];
    changes.forEach(([index, value]) => {
        const next = sim.values.slice();
        next[index] = value;
        sim = carrySim(orrery, sim, t, loop, 0, next, null);
        assert.ok(Math.abs(instant(sim) - start) <= 1,
            `parameter ${index} set to ${value}: the moment moved ${((instant(sim) - start) / 86400).toFixed(3)} days`);
    });
    // A new speed while paused (change(): carried on at the old rate, started again from here).
    sim = carrySim(orrery, sim, pausedAt, loop, 0, sim.values, null);
    assert.ok(Math.abs(instant(sim) - start) <= 1, 'a new speed');
    // Playing at 1x in the month view: a change 10.0004 s on moves the moment by those 10 s of the clock, no more.
    const playing = {s: 100.0006, acc: [(11 * 60 + 34) / 1440, 0], values: values};
    const later = Math.round(110.0002 * 1000) / 1000;
    const expected = dayOf(accumulate(playing.acc, values, 110.0002 - 100.0006), values) * 86400;
    const next = values.slice();
    next[1] = VIEW.day;
    const carried = carrySim(orrery, playing, later, loop, 1, next, null);
    // One frame at 60 Hz in the month view is about 41 s of sky time.
    assert.ok(Math.abs(instant(carried) - expected) <= 41, `playing: moved ${instant(carried) - expected} s more`);
});

test('Every follow view in every span keeps the moment and the Earth\'s turn, paused on 10 July 2087 and on 3 March 2026', async() => {
    const orrery = await import('../../sim/orrery/amd/src/sim.js');
    const {dayOf, VIEW, FOLLOW, shownSpin, gmst, calendarYear} = orrery;
    const loop = 3600;
    const days = {'10 July 2087 15:20': (Date.UTC(2087, 6, 10, 15, 20) - Date.UTC(2026, 0, 1)) / 86400000,
        '3 March 2026 11:34': (Date.UTC(2026, 2, 3, 11, 34) - Date.UTC(2026, 0, 1)) / 86400000};
    Object.entries(days).forEach(([when, d]) => {
        [VIEW.year, VIEW.month, VIEW.day].forEach((span) => {
            const cal = calendarYear(d);
            const day = Math.min(365, cal.day);
            let sim = {s: 7.2341234, acc: [d - (day - 1), 0], values: [day, span, 1, 35.7, 2, 139.7, FOLLOW.free, 0, 0, 0]};
            const t = Math.round(7.2341234 * 1000) / 1000;
            const instant = dayOf(sim.acc, sim.values);
            Object.entries(FOLLOW).forEach(([name, follow]) => {
                [[0, 0], [1, 0], [0, 1], [0, 2]].forEach(([lock, yearspin]) => {
                    const next = sim.values.slice();
                    next[6] = follow;
                    next[8] = lock;
                    // The spin modes too: "Pin faces the Sun" and "Pin at midnight" hold the Earth only while playing.
                    next[7] = yearspin;
                    sim = carrySim(orrery, sim, t, loop, 0, next, null);
                    const what = `${when}, span ${span}, ${name}, lock ${lock}, spin mode ${yearspin}`;
                    assert.ok(Math.abs(dayOf(sim.acc, sim.values) - instant) * 86400 <= 1, `${what}: the moment moved`);
                    // The Earth is drawn turned as it truly is then (the true spin, yearspin 0).
                    const turn = shownSpin(sim.acc, sim.values);
                    const off = Math.abs(((turn - gmst(instant)) % 360 + 540) % 360 - 180);
                    assert.ok(off < 0.01, `${what}: the Earth drawn turned ${off.toFixed(2)} degrees from its true turn`);
                });
            });
        });
    });
});

test('Held at noon or midnight only while the year view plays: on a pause the Earth eases to its true turn in half a second', async() => {
    const {shownSpin, nextHold, spinOf, gmst, dayOf, VIEW, HOLD_EASE} = await import('../../sim/orrery/amd/src/sim.js');
    const near = (a, b, within, what) => assert.ok(Math.abs(a - b) <= within, `${what}: ${a} not within ${within} of ${b}`);
    const values = [191, VIEW.year, 1, 35.7, 2, 139.7, 4, 1, 0, 0];
    const acc = [0.6, 0];
    const truth = gmst(dayOf(acc, values));
    const held = spinOf(acc, values);
    const gap = Math.abs(((held - truth) % 360 + 540) % 360 - 180);
    assert.ok(gap > 10, 'this moment is far from the pin\'s noon');
    // Playing: held. Paused: eased over HOLD_EASE seconds in 60 Hz frames, never more than its share a frame.
    let hold = 1;
    let last = shownSpin(acc, values, hold);
    near(Math.abs(((last - held) % 360 + 540) % 360 - 180), 0, 1e-9, 'playing: held');
    let frames = 0;
    while (hold > 0) {
        hold = nextHold(hold, values, false, 1 / 60);
        const now = shownSpin(acc, values, hold);
        const moved = Math.abs(((now - last) % 360 + 540) % 360 - 180);
        assert.ok(moved <= gap / (HOLD_EASE * 60) + 1e-6, `a frame moved ${moved} degrees`);
        last = now;
        frames++;
    }
    assert.equal(HOLD_EASE, 0.5);
    assert.ok(frames >= 29 && frames <= 31, `${frames} frames`);
    near(Math.abs(((last - truth) % 360 + 540) % 360 - 180), 0, 1e-9, 'paused: the true turn');
    // Not held in the month or day span, or with the true spin, even playing.
    assert.equal(nextHold(0, [191, VIEW.month, 1, 35.7, 2, 139.7, 4, 1], true, 1), 0);
    assert.equal(nextHold(0, [191, VIEW.year, 1, 35.7, 2, 139.7, 4, 0], true, 1), 0);
    assert.equal(nextHold(0, values, true, 1), 1);
});

test('"Now" goes to the device\'s clock (UTC) and keeps everything else, the playing or pause with it', async() => {
    const orrery = await import('../../sim/orrery/amd/src/sim.js');
    const {act, dayOf, VIEW, FOLLOW} = orrery;
    const values = [191, VIEW.year, 1, 35.7, 2, 139.7, FOLLOW.pin, 1, 1];
    // On 10 July 2087, now 13 December 2026 10:00 UTC.
    const far = (Date.UTC(2087, 6, 10, 15, 20) - Date.UTC(2026, 0, 1)) / 86400000;
    const to = act('now', [far - 190, 0], values, Date.UTC(2026, 11, 13, 10, 0));
    assert.ok(Math.abs(dayOf(to.acc, to.values) - (346 + 10 / 24)) * 86400 < 1, 'the moment is now');
    assert.equal(to.values[0], 347, 'the date control: 13 December');
    assert.deepEqual(to.values.slice(1, 9), values.slice(1, 9), 'the span, view, pin and modes as they were');
    // The last day of a leap year (366 days): the control at 365, the moment still exact.
    const leap = act('now', [0, 0], values, Date.UTC(2028, 11, 31, 12, 0));
    assert.equal(leap.values[0], 365);
    assert.ok(Math.abs(dayOf(leap.acc, leap.values) - (Date.UTC(2028, 11, 31, 12) - Date.UTC(2026, 0, 1)) / 86400000) * 86400 < 1);
    // Carried as any change is (exhibit.js carrySim()): played on, it runs on from now.
    const later = carrySim(orrery, {s: 5, acc: to.acc, values: to.values}, 5, 3600, 1, to.values, null);
    assert.ok(Math.abs(dayOf(later.acc, later.values) - dayOf(to.acc, to.values)) * 86400 < 1);
    assert.equal(act('nothing', [0, 0], values), null);
});

test('A sim module\'s opening hook takes the teacher\'s opens_with.sim; a module without one opens as it was', () => {
    const sim = {s: 0, acc: [], values: [1, 2]};
    const module = {opening: (start, values) => (start.year ? {acc: [start.year / 3, 0], values: values.concat(9)} : null)};
    assert.deepEqual(openingSim(module, {sim: {year: 2028}}, sim), {s: 0, acc: [676, 0], values: [1, 2, 9]});
    assert.deepEqual(openingSim(module, {sim: {day: 4}}, sim), sim);
    assert.deepEqual(openingSim({}, {sim: {year: 2028}}, sim), sim);
    assert.equal(openingSim(module, {}, null), null);
    // Rounded as every sent record is (SIM_ROUND).
    assert.deepEqual(openingSim(module, {sim: {year: 1}}, sim).acc, [0.333333, 0]);
});

