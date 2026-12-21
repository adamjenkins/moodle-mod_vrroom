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
 * Picture tiles of avatar parts for the avatar designer (local_vravatar), drawn by the same builder
 * as the live avatars (live/avatarmodel-lazy.js), so a tile shows exactly what the others will see.
 *
 * Public API, version PART_TILE_API = 1 (a change of signature or meaning gets a new version):
 *
 *     renderPartTile(key, value, size = 96, appearance = null) → Promise<string>
 *
 * - key: a key of the "vrroom-avatar/1" document (a CHOICES key or a FLAGS key of avatarmodel.js);
 * - value: the value to show for that key (a string of CHOICES[key], or a boolean for a flag);
 * - size: width and height of the tile in pixels, 16 to 512 (default 96);
 * - appearance: the rest of the design (object or JSON text, cleaned with cleanAppearance()), or
 *   null for the default appearance.
 * The promise resolves with a PNG data URL ('data:image/png;base64,...') of a transparent tile, and
 * rejects when WebGL is not available. Face and head keys (head, skin, hair, haircolor, eyes, brows,
 * nose, ears, beard, glasses, hat, face) show the head close up; "hands" and "handcolor" the whole avatar
 * holding both hands up in front, palms to the viewer; everything else the whole avatar. Tiles are
 * drawn one at a time on one shared offscreen WebGLRenderer, which is disposed TILE_IDLE ms after
 * the last tile. Costume models (outfit, the pirate hat) are not loaded: such tiles show the avatar
 * without the model.
 *
 * @module     vrroomruntime_builtin/live/parttile
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import * as THREE from 'vrroomruntime_builtin/three-lazy';
import {createAvatar, cleanAppearance, DEFAULT_APPEARANCE, CHOICES, FLAGS, STANDING_HEAD_HEIGHT}
    from 'vrroomruntime_builtin/live/avatarmodel-lazy';

/** Version of the public API of this module. */
export const PART_TILE_API = 1;

/** The shared renderer is disposed this long after the last tile (ms). */
export const TILE_IDLE = 15000;

/** Smallest, default and largest tile (px). */
const SIZE = Object.freeze({min: 16, normal: 96, max: 512});

/** Keys shown as a close-up of the head. */
const HEAD_KEYS = Object.freeze(['head', 'skin', 'hair', 'haircolor', 'eyes', 'brows', 'nose', 'ears', 'beard', 'glasses',
    'hat', 'face']);

/** Keys shown as the whole avatar with its hands up. */
const HAND_KEYS = Object.freeze(['hands', 'handcolor']);

/** The shared renderer, its canvas and the timer that disposes it. */
let shared = null;
let idletimer = null;

/** The tile being drawn (tiles are drawn one after another). */
let queue = Promise.resolve();

/**
 * The shared renderer, made on first use.
 *
 * @returns {Object} {renderer, canvas}
 */
const sharedRenderer = () => {
    if (idletimer) {
        window.clearTimeout(idletimer);
        idletimer = null;
    }
    if (!shared) {
        const canvas = document.createElement('canvas');
        const renderer = new THREE.WebGLRenderer({canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true});
        renderer.setPixelRatio(1);
        renderer.setClearColor(0x000000, 0);
        shared = {renderer: renderer, canvas: canvas};
    }
    return shared;
};

/**
 * Dispose the shared renderer TILE_IDLE ms from now, unless another tile is asked for.
 */
const scheduleDispose = () => {
    if (idletimer) {
        window.clearTimeout(idletimer);
    }
    idletimer = window.setTimeout(() => {
        idletimer = null;
        if (shared) {
            shared.renderer.dispose();
            if (typeof shared.renderer.forceContextLoss === 'function') {
                shared.renderer.forceContextLoss();
            }
            shared = null;
        }
    }, TILE_IDLE);
};

/**
 * The appearance of a tile: the design with the one value set.
 *
 * @param {string} key Document key.
 * @param {*} value Value for it.
 * @param {Object|string|null} appearance The rest of the design.
 * @returns {Object} A clean appearance.
 */
