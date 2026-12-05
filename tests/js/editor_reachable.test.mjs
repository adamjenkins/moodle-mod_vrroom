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
 * Tests of the room editor's 'reachable' requirement (mod_vrroom/editor_app-lazy reachableOf()): how many rooms
 * (photos) a visitor can reach by links from the first room, worked out from the unsaved document. VR Assign's
 * photo tours ask for every photo to be reachable.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_reachable.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reachableOf} from '../../amd/src/editor_app-lazy.js';

/**
 * A room with links to other rooms.
 *
 * @param {string} id The room's id.
 * @param {string[]} to The rooms its links lead to.
 * @returns {Object}
 */
const room = (id, to = []) => ({id: id, interactables: [{id: `${id}-note`, kind: 'hotspot'},
    ...to.map((t) => ({id: `${id}-to-${t}`, kind: 'portal', target: {scene: t, spawn: 's'}}))]});

test('every photo linked from the start, directly or through others, is reachable', () => {
    const doc = {scenes: [room('a', ['b']), room('b', ['c']), room('c', ['a'])]};
    assert.deepEqual(reachableOf(doc), {count: 3, total: 3});
});

test('a photo no link leads to is not reachable, even if it links on itself', () => {
    const doc = {scenes: [room('a', ['b']), room('b'), room('island', ['a'])]};
    assert.deepEqual(reachableOf(doc), {count: 2, total: 3});
});

test('links to rooms that are gone count for nothing; one photo is reachable; none is 0 of 0', () => {
    assert.deepEqual(reachableOf({scenes: [room('a', ['deleted'])]}), {count: 1, total: 1});
    assert.deepEqual(reachableOf({scenes: []}), {count: 0, total: 0});
    assert.deepEqual(reachableOf(null), {count: 0, total: 0});
});

test('the start is the first room: a link only towards it does not make the first room reach the others', () => {
    const doc = {scenes: [room('start'), room('b', ['start']), room('c', ['b'])]};
    assert.deepEqual(reachableOf(doc), {count: 1, total: 3});
});
