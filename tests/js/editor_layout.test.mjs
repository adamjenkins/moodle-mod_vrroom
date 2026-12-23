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
 * Tests of the room editor's layout rules (mod_vrroom/editor_layout): bounds, stations, fitting a
 * room to new surroundings, task references, portals and the files a document uses.
 *
 * Run from the repository root: node --test tests/js/editor_layout.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
    INSET, WALLSLACK, boundsOf, clampPoint, keepInside, isInside, stationMembers, moveStation, fitToEnvironment, envKey,
    graphReferences, forgetIds, idsOfScene, portalsInto, retargetPortals, isNetworkError, tooLarge,
} from '../../amd/src/editor_layout-lazy.js';

const GALLERY = {min: [-5.6, 0, -14.6], max: [5.6, 0, 14.6]};
const KITCHEN = {min: [-2.3, 0, -2.05], max: [3.0, 0, 2.05]};

/**
 * A room in the gallery hall with one station (zone, information point, model and plinth).
 *
 * @returns {Object} Scene document.
 */
const galleryRoom = () => ({
    id: 'room-1',
    name: 'Gallery',
    environment: {type: 'preset', preset: 'gallery-hall', bounds: JSON.parse(JSON.stringify(GALLERY))},
    spawn: [{id: 's-start', name: '', position: [0, 0, 13], yaw: 0}, {id: 's-2', name: 'Back', position: [0, 0, -13], yaw: 180}],
    zones: [{id: 'z-a1', name: 'A1', center: [-4, 1.5, 10], size: [3, 3, 3]}],
    props: [{id: 'p-a1', position: [-5, 0.5, 10], size: [0.9, 1, 0.9]}, {id: 'p-free', position: [0, 0.5, 0]}],
    interactables: [
        {id: 'h-a1', kind: 'hotspot', name: 'A1', zone: 'z-a1', position: [-4.4, 1.4, 10]},
        {id: 'm-a1', kind: 'model', name: 'A1', zone: 'z-a1', position: [-5, 1, 10], file: {area: 'assets', itemid: 3,
            filepath: '/', filename: 'vase.glb'}},
        {id: 't-1', kind: 'text', name: 'Welcome', position: [0, 1.6, 12]},
    ],
});

test('boundsOf reads the environment bounds and rejects broken ones', () => {
    assert.deepEqual(boundsOf(galleryRoom()), {min: GALLERY.min, max: GALLERY.max});
    assert.equal(boundsOf({environment: {bounds: {min: [1, 0, 1], max: [0, 0, 0]}}}), null);
    assert.equal(boundsOf({environment: {}}), null);
    assert.equal(boundsOf(null), null);
});

test('clampPoint keeps start points inset and lets objects reach the walls', () => {
    const far = clampPoint([500, 0, -500], GALLERY, INSET);
    assert.equal(far.clamped, true);
    assert.deepEqual(far.point, [5.3, 0, -14.3]);
    const wall = clampPoint([6.2, 1.6, 0], GALLERY, -WALLSLACK);
    assert.equal(wall.clamped, false);
    const inside = clampPoint([1, 2, 3], GALLERY, INSET);
    assert.equal(inside.clamped, false);
    assert.deepEqual(inside.point, [1, 2, 3]);
    // A room narrower than twice the inset: its middle.
    assert.deepEqual(clampPoint([3, 0, 3], {min: [0, 0, 0], max: [0.4, 0, 0.4]}, INSET).point, [0.2, 0, 0.2]);
});

