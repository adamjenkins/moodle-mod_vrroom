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
 * Where a wall stands between a visitor in a headset and the place their jump would land: the jump ends there (xrinput.js).
 *
 * A wall is what one can neither see over nor past: solid at knee height and at eye level in the same place, and a little to
 * both sides. So a table, a railing, a pillar and somebody standing there are none, and a doorway's lintel neither. The two
 * heights go up and down with the way, from the visitor's floor to the landing's: a stair and the edge of a gallery are none.
 *
 * @module     vrroomruntime_builtin/arcwall
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {isDecal} from 'vrroomruntime_builtin/util';

/** @var {number[]} The heights over the floor (m) that must both be solid. */
const HEIGHTS = [0.5, 1.5];

/** @var {number} How far apart along the way (m) the two may be met and still be one wall. */
const SAME = 0.5;

/** @var {number} How far to each side (m) it must be solid too. */
const BESIDE = 0.35;

/**
 * Whether light alone: a glow or a curtain of light, which one walks through.
 *
 * @param {Object} mesh
 * @returns {boolean}
 */
const isLight = (mesh) => {
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    return list.every((m) => !!m && m.isMeshBasicMaterial && m.transparent);
};

/**
 * Whether an object and all it hangs on is shown.
 *
 * @param {Object} object
 * @returns {boolean}
 */
const isShown = (object) => {
    for (let o = object; o; o = o.parent) {
        if (!o.visible) {
            return false;
        }
    }
    return true;
};

/**
 * The first wall on the way.
 *
 * @param {Object} THREE The three.js module.
 * @param {Object[]} meshes What the room is made of.
 * @param {Object} from THREE.Vector3: the visitor's feet.
 * @param {Object} to THREE.Vector3: the landing.
 * @param {Object} [camera] For the raycaster.
 * @returns {number|null} How far along the way it stands (m, on the floor), or null.
 */
export const wallBetween = (THREE, meshes, from, to, camera = null) => {
    const flat = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
    const far = flat.length();
    if (far < 0.05 || !meshes.length) {
        return null;
    }
    const side = new THREE.Vector3(-flat.z, 0, flat.x).normalize();
    const ray = new THREE.Raycaster();
    ray.camera = camera;
    // How far along the way (m, on the floor) each solid thing is met at a height, this far to the side.
    const met = (height, aside) => {
        const a = from.clone().addScaledVector(side, aside).setY(from.y + height);
        const b = to.clone().addScaledVector(side, aside).setY(to.y + height);
        ray.set(a, b.clone().sub(a).normalize());
        ray.far = a.distanceTo(b);
        return ray.intersectObjects(meshes, true).filter((hit) => !hit.object.isSprite && !hit.object.isLine && isShown(hit.object)
            && !isDecal(hit.object) && !isLight(hit.object)).map((hit) => hit.distance * far / ray.far);
    };
    const walls = (aside) => {
        const high = met(HEIGHTS[1], aside);
        const low = high.length ? met(HEIGHTS[0], aside) : [];
        return high.filter((d) => low.some((e) => Math.abs(d - e) < SAME));
    };
    const middle = walls(0);
    if (!middle.length) {
        return null;
    }
    const left = walls(-BESIDE);
    const right = left.length ? walls(BESIDE) : [];
    const wall = middle.find((d) => [left, right].every((list) => list.some((e) => Math.abs(d - e) < SAME)));
    return wall === undefined ? null : wall;
};
