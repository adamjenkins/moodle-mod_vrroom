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
 * What is done with things in the hand and with the body, in the list view (vrroomruntime_builtin/listheld).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/listheld.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createListHeld, heldChoices, moveChoices, shadowChoices} from '../../runtime/builtin/amd/src/listheld.js';

const TRAY = {id: 'tray', kind: 'grabbable', name: 'The tray', physics: {mass: 1}, held: {level: true, fast: 0.9,
    names: {spilt: 'Spill it', tilted: 'Hold it crooked'}, tips: [{way: 'away', name: 'Nod'}],
    shield: {left: 'Hand to the left', right: 'Hand to the right'}}};
const DUCK = {id: 'duck', is: 'ducked', name: 'Get down', after: 'Stand up', zone: 'mirror'};
const LEAN = {id: 'lean', is: 'leaned-left', name: 'Lean to the left'};
const ALL = ['tray-tilted', 'tray-level', 'tray-spilt', 'tray-hasty', 'tray-tipped-away', 'tray-shield-left', 'tray-shield-right',
    'tray-shield-off', 'duck', 'duck-over', 'lean', 'lean-over'];

/**
 * The list of a room.
 *
 * @param {string[]} waits What its rules wait for.
 * @param {Object[]} [events] What was recorded before.
 * @returns {Object}
 */
const list = (waits = ALL, events = []) => {
    const it = {sent: [], hidden: new Set(), locked: [], resets: 0};
    it.held = createListHeld([{id: 'room', interactables: [TRAY], gestures: [DUCK, LEAN]}], {
        graph: {rules: waits.map((id) => ({on: {id: id}}))}, events: () => events, used: (id) => it.sent.includes(id),
        record: (id, scene) => {
            assert.equal(scene, 'room');
            it.sent.push(id);
            return 'recorded';
        }, locked: (id) => it.locked.includes(id), hidden: (id) => it.hidden.has(id), resets: () => it.resets, stop: () => 'Stop'});
    it.press = (choice, id = 'tray') => {
        it.sent = it.sent.filter((one) => one === 'tray');
        const result = it.held.press('room', id, choice);
        return result === 'done' ? it.sent.filter((one) => one !== 'tray') : result;
    };
    it.on = () => it.held.choices('room', 'tray').filter((choice) => choice.on).map((choice) => choice.id);
    it.names = () => it.held.choices('room', '').map((choice) => choice.name);
    return it;
};

test('Buttons for the ways to tip it and to shield it, and for a mistake only where it has a name', () => {
    assert.deepEqual(heldChoices(TRAY).map((choice) => choice.name), ['Nod', 'Hand to the left', 'Hand to the right',
        'Hold it crooked', 'Spill it']);
    assert.deepEqual(heldChoices({id: 'a', kind: 'model'}), []);
    const scene = {gestures: [DUCK, LEAN]};
    assert.deepEqual(moveChoices(scene, () => true, 'mirror'), [{id: 'duck', name: 'Get down'}]);
    assert.deepEqual(moveChoices(scene, () => true, ''), [{id: 'lean', name: 'Lean to the left'}]);
    assert.deepEqual(moveChoices(scene, () => false, ''), []);
});

test('It is taken up first, once, and then what the room hears is the same as in 3D', () => {
    const it = list();
    it.held.press('room', 'tray', 'tip:away');
    assert.deepEqual(it.sent, ['tray', 'tray-tipped-away']);
    assert.deepEqual(it.press('held:tilted'), ['tray-tilted']);
    assert.deepEqual(it.on(), ['held:tilted']);
    assert.deepEqual(it.press('held:tilted'), ['tray-level']);
    assert.deepEqual(it.press('held:spilt'), ['tray-tilted', 'tray-spilt', 'tray-level']);
    it.press('held:tilted');
    assert.deepEqual(it.press('held:spilt'), ['tray-spilt', 'tray-level']);
    assert.deepEqual(it.press('shield:left'), ['tray-shield-left']);
    assert.deepEqual(it.press('shield:right'), ['tray-shield-right']);
    assert.deepEqual(it.press('shield:right'), ['tray-shield-off']);
    assert.equal(it.sent.filter((one) => one === 'tray').length, 1);
});

test('Gestures: one at a time, and the button says how it ends', () => {
    const it = list();
    assert.deepEqual(it.press('duck', ''), ['duck']);
    assert.deepEqual(it.names(), ['Stand up', 'Lean to the left']);
    assert.deepEqual(it.press('lean', ''), ['duck-over', 'lean']);
    assert.deepEqual(it.names(), ['Get down', 'Stop']);
    assert.deepEqual(it.press('lean', ''), ['lean-over']);
});

/**
 * The list of a room with a lamp.
 *
 * @param {Object[]} [events] What was recorded before.
 * @returns {Object}
 */
