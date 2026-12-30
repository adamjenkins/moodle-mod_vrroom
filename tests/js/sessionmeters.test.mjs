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
 * The session's meter clock (step 3): in a room with meters the page evaluates up to now, as the server does, so the
 * bars run down between the student's actions; what a threshold does on the way down (a say, a failed attempt) comes
 * once, as an event's effects do; a meter that fails the attempt closes the session with the room's reason.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/sessionmeters.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');

// The fire starts at 10 and loses 1 a second: low at 5 (a notice), out at 0 (the attempt fails).
const GRAPH = {
    schema: 'vrroom-graph/1',
    meters: [{id: 'fire', name: 'The fire', start: 10, min: 0, max: 100, decay: 1, shown: 'number', thresholds: [
        {id: 'low', at: 5, direction: 'down'}, {id: 'out', at: 0, direction: 'down'}]}],
    objectives: [{id: 'o1', type: 'interact', title: 'Ring', target: 'bell', points: 1}],
    rules: [
        {id: 'warn', on: {on: 'meter', meter: 'fire', threshold: 'low'}, actions: [{do: 'say', text: 'The fire is low.'}]},
        {id: 'dark', on: {on: 'meter', meter: 'fire', threshold: 'out'},
            actions: [{do: 'fail_attempt', reason: 'The fire went out'}]},
    ],
};

/**
 * A preview session whose clock is moved by hand, and what it told its listeners.
 *
 * @param {Object} graph the graph
 * @returns {Object} {session, messages, at(seconds)}
 */
const clocked = (graph = GRAPH) => {
    const realnow = Date.now;
    let ms = 1_000_000;
    Date.now = () => ms;
    const session = createSession({graph: graph, cmid: 1, attemptid: 0, contextid: 1, preview: true});
    Date.now = realnow;
    const messages = [];
    session.on((message) => messages.push(message));
    session.active = true;
    return {session, messages, at: (seconds) => {
        Date.now = () => 1_000_000 + seconds * 1000;
        try {
            session.tickMeters();
        } finally {
            Date.now = realnow;
        }
    }};
};

const said = (messages) => messages.filter((m) => m.type === 'change').flatMap((m) => m.effects)
    .filter((e) => e.do === 'say').map((e) => e.text);

test('the bars run down between the student\'s actions', () => {
    const {session, messages, at} = clocked();
    at(3);
    const meters = messages.filter((m) => m.type === 'meters').pop().meters;
    assert.deepEqual(meters.map((m) => [m.id, m.name, m.shown, m.value, m.min, m.max]),
        [['fire', 'The fire', 'number', 7, 0, 100]]);
    assert.deepEqual(meters[0].thresholds, [{id: 'low', at: 5, up: false}, {id: 'out', at: 0, up: false}]);
    assert.equal(session.getMeters()[0].value, 7);
    assert.deepEqual(said(messages), []);
});

test('a threshold passed with no event says its line once', () => {
    const {messages, at} = clocked();
    at(4);
    at(6);
    at(6.5);
    at(8);
    assert.deepEqual(said(messages), ['The fire is low.']);
});

test('a meter that runs out closes the session, with the room\'s reason', () => {
    const {session, messages, at} = clocked();
    at(9);
    assert.equal(session.closed, false);
    at(11);
    assert.equal(session.closed, true);
    assert.deepEqual(messages.filter((m) => m.type === 'closed'), [{type: 'closed', failed: 'The fire went out'}]);
    // Once closed, the clock does nothing more.
    const count = messages.length;
    at(12);
    assert.equal(messages.length, count);
});

test('a room without meters has no meter clock and nothing to show', () => {
    const {session, messages, at} = clocked({schema: 'vrroom-graph/1', objectives: [], rules: []});
    at(5);
    assert.deepEqual(session.getMeters(), []);
    assert.equal(session.hasMeters(), false);
    assert.deepEqual(messages, []);
});

test('a task hidden at the start is told of only once a rule shows it', () => {
    const {session, messages} = clocked({schema: 'vrroom-graph/1', hidden: ['q'],
        objectives: [{id: 'a', type: 'interact', title: 'A', target: 'bell'}, {id: 'q', type: 'interact', title: 'Q', target: 'cup'}],
        rules: [{id: 'r', on: {on: 'objective_completed', objective: 'a'}, actions: [{do: 'show', target: 'q'}]}]});
    assert.ok(session.getState().hidden.has('q'));
    session.record('interacted', 'object', 'bell', 'room');
    const change = messages.filter((m) => m.type === 'change').pop();
    assert.deepEqual(change.revealed.map((o) => o.id), ['q']);
    assert.ok(!session.getState().hidden.has('q'));
});

