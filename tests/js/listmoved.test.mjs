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
 * A thing a rule has moved, in the list view: the line says where it is now, when the place has a name.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/listmoved.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/smallpage.mjs';

// What the strings say, with the parameters as they come.
globalThis.vrroomTestCore = {};
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {buildMoved} = await import('../../runtime/builtin/amd/src/listview.js');

const SCENES = [{id: 'room1', environment: {}, zones: [
    {id: 'hall', name: 'Hall', center: [0, 1.5, 0], size: [20, 3, 20]},
    {id: 'desk', name: 'Writing desk', center: [4, 1, 0], size: [2, 2, 2]},
    {id: 'cellar', name: 'Cellar', center: [0, 1, 40], size: [4, 3, 4]}],
interactables: [{id: 'book', name: 'Book', kind: 'model', position: [0, 1, 0]},
    {id: 'clock', name: 'Clock', kind: 'hotspot', position: [30, 1, 0]}],
characters: [{id: 'kai', name: 'Kai', place: {position: [30, 0, 20]}, dialogue: {start: 'a', lines: {a: {text: 'Hi'}}}}]}];
const PLACES = {desk: [4, 1, 0], hall: [-5, 1, 0], kai: [30.8, 1, 20.5], clock: [30, 1, 1], cellar: [0, 1, 40],
    nowhere: [90, 0, 90]};
const GRAPH = {schema: 'vrroom-graph/1', meters: [], objectives: [], hidden: ['cellar'], rules: Object.keys(PLACES).map((id) => (
    {id: id, once: false, on: {on: 'event', verb: 'interacted', type: 'object', id: `to-${id}`},
        actions: [{do: 'move', object: 'book', position: PLACES[id], over: 0}]}))};

test('the line says where the thing is: the smallest zone, else what is next to it, else only that it moved', async() => {
    globalThis.vrroomTestStrings = {thingmoved: '{$a} moved', thingmovedzone: 'zone', thingmovednear: 'near'};
    const session = createSession({graph: GRAPH, scenes: SCENES, cmid: 1, attemptid: 0, contextid: 1, preview: true});
    session.active = true;
    const listview = element('div');
    const told = [];
    const tell = buildMoved(element('div'), listview, SCENES, session, (key, a) => {
        told.push([key, typeof a === 'string' ? a : `${a.thing}, ${a.place}`]);
        return Promise.resolve(told[told.length - 1].join(': '));
    });
    const lines = [];
    for (const id of Object.keys(PLACES)) {
        const before = session.local.effects.length;
        session.record('interacted', 'object', `to-${id}`, 'room1');
        tell(session.local.effects.slice(before));
        await new Promise((resolve) => setTimeout(resolve, 0));
        lines.push(listview.querySelectorAll('[data-interactable="book"]').map((line) => line.textContent));
    }
    assert.deepEqual(lines, [['thingmovedzone: Book, Writing desk'], ['thingmovedzone: Book, Hall'], ['thingmovednear: Book, Kai'],
        ['thingmovednear: Book, Clock'], ['thingmoved: Book'], ['thingmoved: Book']]);
});