test('keepInside moves only what is outside, by kind', () => {
    const spawn = {position: [40, 0, 40], yaw: 180};
    assert.equal(keepInside('spawn', spawn, KITCHEN), true);
    assert.deepEqual(spawn.position, [2.7, 0, 1.75]);
    const zone = {center: [200, 1.5, 200]};
    assert.equal(keepInside('zone', zone, KITCHEN), true);
    assert.deepEqual(zone.center, [2.7, 1.5, 1.75]);
    const prop = {position: [0, 0.5, 4.29]};
    assert.equal(keepInside('prop', prop, KITCHEN), true);
    assert.deepEqual(prop.position, [0, 0.5, 3.05]);
    const fine = {position: [0, 0, 0]};
    assert.equal(keepInside('interactable', fine, KITCHEN), false);
    assert.equal(keepInside('spawn', {position: [99, 0, 99]}, null), false);
    assert.equal(isInside('zone', {center: [0, 0, 0]}, KITCHEN), true);
});

test('keepInside keeps a zone around the floor and nothing below it', () => {
    const sunk = {center: [0, -6.217, 0], size: [3, 3, 3]};
    assert.equal(keepInside('zone', sunk, KITCHEN), true);
    assert.deepEqual(sunk.center, [0, -1.5, 0]);
    const high = {center: [0, 40, 0], size: [3, 3, 3]};
    assert.equal(keepInside('zone', high, KITCHEN), true);
    assert.deepEqual(high.center, [0, 1.5, 0]);
    // A template station's zone stands on the floor.
    const usual = {center: [0, 1.5, 0], size: [3, 3, 3]};
    assert.equal(keepInside('zone', usual, KITCHEN), false);
    const point = {position: [0, -6.4, 0]};
    assert.equal(keepInside('interactable', point, KITCHEN), true);
    assert.deepEqual(point.position, [0, -0.5, 0]);
    const lamp = {position: [0, 2.6, 0]};
    assert.equal(keepInside('prop', lamp, KITCHEN), false);
});

test('a station is its zone, the objects naming the zone and the template plinth', () => {
    const scene = galleryRoom();
    const members = stationMembers(scene, 'z-a1').map((m) => `${m.kind}:${m.object.id}`).sort();
    assert.deepEqual(members, ['interactable:h-a1', 'interactable:m-a1', 'prop:p-a1']);
    const moved = moveStation(scene, 'z-a1', [2, 0, -1], boundsOf(scene));
    assert.equal(moved.length, 3);
    assert.deepEqual(scene.interactables[0].position, [-2.4, 1.4, 9]);
    assert.deepEqual(scene.props[0].position, [-3, 0.5, 9]);
    // Objects of no station stay where they are.
    assert.deepEqual(scene.interactables[2].position, [0, 1.6, 12]);
    assert.deepEqual(scene.props[1].position, [0, 0.5, 0]);
    assert.equal(moveStation(scene, 'z-a1', [0, 0, 0], null).length, 0);
    // Raising or lowering the zone leaves its markers at their height.
    moveStation(scene, 'z-a1', [0, -3, 0], boundsOf(scene));
    assert.deepEqual(scene.interactables[0].position, [-2.4, 1.4, 9]);
});

test('new surroundings: the start point goes to their start and outside things come inside', () => {
    const scene = galleryRoom();
    const old = boundsOf(scene);
    scene.environment = {type: 'pack', pack: 'rooms', room: 'kitchen', bounds: JSON.parse(JSON.stringify(KITCHEN))};
    const result = fitToEnvironment(scene, old, {position: [-1, 0, 1.4], yaw: 90});
    assert.equal(result.start, true);
    assert.deepEqual(scene.spawn[0].position, [-1, 0, 1.4]);
    assert.equal(scene.spawn[0].yaw, 90);
    const bounds = boundsOf(scene);
    assert.equal(isInside('spawn', scene.spawn[1], bounds), true);
    assert.equal(isInside('zone', scene.zones[0], bounds), true);
    scene.interactables.forEach((item) => assert.equal(isInside('interactable', item, bounds), true, item.id));
    scene.props.forEach((prop) => assert.equal(isInside('prop', prop, bounds), true, prop.id));
    const names = result.moved.map((m) => m.object.id);
    assert.ok(names.includes('z-a1'));
    assert.ok(names.includes('h-a1'));
    // The block in the middle of the hall was inside the kitchen already.
    assert.ok(!names.includes('p-free'));
});

