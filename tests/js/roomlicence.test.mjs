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
 * Every room that comes with VR room names its maker and the licence CC BY-SA 4.0.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const {rooms} = JSON.parse(readFileSync(new URL('../../environments/builtin/environments.json', import.meta.url)));

test('the built-in rooms are under CC BY-SA 4.0', () => {
    assert.ok(Object.keys(rooms).length > 0);
    for (const [id, room] of Object.entries(rooms)) {
        assert.equal(room.licence, 'CC-BY-SA-4.0', id);
        assert.match(room.credit, /Adam Jenkins/, id);
    }
});
