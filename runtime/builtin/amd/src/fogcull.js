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
 * What lies wholly behind the end of a room's fog is not drawn. It would be nothing but the fog's colour there, so this is done
 * only in a room whose background has that very colour: before any other one its flat shape is still to be seen. What does not
 * take the fog, adds its light to what is behind it, or moves by its shader (never culled) stays.
 *
 * three.js calls this once it has placed everything and every eye's camera, and before it chooses what to draw.
 *
 * @module     vrroomruntime_builtin/fogcull
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far behind the fog's end a thing must be (m), and how much two colours may differ and be one (of 1). */
const MARGIN = 1;
const SAME = 0.004;

/**
 * Whether the fog of a scene ends in its background: a linear fog of the background's own colour.
 *
 * @param {Object} scene THREE.Scene.
 * @returns {boolean}
 */
export const endsInBackground = (scene) => !!scene.fog && scene.fog.isFog === true && !!scene.background
    && scene.background.isColor === true
    && ['r', 'g', 'b'].every((key) => Math.abs(scene.fog.color[key] - scene.background[key]) < SAME);

/**
 * Whether a mesh is only the fog's colour behind the fog's end.
 *
 * @param {Object} THREE three.js.
 * @param {Object} mesh THREE.Mesh.
 * @returns {boolean}
 */
const takesFog = (THREE, mesh) => mesh.frustumCulled && [mesh.material].flat().every((material) => material
    && material.fog === true && material.blending === THREE.NormalBlending);

/**
 * Leave out what the fog hides, each time the scene is drawn.
 *
 * @param {Object} THREE three.js.
 * @param {Object} scene THREE.Scene.
 * @returns {Function} Stops it.
 */
export const cullByFog = (THREE, scene) => {
    const sphere = new THREE.Sphere();
    const middle = new THREE.Vector3();
    let hidden = [];
    const show = () => {
        hidden.forEach(([mesh, mask]) => {
            mesh.layers.mask = mask;
        });
        hidden = [];
    };
    const isBehind = (mesh, eyes, far) => {
        const holder = mesh.boundingSphere === undefined ? mesh.geometry : mesh;
        if (!holder.boundingSphere) {
            holder.computeBoundingSphere();
        }
        sphere.copy(holder.boundingSphere).applyMatrix4(mesh.matrixWorld);
        // The fog goes by the depth in the picture, not by the distance.
        return sphere.radius >= 0 && eyes.every((eye) => -middle.copy(sphere.center).applyMatrix4(eye.matrixWorldInverse).z
            - sphere.radius > far + MARGIN);
    };
    scene.onBeforeRender = (renderer, drawn, camera) => {
        show();
        if (!endsInBackground(scene)) {
            return;
        }
        const eyes = camera.isArrayCamera && camera.cameras.length ? camera.cameras : [camera];
        scene.traverseVisible((mesh) => {
            // Its children are asked for themselves: a layer, unlike visible, is a thing's own.
            if (mesh.isMesh && mesh.layers.mask && takesFog(THREE, mesh) && isBehind(mesh, eyes, scene.fog.far)) {
                hidden.push([mesh, mesh.layers.mask]);
                mesh.layers.mask = 0;
            }
        });
    };
    scene.onAfterRender = show;
    return () => {
        show();
        delete scene.onBeforeRender;
        delete scene.onAfterRender;
    };
};
