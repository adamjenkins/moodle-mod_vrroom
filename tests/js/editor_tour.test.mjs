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
 * A guide's tour as the room editor changes it (mod_vrroom/editor_tour-lazy): after every change the stops still lead on to
 * each other, the last one ends, and there is a way in.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_tour.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PACES, addStop, dropTask, endingOf, forgetTask, isStop, moveStop, passBy, questionsOf, removeStop, renameEnding, retour, rowsOf,
    standAt, stopsOf, taskOf, tidyWays, waitFor, waitOf, waysOf} from '../../amd/src/editor_tour-lazy.js';

const WORDS = {start: 'Show me round', next: 'Next', thanks: 'Thank you', ending: 'Tour done'};

const anna = () => ({id: 'anna', name: 'Anna', dialogue: {start: 'a', lines: {
    a: {text: 'Welcome.', replies: [{text: 'Not now', end: 'Later'}]},
}}});

/**
 * Anna with stops at three pictures.
 *
 * @returns {Object}
 */
const guide = () => {
    const c = anna();
    ['Harbour', 'Market', 'Winter'].forEach((name) => addStop(c, {id: name.toLowerCase(), name: name}, WORDS));
    return c;
};

/**
 * What tours::check() asks for, in short: each stop reaches the next by first replies, with at most 3 lines between.
 *
 * @param {Object} c
 */
const holds = (c) => {
    const lines = c.dialogue.lines;
    const ids = c.tour.stops.map((s) => s.line);
    assert.equal(new Set(ids).size, ids.length, 'no stop twice');
    ids.forEach((id, i) => {
        let reply = lines[id].replies[0];
        for (let between = 0; reply.next && !ids.includes(reply.next) && between < 3; between++) {
            reply = lines[reply.next].replies[0];
        }
        if (i < ids.length - 1) {
            assert.equal(reply.next, ids[i + 1], `stop ${i + 1} leads to stop ${i + 2}`);
        } else {
            assert.ok(reply.end, 'the last stop ends');
        }
    });
    Object.values(lines).forEach((line) => (line.replies || []).forEach((r) => {
        assert.ok((r.next === undefined) !== (r.end === undefined), `"${r.text}" goes one way`);
        assert.ok(r.end !== undefined || lines[r.next], `"${r.text}" leads to a line that is there`);
    }));
};

const texts = (c) => rowsOf(c).map((row) => row.text);
const waysIn = (c) => c.dialogue.lines.a.replies.filter((r) => r.next).map((r) => [r.text, r.next]);

test('the first stop makes the tour: a way in, the place\'s name to say, and an ending', () => {
    const c = anna();
    assert.equal(addStop(c, {id: 'harbour', name: 'Harbour'}, WORDS), true);
    holds(c);
    assert.equal(c.tour.along, 'taken');
    assert.deepEqual(waysIn(c), [['Show me round', c.tour.stops[0].line]]);
    assert.deepEqual(rowsOf(c), [{line: c.tour.stops[0].line, text: 'Harbour', point: 'harbour', at: null, wait: '',
        other: false}]);
    assert.equal(endingOf(c), 'Tour_done');
    assert.equal(c.dialogue.lines.a.replies[0].end, 'Later', 'the author\'s own reply stays');
});

test('stops added after it follow on; only the last thanks and ends', () => {
    const c = guide();
    holds(c);
    assert.deepEqual(texts(c), ['Harbour', 'Market', 'Winter']);
    const replies = stopsOf(c).map((s) => c.dialogue.lines[s.line].replies.map((r) => r.text));
    assert.deepEqual(replies, [['Next'], ['Next'], ['Thank you']]);
    assert.equal(waysIn(c).length, 1);
});

test('moving a stop, first and last too, keeps the way in, the waits and the reworded replies', () => {
    const c = guide();
    waitFor(c, 1, 'q-market');
    c.dialogue.lines[c.tour.stops[0].line].replies[0].text = 'What is next?';
    moveStop(c, 0, 1, WORDS);
    holds(c);
    assert.deepEqual(texts(c), ['Market', 'Harbour', 'Winter']);
    assert.equal(waitOf(c, 0), 'q-market');
    assert.equal(c.dialogue.lines[c.tour.stops[1].line].replies[0].text, 'What is next?');
    assert.deepEqual(waysIn(c), [['Show me round', c.tour.stops[0].line]]);
    moveStop(c, 1, 1, WORDS);
    holds(c);
    assert.deepEqual(texts(c), ['Market', 'Winter', 'Harbour']);
    assert.equal(endingOf(c), 'Tour_done');
    assert.equal(moveStop(c, 2, 1, WORDS), false);
});

