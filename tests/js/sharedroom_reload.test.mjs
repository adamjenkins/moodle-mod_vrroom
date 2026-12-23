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
 * A live room after a reload (DESIGN-shared-state, "Reload"): a browser that drives an empty room with no checkpoint
 * starts from the server's replay of the room (room_state), so what the student sees is what the server grades, and not a
 * new room at the meter's start.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSharedRoom, EPOCH, SEED_GIVEUP} from '../../runtime/builtin/amd/src/sharedroom.js';

const graph = {meters: [{id: 'fire', name: 'Fire', start: 60, min: 0, max: 100, decay: 0.2, scope: 'room'}],
    objectives: [{id: 'wood', type: 'collect', title: 'Bring wood', targets: ['logs'], count: 4, into: 'ring', scope: 'room'}]};

/**
 * One browser alone in the live room, driving it, with a server that answers room_state from a list of answers.
 *
 * @param {Object} clock {t: server seconds}
 * @param {Array} answers room_state results, one a call (the last repeats)
 * @returns {Object} {room, calls}
 */
const alone = (clock, answers) => {
    const calls = [];
    const room = createSharedRoom({graph, serverNow: () => clock.t, selfId: () => 'a', isAuthority: () => true,
        isShared: () => true, ownPressure: () => 1, share: () => undefined,
        fetchRoom: () => {
            calls.push(clock.t);
            return Promise.resolve(answers[Math.min(calls.length, answers.length) - 1]);
        }});
    return {room, calls};
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('a reload into an empty live room shows the server\'s fire, not a new one at the start', async() => {
    // The server's replay: the room's session went on since before the reload, and the fire is down to 26.8.
    const clock = {t: EPOCH + 1000};
    const {room} = alone(clock, [{ready: true, time: EPOCH + 1000, meters: [{id: 'fire', value: 26.8, rate: 0.2}],
        counts: [{id: 'wood', count: 3}]}]);
    room.sharedKeys();
    await settle();
    clock.t += 10;
    const keys = room.sharedKeys();
    assert.equal(keys['rv:fire'], 2480, 'the browser and the server agree on the fire (26.8 less 10 s at 0.2)');
    assert.equal(keys['rc:wood'], 3, 'and on the room\'s count');
    assert.ok(Math.abs(room.valueNow('fire') - 24.8) < 1e-6);
});

test('a fire the server has let go out shows out in the browser too', async() => {
    const clock = {t: EPOCH + 1000};
    const {room} = alone(clock, [{ready: true, time: EPOCH + 990, meters: [{id: 'fire', value: 0, rate: 0.2}], counts: []}]);
    room.sharedKeys();
    await settle();
    clock.t += 1;
    assert.equal(room.sharedKeys()['rv:fire'], 0);
    assert.equal(room.valueNow('fire'), 0);
});

test('until the server has witnessed this page the browser asks again; a peer\'s checkpoint comes first', async() => {
    const clock = {t: EPOCH + 1000};
    const {room, calls} = alone(clock, [{ready: false, time: 0, meters: [], counts: []},
        {ready: true, time: EPOCH + 1006, meters: [{id: 'fire', value: 40, rate: 0.2}], counts: []}]);
    room.sharedKeys();
    await settle();
    clock.t += 2;
    room.sharedKeys();
    await settle();
    assert.equal(calls.length, 1, 'not again within the retry time');
    clock.t += 4;
    room.sharedKeys();
    await settle();
    assert.equal(calls.length, 2);
    clock.t += 1;
    assert.equal(room.sharedKeys()['rv:fire'], 3980);
    // A room that got a peer's checkpoint first does not ask the server.
    const other = alone({t: EPOCH + 1000}, [{ready: true, time: EPOCH + 1000, meters: [{id: 'fire', value: 5, rate: 0}],
        counts: []}]);
    other.room.onSharedState({'room:rt': 1000 - 0, 'rv:fire': 7000, 'rr:fire': 200, 'rb:fire': 200});
    other.room.sharedKeys();
    await settle();
    assert.equal(other.calls.length, 0);
});

test('until the server answers, the room waits: nothing published, the parts held, then taken on the server\'s room', async() => {
    const clock = {t: EPOCH + 1000};
    let answer = null;
    const room = createSharedRoom({graph, serverNow: () => clock.t, selfId: () => 'a', isAuthority: () => true,
        isShared: () => true, ownPressure: () => 1,
        share: (key, value) => room.onShared('a', key, value),
        fetchRoom: () => Promise.resolve(answer || {ready: false, time: 0, meters: [], counts: []})});
    assert.deepEqual(room.sharedKeys(), {}, 'nothing to publish while waiting');
    assert.equal(room.waiting(), true);
    // A log of one's own and a delivery while waiting: held, not put on the fresh fire.
    room.contribute({do: 'meter_add', meter: 'fire', amount: 15});
    room.contribute({do: 'collect', objective: 'wood'});
    await settle();
    clock.t += 6;
    answer = {ready: true, time: EPOCH + 1006, meters: [{id: 'fire', value: 20, rate: 0.2}], counts: [{id: 'wood', count: 1}]};
    room.sharedKeys();
    await settle();
    assert.equal(room.waiting(), false);
    clock.t += 1;
    const keys = room.sharedKeys();
    assert.equal(keys['rv:fire'], 3480, 'the server\'s 20, the held log (+15), less 1 s at 0.2');
    assert.equal(keys['rc:wood'], 2, 'the server\'s 1 and the held delivery');
});

test('a driver that never hears from the server stops waiting after SEED_GIVEUP and keeps its own room', async() => {
    const clock = {t: EPOCH + 1000};
    const {room} = alone(clock, [{ready: false, time: 0, meters: [], counts: []}]);
    room.sharedKeys();
    await settle();
    clock.t += SEED_GIVEUP + 1;
    room.sharedKeys();
    await settle();
    assert.equal(room.waiting(), false);
    assert.ok(Number.isInteger(room.sharedKeys()['rv:fire']));
});
