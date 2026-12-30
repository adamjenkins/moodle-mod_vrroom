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
 * What an exhibit offers on the right hand in a headset (exhibitboard.js), read from its own description.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitboard.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
const context = new Proxy({}, {get: (target, key) => (key === 'measureText' ? (text) => ({width: text.length * 16})
    : target[key] || noop), set: () => true});
globalThis.document = {createElement: () => ({getContext: () => context, width: 0, height: 0}), documentElement: {getAttribute: () => null}};
globalThis.window = globalThis;
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {boardOf, BOARDWORDS, createExhibitBoard, moved} = await import('../../runtime/builtin/amd/src/exhibitboard.js');
const {letGo, clampValues, FOLLOW} = await import('../../sim/orrery/amd/src/sim.js');

const words = Object.assign(Object.fromEntries(BOARDWORDS.map((key) => [key, key])), {sections: {view: 'View', show: 'Show'}});
const follow = {id: 'follow', title: 'Follow', section: 'view', min: 0, max: 2, step: 1, local: true,
    choices: [{value: 0, title: 'Free'}, {value: 1, title: 'With the Earth'}, {value: 2, title: 'From the Sun'}]};
const names = {id: 'names', title: 'Names', section: 'show', min: 0, max: 1,
    choices: [{value: 0, title: 'Off'}, {value: 1, title: 'On'}]};
const tilt = {id: 'tilt', title: 'Tilt', section: 'show', min: 0, max: 90, step: 1};
const flat = {id: 'flat', title: 'Diagram', section: 'view', min: 0, max: 1, screenonly: true, choices: [{value: 0, title: 'No'},
    {value: 1, title: 'Yes'}]};

/**
 * An exhibit, and what its buttons did.
 *
 * @param {Object} more What differs.
 * @returns {Object} {x, act, done}
 */
const exhibit = (more = {}) => {
    const done = [];
    const act = new Proxy({}, {get: (target, name) => (...what) => done.push([name, ...what])});
    return {done, act, x: Object.assign({id: 'orrery', about: '', carried: true, record: {rate: 1, speed: 1, layers: 0, xray: 0,
        plane: null}, time: {speeds: [0.5, 1, 2], markers: []}, params: [follow, names, tilt, flat],
    actions: [{id: 'now', title: 'Now', place: 'time'}], values: [1, 0, 23, 0], view: 0, free: 0, offered: null, layers: [], cut: null, explode: null, inside: null,
    parts: [], readouts: [], tools: () => true, presenter: null}, more)};
};

test('While it carries one, letting go is the first button; every view, control and action is there, screens\' own not', () => {
    const {x, act, done} = exhibit();
    const list = boardOf(x, act, words);
    assert.deepEqual(list.slice(0, 4).map((entry) => entry.label),
        ['exhibitletgo', 'exhibitviewagain', 'With the Earth', 'From the Sun']);
    assert.equal(list[2].on, true);
    list[0].run();
    list[3].run();
    const show = list.find((entry) => entry.label === 'Show').open();
    assert.deepEqual(show.map((entry) => entry.label), ['Names: Off', 'Tilt: 23']);
    show[0].run();
    show[1].open()[2].run();
    list.find((entry) => entry.label === 'Now').run();
    assert.deepEqual(done, [['letGo'], ['set', 0, 2], ['set', 1, 1], ['set', 2, 24], ['action', 'now']]);
    assert.ok(!list.some((entry) => entry.label === 'View'), 'nothing of a headset\'s is under it');
    assert.ok(!boardOf(exhibit({carried: false}).x, act, words).some((entry) => entry.id === 'letgo'));
});

test('A value goes by its steps and no further than its range', () => {
    assert.deepEqual([moved(tilt, 23, 0.1), moved(tilt, 88, 0.1), moved(tilt, 0, -0.01)], [32, 90, 0]);
    assert.equal(moved({min: 0, max: 1}, 0.5, 0.1), 0.6);
});

test('The orrery lets go to free flight', () => {
    assert.equal(letGo(clampValues([1, 0, 1, 35.7, 2, 139.7, FOLLOW.rideEarth]))[6], FOLLOW.free);
});

test('The board is there only with something on it; it opens, goes to a page and back, and lets go on the small one too', () => {
    const {x, act, done} = exhibit();
    let offer = null;
    let again = 0;
    const board = createExhibitBoard(THREE, {offer: () => offer, again: () => again++});
    const press = (action) => board.select(board.getTargets().find((mesh) => mesh.userData.vrroomPanelAction === action));
    const labels = () => board.state().buttons.map((button) => button.action);
    board.update(1);
    assert.deepEqual(board.getTargets(), []);
    offer = {id: 'orrery', title: 'The orrery', entries: boardOf(x, act, words)};
    board.update(1);
    assert.deepEqual(labels(), ['open', 'choice:letgo']);
    press('choice:letgo');
    press('open');
    press('choice:again');
    assert.deepEqual([done, again], [[['letGo']], 1]);
    press('choice:section:show');
    assert.deepEqual(board.state().path, ['section:show']);
    press('back');
    press('close');
    assert.equal(board.state().open, false);
    offer = null;
    board.update(1);
    assert.deepEqual(board.getTargets(), []);
});
