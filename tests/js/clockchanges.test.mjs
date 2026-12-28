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
 * What the room's clock changes shows at once: a meter that runs out, or a time of the room clock, gives, takes, shows,
 * hides, opens or moves with no event, so the server's last answer, though newer than every event, is older than that.
 * What only the server knows (what a group did, what it refused, a live room's own meters) stays the server's.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/clockchanges.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};
const {createSession, movedOn} = await import('../../runtime/builtin/amd/src/session.js');

const T0 = 1_800_000_000;

// The night lasts 20 seconds; what its end does is what each test is about.
const night = (actions, more = {}) => ({
    schema: 'vrroom-graph/1',
    meters: [{id: 'night', name: 'Night', start: 20, min: 0, max: 100, decay: 1,
        thresholds: [{id: 'dawn', at: 0, direction: 'down'}]}],
    objectives: [{id: 'o1', type: 'interact', title: 'Ring', target: 'bell', points: 1}],
    rules: [{id: 'end', on: {on: 'meter', meter: 'night', threshold: 'dawn'}, actions: actions}],
    ...more,
});

/**
 * A student's page whose server answered at second 10 of the attempt, and nothing was recorded since.
 *
 * @param {Object} graph The graph.
 * @param {Object} state What the server's answer says besides.
 * @param {Function} [setup] Something done to the session before the clock runs on.
 * @returns {Object} {session, changes, at(seconds)}
 */
const page = (graph, state = {}, setup = null) => {
    const realnow = Date.now;
    let ms = (T0 + 10) * 1000;
    const during = (work) => {
        Date.now = () => ms;
        try {
            return work();
        } finally {
            Date.now = realnow;
        }
    };
    const session = during(() => createSession({graph: graph, cmid: 1, attemptid: 5, contextid: 1, preview: false, timestart: T0,
        state: {state: 'inprogress', servertime: T0 + 10, objectives: [], hidden: [], items: [], ...state}}));
    const changes = [];
    session.on((message) => message.type === 'change' && changes.push(message));
    session.active = true;
    session.reconcile = () => Promise.resolve(null);
    if (setup) {
        during(() => setup(session));
    }
    return {session, changes, at: (seconds) => {
        ms = (T0 + seconds) * 1000;
        during(() => session.tickMeters());
    }};
};

const view = (session) => {
    const state = session.getState();
    return {items: state.items, hidden: Array.from(state.hidden).sort(), weather: state.weather, people: state.people};
};

test('an item the clock gives is held at once, one it takes is gone', () => {
    const {session, at} = page(night([{do: 'give', item: 'night_2'}, {do: 'take', item: 'lamp'}],
        {rules: [{id: 'start', on: {on: 'start'}, actions: [{do: 'give', item: 'lamp'}]},
            ...night([{do: 'give', item: 'night_2'}, {do: 'take', item: 'lamp'}]).rules]}), {items: ['lamp']});
    at(19);
    assert.deepEqual(view(session).items, ['lamp']);
    at(21);
    assert.deepEqual(view(session).items, ['night_2']);
});

test('what the clock hides, shows and moves, and the weather it brings, are seen at once', () => {
    const {session, at} = page(night([{do: 'hide', target: 'ferry'}, {do: 'show', target: 'door'},
        {do: 'weather', to: 'mist'}, {do: 'teleport', character: 'kai', target: 's-2'}], {hidden: ['door']}),
    {hidden: ['door'], weather: 'rain', people: [{id: 'kai', place: 's-1'}, {id: 'mika', place: 's-3'}]});
    at(19);
    assert.deepEqual(view(session), {items: [], hidden: ['door'], weather: 'rain', people: {kai: 's-1', mika: 's-3'}});
    at(21);
    assert.deepEqual(view(session), {items: [], hidden: ['ferry'], weather: 'mist', people: {kai: 's-2', mika: 's-3'}});
});

test('a task the clock opens is open at once', () => {
    const {session, changes, at} = page(night([{do: 'unlock', objective: 'o2'}], {objectives: [
        {id: 'o1', type: 'interact', title: 'Ring', target: 'bell', points: 1},
        {id: 'o2', type: 'interact', title: 'Leave', target: 'gate', points: 1, unlock: {after: ['o1']}}]}),
    {objectives: [{id: 'o1', status: 'available', earned: 0}, {id: 'o2', status: 'locked', earned: 0}]});
    at(21);
    assert.equal(session.getState().byid.o2.status, 'available');
    assert.deepEqual(changes.pop().unlocked.map((o) => o.id), ['o2']);
});

test('what only the server knows stays when the clock changes something else', () => {
    // The group's gift, the door the others opened and the task they finished are the server's word alone; the lamp the page
    // thinks it was given at the start, the server refused.
    const actions = [{do: 'give', item: 'night_2'}];
    const {session, at} = page(night(actions, {hidden: ['door'],
        rules: [{id: 'start', on: {on: 'start'}, actions: [{do: 'give', item: 'lamp'}]}, ...night(actions).rules]}),
    {items: ['gift'], hidden: ['ferry'], weather: 'snow', objectives: [{id: 'o1', status: 'completed', earned: 1}]});
    at(21);
    assert.deepEqual(view(session), {items: ['gift', 'night_2'], hidden: ['ferry'], weather: 'snow', people: {}});
    assert.equal(session.getState().byid.o1.status, 'completed');
});

test('an answer that already has the clock\'s change is taken as it is', () => {
    // The night ended at 20 and the server answered at 30: the item it gave went to somebody else meanwhile.
    const graph = night([{do: 'give', item: 'night_2'}]);
    const {session, at} = page(graph, {servertime: T0 + 30, items: []});
    at(31);
    session.update(false);
    assert.deepEqual(view(session).items, []);
});

test('in a live room the visitor\'s own timer shows at once, the room\'s meter only by the server\'s word', () => {
    const graph = night([{do: 'give', item: 'night_2'}]);
    graph.meters.push({id: 'fire', name: 'The fire', start: 60, min: 0, max: 100, decay: 0, scope: 'room',
        thresholds: [{id: 'full', at: 95, direction: 'up'}]});
    graph.rules.push({id: 'feast', on: {on: 'meter', meter: 'fire', threshold: 'full'}, actions: [{do: 'give', item: 'bread'}]});
    const {session, at} = page(graph, {}, (s) => {
        s.setSharedRoom({active: () => true, tick: () => undefined, track: () => ({fire: [[T0 + 10, 60, 0], [T0 + 15, 96, 0]]}),
            ids: () => ['fire'], objectives: () => [], waiting: () => false, reset: () => undefined,
            contribute: () => undefined, drives: () => false});
        s.setSharedPresence(true);
    });
    at(16);
    assert.deepEqual(view(session).items, []);
    at(21);
    assert.deepEqual(view(session).items, ['night_2']);
});

test('the room\'s own weather comes back when the clock starts the room again', () => {
    const server = {items: [], hidden: [], weather: 'rain', people: [], objectives: []};
    assert.equal(movedOn(server, {weather: 'rain'}, {weather: null}).weather, null);
    assert.equal(movedOn(server, {weather: 'mist'}, {weather: 'mist'}).weather, 'rain');
});
