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
 * Tests of the pace (vrroomruntime_builtin/controls, 0.2.6): R runs (twice walking speed, Shift optional), F flies with
 * walls, then through walls, then lands on the walkable floor below, the HUD button's round is walk, run, fly, fly
 * through walls (the ones the activity allows: movementAllowed(), setAllowedPaces()), a pace not allowed becomes the
 * nearest one that is, and only the visitor's own choices are reported to be remembered.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/pace.test.mjs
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
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {attach, movementAllowed} = await import('../../runtime/builtin/amd/src/controls.js');

/**
 * A walk mesh: a 40 m square floor at y 0 round the origin.
 *
 * @returns {Object} the walk API
 */
const floor = () => {
    const v = [-20, 0, -20, -20, 0, 20, 20, 0, 20, -20, 0, -20, 20, 0, 20, 20, 0, -20];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry));
    return createWalk(THREE, root);
};

/**
 * A wall across x = 0 (from z -20 to 20, 3 m high): an obstacle for walking and flying with walls.
 *
 * @returns {Object} THREE.Mesh
 */
const wall = () => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 3, 40), new THREE.MeshBasicMaterial());
    mesh.position.set(0, 1.5, 0);
    mesh.updateMatrixWorld(true);
    return mesh;
};

/**
 * A visitor on the floor, keyboard only.
 *
 * @param {Object} [opts] {obstacles: THREE.Mesh[], most: the most movement allowed, paces: the paces allowed}
 * @returns {Object} {walker, press(code, shift), hold(code, seconds, shift) → last position, chosen: paces told}
 */
const visitor = (opts = {}) => {
    const listeners = {};
    const canvas = {
        addEventListener: (type, fn) => {
            (listeners['c:' + type] = listeners['c:' + type] || []).push(fn);
        },
        removeEventListener: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        setPointerCapture: noop,
        releasePointerCapture: noop,
        focus: noop,
        style: {},
    };
    window.addEventListener = (type, fn) => {
        (listeners['w:' + type] = listeners['w:' + type] || []).push(fn);
    };
    const walk = floor();
    const chosen = [];
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const walker = attach(camera, canvas, {obstacles: () => opts.obstacles || [], walkmesh: () => walk,
        isRoom: () => true, onPaceChosen: (pace) => chosen.push(pace)});
    walker.setBounds({min: [-20, 0, -20], max: [20, 4, 20]});
    if (opts.most) {
        walker.setAllowedMovement(opts.most);
    }
    if (opts.paces) {
        walker.setAllowedPaces(opts.paces);
    }
    const fire = (type, e) => (listeners[type] || []).forEach((fn) => fn(e));
    const event = (code, shift) => ({code: code, key: code, shiftKey: !!shift, altKey: false, ctrlKey: false,
        metaKey: false, repeat: false, preventDefault: noop});
    const press = (code, shift) => {
        fire('c:keydown', event(code, shift));
        fire('w:keyup', event(code, shift));
    };
    const hold = (code, seconds, shift) => {
        fire('c:keydown', event(code, shift));
        for (let i = 0; i < Math.round(seconds * 60); i++) {
            walker.update(1 / 60);
        }
        fire('w:keyup', event(code, false));
        return walker.getPosition();
    };
    return {walker, press, hold, chosen};
};

// Forward is (-sin yaw, -cos yaw): yaw -90 degrees walks towards +x.
const EAST = -90;

test('walking goes 2.5 m/s, running twice that, and Shift while running faster again', () => {
    const v = visitor();
    v.walker.teleport([-15, 0, 0], EAST);
    const walked = v.hold('KeyW', 1)[0] + 15;
    v.press('KeyR');
    assert.equal(v.walker.getPace(), 'run');
    v.walker.teleport([-15, 0, 0], EAST);
    const ran = v.hold('KeyW', 1)[0] + 15;
    v.walker.teleport([-15, 0, 0], EAST);
    const sprinted = v.hold('KeyW', 1, true)[0] + 15;
    assert.ok(Math.abs(walked - 2.5) < 0.2, 'walked ' + walked);
    assert.ok(Math.abs(ran - 5) < 0.3, 'ran ' + ran);
    assert.ok(sprinted > ran + 1 && sprinted < 8, 'sprinted ' + sprinted);
    v.press('KeyR');
    assert.equal(v.walker.getPace(), 'walk');
    assert.deepEqual(v.chosen, ['run', 'walk']);
});

