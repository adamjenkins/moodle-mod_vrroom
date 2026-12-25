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
 * The disc of a room's sky: a sun or a moon that the room's fog leaves out (the room's key disc, or the scene's own).
 *
 * It stands in one direction, seen from every place of the room and by each eye alike. It lies behind everything of the room but
 * its sky dome (the object named "sky"), just before that one, and hills and houses cover it.
 *
 * In a room whose fog ends in its background (fogcull.js) a thing covers it only as much as the fog lets the thing be seen: a
 * mast the dust has swallowed cuts no piece out of the sun. For that the disc is drawn in layers, each at the depth where the
 * fog has taken a part more. The ground is there swallowed too, so the disc ends a little below the height of the
 * eyes, about where the ground begins to be seen.
 *
 * @module     vrroomruntime_builtin/skydisc
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {endsInBackground} from 'vrroomruntime_builtin/fogcull';

/** @var {Object} The limits of sky_disc.php, and what a disc is that leaves a value out. */
export const DISC = Object.freeze({yaw: [-180, 180, 0], height: [-10, 90, 20], size: [0.5, 60, 6], soft: [0, 1, 0.2]});
export const DISC_COLOUR = '#fff1d6';

/** @var {string} The room's sky dome. */
const DOME = 'sky';

/** @var {number} Of the way to the dome (the clouds hang a little before it) and, without one, to the end of what is drawn. */
const BEFORE_DOME = 0.94;
const BEFORE_END = 0.97;

/** @var {number} The layers of the disc, and between which heights over the eyes (their sine) it fades out in such a fog. */
const LAYERS = 8;
const GONE = -0.05;
const WHOLE = -0.02;

const VERTEX = `
attribute float layer;
uniform float fogged;
uniform float fognear;
uniform float fogfar;
varying vec2 vAt;
varying vec3 vRay;
varying float vLayer;
void main() {
    vAt = position.xy;
    vLayer = layer;
    vec4 place = modelMatrix * vec4(position, 1.0);
    vRay = place.xyz - cameraPosition;
    vec4 seen = viewMatrix * place;
    // Nearer along the same ray: the same place in the picture, at the depth where the fog has taken this layer's part.
    if (fogged > 0.5 && seen.z < -0.01) {
        seen.xyz *= min(1.0, mix(fognear, fogfar, layer / LAYERS) / -seen.z);
    }
    gl_Position = projectionMatrix * seen;
}`;

const FRAGMENT = `
uniform vec3 colour;
uniform float soft;
uniform float fogged;
varying vec2 vAt;
varying vec3 vRay;
varying float vLayer;
void main() {
    float all = 1.0 - smoothstep(1.0 - max(soft, 0.02), 1.0, length(vAt));
    if (fogged > 0.5) {
        all *= smoothstep(GONE, WHOLE, normalize(vRay).y);
    }
    // So much that the first n layers together are n parts of all.
    gl_FragColor = vec4(colour, all / (LAYERS - all * (vLayer - 1.0)));
    #include <colorspace_fragment>
}`;

/**
 * The disc of a room's surroundings, every value there and within its limits.
 *
 * @param {Object|null} environment The scene's environment.
 * @returns {Object|null} {yaw, height, size, soft, color}, or null: none.
 */
export const discOf = (environment) => {
    const raw = environment ? environment.disc : null;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return null;
    }
    const disc = {color: /^#[0-9a-f]{6}$/i.test(raw.color || '') ? raw.color : DISC_COLOUR};
    Object.entries(DISC).forEach(([key, [least, most, usual]]) => {
        disc[key] = typeof raw[key] === 'number' && Number.isFinite(raw[key]) ? Math.min(most, Math.max(least, raw[key])) : usual;
    });
    return disc;
};

/**
 * How far it is from a point inside a sphere to the sphere.
 *
 * @param {Object} from THREE.Vector3.
 * @param {Object} direction THREE.Vector3 of length 1.
 * @param {Object} sphere THREE.Sphere.
 * @returns {number|null} Metres; null from outside.
 */
