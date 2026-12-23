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
import {createModel, namedInRoom, swapRolePlaces, swapRoomExhibits, teachersOwn} from '../../amd/src/editor_model-lazy.js';
import {fitToEnvironment, floorOf} from '../../amd/src/editor_layout-lazy.js';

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
 * @param {Object} [graph] The tasks and rules.
 * @returns {Object} what was moved and put back
 */
const change = (scene, [a, b], from, to, memory, graph = {}) => {
    scene.environment = {type: 'pack', pack: 'p', room: b, bounds: copy(to.bounds)};
    const named = namedInRoom(scene, graph);
    scene.roleplaces = swapRolePlaces(scene.roleplaces, to.roleplaces, from, named);
    scene.interactables = swapRoomExhibits(scene.interactables, to.exhibits, from, named);
    return fitToEnvironment(scene, from.bounds, null, {memory: memory, from: a, to: b, own: to,
        floors: {from: floorOf(from.walk, from.levels), to: floorOf(to.walk, to.levels)}});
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

/** A hall with a stage at 0.6 m where x is over 5, and a gallery over it all at 3 m. */
const floorAt = (x) => (x > 5 ? [0.6, 3] : [0, 3]);
const nearest = (list, y) => list.slice().sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0];
const HALL = {bounds: BIG, levels: [{y: 0}, {y: 0.6}, {y: 3}], exhibits: [machine('gas', 1)], roleplaces: [
    Object.assign(place('desk', 'a', 7, 0, 'Speaker'), {position: [7, 0.62, 0]}), place('desk', 'b', 4, 0, 'Listener')],
    // No floor at all where z is over 9: a wall stands there.
    walk: {heightAt: (x, z, y, within = Infinity) => (z > 9 ? null
        : nearest(floorAt(x).filter((one) => Math.abs(one - y) <= within), y) ?? null),
        heightBelow: (x, z, y) => (z > 9 ? null : floorAt(x).filter((one) => one <= y).pop() ?? null)}};
const FLAT = {bounds: BIG, exhibits: [], roleplaces: []};

test('bug: a role-play place that moves stands on the floor of the new surroundings, and the note names it', () => {
    const places = [place('talk', 'a', 7, 1, 'Host'), place('talk', 'b', 8.2, 1, 'Visitor')];
    const scene = room(places, []);
    const memory = new Map();
    const said = change(scene, ['flat', 'hall'], FLAT, HALL, memory);
    assert.deepEqual(scene.roleplaces.slice(0, 2).map((one) => one.position), [[7, 0.6, 1], [8.2, 0.6, 1]], 'up on the stage');
    assert.deepEqual(said.moved.map((one) => one.object.name), ['Host', 'Visitor'], 'moved by their height alone, and named');
    assert.deepEqual(scene.roleplaces.slice(2), HALL.roleplaces, 'the hall\'s own places are left alone');
    change(scene, ['hall', 'flat'], HALL, FLAT, memory);
    assert.deepEqual(scene.roleplaces, places);
    // From a stage to where only the floors' heights are known, and to a plain hall.
    const speaker = Object.assign({}, HALL.roleplaces[0], {prompt: 'Speak up.'});
    [CAFE, FLAT].forEach((to) => {
        const next = room([speaker, HALL.roleplaces[1]], []);
        change(next, ['hall', 'next'], HALL, to, new Map());
        assert.equal(next.roleplaces[0].position[1], 0);
    });
});

test('bug: a place without a floor under it goes to the nearest free one; upstairs stays upstairs', () => {
    const scene = room([place('wall', 'a', 8, 9.5, 'A'), place('wall', 'b', 8, 8.5, 'B'),
        Object.assign(place('up', 'a', 0, 0, 'C'), {position: [0, 3.4, 0]}), Object.assign(place('up', 'b', 1, 0, 'D'),
            {position: [1, 3.4, 0]})], []);
    change(scene, ['two', 'hall'], Object.assign({}, FLAT, {levels: [{y: 0}, {y: 3.4}]}), HALL, new Map());
    const [a, b, c, d] = scene.roleplaces.map((one) => one.position);
    assert.deepEqual([a, b], [[8, 0.6, 9], [8, 0.6, 8]], 'the pair together, by no more than it takes');
    assert.deepEqual([c, d], [[0, 3, 0], [1, 3, 0]]);
});

