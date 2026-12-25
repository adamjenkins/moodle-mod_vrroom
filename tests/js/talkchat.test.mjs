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
 * Tests of a free talk with an AI character as a chat (vrroomruntime_builtin/talklog) and of speaking without hands
 * (vrroomruntime_builtin/talkmic), in the room's speech bubble.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/talkchat.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {createVoices} = await import('../../runtime/builtin/amd/src/voices.js');

globalThis.vrroomTestStrings = {characteryou: 'You', charactermic: 'Speak', characterstop: 'Stop listening',
    characterautosend: 'Auto send speech', characterlog: 'Conversation', characterlistening: 'Listening…',
    characterthinking: 'Thinking…', glitchagain: 'Sorry, what was that?', glitchstatic: 'Static'};

const noop = () => undefined;
const settled = async() => {
    for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
};
const event = (type, more = {}) => ({type: type, preventDefault: noop, ...more});

/**
 * A talk with Lykon, begun; its clock is the test's (t.mock.timers).
 *
 * @param {Object} t The test's context.
 * @param {Object} [more] {turns (what he answers, one after the other; else "Answer 1", ...), env, voiceless, dialogue}
 * @returns {Promise<Object>}
 */
const talking = async(t, more = {}) => {
    t.mock.timers.enable({apis: ['setTimeout']});
    document.activeElement = null;
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.4, -5);
    camera.updateMatrixWorld();
    const stage = new El('div');
    const room = {said: [], listened: [], stopped: 0, spoken: [], announced: [], saved: []};
    let answers = 0;
    const source = {start: () => ({text: 'Welcome.'}), hint: () => ({text: 'Ask me about bronze.'}),
        say: (words) => {
            room.said.push(words);
            return (more.turns || [])[answers++] || {text: 'Answer ' + answers};
        },
        repair: () => Promise.resolve({repair: false}),
        listen: (options) => new Promise((resolve, reject) => {
            room.listened.push(options);
            Object.assign(room, {hear: async(words) => {
                resolve(words);
                await settled();
            }, refuse: async() => {
                reject(new Error('NotAllowedError'));
                await settled();
            }});
        })};
    source.listen.stop = () => room.stopped++;
    if (!more.voiceless) {
        source.speak = (turn) => new Promise((resolve) => {
            room.spoken.push(turn.text);
            room.silent = async() => {
                resolve();
                await settled();
            };
        });
    }
    const load = () => Promise.resolve({createSource: () => source});
    room.c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => [0, 0, 0],
        announce: (text) => room.announced.push(text), record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => Promise.resolve({createAvatar: () => ({group: new THREE.Group(), setPose: noop, update: noop,
            lookAt: noop, dispose: noop, setTalking: noop})}), loadBrain: load, saveAutosend: (on) => room.saved.push(on),
        voices: createVoices(null, {muted: () => false, load: load}), ...more.env});
    room.c.setRoom(new THREE.Group(), {characters: [{id: 'lykon', name: 'Lykon', place: {position: [0, 0, -2]},
        dialogue: more.dialogue || null, ...(more.dialogue ? {} : {brain: {name: 'ai', module: 'ai/source', config: {}}})}]});
    await settled();
    room.c.click({x: 0, y: 0});
    await settled();
    room.bubble = stage.querySelector('.vrroom-npc-bubble');
    room.part = (name) => room.bubble.querySelector('.vrroom-npc-' + name);
    room.box = room.part('saybox');
    room.mic = room.part('mic');
    room.chat = () => ((room.part('log') || {kids: []}).kids).map((one) => one.kids.map((k) => k.textContent).join(': '));
    room.press = async() => {
        room.mic.click();
        await settled();
    };
    room.pass = async(ms) => {
        t.mock.timers.tick(ms);
        await settled();
    };
    room.type = async(words) => {
        room.box.value = words;
        room.part('say').dispatchEvent(event('submit'));
        await settled();
    };
    t.after(() => room.c.close());
    return room;
};

