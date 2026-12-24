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
 * Tests of portals (vrroomruntime_builtin/portals): which ways have no way back, the tasks left in a room, and when a
 * visitor's walk goes through a portal's opening.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/portals.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPortalWalk, crosses, isOneWay, tasksLeftIn} from '../../runtime/builtin/amd/src/portals.js';

const door = (to, id = 'to-' + to) => ({id: id, kind: 'portal', target: {scene: to, spawn: 's-' + to}});
const room = (id, items = [], more = {}) => ({id: id, name: id, spawn: [{id: 's-' + id}], interactables: items, ...more});
const move = (on, to) => ({id: 'r', on: on, actions: [{'do': 'teleport', target: 's-' + to}]});

test('A chain of rooms is one way at each door', () => {
    const scenes = [room('a', [door('b')]), room('b', [door('c')]), room('c')];
    assert.equal(isOneWay(scenes, {}, 'a', 'b'), true);
    assert.equal(isOneWay(scenes, {}, 'b', 'c'), true);
});

test('A way back through other rooms is a way back, and so is a door in the same room', () => {
    const scenes = [room('a', [door('b')]), room('b', [door('c')]), room('c', [door('a')]), room('d')];
    assert.equal(isOneWay(scenes, {}, 'a', 'b'), false);
    assert.equal(isOneWay(scenes, {}, 'b', 'c'), false);
    assert.equal(isOneWay(scenes, {}, 'a', 'a'), false);
    assert.equal(isOneWay(scenes, {}, 'a', 'gone'), false);
});

test('A door back that is hidden until a task is done is a way back', () => {
    const scenes = [room('a', [door('b')]), room('b', [door('a', 'back')])];
    const graph = {hidden: ['back'], rules: [{id: 'r', on: {on: 'objective_completed', objective: 'o'},
        actions: [{'do': 'show', target: 'back'}]}]};
    assert.equal(isOneWay(scenes, graph, 'a', 'b'), false);
});

test('A rule that moves the visitor is a way from the room it fires in', () => {
    const scenes = [room('a', [door('b')]), room('b', [], {zones: [{id: 'z-b'}], characters: [{id: 'c-queen'}]}),
        room('c', [], {zones: [{id: 'z-c'}]})];
    const entered = (zone) => ({on: 'event', verb: 'entered', type: 'zone', id: zone});
    assert.equal(isOneWay(scenes, {rules: [move(entered('z-b'), 'a')]}, 'a', 'b'), false);
    // The rule in a room one cannot get to from there is no help.
    assert.equal(isOneWay(scenes, {rules: [move(entered('z-c'), 'a')]}, 'a', 'b'), true);
    // By a task about that room, by a character's line in it, and by the clock, which runs in every room.
    const task = {objectives: [{id: 'o', type: 'visit_zone', zone: 'z-b', title: 'z-c'}],
        rules: [move({on: 'objective_completed', objective: 'o'}, 'a')]};
    assert.equal(isOneWay(scenes, task, 'a', 'b'), false);
    assert.equal(isOneWay(scenes, {rules: [move({on: 'event', verb: 'interacted', id: 'c-queen-Note'}, 'a')]}, 'a', 'b'), false);
    assert.equal(isOneWay(scenes, {rules: [move({on: 'time_reached', at: 60}, 'a')]}, 'a', 'b'), false);
});

test('A rule that waits for several tasks is a way from the room of each: any of them may be the last', () => {
    const scenes = [room('a', [door('b')]), room('b', [{id: 'bell'}]), room('c', [{id: 'lamp'}])];
    const graph = {objectives: [{id: 'light', type: 'interact', target: 'lamp'}, {id: 'ring', type: 'interact', target: 'bell'}],
        rules: [move({on: 'objective_completed', objective: 'light', and: ['ring']}, 'a')]};
    assert.equal(isOneWay(scenes, graph, 'a', 'b'), false);
});

test('A rule that has moved the visitor once and does so no more is no way back', () => {
    const scenes = [room('a', [door('b')]), room('b', [], {zones: [{id: 'z-b'}]})];
    const on = {on: 'event', verb: 'entered', type: 'zone', id: 'z-b'};
    assert.equal(isOneWay(scenes, {rules: [move(on, 'a')]}, 'a', 'b', new Set(['r'])), true);
    assert.equal(isOneWay(scenes, {rules: [{...move(on, 'a'), once: false}]}, 'a', 'b', new Set(['r'])), false);
});

