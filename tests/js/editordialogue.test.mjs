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
 * Tests of the room editor's conversation form helpers (mod_vrroom/editor_dialogue): the lines' order, adding and
 * removing lines, endings by the teacher's names, lines no reply leads to, what the server would refuse, and the task
 * targets a scene's people give.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editordialogue.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {forgetPlaces, normalise, order, lineTitle, endingId, endingName, addLine, removeLine, countedNames, endings, unreachable, problems, targets,
    isSilent, putStops, saved, setAsks, clearAsks, forgetQuestion,
    MAX_LINES} from '../../amd/src/editor_dialogue-lazy.js';

const checkin = () => normalise({start: 'a', lines: {
    a: {text: 'Where are you flying?', gesture: 'wave', replies: [{text: 'Paris', next: 'b'}, {text: 'Nowhere', end: 'Not_flying'}]},
    b: {text: 'Passport, please.', replies: [{text: 'Here', end: 'Checked_in'}]},
}});

test('a one-line person stays a one-line person; a missing dialogue gets a first line', () => {
    const one = normalise({start: 'a', lines: {a: {text: 'Hello'}}});
    assert.deepEqual(one, {start: 'a', lines: {a: {text: 'Hello'}}});
    assert.deepEqual(normalise(null, 'Hi'), {start: 'a', lines: {a: {text: 'Hi'}}});
    assert.deepEqual(endings(one), []);
});

test('lines are listed first line first, titled by number and first words', () => {
    const d = checkin();
    assert.deepEqual(order(d), ['a', 'b']);
    assert.equal(lineTitle(d, 'b'), '2. Passport, please.');
    assert.equal(lineTitle(normalise({start: 'a', lines: {a: {text: 'x'.repeat(60)}}}), 'a'), `1. ${'x'.repeat(39)}…`);
});

test('endings are named in plain words and stored as ids', () => {
    assert.equal(endingId('  Checked in '), 'Checked_in');
    assert.equal(endingId('No passport!'), 'No_passport');
    assert.equal(endingId('***'), '');
    assert.equal(endingName('Checked_in'), 'Checked in');
    assert.deepEqual(endings(checkin()), ['Not_flying', 'Checked_in']);
});

test('adding and removing lines: a removed line\'s replies end the conversation instead; the first line stays', () => {
    const d = checkin();
    const id = addLine(d, '');
    assert.equal(id, 'l3');
    assert.deepEqual(unreachable(d), ['l3']);
    assert.ok(problems(d).some((p) => p.line === 'l3' && p.problem === 'text'));
    assert.equal(removeLine(d, 'a'), false);
    assert.equal(removeLine(d, 'b'), true);
    assert.deepEqual(d.lines.a.replies[0], {text: 'Paris', end: 'End'});
    while (addLine(d, 'more')) {
        // Fill up to the limit.
    }
    assert.equal(Object.keys(d.lines).length, MAX_LINES);
    assert.equal(addLine(d, 'one too many'), '');
});

test('what the server would refuse is found before saving', () => {
    const d = checkin();
    d.lines.a.replies[1].end = 'bad ending';
    d.lines.b.replies[0].text = '';
    d.lines.a.replies[0].next = 'gone';
    assert.deepEqual(problems(d).map((p) => `${p.line}.${p.reply}.${p.problem}`).sort(),
        ['a.0.next', 'a.1.ending', 'b.0.text']);
    assert.deepEqual(problems(checkin()), []);
});

test('task targets: each person who talks, and each of their endings by name', () => {
    const people = [{id: 'c-1', name: 'Check-in agent', dialogue: checkin()},
        {id: 'c-2', name: 'Porter', dialogue: {start: 'a', lines: {a: {text: 'Hello'}}}},
        {id: 'c-3', name: 'Jogger', passing: 'Bye!'}];
    assert.deepEqual(targets(people).map((t) => [t.value, t.label]), [
        ['c-1', 'Check-in agent'], ['c-1-Not_flying', 'Check-in agent: Not flying'],
        ['c-1-Checked_in', 'Check-in agent: Checked in'], ['c-2', 'Porter']]);
});

test('task targets: a person who talks with the AI offers goal and effort, once each', () => {
    // And what the AI's conversation may count while it goes on.
    const strategies = ['c-1-ask-again', 'c-1-slower', 'c-1-not-understood'];
    const scripted = {start: 'a', lines: {a: {text: 'Hello', replies: [{text: 'Bye', end: 'goal'}]}}};
    assert.deepEqual(targets([{id: 'c-1', name: 'Ann', ai: {enabled: true}, dialogue: checkin()}]).map((t) => t.value), [
        'c-1', 'c-1-Not_flying', 'c-1-Checked_in', 'c-1-goal', 'c-1-effort', ...strategies]);
    assert.deepEqual(targets([{id: 'c-1', name: 'Ann', ai: {enabled: true}, dialogue: scripted}]).map((t) => t.value),
        ['c-1', 'c-1-goal', 'c-1-effort', ...strategies], 'a scripted goal is not offered twice');
    assert.deepEqual(targets([{id: 'c-1', name: 'Ann', ai: {enabled: false}, dialogue: checkin()}]).map((t) => t.value),
        ['c-1', 'c-1-Not_flying', 'c-1-Checked_in'], 'the AI switched off: the script only');
});

