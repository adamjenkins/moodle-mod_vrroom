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
 * The roles panel after the badge walk (2026-12-15, cm 1321): a role full in the live room (others hold it to its max,
 * the server's roles.full) offers no "Take this role" and says who has it: "Taken by Leo Fischer", or "Full" for more
 * than one. The role taken here is never "taken by" anyone.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roleRows, takenText} from '../../runtime/builtin/amd/src/rolechoice.js';

const labels = {takenby: 'Taken by {$a}', full: 'Full'};

test('a role full in the room: no button, and who has it', () => {
    const {rows} = roleRows([
        {id: 'keeper', name: 'Fire-keeper', held: false, claimed: false, takenby: ['Leo Fischer']},
        {id: 'carrier', name: 'Wood-carrier', held: false, claimed: false, takenby: null},
    ]);
    assert.equal(rows[0].take, false, 'no "Take this role" on a full role');
    assert.equal(takenText(rows[0].takenby, labels), 'Taken by Leo Fischer');
    assert.equal(rows[1].take, true, 'a free role still has its button');
    assert.equal(rows[1].takenby, null);
});

test('more than one holder (max 2): "Full"', () => {
    const {rows} = roleRows([{id: 'crew', name: 'Crew', held: false, claimed: false, takenby: ['Leo Fischer', 'Aiko Tanaka']}]);
    assert.equal(rows[0].take, false);
    assert.equal(takenText(rows[0].takenby, labels), 'Full');
});

test('the role taken here is "Your role", never taken by another; full with no name (not in the room now): "Full"', () => {
    const {rows} = roleRows([
        {id: 'keeper', name: 'Fire-keeper', held: true, claimed: true, takenby: ['Leo Fischer']},
        {id: 'carrier', name: 'Wood-carrier', held: false, claimed: false, takenby: []},
    ]);
    assert.equal(rows[0].takenby, null);
    assert.equal(rows[0].take, false);
    assert.deepEqual(rows[1].takenby, []);
    assert.equal(rows[1].take, false, 'no button on a full role, named or not');
    assert.equal(takenText(rows[1].takenby, labels), 'Full');
});

test('another person\'s role changes (their live state rl): the page asks again, once per change', async() => {
    const {peerRoleChanged} = await import('../../runtime/builtin/amd/src/session.js');
    const seen = new Map();
    assert.equal(peerRoleChanged(seen, 'leo', undefined), false, 'no role yet: nothing to ask');
    assert.equal(peerRoleChanged(seen, 'leo', 'fire_keeper'), true, 'Leo took Fire-keeper');
    assert.equal(peerRoleChanged(seen, 'leo', 'fire_keeper'), false, 'the same state again');
    assert.equal(peerRoleChanged(seen, 'aiko', undefined), false);
    assert.equal(peerRoleChanged(seen, 'leo', undefined), true, 'Leo gave it up (or left it)');
});
