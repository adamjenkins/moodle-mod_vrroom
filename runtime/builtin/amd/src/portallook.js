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
 * What a door to another room looks like (an item of kind portal): a frame with a light in it, unless the room says otherwise.
 * With frame: false the room has a frame of its own there, an arch or two trees, and only what is in it is drawn; colour is the
 * light's; a picture (file) is what one sees of the place beyond.
 *
 * @module     vrroomruntime_builtin/portallook
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How thick a frame's sides are (m). */
const THICK = 0.08;

/**
 * Build it, standing on the floor and facing +z.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} look {width, height (m), frame (its colour, or null for none), light (the colour in it)}
 * @returns {Object} {parts: the meshes, light: the mesh of what is in it}
 */
export const buildPortalLook = (THREE, look) => {
    const {width, height} = look;
    const parts = look.frame === null ? [] : [
        {size: [THICK, height, THICK], position: [-width / 2, height / 2, 0]},
        {size: [THICK, height, THICK], position: [width / 2, height / 2, 0]},
        {size: [width + THICK, THICK, THICK], position: [0, height, 0]},
        {size: [width + THICK, THICK / 2, THICK], position: [0, THICK / 4, 0]},
    ].map(({size, position}) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size),
            new THREE.MeshStandardMaterial({color: look.frame, roughness: 0.7}));
        mesh.position.set(...position);
        return mesh;
    });
    const light = new THREE.Mesh(
        new THREE.PlaneGeometry(width, height),
        new THREE.MeshStandardMaterial({
            color: look.light, emissive: look.light, emissiveIntensity: 0.6,
            transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false,
        })
    );
    light.position.set(0, height / 2, 0);
    return {parts: parts.concat(light), light: light};
};

/**
 * Put the picture of the place beyond in it: it fills the opening, what is too much on either side is cut off.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} light buildPortalLook().light
 * @param {Object} texture The picture.
 */
export const showBeyond = (THREE, light, texture) => {
    const {width, height} = light.geometry.parameters;
    const {width: across, height: down} = texture.image || {};
    if (across > 0 && down > 0) {
        const share = (width / height) / (across / down);
        texture.repeat.set(Math.min(1, share), Math.min(1, 1 / share));
        texture.offset.set((1 - texture.repeat.x) / 2, (1 - texture.repeat.y) / 2);
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    light.material.dispose();
    light.material = new THREE.MeshBasicMaterial({map: texture, side: THREE.DoubleSide});
};
