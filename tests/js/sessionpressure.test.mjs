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
 * The session's own evaluation runs the room's meters down at the time pressure the launch config gives (the student's
 * override, else the activity's), as the server's evaluation of the attempt does: before, it always ran them at full
 * speed, so a student on "off" or "half" saw the fire die on screen while the server kept it alight.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/sessionpressure.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// The statement queue's timers and page-leave listeners, which these tests never fire.
globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');

const fixture = JSON.parse(readFileSync(new URL('../fixtures/graph/meter_time_pressure.json', import.meta.url)));
const GRAPH = fixture.graph || fixture;

// The fire starts at 60 and loses 1 a second; one log at 10 s, no other.
const config = (timepressure) => Object.assign({graph: GRAPH, cmid: 1, attemptid: 1, contextid: 1,
    events: [{verb: 'interacted', type: 'object', id: 'wood', scene: null, fraction: null, t: 10}]},
    timepressure === undefined ? {} : {timepressure: timepressure});

const fire = (session) => session.local.meters.fire;

test('time pressure off: the fire does not burn down between the student\'s actions', () => {
    // 60 + 30 for the log, nothing lost over the 10 s before it.
    assert.equal(fire(createSession(config(0))), 90);
});

test('half time pressure: it burns down at half the rate', () => {
    assert.equal(fire(createSession(config(0.5))), 85);
});

test('no time pressure given (an older page): full speed, as before', () => {
    assert.equal(fire(createSession(config(undefined))), 80);
    assert.equal(fire(createSession(config(1))), 80);
});
