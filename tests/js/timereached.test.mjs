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
 * Tests of the room clock's rule trigger time_reached in the browser's evaluator (graph.js, DESIGN-airport-round §3)
 * and the session that feeds it (session.js): it fires once at the scaled second, in time order at load for a resumed
 * attempt already past, never for a time that never comes and not again after a house-rule reset; a graph without it
 * evaluates as before.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/timereached.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, validate} from '../../runtime/builtin/amd/src/graph.js';
import {english} from './support/lang-en.mjs';

// The statement queue's timers and page-leave listeners, which these tests never fire.
globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');

const GRAPH = {
    schema: 'vrroom-graph/1',
    objectives: [{id: 'board', type: 'visit_zone', zone: 'boarding', title: 'Board by {time:departure}', points: 1,
        required: true}],
    rules: [
        {id: 'late', on: {on: 'time_reached', time: 'departure'},
            actions: [{do: 'fail_attempt', reason: 'You missed your flight'}]},
        {id: 'call', on: {on: 'time_reached', time: 'boarding'}, actions: [{do: 'say', text: 'Now boarding at gate 7.'}]},
    ],
};

const says = (result) => result.effects.filter((e) => e.do === 'say').map((e) => e.text);

test('a graph with time_reached is valid; a time that is not a name is not', () => {
    assert.deepEqual(validate(GRAPH), []);
    const bad = JSON.parse(JSON.stringify(GRAPH));
    bad.rules[0].on.time = 'Departure!';
    assert.deepEqual(english(validate(bad)), ['rules[0].on.time must be the name of a time of the room clock']);
});

test('time_reached fires once at the scaled second', () => {
    const times = {boarding: 480, departure: 720};
    assert.deepEqual(says(evaluate(GRAPH, [], {times: times, now: 479})), []);
    assert.deepEqual(says(evaluate(GRAPH, [], {times: times, now: 480})), ['Now boarding at gate 7.']);
    const later = evaluate(GRAPH, [], {times: times, now: 700});
    assert.deepEqual(says(later), ['Now boarding at gate 7.']);
    assert.equal(later.failed, null);
    assert.equal(evaluate(GRAPH, [], {times: times, now: 720}).failed, 'You missed your flight');
    // Half time pressure: the times come twice as late (the session scales them).
    assert.equal(evaluate(GRAPH, [], {times: {boarding: 960, departure: 1440}, now: 1000}).failed, null);
});

test('a resumed attempt already past both fires them at load in the order of the times', () => {
    const graph = JSON.parse(JSON.stringify(GRAPH));
    graph.rules[0].actions = [{do: 'say', text: 'Departed.'}];
    assert.deepEqual(says(evaluate(graph, [], {times: {boarding: 480, departure: 720}, now: 5000})),
        ['Now boarding at gate 7.', 'Departed.']);
    // Events with their seconds: the time comes between them.
    const events = [{verb: 'entered', type: 'zone', id: 'shop', t: 100}, {verb: 'entered', type: 'zone', id: 'cafe', t: 600}];
    const result = evaluate(graph, events, {times: {boarding: 480, departure: 720}, now: 650});
    assert.deepEqual(result.effects.map((e) => [e.event, e.text]), [[1, 'Now boarding at gate 7.']]);
});

test('a time that never comes (a deadline with time pressure off) never fires', () => {
    const result = evaluate(GRAPH, [], {times: {boarding: 480, departure: null}, now: 1e7});
    assert.equal(result.failed, null);
    assert.deepEqual(says(result), ['Now boarding at gate 7.']);
    // A time the clock does not have never fires either.
    assert.deepEqual(says(evaluate(GRAPH, [], {times: {}, now: 1e7})), []);
});

test('a house-rule reset does not undo time: the time does not fire again', () => {
    const events = [{verb: 'entered', type: 'rule', id: 'hr1', t: 500}, {verb: 'reset', type: 'rule', id: 'hr1', t: 600}];
    const result = evaluate(GRAPH, events, {times: {boarding: 480, departure: 720}, now: 700});
    assert.deepEqual(says(result), ['Now boarding at gate 7.']);
});

test('a graph without time_reached evaluates as before, with or without times', () => {
    const graph = {schema: 'vrroom-graph/1', objectives: [{id: 'o', type: 'interact', target: 'x', title: 'X', points: 1}],
        rules: [{id: 'r', on: {on: 'objective_completed', objective: 'o'}, actions: [{do: 'say', text: 'Done.'}]}]};
    const events = [{verb: 'interacted', type: 'object', id: 'x'}];
    assert.deepEqual(evaluate(graph, events, {times: {boarding: 1}, now: 99}), evaluate(graph, events));
});

test('the session gives the evaluator the scene\'s clock and writes its times in objective titles', () => {
    const now = Math.floor(Date.now() / 1000);
    const scene = {id: 's1', clock: {times: {boarding: 8, departure: 12}, deadlines: ['departure']}};
    const config = (pressure, ago) => ({graph: GRAPH, cmid: 1, attemptid: 1, contextid: 1, preview: false,
        timestart: now - ago, timepressure: pressure, timezone: 'Asia/Tokyo', scenes: [scene], events: []});
    // Ten minutes in at full pressure: boarding (8 min) has come, departure (12) not yet.
    let session = createSession(config(1, 600));
    assert.deepEqual(session.clockTimes(), {boarding: 480, departure: 720});
    assert.deepEqual(says(session.local), ['Now boarding at gate 7.']);
    assert.equal(session.local.failed, null);
    assert.match(session.getState().objectives[0].title, /^Board by \d\d:\d\d$/);
    // Time pressure off: the deadline never comes; boarding still does.
    session = createSession(config(0, 100000));
    assert.equal(session.clockTimes().departure, null);
    assert.equal(session.local.failed, null);
    const facts = session.conditionFacts();
    assert.ok(facts.now >= 100000);
    assert.equal(facts.times.boarding, 480);
    // A room with no clock: no times, nothing fired.
    session = createSession(Object.assign(config(1, 100000), {scenes: [{id: 's1'}]}));
    assert.deepEqual(session.clockTimes(), {});
    assert.deepEqual(says(session.local), []);
});

test('end_attempt ends the attempt as complete: nothing after it counts, and the deadline then fails nothing', () => {
    const graph = JSON.parse(JSON.stringify(GRAPH));
    graph.rules.push({id: 'boarded', on: {on: 'objective_completed', objective: 'board'},
        actions: [{do: 'end_attempt'}, {do: 'fail_attempt', reason: 'In the same rule'}]});
    assert.deepEqual(validate(graph), []);
    const times = {boarding: 480, departure: 720};
    const events = [{verb: 'entered', type: 'zone', id: 'boarding', t: 500}, {verb: 'entered', type: 'zone', id: 'cafe', t: 600}];
    for (const now of [undefined, 721, 5000]) {
        const result = evaluate(graph, events, {times: times, now: now});
        assert.equal(result.ended, true);
        assert.equal(result.failed, null);
        assert.deepEqual(result.eventStatus || result.eventstatus, ['applied', 'ignored']);
    }
    const without = evaluate(GRAPH, events, {times: times, now: 721});
    assert.equal(without.ended, false);
    assert.equal(without.failed, 'You missed your flight');
});
