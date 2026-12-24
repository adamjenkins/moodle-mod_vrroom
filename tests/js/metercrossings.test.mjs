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
 * Meters that run down again and again over a long time, in the browser's evaluator: an evaluation ends in a bounded number
 * of steps, and the room is in the state it would have come to step by step. tests/local/graph/meter_crossings_test.php has
 * the same cases and values for the server's.
 *
 * The timer loses 5 a second from 100 and is set back up at 0, with a line: once every 20 seconds.
 *
 * Run from the repository root: node --test tests/js/metercrossings.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {evaluate, validate} from '../../runtime/builtin/amd/src/graph.js';
import {english} from './support/lang-en.mjs';

const MOST = 20000;
const DAY = 86400;
const meter = (id, start, decay) => ({id, name: id, min: 0, max: 100, start, decay, scope: 'room',
    thresholds: [{id: 'zero', at: 0, direction: 'down'}]});
const atZero = (id, actions) => ({id: `at${id}`, once: false, on: {on: 'meter', meter: id, threshold: 'zero'}, actions});
const room = (decay = 5, {meters = [], rules = [], actions = []} = {}) => ({
    schema: 'vrroom-graph/1',
    objectives: [],
    meters: [meter('timer', 100, decay), ...meters],
    rules: [atZero('timer', [{'do': 'meter_set', meter: 'timer', value: 100}, {'do': 'say', text: 'Tick'}, ...actions]), ...rules],
});
const runTo = (graph, now, times = [], options = {}) => evaluate(graph, times.map((t) => ({verb: 'interacted', type: 'object',
    id: 'cup', scene: 's', fraction: null, t})), {now, ...options});
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-4, `${actual} is not ${expected}`);
const bounded = (result, most = MOST) => assert.ok(result.effects.length <= most, `${result.effects.length} lines`);

test('an ordinary timer keeps every time it comes round', () => {
    const result = runTo(room(50), 7199);
    assert.equal(result.effects.length, 3599);
    near(result.meters.timer, 50);
});

test('a timer rings on for two hours while nobody does anything', () => {
    [[1, 7199], [2, 3599], [10, 719]].forEach(([seconds, rings]) => {
        assert.equal(runTo(room(100 / seconds), 7199.5).effects.length, rings, `every ${seconds} seconds`);
    });
});

test('the timer rings every time in the visits of four months: half an hour a day, and ten minutes more', () => {
    const times = Array.from({length: 120}, (_, day) => [...Array(30).keys(), 40].map((minute) => day * DAY + minute * 60 + 1)).flat();
    [[10, 240], [60, 40]].forEach(([seconds, rings]) => {
        const result = runTo(room(100 / seconds), times[times.length - 1], times);
        const last = result.effects.filter((effect) => effect.event > times.length - 31);
        assert.equal(last.length, rings, `every ${seconds} seconds`);
    });
});

test('a timer left for weeks ends in bounded steps, where it would be by then', () => {
    const result = runTo(room(), 30 * DAY + 7);
    bounded(result);
    near(result.meters.timer, 65);
});

test('a room meter in a live room ends in bounded steps', () => {
    // The room's timer follows the driver's last word; the student's own ticks beside it.
    const graph = room(5, {meters: [meter('fire', 100, 0)]});
    const result = runTo(graph, 30 * DAY + 7, [], {shared: {meters: ['fire'], present: [[0, 90 * DAY]],
        track: {fire: [[0, 100, 0]]}}});
    bounded(result);
    near(result.meters.timer, 65);
});

test('a very fast timer ends in bounded steps', () => {
    bounded(runTo(room(100000), 100));
});

test('a rate set by a rule and time pressure are bounded too', () => {
    const graph = room(0, {rules: [{id: 'go', on: {on: 'start'}, actions: [{'do': 'meter_decay', meter: 'timer', rate: 10}]}]});
    const result = runTo(graph, 30 * DAY + 7, [], {timepressure: 0.5});
    bounded(result);
    near(result.meters.timer, 65);
});

