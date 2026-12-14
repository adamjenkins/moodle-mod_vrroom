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
 * The roles re-walk's bug (2026-12-15, cm 1316): another's refused claim was counted as the role they hold, so the role
 * they really hold looked free and a second student was given it (max 1).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../../runtime/builtin/amd/src/graph.js';

const graph = {
    schema: 'vrroom-graph/1',
    hidden: [],
    roles: [{id: 'keeper', name: 'Fire-keeper', max: 1}, {id: 'carrier', name: 'Wood-carrier', max: 1}],
    objectives: [
        {id: 'keep', title: 'Keep the fire', type: 'interact', target: 'fire', points: 1, required: true,
            roles: ['keeper']},
        {id: 'stack', title: 'Stack the logs', type: 'interact', target: 'logs', points: 1, required: true,
            roles: ['carrier']},
    ],
    rules: [],
};
const claim = (id, t, by) => ({verb: 'took_role', type: 'role', id, scene: 's', fraction: null, t, ...(by ? {by} : {})});
const live = (others) => ({meters: [], present: [[0, Infinity]], track: {}, others});

test('another\'s refused claim leaves them their role: it stays full for this student', () => {
    // A takes keeper at 1; B (a2) takes carrier at 2, then asks for keeper at 3 (A holds it: refused for B); A then
    // asks for carrier at 4: B still holds it, so A is refused and keeps keeper.
    const others = [claim('carrier', 2, 'a2'), claim('keeper', 3, 'a2')];
    const r = evaluate(graph, [claim('keeper', 1), claim('carrier', 4)], {now: 5, shared: live(others)});
    assert.deepEqual(r.eventstatus, ['applied', 'refused']);
    assert.deepEqual(r.roles.held, ['keeper']);
});

test('another\'s claim of an unknown role leaves them their role', () => {
    const others = [claim('carrier', 2, 'a2'), claim('nobody', 3, 'a2')];
    const r = evaluate(graph, [claim('carrier', 4)], {now: 5, shared: live(others)});
    assert.deepEqual(r.eventstatus, ['refused']);
});
