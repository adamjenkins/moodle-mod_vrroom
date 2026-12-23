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
 * The room editor shows titles only (the owner, 24 December 2026): what explains a part of it waits behind Moodle's help icon.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_titles.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8');

test('no part of the editor explains itself in a paragraph', () => {
    const found = [];
    const explains = /[a-z]+(_help|help|hint|intro)\b/;
    readdirSync(new URL('amd/src/', ROOT)).filter((name) => /^editor_.*\.js$/.test(name)).forEach((name) => {
        read('amd/src/' + name).split('\n').forEach((line, i) => {
            const drawn = line.match(/(?:textContent = str\.|(?:el|make)\('(?:p|div|span)', '[^']*', (?:str\.|[tw]\('))([a-z_]+)/);
            if (drawn && explains.test(drawn[1]) && drawn[1] !== 'editorrovinghint') {
                found.push(`${name}:${i + 1} ${drawn[1]}`);
            }
        });
    });
    // The photo room's line is for whoever uses it, shown when they do; two are for screen readers.
    const uses = ['editorphotohelp', 'editorkeyboardhelp'];
    readdirSync(new URL('templates/', ROOT)).filter((name) => /^editor_.*\.mustache$/.test(name)).forEach((name) => {
        const body = read('templates/' + name).split('\n}}\n').pop();
        [...body.matchAll(/<p\b[^>]*>\{\{(?:#str\}\}|labels\.)([a-z_]+)/g)]
            .filter(([, key]) => explains.test(key) && !uses.includes(key)).forEach(([, key]) => found.push(`${name} ${key}`));
    });
    assert.deepEqual(found, []);
});

test('the "?" over the preview lists every key the preview takes, and a keyboard gets there and scrolls it', () => {
    const lang = read('lang/en/vrroom.php');
    const said = (key) => lang.match(new RegExp(`string\\['${key}'\\] = '((?:[^'\\\\]|\\\\.)*)'`))[1];
    const page = read('templates/editor_page.mustache');
    const panel = page.slice(page.indexOf('data-region="vrroom-editor-viewhelp"'));
    const items = panel.slice(0, panel.indexOf('</ul>')).matchAll(/<li>\{\{#str\}\}([a-z]+)/g);
    const list = [...items].map(([, key]) => said(key)).join(' ');
    // What editor_view-lazy.js onKeyDown() and the walker (controls.js) take.
    ['1 move', '2 turn', '3 resize', 'W, E and R', 'Delete or Backspace', 'F goes', 'Esc lets', 'Ctrl+Z', 'Ctrl+Y or Ctrl+Shift+Z',
        'W and S', 'A and D', 'arrows', 'Q and E', 'Shift runs', 'Home', 'Space', 'C sinks'].forEach((key) => {
        assert.ok(list.includes(key), key + ' is not in the list');
    });
    assert.match(said('editorviewhelp'), /keys/, 'the button says that the keys are there');
    assert.match(page, /<div class="vrroom-editor-viewhelp[^>]* tabindex="0" role="region" aria-labelledby="/);
});

test('a refused save is said in the red note and heard once, not written in the status line as well', () => {
    const app = read('amd/src/editor_app-lazy.js');
    const save = app.slice(app.indexOf('    const save = () => {'),
        app.indexOf("    /** After a save, the backend's \"Done\" link"));
    assert.doesNotMatch(save, /setStatus\((?:problem|text)\)/);
    assert.equal((save.match(/announce\(/g) || []).length, 2, 'one for what is refused before sending, one for a failed save');
});
