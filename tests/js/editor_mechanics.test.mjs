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
import {carryablesOf, collectInto, groupTasksOf, keepGoing, peopleNeeded, scopeOf, setMeterField, uniqueId, zoneOfThing}
    from '../../amd/src/editor_mechanics-lazy.js';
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
    setMeterField(meter, 'common', 'sum');
    assert.equal(meter.common, 'sum');
    setMeterField(meter, 'common', 'whatever');
    assert.equal(meter.common, 'sum');
    setMeterField(meter, 'common', 'apart');
    assert.equal('common' in meter, false);
    setMeterField(meter, 'shown', 'sparkles');
    assert.equal(meter.shown, undefined);
    assert.deepEqual(validate({schema: 'vrroom-graph/1', meters: [meter], objectives: [], rules: []}), []);
});

test('a removed task goes out of the rules\' conditions, and what else they ask stays', async() => {
    const {removeObjectiveRefs} = await import('mod_vrroom/editor_logic-lazy');
    const say = [{do: 'say', text: 'Hello'}];
    const rule = (id, when) => ({id: id, on: {on: 'start'}, when: when, actions: say});
    const graph = {schema: 'vrroom-graph/1', objectives: [{id: 'b', type: 'interact', title: 'B', target: 'x'}], rules: [
        rule('r1', {not: {objective: 'a'}}),
        rule('r2', {all: [{objective: 'a'}, {has: 'key'}]}),
        rule('r3', {any: [{objective: 'b'}, {all: [{not: {objective: 'a'}}]}]}),
        rule('r4', {time: 'noon', is: 'after'}),
        {id: 'r5', on: {on: 'start'}, actions: say},
    ]};
    removeObjectiveRefs(graph, 'a');
    assert.deepEqual(graph.rules.map((r) => r.when), [undefined, {all: [{has: 'key'}]}, {any: [{objective: 'b'}]},
        {time: 'noon', is: 'after'}, undefined]);
    assert.equal('when' in graph.rules[0], false);
    assert.equal('when' in graph.rules[4], false);
});

test('an item a rule\'s condition asks for is in use, and is renamed there too', async() => {
    const {usesOf, renameItem} = await import('mod_vrroom/editor_items-lazy');
    const scene = {id: 's', items: [{id: 'key', name: 'Key'}]};
    const doc = {scenes: [scene], graph: {rules: [{id: 'r', on: {on: 'start'}, when: {not: {has: 'key'}}, actions: []}]}};
    assert.deepEqual(usesOf(doc, scene, 'key'), [{kind: 'rule', label: '1'}]);
    assert.equal(renameItem(doc, scene, 'key', 'pass'), true);
    assert.deepEqual(doc.graph.rules[0].when, {not: {has: 'pass'}});
});

test('a rule\'s condition can name what stands in any room', async() => {
    const {ruleStory, RULE_ATOMS} = await import('mod_vrroom/editor_logic-lazy');
    const {atoms} = await import('mod_vrroom/editor_conditions-lazy');
    const story = ruleStory({graph: {objectives: [{id: 'o', title: 'Ring'}],
        shuffles: [{id: 'race', name: 'The race', cards: [{id: 'a', task: 'o'}]}]}, scenes: [
        {id: 'one', interactables: [{id: 'bell', title: 'Bell'}], items: [{id: 'key', name: 'Key'}], clock: {times: {noon: 5}}},
        {id: 'two', interactables: [{id: 'gate', title: 'Gate'}], characters: [{id: 'bo', name: 'Bo',
            dialogue: {start: 'a', lines: {a: {text: 'Hi', replies: [{text: 'Bye', end: 'Done'}]}}}}]},
    ]}, [{cmid: 7, name: 'Quiz'}]);
    const offered = Object.fromEntries(atoms(RULE_ATOMS).map((a) => [a.key, a.options(story).map((o) => o.value)]));
    assert.deepEqual(offered, {ending: ['bo-Done'], objective: ['o'], time: ['noon'], activity: [7], object: ['bell', 'gate'],
        has: ['key'], round: Array.from({length: 50}, (_, i) => i + 1), shuffle: ['race/a', 'race/']});
});

test('what a rule keeps when it starts the room again: everything, some of it, or nothing', async() => {
    const {setKeep, removeObjectiveRefs} = await import('mod_vrroom/editor_logic-lazy');
    const action = {'do': 'start_again', target: 'bench'};
    setKeep(action, 'keep.items', ['key', 'pass']);
    setKeep(action, 'keep.tasks', ['*', 'o']);
    assert.deepEqual(action.keep, {items: ['key', 'pass'], tasks: 'all'});
    setKeep(action, 'keep.tasks', ['o', 'p']);
    setKeep(action, 'keep.items', []);
    assert.deepEqual(action.keep, {tasks: ['o', 'p']});
    const graph = {objectives: [], rules: [{id: 'r', on: {on: 'event', id: 'bell'}, actions: [action]}]};
    removeObjectiveRefs(graph, 'o');
    assert.deepEqual(graph.rules[0].actions, [{'do': 'start_again', target: 'bench', keep: {tasks: ['p']}}]);
    removeObjectiveRefs(graph, 'p');
    assert.deepEqual(graph.rules[0].actions, [{'do': 'start_again', target: 'bench'}]);
});

