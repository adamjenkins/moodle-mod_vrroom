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
 * The keyboard chip has one placer (hudlayout.js keepClear), not two: keycapture.js no longer undoes its raise.
 *
 * The rods table's frame 08 (2026-12-15, 1138×720 CSS px at 2×, seated: Stand up, See yourself, Point, Raise hand):
 * keepClear raised the chip above the seated bar, then moved the notices clear of it; that change to the notices woke
 * keycapture's own place(), which began by clearing the chip's bottom, so the chip sat back on "Stand up".
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const observers = [];
globalThis.window = globalThis;
globalThis.MutationObserver = class {
    constructor(cb) {
        this.cb = cb;
        this.targets = [];
        observers.push(this);
    }
    observe(target) {
        this.targets.push(target);
    }
    disconnect() {
        this.targets = [];
    }
};
globalThis.ResizeObserver = class {
    observe() {
        return null;
    }
    disconnect() {
        return null;
    }
};
globalThis.requestAnimationFrame = (fn) => fn();
const OWN = {chip: '12px', notices: '16px', corner: '12px'};
globalThis.getComputedStyle = (el) => ({bottom: el.style.bottom || OWN[el.role] || '0px', top: el.style.top || OWN[el.role] ||
    '0px'});

const {keepClear} = await import('../../runtime/builtin/amd/src/hudlayout.js');
const {createKeyCapture} = await import('../../runtime/builtin/amd/src/keycapture.js');

const box = (left, top, width, height) => ({left, top, width, height, right: left + width, bottom: top + height});
const noop = () => null;
const el = (role, rect) => {
    const e = {role, style: {setProperty: noop}, dataset: {}, hidden: false, children: [], className: '',
        getBoundingClientRect: () => rect, addEventListener: noop, removeEventListener: noop, setAttribute: noop, remove: noop,
        contains: () => false, querySelectorAll: () => [], querySelector: () => null};
    e.classList = {add: noop, remove: noop};
    e.append = (...kids) => e.children.push(...kids);
    e.appendChild = (kid) => {
        e.children.push(kid);
        return kid;
    };
    return e;
};

/** The frame's room: the stage, the top bar and pill, the 4-button seated bar, the notices (empty), and the chip. */
const room = () => {
    const stage = el('stage', box(0, 0, 1138, 720));
    const parts = {
        '.vrroom-hud-buttons': el('bar', box(437, 12, 689, 50)),
        '.vrroom-hud-topleft': el('corner', box(12, 12, 200, 38)),
        '.vrroom-standup': el('seated', box(353, 666, 432, 38)),
        '[data-region="vrroom-notices"]': el('notices', box(329, 704, 480, 0)),
    };
    stage.querySelector = (selector) => parts[selector] || null;
    const doc = {createElement: () => el('chip', box(12, 670, 423, 38)), addEventListener: noop, removeEventListener: noop,
        body: {}, documentElement: {}, defaultView: globalThis};
    const root = {ownerDocument: doc, addEventListener: noop, removeEventListener: noop, contains: () => false,
        querySelectorAll: () => []};
    const keys = createKeyCapture({root, stage, canvas: {focus: noop}, strings: {hint: 'Keyboard in the room', leave: 'Leave'},
        announce: noop});
    parts['[data-region="vrroom-keycapture"]'] = stage.children[0];
    return {stage, keys, chip: stage.children[0], notices: parts['[data-region="vrroom-notices"]']};
};

/** What the browser does when keepClear moves the notices: their attribute observers run. */
const noticesChanged = (notices) => observers.filter((o) => o.targets.includes(notices)).forEach((o) => o.cb([]));

test('bug: the keyboard chip stays above the 4-button seated bar after the notices move (rods table, 1138 px)', () => {
    const {stage, keys, chip, notices} = room();
    keys.capture();
    const stop = keepClear(stage);
    // Raised above the bar's top (666) with the gap: 720 - 666 + 6.
    assert.equal(chip.style.bottom, '60px');
    noticesChanged(notices);
    assert.equal(chip.style.bottom, '60px', 'the chip fell back onto the seated bar');
    stop();
    keys.dispose();
});

test('without keepClear (no button bar, no ResizeObserver) the chip still clears the notices by itself', () => {
    const {stage, keys, chip, notices} = room();
    notices.children.push(el('notice', box(100, 640, 480, 40)));
    keys.capture();
    noticesChanged(notices);
    assert.equal(chip.style.bottom, (720 - 640 + 8) + 'px');
    keys.dispose();
});

test('keepClear marks the stage while it places the foot, and takes the mark away when stopped', () => {
    const {stage, keys} = room();
    const stop = keepClear(stage);
    assert.equal(stage.dataset.vrroomHudlayout, '1');
    stop();
    assert.equal(stage.dataset.vrroomHudlayout, undefined);
    keys.dispose();
});

test('a tour\'s bar stands above Raise hand, and the keyboard chip above both (cm 1149, 2026-12-23)', () => {
    const {stage, keys, chip} = room();
    const tour = el('tour', box(353, 666, 432, 42));
    const {querySelector} = stage;
    OWN.tour = '12px';
    stage.querySelector = (selector) => (selector === '.vrroom-tourbar' ? tour : querySelector(selector));
    keys.capture();
    const stop = keepClear(stage);
    assert.equal(tour.style.bottom, '60px');
    assert.ok(chip.style.bottom);
    stop();
    keys.dispose();
});
