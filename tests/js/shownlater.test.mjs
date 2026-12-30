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
 * What is not there from the beginning to the end: a meter that a rule shows, an optional task that a rule withdraws, and a
 * touch the rules hear though its task is locked.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/shownlater.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/smallpage.mjs';

const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {createMeterHud} = await import('../../runtime/builtin/amd/src/meterview.js');
const {shownPoints} = await import('../../runtime/builtin/amd/src/panels.js');

const touch = (id, thing, actions) => ({id: id, once: false, on: {on: 'event', verb: 'interacted', type: 'object', id: thing},
    actions: actions});
const begin = (graph) => {
    const session = createSession({graph: {schema: 'vrroom-graph/1', meters: [], objectives: [], ...graph}, cmid: 1, attemptid: 0,
        contextid: 1, preview: true});
    session.active = true;
    return session;
};

test('a meter hidden at the start has no bar until a rule shows it, nor once a rule hides it again', () => {
    const meter = (id) => ({id: id, name: id, start: 5, min: 0, max: 10, decay: 0, thresholds: []});
    const session = begin({hidden: ['trust'], meters: [meter('heat'), meter('trust')],
        rules: [touch('on', 'bell', [{do: 'show', target: 'trust'}]), touch('off', 'gong', [{do: 'hide', target: 'trust'}])]});
    const box = element('div');
    const hud = createMeterHud(box, () => Promise.resolve(''));
    const bars = () => {
        hud.update(session.getMeters());
        return box.children.filter((one) => one.dataset.meter && !one.hidden).map((one) => one.dataset.meter);
    };
    assert.deepEqual(bars(), ['heat']);
    session.record('interacted', 'object', 'bell', 'room1');
    assert.deepEqual(bars(), ['heat', 'trust']);
    session.record('interacted', 'object', 'gong', 'room1');
    assert.deepEqual(bars(), ['heat']);
});

test('the points of a task a rule withdraws are gone from the total, on the page as on the server', () => {
    const task = (id, points, required) => ({id: id, type: 'interact', title: id, target: id, points: points, required: required});
    const session = begin({objectives: [task('main', 2, true), task('extra', 3, false)],
        rules: [touch('no', 'gong', [{do: 'hide', target: 'extra', withdraw: true}]),
            touch('yes', 'bell', [{do: 'show', target: 'extra'}])]});
    const max = () => [session.getState().maxpoints, shownPoints(session.getState()).max];
    assert.deepEqual(max(), [5, 5]);
    session.record('interacted', 'object', 'gong', 'room1');
    assert.deepEqual(max(), [2, 2]);
    session.record('interacted', 'object', 'bell', 'room1');
    assert.deepEqual(max(), [5, 5]);
});

test('with rules_while_locked a rule answers a locked touch, and what no rule answers is refused as before', () => {
    const graph = {objectives: [{id: 'first', type: 'visit_zone', title: 'First', zone: 'hall'}]
        .concat(['chest', 'door'].map((id) => (
        {id: id, type: 'interact', title: id, target: id, unlock: {after: ['first']}}))),
    rules: [touch('rattle', 'chest', [{do: 'say', text: 'It rattles.'}])]};
    const said = (session) => session.local.effects.map((effect) => effect.text);
    const old = begin(graph);
    assert.equal(old.record('interacted', 'object', 'chest', 'room1'), 'locked');
    assert.deepEqual([said(old), old.lockedAnswered('interacted', 'object', 'chest', 'room1')], [[], false]);
    const session = begin({...graph, rules_while_locked: true});
    assert.equal(session.isObjectLocked('chest'), true);
    assert.equal(session.record('interacted', 'object', 'chest', 'room1'), 'locked');
    assert.equal(session.lockedAnswered('interacted', 'object', 'chest', 'room1'), true);
    assert.deepEqual([said(session), session.allEvents().length], [['It rattles.'], 1]);
    assert.equal(session.record('interacted', 'object', 'door', 'room1'), 'locked');
    assert.deepEqual([session.lockedAnswered('interacted', 'object', 'door', 'room1'), session.allEvents().length], [false, 1]);
});
