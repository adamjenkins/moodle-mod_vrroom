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
 * The statement queue (vrroomruntime_builtin/statements): what a student did while the site was being upgraded is sent
 * again when the site is back; what the server really refused is not.
 *
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/statementqueue.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

let tick = () => null;
globalThis.window = Object.assign(globalThis.window || {}, {setInterval: (f) => {
    tick = f;
    return 1;
}, clearInterval: () => null});
globalThis.document = {addEventListener: () => null, removeEventListener: () => null, visibilityState: 'visible'};
const {createQueue} = await import('../../runtime/builtin/amd/src/statements.js');

const settle = () => new Promise((resolve) => setImmediate(resolve));

/**
 * A queue whose server gives these answers, one a request: an Error-like object is a refusal, anything else is accepted.
 *
 * @param {Object[]} answers
 * @returns {Object} {queue, sent: ids of each request, done: the batches reported, later(seconds)}
 */
const served = (answers) => {
    const sent = [];
    const done = [];
    const realnow = Date.now;
    globalThis.vrroomTestCore = {call: ([request]) => {
        const batch = JSON.parse(request.args.requestjson);
        sent.push(batch.map((s) => s.id));
        const answer = answers.shift();
        return [answer && answer.errorcode ? Promise.reject(answer) : Promise.resolve(batch.map(() => true))];
    }};
    const queue = createQueue({maxbatch: 50}, (result) => done.push(result));
    return {queue, sent, done, later: async(seconds) => {
        Date.now = () => realnow() + seconds * 1000;
        try {
            tick();
            await settle();
        } finally {
            Date.now = realnow;
        }
    }};
};

const goal = {id: 'goal', verb: {display: {en: 'interacted'}}};

test('what is done while the site is being upgraded is kept, and sent again when the site is back', async() => {
    const {queue, sent, done, later} = served([{errorcode: 'upgraderunning', message: 'Site is being upgraded'}]);
    queue.push(goal);
    await settle();
    assert.equal(queue.pending(), 1);
    assert.equal(done.length, 0);
    await later(3);
    assert.deepEqual(sent, [['goal'], ['goal']]);
    assert.equal(queue.pending(), 0);
    assert.deepEqual(done.map((d) => d.accepted), [[true]]);
    queue.stop();
});

test('what the server refuses for good is dropped and not sent again', async() => {
    const {queue, sent, done, later} = served([{errorcode: 'xapi', message: 'No statement can be processed.'}]);
    queue.push(goal);
    await settle();
    assert.equal(queue.pending(), 0);
    assert.equal(done.length, 1);
    await later(3);
    assert.deepEqual(sent, [['goal']]);
    queue.stop();
});
