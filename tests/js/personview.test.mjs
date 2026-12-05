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
 * The person menu's room side (personview.js) over a small stand-in page: what a visitor is told in the room.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/personview.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/**
 * A stand-in element: children, class names, text, and the few calls the menu makes.
 *
 * @param {string} tag Tag name.
 * @returns {Object}
 */
const element = (tag) => {
    const el = {
        tagName: tag.toUpperCase(), className: '', children: [], parent: null, attributes: {}, style: {}, type: '',
        appendChild(child) {
            child.parent = el;
            el.children.push(child);
            return child;
        },
        remove() {
            if (el.parent) {
                el.parent.children = el.parent.children.filter((c) => c !== el);
                el.parent = null;
            }
        },
        setAttribute(name, value) {
            el.attributes[name] = String(value);
        },
        getAttribute: (name) => el.attributes[name] ?? null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        contains: (node) => node === el || el.children.some((c) => c.contains(node)),
        focus: () => undefined,
        querySelectorAll(selector) {
            const name = selector.replace(/^\./, '');
            const found = [];
            const walk = (node) => node.children.forEach((c) => {
                if (c.className.split(' ').includes(name)) {
                    found.push(c);
                }
                walk(c);
            });
            walk(el);
            return found;
        },
        get textContent() {
            return (el.text || '') + el.children.map((c) => c.textContent).join('');
        },
        set textContent(value) {
            el.text = String(value);
            el.children = [];
        },
    };
    return el;
};

globalThis.document = {createElement: element, addEventListener: () => undefined, removeEventListener: () => undefined,
    activeElement: null, contains: () => false, documentElement: element('html')};
// Timers never fire here: a toast stays, nothing runs later.
globalThis.window = {setTimeout: () => 0, clearTimeout: () => undefined, setInterval: () => 0, clearInterval: () => undefined,
    matchMedia: () => ({matches: false})};

const {createPersonView} = await import('../../runtime/builtin/amd/src/personview.js');
const {createPersonLive} = await import('../../runtime/builtin/amd/src/live/personlive.js');

/** three.js, as far as the person view uses it when nobody points at anyone. */
class Vector {
    /**
     * A vector.
     */
    constructor() {
        this.x = 0;
        this.y = 0;
        this.z = 0;
    }
}
const THREE = {Vector3: Vector, Vector2: Vector, Raycaster: class {
    /**
     * A ray caster.
     */
    constructor() {
        this.ray = {};
    }
}};

/**
 * A visitor's room with the person view, over a live controller that only passes events on.
 *
 * @returns {Object} {stage, emit}
 */
const room = () => {
    const listeners = new Map();
    const controller = {
        config: {canmoderate: false}, joined: true, selfId: () => 'me', carries: () => true, transport: null,
        voice: {setPeerSilenced: () => undefined, setPeerClear: () => undefined, setPeerMuted: () => undefined,
            isPeerMuted: () => false, isPeerSilenced: () => false, isPeerClear: () => false, getMicState: () => 'off',
            disableMic: () => undefined},
        getPeers: () => [], getPeerName: () => '', sendState: () => undefined,
        on(type, fn) {
            listeners.set(type, (listeners.get(type) || []).concat([fn]));
            return () => listeners.set(type, listeners.get(type).filter((f) => f !== fn));
        },
        emit(type, detail) {
            (listeners.get(type) || []).forEach((fn) => fn(detail || {}));
        },
    };
    controller.persons = createPersonLive(controller);
    const stage = element('div');
    createPersonView(THREE, {stage: stage, canvas: element('canvas'), camera: {}, live: controller, config: {},
        controls: {}, avatars: () => null, sceneid: () => 's1', peerFeet: () => null, goTo: () => undefined,
        travel: (fn) => fn(), orbColour: () => null});
    return {stage: stage, emit: (type, detail) => controller.emit(type, detail)};
};

test('removed by a teacher: told in the room, not only in the live panel (run 2026-12-05)', () => {
    const {stage, emit} = room();
    emit('state', {state: 'left', reason: 'left'});
    assert.equal(stage.querySelectorAll('.vrroom-person-toast').length, 0, 'leaving oneself says nothing in the room');
    emit('state', {state: 'left', reason: 'removed'});
    const toasts = stage.querySelectorAll('.vrroom-person-toast').map((el) => el.textContent);
    // The test page has no language strings, so the toast reads as its string's name.
    assert.deepEqual(toasts, ['liveremoved']);
});
