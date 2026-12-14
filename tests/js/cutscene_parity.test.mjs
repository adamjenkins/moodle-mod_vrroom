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
 * The browser's cut scene check gives the server's words: for each script of tests/fixtures/cutscene/check-cases.json,
 * english(validateScript(script)) is exactly the fixture's messages, in order. The fixture is shared:
 * tests/local/scene/cutscene_parity_test.php asserts the same messages from cutscene_script::errors(), so a teacher sees
 * one wording per check and a translator one string.
 *
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/cutscene_parity.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateScript} from '../../runtime/builtin/amd/src/cutscene.js';
import {english} from './support/lang-en.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(fs.readFileSync(path.join(here, '..', 'fixtures', 'cutscene', 'check-cases.json'), 'utf8'));

test('the shared fixture is not vacuous: a valid script and at least twenty refused ones', () => {
    assert.ok(fixture.cases.length >= 21);
    assert.deepEqual(fixture.cases[0].errors, []);
    assert.equal(fixture.cases.filter((c) => c.errors.length > 0).length, fixture.cases.length - 1);
});

for (const c of fixture.cases) {
    test(`same messages as the server: ${c.name}`, () => {
        assert.deepEqual(english(validateScript(c.script)), c.errors);
    });
}
