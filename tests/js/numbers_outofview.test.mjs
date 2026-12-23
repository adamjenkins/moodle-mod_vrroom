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
 * The number machines out of view (sim/numbers): the many copies drawn in one piece can be left out of the picture, and never
 * vanish while they are in it.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {run, VARIANTS} from '../../sim/numbers/amd/src/sim.js';

const pen = new Proxy({}, {
    get: (own, k) => own[k] || (k === 'measureText' ? () => ({width: 10}) : () => ({addColorStop: () => undefined})),
    set: (own, k, value) => Reflect.set(own, k, value),
});
globalThis.document = globalThis.document || {createElement: () => ({width: 1, height: 1, style: {}, getContext: () => pen})};

let seed = 11;
const random = () => {
    seed = seed * 48271 % 2147483647;
    return seed / 2147483647;
};

for (const variant of VARIANTS) {
    test(`${variant}: every copy is within the sphere its piece is left out by`, async() => {
        const machine = await import(`../../sim/numbers/amd/src/machines/${variant}.js`);
        const parent = new THREE.Group();
        const works = run(THREE, machine, parent);
        const pieces = [];
        parent.traverse((o) => o.isInstancedMesh && pieces.push(o));
        pieces.forEach((o) => assert.ok(o.frustumCulled && o.boundingSphere, 'a piece is drawn even behind one\'s back'));
        const matrix = new THREE.Matrix4();
        const corner = new THREE.Vector3();
        for (let k = 0; k < 150; k++) {
            const values = machine.PARAMS.map((p) => p.min + Math.round(random() * (p.max - p.min) / p.step) * p.step);
            works.draw([], works.limit(values, values), {still: k % 2 === 0});
            pieces.forEach((o) => {
                o.geometry.computeBoundingBox();
                const {min, max} = o.geometry.boundingBox;
                for (let i = 0; i < o.count; i++) {
                    o.getMatrixAt(i, matrix);
                    for (let c = 0; c < 8; c++) {
                        corner.set(c & 1 ? max.x : min.x, c & 2 ? max.y : min.y, c & 4 ? max.z : min.z).applyMatrix4(matrix);
                        assert.ok(o.boundingSphere.containsPoint(corner), `outside at ${corner.toArray()}`);
                    }
                }
            });
        }
        works.dispose();
    });
}
