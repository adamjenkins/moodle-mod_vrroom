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
 * Things that hands work in the room editor (mod_vrroom/editor_handles-lazy): the fields, what a change of one takes along, and
 * what tasks and rules are offered.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_handles.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyHandle, HANDLE_STRINGS, handleFields, handleTargets, mayHandle} from '../../amd/src/editor_handles-lazy.js';
import {graphReferences} from '../../amd/src/editor_layout-lazy.js';
import {createModel} from '../../amd/src/editor_model-lazy.js';

globalThis.window = globalThis;

const WORDS = {stop: 'Stop {$a}', button: 'Handle'};
const made = (...changes) => {
    const scene = {id: 'mill', props: [{id: 'jar', name: 'Jar'}], interactables: [{id: 'lever', kind: 'model', name: 'Lever'}]};
    const [object] = scene.interactables;
    const change = (path, raw) => applyHandle(scene, object, path, raw, WORDS);
    assert.equal(change('on', true), true);
    changes.forEach(([path, raw]) => assert.equal(change(path, raw), true, path));
    return {scene, object, change, stops: () => object.handle.stops.map((stop) => `${stop.id} ${stop.name} ${stop.at}`)};
};

test('A handle begins as a lever with a stop at each end', () => {
    const {object, stops, change} = made();
    assert.deepEqual(stops(), ['stop-1 Stop 1 0', 'stop-2 Stop 2 90']);
    assert.deepEqual([object.handle.kind, object.handle.axis, object.handle.from, object.handle.to], ['turn', 'x', 0, 90]);
    change('on', false);
    assert.equal(object.handle, undefined);
});

test('What the physics or a line moves gets none', () => {
    assert.equal(mayHandle({kind: 'model'}), true);
    assert.equal(mayHandle({kind: 'hotspot'}), false);
    const thing = {id: 'a', kind: 'grabbable', physics: {body: 'dynamic'}};
    assert.equal(applyHandle({}, thing, 'on', true, WORDS), false);
    assert.equal(thing.handle, undefined);
});

test('Its stops go along with its ends, and keep their ids', () => {
    const {change, stops, object} = made(['stopadd', ''], ['start', '45'], ['to', '180']);
    assert.deepEqual(stops(), ['stop-1 Stop 1 0', 'stop-2 Stop 2 180', 'stop-3 Stop 3 90']);
    assert.equal(object.handle.start, 90);
    change('stopremove.0');
    change('stopadd');
    assert.deepEqual(stops(), ['stop-2 Stop 2 180', 'stop-3 Stop 3 90', 'stop-1 Stop 1 0']);
    change('kind', 'slide');
    assert.deepEqual(stops(), ['stop-2 Stop 2 0.3', 'stop-3 Stop 3 0.15', 'stop-1 Stop 1 0']);
});

test('Values that are not usable change nothing', () => {
    const {object, change} = made();
    const before = JSON.stringify(object);
    [['to', '0'], ['to', '3601'], ['to', ''], ['start', '91'], ['stop.0.at', '90'], ['stop.0.at', '-1'], ['stop.0.name', ' '],
        ['stop.7.name', 'x'], ['kind', 'push'], ['axis', 'w'], ['hinge.0', '21'], ['runs', '5'], ['move.0.to', '2']]
        .forEach(([path, raw]) => assert.equal(change(path, raw), false, path));
    assert.equal(JSON.stringify(object), before);
    change('stopremove.0');
    assert.equal(change('stopremove.0'), false, 'one stop there must be');
});

test('One that is kept turning has a button and its seconds, and no stops', () => {
    const {object, change} = made(['part', 'Pipe'], ['axis', 'z'], ['round', true], ['name', 'Turn the pipe'], ['runs', '8']);
    assert.deepEqual(object.handle, {kind: 'turn', axis: 'z', part: 'Pipe', round: true, runs: 8, name: 'Turn the pipe'});
    change('kind', 'ring');
    assert.equal(object.handle.round, undefined);
    assert.equal(object.handle.part, 'Pipe');
    assert.deepEqual([object.handle.from, object.handle.to, object.handle.stops.length], [0.1, 0.2, 2]);
});

