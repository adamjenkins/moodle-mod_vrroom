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
 * Tests of what the finish of a group's tour waits for (vrroomruntime_builtin/tourfinish).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/tourfinish.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {missingFor, taskIn, waysTo} from '../../runtime/builtin/amd/src/tourfinish.js';

const Q = {objective: 'q'};
const DONE = {objectives: ['q'], items: [], times: [], now: 0};
const OPEN = {objectives: [], items: [], times: [], now: 0};
const talk = (replies, start = 's1') => ({start: start, lines: {s1: {text: '', replies: replies}, s2: {text: '',
    replies: [{text: 'Bye', end: 'Done'}]}}});

test('an ending waits for the conditions on the way to it, and for none when another way has none', () => {
    const one = talk([{text: 'Next', next: 's2', when: Q}]);
    assert.deepEqual(missingFor(one, 'Done', OPEN), [Q]);
    assert.deepEqual(missingFor(one, 'Done', DONE), []);
    const two = talk([{text: 'Next', next: 's2', when: Q}, {text: 'Skip it', next: 's2'}]);
    assert.deepEqual(missingFor(two, 'Done', OPEN), []);
});

test('how the talk begins counts, and so does an item that is shown', () => {
    const start = [{when: {has: 'ticket'}, line: 's1'}, {line: 'no'}];
    assert.deepEqual(missingFor(talk([{text: 'Next', next: 's2'}], start), 'Done', OPEN), [{has: 'ticket'}]);
    assert.deepEqual(waysTo(talk([{text: 'Here', next: 's2', show: 'pass'}]), 'Done'), [[{shown: 'pass'}]]);
});

test('talks that go round in a circle come to an end', () => {
    const round = talk([{text: 'Again', next: 's1'}, {text: 'Next', next: 's2', when: Q}]);
    assert.deepEqual(waysTo(round, 'Done'), [[Q]]);
});

test('the task to name is found inside all and any', () => {
    assert.equal(taskIn({all: [{objective: 'q'}, {any: [{has: 'x'}, {objective: 'p'}]}]}, DONE), 'p');
    assert.equal(taskIn({has: 'x'}, OPEN), '');
});
