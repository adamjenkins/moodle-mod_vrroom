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
 * A guide's reply "What should I do now?" (runtime/builtin/amd/src/guide.js): the next open main task, where it is, and the
 * scripted conversation beneath left as it was.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {answerOf, nextTask, withGuide} from '../../runtime/builtin/amd/src/guide.js';
import {withDirections} from '../../runtime/builtin/amd/src/places.js';
import {scriptedSource} from '../../runtime/builtin/amd/src/characters.js';

const WORDS = {guideask: 'What now?', guidenext: 'Next: {title}.', guidenextat: 'Next: {title}. {name}: {words}.',
    guidenextroom: 'Next: {title}. In {place}.', guidenextwith: 'Next: {title}. Go to: {name}.',
    directions: 'Where is…?', directionsask: 'What?', directionsnone: 'Never mind.', directionsanswer: '{name}: {words}.'};
// Milan (cm 1712, the owner's attempt, 2026-12-23).
const SCENES = [{id: 'milan', name: 'Milan', characters: [{id: 'kuba-milan', name: 'Kuba'}, {id: 'leonardo', name: 'Leonardo'}],
    interactables: [{id: 'study-table', name: 'The study table'}], zones: [{id: 'supper', name: 'The supper'}]},
{id: 'lab', name: 'Kuba\'s lab', characters: [{id: 'kuba-lab', name: 'Kuba'}]}];
const GRAPH = {objectives: [{id: 'side', required: false, title: 'A side task', target: 'study-table'},
    {id: 'plan', required: true, title: 'Join the supper', zone: 'supper'},
    {id: 'sheet', required: true, title: 'Find what was left', target: 'study-table'},
    {id: 'asks', required: true, title: 'Hear Kuba out', target: 'kuba-milan-goal'},
    {id: 'leo', required: true, title: 'Talk Leonardo round', target: 'leonardo-goal'},
    {id: 'home', required: true, title: 'Read the sheet', target: 'kuba-lab-goal'}]};
const ME = {id: 'kuba-milan', sceneid: 'milan'};
const PLACES = [{id: 'leonardo', name: 'Leonardo', words: 'on your left'}];
const answer = (...open) => answerOf(nextTask({graph: GRAPH, scenes: SCENES, open: (id) => open.includes(id)}, ME), ME, PLACES, WORDS);

test('the first open main task is what comes next, never a side task', () => {
    assert.equal(answer('side', 'plan', 'sheet').text, 'Next: Join the supper. Go to: The supper.');
    assert.equal(answer('side'), null);
});

test('the guide says where: pointed at in the same room, or the other room\'s name; silent when it is with themselves', () => {
    assert.equal(answer('asks'), null);
    assert.deepEqual(answer('leo'), {text: 'Next: Talk Leonardo round. Leonardo: on your left.', gesture: 'point', point: 'leonardo'});
    assert.equal(answer('home').text, 'Next: Read the sheet. In Kuba\'s lab.');
    assert.deepEqual(answer('sheet'), {text: 'Next: Find what was left. Go to: The study table.', gesture: '', point: undefined});
});

const TALK = {start: 'a', lines: {a: {text: 'Hello.', gesture: 'wave', replies: [{text: 'Hi', next: 'b'},
    {text: 'Bye', end: 'Left'}]}, b: {text: 'Nice day.', replies: [{text: 'Yes', end: 'Chatted'}]}}};

/**
 * Kuba as the page makes him: a guide who also gives directions.
 *
 * @param {Object} dialogue His conversation.
 * @param {string} open The task that is open.
 * @returns {Object} The source his bubble shows.
 */
const guide = (dialogue, open) => {
    const talk = withGuide(scriptedSource(dialogue), () => answer(open), WORDS.guideask);
    return withDirections(talk, () => PLACES, WORDS, undefined, talk.hasanswered);
};

