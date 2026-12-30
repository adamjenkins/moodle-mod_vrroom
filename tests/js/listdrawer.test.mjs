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
 * The "Open station" buttons of the list view: a thing the rules listen to is told at every press, as in the 3D room.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/listdrawer.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/smallpage.mjs';

const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {createDrawers} = await import('../../runtime/builtin/amd/src/listdrawer.js');

const SCENES = [{id: 'room1', zones: [{id: 'desk', name: 'Desk'}, {id: 'shelf', name: 'Shelf'}], interactables: [
    {id: 'bell', kind: 'hotspot', zone: 'desk'}, {id: 'note', kind: 'hotspot', zone: 'shelf'}, {id: 'gong', kind: 'model'},
    {id: 'vase', kind: 'model'}]}];
const adds = (id, meter) => ({id: id, once: false, on: {on: 'event', verb: 'interacted', type: 'object', id: id},
    actions: [{do: 'meter_add', meter: meter, amount: 1}]});
const GRAPH = {schema: 'vrroom-graph/1', objectives: [], meters: ['rings', 'gongs'].map((id) => (
    {id: id, name: id, start: 0, min: 0, max: 100, decay: 0, thresholds: []})),
    rules: [adds('bell', 'rings'), adds('gong', 'gongs')]};

const button = (data, region, attribute) => {
    const card = element('div');
    card.dataset.scene = 'room1';
    card.setAttribute(attribute, data.item || '');
    if (data.zone) {
        card.dataset.region = 'vrroom-station';
    }
    const one = element('button');
    Object.entries(data).forEach(([key, value]) => {
        one.dataset[key] = value;
    });
    one.setAttribute('aria-expanded', 'false');
    const body = element('div');
    body.dataset.region = region;
    const locked = element('p');
    locked.dataset.region = 'vrroom-station-locked';
    card.append(one, body, locked);
    return one;
};

test('each press on a thing a rule listens to is told; the drawer opens and closes as before', () => {
    const session = createSession({graph: GRAPH, cmid: 1, attemptid: 0, contextid: 1, preview: true});
    session.active = true;
    const drawers = createDrawers({session: session, scenes: SCENES, showLocked: () => assert.fail('nothing is locked'),
        readTables: () => undefined, renderQuestions: () => undefined});
    const desk = button({zone: 'desk'}, 'vrroom-station-body', 'data-station');
    const gong = button({item: 'gong'}, 'vrroom-item-body', 'data-interactable');
    const open = [1, 2, 3].map(() => {
        drawers.station(desk, false);
        drawers.item(gong);
        return [desk, gong].map((one) => one.getAttribute('aria-expanded'));
    });
    assert.deepEqual(open, [['true', 'true'], ['false', 'false'], ['true', 'true']]);
    assert.deepEqual([session.local.meters.rings, session.local.meters.gongs], [3, 3]);
    // What no rule listens to is told as it is opened, not as it is put away.
    const shelf = button({zone: 'shelf'}, 'vrroom-station-body', 'data-station');
    const vase = button({item: 'vase'}, 'vrroom-item-body', 'data-interactable');
    const before = session.allEvents().length;
    drawers.station(shelf, false);
    drawers.item(vase);
    const opened = session.allEvents().length;
    drawers.station(shelf, false);
    drawers.item(vase);
    assert.deepEqual([opened - before, session.allEvents().length - opened], [3, 0]);
});
