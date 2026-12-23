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
 * The script read aloud: which line is asked for, the sound switch, slower words, and a talk that ends.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {actionOf, createVoices, lineIdOf, loudnessAt} = await import('../../runtime/builtin/amd/src/voices.js');

const noop = () => undefined;
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const TALK = {start: 'a', lines: {
    a: {text: 'Who are you?', glitch: {kind: 'fast', text: 'Whoareyou?'}, replies: [{text: 'Slowly, please.', counts: 'slower', next: 'b'}, {text: 'Bye.', end: 'Bye'}]},
    b: {text: 'Who. Are. You.', replies: [{text: 'A friend.', next: 'c'}]},
    c: {text: 'It is {time:now}.', replies: []},
}};
const READER = {module: 'vrroomcharacter_test/reader', config: {pace: 145}};

const RULES = [{id: 'r', actions: [{do: 'show', target: 'x'}, {do: 'say', text: 'Rain.'}, {do: 'say', character: 'lew', text: 'Hey! You.'},
    {do: 'say', character: 'glaukos', text: 'Hey! You.'}]}];
const calls = (who) => ({rule: 'r', do: 'say', target: who, text: 'Hey! You.'});

/**
 * The voices, and what they did; what is read goes on until over() is called.
 *
 * @returns {Object} {voices, done, mute(on), over()}
 */
const speaking = () => {
    const done = [];
    const page = {muted: false, tell: noop, over: noop};
    const read = (...what) => new Promise((resolve) => {
        done.push(what.join(' '));
        page.over = resolve;
    });
    const voices = createVoices(READER, {cmid: 3, attemptid: 9, rules: RULES, muted: () => page.muted,
        fill: (t) => t.replace('{time:now}', 'noon'),
        onMuted: (fn) => {
            page.tell = fn;
            return noop;
        },
        load: (name) => Promise.resolve({createReader: (config, context) => {
            done.push(`${name} ${config.pace} ${context.cmid} ${context.attemptid}`);
            return {read: read, call: read, stop: () => done.push('stop')};
        }})});
    return {voices, done, over: async() => {
        page.over();
        await settled();
    }, mute: (on) => {
        page.muted = on;
        page.tell(on);
    }};
};
const kuba = {id: 'kuba', dialogue: TALK};

test('a line is found by its words as shown, a call by its rule; the room\'s own words are nobody\'s', () => {
    assert.equal(lineIdOf(TALK, 'Who. Are. You.'), 'b');
    assert.equal(lineIdOf(TALK, 'It is noon.', (t) => t.replace('{time:now}', 'noon')), 'c');
    assert.equal(lineIdOf(TALK, 'The café is on your left.'), '');
    assert.equal(lineIdOf(null, 'Hello'), '');
    assert.equal(lineIdOf(TALK, 'Whoareyou?'), '');
    assert.equal(lineIdOf(TALK, 'Whoareyou?', undefined, true), 'a');
    assert.equal(actionOf(RULES, calls('glaukos')), 3);
    assert.equal(actionOf(RULES, {...calls('lew'), text: 'Hey!'}), -1);
    assert.equal(actionOf(RULES, {...calls('lew'), rule: 'other'}), -1);
});

test('somebody far away is quieter, and still heard', () => {
    assert.deepEqual([0, 2.5, 11.25, 20, 90].map(loudnessAt), [1, 1, 0.68, 0.35, 0.35]);
});

test('the reader is loaded once, with the first line; muted, nothing is read and what is said stops', async() => {
    const {voices, done, mute} = speaking();
    mute(true);
    voices.line(kuba, 'Who are you?');
    voices.call(calls('lew'), 3);
    await settled();
    assert.deepEqual(done, []);
    mute(false);
    voices.line(kuba, 'Who are you?');
    await settled();
    voices.line(kuba, 'It is noon.', 'slower');
    await settled();
    assert.deepEqual(done, ['vrroomcharacter_test/reader 145 3 9', 'kuba a ', 'stop', 'kuba c slower']);
    voices.call(calls('lew'), 3);
    mute(true);
    await settled();
    assert.deepEqual(done.slice(4), ['stop'], 'the call that waited is gone too');
});

test('one speaks at a time: a call waits for the talk, a line of the talk stops a call', async() => {
    const {voices, done, over} = speaking();
    voices.line(kuba, 'Who are you?');
    voices.call(calls('lew'), 0);
    voices.call(calls('glaukos'), 20);
    await settled();
    assert.deepEqual(done.slice(1), ['kuba a ']);
    await over();
    assert.deepEqual(done.slice(2).filter((d) => d !== 'stop'), ['r 2 1']);
    voices.line(kuba, 'Who. Are. You.');
    await settled();
    assert.deepEqual(done.slice(-2), ['stop', 'kuba b ']);
    // The student closes the talk: it stops, and who waited calls.
    voices.stop();
    await settled();
    assert.equal(done.at(-1), 'r 3 0.35');
    voices.stop();
    assert.equal(done.at(-1), 'r 3 0.35', 'a call is no talk');
    await over();
});