test('switching to other surroundings and back puts back what the switch moved, not what the teacher moved', () => {
    const scene = galleryRoom();
    const before = JSON.parse(JSON.stringify(scene));
    const memory = new Map();
    const gallery = envKey(scene.environment);
    // To the kitchen: things outside it come inside.
    let old = boundsOf(scene);
    scene.environment = {type: 'pack', pack: 'rooms', room: 'kitchen', bounds: JSON.parse(JSON.stringify(KITCHEN))};
    const there = fitToEnvironment(scene, old, {position: [-1, 0, 1.4], yaw: 90},
        {memory: memory, from: gallery, to: envKey(scene.environment)});
    assert.ok(there.moved.length > 0);
    // The teacher moves one moved thing (the second start point) in the kitchen.
    scene.spawn[1].position = [0.5, 0, 0.5];
    // Back to the gallery: everything the switch moved is where it was, the start point included; the
    // teacher's own move stands.
    old = boundsOf(scene);
    scene.environment = JSON.parse(JSON.stringify(before.environment));
    const back = fitToEnvironment(scene, old, null, {memory: memory, from: envKey(
        {type: 'pack', pack: 'rooms', room: 'kitchen'}), to: gallery});
    assert.deepEqual(scene.spawn[0], before.spawn[0]);
    assert.deepEqual(scene.zones, before.zones);
    assert.deepEqual(scene.interactables, before.interactables);
    assert.deepEqual(scene.props, before.props);
    assert.deepEqual(scene.spawn[1].position, [0.5, 0, 0.5]);
    assert.ok(back.restored.includes(scene.zones[0]));
});

/** A room and its surroundings as the inspector changes them: go(name) is one choice in the list, with the page's memory. */
const trying = (scene) => {
    const rooms = {
        gallery: JSON.parse(JSON.stringify(scene.environment)),
        kitchen: {type: 'pack', pack: 'rooms', room: 'kitchen', bounds: JSON.parse(JSON.stringify(KITCHEN))},
        open: {type: 'pack', pack: 'rooms', room: 'open'},
        cell: {type: 'pack', pack: 'rooms', room: 'cell', bounds: {min: [-1.5, 0, -1], max: [1, 2.4, 1.5]}},
    };
    const starts = {gallery: null, open: {position: [3, 0, 3], yaw: 5}, kitchen: {position: [-1, 0, 1.4], yaw: 90}, cell: {position: [0, 0, 1], yaw: 0}};
    const memory = new Map();
    return (name) => {
        const old = boundsOf(scene);
        const from = envKey(scene.environment);
        scene.environment = JSON.parse(JSON.stringify(rooms[name]));
        return fitToEnvironment(scene, old, starts[name], {memory: memory, from: from, to: envKey(scene.environment)});
    };
};

/** The gallery with people: one who stands far out, one seated, one who walks up and down, one in the middle. */
const peopledRoom = () => {
    const scene = galleryRoom();
    const {max} = boundsOf(scene);
    const far = [max[0] - 0.5, 0, max[2] - 0.5];
    scene.characters = [
        {id: 'pia', name: 'Pia', place: {position: far.slice(), yaw: 40}, routine: {kind: 'stand'}},
        {id: 'otto', name: 'Otto', place: {spot: 'seat:bench', position: [max[0] - 1, 0.47, 0], yaw: -90}, routine: {kind: 'sit'}},
        {id: 'bea', name: 'Bea', place: {position: [0, 0, 0], yaw: 0},
            routine: {kind: 'patrol', points: [[0, 0, 0], [0, 0, max[2] - 0.5]], pause: 3}},
        {id: 'kai', name: 'Kai', place: {position: [0.2, 0, 0.3], yaw: 10}, routine: {kind: 'stand'}},
    ];
    return scene;
};

const withoutRoom = (scene) => ({...JSON.parse(JSON.stringify(scene)), environment: null});

