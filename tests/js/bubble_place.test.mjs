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
import * as characters from '../../runtime/builtin/amd/src/characters.js';

const {placeBubble, clearOf, bubbleCovers, bubbleHeight, roomAbove} = characters;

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

// F13 (Marketplace round, 2026-12-11): pushed below the role card, the bubble covered the speaker's whole head.
// Boxes from the browser test (f12/overlap.py) on the kitchen: desktop and a 390 px phone.
const CARD = {left: 528, top: 110, right: 912, bottom: 204};
const BIG = {width: 352, height: 240};

test('pushed below the role card, the bubble goes beside the head, not over it', () => {
    const stage = {width: 1440, height: 770};
    const head = {left: 682, top: 348, right: 758, bottom: 423};
    const at = placeBubble({x: 720, y: 300}, BIG, stage, [CARD], head);
    const b = box(at, BIG);
    assert.ok(!overlaps(b, head), JSON.stringify(b));
    assert.ok(!overlaps(b, CARD), JSON.stringify(b));
    assert.ok(b.left >= 0 && b.right <= stage.width && b.top >= 0 && b.bottom <= stage.height, JSON.stringify(b));
});

test('on a phone, with no room beside the head, the bubble goes below it', () => {
    const stage = {width: 390, height: 844};
    const card = {left: 12, top: 170, right: 378, bottom: 264};
    const head = {left: 177, top: 313, right: 213, bottom: 350};
    const at = placeBubble({x: 195, y: 290}, BIG, stage, [card], head);
    const b = box(at, BIG);
    assert.ok(!overlaps(b, head), JSON.stringify(b));
    assert.ok(!overlaps(b, card), JSON.stringify(b));
});

test('a bubble already clear of the head stays where it was', () => {
    const head = {left: 600, top: 400, right: 660, bottom: 460};
    assert.deepEqual(placeBubble({x: 630, y: 380}, BUBBLE, STAGE, [], head), placeBubble({x: 630, y: 380}, BUBBLE, STAGE, []));
});

// The teacher's Preview controls, docked at the right of a fullscreen room (cm 1651, 2026-12-22, a page of 1000 x 620): too
// tall to go below, so the bubble has only the room beside them.
const PREVIEW = {left: 576, top: 8, right: 992, bottom: 546};
const PAGE = {width: 1000, height: 620};
const BAR = {left: 296, top: 12, right: 988, bottom: 62};
const CHIP = {left: 12, top: 68, right: 487, bottom: 107};
const SAID = {width: 352, height: 167};

test('the bubble keeps clear of the docked Preview controls, wherever the speaker is', () => {
    for (const x of [100, 497, 620, 800, 990]) {
        for (const y of [90, 240, 400]) {
            const head = {left: x - 35, top: y + 20, right: x + 35, bottom: y + 90};
            const drawn = box(placeBubble({x: x, y: y, behind: false}, SAID, PAGE, [BAR, CHIP, PREVIEW], head), SAID);
            assert.ok(!overlaps(drawn, PREVIEW), `speaker at ${x}, ${y}: ${JSON.stringify(drawn)}`);
            assert.ok(drawn.left >= 0 && drawn.top >= 0 && drawn.bottom <= PAGE.height, `inside: ${JSON.stringify(drawn)}`);
            assert.ok(!overlaps(drawn, BAR), `clear of the toolbar too: ${JSON.stringify(drawn)}`);
        }
    }
});

test('a page too narrow for both keeps the bubble in the room, as without the controls', () => {
    const page = {width: 390, height: 780};
    const panel = {left: 206, top: 8, right: 382, bottom: 700};
    const drawn = box(placeBubble({x: 195, y: 300, behind: false}, SAID, page, [panel]), SAID);
    assert.ok(drawn.left >= 0 && drawn.right <= page.width, JSON.stringify(drawn));
});

test('what the bubble keeps clear of is looked for in the whole room, the docked controls beside its stage too', () => {
    const asked = [];
    const element = (name, found) => ({name: name, querySelectorAll: (what) => {
        asked.push([name, what]);
        return found;
    }, closest: () => null});
    const at = (left, top, right, bottom) => ({getBoundingClientRect: () => ({left: left, top: top, right: right, bottom: bottom})});
    const viewport = element('viewport', [at(676, 58, 1092, 596), at(0, 0, 0, 0)]);
    const stage = Object.assign(element('stage', []), {closest: (what) => (what === '.vrroom-viewport' ? viewport : null)});
    // In the coordinates of the box the bubble is in; one that is not shown is left out.
    assert.deepEqual(clearOf(stage, {left: 100, top: 50}), [PREVIEW]);
    assert.equal(asked[0][0], 'viewport');
    assert.ok(asked[0][1].includes('.vrroom-preview-docked'), asked[0][1]);
    assert.deepEqual(clearOf(null, {left: 0, top: 0}), []);
});

