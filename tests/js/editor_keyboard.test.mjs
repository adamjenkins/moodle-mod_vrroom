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
 * Tests of the room editor's keyboard ways (mod_vrroom/editor_keyboard-lazy): a list is one tab stop, Enter goes into an item.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_keyboard.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

globalThis.MutationObserver = class {
    observe() {
        return null;
    }
};
const {init} = await import('../../amd/src/editor_keyboard-lazy.js');

/** An element with what the module asks for besides: its tag's name, its tab stop and the controls in it. */
class Part extends El {
    constructor(tag, ...kids) {
        super(tag);
        this.tagName = tag.toUpperCase();
        this.offsetParent = {};
        this.append(...kids);
    }
    get children() {
        return this.kids;
    }
    getAttribute(name) {
        return this.attributes[name] ?? null;
    }
    set tabIndex(value) {
        this.setAttribute('tabindex', value);
    }
    get tabIndex() {
        return Number(this.attributes.tabindex ?? (['input', 'select', 'button'].includes(this.tag) ? 0 : -1));
    }
    querySelector() {
        return null;
    }
    querySelectorAll(what) {
        if (what.includes('tabpanel')) {
            return [];
        }
        const all = this.kids.flatMap((kid) => [kid, ...kid.querySelectorAll('*')]);
        return what === '[data-roving]' ? all.filter((one) => one.dataset.roving) : all;
    }
}

const listOf = () => {
    const list = new Part('ul', ...[0, 1].map(() => new Part('li', new Part('select'), new Part('input'), new Part('button'))));
    list.dataset.roving = 'rules';
    return list;
};
const stops = (item) => item.kids.map((one) => one.tabIndex);
const words = {editorskipto: '', editorskiplinks: '', editorrovinghint: '', editorrovingposition: ''};

test('bug: a rule drawn anew after a change by key is still gone into: Tab goes on to its next field', () => {
    const root = new Part('div', listOf());
    const {apply} = init(root, words);
    let [list] = root.kids;
    assert.deepEqual([stops(list.kids[0]), stops(list.kids[1])], [[-1, -1, -1], [-1, -1, -1]], 'the list is one stop');
    list.on.keydown({target: list.kids[1], key: 'Enter', preventDefault: () => null});
    assert.deepEqual(stops(list.kids[1]), [0, 0, 0]);
    // The change: the list is another one, and the focus is put back on the same field before the list listens.
    list.remove();
    list = listOf();
    root.append(list);
    list.kids[1].kids[1].focus();
    apply();
    assert.deepEqual([stops(list.kids[0]), stops(list.kids[1])], [[-1, -1, -1], [0, 0, 0]]);
    // Left for another item, it is one stop again.
    list.on.focusout({target: list.kids[1].kids[1], relatedTarget: list.kids[0]});
    assert.deepEqual(stops(list.kids[1]), [-1, -1, -1]);
    // The focus on the item itself, or elsewhere: not gone into.
    list.kids[0].focus();
    apply();
    assert.deepEqual(stops(list.kids[0]), [-1, -1, -1]);
});
