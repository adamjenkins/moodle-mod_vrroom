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
 * Handles in a headset (vrroomruntime_builtin/xrinput with handleholds): a crank taken with the squeeze, one in each hand.
 *
 * Until version 0.2.13 the squeeze never reached a machine's handles: the crank stood still in a headset.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrhandles.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/page.mjs';

const {createXrInput} = await import('../../runtime/builtin/amd/src/xrinput.js');
const {createHolds} = await import('../../runtime/builtin/amd/src/handleholds.js');
const {usable} = await import('../../runtime/builtin/amd/src/handles.js');
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

/**
 * Somebody in a headset with a controller (or tracked hand) on either side, before two cranks.
 *
 * @param {Object} [more] More options of the input.
 * @returns {Object} {values, at(i, place) (the hand goes there), turn(i, yaw, pitch) (rad), send(i, type), input, picked, buzzes}
 */
const visitor = (more = {}) => {
    const values = [0, 0];
    const targets = [];
    const machines = [-0.5, 0.5].map((x, i) => {
        const crank = new THREE.Group();
        crank.position.set(x, 1, -1);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.05), new THREE.MeshBasicMaterial());
        arm.position.x = 0.2;
        crank.add(arm);
        crank.updateMatrixWorld(true);
        targets.push(crank);
        return {handles: usable([{object: crank, param: 'turns', kind: 'turn', axis: [0, 0, 1], step: 1, travel: Math.PI / 6}],
            [{id: 'turns', min: 0, max: 100, step: 1}]), hand: {}, value: () => values[i], set: (index, value) => {
            values[i] = value;
        }};
    });
    const buzzes = [];
    let input = null;
    const holds = createHolds(THREE, {machines: () => machines, click: (handle, holder) => input.pulse(holder)});
    const controllers = [new THREE.Group(), new THREE.Group()];
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    camera.position.set(0, 1.6, 0);
    rig.add(camera);
    const picked = [];
    input = createXrInput(THREE, {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => camera}}, rig, {camera: camera,
        getTargets: () => targets.concat(more.things || []),
        onHandle: (holder, ray, beside, hand) => holds.take(holder, ray, beside, hand),
        onHandleMove: (holder, ray, hand) => holds.move(holder, ray, hand),
        onHandleEnd: (holder) => holds.drop(holder),
        onHandlePoint: (holder, ray) => holds.point(holder, ray),
        inHand: () => holds.held(),
        onGrabStart: (id) => !!picked.push(id), ...more});
    controllers.forEach((controller, i) => controller.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer',
        handedness: i ? 'right' : 'left', gamepad: {axes: [0, 0, 0, 0], buttons: [],
            hapticActuators: [{pulse: (strength, ms) => buzzes.push([i, strength, ms])}]}}}));
    return {values, input, picked, buzzes, at: (i, place) => {
        controllers[i].position.set(...place);
        controllers[i].updateMatrixWorld(true);
        input.update(1 / 72);
    }, turn: (i, yaw, pitch = 0) => controllers[i].rotation.set(pitch, yaw, 0, 'YXZ'),
        send: (i, type) => controllers[i].dispatchEvent({type: type})};
};
const round = (x, deg, r = 0.35) => [x + r * Math.cos(deg * Math.PI / 180), 1 + r * Math.sin(deg * Math.PI / 180), -0.95];

test('The squeeze takes a crank, and the hand turns it', () => {
    const v = visitor();
    v.at(1, round(0.5, 0));
    v.send(1, 'squeezestart');
    for (let deg = 0; deg <= 360; deg += 15) {
        v.at(1, round(0.5, deg));
    }
    assert.equal(v.values[1], 12);
    assert.equal(v.values[0], 0);
    v.send(1, 'squeezeend');
    v.at(1, round(0.5, 90));
    assert.equal(v.values[1], 12);
});

test('One in each hand, at the same time', () => {
    const v = visitor();
    v.at(0, round(-0.5, 0));
    v.at(1, round(0.5, 0));
    v.send(0, 'squeezestart');
    v.send(1, 'squeezestart');
    for (let deg = 0; deg <= 90; deg += 15) {
        v.at(0, round(-0.5, deg));
        v.at(1, round(0.5, 2 * deg));
    }
    assert.deepEqual(v.values, [3, 6]);
    v.send(0, 'squeezeend');
    v.at(1, round(0.5, 210));
    assert.deepEqual(v.values, [3, 7]);
});

