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
 * The place an exhibit takes up, for one that is solid (its description says so): nobody walks through it. A box round its
 * footprint, as high as it is and at least as high as a walker's chest. The box is in no scene: it is not drawn, and hides nothing
 * one points at; only what walks meets it.
 *
 * @module     vrroomruntime_builtin/exhibitstand
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How far a plinth goes beyond the exhibit, both sides together (m; scenebuilder.js draws it so). */
export const PLINTH_EDGE = 0.12;

/** @var {number} At least so high (m): a walker feels at the knee and the chest. */
const LEAST = 1.4;

/** @var {number} So near each other (m) are the walls within the box: no walker, and no path, finds room between them. */
const CLOSE = 0.2;

/**
 * A box on the floor, full of smaller ones: whoever looks for a free place (nav.js) sees sides only, and must find none within.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number} wide
 * @param {number} high
 * @param {number} deep
 * @returns {Object} THREE.BufferGeometry
 */
const fullBox = (THREE, wide, high, deep) => {
    const places = [];
    for (let less = 0; less < Math.min(wide, deep); less += CLOSE) {
        const box = new THREE.BoxGeometry(wide - less, high, deep - less).translate(0, high / 2, 0).toNonIndexed();
        places.push(...box.attributes.position.array);
        box.dispose();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    return geometry;
};

/**
 * The boxes of a room's solid exhibits that are shown now.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Iterable} records The room's things: {kind, exhibit (its description: solid, size), item, group}.
 * @returns {Object[]} THREE.Mesh, their userData.vrroomStand true.
 */
export const standsOf = (THREE, records) => Array.from(records).filter((record) => record.kind === 'exhibit' && record.group.visible
    && record.exhibit && record.exhibit.solid === true && Array.isArray(record.exhibit.size)).map((record) => {
    const plinth = Math.max(0, Math.min(2, Number(record.item.plinth) || 0));
    const more = plinth > 0 ? PLINTH_EDGE : 0;
    const [wide, high, deep] = record.exhibit.size.map(Number);
    const all = Math.max(LEAST, plinth + high);
    const mesh = new THREE.Mesh(fullBox(THREE, wide + more, all, deep + more), new THREE.MeshBasicMaterial());
    record.group.updateWorldMatrix(true, false);
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(record.group.matrixWorld);
    mesh.matrixWorld.copy(record.group.matrixWorld);
    mesh.matrixWorldAutoUpdate = false;
    mesh.userData.vrroomStand = true;
    return mesh;
});

/**
 * Whether a point of the floor is within such a box, seen from above.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} mesh One of standsOf().
 * @param {Object} point THREE.Vector3
 * @returns {boolean}
 */
export const isOnStand = (THREE, mesh, point) => {
    const own = mesh.worldToLocal(point.clone());
    mesh.geometry.computeBoundingBox();
    const {min, max} = mesh.geometry.boundingBox;
    return own.x > min.x && own.x < max.x && own.z > min.z && own.z < max.z;
};
