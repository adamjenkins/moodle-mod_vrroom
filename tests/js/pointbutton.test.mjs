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
 * The Point button (pointer.js) follows joining and leaving the live room, not only the seat: on a phone a student
 * enters, sits, then joins, and the button must show then (it stayed hidden until the seat changed again).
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
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createPointer} = await import('../../runtime/builtin/amd/src/pointer.js');

/**
 * A button with just the parts pointer.js uses.
 *
 * @returns {Object}
 */
const fakeButton = () => {
    const classes = new Set(['d-none']);
    const attrs = {};
    return {
        classList: {
            toggle: (name, force) => (force ? classes.add(name) : classes.delete(name)),
            contains: (name) => classes.has(name),
        },
        setAttribute: (name, value) => {
            attrs[name] = value;
        },
        addEventListener: noop,
        removeEventListener: noop,
        shown: () => !classes.has('d-none'),
    };
};

/**
 * A pointer over a fake button, with the live room's state in the caller's hands.
 *
 * @returns {Object} {pointer, button, state}
 */
const make = () => {
    const button = fakeButton();
    const state = {live: false, xr: false};
    const pointer = createPointer(THREE, {button: button, root: () => null, surfaceAt: () => null,
        isLive: () => state.live, isXr: () => state.xr, announce: noop, strings: {}});
    return {pointer, button, state};
};

test('sitting first and then joining the live room shows Point (a phone\'s order)', () => {
    const {pointer, button, state} = make();
    pointer.setSeated(true);
    assert.equal(button.shown(), false, 'seated alone: no Point');
    state.live = true;
    pointer.update();
    assert.equal(button.shown(), true, 'joined while seated: Point shows on the next frame');
    pointer.dispose();
});

test('leaving the live room while seated hides Point again', () => {
    const {pointer, button, state} = make();
    state.live = true;
    pointer.setSeated(true);
    assert.equal(button.shown(), true, 'joining first and then sitting shows it, as before');
    state.live = false;
    pointer.update();
    assert.equal(button.shown(), false);
    pointer.dispose();
});

test('a headset hides Point, and leaving it shows Point again', () => {
    const {pointer, button, state} = make();
    state.live = true;
    pointer.setSeated(true);
    state.xr = true;
    pointer.update();
    assert.equal(button.shown(), false);
    state.xr = false;
    pointer.update();
    assert.equal(button.shown(), true);
    pointer.dispose();
});