test('who asks for a call can tell whether it is still to be heard: until it was, or never will be', async() => {
    const {voices, over, mute} = speaking();
    const first = voices.call(calls('lew'), 0);
    const second = voices.call(calls('glaukos'), 20);
    await settled();
    assert.deepEqual([first(), second()], [true, true], 'one speaks, one waits');
    await over();
    assert.deepEqual([first(), second()], [false, true]);
    mute(true);
    assert.equal(second(), false, 'switched off');
    assert.equal(voices.call({...calls('lew'), text: 'Hey!'}, 0)(), false, 'nobody\'s line');
});

test('a free talk speaks by itself: a call waits for it, and the sound switch silences it', async() => {
    const {voices, done, mute} = speaking();
    let heard = noop;
    const say = () => new Promise((resolve) => {
        done.push('free');
        heard = resolve;
    });
    voices.free('kuba', say, () => done.push('hush'));
    voices.call(calls('lew'), 0);
    await settled();
    assert.deepEqual(done, ['free']);
    heard();
    await settled();
    assert.equal(done.at(-1), 'r 2 1');
    voices.free('kuba', say, () => done.push('hush'));
    assert.deepEqual(done.slice(-2), ['stop', 'free']);
    mute(true);
    assert.deepEqual(done.slice(-2), ['hush', 'stop']);
    voices.free('kuba', say, noop);
    assert.equal(done.at(-1), 'stop');
});

test('in another room nobody of the old one is heard any more; who is there too is', async() => {
    const {voices, done, over} = speaking();
    voices.call(calls('lew'), 0);
    voices.call(calls('glaukos'), 0);
    await settled();
    voices.room(['glaukos']);
    await settled();
    assert.deepEqual(done.slice(1).filter((d) => d !== 'stop'), ['r 2 1', 'r 3 1']);
    voices.room(['kuba']);
    assert.equal(done.at(-1), 'stop');
    await over();
});

test('a line passed before the reader was there is not read after it; no reader, no voice', async() => {
    const {voices, done} = speaking();
    voices.line(kuba, 'Who are you?');
    voices.line(kuba, 'Who. Are. You.');
    await settled();
    assert.deepEqual(done.slice(1), ['kuba b ']);
    const silent = createVoices(null, {load: () => assert.fail('loaded'), muted: () => false});
    silent.line(kuba, 'Who are you?');
    silent.call(calls('lew'), 0);
    silent.dispose();
});

test('in the room: each line shown is read, slower after "Slowly, please.", and silent once the talk is closed', async() => {
    const said = [];
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.4, -5);
    camera.updateMatrixWorld();
    const stage = new El('div');
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => [0, 0, 0],
        announce: noop, record: noop, glitch: () => true, isXr: () => false, onPosts: noop,
        voices: {line: (person, text, manner) => said.push([person.id, text, manner]), stop: () => said.push('stop'), room: noop},
        loadModel: () => Promise.resolve({createAvatar: () => ({group: new THREE.Group(), setPose: noop, update: noop, lookAt: noop,
            dispose: noop, setTalking: noop})})});
    c.setRoom(new THREE.Group(), {characters: [{id: 'lew', name: 'Lew', place: {position: [0, 0, -2]}, dialogue: TALK}]});
    await settled();
    c.click({x: 0, y: 0});
    const replies = () => stage.querySelector('.vrroom-npc-replies').querySelectorAll('button');
    replies()[0].click();
    const lines = () => said.filter((one) => one !== 'stop');
    assert.deepEqual(lines(), [['lew', 'Whoareyou?', 'fast'], ['lew', 'Who are you?', '']]);
    replies()[0].click();
    replies()[0].click();
    assert.deepEqual(lines().slice(2), [['lew', 'Who. Are. You.', 'slower'], ['lew', 'It is {time:now}.', '']]);
    c.close();
    assert.equal(said.at(-1), 'stop');
});

test('who speaks in a talk: from the line on until it has been read or is stopped; a call is none', async() => {
    const {voices, over, mute} = speaking();
    assert.equal(voices.speaks('kuba'), false);
    voices.line(kuba, 'Who are you?');
    assert.equal(voices.speaks('kuba'), true);
    assert.equal(voices.speaks('lew'), false);
    await settled();
    await over();
    assert.equal(voices.speaks('kuba'), false);
    voices.line(kuba, 'It is noon.');
    await settled();
    mute(true);
    assert.equal(voices.speaks('kuba'), false);
    mute(false);
    voices.call(calls('lew'), 0);
    await settled();
    assert.equal(voices.speaks('lew'), false);
});
