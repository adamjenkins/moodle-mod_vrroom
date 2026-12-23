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
 * Tests of people a rule shows, hides and moves (vrroomruntime_builtin/characters setState(), personfade, late): somebody
 * hidden is not drawn, clicked, spoken to or in the way, and what they do with this visitor ends.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/peoplebyrule.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters, showTag, tailSide} = await import('../../runtime/builtin/amd/src/characters.js');
const {createListFree} = await import('../../runtime/builtin/amd/src/listfree.js');
const {glitchWords} = await import('../../runtime/builtin/amd/src/glitch.js');

const noop = () => undefined;
globalThis.vrroomTestStrings = {...globalThis.vrroomTestStrings, persongone: '{$a} has gone.'};
const listpeople = await import('../../runtime/builtin/amd/src/listpeople.js');
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const TALK = {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}};
const person = (id, at, more = {}) => ({id: id, name: id[0].toUpperCase() + id.slice(1), place: {position: at}, dialogue: TALK,
    ...more});

/**
 * A room with some people, the visitor at [0, 0, 0] looking along -z.
 *
 * @param {Object[]} characters
 * @param {Object} [more] More of the characters' env.
 * @returns {Promise<Object>} {c, records, talking (by id), feet, bubble, frames(ms), line(), who(), look(at)}
 */
const roomOf = async(characters, more = {}) => {
    document.activeElement = null;
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    const stage = new El('div');
    const room = {records: [], said: [], talking: {}, looks: {}, groups: {}, feet: [0, 0, 0], now: 1000};
    room.look = (at) => {
        camera.position.set(room.feet[0], 1.6, room.feet[2]);
        camera.lookAt(at[0], 1.4, at[2]);
        camera.updateMatrixWorld();
    };
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage,
        position: () => room.feet, announce: (text) => room.said.push(text), record: (id) => room.records.push(id),
        isXr: () => false, onPosts: noop, loadModel: () => Promise.resolve({createAvatar: (three, look, {seed}) =>
            ({group: (room.groups[seed] = new THREE.Group()), setPose: noop, update: noop, lookAt: (at) => (room.looks[seed] = at), dispose: noop,
                setTalking: (on) => (room.talking[seed] = on)})}), ...(typeof more === 'function' ? more(room) : more)});
    room.c = c;
    room.look([0, 0, -5]);
    room.root = new THREE.Group();
    room.doc = {characters: characters, spawn: [{id: 's-1', position: [0, 0, 5], yaw: 0}, {id: 's-2', position: [3, 0, -4], yaw: 90}],
        zones: [{id: 'z-door', center: [-3, 1, -4], size: [2, 2, 2]}]};
    c.setRoom(room.root, room.doc);
    await settled();
    room.bubble = stage.querySelector('.vrroom-npc-bubble');
    const part = (name) => room.bubble.querySelector('.' + name);
    room.who = () => (room.bubble.classList.contains('d-none') ? '' : part('vrroom-npc-name').textContent);
    room.line = () => (room.who() ? part('vrroom-npc-text').textContent : '');
    room.replies = () => part('vrroom-npc-replies').querySelectorAll('button');
    room.aside = () => {
        const one = stage.querySelector('.vrroom-npc-aside');
        return one && !one.classList.contains('d-none') ? one.textContent : '';
    };
    room.spoken = () => stage.kids.filter((k) => k.className === 'visually-hidden').map((k) => k.textContent).join('');
    room.facing = (id) => c.state().find((q) => q.id === id).facing;
    room.frames = (ms) => {
        for (const end = room.now + ms; room.now < end;) {
            room.now += 50;
            c.update(0.05, room.now);
        }
    };
    return room;
};
const MIDDLE = {x: 0, y: 0};

const at = (room, id) => room.c.state().find((q) => q.id === id).at;
const hide = (...ids) => new Set(ids);

