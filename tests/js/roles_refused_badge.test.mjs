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
 * The stage-4 lift walk (2026-12-15, cm 1321): Aiko asked for Fire-keeper, which Leo held (max 1). Her page applies the
 * claim (it has no word of the others' claims) and the server refuses it. Her badge ("Your role") must name the role
 * she really holds, or none, once the refusal is back (one round trip), and stay so when she does anything else; only
 * a claim newer than the server's word may show at once (the brief optimistic moment).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../../runtime/builtin/amd/src/graph.js';
import {heldRoles} from '../../runtime/builtin/amd/src/session.js';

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
const claim = {verb: 'took_role', type: 'role', id: 'keeper', scene: 's', fraction: null, t: 3};
const touch = {verb: 'interacted', type: 'object', id: 'bench', scene: 's', fraction: null, t: 9};
const live = {meters: [], present: [[0, Infinity]], track: {}};
// The server's word on Aiko's attempt: the claim refused (Leo holds keeper), so she holds none yet.
const server = {roles: {held: [], notyours: [], claimed: '', alone: false}};

test('a claim refused as full: the badge names no role once the refusal is back, and stays so', () => {
    // Her page alone, with no word of Leo's claim, applies it.
    const local = evaluate(graph, [claim], {now: 5, shared: live});
    assert.equal(local.roles.claimed, 'keeper', 'the page applies its own claim (the optimistic moment)');
    // Before the server's word: her own claim shows (acceptable, and it is only until the round trip).
    assert.equal(heldRoles(local, null, false, true).claimed, 'keeper');
    // The refusal is back (the server's state fresh): none.
    assert.equal(heldRoles(local, server, true, true).claimed, null, 'after one round trip');
    // She touches a bench: her page has an event newer than the server's state; the refused role must not come back.
    const later = evaluate(graph, [claim, touch], {now: 10, shared: live});
    const after = heldRoles(later, server, false, true, false);
    assert.equal(after.claimed, null, 'a later event of hers does not bring the refused role back');
    assert.ok(!after.held.has('keeper'), 'nor its tasks');
});

test('a claim newer than the server\'s word shows at once (the page\'s own until the server answers)', () => {
    const local = evaluate(graph, [claim], {now: 5, shared: live});
    assert.equal(heldRoles(local, server, false, true, true).claimed, 'keeper');
});
