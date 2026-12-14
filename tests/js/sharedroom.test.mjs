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
 * A live room's meters for the whole room (sharedroom.js, DESIGN-shared-state §3): the driver keeps one fire for
 * everyone, takes everyone's logs under the meter's max_rate, runs it down at the gentlest time pressure of those there,
 * and everyone follows its checkpoints; meters each their own are left alone.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSharedRoom, roomMetersOf, roomCollectsOf, isRoomMeter, EPOCH} from '../../runtime/builtin/amd/src/sharedroom.js';
import {SHARED_INTENT} from '../../runtime/builtin/amd/src/live/worldsync.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';

const graph = (scope, more = {}) => ({meters: [{id: 'fire', name: 'Fire', start: 60, min: 0, max: 100, decay: 1,
    ...(scope ? {scope} : {}), ...more}]});

/**
 * Two browsers in one live room: a drives, b follows; what each shares goes to a; a's state goes to b.
 *
 * @param {Object} g
 * @param {Object} clock {t: server seconds}
 * @param {Object} pressure {a, b}
 * @returns {Object} {a, b, sent}
 */
const room = (g, clock, pressure = {a: 1, b: 1}) => {
    const rooms = {};
    const sent = [];
    const make = (self, drives) => createSharedRoom({graph: g, serverNow: () => clock.t, selfId: () => self,
        isAuthority: () => drives, isShared: () => true, ownPressure: () => pressure[self],
        share: (key, value) => {
            assert.ok(SHARED_INTENT.test(key), key);
            // Through the codec, as a world message's set intent would go.
            const m = decode('state', encode('state', {t: 'w', sc: 'r', n: 1, i: [['set', key, value]]}));
            assert.ok(m && m.i, 'the codec carries ' + key);
            sent.push([self, key, value]);
            rooms.a.onShared(self, m.i[0][1], m.i[0][2]);
        }});
    rooms.a = make('a', true);
    rooms.b = make('b', false);
    return {a: rooms.a, b: rooms.b, sent, pass: () => {
        const keys = rooms.a.sharedKeys();
        const m = decode('state', encode('state', {t: 'w', sc: 'r', n: 2, s: keys}));
        rooms.b.onSharedState(m ? m.s : {});
        return keys;
    }};
};

test('only meters with scope room (or shared) are the whole room\'s; each their own are left alone', () => {
    assert.equal(isRoomMeter({scope: 'room'}), true);
    assert.equal(isRoomMeter({scope: 'shared'}), true);
    assert.equal(isRoomMeter({scope: 'personal'}), false);
    assert.equal(isRoomMeter({}), false);
    assert.deepEqual(Array.from(roomMetersOf(graph(null)).keys()), []);
    const clock = {t: EPOCH + 1000};
    const r = room(graph(null), clock);
    assert.equal(r.a.active(), false);
    assert.deepEqual(r.a.sharedKeys(), {}, 'nothing goes into the room\'s state');
});

test('one fire for the room: b\'s log raises the fire a keeps, and b sees the same value', () => {
    const clock = {t: EPOCH + 1000};
    const r = room(graph('room'), clock);
    r.pass();
    assert.equal(r.b.valueNow('fire'), 60);
    clock.t += 10;
    assert.equal(Math.round(r.b.valueNow('fire')), 50, 'it runs down between checkpoints at the shared rate');
    r.b.contribute({do: 'meter_add', meter: 'fire', amount: 15});
    r.pass();
    assert.equal(Math.round(r.a.valueNow('fire')), 65, 'the driver took b\'s log');
    assert.equal(Math.round(r.b.valueNow('fire')), 65, 'and b follows it');
    assert.ok(r.b.track().fire.length >= 2, 'b keeps the checkpoints as a track for its evaluator');
});

test('the room\'s fire runs down at the gentlest time pressure of those there (WCAG 2.2.1)', () => {
    const clock = {t: EPOCH + 1000};
    const r = room(graph('room'), clock, {a: 1, b: 0});
    r.b.tick();
    r.pass();
    clock.t += 20;
    assert.equal(r.b.valueNow('fire'), 60, 'b\'s teacher switched time pressure off: the room\'s fire holds');
});

