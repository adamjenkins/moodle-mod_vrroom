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
 * What a student did while the site says "not now" (an upgrade) is not lost when they finish, or reload the page, before
 * it could be sent.
 *
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/notnow.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const store = () => {
    const kept = new Map();
    return {getItem: (k) => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)),
        removeItem: (k) => kept.delete(k), key: (i) => Array.from(kept.keys())[i] ?? null, get length() {
            return kept.size;
        }};
};
globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 1, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null,
    sessionStorage: store(), localStorage: store()});
globalThis.document = {addEventListener: () => null, removeEventListener: () => null, visibilityState: 'visible'};
Object.defineProperty(globalThis, 'navigator', {value: {sendBeacon: () => true}, configurable: true});
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {createQueue, sendKept} = await import('../../runtime/builtin/amd/src/statements.js');

const settle = async() => {
    for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
};
const busy = {errorcode: 'upgraderunning', message: 'Site is being upgraded, please retry later.'};

/**
 * A session with one step done, on a site that is being upgraded until up() is called; time runs at once.
 *
 * @returns {Object} {session, called, sent, up()}
 */
const upgraded = () => {
    let upgrading = true;
    const called = [];
    const sent = [];
    globalThis.vrroomTestCore = {call: ([request]) => {
        called.push(request.methodname);
        if (upgrading) {
            return [Promise.reject(busy)];
        }
        if (request.methodname !== 'core_xapi_statement_post') {
            return [Promise.resolve({state: 'finished', redirecturl: '/'})];
        }
        const batch = JSON.parse(request.args.requestjson);
        sent.push(...batch.map((s) => s.verb.display.en));
        return [Promise.resolve(batch.map(() => true))];
    }};
    const session = createSession({graph: {schema: 'vrroom-graph/1', meters: [], rules: [], objectives: [
        {id: 'o1', type: 'interact', title: 'Ring', target: 'bell', points: 1}]}, cmid: 1, userid: 3, attemptid: 9,
        contextid: 1, activityiri: 'https://x/1', extbase: 'https://x/ext/', verbs: {}, actor: {}, maxbatch: 50});
    session.active = true;
    session.record('interacted', 'object', 'bell', 's');
    return {session, called, sent, up: () => {
        upgrading = false;
    }};
};

/**
 * Run with a clock on which every wait is over at once.
 *
 * @param {Function} fn Given each wait's number, called as it begins.
 * @param {Function} body
 */
const hurried = async(fn, body) => {
    const {now} = Date;
    const {setTimeout: wait} = globalThis.window;
    let ms = now();
    let waits = 0;
    Date.now = () => ms;
    globalThis.window.setTimeout = (f, delay) => {
        ms += delay;
        fn(++waits);
        setImmediate(f);
        return 1;
    };
    try {
        await body();
    } finally {
        Date.now = now;
        globalThis.window.setTimeout = wait;
    }
};

test('finishing waits for the site, sends the last steps, then finishes; nothing stays in the tab', async() => {
    const {session, called, sent, up} = upgraded();
    assert.equal(window.sessionStorage.length, 1);
    await hurried((waits) => waits === 3 && up(), async() => {
        assert.equal((await session.finish()).state, 'finished');
    });
    assert.deepEqual(sent, ['interacted', 'exited', 'terminated']);
    assert.equal(called.filter((name) => name === 'mod_vrroom_finish_attempt').length, 1);
    assert.equal(called.at(-1), 'mod_vrroom_finish_attempt');
    assert.equal(window.sessionStorage.length, 0);
});

test('a site that stays away does not hold the student: finishing gives up after a while, keeps the steps, and can be tried again',
    async() => {
        const {session, called, up} = upgraded();
        await hurried(() => null, async() => {
            await assert.rejects(session.finish(), {errorcode: 'vrroomnotsent'});
            assert.equal(called.includes('mod_vrroom_finish_attempt'), false);
            assert.equal(session.queue.pending(), 3);
            up();
            assert.equal((await session.finish()).state, 'finished');
        });
        assert.equal(window.sessionStorage.length, 0);
    });

test('before a room opens, this user\'s kept steps are sent, and nobody else\'s', async() => {
    const keep = (user, attempt, id) => window.sessionStorage.setItem(`vrroom-unsent-${user}-${attempt}`, JSON.stringify([{id}]));
    keep(3, 7, 'mine');
    keep(33, 7, 'theirs');
    const sent = [];
    let answer = () => Promise.reject(busy);
    globalThis.vrroomTestCore = {call: ([request]) => {
        const batch = JSON.parse(request.args.requestjson);
        sent.push(...batch.map((s) => s.id));
        return [answer(batch)];
    }};
    await sendKept(3);
    assert.equal(window.sessionStorage.length, 2);
    answer = (batch) => Promise.resolve(batch.map(() => true));
    await sendKept(3);
    assert.deepEqual(sent, ['mine', 'mine']);
    assert.deepEqual([window.sessionStorage.length, window.sessionStorage.key(0)], [1, 'vrroom-unsent-33-7']);
    // An attempt that is gone (deleted) is refused for good: its steps go too.
    answer = () => Promise.reject({errorcode: 'xapi'});
    await sendKept(33);
    assert.equal(window.sessionStorage.length, 0);
});

test('an attempt is not finished while things the student did are still unsent', async() => {
    let refusals = 3;
    const called = [];
    globalThis.vrroomTestCore = {call: ([request]) => {
        called.push(request.methodname);
        if (request.methodname === 'core_xapi_statement_post' && refusals > 0) {
            // Refused, and refused again both times finishing sends it; the upgrade ends just after that answer.
            refusals--;
            return [Promise.reject(busy)];
        }
        return [Promise.resolve(request.methodname === 'core_xapi_statement_post'
            ? JSON.parse(request.args.requestjson).map(() => true) : {state: 'finished', redirecturl: '/'})];
    }};
    const session = createSession({graph: {schema: 'vrroom-graph/1', meters: [], rules: [], objectives: [
        {id: 'o1', type: 'interact', title: 'Ring', target: 'bell', points: 1}]}, cmid: 1, attemptid: 6, contextid: 1,
        activityiri: 'https://x/1', extbase: 'https://x/ext/', verbs: {}, actor: {}, maxbatch: 50});
    session.active = true;
    session.record('interacted', 'object', 'bell', 's');
    await Promise.race([session.finish().catch(() => null), settle()]);
    const finished = called.indexOf('mod_vrroom_finish_attempt');
    assert.ok(finished === -1 || session.queue.pending() === 0,
        'finished with ' + session.queue.pending() + ' statement(s) unsent; calls: ' + called.join(', '));
});

test('what waits to be sent is there again after the page is reloaded', async() => {
    const sent = [];
    let upgrading = true;
    globalThis.vrroomTestCore = {call: ([request]) => {
        if (upgrading) {
            return [Promise.reject(busy)];
        }
        const batch = JSON.parse(request.args.requestjson);
        sent.push(...batch.map((s) => s.id));
        return [Promise.resolve(batch.map(() => true))];
    }};
    const config = {maxbatch: 50, attemptid: 5};
    const before = createQueue(config, () => null);
    before.push({id: 'goal', verb: {display: {en: 'interacted'}}});
    await settle();
    assert.equal(before.pending(), 1);
    // F5: the page says goodbye with a beacon, whose answer (again "not now") nobody hears.
    before.flushBeacon();
    before.stop();
    upgrading = false;
    const after = createQueue(config, () => null);
    await after.flush();
    after.stop();
    assert.deepEqual(sent, ['goal']);
});
