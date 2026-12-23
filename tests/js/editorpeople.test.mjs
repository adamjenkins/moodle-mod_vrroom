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
 * People in the room editor's 3D view (editor_people-lazy.js): each person where the room puts them (placeOf, a seat
 * by name, one person a seat), and patrol points as dots and a loop; the people list's changes to a walker's round and to
 * whether somebody talks (editor_characters-lazy.js).
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editorpeople.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {peopleOf, createPeopleLayer, personOfHit} from 'mod_vrroom/editor_people-lazy';
import {MAX_PASSING, ROUND_GESTURES, lookablesOf, placePatrolPoint, removePatrolPoint, setStop,
    setTalks} from 'mod_vrroom/editor_characters-lazy';
import {ROUND_ACTS} from 'vrroomruntime_builtin/roundmoves';
import {STRINGS} from './support/lang-en.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const airport = JSON.parse(readFileSync(new URL('../fixtures/story/airport-cm1146.json', import.meta.url))).scenes[0];

test('the airport: 16 people, the seated ones on their seats, the cleaner with a patrol', () => {
    const seats = [{spot: 'seat:agent_chair_1_1', position: [-11.2, 0.47, 6], yaw: 0},
        {spot: 'seat:seat_rows_31', position: [-7.36, 0.45, -4.35], yaw: 0}];
    const people = peopleOf(airport, seats);
    assert.equal(people.length, 16);
    const agent = people.find((p) => p.id === 'c-airport-checkin-agent');
    assert.equal(agent.seated, true);
    assert.deepEqual(agent.at, [-11.2, 0.47, 6]);
    const officer = people.find((p) => p.id === 'c-airport-security-officer');
    assert.equal(officer.seated, false);
    assert.deepEqual(officer.at, [2.6, 0, 4.7]);
    assert.equal(officer.yaw, 90);
    const cleaner = people.find((p) => p.id === 'c-airport-cleaner');
    assert.equal(cleaner.patrol.length, 3);
    // A seat the room no longer lists: the person stands at their stored place.
    const lost = people.find((p) => p.id === 'c-airport-traveller-2');
    assert.equal(lost.seated, false);
});

test('one person a seat: the second on the same seat stands beside it', () => {
    const scene = {characters: [{id: 'a', place: {spot: 'seat:s1'}}, {id: 'b', place: {spot: 'seat:s1'}}]};
    const people = peopleOf(scene, [{spot: 'seat:s1', position: [1, 0.45, 2], yaw: 0}]);
    assert.equal(people[0].seated, true);
    assert.equal(people[1].seated, false);
});

test('the layer: an avatar each, posed; patrol dots and a loop; a change rebuilds only that person', async() => {
    const made = [];
    const model = {createAvatar: (three, look, opts) => {
        const a = {group: new THREE.Group(), seed: opts.seed, posed: null, sat: null, disposed: false, updated: 0,
            setPose(pose) {
                this.posed = pose;
            }, sit(place) {
                this.sat = place;
            }, setGround() {
                return null;
            }, update() {
                this.updated++;
            }, dispose() {
                this.disposed = true;
            }};
        made.push(a);
        return a;
    }};
    const layer = createPeopleLayer(THREE, {loadModel: () => Promise.resolve(model)});
    const scene = {characters: [{id: 'p1', name: 'Guard', place: {position: [1, 0, 2], yaw: 90}},
        {id: 'p2', name: 'Cleaner', place: {position: [0, 0, 0], yaw: 0},
            routine: {kind: 'patrol', points: [[0, 0, 0], [3, 0, 0], [3, 0, 3]]}}]};
    await layer.sync(scene, []);
    assert.equal(made.length, 2);
    assert.ok(made[0].posed, 'a standing person is posed');
    assert.equal(made[0].group.userData.vrroomCharacter, 'p1');
    const dots = [];
    layer.group.traverse((o) => {
        if (o.userData.vrroomPatrolPoint) {
            dots.push(o);
        }
    });
    assert.equal(dots.length, 3);
    assert.ok(layer.group.getObjectByName('vrroom-editor-patrol-p2'), 'the patrol loop');
    layer.update(1000);
    assert.equal(made[0].updated, 1);
    // Moving p1 rebuilds p1 only.
    scene.characters[0].place.position = [5, 0, 2];
    await layer.sync(scene, []);
    assert.equal(made.length, 3);
    assert.equal(made[0].disposed, true);
    assert.equal(made[1].disposed, false);
    // Removing p2 takes its avatar and its patrol away.
    scene.characters.pop();
    await layer.sync(scene, []);
    assert.equal(made[1].disposed, true);
    assert.equal(layer.group.getObjectByName('vrroom-editor-patrol-p2'), undefined);
    layer.dispose();
    assert.equal(made[2].disposed, true);
});

