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
 * Together (DESIGN-shared-state, "Stage 4 contract, part 1"), the browser twin: validated as the server does; the
 * browser has no others' parts, so a group is the server's to judge, and only a student who "can do group tasks alone"
 * completes one here.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, validate} from '../../runtime/builtin/amd/src/graph.js';
import {english} from './support/lang-en.mjs';

const table = (rules = []) => ({
    schema: 'vrroom-graph/1',
    hidden: [],
    meters: [{id: 'cheer', name: 'Cheer', start: 0, min: 0, max: 100}],
    objectives: [
        {id: 'greet', title: 'Greet', type: 'interact', target: 'door', points: 1, required: true},
        {id: 'both', title: 'Both of you put a rod on the mat at once', type: 'together', zones: ['mat'], people: 2,
            within: 3, points: 2, required: true},
    ],
    rules,
});
const rod = (t) => ({verb: 'carried', type: 'zone', id: 'mat', scene: 's', fraction: null, t, related: `rod#${t}`});
const live = {meters: [], present: [[0, Infinity]], track: {}};

test('together validates as on the server; bad ones are named', () => {
    assert.deepEqual(validate(table([{id: 'levers', on: {on: 'together', objects: ['lever1', 'lever2']},
        actions: [{do: 'meter_add', meter: 'cheer', amount: 10}]}])), []);
    const bad = table([{id: 'r', on: {on: 'together', people: 9, within: 0},
        actions: [{do: 'meter_add', meter: 'cheer', amount: 10}]}]);
    bad.objectives[1].zones = ['mat', 'mat'];
    const errors = english(validate(bad));
    assert.ok(errors.includes('objectives[1].zones must be a non-empty array of distinct ids'), errors.join('\n'));
    assert.ok(errors.includes('rules[0].on needs objects or zones: what the people use together'));
    assert.ok(errors.includes('rules[0].on.people must be a whole number of people from 2 to 8'));
    assert.ok(errors.includes('rules[0].on.within must be a number of seconds from 1 to 30'));
});

test('the browser alone in the live room cannot complete a group: the server judges it with the others\' parts', () => {
    const r = evaluate(table(), [rod(10)], {now: 20, shared: live});
    assert.equal(r.objectives.both.status, 'available');
    assert.deepEqual(r.eventstatus, ['applied'], 'the part counts as a part');
});

test('a student who can do group tasks alone completes it with their own part, in the room or not', () => {
    assert.equal(evaluate(table(), [rod(10)], {now: 20, groupalone: true}).objectives.both.status, 'completed');
    assert.equal(evaluate(table(), [rod(10)], {now: 20}).objectives.both.status, 'available');
});

test('a take is a use: a helper\'s take and a lift after the first touch count, as on the server', () => {
    const rules = [{id: 'lift', on: {on: 'together', objects: ['log']}, once: false,
        actions: [{do: 'meter_add', meter: 'cheer', amount: 10}]}];
    const took = (t) => ({verb: 'took', type: 'object', id: 'log', scene: 's', fraction: null, t, related: 'log#2'});
    assert.equal(evaluate(table(rules), [took(10)], {now: 20, groupalone: true}).meters.cheer, 10);
});