test('the talk stands in the bubble as a chat: every line in its order, with who said it', async(t) => {
    const room = await talking(t);
    await room.type('Who are you?');
    await room.type('What is this?');
    assert.deepEqual(room.chat(), ['Lykon: Welcome.', 'You: Who are you?', 'Lykon: Answer 1', 'You: What is this?',
        'Lykon: Answer 2']);
    assert.equal(room.part('text').textContent, 'Answer 2', 'the newest is the bubble\'s line');
    assert.equal(room.bubble.querySelectorAll('.vrroom-npc-text').length, 1);
    const log = room.part('log');
    assert.deepEqual([log.attributes.role, log.attributes['aria-label'], log.attributes.tabindex], ['log', 'Conversation', '0']);
    assert.deepEqual(log.kids.map((one) => one.classes.has('vrroom-npc-mine')), [false, true, false, true, false]);
    room.c.close();
    room.c.click({x: 0, y: 0});
    await settled();
    assert.deepEqual(room.chat(), ['Lykon: Welcome.'], 'another talk begins with an empty chat');
});

test('a scripted talk\'s bubble has no chat', async(t) => {
    const room = await talking(t, {dialogue: {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}}});
    assert.equal(room.part('text').textContent, 'Yes?');
    assert.equal(room.part('text').parent, room.bubble);
    assert.deepEqual(room.chat(), []);
});

test('what is heard is sent by itself a second later, and stands in the chat as the student\'s line', async(t) => {
    const room = await talking(t);
    await room.press();
    await room.hear('Good morning');
    assert.equal(room.box.value, 'Good morning', 'it can be read first');
    await room.pass(900);
    assert.deepEqual(room.said, []);
    await room.pass(200);
    assert.deepEqual(room.said, ['Good morning']);
    assert.equal(room.box.value, '');
    assert.deepEqual(room.chat().slice(1), ['You: Good morning', 'Lykon: Answer 1']);
    assert.ok(room.announced.includes('You: Good morning'));
});

test('typing, or a click in the box, keeps the words there; Enter sends them at once', async(t) => {
    for (const touch of ['pointerdown', 'focus', 'input']) {
        // eslint-disable-next-line no-await-in-loop
        const room = await talking(t, {});
        // eslint-disable-next-line no-await-in-loop
        await room.press();
        // eslint-disable-next-line no-await-in-loop
        await room.hear('Good morning');
        room.box.on[touch](event(touch));
        // eslint-disable-next-line no-await-in-loop
        await room.pass(5000);
        assert.deepEqual([room.said, room.box.value], [[], 'Good morning'], touch);
        t.mock.timers.reset();
    }
    const room = await talking(t);
    await room.press();
    await room.hear('Good morning');
    await room.type(room.box.value);
    await room.pass(5000);
    assert.deepEqual(room.said, ['Good morning'], 'once');
});

test('with "Auto send speech" off the words wait for Send, and nothing opens the microphone again', async(t) => {
    const room = await talking(t);
    const auto = room.part('autobox');
    assert.equal(auto.checked, true, 'on to begin with');
    assert.equal(room.part('auto').textContent, 'Auto send speech');
    auto.checked = false;
    auto.on.change();
    assert.deepEqual(room.saved, [false]);
    await room.press();
    await room.hear('Good morning');
    await room.pass(5000);
    assert.deepEqual([room.said, room.box.value], [[], 'Good morning']);
    assert.equal(document.activeElement, room.box);
    await room.type(room.box.value);
    await room.silent();
    await room.pass(5000);
    assert.equal(room.listened.length, 1);
    const off = await (t.mock.timers.reset(), talking(t, {env: {autosend: false}}));
    assert.equal(off.part('autobox').checked, false, 'as they left it');
});