test('A rule on a question, a sequence or the start is a way only from where that is', () => {
    const scenes = [room('a', [{id: 'h', kind: 'hotspot', content: {question: 1}}]), room('b', [door('c')]), room('c')];
    const objectives = [{id: 'q', type: 'answer_question', slot: 1}, {id: 's', type: 'sequence', steps: ['q']}];
    ['q', 's'].forEach((id) => assert.equal(isOneWay(scenes, {objectives: objectives,
        rules: [move({on: 'objective_completed', objective: id}, 'b')]}, 'b', 'c'), true, id));
    assert.equal(isOneWay(scenes, {rules: [move({on: 'start'}, 'b')]}, 'b', 'c'), true);
});

test('A door back that a rule closes for good, or that nothing ever shows, is no way back', () => {
    const scenes = [room('a', [door('b')]), room('b', [door('a', 'back')])];
    assert.equal(isOneWay(scenes, {hidden: ['back']}, 'a', 'b'), true);
    assert.equal(isOneWay(scenes, {rules: [{id: 'r', on: {on: 'start'}, actions: [{'do': 'hide', target: 'back'}]}]}, 'a', 'b'), true);
});

test('Tasks the visitor is not shown, and things already collected here, are not counted', () => {
    const scene = room('a', [{id: 'k1', kind: 'grabbable'}, {id: 'k3', kind: 'grabbable'}]);
    const graph = {objectives: [{id: 'keys', type: 'collect', targets: ['k1', 'k2']}, {id: 'secret', target: 'k3'}]};
    const state = graph.objectives.map((o) => ({id: o.id, required: true, status: 'available', target: o.target || null, slot: null}));
    const count = (hidden, collected) => tasksLeftIn(state, graph, scene, 'p',
        {hidden: new Set(hidden), collected: new Set(collected)});
    assert.equal(count([], []), 2);
    assert.equal(count(['secret'], []), 1);
    assert.equal(count(['secret'], ['k1']), 0);
});

test('The required tasks still open in the room are counted, the door itself not', () => {
    const scene = room('a', [door('b'), {id: 'h', kind: 'hotspot', content: {question: 2}}], {zones: [{id: 'z'}]});
    const defs = [{id: 'o1', zone: 'z'}, {id: 'o2', target: 'to-b'}, {id: 'o3', slot: 2}, {id: 'o4', target: 'elsewhere'},
        {id: 'o5', zone: 'z'}, {id: 'o6', zone: 'z'}];
    const state = defs.map((d) => ({slot: null, target: null, required: d.id !== 'o5',
        status: d.id === 'o6' ? 'completed' : 'locked', ...d}));
    assert.equal(tasksLeftIn(state, {objectives: defs}, scene, 'to-b'), 2);
});

/**
 * A visitor on a floor with one portal at the origin, 1.4 m wide, its opening across z = 0.
 *
 * @returns {Object} {walk, to(x, z) in steps of 5 cm, put(x, z), jump(x, z), gone: the times gone through, at}
 */
const visitor = () => {
    const me = {at: null, gone: [], shown: true, blocked: false};
    const portal = {id: 'p', item: {id: 'p', width: 1.4, height: 2.4}};
    me.walk = createPortalWalk({
        portals: () => (me.shown ? [portal] : []),
        body: () => [me.at[0], 1, me.at[1]],
        feet: () => [me.at[0], 0, me.at[1]],
        toLocal: (one, point) => point,
        toWorld: (one, point) => point,
        want: () => null,
        open: () => true,
        blocked: () => me.blocked,
        through: (one, back) => me.gone.push(back),
    });
    me.put = (x, z) => {
        me.at = [x, z];
        me.walk.placed();
        me.walk.update();
    };
    me.to = (x, z) => {
        const from = me.at;
        const steps = Math.ceil(Math.hypot(x - from[0], z - from[1]) / 0.05);
        for (let i = 1; i <= steps; i++) {
            me.at = [from[0] + (x - from[0]) * i / steps, from[1] + (z - from[1]) * i / steps];
            me.walk.update();
        }
    };
    me.jump = (x, z) => {
        const from = me.at;
        me.at = [x, z];
        me.walk.placed();
        me.walk.jumped([from[0], 1, from[1]], [from[0], 0, from[1]]);
    };
    return me;
};

