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
 * Tests of a placed exhibit's goals (vrroomruntime_builtin/exhibitgoals): reached by hand, passed over, one after the other, and
 * after the page was closed.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitgoals.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGoals, HINT, HINT_AGAIN, holds, LOOK} from '../../runtime/builtin/amd/src/exhibitgoals.js';

const PIZZA = [
    {id: 'g1', when: [{of: 'a', is: 0.25}, {of: 'b', is: 0.5}, {of: 'cut', is: 4}]},
    {id: 'g2', when: [{of: 'sum', is: 0.625}], hold: 0.5},
];

/**
 * A machine in somebody's hands.
 *
 * @param {Object[]} goals
 * @param {string[]} [before] Goals reached on an earlier visit.
 * @returns {Object} {values, held, wait(seconds), log, goals}
 */
const machine = (goals, before = []) => {
    const m = {values: {a: 0, b: 0, cut: 2, sum: 0}, held: false, log: [], now: 5000};
    m.goals = createGoals(goals, {done: (id) => before.includes(id), reached: (id) => m.log.push(id)});
    m.wait = (seconds) => {
        for (let t = 0; t < seconds - 1e-9; t += 0.05) {
            m.now += 50;
            m.goals.step((id) => m.values[id], m.held, m.now);
        }
    };
    m.wait(0.1);
    return m;
};

test('all of it together, for a second, with no handle in the hand', () => {
    const m = machine(PIZZA);
    Object.assign(m.values, {a: 0.25, b: 0.5, cut: 2});
    m.wait(3);
    assert.deepEqual(m.log, [], 'the right amounts, but cut in two');
    m.values.cut = 4;
    m.held = true;
    m.wait(3);
    assert.deepEqual(m.log, [], 'still in the hand');
    m.held = false;
    m.wait(0.9);
    assert.deepEqual(m.log, []);
    m.wait(0.3);
    assert.deepEqual(m.log, ['g1']);
    m.wait(5);
    assert.deepEqual(m.log, ['g1'], 'once');
});

test('passed over on the way it does not count; come back to, it does', () => {
    const m = machine([{id: 'g', when: [{of: 'a', is: 0.6}]}]);
    for (let v = 0; v <= 1.0001; v += 0.1) {
        m.values.a = v;
        m.wait(0.2);
    }
    assert.deepEqual(m.log, []);
    m.values.a = 0.1 + 0.2 + 0.3;
    m.wait(1.2);
    assert.deepEqual(m.log, ['g']);
});

test('one after the other: the second waits for the first, and both can be reached in one visit', () => {
    const m = machine(PIZZA);
    m.values.sum = 0.625;
    m.wait(2);
    assert.deepEqual(m.log, []);
    Object.assign(m.values, {a: 0.25, b: 0.5, cut: 4, sum: 0.75});
    m.wait(2);
    m.values.sum = 0.625;
    m.wait(1);
    assert.deepEqual(m.log, ['g1', 'g2']);
    assert.equal(m.goals.current(), null);
});

test('the page opened again goes on with the next goal; a machine that already stands right must be moved first', () => {
    const again = machine(PIZZA, ['g1']);
    assert.equal(again.goals.current().id, 'g2');
    const m = {log: []};
    const goals = createGoals([{id: 'g', when: [{of: 'a', is: 1}]}], {done: () => false, reached: (id) => m.log.push(id)});
    let a = 1;
    const run = (from, to) => {
        for (let t = from; t <= to; t += 50) {
            goals.step(() => a, false, t);
        }
    };
    run(0, 3000);
    assert.deepEqual(m.log, [], 'nobody has touched it');
    a = 2;
    run(3050, 3100);
    a = 1;
    run(3150, 4300);
    assert.deepEqual(m.log, ['g']);
});

test('what a goal begins with is put once, after a look at the last one, never out of a hand; and for a page opened again', () => {
    const list = [{id: 'g1', when: [{of: 'a', is: 1}]}, {id: 'g2', when: [{of: 'a', is: 3}], set: {a: 0, b: 7}}];
    let values = {a: 0, b: 1};
    let held = false;
    const log = [];
    let now = 0;
    const env = (done, untouched) => ({done: (id) => done.includes(id), reached: (id) => log.push(id), untouched: () => untouched,
        put: (set) => {
            log.push('put');
            values = {...values, ...set};
        }});
    let goals = createGoals(list, env([], true));
    const wait = (seconds) => {
        for (let t = 0; t < seconds - 1e-9; t += 0.05) {
            now += 50;
            goals.step((id) => values[id], held, now);
        }
    };
    wait(0.1);
    assert.deepEqual(log, [], 'the first goal begins as the room opens');
    values.a = 1;
    wait(1.2);
    assert.deepEqual([log, values.a], [['g1'], 1], 'what they made is still to be seen');
    held = true;
    wait(LOOK + 1);
    assert.deepEqual(log, ['g1']);
    held = false;
    wait(0.1);
    assert.deepEqual([log, values], [['g1', 'put'], {a: 0, b: 7}]);
    values.a = 3;
    wait(1.2);
    assert.deepEqual(log, ['g1', 'put', 'g2']);
    goals = createGoals(list, env(['g1'], true));
    wait(0.1);
    assert.equal(log.length, 4, 'a new page: the machine is new, too');
    goals = createGoals(list, env(['g1'], false));
    wait(0.1);
    assert.equal(log.length, 4, 'somebody has it in work: left alone');
});

