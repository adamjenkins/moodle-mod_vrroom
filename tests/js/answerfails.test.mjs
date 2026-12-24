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
 * An answer or a hint that fails the attempt closes the room at once, with the room's reason, as a meter that runs out does.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/answerfails.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/page.mjs';

Object.assign(globalThis.window, {setInterval: () => 0, clearInterval: () => null});
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');

const STATE = {state: 'inprogress', servertime: 1800000000, objectives: [], hidden: []};
const GRAPH = {
    schema: 'vrroom-graph/1',
    objectives: [{id: 'q-1', type: 'answer_question', title: 'Open the safe', slot: 1, points: 2, required: true,
        'pass_fraction': 1, hints: [{id: 'hn-1', penalty: 0}]}],
    rules: [{id: 'boom', on: {on: 'event', verb: 'answered', type: 'question', id: '1'},
        actions: [{'do': 'fail_attempt', reason: 'The alarm went off'}]}],
};

/**
 * A session whose server gives one answer, and what it told its listeners about closing.
 *
 * @param {Object} answer
 * @returns {Object} {session, closed: Object[]}
 */
const sessionWith = (answer) => {
    globalThis.vrroomTestCore = {call: () => [Promise.resolve(answer)]};
    const session = createSession({graph: GRAPH, cmid: 1, attemptid: 5, contextid: 1, preview: false, scenes: [{id: 's1'}],
        events: [], state: STATE});
    const closed = [];
    session.on((change) => change.type === 'closed' && closed.push(change));
    return {session, closed};
};

test('the answer that fails the attempt closes the room, with the reason', async() => {
    const {session, closed} = sessionWith({fraction: 0, status: 'gradedwrong', retry: false, state: {...STATE, state: 'failed'}});
    const result = await session.submitResponses(1, [{name: 'q1:1_answer', value: '0'}]);
    assert.equal(result.retry, false);
    assert.equal(session.closed, true);
    assert.deepEqual(closed.map((change) => change.failed), ['The alarm went off']);
});

test('an answer in an attempt that goes on leaves the room open', async() => {
    const {session, closed} = sessionWith({fraction: null, status: 'invalid', retry: false, state: STATE});
    await session.submitResponses(1, [{name: 'q1:1_answer', value: ''}]);
    assert.equal(session.closed, false);
    assert.deepEqual(closed, []);
});

test('a hint whose cost fails the attempt closes the room', async() => {
    const {session, closed} = sessionWith({hintid: 'hn-1', text: 'Left.', hintsused: 1, hintstotal: 1,
        state: {...STATE, state: 'failed'}});
    await session.requestHint('q-1');
    assert.equal(session.closed, true);
    assert.equal(closed.length, 1);
});

test('the server\'s clock is no earlier than any answer said: a slow answer does not put it back', () => {
    const {session} = sessionWith({});
    const real = Date.now;
    let now = 1800000100000;
    Date.now = () => now;
    // An answer says whole seconds, and comes after a while: at `after` ms the server's clock was `true` s.
    const answer = (after, at) => {
        now = 1800000100000 + after;
        session.setServerState({...STATE, servertime: at}, true);
    };
    try {
        session.clockknown = false;
        answer(0, 1800000090);
        assert.equal(session.clockoffset, -10000);
        answer(5000, 1800000097);
        assert.equal(session.clockoffset, -8000, 'nearer the truth');
        answer(9000, 1800000098);
        assert.equal(session.clockoffset, -8000, 'one that took three seconds longer');
        // The device's own clock was set back an hour's worth: begun anew.
        answer(9000 + 3600000, 1800000102);
        assert.equal(session.clockoffset, 1800000102000 - now);
    } finally {
        Date.now = real;
    }
});