test('removing a stop joins its neighbours; removing the last one takes the tour and its way in with it', () => {
    const c = guide();
    const gone = c.tour.stops[1].line;
    removeStop(c, 1, WORDS);
    holds(c);
    assert.deepEqual(texts(c), ['Harbour', 'Winter']);
    assert.equal(c.dialogue.lines[gone], undefined);
    removeStop(c, 1, WORDS);
    holds(c);
    assert.equal(endingOf(c), 'Tour_done');
    removeStop(c, 0, WORDS);
    assert.deepEqual(c, anna(), 'as before the tour');
});

test('removing the first stop: the way in leads to the next one', () => {
    const c = guide();
    c.dialogue.lines.a.replies[1].text = 'Yes, please.';
    removeStop(c, 0, WORDS);
    holds(c);
    assert.deepEqual(waysIn(c), [['Yes, please.', c.tour.stops[0].line]]);
});

test('a line said between two stops stays between them, and an aside comes back to a stop that is still there', () => {
    const c = guide();
    const [one, two, three] = stopsOf(c).map((s) => s.line);
    const lines = c.dialogue.lines;
    lines.yes = {text: 'Yes, a suitcase!', replies: [{text: 'Next', next: three}]};
    lines.no = {text: 'Look again.', replies: [{text: 'OK', next: two}]};
    lines[two].replies = [{text: 'A suitcase.', next: 'yes'}, {text: 'A bed.', next: 'no'}];
    holds(c);
    moveStop(c, 2, -1, WORDS);
    holds(c);
    assert.deepEqual(stopsOf(c).map((s) => s.line), [one, three, two]);
    assert.equal(lines[two].replies[0].next, 'yes');
    assert.equal(lines.yes.replies[0].end, 'Tour_done', 'the line between ends the tour now');
    assert.equal(waysIn(c).length, 1);
    removeStop(c, 2, WORDS);
    holds(c);
    assert.equal(lines.no.replies[0].next, three);
});

test('a reply of the author\'s own at the front of a stop is not taken over: Next goes before it', () => {
    const c = guide();
    const was = stopsOf(c).map((s) => s.line);
    c.dialogue.lines.who = {text: 'Nobody knows.', replies: [{text: 'Back', next: was[0]}]};
    c.dialogue.lines[was[0]].replies = [{text: 'Who painted it?', next: 'who'}];
    retour(c, was, WORDS);
    holds(c);
    assert.deepEqual(c.dialogue.lines[was[0]].replies.map((r) => r.text), ['Next', 'Who painted it?']);
});

test('a line with more replies than it may have is named, not cut', () => {
    const c = anna();
    c.dialogue.lines.a.replies = ['1', '2', '3', '4'].map((text) => ({text, end: 'Later'}));
    addStop(c, {id: 'harbour', name: 'Harbour'}, WORDS);
    assert.deepEqual(retour(c, stopsOf(c).map((s) => s.line), WORDS), {full: ['a']});
    assert.equal(c.dialogue.lines.a.replies.length, 5);
});

test('openings by condition: the way in is on the line that opens when none holds', () => {
    const c = anna();
    c.dialogue.lines.again = {text: 'Back so soon?'};
    c.dialogue.start = [{when: {ending: 'anna-Tour_done'}, line: 'again'}, {line: 'a'}];
    addStop(c, {id: 'harbour', name: 'Harbour'}, WORDS);
    holds(c);
    assert.equal(waysIn(c).length, 1);
});

test('at most 12 stops', () => {
    const c = anna();
    for (let i = 0; i < 12; i++) {
        assert.equal(addStop(c, {id: `p${i}`, name: `P${i}`}, WORDS), true);
    }
    assert.equal(addStop(c, {id: 'p12', name: 'P12'}, WORDS), false);
    holds(c);
});

test('where the guide stands: a picked place, or found by the room', () => {
    const c = guide();
    assert.equal(standAt(c, 1, [1.23456, 0, -2]), true);
    assert.deepEqual(rowsOf(c)[1].at, [1.23, 0, -2]);
    assert.equal(standAt(c, 1, [NaN, 0, 0]), false);
    standAt(c, 1, null);
    assert.equal('at' in c.tour.stops[1], false);
});

test('only questions can be waited for, and a removed question is waited for no more', () => {
    const graph = {objectives: [{id: 'q', type: 'answer_question', title: 'What time is it?'}, {id: 'z', type: 'visit_zone'}]};
    assert.deepEqual(questionsOf(graph), [{id: 'q', title: 'What time is it?'}]);
    const c = guide();
    waitFor(c, 0, 'q');
    waitFor(c, 1, 'other');
    forgetTask([{characters: [c]}, {}], 'q');
    assert.deepEqual([waitOf(c, 0), waitOf(c, 1)], ['', 'other']);
    holds(c);
});

