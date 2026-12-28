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
const {createCharacters, showTag, startLineOf, tailSide} = await import('../../runtime/builtin/amd/src/characters.js');
const {brainTalks} = await import('../../runtime/builtin/amd/src/freetalk.js');
const {createListFree} = await import('../../runtime/builtin/amd/src/listfree.js');
const {glitchWords} = await import('../../runtime/builtin/amd/src/glitch.js');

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
    const room = {records: [], said: [], talking: {}, looks: {}, feet: [0, 0, 0], now: 1000};
    room.look = (at) => {
        camera.position.set(room.feet[0], 1.6, room.feet[2]);
        camera.lookAt(at[0], 1.4, at[2]);
        camera.updateMatrixWorld();
    };
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage,
        position: () => room.feet, announce: (text) => room.said.push(text), record: (id) => room.records.push(id),
        isXr: () => false, onPosts: noop, loadModel: () => Promise.resolve({createAvatar: (three, look, {seed}) =>
            ({group: new THREE.Group(), setPose: noop, update: noop, lookAt: (at) => (room.looks[seed] = at), dispose: noop,
                setTalking: (on) => (room.talking[seed] = on)})}), ...(typeof more === 'function' ? more(room) : more)});
    room.c = c;
    room.stage = stage;
    room.look([0, 0, -5]);
    c.setRoom(new THREE.Group(), {characters: characters});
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

/**
 * A click or tap on the speech bubble itself: on its words, or on a button of it.
 *
 * @param {Object} room
 * @param {Object|null} [button] The button, or null for the words.
 * @param {number[]} [at] Where on the page, [x, y]; the picture is 800 x 600 (the default: up in the sky, nobody behind it).
 */
const tapBubble = (room, button = null, at = [400, 5]) => {
    const event = {target: {closest: (what) => (what === 'button' ? button : null)}, preventDefault: noop,
        clientX: at[0], clientY: at[1]};
    if (button) {
        button.click();
    }
    if (room.bubble.on.click) {
        room.bubble.on.click(event);
    }
};

test('a tap on the bubble of a line nobody asked for opens the talk with whoever says it, as a tap on them does', async() => {
    // The Inventors' Timeline, week 12: "Come here a second." stood over Kuba's face in a small window, and a tap on it did nothing.
    const room = await roomOf([person('mika', [0, 0, -2]), person('tesla', [1.5, 0, -2])]);
    room.c.warn('tesla', 'Come here a second.', '');
    assert.equal(room.line(), 'Come here a second.');
    tapBubble(room);
    assert.equal(room.who(), 'Tesla');
    assert.equal(room.line(), 'Yes?', 'the talk is open');
    assert.deepEqual(room.records, ['tesla'], 'and counts as talking to them');
});

test('the bubble of one person\'s line over somebody else: a tap there is one on whoever stands behind it', async() => {
    // Week 4: Kuba\'s line covered Mr Babbage, and twelve clicks in a row opened nothing.
    const room = await roomOf([person('mika', [0, 0, -2]), person('tesla', [1.5, 0, -2])]);
    room.c.warn('tesla', 'Over here!', '');
    tapBubble(room, null, [400, 300]);
    assert.equal(room.who(), 'Mika');
    assert.deepEqual(room.records, ['mika']);
});

test('the cross of such a bubble only closes it', async() => {
    const room = await roomOf([person('mika', [0, 0, -2])]);
    room.c.warn('mika', 'Hello!', '');
    tapBubble(room, room.bubble.querySelector('.vrroom-npc-close'));
    assert.deepEqual([room.who(), room.records], ['', []]);
});

test('bug: somebody at a machine\'s slider keeps the keyboard when a line nobody asked for goes away', async() => {
    const room = await roomOf([person('mika', [0, 0, -2])]);
    const slider = {closest: (what) => (what === '[data-region="vrroom-exhibit"]' ? {} : null)};
    room.c.warn('mika', 'Hello!', '');
    document.activeElement = slider;
    room.feet[2] = 50;
    room.frames(1000);
    assert.equal(room.who(), '', 'the line is gone');
    assert.ok(document.activeElement === slider);
    // Anywhere else the room has the keys again.
    room.feet[2] = 0;
    room.frames(1000);
    room.c.warn('mika', 'Hello!', '');
    document.activeElement = null;
    room.feet[2] = 50;
    room.frames(1000);
    assert.equal(document.activeElement && document.activeElement.tag, 'canvas');
});

test('a tap on the words of an open talk changes nothing', async() => {
    const room = await roomOf([person('mika', [0, 0, -2])]);
    room.c.click(MIDDLE);
    tapBubble(room);
    assert.deepEqual([room.line(), room.records], ['Yes?', ['mika']]);
});

test('a tap on the bubble of somebody across the room: the visitor walks up first, as with a tap on them', async() => {
    const walk = {goal: null, on: false};
    const room = await roomOf([person('mika', [0, 0, -2])], {findPath: (from, to) => ({points: [from, to]}),
        walkTo: (goal) => (walk.on = !!(walk.goal = goal)), walking: () => walk.on});
    room.c.warn('mika', 'Over here!', '');
    room.feet = [0, 0, 2.3];       // near enough to hear (4.5 m), too far to talk (4 m)
    tapBubble(room);
    assert.ok(walk.goal, 'on the way');
    assert.deepEqual(room.records, [], 'not talked to yet');
});

