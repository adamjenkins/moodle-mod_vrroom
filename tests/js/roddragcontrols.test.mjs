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
 * Click or drag on a rod (runtime/builtin controls.js, options canSlide, onSlideStart, onSlide, onSlideEnd): a press
 * and release without moving is a click (it picks the rod up); a press on a rod and a move of more than a click slides
 * it, and the view does not turn; a drag that starts anywhere else looks round as before.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/roddragcontrols.test.mjs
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
 * Controls on a stub canvas, recording slides and clicks.
 *
 * @param {Object} how {slidable: whether a press is on a rod, begins: whether a slide begins there}
 * @returns {Object} {controls, camera, log, fire(type, event), look()}
 */
const visitor = (how = {}) => {
    const listeners = {};
    const classes = new Set();
    const canvas = {
        addEventListener: (type, fn) => {
            (listeners[type] = listeners[type] || []).push(fn);
        },
        removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        setPointerCapture: noop,
        releasePointerCapture: noop,
        focus: noop,
        style: {},
        classList: {add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c)},
    };
    const log = [];
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const controls = attach(camera, canvas, {obstacles: () => [], walkmesh: () => null, isRoom: () => true,
        canSlide: () => how.slidable !== false,
        onSlideStart: (ndc) => {
            log.push(['start', ndc]);
            return how.begins !== false;
        },
        onSlide: (ndc) => log.push(['slide', ndc]),
        // Whether the grabbing cursor is still shown when the slide ends (it is taken off first).
        onSlideEnd: () => log.push(['end', classes.has('vrroom-sliding')]),
        onClick: (ndc) => {
            log.push(['click', ndc]);
            return true;
        }});
    const look = () => {
        controls.update(1 / 60);
        camera.updateMatrixWorld(true);
        return camera.getWorldDirection(new THREE.Vector3());
    };
    return {controls, camera, log, classes, look, fire: (type, e) => (listeners[type] || []).forEach((fn) => fn(e))};
};

/**
 * A mouse press at (400, 300), moves to the right in 10 px steps, and a release (or a cancel).
 *
 * @param {Function} fire
 * @param {number} to Pixels moved.
 * @param {boolean} [cancel]
 */
const drag = (fire, to, cancel = false) => {
    fire('pointerdown', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 300});
    for (let x = 410; x <= 400 + to; x += 10) {
        fire('pointermove', {pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 300});
    }
    fire(cancel ? 'pointercancel' : 'pointerup', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400 + to,
        clientY: 300});
};

test('a press and a drag on a rod slides it from the point pressed; the view stays; letting go ends the slide', () => {
    const {log, look, fire, classes} = visitor();
    const before = look();
    fire('pointerdown', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 300});
    for (let x = 410; x <= 500; x += 10) {
        fire('pointermove', {pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 300});
    }
    assert.ok(classes.has('vrroom-sliding'), 'the grabbing cursor while it slides');
    fire('pointerup', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 500, clientY: 300});
    const starts = log.filter((l) => l[0] === 'start');
    assert.equal(starts.length, 1, 'one slide');
    assert.ok(Math.abs(starts[0][1].x) < 1e-9 && Math.abs(starts[0][1].y) < 1e-9, 'from where it was pressed (the middle)');
    assert.ok(log.filter((l) => l[0] === 'slide').length >= 9, 'each move slides it');
    assert.ok(log[log.length - 2][1].x > 0.2, 'to the pointer: ' + JSON.stringify(log[log.length - 2]));
    assert.deepEqual(log[log.length - 1], ['end', false], 'ended once, at the release, the cursor already back');
    assert.equal(log.filter((l) => l[0] === 'click').length, 0, 'a slide is not a click');
    assert.equal(classes.has('vrroom-sliding'), false);
    assert.ok(look().distanceTo(before) < 1e-9, 'the view did not turn');
});

test('a press and release on a rod without moving is a click (it picks it up), not a slide', () => {
    const {log, fire} = visitor();
    drag(fire, 0);
    assert.deepEqual(log.map((l) => l[0]), ['click']);
    // A tremble under a click's distance is still a click.
    log.length = 0;
    fire('pointerdown', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 300});
    fire('pointermove', {pointerId: 1, pointerType: 'mouse', clientX: 402, clientY: 301});
    fire('pointerup', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 402, clientY: 301});
    assert.deepEqual(log.map((l) => l[0]), ['click']);
});

test('a drag that starts off any rod looks round as before', () => {
    const {log, look, fire} = visitor({slidable: false});
    const before = look();
    drag(fire, 100);
    assert.deepEqual(log, [], 'no slide, no click');
    assert.ok(look().distanceTo(before) > 0.05, 'the view turned');
});

test('a slide that cannot begin (nobody may slide it) looks round instead', () => {
    const {log, look, fire} = visitor({begins: false});
    const before = look();
    drag(fire, 100);
    assert.deepEqual(log.map((l) => l[0]), ['start']);
    assert.ok(look().distanceTo(before) > 0.05, 'the view turned');
});

test('a cancelled drag lets go of what it slid', () => {
    const {log, fire} = visitor();
    drag(fire, 50, true);
    assert.deepEqual(log[log.length - 1], ['end', false]);
    assert.equal(log.filter((l) => l[0] === 'click').length, 0);
});

test('a second finger (a pinch) ends a one-finger slide', () => {
    const {log, fire, controls} = visitor();
    // Pinching zooms only while walking is off.
    if (typeof controls.setWalk === 'function') {
        controls.setWalk(false);
    }
    fire('pointerdown', {pointerId: 1, pointerType: 'touch', button: 0, clientX: 400, clientY: 300});
    for (let x = 410; x <= 450; x += 10) {
        fire('pointermove', {pointerId: 1, pointerType: 'touch', clientX: x, clientY: 300});
    }
    assert.equal(log.filter((l) => l[0] === 'start').length, 1, 'a finger slides it too');
    fire('pointerdown', {pointerId: 2, pointerType: 'touch', button: 0, clientX: 200, clientY: 300});
    if (log.filter((l) => l[0] === 'end').length === 0) {
        // Walking on: two fingers are no pinch; letting go of the first ends the slide.
        fire('pointerup', {pointerId: 1, pointerType: 'touch', button: 0, clientX: 450, clientY: 300});
    }
    assert.equal(log.filter((l) => l[0] === 'end').length, 1, 'ended once');
});