const tileAppearance = (key, value, appearance) => {
    const base = Object.assign({}, cleanAppearance(appearance) || DEFAULT_APPEARANCE);
    if (FLAGS.indexOf(key) >= 0) {
        base[key] = value === true;
    } else if (CHOICES[key] || key === 'outfit') {
        base[key] = value;
    }
    // A tile of a set worn together (layers) shows its single value as it always was, not the design's list.
    if (base.layers && Object.prototype.hasOwnProperty.call(base.layers, key)) {
        base.layers = Object.assign({}, base.layers);
        delete base.layers[key];
    }
    return cleanAppearance(base) || Object.assign({}, DEFAULT_APPEARANCE);
};

/**
 * Hand poses for a tile with the hands up in front, palms to a viewer at -Z (fingers up, the back
 * of the hand towards +Z).
 *
 * @returns {Object} {l, r} poses of 7.
 */
const raisedHands = () => {
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
        new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0)));
    const q = [turn.x, turn.y, turn.z, turn.w];
    const y = STANDING_HEAD_HEIGHT - 0.35;
    return {l: [-0.24, y, -0.28].concat(q), r: [0.24, y, -0.28].concat(q)};
};

/**
 * Draw one tile now (on the shared renderer).
 *
 * @param {string} key Document key.
 * @param {*} value Value.
 * @param {number} size Pixels.
 * @param {Object|string|null} appearance The rest of the design.
 * @returns {Promise<string>} PNG data URL.
 */
const drawTile = async(key, value, size, appearance) => {
    const {renderer, canvas} = sharedRenderer();
    renderer.setSize(size, size, false);
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-1, 3, -2);
    scene.add(sun);
    const avatar = createAvatar(THREE, tileAppearance(key, value, appearance), {name: '', seed: 'tile'});
    ['label', 'ring'].forEach((name) => {
        const part = avatar.group.getObjectByName(name);
        if (part) {
            part.visible = false;
        }
    });
    scene.add(avatar.group);
    const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 20);
    const head = STANDING_HEAD_HEIGHT;
    if (HAND_KEYS.indexOf(key) >= 0) {
        const hands = raisedHands();
        avatar.setPose({h: [0, head, 0, 0, 0, 0, 1], l: hands.l, r: hands.r}, 'vr');
        camera.position.set(0, head - 0.3, -1.6);
        camera.lookAt(0, head - 0.32, 0);
    } else if (HEAD_KEYS.indexOf(key) >= 0) {
        camera.position.set(0, head + 0.03, -0.75);
        camera.lookAt(0, head + 0.01, 0);
    } else {
        // The whole avatar, head to feet, standing as a desktop person (the arms hang, the legs stand).
        avatar.setPose({h: [0, head, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
        camera.position.set(0, head * 0.56, -3.75);
        camera.lookAt(0, head * 0.55, 0);
    }
    try {
        renderer.render(scene, camera);
        return canvas.toDataURL('image/png');
    } finally {
        avatar.dispose();
        scene.clear();
    }
};

/**
 * Draw a picture tile of one avatar part (see the module description for the whole contract).
 *
 * @param {string} key A key of the "vrroom-avatar/1" document (CHOICES or FLAGS of avatarmodel.js).
 * @param {string|boolean} value The value to show for that key.
 * @param {number} [size=96] Tile width and height in pixels (16 to 512).
 * @param {Object|string|null} [appearance=null] The rest of the design, or null for the default.
 * @returns {Promise<string>} A PNG data URL of the tile (transparent background); rejects without WebGL.
 */
export const renderPartTile = (key, value, size = SIZE.normal, appearance = null) => {
    const pixels = Math.round(Math.min(SIZE.max, Math.max(SIZE.min, Number(size) || SIZE.normal)));
    const job = queue.then(() => drawTile(String(key), value, pixels, appearance));
    // The next tile waits for this one, whether it worked or not.
    queue = job.catch(() => undefined).then(() => scheduleDispose());
    return job;
};
