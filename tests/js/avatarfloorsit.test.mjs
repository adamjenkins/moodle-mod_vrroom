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
 * Sitting on the floor after a fall, cloth lies on the body (MAVR Overseer, 2026-12-15: "on the floor, from behind
 * three-quarter, the hem still shows as a loop around the hips standing off the body (default and hoodie); the suit's
 * jacket skirts stick out as flat blades on the floor (front and side)").
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarfloorsit.test.mjs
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
const STAND = [0, 1.6, 0, 0, 0, 0, 1];
const BODY = ['torsohips', 'torsobody', 'leftleg', 'rightleg'];

/**
 * How far each part of an avatar's hanging cloth stands off its body, sitting on the floor after a fall.
 *
 * Each point of the cloth is measured level, in from outside towards the middle of the cloth's top: from the cloth to
 * the body behind it (less than zero where a leg comes in front of it).
 *
 * @param {Object} look The avatar's look.
 * @returns {Object[]} One per point of the cloth: {gap (m), angle (degrees round the body, 0 behind, 180 in front), v}.
 */
const onFloor = (look) => {
    clock = 1000;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', ...look}, {seed: 'act0', mode: 'npc'});
    new THREE.Scene().add(a.group);
    a.setGround(0);
    const step = (ms) => {
        for (let t = 0; t < ms; t += 16.7) {
            clock += 16.7;
            a.setPose({h: STAND, l: null, r: null}, '3d');
        }
    };
    step(500);
    a.act('fall');
    step(2500);
    a.group.updateMatrixWorld(true);
    const meshes = [];
    let cloth = null;
    a.group.traverse((o) => {
        if (o.isMesh && o.visible && BODY.includes(o.name)) {
            meshes.push(o);
        }
        if (o.isMesh && o.visible && o.name === 'costumecloth') {
            cloth = o;
        }
    });
    const p = cloth.geometry.attributes.position;
    const uv = cloth.geometry.attributes.uv;
    const all = Array.from({length: p.count}, (_, i) => ({q: new THREE.Vector3().fromBufferAttribute(p, i)
        .applyMatrix4(cloth.matrixWorld), v: uv.getY(i), lx: p.getX(i), lz: p.getZ(i)}));
    const tops = all.filter((c) => c.v > 0.999);
    const mx = tops.reduce((t, c) => t + c.q.x, 0) / tops.length;
    const mz = tops.reduce((t, c) => t + c.q.z, 0) / tops.length;
    const ray = new THREE.Raycaster();
    const out = [];
    all.forEach((c) => {
        const dir = new THREE.Vector3(c.q.x - mx, 0, c.q.z - mz);
        const radius = dir.length();
        dir.normalize();
        ray.set(new THREE.Vector3(mx + dir.x, c.q.y, mz + dir.z), dir.clone().negate());
        ray.far = 1;
        const hits = [];
        meshes.forEach((m) => THREE.Mesh.prototype.raycast.call(m, ray, hits));
        if (hits.length) {
            out.push({gap: radius - (1 - Math.min(...hits.map((h) => h.distance))), v: c.v,
                angle: Math.abs(Math.atan2(c.lx, c.lz) * 180 / Math.PI)});
        }
    });
    a.dispose();
    return out;
};

test('sitting on the floor, a jumper\'s hem lies on the hips behind and at the sides, never a loop round them', () => {
    const bad = [];
    [['default', {}], ['hoodie', {outfit: 'hoodie'}]].forEach(([label, look]) => {
        // Behind and at the sides: in front the thighs come up under the hem.
        const most = Math.max(...onFloor(look).filter((c) => c.angle <= 100).map((c) => c.gap));
        // eslint-disable-next-line no-console
        console.log(`# ${label} on the floor: the hem ${(most * 1000).toFixed(1)} mm off the hips at most`);
        // Round 3 (MAVR Overseer, 2026-12-15: "the thin hem rim from behind when sitting on the floor"): 18.5 mm before.
        if (most > 0.016) {
            bad.push(`${label}: ${(most * 1000).toFixed(0)} mm off the hips`);
        }
    });
    assert.deepEqual(bad, [], 'no hem stands more than 16 mm off the hips (6 mm of that the seated hem\'s own floor)');
});

test('sitting on the floor, a jacket\'s fronts rest on the thighs, never flat blades standing out over them', () => {
    // In front and at the sides of the open front.
    const front = onFloor({outfit: 'suit'}).filter((c) => c.angle >= 100);
    const most = Math.max(...front.map((c) => c.gap));
    // eslint-disable-next-line no-console
    console.log(`# suit on the floor: the fronts ${(most * 1000).toFixed(1)} mm off the body at most`);
    assert.ok(most < 0.05, `the jacket's fronts stand ${(most * 1000).toFixed(0)} mm off the body (50 mm at most)`);
});
