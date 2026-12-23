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
 * What a screen reader says for a result that is a part of a whole (exhibitreadouts.js saidReadout()): "1 sixth" for 0.167.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitwords.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {saidReadout} from '../../runtime/builtin/amd/src/exhibitreadouts.js';

const WORDS = {and: '{whole} and {part}', over: '{n} over {in}', parts: {2: ['{n} half', '{n} halves'], 3: ['{n} third', '{n} thirds'],
    4: ['{n} quarter', '{n} quarters'], 6: ['{n} sixth', '{n} sixths'], 12: ['{n} twelfth', '{n} twelfths']}};

test('a result that is a part of a whole is said in words, in its simplest form', () => {
    const said = (value) => saidReadout({unit: '', words: WORDS}, value);
    assert.equal(said(1 / 6), '1 sixth');
    assert.equal(said(0.167), '1 sixth', 'rounded as the machine gives it');
    assert.equal(said(0.583), '7 twelfths');
    assert.equal(said(0.5), '1 half');
    assert.equal(said(1.75), '1 and 3 quarters');
    assert.equal(said(0), '0');
    assert.equal(said(12), '12');
    assert.equal(said(5 / 72), '5 over 72', 'a part without a name of its own');
});

test('what is no part of a whole is said as it is shown', () => {
    assert.equal(saidReadout({unit: '', words: WORDS}, '?'), '?');
    assert.equal(saidReadout({unit: '', words: WORDS}, 0.12345), '0.123');
    assert.equal(saidReadout({unit: 'm'}, 0.25), '0.25 m');
    assert.equal(saidReadout({unit: '', names: ['No', 'Yes'], words: WORDS}, 1), 'Yes');
});