test('the layer lists the people it drew, for browser tests', async() => {
    const model = {createAvatar: () => ({group: new THREE.Group(), setPose: () => null, sit: () => null,
        update: () => null, dispose: () => null})};
    const layer = createPeopleLayer(THREE, {loadModel: () => Promise.resolve(model)});
    await layer.sync({characters: [{id: 'a', place: {spot: 'seat:s1'}}]}, [{spot: 'seat:s1', position: [1, 0.45, 2], yaw: 0}]);
    assert.deepEqual(layer.list().map((p) => [p.id, p.seated]), [['a', true]]);
});

test('bug: a seated person is posed too, the head at seated eye height (as characters.js pose()), not left unposed', async() => {
    const {eyeOf} = await import('vrroomruntime_builtin/characters');
    const made = [];
    const model = {createAvatar: () => {
        const a = {group: new THREE.Group(), posed: null, sat: null, setPose(pose) {
            this.posed = pose;
        }, sit(place) {
            this.sat = place;
        }, update: () => null, dispose: () => null};
        made.push(a);
        return a;
    }};
    const layer = createPeopleLayer(THREE, {loadModel: () => Promise.resolve(model)});
    await layer.sync({characters: [{id: 'a', place: {spot: 'seat:s1'}}]}, [{spot: 'seat:s1', position: [1, 0.45, 2], yaw: 0}]);
    assert.ok(made[0].sat, 'sat down');
    assert.ok(made[0].posed, 'posed');
    assert.equal(made[0].posed.h[1], eyeOf([1, 0.45, 2], true));
});

test('a click on a drawn person or a patrol dot names the person (and the dot its point); the room is no one', () => {
    const body = new THREE.Group();
    body.userData.vrroomCharacter = 'c-cleaner';
    const arm = new THREE.Mesh();
    const hand = new THREE.Mesh();
    body.add(arm);
    arm.add(hand);
    assert.deepEqual(personOfHit(hand), {id: 'c-cleaner', point: -1});
    const dot = new THREE.Mesh();
    dot.userData.vrroomPatrolPoint = 'c-cleaner';
    dot.userData.vrroomPatrolIndex = 2;
    assert.deepEqual(personOfHit(dot), {id: 'c-cleaner', point: 2});
    assert.equal(personOfHit(new THREE.Mesh()), null);
});

test('a patrol point from a point clicked in the room: moved, or added at the end; at most 6', () => {
    const c = {id: 'c1', routine: {kind: 'patrol', points: [[0, 0, 0], [1, 0, 1]], pause: 6}};
    assert.equal(placePatrolPoint(c, 1, [2.345, 0.004, -3.211]), true);
    assert.deepEqual(c.routine.points[1], [2.35, 0, -3.21]);
    assert.equal(placePatrolPoint(c, 2, [4, 0, 4]), true);
    assert.equal(c.routine.points.length, 3);
    assert.equal(placePatrolPoint(c, 7, [4, 0, 4]), false);
    assert.equal(placePatrolPoint(c, 0, null), false);
    assert.equal(placePatrolPoint(c, 0, [NaN, 0, 0]), false);
    c.routine.points = [[0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0], [4, 0, 0], [5, 0, 0]];
    assert.equal(placePatrolPoint(c, 6, [6, 0, 0]), false);
    assert.equal(placePatrolPoint({id: 'c2'}, 0, [1, 0, 1]), false);
});

const walker = (stops) => ({id: 'c1', routine: Object.assign({kind: 'patrol', points: [[0, 0, 0], [1, 0, 1], [2, 0, 2]], pause: 6},
    stops ? {stops} : {})});

