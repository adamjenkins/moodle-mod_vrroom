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
 * Tests of riding along with the orrery's Earth (vrroomruntime_builtin/controls carry with an orbit, contract C3, and
 * vrroomsim_orrery viewpointAt): through a played year the rider stays with the Earth, looks round it by dragging and
 * comes nearer by the wheel; free flight hands back.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/ridealong.test.mjs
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
const {accumulate, viewpointAt, FOLLOW, VIEW, YEAR_SECONDS, DAY_SECONDS, PINLOCK} = await import('../../sim/orrery/amd/src/sim.js');

/**
 * Controls on a stub canvas in a fly-only room, with a way to fire its events.
 *
 * @returns {Object} {controls, camera, fire(type, event)}
 */
const rider = () => {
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
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const controls = attach(camera, canvas, {obstacles: () => [], walkmesh: () => null, isRoom: () => true,
        flyOnly: true});
    return {controls, camera, fire: (type, e) => (listeners[type] || []).forEach((fn) => fn(e))};
};

const eyes = (camera) => {
    camera.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    camera.getWorldPosition(v);
    return [v.x, v.y, v.z];
};
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const ahead = (camera) => {
    const v = new THREE.Vector3();
    camera.getWorldDirection(v);
    return [v.x, v.y, v.z];
};

test('Riding with the Earth through a played year: carried along, looking round by drag, nearer by the wheel', () => {
    const {controls, camera, fire} = rider();
    const values = [1, VIEW.year, 1, 35.7, 2, 139.7, FOLLOW.rideEarth, 0];
    let acc = [0, 0];
    const frame = () => {
        const vp = viewpointAt(acc, values);
        controls.carry(vp.position, vp.look, null, {orbit: vp.anchor});
        controls.update(1 / 60);
        return vp;
    };
    // The ride starts where the view put it, facing the Earth.
    let vp = frame();
    const start = gap(eyes(camera), vp.anchor);
    assert.ok(Math.abs(start - gap(vp.position, vp.anchor)) < 1e-6, 'starts where the view puts it');
    const toEarth = vp.anchor.map((c, i) => c - eyes(camera)[i]);
    const facing = ahead(camera);
    assert.ok(facing.reduce((t, c, i) => t + c * toEarth[i], 0) / start > 0.999, 'facing the Earth');
    // Drag to look round: the view turns and the eyes go round the Earth, still facing it, the same distance away.
    fire('pointerdown', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 300});
    for (let x = 400; x <= 700; x += 10) {
        fire('pointermove', {pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 300});
    }
    fire('pointerup', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 700, clientY: 300});
    vp = frame();
    const turned = ahead(camera);
    assert.ok(turned.reduce((t, c, i) => t + c * facing[i], 0) < 0.9, 'the view turned');
    const now = vp.anchor.map((c, i) => c - eyes(camera)[i]);
    assert.ok(turned.reduce((t, c, i) => t + c * now[i], 0) / gap(eyes(camera), vp.anchor) > 0.999, 'still facing it');
    near(gap(eyes(camera), vp.anchor), start, 1e-6, 'the same distance');
    // The wheel brings the rider nearer.
    fire('wheel', {deltaY: -400, preventDefault: noop});
    vp = frame();
    const nearer = gap(eyes(camera), vp.anchor);
    assert.ok(nearer < start * 0.8, `nearer: ${nearer} from ${start}`);
    // Play a year (60 s of the clock) a frame at a time: the rider never leaves the Earth.
    let worst = 0;
    for (let i = 0; i < YEAR_SECONDS * 60; i++) {
        acc = accumulate(acc, values, 1 / 60);
        vp = frame();
        worst = Math.max(worst, Math.abs(gap(eyes(camera), vp.anchor) - nearer));
    }
    assert.ok(worst < 1e-6, `kept with the Earth all year (worst ${worst} m)`);
    // Free flight hands back where the ride left off.
    const last = eyes(camera);
    controls.carry(null);
    controls.update(1 / 60);
    assert.equal(controls.isCarried(), false);
    assert.ok(gap(eyes(camera), last) < 0.05, 'handed back where it was');
});