// The airport's check-in desk in a 1000 px wide window (VR Assign's picture, 2026-12-22): the room is 858 px wide, and a
// bubble with three replies fits neither beside the role card nor, by 12 px, below it.
const DESK = {toolbar: {left: 296, top: 11, right: 846, bottom: 62}, tasks: {left: 12, top: 12, right: 217, bottom: 52},
    badge: {left: 326, top: 68, right: 532, bottom: 105}, card: {left: 237, top: 111, right: 621, bottom: 204},
    head: {left: 447, top: 215, right: 491, bottom: 260}, bubble: {width: 352, height: 214}};

test('a bubble that cannot clear the role card says so, and has room once the card is folded', () => {
    const {toolbar, tasks, badge, card, head, bubble} = DESK;
    const place = (height, avoid) => placeBubble({x: 469, y: 195, behind: false}, bubble, {width: 858, height}, avoid, head);
    const open = place(422, [toolbar, tasks, badge, card]);
    assert.equal(bubbleCovers(open, bubble, card), true, 'no room for both');
    const folded = place(422, [toolbar, tasks, badge]);
    [toolbar, tasks, badge, head].forEach((r) => assert.equal(bubbleCovers(folded, bubble, r), false, JSON.stringify(r)));
    // 12 px more, and the card stays.
    assert.equal(bubbleCovers(place(434, [toolbar, tasks, badge, card]), bubble, card), false, 'room for both');
    // A folded card measures empty: nothing to cover.
    assert.equal(bubbleCovers(open, bubble, {left: 0, top: 0, right: 0, bottom: 0}), false);
});

test('on a phone a long bubble is held to the room under the role badge, so the badge can be pressed', () => {
    const stage = {width: 360, height: 480};
    const badge = {left: 65, top: 124, right: 295, bottom: 168};
    const most = bubbleHeight(stage, 344, badge);
    assert.equal(most, 296);
    const size = {width: 344, height: Math.min(360, most)};
    const at = placeBubble({x: 180, y: 150, behind: false}, size, stage, [badge], null);
    assert.equal(bubbleCovers(at, size, badge), false);
    // The bubble as it was, 360 px high, lay over it.
    const tall = {width: 344, height: 360};
    assert.equal(bubbleCovers(placeBubble({x: 180, y: 150, behind: false}, tall, stage, [badge], null), tall, badge), true);
    assert.equal(bubbleHeight(stage, 344, null), null, 'no badge');
    assert.equal(bubbleHeight({width: 1458, height: 675}, 352, {left: 614, right: 844, bottom: 105}), null, 'room beside it');
});

test('the task chip is the button with the next task, not only the list it opens', () => {
    // The doorman on Market Street (cm 1651, 2026-12-22): "Next: Go into th..." with the rest under the bubble.
    const asked = [];
    clearOf({querySelectorAll: (what) => {
        asked.push(what);
        return [];
    }}, {left: 0, top: 0});
    assert.ok(asked[0].includes('[data-action="vrroom-toggle-progress"]'), asked[0]);
    const page = {width: 900, height: 560};
    const chip = {left: 12, top: 68, right: 488, bottom: 107};
    const bar = {left: 195, top: 12, right: 888, bottom: 62};
    const size = {width: 352, height: 116};
    const drawn = box(placeBubble({x: 338, y: 120, behind: false}, size, page, [chip, bar]), size);
    [chip, bar].forEach((r) => assert.ok(!overlaps(drawn, r), `${JSON.stringify(drawn)} over ${JSON.stringify(r)}`));
});

test('the bubble keeps off the bar of a tour at the foot of the room', () => {
    // The teacher's picture of cm 1149, 2026-12-23: a page of 900 x 560, the bar with "End the tour" from 496 down.
    const stage = {width: 900, height: 560};
    const size = {width: 351, height: 267};
    const bar = {left: 282, top: 496, right: 620, bottom: 548};
    const anchor = {x: 716, y: 552, behind: false};
    assert.ok(placeBubble(anchor, size, stage).top > bar.top, 'over it before');
    assert.ok(placeBubble(anchor, size, roomAbove(stage, bar)).top <= bar.top - 8);
    assert.deepEqual(roomAbove(stage, undefined), stage);
});

