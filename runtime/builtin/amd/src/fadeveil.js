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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.


/**
 * The fade to black around a jump: a black veil just in front of the camera the room is drawn from, its opacity the
 * fade's.
 *
 * The veil hangs on the visitor's camera; when the room is drawn from another camera (a cut scene's, the view of
 * oneself), it is put in front of that one for the frame. Drawn through walls (no depth test), a veil left on the
 * visitor's camera showed in a cut scene as a black square where the visitor had stood (owner, 2026-12-14).
 *
 * @module     vrroomruntime_builtin/fadeveil
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far in front of the camera the veil hangs (m). */
export const VEIL_AHEAD = 0.15;

/**
 * Create the veil, hung on the visitor's camera.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} camera The visitor's camera.
 * @returns {Object} {mesh, opacity(value), drawFrom(view)}
 */
export const createFadeVeil = (THREE, camera) => {
    const veil = new THREE.Mesh(
        new THREE.PlaneGeometry(4, 4),
        new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false})
    );
    veil.name = 'vrroom-fade';
    veil.position.set(0, 0, -VEIL_AHEAD);
    veil.renderOrder = 1000;
    veil.frustumCulled = false;
    veil.visible = false;
    camera.add(veil);
    return {
        mesh: veil,

        /**
         * Show the veil at an opacity (0: hidden).
         *
         * @param {number} value 0 to 1
         */
        opacity(value) {
            veil.material.opacity = value;
            veil.visible = value > 0;
        },

        /**
         * Before a frame is drawn: the camera it is drawn from. The visitor's own: the veil hangs on it (a headset moves
         * it with the head). Another (not in the scene): the veil is put, in the room's world, just in front of it.
         *
         * @param {Object} view
         */
        drawFrom(view) {
            if (!view || view === camera) {
                if (veil.parent !== camera) {
                    camera.add(veil);
                    veil.position.set(0, 0, -VEIL_AHEAD);
                    veil.quaternion.identity();
                }
                return;
            }
            if (!veil.visible) {
                return;
            }
            let root = camera;
            while (root.parent) {
                root = root.parent;
            }
            if (veil.parent !== root) {
                root.add(veil);
            }
            view.updateMatrixWorld();
            veil.position.set(0, 0, -VEIL_AHEAD).applyMatrix4(view.matrixWorld);
            view.getWorldQuaternion(veil.quaternion);
        },
    };
};
