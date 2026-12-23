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
import {createGoals, HINT, HINT_AGAIN, holds, LOOK, LOOK_MOST, valuesSet} from '../../runtime/builtin/amd/src/exhibitgoals.js';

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

test('what a goal begins with is put once, after a look at the last one or as a hand takes hold; and for a page opened again', () => {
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
    wait(LOOK_MOST - 1);
    assert.deepEqual(log, ['g1']);
    wait(1);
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
    wait(LOOK_MOST + 1.3);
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

test('the next job begun before its set is put is not wiped: the set comes as the hand takes hold, or not over a right machine', () => {
    const run = (work) => {
        const log = [];
        let now = 0;
        const m = {values: {a: 0, b: 1}, held: false, begun: false};
        const goals = createGoals([{id: 'g1', when: [{of: 'a', is: 1}]}, {id: 'g2', when: [{of: 'a', is: 3}], set: {a: 0, b: 7}}], {
            done: () => false, reached: (id) => log.push(id), untouched: () => false, begun: () => m.begun,
            put: (set, early) => {
                log.push(early ? 'put early' : 'put');
                // As exhibit.js: what the hand holds, or has changed since, stays.
                const keep = m.held || (early && m.begun) ? m.values.a : set.a;
                m.values = {...m.values, ...set, a: keep};
            }});
        m.wait = (seconds) => {
            for (let t = 0; t < seconds - 1e-9; t += 0.05) {
                now += 50;
                goals.step((id) => m.values[id], m.held, now);
            }
        };
        m.wait(0.1);
        m.values.a = 1;
        m.wait(1.2);
        work(m);
        return {log, values: m.values};
    };
    // Taken hold of three seconds later, worked on until it is right, let go long after the look has ended.
    const hand = run((m) => {
        m.wait(3);
        m.held = true;
        m.wait(0.1);
        m.values.a = 2;
        m.wait(3);
        m.values.a = 3;
        m.wait(1);
        m.held = false;
        m.wait(1.3);
    });
    assert.deepEqual(hand, {log: ['g1', 'put early', 'g2'], values: {a: 3, b: 7}});
    // Let go unfinished: what is there stays.
    const half = run((m) => {
        m.wait(1);
        m.held = true;
        m.values.a = 2;
        m.wait(1);
        m.held = false;
        m.wait(LOOK_MOST);
    });
    assert.deepEqual(half, {log: ['g1', 'put early'], values: {a: 2, b: 7}});
    // With the panel's slider no handle is held.
    const slider = run((m) => {
        m.wait(1);
        m.values.a = 2;
        m.begun = true;
        m.wait(LOOK_MOST);
    });
    assert.deepEqual(slider, {log: ['g1', 'put early'], values: {a: 2, b: 7}});
    // Right already as it would be put: it counts, nothing is wiped.
    const right = run((m) => {
        m.values.a = 3;
        m.wait(LOOK_MOST + 1.3);
    });
    assert.deepEqual(right, {log: ['g1', 'g2'], values: {a: 3, b: 1}});
});

test('the first goal\'s set is put as the room opens, unless somebody has the machine in work or has to give the job first', () => {
    const run = (goal, untouched) => {
        const log = [];
        const goals = createGoals([{id: 'g', when: [{of: 'a', is: 3}], set: {a: 2}, ...goal}], {done: () => false,
            reached: () => null, asked: () => false, untouched: () => untouched, put: (set) => log.push(set)});
        goals.step(() => 0, false, 50);
        goals.step(() => 0, false, 100);
        return log;
    };
    assert.deepEqual(run({}, true), [{a: 2}]);
    assert.deepEqual(run({}, false), []);
    assert.deepEqual(run({asked: 'pia-Job'}, true), []);
});

test('a goal\'s set goes through the machine\'s own limit, within the parameters\' range, and leaves alone what is kept', () => {
    const params = [{id: 'turns', min: 0, max: 10}, {id: 'gear', min: 0, max: 5}];
    // The engine stops at its buffer: five turns of the wheel, two for one in the last gear.
    const limit = ([turns, gear]) => [Math.min(turns, gear === 5 ? 2.5 : 10), gear];
    assert.deepEqual(valuesSet(params, [8, 0], {gear: 5}, {limit}), [2.5, 5]);
    assert.deepEqual(valuesSet(params, [8, 0], {gear: 9, turns: -1}, {}), [0, 5]);
    assert.deepEqual(valuesSet(params, [8, 1], {turns: 0, gear: 2}, {keep: (i) => i === 0}), [8, 2]);
});

test('the machine is not set anew while somebody still says why the last goal is right: it is as their next line comes', () => {
    const run = (line) => {
        const m = {values: {a: 0}, now: 0, line: null, puts: []};
        const goals = createGoals([{id: 'g1', when: [{of: 'a', is: 1}]}, {id: 'g2', when: [{of: 'a', is: 3}], set: {a: 0}}], {
            done: () => false, untouched: () => false, begun: () => false, nextLine: () => m.line, reached: () => {
                m.line = line;
            }, put: (set) => {
                m.puts.push(m.now);
                m.values = {...m.values, ...set};
            }});
        m.wait = (seconds) => {
            for (let t = 0; t < seconds - 1e-9; t += 0.05) {
                m.now += 50;
                goals.step((id) => m.values[id], false, m.now);
            }
        };
        m.wait(0.1);
        m.values.a = 1;
        m.wait(1.2);
        return m;
    };
    // A long reason, read out: 14 s.
    const long = run({do: 'say', text: 'Now one third.'});
    long.wait(13);
    assert.deepEqual([long.puts.length, long.values.a], [0, 1], 'what they made stands beside the words about it');
    long.line = null;
    long.wait(0.1);
    assert.deepEqual([long.puts.length, long.values.a], [1, 0], 'with the next job');
    // Another line that waits behind it does not keep the machine.
    const two = run({do: 'say', text: 'Now one third.'});
    two.wait(6);
    two.line = {do: 'say', text: 'Good luck!'};
    two.wait(0.1);
    assert.equal(two.puts.length, 1);
    // The reason clicked away at once: there is still a moment to look.
    const short = run({do: 'say', text: 'Now one third.'});
    short.wait(1);
    short.line = null;
    short.wait(1);
    assert.equal(short.puts.length, 0);
    short.wait(3);
    assert.equal(short.puts.length, 1);
    // Nobody has a line to come: time enough to read one.
    const none = run(null);
    none.wait(9);
    assert.equal(none.puts.length, 0);
    none.wait(1.2);
    assert.equal(none.puts.length, 1);
});
