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
 * A storm's lightning, far off and soft: one glow low in the sky every several seconds, and its thunder some seconds later when
 * the room has a recording of one. With reduced motion there is neither.
 *
 * @module     vrroomruntime_builtin/storm
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {decodeAudio} from 'vrroomruntime_builtin/environment';

/** @var {number} Seconds from one flash's turn to the next, and how much later than its turn one may come. */
const EVERY = 10;
const LATER = 3;

/** @var {number} Seconds a flash takes to swell, and to fade to about a third: slow, so that nothing flickers. */
const RISE = 0.8;
const FADE = 0.9;

/** @var {number} How far off it is (m): within the least a camera sees, behind what stands in the room. */
const FAR = 140;

/**
 * A number from 0 to 1 that is always the same for the same flash.
 *
 * @param {number} n The flash.
 * @param {number} salt What the number is for.
 * @returns {number}
 */
const chance = (n, salt) => {
    const x = Math.sin((n + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * One flash.
 *
 * @param {number} n Which, from 0.
 * @returns {Object} {at (seconds since the storm began), bearing (radians), thunder (when it is heard)}
 */
export const flashOf = (n) => {
    const at = n * EVERY + 2 + LATER * chance(n, 1);
    return {at: at, bearing: chance(n, 2) * Math.PI * 2, thunder: at + 1.5 + 2 * chance(n, 3)};
};

/**
 * How bright the sky is at a moment.
 *
 * @param {number} seconds Since the storm began.
 * @returns {Object} {n: the flash, light: 0 to 1}
 */
export const lightAt = (seconds) => {
    const n = Math.max(0, Math.floor(seconds / EVERY));
    const since = seconds - flashOf(n).at;
    if (since < 0 || since > RISE + FADE * 4.6) {
        return {n: n, light: 0};
    }
    const up = since / RISE;
    return {n: n, light: up < 1 ? up * up * (3 - 2 * up) : Math.exp((RISE - since) / FADE)};
};

/**
 * The room's thunder: fetched with the storm, decoded once sounds may play.
 *
 * @param {Object|null} thunder {url, gain} of the room, or null.
 * @param {Object} sound The sound module: {audioOutput}.
 * @returns {Function} Plays it once.
 */
export const createThunder = (thunder, sound) => {
    if (!thunder || !thunder.url || typeof window.fetch !== 'function') {
        return () => null;
    }
    const data = window.fetch(thunder.url, {credentials: 'same-origin'})
        .then((response) => (response.ok ? response.arrayBuffer() : null)).catch(() => null);
    let decoded = null;
    return (share = 1) => {
        const out = sound.audioOutput();
        if (!out) {
            return;
        }
        decoded = decoded || data.then((buffer) => (buffer ? decodeAudio(out.context, buffer) : null)).catch(() => null);
        decoded.then((buffer) => {
            if (buffer) {
                const source = out.context.createBufferSource();
                const level = out.context.createGain();
                source.buffer = buffer;
                level.gain.value = thunder.gain * share;
                source.connect(level);
                level.connect(out.output);
                source.start();
            }
            return;
        }).catch(() => null);
    };
};

/**
 * The lightning of a storm.
 *
 * @param {Object} THREE three.js.
 * @param {Object} options {parent (the room's group), reduced() (reduced motion), thunder() (plays it),
 *     compile(object) (makes ready what it is drawn with)}
 * @returns {Object} {object, update(seconds, walker), dispose()}
 */
export const createStorm = (THREE, options) => {
    const material = new THREE.ShaderMaterial({
        uniforms: {light: {value: 0}},
        vertexShader: 'varying vec2 at;\nvoid main() {\n    at = uv * 2.0 - 1.0;\n'
            + '    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);\n}',
        fragmentShader: 'uniform float light;\nvarying vec2 at;\nvoid main() {\n'
            + '    float edge = max(0.0, 1.0 - dot(at, at));\n'
            + '    gl_FragColor = vec4(0.78, 0.84, 1.0, 0.55 * light * edge * edge);\n}',
        transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const object = new THREE.Mesh(new THREE.PlaneGeometry(170, 90), material);
    object.name = 'vrroom-lightning';
    object.visible = false;
    options.parent.add(object);
    if (options.compile) {
        options.compile(object);
    }
    let heard = -1;
    return {
        object: object,
        /**
         * A frame.
         *
         * @param {number} seconds Since the storm began.
         * @param {Object|null} walker The walker's place in the room (x, z).
         */
        update(seconds, walker) {
            const {n, light} = lightAt(seconds);
            const flash = flashOf(n);
            object.visible = light > 0.01 && !options.reduced();
            if (object.visible) {
                const {x, z} = walker || {x: 0, z: 0};
                material.uniforms.light.value = light;
                object.position.set(x + Math.sin(flash.bearing) * FAR, 30, z + Math.cos(flash.bearing) * FAR);
                object.rotation.y = flash.bearing + Math.PI;
            }
            if (n > heard && seconds >= flash.thunder) {
                heard = n;
                // One that was due while the page slept is not made up for.
                if (seconds < flash.thunder + 1 && !options.reduced()) {
                    options.thunder();
                }
            }
        },
        /** The storm is over. */
        dispose() {
            object.removeFromParent();
            object.geometry.dispose();
            material.dispose();
        },
    };
};
