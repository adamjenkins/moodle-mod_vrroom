// This file is part of Moodle - http://moodle.org/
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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.
/**
 * Tools, lanes and canvases in the room editor (mod_vrroom/editor_tools-lazy).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_tools.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {idsOfScene} from '../../amd/src/editor_layout-lazy.js';
import {TOOL_STRINGS, applyCanvas, applyLane, applyStruck, applyTool, canvasFields, laneFields, settleTools, takeTools, toolFields,
    toolTargets} from '../../amd/src/editor_tools-lazy.js';

const lang = readFileSync(new URL('../../lang/en/vrroom.php', import.meta.url), 'utf8');
const STR = Object.fromEntries(TOOL_STRINGS.map((key) => {
    const found = lang.match(new RegExp(`\\$string\\['${key}'\\] = '(.*)';`));
    assert.ok(found, 'no string ' + key);
    return [key, found[1]];
}));
const MAKE = {field: (id, label, path, type, more) => ({id, label, path, type, ...more}), option: (value, label, selected) => ({value,
    label, selected})};
const room = () => ({id: 'gym', spawn: [{id: 's', position: [1, 0, 2], yaw: 90}], interactables: [
    {id: 'stick', kind: 'model', name: 'The stick'}, {id: 'card', kind: 'text', name: 'Card'}, {id: 'ball', kind: 'model', name: 'Ball'},
    {id: 'ping', kind: 'media', media: 'audio', name: 'Ping'}]});
const labels = (fields) => fields.map((field) => field.label);

test('A thing becomes a tool; what is usual is not written', () => {
    const scene = room();
    const [stick, card, ball] = scene.interactables;
    const change = (path, raw = '') => applyTool(scene, stick, path, raw);
    assert.equal(change('add'), true);
    assert.equal(applyStruck(scene, stick, 'add'), false, 'a tool is not worked on');
    assert.equal(applyTool(scene, card, 'add'), false, 'a sign is no tool');
    ball.physics = {mass: 1};
    assert.equal(applyTool(scene, ball, 'add'), false, 'nor is what lies about loose');
    assert.deepEqual([change('does', 'strike'), change('hand', 'left'), change('keeps', 'stays'), change('speed', '1.5'),
        change('speed', '11'), change('hand', 'third')], [true, true, true, true, false, false]);
    assert.deepEqual(stick.tool, {does: 'strike', hand: 'left', stays: true, speed: 1.5});
    change('keeps', 'take');
    change('hand', 'either');
    assert.deepEqual(stick.tool, {does: 'strike', speed: 1.5});
    assert.deepEqual([change('grip.1', '0.1'), change('marks', 'Verb, noun'), change('marks', 'a+b')], [true, true, false]);
    assert.deepEqual([stick.tool.grip, stick.tool.marks], [[0, 0.1, 0], ['verb', 'noun']]);
    change('radius', '0.05');
    assert.deepEqual(stick.tool.part, {kind: 'line', radius: 0.05}, 'the part it has already, now written');
    change('remove');
    assert.equal(stick.tool, undefined);
});

test('The names it works on and its sounds go when the things go', () => {
    const scene = room();
    const [stick, card] = scene.interactables;
    applyTool(scene, stick, 'add', '');
    applyStruck(scene, card, 'add', '');
    assert.equal(applyTool(scene, stick, 'on.card', true), true);
    assert.equal(applyTool(scene, stick, 'sound', 'ping'), true);
    assert.equal(applyTool(scene, stick, 'sound', 'card'), false);
    scene.interactables = [stick];
    settleTools({scenes: [scene]});
    assert.deepEqual(stick.tool, {does: 'touch'});
});

test('A lane: words for each hand, things, rounds; a word keeps its mark', () => {
    const scene = room();
    const change = (path, raw = '') => applyLane(scene, path, raw, STR, (prefix) => `${prefix}-1234`);
    assert.equal(change('add'), true);
    const [lane] = scene.lanes;
    assert.deepEqual([lane.id, lane.at, lane.turn, lane.things.length], ['l-1234', [1, 0, 2], 90, 2]);
    assert.ok(idsOfScene(scene).has('l-1234'));
    change('0.words.left', 'run\n\n eat ');
    lane.things.find((thing) => thing.text === 'run').mark = 'verb';
    change('0.words.left', 'sing\nrun');
    assert.deepEqual(lane.things.filter((thing) => thing.side === 'left'), [{text: 'sing', side: 'left'},
        {text: 'run', side: 'left', mark: 'verb'}]);
    assert.deepEqual([change('0.thingadd'), change('0.thing.0.object', 'ball'), change('0.thing.0.object', 'card'),
        change('0.thing.0.side', 'right')], [true, true, false, true]);
    assert.deepEqual([change('0.roundadd'), change('0.round.1.speed', '2'), change('0.round.1.take', '0')], [true, true, false]);
    assert.deepEqual(lane.rounds, [{}, {speed: 2}]);
    assert.deepEqual([change('0.every', '1.5'), change('0.pass', '2')], [true, false]);
    scene.interactables = scene.interactables.filter((item) => item.id !== 'ball');
    settleTools({scenes: [scene]});
    assert.ok(lane.things.every((thing) => !thing.object));
    change('remove.0');
    assert.equal(scene.lanes, undefined);
});

test('A canvas: brushes, paints and strokes that tasks hear', () => {
    const canvas = {id: 'easel', kind: 'canvas'};
    assert.deepEqual([applyCanvas(canvas, 'brush.spray', false), applyCanvas(canvas, 'paints', '#FF0000 #00ff00'),
        applyCanvas(canvas, 'paints', 'red'), applyCanvas(canvas, 'marks', '50, 10, 10'), applyCanvas(canvas, 'marks', '0'),
        applyCanvas(canvas, 'stand', false)], [true, true, false, true, false, true]);
    assert.equal(canvas.brushes.length, 11);
    assert.deepEqual([canvas.paints, canvas.marks, canvas.stand], [['#ff0000', '#00ff00'], [10, 50], false]);
    applyCanvas(canvas, 'brush.spray', true);
    applyCanvas(canvas, 'paints', '');
    assert.deepEqual([canvas.brushes, canvas.paints], [undefined, undefined], 'all of them again');
});

test('Every field has a name, and what tasks can wait for is said', () => {
    const scene = room();
    const [stick, card] = scene.interactables;
    applyTool(scene, stick, 'add', '');
    applyTool(scene, stick, 'kind', 'line');
    applyStruck(scene, card, 'add', '');
    applyLane(scene, 'add', '', STR, () => 'lane');
    applyLane(scene, '0.roundadd', '', STR);
    const all = [toolFields(scene, stick, STR, MAKE), toolFields(scene, card, STR, MAKE), laneFields(scene, STR, MAKE),
        canvasFields({kind: 'canvas'}, STR, MAKE)].flat();
    assert.ok(all.length > 60);
    assert.ok(labels(all).every((label) => label && !label.includes('undefined')), String(labels(all)));
    assert.equal(new Set(all.map((field) => field.id)).size, all.length, 'each has an id of its own');
    const targets = toolTargets(scene, {hit: '{$a} hits', 'struck-hit': '{$a} is hit', round: '{$a->name}: round {$a->n}'});
    const said = (value) => targets.find((one) => one.value === value).label;
    assert.deepEqual([said('stick-hit'), said('card-hit'), said('lane-round-2')], ['The stick hits', 'Card is hit',
        `${scene.lanes[0].name}: round 2`]);
    takeTools(scene);
    assert.deepEqual([stick.tool, card.struck, scene.lanes], [undefined, undefined, undefined]);
});

test('A chalk arrow has a tool of its own, which is not one for the hand', () => {
    const scene = room();
    const arrow = {id: 'arrow', kind: 'paint', name: 'Arrow', mark: 'arrow', tool: 'chalk'};
    scene.interactables.push(arrow);
    assert.deepEqual(toolFields(scene, arrow, STR, MAKE), []);
    assert.deepEqual(['add', 'remove', 'hand'].map((path) => applyTool(scene, arrow, path, 'left')), [false, false, false]);
    assert.equal(applyStruck(scene, arrow, 'add', ''), false);
    settleTools({scenes: [scene]});
    takeTools(scene);
    assert.equal(arrow.tool, 'chalk');
});
