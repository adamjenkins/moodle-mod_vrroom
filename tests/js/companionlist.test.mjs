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
 * Somebody who walks with the visitor, in the list view (vrroomruntime_builtin/listpeople): the list says who joins, who walks
 * along and where somebody is left; for directions they stand nowhere.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/companionlist.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const {onFootWords, showAlong, whereaboutsOf} = await import('../../runtime/builtin/amd/src/listpeople.js');

const WORDS = {walks: '{name} walks.', walksto: '{name} walks to: {place}.', leaves: '{name} leaves.', comes: '{name} comes.',
    joins: '{name} walks with you.'};
const ROOMS = [
    {id: 'road', spawn: [], zones: [], characters: [
        {id: 'harrand', name: 'Harrand', place: {position: [2, 0, -5], yaw: 0}},
        {id: 'ada', name: 'Ada', place: {position: [6, 0, -6], yaw: 0}, routine: {kind: 'companion'}}]},
    {id: 'inn', spawn: [], zones: [{id: 'hearth', name: 'The hearth', center: [5, 1, 5], size: [2, 2, 2]}], characters: []},
];
const sent = (target, more = {}) => ({do: 'teleport', character: 'harrand', target: target, ...more});

test('the list says who joins the visitor, on foot or not, and where in another room they are left', () => {
    assert.deepEqual(onFootWords(ROOMS, [sent('@visitor')], WORDS).words, ['Harrand walks with you.']);
    assert.deepEqual(onFootWords(ROOMS, [sent('@visitor', {walk: true})], WORDS).words, ['Harrand walks with you.']);
    assert.deepEqual(onFootWords(ROOMS, [sent('hearth', {walk: true})], WORDS).words, ['Harrand walks to: The hearth.']);
    assert.deepEqual(onFootWords(ROOMS, [sent('@home', {walk: true})], WORDS).words, ['Harrand walks.']);
});

test('who walks with the visitor has that beside their name, and no longer once they are left', () => {
    const list = new El('ul');
    const people = ['harrand', 'ada'].map((id) => {
        const person = new El('li');
        person.dataset.region = 'vrroom-list-person';
        person.dataset.person = id;
        person.append(new El('strong'));
        list.append(person);
        return person;
    });
    const along = () => people.map((person) => person.querySelectorAll('[data-region="vrroom-list-along"]')
        .map((one) => one.textContent).join());
    showAlong(list, ROOMS, {}, 'With you');
    assert.deepEqual(along(), ['', 'With you']);
    showAlong(list, ROOMS, {harrand: '@visitor', ada: '@home'}, 'With you');
    assert.deepEqual(along(), ['With you', '']);
    showAlong(list, ROOMS, {harrand: 'hearth'}, 'With you');
    assert.deepEqual(along(), ['', 'With you']);
});

test('directions name nobody who walks with the visitor or was left in another room; home is their own place', () => {
    const where = (people) => whereaboutsOf(ROOMS[0], {hidden: new Set(), people: people}, ROOMS).filter((one) => !one.away)
        .map((one) => [one.id, one.at[0]]);
    assert.deepEqual(where({}), [['harrand', 2]]);
    assert.deepEqual(where({harrand: '@visitor', ada: '@home'}), [['ada', 6]]);
    assert.deepEqual(where({harrand: 'hearth', ada: '@home'}), [['ada', 6]]);
    assert.deepEqual(where({harrand: '@home'}), [['harrand', 2]]);
});
