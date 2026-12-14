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
 * The roles landing re-walk's bug (2026-12-15, cm 1319): A's last own event had a server answer "fresh" (no local event
 * newer), whose statuses override the page's; then the room's fire went full on B's log, and A's page, sending nothing,
 * never asked again: "0 of 2" though the server had both tasks done. In a live room a checkpoint newer than the server's
 * answer makes the page ask again (rate-limited), until an answer comes from well after it.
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

const GRAPH = {
    schema: 'vrroom-graph/1',
    meters: [{id: 'fire', name: 'The fire', start: 60, min: 0, max: 100, decay: 0.1, scope: 'room',
        thresholds: [{id: 'full', at: 95, direction: 'up'}]}],
    objectives: [{id: 'keep', type: 'meter_reached', title: 'Keep the fire', meter: 'fire', threshold: 'full',
        scope: 'room', credit: 'present', points: 1, required: true}],
    rules: [],
};
const T0 = 1_800_000_000;

/**
 * A student's session in a live room whose server answer came at T0 + 92, with a room checkpoint list to show.
 *
 * @param {Array} points the room's fire checkpoints, [[server second, value, decay]]
 * @returns {Object} {session, asked: number[] (server seconds of each new question), at(server second)}
 */
const inroom = (points) => {
    const realnow = Date.now;
    let ms = T0 * 1000;
    Date.now = () => ms;
    const session = createSession({graph: GRAPH, cmid: 1, attemptid: 5, contextid: 1, preview: false,
        state: {state: 'inprogress', servertime: T0 + 92, timestart: T0, objectives: [], eventstatus: []}});
    session.active = true;
    session.setSharedRoom({active: () => true, tick: () => undefined, track: () => ({fire: points}), ids: () => ['fire'],
        objectives: () => [], waiting: () => false, reset: () => undefined, contribute: () => undefined,
        drives: () => false});
    session.setSharedPresence(true);
    const asked = [];
    session.reconcile = () => {
        asked.push(ms / 1000);
        return Promise.resolve(null);
    };
    Date.now = realnow;
    return {session, asked, at: (second) => {
        ms = second * 1000;
        Date.now = () => ms;
        try {
            session.tickMeters();
        } finally {
            Date.now = realnow;
        }
    }};
};

test('a room checkpoint after the server\'s fresh answer: the page asks the server again', () => {
    const {asked, at} = inroom([[T0 + 13, 58.7, 0.1], [T0 + 111, 95.2, 0.1]]);
    at(T0 + 112);
    assert.deepEqual(asked, [T0 + 112], 'asked at once');
    at(T0 + 113);
    assert.deepEqual(asked, [T0 + 112], 'not again within the wait');
});

test('the server\'s answer came well after the room\'s last checkpoint: nothing to ask', () => {
    // The checkpoint at 80, the answer at 92: more than ROOM_RECHECK after it.
    const {asked, at} = inroom([[T0 + 13, 58.7, 0.1], [T0 + 80, 67, 0.1]]);
    at(T0 + 112);
    at(T0 + 130);
    assert.deepEqual(asked, []);
});
