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
 * Tests of the rule editor's settings of people who walk (mod_vrroom/editor_walks-lazy), and of the rule's words in the story.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_walks.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as walks from '../../amd/src/editor_walks-lazy.js';
import {afterField, personPlaces, personSpecials, settleWalk, walkFields, walkerOf, WALK_STRINGS} from '../../amd/src/editor_walks-lazy.js';
import {nodeWords, storyFlow} from '../../amd/src/editor_storyflow-lazy.js';
import {validate} from '../../runtime/builtin/amd/src/graph.js';

const str = Object.fromEntries([...WALK_STRINGS, 'logicnone'].map((key) => [key, key]));
const DOC = {scenes: [
    {id: 'lab', characters: [{id: 'kuba', name: 'Kuba'}, {id: 'kuba-2', name: 'Kuba later'}], spawn: [{id: 's-1', name: 'Start'}],
        zones: [{id: 'z-door', name: 'The door'}], interactables: [{id: 'box'}]},
    {id: 'hall', characters: [{id: 'mika', name: 'Mika'}], spawn: [{id: 's-2'}], zones: []},
]};
const change = (action, key, value) => {
    const was = action[key];
    const next = {...action, [key]: value};
    settleWalk(DOC, next, key, was);
    return next;
};
// A select as [group, [value, ...]]..., and what is chosen.
const shown = (field) => [field.spec.select.map((g) => [g.label, g.options.map((o) => o.value)]),
    field.spec.select.flatMap((g) => g.options).filter((o) => o.selected).map((o) => o.value)];
const valid = (...actions) => validate({schema: 'vrroom-graph/1', objectives: [], rules: [{id: 'r', on: {on: 'start'}, actions}]});

test('a person who is moved walks there, unless the author says otherwise; the student does not', () => {
    const student = {do: 'teleport', target: 's-1'};
    assert.deepEqual(walkFields(DOC, student, str), []);
    const kuba = change(student, 'character', 'kuba');
    assert.deepEqual(kuba, {do: 'teleport', target: 's-1', character: 'kuba', walk: true});
    assert.deepEqual(walkFields(DOC, kuba, str).map((f) => [f.key, f.spec.checkbox]), [['walk', true], ['slow', false]]);
    const slowly = change(kuba, 'slow', true);
    assert.deepEqual(valid(kuba, slowly), []);
    const still = change(slowly, 'walk', false);
    assert.deepEqual(still, {do: 'teleport', target: 's-1', character: 'kuba'}, 'nothing of it is left');
    assert.deepEqual(walkFields(DOC, still, str).map((f) => f.key), ['walk']);
    assert.equal(change(still, 'character', 'kuba-2').walk, undefined, 'another person: as the author had it');
    assert.deepEqual(change(slowly, 'character', undefined), {do: 'teleport', target: 's-1', character: undefined});
});

test('one who is hidden or shown goes by a door of their room: the first one, until the author chooses', () => {
    const thing = {do: 'hide', target: 'box'};
    assert.deepEqual(walkFields(DOC, thing, str), []);
    const kuba = change({...thing, over: 2}, 'target', 'kuba');
    assert.deepEqual(kuba, {do: 'hide', target: 'kuba', by: 'z-door'});
    const [by, slow] = walkFields(DOC, kuba, str);
    assert.deepEqual([by.label, slow.key], ['logicleavesby', 'slow']);
    assert.deepEqual(shown(by), [[['', ['']], ['logicwalkplaces', ['z-door']], ['logicwalkstarts', ['s-1']]], ['z-door']]);
    const gone = change({...kuba, slow: true}, 'by', undefined);
    assert.deepEqual([gone.by, 'slow' in gone, walkFields(DOC, gone, str).length], [undefined, false, 1]);
    assert.equal(change({do: 'hide', target: 'kuba'}, 'target', 'kuba-2').by, undefined, 'simply gone stays so for another one');
    assert.equal(change({...kuba, by: 's-1'}, 'target', 'kuba-2').by, 's-1', 'the same room: the same door');
    assert.equal(change(kuba, 'target', 'mika').by, 's-2', 'another room: one of its own');
    assert.equal('by' in change(kuba, 'target', 'box'), false);
    assert.deepEqual(valid(kuba, change(kuba, 'slow', true)), []);
});

test('one who comes in can also go on from where another person of the room stands', () => {
    const [by] = walkFields(DOC, {do: 'show', target: 'kuba-2', by: 'kuba'}, str);
    assert.equal(by.label, 'logiccomesby');
    assert.deepEqual(shown(by), [[['', ['']], ['logicwalkplaces', ['z-door']], ['logicwalkstarts', ['s-1']], ['logicgoeson', ['kuba']]], ['kuba']]);
    // A door that is gone stays listed, to be changed.
    assert.deepEqual(shown(walkFields(DOC, {do: 'show', target: 'kuba', by: 'old'}, str)[0])[1], ['old']);
});

