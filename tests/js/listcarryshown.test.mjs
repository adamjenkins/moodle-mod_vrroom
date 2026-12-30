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
 * The Carry buttons of the list view: none for a thing or a place that is hidden, or whose task is still locked, or the
 * list would tell what is still to come.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/listcarryshown.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/smallpage.mjs';

const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {buildCarry} = await import('../../runtime/builtin/amd/src/listview.js');

const SCENES = [{id: 'room1', zones: [{id: 'pit', name: 'Fire pit'}, {id: 'shelf', name: 'Shelf'}, {id: 'grave', name: 'Grave'}],
    interactables: [{id: 'tray', name: 'Tray', kind: 'model'},
        {id: 'ring', name: 'Ring', kind: 'grabbable', with: 'tray', physics: {mass: 1}}],
    props: [{id: 'log', name: 'Log', physics: {mass: 2}}, {id: 'crown', name: 'Crown', physics: {mass: 1}}]}];
const into = (id, object, zone) => ({id: id, on: {on: 'carried_into', object: object, zone: zone, label: id}, actions: []});
const GRAPH = {
    schema: 'vrroom-graph/1', meters: [], hidden: ['crown', 'tray', 'grave'],
    objectives: [
        {id: 'light', type: 'visit_zone', title: 'Go to the fire', zone: 'pit', required: true},
        {id: 'tidy', type: 'collect', title: 'Tidy up', targets: ['log'], count: 1, into: 'shelf', required: true,
            unlock: {after: ['light']}},
    ],
    rules: [into('feed', 'log', 'pit'), into('crowning', 'crown', 'pit'), into('ringing', 'ring', 'pit'),
        into('burial', 'log', 'grave'),
        {id: 'found', on: {on: 'objective_completed', objective: 'light'}, actions: [{do: 'show', target: 'crown'},
            {do: 'show', target: 'tray'}, {do: 'show', target: 'grave'}]}],
};

test('no button tells of a thing or a place that is hidden, or of a task still locked, until it is in play', () => {
    const session = createSession({graph: GRAPH, cmid: 1, attemptid: 0, contextid: 1, preview: true});
    session.active = true;
    const listview = element('div');
    const refresh = buildCarry(element('div'), listview, session, SCENES);
    const all = Array.from(listview.querySelectorAll('[data-action="vrroom-list-carry"]'));
    const shown = () => all.filter((button) => !button.hidden).map((button) => button.dataset.rule);
    assert.deepEqual(shown(), ['feed']);
    session.record('entered', 'zone', 'pit', 'room1');
    refresh();
    // The last is the task's own button, which no rule names.
    assert.deepEqual(shown(), ['feed', 'crowning', 'ringing', 'burial', '']);
});