test('the tour\'s task is the one on its ending, and follows a new name of the ending', () => {
    const c = guide();
    const graph = {objectives: [{id: 't', type: 'interact', target: 'anna-Tour_done'}]};
    assert.equal(taskOf(graph, c).id, 't');
    c.dialogue.lines[c.tour.stops[2].line].replies[0].end = 'Seen_it_all';
    renameEnding(graph, 'anna', 'Tour_done', endingOf(c));
    assert.equal(taskOf(graph, c).target, 'anna-Seen_it_all');
});

const answer = (text, to) => (to.startsWith('end:') ? {text, end: to.slice(4)} : {text, next: to});

test('every answer of a stop follows the change, not only the first', () => {
    const c = guide();
    const [, two, three] = stopsOf(c).map((s) => s.line);
    const lines = c.dialogue.lines;
    lines.yes = {text: 'Yes!', replies: [answer('Next', 'end:Tour_done')]};
    lines.no = {text: 'No, a suitcase.', replies: [answer('Oh.', 'end:Tour_done')]};
    lines[three].replies = [answer('A suitcase.', 'yes'), answer('A bed.', 'no')];
    addStop(c, {id: 'fourth', name: 'Fourth'}, WORDS);
    holds(c);
    const four = c.tour.stops[3].line;
    assert.deepEqual([lines.yes.replies[0].next, lines.no.replies[0].next], [four, four]);
    // Two answers that both go straight on, and the next stop is removed.
    lines[two].replies = [answer('One', three), answer('Two', three)];
    removeStop(c, 2, WORDS);
    holds(c);
    assert.deepEqual(lines[two].replies.map((r) => r.next), [four, four]);
});

test('a line said on the way that has no reply yet gets the one that leads on, and the stop keeps its wait', () => {
    const c = guide();
    const was = stopsOf(c).map((s) => s.line);
    waitFor(c, 1, 'q');
    c.dialogue.lines.more = {text: 'Well done.'};
    c.dialogue.lines[was[1]].replies[0].next = 'more';
    retour(c, was, WORDS, 'Tour_done');
    holds(c);
    assert.equal(waitOf(c, 1), 'q');
    assert.deepEqual(c.dialogue.lines.more.replies, [answer('Next', was[2])]);
    assert.equal(c.dialogue.lines[was[1]].replies.length, 1);
});

test('removing the line between two stops: the answer goes on to the next stop', () => {
    const c = guide();
    const [, two, three] = stopsOf(c).map((s) => s.line);
    c.dialogue.lines.yes = {text: 'Yes!', replies: [answer('Next', three)]};
    c.dialogue.lines[two].replies = [answer('A suitcase.', 'yes')];
    passBy(c, 'yes');
    delete c.dialogue.lines.yes;
    retour(c, stopsOf(c).map((s) => s.line), WORDS, 'Tour_done');
    holds(c);
    assert.deepEqual(c.dialogue.lines[two].replies, [answer('A suitcase.', three)]);
});

test('the ending keeps its name unless the author renames it, and then every way to it does', () => {
    const c = guide();
    const was = stopsOf(c).map((s) => s.line);
    const last = c.dialogue.lines[was[2]];
    last.replies = [answer('Thank you', 'end:Done')];
    retour(c, was, WORDS, 'Tour_done');
    assert.equal(endingOf(c), 'Tour_done');
    c.dialogue.lines.no = {text: 'No.', replies: [answer('Oh.', 'end:Tour_done')]};
    last.replies = [answer('Thank you', 'end:Seen_all'), answer('A bed.', 'no')];
    retour(c, was, WORDS, 'Tour_done', 'Seen_all');
    assert.equal(endingOf(c), 'Seen_all');
    assert.equal(c.dialogue.lines.no.replies[0].end, 'Seen_all');
});

test('a closing line that others use too is left as it is', () => {
    const c = guide();
    const three = c.tour.stops[2].line;
    c.dialogue.lines.bye = {text: 'Goodbye!', replies: [answer('Bye', 'end:Goodbye')]};
    c.dialogue.lines.a.replies[0] = answer('Not now', 'bye');
    c.dialogue.lines[three].replies = [answer('Thank you', 'bye')];
    assert.equal(endingOf(c), 'Goodbye');
    addStop(c, {id: 'fourth', name: 'Fourth'}, WORDS);
    holds(c);
    assert.deepEqual(c.dialogue.lines.bye.replies, [answer('Bye', 'end:Goodbye')]);
    assert.equal(c.dialogue.lines[three].replies[0].next, c.tour.stops[3].line);
});

