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
 * The browser's evaluator in a live room whose meters are the whole room's (graph.js evaluate, option shared in its
 * browser form: present and track; DESIGN-shared-state §5 and "Stage 1 log"): inert without it; while present the
 * room's track is the meter, its jumps fire thresholds; this visitor's own meter actions are listed for the driver,
 * not applied; a room task waits for this visitor's part; leaving, the own fire carries on from the room's.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, validate} from '../../runtime/builtin/amd/src/graph.js';
import {english} from './support/lang-en.mjs';

/**
 * The campground's fire as a graph: a log into the pit adds 15; the fire full (90, up) is a task; out (0) fails.
 *
 * @param {string|null} scope
 * @param {Object} task extra task fields
 * @returns {Object}
 */
const camp = (scope, task = {}) => ({
    schema: 'vrroom-graph/1',
    hidden: [],
    meters: [{id: 'fire', name: 'Fire', start: 60, min: 0, max: 100, decay: 1, ...(scope ? {scope} : {}),
        thresholds: [{id: 'full', at: 90, direction: 'up'}, {id: 'out', at: 0, direction: 'down'}]}],
    objectives: [{id: 'build', title: 'Build the fire up', type: 'meter_reached', meter: 'fire', threshold: 'full',
        points: 1, required: true,
        ...task}],
    rules: [
        {id: 'log', on: {on: 'event', verb: 'interacted', type: 'object', id: 'log'}, once: false,
            actions: [{do: 'meter_add', meter: 'fire', amount: 15}]},
        {id: 'out', on: {on: 'meter', meter: 'fire', threshold: 'out'}, actions: [{do: 'fail_attempt', reason: 'Out'}]},
    ],
});

const log = (t) => ({verb: 'interacted', type: 'object', id: 'log', scene: 's', fraction: null, t});

test('a room meter and a room task validate; each their own stays as it was', () => {
    assert.deepEqual(validate(camp('room', {scope: 'room'})), []);
    assert.deepEqual(validate(camp(null)), []);
    assert.deepEqual(validate(camp('shared')), [], 'shared is a synonym of room');
});

test('inert unless used: without the shared option the run is exactly as before', () => {
    const events = [log(5), log(10)];
    const plain = evaluate(camp('room', {scope: 'room'}), events, {now: 20});
    const before = evaluate(camp(null), events, {now: 20});
    assert.deepEqual({...plain, objectives: null}, {...before, objectives: null});
    assert.equal(plain.shared, undefined, 'no shared part in the result');
    assert.equal(plain.meters.fire, 70);
});

test('while present the room\'s track is the fire; own logs are listed for the driver, not applied here', () => {
    const shared = {meters: ['fire'], present: [[0, Infinity]], track: {fire: [[0, 60, 1], [10, 80, 1]]}};
    const r = evaluate(camp('room', {scope: 'room'}), [log(8)], {now: 12, shared});
    assert.equal(r.meters.fire, 78, 'the room\'s value: 80 at 10, down 1 a second');
    assert.equal(r.shared.actions.length, 1);
    assert.deepEqual({...r.shared.actions[0], t: undefined}, {i: 0, n: 1, cause: 'event', do: 'meter_add', meter: 'fire',
        amount: 15, t: undefined});
    assert.deepEqual(r.shared.contributed, ['fire']);
});

test('the room reaches full: earned only with a part in it (credit contributed), at once with credit present', () => {
    const shared = {meters: ['fire'], present: [[0, Infinity]], track: {fire: [[0, 60, 0], [10, 95, 0]]}};
    const idle = evaluate(camp('room', {scope: 'room'}), [], {now: 12, shared});
    assert.equal(idle.objectives.build.status, 'available', 'someone else built it: not earned yet');
    const helped = evaluate(camp('room', {scope: 'room'}), [log(11)], {now: 12, shared});
    assert.equal(helped.objectives.build.status, 'completed', 'a log of one\'s own while it is still full earns it');
    const there = evaluate(camp('room', {scope: 'room', credit: 'present'}), [], {now: 12, shared});
    assert.equal(there.objectives.build.status, 'completed', 'credit present: being there is enough');
});

test('the room\'s fire goes out while present: the attempt fails; after leaving, its own copy carries on', () => {
    const out = {meters: ['fire'], present: [[0, Infinity]], track: {fire: [[0, 10, 1]]}};
    assert.equal(evaluate(camp('room'), [], {now: 15, shared: out}).failed, 'Out');
    const left = {meters: ['fire'], present: [[0, 5]], track: {fire: [[0, 50, 1]]}};
    const r = evaluate(camp('room'), [], {now: 10, shared: left});
    assert.equal(r.failed, null);
    assert.equal(r.meters.fire, 40, 'left at 45, its own fire carried on from there at its own rate');
    assert.deepEqual(r.shared.room, {}, 'no room value once gone');
});

test('a jump of the room\'s fire fires the thresholds it passes, in its direction', () => {
    const shared = {meters: ['fire'], present: [[0, Infinity]], track: {fire: [[0, 60, 0], [5, 0, 0]]}};
    assert.equal(evaluate(camp('room'), [], {now: 6, shared}).failed, 'Out', 'a jump down through 0 fails it');
});

