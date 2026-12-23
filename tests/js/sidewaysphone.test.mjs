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
 * A phone held sideways with "Join the live room" open (the Number Fair, 844 x 390, 2026-12-24): somebody's bubble lay over
 * the start of the button "Join the live room", and the joystick went up from under the thumb when the panel opened.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/sidewaysphone.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
const rect = (left, top, right, bottom) => ({left: left, top: top, right: right, bottom: bottom, width: right - left,
    height: bottom - top});
const made = [];
const element = (box = rect(0, 0, 844, 304)) => ({style: {setProperty: noop, removeProperty: noop}, dataset: {}, className: '',
    textContent: '', setAttribute: noop, removeAttribute: noop, append: noop, appendChild: noop, prepend: noop, remove: noop,
    classList: {add: noop, remove: noop, toggle: noop, contains: () => false}, addEventListener: noop, removeEventListener: noop,
    setPointerCapture: noop, querySelector: () => null, querySelectorAll: () => [], replaceChildren: noop, focus: noop,
    contains: () => false, offsetWidth: 352, offsetHeight: 231, getBoundingClientRect: () => box});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = () => {
    made.push(element());
    return made[made.length - 1];
};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {keepClear} = await import('../../runtime/builtin/amd/src/hudlayout.js');

// Measured in the picture phone-wide-panel-bubble-notices.png.
const JOIN = rect(316, 17, 494, 61);
const ROOM = {'.vrroom-hud-buttons': rect(312, 12, 832, 66), '.vrroom-hud-livejoin': JOIN,
    '[data-action="vrroom-toggle-progress"]': rect(12, 72, 170, 116), '.vrroom-meter': rect(12, 122, 433, 152)};

/**
 * Where Pia's bubble is drawn, with her in the picture at some place across.
 *
 * @param {number} x Her place across the room (m, to the right).
 * @param {number} height How tall her bubble is (px).
 * @returns {Promise<Object>} {left, top, right, bottom}
 */
const bubbleOf = async(x, height) => {
    const stage = Object.assign(element(), {querySelectorAll: (what) => Object.keys(ROOM).filter((one) =>
        what.split(', ').includes(one)).map((one) => element(ROOM[one]))});
    const camera = new THREE.PerspectiveCamera(70, 844 / 304, 0.05, 500);
    camera.position.set(0, 1.6, 1.7);
    camera.updateMatrixWorld(true);
    const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop};
    made.length = 0;
    const c = createCharacters(THREE, {camera: camera, canvas: element(), stage: stage, position: () => [0, 0, 1.7], announce: noop,
        record: noop, isXr: () => false, onPosts: noop, people: () => [[0, 0, 1.7]],
        loadModel: () => Promise.resolve({createAvatar: () => avatar})});
    c.setRoom(new THREE.Group(), {characters: [{id: 'pia', name: 'Pia', place: {position: [x, 0, 0]},
        dialogue: {start: 'a', lines: {a: {text: 'Hello!'}}}}]});
    // Her figure comes a moment later.
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(c.activate(), true, 'she talks');
    made.forEach((one) => {
        one.offsetHeight = height;
    });
    c.update(0.1, 1e6);
    const bubble = made.find((one) => one.style.left && one.style.top);
    const tall = Math.min(height, parseFloat(bubble.style.maxHeight) || height);
    made.forEach((one) => {
        one.offsetHeight = tall;
    });
    c.update(0.1, 1e6 + 100);
    const [left, top] = [parseFloat(bubble.style.left), parseFloat(bubble.style.top)];
    return rect(left - 176, top - tall, left + 176, top);
};

test('bug: somebody\'s bubble does not cover "Join the live room" on a phone held sideways', async() => {
    for (const x of [-1, -0.3, 0, 0.3, 1]) {
        for (const height of [150, 231, 290]) {
            const b = await bubbleOf(x, height);
            const over = b.left < JOIN.right && JOIN.left < b.right && b.top < JOIN.bottom && JOIN.top < b.bottom;
            assert.equal(over, false, `at ${x} m, ${height} px tall: ${JSON.stringify(b)}`);
            assert.ok(b.left >= 0 && b.right <= 844 && b.top >= 0 && b.bottom <= 304, 'in the room: ' + JSON.stringify(b));
        }
    }
});

test('bug: the joystick stays where the thumb is when the panel at the foot opens', () => {
    const seer = class {
        observe() {}
        disconnect() {}
    };
    Object.assign(window, {ResizeObserver: seer, MutationObserver: seer, getComputedStyle: () => ({top: '62px', bottom: '12px'}),
        matchMedia: () => ({matches: false}), requestAnimationFrame: (f) => f()});
    const css = readFileSync(new URL('../../runtime/builtin/styles.css', import.meta.url), 'utf8');
    // How far up the screen the foot of the joystick is, with a panel so high under a stage in a page 390 px high, and a strip
    // under the panel (its margin: 16 px on the site).
    const up = (selector, panel, strip = 0) => {
        const set = {};
        const viewport = {querySelector: () => (panel === null ? null : {getBoundingClientRect: () => (panel
                ? rect(0, 390 - strip - panel, 844, 390 - strip) : rect(0, 0, 0, 0))}),
            getBoundingClientRect: () => rect(0, 0, 844, 390)};
        const parts = {'.vrroom-hud-buttons': element(rect(312, 12, 832, 66)),
            '.vrroom-hud-topleft': element(rect(12, 72, 170, 116))};
        const height = 390 - (panel || 0) - strip;
        const stage = Object.assign(element(rect(0, 0, 844, height)), {closest: () => viewport,
            querySelector: (one) => parts[one] || null});
        stage.style.setProperty = (name, value) => {
            set[name] = value;
        };
        keepClear(stage)();
        const rule = css.match(new RegExp('\\n\\' + selector + ' \\{[^}]*?\\n    bottom: ([^;]*);'))[1];
        const shift = rule.match(/^max\(0\.5rem, calc\(25% - 0\.75 \* var\((--[a-z-]+), 0px\)\)\)$/);
        const foot = shift ? Math.max(8, height * 0.25 - 0.75 * parseFloat(set[shift[1]] || 0)) : height * 0.25;
        return (panel || 0) + strip + foot;
    };
    ['.vrroom-stick', '.vrroom-fly-pad'].forEach((selector) => {
        assert.equal(up(selector, 70), up(selector, null), selector + ' has moved');
        assert.equal(up(selector, 70, 16), up(selector, null), selector + ' has moved by the strip under the panel');
        assert.equal(up(selector, 0), up(selector, null), 'a folded panel takes nothing');
    });
});
