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
import {exhibitKey, exhibitTargets} from '../../amd/src/editor_model-lazy.js';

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