test('without hands: the microphone opens when his voice has ended, never while it sounds; silence ends it quietly', async(t) => {
    const room = await talking(t);
    await room.press();
    assert.deepEqual([room.mic.textContent, room.part('status').textContent], ['Stop listening', 'Listening…']);
    await room.hear('Good morning');
    await room.pass(1000);
    assert.deepEqual(room.spoken, ['Welcome.', 'Answer 1']);
    await room.pass(4000);
    assert.equal(room.listened.length, 1, 'he speaks');
    assert.equal(room.mic.textContent, 'Speak');
    await room.silent();
    await room.pass(400);
    assert.equal(room.listened.length, 2);
    assert.deepEqual(room.listened.map((options) => options.quiet), [false, true]);
    await room.hear('And you?');
    await room.pass(1000);
    assert.deepEqual(room.said, ['Good morning', 'And you?']);
    await room.silent();
    await room.pass(400);
    await room.hear('');
    assert.deepEqual([room.mic.textContent, room.part('status').textContent], ['Speak', '']);
    await room.pass(9000);
    assert.equal(room.listened.length, 3);
    // Written lines open no microphone.
    await room.type('Bye');
    await room.silent();
    await room.pass(5000);
    assert.equal(room.listened.length, 3);
});

test('a voice that is not there: the microphone opens at once; the end of the talk opens none', async(t) => {
    const room = await talking(t, {voiceless: true, turns: [{text: 'Well said.'}, {text: 'Farewell.', done: 'goal'}]});
    await room.press();
    await room.hear('Good morning');
    await room.pass(1000);
    await room.pass(400);
    assert.equal(room.listened.length, 2);
    await room.hear('Thank you');
    await room.pass(1000);
    await room.pass(5000);
    assert.equal(room.listened.length, 2);
    assert.ok(room.mic.classList.contains('d-none') && room.part('auto').classList.contains('d-none'));
});

test('a press while it listens ends it: what was heard so far waits in the box', async(t) => {
    const room = await talking(t);
    await room.press();
    await room.press();
    assert.ok(room.stopped > 0);
    assert.equal(room.mic.textContent, 'Speak');
    await room.hear('Good mor');
    await room.pass(5000);
    assert.deepEqual([room.said, room.box.value, room.listened.length], [[], 'Good mor', 1]);
});

test('typing, Hint and closing end the listening, and what comes of it is dropped', async(t) => {
    const room = await talking(t);
    await room.press();
    room.box.value = 'I';
    room.box.on.input(event('input'));
    const stops = room.stopped;
    await room.pass(300);
    assert.ok(stops > 0 && room.stopped > stops, 'again, until the browser has let go of it');
    await room.hear('something');
    await room.pass(5000);
    assert.deepEqual([room.said, room.box.value], [[], 'I']);
    room.box.value = '';
    await room.press();
    room.part('ask').click();
    await room.hear('something');
    await room.pass(5000);
    await room.silent();
    await room.pass(5000);
    assert.deepEqual([room.said, room.box.value, room.listened.length], [[], '', 2]);
    assert.equal(room.chat().at(-1), 'Lykon: Ask me about bronze.');
    await room.press();
    room.c.close();
    await room.hear('something');
    await room.pass(5000);
    assert.deepEqual(room.said, []);
    assert.equal(room.mic.textContent, 'Speak');
});

test('a microphone that is refused ends it', async(t) => {
    const room = await talking(t);
    await room.press();
    await room.refuse();
    await room.pass(5000);
    assert.deepEqual([room.mic.textContent, room.listened.length], ['Speak', 1]);
});

test('a line that comes through wrong, answered by voice: both stand in the chat, and the talk goes on', async(t) => {
    const room = await talking(t, {turns: [{text: 'The kiln is hot.', glitch: {kind: 'static', text: 'Kzzt...'}}]});
    await room.press();
    await room.hear('Is it hot?');
    await room.pass(1000);
    assert.equal(room.chat().at(-1), 'Lykon:  Kzzt...');
    await room.silent();
    await room.pass(400);
    assert.equal(room.listened.length, 2, 'a glitch has no voice');
    await room.hear('Pardon?');
    await room.pass(1000);
    assert.deepEqual(room.chat().slice(-3), ['Lykon:  Kzzt...', 'You: Pardon?', 'Lykon: The kiln is hot.']);
    assert.equal(room.box.value, '');
    // Asked for with the button, the line takes the place of what came through.
    const other = await (t.mock.timers.reset(),
        talking(t, {turns: [{text: 'The kiln is hot.', glitch: {kind: 'static', text: 'Kzzt...'}}]}));
    await other.type('Is it hot?');
    other.part('replies').querySelector('button').click();
    await settled();
    assert.deepEqual(other.chat().slice(-2), ['You: Is it hot?', 'Lykon: The kiln is hot.']);
});

