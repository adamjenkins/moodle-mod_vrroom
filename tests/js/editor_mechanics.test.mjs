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
 * The editor's Mechanics presets (editor_mechanics-lazy.js): what each writes into the task graph validates, and the
 * evaluator runs it as meant: the fire fed by carrying, low, out and the attempt failed; three logs collected.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_mechanics.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {carryablesOf, collectInto, keepGoing, setMeterField, uniqueId, zoneOfThing} from '../../amd/src/editor_mechanics-lazy.js';
import {evaluate, validate} from '../../runtime/builtin/amd/src/graph.js';

const SCENE = {id: 'camp', zones: [{id: 'pit', name: 'Fire pit'}], props: [
    {id: 'logs', name: 'Log', physics: {mass: 2, set: {count: 3}, respawn: {every: 10}}},
    {id: 'stone', name: 'Stone', physics: {mass: 1, body: 'dynamic'}},
    {id: 'plate', name: 'Plate', physics: {body: 'fixed', plate: {}}},
    {id: 'bench', name: 'Bench', physics: {body: 'fixed'}},
    {id: 'glass', name: 'Glass', physics: {carry: false}},
    {id: 'sign', name: 'Sign'},
]};

const ev = (verb, type, id, t, related) => ({verb, type, id, scene: null, fraction: null, t, related});
const carry = (piece, t) => [ev('took', 'object', piece.split('#')[0], t, piece), ev('carried', 'zone', 'pit', t + 1, piece)];

test('the things a room has to carry: physical, dynamic, not a plate, not "carry: false"', () => {
    assert.deepEqual(carryablesOf(SCENE), [{value: 'logs', label: 'Log', pieces: 3}, {value: 'stone', label: 'Stone', pieces: 1}]);
});

test('ids are new, and kept to the id pattern', () => {
    assert.equal(uniqueId('The fire', new Set()), 'the_fire');
    assert.equal(uniqueId('fire', new Set(['fire', 'fire2'])), 'fire3');
    assert.equal(uniqueId('3 logs', new Set()), 'm_3_logs');
});

test('"Keep it going": valid, fed by carrying, warned when low, fails the attempt when out', () => {
    const graph = {schema: 'vrroom-graph/1', objectives: [], rules: []};
    const id = keepGoing(graph, {name: 'The fire', thing: 'logs', zone: 'pit', look: 'flames', start: 30, decay: 1,
        amount: 15, low: 20, lowtext: 'Low!', outtext: 'Out.', fail: true, reason: 'The fire went out'});
    assert.equal(id, 'the_fire');
    assert.deepEqual(validate(graph), []);
    assert.deepEqual(graph.rules.map((r) => r.id), ['the_fire_feed', 'the_fire_look', 'the_fire_low', 'the_fire_out']);

    // Two logs carried in at 2 s and 5 s: 30 - 2 + 15 = 43, then 43 - 3 + 15 = 55.
    const events = [...carry('logs', 1), ...carry('logs#1', 4)];
    let result = evaluate(graph, events, {now: 6});
    assert.equal(result.meters[id], 54);
    assert.equal(result.failed, null);
    assert.deepEqual(result.effects.filter((e) => e.do === 'remove_object').map((e) => e.target), ['logs', 'logs#1']);

    // Left alone, it is low at 20 (a say), then out at 0: the notice and the failed attempt.
    result = evaluate(graph, events, {now: 70});
    assert.equal(result.effects.filter((e) => e.do === 'say').map((e) => e.text).join(' / '), 'Low! / Out.');
    assert.equal(result.failed, 'The fire went out');
});

test('"Keep it going" without the failing, the look or the texts: only the meter and its feeding', () => {
    const graph = {schema: 'vrroom-graph/1', meters: [{id: 'fire', name: 'x', start: 1}], objectives: [], rules: []};
    const id = keepGoing(graph, {name: 'fire', thing: 'stone', zone: 'pit', look: '', lowtext: '', outtext: '',
        fail: false, reason: 'ignored'});
    assert.equal(id, 'fire2');
    assert.deepEqual(validate(graph), []);
    assert.deepEqual(graph.rules.map((r) => r.id), ['fire2_feed']);
    assert.equal(evaluate(graph, [], {now: 500}).failed, null);
});

test('"Collect into a zone": valid, and three logs carried in complete it', () => {
    const graph = {schema: 'vrroom-graph/1', objectives: [], rules: []};
    const id = collectInto(graph, {title: 'Three logs on the fire', thing: 'logs', zone: 'pit', count: 3});
    assert.deepEqual(validate(graph), []);
    const events = [...carry('logs', 1), ...carry('logs#1', 10)];
    assert.equal(evaluate(graph, events).objectives[id].status, 'available');
    assert.equal(evaluate(graph, [...events, ...carry('logs#2', 20)]).objectives[id].status, 'completed');
});

test('a meter\'s fields keep it valid: start and thresholds stay within its range', () => {
    const meter = {id: 'fire', name: 'Fire', start: 80, min: 0, max: 100, thresholds: [{id: 'low', at: 60, direction: 'down'}]};
    setMeterField(meter, 'max', '50');
    assert.deepEqual([meter.max, meter.start, meter.thresholds[0].at], [50, 50, 50]);
    setMeterField(meter, 'min', '70');
    assert.equal(meter.min, 0);
    setMeterField(meter, 'decay', '-3');
    assert.equal(meter.decay, 0);
    setMeterField(meter, 'shown', 'sparkles');
    assert.equal(meter.shown, undefined);
    assert.deepEqual(validate({schema: 'vrroom-graph/1', meters: [meter], objectives: [], rules: []}), []);
});

test('a preset\'s zone starts as the one the room already carries the thing into', () => {
    const graph = {rules: [{id: 'r', on: {on: 'carried_into', object: 'logs#2', zone: 'pit'}, actions: []}],
        objectives: [{id: 'o', type: 'collect', targets: ['stone'], into: 'shelf'}]};
    assert.equal(zoneOfThing(graph, 'logs'), 'pit');
    assert.equal(zoneOfThing(graph, 'stone'), 'shelf');
    assert.equal(zoneOfThing(graph, 'bench'), null);
});

