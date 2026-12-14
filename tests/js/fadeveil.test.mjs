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
 * The fade veil (fadeveil.js): in front of whichever camera the room is drawn from.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';
import {createFadeVeil, VEIL_AHEAD} from '../../runtime/builtin/amd/src/fadeveil.js';

const THREE = T.default || T;

/**
 * Where the veil is as a camera sees it (its own space), and how far its facing is from the camera's (radians).
 *
 * @param {Object} veil The veil's mesh.
 * @param {Object} view A camera.
 * @returns {Object} {at: THREE.Vector3, turn: number}
 */
const seenFrom = (veil, view) => {
    veil.updateWorldMatrix(true, false);
    view.updateWorldMatrix(true, false);
    const at = veil.getWorldPosition(new THREE.Vector3()).applyMatrix4(view.matrixWorld.clone().invert());
    const turn = veil.getWorldQuaternion(new THREE.Quaternion()).angleTo(view.getWorldQuaternion(new THREE.Quaternion()));
    return {at, turn};
};

test('the fade veil hangs in front of the camera the room is drawn from, a cut scene\'s too', () => {
    // Seen by the owner (2026-12-14): after a throw-out, the fade out at the cut scene's end drew the veil where the
    // visitor's own camera was, back in the hall, as a black square through the doorway.
    const scene = new THREE.Scene();
    const rig = new THREE.Group();
    rig.position.set(0, 0, -6);
    scene.add(rig);
    const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 100);
    camera.position.set(0, 1.6, 0);
    camera.rotation.y = 2.2;
    rig.add(camera);
    const veil = createFadeVeil(THREE, camera);
    veil.opacity(0.6);
    // The cut scene's camera: not in the scene, on the forecourt, looking at the doors.
    const film = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
    film.position.set(1.5, 1.7, 14);
    film.lookAt(0, 1.2, 9);
    film.updateMatrixWorld(true);
    veil.drawFrom(film);
    const fromfilm = seenFrom(veil.mesh, film);
    assert.ok(fromfilm.at.distanceTo(new THREE.Vector3(0, 0, -VEIL_AHEAD)) < 1e-6,
        'in front of the cut scene\'s camera: ' + fromfilm.at.toArray().map((v) => v.toFixed(2)).join(', '));
    assert.ok(fromfilm.turn < 1e-6, 'and facing it');
    assert.equal(veil.mesh.visible, true);
    // Back to the visitor's own camera: in front of it again.
    veil.drawFrom(camera);
    const fromown = seenFrom(veil.mesh, camera);
    assert.ok(fromown.at.distanceTo(new THREE.Vector3(0, 0, -VEIL_AHEAD)) < 1e-6);
    assert.ok(fromown.turn < 1e-6);
    // Hidden at 0, whichever camera.
    veil.opacity(0);
    veil.drawFrom(film);
    assert.equal(veil.mesh.visible, false);
});
