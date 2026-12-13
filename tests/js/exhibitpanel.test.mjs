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
 * The exhibit panel's layout (shell.mustache, arranged by exhibit.js arrangePanel): with a simulation, play and the
 * time stay above the part that scrolls, and the simulation's controls and its readouts scroll inside it, so nothing
 * runs off the bottom of a panel that cannot scroll.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitpanel.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arrangePanel} from '../../runtime/builtin/amd/src/exhibit.js';

/**
 * A minimal element tree with the DOM calls arrangePanel uses (before, prepend, after, nextElementSibling, contains).
 */
class Node {
    constructor(region) {
        this.region = region;
        this.children = [];
        this.parent = null;
    }
    remove() {
        if (this.parent) {
            this.parent.children.splice(this.parent.children.indexOf(this), 1);
            this.parent = null;
        }
    }
    insertAt(node, index) {
        node.remove();
        node.parent = this;
        this.children.splice(index, 0, node);
    }
    before(node) {
        this.parent.insertAt(node, this.parent.children.indexOf(this));
    }
    after(node) {
        this.parent.insertAt(node, this.parent.children.indexOf(this) + 1);
    }
    prepend(node) {
        this.insertAt(node, 0);
    }
    append(node) {
        this.insertAt(node, this.children.length);
    }
    get nextElementSibling() {
        return this.parent ? this.parent.children[this.parent.children.indexOf(this) + 1] || null : null;
    }
    get previousElementSibling() {
        return this.parent ? this.parent.children[this.parent.children.indexOf(this) - 1] || null : null;
    }
    get firstElementChild() {
        return this.children[0] || null;
    }
    contains(node) {
        for (let n = node; n; n = n.parent) {
            if (n === this) {
                return true;
            }
        }
        return false;
    }
}

/**
 * The panel as the template builds it: each data-region="vrroom-exhibit-…" at its place in shell.mustache, the body's
 * own regions inside the body (read from the template, so the test follows it).
 *
 * @returns {{panel: Node, q: Function}}
 */
const panelFromTemplate = () => {
    const html = readFileSync(new URL('../../runtime/builtin/templates/shell.mustache', import.meta.url), 'utf8');
    const start = html.indexOf('data-region="vrroom-exhibit"');
    const part = html.slice(start, html.indexOf('data-region="vrroom-exhibit-follow"', start));
    const panel = new Node('panel');
    const regions = {};
    let into = panel;
    for (const m of part.matchAll(/data-region="vrroom-exhibit-([a-z]+)"/g)) {
        const node = new Node(m[1]);
        regions[m[1]] = node;
        // Only the top-level pieces of the panel and of its body matter here.
        if (['title', 'following', 'card', 'insidebox', 'readouts', 'body'].includes(m[1])) {
            panel.append(node);
        } else if (['time', 'sim', 'layers', 'cut', 'xray', 'explodebox', 'partsbox'].includes(m[1])) {
            into.append(node);
        }
        if (m[1] === 'body') {
            into = node;
        }
    }
    return {panel, q: (name) => regions[name] || null};
};

test('With a simulation, play stays above what scrolls; its controls and readouts scroll in the body', () => {
    const {q} = panelFromTemplate();
    arrangePanel(q);
    arrangePanel(q); // Showing a second exhibit arranges it again: the same.
    const body = q('body');
    assert.ok(body.contains(q('sim')), 'the simulation controls scroll with the body');
    assert.ok(body.contains(q('readouts')), 'the readouts scroll with the body (else they run off the panel)');
    assert.ok(!body.contains(q('time')), 'play and the time stay in view, outside what scrolls');
    assert.equal(q('time').nextElementSibling, body, 'play and the time just above the body');
    assert.equal(body.firstElementChild, q('sim'), 'the simulation controls first in the body');
    assert.equal(q('sim').nextElementSibling, q('readouts'), 'then its readouts');
});
