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
 * A word an animal says (a parrot's), as a small sign in the room over its head: in the room itself, so a headset shows
 * it too. It faces the visitor, goes by itself after a moment, and nothing is read out: it is no task and no hint.
 *
 * @module     vrroomruntime_builtin/creatureword
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How long (s) a word stays. */
export const STAYS = 2.6;
/** @var {number} Height (m) of the sign. */
const HEIGHT = 0.12;
/** @var {number} Pixels of its picture's height. */
const PIXELS = 96;

/**
 * Make a word's sign.
 *
 * @param {Object} THREE three.js namespace.
 * @param {string} text The word or two.
 * @returns {Object} {object (THREE.Sprite), dispose()}
 */
export const createWord = (THREE, text) => {
    const canvas = document.createElement('canvas');
    const font = `600 ${PIXELS * 0.5}px system-ui, sans-serif`;
    let g = canvas.getContext('2d');
    g.font = font;
    canvas.width = Math.ceil(Math.min(PIXELS * 8, g.measureText(text).width + PIXELS * 0.7));
    canvas.height = PIXELS;
    g = canvas.getContext('2d');
    g.font = font;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(2, 2, canvas.width - 4, PIXELS - 4, PIXELS * 0.4);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#495057';
    g.stroke();
    g.fillStyle = '#212529';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, canvas.width / 2, PIXELS * 0.53, canvas.width - PIXELS * 0.5);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.SpriteMaterial({map: map, transparent: true, depthWrite: false, toneMapped: false});
    const sprite = new THREE.Sprite(material);
    sprite.name = 'creature-word';
    sprite.scale.set(HEIGHT * canvas.width / PIXELS, HEIGHT, 1);
    // A picture, nothing to click or bump into.
    sprite.raycast = () => undefined;
    return {object: sprite, dispose: () => {
        sprite.removeFromParent();
        map.dispose();
        material.dispose();
    }};
};