test('bug: several surroundings tried one after the other: back in the first, all stands where it stood', () => {
    const scene = galleryRoom();
    const before = withoutRoom(scene);
    const go = trying(scene);
    go('kitchen');
    go('cell');
    go('gallery');
    assert.deepEqual(withoutRoom(scene), before);
    // And each of the others has its own layout again too.
    go('cell');
    const cell = withoutRoom(scene);
    go('kitchen');
    go('gallery');
    go('cell');
    assert.deepEqual(withoutRoom(scene), cell);
});

test('bug: the animals a teacher placed come inside new surroundings, and stand where they stood back in the first', () => {
    const scene = galleryRoom();
    const {max} = boundsOf(scene);
    const far = [max[0] - 0.5, 0, max[2] - 0.5];
    scene.creatures = [
        {template: 'cat', coat: 'surprise'},
        {kind: 'dog', position: far.slice(), coat: 'shiba'},
        {kind: 'parrot', position: [0, 0, 0], perches: [[max[0] - 0.4, 1.5, 0]], coat: 'green'},
    ];
    const before = withoutRoom(scene);
    const go = trying(scene);
    go('cell');
    const inside = ([x, , z]) => x >= -1.5 && x <= 1 && z >= -1 && z <= 1.5;
    assert.ok(inside(scene.creatures[1].position), `the dog at ${scene.creatures[1].position}`);
    assert.ok(inside(scene.creatures[2].perches[0]), `the perch at ${scene.creatures[2].perches[0]}`);
    go('kitchen');
    go('gallery');
    assert.deepEqual(withoutRoom(scene), before);
    // One the teacher has moved since stays where they put it, as far as it is inside.
    go('cell');
    scene.creatures[1].position = [0.1, 0, 0.1];
    go('gallery');
    assert.deepEqual(scene.creatures[1].position, [0.1, 0, 0.1]);
    assert.deepEqual(scene.creatures[2], before.creatures[2]);
});

test('bug: surroundings without bounds are remembered too: the start point goes back', () => {
    const scene = galleryRoom();
    const before = withoutRoom(scene);
    const go = trying(scene);
    go('open');
    assert.deepEqual(scene.spawn[0].position, [3, 0, 3]);
    go('gallery');
    assert.deepEqual(withoutRoom(scene), before);
});

test('what the teacher moved on the way stays moved, however many surroundings follow', () => {
    const scene = galleryRoom();
    const before = withoutRoom(scene);
    const go = trying(scene);
    go('kitchen');
    scene.spawn[1].position = [0.5, 0, 0.5];
    go('cell');
    go('gallery');
    assert.deepEqual(scene.spawn[1].position, [0.5, 0, 0.5]);
    assert.deepEqual(scene.zones, before.zones);
    assert.deepEqual(scene.spawn[0], before.spawn[0]);
});

test('undo between two tries does not lose the layout', () => {
    const scene = peopledRoom();
    const before = withoutRoom(scene);
    const go = trying(scene);
    go('kitchen');
    const kitchen = JSON.parse(JSON.stringify(scene));
    go('cell');
    // Undo puts the room as it was in the kitchen; the page's memory knows nothing of it.
    Object.assign(scene, JSON.parse(JSON.stringify(kitchen)));
    go('gallery');
    assert.deepEqual(withoutRoom(scene), before);
    Object.assign(scene, JSON.parse(JSON.stringify(kitchen)));
    go('gallery');
    assert.deepEqual(withoutRoom(scene), before);
});

