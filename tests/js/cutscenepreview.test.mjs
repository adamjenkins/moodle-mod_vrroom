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
 * The cut-scene editor's Preview opens the activity page in a new tab (?cutscenepreview=1, the draft in that tab's
 * sessionStorage) and the room there plays the draft. Bug, 2026-12-14 (course 174, the fire station's helmet scene):
 * nothing read the parameter, so the tab showed the activity page and the draft played only after the teacher found
 * and pressed "Preview the 3D room". launch.js's Controller now opens the room in preview at once, only for a user who
 * may preview and only when a draft is waiting.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/cutscenepreview.test.mjs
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
document.createElement = document.createElement || (() => ({getContext: () => null}));

const {Controller} = await import('vrroomruntime_builtin/launch');

const KEY = 'mod_vrroom_cutscene_preview_';
const root = () => ({addEventListener: noop, querySelector: () => null, closest: () => null});
const store = (items) => ({getItem: (k) => (k in items ? items[k] : null), setItem: noop, removeItem: noop});

/**
 * The launches a Controller starts as it is made, on a page at this address with this sessionStorage.
 *
 * @param {Object} boot
 * @param {string} search
 * @param {Object} items sessionStorage's items
 * @returns {Array[]} [mode, preview] per launch
 */
const launchesOn = (boot, search, items) => {
    const calls = [];
    const launch = Controller.prototype.launch;
    Controller.prototype.launch = function(mode, preview) {
        calls.push([mode, preview]);
    };
    window.location = {search: search, href: 'http://example.test/mod/vrroom/view.php' + search};
    window.sessionStorage = store(items);
    try {
        new Controller(root(), boot, {});
    } finally {
        Controller.prototype.launch = launch;
    }
    return calls;
};

test('the editor\'s Preview tab opens the room in preview at once, where the draft plays', () => {
    const draft = {[KEY + '1307']: '{"id":"helmet","script":{}}'};
    assert.deepEqual(launchesOn({cmid: 1307, canpreview: true}, '?id=1307&cutscenepreview=1', draft), [['3d', true]]);
});

test('no draft, no preview right or no parameter: the activity page as always', () => {
    const draft = {[KEY + '1307']: '{"id":"helmet","script":{}}'};
    assert.deepEqual(launchesOn({cmid: 1307, canpreview: true}, '?id=1307&cutscenepreview=1', {}), [], 'no draft waiting');
    assert.deepEqual(launchesOn({cmid: 1307, canpreview: false}, '?id=1307&cutscenepreview=1', draft), [], 'a student');
    assert.deepEqual(launchesOn({cmid: 1307, canpreview: true}, '?id=1307', draft), [], 'an ordinary visit');
    assert.deepEqual(launchesOn({cmid: 1307, canpreview: true}, '?id=1307&cutscenepreview=1',
        {[KEY + '99']: '{}'}), [], 'another activity\'s draft');
});
