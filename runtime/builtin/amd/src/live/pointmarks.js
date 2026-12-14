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
 * Marks drawn for the people in a live room at a table (REVIEW-rods-readiness-2026-12-15 stage 3):
 *
 * - a pointer: a thin ray from a person to the point they show on the table, and a dot there; desktop and phone
 *   people point with P or the Point button (pointer.js), and their pose carries the point (pt, codec.js);
 * - a name tag over a thing someone else holds (a rod), so the others see who has it; the list view says the same
 *   in words (listview.js).
 *
 * Both are made only when used (a pointer while someone points, a tag while someone holds a thing), and are not
 * clicked or hit by rays (raycast is off).
 *
 * @module     vrroomruntime_builtin/live/pointmarks
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * @var {Object} The pointer: ray radius and dot radius (m), its colour, where the ray starts below and to the right of
 * the head (m), and the longest ray drawn (m).
 */
export const POINTER = Object.freeze({ray: 0.0025, dot: 0.012, colour: 0xffb000, below: 0.35, right: 0.18, longest: 8});

/** @var {Object} The name tag: its height (m), how far above the held thing it floats (m), and the longest name shown. */
export const TAG = Object.freeze({height: 0.045, above: 0.05, chars: 24});

/**
 * Where a pointer's ray starts: below and to the right of the head, as a hand held out would be.
 *
 * @param {number[]} head [x, y, z, qx, qy, qz, qw] (room).
 * @returns {number[]} [x, y, z]
 */
export const rayStart = (head) => {
    const [qx, qy, qz, qw] = [Number(head[3]) || 0, Number(head[4]) || 0, Number(head[5]) || 0, Number(head[6]) || 1];
    // The head's right (+x turned by the head's quaternion), kept level.
    const rx = 1 - 2 * (qy * qy + qz * qz);
    const rz = 2 * (qx * qz - qw * qy);
    const len = Math.hypot(rx, rz) || 1;
    return [(Number(head[0]) || 0) + rx / len * POINTER.right, (Number(head[1]) || 0) - POINTER.below,
        (Number(head[2]) || 0) + rz / len * POINTER.right];
};

/**
 * Turn an object off for raycasts and shadows.
 *
 * @param {Object} object THREE.Object3D.
 * @returns {Object} the object
 */
const inert = (object) => {
    object.traverse((child) => {
        child.raycast = () => undefined;
        child.castShadow = false;
        child.receiveShadow = false;
    });
    return object;
};

/**
 * A pointer mark: a thin ray and a dot, hidden until shown.
 *
 * @param {Object} THREE three.js.
 * @returns {Object} {object, show(from, to), hide(), dispose()}
 */
export const createPointerMark = (THREE) => {
    const material = new THREE.MeshBasicMaterial({color: POINTER.colour, transparent: true, opacity: 0.85,
        depthWrite: false});
    const rod = new THREE.CylinderGeometry(POINTER.ray, POINTER.ray, 1, 6, 1, true);
    rod.translate(0, 0.5, 0);
    const ray = new THREE.Mesh(rod, material);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(POINTER.dot, 12, 8), material);
    const object = new THREE.Group();
    object.name = 'vrroom-pointer';
    object.add(ray, dot);
    object.visible = false;
    inert(object);
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    return {
        object: object,

        /**
         * Show the ray from one point to another (the parent's coordinates: the room).
         *
         * @param {number[]} from [x, y, z]
         * @param {number[]} to [x, y, z]
         */
        show(from, to) {
            a.set(...from.map(Number));
            b.set(...to.map(Number));
            dot.position.copy(b);
            const length = a.distanceTo(b);
            ray.visible = length > 1e-3 && length <= POINTER.longest;
            if (ray.visible) {
                ray.position.copy(a);
                ray.scale.set(1, length, 1);
                ray.quaternion.setFromUnitVectors(up, b.sub(a).normalize());
            }
            object.visible = true;
        },

        hide() {
            object.visible = false;
        },

        dispose() {
            if (object.parent) {
                object.parent.remove(object);
            }
            rod.dispose();
            dot.geometry.dispose();
            material.dispose();
        },
    };
};

/**
 * A name tag: the name on a small rounded label that always faces the viewer (a sprite).
 *
 * @param {Object} THREE three.js.
 * @param {string} name The holder's name ('' draws nothing).
 * @returns {Object|null} {object, dispose()}, or null without a name or a canvas
 */
export const createNameTag = (THREE, name) => {
    const text = Array.from(String(name || '').replace(/\s+/g, ' ').trim()).slice(0, TAG.chars).join('');
    if (text === '' || typeof document === 'undefined') {
        return null;
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) {
        return null;
    }
    const font = '600 40px sans-serif';
    ctx.font = font;
    const width = Math.ceil(Math.min(800, (ctx.measureText(text).width || 10) + 36));
    canvas.width = width;
    canvas.height = 60;
    ctx.font = font;
    ctx.fillStyle = 'rgba(33, 37, 41, 0.82)';
    if (typeof ctx.roundRect === 'function') {
        ctx.beginPath();
        ctx.roundRect(0, 0, width, 60, 18);
        ctx.fill();
    } else {
        ctx.fillRect(0, 0, width, 60);
    }
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, 31);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({map: texture, transparent: true, depthTest: false, depthWrite: false});
    const object = new THREE.Sprite(material);
    object.name = 'vrroom-nametag';
    object.renderOrder = 10;
    object.scale.set(TAG.height * width / 60, TAG.height, 1);
    inert(object);
    return {
        object: object,
        text: text,
        dispose() {
            if (object.parent) {
                object.parent.remove(object);
            }
            texture.dispose();
            material.dispose();
        },
    };
};
