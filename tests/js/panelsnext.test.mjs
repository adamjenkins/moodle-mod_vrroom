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
 * The task the student is pointed to next (panels.js): a required one before an optional one.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nextObjective, shownPoints} from 'vrroomruntime_builtin/panels';

// The airport after check-in (2026-12-14): the optional "meeting someone" task stood first and was named Next for
// the rest of the walk, while going through security was still to do.
const airport = [
    {id: 'checked-in', status: 'completed', required: true},
    {id: 'meeting-someone', status: 'available', required: false},
    {id: 'through-security', status: 'available', required: true},
    {id: 'hand-search', status: 'available', required: false},
];

test('the first required task still to do is next, before an optional one listed above it', () => {
    assert.equal(nextObjective(airport).id, 'through-security');
});

test('with every required task done, the first optional one still to do is next', () => {
    const later = airport.map((o) => (o.required ? {...o, status: 'completed'} : o));
    assert.equal(nextObjective(later).id, 'meeting-someone');
});

test('a locked required task is not next; nothing still to do leaves no next', () => {
    assert.equal(nextObjective([{id: 'a', status: 'locked', required: true},
        {id: 'b', status: 'available', required: false}]).id, 'b');
    assert.equal(nextObjective([{id: 'a', status: 'completed', required: true}]), undefined);
});

test('the points total leaves a hidden task out until it is shown', () => {
    const task = (id, status, points) => ({id: id, status: status, points: points, earned: status === 'completed' ? points : 0});
    const state = {objectives: [task('a', 'completed', 1), task('b', 'available', 2), task('c', 'completed', 0.3)],
        earnedpoints: 1.3, maxpoints: 3.3, hidden: new Set(['c'])};
    assert.deepEqual(shownPoints(state), {earned: 1, max: 3});
    assert.deepEqual(shownPoints({...state, hidden: new Set()}), {earned: 1.3, max: 3.3});
});
