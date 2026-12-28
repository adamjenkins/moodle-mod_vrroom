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
 * A room that starts again within the visit (session.js, start_again): what the page is told, what is kept, where the student
 * is put, and what becomes of an answer of the server's from the round before.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/sessionagain.test.mjs`.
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

const on = (id) => ({on: 'event', verb: 'interacted', type: 'object', id: id});
// The night runs for 100 seconds; at its end, or at the bell, the room starts again.
const GRAPH = {
    schema: 'vrroom-graph/1', hidden: ['bridge'],
    meters: [{id: 'night', name: 'The night', start: 100, min: 0, max: 100, decay: 1, shown: 'bar',
        thresholds: [{id: 'strikes', at: 0, direction: 'down'}]}],
    objectives: [{id: 'vase', type: 'interact', title: 'Vase', target: 'vase', points: 2, required: true},
        {id: 'coin', type: 'interact', title: 'Coin', target: 'coin', points: 1}],
    rules: [
        {id: 'hello', on: {on: 'start'}, actions: [{'do': 'say', text: 'Evening falls.'}, {'do': 'give', item: 'lamp'}]},
        {id: 'wren', on: on('wren'), actions: [{'do': 'give', item: 'n_wren'}, {'do': 'show', target: 'bridge'}]},
        {id: 'midnight', on: {on: 'meter', meter: 'night', threshold: 'strikes'}, actions: [{'do': 'say', text: 'Twelve.'},
            {'do': 'say', text: 'Too late.', delay: 5}, {'do': 'start_again', target: 'bench', keep: {items: ['n_wren'], tasks: ['coin']}}]},
        {id: 'bell', on: on('bell'), actions: [{'do': 'start_again', target: 'gate', keep: {items: 'all'}}]},
    ],
};

/**
 * A preview session whose clock is moved by hand.
 *
 * @returns {Object} {session, messages, use(id, seconds), at(seconds)}
 */
const visit = () => {
    const real = Date.now;
    const by = (seconds, act) => {
        Date.now = () => 1_000_000 + seconds * 1000;
        try {
            return act();
        } finally {
            Date.now = real;
        }
    };
    const session = by(0, () => createSession({graph: GRAPH, cmid: 1, attemptid: 0, contextid: 1, preview: true}));
    const messages = [];
    session.on((message) => messages.push(message));
    session.active = true;
    return {session, messages, use: (id, seconds) => by(seconds, () => session.record('interacted', 'object', id, 'room')),
        at: (seconds) => by(seconds, () => session.tickMeters()), by};
};

const again = (messages) => messages.filter((m) => m.type === 'change' && m.again);

test('the clock starts the room again: the last words, the way to the start point, then what the start says', () => {
    const {session, messages, use, at, by} = visit();
    use('wren', 1);
    use('vase', 2);
    use('coin', 3);
    assert.ok(!session.getState().hidden.has('bridge'));
    at(100.5);
    const [message, ...more] = again(messages);
    assert.equal(more.length, 0);
    assert.deepEqual(message.effects.map((e) => e.text || e.target), ['Twelve.', 'bench', 'Evening falls.'],
        'what was still to come of the old round is over with it');
    assert.deepEqual([message.unlocked, message.revealed], [[], []], 'nothing is new to do, it is all as at the start');
    const state = session.getState();
    assert.equal(state.byid.vase.status, 'available');
    assert.equal(state.byid.coin.status, 'completed');
    assert.equal(state.score, 1, 'no marks are lost');
    assert.equal(state.allrequiredcompleted, true);
    assert.ok(state.hidden.has('bridge'));
    assert.deepEqual(by(101, () => [...session.conditionFacts().items]).sort(), ['lamp', 'n_wren']);
    assert.equal(session.takeLanding(), 'bench');
    assert.equal(session.takeLanding(), null, 'told once');
});

test('what was used, and the round, are those of the round that has begun', () => {
    const {session, use, by} = visit();
    use('wren', 1);
    assert.equal(session.wasUsed('wren'), true);
    assert.equal(by(1, () => session.conditionFacts().round), 1);
    use('bell', 2);
    assert.equal(session.wasUsed('wren'), false);
    assert.equal(session.roundStart(), session.allEvents().length);
    const facts = by(2, () => session.conditionFacts());
    assert.equal(facts.round, 2);
    assert.equal(facts.used.size, 0);
    use('bell', 3);
    assert.equal(by(3, () => session.conditionFacts().round), 3);
});

test('an answer of the server\'s from the round before undoes nothing', () => {
    const {session, use} = visit();
    use('vase', 2);
    // What reconcile() has when the room starts again: the vase done, no word of a second round.
    session.serverstate = {objectives: [{id: 'vase', status: 'completed', earned: 2}], hidden: [], items: ['old'], meters: []};
    session.serverfresh = true;
    use('bell', 3);
    assert.equal(session.serverfresh, false);
    assert.equal(session.getState().byid.vase.status, 'available');
    assert.ok(session.getState().hidden.has('bridge'));
});

test('a task done again in a later round brings no more marks', () => {
    const {session, use} = visit();
    use('vase', 1);
    use('bell', 2);
    use('vase', 3);
    use('bell', 4);
    assert.equal(session.getState().score, 0.66667);
});
