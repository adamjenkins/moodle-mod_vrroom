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
 * What Enter takes in the room, for whoever works it by keyboard alone.
 *
 * What the middle of the view holds comes first. A level view never has a bowl on the ground or a bell overhead in its middle:
 * then it is the nearest thing in front of the visitor that does something, near enough and in plain sight. Of two about
 * equally near, the one nearer the middle of the view. The viewer marks it beforehand as it marks what the pointer is on.
 *
 * @module     vrroomruntime_builtin/keytarget
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {isDecal} from 'vrroomruntime_builtin/util';

/** @var {number} How near, over the floor, a thing must be (m). */
export const NEAR = 2.5;

/** @var {number} How far from the eyes it may be at most (m): a bell overhead, not the floor above. */
const FAR = 4;

/** @var {number} How far to the side of the way one looks still counts as in front (degrees). */
const FRONT = 60;

/** @var {number} Two things whose distances differ by less than this are equally near (m). */
const ALIKE = 0.4;

/** @var {number} How far before a point something may stand and still not hide it (m): the thing's own surface. */
const SKIN = 0.05;

/**
 * What a ray meets first that counts: a thing one can use, or what stands before it. Lines and what is not shown never count.
 * Pictures of light and shade (decals) stop nothing, as they stop no walker, unless they are themselves a thing to use.
 *
 * @param {Object[]} hits THREE intersections, nearest first.
 * @param {Object} env {isShown(object), find(object) → the interactable's id or null, isScenery(id) → only there to be seen}
 * @returns {Object|null} {id, hit}, or null: nothing, or something solid that does nothing.
 */
export const firstMet = (hits, env) => {
    for (const hit of hits) {
        const object = hit.object;
        if (!env.isShown(object) || object.isLine || object.isLineSegments) {
            continue;
        }
        const id = env.find(object);
        if (id !== null && !(isDecal(object) && env.isScenery(id))) {
            return {id: id, hit: hit};
        }
        if (object.isSprite || isDecal(object)) {
            continue;
        }
        return null;
    }
    return null;
};

/**
 * The nearest of some things; of those about equally near, the one nearest the middle of the view.
 *
 * @param {Object[]} list [{distance (m), angle (degrees off the way one looks), ...}]
 * @returns {Object|null}
 */
export const nearestOf = (list) => {
    const least = Math.min(...list.map((one) => one.distance));
    return list.filter((one) => one.distance <= least + ALIKE).sort((a, b) => a.angle - b.angle)[0] || null;
};

/**
 * Where a place is in the picture; one out of the picture lies past the edge nearest to it, also when it is beside or behind
 * the eyes.
 *
 * @param {Object} at THREE.Vector3 in the world; changed.
 * @param {Object} camera
 * @returns {Object} {x, y} -1..1 in the picture, more outside it
 */
export const edgePoint = (at, camera) => {
    at.applyMatrix4(camera.matrixWorldInverse);
    const scale = camera.projectionMatrix.elements;
    // Never quite beside the eyes: there the picture has no end.
    const depth = Math.max(0.1, -at.z);
    return {x: at.x * scale[0] / depth, y: at.y * scale[5] / depth};
};

/**
 * Make the finder of a room's nearest thing.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera, things() → [{object, item}] those one can use, targets() → Object3D[] all that can hide one,
 *     isShown(object)}
 * @returns {Object} {nearest() → [{item, object, distance, angle}] in front, near and in plain sight, for nearestOf()}
 */
export const createKeyTarget = (THREE, env) => {
    const raycaster = new THREE.Raycaster();
    const eye = new THREE.Vector3();
    const look = new THREE.Vector3();
    const point = new THREE.Vector3();

    // Where a thing stands to the visitor, or null when it is too far or not in front.
    const placeOf = (thing) => {
        const box = new THREE.Box3().setFromObject(thing.object);
        if (box.isEmpty()) {
            return null;
        }
        box.clampPoint(eye, point);
        const away = {x: point.x - eye.x, z: point.z - eye.z};
        const distance = Math.hypot(away.x, away.z);
        if (distance > NEAR || point.distanceTo(eye) > FAR) {
            return null;
        }
        const turn = (x, z) => Math.abs(Math.atan2(look.x * z - look.z * x, look.x * x + look.z * z)) * 180 / Math.PI;
        const middle = box.getCenter(new THREE.Vector3());
        // Right underfoot or overhead there is no side.
        const angle = distance < 0.1 ? 0 : Math.min(turn(away.x, away.z), turn(middle.x - eye.x, middle.z - eye.z));
        return angle > FRONT ? null : {item: thing.item, object: thing.object, distance: distance, angle: angle, box: box};
    };

    // Whether an object is a thing's own.
    const isOf = (object, thing) => {
        for (let o = object; o; o = o.parent) {
            if (o === thing) {
                return true;
            }
        }
        return false;
    };

    // Whether one sees it from here: its middle, its top or one of its sides, with nothing solid before it.
    const isSeen = (place) => {
        const {box} = place;
        const middle = box.getCenter(new THREE.Vector3());
        const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.4);
        const targets = env.targets();
        return [[0, 0, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([x, y, z]) => {
            point.set(middle.x + x * half.x, middle.y + y * half.y, middle.z + z * half.z);
            const far = point.distanceTo(eye);
            raycaster.set(eye, point.clone().sub(eye).normalize());
            raycaster.far = far;
            const hit = raycaster.intersectObjects(targets, true).find((h) => env.isShown(h.object) && !h.object.isLine
                && !h.object.isLineSegments && !h.object.isSprite && (!isDecal(h.object) || isOf(h.object, place.object)));
            return !hit || isOf(hit.object, place.object) || hit.distance > far - SKIN;
        });
    };

    return {
        nearest() {
            env.camera.updateMatrixWorld(true);
            env.camera.getWorldPosition(eye);
            env.camera.getWorldDirection(look);
            raycaster.camera = env.camera;
            // From near to far, and no further than those that are about as near as the first one seen: each look costs.
            const seen = [];
            const places = env.things().map(placeOf).filter(Boolean).sort((a, b) => a.distance - b.distance);
            for (const place of places) {
                if (seen.length && place.distance > seen[0].distance + ALIKE) {
                    break;
                }
                if (isSeen(place)) {
                    seen.push(place);
                }
            }
            return seen;
        },
    };
};