const wayOut = (from, direction, sphere) => {
    const out = from.clone().sub(sphere.center);
    const along = out.dot(direction);
    const left = sphere.radius * sphere.radius - out.lengthSq();
    return left > 0 ? Math.sqrt(along * along + left) - along : null;
};

/**
 * A round of radius 1 for each layer, one upon the other.
 *
 * @param {Object} THREE three.js.
 * @returns {Object} THREE.BufferGeometry
 */
const layersOf = (THREE) => {
    const round = new THREE.CircleGeometry(1, 48);
    const at = Array.from(round.getAttribute('position').array);
    const corners = Array.from(round.getIndex().array);
    const each = Array.from({length: LAYERS}, (none, i) => i);
    const all = new THREE.BufferGeometry();
    all.setAttribute('position', new THREE.Float32BufferAttribute(each.flatMap(() => at), 3));
    all.setAttribute('layer', new THREE.Float32BufferAttribute(each.flatMap((i) => new Array(at.length / 3).fill(i + 1)), 1));
    all.setIndex(each.flatMap((i) => corners.map((corner) => corner + i * at.length / 3)));
    round.dispose();
    return all;
};

/**
 * The disc as a thing of the room.
 *
 * @param {Object} THREE three.js.
 * @param {Object} disc discOf()'s.
 * @param {Object|null} model The room's model.
 * @returns {Object} THREE.Mesh
 */
export const createSkyDisc = (THREE, disc, model) => {
    const yaw = THREE.MathUtils.degToRad(disc.yaw);
    const height = THREE.MathUtils.degToRad(disc.height);
    const half = THREE.MathUtils.degToRad(disc.size / 2);
    const direction = new THREE.Vector3(-Math.sin(yaw) * Math.cos(height), Math.sin(height), -Math.cos(yaw) * Math.cos(height));
    const facing = new THREE.Quaternion().setFromEuler(new THREE.Euler(height, yaw, 0, 'YXZ'));
    const uniforms = {colour: {value: new THREE.Color(disc.color)}, soft: {value: disc.soft}, fogged: {value: 0},
        fognear: {value: 0}, fogfar: {value: 0}};
    const mesh = new THREE.Mesh(layersOf(THREE), new THREE.ShaderMaterial({
        uniforms: uniforms, defines: {LAYERS: LAYERS.toFixed(1), GONE: GONE, WHOLE: WHOLE},
        vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, fog: false, toneMapped: false,
    }));
    mesh.name = 'vrroom-skydisc';
    mesh.frustumCulled = false;
    // The first of what lets light through: glass, rain and labels are drawn over it.
    mesh.renderOrder = -1;
    mesh.raycast = () => undefined;

    const sky = model ? model.getObjectByName(DOME) : null;
    const eye = new THREE.Vector3();
    const place = new THREE.Vector3();
    const size = new THREE.Vector3();
    const dome = new THREE.Sphere();
    const box = new THREE.Box3();
    let measured = null;
    // Asked before each eye's picture, after everything has its place and before this mesh is put into the eye's view.
    mesh.onBeforeRender = (renderer, scene, camera) => {
        eye.setFromMatrixPosition(camera.matrixWorld);
        const fogged = !!scene && endsInBackground(scene);
        uniforms.fogged.value = fogged ? 1 : 0;
        uniforms.fognear.value = fogged ? scene.fog.near : 0;
        uniforms.fogfar.value = fogged ? scene.fog.far : 0;
        if (sky && (!measured || !measured.equals(sky.matrixWorld))) {
            measured = sky.matrixWorld.clone();
            box.setFromObject(sky);
            box.getCenter(dome.center);
            box.getSize(size);
            // A dome is often cut off at the ground: half its width is its radius, round the middle of its foot.
            dome.radius = Math.max(size.x, size.z) / 2;
            dome.center.y = Math.max(box.min.y, box.max.y - dome.radius);
        }
        const end = camera.far * BEFORE_END;
        const out = sky ? wayOut(eye, direction, dome) : null;
        const distance = out === null ? end : Math.min(end, out * BEFORE_DOME);
        const radius = distance * Math.tan(half);
        mesh.matrixWorld.compose(place.copy(eye).addScaledVector(direction, distance), facing, size.set(radius, radius, radius));
    };
    return mesh;
};
