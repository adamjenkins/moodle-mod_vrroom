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
 * Every script of the plugin can be read as a module: a name declared twice, or a bracket too few, would leave a page without its
 * room, and no test that loads single modules sees it in one that only a browser can run (viewer.js).
 *
 * Run from the repository root: node --test tests/js/sources_parse.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const READER = `
import {readdirSync, readFileSync} from 'node:fs';
import {SourceTextModule} from 'node:vm';
const files = ['amd/src', 'runtime/builtin/amd/src'].flatMap((dir) => readdirSync(dir).filter((name) => name.endsWith('.js'))
    .map((name) => dir + '/' + name));
const wrong = [];
files.forEach((file) => {
    try {
        new SourceTextModule(readFileSync(file, 'utf8'), {identifier: file});
    } catch (error) {
        wrong.push(file + ': ' + error.message);
    }
});
console.log(JSON.stringify({files: files, wrong: wrong}));
`;

test('every script can be read', () => {
    const done = spawnSync(process.execPath, ['--experimental-vm-modules', '--no-warnings', '--input-type=module', '--eval', READER],
        {cwd: fileURLToPath(new URL('../../', import.meta.url)), encoding: 'utf8'});
    assert.equal(done.status, 0, done.stderr);
    const {files, wrong} = JSON.parse(done.stdout);
    assert.ok(files.includes('runtime/builtin/amd/src/viewer.js') && files.length > 100, `${files.length} files`);
    assert.deepEqual(wrong, []);
});
