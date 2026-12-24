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
 * The ring in the middle of the picture (vrroomruntime_builtin/stagebar createMiddleRing()): off until the visitor turns it on
 * in the view settings, and kept.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/middlering.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const {createMiddleRing} = await import('../../runtime/builtin/amd/src/stagebar.js');
const shell = readFileSync(new URL('../../runtime/builtin/templates/shell.mustache', import.meta.url), 'utf8');

const part = (...names) => {
    const classes = new Set(names);
    return {classList: {contains: (name) => classes.has(name), toggle: (name, on) => (on ? classes.add(name) : classes.delete(name))}};
};

/**
 * The page's ring and its switch.
 *
 * @param {Object|undefined} look The visitor's stored choices.
 * @returns {Object} {shown(), press(on), box, saved, end()}
 */
const page = (look) => {
    const ring = part('d-none');
    const box = {checked: false};
    const listeners = new Set();
    const saved = [];
    const bar = {querySelector: (what) => (what === '[data-action="vrroom-middlering"]' ? box : null),
        addEventListener: (type, fn) => listeners.add(fn), removeEventListener: (type, fn) => listeners.delete(fn)};
    const one = createMiddleRing({querySelector: (what) => (what === '.vrroom-crosshair' ? ring : null)}, bar, look,
        (name, on) => saved.push([name, on]));
    const send = (target) => listeners.forEach((fn) => fn({target: target}));
    return {box, saved, listeners, send, shown: () => !ring.classList.contains('d-none'), end: () => one.dispose(),
        press: (on) => {
            box.checked = on;
            send(box);
        }};
};

test('off for everybody until they turn it on, which is kept', () => {
    [undefined, {}, {middlering: false}].forEach((look) => {
        const it = page(look);
        assert.equal(it.shown(), false);
        assert.equal(it.box.checked, false);
    });
    const it = page({});
    it.press(true);
    assert.equal(it.shown(), true);
    it.press(false);
    assert.equal(it.shown(), false);
    assert.deepEqual(it.saved, [['mod_vrroom_middlering', true], ['mod_vrroom_middlering', false]]);
});

test('whoever turned it on has it again in the next room; the other switches leave it alone', () => {
    const it = page({middlering: true});
    assert.deepEqual([it.shown(), it.box.checked], [true, true]);
    it.send({checked: false});
    assert.equal(it.shown(), true);
    assert.deepEqual(it.saved, []);
    it.end();
    assert.equal(it.listeners.size, 0);
});

test('the page opens without it, and the switch is among the view settings', () => {
    assert.match(shell, /<span class="vrroom-crosshair d-none" aria-hidden="true">/);
    const settings = shell.slice(shell.indexOf('data-region="vrroom-settings"'), shell.indexOf('data-action="vrroom-settings-close"'));
    assert.match(settings, /type="checkbox" id="vrroom-middlering-\{\{cmid\}\}" data-action="vrroom-middlering"/);
    assert.match(settings, /for="vrroom-middlering-\{\{cmid\}\}">\{\{#str\}\}middlering, vrroomruntime_builtin/);
});
