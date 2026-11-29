// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * Tests of a room's points of attention (vrroomruntime_builtin/characters attentionOf): what idle avatars look at now
 * and then (VR Avatar's setAttention()): the screens, a speaker's head on each stage and at each lectern.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/attention.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {attentionOf} from '../../runtime/builtin/amd/src/characters.js';

test('the lecture hall: its screen, a head on the stage and at the lectern, screens first', () => {
    const manifest = JSON.parse(fs.readFileSync(new URL('../../environments/builtin/environments.json', import.meta.url)));
    const rooms = Array.isArray(manifest.rooms) ? manifest.rooms : Object.values(manifest.rooms);
    const hall = rooms.find((r) => Array.isArray(r.stages) && r.stages.length);
    const points = attentionOf({}, hall);
    assert.equal(points.length, 3);
    const screen = hall.slots.find((s) => s.kind === 'screen');
    assert.deepEqual(points[0], screen.position.map(Number));
    const st = hall.stages[0];
    assert.deepEqual(points[1], [(st.min[0] + st.max[0]) / 2, st.min[1] + 1.5, (st.min[2] + st.max[2]) / 2]);
    const l = hall.lecterns[0];
    assert.deepEqual(points[2], [l.position[0], l.position[1] + 1.5, l.position[2]]);
});

test('the activity\'s own lists win over the room\'s, kind by kind; nothing for a room with none', () => {
    const room = {slots: [{kind: 'screen', position: [0, 4, -10]}], stages: [{min: [-1, 0, -1], max: [1, 1, 1]}]};
    const own = {slots: [{kind: 'screen', position: [5, 3, 5]}, {kind: 'picture', position: [9, 9, 9]}]};
    assert.deepEqual(attentionOf(own, room), [[5, 3, 5], [0, 1.5, 0]]);
    assert.deepEqual(attentionOf(null, undefined), []);
    assert.deepEqual(attentionOf({}, {seats: []}), []);
});

test('broken entries are left out', () => {
    const env = {
        slots: [{kind: 'screen'}, {kind: 'screen', position: [1, 'x', 2]}, null],
        stages: [{min: [0, 0], max: [1, 1, 1]}, {name: 'stage'}],
        lecterns: [{position: [1, 2]}, {position: ['1', '0.5', '2']}],
    };
    assert.deepEqual(attentionOf(env), [[1, 2, 2]]);
});
