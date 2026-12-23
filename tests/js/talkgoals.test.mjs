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
 * Talks with a list of goals, the room's side (vrroomruntime_builtin/freetalk, characters, listfree): a turn's goals, hint and
 * over are checked; the bar counts the goals; the hint is the room's own notice, not the character's words; a talk that is over
 * without its goal records no ending; the list view does the same.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/talkgoals.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

globalThis.vrroomTestStrings = {charactergoals: '{met} of {total} goals', charactergoalsone: '{met} of {total} goal',
    characterhint: 'Hint: {hint}', characterthinking: 'Thinking', charactermoment: 'One moment, please.', characterask: 'Hint'};
const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {besideHint, bubbleCovers, createCharacters, placeBubble, TALK_HINT} =
    await import('../../runtime/builtin/amd/src/characters.js');
const {createFreeTalk, goalText, loadGoalWords, MAX_HINT, normaliseTurn} =
    await import('../../runtime/builtin/amd/src/freetalk.js');
const {createListFree} = await import('../../runtime/builtin/amd/src/listfree.js');
const {showStageNotice} = await import('../../runtime/builtin/amd/src/util.js');

const noop = () => undefined;
const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const words = await loadGoalWords((list) => Promise.resolve(list.map(({key}) => globalThis.vrroomTestStrings[key])));

test('a turn without goals is as it was; with them it carries what is right and nothing else', () => {
    const plain = {text: 'Hi', gesture: '', mood: '', progress: 0.5, done: false, listen: true};
    assert.deepEqual(normaliseTurn({text: 'Hi', progress: 0.5, done: false}), plain);
    assert.deepEqual(normaliseTurn({text: 'Hi', progress: 0.5, goals: {met: 2, total: 5}, hint: ' Say\n where. ', over: false}),
        {...plain, goals: {met: 2, total: 5}, hint: 'Say where.'});
    [null, 'x', 3, [], {}, {met: 1}, {met: -1, total: 3}, {met: 4, total: 3}, {met: 0, total: 0}, {met: 0.5, total: 3},
        {met: '1', total: '3'}, {met: NaN, total: 3}].forEach((goals) =>
        assert.deepEqual(normaliseTurn({text: 'Hi', progress: 0.5, goals: goals}), plain, JSON.stringify(goals)));
    [null, '', '  ', 7, {}, ['x']].forEach((hint) =>
        assert.deepEqual(normaliseTurn({text: 'Hi', progress: 0.5, hint: hint}), plain, JSON.stringify(hint)));
    ['true', 1, null].forEach((over) => assert.deepEqual(normaliseTurn({text: 'Hi', progress: 0.5, over: over}), plain));
    assert.equal(Array.from(normaliseTurn({text: 'Hi', hint: '😀'.repeat(MAX_HINT + 9)}).hint).length, MAX_HINT);
});

test('over is taken only without an ending, and takes no more lines', async() => {
    const over = normaliseTurn({text: 'Bye', over: true, listen: true, hint: 'Ask.', goals: {met: 1, total: 2}});
    assert.deepEqual([over.over, over.done, over.listen, over.hint], [true, false, false, undefined]);
    assert.equal('over' in normaliseTurn({text: 'Bye', over: true, done: 'goal'}), false);
    const turns = [];
    const talk = createFreeTalk({load: () => Promise.resolve({createSource: () => ({start: () => ({text: 'Bye', over: true}),
        say: () => assert.fail('it is over')})}), onTurn: (turn) => turns.push(turn), onFail: noop});
    talk.begin();
    await settled();
    assert.equal(turns.length, 1);
    assert.equal(talk.isDone(), true);
    assert.equal(talk.say('One more thing'), false);
});

test('the words count the goals', () => {
    assert.equal(goalText(words, {met: 2, total: 5}), '2 of 5 goals');
    assert.equal(goalText(words, {met: 0, total: 1}), '0 of 1 goal');
    assert.equal(goalText({}, {met: 2, total: 5}), '2 / 5', 'before the strings are there');
});

/**
 * A talk with an AI person in the 3D room, begun.
 *
 * @param {Object[]} turns The turns: the first opens the talk, each line said brings the next.
 * @param {Object} [more] What else the brain's source can do.
 * @returns {Promise<Object>} {c, part(name), say(text), ended, hints, dismiss(), bubble}
 */
