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
 * The HUD's status pills row (styles.css): a flex row whose items keep their own height. With the roles panel open
 * beside it, a meter pill stretched to the panel's height (a big empty dark oval, showcase 2026-12-15, cm 1324).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

test('the pills row does not stretch its items to the tallest one', () => {
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    const rule = css.match(/\n\.vrroom-hud-pills \{([^}]*)\}/);
    assert.ok(rule, 'the .vrroom-hud-pills rule');
    assert.match(rule[1], /align-items:\s*flex-start;/);
});