test('What changes with it: a size, three sizes, or a shape, its own too', () => {
    const {object, change} = made(['moveadd', ''], ['move.0.to', '1.4, 1, 1.4']);
    assert.deepEqual(object.handle.moves, [{object: 'jar', from: 1, to: [1.4, 1, 1.4]}]);
    assert.equal(change('move.0.to', '1, 2'), false);
    assert.equal(change('move.0.object', 'lever'), false, 'its own size would run away from the hand');
    change('move.0.morph', 'belly');
    assert.deepEqual(object.handle.moves, [{object: 'jar', from: 0, to: 1, morph: 'belly'}]);
    assert.equal(change('move.0.object', 'lever'), true);
    assert.equal(change('move.0.morph', ''), false);
    assert.equal(change('move.0.to', '3'), false);
    change('moveremove.0');
    assert.equal(object.handle.moves, undefined);
});

test('A thing that is deleted no longer changes with a handle', () => {
    const {scene} = made(['moveadd', '']);
    const model = createModel({scenes: [scene]});
    model.transact('delete', (draft) => {
        draft.scenes[0].props = [];
    });
    assert.equal(model.getDocument().scenes[0].interactables[0].handle.moves, undefined);
});

test('Tasks and rules are offered its stops, and need the thing', () => {
    const {scene, change} = made(['stop.1.name', 'Pull the lever down']);
    const words = {turning: '{$a}: turning', stopped: '{$a}: stopped'};
    assert.deepEqual(handleTargets(scene, words), [{value: 'lever-at-stop-1', label: 'Lever: Stop 1'},
        {value: 'lever-at-stop-2', label: 'Lever: Pull the lever down'}]);
    const uses = (graph) => graphReferences({scenes: [scene], graph}, new Set(['lever'])).map((one) => one.type);
    assert.deepEqual(uses({objectives: [{type: 'interact', target: 'lever-at-stop-2'}]}), ['objective']);
    assert.deepEqual(uses({objectives: [{type: 'interact', target: 'lever-at-stop-9'}]}), []);
    change('round', true);
    change('name', 'Turn it');
    assert.deepEqual(handleTargets(scene, words).map((one) => `${one.value} ${one.label}`),
        ['lever-turning Turn it: turning', 'lever-stopped Turn it: stopped']);
});

test('Every field has its words, and an id of its own', () => {
    const lang = readFileSync(new URL('../../lang/en/vrroom.php', import.meta.url), 'utf8');
    const keys = [...HANDLE_STRINGS, 'editorpositionx', 'editorpositiony', 'editorpositionz'];
    keys.forEach((key) => assert.ok(lang.includes(`$string['${key}']`), key));
    const str = Object.fromEntries(keys.map((key) => [key, key]));
    const option = (value, label, selected) => {
        assert.equal(typeof label, 'string', value);
        return {value, label, selected};
    };
    const field = (id, label, path, type, extra) => {
        assert.equal(typeof label, 'string', path);
        assert.ok(!label.includes('undefined'), label);
        return {id, label, path, type, ...extra};
    };
    const fieldsOf = ({scene, object}) => handleFields(scene, object, str, {field, option});
    [made(['moveadd', '']), made(['kind', 'ring'], ['moveadd', ''], ['move.0.morph', 'belly']), made(['round', true])]
        .forEach((one) => {
            const fields = fieldsOf(one);
            assert.equal(new Set(fields.map((field) => field.id)).size, fields.length);
            assert.ok(fields.flatMap((field) => field.buttons || []).every((button) => button.label && button.title
                && button.name.startsWith('handle.')));
        });
    const {scene, object} = made(['on', false]);
    assert.equal(handleFields(scene, object, str, {field, option}).length, 2, 'one box until it is ticked');
});
