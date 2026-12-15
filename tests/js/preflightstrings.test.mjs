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
 * Strings the preflight of 2026-12-15 found (6a, 6g): every key the room editor's Items panel asks for exists, and the
 * roles panel has no English of its own to show before its strings arrive.
 *
 * Run from the repository root: node --test tests/js/preflightstrings.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const keys = (path) => new Set([...read(path).matchAll(/^\$string\['([^']+)'\]/gm)].map((m) => m[1]));

test('every key the Items panel asks for is in the lang file', () => {
    const source = read('amd/src/editor_items-lazy.js');
    const list = source.match(/const STRINGS = \[([\s\S]*?)\];/);
    assert.ok(list, 'STRINGS not found');
    const asked = [...list[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
    assert.ok(asked.length > 10);
    const have = keys('lang/en/vrroom.php');
    assert.deepEqual(asked.filter((key) => !have.has(key)), []);
});

test('the roles panel shows no English of its own before its strings arrive', () => {
    for (const path of ['runtime/builtin/amd/src/viewer.js', 'runtime/builtin/amd/src/listview.js']) {
        const source = read(path);
        for (const english of ["'Roles'", "'Take this role'", "'Yours'"]) {
            assert.ok(!source.includes(english), `${path} has ${english}`);
        }
    }
});
