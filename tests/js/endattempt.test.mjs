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
import {attemptEndsNow} from 'vrroomruntime_builtin/launch';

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