const inroom = async(turns, more = {}) => {
    document.activeElement = null;
    const left = turns.slice();
    const next = () => Promise.resolve(left.shift());
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.4, -5);
    camera.updateMatrixWorld();
    const stage = new El('div');
    const room = {ended: [], hints: [], announced: []};
    room.c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => [0, 0, 0],
        announce: (text) => room.announced.push(text), record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => Promise.resolve({createAvatar: () => ({group: new THREE.Group(), setPose: noop, update: noop,
            lookAt: noop, dispose: noop, setTalking: noop})}),
        loadBrain: () => Promise.resolve({createSource: (config, context) => {
            room.context = context;
            return {start: next, say: next, ...more};
        }}),
        brainEnded: (id) => room.ended.push(id),
        hint: (text, dismissed) => {
            room.hints.push(text);
            room.dismiss = dismissed;
        }});
    room.c.setRoom(new THREE.Group(), {characters: [{id: 'sam', name: 'Sam', place: {position: [0, 0, -2]},
        brain: {name: 'ai', module: 'ai/source', config: {}}, dialogue: null}]});
    await settled();
    room.c.click({x: 0, y: 0});
    await settled();
    room.bubble = stage.querySelector('.vrroom-npc-bubble');
    room.part = (name) => room.bubble.querySelector('.vrroom-npc-' + name);
    room.shown = (name) => !room.part(name).classList.contains('d-none');
    room.news = () => room.bubble.querySelector('.visually-hidden').textContent;
    room.say = async(text) => {
        room.part('saybox').value = text;
        room.part('say').dispatchEvent({type: 'submit', preventDefault: noop});
        await settled();
    };
    return room;
};

test('the bubble counts the goals; one more is said and marked, the first turn and an equal count are not', async() => {
    const room = await inroom([{text: 'Hello.', progress: 0.9, goals: {met: 1, total: 4}}, {text: 'So?', goals: {met: 1, total: 4}},
        {text: 'A latte.', goals: {met: 2, total: 4}}, {text: 'Well.', progress: 0.75}]);
    const bar = room.part('progress').attributes;
    assert.deepEqual([bar['aria-valuenow'], bar['aria-valuetext'], room.part('goalcount').textContent],
        ['25', '1 of 4 goals', '1 of 4 goals']);
    assert.equal(room.shown('goalcount'), true);
    const marked = () => room.part('goals').classList.contains('vrroom-npc-goalmet');
    assert.deepEqual([room.news(), marked()], ['', false], 'met in an earlier talk');
    await room.say('Hm');
    assert.deepEqual([room.news(), marked()], ['', false]);
    await room.say('A latte, please');
    assert.deepEqual([room.news(), marked(), bar['aria-valuenow']], ['2 of 4 goals', true, '50']);
    await room.say('And?');
    assert.deepEqual([bar['aria-valuenow'], 'aria-valuetext' in bar, room.shown('goalcount'), marked()], ['75', false, false, false],
        'a turn without goals: its own progress');
    room.c.close();
});

test('the hint is given to the room, never put in the bubble, and goes with the next turn or as the talk closes', async() => {
    const goals = {met: 0, total: 2};
    const room = await inroom([{text: 'Hello.', goals: goals, hint: 'Ask what it costs.'}, {text: 'Yes?', goals: goals},
        {text: 'Hm.', goals: goals, hint: 'Say thanks.'}]);
    assert.deepEqual(room.hints, ['Hint: Ask what it costs.']);
    assert.equal(room.bubble.textContent.includes('Ask what it costs.'), false);
    assert.equal(room.c.speaking().hint, 'Hint: Ask what it costs.', 'for a headset');
    assert.deepEqual(room.announced, ['Sam: Hello.']);
    await room.say('Eh');
    assert.deepEqual(room.hints.slice(1), ['']);
    assert.equal(room.c.speaking().hint, '');
    await room.say('Eh');
    assert.equal(room.hints.at(-1), 'Hint: Say thanks.');
    room.c.close();
    assert.equal(room.hints.at(-1), '');
    assert.equal(room.hints.length, 4);
});

test('a hint the student closes is gone, and the keyboard is back in the text box', async() => {
    const room = await inroom([{text: 'Hello.', hint: 'Ask what it costs.'}]);
    document.activeElement = null;
    room.dismiss();
    assert.equal(document.activeElement, room.part('saybox'));
    assert.equal(room.c.speaking().hint, '');
    room.c.close();
    assert.equal(room.hints.length, 1, 'nothing left to take away');
});