test('somebody with nothing to say but that line: a tap on it only closes it', async() => {
    const room = await roomOf([person('mika', [0, 0, -2], {dialogue: null})]);
    room.c.warn('mika', 'Mind the step.', '');
    tapBubble(room);
    assert.deepEqual([room.who(), room.records], ['', []]);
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

test('walked up to somebody, the talk opens when the view has turned to them, not while one still faces a wall', async() => {
    // Week 1: sent from the back row to Ms Okada, her bubble stood over a bare wall, then slid away under the mouse.
    const walk = {on: false, turns: false};
    const room = await roomOf([person('mika', [0, 0, -9])], {findPath: (from, to) => ({points: [from, to]}),
        walkTo: (goal) => (walk.on = !!(walk.goal = goal)), walking: () => walk.on, turning: () => walk.turns});
    room.c.click(MIDDLE);
    room.feet = walk.goal;
    walk.on = false;
    walk.turns = true;
    room.frames(400);
    assert.deepEqual([room.who(), room.records], ['', []], 'she waits while the view swings round');
    walk.turns = false;
    room.frames(50);
    assert.deepEqual([room.who(), room.records], ['Mika', ['mika']]);
});

test('the voice of somebody walked up to starts with the bubble, not on the way nor while the view turns', async() => {
    const walk = {on: false, turns: false};
    const heard = [];
    const room = await roomOf([person('mika', [0, 0, -9])], (r) => ({findPath: (from, to) => ({points: [from, to]}),
        walkTo: (goal) => (walk.on = !!(walk.goal = goal)), walking: () => walk.on, turning: () => walk.turns,
        voices: {line: (who, words) => heard.push([who.id, words, r.who()]), stop: noop, room: noop, free: noop}}));
    room.c.click(MIDDLE);
    room.frames(200);
    room.feet = walk.goal;
    walk.on = false;
    walk.turns = true;
    room.frames(400);
    assert.deepEqual(heard, []);
    walk.turns = false;
    room.frames(50);
    assert.deepEqual(heard, [['mika', 'Yes?', 'Mika']], 'said once, with the bubble there');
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

test('a line nobody asked for, while the visitor talks to somebody else, shows beside the talk, which goes on', async() => {
    const said = [];
    const brain = {loadBrain: () => Promise.resolve({createSource: () => ({close: () => said.push('closed'),
        start: () => Promise.resolve({text: 'Good evening.', done: false}),
        say: (line) => Promise.resolve({text: 'You said ' + line, done: false})})})};
    const room = await roomOf([person('edison', [0, 0, -2], {brain: {name: 'ai', module: 'ai/source', config: {}}}),
        person('mika', [1.5, 0, -2])], brain);
    room.c.click(MIDDLE);
    await settled();
    const box = room.bubble.querySelector('textarea');
    box.value = 'half a sent';
    assert.equal(room.c.warn('mika', 'We should hurry.', ''), true);
    room.frames(100);
    assert.equal(room.who(), 'Edison', 'the talk is open still');
    assert.equal(room.line(), 'Good evening.');
    assert.equal(box.value, 'half a sent');
    assert.deepEqual(said, []);
    assert.equal(room.aside(), 'MikaWe should hurry.');
    assert.equal(room.spoken(), 'Mika: We should hurry.', 'said to screen readers, by a region the talk\'s lines do not share');
    room.frames(20000);
    assert.equal(room.aside(), '', 'gone once it can be read');
    assert.equal(room.who(), 'Edison');
});

test('two lines beside a talk wait for each other; a tap on the speaker opens their talk and ends their caption', async() => {
    const room = await roomOf([person('tesla', [0, 0, -2]), person('mika', [1.5, 0, -2]), person('ada', [-1.5, 0, -2])]);
    room.c.click(MIDDLE);
    room.c.warn('mika', 'One.', '');
    room.c.warn('ada', 'Two.', '');
    room.frames(100);
    assert.equal(room.aside(), 'MikaOne.');
    room.look([1.5, 0, -2]);
    room.c.click(MIDDLE);
    assert.equal(room.who(), 'Mika');
    assert.equal(room.line(), 'Yes?');
    assert.equal(room.aside(), 'AdaTwo.');
});

test('the one who is talked to faces the visitor, the others look at them from their posts', async() => {
    const room = await roomOf([person('tesla', [0, 0, -3.5]), person('mika', [1.5, 0, -2], {place: {position: [1.5, 0, -2], yaw: -90}})]);
    room.frames(4000);
    assert.notEqual(room.facing('mika'), -90, 'with nobody talked to, one near turns to the visitor');
    room.feet = [0, 0, 0.3];
    room.look([0, 0, -5]);
    room.c.click(MIDDLE);
    assert.equal(room.who(), 'Tesla');
    room.feet = [0.8, 0, 0];
    room.frames(3000);
    assert.ok(Math.abs(room.facing('tesla') - 13) <= 1, 'turned to the visitor from 3.6 m off: ' + room.facing('tesla'));
    assert.equal(room.facing('mika'), -90, 'back as she stood');
    assert.deepEqual([room.looks.mika[0], room.looks.mika[2]], [0, -3.5], 'looking at the one who listens');
});

test('a ring lies under the one who listens, and only while they do', async() => {
    const root = new THREE.Group();
    const room = await roomOf([person('tesla', [0, 0, -2]), person('mika', [1.5, 0, -2])]);
    room.c.setRoom(root, {characters: [person('tesla', [0, 0, -2]), person('mika', [1.5, 0, -2])]});
    await settled();
    const ring = root.getObjectByName('vrroom-listens');
    room.frames(50);
    assert.equal(ring.visible, false);
    room.c.warn('mika', 'Hello!', '');
    room.frames(50);
    assert.equal(ring.visible, false, 'a line nobody asked for is no talk');
    room.c.click(MIDDLE);
    room.frames(50);
    assert.deepEqual([ring.visible, ring.position.x, ring.position.z], [true, 0, -2]);
    room.c.close();
    room.frames(50);
    assert.equal(ring.visible, false);
});

test('the bubble of somebody behind a wall or out of the picture never points at whoever stands before them', async() => {
    // The vet's: the parrot called from the next room, and its bubble pointed at the receptionist before the wall.
    let isOpen = false;
    const pointsAt = async(at) => {
        const room = await roomOf([person('gwen', [0, 0, -2]), person('biscuit', at)], {seesPast: () => isOpen});
        room.c.warn('biscuit', 'Since Wednesday!', '');
        room.frames(100);
        assert.equal(room.who(), 'Biscuit');
        const tail = room.stage.querySelector('.vrroom-npc-tail');
        return tail.classList.contains('d-none') ? '' : tail.dataset.side;
    };
    assert.equal(await pointsAt([0, 0, -4]), '', 'behind the wall, straight ahead');
    assert.equal(await pointsAt([1.5, 0, 1]), 'right', 'behind the visitor, to their right');
    assert.equal(await pointsAt([-3, 0, -1]), 'left', 'out of the picture on the left');
    isOpen = true;
    assert.notEqual(await pointsAt([0, 0, -4]), '', 'in sight');
});

test('the bubble points at the head from the edge that faces it', () => {
    const box = {left: 100, top: 100, width: 200, height: 80};
    assert.deepEqual(tailSide({x: 210, y: 230}, box), {side: 'bottom', left: 110, top: 80});
    assert.deepEqual(tailSide({x: 60, y: 90}, box), {side: 'left', left: 0, top: 20});
    assert.deepEqual(tailSide({x: 290, y: 40}, box), {side: 'top', left: 180, top: 0});
    assert.equal(tailSide({x: 200, y: 140}, box), null, 'a head behind the bubble has no edge');
});

const STRANGE = {start: 'a', lines: {
    a: {text: 'Meet me at noon.', gesture: 'nod', glitch: {kind: 'language', text: 'Occurre mihi meridie.', lang: 'la'},
        replies: [{text: 'Slower, please.', next: 'a', counts: 'slower'}, {text: 'I will.', end: 'Agreed'}]}}};

test('a line that comes through wrong: its words and one button, which shows the line itself and counts; once only', async() => {
    const counted = [];
    const shown = new Set();
    const gestures = [];
    globalThis.vrroomTestStrings = {glitchagain: 'Sorry, what was that?', glitchlanguage: 'Another language'};
    const env = {count: (...what) => counted.push(what), glitch: (who, line) => !shown.has(line) && !!shown.add(line)};
    const room = await roomOf([person('ada', [0, 0, -2], {dialogue: STRANGE})], (r) => ({...env,
        loadModel: () => Promise.resolve({createAvatar: () => ({group: new THREE.Group(), setPose: noop, update: noop,
            lookAt: noop, dispose: noop, gesture: (name) => gestures.push(name)})}), announce: (text) => r.said.push(text)}));
    room.c.click(MIDDLE);
    assert.equal(room.line().trim(), 'Occurre mihi meridie.');
    assert.equal(room.bubble.querySelector('.vrroom-glitch-icon').attributes['aria-label'], 'Another language');
    assert.deepEqual(room.replies().map((b) => b.textContent), ['1. Sorry, what was that?']);
    assert.deepEqual(room.said, ['Ada (Another language): Occurre mihi meridie.'], 'nothing of the line itself is said yet');
    assert.deepEqual(gestures, []);
    assert.equal(room.bubble.classList.contains('vrroom-npc-glitching'), true);
    room.frames(600);
    assert.equal(room.replies().length, 1, 'its own replies wait');
    room.replies()[0].click();
    assert.equal(room.line(), 'Meet me at noon.');
    assert.deepEqual(room.replies().map((b) => b.textContent), ['1. Slower, please.', '2. I will.']);
    assert.equal(room.bubble.classList.contains('vrroom-npc-glitching'), false);
    assert.deepEqual(gestures, ['nod']);
    room.replies()[0].click();
    assert.equal(room.line(), 'Meet me at noon.', 'the second time it comes through');
    assert.deepEqual(counted, [['ada', 'ask-again', 'a'], ['ada', 'slower', 'a']]);
    globalThis.vrroomTestStrings = {};
});

test('the session counts a reply once on each line, and a line comes through wrong once in an attempt', async() => {
    const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
    const graph = {schema: 'vrroom-graph/1', hidden: [], objectives: [], meters: [{id: 'talk', name: 'Talk', start: 0, min: 0,
        max: 9}], rules: [{id: 'r', once: false, on: {on: 'event', verb: 'interacted', type: 'object', id: 'ada-ask-again'},
        actions: [{'do': 'meter_add', meter: 'talk', amount: 2}]}]};
    const session = createSession({graph: graph, cmid: 1, attemptid: 0, contextid: 1, preview: true});
    assert.equal(session.takeGlitch('ada', 'a'), true);
    assert.equal(session.takeGlitch('ada', 'a'), false);
    ['a', 'a', 'b'].forEach((line) => session.countReply('ada', 'ask-again', line, 'hall'));
    assert.deepEqual(session.allEvents().map((e) => [e.id, e.related]), [['ada-ask-again', 'a'], ['ada-ask-again', 'b']]);
    assert.equal(session.takeGlitch('ada', 'b'), false, 'asked again on it before, on another page');
    assert.equal(session.glitchDue('ada', 'c'), true);
    assert.equal(session.glitchDue('ada', 'c'), true, 'looking does not use it up');
    assert.equal(session.getMeters()[0].value, 4);
    session.previewRestart();
    assert.equal(session.takeGlitch('ada', 'a'), true, 'the preview starts afresh');
});

test('one who walks on is not followed round the town: after a while they wait, and if that does not help the page says so', async() => {
    const round = {routine: {kind: 'patrol', points: [[0, 0, -9], [0, 0, -90]], pause: 1}};
    const walk = {on: false, far: [], talks: []};
    const env = {findPath: (from, to) => ({points: [from, to]}), walkTo: () => (walk.on = true), walking: () => walk.on,
        tooFar: (name) => walk.far.push(name), onTalk: (id, on) => walk.talks.push(on)};
    const room = await roomOf([person('mika', [0, 0, -9], round)], env);
    const at = () => room.c.state()[0].at[2];
    room.c.click(MIDDLE);
    room.frames(9000);
    assert.ok(at() < -15, 'she goes on: ' + at());
    room.frames(1500);
    const waits = at();
    room.frames(5000);
    assert.equal(at(), waits, 'she has stopped for the one who clicked');
    assert.deepEqual(walk.talks, [true]);
    assert.deepEqual(room.records, []);
    room.feet = [0, 0, waits + 1.5];
    walk.on = false;
    room.frames(600);
    assert.equal(room.who(), 'Mika');
    room.c.close();

    const lost = await roomOf([person('mika', [0, 0, -9], round)], env);
    walk.talks.length = 0;
    lost.c.click(MIDDLE);
    lost.frames(21000);
    assert.deepEqual([walk.far, walk.talks, lost.records], [['Mika'], [true, false], []]);
    const gone = lost.c.state()[0].at[2];
    lost.frames(3000);
    assert.ok(lost.c.state()[0].at[2] < gone, 'and she goes on her round');
});

test('one on a round who is with somebody else is not asked to wait', async() => {
    const walk = {far: [], talks: []};
    const room = await roomOf([person('mika', [0, 0, -9], {routine: {kind: 'patrol', points: [[0, 0, -9], [0, 0, -90]], pause: 1}})],
        {findPath: (from, to) => ({points: [from, to]}), walkTo: () => true, walking: () => true, tooFar: (name) => walk.far.push(name),
            onTalk: (id, on) => walk.talks.push(on)});
    room.c.click(MIDDLE);
    room.frames(9000);
    room.c.setTalker('mika', 'bob', true);
    room.frames(1500);
    assert.deepEqual([walk.far, walk.talks], [['Mika'], []]);
});

test('after the talk nobody goes on looking at where the other stood, however far off the visitor is', async() => {
    const room = await roomOf([person('tesla', [0, 0, -3.5]), person('mika', [1.5, 0, -5.5])]);
    room.c.click(MIDDLE);
    room.frames(200);
    assert.ok(Array.isArray(room.looks.mika), 'she looks at him');
    room.c.close();
    room.frames(200);
    assert.equal(room.looks.mika, null);
});

test('two who speak up in the same moment: the second turns to the visitor too, when her line shows', async() => {
    const room = await roomOf([person('tesla', [0, 0, -2]), person('mika', [1.5, 0, -2]),
        person('ada', [-1.5, 0, -2], {place: {position: [-1.5, 0, -2], yaw: 180}})]);
    room.c.click(MIDDLE);
    room.c.warn('mika', 'One.', '');
    room.c.warn('ada', 'Two.', '');
    room.frames(1000);
    assert.equal(room.aside(), 'MikaOne.');
    assert.ok(Math.abs(room.facing('ada')) === 180);
    for (let i = 0; i < 40 && room.aside() !== 'AdaTwo.'; i++) {
        room.frames(500);
    }
    room.frames(1500);
    assert.ok(Math.abs(room.facing('ada')) < 90, 'turned: ' + room.facing('ada'));
});

test('a cut scene clears the captions', async() => {
    const room = await roomOf([person('tesla', [0, 0, -2]), person('mika', [1.5, 0, -2])]);
    room.c.click(MIDDLE);
    room.c.warn('mika', 'One.', '');
    room.c.hush();
    assert.deepEqual([room.who(), room.aside(), room.spoken()], ['', '', '']);
});

test('a long way round to somebody who stays is not given up; somebody another browser walks is not asked to wait', async() => {
    const walk = {on: true, far: [], talks: []};
    const env = {findPath: (from, to) => ({points: [from, to]}), walkTo: () => true, walking: () => walk.on,
        tooFar: (name) => walk.far.push(name), onTalk: (id, on) => walk.talks.push(on)};
    const room = await roomOf([person('mika', [0, 0, -9])], env);
    room.c.click(MIDDLE);
    room.frames(40000);
    assert.deepEqual(walk.far, []);
    room.feet = [0, 0, -7.6];
    walk.on = false;
    room.frames(50);
    assert.equal(room.who(), 'Mika');
    room.c.close();

    walk.on = true;
    walk.talks.length = 0;
    const live = await roomOf([person('mika', [0, 0, -9], {routine: {kind: 'patrol', points: [[0, 0, -9], [0, 0, -90]], pause: 1}})],
        {...env, drives: () => false});
    live.c.click(MIDDLE);
    live.frames(11000);
    assert.deepEqual([walk.far, walk.talks], [['Mika'], []]);
});

test('two lines set off by the same ending are both seen: somebody else\'s beside the first', async() => {
    const room = await roomOf([person('tesla', [0, 0, -2]), person('mika', [1, 0, -2])], (r) => ({record: (id) => {
        if (id === 'tesla-Bye') {
            r.c.warn('mika', 'Quick, this way!', '');
            r.c.warn('tesla', 'Good luck.', '');
        }
    }}));
    room.c.click(MIDDLE);
    room.replies()[0].click();
    room.frames(100);
    assert.deepEqual([room.line(), room.aside()], ['Quick, this way!', 'TeslaGood luck.']);
});

test('bug: the second line of the same person comes in their own bubble, once the first is read, not as a caption over them '
    + '(week 1 of the Inventors\' Timeline, 2026-12-23: Kuba said two at once)', async() => {
    const room = await roomOf([person('kuba', [0, 0, -2])]);
    room.c.warn('kuba', 'Sir! In a right triangle, a squared plus b squared equals c squared!', '');
    room.frames(1000);
    room.c.warn('kuba', 'It\'s right!', '');
    room.c.warn('kuba', 'And the door is still open.', '');
    room.frames(500);
    assert.deepEqual([room.line().slice(0, 4), room.aside()], ['Sir!', ''], 'the first keeps its reading time');
    assert.equal(room.said.length, 1, 'and nothing of the next is said yet');
    const lines = [];
    for (let i = 0; i < 80; i++) {
        room.frames(500);
        if (lines[lines.length - 1] !== room.line()) {
            lines.push(room.line());
        }
    }
    assert.deepEqual(lines.slice(1), ['It\'s right!', 'And the door is still open.']);
    assert.equal(room.who(), 'Kuba', 'the last one stays, as before');
    room.c.warn('kuba', 'Are you coming?', '');
    assert.equal(room.line(), 'Are you coming?', 'one read long ago gives way at once');
    assert.equal(room.aside(), '');
});

test('what waits to be said ends with the bubble, and when the visitor talks to them', async() => {
    const room = await roomOf([person('kuba', [0, 0, -2])]);
    room.c.warn('kuba', 'One.', '');
    room.c.warn('kuba', 'Two.', '');
    room.c.close();
    room.frames(30000);
    assert.equal(room.who(), '');
    room.c.warn('kuba', 'One.', '');
    room.c.warn('kuba', 'Two.', '');
    room.c.click(MIDDLE);
    room.frames(30000);
    assert.equal(room.line(), 'Yes?');
});

test('notices make way for somebody who speaks in the middle of the picture, until the bubble closes', async() => {
    const room = await roomOf([person('kuba', [0.2, 0, -2]), person('ada', [3, 0, -2.4])]);
    const wide = () => ({left: 0, top: 0, width: 1200, height: 600, right: 1200, bottom: 600});
    room.stage.getBoundingClientRect = wide;
    const side = () => Array.from(room.stage.classes).filter((c) => c.startsWith('vrroom-notices'));
    room.c.warn('kuba', 'Sir!', '');
    room.frames(100);
    assert.equal(side().length, 1);
    room.c.close();
    assert.deepEqual(side(), []);
    // On a phone there is no side to go to.
    room.stage.getBoundingClientRect = () => ({...wide(), width: 390, right: 390});
    room.c.warn('kuba', 'Sir!', '');
    room.frames(100);
    assert.deepEqual(side(), []);
});

test('a caption leaves the one who is talked to uncovered, from head to foot', async() => {
    const room = await roomOf([person('tesla', [0, 0, -2.2]), person('mika', [0.25, 0, -4])]);
    room.c.click(MIDDLE);
    // The bubble over his head, where it is in a real room.
    room.bubble.getBoundingClientRect = () => ({left: 320, top: 150, right: 480, bottom: 250, width: 160, height: 100});
    room.c.warn('mika', 'We should hurry.', '');
    room.frames(100);
    const caption = room.stage.querySelector('.vrroom-npc-aside');
    const x = parseFloat(caption.style.left);
    // He stands in the middle of the 800 px, about 90 px wide.
    assert.ok(Math.abs(x - 400) - caption.offsetWidth / 2 >= 45, 'beside him: ' + x);
});

test('a caption leaves the hint at the bottom readable', async() => {
    const room = await roomOf([person('tesla', [0, 0, -2.2]), person('mika', [1.6, 0, -4])]);
    room.c.click(MIDDLE);
    room.c.warn('mika', 'We should hurry.', '');
    room.frames(100);
    const caption = room.stage.querySelector('.vrroom-npc-aside');
    // left is its middle and top its foot, or its top edge: any overlap of the two boxes is within these.
    const at = () => [parseFloat(caption.style.left), parseFloat(caption.style.top)];
    const [x, y] = at();
    const hint = new El('div');
    hint.className = 'vrroom-coach';
    hint.getBoundingClientRect = () => ({left: x - 30, top: y - 60, right: x + 30, bottom: y + 60, width: 60, height: 120});
    room.stage.appendChild(hint);
    room.frames(100);
    const [nx, ny] = at();
    assert.ok(Math.abs(nx - x) >= 30 + caption.offsetWidth / 2 || Math.abs(ny - y) >= 60, `${nx}, ${ny} from ${x}, ${y}`);
});

test('a person without a name tag has none over the head, also after a talk', () => {
    const tagged = (data) => {
        const label = {visible: true};
        const one = {data: data, avatar: {group: {getObjectByName: (name) => (name === 'label' ? label : null)}}};
        return (shown) => {
            showTag(one, shown);
            return label.visible;
        };
    };
    const plain = tagged({id: 'a'});
    assert.deepEqual([plain(true), plain(false), plain(true)], [true, false, true]);
    const silent = tagged({id: 'b', nametag: false});
    assert.deepEqual([silent(true), silent(false), silent(true)], [false, false, false]);
});

/**
 * An AI person's source whose second line comes through wrong, and what it was asked.
 *
 * @returns {Object} {asked: string[], spoken: string[], source}
 */
const glitching = () => {
    const seen = {asked: [], spoken: []};
    seen.source = {
        start: () => Promise.resolve({text: 'Good evening.', progress: 0}),
        say: (line) => {
            seen.asked.push('say ' + line);
            return Promise.resolve({text: 'The lamp is on.', progress: 0.5, gesture: 'nod',
                glitch: {kind: 'static', text: 'Kzzt...', lang: ''}});
        },
        repair: (line) => {
            seen.asked.push('repair ' + line);
            return Promise.resolve({repair: !line || line.startsWith('Sorry'), counted: line ? '' : 'ask-again'});
        },
        speak: (turn) => {
            seen.spoken.push(turn.text);
            return Promise.resolve();
        },
        close: noop,
    };
    return seen;
};

test('an AI person\'s reply that comes through wrong is held back, voice and all, and shown at once when asked for', async() => {
    globalThis.vrroomTestStrings = {glitchagain: 'Sorry, what was that?', glitchstatic: 'Static'};
    const counted = [];
    const ai = glitching();
    const room = await roomOf([person('edison', [0, 0, -2], {brain: {name: 'ai', module: 'ai/source', config: {}}})],
        {loadBrain: () => Promise.resolve({createSource: () => ai.source}), brainCounted: (...what) => counted.push(what)});
    const say = async(line) => {
        room.bubble.querySelector('textarea').value = line;
        room.bubble.querySelector('form').dispatchEvent({type: 'submit', preventDefault: noop});
        await settled();
    };
    room.c.click(MIDDLE);
    await settled();
    await say('Is it on?');
    assert.equal(room.line(), ' Kzzt...');
    assert.deepEqual(ai.spoken, ['Good evening.'], 'the voice does not give it away');
    assert.equal(room.said.some((text) => text.includes('The lamp is on.')), false, 'nor the screen reader');
    assert.equal(room.replies()[0].textContent, '1. Sorry, what was that?');
    room.replies()[0].click();
    assert.equal(room.line(), 'The lamp is on.', 'at once');
    await settled();
    assert.deepEqual(ai.asked, ['say Is it on?', 'repair '], 'the AI was not asked again');
    assert.deepEqual(ai.spoken, ['Good evening.', 'The lamp is on.']);
    assert.deepEqual(counted, [['edison', 'ask-again']]);

    // In their own words, and something else altogether: the line shows all the same, and those words wait in the box.
    await say('And now?');
    await say('Sorry, what was that?');
    assert.equal(room.line(), 'The lamp is on.');
    assert.equal(room.bubble.querySelector('textarea').value, '');
    await say('And then?');
    await say('I like lamps.');
    assert.equal(room.line(), 'The lamp is on.');
    assert.equal(room.bubble.querySelector('textarea').value, 'I like lamps.');
    assert.deepEqual(ai.asked.slice(-1), ['repair I like lamps.']);
});

test('an AI person whose goal cannot count yet talks from the script; when it can, the AI opens with the line that holds', async() => {
    const opened = [];
    const facts = {objectives: new Set()};
    const dialogue = {start: [{when: {objective: 'arrived'}, line: 'tiles'}, {line: 'hello'}], lines: {
        hello: {text: 'I am working.', replies: [{text: 'Bye', end: 'Bye'}]},
        tiles: {text: 'This tile...', replies: [{text: 'I will ask.', end: 'goal'}]}}};
    const room = await roomOf([person('lykon', [0, 0, -2], {dialogue: dialogue,
        brain: {name: 'ai', module: 'ai/source', config: {}}})], {facts: () => facts,
        loadBrain: () => Promise.resolve({createSource: (config, context) => {
            opened.push(context.opening);
            return {start: () => Promise.resolve({text: 'From the AI.', progress: 0}), say: noop, close: noop};
        }})});
    room.c.click(MIDDLE);
    await settled();
    assert.equal(room.line(), 'I am working.');
    assert.deepEqual(opened, []);
    room.replies()[0].click();
    facts.objectives.add('arrived');
    room.c.click(MIDDLE);
    await settled();
    assert.equal(room.line(), 'From the AI.');
    assert.deepEqual(opened, ['tiles']);
});

test('through a story the brain talks each time the goal counts, and at no other time', () => {
    const says = (end) => ({text: 'x', replies: [{text: 'y', end: end}]});
    const at = (dialogue, ...done) => {
        const line = startLineOf(dialogue, {used: new Set(), objectives: new Set(done), activities: new Set(),
            rules: new Set(), items: new Set(), times: {}, now: 0});
        return [line, brainTalks(dialogue, line)];
    };
    // Two tasks end with this person's goal, the second after somebody else has been asked.
    const twice = {start: [{when: {objective: 'told'}, line: 'after'}, {when: {objective: 'asked'}, line: 'may-ask'},
        {when: {objective: 'found'}, line: 'waiting'}, {when: {objective: 'arrived'}, line: 'tiles'}, {line: 'hello'}],
    lines: {hello: says('Bye'), tiles: says('goal'), waiting: says('Bye'), 'may-ask': says('goal'), after: says('Bye')}};
    assert.deepEqual(at(twice), ['hello', false], 'too early');
    assert.deepEqual(at(twice, 'arrived'), ['tiles', true]);
    assert.deepEqual(at(twice, 'arrived', 'found'), ['waiting', false]);
    assert.deepEqual(at(twice, 'arrived', 'found', 'asked'), ['may-ask', true], 'the second talk');
    assert.deepEqual(at(twice, 'arrived', 'found', 'asked', 'told'), ['after', false]);
    // One whose usual opening leads to the goal, which the server would take at any time, held back until the way home.
    const home = {start: [{when: {objective: 'home'}, line: 'bye'}, {when: {not: {objective: 'seen'}}, line: 'not-now'},
        {line: 'back'}], lines: {bye: says('Bye'), 'not-now': says('Bye'), back: says('goal')}};
    assert.deepEqual(at(home), ['not-now', false], 'before the trip');
    assert.deepEqual(at(home, 'seen'), ['back', true], 'after it');
    assert.deepEqual(at(home, 'seen', 'home'), ['bye', false]);
});

test('the same in the list view', async() => {
    globalThis.vrroomTestStrings = {glitchagain: 'Sorry, what was that?', glitchstatic: 'Static'};
    const ai = glitching();
    const counted = [];
    const box = new El('div');
    const words = glitchWords();
    createListFree({box: box, load: () => Promise.resolve({createSource: () => ai.source}), config: {}, context: {},
        words: {thinking: '', send: 'Send', saybox: 'What you say', progress: 'Progress'}, glitchwords: words,
        onCounted: (name) => counted.push(name), onEnd: noop, onFail: assert.fail});
    await settled();
    const say = async(line) => {
        box.querySelector('textarea').value = line;
        box.querySelector('form').dispatchEvent({type: 'submit', preventDefault: noop});
        await settled();
    };
    await say('Is it on?');
    assert.equal(box.querySelector('p').textContent, ' Kzzt...');
    const again = box.querySelectorAll('button').find((button) => button.textContent === 'Sorry, what was that?');
    again.click();
    assert.equal(box.querySelector('p').textContent, 'The lamp is on.');
    await settled();
    assert.deepEqual(counted, ['ask-again']);
    assert.equal(box.querySelectorAll('button').length, 1, 'the button is gone');
    await say('And now?');
    await say('I like lamps.');
    assert.equal(box.querySelector('textarea').value, 'I like lamps.');
    assert.deepEqual(ai.asked, ['say Is it on?', 'repair ', 'say And now?', 'repair I like lamps.']);
});

test('a hint does not take the job away: once it can be read, the line before it stands there again (the pizza stall, 2026-12-23)',
        async() => {
    const JOB = 'Pull open three quarters, and take away one eighth.';
    const HINT = 'Turn the ring until no edge glows.';
    const run = async(work) => {
        const room = await roomOf([person('pia', [0, 0, -2])]);
        room.goal = true;
        room.hint = () => room.c.warn('pia', HINT, '', '', () => room.goal);
        room.c.warn('pia', JOB, '');
        room.frames(12000);
        await work(room);
        return room;
    };
    const back = await run((room) => {
        room.hint();
        room.frames(1000);
        assert.equal(room.line(), HINT);
        room.frames(12000);
    });
    assert.equal(back.line(), JOB);
    assert.deepEqual(back.said, ['Pia: ' + JOB, 'Pia: ' + HINT], 'shown again, not said again');
    assert.equal(back.c.isBusy('pia'), false, 'it has been read: what comes next does not wait for it');
    back.c.warn('pia', 'Five eighths!', '');
    assert.equal(back.line(), 'Five eighths!', 'at once');
    // The hint comes again later: the job after it, too.
    const twice = await run((room) => {
        room.hint();
        room.frames(20000);
        room.hint();
        room.frames(20000);
    });
    assert.equal(twice.line(), JOB);
    // The goal is reached meanwhile, or somebody has said something since: it does not come back.
    const reached = await run((room) => {
        room.hint();
        room.frames(500);
        room.goal = false;
        room.frames(12000);
    });
    assert.equal(reached.line(), HINT);
    const since = await run((room) => {
        room.hint();
        room.frames(500);
        room.c.warn('pia', 'Look behind you!', '');
        room.frames(20000);
    });
    assert.equal(since.line(), 'Look behind you!');
    // Closed by the student, the job or the hint: it stays closed.
    const closed = await run((room) => {
        room.c.close();
        room.hint();
        room.frames(12000);
    });
    assert.equal(closed.line(), HINT);
    const both = await run((room) => {
        room.hint();
        room.frames(500);
        room.c.close();
        room.frames(12000);
    });
    assert.equal(both.line(), '');
    // Closed because they walked off for a while: they had not done with it.
    const away = await run((room) => {
        room.feet = [0, 0, 9];
        room.frames(200);
        assert.equal(room.line(), '');
        room.feet = [0, 0, 0];
        room.frames(200);
        room.hint();
        room.frames(12000);
    });
    assert.equal(away.line(), JOB);
});

test('a hint said to somebody of the room: they look at each other for as long as it lasts, not while the job stands there again',
        async() => {
    const room = await roomOf([person('pia', [0, 0, -2]), person('otto', [1.5, 0, -2])]);
    room.c.warn('pia', 'Pull open three quarters.', '');
    room.frames(12000);
    const before = room.facing('pia');
    room.c.warn('pia', 'Otto, what would you do?', '', 'otto', () => true);
    room.frames(1500);
    const during = room.facing('pia');
    assert.ok(Math.abs(during - before) > 45, `turned to Otto: ${before}, ${during}`);
    room.frames(12000);
    assert.equal(room.line(), 'Pull open three quarters.');
    assert.ok(Math.abs(room.facing('pia') - before) < 5, `and back: ${room.facing('pia')}`);
});

test('a talk waits for an answer as long as it offers one: not a line nobody asked for, nor somebody\'s last words', async() => {
    const room = await roomOf([{id: 'kai', name: 'Kai', place: {position: [0, 0, -2]}, dialogue: {start: 'a', lines: {
        a: {text: 'Yes?', replies: [{text: 'Who are you?', next: 'b'}]}, b: {text: 'Kai.'}}}}]);
    assert.equal(room.c.isAsking(), false);
    room.c.warn('kai', 'Mind the step.');
    assert.equal(room.c.isAsking(), false, 'nobody asked for it');
    room.c.close();
    room.c.activate();
    assert.equal(room.c.isAsking(), true);
    room.replies()[0].click();
    assert.equal(room.c.isAsking(), false, 'nothing is left to answer');
});

test('bug: whoever has said their line stops talking and waits for the answer, though the bubble stays; a new line starts it again', async() => {
    const talk = {start: 'a', lines: {a: {text: 'Yes? What are you looking for?', replies: [{text: 'You.', next: 'b'},
        {text: 'Sorry?', next: 'a'}]}, b: {text: 'Me? Here I am.', replies: [{text: 'Bye', end: 'Bye'}]}}};
    const room = await roomOf([person('kai', [0, 0, -2], {dialogue: talk})]);
    room.c.click(MIDDLE);
    room.frames(500);
    assert.equal(room.talking.kai, true, 'while they say it');
    room.frames(6000);
    assert.equal(room.line(), 'Yes? What are you looking for?', 'it still stands there');
    assert.equal(room.talking.kai, false, 'said');
    room.replies()[1].click();
    room.frames(100);
    assert.equal(room.talking.kai, true, 'the same line again');
    room.frames(6000);
    room.replies()[0].click();
    room.frames(100);
    assert.equal(room.talking.kai, true, 'another line');
    room.frames(6000);
    assert.equal(room.talking.kai, false);
    room.c.close();
    room.c.warn('kai', 'Mind the step!');
    room.frames(100);
    assert.equal(room.talking.kai, true, 'a line nobody asked for');
    room.c.close();
    assert.equal(room.talking.kai, false, 'closed in the middle of it');
});

test('bug: somebody with a voice talks as long as it sounds: past the time the words take, and not after it', async() => {
    let sounds = true;
    const room = await roomOf([person('kai', [0, 0, -2])], () => ({voices: {line: () => (sounds = true), stop: noop, room: noop,
        free: noop, speaks: (who) => who === 'kai' && sounds}}));
    room.c.click(MIDDLE);
    room.frames(9000);
    assert.equal(room.talking.kai, true, 'a slow voice');
    sounds = false;
    room.frames(200);
    assert.equal(room.talking.kai, false, 'it has ended');
    // Nothing to hear after all (no recording, the sound off): the words take their time all the same.
    room.c.close();
    room.c.click(MIDDLE);
    room.frames(100);
    sounds = false;
    room.frames(200);
    assert.equal(room.talking.kai, true);
    room.frames(6000);
    assert.equal(room.talking.kai, false);
});

test('an AI that still writes its answer does not move its mouth; it does once the answer is there', async() => {
    let answer = null;
    const room = await roomOf([person('ada', [0, 0, -2], {brain: {type: 'free', module: 'x/ada', config: {}}})], () => ({
        brainContext: () => ({}), loadBrain: () => Promise.resolve({createSource: () => ({
            start: () => Promise.resolve({text: 'Hello, I am Ada. Ask me something.', done: false}),
            say: () => new Promise((resolve) => (answer = resolve))})})}));
    room.c.click(MIDDLE);
    await settled();
    room.frames(200);
    assert.equal(room.line(), 'Hello, I am Ada. Ask me something.');
    assert.equal(room.talking.ada, true);
    room.bubble.querySelector('textarea').value = 'What is this?';
    room.bubble.querySelector('form').dispatchEvent({type: 'submit', preventDefault: noop});
    await settled();
    room.frames(200);
    assert.equal(typeof answer, 'function', 'asked');
    assert.equal(room.talking.ada, false, 'it writes');
    answer({text: 'An engine.', done: false});
    await settled();
    room.frames(100);
    assert.equal(room.talking.ada, true);
});

test('bug: in a headset a character with a brain talks freely with whoever can be heard, else from the script', async() => {
    const brained = person('mika', [0, 0, -2], {brain: {name: 'x', module: 'x/y', config: {}}});
    const talkOf = async(heard, listens) => {
        const room = await roomOf([brained], {isXr: () => true, isHeard: () => heard, loadBrain: async() => ({createSource: () => ({
            start: async() => ({text: 'I am listening.'}), say: async() => ({text: 'Well.'}), close: noop,
            ...(listens ? {listen: async() => ''} : {})})})});
        room.c.click(MIDDLE);
        await settled();
        return room.line();
    };
    assert.equal(await talkOf(true, true), 'I am listening.');
    assert.equal(await talkOf(false, true), 'Yes?', 'no microphone');
    assert.equal(await talkOf(true, false), 'Yes?', 'no speech service');
});
