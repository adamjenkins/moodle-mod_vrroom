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
 * A browser that says nothing for a while in a live room and then goes on (live/signalling.js, live/mesh.js): a closed laptop, a
 * locked phone, a slow computer, a server that answers late. The page is in its room again by itself.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/livepause.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {mock, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

globalThis.window = globalThis;
const {createMeshTransport} = await import('../../runtime/builtin/amd/src/live/mesh.js');

const JOINED = {groupid: 0, room: 1, roomname: 'Room 1', maxpeers: 6, interval: 1500, peers: [], iceservers: [], iceexpires: 0};
const OK = {status: 'ok', interval: 4000, peers: [], signals: [], iceservers: [], iceexpires: 0};

/**
 * A page in a live room whose server is played by the test, on a clock of the test's own.
 *
 * @returns {Promise<Object>} {mesh, asks (the questions, in order: name, at, answer(), fail()), states, pass(ms), sleep(ms)}
 */
const page = async() => {
    mock.timers.reset();
    mock.timers.enable({apis: ['setTimeout', 'setInterval', 'Date'], now: 1e12});
    const settle = async() => {
        for (let i = 0; i < 12; i++) {
            await Promise.resolve();
        }
    };
    const asks = [];
    globalThis.vrroomTestCore = {call: ([request]) => [new Promise((resolve, reject) => {
        const name = request.methodname.replace('vrroomruntime_builtin_live_', '');
        asks.push({name: name, at: Date.now(), answer: resolve, fail: () => reject(new Error('timeout'))});
    })]};
    const states = [];
    const mesh = createMeshTransport({cmid: 1, attemptid: 2, room: 1}, {RTCPeerConnection: class {}});
    mesh.on('state', (detail) => states.push(`${detail.state} ${detail.reason}`.trim()));
    const all = {mesh, asks, states, last: () => asks[asks.length - 1],
        pass: async(ms) => {
            for (let left = ms; left > 0; left -= 100) {
                mock.timers.tick(Math.min(100, left));
                await settle();
            }
        },
        // The whole computer stands still: its clock goes on, nothing runs.
        sleep: (ms) => mock.timers.setTime(Date.now() + ms),
        reply: async(answer) => {
            asks[asks.length - 1].answer(answer);
            await settle();
        }};
    const joined = mesh.join(0, 1);
    await settle();
    await all.reply({...JOINED, peerid: 'a'.repeat(32)});
    await joined;
    return all;
};

test('a laptop closed while its question was under way is in the room again when it is opened', async() => {
    const p = await page();
    await p.pass(1500);
    assert.equal(p.last().name, 'poll');
    // Closed now: the server's answer lies there until it is opened, five minutes later.
    const waiting = p.last();
    p.sleep(300000);
    waiting.answer(OK);
    await p.pass(4100);
    assert.equal(p.last().name, 'poll');
    await p.reply({...OK, status: 'gone'});
    assert.equal(p.last().name, 'join', `it asks to come in again, and has not left: ${p.states.join(', ')}`);
    await p.reply({...JOINED, peerid: 'b'.repeat(32)});
    assert.equal(p.states[p.states.length - 1], 'joined');
});

test('a page whose place another window took does not come back by itself', async() => {
    const p = await page();
    await p.pass(1500);
    await p.reply(OK);
    await p.pass(4100);
    await p.reply({...OK, status: 'gone'});
    assert.equal(p.states[p.states.length - 1], 'left replaced');
});

test('coming back is tried again when the network is not there yet', async() => {
    const p = await page();
    await p.pass(1500);
    p.sleep(300000);
    await p.reply({...OK, status: 'gone'});
    assert.equal(p.last().name, 'join');
    p.last().fail();
    await p.pass(3500);
    assert.deepEqual([p.last().name, p.asks.filter((a) => a.name === 'join').length], ['join', 3], p.states.join(', '));
    await p.reply({...JOINED, peerid: 'b'.repeat(32)});
    assert.equal(p.states[p.states.length - 1], 'joined');
});

test('four questions a busy server leaves without an answer are asked before it gives a silent person up', async() => {
    const p = await page();
    await p.pass(1500);
    await p.reply(OK);
    const heard = Date.now();
    await p.pass(4000);
    for (let i = 0; i < 4; i++) {
        // The request gives up after its ten seconds.
        await p.pass(10000);
        const asked = p.asks.length;
        p.last().fail();
        for (let s = 0; s < 300 && p.asks.length === asked; s++) {
            await p.pass(100);
        }
    }
    const silent = (p.last().at - heard) / 1000;
    const kept = Number(/KEPT_FOR = (\d+)/.exec(fs.readFileSync(new URL('../../runtime/builtin/classes/local/live/room_manager.php',
        import.meta.url), 'utf8'))?.[1] || 20);
    assert.ok(silent < kept, `silent for ${silent} s, kept for ${kept} s`);
});
