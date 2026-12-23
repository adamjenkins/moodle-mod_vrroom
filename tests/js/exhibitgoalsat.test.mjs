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
 * Tests of a machine and its goals together (vrroomruntime_builtin/exhibitgoals goalsAt()): a goal whose task is still locked, a
 * room that starts again, a job somebody else is at.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitgoalsat.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/page.mjs';
import {goalsAt} from '../../runtime/builtin/amd/src/exhibitgoals.js';

Object.assign(globalThis.window, {setInterval: () => 0, clearInterval: () => null});
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');

/**
 * A machine with one parameter, and what a room has recorded of it.
 *
 * @param {Object[]} goals
 * @param {Object} [room] {recorded: string[], takes(event), touched, may}
 * @returns {Object}
 */
const at = (goals, room = {}) => {
    const m = {values: [0], events: (room.recorded || []).slice(), lit: [], puts: [], now: 0, resets: 0, touched: !!room.touched};
    const takes = room.takes || (() => true);
    m.goals = goalsAt(goals, {params: [{id: 'a', min: 0, max: 9}], values: () => m.values, shows: () => ({}),
        untouched: () => !m.touched, put: (values) => {
            m.puts.push(values);
            m.values = values;
        }}, {idOf: (id) => 'm-goal-' + id, recorded: (id) => m.events.includes(id), hint: () => null, resets: () => m.resets,
        lit: (id) => m.lit.push(id),
        record: (id) => {
            if (!takes(id)) {
                return false;
            }
            m.events.push(id);
            return true;
        }});
    m.wait = (seconds) => {
        for (let t = 0; t < seconds - 1e-9; t += 0.05) {
            m.now += 50;
            m.goals.step(false, m.now);
        }
    };
    return m;
};

test('a goal reached while its task is still locked is not used up: it counts once the task has opened', () => {
    let open = false;
    const m = at([{id: 'g1', when: [{of: 'a', is: 3}]}, {id: 'g2', when: [{of: 'a', is: 5}]}], {takes: () => open, touched: true});
    m.wait(0.1);
    m.values = [3];
    m.wait(5);
    assert.deepEqual([m.events, m.lit], [[], []], 'nothing counted, no lamp');
    open = true;
    m.wait(1.2);
    assert.deepEqual([m.events, m.lit], [['m-goal-g1'], ['g1']]);
    m.values = [5];
    m.wait(1.2);
    assert.deepEqual(m.lit, ['g1', 'g2']);
});

test('who comes to a machine others have in work, the job heard before, does not set it anew', () => {
    const goal = {id: 'g1', when: [{of: 'a', is: 3}], asked: 'bea-Job', set: {a: 0}};
    const others = at([goal], {recorded: ['bea-Job'], touched: true});
    others.values = [2];
    others.wait(2);
    assert.deepEqual([others.puts, others.values], [[], [2]]);
    // A machine nobody has touched is set; and so is one played with freely before the job is given.
    const fresh = at([goal], {recorded: ['bea-Job']});
    fresh.values = [2];
    fresh.wait(2);
    assert.deepEqual(fresh.puts, [[0]]);
    const played = at([goal], {touched: true});
    played.values = [2];
    played.wait(2);
    played.events.push('bea-Job');
    played.wait(2);
    assert.deepEqual(played.puts, [[0]]);
});

test('once a house rule has started the room again, its goals are to be reached again, from the first', () => {
    const m = at([{id: 'g1', when: [{of: 'a', is: 3}], set: {a: 1}}, {id: 'g2', when: [{of: 'a', is: 5}]}]);
    m.wait(0.2);
    m.values = [3];
    m.wait(1.2);
    m.values = [5];
    m.wait(1.2);
    assert.deepEqual(m.lit, ['g1', 'g2']);
    // The room forgets what was used, and the machine stands as the last goal left it.
    m.events.length = 0;
    m.resets = 1;
    m.wait(2);
    assert.deepEqual([m.values, m.lit], [[1], ['g1', 'g2']], 'set for the first goal, and nothing counts by itself');
    m.values = [3];
    m.wait(1.2);
    m.values = [5];
    m.wait(1.2);
    assert.deepEqual(m.lit, ['g1', 'g2', 'g1', 'g2']);
});

test('once a house rule has started the room again, what was used before it counts as not used', () => {
    const graph = {schema: 'vrroom-graph/1', objectives: [{id: 't', type: 'interact', title: 'T', target: 'm-goal-g1', required: true}],
        rules: []};
    const scene = {id: 's1', interactables: [], houserules: [{id: 'noise', name: 'Noise', reset: {}}]};
    const session = createSession({graph: graph, cmid: 1, attemptid: 0, contextid: 1, preview: true, scenes: [scene]});
    session.setScene('s1');
    session.record('interacted', 'object', 'm-goal-g1', 's1');
    assert.equal(session.wasUsed('m-goal-g1'), true);
    session.record('reset', 'rule', 'noise', 's1');
    assert.equal(session.wasUsed('m-goal-g1'), false);
    assert.equal(session.resets(), 1);
    session.record('interacted', 'object', 'm-goal-g1', 's1');
    assert.equal(session.wasUsed('m-goal-g1'), true);
});

test('with a hint goes whether its goal is still open', () => {
    const still = [];
    const m = {values: [0], events: [], now: 0};
    const goals = goalsAt([{id: 'g', when: [{of: 'a', is: 1}], hint: {text: 'Turn it.', by: 'pia', after: 2}}], {
        params: [{id: 'a', min: 0, max: 9}], values: () => m.values, shows: () => ({}), untouched: () => false, put: () => null}, {
        idOf: (id) => id, recorded: (id) => m.events.includes(id), record: (id) => m.events.push(id) > 0,
        hint: (text, by, open) => still.push(open)});
    const wait = (seconds) => {
        for (let t = 0; t < seconds; t += 0.1) {
            m.now += 100;
            goals.step(false, m.now);
        }
    };
    wait(3);
    assert.equal(still.length, 1);
    assert.equal(typeof still[0], 'function');
    assert.equal(still[0](), true);
    m.values = [1];
    wait(2);
    assert.deepEqual([m.events, still[0]()], [['g'], false]);
});
