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
 * Tests of a patrolling character talked to from another browser in a live room (vrroomruntime_builtin/characters):
 * the driver keeps it where it is while the talker says so, past its pause and STOP_MAX, and walks it on when the talk
 * ends or the talker stops saying so (TALK_QUIET). cm 1143's waiter walked away from a student two replies in
 * (stage5-b9 diagnosis, 2026-12-15).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/patroltalk.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
const element = (tag = 'div') => ({tag: tag, className: '', classList: {add: noop, remove: noop, toggle: noop,
    contains: () => false}, setAttribute: noop, append: noop, appendChild: noop, addEventListener: noop,
    removeEventListener: noop, style: {}, dataset: {}, querySelector: () => null, querySelectorAll: () => [],
    replaceChildren: noop, textContent: '', contains: () => false, focus: noop,
    getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters, TALK_QUIET} = await import('../../runtime/builtin/amd/src/characters.js');

/**
 * The driving browser with one waiter patrolling from x 0 to x 10 (a 2 s pause at each point); this visitor far off.
 *
 * @returns {Object} {c, x(), frames(seconds, every)}
 */
const waiterRoom = () => {
    let actors = null;
    const c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element('canvas'), stage: element(),
        position: () => [20, 0, 20], announce: noop, record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => new Promise(noop), findPath: () => null, drives: () => true, people: () => [],
        publish: (list) => {
            actors = list;
        }});
    c.setRoom({add: noop}, {characters: [{id: 'waiter', name: 'Waiter', place: {position: [0, 0, 0]},
        routine: {kind: 'patrol', points: [[0, 0, 0], [10, 0, 0]], pause: 2}}]});
    let nowms = 0;
    return {
        c: c,
        x: () => actors[0][1],
        // Frames of 0.1 s for so many seconds, calling every(n) at the start of each second n (0, 1, ...) of them.
        frames(seconds, every = noop) {
            for (let i = 0; i < seconds * 10; i++) {
                if (i % 10 === 0) {
                    every(i / 10);
                }
                nowms += 100;
                c.update(0.1, nowms);
            }
        },
    };
};

test('a patrol talked to by someone in another browser stays while they say so, past its pause and STOP_MAX, and walks '
    + 'on when the talk ends', () => {
    const room = waiterRoom();
    room.frames(0.5);
    assert.equal(room.x(), 0, 'at its first point, pausing');
    // b talks to it, and says so again every 2 s (live/worldsync FULL_MS) as a talking follower does.
    room.c.setTalker('waiter', 'b', true);
    room.frames(20, (s) => (s % 2 === 0 ? room.c.setTalker('waiter', 'b', true) : null));
    assert.equal(room.x(), 0, 'stayed for its talker 20 s: past its 2 s pause and STOP_MAX');
    room.c.setTalker('waiter', 'b', false);
    room.frames(5);
    assert.ok(room.x() > 1, `walked on once the talk ended (x ${room.x()})`);
});

test('a talker in another browser who stops saying so (gone, link down) holds the patrol for TALK_QUIET s, not for ever',
    () => {
    assert.equal(TALK_QUIET, 6);
    const room = waiterRoom();
    room.frames(0.5);
    room.c.setTalker('waiter', 'b', true);
    room.frames(4);
    assert.equal(room.x(), 0, 'still there 4 s on (its pause was 2 s)');
    room.frames(TALK_QUIET + 3);
    assert.ok(room.x() > 1, `walked on once b had been quiet TALK_QUIET s (x ${room.x()})`);
    assert.equal(room.c.talkerOf('waiter'), 'b', 'the record stays for releaseGone (b may be back)');
});