test('bug: people and machines come onto the floor of the new surroundings too, a thing as high above it as before', () => {
    const mine = {id: 'x-1', kind: 'exhibit', builtin: 'numbers', name: 'Fractions', position: [7, 0, 0]};
    const sign = {id: 't-1', kind: 'text', name: 'Welcome', position: [7, 1.6, 2]};
    const low = {id: 't-2', kind: 'text', name: 'Below', position: [0, 1.6, 2]};
    const scene = room([], [mine, sign, low]);
    scene.characters = [{id: 'c', name: 'Ann', place: {position: [7, 0, 3], yaw: 0}, routine: {kind: 'patrol',
        points: [[7, 0, 3], [0, 0, 3]]}}, {id: 'd', name: 'Ben', place: {position: [0, 0, 0], yaw: 0}}];
    const said = change(scene, ['flat', 'hall'], FLAT, HALL, new Map());
    assert.deepEqual(scene.interactables.slice(0, 3).map((one) => one.position[1]), [0.6, 2.2, 1.6]);
    assert.equal(scene.interactables[3].position[1], 0, 'the hall\'s own machine as the hall has it');
    assert.equal(scene.characters[0].place.position[1], 0.6);
    assert.deepEqual(scene.characters[0].routine.points, [[7, 0.6, 3], [0, 0, 3]]);
    assert.deepEqual(said.moved.map((one) => one.object.name), ['Fractions', 'Welcome', 'Ann']);
});

test('bug: a pair that somebody stands on, or that a rule, a task or a role names, stays although nobody changed it', () => {
    const uses = {
        person: (scene) => {
            scene.characters = [{id: 'c', name: 'Ann', place: {spot: 'roleplay:till:a', position: [8, 0, 8], yaw: -90}}];
        },
        houserule: (scene) => {
            scene.houserules = [{id: 'h', until: {cleared: 'roleplay:till:b'}}];
        },
        role: (scene, graph) => {
            graph.roles = [{id: 'clerk', name: 'Clerk', spot: 'till#a'}];
        },
        rule: (scene, graph) => {
            graph.rules = [{when: {type: 'at', place: 'roleplay:till:a'}, then: []}];
        },
    };
    Object.keys(uses).forEach((how) => {
        const [scene, graph] = [room(FAIR.roleplaces, FAIR.exhibits), {}];
        uses[how](scene, graph);
        assert.deepEqual(teachersOwn(scene, FAIR, graph).map((one) => one.name), ['Clerk', 'Customer'], how + ', for a photo');
        change(scene, ['fair', 'cafe'], FAIR, CAFE, new Map(), graph);
        assert.deepEqual(names(scene), ['Clerk', 'Customer', 'Waiter', 'Diner'], how);
        if (how === 'person') {
            assert.deepEqual(scene.characters[0].place.position, scene.roleplaces[0].position, 'and whoever stands there comes along');
        }
    });
});

test('bug: a machine of the room that a task names stays as well', () => {
    const graph = {objectives: [{id: 'o', type: 'interact', target: 'room-orrery-goal-g1'}]};
    const scene = room([], FAIR.exhibits);
    assert.deepEqual(teachersOwn(scene, FAIR, graph).map((one) => one.id), ['room-orrery']);
    change(scene, ['fair', 'cafe'], FAIR, CAFE, new Map(), graph);
    assert.deepEqual(scene.interactables.map((one) => one.id), ['room-orrery', 'room-gas']);
});

test('who or what finds no free floor anywhere is named so', () => {
    const nowhere = Object.assign({}, HALL, {roleplaces: [], walk: {heightAt: () => null, heightBelow: () => null}});
    const scene = room([place('talk', 'a', 0, 0, 'A'), place('talk', 'b', 1, 0, 'B')], []);
    scene.characters = [{id: 'c', name: 'Ann', place: {position: [2, 0, 3], yaw: 0}}];
    const said = change(scene, ['flat', 'nowhere'], FLAT, nowhere, new Map());
    assert.deepEqual(said.moved.map((one) => [one.object.name, one.nofloor]), [['A', true], ['B', true], ['Ann', true]]);
    assert.deepEqual(change(room(scene.roleplaces, []), ['nowhere', 'flat'], nowhere, FLAT, new Map()).moved, [],
        'where the floors are not known, nothing is claimed');
});

