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
 * The room on a phone (VR Assign, 2026-12-22, 844×390 px, cm 1325): the keyboard chip is not shown for a finger, nothing
 * hudlayout.js places covers the joystick or the fly buttons, and the Fullscreen button never does nothing.
 *
 * The chip was over the joystick with the room in the page (702×320 px) and the student seated: keepClear raised it above
 * "Stand up" without looking at the stick. Sizes below are that room's.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => null;
globalThis.window = globalThis;
globalThis.MutationObserver = class {
    observe() {
        return null;
    }
    disconnect() {
        return null;
    }
};
globalThis.ResizeObserver = globalThis.MutationObserver;
globalThis.requestAnimationFrame = (fn) => fn();
globalThis.matchMedia = () => ({matches: true});

const STAGE = {width: 702, height: 320};
/** A thing in the stage: its own place, moved by the inline styles as a browser would. */
const el = (own, shown = true) => {
    const e = {style: {setProperty: noop}, dataset: {}, hidden: false, children: [], listeners: {}, own,
        addEventListener: (name, fn) => {
            e.listeners[name] = fn;
        },
        removeEventListener: noop, setAttribute: noop, remove: noop, contains: () => false, querySelectorAll: () => [],
        querySelector: () => null, classList: {add: noop, remove: noop}, append: (...kids) => e.children.push(...kids),
        appendChild: (kid) => e.children.push(kid)};
    e.getBoundingClientRect = () => {
        if (!shown || e.hidden) {
            return {left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0};
        }
        const px = (v) => (v && /px$/.test(v) ? parseFloat(v) : null);
        const width = Math.min(own.width, px(e.style.maxWidth) ?? Infinity);
        const height = own.height;
        const left = px(e.style.left) ?? own.left;
        const bottom = px(e.style.bottom);
        const top = px(e.style.top) ?? (bottom === null ? own.top : STAGE.height - bottom - height);
        return {left, top, width, height, right: left + width, bottom: top + height};
    };
    return e;
};
globalThis.getComputedStyle = (e) => {
    const r = e.getBoundingClientRect();
    return {top: r.top + 'px', bottom: (STAGE.height - r.bottom) + 'px'};
};

const {keepClear} = await import('../../runtime/builtin/amd/src/hudlayout.js');
const {createKeyCapture} = await import('../../runtime/builtin/amd/src/keycapture.js');
const {enterStageFullscreen, isStageFullscreen} = await import('../../runtime/builtin/amd/src/stagebar.js');

/** The room in the page on a phone held sideways, the student seated. */
const room = (more = {}) => {
    const stage = el({left: 0, top: 0, ...STAGE});
    const parts = {
        '.vrroom-hud-buttons': el({left: 351, top: 12, width: 339, height: 54}),
        '.vrroom-hud-topleft': el({left: 12, top: 12, width: 160, height: 44}),
        '.vrroom-standup': el({left: 304, top: 260, width: 94, height: 44}),
        '.vrroom-stick': el({left: 16, top: 120, width: 120, height: 120}),
        '[data-region="vrroom-notices"]': el({left: 111, top: 124, width: 480, height: 0}),
        ...more,
    };
    stage.querySelector = (selector) => parts[selector] || null;
    const chip = el({left: 12, top: 269, width: 429, height: 39});
    const made = [chip];
    const doc = {listeners: {}, body: {}, documentElement: {}, defaultView: globalThis, removeEventListener: noop,
        createElement: () => made.shift() || el({left: 0, top: 0, width: 0, height: 0}),
        addEventListener: (name, fn) => {
            doc.listeners[name] = fn;
        }};
    const canvas = {focus: noop};
    const inside = [canvas];
    const root = {ownerDocument: doc, listeners: {}, removeEventListener: noop, contains: (n) => inside.includes(n),
        querySelectorAll: () => [], addEventListener: (name, fn) => {
            root.listeners[name] = fn;
        }};
    const said = [];
    const keys = createKeyCapture({root, stage, canvas, strings: {hint: 'Keyboard in the room', leave: 'Leave', on: 'on',
        off: 'off'}, announce: (text) => said.push(text)});
    parts['[data-region="vrroom-keycapture"]'] = chip;
    const point = (pointerType) => {
        root.listeners.pointerenter({pointerType});
        doc.listeners.pointerdown({target: canvas, pointerType});
    };
    const press = (key, target = canvas) => doc.listeners.keydown({key, target, preventDefault: noop});
    return {stage, parts, chip, keys, said, point, press, inside};
};
const meets = (a, b) => {
    const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
    return p.width > 0 && q.width > 0 && p.height > 0 && q.height > 0 && p.left < q.right && q.left < p.right &&
        p.top < q.bottom && q.top < p.bottom;
};