test('the keyboard stays where it is: on the microphone, or in the earlier lines', async(t) => {
    const room = await talking(t);
    assert.equal(document.activeElement, room.box, 'in the text box to begin with');
    room.mic.focus();
    await room.press();
    await room.hear('Good morning');
    await room.pass(1000);
    assert.equal(document.activeElement, room.mic);
    room.part('log').focus();
    await room.type('And you?');
    assert.equal(document.activeElement, room.part('log'));
});

test('the newest line stands in sight, but a student who has scrolled up is left there', async() => {
    const {createTalkLog, logHeight, LOG_MOST, LOG_LEAST} = await import('../../runtime/builtin/amd/src/talklog.js');
    const line = new El('p');
    const bubble = new El('div');
    const log = createTalkLog(line);
    bubble.append(log.element, line);
    // Every line is 40 px high, and 120 are seen.
    Object.defineProperties(log.element, {clientHeight: {value: 120}, scrollHeight: {get: () => log.element.kids.length * 40}});
    log.element.scrollTop = 0;
    const append = log.element.append.bind(log.element);
    log.element.append = (entry) => {
        entry.offsetTop = log.element.kids.length * 40;
        append(entry);
    };
    const turn = (follow = false) => {
        log.mine('I', follow);
        log.theirs('Lykon');
        log.keep();
        return log.element.scrollTop;
    };
    turn();
    assert.equal(turn(), 40);
    assert.equal(turn(), 120);
    log.element.scrollTop = 0;
    log.element.on.scroll();
    assert.equal(turn(), 0, 'reading');
    log.element.scrollTop = 200;
    log.element.on.scroll();
    assert.equal(turn(), 280, 'back at the end');
    log.element.scrollTop = 0;
    log.element.on.scroll();
    assert.equal(turn(true), 360, 'a line they send themselves takes them there');
    // The bubble stays in bounds.
    assert.equal(logHeight(900, 200), LOG_MOST);
    assert.equal(logHeight(500, 200), 200);
    assert.equal(logHeight(500, 200, 330), 130);
    assert.equal(logHeight(300, 250), LOG_LEAST);
});

test('on a phone the bubble is kept low: a short chat, and a box of one line that grows with its words', async(t) => {
    const size = async(width, height) => {
        const room = await talking(t);
        const was = El.prototype.getBoundingClientRect;
        El.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: width, height: height, right: width, bottom: height});
        t.after(() => (El.prototype.getBoundingClientRect = was));
        room.c.update(0.05, 1000);
        Object.assign(room.box, {scrollHeight: 60, clientHeight: 36, offsetHeight: 38});
        await room.press();
        await room.hear('A long line of words');
        const seen = [room.bubble.classList.contains('vrroom-npc-small'), room.box.rows, room.box.style.height || '',
            parseFloat(room.part('log').style.maxHeight)];
        room.box.scrollHeight = 36;
        await room.pass(1000);
        seen.push(room.box.style.height || '');
        El.prototype.getBoundingClientRect = was;
        t.mock.timers.reset();
        return seen;
    };
    assert.deepEqual(await size(390, 844), [true, 1, '62px', 140, '38px']);
    assert.deepEqual(await size(844, 390), [true, 1, '62px', 140, '38px']);
    assert.deepEqual(await size(1280, 720), [false, 2, '', 340, ''], 'a desktop\'s is as it was');
});

test('a scripted talk\'s bubble on a phone is as it was', async(t) => {
    const room = await talking(t, {dialogue: {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}}});
    const was = El.prototype.getBoundingClientRect;
    El.prototype.getBoundingClientRect = () => ({left: 0, top: 0, width: 390, height: 844, right: 390, bottom: 844});
    t.after(() => (El.prototype.getBoundingClientRect = was));
    room.c.update(0.05, 1000);
    assert.equal(room.bubble.classList.contains('vrroom-npc-small'), false);
});
