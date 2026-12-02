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
 * The room's top corners (runtime/builtin hudlayout.js): the task pill stays where it is when the button bar is clear of
 * it, and goes below the bar when they would meet (a long task title, or a bar wrapped on a phone).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {across, pillTop} from '../../runtime/builtin/amd/src/hudlayout.js';

const rect = (left, top, width, height) => ({left: left, top: top, width: width, height: height, right: left + width,
    bottom: top + height});

test('a pill clear of the bar stays; one that meets it goes below the bar', () => {
    const stageTop = 100;
    // The screenshot's case: a 900 px room, the bar from 246 to 886, a pill 12 to 340.
    const bar = rect(246, 112, 640, 48);
    assert.equal(across(rect(12, 112, 334, 40), bar), true);
    assert.equal(pillTop({pillTop: 12, pill: rect(12, 112, 334, 40), bar: bar, stageTop: stageTop}), 60 + 6);
    // A short pill, clear of the bar: where the stylesheet puts it.
    assert.equal(pillTop({pillTop: 12, pill: rect(12, 112, 200, 40), bar: bar, stageTop: stageTop}), 12);
    // A phone: the bar wrapped to two rows across the whole width.
    const phone = rect(12, 112, 366, 96);
    assert.equal(pillTop({pillTop: 12, pill: rect(12, 112, 150, 40), bar: phone, stageTop: stageTop}), 108 + 6);
    // Nothing shown yet (zero width): left alone.
    assert.equal(across(rect(0, 0, 0, 0), bar), false);
});
