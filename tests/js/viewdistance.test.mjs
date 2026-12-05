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
 * Tests of the camera's far plane (vrroomruntime_builtin/environment viewDistance(), used by the viewer
 * and the editor): distant scenery is never cut away. A fixed 300 m far plane turned the far side of a
 * room's 250 m sky dome into a flat patch of the sky colour, and made a city across a chasm vanish
 * unless it was at the edge of the view.
 *
 * Run from the repository root: node --test tests/js/viewdistance.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {viewDistance, VIEW_FAR_LEAST, VIEW_FAR_MOST} from '../../runtime/builtin/amd/src/environment.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

/**
 * The deepest any vertex of the room lies in front of a camera, over many directions of view.
 *
 * Depth is measured along the view, as the far plane cuts. The camera looks every 15° round and from
 * 30° down to 85° up.
 *
 * @param {Object} room THREE.Object3D.
 * @param {number[]} eye Where the eye is (m).
 * @returns {number} Metres.
 */
const deepest = (room, eye) => {
    room.updateMatrixWorld(true);
    const points = [];
    room.traverse((node) => {
        if (node.isMesh) {
            const at = node.geometry.attributes.position;
            for (let i = 0; i < at.count; i++) {
                points.push(new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(node.matrixWorld));
            }
        }
    });
    const from = new THREE.Vector3(...eye);
    let most = 0;
    for (let yaw = 0; yaw < 360; yaw += 15) {
        for (let pitch = -30; pitch <= 85; pitch += 5) {
            const y = yaw * Math.PI / 180;
            const p = pitch * Math.PI / 180;
            const ahead = new THREE.Vector3(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p));
            points.forEach((v) => {
                most = Math.max(most, v.clone().sub(from).dot(ahead));
            });
        }
    }
    return most;
};

/**
 * A room like the SIST courtyard: a court 200 m long under a sky dome 250 m round, centred 20 m down.
 *
 * @returns {Object} THREE.Group
 */
const courtyard = () => {
    const room = new THREE.Group();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(250, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2 + 0.12),
        new THREE.MeshBasicMaterial({side: THREE.BackSide}));
    dome.position.set(0, -20, 0);
    room.add(dome);
    room.add(new THREE.Mesh(new THREE.BoxGeometry(200, 0.2, 200), new THREE.MeshBasicMaterial()));
    return room;
};

/**
 * A room like the cliffside meeting room: a small room on a cliff, a balcony, and a city and its
 * ground across a chasm, up to 870 m away.
 *
 * @returns {Object} THREE.Group
 */
const cliffside = () => {
    const room = new THREE.Group();
    const meeting = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 22), new THREE.MeshBasicMaterial());
    meeting.position.set(0, 1.5, -5);
    room.add(meeting);
    const city = new THREE.Mesh(new THREE.BoxGeometry(740, 130, 740), new THREE.MeshBasicMaterial());
    city.position.set(5, -2, -258);
    room.add(city);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(928, 928), new THREE.MeshBasicMaterial());
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -88, -408);
    room.add(ground);
    return room;
};

test('the far plane takes in all of a room: the far side of the sky dome seen from the courtyard', () => {
    const room = courtyard();
    const far = viewDistance(THREE, room);
    const deep = deepest(room, [0, 0.34, 75.7]);
    assert.ok(deep > VIEW_FAR_LEAST, `this court reaches past ${VIEW_FAR_LEAST} m (${deep.toFixed(1)} m)`);
    assert.ok(far >= deep, `the far plane (${far} m) takes in the sky dome's far side (${deep.toFixed(1)} m away)`);
});

test('the far plane takes in all of a room: the city across the chasm seen from the balcony', () => {
    const room = cliffside();
    const far = viewDistance(THREE, room);
    const deep = deepest(room, [0, 1.6, -14]);
    assert.ok(far >= deep, `the far plane (${far} m) takes in the city and its ground (${deep.toFixed(1)} m away)`);
});

test('a small room keeps the least far plane; no room, the least; a huge model is capped', () => {
    const small = new THREE.Group();
    small.add(new THREE.Mesh(new THREE.BoxGeometry(10, 3, 8), new THREE.MeshBasicMaterial()));
    assert.equal(viewDistance(THREE, small), VIEW_FAR_LEAST);
    assert.equal(viewDistance(THREE, null), VIEW_FAR_LEAST);
    assert.equal(viewDistance(THREE, new THREE.Group()), VIEW_FAR_LEAST);
    const huge = new THREE.Group();
    huge.add(new THREE.Mesh(new THREE.BoxGeometry(50000, 1, 50000), new THREE.MeshBasicMaterial()));
    assert.equal(viewDistance(THREE, huge), VIEW_FAR_MOST);
});

test('the viewer and the editor set the camera\'s far plane from the room, not a fixed number', () => {
    const viewer = readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    assert.match(viewer, /camera\.far = viewDistance\(THREE, /);
    const editor = readFileSync(new URL('../../amd/src/editor_view-lazy.js', import.meta.url), 'utf8');
    assert.match(editor, /camera\.far = viewDistance\(THREE, /);
});
