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
 * Things a rule moves to a place, where they stay: on the way (moving.js), and as set in the rules editor (editor_moves).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/moving.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';

const {createMoving, movedThings} = await import('../../runtime/builtin/amd/src/moving.js');
const {movablesOf, moveOf, movePlaces, setMove} = await import('../../amd/src/editor_moves-lazy.js');

const THREE = T.default || T;
const MOVE = {'do': 'move', target: 'stone', position: [4, 1, -2], rotation: [0, 90, 0], over: 4};

/**
 * A room with a stone in it and a clock of its own.
 *
 * @param {boolean} reduced Whether the visitor asks for less movement.
 * @returns {Object}
 */
const room = (reduced = false) => {
    const all = {time: 0, stone: new THREE.Group(), here: true};
    all.stone.position.set(0, 1, 2);
    all.moving = createMoving(THREE, {reduced: () => reduced, now: () => all.time * 1000});
    all.after = (seconds) => {
        all.time += seconds;
        return all.moving.update((id) => (all.here && id === 'stone' ? all.stone : null));
    };
    all.at = () => all.stone.position.toArray().map((v) => Math.round(v * 1000) / 1000);
    all.yaw = () => Math.round(THREE.MathUtils.radToDeg(all.stone.quaternion.angleTo(new THREE.Quaternion())) * 10) / 10;
    return all;
};

test('a thing goes to its place gently at both ends, once, and stays there', () => {
    const r = room();
    r.moving.apply(MOVE, true);
    assert.equal(r.after(0), true, 'it sets off: ways must be looked for anew');
    assert.deepEqual(r.at(), [0, 1, 2]);
    r.after(0.4);
    assert.ok(r.at()[0] > 0 && r.at()[0] < 0.2, `slow at first: ${r.at()}`);
    r.after(1.6);
    assert.deepEqual([r.at(), r.yaw()], [[2, 1, 0], 45]);
    assert.equal(r.after(1.9), false, 'nothing to look for on the way');
    assert.equal(r.after(0.2), true, 'it arrives');
    assert.deepEqual([r.at(), r.yaw()], [[4, 1, -2], 90]);
    assert.equal(r.after(60), false);
    assert.deepEqual(r.at(), [4, 1, -2]);
});

test('with less movement, for who comes later and in a room drawn anew it is there at once', () => {
    const still = room(true);
    still.moving.apply(MOVE, true);
    still.after(0);
    assert.deepEqual(still.at(), [4, 1, -2]);
    const later = room();
    later.moving.apply(MOVE);
    later.after(0);
    assert.deepEqual(later.at(), [4, 1, -2]);
    later.stone = new THREE.Group();
    later.after(1);
    assert.deepEqual(later.at(), [4, 1, -2]);
});

test('a thing of another room is there when the visitor comes to it', () => {
    const r = room();
    r.here = false;
    r.moving.apply(MOVE, true);
    r.after(1);
    r.here = true;
    r.after(0);
    assert.deepEqual(r.at(), [4, 1, -2]);
});

test('sent on while under way it goes from where it is, and keeps what the second move leaves out', () => {
    const r = room();
    r.moving.apply(MOVE, true);
    r.after(0);
    r.after(2);
    r.moving.apply({'do': 'move', target: 'stone', position: [2, 5, 0], over: 2}, true);
    r.after(0);
    assert.deepEqual([r.at(), r.yaw()], [[2, 1, 0], 45]);
    r.after(2);
    assert.deepEqual([r.at(), r.yaw()], [[2, 5, 0], 90]);
});

test('the list view tells of each moved thing once', () => {
    assert.deepEqual(movedThings([MOVE, {'do': 'hide', target: 'cup'}, MOVE, {...MOVE, target: 'lamp'}]), ['stone', 'lamp']);
});

test('in the editor a move starts from where the thing stands, takes over a place, and takes each number', () => {
    const doc = {scenes: [{id: 'a', spawn: [{id: 'door', name: 'Door', position: [1, 0, 1], yaw: 180}],
        interactables: [{id: 'stone', name: 'Stone', position: [0, 1, 2], rotation: [0, 30, 0]},
            {id: 'boat', kind: 'model', position: [0, 0, 0], line: {stops: [{id: 's'}, {id: 't'}], points: [[0, 0, 0], [1, 0, 0]]}}],
        props: [{id: 'lamp', name: 'Lamp', position: [3, 3, 3]}]}, {id: 'b', props: [{id: 'far', position: [9, 9, 9]}]}]};
    assert.deepEqual(movablesOf(doc.scenes[0]).map((o) => o.value), ['stone', 'lamp']);
    const node = {'do': 'move', ...moveOf(doc, 'stone'), over: 3};
    assert.deepEqual(node, {'do': 'move', object: 'stone', position: [0, 1, 2], rotation: [0, 30, 0], over: 3});
    assert.deepEqual(movePlaces(doc, 'stone').map((p) => p.id), ['door', 'stone', 'lamp']);
    assert.equal(setMove(doc, node, 'moveplace', 'door'), true);
    setMove(doc, node, 'position.1', '2.5');
    assert.deepEqual([node.position, node.rotation, node.moveplace], [[1, 2.5, 1], [0, 180, 0], undefined]);
    assert.deepEqual(doc.scenes[0].spawn[0].position, [1, 0, 1], 'the place itself stays');
    assert.equal(setMove(doc, node, 'over', '5'), false);
    setMove(doc, node, 'object', 'lamp');
    assert.deepEqual([node.object, node.position, node.rotation], ['lamp', [3, 3, 3], [0, 0, 0]]);
});