test('somebody hidden cannot be clicked, spoken to by Enter or heard, and is in nobody\'s way; shown again, all is as before', async() => {
    let posts = 0;
    const room = await roomOf([person('kai', [0, 0, -2]), person('mika', [0, 0, -3.4])], {onPosts: () => posts++});
    posts = 0;
    room.c.setState(hide('kai', 'some-thing'), {});
    assert.equal(room.groups.kai.visible, false);
    assert.equal(posts, 1, 'the ways through the room are looked at anew');
    assert.equal(room.c.posts().length, 1);
    assert.equal(room.c.warn('kai', 'Hello!', ''), false);
    assert.equal(room.c.isHidden('kai'), true);
    room.c.click(MIDDLE);
    assert.equal(room.who(), 'Mika', 'the click goes through to who stands behind');
    room.c.close();
    room.c.setState(hide(), {});
    assert.equal(room.groups.kai.visible, true);
    room.c.activate();
    assert.equal(room.who(), 'Kai');
});

test('an open talk with somebody who is hidden ends; one with somebody else goes on', async() => {
    const room = await roomOf([person('kai', [0, 0, -2]), person('mika', [1, 0, -2])]);
    room.c.click(MIDDLE);
    room.c.setState(hide('mika'), {});
    assert.equal(room.who(), 'Kai');
    room.c.setState(hide('mika', 'kai'), {});
    assert.equal(room.who(), '');
});

test('hidden at the start: not drawn from the first frame, in the next room too', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.c.setState(hide('kai'), {kai: 's-2'});
    room.c.setRoom(room.root, room.doc);
    await settled();
    assert.equal(room.groups.kai.visible, false);
    assert.deepEqual(at(room, 'kai'), [3, 0, -4]);
});

test('a move: to a start point, facing as a visitor who starts there, to a zone\'s middle on the floor, and home again', async() => {
    const room = await roomOf([person('kai', [0, 0, -2], {place: {position: [0, 0, -2], yaw: 30}})]);
    const facing = () => ((room.facing('kai') % 360) + 360) % 360;
    room.c.setState(hide(), {kai: 's-2'});
    assert.deepEqual([at(room, 'kai'), facing()], [[3, 0, -4], 270]);
    assert.deepEqual(room.c.posts().map((q) => [q.x, q.z]), [[3, -4]]);
    room.c.setState(hide(), {kai: 'z-door'});
    assert.deepEqual([at(room, 'kai'), facing()], [[-3, 0, -4], 270]);
    room.c.setState(hide(), {kai: 'nowhere'});
    assert.deepEqual(at(room, 'kai'), [-3, 0, -4], 'a place that is not there moves nobody');
    room.c.setState(hide(), {});
    assert.deepEqual([at(room, 'kai'), facing()], [[0, 0, -2], 30]);
});

test('somebody on a round goes on with it from the new place; in a live room they are moved once the visitor has left it', async() => {
    const round = {routine: {kind: 'patrol', points: [[0, 0, -2], [0, 0, -12]], pause: 0}};
    let live = true;
    const room = await roomOf([person('kai', [0, 0, -2], round), person('mika', [1, 0, -2])], {live: () => live,
        findPath: (from, to) => ({points: [from, to]})});
    room.c.setState(hide(), {kai: 's-1', mika: 's-2'});
    assert.deepEqual(at(room, 'mika'), [3, 0, -4], 'one who only stands is moved, for this visitor');
    room.frames(100);
    assert.ok(at(room, 'kai')[2] <= -2, 'one browser walks him for all');
    live = false;
    room.frames(50);
    assert.ok(at(room, 'kai')[2] > 4);
    const from = at(room, 'kai')[2];
    room.frames(9000);
    assert.ok(at(room, 'kai')[2] < from - 2, 'on his round');
});

test('a slow coming and going: thinner and thinner, his own materials untouched, gone at the end', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    const own = new THREE.MeshStandardMaterial({opacity: 1});
    const body = new THREE.Mesh(new THREE.BoxGeometry(), own);
    room.groups.kai.add(body);
    room.c.setState(hide('kai'), {}, {kai: 2});
    assert.equal(room.groups.kai.visible, true, 'seen while he goes');
    room.c.click(MIDDLE);
    assert.equal(room.who(), '', 'but no longer there to talk to');
    room.frames(1000);
    assert.ok(body.material !== own && Math.abs(body.material.opacity - 0.5) < 0.06, String(body.material.opacity));
    room.frames(1100);
    assert.equal(room.groups.kai.visible, false);
    assert.equal(body.material, own);
    assert.equal(own.opacity, 1);
    room.c.setState(hide(), {}, {kai: 2});
    room.frames(500);
    assert.ok(body.material.opacity < 0.4);
    room.c.setState(hide('kai'), {});
    assert.deepEqual([body.material, room.groups.kai.visible], [own, false], 'a new word ends it at once');
});

