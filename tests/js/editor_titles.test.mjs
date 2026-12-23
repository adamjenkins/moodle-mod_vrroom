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
    // The preview's keys and the photo room's are lines for whoever uses them, shown when they are; two are for screen readers.
    const uses = ['editorkeyhint', 'editorphotohelp', 'editorkeyboardhelp'];
    readdirSync(new URL('templates/', ROOT)).filter((name) => /^editor_.*\.mustache$/.test(name)).forEach((name) => {
        const body = read('templates/' + name).split('\n}}\n').pop();
        [...body.matchAll(/<p\b[^>]*>\{\{(?:#str\}\}|labels\.)([a-z_]+)/g)]
            .filter(([, key]) => explains.test(key) && !uses.includes(key)).forEach(([, key]) => found.push(`${name} ${key}`));
    });
    assert.deepEqual(found, []);
});
