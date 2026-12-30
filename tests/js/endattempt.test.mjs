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
 * A rule's end_attempt ends the attempt in any template and view (launch.js); finish keeps its meaning.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/smallpage.mjs';
import {Controller, attemptEndsNow} from 'vrroomruntime_builtin/launch';

const change = (state, previous) => ({state: {finished: false, ended: false, ...state},
    previous: {finished: false, ended: false, ...previous}});

// The airport (template blank, 2026-12-14): boarding through the door ran the finish rule, and the attempt stayed in
// progress until the student found Finish; re-entered later, the "missed" rule failed the boarded attempt.
test('end_attempt ends a blank-template attempt, in the room and in the list view', () => {
    assert.equal(attemptEndsNow('blank', '3d', change({ended: true})), true);
    assert.equal(attemptEndsNow('blank', 'list', change({ended: true})), true);
    assert.equal(attemptEndsNow('gallery', '3d', change({ended: true, finished: true})), true);
});

test('finish on all required done in a gallery still only opens Finish; the escape room still leaves', () => {
    assert.equal(attemptEndsNow('gallery', '3d', change({finished: true})), false);
    assert.equal(attemptEndsNow('tour', 'list', change({finished: true})), false);
    assert.equal(attemptEndsNow('escape', '3d', change({finished: true})), true);
});

test('only the change in which it happens ends the attempt', () => {
    assert.equal(attemptEndsNow('blank', '3d', change({ended: true}, {ended: true})), false);
    assert.equal(attemptEndsNow('blank', '3d', change({})), false);
});

/**
 * An attempt's controller whose view is still saying the last words for so many looks.
 *
 * @param {string} mode 3d or list.
 * @param {number} looks How often it is still saying them.
 * @returns {Object} {controller, view, log}
 */
const ending = (mode, looks) => {
    const log = [];
    const view = {stillSaying: () => {
        log.push(looks > 0 ? 'saying' : 'said');
        return looks-- > 0;
    }};
    const controller = Object.assign(Object.create(Controller.prototype), {config: {template: 'blank'}, mode: mode, view: view,
        session: {closed: false, reportError: (error) => log.push(String(error))}, finishing: false, busy: false,
        finish: () => {
            log.push('finish');
            return Promise.resolve();
        }});
    return {controller, view, log};
};

test('the list view shows the last words before an end_attempt of the same rule closes it', async() => {
    const {controller, log} = ending('list', 1);
    await controller.escapeOut([]);
    assert.deepEqual(log, ['saying', 'said', 'finish']);
    assert.equal(controller.finishing, false);
    const room = ending('3d', 1);
    await room.controller.escapeOut([]);
    assert.deepEqual(room.log, ['finish'], 'the 3D room as before');
});

test('Finish pressed while the last words stand finishes once', async() => {
    const {controller, log} = ending('list', 1000);
    const over = controller.escapeOut([]);
    controller.mode = null;
    controller.view = null;
    await over;
    assert.ok(!log.includes('finish'), 'the button has done it');
});
