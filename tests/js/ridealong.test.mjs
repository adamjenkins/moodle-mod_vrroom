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
const {accumulate, viewpointAt, FOLLOW, VIEW, YEAR_SECONDS} = await import('../../sim/orrery/amd/src/sim.js');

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
