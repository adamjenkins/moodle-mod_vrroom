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
 * Tests of people who only live in a room (vrroomruntime_builtin/characters, rounds): somebody with neither a dialogue nor a
 * brain is nobody to talk to in any way, and may say a line in passing, once.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/silent.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';
import {PASSING_MOST, isSilent, passes, passingLine} from '../../runtime/builtin/amd/src/rounds.js';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');

const noop = () => undefined;
const TALK = {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}};
const RECORD = 'Oh, I\'ve got to go, I\'m trying to beat my record!';
const MIDDLE = {x: 0, y: 0};
const jogger = (at, more = {}) => ({id: 'jogger', name: 'Jogger', place: {position: at}, ...more});
const mika = (at) => ({id: 'mika', name: 'Mika', place: {position: at}, dialogue: TALK});

/**
 * A room, the visitor at [0, 0, 0] looking along -z.
 *
 * @param {Object[]} characters
 * @param {Object} [more] More of the characters' env.
 * @returns {Promise<Object>} {c, feet, records, looks, frames(seconds), who() (whose bubble is open), caption(), spoken(),
 *     look(at), enter() (the room anew)}
 */
const roomOf = async(characters, more = {}) => {
    document.activeElement = null;
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    const stage = new El('div');
    const room = {feet: [0, 0, 0], records: [], looks: {}, now: 1000};
    room.look = (at) => {
        camera.position.set(room.feet[0], 1.6, room.feet[2]);
        camera.lookAt(at[0], 1.4, at[2]);
        camera.updateMatrixWorld();
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    };
    room.look([0, 0, -5]);
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => room.feet,
        announce: noop, record: (id) => room.records.push(id), isXr: () => false, onPosts: noop, findPath: () => null,
        loadModel: () => Promise.resolve({createAvatar: (three, look, {seed}) => ({group: new THREE.Group(), setPose: noop,
            update: noop, dispose: noop, setTalking: noop, stopPointing: noop, gesture: noop,
            lookAt: (at) => (room.looks[seed] = at)})}), ...more});
    room.c = c;
    room.enter = async() => {
        c.setRoom(new THREE.Group(), {id: 'park', characters: characters});
        await new Promise((resolve) => setTimeout(resolve, 5));
    };
    await room.enter();
    room.frames = (seconds) => {
        for (let i = 0; i < Math.round(seconds * 20); i++) {
            room.now += 50;
            c.update(0.05, room.now);
        }
    };
    const bubble = stage.querySelector('.vrroom-npc-bubble');
    room.who = () => (bubble.classList.contains('d-none') ? '' : bubble.querySelector('.vrroom-npc-name').textContent);
    const aside = stage.querySelector('.vrroom-npc-aside');
    room.caption = () => (aside.classList.contains('d-none') ? '' : aside.textContent);
    room.spoken = () => stage.querySelectorAll('.visually-hidden').map((one) => one.textContent).join('');
    return room;
};

test('silent: neither a dialogue nor a brain; only they have a line in passing', () => {
    assert.equal(isSilent({}), true);
    assert.equal(isSilent({dialogue: null}), true);
    assert.equal(isSilent({dialogue: TALK}), false);
    assert.equal(isSilent({brain: {module: 'ai/source'}}), false);
    assert.equal(passingLine({passing: ' Hi! '}), 'Hi!');
    assert.equal(passingLine({passing: 'Hi!', dialogue: TALK}), '');
    assert.equal(passingLine({passing: 5}), '');
    assert.equal(passingLine({passing: 'x'.repeat(300)}).length, PASSING_MOST);
});

test('a line in passing: near, on the same floor, seen, nobody talks, not said before', () => {
    const now = {far: 2, up: 0, seen: true, busy: false, said: false};
    assert.equal(passes(now), true);
    [{far: 3.1}, {up: 2.5}, {seen: false}, {busy: true}, {said: true}].forEach((other) =>
        assert.equal(passes({...now, ...other}), false, JSON.stringify(other)));
});

test('nobody to talk to: no click, no key, nothing for a headset\'s ray, no talk from another browser', async() => {
    const room = await roomOf([jogger([0, 0, -2])]);
    assert.equal(room.c.click(MIDDLE), false);
    assert.equal(room.c.activate(), false);
    assert.deepEqual(room.c.rayTargets(), []);
    assert.equal(room.c.talkable('jogger'), false);
    room.frames(1);
    assert.deepEqual([room.who(), room.records, room.caption()], ['', [], '']);
});