test('the session: who is hidden and where people stand, a move that waits is not seen yet', async() => {
    const {createLate} = await import('../../runtime/builtin/amd/src/late.js');
    const timers = [];
    const due = [];
    const late = createLate((effects) => due.push(...effects), {set: (fn) => timers.push(fn), clear: noop});
    const move = {'do': 'teleport', character: 'kai', target: 's-2', delay: 3};
    const mine = {'do': 'teleport', target: 's-1', delay: 3};
    assert.deepEqual(late.keep([move, mine], {hidden: new Set(), items: [], people: {kai: 's-1'}}), []);
    assert.deepEqual(late.places({kai: 's-2', mika: 'z'}), {kai: 's-1', mika: 'z'});
    assert.equal(late.move(), 's-1', 'the student\'s own move only');
    timers[0]();
    assert.deepEqual([due, late.places({kai: 's-2'})], [[move, mine], {kai: 's-2'}], 'what waits the same seconds comes at once');
});

// What a read-only review of this feature found (2026-12-23).

test('their own place is their post, not where a cut scene had them when the move came', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.c.script('kai', [2, 0, -6], 0);
    room.c.setState(hide(), {kai: 's-2'});
    room.c.release('kai');
    assert.deepEqual(at(room, 'kai'), [3, 0, -4]);
    room.c.setState(hide(), {});
    assert.deepEqual(at(room, 'kai'), [0, 0, -2]);
});

test('sent again to the place they have walked away from since: they go there again', async() => {
    const room = await roomOf([person('kai', [0, 0, -2], {routine: {kind: 'patrol', points: [[0, 0, -2], [0, 0, -12]], pause: 0}})],
        {findPath: (from, to) => ({points: [from, to]})});
    room.c.setState(hide(), {kai: 's-1'});
    room.frames(9000);
    assert.ok(at(room, 'kai')[2] < 3);
    room.c.setState(hide(), {kai: 's-1'});
    assert.ok(at(room, 'kai')[2] < 3, 'any other change of the state moves nobody');
    room.c.setState(hide(), {kai: 's-1'}, {}, new Set(['kai']));
    assert.deepEqual(at(room, 'kai'), [0, 0, 5]);
});

test('a move put off in a live room is told to the walker when it is made', async() => {
    let posts = 0;
    let live = true;
    const room = await roomOf([person('kai', [0, 0, -2], {leads: true})], {live: () => live, onPosts: () => posts++});
    room.c.setState(hide(), {kai: 's-2'});
    posts = 0;
    live = false;
    room.frames(50);
    assert.deepEqual([at(room, 'kai'), posts], [[3, 0, -4], 1]);
});

test('somebody hidden is in this visitor\'s way nowhere, in a live room this browser drives either', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])], {live: () => true, drives: () => true});
    room.c.setState(hide('kai'), {});
    assert.deepEqual(room.c.posts(), []);
});

test('a visitor has taken their seat meanwhile: they come back beside it', async() => {
    let held = false;
    const room = await roomOf([person('kai', [0, 0, 0], {place: {spot: 'seat:desk'}})], {seatHeld: () => held});
    room.doc.environment = {seats: [{name: 'desk', position: [0, 0.5, -3], yaw: 0, approach: [1, 0, -3]}]};
    room.c.setRoom(room.root, room.doc);
    await settled();
    assert.deepEqual(at(room, 'kai'), [0, 0.5, -3]);
    room.c.setState(hide('kai'), {});
    held = true;
    room.c.setState(hide(), {});
    assert.deepEqual(at(room, 'kai'), [1, 0, -3]);
    // The same on the way back from where a rule had sent them.
    held = false;
    room.c.setRoom(room.root, room.doc);
    await settled();
    room.c.setState(hide(), {kai: 's-2'});
    held = true;
    room.c.setState(hide(), {});
    assert.deepEqual(at(room, 'kai'), [1, 0, -3]);
});

