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
 * Tests of where a person's speech bubble goes (vrroomruntime_builtin/characters placeBubble()): over the head, but
 * never over the room's toolbar or the task chip, and wholly inside the room. In the 0.2.4 Marketplace screenshot the
 * bubble of Sam, the cook, covered the left end of the toolbar and hid the Walk button.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/bubble_place.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {placeBubble} from '../../runtime/builtin/amd/src/characters.js';

// The screenshot's page: 1440 x 900 at 1.5x, the room 1298 css px wide; the toolbar at the top right.
const STAGE = {width: 1298, height: 730};
const TOOLBAR = {left: 787, top: 12, right: 1286, bottom: 56};
const BUBBLE = {width: 352, height: 190};

/**
 * The box a placement gives (the bubble is drawn centred on left, its bottom at top).
 *
 * @param {Object} at {left, top}
 * @param {Object} size {width, height}
 * @returns {Object} {left, top, right, bottom}
 */
const box = (at, size) => ({left: at.left - size.width / 2, right: at.left + size.width / 2, top: at.top - size.height,
    bottom: at.top});

/**
 * Whether two boxes overlap.
 *
 * @param {Object} a {left, top, right, bottom}
 * @param {Object} b {left, top, right, bottom}
 * @returns {boolean}
 */
const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('the bubble of a person in front of you does not cover the toolbar', () => {
    // Sam's head, about where the screenshot had it: the bubble's top reached the toolbar.
    const at = placeBubble({x: 649, y: 205, behind: false}, BUBBLE, STAGE, [TOOLBAR]);
    const drawn = box(at, BUBBLE);
    assert.ok(!overlaps(drawn, TOOLBAR), `the bubble ${JSON.stringify(drawn)} covers the toolbar ${JSON.stringify(TOOLBAR)}`);
    assert.ok(drawn.top >= 0 && drawn.bottom <= STAGE.height, 'it stays inside the room');
});

test('a bubble at the edge of the view is drawn wholly inside the room', () => {
    for (const x of [0, 10, 1290, 1298]) {
        const drawn = box(placeBubble({x: x, y: 400, behind: false}, BUBBLE, STAGE, [TOOLBAR]), BUBBLE);
        assert.ok(drawn.left >= 0 && drawn.right <= STAGE.width, `at x ${x} the bubble runs from ${drawn.left} to ${drawn.right}`);
    }
});

test('with nothing in the way the bubble stays over the head', () => {
    const at = placeBubble({x: 400, y: 420, behind: false}, BUBBLE, STAGE, [TOOLBAR]);
    assert.deepEqual(at, {left: 400, top: 420});
});
