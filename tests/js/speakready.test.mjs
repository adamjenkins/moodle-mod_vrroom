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
 * What is asked before a headset goes on, for the characters with a brain (vrroomruntime_builtin/speakready).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/speakready.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSpeakReady} from '../../runtime/builtin/amd/src/speakready.js';

const brain = (module, id) => ({id, brain: {name: 'x', module, config: {id}}});
const SCENES = [{id: 'a', characters: [brain('one', 1), {id: 'script only'}, brain('two', 2)]}, {id: 'b'},
    {id: 'c', characters: [brain('one', 3)]}];

test('each brain is asked once, with all its characters, one after another; a no is the script', async() => {
    const asked = [];
    const failed = [];
    const ready = createSpeakReady({scenes: SCENES, failed: (error) => failed.push(error.message), load: async(name) => ({
        prepare: async(configs) => {
            asked.push([name, configs.map((config) => config.id)]);
            if (name === 'one') {
                throw new Error('NotAllowedError');
            }
            return true;
        }})});
    assert.equal(ready.needed(), true);
    assert.equal(ready.heard('two'), false, 'not before it was asked');
    await ready.prepare();
    await ready.prepare();
    assert.deepEqual(asked, [['one', [1, 3]], ['two', [2]]]);
    assert.deepEqual([ready.heard('one'), ready.heard('two'), ready.needed()], [false, true, false]);
    assert.deepEqual(failed, ['NotAllowedError']);
});

test('a brain that cannot ask talks from the script, and a room without brains asks nothing', async() => {
    const old = createSpeakReady({scenes: SCENES, load: async() => ({})});
    await old.prepare();
    assert.equal(old.heard('one'), false);
    assert.equal(createSpeakReady({scenes: [{id: 'b'}], load: assert.fail}).needed(), false);
});