const attic = (events = []) => {
    const it = {sent: [], hidden: new Set(), resets: 0};
    const scene = {id: 'attic', interactables: [{id: 'dog', kind: 'grabbable', name: 'The dog', physics: {mass: 1}}],
        gestures: [{id: 'in', is: 'toward', at: 'dog', name: 'Point at the dog'}, {id: 'up', is: 'arms-up', name: 'Arms up'},
            {id: 'down', is: 'arms-down', name: 'Arms down'}],
        shadow: {id: 'beam', lamp: [0, 1, 3], sheet: {position: [0, 1, 0], size: [2, 2]}, hands: {two: 'Both hands'},
            things: [{object: 'dog', near: 'Near', far: 'Far'}]}};
    const waits = ['in', 'up', 'up-over', 'down', 'beam-dog-near', 'beam-dog-far', 'beam-dog-off', 'beam-hands-two'];
    assert.deepEqual(shadowChoices(scene).map((choice) => choice.id), ['dog:near', 'dog:far', 'hands:two']);
    it.held = createListHeld([scene], {graph: {rules: waits.map((id) => ({on: {id: id}}))}, events: () => events, used: () => true,
        record: (id) => {
            it.sent.push(id);
            return 'recorded';
        }, locked: () => false, hidden: (id) => it.hidden.has(id), resets: () => it.resets, stop: () => 'Stop'});
    it.press = (choice) => {
        const result = it.held.press('attic', '', choice);
        return result === 'done' ? it.sent.splice(0) : result;
    };
    it.on = () => it.held.choices('attic', '').filter((choice) => choice.on).map((choice) => choice.id);
    return it;
};

test('What is done in a moment is done again; arms that go down are up no longer; nobody points at what is hidden', () => {
    const it = attic();
    assert.deepEqual([it.press('in'), it.press('in')], [['in'], ['in']]);
    assert.deepEqual([it.press('up'), it.press('down')], [['up'], ['up-over', 'down']]);
    const gone = () => it.held.choices('attic', '').filter((choice) => choice.gone).map((choice) => choice.id);
    assert.deepEqual(gone(), []);
    it.hidden.add('dog');
    assert.equal(it.press('in'), 'gone');
    assert.deepEqual(gone(), ['in', 'dog:near', 'dog:far'], 'and there are no buttons for it');
});

test('Held into the light until it is pressed again, near or far, and two things together', () => {
    const it = attic();
    assert.deepEqual([it.press('dog:near'), it.press('dog:far'), it.press('hands:two')],
        [['beam-dog-near'], ['beam-dog-far'], ['beam-hands-two']]);
    assert.deepEqual(it.on(), ['dog:far', 'hands:two']);
    assert.deepEqual([it.press('dog:far'), it.press('hands:two')], [['beam-dog-off'], []]);
    it.press('dog:near');
    it.hidden.add('dog');
    it.held.update();
    assert.deepEqual([it.sent, it.press('dog:near')], [['beam-dog-off'], 'gone']);
    const again = attic([{verb: 'interacted', id: 'beam-dog-near', scene: 'attic'}]);
    assert.deepEqual(again.on(), ['dog:near']);
    again.resets = 1;
    again.held.update();
    assert.deepEqual([again.on(), again.sent], [[], []]);
});

test('Only what somebody waits for is recorded; locked it says what is; hidden it is gone', () => {
    const it = list(['tray-spilt', 'duck']);
    assert.deepEqual(it.press('held:spilt'), ['tray-spilt']);
    it.locked = ['tray-spilt', 'duck'];
    assert.deepEqual(it.press('held:spilt'), {locked: 'tray-spilt'});
    assert.deepEqual(it.press('duck', ''), {locked: 'duck'});
    it.hidden.add('tray');
    assert.equal(it.press('tip:away'), 'gone');
    assert.equal(createListHeld([{id: 'a'}], {graph: {}, events: () => [], resets: () => 0}), null);
});

test('After a reload it goes on as it was; put away it ends; when the room starts again it is as new, without a word', () => {
    const before = ['tray-shield-left', 'tray-tilted', 'duck'].map((id) => ({verb: 'interacted', id: id, scene: 'room'}));
    const it = list(ALL, before);
    assert.deepEqual(it.on(), ['shield:left', 'held:tilted']);
    assert.deepEqual(it.names(), ['Stand up', 'Lean to the left']);
    it.hidden.add('tray');
    it.held.update();
    assert.deepEqual(it.sent, ['tray-shield-off', 'tray-level']);
    it.sent = [];
    it.resets = 1;
    it.held.update();
    assert.deepEqual([it.sent, it.names()], [[], ['Get down', 'Lean to the left']]);
});
