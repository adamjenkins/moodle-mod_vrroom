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
 * Tests of a question a room's person asks in their talk (vrroomruntime_builtin/talkquestion, characters, places, xrtalk): the
 * answers are the replies, the engine grades, and the talk goes on by right or wrong.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/talkquestion.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters, scriptedSource} = await import('../../runtime/builtin/amd/src/characters.js');
const {createTalkQuestions, saidOf} = await import('../../runtime/builtin/amd/src/talkquestion.js');
const {withDirections} = await import('../../runtime/builtin/amd/src/places.js');
const {brainTalks} = await import('../../runtime/builtin/amd/src/freetalk.js');
const {askInList} = await import('../../runtime/builtin/amd/src/listquestion.js');
const {readBubble} = await import('../../runtime/builtin/amd/src/xrtalk.js');

const noop = () => undefined;
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const ways = (right, wrong) => [{on: 'right', text: '', ...right}, {on: 'wrong', text: '', ...wrong}];
const TALK = {start: 'hello', lines: {
    hello: {text: 'I have a question for you.', replies: [{text: 'Go on.', next: 'gap'}]},
    gap: {text: 'How many tiles fit in the gap?', asks: 3, replies: ways({next: 'praise'}, {next: 'hint'})},
    praise: {text: 'You have a good eye.', replies: [{text: 'Thank you.', end: 'goal'}]},
    hint: {text: 'Count the short side first.', replies: [{text: 'Let me try again.', next: 'gap'}, {text: 'Later.', end: 'Later'}]},
}};

/** A stand-in for the student's questions: two answers, the first is right; one try, or as many as it takes. */
const questions = (more = {}) => {
    const q = {is: 'open', retry: false, asked: 0, sent: [], soon: [], ...more};
    return Object.assign(q, {
        prepare: (slot) => q.soon.push(slot),
        state: () => q.is,
        locked: () => 'First: Look at the floor.',
        ask: () => {
            q.asked++;
            return Promise.resolve(q.view || {text: 'Tiles in the gap?', choices: [{label: 'Four', response: {name: 'a', value: '0'}},
                {label: 'Five', response: {name: 'a', value: '1'}}]});
        },
        answer: (slot, response) => {
            q.sent.push([slot, response.value]);
            const right = response.value === '0';
            q.is = right || !q.retry ? (right ? 'right' : 'wrong') : 'open';
            return Promise.resolve({right: right, feedback: right ? 'Your answer is correct.' : 'Your answer is incorrect.',
                answer: 'The correct answer is: Four'});
        },
    });
};

const roomOf = async(q, dialogue = TALK, more = {}) => {
    document.activeElement = null;
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.4, -5);
    camera.updateMatrixWorld();
    const stage = new El('div');
    const room = {records: [], said: [], opened: [], now: 1000, stage: stage};
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => [0, 0, 0],
        announce: (text) => room.said.push(text), record: (id) => room.records.push(id), isXr: () => false, onPosts: noop,
        questions: q, openQuestion: (slot) => room.opened.push(slot),
        loadModel: () => Promise.resolve({createAvatar: () => ({group: new THREE.Group(), setPose: noop, update: noop, lookAt: noop,
            dispose: noop, setTalking: noop})}), ...more});
    c.setRoom(new THREE.Group(), {characters: [{id: 'lykon', name: 'Lykon', place: {position: [0, 0, -2]}, dialogue: dialogue}]});
    await settled();
    const bubble = stage.querySelector('.vrroom-npc-bubble');
    const part = (name) => bubble.querySelector('.vrroom-npc-' + name);
    room.bubble = bubble;
    room.open = () => !bubble.classList.contains('d-none');
    room.line = () => part('text').textContent;
    room.note = () => (part('note').classList.contains('d-none') ? '' : part('note').textContent);
    room.replies = () => part('replies').querySelectorAll('button').map((b) => b.textContent);
    room.press = async(index) => {
        part('replies').querySelectorAll('button')[index].click();
        await settled();
    };
    room.buttons = () => part('replies').querySelectorAll('button');
    room.frames = (ms) => {
        for (const end = room.now + ms; room.now < end;) {
            room.now += 50;
            c.update(0.05, room.now);
        }
    };
    room.talk = async() => {
        c.click({x: 0, y: 0});
        await settled();
    };
    room.c = c;
    return room;
};

