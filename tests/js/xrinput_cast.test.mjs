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
 * Tests of what the headset's controller rays test each frame (vrroomruntime_builtin/xrinput): the pick targets every
 * frame, the room model (getBlockers) only on select and for the headroom of a new landing point. Testing every
 * triangle of the room each frame dropped frames in a headset (FLICKER-2026-11-23, fixed in 82db494).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrinput_cast.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as input from '../../runtime/builtin/amd/src/xrinput.js';

const {createXrInput} = input;
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

/**
 * A mesh that counts how often a ray tests it.
 *
 * @param {Object} geometry THREE.BufferGeometry.
 * @returns {Object} THREE.Mesh with userData.tests
 */
const counted = (geometry) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    mesh.userData.tests = 0;
    const raycast = mesh.raycast.bind(mesh);
    mesh.raycast = (raycaster, hits) => {
        mesh.userData.tests++;
        raycast(raycaster, hits);
    };
    return mesh;
};

/**
 * A renderer stand-in with an XR manager that hands out controller, grip and hand groups.
 *
 * @returns {Object}
 */
const fakeRenderer = () => {
    const controllers = [new THREE.Group(), new THREE.Group()];
    return {
        controllers: controllers,
        xr: {
            getController: (i) => controllers[i],
            getControllerGrip: () => new THREE.Group(),
            getHand: () => new THREE.Group(),
            getCamera: () => new THREE.PerspectiveCamera(),
        },
    };
};

test('each frame the rays test the pick targets, never the room model; select tests the room once', () => {
    const renderer = fakeRenderer();
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    camera.position.set(0, 1.6, 0);
    rig.add(camera);

    // The room: a box 20 m square round the player, seen from inside.
    const room = counted(new THREE.BoxGeometry(20, 3, 20));
    room.material.side = THREE.DoubleSide;
    room.position.set(0, 1.5, 0);
    room.updateMatrixWorld(true);
    // An item to point at, off to the side, so the ray misses it and the teleport arc is drawn.
    const item = counted(new THREE.BoxGeometry(0.3, 0.3, 0.3));
    item.position.set(5, 1, 5);
    item.updateMatrixWorld(true);

    const selected = [];
    const input = createXrInput(THREE, renderer, rig, {
        camera: camera,
        getTargets: () => [item],
        getBlockers: () => [room],
        bounds: () => ({min: [-10, 0, -10], max: [10, 3, 10]}),
        teleportAllowed: () => true,
        onSelect: (object) => {
            selected.push(object);
            return true;
        },
    });

    // The right controller at the hip, pointing ahead and 30° down.
    const right = renderer.controllers[0];
    right.position.set(0.2, 1.1, -0.2);
    right.rotation.set(-Math.PI / 6, 0, 0);
    right.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right',
        gamepad: {axes: [0, 0, 0, 0], buttons: []}}});

    const frames = 120;
    for (let i = 0; i < frames; i++) {
        input.update(1 / 72);
    }
    assert.ok(item.userData.tests >= frames, `the pick target was tested each frame (${item.userData.tests} of ${frames})`);
    assert.ok(room.userData.tests <= 1, `the room model was tested ${room.userData.tests} times in ${frames} frames`);

    const before = room.userData.tests;
    right.dispatchEvent({type: 'select'});
    assert.equal(room.userData.tests, before + 1, 'select tests the room model once, so a wall stops the ray');
    assert.equal(selected.length, 1);
    input.dispose();
});

test('a ray goes through what is cut away and into what is see-through', () => {
    const renderer = fakeRenderer();
    const exhibit = new THREE.Group();
    const block = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    const piston = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshBasicMaterial());
    exhibit.add(block, piston);
    exhibit.position.set(0, 1, -2);
    exhibit.updateMatrixWorld(true);
    let pointed = [];
    const input = createXrInput(THREE, renderer, new THREE.Group(), {getTargets: () => [exhibit], getBlockers: () => [],
        teleportAllowed: () => false, onPoint: (objects) => {
            pointed = objects;
        }});
    const right = renderer.controllers[0];
    right.position.set(0, 1, 0);
    right.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right',
        gamepad: {axes: [0, 0, 0, 0], buttons: []}}});
    const met = () => {
        input.update(1 / 72);
        return pointed.filter(Boolean).map((o) => (o === piston ? 'piston' : 'block'));
    };
    assert.deepEqual(met(), ['block']);
    block.material.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 0, -1), -2)];
    assert.deepEqual(met(), ['piston']);
    block.material.clippingPlanes = [];
    block.userData.vrroomXray = true;
    assert.deepEqual(met(), ['piston']);
    input.dispose();
});