test('what waits until somebody has arrived: whoever walks before it in the rule; no seconds besides', () => {
    const actions = [{do: 'hide', target: 'kuba', by: 'z-door'}, {do: 'teleport', character: 'mika', target: 's-2'},
        {do: 'say', text: 'Gone.'}, {do: 'teleport', character: 'kuba-2', target: 's-1', walk: true}];
    assert.deepEqual(actions.map(walkerOf), ['kuba', '', '', 'kuba-2']);
    assert.deepEqual(afterField(DOC, actions, 0, str), []);
    assert.deepEqual(shown(afterField(DOC, actions, 2, str)[0]), [[['', ['']], ['', ['kuba']]], ['']]);
    const waits = change({...actions[2], delay: 3}, 'after', 'kuba');
    assert.deepEqual(waits, {do: 'say', text: 'Gone.', after: 'kuba'});
    assert.deepEqual(valid(actions[0], waits), []);
    assert.deepEqual(shown(afterField(DOC, [waits], 0, str)[0])[1], ['kuba'],
        'the walk is deleted: the choice stays, to be changed');
});

test('what a person says can be waited for as well: a talk between two', () => {
    const talk = [{do: 'say', character: 'kuba', text: 'Could you?'}, {do: 'say', character: 'mika', text: 'Of course.'},
        {do: 'say', text: '...'}];
    assert.deepEqual(talk.map(walkerOf), ['kuba', 'mika', '']);
    assert.deepEqual(shown(afterField(DOC, talk, 2, str)[0])[0][1], ['', ['kuba', 'mika']]);
});

test('a person can be sent to the visitor and home; who walks with the visitor can be left in any room', () => {
    const rules = [{id: 'r', on: {on: 'start'}, actions: [{do: 'teleport', character: 'mika', target: '@visitor'}]}];
    const doc = {scenes: [{...DOC.scenes[0], characters: [...DOC.scenes[0].characters,
        {id: 'ada', name: 'Ada', routine: {kind: 'companion'}}]}, DOC.scenes[1]], graph: {rules}};
    const places = (who) => doc.scenes.map((scene) => personPlaces(doc, scene, who).map((one) => one.value));
    assert.deepEqual(places('kuba'), [['s-1', 'z-door'], []]);
    assert.deepEqual(places('mika'), [['s-1', 'z-door'], ['s-2']], 'a rule lets them join');
    assert.deepEqual(places('ada'), [['s-1', 'z-door'], ['s-2']], 'they walk along from the start');
    assert.deepEqual(personSpecials(str, '@home').options.map((o) => [o.value, o.label, o.selected]),
        [['@visitor', 'logicwithvisitor', false], ['@home', 'logicownplace', true]]);
    const joins = change({do: 'teleport', character: 'mika', target: 's-2', walk: true, slow: true}, 'target', '@visitor');
    assert.deepEqual(joins, {do: 'teleport', character: 'mika', target: '@visitor'});
    assert.deepEqual(walkFields(doc, joins, str), []);
    assert.deepEqual(valid(joins), []);
    const flow = storyFlow({...doc, graph: {objectives: [], rules}});
    assert.deepEqual(flow.nodes.find((node) => node.kind === 'rule').actions, ['joinperson']);
});

test('the story tells who walks, leaves and comes in', () => {
    const doc = {scenes: DOC.scenes, graph: {objectives: [], rules: [{id: 'r', on: {on: 'start'}, actions: [
        {do: 'teleport', character: 'kuba', target: 's-1', walk: true}, {do: 'teleport', character: 'kuba', target: 's-1'},
        {do: 'hide', target: 'kuba', by: 'z-door'}, {do: 'show', target: 'kuba', by: 'z-door'}, {do: 'hide', target: 'box'}]}]}};
    const rule = storyFlow(doc).nodes.find((node) => node.kind === 'rule');
    assert.deepEqual(rule.actions, ['walkperson', 'moveperson', 'leaveperson', 'comeperson', 'hide']);
    const words = nodeWords(rule, {objective: new Map()}, (key) => key);
    assert.equal(words.sub, 'storydo_walkperson, storydo_moveperson, storydo_leaveperson, storydo_comeperson, storydo_hide');
});

test('whom a line is said to: the others of the speaker\'s room; nobody for a notice', () => {
    assert.deepEqual(walks.saidToField(DOC, {do: 'say', text: 'Hi.'}, str), []);
    const line = {do: 'say', character: 'kuba', text: 'Hi.'};
    const [to] = walks.saidToField(DOC, line, str);
    assert.deepEqual([to.key, to.label], ['to', 'logicsaidto']);
    assert.deepEqual(shown(to), [[['', ['']], ['', ['kuba-2']]], ['']]);
    const said = change(line, 'to', 'kuba-2');
    assert.deepEqual(shown(walks.saidToField(DOC, said, str)[0])[1], ['kuba-2']);
    assert.deepEqual(valid(line, said), []);
    assert.deepEqual(shown(walks.saidToField(DOC, {...line, to: 'gone'}, str)[0])[1], ['gone'], 'one who is gone stays, to be changed');
    assert.equal('to' in change(said, 'character', 'mika'), false, 'a speaker of another room');
    assert.equal('to' in change(said, 'character', 'kuba-2'), false, 'nobody speaks to themselves');
    assert.equal('to' in change(said, 'character', undefined), false, 'a notice');
    assert.equal(change({do: 'weather', to: 'rain'}, 'to', 'snow').to, 'snow');
});
