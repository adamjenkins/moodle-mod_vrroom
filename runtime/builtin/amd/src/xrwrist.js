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
 * Where the boards of a headset hang: the one with the tasks, the bag and Exit (xr.js createWristPanel()) on the left wrist, for
 * the right hand to point at; the one of an exhibit (exhibitboard.js) on the right, for the left. With one hand only they hang low
 * before the visitor instead: a controller cannot point at what it carries itself. So they do when the headset has not seen
 * their hand for a moment, and, nearer the middle of the view, when they have been called (the A or X button).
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

/** How far over a bare hand's wrist it stays (m): a hand rolls as it likes, and the board turned with it would be out of view. */
const OVER = 0.1;

/** How far under the eyes it hangs when it was called (m). */
const CALLED = 0.12;

/** How long a hand may be out of the headset's sight before its board leaves it (s). */
const LOST = 0.6;

/**
 * Keep the board where the visitor can use it.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {rig (the group holding the camera), camera, board (the panel's object), hands() → the controllers and
 *     hands that are there [{handedness, grip, bare, seen}] (xrinput.js
 *     getHands()), side ('left' unless 'right': whose board it is),
 *     called() → whether it is to hang before the visitor whatever the hands do}
 * @returns {Object} {update(dt) (each frame, seconds)}
 */
export const createWristHolder = (THREE, env) => {
    const {rig, camera, board} = env;
    const own = env.side === 'right' ? 'right' : 'left';
    const worn = {position: board.position.clone(), quaternion: board.quaternion.clone()};
    const eye = new THREE.Vector3();
    const gaze = new THREE.Vector3();
    const turn = new THREE.Quaternion();
    // The way it hangs, in the rig: null while it is on a wrist.
    let yaw = null;
    // Since when its hand has not been seen (s).
    let unseen = 0;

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

    /**
     * Over a bare hand's wrist, turned to the eyes.
     *
     * @param {Object} wrist The wrist.
     */
    const hover = (wrist) => {
        yaw = null;
        if (board.parent !== rig) {
            rig.add(board);
        }
        board.scale.setScalar(1);
        rig.updateWorldMatrix(true, false);
        rig.worldToLocal(wrist.getWorldPosition(board.position)).y += OVER;
        board.lookAt(camera.getWorldPosition(eye));
    };

    const hang = (side, down) => {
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
        }
        board.scale.setScalar(SIZE);
        const angle = yaw + side * ASIDE;
        board.position.set(eye.x - Math.sin(angle) * AHEAD, eye.y - down, eye.z - Math.cos(angle) * AHEAD);
        board.lookAt(rig.localToWorld(eye));
    };

    return {
        update(dt) {
            const hands = env.hands();
            const wearer = hands.find((hand) => hand.handedness === own);
            unseen = wearer && wearer.seen === false ? unseen + (Number(dt) || 0) : 0;
            const called = typeof env.called === 'function' && env.called();
            if (wearer && hands.length > 1 && unseen < LOST && !called) {
                (wearer.bare ? hover : wear)(wearer.grip);
                return;
            }
            // Away from the only hand: the left hand's board to the left of the view, unless that hand is the one that points; the
            // other board on the other side.
            const lefthanded = hands.length === 1 && hands[0].handedness === 'left';
            hang((lefthanded ? -1 : 1) * (own === 'right' ? -1 : 1), called ? CALLED : DOWN);
        },
    };
};
