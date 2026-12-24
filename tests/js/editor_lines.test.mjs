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

/*
 * Rides along a line in the room editor (editor_lines-lazy.js): the stops and barriers it makes itself, what a change of a point
 * takes along, and what it offers to tasks and rules.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyLine, LINE_STRINGS, lineFields} from '../../amd/src/editor_lines-lazy.js';
import {graphReferences} from '../../amd/src/editor_layout-lazy.js';
import {createModel, rideTargets} from '../../amd/src/editor_model-lazy.js';

globalThis.window = globalThis;

const boat = () => ({id: 'boat', kind: 'model', name: 'Boat', position: [1, 0, 2], physics: {body: 'dynamic'}});
const tools = () => {
    let n = 0;
    return {newId: (prefix) => `${prefix}-${++n}`, barrier: 'Barrier'};
};
const made = (...changes) => {
    const scene = {id: 'bay', props: [], interactables: [boat()]};
    const [object] = scene.interactables;
    const own = tools();
    const change = (path, raw) => applyLine(scene, object, path, raw, own);
    assert.equal(change('on', true), true);
    changes.forEach(([path, raw]) => assert.equal(change(path, raw), true, path));
    return {scene, object, change, line: object.line, ids: () => object.line.stops.map((stop) => `${stop.at} ${stop.id}`)};
};

test('a ride begins with a stop at each end, and a barrier at each', () => {
    const {scene, object, line} = made();
    assert.equal(object.physics, undefined, 'the physics lets go of it');
    assert.deepEqual(line.points, [[1, 0, 2], [1, 0, -4]]);
    assert.deepEqual(line.stops.map((stop) => [stop.at, stop.off]), [[0, [1, 0, 4]], [1, [1, 0, -6]]]);
    assert.deepEqual(scene.props.map((gate) => gate.id), line.stops.map((stop) => stop.gate));
    assert.deepEqual(scene.props[0].position, [1, 0.5, 3.2], 'between the boat and where one gets off');
});

test('a new last point is a stop, and the old end stays one; a stop goes with its barrier', () => {
    const {scene, change, ids} = made(['add', '']);
    assert.deepEqual(ids(), ['0 stop-1', '1 stop-2', '2 stop-3']);
    assert.equal(scene.props.length, 3);
    change('stop.1', false);
    assert.deepEqual(ids(), ['0 stop-1', '2 stop-3']);
    assert.equal(scene.props.length, 2);
    change('stop.2', false);
    assert.deepEqual(ids(), ['0 stop-1', '2 stop-3'], 'the end of a line is always a stop');
    change('remove.1');
    assert.deepEqual(ids(), ['0 stop-1', '1 stop-3'], 'a stop keeps its id, which tasks name');
    assert.equal(change('remove.0'), false, 'a line has two points');
});

test('a stop and its barrier go where the point goes, and the first point is where the thing is', () => {
    const {scene, object, line, change} = made();
    change('points.0.0', '3');
    assert.deepEqual([object.position, line.points[0], line.stops[0].off], [[3, 0, 2], [3, 0, 2], [3, 0, 4]]);
    assert.deepEqual(scene.props[0].position, [3, 0.5, 3.2]);
    change('off.0', [6, 0, 2]);
    assert.deepEqual([scene.props[0].position, scene.props[0].rotation], [[4.8, 0.5, 2], [0, 90, 0]], 'across the new way off');
});

test('values out of their limits change nothing, and a timetable never ends', () => {
    const {line, change} = made();
    assert.deepEqual(['0', '6', '', 'x'].map((speed) => change('speed', speed)), [false, false, false, false]);
    assert.equal(line.speed, 2);
    change('starts', 'always');
    change('goes', 'once');
    assert.deepEqual([line.goes, line.starts], ['once', 'on']);
    change('starts', 'always');
    assert.deepEqual([line.goes, line.starts], ['back', 'always']);
});

test('without the ride its barriers are gone', () => {
    const {scene, object, change} = made();
    change('on', false);
    assert.deepEqual([object.line, scene.props], [undefined, []]);
});

test('a thing that is moved takes its line along, a copy has barriers of its own, and a deleted ride takes its barriers', () => {
    const {scene} = made();
    const model = createModel({scenes: [scene]});
    const now = () => model.getDocument().scenes[0];
    model.transact('move', (draft) => {
        draft.scenes[0].interactables[0].position = [2, 0, 2];
    });
    assert.deepEqual(now().interactables[0].line.points, [[2, 0, 2], [2, 0, -4]]);
    assert.deepEqual(now().props[0].position, [2, 0.5, 3.2]);
    model.transact('copy', (draft) => {
        const [first] = draft.scenes[0].interactables;
        draft.scenes[0].interactables.push({...JSON.parse(JSON.stringify(first)), id: 'boat-2', position: [9, 0, 2]});
    });
    const gates = now().interactables.flatMap((object) => object.line.stops.map((stop) => stop.gate));
    assert.equal(new Set(gates).size, 4);
    assert.deepEqual(now().props.map((gate) => gate.position[0]), [2, 2, 9, 9]);
    model.transact('delete', (draft) => {
        draft.scenes[0].interactables.shift();
    });
    assert.deepEqual(now().props.map((gate) => gate.position[0]), [9, 9]);
});

test('the fields: every string is there, and an end has no box for being a stop', () => {
    const {scene, object} = made(['add', '']);
    const str = Object.fromEntries([...LINE_STRINGS, 'editorpositionx', 'editorpositiony', 'editorpositionz']
        .map((key) => [key, key]));
    const field = (id, label, path, type, extra) => {
        assert.equal(typeof label, 'string', path);
        return {id, label, path, type, ...extra};
    };
    const option = (value, label, selected) => ({value, label, selected});
    const fields = lineFields(scene, object, str, {field, option});
    assert.deepEqual(fields.filter((one) => one.path.startsWith('line.stop.')).map((one) => one.path), ['line.stop.1']);
    assert.ok(fields.flatMap((one) => one.buttons || []).every((one) => one.label && one.title));
    assert.equal(new Set(fields.map((one) => one.id)).size, fields.length);
    assert.equal(lineFields(scene, boat(), str, {field, option}).length, 1, 'one box until it is ticked');
});

test('tasks and rules can name a ride at its stops', () => {
    const {scene, change} = made();
    change('name.1', 'Island');
    const words = {at: '{thing} at {stop}', left: '{thing} leaves {stop}', stop: 'stop {$a}'};
    assert.deepEqual(rideTargets(scene, words), [
        {value: 'boat-at-stop-1', label: 'Boat at stop 1'}, {value: 'boat-left-stop-1', label: 'Boat leaves stop 1'},
        {value: 'boat-at-stop-2', label: 'Boat at Island'}, {value: 'boat-left-stop-2', label: 'Boat leaves Island'},
    ]);
});

test('a ride that a task or a rule needs at a stop is needed itself', () => {
    const {scene} = made();
    const uses = (graph) => graphReferences({scenes: [scene], graph}, new Set(['boat'])).map((one) => one.type);
    assert.deepEqual(uses({objectives: [{type: 'interact', target: 'boat-at-stop-2'}]}), ['objective']);
    assert.deepEqual(uses({rules: [{on: {on: 'event', id: 'boat-left-stop-1'}}, {actions: [{do: 'ride', object: 'boat'}]}]}),
        ['rule', 'rule']);
    assert.deepEqual(uses({objectives: [{type: 'interact', target: 'boat-at-stop-9'}]}), []);
});
