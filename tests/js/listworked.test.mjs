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
 * Things with a handle in the list view (vrroomruntime_builtin/listworked): a button for each stop, which records what a hand on
 * the thing records in the 3D room.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/listworked.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {choicesOf, createListWorked, LONGER} from '../../runtime/builtin/amd/src/listworked.js';

const stop = (id, at) => ({id: id, name: `The ${id}`, at: at});
const LEVER = {id: 'lever', kind: 'model', handle: {kind: 'turn', axis: 'x', from: 0, to: 90,
    stops: [stop('up', 0), stop('half', 45), stop('down', 90)]}};
const BELL = {id: 'bell', kind: 'model', handle: {kind: 'slide', axis: 'y', from: 0, to: 0.3, spring: true,
    stops: [stop('rung', 0.3)]}};
const PIPE = {id: 'pipe', kind: 'model', handle: {kind: 'turn', axis: 'z', round: true, runs: 8, name: 'Turn the pipe'}};

/**
 * The list of a room.
 *
 * @param {Object[]} items Its things.
 * @param {Object[]} [events] What was recorded before.
 * @returns {Object}
 */
const list = (items, events = []) => {
    const it = {sent: [], ms: 0, hidden: new Set(), locked: [], resets: 0};
    const waits = items.flatMap((item) => [`${item.id}-at-down`, `${item.id}-at-rung`, `${item.id}-stopped`]);
    it.worked = createListWorked([{id: 'room', interactables: items}], {
        graph: {rules: waits.map((id) => ({on: {id: id}}))}, events: () => events, used: (id) => it.sent.includes(id),
        record: (id, scene) => {
            assert.equal(scene, 'room');
            it.sent.push(id);
            return 'recorded';
        }, locked: (id) => it.locked.includes(id), hidden: (id) => it.hidden.has(id), resets: () => it.resets, now: () => it.ms});
    it.run = (seconds) => {
        for (let i = 0; i < seconds * 2; i++) {
            it.ms += 500;
            it.worked.update();
        }
    };
    it.on = (id) => it.worked.choices('room', id).filter((choice) => choice.on).map((choice) => choice.name);
    return it;
};

test('A button for each stop, or the one name of a thing that is kept turning', () => {
    assert.deepEqual(choicesOf(LEVER).map((choice) => choice.name), ['The up', 'The half', 'The down']);
    assert.deepEqual(choicesOf(PIPE), [{id: '', name: 'Turn the pipe'}]);
    assert.deepEqual(choicesOf({id: 'a', kind: 'model'}), []);
    assert.equal(list([{id: 'a', kind: 'model'}]).worked, null);
});

test('Pressed, the lever is there, has passed what lies between, and its button is marked', () => {
    const it = list([LEVER]);
    assert.deepEqual(it.on('lever'), ['The up']);
    assert.equal(it.worked.press('room', 'lever', 'down'), 'done');
    assert.deepEqual(it.sent, ['lever', 'lever-at-half', 'lever-at-down']);
    assert.deepEqual(it.on('lever'), ['The down']);
    it.worked.press('room', 'lever', 'down');
    assert.equal(it.sent.length, 3);
});

test('A bell rings each time', () => {
    const it = list([BELL]);
    it.worked.press('room', 'bell', 'rung');
    it.run(1);
    it.worked.press('room', 'bell', 'rung');
    assert.deepEqual(it.sent, ['bell', 'bell-at-rung', 'bell-at-rung']);
    assert.deepEqual(it.on('bell'), []);
});

test('A pipe turns three times as long as in the 3D room', () => {
    const it = list([PIPE]);
    it.worked.press('room', 'pipe', '');
    it.run(8 * LONGER - 1);
    assert.deepEqual(it.sent, ['pipe', 'pipe-turning']);
    assert.deepEqual(it.on('pipe'), ['Turn the pipe']);
    it.run(2);
    assert.deepEqual(it.sent, ['pipe', 'pipe-turning', 'pipe-stopped']);
    assert.deepEqual(it.on('pipe'), []);
});

test('Locked it says what is; hidden it is gone, and comes back at its start', () => {
    const it = list([LEVER]);
    it.locked = ['lever'];
    assert.deepEqual(it.worked.press('room', 'lever', 'down'), {locked: 'lever'});
    assert.deepEqual(it.sent, []);
    it.locked = [];
    it.worked.press('room', 'lever', 'down');
    it.hidden.add('lever');
    assert.equal(it.worked.press('room', 'lever', 'up'), 'gone');
    it.run(1);
    it.hidden.clear();
    it.run(1);
    assert.deepEqual(it.on('lever'), ['The up']);
    it.worked.press('room', 'lever', 'down');
    it.resets = 1;
    it.run(1);
    assert.deepEqual(it.on('lever'), ['The up']);
});

test('After a reload it stands where it was left', () => {
    const it = list([LEVER], [{verb: 'interacted', id: 'lever-at-down', scene: 'room'}]);
    assert.deepEqual(it.on('lever'), ['The down']);
    assert.deepEqual(it.sent, []);
});
