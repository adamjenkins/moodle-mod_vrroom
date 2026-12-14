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
 * The editor's roles (editor_mechanics-lazy.js, DESIGN-shared-state.md "Stage 3 contract: roles"): the Roles card's
 * edits and a task's "For: everyone / these roles" write exactly the contract's data, which validates, and a graph
 * without roles is never given any of it.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_roles.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {addRole, removeRole, roleSpotsOf, rolesAloneOf, rolesOf, setRoleField, setRolesAlone, setTaskRoles}
    from '../../amd/src/editor_mechanics-lazy.js';
import {validate} from '../../runtime/builtin/amd/src/graph.js';

const graphOf = () => ({schema: 'vrroom-graph/1', hidden: [], rules: [], objectives: [
    {id: 'greet', title: 'Greet', type: 'visit_zone', zone: 'desk', points: 1, required: true},
    {id: 'order', title: 'Take the order', type: 'visit_zone', zone: 'desk', points: 1, required: true},
]});

test('roles: added with ids from their names, new and valid; renamed without changing the id', () => {
    const graph = graphOf();
    assert.equal(addRole(graph, 'Waiter'), 'waiter');
    assert.equal(addRole(graph, 'Waiter'), 'waiter2');
    assert.equal(addRole(graph, 'Head chef!'), 'head_chef');
    assert.equal(addRole(graph, '2nd guest'), 'role_2nd_guest');
    assert.equal(addRole(graph, '客'), 'role');
    assert.equal(addRole(graph, '  '), 'role2');
    assert.deepEqual(graph.roles.map((r) => r.name), ['Waiter', 'Waiter', 'Head chef!', '2nd guest', '客', 'role']);
    graph.roles.forEach((r) => assert.match(r.id, /^[A-Za-z0-9_-]{1,64}$/));
    assert.deepEqual(validate(graph), []);

    const waiter = graph.roles[0];
    setRoleField(waiter, 'name', 'Server');
    assert.deepEqual(waiter, {id: 'waiter', name: 'Server'});
    setRoleField(waiter, 'name', '   ');
    assert.equal(waiter.name, 'Server');
});

test('a role\'s prompt, max and spot: set, kept valid, and left out when emptied', () => {
    const role = {id: 'waiter', name: 'Waiter'};
    setRoleField(role, 'prompt', ' Take the order. ');
    setRoleField(role, 'max', '2');
    setRoleField(role, 'spot', 'pair1#a');
    assert.deepEqual(role, {id: 'waiter', name: 'Waiter', prompt: 'Take the order.', max: 2, spot: 'pair1#a'});
    assert.deepEqual(validate({schema: 'vrroom-graph/1', objectives: [], rules: [], roles: [role]}), []);
    setRoleField(role, 'max', '-3');
    assert.equal(role.max, 0);
    setRoleField(role, 'max', '1.6');
    assert.equal(role.max, 2);
    setRoleField(role, 'max', 'lots');
    assert.equal(role.max, 2);
    setRoleField(role, 'spot', 'pair1#c');
    setRoleField(role, 'spot', 'pair1');
    assert.equal(role.spot, 'pair1#a');
    ['prompt', 'max', 'spot'].forEach((key) => setRoleField(role, key, ''));
    assert.deepEqual(role, {id: 'waiter', name: 'Waiter'});
});

test('a task\'s For: these roles in the graph\'s order, only its roles; none ticked is everyone (no key)', () => {
    const graph = graphOf();
    addRole(graph, 'Waiter');
    addRole(graph, 'Guest');
    const task = graph.objectives[0];
    setTaskRoles(task, ['guest', 'waiter', 'guest', 'ghost'], graph);
    assert.deepEqual(task.roles, ['waiter', 'guest']);
    assert.deepEqual(validate(graph), []);
    setTaskRoles(task, ['waiter'], graph);
    assert.deepEqual(task.roles, ['waiter']);
    setTaskRoles(task, [], graph);
    assert.equal(Object.hasOwn(task, 'roles'), false);
    setTaskRoles(task, ['ghost'], graph);
    assert.equal(Object.hasOwn(task, 'roles'), false);
    assert.deepEqual(graph.objectives[1], {id: 'order', title: 'Take the order', type: 'visit_zone', zone: 'desk', points: 1, required: true});
});

test('removing a role takes it off every task; a task left with none loses the key; the last role takes roles away', () => {
    const graph = graphOf();
    addRole(graph, 'Waiter');
    addRole(graph, 'Guest');
    setRolesAlone(graph, 'one');
    setTaskRoles(graph.objectives[0], ['waiter', 'guest'], graph);
    setTaskRoles(graph.objectives[1], ['guest'], graph);

    assert.equal(removeRole(graph, 1), 'guest');
    assert.deepEqual(rolesOf(graph).map((r) => r.id), ['waiter']);
    assert.deepEqual(graph.objectives[0].roles, ['waiter']);
    assert.equal(Object.hasOwn(graph.objectives[1], 'roles'), false);
    assert.equal(graph.roles_alone, 'one');
    assert.deepEqual(validate(graph), []);

    assert.equal(removeRole(graph, 5), null);
    assert.equal(removeRole(graph, 0), 'waiter');
    assert.deepEqual(graph, graphOf());
});

test('when working alone: every role (no key) or one role chosen (roles_alone one)', () => {
    const graph = graphOf();
    addRole(graph, 'Waiter');
    assert.equal(rolesAloneOf(graph), 'all');
    setRolesAlone(graph, 'one');
    assert.equal(graph.roles_alone, 'one');
    assert.equal(rolesAloneOf(graph), 'one');
    assert.deepEqual(validate(graph), []);
    setRolesAlone(graph, 'several');
    assert.equal(graph.roles_alone, 'one');
    setRolesAlone(graph, 'all');
    assert.equal(Object.hasOwn(graph, 'roles_alone'), false);
    assert.equal(rolesAloneOf(graph), 'all');
});

test('an untouched graph without roles is unchanged: nothing reads it into roles, For or roles_alone', () => {
    const graph = graphOf();
    const before = JSON.stringify(graph);
    assert.deepEqual(rolesOf(graph), []);
    assert.equal(rolesAloneOf(graph), 'all');
    setTaskRoles(graph.objectives[0], [], graph);
    setTaskRoles(graph.objectives[1], ['waiter'], graph);
    setRolesAlone(graph, 'all');
    assert.equal(removeRole(graph, 0), null);
    assert.equal(JSON.stringify(graph), before);
});

test('a role\'s spot is chosen from the rooms\' role-play sides, as the editor\'s document lists them', () => {
    const scenes = [
        {id: 'cafe', roleplaces: [
            {id: 'rp-counter-a', pair: 'counter', side: 'a', name: 'Waiter'},
            {id: 'rp-counter-b', pair: 'counter', side: 'b', name: ''},
            {id: 'bad', pair: 'has space', side: 'a'},
            {id: 'bad2', pair: 'x', side: 'c'},
        ]},
        {id: 'street', roleplaces: [{id: 'rp-counter-a', pair: 'counter', side: 'a', name: 'Other'}]},
        {id: 'empty'},
    ];
    assert.deepEqual(roleSpotsOf(scenes, {role: '{$a->place} {$a->side}: {$a->role}', side: '{$a->place} {$a->side}'}), [
        {value: 'counter#a', label: 'counter A: Waiter'},
        {value: 'counter#b', label: 'counter B'},
    ]);
    assert.deepEqual(roleSpotsOf([{id: 'x'}]), []);
});