test('a meter waits while the student is away only when it is their own', () => {
    const meter = {id: 'night', name: 'Night', start: 5, min: 0, max: 10};
    setMeterField(meter, 'away', 'wait');
    assert.equal(meter.away, 'wait');
    setMeterField(meter, 'away', 'run');
    assert.equal(Object.hasOwn(meter, 'away'), false);
    setMeterField(meter, 'away', 'wait');
    setMeterField(meter, 'scope', 'room');
    assert.equal(Object.hasOwn(meter, 'away'), false);
    setMeterField(meter, 'away', 'wait');
    assert.equal(Object.hasOwn(meter, 'away'), false);
});

test('a preset\'s zone starts as the one the room already carries the thing into', () => {
    const graph = {rules: [{id: 'r', on: {on: 'carried_into', object: 'logs#2', zone: 'pit'}, actions: []}],
        objectives: [{id: 'o', type: 'collect', targets: ['stone'], into: 'shelf'}]};
    assert.equal(zoneOfThing(graph, 'logs'), 'pit');
    assert.equal(zoneOfThing(graph, 'stone'), 'shelf');
    assert.equal(zoneOfThing(graph, 'bench'), null);
});


test('"In a live room": each their own stores no scope, one for the whole room stores room, shared reads as room', () => {
    const meter = {id: 'fire', decay: 1};
    assert.equal(scopeOf(meter), 'personal');
    setMeterField(meter, 'scope', 'room');
    assert.equal(meter.scope, 'room');
    assert.equal(scopeOf(meter), 'room');
    setMeterField(meter, 'scope', 'personal');
    assert.deepEqual(meter, {id: 'fire', decay: 1});
    setMeterField(meter, 'scope', 'everyone');
    assert.equal(Object.hasOwn(meter, 'scope'), false);
    assert.equal(scopeOf({id: 'old', scope: 'shared'}), 'room');
    assert.equal(scopeOf({id: 'p', scope: 'personal'}), 'personal');
});

test('the presets write scope room only when chosen', () => {
    const plain = {schema: 'vrroom-graph/1', objectives: [], rules: []};
    keepGoing(plain, {name: 'Fire', thing: 'logs', zone: 'pit'});
    collectInto(plain, {thing: 'logs', zone: 'pit', count: 3});
    assert.equal(Object.hasOwn(plain.meters[0], 'scope'), false);
    assert.equal(Object.hasOwn(plain.objectives[0], 'scope'), false);
    const room = {schema: 'vrroom-graph/1', objectives: [], rules: []};
    keepGoing(room, {name: 'Fire', thing: 'logs', zone: 'pit', scope: 'room'});
    collectInto(room, {thing: 'logs', zone: 'pit', count: 3, scope: 'room'});
    assert.equal(room.meters[0].scope, 'room');
    assert.equal(room.objectives[0].scope, 'room');
});

test('people needed: the respawn pace or min_interval, whichever is slower, bounds one person', () => {
    const graph = {schema: 'vrroom-graph/1', objectives: [], rules: []};
    const id = keepGoing(graph, {name: 'Fire', thing: 'logs', zone: 'pit', decay: 4, amount: 15});
    const meter = graph.meters.find((m) => m.id === id);
    // Logs come back every 10 s (slower than the default min_interval 5): 15 / 10 = 1.5 a second; 4 / 1.5 -> 3 people.
    assert.deepEqual(peopleNeeded(graph, meter, [SCENE]), {perSecond: 1.5, decay: 4, people: 3});
    // Without the scenes the logs have no respawn: 15 every 5 s = 3 a second; 4 / 3 -> 2 people.
    assert.deepEqual(peopleNeeded(graph, meter, []), {perSecond: 3, decay: 4, people: 2});
    // A min_interval slower than the respawn wins.
    graph.rules[0].on.min_interval = 20;
    assert.deepEqual(peopleNeeded(graph, meter, [SCENE]), {perSecond: 0.75, decay: 4, people: 6});
    // One person keeps up.
    meter.decay = 0.5;
    assert.deepEqual(peopleNeeded(graph, meter, [SCENE]), {perSecond: 0.75, decay: 0.5, people: 1});
});

