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
 * A room turned into a 360° photo in the editor (mod_vrroom/editor_photo-lazy makePhotoScene()): what the server would refuse
 * in a photo is said before, not at the save.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_photo.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isPhotoScene, makePhotoScene} from '../../amd/src/editor_photo-lazy.js';

const PHOTO = {area: 'assets', itemid: 1, filepath: '/', filename: 'yard.jpg'};

/**
 * A room of a room pack with things in it.
 *
 * @param {Object[]} interactables
 * @returns {Object}
 */
const scene = (interactables) => ({id: 's', environment: {type: 'pack', pack: 'p', room: 'r', sky: '#20242a'},
    spawn: [{id: 'a', position: [1, 0, 2]}], interactables: interactables,
    roleplaces: [{pair: 'till', side: 'a', position: [0, 0, 0]}]});

test('bug: a room with a machine in it does not become a photo, which the save would refuse', () => {
    const room = scene([{id: 'wheels', kind: 'exhibit', package: 'pkg7', name: 'The fraction wheels', position: [0, 0, -2]}]);
    const before = JSON.stringify(room);
    assert.equal(makePhotoScene(room, PHOTO), false);
    assert.equal(JSON.stringify(room), before, 'nothing is changed');
});

test('bug: the old surroundings\' own machines and role-play places do not come along into a photo', () => {
    const room = scene([{id: 'room-orrery', kind: 'exhibit', builtin: 'orrery', position: [0, 0, -2]},
        {id: 'sign', kind: 'text', text: 'Hello', position: [0, 1.5, -2]}]);
    assert.equal(makePhotoScene(room, PHOTO), true);
    assert.ok(isPhotoScene(room));
    assert.deepEqual(room.interactables.map((item) => item.id), ['sign']);
    assert.deepEqual(room.roleplaces, []);
    assert.deepEqual(room.spawn[0].position, [0, 0, 0]);
});