test('a job somebody has to give first: played freely before it nothing counts, made already it counts as it is given', () => {
    let given = false;
    let now = 0;
    const log = [];
    const values = {a: 0};
    const goals = createGoals([{id: 'g', when: [{of: 'a', is: 1}], asked: 'pia-Job', hint: {text: 'Look!', by: 'pia'}}], {
        done: () => false, reached: (id) => log.push(id), asked: (id) => id === 'pia-Job' && given,
        hint: (text, by) => log.push(`${by}: ${text}`)});
    const wait = (seconds) => {
        for (let t = 0; t < seconds - 1e-9; t += 0.05) {
            now += 50;
            goals.step((id) => values[id], false, now);
        }
    };
    wait(HINT + 10);
    values.a = 1;
    wait(5);
    assert.deepEqual(log, [], 'neither the goal nor a hint');
    given = true;
    wait(1.8);
    assert.deepEqual(log, ['g']);
});

test('what a goal begins with is put when its job is given, and not over what is right already', () => {
    const run = (made) => {
        let given = false;
        let now = 0;
        let values = {a: 0, take: 1};
        const log = [];
        const goals = createGoals([{id: 'g', when: [{of: 'a', is: 1}, {of: 'take', is: 0}], asked: 'pia-Job', set: {take: 0}}], {
            done: () => false, reached: (id) => log.push(id), asked: () => given, hint: () => null, untouched: () => true,
            put: (set) => {
                log.push('put');
                values = {...values, ...set};
            }});
        const wait = (seconds) => {
            for (let t = 0; t < seconds - 1e-9; t += 0.05) {
                now += 50;
                goals.step((id) => values[id], false, now);
            }
        };
        wait(2);
        assert.deepEqual(log, [], 'played freely before');
        values = {...values, ...made};
        wait(1);
        given = true;
        wait(2);
        values.a = 1;
        wait(2);
        return log;
    };
    assert.deepEqual(run({}), ['put', 'g']);
    assert.deepEqual(run({a: 1, take: 0}), ['g']);
});

test('what play has left standing right counts when its goal opens: nobody waits for a lamp before a right machine', () => {
    const log = [];
    let now = 0;
    let untouched = true;
    const values = {part: 1, turns: 0, across: 0.5};
    const goals = createGoals([{id: 'g1', when: [{of: 'part', is: 1}, {of: 'turns', is: 12}]},
        {id: 'g2', when: [{of: 'part', is: 0}, {of: 'across', is: 0.5}], set: {part: 0}}], {done: () => false,
        reached: (id) => log.push(id), untouched: () => untouched, put: (set) => Object.assign(values, set)});
    const wait = (seconds) => {
        for (let t = 0; t < seconds - 1e-9; t += 0.05) {
            now += 50;
            goals.step((id) => values[id], false, now);
        }
    };
    wait(1);
    untouched = false;
    values.turns = 12;
    wait(1.2);
    assert.deepEqual(log, ['g1']);
    wait(LOOK + 1.3);
    assert.deepEqual(log, ['g1', 'g2']);
});

test('the hint: after a while at the machine without success, again later, not for one who walked away, and new for each goal', () => {
    const log = [];
    let now = 0;
    const values = {a: 0};
    const goals = createGoals([{id: 'g1', when: [{of: 'a', is: 1}], hint: {text: 'one', by: 'pia'}},
        {id: 'g2', when: [{of: 'a', is: 2}], hint: {text: 'two', after: 20}}], {done: () => false,
        reached: (id) => log.push(id), hint: (text, by) => log.push(`${by}: ${text}`)});
    const wait = (seconds) => {
        for (let t = 0; t < seconds - 1e-9; t += 0.05) {
            now += 50;
            goals.step((id) => values[id], false, now);
        }
    };
    wait(HINT - 1);
    now += 600000;
    wait(0.4);
    assert.deepEqual(log, [], 'ten minutes elsewhere are not ten minutes of trying');
    wait(2);
    assert.deepEqual(log, ['pia: one']);
    wait(HINT_AGAIN + 1);
    assert.deepEqual(log, ['pia: one', 'pia: one']);
    values.a = 1;
    wait(1.2);
    values.a = 0;
    wait(19);
    assert.deepEqual(log.slice(2), ['g1']);
    wait(2);
    assert.deepEqual(log.slice(2), ['g1', ': two']);
});

test('either way round is right, a mixture is not', () => {
    const bars = (a, b) => [{of: 'a', is: a}, {of: 'b', is: b}];
    const goal = {id: 'g', when: bars(0.6, 0.45), or: [bars(0.45, 0.6)]};
    [[0.6, 0.45, ['g']], [0.45, 0.6, ['g']], [0.6, 0.6, []], [0.45, 0.45, []]].forEach(([a, b, log]) => {
        const m = machine([goal]);
        Object.assign(m.values, {a: a, b: b});
        m.wait(2);
        assert.deepEqual(m.log, log, `${a} and ${b}`);
    });
});

test('a range, a value the machine does not have, and no goals at all', () => {
    assert.equal(holds({of: 'n', min: 2, max: 3}, 2.5), true);
    assert.equal(holds({of: 'n', min: 2}, 1.9), false);
    assert.equal(holds({of: 'n', is: 1, within: 0.1}, 1.1), true);
    assert.equal(holds({of: 'n', is: 1}, undefined), false);
    assert.equal(holds({of: 'n', is: 1}, NaN), false);
    [undefined, null, [], [{id: 'x', when: []}]].forEach((none) => {
        const goals = createGoals(none, {done: () => false, reached: () => assert.fail('reached')});
        goals.step(() => 1, false, 0);
        assert.equal(goals.current(), null);
    });
});