test('over: Continue in place of the text box, and closing records no ending; a goal still does', async() => {
    const last = async(turn) => {
        const room = await inroom([{text: 'Hello.', goals: {met: 0, total: 1}}, turn]);
        await room.say('Bye');
        assert.deepEqual([room.shown('say'), room.shown('continue')], [false, true]);
        assert.equal(document.activeElement, room.part('continue'));
        room.part('continue').click();
        assert.equal(room.bubble.classList.contains('d-none'), true);
        return room.ended;
    };
    assert.deepEqual(await last({text: 'I must go.', goals: {met: 0, total: 1}, over: true}), []);
    assert.deepEqual(await last({text: 'Thanks!', goals: {met: 1, total: 1}, done: 'goal'}), ['sam-goal']);
});

test('the bubble keeps off the hint: under it on a phone, over it at the foot of a narrow room', () => {
    const phone = {width: 360, height: 640};
    const top = {left: 16, top: 124, right: 344, bottom: 244};
    const fits = (stage, hint, height) => {
        const {room, most} = besideHint(stage, 344, hint);
        const size = {width: 344, height: Math.min(height, most)};
        const at = placeBubble({x: 180, y: 150, behind: false}, size, room, [hint], null);
        assert.equal(bubbleCovers(at, size, hint), false);
        assert.ok(at.top <= stage.height && at.top - size.height >= 0, JSON.stringify(at));
        return size.height;
    };
    assert.equal(fits(phone, top, 260), 260, 'the text box and all');
    assert.equal(fits(phone, top, 500), 380);
    assert.equal(fits({width: 700, height: 500}, {left: 110, top: 400, right: 590, bottom: 484}, 500), 384);
    assert.deepEqual(besideHint(phone, 344, null), {room: phone, most: null});
    // A wide stage with a long hint at the foot: over it, for the speaker's head stands at its side.
    const wide = {width: 1458, height: 675};
    const foot = besideHint(wide, 352, {left: 880, top: 560, right: 1430, bottom: 660});
    assert.ok(foot.room.height <= 560, String(foot.room.height));
    assert.equal(foot.most, null, 'as tall as it is');
    assert.deepEqual(besideHint(wide, 352, {left: 489, top: 8, right: 969, bottom: 90}), {room: wide, most: null});
});

test('a notice\'s cross says that it was pressed; taken away by the room it says nothing', () => {
    const host = new El('div');
    const root = {querySelector: (what) => (what.includes('vrroom-notices') ? host : null)};
    let pressed = 0;
    const show = () => showStageNotice(root, 'Hint: Ask.', {key: TALK_HINT, level: 'info', onDismiss: () => pressed++});
    show().close();
    assert.deepEqual([host.kids.length, pressed], [0, 0]);
    show();
    assert.equal(host.textContent, 'Hint: Ask.');
    host.querySelector('button').on.click({preventDefault: noop});
    assert.deepEqual([host.kids.length, pressed], [0, 1]);
});

/**
 * A talk in the list view, begun.
 *
 * @param {Object[]} turns As inroom()'s.
 * @param {Object} [more] As inroom()'s.
 * @returns {Promise<Object>} {box, part(name), say(text), ends, over}
 */
const inlist = async(turns, more = {}) => {
    const left = turns.slice();
    const next = () => Promise.resolve(left.shift());
    const list = {box: new El('div'), ends: [], over: 0};
    createListFree({box: list.box, load: () => Promise.resolve({createSource: (config, context) => {
        list.context = context;
        return {start: next, say: next, ...more};
    }}), config: {}, context: {}, words: {ask: 'Hint', thinking: 'Thinking', moment: 'One moment, please.', send: 'Send', saybox: 'Words', progress: 'Progress', close: 'Close', ...words},
        onEnd: (ending) => list.ends.push(ending), onOver: () => list.over++, onFail: (error) => assert.fail(error)});
    await settled();
    list.part = (what) => list.box.querySelector(what);
    list.say = async(text) => {
        list.part('textarea').value = text;
        list.part('form').dispatchEvent({type: 'submit', preventDefault: noop});
        await settled();
    };
    return list;
};

