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
 * Everything required done (runtime/builtin launch.js): the progress panel opens by itself, but never beside an exhibit's panel
 * that is open, which would lie over it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitdone.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Controller} from '../../runtime/builtin/amd/src/launch.js';

globalThis.window = globalThis.window || {setTimeout, clearTimeout, requestAnimationFrame: (f) => setTimeout(f, 0),
    addEventListener() {}, matchMedia: () => ({matches: false})};
globalThis.document = globalThis.document || {body: {}, activeElement: null, querySelector: () => null, querySelectorAll: () => []};

/**
 * The controller at the moment the last required task is done.
 *
 * @param {Function} then What happens right after, in the same turn (the exhibit's panel opens).
 * @returns {Promise<boolean>} Whether the progress panel opened by itself.
 */
const done = async(then) => {
    const element = (hidden) => ({hidden, textContent: '', className: '', dataset: {}, append() {}, replaceChildren() {},
        setAttribute() {}, removeAttribute() {}, querySelector: () => null, querySelectorAll: () => [],
        classList: {contains() {
            return this.owner.hidden;
        }, add() {}, remove() {}, toggle() {}}});
    const make = (hidden) => {
        const one = element(hidden);
        one.classList.owner = one;
        return one;
    };
    const parts = {'vrroom-exhibit': make(true)};
    const other = make(false);
    const controller = Object.create(Controller.prototype);
    let opened = false;
    Object.assign(controller, {mode: '3d', config: {template: ''}, progress: {}, progressopen: false, announcedrequired: false,
        strings: {allrequireddone: 'All done'},
        root: Object.assign(make(false), {querySelector: (selector) => parts[(selector.match(/data-region="([^"]+)"/) || [])[1]] || other}),
        setProgressOpen: (show) => {
            opened = show;
        }});
    controller.onSessionMessage({type: 'change', state: {allrequiredcompleted: true}, previous: {allrequiredcompleted: false}});
    then(parts['vrroom-exhibit']);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(controller.progressopen, opened);
    return opened;
};

test('with everything required done the progress panel opens, with Finish in it', async() => {
    assert.equal(await done(() => undefined), true);
});

test('bug: it stays closed when an exhibit was opened for the last task: its panel would lie over it', async() => {
    // exhibit.js tells of the exhibit first and shows its panel after, in the same turn.
    assert.equal(await done((panel) => {
        panel.hidden = false;
    }), false);
});
