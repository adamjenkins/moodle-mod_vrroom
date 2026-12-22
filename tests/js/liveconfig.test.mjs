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
 * What the viewer reads of the live room's settings (config.live) is there: the server's launch_block() sends it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/liveconfig.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');

test('bug: a teacher who started a group\'s tour went alone (the viewer asked config.live for canmoderate, which is not there)', () => {
    const viewer = read('runtime/builtin/amd/src/viewer.js');
    const php = read('runtime/builtin/classes/local/live/access.php');
    const block = php.slice(php.indexOf('function launch_block('));
    const sent = new Set(Array.from(block.matchAll(/'([a-z]+)' ?=>|\['([a-z]+)'\] ?=/g)).map((m) => m[1] || m[2]));
    const asked = Array.from(viewer.matchAll(/\bconfig\.live\.([a-z]+)/g)).map((m) => m[1]);
    assert.deepEqual(asked.filter((key) => !sent.has(key)), []);
    // Whether they are a teacher here: the page's own setting, beside config.live.
    assert.match(read('classes/local/launch/config_builder.php'), /'canmoderate' => has_capability\('mod\/vrroom:moderate'/);
    assert.match(viewer, /people: \(\) => \[\{id: p\.live\.selfId\(\), teacher: config\.canmoderate === true,/);
});
