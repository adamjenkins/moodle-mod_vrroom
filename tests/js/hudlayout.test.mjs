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
import {readFileSync} from 'node:fs';
import {across, chipBottom, keepClear, noticesBottom, pillTop} from '../../runtime/builtin/amd/src/hudlayout.js';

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

/**
 * A stage with its buttons, its pills and the bar of a held thing, laid out by keepClear().
 *
 * @param {number} height The stage's height.
 * @param {number} pills Where the pills end (pixels from the top).
 * @returns {Object} The bar's rectangle.
 */
const barOn = (height, pills) => {
    const el = (box) => ({style: {setProperty: () => undefined}, dataset: {}, getBoundingClientRect: box, addEventListener: () => undefined,
        classList: {contains: () => false}});
    const carry = el(() => {
        const top = carry.style.top && carry.style.top !== 'auto' ? parseFloat(carry.style.top)
            : height - parseFloat(carry.style.bottom || 0) - 44;
        return rect(150, top, 500, 44);
    });
    const parts = {'.vrroom-hud-buttons': el(() => rect(200, 8, 590, 48)), '.vrroom-hud-topleft': el(() => rect(8, 62, 330, pills - 62)),
        '[data-region="vrroom-carrybar"]': carry};
    const stage = Object.assign(el(() => rect(0, 0, 800, height)), {querySelector: (selector) => parts[selector] || null,
        querySelectorAll: () => []});
    const seer = class {
        observe() {}
        disconnect() {}
    };
    global.window = {ResizeObserver: seer, MutationObserver: seer, getComputedStyle: () => ({top: '62px', bottom: '12px'}),
        matchMedia: () => ({matches: false, addEventListener: () => undefined, removeEventListener: () => undefined}),
        addEventListener: () => undefined, removeEventListener: () => undefined,
        requestAnimationFrame: (f) => f(), cancelAnimationFrame: () => undefined};
    global.MutationObserver = seer;
    global.ResizeObserver = seer;
    keepClear(stage)();
    return carry.getBoundingClientRect();
};

test('bug: on a low screen (a phone held sideways) the bar of a held thing is not in the middle, where one aims', () => {
    const middle = (height, bar) => bar.top < height / 2 + 24 && bar.bottom > height / 2 - 24;
    assert.equal(middle(390, barOn(390, 190)), false, 'at ' + barOn(390, 190).top + ' of 390');
    assert.ok(barOn(390, 190).bottom <= 390);
    // Where there is room it stays under the pills, above what is held.
    assert.equal(barOn(720, 144).top, 150);
});

test('bug: notices moved off the joystick stay as narrow as they were, or they run under the bubble again', () => {
    // A phone held sideways: beside a bubble the stylesheet lets them be 246 px wide.
    const rectOf = (el) => rect(el.style.left ? parseFloat(el.style.left) : 12, 180, el.style.maxWidth
        ? Math.min(684, parseFloat(el.style.maxWidth)) : 246, 40);
    const el = (box) => {
        const one = {style: {setProperty: () => undefined}, dataset: {}, addEventListener: () => undefined,
            classList: {contains: () => false}};
        one.getBoundingClientRect = () => box(one);
        return one;
    };
    const notices = el(rectOf);
    const parts = {'.vrroom-hud-buttons': el(() => rect(200, 8, 500, 48)), '.vrroom-hud-topleft': el(() => rect(8, 62, 180, 30)),
        '.vrroom-stick': el(() => rect(16, 96, 120, 120)), '[data-region="vrroom-notices"]': notices};
    const stage = Object.assign(el(() => rect(0, 0, 716, 288)), {querySelector: (selector) => parts[selector] || null,
        querySelectorAll: () => []});
    keepClear(stage)();
    const now = rectOf(notices);
    assert.ok(now.left >= 136, 'off the joystick');
    assert.ok(now.width <= 246, 'as narrow as before: ' + now.width);
});

test('bug: the roles panel ends above "Leave keyboard control" at the foot of the room, and scrolls', () => {
    // The airport at 1280 x 720: the stage 540 px high, the panel from 58 px, five roles (700 px), the chip from 492 px.
    const set = {};
    const el = (box) => ({style: {setProperty: (name, value) => {
        set[name] = value;
    }}, dataset: {}, getBoundingClientRect: box, addEventListener: () => undefined, classList: {contains: () => false}});
    const height = () => Math.min(700, parseFloat(set['--vrroom-roles-height'] || 700));
    const roles = el(() => rect(12, 58, 352, height()));
    const parts = {'.vrroom-hud-buttons': el(() => rect(500, 12, 620, 48)),
        '.vrroom-hud-topleft': el(() => rect(12, 12, 352, 46 + height())), '[data-region="vrroom-roles"]': roles,
        '[data-region="vrroom-keycapture"]': el(() => rect(12, 492, 420, 36))};
    const stage = Object.assign(el(() => rect(0, 0, 1130, 540)), {querySelector: (selector) => parts[selector] || null,
        querySelectorAll: () => []});
    keepClear(stage)();
    assert.ok(roles.getBoundingClientRect().bottom <= 492, 'the panel ends at ' + roles.getBoundingClientRect().bottom);
    // With no chip: within the room.
    delete parts['[data-region="vrroom-keycapture"]'];
    keepClear(stage)();
    assert.ok(roles.getBoundingClientRect().bottom <= 540, 'the panel ends at ' + roles.getBoundingClientRect().bottom);
    assert.ok(roles.getBoundingClientRect().bottom > 500, 'and takes the room there is');
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    assert.match(css, /\n\.vrroom-stage \.vrroom-roles \{[^}]*max-height: var\(--vrroom-roles-height[^}]*overflow-y: auto;/);
});

test('bug: on a phone "Your role" under the roles panel keeps clear of the joystick', () => {
    // 390 x 844: the panel from 122 px, the joystick from 513 px, the sign 38 px high, a gap under what holds the panel.
    const set = {};
    const el = (box) => ({style: {setProperty: (name, value) => {
        set[name] = value;
    }}, dataset: {}, getBoundingClientRect: box, addEventListener: () => undefined, classList: {contains: () => false}});
    const bottom = () => 122 + Math.min(654, parseFloat(set['--vrroom-roles-height'] || 654));
    const badge = el(() => rect(74, bottom() + 6, 240, 38));
    const parts = {'.vrroom-hud-buttons': el(() => rect(40, 12, 338, 54)),
        '.vrroom-hud-topleft': el(() => rect(12, 72, 352, bottom() - 72)),
        '[data-region="vrroom-roles"]': el(() => rect(12, 122, 352, bottom() - 122)), '[data-region="vrroom-rolebadge"]': badge,
        '.vrroom-stick': el(() => rect(16, 513, 120, 120))};
    const stage = Object.assign(el(() => rect(0, 0, 390, 844)), {querySelector: (selector) => parts[selector] || null,
        querySelectorAll: () => []});
    window.matchMedia = () => ({matches: true, addEventListener: () => undefined, removeEventListener: () => undefined});
    keepClear(stage)();
    assert.ok(badge.getBoundingClientRect().bottom <= 513, 'it ends at ' + badge.getBoundingClientRect().bottom);
    assert.ok(badge.getBoundingClientRect().bottom > 495, 'and the panel takes the room there is');
});