test('the person asks in their own words, the answers are the replies, and a right one is praised', async() => {
    const q = questions();
    const room = await roomOf(q);
    await room.talk();
    assert.deepEqual([q.soon, q.asked], [[3], 0], 'made ready while the line before it is read');
    await room.press(0);
    assert.equal(room.line(), 'How many tiles fit in the gap?');
    assert.deepEqual(room.replies(), ['1. Four', '2. Five']);
    await room.press(0);
    assert.deepEqual(q.sent, [[3, '0']], 'sent to the engine, once');
    assert.equal(room.line(), 'You have a good eye.');
    assert.equal(room.note(), 'Your answer is correct.');
    assert.deepEqual(room.replies(), ['1. Thank you.']);
    await room.press(0);
    assert.deepEqual(room.records, ['lykon', 'lykon-goal']);
});

test('after a wrong one: another try is offered only while there is one', async() => {
    const once = await roomOf(questions());
    await once.talk();
    await once.press(0);
    await once.press(1);
    assert.equal(once.line(), 'Count the short side first.');
    assert.deepEqual(once.replies(), ['1. Later.'], 'one try: no way back to the question');
    const again = questions({retry: true});
    const room = await roomOf(again);
    await room.talk();
    await room.press(0);
    await room.press(1);
    assert.deepEqual(room.replies(), ['1. Let me try again.', '2. Later.']);
    await room.press(0);
    assert.deepEqual(room.replies(), ['1. Four', '2. Five']);
    assert.equal(room.note(), '', 'what was said of the last try is gone');
    await room.press(0);
    assert.equal(room.line(), 'You have a good eye.');
    assert.equal(again.asked, 2, 'the new try is fetched anew');
});

test('a question answered before is not asked again, and the way to it stays open', async() => {
    const q = questions({is: 'wrong'});
    const room = await roomOf(q);
    await room.talk();
    assert.deepEqual(room.replies(), ['1. Go on.']);
    await room.press(0);
    assert.equal(room.line(), 'Count the short side first.');
    assert.deepEqual(room.replies(), ['1. Later.']);
    assert.equal(q.asked, 0);
});

test('two questions that lead to each other, both answered, end instead of going round for ever', () => {
    const lines = {a: {text: 'A?', asks: 1, replies: ways({next: 'b'}, {next: 'b'})}, b: {text: 'B?', asks: 2, replies: ways({next: 'a'}, {next: 'a'})}};
    const turn = scriptedSource({start: 'a', lines: lines}, {asked: () => 'right'}).start();
    assert.deepEqual(turn.replies, []);
});

test('a locked question says what comes first, a preview offers both ways, and nothing is sent', async() => {
    const locked = await roomOf(questions({is: 'locked'}));
    await locked.talk();
    await locked.press(0);
    assert.equal(locked.note(), 'First: Look at the floor.');
    assert.deepEqual(locked.replies(), []);
    const q = questions({is: 'preview'});
    const room = await roomOf(q);
    await room.talk();
    await room.press(0);
    assert.equal(room.replies().length, 2);
    await room.press(1);
    assert.equal(room.line(), 'Count the short side first.');
    assert.deepEqual([q.asked, q.sent], [0, []]);
});

test('a question only the page can show opens there, and the talk goes on once it is answered', async() => {
    const q = questions({view: {text: 'Which picture?', choices: []}});
    const room = await roomOf(q);
    await room.talk();
    await room.press(0);
    assert.equal(room.replies().length, 1);
    await room.press(0);
    assert.deepEqual(room.opened, [3]);
    room.frames(1500);
    assert.equal(room.line(), 'How many tiles fit in the gap?');
    q.is = 'right';
    room.frames(1500);
    assert.equal(room.line(), 'You have a good eye.');
});

