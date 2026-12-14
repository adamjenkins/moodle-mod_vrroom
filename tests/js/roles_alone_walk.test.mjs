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
 * Roles walk findings (2026-12-14, cm 1315): alone every role is held, yet a role must still be takeable (the panel's
 * button, a role's spot); and a page that has joined the live room is not alone while the server has not yet
 * witnessed it there (its first presence row comes up to 30 s later).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {heldRoles} from '../../runtime/builtin/amd/src/session.js';
import {roleRows} from '../../runtime/builtin/amd/src/rolechoice.js';

test('alone, every role is held but none is taken yet: each can still be taken (button, spot)', () => {
    const {rows} = roleRows([{id: 'keeper', name: 'Fire-keeper', held: true, claimed: false},
        {id: 'carrier', name: 'Wood-carrier', held: true, claimed: false}]);
    assert.deepEqual(rows.map((r) => [r.id, r.take]), [['keeper', true], ['carrier', true]]);
    const taken = roleRows([{id: 'keeper', name: 'Fire-keeper', held: true, claimed: true}]).rows;
    assert.equal(taken[0].take, false, 'the role taken has no button');
});

test('joined the live room, the server not yet witnessing it: the page\'s own roles, not the server\'s "alone"', () => {
    const server = {roles: {held: ['carrier', 'keeper'], notyours: [], claimed: null, alone: true}};
    const local = {roles: {held: [], notyours: ['keep', 'stack'], claimed: null, alone: false}};
    const {held, notyours} = heldRoles(local, server, true, true);
    assert.deepEqual([...held], []);
    assert.deepEqual([...notyours].sort(), ['keep', 'stack']);
    // Not in the live room: the server's word (fresh) stands.
    assert.deepEqual([...heldRoles(local, server, true, false).held].sort(), ['carrier', 'keeper']);
});
