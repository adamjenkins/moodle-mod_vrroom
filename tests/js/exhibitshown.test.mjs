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
 * Tests of how a readout's number is written (vrroomruntime_builtin/exhibitreadouts shown()).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitshown.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {shown} from '../../runtime/builtin/amd/src/exhibitreadouts.js';

test('three figures at most, no trailing zeros: an eighth is 0.125, not 0.13', () => {
    [[1 / 8, '0.125'], [5 / 8, '0.625'], [0.075, '0.075'], [-0.375, '-0.375'], [0.5, '0.5'], [0, '0'], [0.1 + 0.2, '0.3'], [1.25, '1.25'],
        [4.8, '4.8'], [61.34, '61.3'], [240.4, '240'], [null, '-'], ['1 Jan', '1 Jan']]
        .forEach(([v, text]) => assert.equal(shown(v), text));
});
