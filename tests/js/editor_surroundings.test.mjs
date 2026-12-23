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
 * What of a room changes with its surroundings in the editor: the old ones' own role-play places and machines go, the new ones'
 * come, and whatever the teacher has touched stays and is moved inside.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_surroundings.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createModel, swapRolePlaces, swapRoomExhibits} from '../../amd/src/editor_model-lazy.js';
import {fitToEnvironment} from '../../amd/src/editor_layout-lazy.js';

globalThis.window = globalThis;

const place = (pair, side, x, z, name) => ({id: `rp-${pair}-${side}`, pair: pair, side: side, position: [x, 0, z],
    yaw: side === 'a' ? -90 : 90, staff: false, name: name, prompt: `You are the ${name}.`});
const machine = (builtin, x) => ({id: `room-${builtin}`, kind: 'exhibit', builtin: builtin, name: '', position: [x, 0, 0],
    rotation: [0, 0, 0]});
const BIG = {min: [-10, 0, -10], max: [10, 0, 10]};
const SMALL = {min: [-3, 0, -3], max: [3, 0, 3]};
const FAIR = {bounds: BIG, exhibits: [machine('orrery', 8)],
    roleplaces: [place('till', 'a', 8, 8, 'Clerk'), place('till', 'b', 9.2, 8, 'Customer'),
        place('gate', 'a', 0, 0, 'Guard'), place('gate', 'b', 1.2, 0, 'Guest')]};
const CAFE = {bounds: SMALL, exhibits: [machine('gas', 1)],
    roleplaces: [place('counter', 'a', 1, 1, 'Waiter'), place('counter', 'b', 2.2, 1, 'Diner')]};
const copy = (what) => JSON.parse(JSON.stringify(what));

/**
 * Other surroundings for a room, as the inspector gives them (applyEnvironment()).
 *
 * @param {Object} scene The room (changed).
 * @param {string[]} keys Their names: [from, to].
 * @param {Object} from The old ones.
 * @param {Object} to The new ones.
 * @param {Map} memory
 * @returns {Object} what was moved and put back
 */
const change = (scene, [a, b], from, to, memory) => {
    scene.environment = {type: 'pack', pack: 'p', room: b, bounds: copy(to.bounds)};
    scene.roleplaces = swapRolePlaces(scene.roleplaces, to.roleplaces, from);
    scene.interactables = swapRoomExhibits(scene.interactables, to.exhibits, from);
    return fitToEnvironment(scene, from.bounds, null, {memory: memory, from: a, to: b});
};
const room = (places, items) => ({id: 's', environment: {type: 'pack', pack: 'p', room: 'fair', bounds: copy(BIG)}, spawn: [],
    interactables: copy(items), roleplaces: copy(places)});
const names = (scene) => scene.roleplaces.map((one) => one.name);

test('role-play places and machines nobody touched go with their surroundings, and the new ones\' come', () => {
    const scene = room(FAIR.roleplaces, FAIR.exhibits);
    change(scene, ['fair', 'cafe'], FAIR, CAFE, new Map());
    assert.deepEqual(scene.roleplaces, CAFE.roleplaces);
    assert.deepEqual(scene.interactables, CAFE.exhibits);
});

test('bug: the teacher\'s own role-play places stay when other surroundings are chosen, inside them, both sides of a pair', () => {
    const places = copy(FAIR.roleplaces).concat([place('pair1', 'a', -8, -8, 'Doctor'), place('pair1', 'b', -6.8, -8, 'Patient')]);
    places[0].prompt = 'You are in a hurry.';
    const scene = room(places, []);
    const memory = new Map();
    const said = change(scene, ['fair', 'cafe'], FAIR, CAFE, memory);
    assert.deepEqual(names(scene), ['Clerk', 'Customer', 'Doctor', 'Patient', 'Waiter', 'Diner'], 'the gate goes');
    assert.equal(scene.roleplaces[0].prompt, 'You are in a hurry.');
    scene.roleplaces.forEach((one) => assert.ok([0, 2].every((i) => Math.abs(one.position[i]) <= 3), one.name + one.position));
    [0, 2].forEach((i) => {
        const [a, b] = scene.roleplaces.slice(i, i + 2).map((one) => one.position);
        assert.ok(Math.abs(b[0] - a[0] - 1.2) < 0.01 && a[2] === b[2], `they stand as far apart as before: ${a} and ${b}`);
    });
    assert.deepEqual(said.moved.map((one) => one.object.name), ['Clerk', 'Customer', 'Doctor', 'Patient'], 'and the teacher is told');
    // Back in the first surroundings everything stands where it stood, and what had gone is there again.
    change(scene, ['cafe', 'fair'], CAFE, FAIR, memory);
    const back = (list) => list.slice().sort((a, b) => a.id.localeCompare(b.id));
    assert.deepEqual(back(scene.roleplaces), back(places));
});

test('where the new surroundings have a pair of the same name, the teacher\'s own wins', () => {
    const places = copy(FAIR.roleplaces.slice(0, 2));
    places[1].name = 'Tourist';
    const scene = room(places, []);
    const shop = {bounds: BIG, exhibits: [], roleplaces: [place('till', 'a', 0, 5, 'Seller'), place('till', 'b', 1, 5, 'Buyer')]};
    change(scene, ['fair', 'shop'], FAIR, shop, new Map());
    assert.deepEqual(names(scene), ['Clerk', 'Tourist']);
});

test('bug: a machine of the room that the teacher changed stays when other surroundings are chosen, inside them', () => {
    const mine = Object.assign({}, machine('orrery', 8), {name: 'Our planets', goals: [{id: 'g1'}]});
    const scene = room([], [mine]);
    const memory = new Map();
    change(scene, ['fair', 'cafe'], FAIR, CAFE, memory);
    assert.deepEqual(scene.interactables.map((one) => one.id), ['room-orrery', 'room-gas']);
    assert.deepEqual(scene.interactables[0].goals, [{id: 'g1'}]);
    assert.ok(scene.interactables[0].position[0] < 3.5, 'inside: ' + scene.interactables[0].position);
    change(scene, ['cafe', 'fair'], CAFE, FAIR, memory);
    assert.deepEqual(scene.interactables, [mine]);
});

test('one Undo brings back the room as it was, also after a save', () => {
    const places = copy(FAIR.roleplaces);
    places[0].name = 'Aunt Tilda';
    const model = createModel({revision: 'r1', scenes: [room(places, FAIR.exhibits)], graph: {}});
    const before = JSON.stringify(model.getDocument().scenes);
    assert.ok(model.transact('cafe', (draft) => !!change(draft.scenes[0], ['fair', 'cafe'], FAIR, CAFE, new Map())));
    model.markSaved('r2');
    model.undo();
    assert.equal(JSON.stringify(model.getDocument().scenes), before);
});