test('Walking through the opening goes through, from either side, once', () => {
    [1, -1].forEach((side) => {
        const me = visitor();
        me.put(0.2, 3 * side);
        me.to(0.2, 0.1 * side);
        assert.equal(me.gone.length, 0, 'standing right in front of it does nothing');
        me.to(0.2, -0.3 * side);
        assert.equal(me.gone.length, 1);
        assert.ok(Math.abs(me.gone[0][2]) >= 0.8 && me.gone[0][2] * side > 0, 'back is in front of it');
    });
});

test('Passing beside it, along it, or over it does nothing', () => {
    const me = visitor();
    me.put(1, 3);
    me.to(1, -3);
    me.to(-3, -0.2);
    me.to(3, -0.2);
    assert.equal(me.gone.length, 0);
});

test('Put down in or right by a portal, it works only after one has left it', () => {
    const me = visitor();
    me.put(0, 0.3);
    me.to(0, -0.6);
    assert.equal(me.gone.length, 0, 'not sent straight on');
    me.to(0, -2);
    me.to(0, 1);
    assert.equal(me.gone.length, 1);
});

test('A portal that appears around the visitor waits too', () => {
    const me = visitor();
    me.shown = false;
    me.put(0, 2);
    me.to(0, 0.1);
    me.shown = true;
    me.to(0, -0.5);
    assert.equal(me.gone.length, 0);
});

test('Moved back by "Stay here", the next walk into it asks again; left in the opening, only after stepping away', () => {
    const me = visitor();
    me.put(0, 3);
    me.to(0, -0.1);
    const back = me.gone[0];
    me.at = [back[0], back[2]];
    me.walk.stay('p', true);
    me.walk.update();
    assert.equal(me.gone.length, 1, 'not by itself');
    me.to(0, -0.1);
    assert.equal(me.gone.length, 2);
    me.walk.stay('p', false);
    me.to(0, 0.5);
    me.to(0, -0.5);
    assert.equal(me.gone.length, 2);
    me.to(0, -1.2);
    me.to(0, 0.5);
    assert.equal(me.gone.length, 3);
});

test('Nothing happens while seated, in a cut scene or with a dialog open, nor when carried a long way', () => {
    const me = visitor();
    me.put(0, 3);
    me.blocked = true;
    me.to(0, -3);
    me.blocked = false;
    me.at = [0, 3];
    me.walk.update();
    assert.equal(me.gone.length, 0);
});

test('A jump through it or into its opening goes through; one beside it does not', () => {
    const me = visitor();
    me.put(0, 3);
    me.jump(0, 0.3);
    assert.equal(me.gone.length, 1);
    me.put(0, 3);
    me.jump(0, -3);
    assert.equal(me.gone.length, 2);
    me.put(3, 3);
    me.jump(3, -3);
    assert.equal(me.gone.length, 2);
});

test('A jump away from a portal one arrived beside is no way through it, on the screen or in a headset', () => {
    [true, false].forEach((placed) => {
        const me = visitor();
        me.put(0, 0.5);
        const from = me.at;
        me.at = [0, -0.3];
        if (placed) {
            me.walk.placed();
        }
        me.walk.jumped([from[0], 1, from[1]], [from[0], 0, from[1]]);
        assert.equal(me.gone.length, 0);
        me.walk.update();
        me.to(0, -3);
        me.to(0, 1);
        assert.equal(me.gone.length, 1, 'it works again once left');
    });
});

test('A flier whose eyes go through the foot of the opening goes through', () => {
    const size = {width: 1.4, height: 2.4};
    assert.equal(crosses([0, -0.5, 1], [0, -0.5, -1], size), true);
    assert.equal(crosses([0, -0.8, 1], [0, -0.8, -1], size), false);
    assert.equal(crosses([0, 2.6, 1], [0, 2.6, -1], size), false);
});
