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
 * Tests of the avatar builder, part 1 of support/avatarmodel-suite.mjs (the suite runs in parts so that each test
 * file ends well inside the 60 s a file is given; see the suite's header), and that every part has its file.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const {partCount} = await import('./support/avatarmodel-suite.mjs?part=1');

test('every part of the avatar suite has its test file', () => {
    const here = fileURLToPath(new URL('.', import.meta.url));
    const files = readdirSync(here).filter((f) => /^avatarmodel(-\d+)?\.test\.mjs$/.test(f)).sort();
    const want = ['avatarmodel.test.mjs'];
    for (let n = 2; n <= partCount(); n++) {
        want.push(`avatarmodel-${n}.test.mjs`);
    }
    assert.deepEqual(files, want.sort());
});
