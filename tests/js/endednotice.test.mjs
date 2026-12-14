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
 * An attempt that ended in place takes the room's notices with it (launch.js showEnded): the airport's missed flight
 * left the house rule's "Stop! You can't go through there." above the ended card (2026-12-14, frame 14a).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/endednotice.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
/**
 * A stand-in element: classes, text, children.
 *
 * @returns {Object}
 */
const element = () => {
    const classes = new Set();
    return {className: '', textContent: '', dataset: {}, href: '', children: [],
        classList: {add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)),
            contains: (c) => classes.has(c), toggle: noop},
        append(...c) {
            this.children.push(...c);
        },
        replaceChildren(...c) {
            this.children = c;
        },
        focus: noop, setAttribute: noop, querySelector: () => null};
};
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;

const {Controller} = await import('vrroomruntime_builtin/launch');
const {showMessage} = await import('vrroomruntime_builtin/util');

test('the attempt ends in place: the house rule\'s warning above the room goes, the ended card says why', () => {
    const message = element();
    message.classList.add('alert', 'd-none');
    const root = element();
    root.querySelector = (s) => (s === '[data-region="vrroom-message"]' ? message : null);
    showMessage(root, 'Stop! You can\'t go through there. Please come back.', 'warning');
    assert.equal(message.textContent, 'Stop! You can\'t go through there. Please come back.');

    const self = {root: root, config: {finishurl: '/mod/vrroom/view.php?id=1146'}, strings: {backtoactivity: 'Back'}};
    Controller.prototype.showEnded.call(self, 'This attempt has ended: You missed your flight');
    assert.equal(message.textContent, '', 'the notice is cleared');
    assert.equal(message.classList.contains('d-none'), true, 'and hidden');
    const card = root.children[0];
    assert.equal(card.children[0].children[0].textContent, 'This attempt has ended: You missed your flight');
});