test('an answer that does not arrive can be given again; one pressed twice is sent once', async() => {
    const q = questions();
    const answer = q.answer;
    let fails = true;
    q.answer = (slot, response) => (fails ? Promise.reject(new Error('offline')) : answer(slot, response));
    const room = await roomOf(q);
    await room.talk();
    await room.press(0);
    await room.press(0);
    assert.equal(room.line(), 'How many tiles fit in the gap?');
    assert.ok(room.buttons().every((b) => !b.disabled));
    fails = false;
    const [button] = room.buttons();
    button.click();
    button.click();
    await settled();
    assert.equal(q.sent.length, 1);
});

test('a line without words of its own shows the question\'s, and a talk closed meanwhile stays closed', async() => {
    const lines = {...TALK.lines, gap: {...TALK.lines.gap, text: ''}};
    const room = await roomOf(questions(), {start: 'gap', lines: lines});
    await room.talk();
    assert.equal(room.line(), 'Tiles in the gap?');
    let arrive = null;
    const slow = questions();
    slow.ask = () => new Promise((resolve) => (arrive = resolve));
    const shut = await roomOf(slow, {start: 'gap', lines: TALK.lines});
    await shut.talk();
    shut.c.close();
    arrive({text: '', choices: [{label: 'Four', response: {}}]});
    await settled();
    assert.equal(shut.open(), false);
    assert.deepEqual(shut.replies(), []);
});

test('one who gives directions asks too, without "Where is...?" among the answers', () => {
    const words = {directions: ['Where is...?'], directionstake: []};
    const source = withDirections(scriptedSource({start: 'gap', lines: TALK.lines}, {asked: () => 'open'}),
        () => [{id: 'gate', name: 'The gate', words: 'behind you'}], words);
    const turn = source.start();
    assert.deepEqual([turn.asks, turn.replies], [3, []]);
    assert.deepEqual(source.answered(true).replies, ['Thank you.', 'Where is...?']);
});

test('a person whose talk asks a question keeps to the script there, AI or not', () => {
    assert.equal(brainTalks(TALK, 'hello'), false);
    assert.equal(brainTalks({start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'goal'}]}}}, 'a'), true);
});

test('a headset\'s panel has the question, its answers and what was said of the last one', async() => {
    const room = await roomOf(questions());
    await room.talk();
    await room.press(0);
    assert.deepEqual(readBubble(room.bubble).replies.map((r) => r.label), ['Four', 'Five']);
    readBubble(room.bubble).replies[0].press();
    await settled();
    assert.equal(readBubble(room.bubble).text, 'Your answer is correct.\nYou have a good eye.');
});

test('the student\'s attempt: right by the task\'s own measure, the last try counts, a preview has none', async() => {
    const events = [];
    const session = {preview: false, objectivedefs: [{id: 't', type: 'answer_question', slot: 3, pass_fraction: 0.5}, {id: 'u',
        type: 'answer_question', slot: 4}], allEvents: () => events, isSlotAnswered: (slot) => slot === 3 && events.length > 0,
    isSlotAvailable: (slot) => slot !== 9, lockedText: () => 'Not yet',
    getQuestionView: () => Promise.resolve({supported: true, multiple: false, questiontext: 'Q', choices: [{name: 'q1:1_answer',
        value: '2', label: 'Two'}]}),
    submitResponses: (slot, list) => Promise.resolve({answered: true, fraction: 0.5, html: '', list: list})};
    const q = createTalkQuestions(session);
    assert.deepEqual([q.state(3), q.state(9)], ['open', 'locked']);
    events.push({verb: 'answered', type: 'question', id: '3', fraction: 0}, {verb: 'answered', type: 'question', id: '3', fraction: 0.5});
    assert.equal(q.state(3), 'right');
    events.push({verb: 'answered', type: 'question', id: '3', fraction: 0.2});
    assert.equal(q.state(3), 'wrong');
    assert.deepEqual((await q.ask(4)).choices, [{label: 'Two', response: {name: 'q1:1_answer', value: '2'}}]);
    assert.equal((await q.answer(3, {name: 'a', value: '0'})).right, true);
    assert.equal((await q.answer(4, {name: 'a', value: '0'})).right, false, 'half right is not right without a pass mark');
    session.submitResponses = () => Promise.resolve({answered: false, fraction: null, html: ''});
    assert.equal((await q.answer(4, {name: 'a', value: ''})).right, null);
    session.preview = true;
    assert.equal(q.state(3), 'preview');
});

