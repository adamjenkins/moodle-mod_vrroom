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
 * The dark rim round the view while the visitor is carried in a headset: what passes at the edge of the eye is what makes
 * people sick, so it is dimmed as long as the picture moves by itself. On a screen the page draws one (styles.css,
 * vrroom-inside-vignette), which a headset never shows.
 *
 * It is part of a ball round the head, open in front, and hangs on the camera: both eyes see it in the same place. It is
 * drawn over everything but the fade to black (fadeveil.js).
 *
 * @module     vrroomruntime_builtin/comfortrim
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {Object} radius of the ball (m), its rings [degrees from straight ahead, how dark], parts of a ring, fade (s). */
export const RIM = Object.freeze({radius: 2, rings: [[24, 0], [36, 0.7], [50, 0.9], [120, 0.9]], parts: 48, fade: 0.4});

/**
 * Create the rim, hung on the visitor's camera and not seen until it is asked for.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} camera The visitor's camera.
 * @returns {Object} {mesh, update(dt, on)}
 */
export const createComfortRim = (THREE, camera) => {
    const places = [];
    const colours = [];
    const faces = [];
    RIM.rings.forEach(([degrees, dark], ring) => {
        const angle = degrees * Math.PI / 180;
        for (let i = 0; i < RIM.parts; i++) {
            const round = i / RIM.parts * 2 * Math.PI;
            places.push(Math.sin(angle) * Math.cos(round) * RIM.radius, Math.sin(angle) * Math.sin(round) * RIM.radius,
                -Math.cos(angle) * RIM.radius);
            colours.push(0, 0, 0, dark);
            if (ring > 0) {
                const next = (i + 1) % RIM.parts;
                const [a, b, c, d] = [[ring - 1, i], [ring - 1, next], [ring, i], [ring, next]]
                    .map(([row, part]) => row * RIM.parts + part);
                faces.push(a, c, b, b, c, d);
            }
        }
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 4));
    geometry.setIndex(faces);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, opacity: 0,
        depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false}));
    mesh.name = 'vrroom-comfort-rim';
    mesh.renderOrder = 999;
    mesh.frustumCulled = false;
    mesh.visible = false;
    // It is not a thing of the room: nothing that looks for one meets it.
    mesh.raycast = () => undefined;
    camera.add(mesh);
    return {
        mesh: mesh,

        /**
         * Each frame: bring it in or take it away, softly.
         *
         * @param {number} dt Seconds since the last frame.
         * @param {boolean} on Whether the visitor is carried in a headset now.
         */
        update(dt, on) {
            const step = Math.max(0, dt) / RIM.fade;
            const now = mesh.material.opacity;
            mesh.material.opacity = on ? Math.min(1, now + step) : Math.max(0, now - step);
            mesh.visible = mesh.material.opacity > 0;
        },
    };
};