test('the list view counts the goals, shows the hint until the next turn or its cross, and over records nothing', async() => {
    const list = await inlist([{text: 'Hello.', goals: {met: 0, total: 3}, hint: 'Ask what it costs.'},
        {text: 'Three euros.', goals: {met: 1, total: 3}}, {text: 'Hm?', goals: {met: 1, total: 3}, hint: 'Say thanks.'},
        {text: 'I must go.', goals: {met: 1, total: 3}, over: true}]);
    const bar = list.part('.progress').attributes;
    assert.deepEqual([bar['aria-valuetext'], list.part('.vrroom-list-goalcount').textContent], ['0 of 3 goals', '0 of 3 goals']);
    assert.equal(list.part('.vrroom-list-hint').textContent, 'Hint: Ask what it costs.');
    assert.equal(list.part('.btn-close').attributes['aria-label'], 'Close');
    await list.say('How much?');
    assert.equal(list.part('.vrroom-list-hint'), null);
    assert.deepEqual([bar['aria-valuenow'], bar['aria-valuetext']], ['33', '1 of 3 goals']);
    await list.say('Eh');
    assert.equal(list.part('.vrroom-list-hint').textContent, 'Hint: Say thanks.');
    list.part('.btn-close').click();
    assert.equal(list.part('.vrroom-list-hint'), null);
    assert.equal(document.activeElement, list.part('textarea'));
    await list.say('Eh');
    assert.deepEqual([list.part('form'), list.ends, list.over], [null, [], 1]);
});

test('the list view without goals is as it was', async() => {
    const list = await inlist([{text: 'Hello.', progress: 0.5}, {text: 'Bye.', progress: 1, done: 'goal'}]);
    assert.equal(list.part('.vrroom-list-goalcount').classList.contains('d-none'), true);
    assert.equal(list.part('.progress').attributes['aria-valuenow'], '50');
    await list.say('Here');
    assert.deepEqual([list.ends, list.over], [['goal'], 0]);
});

/**
 * A line said to somebody while others are before one: the brain's source tells of it at these seconds.
 *
 * @param {Object} t The test's context.
 * @param {Object} talk inroom()'s or inlist()'s.
 * @param {number[]} seconds After the line was said.
 * @param {Function} look Called after each.
 */
const queue = async(t, talk, seconds, look) => {
    const from = 1e12;
    let now = from;
    const mocked = t.mock.method(Date, 'now', () => now);
    await talk.say('A latte, please');
    seconds.forEach((s) => {
        now = from + s * 1000;
        talk.context.waiting();
        look(s);
    });
    mocked.mock.restore();
};

test('others are first: the person asks for a moment after some 8 seconds, once, and the answer takes its place', async(t) => {
    let answer = null;
    const room = await inroom([{text: 'Hello.'}, new Promise((resolve) => {
        answer = resolve;
    })]);
    assert.equal(typeof room.context.waiting, 'function');
    const seen = [];
    await queue(t, room, [5, 7, 9, 11], () => seen.push(room.part('text').textContent));
    assert.deepEqual(seen, ['Hello.', 'Hello.', 'One moment, please.', 'One moment, please.']);
    assert.deepEqual(room.announced, ['Sam: Hello.', 'Sam: One moment, please.'], 'said to a screen reader once');
    assert.equal(room.part('status').textContent, 'Thinking', 'the usual sign stays');
    answer({text: 'Here you are.'});
    await settled();
    assert.equal(room.part('text').textContent, 'Here you are.');
    room.context.waiting();
    assert.equal(room.part('text').textContent, 'Here you are.', 'nobody waits any more');
    room.c.close();
});

test('others are first, in the list view: the same words, where the person\'s words stand', async(t) => {
    let answer = null;
    const list = await inlist([{text: 'Hello.'}, new Promise((resolve) => {
        answer = resolve;
    })]);
    assert.equal(typeof list.context.waiting, 'function');
    const seen = [];
    await queue(t, list, [6, 9], () => seen.push(list.box.textContent.includes('One moment, please.')));
    assert.deepEqual(seen, [false, true]);
    assert.ok(list.box.textContent.includes('Thinking'));
    answer({text: 'Here you are.'});
    await settled();
    assert.equal(list.box.textContent.includes('One moment, please.'), false);
});

