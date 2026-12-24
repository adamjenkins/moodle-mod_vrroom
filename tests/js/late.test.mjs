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
 * What the page keeps back for some seconds (late.js), and what a session shows meanwhile.
 *
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/late.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const clock = {timers: new Map(), next: 1};
const set = (fn, ms) => {
    clock.timers.set(clock.next, {fn, ms});
    return clock.next++;
};
// The timers that ring at so many seconds, in order.
const ring = (seconds) => Array.from(clock.timers.entries()).filter(([, t]) => t.ms === seconds * 1000).forEach(([id, t]) => {
    clock.timers.delete(id);
    t.fn();
});
globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null, setTimeout: set,
    clearTimeout: (id) => clock.timers.delete(id), addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};
const {createSession, movedPeople} = await import('../../runtime/builtin/amd/src/session.js');
const {validate} = await import('../../runtime/builtin/amd/src/graph.js');

const made = (actions, more = {}) => {
    clock.timers.clear();
    const session = createSession({graph: {schema: 'vrroom-graph/1', objectives: [], rules: [
        {id: 'r', on: {on: 'event', verb: 'interacted', type: 'object', id: 'bell'}, actions: actions}], ...more},
    cmid: 1, attemptid: 0, contextid: 1, preview: true,
    scenes: [{id: 'hall', characters: [{id: 'okada', name: 'Ms Okada'}], items: [{id: 'key', name: 'Key'}]}]});
    session.active = true;
    const done = [];
    session.on((m) => (m.type === 'change' ? done.push(...m.effects.map((e) => e.do + ' ' + (e.text || e.target))) : null));
    return {session, done, ring: () => session.record('interacted', 'object', 'bell', 'hall')};
};
const LOOK = {do: 'say', character: 'okada', text: 'Look!'};

test('a line at once, the picture some seconds after it, the next line after that', () => {
    const {session, done, ring: touch} = made([LOOK, {do: 'hide', target: 'face', delay: 3}, {do: 'show', target: 'rule', delay: 3},
        {do: 'say', text: 'Next.', delay: 5}], {hidden: ['rule']});
    touch();
    assert.deepEqual(done, ['say Look!']);
    assert.deepEqual([...session.getState().hidden], ['rule']);
    ring(3);
    assert.deepEqual([...session.getState().hidden], ['face']);
    assert.deepEqual(done.filter((d) => d.startsWith('say')), ['say Look!']);
    ring(5);
    assert.equal(done.pop(), 'say Next.');
});

test('leaving meanwhile: shown, hidden and given at once, in silence, and the move is made once', () => {
    const {session, done, ring: touch} = made([{do: 'show', target: 'rule', delay: 3}, {do: 'give', item: 'key', delay: 3},
        {do: 'say', text: 'Next.', delay: 5}, {do: 'teleport', target: 'croton', delay: 4}], {hidden: ['rule']});
    touch();
    assert.deepEqual(session.getState().items, []);
    assert.equal(session.late.move(), 'croton');
    session.late.now();
    session.late.now();
    assert.deepEqual([...session.getState().hidden], []);
    assert.deepEqual(session.getState().items, ['key']);
    assert.deepEqual(done, ['show rule', 'give key', 'teleport croton']);
    assert.equal(session.late.move(), null);
    assert.equal(clock.timers.size, 0);
});

test('a thing that shows already stays in sight while "show" waits; two changes of one thing keep their order', () => {
    const {session, ring: touch} = made([{do: 'show', target: 'cup', delay: 2}, {do: 'hide', target: 'cup', delay: 4}]);
    touch();
    assert.ok(!session.getState().hidden.has('cup'));
    ring(2);
    assert.ok(!session.getState().hidden.has('cup'));
    ring(4);
    assert.ok(session.getState().hidden.has('cup'));
});

test('the room starts again: nothing that was to come comes', () => {
    const {session, done, ring: touch} = made([{do: 'say', text: 'Next.', delay: 5}]);
    touch();
    session.previewRestart();
    assert.equal(clock.timers.size, 0);
    assert.deepEqual(done, []);
});

test('the room starts again: the page hears it before what the start does', () => {
    const {session} = made([{do: 'say', text: 'Next.'}]);
    const heard = [];
    session.on((message) => heard.push(message.type));
    session.previewRestart();
    assert.equal(heard[0], 'restart');
});

test('a notice names who speaks', () => {
    const {session} = made([LOOK]);
    assert.equal(session.saidBy('okada', 'Look!'), 'Ms Okada: Look!');
    assert.equal(session.saidBy('', 'Look!'), 'Look!');
    assert.equal(session.saidBy('gone', 'Look!'), 'Look!');
});