/** A question under a line of the list view. */
const listOf = (q) => {
    const list = {said: new El('p'), note: new El('p'), group: new El('div'), home: new El('button'), shown: 0, on: []};
    document.activeElement = list.home;
    list.asking = askInList(3, {questions: q, ...list, words: {right: 'R', wrong: 'W', failed: 'Again, please.'}, page: () => list.shown++,
        goOn: (right, result) => list.on.push([right, result ? result.feedback : ''])});
    list.labels = () => list.group.querySelectorAll('button').map((b) => b.textContent);
    return list;
};

test('in the list view the same: answers, one sending, a preview\'s two ways, a locked one\'s reason', async() => {
    const q = questions();
    const list = listOf(q);
    await settled();
    assert.deepEqual([list.said.textContent, list.labels()], ['Tiles in the gap?', ['Four', 'Five']]);
    const [first, second] = list.group.querySelectorAll('button');
    assert.equal(document.activeElement, first, 'the keyboard goes to the answers');
    second.click();
    first.click();
    await settled();
    assert.deepEqual([q.sent, list.on], [[[3, '1']], [[false, 'Your answer is incorrect.']]]);
    const preview = listOf(questions({is: 'preview'}));
    assert.deepEqual(preview.labels(), ['R', 'W']);
    assert.equal(listOf(questions({is: 'locked'})).note.textContent, 'First: Look at the floor.');
});

test('in the list view a question without plain answers is shown whole, and the talk goes on once', async() => {
    const q = questions({view: {text: 'Which picture?', choices: []}});
    const list = listOf(q);
    await settled();
    assert.equal(list.shown, 1);
    list.asking.check();
    assert.deepEqual(list.on, []);
    q.is = 'wrong';
    list.asking.check();
    list.asking.check();
    assert.deepEqual(list.on, [[false, '']]);
});

test('a question made ready is fetched once, anew for another try, and again after one that did not come', async() => {
    let calls = 0;
    let fails = false;
    const session = {preview: false, objectivedefs: [{type: 'answer_question', slot: 3}], allEvents: () => [], isSlotAnswered: () => false,
        isSlotAvailable: (slot) => slot === 3, getQuestionView: () => {
            calls++;
            return fails ? Promise.reject(new Error('offline')) : Promise.resolve({supported: true, multiple: false, choices: []});
        }, submitResponses: () => Promise.resolve({answered: true, fraction: 0, html: ''})};
    const q = createTalkQuestions(session);
    q.prepare(3);
    q.prepare(3);
    q.prepare(4);
    await q.ask(3);
    assert.equal(calls, 1, 'once, and not one that is locked');
    await q.answer(3, {name: 'a', value: '1'});
    await q.ask(3);
    assert.equal(calls, 2);
    await q.answer(3, {name: 'a', value: '1'});
    fails = true;
    q.prepare(3);
    await settled();
    fails = false;
    assert.ok(await q.ask(3));
    assert.equal(calls, 4);
});

test('the right answer is told after a wrong one, unless the person says it in the next line', () => {
    const answer = 'The correct answer is: Monos';
    assert.equal(saidOf({right: true, feedback: '', answer: answer}, 'Yes, he did.'), '', 'a right one needs no telling');
    assert.equal(saidOf({right: true, feedback: 'Well remembered.', answer: answer}, 'Yes.'), 'Well remembered.', 'what the teacher wrote stays');
    assert.equal(saidOf({right: false, feedback: '', answer: answer}, 'No. A foreign name: MONOS.'), '');
    assert.equal(saidOf({right: false, feedback: '', answer: answer}, 'No. Think again.'), answer);
    assert.equal(saidOf({right: false, feedback: 'Read it again.', answer: answer}, 'No.'), 'Read it again. ' + answer);
    assert.equal(saidOf({right: false, feedback: '', answer: 'Monos'}, 'No. Monos.'), 'Monos', 'words we cannot take apart are told');
    assert.equal(saidOf({right: false, feedback: '', answer: 'The correct answer is: a'}, 'Not that one.'), 'The correct answer is: a');
});