test('Hint, in the room: a button the keyboard reaches; the person goes on, with nothing said by the student and no notice', async() => {
    let asked = 0;
    const hint = () => {
        asked++;
        return Promise.resolve({text: 'My hands are shaking.', goals: {met: 0, total: 2}});
    };
    const room = await inroom([{text: 'Hello.', goals: {met: 0, total: 2}}, {text: 'Bye.', done: 'goal'}], {hint: hint});
    assert.deepEqual([room.shown('ask'), room.part('ask').textContent, room.part('ask').type], [true, 'Hint', 'button']);
    room.part('saybox').value = 'I am';
    room.part('ask').click();
    room.part('ask').click();
    await settled();
    assert.equal(asked, 1, 'not while the person answers');
    assert.equal(room.part('text').textContent, 'My hands are shaking.');
    assert.equal(room.part('saybox').value, 'I am', 'what they had begun stays');
    assert.deepEqual(room.hints, []);
    await room.say('Bye');
    assert.equal(room.shown('ask'), false);
    room.c.close();
});

test('Hint, in the list view; and no button where the activity has none', async() => {
    const list = await inlist([{text: 'Hello.'}], {hint: () => Promise.resolve({text: 'Look at me.'})});
    const button = list.part('.vrroom-list-ask');
    assert.deepEqual([button.textContent, button.type], ['Hint', 'button']);
    button.click();
    await settled();
    assert.ok(list.box.textContent.includes('Look at me.'));
    const without = await inlist([{text: 'Hello.'}]);
    assert.equal(without.part('.vrroom-list-ask'), null);
    const room = await inroom([{text: 'Hello.'}]);
    assert.equal(room.shown('ask'), false);
    room.c.close();
});

/**
 * A talk with a clock of the test's own.
 *
 * @param {Object} more What the source can do, beside start and say.
 * @param {Object} options More for createFreeTalk().
 * @returns {Promise<Object>} {talk, texts, pass(ms)}
 */
const clocked = async(more, options = {}) => {
    let now = 0;
    let id = 0;
    const due = new Map();
    const timers = {setTimeout: (fn, ms) => {
        due.set(++id, {at: now + ms, fn: fn});
        return id;
    }, clearTimeout: (which) => due.delete(which)};
    const texts = [];
    const talk = createFreeTalk({load: () => Promise.resolve({createSource: () => ({start: () => ({text: 'Hello.'}),
        say: () => ({text: 'Hm.'}), ...more})}), onTurn: (turn) => texts.push(turn.text), onFail: assert.fail, timers: timers, ...options});
    talk.begin();
    await settled();
    return {talk: talk, texts: texts, pass: async(ms) => {
        now += ms;
        Array.from(due).filter(([, one]) => one.at <= now).forEach(([which, one]) => {
            due.delete(which);
            one.fn();
        });
        await settled();
    }};
};

test('a silence of 25 seconds: the person goes on once, and again only after the student has spoken', async() => {
    let went = 0;
    const {talk, texts, pass} = await clocked({goOn: () => ({text: 'Line ' + (++went)})});
    await pass(24000);
    assert.deepEqual(texts, ['Hello.']);
    talk.stir();
    await pass(24000);
    assert.deepEqual(texts, ['Hello.'], 'they are typing');
    await pass(1000);
    assert.deepEqual(texts, ['Hello.', 'Line 1']);
    await pass(60000);
    assert.equal(went, 1);
    talk.say('Oh');
    await settled();
    await pass(25000);
    assert.deepEqual(texts, ['Hello.', 'Line 1', 'Hm.', 'Line 2']);
    talk.close();
});

test('no silence while a line is begun, the person speaks or the student records; nothing left to say changes nothing', async() => {
    let writing = true;
    let went = 0;
    let quiet = null;
    const more = {goOn: () => {
        went++;
        return {text: ''};
    }, speak: () => new Promise((resolve) => {
        quiet = resolve;
    }), listen: () => new Promise(noop)};
    const {talk, texts, pass} = await clocked(more, {writing: () => writing});
    await pass(25000);
    assert.equal(went, 0, 'a line stands in the box');
    writing = false;
    talk.speak({text: 'Hello.'});
    await pass(20000);
    quiet();
    await settled();
    await pass(24000);
    assert.equal(went, 0, 'counted from the end of the voice');
    talk.listen().catch(noop);
    await pass(30000);
    assert.equal(went, 0, 'recording');
    const second = await clocked(more);
    await second.pass(25000);
    assert.deepEqual([went, second.texts, texts], [1, ['Hello.'], ['Hello.']]);
    await clocked({goOn: () => Promise.reject(new Error('gone'))}).then((third) => third.pass(25000));
});