test('a meter each their own is not touched by the shared option', () => {
    const shared = {meters: ['fire'], present: [[0, Infinity]], track: {fire: [[0, 10, 0]]}};
    const r = evaluate(camp(null), [], {now: 5, shared});
    assert.equal(r.meters.fire, 55, 'its own fire only');
});

/**
 * A woodpile: bring 3 logs into the ring, as a room task (scope room) or each their own.
 *
 * @param {string|null} scope
 * @param {Object} task extra task fields
 * @returns {Object}
 */
const woodpile = (scope, task = {}) => ({
    schema: 'vrroom-graph/1',
    hidden: [],
    objectives: [{id: 'wood', title: 'Bring three logs', type: 'collect', targets: ['log'], into: 'ring', count: 3,
        points: 1, required: true, min_interval: 0, ...(scope ? {scope} : {}), ...task}],
    rules: [],
});
const took = (n, t) => ({verb: 'took', type: 'object', id: 'log', related: `log#${n}`, scene: 's', fraction: null, t});
const carried = (n, t) => ({verb: 'carried', type: 'zone', id: 'ring', related: `log#${n}`, scene: 's', fraction: null, t});
const deliver = (n, t) => [took(n, t - 1), carried(n, t)];

test('a room collect needs a zone: the same message as the server', () => {
    assert.deepEqual(validate(woodpile('room')), []);
    const nozone = woodpile('room');
    delete nozone.objectives[0].into;
    nozone.objectives[0].targets = ['log', 'log2', 'log3'];
    assert.ok(english(validate(nozone)).includes('objectives[0].scope room needs into: a room counts deliveries into a zone'));
});

test('inert unless used: a room collect without the option counts this student\'s own deliveries, as before', () => {
    const events = [...deliver(1, 5), ...deliver(2, 10), ...deliver(3, 15)];
    const room = evaluate(woodpile('room'), events, {now: 20});
    const own = evaluate(woodpile(null), events, {now: 20});
    assert.equal(room.objectives.wood.status, 'completed');
    assert.deepEqual(room.objectives, own.objectives);
    assert.equal(room.shared, undefined);
});

test('in the live room the count is the room\'s; it completes with a part of one\'s own, or at once with credit present', () => {
    const shared = {meters: [], objectives: ['wood'], present: [[0, Infinity]], track: {'o:wood': [[0, 0], [10, 3]]}};
    const idle = evaluate(woodpile('room'), [], {now: 12, shared});
    assert.equal(idle.objectives.wood.status, 'available', 'the others brought all three: not earned without a part');
    assert.deepEqual(idle.shared.collect, {wood: 3});
    const helped = evaluate(woodpile('room'), deliver(1, 5), {now: 12, shared});
    assert.equal(helped.objectives.wood.status, 'completed', 'one log of one\'s own is a part in it');
    assert.deepEqual(helped.shared.contributed, ['wood']);
    assert.deepEqual(helped.shared.actions.map((a) => [a.i, a.cause, a.do, a.objective]), [[1, 'event', 'collect', 'wood']]);
    const late = evaluate(woodpile('room'), deliver(1, 11), {now: 12, shared});
    assert.equal(late.objectives.wood.status, 'completed', 'a part after the room reached it still earns it');
    const there = evaluate(woodpile('room', {credit: 'present'}), [], {now: 12, shared});
    assert.equal(there.objectives.wood.status, 'completed');
});

test('leaving keeps the room\'s count as one\'s own; joining takes the room\'s', () => {
    // Present until 10, when the room had 2; one more of one's own after that completes it.
    const left = {meters: [], objectives: ['wood'], present: [[0, 10]], track: {'o:wood': [[0, 0], [8, 2]]}};
    const alone = evaluate(woodpile('room'), deliver(1, 20), {now: 25, shared: left});
    assert.equal(alone.objectives.wood.status, 'completed', '2 from the room and 1 alone make 3');
    const notyet = evaluate(woodpile('room'), [], {now: 25, shared: left});
    assert.equal(notyet.objectives.wood.status, 'available');
    // Two alone before joining are not added to the room's 1.
    const joins = {meters: [], objectives: ['wood'], present: [[20, Infinity]], track: {'o:wood': [[0, 0], [15, 1]]}};
    const mid = evaluate(woodpile('room'), [...deliver(1, 5), ...deliver(2, 8)], {now: 25, shared: joins});
    assert.equal(mid.objectives.wood.status, 'available');
    assert.deepEqual(mid.shared.collect, {wood: 1});
});

test('waiting for the room\'s values (hold): the room fire neither runs down nor fires, an own log is only listed', () => {
    // Joined at 0, no checkpoint yet, 100 s on: without hold the fire would be the own one, 60 run down to out.
    const shared = {meters: ['fire'], present: [[0, Infinity]], track: {}, hold: true};
    const r = evaluate(camp('room', {scope: 'room'}), [log(5), log(6), log(7)], {now: 100, shared});
    assert.equal(r.failed, null, 'no "out" on a value about to be replaced');
    assert.equal(r.meters.fire, 60, 'held: not run down, the logs not added here');
    assert.equal(r.objectives.build.status, 'available', 'no task on a held meter');
    assert.equal(r.shared.actions.length, 3, 'the logs are listed for the driver');
    // The same without hold: the own fire is used and goes out (what the hold is for).
    const nohold = evaluate(camp('room', {scope: 'room'}), [], {now: 100, shared: {...shared, hold: false}});
    assert.notEqual(nohold.failed, null);
});
