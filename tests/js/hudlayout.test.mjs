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
import {across, chipBottom, noticesBottom, pillTop} from '../../runtime/builtin/amd/src/hudlayout.js';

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

test('bug: the keyboard chip rises above the seated Stand up bar it would meet (1280 px, seated)', () => {
    const stageBottom = 800;
    // The frame's case: a 1280 px room; the chip from 12 to 440, the seated bar (Stand up, See yourself, Raise hand)
    // centred from 390 to 890, both 12 px above the foot.
    const chip = rect(12, 752, 428, 36);
    const seated = rect(390, 746, 500, 42);
    assert.equal(chipBottom({chipBottom: 12, chip: chip, bars: [seated], stageBottom: stageBottom}), 800 - 746 + 6);
    // A wider room, the bar clear of the chip: where the stylesheet puts it.
    assert.equal(chipBottom({chipBottom: 12, chip: chip, bars: [rect(700, 746, 500, 42)], stageBottom: stageBottom}), 12);
    // A hidden bar (no size) is no obstacle; of two bars, the higher one counts.
    assert.equal(chipBottom({chipBottom: 12, chip: chip, bars: [rect(0, 0, 0, 0)], stageBottom: stageBottom}), 12);
    assert.equal(chipBottom({chipBottom: 12, chip: chip, bars: [seated, rect(20, 700, 340, 88)],
        stageBottom: stageBottom}), 800 - 700 + 6);
});

test('the notices rise above the seated bar and the keyboard chip they would meet; on a phone they stay at the top', () => {
    const stageBottom = 540;
    // The airport walk (2026-12-15, 1280×720, seated): the stage 1138 px wide, the notices centred (30rem, 480 px) at
    // 16 px from the foot; the seated bar (Stand up, See yourself) from 459 to 679, 16 px above the foot.
    const notices = rect(329, 524, 480, 0);
    const seated = rect(459, 486, 220, 38);
    assert.equal(noticesBottom({noticesBottom: 16, notices: notices, bars: [seated], stageBottom: stageBottom}), 540 - 486 + 6);
    // Standing (the bar's buttons hidden, no size): where the stylesheet puts them.
    assert.equal(noticesBottom({noticesBottom: 16, notices: notices, bars: [rect(569, 524, 0, 0)], stageBottom: stageBottom}),
        16);
    // The chip raised above the bar is met too: the higher of the two counts.
    const chip = rect(12, 440, 428, 36);
    assert.equal(noticesBottom({noticesBottom: 16, notices: notices, bars: [seated, chip], stageBottom: stageBottom}),
        540 - 440 + 6);
    // On a phone the stylesheet puts them under the buttons at the top: left there.
    assert.equal(noticesBottom({noticesBottom: 16, notices: notices, bars: [seated], stageBottom: stageBottom, atTop: true}),
        null);
});
