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
 * The board with the bag and Exit in a headset (xrwrist.js): on the left wrist with both controllers; with one hand only, where
 * that hand can point at it, for a controller cannot point at what it carries itself.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrwrist.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
const context = new Proxy({}, {get: (target, key) => (key === 'measureText' ? (text) => ({width: text.length * 16})
    : target[key] || noop), set: () => true});
globalThis.document = {createElement: () => ({getContext: () => context, width: 0, height: 0})};
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createXrInput} = await import('../../runtime/builtin/amd/src/xrinput.js');
const {createWristPanel} = await import('../../runtime/builtin/amd/src/xr.js');
const {createWristHolder} = await import('../../runtime/builtin/amd/src/xrwrist.js');

/**
 * A visitor with a headset on, somewhere in a room and turned.
 *
 * @returns {Object}
 */
const visitor = () => {
    const controllers = [new THREE.Group(), new THREE.Group()];
    const grips = [new THREE.Group(), new THREE.Group()];
    const hands = [new THREE.Group(), new THREE.Group()];
    const renderer = {xr: {getController: (i) => controllers[i], getControllerGrip: (i) => grips[i], getHand: (i) => hands[i],
        getCamera: () => new THREE.PerspectiveCamera()}};
    const world = new THREE.Group();
    const rig = new THREE.Group();
    world.add(rig);
    rig.position.set(3, 0, -2);
    rig.rotation.y = 1;
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0.2, 1.6, 0.1);
    rig.add(camera, ...grips);
    const pressed = [];
    const wrist = createWristPanel(THREE, {exitlabel: 'Exit', bag: true});
    const input = createXrInput(THREE, renderer, rig, {camera: camera, getTargets: () => wrist.getTargets(), getBlockers: () => [],
        bounds: null, teleportAllowed: () => false, onSelect: (object) => {
            pressed.push(object.userData.vrroomWristAction);
            return true;
        }});
    const holder = createWristHolder(THREE, {rig: rig, camera: camera, board: wrist.object, hands: () => input.getHands()});
    const v = {rig, camera, grips, wrist, holder, pressed,
        connect: (i, handedness, mode = 'tracked-pointer') => {
            controllers[i].dispatchEvent({type: 'connected', data: {handedness: handedness, targetRayMode: mode}});
            v.frame();
        },
        disconnect: (i) => {
            controllers[i].dispatchEvent({type: 'disconnected'});
            v.frame();
        },
        // A hand without a controller, as three.js has it: joints that are seen, and no grip.
        bare: (i, handedness) => {
            const wristjoint = new THREE.Group();
            wristjoint.position.set(i ? 0.3 : -0.1, 1.1, -0.3);
            hands[i].joints = {wrist: wristjoint};
            hands[i].add(wristjoint);
            grips[i].visible = false;
            controllers[i].dispatchEvent({type: 'connected', data: {handedness: handedness, targetRayMode: 'tracked-pointer',
                hand: new Map(), gripSpace: {}}});
            return hands[i];
        },
        frame: () => {
            holder.update(1 / 30);
            world.updateMatrixWorld(true);
        },
        at: (object) => object.getWorldPosition(new THREE.Vector3()),
        // The hand at the hip points at a button and pulls the trigger.
        press: (i, action, hip) => {
            const button = wrist.getTargets().find((mesh) => mesh.userData.vrroomWristAction === action);
            assert.ok(button, 'the board is somewhere');
            // (A controller is in the rig; its ray leaves it backwards for lookAt().)
            controllers[i].position.set(...hip);
            controllers[i].lookAt(v.at(controllers[i]).multiplyScalar(2).sub(v.at(button)));
            controllers[i].updateMatrixWorld(true);
            controllers[i].dispatchEvent({type: 'select'});
        }};
    return v;
};
const hip = (side) => [0.2 + side * 0.25, 1.1, -0.15];