test('people needed: the best rule counts; once-only, other meters and other triggers do not', () => {
    const scene = {id: 's', props: [{id: 'logs', physics: {respawn: {every: 10}}}],
        interactables: [{id: 'coal', physics: {respawn: {every: 4}}}]};
    const meter = {id: 'fire', decay: 6};
    const add = (amount, m = 'fire') => ({'do': 'meter_add', meter: m, amount});
    const graph = {rules: [
        {id: 'a', once: false, on: {on: 'carried_into', object: 'logs#1', zone: 'pit'}, actions: [add(10)]},
        {id: 'b', once: false, on: {on: 'carried_into', object: 'coal', zone: 'pit'}, actions: [add(4), add(4)]},
        {id: 'c', on: {on: 'carried_into', object: 'coal', zone: 'pit'}, actions: [add(100)]},
        {id: 'd', once: false, on: {on: 'carried_into', object: 'coal', zone: 'pit'}, actions: [add(100, 'other')]},
        {id: 'e', once: false, on: {on: 'event', verb: 'interacted'}, actions: [add(100)]},
        {id: 'f', once: false, on: {on: 'carried_into', object: 'coal', zone: 'pit'}, actions: [add(-50)]},
    ]};
    // a: 10 / 10 = 1; b: (4 + 4) / max(4, 5) = 1.6, the best; 6 / 1.6 -> 4 people.
    assert.deepEqual(peopleNeeded(graph, meter, [scene]), {perSecond: 1.6, decay: 6, people: 4});
});

test('people needed: nothing to say for a meter that does not run down or that nothing adds to', () => {
    assert.equal(peopleNeeded({rules: []}, {id: 'fire', decay: 0}, []), null);
    assert.equal(peopleNeeded({rules: []}, {id: 'fire'}, []), null);
    assert.deepEqual(peopleNeeded({rules: []}, {id: 'fire', decay: 2}, []), {perSecond: 0, decay: 2, people: null});
    // min_interval 0 and no respawn: no bound, one person is enough.
    const graph = {rules: [{id: 'a', once: false, on: {on: 'carried_into', object: 'x', zone: 'z', min_interval: 0},
        actions: [{'do': 'meter_add', meter: 'fire', amount: 1}]}]};
    assert.deepEqual(peopleNeeded(graph, {id: 'fire', decay: 2}, []), {perSecond: Infinity, decay: 2, people: 1});
});

test('group tasks and the people each takes: together (people, or its objects), heavy things (physics.needs)', () => {
    const graph = {objectives: [{id: 'both', title: 'Both rods on the mat', type: 'together', zones: ['mat'], people: 3},
        {id: 'greet', type: 'interact', target: 'door'}],
    rules: [{id: 'levers', on: {on: 'together', objects: ['l1', 'l2']}, actions: []}]};
    const scenes = [{props: [{id: 'log', name: 'Log', physics: {needs: 2}}, {id: 'cup', physics: {}}]}];
    assert.deepEqual(groupTasksOf(graph, scenes), [{name: 'Both rods on the mat', people: 3, kind: 'together'},
        {name: 'levers', people: 2, kind: 'together'}, {name: 'Log', people: 2, kind: 'heavy'}]);
    assert.deepEqual(groupTasksOf({objectives: [{id: 'greet', type: 'interact'}]}, []), []);
});

test('bug: the group tasks notice names what each number is (2 people at once, 2 people to carry), not "(2)"', async() => {
    const {groupTasksLine} = await import('mod_vrroom/editor_mechanics-lazy');
    const graph = {objectives: [{id: 'together', type: 'together', title: 'Lift a log onto the fire together',
        objects: ['logs'], zones: ['fire_ring'], people: 2}], rules: [{id: 'chorus', on: {on: 'together', objects: ['a', 'b', 'c']}}]};
    const scenes = [{interactables: [{id: 'logs', name: 'Log', physics: {needs: 2, set: {count: 6}}}]}];
    const str = {storytasktogether: '{$a->people} people at once', storytaskheavy: '{$a->people} people to carry'};
    assert.equal(groupTasksLine(groupTasksOf(graph, scenes), str),
        'Lift a log onto the fire together: 2 people at once; chorus: 3 people at once; Log: 2 people to carry');
});

test('a task taken out is forgotten where it was hidden, shown or hidden too; a thing of the same name is not', async() => {
    const {removeObjectiveRefs} = await import('mod_vrroom/editor_logic-lazy');
    const graph = () => ({hidden: ['q', 'cup'], objectives: [], rules: [
        {id: 'r', on: {on: 'start'}, actions: [{do: 'show', target: 'q'}, {do: 'show', target: 'cup'}]}]});
    const task = graph();
    removeObjectiveRefs(task, 'q');
    assert.deepEqual(task.hidden, ['cup']);
    assert.deepEqual(task.rules[0].actions, [{do: 'show', target: 'cup'}]);
    const thing = graph();
    removeObjectiveRefs(thing, 'cup', new Set(['cup']));
    assert.deepEqual(thing, graph());
});

test('a task taken out is no longer waited for: the rule waits for the others, and goes with its last', async() => {
    const {removeObjectiveRefs} = await import('mod_vrroom/editor_logic-lazy');
    const graph = {objectives: [], rules: [
        {id: 'r', on: {on: 'objective_completed', objective: 'a', and: ['b', 'c']}, actions: [{do: 'finish'}]}]};
    removeObjectiveRefs(graph, 'b');
    assert.deepEqual(graph.rules[0].on, {on: 'objective_completed', objective: 'a', and: ['c']});
    removeObjectiveRefs(graph, 'a');
    assert.deepEqual(graph.rules[0].on, {on: 'objective_completed', objective: 'c'});
    removeObjectiveRefs(graph, 'c');
    assert.deepEqual(graph.rules, []);
});
