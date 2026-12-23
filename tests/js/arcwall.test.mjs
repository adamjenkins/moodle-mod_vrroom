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
 * The jump of a headset's hand ends at a wall or a shut door, and shows it; what one sees over or past (a table, a railing, a
 * pillar, somebody standing there, a curtain of light), a doorway and a stair do not stop it (vrroomruntime_builtin/xrinput, arcwall).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/arcwall.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createXrInput} from '../../runtime/builtin/amd/src/xrinput.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

const box = (w, h, d, x, y, z, material = new THREE.MeshStandardMaterial()) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y + h / 2, z);
    mesh.updateMatrixWorld(true);
    return mesh;
};

/**
 * A visitor at [0, 0, 0] who points ahead (-z) and pulls the trigger: the arc comes down about 3.9 m ahead.
 *
 * @param {Object[]} walls What stands in the room.
 * @param {number} [floor] How high the floor is where the arc comes down.
 * @param {number} [ends] Where (z) the floor ends.
 * @returns {Object} {jumps: THREE.Vector3[], ring (shown), dot (THREE.Vector3|null, in the world), end (the arc's last point)}
 */
const pull = (walls, floor = 0, ends = -50) => {
    const controllers = [new THREE.Group(), new THREE.Group()];
    const renderer = {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => camera}};
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 300);
    camera.position.set(0, 1.6, 0);
    rig.add(camera);
    const jumps = [];
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -floor);
    const walk = {heightAt: (x, z) => (z < -1.5 ? floor : 0), intersectSegment: (a, b) => {
        const point = new THREE.Line3(a, b).at(0, new THREE.Vector3());
        const hit = b.y < a.y && plane.intersectLine(new THREE.Line3(a, b), point);
        return hit && hit.z < -1.5 && hit.z > ends ? {point: hit.clone()} : null;
    }};
    const input = createXrInput(THREE, renderer, rig, {camera: camera, getTargets: () => [], getBlockers: () => [],
        getWalls: () => walls, walk: () => walk, bounds: () => ({min: [-20, 0, -20], max: [20, 5, 20]}), teleportAllowed: () => true,
        onTeleport: (point) => jumps.push(point), onSelect: () => false});
    const right = controllers[0];
    right.position.set(0, 1.2, 0);
    right.rotation.set(-0.02, 0, 0);
    right.dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right'}});
    input.update(1 / 72);
    const arc = rig.getObjectByName('vrroom-xr-arc');
    const at = arc.geometry.attributes.position;
    const last = arc.geometry.drawRange.count - 1;
    const dot = right.getObjectByName('vrroom-xr-reticle');
    const result = {ring: rig.getObjectByName('vrroom-xr-landing').visible, end: new THREE.Vector3().fromBufferAttribute(at, last),
        dot: dot.visible ? dot.getWorldPosition(new THREE.Vector3()) : null, jumps: jumps};
    right.dispatchEvent({type: 'select'});
    input.dispose();
    return result;
};

test('with nothing in the way one jumps, about four metres on', () => {
    const r = pull([]);
    assert.equal(r.jumps.length, 1);
    assert.ok(r.jumps[0].z < -3 && r.jumps[0].z > -5, String(r.jumps[0].z));
    assert.ok(r.ring);
});

test('bug: a wall, a shut door and a cupboard end the jump; the arc ends there, with a dot on it', () => {
    [box(8, 2.6, 0.2, 0, 0, -2), box(1.2, 2.2, 0.15, 0, 0, -2), box(1, 1.9, 0.4, 0, 0, -2)].forEach((wall, i) => {
        const r = pull([wall]);
        assert.equal(r.jumps.length, 0, 'thing ' + i);
        assert.equal(r.ring, false);
        assert.ok(r.end.z > -2.05 && r.end.z < -1.6, 'the arc ends at it: ' + r.end.z.toFixed(2));
        assert.ok(r.dot && r.dot.distanceTo(r.end) < 0.05, 'a dot where it ends');
    });
});

test('what one sees over or past does not end it: a table, a railing, a pillar, somebody, a curtain of light', () => {
    const light = new THREE.MeshBasicMaterial({transparent: true});
    const hidden = box(8, 2.6, 0.2, 0, 0, -2);
    const group = new THREE.Group();
    group.add(hidden);
    group.visible = false;
    [box(2, 0.8, 0.9, 0, 0, -2), box(4, 1.1, 0.05, 0, 0, -2), box(0.35, 3, 0.35, 0, 0, -2), box(0.5, 1.8, 0.4, 0, 0, -2),
        box(1.2, 2.2, 0.02, 0, 0, -2, light), group].forEach((thing, i) => {
        assert.equal(pull([thing]).jumps.length, 1, 'thing ' + i);
    });
});

test('a doorway lets one through, its lintel too; a table before a wall does not hide the wall', () => {
    const doorway = [box(3, 2.6, 0.2, -2, 0, -2), box(3, 2.6, 0.2, 2, 0, -2), box(1, 0.5, 0.2, 0, 2.1, -2)];
    assert.equal(pull(doorway).jumps.length, 1);
    assert.equal(pull([box(2, 0.8, 0.6, 0, 0, -1.2), box(8, 2.6, 0.2, 0, 0, -2.5)]).jumps.length, 0);
});

test('up a stair and onto a gallery one still jumps', () => {
    const steps = [0, 1, 2, 3].map((i) => box(1.4, 0.18 * (i + 1), 0.28, 0, 0, -1.7 - 0.28 * i));
    const gallery = box(6, 0.7, 6, 0, 0, -5.8);
    assert.equal(pull([...steps, gallery], 0.7).jumps.length, 1);
});

test('bug: a wall with no floor behind it (the outside of a room) ends the arc in the same way; a bench or the open does not', () => {
    const r = pull([box(8, 2.6, 0.2, 0, 0, -2)], 0, -2);
    assert.equal(r.jumps.length, 0);
    assert.ok(r.end.z > -2.05 && r.end.z < -1.6, 'the arc ends at it: ' + r.end.z.toFixed(2));
    assert.ok(r.dot && r.dot.distanceTo(r.end) < 0.05, 'a dot where it ends');
    [[], [box(4, 0.9, 1, 0, 0, -4)]].forEach((things) => {
        const open = pull(things, 0, -2);
        assert.equal(open.jumps.length, 0);
        assert.equal(open.dot, null);
        assert.ok(open.end.z < -3);
    });
});
