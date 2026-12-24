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
 * The screen camera's lens for a simulation that asks for a view without perspective (a module's projection(values):
 * the orrery's diagram view), for every simulation alike: the same eye and direction, the projection eased from
 * perspective to orthographic and back, sized so what the eye looks at keeps its size. A headset keeps its own lens.
 * While it is on, camera.userData.perspective holds the perspective it replaced, for what is drawn at infinity (a sky
 * centred on the eye keeps its perspective: without one it would be a disc the size of its sphere).
 *
 * @module     vrroomruntime_builtin/exhibitlens
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How long the lens takes to change (ms). */
export const LENS_MS = 700;

/**
 * An orthographic projection centred on the view (three.js's Matrix4.makeOrthographic(), column-major).
 *
 * @param {number} halfHeight Half the view's height, in the room's units.
 * @param {number} aspect Width over height.
 * @param {number} near The near plane.
 * @param {number} far The far plane.
 * @returns {number[]} 16 elements, column-major.
 */
export const orthoMatrix = (halfHeight, aspect, near, far) => {
    const m = new Array(16).fill(0);
    m[0] = 1 / (halfHeight * aspect);
    m[5] = 1 / halfHeight;
    m[10] = -2 / (far - near);
    m[14] = -(far + near) / (far - near);
    m[15] = 1;
    return m;
};

/**
 * How big the orthographic view is: as tall, at the distance looked at, as the perspective view is there, so what is
 * looked at keeps its size as the lens changes.
 *
 * @param {number} distance From the eye to what is looked at.
 * @param {number} fov The perspective's vertical field of view (degrees).
 * @param {number} [zoom] The camera's zoom.
 * @returns {number} Half the height.
 */
export const orthoHalfHeight = (distance, fov, zoom = 1) => Math.max(0.05, distance) * Math.tan(fov * Math.PI / 360)
    / (zoom || 1);

/**
 * The lens part of the way from one projection to the other (each element eased: the perspective's divide by depth
 * fades out smoothly).
 *
 * @param {number[]} from The perspective projection (16 elements).
 * @param {number[]} to The orthographic one.
 * @param {number} k How far (0 to 1).
 * @returns {number[]}
 */
export const lensMatrix = (from, to, k) => {
    if (k >= 1 || k <= 0) {
        return (k >= 1 ? to : from).slice();
    }
    return from.map((a, i) => a + (to[i] - a) * k);
};

/**
 * How far the lens has changed at a moment (eased in and out).
 *
 * @param {number} from Where it started (0 perspective, 1 orthographic).
 * @param {number} to Where it goes.
 * @param {number} since Milliseconds since it started.
 * @param {boolean} [still] Reduced motion (or a headset): at once.
 * @returns {number}
 */
export const lensAt = (from, to, since, still = false) => {
    const f = still ? 1 : Math.min(1, Math.max(0, since / LENS_MS));
    return from + (to - from) * f * f * (3 - 2 * f);
};

/**
 * A lens for a camera: each frame, the projection a simulation asks for (or none).
 *
 * @param {Object} camera The screen's camera (three.js PerspectiveCamera).
 * @returns {Object} {update(want, focus, now, still), k()}: want true for no perspective, focus [x, y, z] in the world
 *     (what the eye looks at; null keeps the last), still for a headset or reduced motion.
 */
export const createLens = (camera) => {
    const state = {k: 0, from: 0, to: 0, at: 0, focus: null, set: false};
    const restore = () => {
        delete camera.userData.perspective;
        camera.isPerspectiveCamera = true;
        camera.isOrthographicCamera = false;
        camera.updateProjectionMatrix();
        state.set = false;
    };
    return {
        update(want, focus, now, still) {
            if (!camera || typeof camera.updateProjectionMatrix !== 'function' || typeof camera.fov !== 'number') {
                return;
            }
            const to = want ? 1 : 0;
            if (to !== state.to) {
                state.from = state.k;
                state.to = to;
                state.at = now;
            }
            if (focus) {
                state.focus = focus;
            }
            state.k = lensAt(state.from, state.to, now - state.at, still);
            if (state.k <= 0 || !state.focus) {
                if (state.set) {
                    restore();
                }
                return;
            }
            // The perspective as the camera has it now (its aspect may have changed), then eased to the orthographic.
            camera.updateProjectionMatrix();
            if (camera.userData.perspective) {
                camera.userData.perspective.copy(camera.projectionMatrix);
            } else {
                camera.userData.perspective = camera.projectionMatrix.clone();
            }
            camera.updateMatrixWorld();
            const e = camera.matrixWorld.elements;
            const distance = Math.hypot(e[12] - state.focus[0], e[13] - state.focus[1], e[14] - state.focus[2]);
            const ortho = orthoMatrix(orthoHalfHeight(distance, camera.fov, camera.zoom), camera.aspect, camera.near,
                camera.far);
            // (Moved up by as much as the perspective is, over a phone's sheet: exhibitsheet.js.)
            ortho[13] += camera.view && camera.view.enabled ? 2 * camera.view.offsetY / camera.view.fullHeight : 0;
            camera.projectionMatrix.fromArray(lensMatrix(camera.projectionMatrix.elements, ortho, state.k));
            camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
            // Picking (three.js Raycaster.setFromCamera()) casts parallel rays once it is mostly orthographic.
            camera.isOrthographicCamera = state.k >= 0.5;
            camera.isPerspectiveCamera = state.k < 0.5;
            state.set = true;
        },
        k: () => state.k,
    };
};
