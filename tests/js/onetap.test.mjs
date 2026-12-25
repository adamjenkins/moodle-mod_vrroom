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
 * One tap does one thing (runtime/builtin controls.js, onetap.js): the room acts as the finger lifts, and what opens then (a sheet,
 * a bubble, a menu) may lie under the finger when the browser sends the same tap's mouse events and click. They end there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/onetap.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

/**
 * A page with the room's canvas and a button beside it.
 *
 * @returns {Object} {send(type, target, at, more): whether the event reached its target; canvas, button, stage, taps}
 */
const page = () => {
    const atdocument = {};
    const atcanvas = {};
    const listener = (list) => (type, fn) => {
        (list[type] = list[type] || []).push(fn);
    };
    const doc = {addEventListener: listener(atdocument), removeEventListener: (type, fn) => {
        atdocument[type] = (atdocument[type] || []).filter((one) => one !== fn);
    }};
    const canvas = {ownerDocument: doc, addEventListener: listener(atcanvas), removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 390, height: 844}), setPointerCapture: noop,
        releasePointerCapture: noop, focus: noop, style: {}, classList: {add: noop, remove: noop, contains: () => false}};
    canvas.contains = (el) => el === canvas;
    const button = {contains: (el) => el === button};
    const stage = {contains: () => true};
    const taps = [];
    const controls = attach(new THREE.PerspectiveCamera(70, 0.5, 0.05, 500), canvas, {obstacles: () => [], walkmesh: () => null,
        isRoom: () => true, onClick: (ndc) => taps.push(ndc)});
    const send = (type, target, at, more = {}) => {
        let on = true;
        const event = {type, target, timeStamp: at, detail: 1, pointerId: 1, pointerType: 'touch', button: 0, clientX: 195, clientY: 490,
            preventDefault: noop, stopPropagation: () => {
                on = false;
            }, stopImmediatePropagation: () => {
                on = false;
            }, ...more};
        (atdocument[type] || []).slice().forEach((fn) => (on ? fn(event) : undefined));
        if (on && target === canvas) {
            (atcanvas[type] || []).forEach((fn) => fn(event));
        }
        return on;
    };
    return {send, canvas, button, stage, taps, controls, atdocument};
};

test('bug: the click of the tap that opened a sheet does not press what came up under the finger', () => {
    const {send, canvas, button, taps} = page();
    send('pointerdown', canvas, 1000);
    send('pointerup', canvas, 1060);
    assert.equal(taps.length, 1, 'the room acts as the finger lifts');
    assert.deepEqual(['mousedown', 'mouseup', 'click'].map((type) => send(type, button, 1063)), [false, false, false]);
});

test('a quick second tap presses the button at once', () => {
    const {send, canvas, button} = page();
    send('pointerdown', canvas, 1000);
    send('pointerup', canvas, 1060);
    send('click', button, 1063);
    send('pointerdown', button, 1120);
    send('pointerup', button, 1150);
    assert.deepEqual(['mousedown', 'mouseup', 'click'].map((type) => send(type, button, 1152)), [true, true, true]);
});

test('clicks that are of no tap in the room go through: a key, a screen reader, the mouse in the room', () => {
    const {send, canvas, button, stage, controls, atdocument} = page();
    send('pointerdown', canvas, 1000);
    send('pointerup', canvas, 1060);
    assert.equal(send('click', button, 1100, {detail: 0}), true, 'Enter on a button');
    assert.equal(send('click', canvas, 1100), true, 'on the canvas itself');
    send('pointerdown', canvas, 2000);
    send('pointerup', canvas, 2060);
    assert.equal(send('click', stage, 2063), true, 'on what holds the canvas (a mouse)');
    send('pointerdown', canvas, 3000);
    send('pointerup', canvas, 3060);
    assert.equal(send('click', button, 6000), true, 'a click with no press, long after');
    controls.detach();
    assert.equal(Object.values(atdocument).flat().length, 0, 'nothing is left listening');
});
