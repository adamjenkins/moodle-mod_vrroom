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
 * A face screen (the plate faces) stays clear of the head's surface on every head shape, now the head has the face's
 * form (HEAD.formFactor: cheekbones, brow, chin, the bridge of the nose).
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatarplate.test.mjs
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

// Clear enough not to flicker through the head at a distance (as the collars, 6 mm; 4 mm here, as the screen faces out).
const CLEAR = 0.004;

test('on every head shape, a plate face screen keeps at least 4 mm off the head', () => {
    const tight = [];
    AM.CHOICES.head.forEach((head) => {
        const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE, head: head, face: 'plate'}, {seed: 'plate'});
        clock += 66;
        a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(clock);
        a.group.updateMatrixWorld(true);
        const skull = a.group.getObjectByName('skull');
        const screen = a.group.getObjectByName('facescreen');
        const inverse = skull.matrixWorld.clone().invert();
        const points = (mesh) => {
            const position = mesh.geometry.attributes.position;
            const matrix = inverse.clone().multiply(mesh.matrixWorld);
            return Array.from({length: position.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i)
                .applyMatrix4(matrix));
        };
        const skin = points(skull).map((p) => ({p: p, d: p.clone().normalize()}));
        let least = Infinity;
        points(screen).forEach((s) => {
            const d = s.clone().normalize();
            // The head's surface in the same direction: its nearest vertex by angle.
            let best = skin[0];
            skin.forEach((k) => {
                if (k.d.dot(d) > best.d.dot(d)) {
                    best = k;
                }
            });
            least = Math.min(least, s.length() - best.p.length());
        });
        if (least < CLEAR) {
            tight.push(`${head}: the screen ${(least * 1000).toFixed(1)} mm off the head`);
        }
        a.dispose();
    });
    assert.deepEqual(tight, []);
});
