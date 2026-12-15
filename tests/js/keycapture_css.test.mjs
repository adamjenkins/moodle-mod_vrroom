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
 * The keyboard chip on a narrow room ("Keyboard in the room · Esc to leave" and its Leave keyboard control button):
 * its words are never cut. On a 390 px phone (2026-12-15, dev-docs phonepass-2026-12-15/follow-1-walking.png) the
 * narrow rule kept the hint on one line with an ellipsis, so it read "Keybo… | Leave keyboard control".
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');

/**
 * The bodies of the top-level blocks whose prelude matches, braces balanced.
 *
 * @param {RegExp} prelude
 * @returns {string[]}
 */
const blocks = (prelude) => {
    const found = [];
    const re = new RegExp(prelude.source + '\\s*\\{', 'g');
    let m;
    while ((m = re.exec(css)) !== null) {
        let depth = 1;
        let i = m.index + m[0].length;
        const start = i;
        while (depth && i < css.length) {
            depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
            i++;
        }
        found.push(css.slice(start, i - 1));
    }
    return found;
};
const rule = (body, selector) => {
    const m = body.match(new RegExp('(^|[}\\s])' + selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*\\{([^}]*)\\}'));
    return m ? m[2] : null;
};
const narrow = () => blocks(/@media \(max-width: 575\.98px\)/).join('\n');

test('bug: on a narrow room no word of the keyboard chip is cut: the hint gives way to its button', () => {
    const text = rule(narrow(), '.vrroom-stage .vrroom-keycapture > span');
    assert.ok(text, 'a narrow rule for the hint text');
    assert.doesNotMatch(text, /text-overflow:\s*ellipsis/);
    assert.match(text, /display:\s*none;/);
    // The button stays whole on one line.
    const button = rule(narrow(), '.vrroom-stage .vrroom-keycapture > .btn');
    assert.ok(button, 'a narrow rule for the button');
    assert.match(button, /white-space:\s*nowrap;/);
    assert.doesNotMatch(button, /text-overflow|display:\s*none/);
});