test('the last stop gone: the tour\'s task goes with it, unless another reply still ends so', () => {
    const c = anna();
    addStop(c, {id: 'harbour', name: 'Harbour'}, WORDS);
    const graph = () => ({objectives: [{id: 'o1', type: 'visit_zone'}, {id: 't', type: 'interact', target: 'anna-Tour_done'}]});
    assert.equal(dropTask(graph(), c, 'Tour_done'), '', 'there is a tour');
    removeStop(c, 0, WORDS);
    const left = graph();
    assert.equal(dropTask(left, c, 'Tour_done'), 't');
    assert.deepEqual(left.objectives.map((o) => o.id), ['o1']);
    c.dialogue.lines.a.replies.push(answer('I saw it all', 'end:Tour_done'));
    assert.equal(dropTask(graph(), c, 'Tour_done'), '');
});

test('a reply that counts and comes to end the talk counts no more: the server takes only one that goes on', () => {
    const c = guide();
    const [first, second] = c.tour.stops.map((s) => c.dialogue.lines[s.line].replies[0]);
    first.counts = 'slower';
    second.counts = 'slower';
    removeStop(c, 2, WORDS);
    holds(c);
    assert.equal(first.counts, 'slower');
    assert.ok(second.end !== undefined && second.counts === undefined);
});

/**
 * Akiko, who asks for the language first: two ways to one ending.
 *
 * @returns {Object}
 */
const akiko = () => ({id: 'akiko', name: 'Akiko', dialogue: {start: 'hello', lines: {
    hello: {text: 'English or Japanese?', replies: [{text: 'English', next: 'en1'}, {text: 'Japanese', next: 'ja1'}]},
    en1: {text: 'The hall.', replies: [{text: 'Next', next: 'en2', when: {objective: 'q1'}}]},
    en2: {text: 'The gate.', replies: [{text: 'Thank you', end: 'Tour_done'}]},
    ja1: {text: 'Hall (ja).', replies: [{text: 'Next (ja)', next: 'ja2'}]},
    ja2: {text: 'Gate (ja).', replies: [{text: 'Thanks (ja)', end: 'Tour_done'}]},
}}, tour: {along: 'stay', pace: 'run', begins: 'arrival', after: 'stay',
    ways: [{stops: [{line: 'en1', at: [1, 0, 2]}, {line: 'en2'}]}, {stops: [{line: 'ja1'}, {line: 'ja2'}]}]}});

test('a tour with two ways is left as it is; its ending, its task and the questions it waits for are known', () => {
    const c = akiko();
    tidyWays(c);
    assert.deepEqual(c, akiko());
    assert.deepEqual([stopsOf(c).length, waysOf(c).length, isStop(c, 'ja2'), isStop(c, 'hello')], [0, 2, true, false]);
    assert.equal(endingOf(c), 'Tour_done');
    const task = {id: 'o1', type: 'interact', target: 'akiko-Tour_done'};
    assert.equal(taskOf({objectives: [task]}, c), task);
    assert.equal(dropTask({objectives: [task]}, c, 'Tour_done'), '');
    forgetTask([{characters: [c]}], 'q1');
    assert.equal(c.dialogue.lines.en1.replies[0].when, undefined);
});

test('a line removed under a tour with two ways: its stop goes, what led to it goes on, and one way left is an ordinary tour', () => {
    const c = akiko();
    const remove = (id) => {
        passBy(c, id);
        delete c.dialogue.lines[id];
        tidyWays(c);
    };
    remove('ja1');
    assert.equal(c.dialogue.lines.hello.replies[1].next, 'ja2');
    assert.deepEqual(waysOf(c)[1], [{line: 'ja2'}]);
    remove('ja2');
    assert.equal(c.dialogue.lines.hello.replies[1].end, 'Tour_done');
    assert.deepEqual(c.tour, {along: 'stay', pace: 'run', begins: 'arrival', after: 'stay',
        stops: [{line: 'en1', at: [1, 0, 2]}, {line: 'en2'}]});
    holds(c);
});

test('the paces are the server\'s', () => {
    const php = readFileSync(new URL('../../classes/local/scene/tours.php', import.meta.url), 'utf8');
    assert.deepEqual(Array.from(/const PACES = \[([^\]]*)\]/.exec(php)[1].matchAll(/'([a-z]+)'/g), (m) => m[1]), [...PACES]);
});