test('a locked question says what comes first, by its name; never a hidden task', () => {
    const task = (id, slot, after, more = {}) => ({id: id, type: 'answer_question', title: id.toUpperCase(), slot: slot,
        ...(after ? {unlock: {after: after}} : {}), ...more});
    const {session} = clocked({schema: 'vrroom-graph/1', hidden: ['d'], rules: [], objectives: [task('a', 1), task('b', 2, ['a']),
        task('c', 3, ['b']), task('d', 4), task('e', 5, ['d']), {id: 'v', type: 'visit_zone', title: 'V', zone: 'hall', unlock: {after: ['c']}}]});
    session.lockedwords = {comesfirst: 'First: {first}', questionlocked: 'Not open.', stationlocked: 'Closed.'};
    assert.equal(session.lockedText({slot: 2}), 'First: A');
    assert.equal(session.lockedText({slot: 3}), 'First: A', 'the first open one on the way');
    assert.equal(session.lockedText({id: 'hall'}), 'First: A');
    assert.equal(session.lockedText({slot: 5}), 'Not open.', 'a hidden task is not named');
    assert.equal(session.lockedText({id: 'nowhere'}), 'Closed.');
});

test('what the last step of a walk gives shows on the meter, though the walk ends with it', () => {
    const {session, messages, at} = clocked({schema: 'vrroom-graph/1',
        meters: [{id: 'xp', name: 'XP', start: 75, min: 0, max: 100}],
        objectives: [{id: 'bye', type: 'interact', title: 'Say goodbye', target: 'tilda', required: true}],
        rules: [{id: 'r', on: {on: 'objective_completed', objective: 'bye'},
            actions: [{do: 'meter_add', meter: 'xp', amount: 25}]}]});
    at(1);
    session.record('interacted', 'object', 'tilda', 'room');
    session.stop();
    assert.equal(messages.filter((m) => m.type === 'meters').pop().meters[0].value, 100);
});

test('a page left open for over two hours still plays what comes next', () => {
    const {session, messages, at} = clocked({schema: 'vrroom-graph/1',
        meters: [{id: 'timer', name: 'Timer', start: 100, min: 0, max: 100, decay: 50,
            thresholds: [{id: 'zero', at: 0, direction: 'down'}]}],
        objectives: [{id: 'a', type: 'interact', title: 'A', target: 'bell'}],
        rules: [{id: 'tick', once: false, on: {on: 'meter', meter: 'timer', threshold: 'zero'},
            actions: [{do: 'meter_set', meter: 'timer', value: 100}, {do: 'say', text: 'Tick'}]},
        {id: 'r', on: {on: 'objective_completed', objective: 'a'}, actions: [{do: 'say', text: 'Ding'}]},
        // With a rule on a clock time an action carries its second.
        {id: 'noon', on: {on: 'time_reached', time: 'noon'}, actions: [{do: 'say', text: 'Noon'}]}]});
    at(7000);
    at(7300);
    const realnow = Date.now;
    Date.now = () => 1_000_000 + 7301000;
    try {
        session.record('interacted', 'object', 'bell', 'room');
    } finally {
        Date.now = realnow;
    }
    assert.ok(said(messages).includes('Ding'));
});

test('a meter a rule sets runs down from the moment of the student\'s action, as on the server', () => {
    const {session, at} = clocked({...GRAPH, rules: [{id: 'fuel', once: false, on: {on: 'event', verb: 'interacted', id: 'log'},
        actions: [{do: 'meter_set', meter: 'fire', value: 10}]}]});
    at(4);
    const realnow = Date.now;
    Date.now = () => 1_004_000;
    try {
        session.record('interacted', 'object', 'log', 'room');
    } finally {
        Date.now = realnow;
    }
    at(6);
    assert.equal(session.getMeters()[0].value, 8);
});

test('what the clock did just before the server\'s answer came is still said', () => {
    const {session, messages, at} = clocked();
    at(4);
    const realnow = Date.now;
    Date.now = () => 1_005_200;
    try {
        // As reconcile() does with an answer that brings nothing new.
        session.update(false);
    } finally {
        Date.now = realnow;
    }
    at(5.5);
    at(6);
    assert.deepEqual(said(messages), ['The fire is low.']);
});

test('an action in a room with a ringing timer says its own line, not the last ring again', () => {
    const {session, messages, at} = clocked({schema: 'vrroom-graph/1',
        meters: [{id: 'timer', name: 'Timer', start: 100, min: 0, max: 100, decay: 50,
            thresholds: [{id: 'zero', at: 0, direction: 'down'}]}],
        objectives: [{id: 'a', type: 'interact', title: 'A', target: 'bell'}],
        rules: [{id: 'tick', once: false, on: {on: 'meter', meter: 'timer', threshold: 'zero'},
            actions: [{do: 'meter_set', meter: 'timer', value: 100}, {do: 'say', text: 'Tick'}]},
        {id: 'r', on: {on: 'objective_completed', objective: 'a'}, actions: [{do: 'say', text: 'Ding'}]}]});
    at(9);
    const before = said(messages).length;
    const realnow = Date.now;
    Date.now = () => 1_000_000 + 9500;
    try {
        session.record('interacted', 'object', 'bell', 'room');
    } finally {
        Date.now = realnow;
    }
    assert.deepEqual(said(messages).slice(before), ['Ding']);
});
