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
 * Roles (shared state stage 3, DESIGN-shared-state "Stage 3 contract"): the browser twin of the evaluator.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, validate} from '../../runtime/builtin/amd/src/graph.js';
import {rolesOf, spotKey} from '../../runtime/builtin/amd/src/session.js';
import {roleRows} from '../../runtime/builtin/amd/src/rolechoice.js';
import {english} from './support/lang-en.mjs';

const rods = (extra = {}) => ({
    schema: 'vrroom-graph/1',
    hidden: [],
    roles: [{id: 'kaiako', name: 'Teacher', max: 1, spot: 'Head#a'}, {id: 'akonga', name: 'Learner', max: 0}],
    objectives: [
        {id: 'greet', title: 'Greet', type: 'interact', target: 'door', points: 1, required: true},
        {id: 'model', title: 'Model a phrase', type: 'interact', target: 'rods', points: 2, required: true,
            roles: ['kaiako']},
        {id: 'answer', title: 'Answer', type: 'interact', target: 'mat', points: 1, required: true, roles: ['akonga']},
    ],
    rules: [],
    ...extra,
});

const ev = (verb, type, id, t) => ({verb, type, id, scene: 's', fraction: null, t});
const touch = (id, t) => ev('interacted', 'object', id, t);
const claim = (id, t) => ev('took_role', 'role', id, t);
const heldNotYours = (roles) => ({held: roles.held, notyours: roles.notyours});
const live = (others = []) => ({meters: [], present: [[0, Infinity]], track: {}, others});

test('roles validate; bad roles, roles_alone and task roles are named', () => {
    assert.deepEqual(validate(rods()), []);
    const bad = english(validate(rods({roles: [{id: 'a', name: ''}, {id: 'a', name: 'A', max: -1, spot: 'x'}],
        roles_alone: 'some'})));
    assert.ok(bad.includes('roles[0].name must be text'));
    assert.ok(bad.includes('roles[1].id is not unique'));
    assert.ok(bad.includes('roles[1].max must be an integer >= 0'));
    assert.ok(bad.includes('roles[1].spot must be a role-play place and side (name#a or name#b)'));
    assert.ok(bad.includes('roles_alone must be all or one'));
    assert.ok(bad.includes('objectives[1].roles must name roles of the graph'));
});

test('alone, every role is held and all tasks are yours', () => {
    const r = evaluate(rods(), [touch('door', 1), touch('rods', 2), touch('mat', 3)], {now: 5});
    assert.deepEqual(heldNotYours(r.roles), {held: ['akonga', 'kaiako'], notyours: []});
    assert.deepEqual([r.roles.claimed, r.roles.alone], [null, true]);
    assert.equal(r.maxpoints, 4);
    assert.equal(r.objectives.model.status, 'completed');
    assert.equal(r.objectives.answer.status, 'completed');
});

test('alone with roles_alone one: only the claimed role\'s tasks are yours', () => {
    const r = evaluate(rods({roles_alone: 'one'}), [claim('akonga', 1), touch('rods', 2), touch('mat', 3)], {now: 5});
    assert.deepEqual(heldNotYours(r.roles), {held: ['akonga'], notyours: ['model']});
    assert.equal(r.objectives.model.status, 'locked');
    assert.equal(r.objectives.answer.status, 'completed');
    assert.equal(r.maxpoints, 2, 'the grade is of what was yours');
    assert.equal(r.requiredtotal, 2);
});

test('in a live room: before a claim no role task is yours; a claim makes its tasks available', () => {
    const before = evaluate(rods(), [touch('rods', 2)], {now: 5, shared: live()});
    assert.deepEqual(heldNotYours(before.roles), {held: [], notyours: ['answer', 'model']});
    assert.equal(before.objectives.model.status, 'locked');
    const after = evaluate(rods(), [claim('kaiako', 1), touch('rods', 2)], {now: 5, shared: live()});
    assert.deepEqual(heldNotYours(after.roles), {held: ['kaiako'], notyours: ['answer']});
    assert.equal(after.objectives.model.status, 'completed');
});

test('a claim after a part in a role task is refused; a second claim of the held role is ignored', () => {
    const events = [claim('kaiako', 1), touch('rods', 2), claim('akonga', 3), claim('kaiako', 4)];
    const r = evaluate(rods(), events, {now: 5, shared: live()});
    assert.deepEqual(r.roles.held, ['kaiako']);
    const statuses = r.eventstatus;
    assert.deepEqual(statuses, ['applied', 'applied', 'refused', 'ignored']);
});

test('a claim of a full role (max 1, another present holds it) is refused; an unknown role too', () => {
    const others = [{verb: 'took_role', type: 'role', id: 'kaiako', by: 77, t: 0}];
    const r = evaluate(rods(), [claim('kaiako', 1), claim('nobody', 2)], {now: 5, shared: {...live(), others}});
    const statuses = r.eventstatus;
    assert.deepEqual(statuses, ['refused', 'refused']);
    assert.deepEqual(r.roles.held, []);
});

test('changing role before any part in a role task: the given-up role\'s tasks lock again', () => {
    const r = evaluate(rods(), [claim('kaiako', 1), claim('akonga', 2), touch('rods', 3)], {now: 5, shared: live()});
    assert.deepEqual(heldNotYours(r.roles), {held: ['akonga'], notyours: ['model']});
    assert.equal(r.objectives.model.status, 'locked', 'not completed by a touch after the role changed');
});

test('a graph without roles: no roles key, the run as before', () => {
    const g = rods();
    delete g.roles;
    g.objectives.forEach((o) => delete o.roles);
    const r = evaluate(g, [touch('door', 1)], {now: 5});
    assert.equal(r.roles, undefined);
    assert.equal(r.maxpoints, 4);
});

test('the browser helpers: roles of the graph, the spot key, the panel rows', () => {
    assert.deepEqual(rolesOf(rods()).map((r) => [r.id, r.max, r.spot]), [['kaiako', 1, 'Head#a'], ['akonga', 0, '']]);
    assert.equal(spotKey('Head#a'), 'roleplay:Head:a');
    assert.equal(spotKey('nohash'), '');
    assert.deepEqual(roleRows([{id: 'a', name: 'A', held: true}, {id: 'b', name: 'B'}]),
        {rows: [{id: 'a', name: 'A', prompt: '', held: true, claimed: false, takenby: null, take: true},
            {id: 'b', name: 'B', prompt: '', held: false, claimed: false, takenby: null, take: true}], anyheld: true});
});