test('a start chosen by condition survives the form: kept, shown from its last entry, its lines kept', () => {
    // The airport's security officer (2026-12-14): asks for a boarding pass until the student has checked in.
    const starts = [{when: {ending: 'checkin-Checked_in'}, line: 'hello'}, {line: 'no_pass'}];
    const d = normalise({start: starts, lines: {
        hello: {text: 'Any liquids?', replies: [{text: 'No', end: 'Through_security'}]},
        no_pass: {text: 'Boarding pass, please.', replies: [{text: 'I have none', end: 'Check_in_first'}]},
    }});
    assert.deepEqual(d.starts, starts, 'the list is kept');
    assert.equal(d.start, 'no_pass', 'the form opens on the line that holds when nothing else does');
    assert.equal(removeLine(d, 'hello'), false, 'a line a start names is not removed');
    assert.deepEqual(unreachable(d), [], 'every start\'s line is reached');
    const kept = saved(d);
    assert.deepEqual(kept.start, starts, 'saved with its starts');
    assert.equal('starts' in kept, false);
    assert.deepEqual(saved(normalise({start: 'a', lines: {a: {text: 'Hi'}}})), {start: 'a', lines: {a: {text: 'Hi'}}});
});

test('a thing taken out of the room: no line points at it or leads there, and the lines keep their words', () => {
    const lines = {a: {text: 'There.', gesture: 'point', point: 'vase', lead: true}, b: {text: 'Here.', point: [1, 2, 3]},
        c: {text: 'That.', gesture: 'point', point: 'lamp'}};
    const scene = {characters: [{id: 'x', dialogue: {start: 'a', lines}}], places: [{id: 'vase', name: 'Vase'}, {id: 'lamp'}]};
    forgetPlaces([scene, null, {}], ['vase']);
    assert.deepEqual(lines, {a: {text: 'There.', gesture: 'point'}, b: {text: 'Here.', point: [1, 2, 3]},
        c: {text: 'That.', gesture: 'point', point: 'lamp'}});
    assert.deepEqual(scene.places, [{id: 'lamp'}]);
});

test('silent: no conversation, and no AI that talks', () => {
    assert.equal(isSilent({id: 'x'}), true);
    assert.equal(isSilent({id: 'x', dialogue: null, ai: {enabled: false}}), true);
    assert.equal(isSilent({id: 'x', ai: {enabled: true}}), false);
    assert.equal(isSilent({id: 'x', dialogue: {start: 'a', lines: {a: {text: 'Hi'}}}}), false);
});

test('a thing taken out of the room: no walker looks at it, and what they do there stays', () => {
    const routine = (stops) => ({kind: 'patrol', points: [[0, 0, 0], [1, 0, 0], [2, 0, 0]], stops});
    const scene = {characters: [{id: 'x', routine: routine([{look: 'lamp'}, {do: 'reach', look: 'vase'}, {look: 'vase'}])},
        {id: 'y', routine: routine([{look: 'vase'}])}, {id: 'z', routine: routine([null, {look: [1, 2, 3]}])}, {id: 'w'}]};
    forgetPlaces([scene], ['vase']);
    assert.deepEqual(scene.characters.map((c) => (c.routine || {}).stops),
        [[{look: 'lamp'}, {do: 'reach'}], undefined, [null, {look: [1, 2, 3]}], undefined]);
});

test('the stops of a round: an empty one is null, none after the last that says something', () => {
    const routine = {};
    putStops(routine, [{}, {pause: 0}, null, {}]);
    assert.deepEqual(routine, {stops: [null, {pause: 0}]});
    putStops(routine, [{}, null]);
    assert.deepEqual(routine, {});
});

test('a line that comes through wrong and a reply that counts are kept by the form; a reply made an ending counts nothing', () => {
    const d = normalise({start: 'a', lines: {
        a: {text: 'Hello.', glitch: {kind: 'language', text: 'Salve.', lang: 'la'}, replies: [
            {text: 'Slower?', next: 'b', counts: 'slower'}, {text: 'Bye', end: 'Bye'}]},
        b: {text: 'Hel - lo.', glitch: {kind: 'static', text: ' '}}}});
    assert.deepEqual(saved(d).lines.a, {text: 'Hello.', glitch: {kind: 'language', text: 'Salve.', lang: 'la'}, replies: [
        {text: 'Slower?', next: 'b', counts: 'slower'}, {text: 'Bye', end: 'Bye'}]});
    assert.deepEqual(problems(d), [{line: 'b', reply: -1, problem: 'glitch'}]);
    assert.deepEqual(countedNames({dialogue: d}), ['ask-again', 'slower']);
    assert.deepEqual(targets([{id: 'c-1', name: 'Ann', dialogue: d}]).map((t) => t.value),
        ['c-1', 'c-1-Bye', 'c-1-ask-again', 'c-1-slower']);
    removeLine(d, 'b');
    assert.deepEqual(saved(d).lines.a.replies[0], {text: 'Slower?', end: 'End'});
});

