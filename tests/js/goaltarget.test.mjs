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
 * A task done at a machine's goal ("pizza-machine-goal-g3"): the machine is where it is done, for the arrow and "take me
 * there", for a guide's answer, and for the tasks left in a room.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/goaltarget.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {placeOf} from '../../runtime/builtin/amd/src/guide3d.js';
import {nextTask} from '../../runtime/builtin/amd/src/guide.js';
import {tasksLeftIn} from '../../runtime/builtin/amd/src/portals.js';

const machine = (id, x) => ({id, kind: 'exhibit', name: `The ${id}`, position: [x, 0, 0]});
const doc = {id: 'fair', name: 'The fair', zones: [], characters: [],
    interactables: [machine('pizza-machine', 5), machine('a-goal-b', -5), {id: 'juice-goal-bell', kind: 'model', name: 'The bell'}]};
const handle = {props: new Map(), items: new Map(doc.interactables.map((item, i) => {
    const group = new THREE.Group();
    group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial()));
    group.position.set(item.position ? item.position[0] : 20 + i, 1, 0);
    group.updateMatrixWorld(true);
    return [item.id, {kind: item.kind, group}];
}))};
const task = (target) => ({id: 't', type: 'interact', title: 'Light the lamp', required: true, status: 'available', target});
const at = (target) => placeOf(THREE, doc, handle, task(target), [0, 0, 6]);
const next = (target) => nextTask({graph: {objectives: [task(target)]}, scenes: [doc], open: () => true});
const left = (target) => tasksLeftIn([task(target)], {objectives: [task(target)]}, doc, 'door');

test('a task at a goal of a machine is walked to where the machine stands', () => {
    assert.equal((at('pizza-machine-goal-g3') || {face: [null]}).face[0], 5);
    assert.equal(at('a-goal-b-goal-g1').face[0], -5, 'a machine whose own id has the word in it');
    assert.equal(at('pizza-machine-goal-g3-goal-x').face[0], 5, 'a goal whose id has the word in it');
});

test('a machine is come to from its front, where its handles are, also by one who stands behind it', () => {
    const place = placeOf(THREE, doc, handle, task('pizza-machine-goal-g3'), [5, 0, -6]);
    assert.ok(Math.abs(place.position[2] - 1.7) < 1e-6, `in front, 1.7 m before its middle: ${place.position}`);
});

test('what really has such an id keeps it, and what belongs to nothing has no place', () => {
    assert.equal(at('juice-goal-bell').face[0], 22);
    assert.equal(at('a-goal-b').face[0], -5);
    assert.equal(at('train-goal-g1'), null);
    assert.equal(at('juice-goal-bell-goal-g1'), null, 'a thing that is no machine has no goals');
});

test('a guide names the machine, and the room counts the task as left', () => {
    assert.deepEqual([next('pizza-machine-goal-g3').target, next('pizza-machine-goal-g3').name],
        ['pizza-machine', 'The pizza-machine']);
    assert.equal(next('train-goal-g1').target, '');
    assert.equal(left('pizza-machine-goal-g3'), 1);
    assert.equal(left('train-goal-g1'), 0);
});
