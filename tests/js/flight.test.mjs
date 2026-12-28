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
 * Flying as a room sets it (vrroomruntime_builtin/flight): its speed, whether one may, how high through walls, and beginning
 * in the air; on a screen (controls.js), in a headset (xrinput.js) and as the others see it (live/interpolation.js). A room
 * that says nothing is flown in as before: 5 m/s, half as fast again with Shift, from -5 to 100 m through walls.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/flight.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createXrInput} = await import('../../runtime/builtin/amd/src/xrinput.js');
const {createInterpolator} = await import('../../runtime/builtin/amd/src/live/interpolation.js');
const {airPlace, flightHeights, roomFlight, snapSpeed} = await import('../../runtime/builtin/amd/src/flight.js');

const BOUNDS = {min: [-1000, 0, -1000], max: [1000, 300, 1000]};
const near = (actual, expected, within, what) => assert.ok(Math.abs(actual - expected) <= within, `${what}: ${actual}`);

/**
 * A visitor at a keyboard in a wide room.
 *
 * @param {Object|null} flight The room's key.
 * @param {string[]} [paces] What the activity allows.
 * @returns {Object} {walker, hold(code, seconds, shift) → metres gone}
 */
const visitor = (flight, paces = ['walk', 'run', 'fly', 'noclip']) => {
    const listeners = {};
    const listen = (type, fn) => {
        (listeners[type] = listeners[type] || []).push(fn);
    };
    const canvas = {addEventListener: (type, fn) => listen('c:' + type, fn), removeEventListener: noop, focus: noop, style: {},
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}), setPointerCapture: noop,
        releasePointerCapture: noop};
    window.addEventListener = (type, fn) => listen('w:' + type, fn);
    const walker = attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), canvas, {obstacles: () => [], isRoom: () => true});
    walker.setBounds(BOUNDS);
    walker.setAllowedPaces(paces);
    walker.setFlight(roomFlight({flight: flight}));
    const fire = (type, code, shift) => (listeners[type] || []).forEach((fn) => fn({code: code, key: code, shiftKey: !!shift,
        altKey: false, ctrlKey: false, metaKey: false, repeat: false, preventDefault: noop}));
    const hold = (code, seconds, shift) => {
        const from = new THREE.Vector3(...walker.getPosition());
        fire('c:keydown', code, shift);
        for (let i = 0; i < Math.round(seconds * 60); i++) {
            walker.update(1 / 60);
        }
        fire('w:keyup', code, false);
        walker.update(1 / 60);
        return from.distanceTo(new THREE.Vector3(...walker.getPosition()));
    };
    return {walker, hold};
};

test('a room that says nothing is flown in as before', () => {
    const v = visitor(null);
    v.walker.setMovement('noclip');
    near(v.hold('KeyW', 1), 5, 0.1, 'at once at full speed');
    near(v.hold('KeyW', 1, true), 7.5, 0.15, 'with Shift');
    v.hold('Space', 30);
    assert.equal(v.walker.getPosition()[1], 100);
    v.hold('KeyC', 30);
    assert.equal(v.walker.getPosition()[1], -5);
    assert.deepEqual(flightHeights(false, BOUNDS, roomFlight(null)), [-2, 350]);
});

test('a fast room: the speed grows, stops at once and starts anew', () => {
    const v = visitor({speed: 30});
    v.walker.setMovement('noclip');
    near(v.hold('KeyW', 1), 17.5, 0.5, 'the first second, from 5 to 30 m/s');
    near(v.hold('KeyW', 2), 47.5, 0.8, 'anew, then at full speed');
    near(v.hold('KeyW', 0.1), 0.6, 0.15, 'slow again at first');
});

test('through walls as high as the bounds say', () => {
    const v = visitor({speed: 100, ceiling: 'bounds'});
    v.walker.setMovement('noclip');
    v.hold('Space', 8);
    assert.equal(v.walker.getPosition()[1], 350);
    v.hold('KeyC', 8);
    assert.equal(v.walker.getPosition()[1], -5);
});

test('no flying in a room that does not allow it; nothing is allowed that the activity does not', () => {
    const v = visitor({allow: false});
    assert.equal(v.walker.setMovement('fly'), 'walk');
    assert.equal(v.walker.setPace('noclip'), 'run');
    assert.deepEqual(v.walker.getAllowedMovement(), ['walk']);
    assert.equal(v.walker.nextMovement(), 'walk');
    assert.equal(v.walker.startInAir({position: [0, 40, 0], yaw: 0, pitch: 0}), false);
    v.walker.setFlight(roomFlight(null));
    assert.equal(v.walker.setMovement('fly'), 'fly', 'in the next room');
    v.walker.setFlight(roomFlight({flight: {allow: false}}));
    assert.equal(v.walker.getMovement(), 'walk');

    const w = visitor({allow: true, start: 40}, ['walk', 'run']);
    assert.equal(w.walker.setMovement('fly'), 'walk');
    assert.equal(w.walker.startInAir({position: [0, 40, 0], yaw: 0, pitch: 0}), false);
    assert.equal(w.walker.getPosition()[1], 0);
});

