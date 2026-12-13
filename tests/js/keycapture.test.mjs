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
 * The room keeps the keyboard (keycapture.js): what each key does, captured or not.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {keyAction, nextIndex} from '../../runtime/builtin/amd/src/keycapture.js';

const act = (captured, where, key, modified = false) => keyAction({captured, where, key, modified});

test('tabbing onto the room does not capture; Enter or Space on it does', () => {
    assert.equal(act(false, 'canvas', 'Tab'), 'pass');
    assert.equal(act(false, 'canvas', 'w'), 'pass');
    assert.equal(act(false, 'canvas', 'Enter'), 'capture');
    assert.equal(act(false, 'canvas', ' '), 'capture');
    assert.equal(act(false, 'room', ' '), 'pass');
    assert.equal(act(false, 'page', ' '), 'pass');
});

test('captured: Tab stays in the room, scrolling keys keep the page still, form fields type as always', () => {
    assert.equal(act(true, 'canvas', 'Tab'), 'trap');
    assert.equal(act(true, 'field', 'Tab'), 'trap');
    assert.equal(act(true, 'canvas', ' '), 'still');
    assert.equal(act(true, 'canvas', 'ArrowDown'), 'still');
    assert.equal(act(true, 'canvas', 'w'), 'pass');
    assert.equal(act(true, 'field', ' '), 'pass');
    assert.equal(act(true, 'field', 'ArrowDown'), 'pass');
    assert.equal(act(true, 'room', ' '), 'pass', 'a button in the room still presses with Space');
    assert.equal(act(true, 'room', 'PageDown'), 'still');
    assert.equal(act(true, 'canvas', 'Tab', true), 'pass', 'with Ctrl or Alt the browser keeps its shortcuts');
});

test('captured: a key with the focus left on the page goes to the room', () => {
    assert.equal(act(true, 'body', ' '), 'redirect');
    assert.equal(act(true, 'body', 'w'), 'redirect');
    assert.equal(act(true, 'body', 'Tab'), 'trap');
    assert.equal(act(true, 'body', 'Escape'), 'escape');
    assert.equal(act(false, 'body', ' '), 'pass', 'not captured: the page keeps its keys');
    assert.equal(act(true, 'page', ' '), 'pass', 'focus on something outside the room: its own key');
});

test('captured: Escape is the way out, wherever the focus is', () => {
    assert.equal(act(true, 'canvas', 'Escape'), 'escape');
    assert.equal(act(true, 'field', 'Escape'), 'escape');
    assert.equal(act(true, 'page', 'Escape'), 'escape');
    assert.equal(act(false, 'canvas', 'Escape'), 'pass');
});

test('Tab and Shift+Tab go round the room', () => {
    assert.equal(nextIndex(3, -1, false), 0);
    assert.equal(nextIndex(3, -1, true), 2);
    assert.equal(nextIndex(3, 2, false), 0);
    assert.equal(nextIndex(3, 0, true), 2);
    assert.equal(nextIndex(0, 0, false), -1);
});