test('what a walker does at a point is set and taken away; nothing is stored for a point where nothing is said', () => {
    const c = walker();
    assert.equal(setStop(c, 1, 'do', 'reach'), true);
    assert.deepEqual(c.routine.stops, [null, {do: 'reach'}]);
    assert.equal(setStop(c, 1, 'look', 'lamp-1'), true);
    assert.equal(setStop(c, 2, 'look', [1.234, 0.5, -0.001]), true);
    assert.equal(setStop(c, 0, 'pause', '2,5'), true);
    assert.deepEqual(c.routine.stops, [{pause: 2.5}, {do: 'reach', look: 'lamp-1'}, {look: [1.23, 0.5, 0]}]);
    setStop(c, 0, 'pause', '500');
    assert.equal(c.routine.stops[0].pause, 120);
    setStop(c, 0, 'pause', '0');
    assert.equal(c.routine.stops[0].pause, 0, 'no pause is one of its own');
    assert.equal(setStop(c, 0, 'pause', 'long'), false);
    assert.equal(setStop(c, 3, 'do', 'reach'), false, 'no such point');
    assert.equal(setStop(c, 0, 'say', 'Hi'), false);
    assert.equal(setStop(c, 0, 'look', [NaN, 0, 0]), false);
    assert.equal(setStop({id: 'c2'}, 0, 'do', 'reach'), false);
    setStop(c, 2, 'look', '');
    setStop(c, 1, 'look', '');
    setStop(c, 1, 'do', '');
    assert.deepEqual(c.routine.stops, [{pause: 0}]);
    setStop(c, 0, 'pause', '');
    assert.equal('stops' in c.routine, false);
});

test('a point taken out of the round takes what is done there with it; the other points keep theirs', () => {
    const c = walker([{do: 'wipe'}, {do: 'reach'}, {do: 'bend'}]);
    assert.equal(removePatrolPoint(c, 1), true);
    assert.deepEqual(c.routine.points, [[0, 0, 0], [2, 0, 2]]);
    assert.deepEqual(c.routine.stops, [{do: 'wipe'}, {do: 'bend'}]);
    // Fewer stops than points: the points after the last stop have none.
    const few = walker([null, {do: 'reach'}]);
    removePatrolPoint(few, 0);
    assert.deepEqual(few.routine.stops, [{do: 'reach'}]);
    removePatrolPoint(few, 0);
    assert.equal('stops' in few.routine, false);
    assert.equal(removePatrolPoint(few, 5), false);
    const plain = walker();
    removePatrolPoint(plain, 0);
    assert.equal('stops' in plain.routine, false);
    // A point put somewhere else keeps what is done there.
    const moved = walker([null, {do: 'reach'}]);
    placePatrolPoint(moved, 1, [5, 0, 5]);
    assert.deepEqual(moved.routine.stops, [null, {do: 'reach'}]);
});

test('a walker looks at the things, the other people and the zones of the room, by name', () => {
    const scene = {interactables: [{id: 'lamp', name: 'Lamp'}, {id: 'x1'}], characters: [{id: 'c1', name: 'Theano'},
        {id: 'c2', name: 'Milon'}], zones: [{id: 'z', name: 'Door'}]};
    assert.deepEqual(lookablesOf(scene, 'c1'), [{id: 'lamp', name: 'Lamp'}, {id: 'x1', name: 'x1'}, {id: 'c2', name: 'Milon'},
        {id: 'z', name: 'Door'}]);
    assert.deepEqual(lookablesOf(null, 'c1'), []);
});

test('somebody who no longer talks has no conversation, tour or directions; one who talks again has no line in passing', () => {
    const c = {id: 'c1', name: 'Jogger', directions: true, leads: true, guide: true, nametag: false,
        dialogue: {start: 'a', lines: {a: {text: 'Hello', replies: [{text: 'Bye', end: 'End'}]}}},
        tour: {along: 'own', stops: [{line: 'a'}]}};
    setTalks(c, false);
    assert.deepEqual(c, {id: 'c1', name: 'Jogger', nametag: false});
    c.passing = 'I must go!';
    setTalks(c, true, 'Hello!');
    assert.deepEqual(c, {id: 'c1', name: 'Jogger', nametag: false, dialogue: {start: 'a', lines: {a: {text: 'Hello!'}}}});
    setTalks(c, true, 'Something else');
    assert.equal(c.dialogue.lines.a.text, 'Hello!', 'a conversation that is there stays');
});

test('the editor offers what the server takes, each with its words', () => {
    const php = readFileSync(new URL('../../classes/local/scene/scene_validator.php', import.meta.url), 'utf8');
    const list = /const ROUND_GESTURES = \[([^\]]*)\]/.exec(php)[1];
    assert.deepEqual(Array.from(list.matchAll(/'([a-z]+)'/g), (m) => m[1]), [...ROUND_GESTURES]);
    assert.equal(Number(/const MAX_PASSING = (\d+)/.exec(php)[1]), MAX_PASSING);
    Object.keys(ROUND_ACTS).forEach((id) => assert.ok(STRINGS['editorroundact_' + id], id));
    ROUND_GESTURES.forEach((id) => assert.ok(STRINGS['editorgesture_' + id], id));
});
