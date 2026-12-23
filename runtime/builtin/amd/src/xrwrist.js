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
 * Where the board with the tasks, the bag and Exit hangs in a headset (xr.js createWristPanel()): on the left wrist, for the
 * right hand to point at. With one hand only it hangs low before the visitor instead: a controller cannot point at what it
 * carries itself.
 *
 * @module     vrroomruntime_builtin/xrwrist
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How far before the eyes it hangs, and how far under them (m). */
const AHEAD = 0.55;
const DOWN = 0.4;

/** How far to the side, away from the hand that points (radians). */
const ASIDE = 0.4;

/** It comes along when the visitor has turned further than this (radians): less, and they are looking at it. */
const TURNED = 0.9;

/** Its size there, further from the eyes than a wrist is. */
const SIZE = 1.5;

/**
 * Keep the board where the visitor can use it.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {rig (the group holding the camera), camera, board (the panel's object), hands() → the controllers and
 *     hands that are there [{handedness, grip}] (xrinput.js getHands())}
 * @returns {Object} {update() (each frame)}
 */
export const createWristHolder = (THREE, env) => {
    const {rig, camera, board} = env;
    const worn = {position: board.position.clone(), quaternion: board.quaternion.clone()};
    const eye = new THREE.Vector3();
    const gaze = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    // The way it hangs, in the rig: null while it is on a wrist.
    let yaw = null;

    const wear = (grip) => {
        if (board.parent === grip) {
            return;
        }
        yaw = null;
        grip.add(board);
        board.position.copy(worn.position);
        board.quaternion.copy(worn.quaternion);
        board.scale.setScalar(1);
    };

    const hang = (side) => {
        rig.updateWorldMatrix(true, false);
        rig.worldToLocal(camera.getWorldPosition(eye));
        camera.getWorldDirection(gaze).applyQuaternion(rig.getWorldQuaternion(turn).invert());
        // Looking straight up or down says nothing of the way.
        const now = Math.hypot(gaze.x, gaze.z) > 0.1 ? Math.atan2(-gaze.x, -gaze.z) : yaw || 0;
        if (yaw === null || Math.abs(Math.atan2(Math.sin(now - yaw), Math.cos(now - yaw))) > TURNED) {
            yaw = now;
        }
        if (board.parent !== rig) {
            rig.add(board);
            board.scale.setScalar(SIZE);
        }
        const angle = yaw + side * ASIDE;
        board.position.set(eye.x - Math.sin(angle) * AHEAD, eye.y - DOWN, eye.z - Math.cos(angle) * AHEAD);
        board.lookAt(rig.localToWorld(eye));
    };

    return {
        update() {
            const hands = env.hands();
            const left = hands.find((hand) => hand.handedness === 'left');
            if (left && hands.length > 1) {
                wear(left.grip);
            } else {
                hang(left ? -1 : 1);
            }
        },
    };
};