test('The dot has a dark rim, so it shows on a white panel too, and the room is told what each ray points at', () => {
    const renderer = fakeRenderer();
    const rig = new THREE.Group();
    const button = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.1), new THREE.MeshBasicMaterial());
    button.position.set(0, 1, -2);
    button.updateMatrixWorld(true);
    let pointed = null;
    const input = createXrInput(THREE, renderer, rig, {getTargets: () => [button], getBlockers: () => [],
        teleportAllowed: () => false, onPoint: (objects) => {
            pointed = objects;
        }});
    const right = renderer.controllers[0];
    right.position.set(0, 1, 0);
    right.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right'}});
    input.update(1 / 72);
    const dot = right.getObjectByName('vrroom-xr-reticle');
    assert.ok(dot.visible);
    const luma = (mesh) => mesh.material.color.r + mesh.material.color.g + mesh.material.color.b;
    const rim = dot.children.find((mesh) => mesh.isMesh && luma(mesh) < 0.3);
    assert.ok(rim, 'a dark ring round the white one');
    const wide = (mesh) => mesh.geometry.parameters.outerRadius;
    assert.ok(wide(rim) > wide(dot) && rim.renderOrder > 1001 && rim.renderOrder < dot.renderOrder);
    assert.deepEqual(pointed, [button]);
    assert.equal(dot.scale.x, 1);
    // On the card of the other hand it is as small in the view as on a panel across the room.
    button.position.set(0, 1, -0.3);
    button.updateMatrixWorld(true);
    input.update(1 / 72);
    assert.ok(wide(dot) * dot.scale.x < 0.006, `${wide(dot) * dot.scale.x} m`);
    right.rotation.set(0, Math.PI, 0);
    input.update(1 / 72);
    assert.deepEqual(pointed, []);
    input.dispose();
});

test('bug: a thing that is only there to be seen (the light in a doorway) does not stop the jump behind it, nor show a dot', () => {
    const renderer = fakeRenderer();
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    camera.position.set(0, 1.6, 0);
    rig.add(camera);
    const thing = (z) => {
        const group = new THREE.Group();
        group.add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.05), new THREE.MeshBasicMaterial()));
        group.position.set(0, 1.1, z);
        group.updateMatrixWorld(true);
        return group;
    };
    const light = thing(-1.4);
    const door = thing(-1.4);
    const at = {targets: [light], scenery: [light]};
    const jumps = [];
    const selected = [];
    const input = createXrInput(THREE, renderer, rig, {camera: camera, getTargets: () => at.targets, scenery: () => at.scenery,
        getBlockers: () => [], bounds: () => ({min: [-10, 0, -10], max: [10, 3, 10]}), teleportAllowed: () => true,
        onTeleport: (point) => jumps.push(point), onSelect: (object) => {
            selected.push(object);
            return !!object;
        }});
    const right = renderer.controllers[0];
    right.position.set(0, 1.2, 0);
    right.rotation.set(-Math.PI / 4, 0, 0);
    right.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right'}});
    input.update(1 / 72);
    assert.equal(right.getObjectByName('vrroom-xr-reticle').visible, false, 'no dot on it');
    right.dispatchEvent({type: 'select'});
    assert.equal(jumps.length, 1, 'one jumps');
    // What can be used still takes the ray, also right behind the light.
    at.targets = [light, door];
    door.position.z = -1.5;
    door.updateMatrixWorld(true);
    right.rotation.set(0, 0, 0);
    input.update(1 / 72);
    right.dispatchEvent({type: 'select'});
    assert.equal(selected.pop(), door.children[0]);
    assert.equal(jumps.length, 1);
    input.dispose();
});

test('only to be seen: a model no task, no rule\'s cause and no talk asks about; a rule that shows, hides or lights it does not count', () => {
    const scenery = typeof input.sceneryOf === 'function' ? input.sceneryOf : () => [];
    const model = (id, more = {}) => ({id: id, kind: 'model', ...more});
    const doc = {interactables: [model('light'), model('sheet'), model('wire'), model('book'), model('box', {opens: 'info'}),
        model('ball', {physics: {mass: 1}}), {id: 'info', kind: 'hotspot'}, model('asked')],
    characters: [{id: 'kuba', dialogue: {lines: {hello: {text: 'Look.', point: 'light', replies: [{text: 'Yes', when: {object: 'asked'}}]}}}},
        {id: 'walker', routine: {kind: 'patrol', points: [[0, 0, 0], [1, 0, 0]], stops: [{do: 'reach', look: 'light'}]}}]};
    const graph = {hidden: ['light'], objectives: [{id: 'q', type: 'interact', target: 'sheet'}],
        rules: [{id: 'r', on: {on: 'objective_completed', objective: 'q'}, actions: [{do: 'show', target: 'light'}, {do: 'hide', target: 'sheet'}]},
            {id: 's', on: {on: 'event', verb: 'interacted', type: 'object', id: 'wire'}, actions: []}]};
    assert.deepEqual(scenery(doc, graph), ['light', 'book']);
});

