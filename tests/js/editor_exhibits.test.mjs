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
 * Tests of how the room editor finds an exhibit's description in its list (mod_vrroom/editor_model-lazy exhibitKey(),
 * exhibitTargets()): the keys are the server's (exhibit_view::describe_builtin()).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_exhibits.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {exhibitKey, exhibitTargets, swapRoomExhibits} from '../../amd/src/editor_model-lazy.js';

globalThis.window = globalThis;

const LIST = [
    {key: 'builtin:numbers/pizza', title: 'Fraction wheels', readouts: [{id: 'sum', title: 'Together'}]},
    {key: 'builtin:orrery', title: 'Orrery', readouts: [{id: 'date', title: 'Date'}]},
    {key: 'pkg7', title: 'Pump', parts: [{node: 'Valve', title: 'Outlet valve'}], time: {markers: [{id: 'delivery'}]}},
];

test('a machine that is a variant is found, and so are an exhibit without one and a package', () => {
    const scene = {interactables: [
        {id: 'm', kind: 'exhibit', builtin: 'numbers', variant: 'pizza', name: 'Pizza'},
        {id: 'o', kind: 'exhibit', builtin: 'orrery'},
        {id: 'p', kind: 'exhibit', package: 'pkg7'},
        {id: 'x', kind: 'exhibit', builtin: 'numbers', variant: 'gone'},
        {id: 'h', kind: 'hotspot'},
    ]};
    assert.deepEqual(exhibitTargets(scene, LIST), [
        {value: 'm-readout-sum', label: 'Pizza: Together'},
        {value: 'o-readout-date', label: 'Orrery: Date'},
        {value: 'p-part-valve', label: 'Pump: Outlet valve'},
        {value: 'p-marker-delivery', label: 'Pump: delivery'},
    ]);
});

test('the key of nothing is empty', () => {
    assert.equal(exhibitKey(null), '');
    assert.equal(exhibitKey({kind: 'exhibit'}), '');
});

test('new surroundings take only the old ones\' own exhibits away: machines a room was given stay', () => {
    const machine = {id: 'pizza-machine', kind: 'exhibit', builtin: 'numbers', variant: 'pizza', goals: [{id: 'g1'}]};
    const placed = {id: 'x-1', kind: 'exhibit', builtin: 'particles'};
    const own = {id: 'room-orrery', kind: 'exhibit', builtin: 'orrery'};
    const pump = {id: 'p', kind: 'exhibit', package: 'pkg7'};
    const sign = {id: 'h', kind: 'hotspot'};
    const items = [machine, placed, own, pump, sign];
    assert.deepEqual(swapRoomExhibits(items, [], {exhibits: [own]}).map((i) => i.id), ['pizza-machine', 'x-1', 'p', 'h']);
    // The same exhibit in the new ones comes as they have it, unless the teacher set it up; another comes.
    const news = [{id: 'room-orrery', kind: 'exhibit', builtin: 'orrery'}, {id: 'room-gas', kind: 'exhibit', builtin: 'gas'}];
    assert.deepEqual(swapRoomExhibits(items, news, {exhibits: [own]}).map((i) => i.id), ['pizza-machine', 'x-1', 'p', 'h', 'room-orrery', 'room-gas']);
    assert.equal(swapRoomExhibits([{...own, name: 'Mine'}], news, {exhibits: [own]})[0].name, 'Mine');
});

test('a machine\'s goals are offered as targets, by their number', () => {
    const scene = {interactables: [{id: 'm', kind: 'exhibit', builtin: 'numbers', variant: 'pizza', name: 'Pizza',
        goals: [{id: 'g1'}, {id: 'g2'}]}]};
    assert.deepEqual(exhibitTargets(scene, LIST, (n) => `goal ${n}`), [
        {value: 'm-readout-sum', label: 'Pizza: Together'},
        {value: 'm-goal-g1', label: 'Pizza: goal 1'},
        {value: 'm-goal-g2', label: 'Pizza: goal 2'},
    ]);
});