test('a meter\'s max_rate caps the room\'s rise as the server\'s evaluator does', () => {
    const clock = {t: EPOCH + 1000};
    const r = room(graph('room', {max_rate: 1, decay: 0}), clock);
    r.pass();
    r.b.contribute({do: 'meter_add', meter: 'fire', amount: 30});
    r.b.contribute({do: 'meter_add', meter: 'fire', amount: 30});
    r.pass();
    assert.equal(r.a.valueNow('fire'), 70, 'at most max_rate x 10 at once');
});

test('a new driver carries on from the last checkpoint; a new session starts at the meter\'s start', () => {
    const clock = {t: EPOCH + 1000};
    let drives = false;
    const b = createSharedRoom({graph: graph('room'), serverNow: () => clock.t, selfId: () => 'b',
        isAuthority: () => drives, isShared: () => true, ownPressure: () => 1, share: () => undefined});
    b.onSharedState({'room:rt': 1000, 'rv:fire': 4000, 'rr:fire': 1000, 'rb:fire': 1000});
    clock.t += 5;
    drives = true;
    const keys = b.sharedKeys();
    assert.equal(keys['rv:fire'], 3500, 'from 40 five seconds ago at 1 a second');
    const fresh = createSharedRoom({graph: graph('room'), serverNow: () => clock.t, selfId: () => 'c',
        isAuthority: () => true, isShared: () => true, ownPressure: () => 1, share: () => undefined});
    assert.equal(fresh.sharedKeys()['rv:fire'], 6000, 'a new session: the meter\'s start, as the server rebuilds it');
});

test('a checkpoint is made only when something changed, so the state is not sent every turn', () => {
    const clock = {t: EPOCH + 1000};
    const r = room(graph('room'), clock);
    const first = r.pass();
    clock.t += 3;
    assert.deepEqual(r.pass(), first, 'nothing changed: the same keys');
});

const woodpile = (scope, into = 'ring') => ({meters: [], objectives: [{id: 'wood', type: 'collect', title: 'Bring wood',
    targets: ['log'], count: 3, into, ...(scope ? {scope} : {})}]});

test('room collect tasks: only collect with scope room and a zone', () => {
    assert.deepEqual(roomCollectsOf(woodpile('room')), ['wood']);
    assert.deepEqual(roomCollectsOf(woodpile(null)), []);
    assert.deepEqual(roomCollectsOf(woodpile('room', '')), [], 'no zone, no room count');
    const r = createSharedRoom({graph: woodpile(null), serverNow: () => EPOCH + 5, selfId: () => 'a', isAuthority: () => true,
        isShared: () => true, ownPressure: () => 1, share: () => undefined});
    assert.equal(r.active(), false, 'inert unless used');
    assert.deepEqual(r.sharedKeys(), {});
});

test('the driver counts everyone\'s deliveries for a room collect task, and everyone follows the count', () => {
    const clock = {t: EPOCH + 100};
    const {a, b, sent, pass} = room(woodpile('room'), clock);
    pass();
    assert.equal(b.track()['o:wood'].at(-1)[1], 0, 'a new session starts at 0');
    b.contribute({do: 'collect', objective: 'wood'});
    clock.t += 2;
    a.contribute({do: 'collect', objective: 'wood'});
    b.contribute({do: 'collect', objective: 'other'});
    clock.t += 1;
    pass();
    assert.deepEqual(sent.map(([who, key, value]) => [who, key, value]), [['b', 'tadd:wood', 1], ['a', 'tadd:wood', 1]]);
    assert.equal(b.track()['o:wood'].at(-1)[1], 2);
    assert.deepEqual(b.track()['o:wood'].map((p) => p[0] - EPOCH), [100, 103]);
    // A new driver carries the count on; leaving forgets it (the next session starts at 0).
    const next = createSharedRoom({graph: woodpile('room'), serverNow: () => clock.t, selfId: () => 'b', isAuthority: () => true,
        isShared: () => true, ownPressure: () => 1, share: () => undefined});
    next.onSharedState(a.sharedKeys());
    assert.equal(next.sharedKeys()['rc:wood'], 2);
    next.reset();
    assert.equal(next.sharedKeys()['rc:wood'], 0);
});
