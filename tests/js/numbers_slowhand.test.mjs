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
 * The number machines in a slow hand (sim/numbers with handleholds.js, handles.js): what the machine allows is fed back to the
 * hand at every move, so whatever lays a value back a little holds a handle fast that is pulled slowly. Every handle of every
 * machine follows a hand that moves by a few millimetres at a time, and stands where it was brought.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createHolds} from '../../runtime/builtin/amd/src/handleholds.js';
import {isEndless, usable} from '../../runtime/builtin/amd/src/handles.js';
import {run, VARIANTS} from '../../sim/numbers/amd/src/sim.js';

const pen = new Proxy({}, {
    get: (own, k) => own[k] || (k === 'measureText' ? () => ({width: 10}) : () => ({addColorStop: () => undefined})),
    set: (own, k, value) => Reflect.set(own, k, value),
});
globalThis.document = globalThis.document || {createElement: () => ({width: 1, height: 1, style: {}, getContext: () => pen})};

/** How many moves the hand makes for the whole way: a slow one. */
const MOVES = 240;

for (const variant of VARIANTS) {
    test(`${variant}: every handle follows a slow hand`, async() => {
        const machine = await import(`../../sim/numbers/amd/src/machines/${variant}.js`);
        const {PARAMS} = machine;
        const count = run(THREE, machine, new THREE.Group()).handles.length;
        assert.ok(count > 0);
        // The ribbon's roll once with each wheel: the larger the wheel, the longer the way between two stops.
        const tries = Array.from({length: count}, (_, k) => ({k}));
        const sizeat = variant === 'ribbons' ? PARAMS.findIndex((q) => q.id === 'size') : -1;
        if (sizeat >= 0) {
            const {handles} = run(THREE, machine, new THREE.Group());
            const k = usable(handles, PARAMS).findIndex((handle) => handle.param === 'roll');
            tries.push(...[0, 2, 3].map((size) => ({k, size})));
        }
        for (const {k, size} of tries) {
            const stand = new THREE.Group();
            const works = run(THREE, machine, stand);
            const handles = usable(works.handles, PARAMS);
            const handle = handles[k];
            const p = PARAMS[handle.index];
            // From a quarter of its way to three quarters, the others where they are at the start (the ribbon's part is up).
            const on = (part) => p.min + Math.round((p.max - p.min) * part / p.step) * p.step;
            let values = PARAMS.map((q) => q.start);
            const partat = PARAMS.findIndex((q) => q.id === 'part');
            if (partat >= 0 && ['roll', 'size', 'length'].includes(p.id)) {
                values[partat] = 1;
            }
            if (size !== undefined) {
                values[sizeat] = size;
            }
            const [from, to] = isEndless(handle) ? [values[handle.index], values[handle.index] + 3 * handle.step] : [on(0.25), on(0.75)];
            values[handle.index] = from;
            values = works.limit(values, values);
            const show = () => {
                works.draw([], values, {still: true});
                stand.updateMatrixWorld(true);
            };
            show();
            const it = {handles, value: (i) => values[i], hand: {held: null, over: null, drag: 0},
                named: () => Object.fromEntries(PARAMS.map((q, i) => [q.id, values[i]])),
                set: (i, value) => {
                    const next = values.slice();
                    next[i] = value;
                    values = works.limit(next, values);
                    show();
                }};
            const holds = createHolds(THREE, {machines: () => [it]});
            // The hand's way: along the axis, round it, or up the rim of a wheel seen from its edge.
            const hub = handle.object.getWorldPosition(new THREE.Vector3());
            const axis = new THREE.Vector3(...handle.axis).transformDirection(handle.object.parent.matrixWorld);
            const edge = Math.abs(axis.z) < 0.35;
            const flat = handle.kind === 'slide';
            const {hold} = handle.object.userData;
            const front = hold ? handle.object.localToWorld(new THREE.Vector3(...hold)) : hub.clone().add(new THREE.Vector3(0, 0, 0.19));
            const way = isEndless(handle) ? 3 * handle.travel : (to - from) * (handle.to - handle.from) / (p.max - p.min);
            // (Round a rim seen from its edge as far below its front as above it.)
            const arm = front.clone().sub(hub).applyAxisAngle(axis, edge && !flat ? -way / 2 : 0);
            const at = arm.clone().add(hub);
            const place = (part) => (flat ? at.clone().addScaledVector(axis, way * part)
                : arm.clone().applyAxisAngle(axis, way * part).add(hub));
            const ray = (point) => new THREE.Ray(point.clone().add(new THREE.Vector3(0, 0, 2)), new THREE.Vector3(0, 0, -1));
            assert.ok(holds.take(1, ray(at)), `${p.id}: taken`);
            for (let i = 1; i <= MOVES; i++) {
                holds.move(1, ray(place(i / MOVES)));
            }
            const held = values[handle.index];
            const step = isEndless(handle) ? Math.abs(handle.step) : p.step;
            assert.ok(Math.abs(held - to) <= step * 0.6, `${p.id}: brought to ${to}, but it is at ${held}`);
            holds.drop(1);
            // Where it may rest: at the stop nearest to the hand, if it has stops of its own.
            const {rests} = handle;
            const off = Array.isArray(rests) && rests.length ? Math.min(...rests.map((x) => Math.abs(x - held))) : 0;
            assert.ok(Math.abs(values[handle.index] - to) <= off + step * 1.01, `${p.id}: let go at ${to}, it stands at ${values[handle.index]}`);
        }
    });
}
