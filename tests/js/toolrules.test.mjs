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
 * Tools in the hand and lanes: how a room's words are read, and the sums (vrroomruntime_builtin/toolrules).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/toolrules.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ALONE_FOR, canvasSpec, createLaneRun, crosses, darkOf, findEvery, hasDarkness, hasTools, isRightHand, itemEvents, judge, laneEvents,
    lanesOf, lightTools, litFor, struckSpec, toolBy, toolSpec, withStaying, worksOn} from '../../runtime/builtin/amd/src/toolrules.js';

const stick = (tool = {}, id = 'stick') => ({id: id, kind: 'model', name: 'Stick', tool: tool});
const at = (x, y, z) => ({x: x, y: y, z: z});

test('A tool is read, with what is usual for what it does', () => {
    const strikes = toolSpec(stick({does: 'strike', stays: true}));
    assert.deepEqual([strikes.hand, strikes.stays, strikes.begins, strikes.speed, strikes.part.kind],
        ['either', true, true, 0.8, 'line']);
    const plain = toolSpec(stick([]));
    assert.deepEqual([plain.does, plain.stays, plain.begins, plain.speed, plain.part.kind], ['touch', false, false, 0, 'point']);
    assert.equal(toolSpec(stick({does: 'light'})).part.kind, 'beam');
    assert.equal(toolSpec({id: 'a', kind: 'image', tool: {}}), null);
    assert.equal(struckSpec({...stick(), struck: {}}), null, 'a tool is not worked on');
});

test('What a painting is painted with is no tool in the hand', () => {
    const arrow = {id: 'arrow', kind: 'paint', mark: 'arrow', tool: 'chalk'};
    const scene = {id: 'a', interactables: [arrow, stick({does: 'light', stays: true}, 'torch')]};
    assert.equal(toolSpec(arrow), null);
    assert.deepEqual(itemEvents(arrow), []);
    assert.equal(hasTools({interactables: [arrow]}), false);
    assert.equal(hasTools(scene), true);
    assert.deepEqual(lightTools(scene).map((tool) => tool.id), ['torch']);
    const [, second] = withStaying([scene, {id: 'b', interactables: [arrow]}]);
    assert.deepEqual(second.interactables.map((item) => item.id), ['arrow', 'torch']);
});

test('What it works on: by name, by mark, or all; and with which hand', () => {
    const verb = {id: 'run', mark: 'verb'};
    const works = (tool) => worksOn(toolSpec(stick(tool)), verb);
    assert.deepEqual([works({}), works({marks: ['verb']}), works({marks: ['noun']}), works({on: ['run']}), works({on: ['x']})],
        [true, true, false, true, false]);
    const either = toolSpec(stick());
    const left = toolSpec(stick({hand: 'left'}));
    assert.deepEqual([isRightHand(either, 'left', 'left'), isRightHand(either, 'right', 'left'), isRightHand(either, 'right', '')],
        [true, false, true]);
    assert.equal(isRightHand(either, 'right', 'left', true), true, 'one hand is enough');
    assert.equal(isRightHand(left, 'right', 'left', true), true, 'the left tool in the only hand is the left one');
    assert.equal(isRightHand(left, 'right', 'right', true), false);
    assert.equal(judge(toolSpec(stick({marks: ['noun']})), 'left', {side: 'left', mark: 'verb'}, false), 'wrong');
});

test('A fast swing goes through nothing unnoticed', () => {
    const box = {min: at(-0.1, -0.1, -0.01), max: at(0.1, 0.1, 0.01)};
    assert.equal(crosses(at(0, 0, 2), at(0, 0, -2), box, 0), true, 'four metres in one picture');
    assert.equal(crosses(at(0.2, 0, 2), at(0.2, 0, -2), box, 0.05), false);
    assert.equal(crosses(at(0.12, 0, 2), at(0.12, 0, -2), box, 0.05), true, 'as thick as the blade');
    assert.equal(crosses(at(0, 0, 2), at(0, 0, 1), box, 0.05), false, 'it stopped before it');
    assert.equal(crosses(at(0, 0, 0), at(0, 0, 0), box, 0), true, 'it rests in it');
});

test('A finder buzzes more often the nearer it is', () => {
    const waits = [4.1, 4, 2, 0].map((far) => findEvery(far, 4));
    assert.equal(waits[0], Infinity);
    assert.ok(waits[1] > waits[2] && waits[2] > waits[3] && waits[3] >= 90);
});