test('From the pin: the view is held to the sky (or the Earth) through a played day, the drag turns it and stays turned', () => {
    const {controls, camera, fire} = rider();
    const values = [173, VIEW.day, 1, 35.7, 2, 139.7, FOLLOW.pin, 0, PINLOCK.sky];
    let acc = [0, 0.05];
    const frame = () => {
        const vp = viewpointAt(acc, values);
        controls.carry(vp.position, vp.look, vp.up, {body: vp.body});
        controls.update(1 / 60);
        return vp;
    };
    const quat = () => camera.getWorldQuaternion(new THREE.Quaternion());
    const turnOf = (vp) => new THREE.Quaternion(...vp.body.turn);
    // Where the eyes are on the Earth (in its own frame).
    const onEarth = (vp) => new THREE.Vector3(...eyes(camera)).sub(new THREE.Vector3(...vp.body.centre))
        .applyQuaternion(turnOf(vp).invert());
    // The start: where the pin's view puts the eyes, facing its look.
    let vp = frame();
    assert.ok(gap(eyes(camera), vp.position) < 1e-6, 'starts where the view puts it');
    const toLook = vp.look.map((c, i) => c - vp.position[i]);
    assert.ok(ahead(camera).reduce((t, c, i) => t + c * toLook[i], 0) / Math.hypot(...toLook) > 0.9999, 'facing it');
    const start = quat();
    const foot = onEarth(vp);
    // A played day (20 s) locked to the sky: the view's turn in the room never changes; the eyes stay on the ground.
    let worst = 0;
    let drift = 0;
    for (let i = 0; i < DAY_SECONDS * 60; i++) {
        acc = accumulate(acc, values, 1 / 60);
        vp = frame();
        worst = Math.max(worst, start.angleTo(quat()));
        drift = Math.max(drift, onEarth(vp).distanceTo(foot));
    }
    assert.ok(worst < 1e-6, `held to the sky all day (worst ${worst} rad)`);
    assert.ok(drift < 1e-6, `the eyes stay on the ground where they stood (worst ${drift} m)`);
    // Drag to look round: the view turns, and stays turned while it plays.
    const before = ahead(camera);
    fire('pointerdown', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 400, clientY: 300});
    for (let x = 400; x <= 600; x += 10) {
        fire('pointermove', {pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 260});
    }
    fire('pointerup', {pointerId: 1, pointerType: 'mouse', button: 0, clientX: 600, clientY: 260});
    vp = frame();
    const dragged = quat();
    assert.ok(ahead(camera).reduce((t, c, i) => t + c * before[i], 0) < 0.95, 'the drag turned the view');
    for (let i = 0; i < 120; i++) {
        acc = accumulate(acc, values, 1 / 60);
        vp = frame();
    }
    assert.ok(dragged.angleTo(quat()) < 1e-6, 'the dragged view stays as it was while it plays');
    // Lock to the Earth: no jump at the switch; then the view turns with the Earth, the same as it does.
    const atSwitch = quat();
    values[8] = PINLOCK.earth;
    vp = frame();
    assert.ok(atSwitch.angleTo(quat()) < 1e-6, 'no jump when the lock changes');
    const earthFrom = turnOf(vp);
    const inEarth = earthFrom.clone().invert().multiply(quat());
    let held = 0;
    for (let i = 0; i < DAY_SECONDS * 15; i++) {
        acc = accumulate(acc, values, 1 / 60);
        vp = frame();
        held = Math.max(held, inEarth.angleTo(turnOf(vp).invert().multiply(quat())));
    }
    assert.ok(held < 1e-6, `turned with the Earth (worst ${held} rad)`);
    near(atSwitch.angleTo(quat()) * 180 / Math.PI, earthFrom.angleTo(turnOf(vp)) * 180 / Math.PI, 1e-6,
        'the view turned as far as the Earth');
    assert.ok(atSwitch.angleTo(quat()) * 180 / Math.PI > 80, 'a quarter of a day: about 90 degrees');
    // Back to the sky: no jump, and held still again.
    const again = quat();
    values[8] = PINLOCK.sky;
    vp = frame();
    assert.ok(again.angleTo(quat()) < 1e-6, 'no jump back to the sky');
    acc = accumulate(acc, values, 2);
    vp = frame();
    assert.ok(again.angleTo(quat()) < 1e-6, 'held to the sky again');
    // Free flight hands back facing the same way, upright.
    const facing = ahead(camera);
    controls.carry(null);
    controls.update(1 / 60);
    const flat = (v) => [v[0], 0, v[2]].map((c) => c / Math.hypot(v[0], v[2]));
    assert.ok(flat(ahead(camera)).reduce((t, c, i) => t + c * flat(facing)[i], 0) > 0.999, 'handed back facing the same way');
});

/**
 * Within a tolerance.
 *
 * @param {number} actual
 * @param {number} expected
 * @param {number} within
 * @param {string} what
 */
function near(actual, expected, within, what) {
    assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual} is not within ${within} of ${expected}`);
}