test('after weeks the timer goes on for the student', () => {
    const result = runTo(room(), 30 * DAY + 50, [1000000, 30 * DAY]);
    bounded(result, 2 * MOST);
    assert.equal(result.effects.filter((effect) => effect.event === 2).length, 2);
    near(result.meters.timer, 50);
});

test('a slow meter fails the attempt at its own time', () => {
    const graph = room(5, {meters: [meter('air', 100, 0.0002777)],
        rules: [atZero('air', [{'do': 'fail_attempt', reason: 'No air left'}])]});
    const alive = runTo(graph, 360000);
    assert.equal(alive.failed, null);
    near(alive.meters.air, 0.028);
    bounded(alive, MOST / 2);
    assert.equal(runTo(graph, 360200).failed, 'No air left');
});

test('a meter the timer wears down ends the attempt at its own time', () => {
    const graph = room(5, {meters: [meter('rope', 100, 0)], rules: [atZero('rope', [{'do': 'end_attempt'}])],
        actions: [{'do': 'meter_add', meter: 'rope', amount: -0.002}]});
    const holds = runTo(graph, 900000);
    assert.equal(holds.ended, false);
    near(holds.meters.rope, 10);
    bounded(holds);
    assert.equal(runTo(graph, 1000100).ended, true);
});

test('a meter the timer keeps going never runs out', () => {
    const graph = room(5, {meters: [meter('fire', 100, 1)],
        rules: [atZero('fire', [{'do': 'fail_attempt', reason: 'The fire is out'}])],
        actions: [{'do': 'meter_add', meter: 'fire', amount: 25}]});
    const result = runTo(graph, 30 * DAY + 7);
    assert.equal(result.failed, null);
    near(result.meters.fire, 93);
    bounded(result);
});

test('timers that never come round together end too, and a fail is kept', () => {
    const graph = room(14.0380377, {meters: [meter('other', 100, 8.4994795), meter('air', 100, 0.0002777)], rules: [
        atZero('other', [{'do': 'meter_set', meter: 'other', value: 100}, {'do': 'say', text: 'Tock'}]),
        atZero('air', [{'do': 'fail_attempt', reason: 'No air left'}]),
    ]});
    const result = runTo(graph, 30 * DAY);
    assert.equal(result.failed, 'No air left');
    bounded(result);
});

test('the check refuses a timer that comes round too fast, and a rate over the most', () => {
    assert.deepEqual(english(validate(room(1000))),
        ['rules[0] comes round too fast: the meter it sets back up must take at least 1 second to run down again']);
    assert.deepEqual(validate(room(100)), []);
    assert.equal(validate(room(5, {actions: [{'do': 'meter_decay', meter: 'timer', rate: 200}]})).length, 1);
    const once = room(1000);
    once.rules[0].once = true;
    assert.deepEqual(validate(once), []);
    assert.deepEqual(english(validate(room(5, {meters: [meter('air', 100, 1001)],
        rules: [atZero('air', [{'do': 'meter_decay', meter: 'air', rate: 1000.5}])]}))),
    ['meters[1].decay must be a number from 0 to 1000', 'rules[1].actions[0].rate must be a number from 0 to 1000']);
});

test('the browser and the server have the same numbers', () => {
    const read = (path) => fs.readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
    const numbers = (source, pattern) => Object.fromEntries(Array.from(source.matchAll(pattern),
        ([, name, value]) => [name, value]));
    const php = numbers(read('classes/local/graph/evaluator.php') + read('classes/local/graph/graph_validator.php'),
        /const (MAX_CLOCK_STEPS|MAX_STRETCH_STEPS|LONG_STRETCH|MAX_ABSENCE_STEPS|MAX_LOOKS|SAME_VALUE|SAME_TIME|MAX_DECAY|MIN_REPEAT) = ([^;]+);/g);
    const js = numbers(read('runtime/builtin/amd/src/graph.js'),
        /const (MAX_CLOCK_STEPS|MAX_STRETCH_STEPS|LONG_STRETCH|MAX_ABSENCE_STEPS|MAX_LOOKS|SAME_VALUE|SAME_TIME|MAX_DECAY|MIN_REPEAT) = ([^;]+);/g);
    assert.equal(Object.keys(js).length, 9);
    assert.deepEqual(php, js);
});