test('F flies, and a wall stops the flier; F again flies through it; F once more lands on the floor beyond', () => {
    const v = visitor({obstacles: [wall()]});
    v.walker.teleport([-3, 0, 0], EAST);
    const stopped = v.hold('KeyW', 2);
    assert.ok(stopped[0] < 0, 'the walker stopped at the wall: ' + JSON.stringify(stopped));
    v.press('KeyF');
    assert.equal(v.walker.getPace(), 'fly');
    assert.equal(v.walker.getMovement(), 'fly');
    v.hold('Space', 0.5);
    const blocked = v.hold('KeyW', 1.5);
    assert.ok(blocked[0] < 0, 'the wall stopped the flier: ' + JSON.stringify(blocked));
    assert.ok(blocked[1] > 0.5, 'up off the floor: ' + JSON.stringify(blocked));
    v.press('KeyF');
    assert.equal(v.walker.getPace(), 'noclip');
    assert.equal(v.walker.getMovement(), 'noclip');
    const over = v.hold('KeyW', 1.5);
    assert.ok(over[0] > 2, 'flew through the wall: ' + JSON.stringify(over));
    v.press('KeyF');
    assert.equal(v.walker.getPace(), 'walk');
    for (let i = 0; i < 60; i++) {
        v.walker.update(1 / 60);
    }
    const landed = v.walker.getPosition();
    assert.ok(Math.abs(landed[1]) < 0.05, 'on the floor: ' + JSON.stringify(landed));
    assert.ok(landed[0] > 0, 'on the far side of the wall: ' + JSON.stringify(landed));
    assert.deepEqual(v.chosen, ['fly', 'noclip', 'walk']);
});

test('landing from flight goes back to running when the visitor ran before', () => {
    const v = visitor();
    v.press('KeyR');
    v.press('KeyF');
    assert.equal(v.walker.getPace(), 'fly');
    v.press('KeyF');
    assert.equal(v.walker.getPace(), 'noclip');
    v.press('KeyF');
    assert.equal(v.walker.getPace(), 'run');
    // R while running walks; F flies; R while flying lands and runs.
    v.press('KeyR');
    assert.equal(v.walker.getPace(), 'walk');
    v.press('KeyF');
    assert.equal(v.walker.getPace(), 'fly');
    v.press('KeyR');
    assert.equal(v.walker.getPace(), 'run');
});

test('the HUD button goes round walk, run, fly, noclip; without flying allowed, round walk and run, and F does nothing', () => {
    const v = visitor();
    assert.equal(v.walker.cyclePace(), 'run');
    assert.equal(v.walker.cyclePace(), 'fly');
    assert.equal(v.walker.cyclePace(), 'noclip');
    assert.equal(v.walker.cyclePace(), 'walk');
    const w = visitor({most: 'walk'});
    assert.equal(w.walker.cyclePace(), 'run');
    assert.equal(w.walker.cyclePace(), 'walk');
    w.press('KeyF');
    assert.equal(w.walker.getPace(), 'walk');
    assert.deepEqual(w.chosen, ['run', 'walk'], 'a refused fly is not remembered');
    // Flying with walls only (the graph's limit 'fly'): F flies, with walls.
    const x = visitor({most: 'fly'});
    x.press('KeyF');
    assert.equal(x.walker.getMovement(), 'fly');
});

test('setPace (the remembered pace at the start) is not reported as a new choice', () => {
    const v = visitor();
    v.walker.setPace('run');
    v.walker.setPace('fly');
    assert.equal(v.walker.getPace(), 'fly');
    assert.deepEqual(v.chosen, []);
});

