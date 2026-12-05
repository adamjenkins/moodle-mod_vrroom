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
 * The in-world bar's layout (xrbar.js barLayout): rows of at most four buttons, centred, under an optional title.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrbar.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {barLayout} from '../../runtime/builtin/amd/src/xrbar.js';

test('six buttons under a title: a row of four, then a centred row of two, none overlapping', () => {
    const layout = barLayout(6, true);
    assert.equal(layout.buttons.length, 6);
    const rows = [...new Set(layout.buttons.map(([, y]) => y.toFixed(4)))];
    assert.equal(rows.length, 2);
    assert.ok(layout.title[1] > Math.max(...layout.buttons.map(([, y]) => y)), 'the title is above the buttons');
    const second = layout.buttons.slice(4).map(([x]) => x);
    assert.ok(Math.abs(second[0] + second[1]) < 1e-9, 'the short row is centred');
    layout.buttons.forEach(([x, y], i) => layout.buttons.slice(i + 1).forEach(([x2, y2]) =>
        assert.ok(Math.abs(x - x2) >= 0.3 - 1e-9 || Math.abs(y - y2) >= 0.075 - 1e-9, 'no two buttons overlap')));
    layout.buttons.forEach(([x, y]) => assert.ok(Math.abs(x) <= layout.width / 2 && Math.abs(y) <= layout.height / 2));
});

test('no title: no title slot; one button sits in the middle', () => {
    const layout = barLayout(1, false);
    assert.equal(layout.title, null);
    assert.deepEqual(layout.buttons.map(([x, y]) => [Math.abs(x), Math.abs(y)]), [[0, 0]]);
});
