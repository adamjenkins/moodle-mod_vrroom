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

test('a delay and a size\'s time are 0 to 10 seconds', () => {
    const errors = (action) => validate({schema: 'vrroom-graph/1', objectives: [],
        rules: [{id: 'r', on: {on: 'start'}, actions: [action]}]}).length;
    [[0, 0], [2.5, 0], [10, 0], [-1, 1], [11, 1], ['3', 1], [null, 1]].forEach(([n, expected]) => {
        [{do: 'teleport', target: 's'}, {do: 'show', target: 's'}, {do: 'say', text: 'x'}, {do: 'give', item: 'key'}]
            .forEach((action) => assert.equal(errors({...action, delay: n}), expected, action.do));
        assert.equal(errors({do: 'scale', object: 'o', value: 1, over: n}), expected);
    });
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