test('bug: people come inside smaller surroundings with everything else, and go back to their places', () => {
    const scene = peopledRoom();
    const before = withoutRoom(scene);
    const go = trying(scene);
    const result = go('kitchen');
    const {min, max} = boundsOf(scene);
    const inside = (p) => p[0] >= min[0] && p[0] <= max[0] && p[2] >= min[2] && p[2] <= max[2];
    const [pia, otto, bea, kai] = scene.characters;
    [pia, otto, bea, kai].forEach((c) => assert.ok(inside(c.place.position), `${c.id} ${c.place.position}`));
    assert.ok(bea.routine.points.every(inside), 'the walk up and down too');
    assert.equal(otto.place.position[1], 0.47, 'the height stays');
    assert.deepEqual(kai, before.characters[3], 'who stands inside stays');
    const moved = result.moved.filter((m) => m.kind === 'character').map((m) => m.object.name);
    assert.deepEqual(moved, ['Pia', 'Otto', 'Bea'], 'the teacher is told who');
    go('cell');
    const back = go('gallery');
    assert.deepEqual(scene.characters, before.characters);
    assert.ok(back.restored.includes(pia));
});

test('the spots a walker looks at move with the walk and come back with it; what is looked at by its id stays', () => {
    const scene = peopledRoom();
    const bea = scene.characters[2];
    const {max} = boundsOf(scene);
    bea.routine.stops = [{do: 'reach', look: [max[0], 1.8, max[2]]}, {look: 'pia'}];
    const before = withoutRoom(scene);
    const go = trying(scene);
    go('kitchen');
    const small = boundsOf(scene);
    const look = bea.routine.stops[0].look;
    assert.ok(look[0] <= small.max[0] && look[2] <= small.max[2], `${look}`);
    assert.equal(look[1], 1.8, 'the height stays');
    assert.deepEqual(bea.routine.stops[1], {look: 'pia'});
    go('gallery');
    assert.deepEqual(scene.characters, before.characters);
});

test('a person the teacher put somewhere else in the new surroundings stays there', () => {
    const scene = peopledRoom();
    const go = trying(scene);
    go('kitchen');
    scene.characters[0].place = {position: [0.4, 0, 0.4], yaw: 5};
    scene.characters[2].routine = {kind: 'stand'};
    go('gallery');
    assert.deepEqual(scene.characters[0].place, {position: [0.4, 0, 0.4], yaw: 5});
    assert.deepEqual(scene.characters[2].routine, {kind: 'stand'});
});

test('new surroundings without a start of their own keep the start point inside', () => {
    const scene = galleryRoom();
    const old = boundsOf(scene);
    scene.environment = {type: 'model', bounds: {min: [-9, 0, -9], max: [9, 0, 9]}};
    const result = fitToEnvironment(scene, old, null);
    assert.equal(result.start, false);
    assert.equal(isInside('spawn', scene.spawn[0], boundsOf(scene)), true);
});

test('graphReferences finds the tasks and rules that use things and rooms', () => {
    const doc = {
        scenes: [galleryRoom()],
        graph: {
            hidden: ['t-1', 'm-a1'],
            objectives: [
                {id: 'v-a1', type: 'visit_zone', title: 'Visit A1', zone: 'z-a1', scene: 'room-1'},
                {id: 'i-1', type: 'interact', title: '', target: 'm-a1'},
                {id: 'c-1', type: 'collect', title: 'Collect', targets: ['t-9', 'h-a1']},
                {id: 'q-1', type: 'answer_question', title: 'Q', slot: 1},
            ],
            rules: [
                {on: {on: 'event', type: 'zone', id: 'z-a1'}, actions: []},
                {on: {on: 'start'}, actions: [{do: 'teleport', target: 's-2'}]},
                {on: {on: 'event', type: 'scene', id: 'room-1'}, actions: [{do: 'finish'}]},
            ],
        },
    };
    assert.deepEqual(graphReferences(doc, new Set(['z-a1'])),
        [{type: 'objective', index: 0, title: 'Visit A1'}, {type: 'rule', index: 0, title: ''}]);
    assert.deepEqual(graphReferences(doc, new Set(['m-a1'])).map((r) => `${r.type}${r.index}`), ['objective1']);
    assert.deepEqual(graphReferences(doc, new Set(['s-2'])).map((r) => `${r.type}${r.index}`), ['rule1']);
    assert.deepEqual(graphReferences(doc, new Set(['t-1'])), []);
    const all = graphReferences(doc, idsOfScene(doc.scenes[0]), new Set(['room-1']));
    assert.deepEqual(all.map((r) => `${r.type}${r.index}`), ['objective0', 'objective1', 'objective2', 'rule0', 'rule1', 'rule2']);
    forgetIds(doc, new Set(['t-1']));
    assert.deepEqual(doc.graph.hidden, ['m-a1']);
});

