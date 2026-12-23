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
 * What a character brain's goal does in the room (feasibility reading, 2026-12-22): the server records it, and the page
 * only read the state again, so no line, sound or way to another room came, meters stood still and "ending reached" stayed
 * false until a reload. The endings the server's state names are now events of the page too, each once.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/brainending.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element, page} from './support/page.mjs';

Object.assign(globalThis.window, {setInterval: () => 0, clearInterval: () => null});
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {loadBrain} = await import('../../runtime/builtin/amd/src/freetalk.js');
const {createListFree} = await import('../../runtime/builtin/amd/src/listfree.js');

const GRAPH = {
    schema: 'vrroom-graph/1',
    meters: [{id: 'bond', name: 'Bond', start: 0, min: 0, max: 10}],
    objectives: [{id: 'talk', type: 'interact', title: 'Talk', target: 'c-sam-goal', points: 1, required: true}],
    rules: [{id: 'r1', on: {on: 'event', verb: 'interacted', type: 'object', id: 'c-sam-goal'},
        actions: [{do: 'meter_add', meter: 'bond', amount: 3}, {do: 'say', text: 'Well done!'}]}],
};
const GOAL = {id: 'c-sam-goal', scene: 's1', t: 12};
const STATE = {state: 'inprogress', servertime: 1800000000, objectives: [], hidden: []};
const settle = async() => {
    for (let i = 0; i < 20; i++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
};

/**
 * A session whose server gives these states, one after another (the last again and again).
 *
 * @param {Object[]} answers
 * @param {Object} [config] More of the launch config.
 * @returns {Object} {session, effects: string[] (what the rules did)}
 */
const sessionWith = (answers, config = {}) => {
    const left = answers.slice();
    globalThis.vrroomTestCore = {call: () => [Promise.resolve(left.length > 1 ? left.shift() : left[0])]};
    const session = createSession({graph: GRAPH, cmid: 1, attemptid: 5, contextid: 1, preview: false, scenes: [{id: 's1'}],
        events: [], state: STATE, ...config});
    const effects = [];
    session.on((change) => (change.effects || []).forEach((effect) => effects.push(effect.do)));
    return {session, effects};
};

test('the goal the server recorded moves the meter, says its line and is an ending reached, once', async() => {
    const {session, effects} = sessionWith([{...STATE, serverendings: [GOAL]}]);
    assert.equal(session.conditionFacts().used.has('c-sam-goal'), false);
    await session.reconcile();
    assert.equal(session.conditionFacts().used.has('c-sam-goal'), true, 'ending reached');
    assert.equal(session.getMeters()[0].value, 3, 'the meter moved');
    assert.ok(effects.includes('say'), 'the line is said');
    const count = effects.length;
    await session.reconcile();
    assert.equal(effects.length, count, 'not a second time');
    assert.equal(session.getMeters()[0].value, 3);
});

test('an ending the page was opened with does nothing again', async() => {
    const {session, effects} = sessionWith([{...STATE, serverendings: [GOAL]}], {state: {...STATE, serverendings: [GOAL]},
        events: [{verb: 'interacted', type: 'object', id: 'c-sam-goal', scene: 's1', fraction: null, t: 12}]});
    await session.reconcile();
    assert.deepEqual(effects, []);
    assert.equal(session.getMeters()[0].value, 3);
});

test('an ending waits while something of the page is still on its way', async() => {
    const {session, effects} = sessionWith([{...STATE, serverendings: [GOAL]}]);
    session.pendingevents.push({event: {verb: 'interacted', type: 'object', id: 'c-sam', scene: 's1', fraction: null, t: 1,
        related: ''}, statementid: 'x'});
    await session.reconcile();
    assert.deepEqual(effects, []);
    session.confirmed.push(session.pendingevents.pop().event);
    await session.reconcile();
    assert.ok(effects.includes('say'));
});

test('a strategy the server counted moves its meter, once for each turn it was used on', async() => {
    const graph = {...GRAPH, rules: [{id: 'r2', once: false,
        on: {on: 'event', verb: 'interacted', type: 'object', id: 'c-sam-ask-again'},
        actions: [{'do': 'meter_add', meter: 'bond', amount: 1}]}]};
    const used = (related, t) => ({id: 'c-sam-ask-again', scene: 's1', t: t, related: related});
    const {session} = sessionWith([{...STATE, serverendings: [used('t7', 5)]},
        {...STATE, serverendings: [used('t7', 5), used('t9', 9)]}], {graph: graph});
    await session.brainCounted('c-sam', 'ask-again', 's1');
    assert.equal(session.getMeters()[0].value, 1);
    await session.brainCounted('c-sam', 'ask-again', 's1');
    assert.equal(session.getMeters()[0].value, 2);

    const preview = sessionWith([null], {graph: graph, preview: true, attemptid: 0, state: null}).session;
    await preview.brainCounted('c-sam', 'ask-again', 's1');
    await preview.brainCounted('c-sam', 'ask-again', 's1');
    assert.equal(preview.getMeters()[0].value, 2, 'a preview counts here');
});

test('in a preview the ending counts here, as a scripted one does', async() => {
    const {session, effects} = sessionWith([null], {preview: true, attemptid: 0, state: null});
    await session.brainEnded('c-sam-goal', 's1');
    assert.equal(session.getMeters()[0].value, 3);
    assert.ok(effects.includes('say'));
});

test('a goal the server refused: the student is told whose, until they talk to them again', async() => {
    const scenes = [{id: 's1', characters: [{id: 'c-sam', name: 'Sam', brain: {module: 'x/y'}}, {id: 'c-bo', name: 'Bo'}]}];
    const {session} = sessionWith([STATE], {scenes: scenes});
    const told = [];
    session.on((message) => message.type === 'refused' && told.push(message.name));
    const refuse = (id, accepted, error) => {
        const event = {verb: 'interacted', type: 'object', id: id, scene: 's1', fraction: null, t: 1, related: ''};
        session.pendingevents.push({event: event, statementid: id});
        return session.batchDone({batch: [{id: id}], accepted: accepted, error: error});
    };
    await refuse('c-sam-goal', [true], null);
    await refuse('c-bo-goal', [false], null);
    await refuse('c-sam', [false], null);
    assert.deepEqual(told, [], 'taken, no brain, or no ending');
    // A batch of one is refused as an error ("No statement can be processed").
    await refuse('c-sam-goal', null, {errorcode: 'nostatement'});
    assert.deepEqual(told, ['Sam']);
    session.queue = null;
    session.record('interacted', 'object', 'c-sam', 's1');
    session.record('interacted', 'object', 'c-sam', 's1');
    assert.deepEqual(told, ['Sam', ''], 'cleared once');
});

test('a brain\'s module that did not load is fetched again the next time', async() => {
    const forgotten = [];
    let works = false;
    globalThis.window.require = Object.assign((names, done, failed) => (works ? done({createSource: 1})
        : failed(Object.assign(new Error('Script error'), {requireModules: ['x/dep']}))), {undef: (name) => forgotten.push(name)});
    await assert.rejects(loadBrain('vrroomcharacter_x/y'));
    assert.deepEqual(forgotten.sort(), ['vrroomcharacter_x/y', 'x/dep']);
    works = true;
    assert.deepEqual(await loadBrain('vrroomcharacter_x/y'), {createSource: 1});
});

/**
 * A free conversation in the list with a source.
 *
 * @param {Object} source
 * @returns {Object} {box, ends, fails, form()}
 */
const inlist = async(source) => {
    page.reset();
    const box = element();
    const seen = {box: box, ends: [], fails: 0, form: () => box.children.find((child) => child.tag === 'form')};
    seen.talk = createListFree({box: box, load: () => Promise.resolve({createSource: () => source}), config: {},
        context: {characterid: 'c-sam'}, words: {thinking: 'Thinking', send: 'Send', saybox: 'Your words', progress: 'Progress'},
        onEnd: (ending) => seen.ends.push(ending), onFail: () => seen.fails++});
    await settle();
    return seen;
};

test('a student who uses the list talks with the AI there, to its goal', async() => {
    const said = [];
    const seen = await inlist({start: () => ({text: 'Laptops out, please.', progress: 0}), say: (line) => {
        said.push(line);
        return {text: 'Thank you.', progress: 1, done: 'goal'};
    }});
    assert.equal(seen.box.children[0].textContent, 'Laptops out, please.');
    const [saybox] = seen.form().children;
    saybox.value = 'Here it is.';
    seen.form().fire('submit', {preventDefault: () => null});
    await settle();
    assert.deepEqual(said, ['Here it is.']);
    assert.equal(seen.box.children[0].textContent, 'Thank you.');
    assert.deepEqual(seen.ends, ['goal']);
    assert.equal(seen.form(), undefined, 'nothing more to say');
});

test('the AI fails in the list: the script is asked to take over', async() => {
    const seen = await inlist({start: () => Promise.reject(new Error('no')), say: () => null});
    assert.equal(seen.fails, 1);
    assert.deepEqual(seen.ends, []);
});
