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
 * What Enter takes: a low thing, a high one, never one behind a wall, the right one of two; and what light and shade hide.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/keytarget.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createKeyTarget, createStaying, edgeOf, firstMet, nearestOf, usesOf} = await import('../../runtime/builtin/amd/src/keytarget.js');

const box = (name, size, at, material = 'solid') => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial({name: material}));
    mesh.position.set(...at);
    mesh.name = name;
    mesh.updateMatrixWorld(true);
    return mesh;
};

/** What Enter takes for somebody at the origin, eyes at 1.6 m, looking level along -z. */
const taken = (things, others = [], uses = {}) => {
    const camera = new THREE.PerspectiveCamera(60, 1.5, 0.05, 100);
    camera.position.set(0, 1.6, 0);
    const finder = createKeyTarget(THREE, {camera, isShown: () => true, targets: () => things.concat(others),
        things: () => things.map((object) => ({object, item: {id: object.name}})),
        isWanted: (item) => (uses.wanted || []).includes(item.id), isIdle: (item) => (uses.idle || []).includes(item.id)});
    const found = nearestOf(finder.nearest());
    return found && found.item.id;
};

test('what one has just worked stays what Enter works, until one goes or looks elsewhere', () => {
    const staying = createStaying();
    const here = new THREE.Matrix4().setPosition(0, 1.6, 0);
    assert.equal(staying.at(here), '');
    staying.keep('lever', here);
    assert.equal(staying.at(here.clone()), 'lever');
    const there = new THREE.Matrix4().setPosition(0, 1.6, 0.1);
    assert.equal(staying.at(there), '');
    assert.equal(staying.at(here), '', 'coming back is no reason');
    staying.keep('lever', here);
    here.copy(there);
    assert.equal(staying.at(here), '', 'the eyes themselves are not kept, only where they were');
});

test('a bowl on the ground, and a bell overhead', () => {
    assert.equal(taken([box('bowl', [0.3, 0.2, 0.3], [0.2, 0.1, -1.2])]), 'bowl');
    assert.equal(taken([box('bell', [0.4, 0.4, 0.4], [0, 3.2, -1])]), 'bell');
});

test('not too far away, not behind one\'s back, not on the floor above', () => {
    assert.equal(taken([box('far', [0.3, 0.2, 0.3], [0, 0.1, -3])]), null);
    assert.equal(taken([box('behind', [0.3, 0.2, 0.3], [0, 0.1, 1.2])]), null);
    assert.equal(taken([box('above', [0.3, 0.2, 0.3], [0, 6, -0.5])]), null);
});

test('never through a wall; past a beam of light, yes', () => {
    const bowl = box('bowl', [0.3, 0.2, 0.3], [0, 0.1, -1.5]);
    assert.equal(taken([bowl], [box('wall', [4, 3, 0.1], [0, 1.5, -0.8])]), null);
    assert.equal(taken([bowl], [box('beam', [4, 3, 0.1], [0, 1.5, -0.8], 'decal-sun')]), 'bowl');
});

test('of two about equally near the one nearer the middle, else the nearer one', () => {
    const left = box('left', [0.2, 0.2, 0.2], [-0.9, 0.1, -1]);
    assert.equal(taken([left, box('right', [0.2, 0.2, 0.2], [0.2, 0.1, -1.5])]), 'right');
    assert.equal(taken([left, box('right', [0.2, 0.2, 0.2], [0.2, 0.1, -2.3])]), 'left');
});

test('three sails that are one thing: only what of them is near counts, not the room between them', () => {
    const sails = new THREE.Group();
    sails.name = 'sails';
    [[-6, 6, -3], [5, 6, 6], [0, 7, -9]].forEach((at, i) => sails.add(box('sail' + i, [3, 4, 0.1], at)));
    sails.updateMatrixWorld(true);
    const book = box('book', [0.4, 0.05, 0.3], [0, 1, -1.4]);
    assert.equal(taken([sails, book]), 'book');
    assert.equal(taken([sails]), null);
});

test('a long rail beside one, and a wide gate before one, are taken where they are near', () => {
    assert.equal(taken([box('gate', [6, 3, 0.2], [2, 1.5, -1.5])]), 'gate');
    assert.equal(taken([box('rail', [0.1, 0.1, 12], [-1, 0.9, -4])]), 'rail');
    assert.equal(taken([box('gate', [6, 3, 0.2], [2, 1.5, -1.5])], [box('wall', [9, 4, 0.1], [0, 2, -1])]), null);
});

