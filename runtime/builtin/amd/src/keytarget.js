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

import {eventsOf, handleSpec} from 'vrroomruntime_builtin/handlesteps';
import {heldEvents, heldSpec} from 'vrroomruntime_builtin/held';
import {isDecal} from 'vrroomruntime_builtin/util';

/** @var {number} How near, over the floor, a thing must be (m). */
export const NEAR = 2.5;

/** @var {number} How far from the eyes it may be at most (m): a bell overhead, not the floor above. */
const FAR = 4;

/** @var {number} How far to the side of the way one looks still counts as in front (degrees). */
const FRONT = 60;

/** @var {number} Two things whose distances differ by less than this are equally near (m). */
const ALIKE = 0.4;

/** @var {number} From this width on a thing is measured by its surface, not by the box around it (m): three sails, a long rail. */
const WIDE = 2;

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
 * What a ray that is already aimed meets first that counts (firstMet()), within reach; a thing marked
 * as one reached from afar ("far": true) from any distance, unless something stands before it, however far off that is.
 *
 * @param {Object} raycaster THREE.Raycaster, aimed.
 * @param {Object[]} targets Object3D[] all that can be met or can hide something.
 * @param {number} reach How far one reaches (m).
 * @param {Object} env As for firstMet(), and isFar(id) → whether a thing is marked so.
 * @returns {Object|null} {id, hit}
 */