test('with some ways off, the HUD button, R and F go round only the ones allowed', () => {
    // No running, no flying through walls.
    const a = visitor({paces: ['walk', 'fly']});
    assert.equal(a.walker.nextPace(), 'fly');
    assert.equal(a.walker.cyclePace(), 'fly');
    assert.equal(a.walker.cyclePace(), 'walk');
    a.press('KeyR');
    assert.equal(a.walker.getPace(), 'walk', 'R does nothing without running');
    a.press('KeyF');
    assert.equal(a.walker.getMovement(), 'fly');
    a.press('KeyF');
    assert.equal(a.walker.getPace(), 'walk', 'F lands after the only flight');
    assert.deepEqual(a.chosen, ['fly', 'walk', 'fly', 'walk']);
    // Flying through walls only: F takes off through walls at once.
    const b = visitor({paces: ['walk', 'run', 'noclip']});
    b.press('KeyF');
    assert.equal(b.walker.getMovement(), 'noclip');
    assert.equal(b.walker.cyclePace(), 'walk');
    assert.equal(b.walker.cyclePace(), 'run');
    assert.equal(b.walker.cyclePace(), 'noclip');
    // Walking only.
    const c = visitor({paces: ['walk']});
    assert.equal(c.walker.cyclePace(), 'walk');
    c.press('KeyF');
    c.press('KeyR');
    assert.equal(c.walker.getPace(), 'walk');
    assert.deepEqual(c.chosen, ['walk']);
});

test('a pace the activity does not allow becomes the nearest one it does', () => {
    const v = visitor({paces: ['walk', 'run', 'fly']});
    assert.equal(v.walker.nearestPace('noclip'), 'fly');
    assert.equal(v.walker.setPace('noclip'), 'fly');
    const w = visitor({paces: ['walk', 'noclip']});
    assert.equal(w.walker.nearestPace('fly'), 'noclip');
    assert.equal(w.walker.nearestPace('run'), 'walk');
    const x = visitor({paces: ['walk', 'run']});
    assert.equal(x.walker.nearestPace('noclip'), 'run');
    assert.equal(x.walker.setPace('fly'), 'run');
    // Flying through walls when the activity stops allowing it: the flier keeps flying, with walls.
    const y = visitor();
    y.walker.setPace('noclip');
    y.walker.setAllowedPaces(['walk', 'fly']);
    assert.equal(y.walker.getMovement(), 'fly');
    // Running kept for landing, then running is turned off: landing walks.
    const z = visitor();
    z.press('KeyR');
    z.press('KeyF');
    z.walker.setAllowedPaces(['walk', 'fly', 'noclip']);
    z.press('KeyF');
    z.press('KeyF');
    assert.equal(z.walker.getPace(), 'walk');
    // Setting the allowed paces is no choice of the visitor's.
    assert.deepEqual(y.chosen, []);
});

test('the launch config gives the ways allowed: the settings, then the graph caps the flights; older configs as before', () => {
    const all = {run: true, fly: true, noclip: true};
    assert.deepEqual(movementAllowed({movement: all}), ['walk', 'run', 'fly', 'noclip']);
    assert.deepEqual(movementAllowed({movement: {run: false, fly: true, noclip: false}}), ['walk', 'fly']);
    assert.deepEqual(movementAllowed({movement: all, graph: {movement: 'fly'}}), ['walk', 'run', 'fly']);
    assert.deepEqual(movementAllowed({movement: all, graph: {movement: 'walk'}}), ['walk', 'run']);
    // Before 0.2.6: allowfly 0 walks and runs; 1 flies both ways; no allowfly, an escape room walks.
    assert.deepEqual(movementAllowed({allowfly: 0}), ['walk', 'run']);
    assert.deepEqual(movementAllowed({allowfly: 1}), ['walk', 'run', 'fly', 'noclip']);
    assert.deepEqual(movementAllowed({template: 'escape'}), ['walk', 'run']);
    assert.deepEqual(movementAllowed(null), ['walk', 'run', 'fly', 'noclip']);
});
