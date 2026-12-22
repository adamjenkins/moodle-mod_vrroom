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
 * A skin of the person's own colour (local_vravatar's "Custom colour", the owner 2026-12-22: "if I want to have purple
 * skin, I should be able to have purple skin"): the appearance keeps "#rrggbb", and the skin is drawn in it.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatarcustomskin.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cleanAppearance as clean, skinHex, SKIN_TONES, SCHEMA} from '../../runtime/builtin/amd/src/live/avatarmodel-lazy.js';

/**
 * The clean appearance of a document with these keys.
 *
 * @param {Object} keys Keys of the document.
 * @returns {Object|null}
 */
const cleanAppearance = (keys) => clean(Object.assign({schema: SCHEMA}, keys));

test('a custom skin colour is kept, in lower case', () => {
    assert.equal(cleanAppearance({skin: '#7B4BB5'}).skin, '#7b4bb5');
});

test('a skin that is neither a tone, "match" nor "#rrggbb" is the default', () => {
    ['#7b4bb', '7b4bb5', 'purple', '#7b4bb5;x', ''].forEach((skin) => {
        assert.equal(cleanAppearance({skin}).skin, 'match', skin);
    });
});

test('the skin tones and "match" stay as they were', () => {
    assert.equal(cleanAppearance({skin: 'tan'}).skin, 'tan');
    assert.equal(cleanAppearance({skin: 'match'}).skin, 'match');
});

test('the colour of a skin: a tone, a custom colour, or none for the body colour', () => {
    assert.equal(skinHex('tan'), SKIN_TONES.tan);
    assert.equal(skinHex('#7b4bb5'), '#7b4bb5');
    assert.equal(skinHex('match'), '');
    assert.equal(skinHex(undefined), '');
});