test('bug: a finger in the room does not bring the keyboard chip; a key pressed there does', () => {
    const {chip, keys, said, point, press} = room();
    point('touch');
    assert.equal(keys.captured(), true, 'the room still keeps the keys, should there be a keyboard');
    assert.equal(chip.hidden, true, 'the keyboard chip shows although only a finger was used');
    assert.deepEqual(said, []);
    press('w');
    assert.equal(chip.hidden, false, 'a real keyboard: how to leave is shown');
    assert.deepEqual(said, ['on']);
    point('touch');
    assert.equal(chip.hidden, true, 'back to the finger');
    keys.dispose();
});

test('typing an answer on the phone\'s own keyboard does not bring the chip', () => {
    const {chip, keys, point, press, inside} = room();
    const field = {matches: () => true};
    inside.push(field);
    point('touch');
    press('a', field);
    assert.equal(chip.hidden, true);
    keys.dispose();
});

test('a mouse in the room brings the chip as before', () => {
    const {chip, keys, said, point} = room();
    point('mouse');
    assert.equal(chip.hidden, false);
    assert.deepEqual(said, ['on']);
    keys.dispose();
});

test('bug: seated on a phone held sideways, the chip (a keyboard in use) is clear of the joystick', () => {
    const {stage, parts, chip, keys} = room();
    keys.capture();
    const stop = keepClear(stage);
    assert.equal(meets(chip, parts['.vrroom-stick']), false, 'the chip covers the joystick');
    assert.equal(meets(chip, parts['.vrroom-standup']), false, 'the chip covers Stand up');
    assert.ok(chip.getBoundingClientRect().right <= STAGE.width, 'inside the room');
    stop();
    keys.dispose();
});

test('bug: on a phone held sideways a notice and the carried thing\'s buttons are clear of the joystick and the fly buttons', () => {
    const notices = el({left: 111, top: 124, width: 480, height: 48});
    const carry = el({left: 98, top: 68, width: 506, height: 40});
    const fly = el({left: 148, top: 144, width: 44, height: 96});
    const {stage, parts, keys} = room({'[data-region="vrroom-notices"]': notices, '[data-region="vrroom-carrybar"]': carry,
        '[data-region="vrroom-fly-pad"]': fly, '.vrroom-hud-topleft': el({left: 12, top: 72, width: 160, height: 44})});
    const stop = keepClear(stage);
    [notices, carry].forEach((thing, k) => {
        const name = ['a notice', 'the carry buttons'][k];
        assert.equal(meets(thing, parts['.vrroom-stick']), false, name + ' over the joystick');
        assert.equal(meets(thing, fly), false, name + ' over the fly buttons');
        assert.ok(thing.getBoundingClientRect().right <= STAGE.width, name + ' inside the room');
    });
    stop();
    keys.dispose();
});

test('bug: the chip (a keyboard in use) is clear of the coached tip and its Close button', () => {
    const coach = el({left: 180, top: 260, width: 340, height: 48});
    const {stage, chip, keys} = room({'.vrroom-standup': el({left: 0, top: 0, width: 0, height: 0}), '.vrroom-coach': coach});
    keys.capture();
    const stop = keepClear(stage);
    assert.equal(meets(chip, coach), false, 'the chip covers the tip');
    stop();
    keys.dispose();
});

/** A page whose browser has only Safari's prefixed fullscreen call, which gives no promise. */
const prefixed = (outcome) => {
    const listeners = {};
    const classes = () => {
        const set = new Set();
        return {add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c)};
    };
    const on = (name, fn) => (listeners[name] = listeners[name] || new Set()).add(fn);
    const fire = (name) => Array.from(listeners[name] || []).forEach((fn) => fn({type: name}));
    globalThis.document = {webkitFullscreenEnabled: true, webkitFullscreenElement: null, addEventListener: on,
        removeEventListener: (name, fn) => listeners[name] && listeners[name].delete(fn), dispatchEvent: noop,
        documentElement: {classList: classes()}, body: {classList: classes()}};
    globalThis.history = {state: null, pushState: noop, replaceState: noop, back: noop};
    globalThis.addEventListener = noop;
    globalThis.removeEventListener = noop;
    const viewport = {classList: classes(), webkitRequestFullscreen: () => {
        setTimeout(() => {
            if (outcome === 'granted') {
                globalThis.document.webkitFullscreenElement = viewport;
                fire('webkitfullscreenchange');
            } else if (outcome === 'refused') {
                fire('webkitfullscreenerror');
            }
        }, 5);
    }};
    return {root: {querySelector: () => viewport}, viewport};
};

test('bug: a prefixed fullscreen request refused, or never answered, fills the window instead of doing nothing', async() => {
    for (const outcome of ['refused', 'silent']) {
        const {root, viewport} = prefixed(outcome);
        await enterStageFullscreen(root);
        assert.equal(viewport.classList.contains('vrroom-pseudo-fullscreen'), true, outcome + ': the button did nothing');
        assert.equal(isStageFullscreen(root), true);
    }
});

test('a prefixed fullscreen request granted is the browser\'s own fullscreen', async() => {
    const {root, viewport} = prefixed('granted');
    await enterStageFullscreen(root);
    assert.equal(viewport.classList.contains('vrroom-pseudo-fullscreen'), false);
    assert.equal(isStageFullscreen(root), true);
});