export const metWithin = (raycaster, targets, reach, env) => {
    raycaster.far = Infinity;
    const met = firstMet(raycaster.intersectObjects(targets, true), env);
    return met && (met.hit.distance <= reach || env.isFar(met.id)) ? met : null;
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
 * What one has just worked stays what Enter works while one neither goes nor looks anywhere else: a lever that has leaned out of
 * the middle of the view is still the one that is pulled further.
 *
 * @returns {Object} {keep(id, from) (from: where the eyes are, THREE.Matrix4), at(from) → the id of the thing, or ''}
 */
export const createStaying = () => {
    let kept = null;
    return {
        keep(id, from) {
            kept = {id: id, from: from.clone()};
        },
        at(from) {
            kept = kept && kept.from.equals(from) ? kept : null;
            return kept ? kept.id : '';
        },
    };
};

/**
 * What tasks hear of a thing's handle, and of how it is held.
 *
 * @param {Object} item The thing.
 * @returns {string[]}
 */
const eventsOfItem = (item) => {
    const handle = handleSpec(item);
    const held = heldSpec(item);
    return (handle ? eventsOf(handle) : []).concat(held ? heldEvents(held).map((event) => event.id) : []);
};

/**
 * What using the things of a room does now.
 *
 * @param {Object} graph The activity's tasks and rules.
 * @param {Object} state {objectives: [{id, status}], hidden: Set of ids} as the visitor sees them
 * @returns {Object} {isWanted(item) → an open task the visitor sees asks for it, isIdle(item) → using it does nothing. A thing
 *     asked for by a task that is open but not shown, or as a step of a sequence, is neither: it must not give itself away.}
 */
export const usesOf = (graph, state) => {
    const open = new Set(state.objectives.filter((o) => o.status !== 'completed').map((o) => String(o.id)));
    const shown = new Set(state.objectives.filter((o) => o.status === 'available' && !state.hidden.has(o.id))
        .map((o) => String(o.id)));
    const wanted = new Set();
    const busy = new Set();
    ((graph && graph.objectives) || []).filter((o) => open.has(String(o.id))).forEach((o) => {
        const ids = [o.target].concat(o.targets || []).filter((id) => typeof id === 'string');
        ids.forEach((id) => busy.add(id));
        if (shown.has(String(o.id)) && (o.type === 'interact' || o.type === 'collect')) {
            ids.forEach((id) => wanted.add(id));
        }
    });
    const waits = JSON.stringify(((graph && graph.rules) || []).map((rule) => rule.on || null));
    return {
        // (What is done with a thing's handle has the thing's id in front: handlesteps.js.)
        isWanted: (item) => wanted.has(item.id) || eventsOfItem(item).some((event) => wanted.has(event)),
        isIdle: (item) => item.kind === 'model' && !item.opens && !item.content && !item.line && !item.handle && !item.button
            && !busy.has(item.id) && !waits.includes(JSON.stringify(item.id)),
    };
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
 * Past which edge of the picture a place lies: where the arrow at its name points.
 *
 * @param {Object} at {x, y} of edgePoint()
 * @returns {string} 'below', 'above', 'left', 'right', or '' for one in the picture
 */
export const edgeOf = (at) => {
    const {x, y} = at;
    if (Math.max(Math.abs(x), Math.abs(y)) <= 1) {
        return '';
    }
    if (Math.abs(y) >= Math.abs(x)) {
        return y < 0 ? 'below' : 'above';
    }
    return x < 0 ? 'left' : 'right';
};

/**
 * Make the finder of a room's nearest thing.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {camera, things() → [{object, item}] those one can use, targets() → Object3D[] all that can hide one,
 *     isShown(object), isWanted(item), isIdle(item) (usesOf())}
 * @returns {Object} {nearest() → [{item, object, distance, angle}] in front, near and in plain sight, for nearestOf()}
 */
export const createKeyTarget = (THREE, env) => {
    const raycaster = new THREE.Raycaster();
    const eye = new THREE.Vector3();
    const look = new THREE.Vector3();
    const point = new THREE.Vector3();

    // The place on a thing's surface nearest to the eyes, of those in front; false when none is.
    const nearestOn = (object, isInFront, best) => {
        const triangle = new THREE.Triangle();
        const corners = [triangle.a, triangle.b, triangle.c];
        const at = new THREE.Vector3();
        const bounds = new THREE.Box3();
        // Also seen from a step or two ahead: a rail that runs past one is nearest right beside, but goes on in front.
        const ahead = new THREE.Vector3(look.x, 0, look.z).normalize();
        const from = [0, 1, 2].map((far) => eye.clone().addScaledVector(ahead, far));
        let least = FAR;
        const tryPoint = (one) => {
            triangle.closestPointToPoint(one, at);
            const far = at.distanceTo(eye);
            if (far < least && isInFront(at)) {
                least = far;
                best.copy(at);
            }
        };
        const measure = (mesh) => {
            const place = mesh.geometry.getAttribute('position');
            const index = mesh.geometry.index;
            const count = index ? index.count : place.count;
            for (let i = 0; i + 2 < count; i += 3) {
                corners.forEach((corner, j) => mesh.getVertexPosition(index ? index.getX(i + j) : i + j, corner)
                    .applyMatrix4(mesh.matrixWorld));
                if (bounds.setFromPoints(corners).distanceToPoint(eye) < least) {
                    from.forEach(tryPoint);
                }
            }
        };
        object.traverse((mesh) => {
            if (mesh.isMesh && env.isShown(mesh) && bounds.setFromObject(mesh).distanceToPoint(eye) < least) {
                measure(mesh);
            }
        });
        return least < FAR;
    };

    // Where a thing stands to the visitor, or null when it is too far or not in front.
    const placeOf = (thing) => {
        const box = new THREE.Box3().setFromObject(thing.object);
        if (box.isEmpty()) {
            return null;
        }
        const turn = (x, z) => Math.abs(Math.atan2(look.x * z - look.z * x, look.x * x + look.z * z)) * 180 / Math.PI;
        const isInFront = (at) => Math.hypot(at.x - eye.x, at.z - eye.z) < 0.1 || turn(at.x - eye.x, at.z - eye.z) <= FRONT;
        box.clampPoint(eye, point);
        if (Math.hypot(point.x - eye.x, point.z - eye.z) > NEAR || point.distanceTo(eye) > FAR) {
            return null;
        }
        const wide = box.max.x - box.min.x > WIDE || box.max.z - box.min.z > WIDE;
        if (wide && !nearestOn(thing.object, isInFront, point)) {
            return null;
        }
        const away = {x: point.x - eye.x, z: point.z - eye.z};
        const distance = Math.hypot(away.x, away.z);
        if (distance > NEAR || point.distanceTo(eye) > FAR) {
            return null;
        }
        const middle = box.getCenter(new THREE.Vector3());
        // Right underfoot or overhead there is no side.
        const aside = wide ? 180 : turn(middle.x - eye.x, middle.z - eye.z);
        const angle = distance < 0.1 ? 0 : Math.min(turn(away.x, away.z), aside);
        return angle > FRONT ? null : {item: thing.item, object: thing.object, distance: distance, angle: angle, box: box,
            at: wide ? point.clone() : null};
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
    // (Of a wide one the place nearest to the visitor.)
    const isSeen = (place) => {
        const {box} = place;
        const middle = box.getCenter(new THREE.Vector3());
        const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.4);
        const targets = env.targets();
        const tries = place.at ? [place.at] : [[0, 0, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
            .map(([x, y, z]) => new THREE.Vector3(middle.x + x * half.x, middle.y + y * half.y, middle.z + z * half.z));
        return tries.some((one) => {
            point.copy(one);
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
            // Something that does nothing makes way for what an open task asks for in the same place: a slate lying on a stone.
            const inOnePlace = (a, b) => a.min.x < b.max.x && a.max.x > b.min.x && a.min.z < b.max.z && a.max.z > b.min.z;
            const wanted = places.filter((place) => env.isWanted(place.item));
            const givesWay = (place) => env.isIdle(place.item)
                && wanted.some((other) => inOnePlace(place.box, other.box) && isSeen(other));
            for (const place of places.filter((one) => !givesWay(one))) {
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
