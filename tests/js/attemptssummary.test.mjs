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
 * The attempts table and final grade above the room are drawn again when an attempt ends in place (launch.js): the
 * airport's second attempt failed in the room, and the table still showed only the first (2026-12-14, frame 11b).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/attemptssummary.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.querySelector = document.querySelector || (() => null);

const launch = await import('vrroomruntime_builtin/launch');
const {Controller} = launch;

/**
 * A controller's state, with the parts an ending touches stubbed.
 *
 * @returns {Object} the fake controller and its counter of summary refreshes
 */
const fake = () => {
    const seen = {refreshes: 0, ended: [], cards: 0};
    const self = {
        root: {querySelector: () => null},
        boot: {cmid: 1146},
        strings: {attemptfailedroom: 'This attempt has ended: {reason}', attemptnotopen: 'Closed', backtoactivity: 'Back'},
        config: {finishurl: '/mod/vrroom/view.php?id=1146'},
        live: null,
        stopView: noop,
        showEnded: (text) => seen.ended.push(text),
        showExitMenu: noop,
        setProgressOpen: noop,
        showFinishCard: () => {
            seen.cards++;
        },
        finishSession: Controller.prototype.finishSession,
        session: {finish: () => Promise.resolve({}), closed: false},
        refreshSummary: () => {
            seen.refreshes++;
            return Promise.resolve(true);
        },
    };
    return {self, seen};
};

test('the room fails the attempt in place (the missed flight): the attempts table is drawn again', () => {
    const {self, seen} = fake();
    Controller.prototype.onClosed.call(self, 'You missed your flight');
    assert.deepEqual(seen.ended, ['This attempt has ended: You missed your flight']);
    assert.equal(seen.refreshes, 1);
});

test('the attempt finished in the room (the finish card): the attempts table is drawn again', async() => {
    const {self, seen} = fake();
    await Controller.prototype.finishInRoom.call(self);
    assert.equal(seen.cards, 1);
    assert.equal(seen.refreshes, 1);
});

test('the summary comes from the web service for this activity and replaces the region; no region, no call', async() => {
    const {refreshAttemptsSummary} = launch;
    const calls = [];
    const drawn = [];
    const target = {id: 'summary'};
    const doc = {querySelector: (s) => (s === '[data-region="vrroom-attempts-summary"]' ? target : null)};
    const summary = {hasattempts: true, attempts: [{attempt: 2, state: 'Failed'}], finalgrade: ''};
    const call = (name, args) => {
        calls.push([name, args]);
        return Promise.resolve(summary);
    };
    const draw = (where, context) => {
        drawn.push([where, context]);
        return Promise.resolve();
    };
    assert.equal(await refreshAttemptsSummary(doc, 1146, call, draw), true);
    assert.deepEqual(calls, [['mod_vrroom_get_attempts_summary', {cmid: 1146}]]);
    assert.deepEqual(drawn, [[target, summary]]);
    assert.equal(await refreshAttemptsSummary({querySelector: () => null}, 1146, call, draw), false);
    assert.equal(calls.length, 1);
    // A failed call leaves the table as it was, without an error.
    assert.equal(await refreshAttemptsSummary(doc, 1146, () => Promise.reject(new Error('x')), draw), false);
});
