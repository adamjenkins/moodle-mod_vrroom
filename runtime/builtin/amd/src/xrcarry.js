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
 * Being carried by an exhibit in a headset (its follow views: with the Earth, from the Sun). The head is put where the view is
 * from, whatever the visitor's height and wherever in their own room they stand, and turned to what is looked at, behind a fade.
 * From then on the visitor goes along with it as a whole: they are never turned, and what they do with their own head and
 * body stays theirs, so that they can lean and walk round what they look at.
 *
 * @module     vrroomruntime_builtin/xrcarry
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * What keeps the visitor along.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} env {rig (the group holding the camera), camera, place(position, yaw) (xrinput.js moveHeadTo(): the head over
 *     a point of the floor, turned to a yaw in degrees), fade(move) (what is done behind a fade), busy() → whether one is on,
 *     taken(id) (a view has the visitor now, or null: none has)}
 * @returns {Object} {step(follow) (each frame), again() (to where the view starts), id() → the view's, or null, forget()}
 */
export const createHeadCarry = (THREE, env) => {
    const {rig, camera} = env;
    const head = new THREE.Vector3();
    // The view that has the visitor, what it goes along with, where that was last, and the view as it is now.
    let id = null;
    let last = null;
    let now = null;

    const anchorOf = (follow) => follow.anchor || follow.position;

    const begin = () => {
        if (!now) {
            return;
        }
        const [x, y, z] = now.position;
        const at = now.anchor || now.look;
        const level = at ? Math.hypot(at[0] - x, at[2] - z) : 0;
        env.place([x, 0, z], level > 1e-6 ? Math.atan2(x - at[0], z - at[2]) * 180 / Math.PI : null);
        // Sitting or standing, the eyes are where the view is from.
        rig.position.y += y - camera.getWorldPosition(head).y;
        rig.updateMatrixWorld(true);
        last = anchorOf(now).slice();
        if (id !== now.id) {
            id = now.id;
            env.taken(id);
        }
    };

    return {
        /**
         * Once a frame, before it is drawn.
         *
         * @param {Object|null} follow exhibit.js carry(): {id, position, look, anchor}, or null: nothing carries.
         */
        step(follow) {
            now = follow;
            if (!follow) {
                if (id !== null) {
                    id = null;
                    env.taken(null);
                }
                return;
            }
            if (id !== follow.id) {
                if (!env.busy()) {
                    env.fade(begin);
                }
                return;
            }
            const to = anchorOf(follow);
            rig.position.x += to[0] - last[0];
            rig.position.y += to[1] - last[1];
            rig.position.z += to[2] - last[2];
            rig.updateMatrixWorld(true);
            last = to.slice();
        },

        /** Back to where the view starts, what is looked at before the visitor. */
        again() {
            if (id !== null && !env.busy()) {
                env.fade(begin);
            }
        },

        id: () => id,

        /** The headset is on or off: whatever carries begins anew. */
        forget() {
            id = null;
            now = null;
        },
    };
};