test('The trigger is free while the squeeze holds a crank: a reply can be chosen, and nobody jumps', () => {
    const card = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), new THREE.MeshBasicMaterial());
    card.position.set(0, 1, 3);
    card.updateMatrixWorld(true);
    const [chosen, jumps] = [[], []];
    const v = visitor({things: [card], teleportAllowed: () => true, onTeleport: (place) => jumps.push(place),
        onSelect: (object) => {
            chosen.push(object);
            return !!object;
        }});
    v.at(1, round(0.5, 0));
    v.send(1, 'squeezestart');
    // Turned round, the other way, to the card behind.
    v.turn(1, Math.PI);
    v.at(1, [0, 1, 0]);
    v.send(1, 'select');
    assert.deepEqual(chosen, [card]);
    // Down to the floor before one's feet.
    v.turn(1, 0, -Math.PI / 4);
    v.at(1, [0, 1, 1]);
    v.send(1, 'select');
    assert.deepEqual([chosen.length, jumps.length], [2, 0]);
    v.send(1, 'squeezeend');
    v.at(1, [0, 1, 1]);
    v.send(1, 'select');
    assert.equal(jumps.length, 1, 'with a free hand one does');
});

test('What is behind the handle in the hand is what the trigger chooses', () => {
    const card = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), new THREE.MeshBasicMaterial());
    card.name = 'card';
    card.position.set(0.7, 1, -3);
    card.updateMatrixWorld(true);
    const chosen = [];
    const v = visitor({things: [card], onSelect: (object) => !!chosen.push(object ? object.name : null)});
    v.at(1, [0.7, 1, -0.9]);
    v.send(1, 'select');
    assert.deepEqual(chosen, [''], 'an empty hand meets the crank itself');
    v.send(1, 'squeezestart');
    v.at(1, [0.7, 1, -0.9]);
    v.send(1, 'select');
    assert.deepEqual(chosen, ['', 'card']);
});

test('From further away the ray takes it, a little beside the crank too', () => {
    const v = visitor();
    v.at(1, [0.7, 1.045, 1]);
    v.send(1, 'squeezestart');
    v.at(1, [0.5, 1.2, 1]);
    assert.equal(v.values[1], 3);
});

test('It buzzes at each notch, and a controller that goes lets go', () => {
    const v = visitor();
    v.at(1, round(0.5, 0));
    v.send(1, 'squeezestart');
    v.at(1, round(0.5, 32));
    assert.deepEqual(v.buzzes, [[1, 0.3, 20]]);
    v.send(1, 'disconnected');
    v.at(1, round(0.5, 90));
    assert.equal(v.values[1], 1);
});

test('A thing to pick up before the crank is picked up; one with a handle never is', () => {
    const cup = new THREE.Group();
    cup.add(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial()));
    cup.position.set(0.7, 1, 0);
    Object.assign(cup.userData, {vrroomKind: 'grabbable', vrroomItem: 'cup'});
    const room = new THREE.Group();
    room.add(cup);
    room.updateMatrixWorld(true);
    const v = visitor({things: [cup]});
    v.at(1, [0.7, 1, 1]);
    v.send(1, 'squeezestart');
    assert.deepEqual(v.picked, ['cup']);
    v.at(1, [0.5, 1.2, 1]);
    assert.equal(v.values[1], 0);
    v.send(1, 'squeezeend');

    const w = visitor({things: [cup], isWorked: (id) => id === 'cup'});
    room.add(cup);
    cup.position.set(0.7, 1, 0);
    room.updateMatrixWorld(true);
    w.at(1, [0.7, 1, 1]);
    w.send(1, 'squeezestart');
    w.at(1, [0.5, 1.2, 1]);
    assert.equal(w.values[1], 3);
});

test('Taken things and handles are all let go of at the end', () => {
    const v = visitor();
    v.at(1, round(0.5, 0));
    v.send(1, 'squeezestart');
    v.input.releaseAll();
    v.at(1, round(0.5, 90));
    assert.equal(v.values[1], 0);
});
