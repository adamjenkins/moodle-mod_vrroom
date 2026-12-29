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
 * Carrying in the list view (listcarry.js): a button per carried_into rule, which records the same took and carried as
 * walking does (a delivery that fires only a rule is "ignored" by classify, which is about tasks; one that does not
 * count is "refused"; the fire's value shows which counted), so it counts the same and is refused at the same rate: a used-up piece is not free until it is back,
 * and a piece delivered again within min_interval does not count.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/listcarry.test.mjs`.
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
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {carryActions, carryOnce, piecesOf} = await import('../../runtime/builtin/amd/src/listcarry.js');

const SCENES = [{id: 'room1', zones: [{id: 'pit', name: 'Fire pit'}, {id: 'shelf', name: 'Shelf'}], props: [
    {id: 'logs', name: 'Log', physics: {mass: 2, set: {count: 2}, respawn: {every: 10}}},
    {id: 'stone', name: 'Stone', physics: {mass: 1}},
    {id: 'bench', name: 'Bench', physics: {body: 'fixed'}},
    {id: 'sign', name: 'Sign'},
]}];

// No meter decay: the fire only changes when a delivery counts.
const GRAPH = {
    schema: 'vrroom-graph/1',
    meters: [{id: 'fire', name: 'The fire', start: 10, min: 0, max: 100, decay: 0, thresholds: []}],
    objectives: [],
    rules: [
        {id: 'feed', once: false, on: {on: 'carried_into', object: 'logs', zone: 'pit', label: 'Put a log on the fire'},
            actions: [{do: 'meter_add', meter: 'fire', amount: 10}, {do: 'remove_object', object: 'carried'}]},
        {id: 'stack', once: false, on: {on: 'carried_into', object: 'stone', zone: 'shelf', min_interval: 30},
            actions: [{do: 'meter_add', meter: 'fire', amount: 1}]},
        {id: 'nope', on: {on: 'carried_into', object: 'bench', zone: 'pit'}, actions: [{do: 'meter_add', meter: 'fire',
            amount: 1}]},
    ],
};

/**
 * A preview session at a chosen second of its clock.
 *
 * @param {Object} graph
 * @returns {Object} {session, at(seconds, fn)}
 */
const clocked = (graph = GRAPH) => {
    const realnow = Date.now;
    Date.now = () => 1_000_000;
    const session = createSession({graph: graph, cmid: 1, attemptid: 0, contextid: 1, preview: true});
    Date.now = realnow;
    session.active = true;
    return {session, at: (seconds, fn) => {
        Date.now = () => 1_000_000 + seconds * 1000;
        try {
            return fn();
        } finally {
            Date.now = realnow;
        }
    }};
};

const fire = (session) => session.local.meters.fire;

test('a button for each rule whose thing can be carried, named by the rule or by the thing and the zone', () => {
    const actions = carryActions(GRAPH, SCENES);
    assert.deepEqual(actions.map((a) => [a.rule, a.thing, a.zone, a.label, a.thingname, a.zonename, a.pieces, a.respawn]), [
        ['feed', 'logs', 'pit', 'Put a log on the fire', 'Log', 'Fire pit', ['logs', 'logs#1'], 10],
        ['stack', 'stone', 'shelf', '', 'Stone', 'Shelf', ['stone'], null],
    ]);
    assert.deepEqual(piecesOf({id: 'x', physics: {set: {count: 3}}}), ['x', 'x#1', 'x#2']);
});

test('carrying in the list counts as walking does; used-up pieces are not free until they are back', () => {
    const {session, at} = clocked();
    const actions = carryActions(GRAPH, SCENES);
    const feed = actions[0];
    assert.deepEqual(at(1, () => carryOnce(session, feed, actions)), {status: 'ignored', piece: 'logs'});
    assert.equal(fire(session), 20);
    assert.deepEqual(at(2, () => carryOnce(session, feed, actions)), {status: 'ignored', piece: 'logs#1'});
    assert.equal(fire(session), 30);
    // Both logs are used up: nothing to carry, nothing recorded.
    const before = session.allEvents().length;
    assert.deepEqual(at(3, () => carryOnce(session, feed, actions)), {status: 'none', piece: null});
    assert.equal(session.allEvents().length, before);
    // The first is back 10 s after it was used up.
    assert.deepEqual(at(10.5, () => carryOnce(session, feed, actions)), {status: 'none', piece: null});
    assert.deepEqual(at(11.5, () => carryOnce(session, feed, actions)), {status: 'ignored', piece: 'logs'});
    assert.equal(fire(session), 40);
});

test('a piece delivered again within min_interval does not count, as in the room', () => {
    const {session, at} = clocked();
    const actions = carryActions(GRAPH, SCENES);
    const stack = actions[1];
    assert.equal(at(1, () => carryOnce(session, stack, actions)).status, 'ignored');
    assert.equal(fire(session), 11);
    assert.equal(at(5, () => carryOnce(session, stack, actions)).status, 'refused');
    assert.equal(fire(session), 11);
    assert.equal(at(32, () => carryOnce(session, stack, actions)).status, 'ignored');
    assert.equal(fire(session), 12);
});

test('a meter with max_rate rises no faster from the list than from walking', () => {
    const graph = JSON.parse(JSON.stringify(GRAPH));
    // At most 1 a second: a bucket of 10, refilled at 1 a second.
    graph.meters[0].max_rate = 1;
    const {session, at} = clocked(graph);
    const actions = carryActions(graph, SCENES);
    const feed = actions[0];
    assert.equal(at(1, () => carryOnce(session, feed, actions)).piece, 'logs');
    assert.equal(fire(session), 20);
    // A second later the bucket holds 1: the second log adds 1, not 10.
    assert.equal(at(2, () => carryOnce(session, feed, actions)).piece, 'logs#1');
    assert.equal(fire(session), 21);
});

test('a collect task counted in a zone gets a button too, once for a thing and zone a rule already has', () => {
    const graph = JSON.parse(JSON.stringify(GRAPH));
    graph.objectives = [
        {id: 'stones', type: 'collect', targets: ['stone'], count: 1, into: 'pit'},
        {id: 'logs', type: 'collect', targets: ['logs'], count: 2, into: 'pit'},
        {id: 'anywhere', type: 'collect', targets: ['logs'], count: 1},
    ];
    assert.deepEqual(carryActions(graph, SCENES).map((a) => [a.rule, a.thing, a.zone]), [
        ['feed', 'logs', 'pit'], ['stack', 'stone', 'shelf'], ['', 'stone', 'pit'],
    ]);
});

test('a thing with the standard physical settings has its button, however they were written', () => {
    [{}, []].forEach((physics) => {
        const scenes = [{id: 'room1', zones: [{id: 'shelf', name: 'Shelf'}], props: [{id: 'cup', name: 'Cup', physics: physics}]}];
        const graph = {schema: 'vrroom-graph/1', meters: [], objectives: [], rules: [
            {id: 'put', on: {on: 'carried_into', object: 'cup', zone: 'shelf'}, actions: []}]};
        assert.equal(carryActions(graph, scenes).length, 1, JSON.stringify(physics));
    });
});

test('a thing of its own that can be carried has its button as a prop has', () => {
    const scenes = [{id: 'room1', zones: [{id: 'shelf', name: 'Shelf'}], interactables: [
        {id: 'cup', name: 'Cup', kind: 'grabbable', physics: {mass: 1}}, {id: 'vase', name: 'Vase', kind: 'model'}]}];
    const graph = {schema: 'vrroom-graph/1', meters: [], objectives: [], rules: ['cup', 'vase'].map((id) => (
        {id: `put-${id}`, on: {on: 'carried_into', object: id, zone: 'shelf'}, actions: []}))};
    assert.deepEqual(carryActions(graph, scenes).map((a) => [a.thing, a.thingname, a.pieces]), [['cup', 'Cup', ['cup']]]);
});
