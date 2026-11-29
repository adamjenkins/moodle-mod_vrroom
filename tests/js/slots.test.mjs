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
 * Tests of picture slots: the room editor's helpers (mod_vrroom/editor_slots) and the viewer's hiding of a
 * room's own picture in a filled slot (vrroomruntime_builtin/slotpictures).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/slots.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {slotLabel, slotPicture, slotsOf} from '../../amd/src/editor_slots-lazy.js';
import {applySlotPictures, filledSlots} from '../../runtime/builtin/amd/src/slotpictures.js';

const SLOTS = [
    {name: 'north_wall_1', kind: 'frame', position: [0, 1.6, -4.9], yaw: 180, size: [1.2, 0.9], node: 'frame-1-picture'},
    {name: 'front_screen', kind: 'screen', position: [0, 2.2, -4.9], yaw: 0, size: [4, 2.25], node: null},
];
const PRESETS = {'p/r': {kind: 'pack', slots: SLOTS}};
const ASSET = {area: 'assets', itemid: 7, filepath: '/', filename: 'sunflowers.png', url: 'https://example.com/x'};

test('a slot name reads as words', () => {
    assert.equal(slotLabel('north_wall_1'), 'North wall 1');
    assert.equal(slotLabel(''), '');
});

test('a picture in a slot stores the slot, its place and width, and a clean file reference', () => {
    assert.deepEqual(slotPicture('i-1', 'Sunflowers', SLOTS[0], ASSET), {
        id: 'i-1', kind: 'image', name: 'Sunflowers', position: [0, 1.6, -4.9], rotation: [0, 180, 0], width: 1.2,
        file: {area: 'assets', itemid: 7, filepath: '/', filename: 'sunflowers.png'}, slot: 'north_wall_1',
    });
});

test('a room lists its slots, the pictures in them and the pictures whose slot is gone', () => {
    const scene = {environment: {type: 'pack', pack: 'p', room: 'r'}, interactables: [
        {id: 'i-1', kind: 'image', slot: 'north_wall_1'},
        {id: 'i-2', kind: 'image', slot: 'old_wall'},
        {id: 'i-3', kind: 'image', slot: 'north_wall_1'},
        {id: 'i-4', kind: 'image'},
        {id: 't-1', kind: 'text', slot: 'front_screen'},
    ]};
    const found = slotsOf(scene, PRESETS);
    assert.equal(found.slots.length, 2);
    assert.equal(found.pictures.get('north_wall_1').id, 'i-1');
    assert.equal(found.pictures.has('front_screen'), false);
    // A second picture for a taken slot is offered again, like one whose slot is gone; a free picture is neither.
    assert.deepEqual(found.gone.map((i) => i.id), ['i-2', 'i-3']);
    // A preset room or a photo room has no slots.
    assert.deepEqual(slotsOf({environment: {type: 'preset', preset: 'x'}, interactables: []}, PRESETS).slots, []);
    assert.deepEqual(slotsOf(null, PRESETS).slots, []);
});

/**
 * A room root that traverse() walks: named nodes.
 *
 * @param {string[]} names Node names.
 * @returns {Object}
 */
const room = (names) => {
    const nodes = names.map((name) => ({name: name, userData: {}, visible: true}));
    return {nodes: nodes, traverse: (fn) => nodes.forEach(fn)};
};

test('the room\'s own picture is hidden in a filled slot and shown in an empty one', () => {
    const root = room(['frame-1-picture', 'wall']);
    const doc = {environment: {slots: SLOTS}, interactables: [
        {id: 'i-1', kind: 'image', slot: 'north_wall_1', fitbox: [1.2, 0.9]},
    ]};
    assert.deepEqual([...filledSlots(doc)], ['north_wall_1']);
    assert.equal(applySlotPictures(root, doc), 1);
    assert.equal(root.nodes[0].visible, false);
    assert.equal(root.nodes[1].visible, true);
    // The picture taken out (or its slot not placed at launch: no fitbox): the room's picture is back.
    assert.equal(applySlotPictures(root, {environment: {slots: SLOTS}, interactables: [
        {id: 'i-1', kind: 'image', slot: 'north_wall_1'},
    ]}), 0);
    assert.equal(root.nodes[0].visible, true);
    assert.equal(applySlotPictures(null, doc), 0);
});