test('a delay is 0 to 30 seconds, a size\'s time 0 to 10', () => {
    const errors = (action) => validate({schema: 'vrroom-graph/1', objectives: [],
        rules: [{id: 'r', on: {on: 'start'}, actions: [action]}]}).length;
    [[0, 0], [2.5, 0], [30, 0], [-1, 1], [31, 1], ['3', 1], [null, 1]].forEach(([n, expected]) => {
        [{do: 'teleport', target: 's'}, {do: 'show', target: 's'}, {do: 'say', text: 'x'}, {do: 'give', item: 'key'}]
            .forEach((action) => assert.equal(errors({...action, delay: n}), expected, action.do));
        assert.equal(errors({do: 'scale', object: 'o', value: 1, over: n}), n === 30 ? 1 : expected);
    });
});

test('the page waits as long as the rule says, up to half a minute', async() => {
    const {createLate} = await import('vrroomruntime_builtin/late');
    const waits = [];
    const late = createLate(() => {}, {set: (fn, ms) => waits.push(ms), clear: () => {}});
    late.keep([{do: 'say', text: 'He sleeps.', delay: 25}, {do: 'say', text: 'Still.', delay: 30}, {do: 'say', text: 'No.', delay: 99}],
        {hidden: new Set(), items: [], people: {}});
    assert.deepEqual(waits, [25000, 30000, 30000]);
});

test('bug: what a rule does at once is seen, though it undoes it some seconds later', () => {
    // He appears for five seconds; he vanishes for five; he stands at one place before he goes to the next.
    const hidden = ({session}) => Array.from(session.getState().hidden);
    const a = made([{do: 'show', target: 'okada'}, {do: 'hide', target: 'okada', delay: 5}], {hidden: ['okada']});
    a.ring();
    assert.deepEqual(hidden(a), []);
    ring(5);
    assert.deepEqual(hidden(a), ['okada']);
    const b = made([{do: 'hide', target: 'okada'}, {do: 'show', target: 'okada', delay: 5}]);
    b.ring();
    assert.deepEqual(hidden(b), ['okada']);
    ring(5);
    assert.deepEqual(hidden(b), []);
    const c = made([{do: 'teleport', character: 'okada', target: 's-1'},
        {do: 'teleport', character: 'okada', target: 's-2', delay: 3}]);
    c.ring();
    assert.deepEqual(c.session.getState().people, {okada: 's-1'});
    ring(3);
    assert.deepEqual(c.session.getState().people, {okada: 's-2'});
});

test('where moved people stand is the server\'s word while it is fresh: only it sees what a group does together', () => {
    assert.deepEqual(movedPeople({people: {}}, {people: [{id: 'okada', place: 's-2'}]}, true), {okada: 's-2'});
    assert.deepEqual(movedPeople({people: {okada: 's-1'}}, {}, true), {});
    assert.deepEqual(movedPeople({people: {okada: 's-1'}}, {people: []}, false), {okada: 's-1'});
    assert.deepEqual(movedPeople({}, null, false), {});
});

// What a start rule says and does -----------------------------------------------------------------------------------

/**
 * An attempt opened on this page: its events so far, and what the page heard since.
 *
 * @param {Object[]} actions The start rule's actions.
 * @param {string[]} verbs The attempt's events when the page loaded (the server writes "launched" itself).
 * @param {number} id The attempt.
 * @returns {Object} {session, done: what was done, in words, enter(): the view starts, see(): the room is seen}
 */
const opened = (actions, verbs = ['launched'], id = 5) => {
    clock.timers.clear();
    const session = createSession({graph: {schema: 'vrroom-graph/1', objectives: [], hidden: ['note'], rules: [
        {id: 's', on: {on: 'start'}, actions: actions}]}, cmid: 1, attemptid: id, userid: 3, contextid: 1, actor: {}, preview: false,
    resume: {activityid: 1, stateid: 'x'}, events: verbs.map((verb, i) => ({verb: verb, type: 'activity', id: null, scene: null, t: i})),
    scenes: [{id: 'hall', characters: [{id: 'okada', name: 'Ms Okada'}], items: [{id: 'key', name: 'Key'}]}]});
    const done = [];
    session.on((m) => (m.type === 'change' ? done.push(...m.effects.map((e) => e.do + ' ' + (e.text || e.target))) : null));
    return {session, done, enter: () => session.start('builtin-3d', 'hall'), see: () => (session.seen ? session.seen() : undefined)};
};
const store = new Map();
globalThis.window.localStorage = {getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key)};
const START = [{do: 'say', text: 'Welcome.'}, {do: 'sound', media: 'bell'}, {do: 'say', character: 'okada', text: 'Sit down.', delay: 3},
    {do: 'show', target: 'note', delay: 3}, {do: 'give', item: 'key', delay: 7}];

