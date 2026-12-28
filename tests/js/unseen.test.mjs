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
 * What rules say and play while no room is to be seen (unseen.js).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createUnseen} from '../../runtime/builtin/amd/src/unseen.js';

/**
 * A page with rooms: what is there now, and what was done.
 *
 * @returns {Object}
 */
const page = () => {
    const at = {there: false, ready: false, building: false, people: [], done: [], ms: 0};
    at.unseen = createUnseen({there: () => at.there && !at.building, ready: () => at.ready, building: () => at.building,
        has: (id) => at.people.includes(id), seen: () => at.done.push('SEEN'), now: () => at.ms,
        run: (effect) => at.done.push(effect.text || effect.target)});
    // As the viewer does with each effect of a message.
    at.told = (...effects) => effects.forEach((effect) => (at.unseen.keep(effect) ? null : at.done.push(effect.text || effect.target)));
    return at;
};
const say = (text, target = '') => ({'do': 'say', text: text, target: target});

test('bug: what a rule says on entering a room waits until its people stand in it', () => {
    const a = page();
    Object.assign(a, {there: true, ready: true});
    a.unseen.update();
    assert.deepEqual(a.done, ['SEEN']);
    a.unseen.leave();
    a.building = true;
    // The new room takes the old one's place; the session says so, before its people are there.
    a.unseen.arrive();
    a.ready = false;
    a.told(say('Over here!', 'kuba'), {'do': 'sound', target: 'bell'}, {'do': 'light', target: 'lamp'});
    assert.deepEqual(a.done.slice(1), ['lamp'], 'only what changes the room is done');
    a.building = false;
    a.unseen.update();
    assert.equal(a.done.length, 2);
    a.ready = true;
    a.unseen.update();
    assert.deepEqual(a.done.slice(2), ['SEEN', 'Over here!', 'bell']);
    a.told(say('And now.', 'kuba'));
    assert.equal(a.done.pop(), 'And now.', 'from then on at once');
});

test('the first room: nothing is said while it loads, or while its opening plays', () => {
    const a = page();
    a.told(say('Welcome.'));
    a.unseen.update();
    a.ready = true;
    a.unseen.update();
    assert.deepEqual(a.done, []);
    a.there = true;
    a.unseen.update();
    assert.deepEqual(a.done, ['SEEN', 'Welcome.']);
});

test('while the next room is built, somebody of the old one still says their line there; anybody else waits', () => {
    const a = page();
    Object.assign(a, {there: true, ready: true, people: ['tesla']});
    a.unseen.update();
    a.unseen.leave();
    a.building = true;
    a.told(say('Go!', 'tesla'), say('You are here.', 'kuba'));
    assert.deepEqual(a.done.slice(1), ['Go!']);
    a.building = false;
    a.unseen.arrive();
    a.unseen.update();
    assert.deepEqual(a.done.slice(2), ['SEEN', 'You are here.']);
});

test('bug: a way on that opens while a room is still being built is gone after it, not dropped; the rest waits for that room', () => {
    const a = page();
    Object.assign(a, {there: true, ready: true});
    a.unseen.update();
    a.told({'do': 'teleport', target: 'lab'}, {'do': 'teleport', character: 'kuba', target: 'spot'});
    assert.deepEqual(a.done.slice(1), ['lab', 'spot'], 'one at a time: at once');
    a.unseen.leave();
    a.building = true;
    a.told({'do': 'teleport', target: 'roof'}, say('Up here!'));
    assert.equal(a.done.length, 3);
    a.building = false;
    a.unseen.arrive();
    a.unseen.update();
    assert.deepEqual(a.done.slice(3), ['SEEN', 'roof', 'Up here!']);
});

test('people whose bodies never come are not waited for for ever', () => {
    const a = page();
    a.there = true;
    a.told(say('Hello.', 'okada'));
    a.unseen.update();
    a.ms = 9000;
    a.unseen.update();
    assert.deepEqual(a.done, []);
    a.ms = 11000;
    a.unseen.update();
    assert.deepEqual(a.done, ['SEEN', 'Hello.']);
});

test('a note a rule shows on entering a room waits until the room is seen', () => {
    const at = page();
    at.told({'do': 'show_item', target: 'card'});
    assert.deepEqual(at.done, []);
    Object.assign(at, {there: true, ready: true});
    at.unseen.update();
    assert.deepEqual(at.done, ['SEEN', 'card']);
});

test('the room that starts again while another is being built does so after it', () => {
    const a = page();
    Object.assign(a, {there: true, ready: true});
    a.unseen.update();
    a.unseen.leave();
    a.building = true;
    a.told({'do': 'start_again', target: 'bench'});
    assert.deepEqual(a.done, ['SEEN']);
    a.building = false;
    a.unseen.arrive();
    a.unseen.update();
    assert.ok(a.done.includes('bench'));
});
