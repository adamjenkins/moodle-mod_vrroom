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
 * A face drawn on the skin glows as the skin round it does (2026-12-15: dark patches round the eyes on dark skin, where
 * the face's skin-coloured shading glowed less than the head).
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatarfaceskin.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

// A stand-in 2D context: every call answers with something that takes any call in turn (a gradient, measured text).
const anything = () => new Proxy(function() {
    return undefined;
}, {get: (t, k) => (k in t ? t[k] : ({width: 10, data: []})[k] ?? anything()), apply: () => anything(),
    set: (t, k, v) => {
        t[k] = v;
        return true;
    }});
globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => anything(), toJSON: () => ({})})};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;

test('on every skin tone, a skin-coloured pixel of the drawn face glows as the head round it does', () => {
    const off = [];
    Object.entries(AM.SKIN_TONES).forEach(([name, hex]) => {
        const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE, skin: name, face: 'drawn', eyes: 'upturned'},
            {seed: 'skin'});
        for (let i = 0; i < 3; i++) {
            clock += 66;
            a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(clock);
        }
        const face = a.group.getObjectByName('facescreen').material;
        const head = a.group.getObjectByName('skull').material;
        // The glow of a pixel of the face's texture in the skin's colour, against the head's.
        const pixel = new THREE.Color(hex);
        const facecolour = face.emissive.clone().multiply(pixel).multiplyScalar(face.emissiveIntensity);
        const headcolour = head.emissive.clone().multiplyScalar(head.emissiveIntensity);
        const gap = Math.max(...['r', 'g', 'b'].map((c) => Math.abs(facecolour[c] - headcolour[c])));
        if (gap > 0.002) {
            off.push(`${name}: face glow ${facecolour.getHexString()} against the head's ${headcolour.getHexString()}`);
        }
        a.dispose();
    });
    assert.deepEqual(off, []);
});