test('beginning in the air: at a height, or at the opening view, looking where it looks', () => {
    const spot = {position: [3, 1, 4], yaw: 30};
    assert.equal(airPlace(roomFlight(null), null, spot, 1.6), null);
    assert.equal(airPlace(roomFlight({flight: {start: 'view'}}), null, spot, 1.6), null, 'no view: on the ground');
    assert.deepEqual(airPlace(roomFlight({flight: {start: 60}}), null, spot, 1.6), {position: [3, 61, 4], yaw: 30, pitch: 0});
    const place = airPlace(roomFlight({flight: {start: 'view'}}), {position: [0, 80, 0], look: [100, -20, 0]}, spot, 1.6);
    near(place.position[1], 78.4, 1e-9, 'the feet');
    near(place.yaw, -90, 1e-9, 'yaw');
    near(place.pitch, -45, 1e-9, 'pitch');

    const v = visitor({start: 'view'});
    assert.equal(v.walker.startInAir(place), true);
    assert.equal(v.walker.getMovement(), 'fly');
    near(v.walker.getYaw(), -90, 1e-6, 'yaw');
    near(v.walker.getPitch(), -45, 1e-6, 'pitch');
    const through = visitor({start: 60}, ['walk', 'noclip']);
    assert.equal(through.walker.startInAir(place), true);
    assert.equal(through.walker.getMovement(), 'noclip', 'the flight there is');
});

/**
 * Somebody in a headset with the right thumbstick in hand.
 *
 * @param {Object|null} flight The room's key.
 * @param {boolean} [calm] They want less movement.
 * @returns {Object} {input, push(seconds, pressed) → metres gone, rig}
 */
const wearer = (flight, calm = false) => {
    const controllers = [new THREE.Group(), new THREE.Group()];
    const renderer = {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => new THREE.PerspectiveCamera()}};
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    camera.position.set(0, 1.6, 0);
    rig.add(camera);
    const input = createXrInput(THREE, renderer, rig, {camera: camera, getTargets: () => [], getBlockers: () => [],
        bounds: () => BOUNDS, teleportAllowed: () => true, movement: () => 'noclip', reducedMotion: () => calm,
        flight: () => roomFlight({flight: flight})});
    const gamepad = {axes: [0, 0, 0, 0], buttons: [0, 1, 2, 3, 4, 5].map(() => ({pressed: false}))};
    controllers[0].dispatchEvent({type: 'connected', data: {handedness: 'right', targetRayMode: 'tracked-pointer',
        gamepad: gamepad}});
    const push = (seconds, pressed = false) => {
        const from = rig.position.clone();
        gamepad.axes[3] = -1;
        gamepad.buttons[3].pressed = pressed;
        for (let i = 0; i < Math.round(seconds * 72); i++) {
            input.update(1 / 72);
        }
        return from.distanceTo(rig.position);
    };
    const letGo = () => {
        gamepad.axes[3] = 0;
        input.update(1 / 72);
    };
    return {input, push, letGo, rig};
};

test('in a headset: as before without the key, a slower growth with it, and dimmed only while faster than usual', () => {
    const usual = wearer(null);
    near(usual.push(1), 5, 0.1, 'usual');
    near(usual.push(1, true), 7.5, 0.15, 'usual, pressed');
    assert.equal(usual.input.isFast(), false);

    const fast = wearer({speed: 35});
    near(fast.push(3), 60, 1, 'from 5 to 35 m/s in three seconds');
    assert.equal(fast.input.isFast(), true);
    near(fast.push(1), 35, 0.5, 'full speed');
    fast.letGo();
    assert.equal(fast.input.isFast(), false);
});

test('somebody who wants less movement flies at the usual speed until they press the stick', () => {
    const calm = wearer({speed: 35}, true);
    near(calm.push(2), 10, 0.2, 'usual');
    assert.equal(calm.input.isFast(), false);
    calm.push(3, true);
    near(calm.push(1, true), 35, 0.5, 'pressed');
});

test('the others glide at the speeds of the room, and jump beyond them', () => {
    const sample = (seq, ts, x) => ({seq: seq, ts: ts, h: [x, 1.6, 0, 0, 0, 0, 1]});
    const jumps = (metres, flying, flight) => {
        const interp = createInterpolator({delay: 0, snapspeed: () => snapSpeed(flying, roomFlight({flight: flight}))});
        interp.push(sample(1, 0, 0), 0);
        interp.push(sample(2, 100, metres), 100);
        return interp.sample(50).snap;
    };
    assert.equal(jumps(0.75, true, null), false);
    assert.equal(jumps(0.85, true, null), true);
    assert.equal(jumps(5.9, true, {speed: 40}), false);
    assert.equal(jumps(7, true, {speed: 40}), true);
    assert.equal(jumps(2, false, {speed: 40}), true, 'on foot as before');
});
