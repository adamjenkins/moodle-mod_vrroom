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
 * Tests of talking with the people of a room when several stand near (vrroomruntime_builtin/characters): whom a click and
 * Enter reach, from how far, what a change from one to another ends, and a line nobody asked for.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/charactertalks.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');

const noop = () => undefined;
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
    const room = {records: [], said: [], talking: {}, feet: [0, 0, 0], now: 1000};
    room.look = (at) => {
        camera.position.set(room.feet[0], 1.6, room.feet[2]);
        camera.lookAt(at[0], 1.4, at[2]);
        camera.updateMatrixWorld();
    };
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage,
        position: () => room.feet, announce: (text) => room.said.push(text), record: (id) => room.records.push(id),
        isXr: () => false, onPosts: noop, loadModel: () => Promise.resolve({createAvatar: (three, look, {seed}) =>
            ({group: new THREE.Group(), setPose: noop, update: noop, lookAt: noop, dispose: noop,
                setTalking: (on) => (room.talking[seed] = on)})}), ...(typeof more === 'function' ? more(room) : more)});
    room.c = c;
    room.look([0, 0, -5]);
    c.setRoom(new THREE.Group(), {characters: characters});
    await settled();
    room.bubble = stage.querySelector('.vrroom-npc-bubble');
    const part = (name) => room.bubble.querySelector('.' + name);
    room.who = () => (room.bubble.classList.contains('d-none') ? '' : part('vrroom-npc-name').textContent);
    room.line = () => (room.who() ? part('vrroom-npc-text').textContent : '');
    room.replies = () => part('vrroom-npc-replies').querySelectorAll('button');
    room.frames = (ms) => {
        for (const end = room.now + ms; room.now < end;) {
            room.now += 50;
            c.update(0.05, room.now);
        }
    };
    return room;
};
const MIDDLE = {x: 0, y: 0};

test('a line somebody near says because a talk ended is seen: the talk\'s bubble closes before it, not after', async() => {
    const room = await roomOf([person('tesla', [0, 0, -2]), person('mika', [1, 0, -2])], (r) => ({record: (id) => {
        r.records.push(id);
        if (id === 'tesla-Bye') {
            r.c.warn('mika', 'Quick, this way!', '');
        }
    }}));
    room.c.click(MIDDLE);
    assert.equal(room.who(), 'Tesla');
    room.replies()[0].click();
    room.frames(100);
    assert.deepEqual(room.records, ['tesla', 'tesla-Bye']);
    assert.equal(room.line(), 'Quick, this way!');
    assert.equal(room.who(), 'Mika');
});

test('a tap on someone who has just said a line nobody asked for opens their talk', async() => {
    const room = await roomOf([person('mika', [0, 0, -2])]);
    room.c.warn('mika', 'Hello!', '');
    assert.equal(room.line(), 'Hello!');
    room.c.click(MIDDLE);
    assert.equal(room.line(), 'Yes?');
    assert.deepEqual(room.records, ['mika']);
});

test('going from an AI person to somebody else ends the first talk as the cross does', async() => {
    const closed = [];
    const brain = {loadBrain: () => Promise.resolve({createSource: () => ({close: () => closed.push('edison'),
        start: () => Promise.resolve({text: 'Good evening.', done: false}), say: noop})})};
    const room = await roomOf([person('edison', [0, 0, -2], {brain: {name: 'ai', module: 'ai/source', config: {}}}),
        person('mika', [1.5, 0, -2])], brain);
    room.c.click(MIDDLE);
    await settled();
    assert.equal(room.line(), 'Good evening.');
    assert.equal(room.talking.edison, true);
    room.look([1.5, 0, -2]);
    room.c.click(MIDDLE);
    assert.equal(room.who(), 'Mika');
    assert.deepEqual(closed, ['edison'], 'the voice and the recording stop');
    assert.equal(room.talking.edison, false);
});

test('a click from across the room is not a talk: the visitor walks up first', async() => {
    const walk = {goal: null, on: false};
    const room = await roomOf([person('mika', [0, 0, -9])], {findPath: (from, to) => ({points: [from, to]}),
        walkTo: (goal) => (walk.on = !!(walk.goal = goal)), walking: () => walk.on});
    assert.equal(room.c.click(MIDDLE), true);
    room.frames(100);
    assert.deepEqual(room.records, [], 'not talked to yet');
    assert.equal(room.who(), '');
    const gap = walk.goal[2] + 9;
    assert.ok(gap > 0.5 && gap < 2.2, 'the walk ends in front of them, ' + gap + ' m off');
    room.feet = walk.goal;
    walk.on = false;
    room.frames(50);
    assert.equal(room.who(), 'Mika');
    assert.deepEqual(room.records, ['mika']);
});

test('a walk up that is given up for something else opens nothing; where no walk goes, the page says so', async() => {
    const walk = {on: false, far: []};
    const env = {findPath: (from, to) => ({points: [from, to]}), walkTo: () => (walk.on = !walk.none), walking: () => walk.on,
        tooFar: (name) => walk.far.push(name)};
    const room = await roomOf([person('mika', [0, 0, -9])], env);
    room.c.click(MIDDLE);
    room.c.walked();
    room.feet = [0, 0, -7];
    walk.on = false;
    room.frames(100);
    assert.deepEqual(room.records, []);
    walk.none = true;
    room.feet = [0, 0, 0];
    room.c.click(MIDDLE);
    room.frames(100);
    assert.deepEqual([walk.far, room.records], [['Mika'], []]);
});

test('Enter takes the one looked at, not the one who stands nearer', async() => {
    const room = await roomOf([person('mika', [1, 0, -0.6]), person('tesla', [0, 0, -2])]);
    room.c.activate();
    assert.equal(room.who(), 'Tesla');
});

test('Enter looking at nobody takes one in view before one behind', async() => {
    const room = await roomOf([person('mika', [0, 0, 1]), person('tesla', [0.8, 0, -1.8])]);
    room.c.activate();
    assert.equal(room.who(), 'Tesla');
    const alone = await roomOf([person('mika', [0, 0, 1])]);
    alone.c.activate();
    assert.equal(alone.who(), 'Mika', 'with nobody else near, the one behind');
});
