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
 * Tests of the walk goal (the wg key of live/codec, "goal1"): the floor point someone walks to travels, rounded to a
 * centimetre, and nothing else does.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/walkgoal.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';

const state = (extra) => Object.assign({t: 's', m: '3d', sc: 'scene1', mic: 'off'}, extra);

test('a walk goal travels in the state, rounded; bad ones are left out', () => {
    assert.deepEqual(decode('state', encode('state', state({wg: {x: 5.123, z: -10.456}}))).wg, {x: 5.12, z: -10.46});
    for (const bad of [{x: 1}, {z: 1}, {x: NaN, z: 1}, {x: 1, z: -10001}, [1, 2], 'x']) {
        const d = decode('state', encode('state', state({wg: bad})));
        assert.ok(d, JSON.stringify(bad));
        assert.equal('wg' in d, false, JSON.stringify(bad));
    }
});