test('bug: the things of a station go up onto a stage with it', () => {
    const scene = room([], [{id: 'i1', name: 'Sign', kind: 'text', zone: 'z-1', position: [7, 1.5, 0.3]}]);
    scene.zones = [{id: 'z-1', name: 'Desk', center: [7, 1, 0], size: [2, 2, 2]}];
    scene.props = [{id: 'p-1', position: [7, 0.5, 0], size: [1, 1, 1]}];
    change(scene, ['flat', 'hall'], FLAT, HALL, new Map());
    assert.deepEqual([scene.zones[0].center[1], scene.props[0].position[1], scene.interactables[0].position[1]], [1.6, 1.1, 2.1]);
});

test('bug: whoever stands on something the teacher placed stays on it', () => {
    const scene = room([], []);
    scene.props = [{id: 'box', name: 'Podium', position: [0, 0.25, 0], size: [2, 0.5, 2]}];
    scene.characters = [{id: 'c', name: 'Ann', place: {position: [0, 0.5, 0], yaw: 0}}];
    scene.spawn = [{id: 'a', position: [1, 0, 3]}, {id: 'b', position: [0, 0.5, 0.2]}];
    const other = Object.assign({}, FLAT);
    assert.deepEqual(change(scene, ['flat', 'other'], FLAT, other, new Map()).moved, []);
    assert.deepEqual([scene.characters[0].place.position, scene.spawn[1].position], [[0, 0.5, 0], [0, 0.5, 0.2]]);
});

test('bug: the same surroundings chosen again move nobody, not even who sits', () => {
    const scene = room([], []);
    scene.characters = [{id: 'c', name: 'Kuba', place: {spot: 'seat:stool', position: [0, 0.34, 0], yaw: 0}}];
    assert.deepEqual(change(scene, ['hall', 'hall'], HALL, HALL, new Map()).moved, []);
    assert.deepEqual(scene.characters[0].place.position, [0, 0.34, 0]);
});

test('bug: whoever stands on a role-play place stays on it, on a round too, whether or not the place moved', () => {
    const on = (id, one, more) => Object.assign({id: id, name: id, place: {spot: `roleplay:${one.pair}:${one.side}`,
        position: one.position.slice(), yaw: one.yaw}}, more);
    const pair = [place('talk', 'a', 0, 0, 'A'), place('talk', 'b', 1.2, 0, 'B')];
    const scene = room(pair, []);
    scene.characters = [on('Ann', pair[0]), on('Ben', pair[1], {routine: {kind: 'patrol', points: [[1.2, 0, 0], [3, 0, 3]]}})];
    const said = change(scene, ['flat', 'other'], FLAT, Object.assign({}, FLAT, {walk: {heightAt: () => 0, heightBelow: () => 0}}),
        new Map());
    assert.deepEqual(said.moved, []);
    assert.deepEqual(scene.characters.map((one) => one.place.position), [[0, 0, 0], [1.2, 0, 0]]);
    assert.deepEqual(scene.characters[1].routine.points, [[1.2, 0, 0], [3, 0, 3]]);
});

test('bug: two people close together on a good floor are not parted', () => {
    const scene = room([], []);
    scene.characters = [{id: 'a', name: 'Ann', place: {position: [0, 0, 0], yaw: 0}},
        {id: 'b', name: 'Ben', place: {position: [0.5, 0, 0], yaw: 0}}];
    assert.deepEqual(change(scene, ['flat', 'other'], FLAT, Object.assign({}, FLAT, {walk: {heightAt: () => 0,
        heightBelow: () => 0}}), new Map()).moved, []);
    assert.deepEqual(scene.characters[1].place.position, [0.5, 0, 0]);
});

test('bug: a podium counts by its size, and a seat that is gone is none', () => {
    const scene = room([], []);
    scene.props = [{id: 'box', name: 'Stage', position: [0, 0.25, 0], rotation: [0, 90, 0], size: [2, 0.5, 6]}];
    scene.characters = [{id: 'a', name: 'Ann', place: {position: [2.5, 0.5, 0], yaw: 0}},
        {id: 'b', name: 'Ben', place: {position: [0, 0.5, 2.5], yaw: 0}},
        {id: 'c', name: 'Kuba', place: {spot: 'seat:stool', position: [0, 0.34, 0], yaw: 0}}];
    change(scene, ['flat', 'other'], FLAT, Object.assign({}, FLAT), new Map());
    assert.deepEqual(scene.characters.map((one) => one.place.position[1]), [0.5, 0, 0]);
});
