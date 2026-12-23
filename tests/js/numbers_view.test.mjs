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
 * Tests of what the number machines send to the screen: behind one's back nothing, before one's eyes everything.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/numbers_view.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {run} from '../../sim/numbers/amd/src/sim.js';

const pen = new Proxy({}, {get: (o, k) => (k in o ? o[k] : () => ({width: 10, addColorStop: () => null})), set: (o, k, x) => {
    o[k] = x;
    return true;
}});

for (const name of ['pizza', 'juice', 'coins', 'ribbons', 'engine']) {
    test(`${name}: no piece is drawn behind one's back, and no copy is left out before one's eyes`, async() => {
        globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => pen})};
        const machine = await import(`../../sim/numbers/amd/src/machines/${name}.js`);
        const parent = new THREE.Group();
        const it = run(THREE, machine, parent);
        const seen = (z, turn) => {
            const camera = new THREE.PerspectiveCamera(60, 1.6, 0.1, 100);
            camera.position.set(0, 1.4, z);
            camera.rotation.y = turn;
            camera.updateMatrixWorld(true);
            const view = new THREE.Frustum().setFromProjectionMatrix(
                new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
            const list = [];
            // (What a machine has put away is hidden, wherever it is.)
            parent.traverseVisible((o) => o.isInstancedMesh && list.push(!o.frustumCulled || view.intersectsObject(o)));
            return list;
        };
        const most = machine.PARAMS.map((p) => p.max);
        [machine.PARAMS.map((p) => p.start), it.limit ? it.limit(most, most) : most].forEach((values) => {
            it.draw([], values, {still: true});
            parent.updateMatrixWorld(true);
            assert.ok(seen(4, Math.PI).every((s) => !s), 'behind');
            assert.ok(seen(4, 0).every((s) => s), 'before');
        });
        delete globalThis.document;
    });
}
