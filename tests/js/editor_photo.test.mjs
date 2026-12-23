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
import {createModel, teachersOwn} from '../../amd/src/editor_model-lazy.js';
import {isPhotoScene, makePhotoScene} from '../../amd/src/editor_photo-lazy.js';

globalThis.window = globalThis;

const PHOTO = {area: 'assets', itemid: 1, filepath: '/', filename: 'yard.jpg'};

/** The surroundings' own role-play places, as the editor gets them. */
const place = (pair, side, x, name) => ({id: `rp-${pair}-${side}`, pair: pair, side: side, position: [x, 0, 1], yaw: 90,
    staff: false, name: name, prompt: `You are the ${name}.`});
const OWN = [place('till', 'a', 1, 'Clerk'), place('till', 'b', 2, 'Customer')];

/** Its own machine, as the server lists it (scene_formatter::room_exhibit_item()). */
const ORRERY = {id: 'room-orrery', kind: 'exhibit', builtin: 'orrery', name: '', position: [1, 0, -2], rotation: [0, 30, 0]};
const ROOM = {roleplaces: OWN, exhibits: [ORRERY]};

/**
 * A room of a room pack with things in it.
 *
 * @param {Object[]} interactables
 * @param {Object[]} [places] Its role-play places (default: the surroundings' own).
 * @returns {Object}
 */
const scene = (interactables, places = OWN) => ({id: 's', environment: {type: 'pack', pack: 'p', room: 'r', sky: '#20242a'},
    spawn: [{id: 'a', position: [1, 0, 2]}], interactables: interactables,
    roleplaces: JSON.parse(JSON.stringify(places))});

test('bug: a room with a machine in it does not become a photo, which the save would refuse', () => {
    const room = scene([{id: 'wheels', kind: 'exhibit', package: 'pkg7', name: 'The fraction wheels', position: [0, 0, -2]}]);
    const before = JSON.stringify(room);
    assert.equal(makePhotoScene(room, PHOTO, ROOM), false);
    assert.equal(JSON.stringify(room), before, 'nothing is changed');
});

test('bug: the old surroundings\' own machines and role-play places do not come along into a photo', () => {
    const room = scene([ORRERY,
        {id: 'sign', kind: 'text', text: 'Hello', position: [0, 1.5, -2]}]);
    assert.equal(makePhotoScene(room, PHOTO, ROOM), true);
    assert.ok(isPhotoScene(room));
    assert.deepEqual(room.interactables.map((item) => item.id), ['sign']);
    assert.deepEqual(room.roleplaces, []);
    assert.deepEqual(room.spawn[0].position, [0, 0, 0]);
});

test('bug: role-play places the teacher made, moved or put into words are not taken away silently', () => {
    const changes = {
        made: OWN.concat([place('pair1', 'a', 3, 'Doctor'), place('pair1', 'b', 4, 'Patient')]),
        moved: [Object.assign({}, OWN[0], {position: [1.5, 0, 1]}), OWN[1]],
        turned: [OWN[0], Object.assign({}, OWN[1], {yaw: 45})],
        renamed: [OWN[0], Object.assign({}, OWN[1], {name: 'Tourist'})],
        told: [Object.assign({}, OWN[0], {prompt: 'You are in a hurry.'}), OWN[1]],
    };
    const named = {made: ['Doctor', 'Patient'], moved: ['Clerk'], turned: ['Customer'], renamed: ['Tourist'], told: ['Clerk']};
    Object.keys(changes).forEach((how) => {
        const room = scene([], changes[how]);
        const before = JSON.stringify(room);
        assert.deepEqual(teachersOwn(room, ROOM).map((one) => one.name), named[how], how);
        assert.equal(makePhotoScene(room, PHOTO, ROOM), false, how);
        assert.equal(JSON.stringify(room), before, how);
    });
    // As the server counts it, half a centimetre is no move; without surroundings of its own, every place is the teacher's.
    assert.deepEqual(teachersOwn(scene([], [Object.assign({}, OWN[0], {position: [1.001, 0, 1]}), OWN[1]]), ROOM), []);
    assert.equal(teachersOwn(scene([]), null).length, 2);
});

test('bug: the room\'s own machine is the teacher\'s once they have changed it: a photo does not take it away silently', () => {
    const changes = [{name: 'Our planets'}, {position: [2, 0, -2]}, {rotation: [0, 90, 0]}, {goals: [{id: 'g1'}]}, {scale: [2, 2, 2]}];
    changes.forEach((change) => {
        const room = scene([Object.assign({}, ORRERY, change)]);
        const before = JSON.stringify(room);
        assert.deepEqual(teachersOwn(room, ROOM).map((one) => one.id), ['room-orrery'], JSON.stringify(change));
        assert.equal(makePhotoScene(room, PHOTO, ROOM), false);
        assert.equal(JSON.stringify(room), before);
    });
    // An empty field that the details panel leaves behind is no change.
    assert.deepEqual(teachersOwn(scene([Object.assign({}, ORRERY, {goals: [], opens_with: {}})]), ROOM), []);
});

test('one Undo brings back the places and the room\'s own machine, also after a save', () => {
    const model = createModel({revision: 'r1', scenes: [scene([ORRERY])], graph: {}});
    const before = JSON.stringify(model.getDocument().scenes);
    assert.ok(model.transact('photo', (draft) => makePhotoScene(draft.scenes[0], PHOTO, ROOM)));
    assert.deepEqual([model.getDocument().scenes[0].interactables, model.getDocument().scenes[0].roleplaces], [[], []]);
    model.markSaved('r2');
    model.undo();
    assert.equal(JSON.stringify(model.getDocument().scenes), before);
    assert.equal(model.isDirty(), true, 'and there is something to save again');
    assert.equal(model.getRevision(), 'r2');
});