test('bug: what the start says and plays reaches the student, once the room is seen, and its seconds count from then', () => {
    const a = opened(START);
    a.enter();
    assert.deepEqual(a.done, [], 'the room still loads');
    assert.equal(clock.timers.size ? Array.from(clock.timers.values()).filter((t) => [3000, 7000].includes(t.ms)).length : 0, 0,
        'no seconds counted yet');
    assert.deepEqual([[...a.session.getState().hidden], a.session.getState().items], [['note'], []], 'what comes later is not there yet');
    a.see();
    assert.deepEqual(a.done, ['say Welcome.', 'sound bell']);
    ring(3);
    assert.deepEqual(a.done.slice(2), ['say Sit down.', 'show note']);
    assert.deepEqual([...a.session.getState().hidden], []);
    ring(7);
    assert.deepEqual(a.session.getState().items, ['key']);
    a.see();
    assert.equal(a.done.length, 5, 'once');
});

test('an attempt opened again does not hear the start twice', () => {
    const a = opened(START, ['launched', 'initialized', 'entered', 'exited', 'terminated'], 6);
    a.enter();
    a.see();
    assert.deepEqual(a.done, []);
    assert.deepEqual([[...a.session.getState().hidden], a.session.getState().items], [[], ['key']], 'and all of it is done');
});

test('closed before the first of it was shown: the next visit gets it; after that, never again', () => {
    const again = ['launched', 'initialized', 'entered', 'exited', 'terminated'];
    opened(START, ['launched'], 7).enter();
    const b = opened(START, again, 7);
    b.enter();
    b.see();
    assert.deepEqual(b.done, ['say Welcome.', 'sound bell']);
    const c = opened(START, again.concat(again.slice(1)), 7);
    c.enter();
    c.see();
    assert.deepEqual(c.done, []);
});

test('a start that only sets the stage: done before the first picture, and nothing comes after', () => {
    const a = opened([{do: 'show', target: 'note'}, {do: 'hide', target: 'cup'}, {do: 'give', item: 'key'}, {do: 'scale', object: 'lamp', value: 2}]);
    assert.deepEqual([[...a.session.getState().hidden], a.session.getState().items], [['cup'], ['key']]);
    assert.deepEqual((a.session.standing ? a.session.standing() : a.session.local.effects).filter((e) => e.do === 'scale').length, 1);
    a.enter();
    a.see();
    assert.deepEqual(a.done, []);
});

test('a size or a light the start changes some seconds later is not there when the room is first drawn', () => {
    const a = opened([{do: 'scale', object: 'lamp', value: 0.1}, {do: 'scale', object: 'lamp', value: 2, delay: 3}]);
    const drawn = () => (a.session.standing ? a.session.standing() : a.session.local.effects).filter((e) => e.do === 'scale').map((e) => e.value);
    assert.deepEqual(drawn(), [0.1]);
    a.enter();
    a.see();
    ring(3);
    assert.deepEqual(a.done, ['scale lamp']);
    assert.deepEqual(drawn(), [0.1, 2]);
});

test('the line that comes after somebody\'s last one is known until it is said', () => {
    const {session, done, ring: touch} = made([LOOK, {do: 'say', character: 'okada', text: 'Next.', after: 'okada'}]);
    let speaks = true;
    session.late.walks(() => speaks);
    assert.equal(session.late.nextLine(), null);
    touch();
    const next = session.late.nextLine();
    assert.equal(next.text, 'Next.');
    assert.equal(session.late.nextLine(), next, 'the same one');
    speaks = false;
    session.late.arrived();
    assert.deepEqual([session.late.nextLine(), done.at(-1)], [null, 'say Next.']);
});

test('sent to a room that is not there: what waits goes on waiting', async() => {
    // The way out of a room (viewer.js goTo()) asks whether the next one is there before it does what waits.
    const {readFileSync} = await import('node:fs');
    const viewer = readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    const goto = viewer.slice(viewer.indexOf('const goTo = ('));
    assert.ok(goto.indexOf('const doc = ') < goto.indexOf('session.late.'), 'goTo() looks the room up first');
    const {session, ring: touch} = made([{do: 'show', target: 'rule', delay: 3}], {hidden: ['rule']});
    touch();
    assert.equal(session.late.leave(false), false);
    assert.deepEqual([...session.getState().hidden], ['rule'], 'not done yet');
    assert.equal(session.late.leave(true), false, 'a room that is there: done now, and nothing led elsewhere');
    assert.deepEqual([...session.getState().hidden], []);
});