test('a face that blinks as it pales gets no opaque material back, and what is cut out keeps its edge', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    const face = new THREE.MeshBasicMaterial({alphaTest: 0.5});
    const lit = new THREE.MeshBasicMaterial({alphaTest: 0.5});
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(), face);
    room.groups.kai.add(screen);
    room.c.setState(hide('kai'), {}, {kai: 4});
    room.frames(2000);
    assert.ok(screen.material.alphaTest < screen.material.opacity);
    screen.material = lit;
    room.frames(1000);
    assert.ok(screen.material !== lit && screen.material.opacity < 0.3);
    room.frames(1100);
    assert.equal(screen.material, lit);
    assert.deepEqual([face.opacity, lit.opacity, lit.alphaTest], [1, 1, 0.5]);
});

test('a talk that ends as they go is told to a screen reader', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.c.click(MIDDLE);
    room.c.setState(hide('kai'), {});
    assert.equal(room.said[room.said.length - 1], 'Kai has gone.');
});

test('the list view: who is hidden is out of the list, their talk over; directions go by where people stand now', () => {
    const {showPeople, whereaboutsOf} = listpeople;
    const calls = [];
    const row = (id, name) => {
        const box = {emptied: 0, replaceChildren: () => box.emptied++};
        return {dataset: {person: id}, hidden: false, contains: (el) => el === id, parentElement: {setAttribute: noop,
            focus: () => calls.push('focus')}, box: box, querySelector: (what) => (what === 'strong' ? {textContent: name} : box)};
    };
    const rows = [row('kai', 'Kai'), row('mika', 'Mika')];
    const list = {querySelectorAll: () => rows};
    const on = {end: (id) => calls.push('end ' + id), say: (name, gone) => calls.push(name + ' ' + gone)};
    document.activeElement = 'kai';
    showPeople(list, hide('kai'), on);
    showPeople(list, hide('kai'), on);
    assert.deepEqual([rows[0].hidden, rows[1].hidden, rows[0].box.emptied], [true, false, 1]);
    showPeople(list, hide(), on);
    assert.deepEqual(calls, ['focus', 'end kai', 'Kai true', 'Kai false']);
    document.activeElement = null;
    const scene = {characters: [person('kai', [0, 0, -2]), person('mika', [1, 0, -2]), person('ada', [2, 0, 0])],
        zones: [{id: 'z', center: [9, 1, 9], size: [2, 2, 2]}]};
    assert.deepEqual(whereaboutsOf(scene, {hidden: hide('ada'), people: {kai: 'z'}}).map((q) => [q.id, q.at]),
        [['kai', [9, 0, 9]], ['mika', [1, 0, -2]]]);
});

test('whoever a rule lets go slowly is made ready for it as the room loads, not in the frame in which it starts', async() => {
    const built = [];
    const own = new THREE.MeshStandardMaterial();
    own.onBeforeCompile = () => 'evening';
    const bodies = {};
    const load = () => Promise.resolve({createAvatar: (three, look, {seed}) => {
        const group = new THREE.Group();
        group.add(bodies[seed] = new THREE.Mesh(new THREE.BoxGeometry(), own));
        return {group: group, setPose: noop, update: noop, lookAt: noop, dispose: noop, setTalking: noop};
    }});
    const room = await roomOf([person('kai', [0, 0, -2]), person('mika', [1, 0, -2])], {loadModel: load, fades: (id) => id === 'kai',
        compile: (group) => group.traverse((node) => node.material && built.push(node.material))});
    assert.equal(built.length, 1, 'only his');
    assert.ok(built[0] !== own && built[0].alphaHash && built[0].onBeforeCompile === own.onBeforeCompile);
    assert.equal(bodies.kai.material, own, 'he looks as before');
    let gone = 0;
    built[0].addEventListener('dispose', () => gone++);
    room.c.setState(hide('kai'), {}, {kai: 1});
    room.frames(2000);
    assert.equal(gone, 0, 'kept while he is in the room');
    room.c.setRoom(room.root, room.doc);
    assert.equal(gone, 1);
});