test('people are among what the tasks and rules use, and what goes with a room', () => {
    const scene = {id: 'r', characters: [{id: 'kai'}, {id: 'mika'}]};
    const graph = {hidden: ['mika'], objectives: [], rules: [{on: {on: 'start'}, actions: [{do: 'teleport', character: 'kai', target: 'z'}]},
        {on: {on: 'start'}, actions: [{do: 'show', target: 'mika'}]}]};
    const doc = {scenes: [scene], graph: graph};
    assert.deepEqual(graphReferences(doc, new Set(['kai'])).map((r) => r.index), [0]);
    assert.deepEqual(graphReferences(doc, idsOfScene(scene)).map((r) => r.index), [0, 1]);
    forgetIds(doc, new Set(['mika']));
    assert.deepEqual(graph.hidden, []);
});

test('portals into a room, and portals of a deleted start point', () => {
    const one = galleryRoom();
    const two = {id: 'room-2', spawn: [{id: 's-x', position: [0, 0, 0]}], interactables: [
        {id: 'pt-1', kind: 'portal', target: {scene: 'room-1', spawn: 's-2'}},
        {id: 'pt-2', kind: 'portal', target: {scene: 'room-1', spawn: 's-start'}},
    ]};
    const doc = {scenes: [one, two], graph: {}};
    assert.deepEqual(portalsInto(doc, 'room-1').map((p) => p.item.id), ['pt-1', 'pt-2']);
    assert.deepEqual(portalsInto(doc, 'room-2'), []);
    one.spawn = one.spawn.filter((s) => s.id !== 's-2');
    assert.equal(retargetPortals(doc, 'room-1', 's-2'), 1);
    assert.equal(two.interactables[0].target.spawn, 's-start');
    assert.equal(two.interactables[1].target.spawn, 's-start');
});

test('bug: a save leaves the Undo steps and the list of uploads alone (the server deletes no file at a save)', () => {
    const app = readFileSync(new URL('../../amd/src/editor_app-lazy.js', import.meta.url), 'utf8');
    const saved = app.slice(app.indexOf('model.markSaved('), app.indexOf('const showDone'));
    assert.ok(saved.length > 100, 'what happens after a save');
    assert.doesNotMatch(saved, /pruneHistory|context\.assets = /);
});

test('isNetworkError tells a lost connection from a server error', () => {
    assert.equal(isNetworkError(new TypeError('Failed to fetch')), true);
    assert.equal(isNetworkError(''), true);
    assert.equal(isNetworkError({}), true);
    assert.equal(isNetworkError({message: 'The room cannot be saved', errorcode: 'invaliddocument'}), false);
    assert.equal(isNetworkError(new Error('Something else')), false);
});

test('a save is called too large exactly when it was over the site\'s largest request, never with no limit', () => {
    const MB = 1024 * 1024;
    // PHP's post_max_size gives an ordinary error ("Invalid json in request"): the size decides, not the error's shape.
    assert.equal(tooLarge(9 * MB, 8 * MB), true);
    assert.equal(tooLarge(8 * MB + 1, 8 * MB), true);
    assert.equal(tooLarge(8 * MB, 8 * MB), false);
    assert.equal(tooLarge(2 * MB, 8 * MB), false, 'a failed save under the limit is not a size problem');
    // post_max_size = 0 is no limit: never "up to 0 kB".
    assert.equal(tooLarge(50 * MB, 0), false);
    assert.equal(tooLarge(50 * MB, undefined), false);
});
