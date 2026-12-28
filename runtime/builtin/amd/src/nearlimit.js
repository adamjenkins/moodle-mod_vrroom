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
 * How near to the eye things are still drawn.
 *
 * The camera draws nothing nearer than its near limit, and the finest step of depth at a distance grows with how small that
 * limit is: with 5 cm it is over a metre at a kilometre, so that far walls and shores flicker through one another. Somebody who
 * flies high has nothing before their eyes, and the limit can be larger there: here it grows with the distance to the nearest
 * thing that is drawn, and is back at the room's own before anything could be cut off. On foot it is always the room's own.
 *
 * The camera has the larger limit only while a frame is drawn: whoever aims, measures or copies it between frames finds it as
 * ever. A headset is told of it by three.js, which passes the camera's near limit to the session.
 *
 * The distance is measured now and then, to the triangles themselves (a sky or a shore lies all round, so their boxes say
 * nothing); in between, the way flown since then is taken off it, and a little for what moves by itself. Loose dots (rain,
 * stars) are not looked at: one that is not drawn before the eye is not missed.
 *
 * @module     vrroomruntime_builtin/nearlimit
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {LEAST, RUN, runBoxes} from 'vrroomruntime_builtin/quickrays';

/**
 * @var {Object} levels the limits there are (m), so that it changes seldom; headset the largest in a headset, where hands and
 *     what fades the view are close to the eyes; veil the largest on a screen while something hangs right before the eyes;
 *     share, how much of the distance to the nearest thing it may be (at the corner of a wide view a thing is less far ahead
 *     than it is away); every, how often the distance is measured (ms); reach, how far it is measured (m); moves, what things
 *     may come nearer by themselves meanwhile (m); more, how much more than a level needs before it is taken.
 */
export const NEAR = Object.freeze({levels: Object.freeze([0.1, 0.2, 0.4, 0.8]), headset: 0.1, veil: 0.1, share: 0.25, every: 250,
    reach: 30, moves: 4, more: 1.25});

/**
 * The least a matrix makes of a length.
 *
 * @param {number[]} m matrixWorld elements
 * @returns {number}
 */
const leastScale = (m) => Math.min(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10]));

/**
 * How far a point is from a box.
 *
 * @param {Object} p The point.
 * @param {Float32Array} boxes Boxes (quickrays.js).
 * @param {number} k Where the box begins there.
 * @returns {number}
 */
const toBox = (p, boxes, k) => Math.hypot(Math.max(boxes[k] - p.x, 0, p.x - boxes[k + 3]),
    Math.max(boxes[k + 1] - p.y, 0, p.y - boxes[k + 4]), Math.max(boxes[k + 2] - p.z, 0, p.z - boxes[k + 5]));

/**
 * What measures how far the nearest thing drawn is from a point.
 *
 * @param {Object} THREE three.js namespace.
 * @returns {Function} (root, eye, skip, reach) → metres, at most reach
 */
