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
import * as readoutsof from '../../runtime/builtin/amd/src/exhibitreadouts.js';
import {createGauges, shown} from '../../runtime/builtin/amd/src/exhibitreadouts.js';

test('three figures at most, no trailing zeros: an eighth is 0.125, not 0.13', () => {
    [[1 / 8, '0.125'], [5 / 8, '0.625'], [0.075, '0.075'], [-0.375, '-0.375'], [0.5, '0.5'], [0, '0'], [0.1 + 0.2, '0.3'], [1.25, '1.25'],
        [4.8, '4.8'], [61.34, '61.3'], [240.4, '240'], [null, '-'], ['1 Jan', '1 Jan']]
        .forEach(([v, text]) => assert.equal(shown(v), text));
});

test('The panel writes a simulation\'s text as it is (a sum that cannot be counted is "?"), and a number beside it', () => {
    const readouts = [{id: 'sum', title: 'Result', unit: '', source: 'sim', output: 'sum'},
        {id: 'missing', title: 'Missing', unit: '', source: 'sim', output: 'missing'}];
    const x = {ex: {readouts: readouts, size: [2.2, 2.1, 1.1]}, simout: {sum: '?', missing: 0.25}};
    const gauges = createGauges({}, x, {group: {add: () => null}, viewDistance: 1.7});
    assert.deepEqual(gauges.values(0).map((v) => v.text), ['?', '0.25']);
    x.simout = {sum: 0.75, missing: 0};
    assert.deepEqual(gauges.values(0).map((v) => v.text), ['0.75', '0']);
});

test('A readout whose values have names is shown by them (yes or no, not 1 or 0), in the panel and by the list', () => {
    const fits = {id: 'fits', title: 'Every edge meets a cut', unit: '', source: 'sim', output: 'fits', names: ['no', 'yes'], show: ['card']};
    const x = {ex: {readouts: [fits], size: [1, 1, 1]}, simout: {fits: 1}};
    const gauges = createGauges({}, x, {group: {add: () => null}, viewDistance: 1.7});
    assert.equal(gauges.values(0)[0].text, 'yes');
    x.simout = {fits: 0};
    assert.equal(gauges.values(0)[0].text, 'no');
    assert.equal(gauges.values(0)[0].value, 0, 'the value itself is a number still');
    assert.equal(readoutsof.readoutText(fits, null), shown(null));
    assert.equal(readoutsof.readoutText(fits, '?'), '?');
    assert.equal(readoutsof.readoutText({unit: ''}, 1), '1');
});