test('With both controllers the board is on the left wrist, whichever came first', () => {
    const v = visitor();
    v.connect(0, 'right');
    v.connect(1, 'left');
    assert.equal(v.wrist.object.parent, v.grips[1]);
    assert.deepEqual(v.wrist.object.position.toArray(), [0, 0.06, 0.06]);
});

test('bug: with one hand only, right or left, that hand reaches the notes and Exit', () => {
    [['right', 1], ['left', -1]].forEach(([handedness, side]) => {
        const v = visitor();
        v.connect(0, handedness);
        v.press(0, 'bag', hip(side));
        v.press(0, 'exit', hip(side));
        assert.deepEqual(v.pressed, ['bag', 'exit'], handedness);
        assert.notEqual(v.wrist.object.parent, v.grips[0], 'not on the hand that points');
    });
});

test('It hangs low before the visitor, turned to them, comes along when they walk or turn, and stays while they look at it', () => {
    const v = visitor();
    v.connect(0, 'right');
    const seen = () => v.camera.worldToLocal(v.at(v.wrist.object));
    const [x, y, z] = seen().toArray();
    assert.ok(z < -0.3 && y < -0.25 && x < 0, 'ahead, under the view, away from the right hand');
    assert.ok(Math.hypot(x, y, z) < 0.9, 'near enough to read');
    const facing = new THREE.Vector3(0, 0, 1).transformDirection(v.wrist.object.matrixWorld);
    assert.ok(facing.dot(v.at(v.camera).sub(v.at(v.wrist.object)).normalize()) > 0.99);
    const before = v.at(v.wrist.object);
    v.camera.rotation.set(-0.5, 0.45, 0, 'YXZ');
    v.frame();
    assert.ok(v.at(v.wrist.object).distanceTo(before) < 1e-6, 'looked at');
    v.camera.rotation.set(0, 2.5, 0, 'YXZ');
    v.frame();
    assert.ok(seen().z < -0.3, 'turned round');
    v.camera.position.x += 2;
    v.frame();
    assert.ok(seen().z < -0.3 && Math.abs(seen().x) < 0.5, 'walked');
});

test('A controller that goes or comes back moves the board; a pinch in passing does not', () => {
    const v = visitor();
    v.frame();
    assert.equal(v.wrist.object.parent, v.rig, 'nobody\'s hand: before the visitor');
    v.connect(0, 'left', 'transient-pointer');
    assert.equal(v.wrist.object.parent, v.rig);
    v.disconnect(0);
    v.connect(0, 'left');
    v.connect(1, 'right');
    assert.equal(v.wrist.object.parent, v.grips[0]);
    v.disconnect(0);
    assert.equal(v.wrist.object.parent, v.rig);
    v.connect(0, 'left');
    assert.equal(v.wrist.object.parent, v.grips[0]);
    assert.deepEqual([v.wrist.object.scale.x, v.wrist.object.position.y], [1, 0.06]);
});

test('bug: a visitor with bare hands sees the board too: on the left hand while the headset sees that hand, else before them', () => {
    const v = visitor();
    const hands = [0, 1].map((i) => v.bare(i, i ? 'right' : 'left'));
    v.frame();
    const isSeen = (object) => !object || (object.visible && isSeen(object.parent));
    const wristAt = v.at(hands[0].joints.wrist);
    assert.ok(isSeen(v.wrist.object), 'it is drawn');
    assert.ok(v.at(v.wrist.object).distanceTo(wristAt) < 0.15, 'on the left hand');
    // However the hand is rolled, it is turned to the eyes.
    hands[0].joints.wrist.rotation.z = 2;
    v.frame();
    const faces = v.wrist.object.getWorldDirection(new THREE.Vector3());
    assert.ok(faces.dot(v.at(v.camera).sub(v.at(v.wrist.object)).normalize()) > 0.99);
    // The headset loses the hand.
    hands[0].joints.wrist.visible = false;
    for (let i = 0; i < 40; i++) {
        v.frame();
    }
    assert.ok(isSeen(v.wrist.object), 'and drawn still');
    assert.equal(v.wrist.object.parent, v.rig);
});