test('a slate on a stone: the open task\'s thing goes before the one it lies on, which does nothing', () => {
    const slate = box('slate', [0.3, 0.04, 0.3], [0, 0.42, -1.6]);
    const stone = box('stone', [2, 0.4, 2], [0, 0.2, -1.6]);
    assert.equal(taken([stone, slate], [], {wanted: ['slate'], idle: ['stone']}), 'slate');
    assert.equal(taken([stone, slate], [], {idle: ['stone', 'slate']}), 'stone', 'no open task: the nearest');
});

test('the mark gives no answer away: a thing that does something, or lies beside it, is not passed over', () => {
    const slate = box('slate', [0.3, 0.04, 0.3], [0, 0.42, -1.6]);
    const stone = box('stone', [2, 0.4, 2], [0, 0.2, -1.6]);
    assert.equal(taken([stone, slate], [], {wanted: ['slate']}), 'stone');
    const [wrong, right] = [box('wrong', [0.2, 0.2, 0.2], [0, 0.1, -1]), box('right', [0.2, 0.2, 0.2], [0.4, 0.1, -1])];
    assert.equal(taken([wrong, right], [], {wanted: ['right'], idle: ['wrong']}), 'wrong');
});

test('wanted: only by an open task the visitor sees; idle: no task, no rule, nothing to open', () => {
    const graph = {objectives: [{id: 'a', type: 'interact', target: 'one'}, {id: 'b', type: 'collect', targets: ['two', 'three']},
        {id: 'c', type: 'interact', target: 'four'}, {id: 'd', type: 'interact', target: 'five'},
        {id: 'e', type: 'sequence', targets: ['six']}],
    rules: [{on: {on: 'event', verb: 'interacted', id: 'seven'}, actions: [{'do': 'hide', target: 'eight'}]}]};
    const state = {hidden: new Set(['c']), objectives: [['a', 'available'], ['b', 'available'], ['c', 'available'],
        ['d', 'completed'], ['e', 'available']].map(([id, status]) => ({id, status}))};
    const {isWanted, isIdle} = usesOf(graph, state);
    const all = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].map((id) => ({id, kind: 'model'}));
    assert.deepEqual(all.filter(isWanted).map((item) => item.id), ['one', 'two', 'three']);
    assert.deepEqual(all.filter(isIdle).map((item) => item.id), ['five', 'eight']);
    assert.equal(isIdle({id: 'five', kind: 'exhibit'}), false);
    assert.equal(isIdle({id: 'five', kind: 'model', opens: 'x'}), false);
});

test('the arrow at a name points to where the thing lies, and there is none for one in the picture', () => {
    assert.deepEqual([[0, -1.4], [0.2, 1.4], [-3, -1.2], [2, 0], [0.5, -0.9]].map(([x, y]) => edgeOf({x, y})),
        ['below', 'above', 'left', 'right', '']);
});

const met = (objects, scenery = []) => {
    const ray = new THREE.Raycaster(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
    const found = firstMet(ray.intersectObjects(objects), {isShown: () => true, isScenery: (id) => scenery.includes(id),
        find: (object) => (object.name.startsWith('use-') ? object.name : null)});
    return found && found.id;
};

test('a click goes through light and shade to the thing behind, and stops at a wall', () => {
    const ring = box('use-ring', [0.3, 0.3, 0.1], [0, 1, -3]);
    assert.equal(met([box('beam', [2, 2, 0.1], [0, 1, -1], 'decal-beam'), ring]), 'use-ring');
    assert.equal(met([box('wall', [2, 2, 0.1], [0, 1, -1]), ring]), null);
    assert.equal(met([box('beam', [2, 2, 0.1], [0, 1, -1], 'decal-beam'), box('wall', [2, 2, 0.1], [0, 1, -2]), ring]), null);
});

test('a picture one can use stays clickable; a beam that is a thing of the room but does nothing lets the click through', () => {
    const ring = box('use-ring', [0.3, 0.3, 0.1], [0, 1, -3]);
    const sign = box('use-sign', [2, 2, 0.1], [0, 1, -1], 'decal-sign');
    assert.equal(met([sign, ring]), 'use-sign');
    assert.equal(met([sign, ring], ['use-sign']), 'use-ring');
});