test('bug: who has really turned round or stepped aside is put where the next room says all the same, facing its way', () => {
    const renderer = fakeRenderer();
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    rig.add(camera);
    // What three.js does before each picture: the headset's own place and turn go onto the camera.
    const worn = () => {
        camera.position.set(0.5, 1.65, 0.3);
        camera.rotation.set(-0.1, 3, 0, 'YXZ');
        rig.updateMatrixWorld(true);
    };
    const input = createXrInput(THREE, renderer, rig, {camera: camera, getTargets: () => [], getBlockers: () => []});
    worn();
    input.update(1 / 72);
    // The next room is made ready: controls.js setBounds() puts rig and camera as on a screen (apply()).
    rig.position.set(1, 0, 1);
    rig.rotation.set(0, 0, 0);
    camera.position.set(0, 1.6, 0);
    camera.rotation.set(0, 0, 0, 'YXZ');
    rig.updateMatrixWorld(true);
    input.moveHeadTo([2, 0, -0.1], -16);
    worn();
    const head = camera.getWorldPosition(new THREE.Vector3());
    const dir = camera.getWorldDirection(new THREE.Vector3());
    assert.ok(Math.abs(Math.atan2(-dir.x, -dir.z) * 180 / Math.PI + 16) < 0.01, 'looks the way it says');
    assert.ok(Math.hypot(head.x - 2, head.z + 0.1) < 0.001, 'stands where it says: ' + head.toArray().map((v) => v.toFixed(2)));
    input.dispose();
});

test('How one stands is what the headset has drawn, never where the camera was on the screen', () => {
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    rig.add(camera);
    const input = createXrInput(THREE, fakeRenderer(), rig, {camera: camera, getTargets: () => [], getBlockers: () => []});
    const picture = (screen) => {
        if (screen) {
            camera.position.set(0, 1.6, 0);
        }
        input.update(1.5);
        const pose = input.getPose();
        // Somebody who sits: three.js puts the headset's place on the camera as it draws.
        camera.position.set(0, 1.2, 0);
        if (input.drawn) {
            input.drawn();
        }
        return pose ? pose.eyes[1] : null;
    };
    assert.equal(picture(true), null, 'the first picture');
    assert.equal(picture(false), 1.2);
    assert.equal(picture(true), 1.2, 'the next room is made ready');
    input.releaseAll();
    assert.equal(picture(true), null, 'the headset was off');
    input.dispose();
});

test('a clear pane of the room does not stop the trigger to somebody behind it; a wall does, and a thing behind glass stays there', () => {
    const triggered = (paneMaterial, behind) => {
        const renderer = fakeRenderer();
        const pane = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 0.02), paneMaterial);
        pane.position.set(0, 1.5, -1);
        const room = new THREE.Group();
        room.add(pane);
        room.updateMatrixWorld(true);
        const selected = [];
        const xr = createXrInput(THREE, renderer, new THREE.Group(), {getTargets: () => [behind], getBlockers: () => [room],
            teleportAllowed: () => false, onSelect: (object) => {
                selected.push(object);
                return true;
            }});
        const right = renderer.controllers[0];
        right.position.set(0, 1.2, 0);
        right.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right',
            gamepad: {axes: [0, 0, 0, 0], buttons: []}}});
        right.dispatchEvent({type: 'select'});
        xr.dispose();
        return selected[0] === behind;
    };
    const at = (mesh) => {
        mesh.position.set(0, 1, -2);
        mesh.updateMatrixWorld(true);
        return mesh;
    };
    const clerk = at(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 2), new THREE.MeshBasicMaterial()));
    clerk.userData.vrroomWide = true;
    const vase = at(new THREE.Mesh(new THREE.BoxGeometry(0.4, 2, 0.4), new THREE.MeshBasicMaterial()));
    const glass = () => new THREE.MeshBasicMaterial({transparent: true, opacity: 0.2, side: THREE.DoubleSide});
    assert.equal(triggered(glass(), clerk), true, 'the clerk behind the glass is talked to');
    assert.equal(triggered(new THREE.MeshPhysicalMaterial({transmission: 1}), clerk), true, 'glass that light goes through');
    assert.equal(triggered(new THREE.MeshBasicMaterial(), clerk), false, 'a wall');
    assert.equal(triggered(new THREE.MeshBasicMaterial({transparent: true, opacity: 0.9}), clerk), false, 'a dark pane');
    assert.equal(triggered(glass(), vase), false, 'a thing in a case');
});

test('A or X calls the menu when it is let go, and held it leaves the headset view, once', () => {
    const renderer = fakeRenderer();
    const rig = new THREE.Group();
    const did = [];
    const input = createXrInput(THREE, renderer, rig, {camera: new THREE.PerspectiveCamera(), getTargets: () => [],
        onMenu: () => did.push('menu'), onLeave: () => did.push('leave')});
    const buttons = Array.from({length: 6}, () => ({pressed: false}));
    renderer.controllers[0].dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right',
        gamepad: {axes: [0, 0, 0, 0], buttons: buttons}}});
    const hold = (seconds) => {
        buttons[4].pressed = true;
        for (let i = 0; i < seconds * 30; i++) {
            input.update(1 / 30);
        }
        buttons[4].pressed = false;
        input.update(1 / 30);
    };
    hold(0.2);
    assert.deepEqual(did, ['menu']);
    hold(4);
    assert.deepEqual(did, ['menu', 'leave']);
});
