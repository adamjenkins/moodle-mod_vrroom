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
 * What stands between a visitor in a headset and a panel: the things of the room (a door, a counter) stop the trigger's ray, and
 * a panel behind one cannot be used, though it is drawn over it.
 *
 * @module     vrroomruntime_builtin/inway
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Nearer than this (m) a thing is in the hand or at the visitor's body, not in the way. */
const AT_HAND = 0.5;

/** @var {number} How far below the eyes a hand points from (m). */
const HAND = 0.45;

/** @var {number} How much of a panel, from its middle, must be free to point at. */
const PART = 0.8;

/**
 * The points of a panel that must be free to point at: its middle and the two ends of its foot, where the replies are.
 *
 * @param {number[]} at [x, y, z] Its middle.
 * @param {number[]} eye [x, y, z] Whom it is turned to.
 * @param {Object} size {width, height} (m), as it stands there.
 * @returns {number[][]}
 */
export const pointsOf = (at, eye, size) => {
    const [dx, dz] = [at[0] - eye[0], at[2] - eye[2]];
    const away = Math.hypot(dx, dz) || 1;
    const half = size.width / 2 * PART;
    const foot = at[1] - size.height / 2 * PART;
    return [at.slice()].concat([-1, 1].map((side) => [at[0] - side * half * dz / away, foot, at[2] + side * half * dx / away]));
};

/**
 * Whether a thing stops the ray of a hand to one of a panel's points, or hides its middle from the eyes.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object} raycaster THREE.Raycaster whose camera is set (a sprite asks for it).
 * @param {number[]} eye [x, y, z] (world)
 * @param {number[][]} points pointsOf() the panel; the first is its middle.
 * @param {Object[]} things THREE.Object3D[]
 * @returns {boolean}
 */
export const thingBetween = (THREE, raycaster, eye, points, things) => {
    if (!things.length || !points.length) {
        return false;
    }
    const isShown = (object) => object.visible !== false && (!object.parent || isShown(object.parent));
    const stops = (from, to) => {
        const start = new THREE.Vector3(...from);
        const way = new THREE.Vector3(...to).sub(start);
        const far = way.length();
        raycaster.set(start, way.normalize());
        raycaster.near = Math.min(AT_HAND, far);
        raycaster.far = far;
        return raycaster.intersectObjects(things, true).some(({object}) => !object.isSprite && !object.isLine
            && !object.isLineSegments && isShown(object));
    };
    const hand = [eye[0], eye[1] - HAND, eye[2]];
    return stops(eye, points[0]) || points.some((point) => stops(hand, point));
};