/**
 * A conversation whose first line asks question 3.
 *
 * @returns {Object}
 */
const asking = () => ({start: 'a', lines: {
    a: {text: '', asks: 3, replies: [{on: 'right', text: '', next: 'b'}, {on: 'wrong', text: '', end: 'Try_later'}]},
    b: {text: 'Well done.'},
}});

test('a line that asks a question is kept by the form, and nothing is wrong with its empty texts', () => {
    const d = normalise(asking());
    assert.deepEqual(saved(d), asking());
    assert.deepEqual(problems(d), []);
    assert.deepEqual(problems(d, [1, 3]), []);
    assert.deepEqual(problems(d, [1]), [{line: 'a', reply: -1, problem: 'asks'}], 'its question is not in the activity');
    assert.deepEqual(unreachable(d), []);
    assert.deepEqual(endings(d), ['Try_later']);
});

test('a line that asks always has its two ways on: a missing one leads nowhere and is reported', () => {
    const source = asking();
    source.lines.a.glitch = {kind: 'fast', text: 'x'};
    source.lines.a.replies = [{on: 'wrong', text: 'No', next: 'b', counts: 'slower'}, {text: 'Hello', end: 'Bye'}];
    const d = normalise(source);
    assert.deepEqual(d.lines.a, {text: '', asks: 3, replies: [{on: 'right', text: '', next: ''},
        {on: 'wrong', text: '', next: 'b'}]});
    assert.deepEqual(problems(d, [3]), [{line: 'a', reply: 0, problem: 'way'}]);
});

test('a line is made to ask, keeps where its first two replies led, and is made an ordinary line again', () => {
    const d = checkin();
    d.lines.a.glitch = {kind: 'fast', text: 'x'};
    assert.equal(setAsks(d, 'a', 2), true);
    assert.deepEqual(d.lines.a, {text: 'Where are you flying?', gesture: 'wave', asks: 2,
        replies: [{on: 'right', text: '', next: 'b'}, {on: 'wrong', text: '', end: 'Not_flying'}]});
    assert.equal(setAsks(d, 'a', 5), true);
    assert.equal(d.lines.a.asks, 5);
    assert.equal(d.lines.a.replies[0].next, 'b', 'another question keeps the ways on');
    assert.equal(setAsks(d, 'b', 2), true);
    assert.deepEqual(problems(d, [2, 5]), [{line: 'b', reply: 1, problem: 'way'}], 'one reply gives one way on');
    assert.equal(setAsks(d, 'a', 0), false);
    assert.equal(setAsks(d, 'gone', 2), false);
    assert.equal(clearAsks(d, 'a'), true);
    assert.deepEqual(d.lines.a, {text: 'Where are you flying?', gesture: 'wave'});
    assert.equal(clearAsks(d, 'a'), false);
});

test('a line removed after a question: that way on ends the conversation, still as the way for a right answer', () => {
    const d = normalise(asking());
    assert.equal(removeLine(d, 'b'), true);
    assert.deepEqual(d.lines.a.replies[0], {on: 'right', text: '', end: 'End'});
    assert.deepEqual(problems(d, [3]), []);
});

test('a question taken out of the activity: the lines that asked it are ordinary lines, the others still ask', async() => {
    const other = asking();
    other.lines.a.asks = 4;
    const scenes = () => [{characters: [{id: 'x', dialogue: asking()}, {id: 'y', dialogue: other}, {id: 'z'}]}, null, {}];
    const plain = {start: 'a', lines: {a: {text: ''}, b: {text: 'Well done.'}}};
    const alone = scenes();
    forgetQuestion(alone, 3);
    assert.deepEqual(alone[0].characters.map((c) => c.dialogue), [plain, other, undefined]);
    // And as the logic editor does it when the question's task is removed.
    const {removeSlot} = await import('mod_vrroom/editor_logic-lazy');
    const draft = {graph: {objectives: [], rules: []}, bindings: [{slot: 3}, {slot: 4}], scenes: scenes()};
    removeSlot(draft, 3);
    assert.deepEqual(draft.bindings, [{slot: 4}]);
    assert.deepEqual(draft.scenes[0].characters.map((c) => c.dialogue), [plain, other, undefined]);
});
