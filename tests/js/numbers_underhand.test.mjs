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
 * Wherever one stands before a machine and wherever one takes hold: what is held stays under the finger. Every handle of every
 * number machine.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/numbers_underhand.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {grab, isEndless, usable} from '../../runtime/builtin/amd/src/handles.js';
import {run, VARIANTS} from '../../sim/numbers/amd/src/sim.js';

const pen = new Proxy({}, {
    get: (own, k) => own[k] || (k === 'measureText' ? () => ({width: 10}) : () => ({addColorStop: () => undefined})),
    set: (own, k, value) => Reflect.set(own, k, value),
});
globalThis.document = globalThis.document || {createElement: () => ({width: 1, height: 1, style: {}, getContext: () => pen})};

/** Where eyes are: a child's and a grown-up's, near and far, before the middle and to both sides. */
const EYES = [1.2, 1.65].flatMap((y) => [1.4, 2.2, 3.4].flatMap((z) => [-0.8, 0, 0.8].map((x) => new THREE.Vector3(x, y, z))));

/** Where on a handle one takes hold: parts of its size from its middle. */
const GRIPS = [[0, 0], [-0.7, 0], [0.7, 0], [0, -0.7], [0, 0.7]];

for (const variant of VARIANTS) {
    test(`${variant}: what is held stays under the finger, from everywhere`, async() => {
        const machine = await import(`../../sim/numbers/amd/src/machines/${variant}.js`);
        const {PARAMS} = machine;
        const stand = new THREE.Group();
        const works = run(THREE, machine, stand);
        const partat = PARAMS.findIndex((q) => q.id === 'part');
        const wrong = [];
        let tried = 0;
        usable(works.handles, PARAMS).forEach((handle, k) => {
            const p = PARAMS[handle.index];
            const values = PARAMS.map((q) => q.start);
            if (partat >= 0 && ['roll', 'size', 'length'].includes(p.id)) {
                values[partat] = 1;
            }
            const start = p.min + Math.round((p.max - p.min) / 2 / p.step) * p.step;
            values[handle.index] = start;
            works.draw([], works.limit(values, values), {still: true});
            stand.updateMatrixWorld(true);
            const hub = handle.object.getWorldPosition(new THREE.Vector3());
            const axis = new THREE.Vector3(...handle.axis).transformDirection(handle.object.parent.matrixWorld);
            const box = new THREE.Box3().setFromObject(handle.object);
            const middle = box.getCenter(new THREE.Vector3());
            const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
            const step = isEndless(handle) ? Math.abs(handle.step) : p.step;
            const way = isEndless(handle) ? handle.travel / step : (handle.to - handle.from) / (p.max - p.min);
            EYES.forEach((eye) => GRIPS.forEach(([right, up]) => {
                const caster = new THREE.Raycaster();
                const aim = middle.clone().add(new THREE.Vector3(right * half.x, up * half.y, 0));
                caster.set(eye, aim.sub(eye).normalize());
                const hit = caster.intersectObject(handle.object, true)[0];
                if (!hit) {
                    return;
                }
                const arm = hit.point.clone().sub(hub);
                const radius = arm.clone().addScaledVector(axis, -arm.dot(axis)).length();
                // (Whoever holds a wheel in its very middle turns nothing.)
                if (handle.kind === 'turn' && radius < 0.03) {
                    return;
                }
                const moved = (by) => (handle.kind === 'slide' ? hit.point.clone().addScaledVector(axis, by)
                    : arm.clone().applyAxisAngle(axis, by).add(hub));
                // A drum is held as far as its front is seen; along it the finger may stray.
                const inSight = (place) => {
                    const out = place.clone().sub(hub);
                    out.addScaledVector(axis, -out.dot(axis));
                    return !handle.rim || out.dot(eye.clone().sub(place)) > 0.1 * out.length() * eye.distanceTo(place);
                };
                const ray = (place) => new THREE.Ray(eye.clone(), place.clone().sub(eye).normalize());
                [-1, 1].forEach((side) => {
                    const held = grab(THREE, {...handle, sticky: 0}, start, ray(hit.point), hit.point);
                    const most = Math.min(handle.kind === 'slide' ? 0.3 : 1.2, Math.abs(way) * (p.max - p.min) / 2);
                    for (let i = 1; i <= 30; i++) {
                        const by = side * most * i / 30;
                        const place = moved(by);
                        if (!inSight(place)) {
                            break;
                        }
                        if (handle.rim) {
                            place.addScaledVector(axis, 0.08 * i / 30);
                        }
                        const now = held.move(ray(place));
                        const reached = isEndless(handle) ? now.value + now.drag * step : now.value;
                        const goal = Math.min(p.max, Math.max(p.min, start + by / way));
                        tried++;
                        // How far (m) the place that was taken has slipped from under the finger.
                        const off = Math.abs(reached - goal) * Math.abs(way) * (handle.kind === 'slide' ? 1 : radius);
                        if (off > (handle.kind === 'slide' ? 0.01 : 0.02)) {
                            wrong.push(`${p.id} (${k}) from ${eye.toArray()}, taken at ${right}, ${up}: ${reached} for ${goal}`);
                            break;
                        }
                    }
                });
            }));
        });
        assert.ok(tried > 1000, `${tried} places tried`);
        assert.equal(wrong.length, 0, `${wrong.length} go their own way, of ${tried}: ${wrong.slice(0, 4).join('; ')}`);
    });
}