test('one more reply under the opening line only, "Where is...?" behind it; the conversation goes on as written', () => {
    const source = guide(TALK, 'leo');
    assert.deepEqual(source.start().replies, ['Hi', 'Bye', 'What now?']);
    const told = source.choose(2);
    assert.deepEqual([told.text, told.gesture, told.point], ['Next: Talk Leonardo round. Leonardo: on your left.', 'point', 'leonardo']);
    assert.deepEqual(told.replies, ['Hi', 'Bye', 'Where is…?'], 'the line\'s own replies are back');
    assert.equal(source.choose(2).text, 'What?');
    assert.deepEqual(source.choose(1).replies, told.replies, 'never mind');
    const second = source.choose(0);
    assert.deepEqual([second.text, second.replies], ['Nice day.', ['Yes']], 'nothing in the middle of a talk');
    const end = source.choose(0);
    assert.deepEqual([end.ending, end.replies], ['Chatted', []]);
});

test('a guide who asks a question goes on by its answer', () => {
    const heard = [];
    const source = withGuide({start: () => ({text: 'Which?', replies: [], ending: '', asks: 'slot'}),
        answered: (right) => {
            heard.push(right);
            return {text: 'Right!', replies: ['OK'], ending: ''};
        }}, () => answer('leo'), WORDS.guideask);
    assert.deepEqual(source.start().replies, []);
    assert.deepEqual([source.answered(true).text, heard], ['Right!', [true]]);
});

test('neither reply in the very talk the story needs next', () => {
    assert.deepEqual(guide(TALK, 'asks').start().replies, ['Hi', 'Bye']);
});

test('not offered with four replies, with nothing to answer, or when the next task is this very talk', () => {
    const four = {start: 'a', lines: {a: {text: 'Hello.', replies: ['1', '2', '3', '4'].map((t) => ({text: t, end: 'E'}))}}};
    assert.equal(withGuide(scriptedSource(four), () => answer('leo'), 'What now?').start().replies.length, 4);
    assert.deepEqual(withGuide(scriptedSource(TALK), () => answer('asks'), 'What now?').start(), scriptedSource(TALK).start());
    assert.deepEqual(withGuide(scriptedSource(TALK), () => answer(), 'What now?').start(), scriptedSource(TALK).start());
});

test('a guide who knows their own room only speaks of its tasks, and when none is open there, of the way on', () => {
    const words = {...WORDS, guideonward: 'The way on is open.', guideonwardat: 'The way on is open. {name}: {words}.'};
    const door = (id, scene) => ({id: id, kind: 'portal', target: {scene: scene}});
    const scenes = [{...SCENES[0], id: 'first', characters: [], interactables: [door('p-0', 'milan')]},
        {...SCENES[0], guides: 'room', interactables: SCENES[0].interactables.concat(door('p-back', 'first'), door('p-on', 'lab'))},
        SCENES[1]];
    const tell = (open, gone = [], places = PLACES, me = ME) => answerOf(nextTask({graph: GRAPH, scenes: scenes,
        open: (id) => open.includes(id), gone: (id) => gone.includes(id)}, me), me, places, words);
    assert.equal(tell(['leo', 'home']).text, 'Next: Talk Leonardo round. Leonardo: on your left.');
    assert.equal(tell(['home', 'sheet']).text, 'Next: Find what was left. Go to: The study table.', 'the order of the room\'s own');
    // Nothing open here: the lab's task is not theirs to tell.
    assert.deepEqual(tell(['home']), {text: 'The way on is open.', gesture: '', point: undefined});
    assert.deepEqual(tell(['home'], [], [{id: 'p-on', name: 'The lab', words: 'behind you'}]),
        {text: 'The way on is open. The lab: behind you.', gesture: 'point', point: 'p-on'});
    assert.equal(tell(['home'], ['p-on']), null, 'it is shut: nothing is said of it');
    // A guide of a room without the setting speaks of the whole story, as ever.
    assert.equal(tell(['leo'], [], [], {id: 'kuba-lab', sceneid: 'lab'}).text, 'Next: Talk Leonardo round. In Milan.');
});