export const createClearance = (THREE) => {
    const inverse = new THREE.Matrix4();
    const place = new THREE.Matrix4();
    const local = new THREE.Vector3();
    const point = new THREE.Vector3();
    const sphere = new THREE.Sphere();
    const triangle = new THREE.Triangle();

    // The ball round a whole thing, wherever its bones or a shader bend it.
    const toBall = (geometry, matrix, eye) => {
        if (!geometry.boundingSphere) {
            geometry.computeBoundingSphere();
        }
        sphere.copy(geometry.boundingSphere).applyMatrix4(matrix);
        return Math.max(0, eye.distanceTo(sphere.center) - sphere.radius * 2);
    };

    const toTriangles = (mesh, eye, most) => {
        const {geometry} = mesh;
        const {index} = geometry;
        const {position} = geometry.attributes;
        const scale = leastScale(mesh.matrixWorld.elements);
        if (!(scale > 0)) {
            return most;
        }
        const count = index ? index.count : position.count;
        local.copy(eye).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
        let best = most / scale;
        const test = (from, to) => {
            for (let i = from; i + 2 < to; i += 3) {
                triangle.a.fromBufferAttribute(position, index ? index.getX(i) : i);
                triangle.b.fromBufferAttribute(position, index ? index.getX(i + 1) : i + 1);
                triangle.c.fromBufferAttribute(position, index ? index.getX(i + 2) : i + 2);
                best = Math.min(best, triangle.closestPointToPoint(local, point).distanceTo(local));
            }
        };
        const boxes = runBoxes(geometry);
        if (!boxes && count >= LEAST * 3) {
            // Large, and changing all the time.
            return toBall(geometry, mesh.matrixWorld, eye);
        }
        if (!boxes) {
            test(0, count);
            return best * scale;
        }
        for (let k = 0, at = 0; k < boxes.length; k += 6, at += RUN * 3) {
            if (toBox(local, boxes, k) < best) {
                test(at, Math.min(count, at + RUN * 3));
            }
        }
        return best * scale;
    };

    const toThing = (node, eye, most) => {
        if (node.isSprite) {
            const m = node.matrixWorld.elements;
            const size = Math.max(Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]));
            return Math.max(0, point.setFromMatrixPosition(node.matrixWorld).distanceTo(eye) - size);
        }
        const {geometry} = node;
        if (!(node.isMesh || node.isLine) || !geometry || !geometry.attributes.position || (node.material
                && node.material.visible === false)) {
            return most;
        }
        if (node.isInstancedMesh) {
            let best = most;
            for (let i = 0; i < node.count && best > 0; i++) {
                node.getMatrixAt(i, place);
                best = Math.min(best, toBall(geometry, place.premultiply(node.matrixWorld), eye));
            }
            return best;
        }
        const bends = node.isLine || node.isSkinnedMesh || node.isBatchedMesh
            || Object.keys(geometry.morphAttributes || {}).length > 0;
        return bends ? toBall(geometry, node.matrixWorld, eye) : toTriangles(node, eye, most);
    };

    return (root, eye, skip, reach) => {
        let best = reach;
        const visit = (node) => {
            if (!node.visible || node === skip || best <= 0) {
                return;
            }
            best = Math.min(best, toThing(node, eye, best));
            node.children.forEach(visit);
        };
        visit(root);
        return best;
    };
};

/**
 * Whether anything is seen that hangs on the camera itself: what darkens the view.
 *
 * @param {Object} camera
 * @returns {boolean}
 */
export const hangsBefore = (camera) => {
    let found = false;
    camera.traverseVisible((node) => {
        found = found || !!node.isMesh;
    });
    return found;
};

/**
 * The near limit of a view.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {root: Object3D whose things are drawn, skip: Object3D that goes with the eyes (the rig)}
 * @returns {Object} {before(camera, now, how), after()}
 */
export const createNearLimit = (THREE, options) => {
    const clearance = createClearance(THREE);
    const eye = new THREE.Vector3();
    // Where the distance was measured last, when, and what it was.
    const measured = {eye: new THREE.Vector3(), at: -Infinity, clear: 0};
    let level = 0;
    let changed = null;

    const choose = (most) => {
        const free = (measured.clear - eye.distanceTo(measured.eye) - NEAR.moves) * NEAR.share;
        const fits = NEAR.levels.filter((one) => one <= most && one * (one > level ? NEAR.more : 1) <= free);
        return fits.length ? fits[fits.length - 1] : 0;
    };

    return {
        /**
         * Before a frame is drawn: give the camera the limit it can have now.
         *
         * @param {Object} camera The camera the frame is drawn from.
         * @param {number} now ms
         * @param {Object} how {flying: whether it may grow at all, headset: in an immersive session, close: something
         *     that belongs to the visitor is near the camera}
         */
        before(camera, now, how) {
            if (!how.flying) {
                level = 0;
                measured.at = -Infinity;
                return;
            }
            eye.setFromMatrixPosition(camera.matrixWorld);
            if (now - measured.at >= NEAR.every) {
                measured.at = now;
                measured.eye.copy(eye);
                measured.clear = clearance(options.root, eye, options.skip, NEAR.reach);
            }
            const veil = how.close || hangsBefore(camera) ? NEAR.veil : Infinity;
            level = choose(Math.min(veil, how.headset ? NEAR.headset : Infinity));
            if (level <= camera.near) {
                return;
            }
            changed = {camera: camera, near: camera.near, headset: how.headset};
            camera.near = level;
            if (!how.headset) {
                // (In a headset the session makes the projection, and three.js tells it of the limit.)
                camera.updateProjectionMatrix();
            }
        },

        /** After it is drawn: the camera as it was. */
        after() {
            if (!changed) {
                return;
            }
            const {camera, near, headset} = changed;
            changed = null;
            camera.near = near;
            if (!headset) {
                camera.updateProjectionMatrix();
            }
        },
    };
};