test('The events of tools, things, canvases and lanes', () => {
    const lane = {id: 'words', name: 'Words', things: [{text: 'run'}], rounds: [{}, {}]};
    const scene = {lanes: [lane], interactables: [stick(), {id: 'card', kind: 'text', name: 'Card', struck: {}},
        {id: 'easel', kind: 'canvas', name: 'Easel', marks: [10]}]};
    assert.deepEqual(scene.interactables.map((item) => itemEvents(item).length), [4, 5, 3]);
    assert.deepEqual(itemEvents(scene.interactables[2]), ['easel-begun', 'easel-strokes-10', 'easel-finished']);
    assert.deepEqual(laneEvents(lanesOf(scene)[0]).slice(-2), ['words-round-1', 'words-round-2']);
    assert.equal(toolBy(scene, 'card-hit-left').name, 'Card');
    assert.equal(toolBy(scene, 'words-done').name, 'Words');
    assert.equal(toolBy(scene, 'words-round-3'), null);
    assert.equal(canvasSpec(scene.interactables[2]).brushes, null, 'all of them');
});

test('A tool that is always in the hand goes along into every room; rooms without one stay as they are', () => {
    const one = {id: 'one', interactables: [stick({stays: true}), stick({}, 'other')]};
    const two = {id: 'two', interactables: []};
    const [first, second] = withStaying([one, two]);
    assert.equal(first, one);
    assert.deepEqual(second.interactables.map((item) => [item.id, item.broughtfrom]), [['stick', 'one']]);
    const plain = [two, {id: 'three'}];
    assert.equal(withStaying(plain), plain);
});

const lane = (more = {}) => lanesOf({lanes: [{id: 'l', name: 'L', things: [{text: 'run', side: 'left'}, {text: 'cat', side: 'right'}],
    ...more}]})[0];
const run = (spec) => {
    const said = [];
    const made = createLaneRun(spec, {random: () => 0, tell: (what) => said.push(what)});
    made.start();
    return {said: said, run: made};
};

test('Rounds: so many come, a round that went badly comes again, and the last one ends it', () => {
    const {said, run: on} = run(lane({rounds: [{take: 2}, {take: 3, speed: 2}], pass: 0.6}));
    assert.ok(on.send() && on.send());
    assert.equal(on.send(), null, 'two in the first round');
    assert.equal(on.answer('hit'), '');
    assert.equal(on.answer('missed'), 'again');
    assert.deepEqual([on.answer('hit'), on.answer('passed')], ['', 'next'], 'rightly let go by counts');
    assert.equal(on.now().speed, 2);
    assert.deepEqual(['hit', 'hit', 'wrong'].map((how) => on.answer(how)), ['', '', 'done']);
    assert.equal(on.on(), false);
    assert.equal(on.answer('hit'), '', 'it is over');
    assert.deepEqual(said, ['started', 'hit', 'missed', 'hit', 'round-1', 'hit', 'hit', 'wrong', 'round-2', 'done']);
});

test('Without rounds all of them come once, ten at most', () => {
    assert.equal(lane().rounds[0].take, 2);
    assert.equal(lane({things: Array.from({length: 30}, (_, i) => ({text: `w${i}`}))}).rounds[0].take, 10);
    const {run: on} = run(lane());
    assert.deepEqual([on.send().text, on.send().text].sort(), ['cat', 'run']);
});

test('Darkness and torches are fetched only where there is any', () => {
    const bright = {id: 'a', interactables: [stick()]};
    assert.equal(hasDarkness([bright], {rules: [{actions: [{do: 'show', target: 'x'}]}]}), false);
    assert.equal(hasDarkness([bright, {id: 'b', dark: {level: 0.4}}], null), true);
    assert.equal(hasDarkness([{id: 'c', interactables: [stick({does: 'light'})]}], {}), true);
    assert.equal(hasDarkness([bright], {rules: [{actions: [{do: 'dark', level: 1}]}]}), true);
    assert.deepEqual([darkOf({}), darkOf({dark: []}), darkOf({dark: {level: 7}})], [0, 0, 1]);
    assert.deepEqual(lightTools({interactables: [stick(), stick({does: 'light'}, 'torch')]}).map((tool) => tool.id), ['torch']);
});

test('A thing that asks for two beams takes one for longer, but only from somebody alone', () => {
    const vase = {id: 'vase', kind: 'model', struck: {beams: 2}};
    assert.deepEqual(itemEvents(vase).slice(-2), ['vase-lit', 'vase-lit-by-2']);
    assert.equal(itemEvents({...vase, struck: {}}).at(-1), 'vase-lit');
    const after = (seconds, beams, alone) => {
        const light = {one: 0, all: 0};
        for (let t = 0; t < seconds * 10; t++) {
            litFor(light, beams, 2, alone, 0.1);
        }
        return light.all;
    };
    assert.ok(after(1, 2, false) > 0.9);
    assert.equal(after(60, 1, false), 0, 'the others are there to help');
    assert.equal(after(ALONE_FOR - 1, 1, true), 0);
    assert.ok(after(ALONE_FOR + 1, 1, true) > 0.8);
    assert.deepEqual(litFor({one: 3, all: 2}, 0, 2, true, 0.1), {one: 0, all: 0}, 'out of the light it begins again');
});
