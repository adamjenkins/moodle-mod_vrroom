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
 * The names of modules that come with a room's data: only a character plugin's or a simulation's own module is loaded, by a
 * whole and strict name; anything else is refused and never handed to the loader.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/modulenames.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/page.mjs';

const {loadBrain} = await import('../../runtime/builtin/amd/src/freetalk.js');

const NOT_OURS = ['https://example.invalid/x.js', '//example.invalid/x', '/x', 'x.js', 'core/str', 'vrroomcharacter_ai',
    'vrroomcharacter_ai/../x', 'vrroomcharacter_ai/x.js', 'vrroomcharacter_ai/x?y', 'vrroomcharacter_ai/x\n',
    'vrroomcharacter_ai:x/y', 'vrroomcharacter_ai/x/y', 'xvrroomcharacter_ai/x', '', null, undefined, {}, ['core/str']];

test('only a character plugin\'s own module is loaded for a character', async() => {
    const asked = [];
    globalThis.window.require = Object.assign((names, done) => {
        asked.push(names[0]);
        done({createSource: 1});
    }, {undef: () => null});
    for (const name of NOT_OURS) {
        // eslint-disable-next-line no-await-in-loop
        const got = await loadBrain(name).then(() => 'loaded', () => 'refused');
        assert.equal(got, 'refused', String(name));
    }
    assert.deepEqual(asked, [], 'the loader was never asked');
    assert.deepEqual(await loadBrain('vrroomcharacter_ai/source-lazy'), {createSource: 1});
    assert.deepEqual(asked, ['vrroomcharacter_ai/source-lazy']);
});

test('only a simulation\'s own module is loaded for an exhibit', async() => {
    const names = await import('../../runtime/builtin/amd/src/modulenames.js').catch(() => ({}));
    assert.equal(typeof names.simModule, 'function');
    assert.equal(names.simModule('numbers'), 'vrroomsim_numbers/sim');
    ['', 'x/../y', 'https://example.invalid/x', 'a:b', 'a?b', '../x', 'A', 'x\n', null, undefined, {}, ['numbers']].forEach((name) =>
        assert.equal(names.simModule(name), '', String(name)));
});