test('the numbers under the task chip stay readable while somebody speaks', () => {
    // Week 1 of the Inventors' Timeline (2026-12-23): XP, Communicator and Bond, with Kuba's bubble over two of them.
    const asked = [];
    clearOf({querySelectorAll: (what) => {
        asked.push(what);
        return [];
    }}, {left: 0, top: 0});
    assert.ok(asked[0].split(', ').includes('.vrroom-meter'), asked[0]);
    const page = {width: 1138, height: 600};
    const pills = [[12, 187], [194, 441], [448, 632]].map(([left, right]) => ({left: left, top: 114, right: right, bottom: 144}));
    const size = {width: 352, height: 178};
    const drawn = box(placeBubble({x: 400, y: 240, behind: false}, size, page, pills), size);
    pills.forEach((r) => assert.ok(!overlaps(drawn, r), `${JSON.stringify(drawn)} over ${JSON.stringify(r)}`));
});

test('the room\'s notices go beside the speaker; on a narrow stage beside the bubble that reaches down to them', () => {
    const {noticesSide} = characters;
    const wide = {width: 1138, height: 540};
    const high = {left: 400, right: 750, bottom: 260};
    // As before: the speaker's own body at the foot of a wide picture.
    assert.equal(noticesSide(wide, {left: 480, right: 600, bottom: 520}, high), 'right');
    assert.equal(noticesSide(wide, {left: 620, right: 740, bottom: 520}, high), 'left');
    assert.equal(noticesSide(wide, {left: 480, right: 600, bottom: 300}, high), '', 'far off: over them');
    assert.equal(noticesSide(wide, {left: 20, right: 140, bottom: 520}, high), '', 'not before them');
    // Week 1 in a window of 740 x 360: Yuto's bubble lay over both notices.
    const low = {width: 716, height: 288};
    const yuto = {left: 290, right: 350, bottom: 250};
    assert.equal(noticesSide(low, yuto, {left: 303, right: 655, bottom: 280}), 'left');
    assert.equal(noticesSide(low, yuto, {left: 60, right: 412, bottom: 280}), 'right');
    assert.equal(noticesSide(low, yuto, {left: 303, right: 655, bottom: 150}), '', 'the bubble ends above them');
    assert.equal(noticesSide({width: 366, height: 560}, yuto, {left: 8, right: 358, bottom: 500}), '', 'a phone held upright: nowhere to go');
});

/** A stage of 716 x 288 (a phone held sideways) whose classes and marks can be read. */
const lowStage = (stick = null) => {
    const names = new Set();
    const marks = new Map();
    return {names, marks, getBoundingClientRect: () => ({left: 0, top: 0, right: 716, bottom: 288, width: 716, height: 288}),
        querySelector: (what) => (what === '.vrroom-stick' && stick ? {getBoundingClientRect: () => stick} : null),
        style: {setProperty: (name, value) => marks.set(name, value), removeProperty: (name) => marks.delete(name)},
        classList: {add: (name) => names.add(name), remove: (...gone) => gone.forEach((name) => names.delete(name))}};
};

test('the notices make way line by line: a taller one of the same talk moves them, a short one lets them back', () => {
    const stage = lowStage();
    const way = characters.createWay(stage);
    const yuto = {left: 290, right: 350, bottom: 250};
    way.make('Hi.', yuto, {left: 303, right: 655, bottom: 150});
    assert.deepEqual([...stage.names], []);
    way.make('A long line.', yuto, {left: 303, right: 655, bottom: 280});
    assert.deepEqual([...stage.names], ['vrroom-notices-left']);
    way.make('A long line.', yuto, {left: 60, right: 412, bottom: 280});
    assert.deepEqual([...stage.names], ['vrroom-notices-left'], 'once a line');
    way.make('Bye.', yuto, {left: 303, right: 655, bottom: 150});
    assert.deepEqual([...stage.names], []);
    way.back();
});

test('the notices do not go between the joystick and a bubble too near to it, and take no more room than there is', () => {
    const yuto = {left: 290, right: 350, bottom: 250};
    const stick = {left: 16, right: 136, top: 96, bottom: 216, width: 120, height: 120};
    const near = lowStage(stick);
    characters.createWay(near).make('A line.', yuto, {left: 303, right: 655, bottom: 280});
    assert.deepEqual([...near.names], [], '161 px are too few');
    const far = lowStage(stick);
    characters.createWay(far).make('A line.', yuto, {left: 360, right: 712, bottom: 280});
    assert.deepEqual([...far.names], ['vrroom-notices-left']);
    const room = parseFloat(far.marks.get('--vrroom-notices-room'));
    assert.ok(room >= 200 && 136 + 6 + room <= 360, 'between the two: ' + room);
});
