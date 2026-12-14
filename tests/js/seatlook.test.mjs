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
 * Tests of looking while seated (vrroomruntime_builtin/controls): a seat's look pitch on sitting down (the rods table
 * looks down at the tray, a seat without one looks level as before), and the zoom while seated (the wheel, + - 0),
 * which standing and walking do not get (REVIEW-rods-readiness-2026-12-15 stage 3).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/seatlook.test.mjs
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
 * Controls on a stub canvas in a room, recording each zoom asked for.
 *
 * @returns {Object} {controls, camera, zooms, fire(type, event)}
 */
const visitor = () => {
    const listeners = {};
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
    };
    const zooms = [];
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const controls = attach(camera, canvas, {obstacles: () => [], walkmesh: () => null, isRoom: () => true,
        onZoom: (factor) => zooms.push(factor)});
    return {controls, camera, zooms, fire: (type, e) => (listeners[type] || []).forEach((fn) => fn(e))};
};

/**
 * Sit at the origin facing +z (yaw 0) and let the ride and the turn end.
 *
 * @param {Object} controls The controls.
 * @param {number|undefined} pitch The seat's pitch (undefined: a seat without one).
 */
const sitDown = (controls, pitch) => {
    const args = [[0, 0, 0], 0, noop, undefined];
    if (pitch !== undefined) {
        args.push(pitch);
    }
    assert.ok(controls.sit(...args), 'sat down');
    for (let i = 0; i < 180; i++) {
        controls.update(1 / 60);
    }
};

/**
 * The camera's look pitch in degrees (negative: down).
 *
 * @param {Object} camera THREE.Camera.
 * @returns {number}
 */
const lookPitch = (camera) => {
    camera.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    camera.getWorldDirection(v);
    return Math.asin(v.y) * 180 / Math.PI;
};

test('a seat with a pitch looks down at the table on sitting down', () => {
    const {controls, camera} = visitor();
    sitDown(controls, -25);
    assert.ok(controls.isSeated());
    assert.ok(Math.abs(lookPitch(camera) + 25) < 0.5, `looks 25° down: ${lookPitch(camera)}`);
});

test('a seat without a pitch looks level, as before', () => {
    const {controls, camera, fire} = visitor();
    // Look down first, as one does to choose a seat: sitting brings the look back level.
    fire('pointerdown', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 300});
    for (let y = 300; y <= 400; y += 10) {
        fire('pointermove', {pointerId: 1, pointerType: 'mouse', clientX: 400, clientY: y});
    }
    fire('pointerup', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 400});
    controls.update(1 / 60);
    assert.ok(lookPitch(camera) < -5, 'looked down before sitting');
    sitDown(controls, undefined);
    assert.ok(Math.abs(lookPitch(camera)) < 0.5, `level: ${lookPitch(camera)}`);
});

test('seated, the wheel and + - 0 zoom; standing in a room they do not', () => {
    const {controls, zooms, fire} = visitor();
    const key = (code) => fire('keydown', {code, key: code, repeat: false, preventDefault: noop});
    fire('wheel', {deltaY: -100, preventDefault: noop});
    key('Equal');
    assert.equal(zooms.length, 0, 'no zoom standing');
    sitDown(controls, -25);
    fire('wheel', {deltaY: -100, preventDefault: noop});
    key('Equal');
    key('Minus');
    key('Digit0');
    assert.equal(zooms.length, 4, 'four zooms seated');
    assert.ok(zooms[0] < 1 && zooms[1] < 1, 'the wheel forward and + zoom in');
    assert.ok(zooms[2] > 1, '- zooms out');
    assert.equal(zooms[3], Infinity, '0 goes back to the widest view');
});
