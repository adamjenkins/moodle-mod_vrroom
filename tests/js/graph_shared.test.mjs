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