test('they are there all the same: in the way, and they look at who comes near', async() => {
    const room = await roomOf([jogger([0, 0, -2])]);
    room.frames(0.5);
    assert.equal(room.c.posts().length, 1);
    assert.ok(room.looks.jogger && Math.abs(room.looks.jogger[2]) < 0.01);
});

test('somebody who talks behind them is still clicked, and nearer ones do not take the key', async() => {
    const room = await roomOf([jogger([0, 0, -1.2]), mika([0.1, 0, -2])]);
    assert.equal(room.c.activate(), true);
    assert.equal(room.who(), 'Mika');
    room.c.close();
    assert.equal(room.c.click(MIDDLE), true);
    assert.equal(room.who(), 'Mika');
});

test('the line is said once, as a caption that is read out, and not again on coming back', async() => {
    const room = await roomOf([jogger([0, 0, -2.5], {passing: RECORD})]);
    room.frames(0.2);
    assert.ok(room.caption().includes(RECORD));
    assert.ok(room.spoken().includes(RECORD));
    assert.equal(room.who(), '', 'no bubble');
    room.frames(25);
    assert.equal(room.caption(), '');
    await room.enter();
    room.frames(1);
    assert.equal(room.caption(), '');
});

test('not said from further off, behind the visitor\'s back or during a talk; then after it', async() => {
    const far = await roomOf([jogger([0, 0, -5], {passing: RECORD})]);
    far.frames(1);
    assert.equal(far.caption(), '');
    const behind = await roomOf([jogger([0, 0, 2], {passing: RECORD})]);
    behind.frames(1);
    assert.equal(behind.caption(), '');
    behind.look([0, 0, 5]);
    behind.frames(0.2);
    assert.ok(behind.caption().includes(RECORD));
    const room = await roomOf([jogger([0.6, 0, -2.5], {passing: RECORD}), mika([0, 0, -2])]);
    assert.equal(room.c.activate(), true);
    room.frames(2);
    assert.equal(room.caption(), '');
    room.c.close();
    room.frames(0.2);
    assert.ok(room.caption().includes(RECORD));
});

test('bug: not said through a wall; then once there is none between', async() => {
    let isOpen = false;
    const room = await roomOf([jogger([0, 0, -2.5], {passing: RECORD})], {seesPast: () => isOpen});
    room.frames(1);
    assert.equal(room.caption(), '');
    isOpen = true;
    room.frames(0.2);
    assert.ok(room.caption().includes(RECORD));
});

test('not said while the room is not seen yet (the page above it, a sweep, a headset put on); then once it is', async() => {
    let seen = false;
    const room = await roomOf([jogger([0, 0, -2.5], {passing: RECORD})], {watched: () => seen});
    room.frames(20);
    assert.deepEqual([room.caption(), room.spoken()], ['', '']);
    seen = true;
    room.frames(0.2);
    assert.ok(room.caption().includes(RECORD));
});

test('a line leads the way to somebody silent, though nobody is offered the way to them', async() => {
    const lead = {start: 'a', lines: {a: {text: 'Come, I will take you to the gardener.', gesture: 'point', point: 'jogger',
        lead: true}}};
    const room = await roomOf([{...mika([0, 0, -2]), leads: true, dialogue: lead}, jogger([8, 0, -2])], {canLead: () => true,
        findPath: (from, to) => ({points: [from, to], length: 8}), canStand: () => true,
        guidance: () => ({scenes: [], graph: {}, done: () => false, gone: () => false})});
    assert.equal(room.c.activate(), true);
    room.frames(1);
    assert.deepEqual(room.c.state()[0].lead && room.c.state()[0].lead.place, 'jogger');
});

test('the jogger says it on the run: the round goes on', async() => {
    const room = await roomOf([jogger([-6, 0, -2], {passing: RECORD,
        routine: {kind: 'patrol', points: [[-6, 0, -2], [6, 0, -2]], stops: [{pause: 0}, {pause: 0}]}})]);
    let said = null;
    for (let i = 0; i < 200 && said === null; i++) {
        room.frames(0.05);
        said = room.caption() ? room.c.placeOf('jogger')[0] : null;
    }
    assert.ok(said !== null && said < 0, 'as they come near');
    room.frames(2);
    assert.ok(room.c.placeOf('jogger')[0] > said + 1.5);
});
