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
 * No flicker between layered surfaces (owner, 2026-12-15: "you need to look for flicker issues, and you need to fix the
 * flicker issues"). The viewer's camera has its near plane at 0.05 m (viewer.js); a 24-bit depth buffer then tells depths
 * apart only to about z² / (near × 2^24): 0.03 mm at 5 m, 0.48 mm at 20 m. Two nearly parallel surfaces of the avatar
 * closer than twice that (a hair cap on the skull, a beard on the face, a coat on the torso) fight for the same pixels
 * and flicker as the avatar moves, unless one of them is drawn with a more negative polygon offset than the other.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarzfight.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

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

/** Depth resolution at 20 m with the viewer's near plane (m), and the gap under which surfaces fight (twice it). */
const NEAR = 0.05;
const FIGHT = 2 * 20 * 20 / (NEAR * 2 ** 24);
const CELL = 0.01;

/**
 * Every visible mesh's triangles in the world.
 *
 * @param {Object} m THREE.Mesh.
 * @returns {Object[]} THREE.Triangle
 */
const triangles = (m) => {
    const p = m.geometry.attributes.position;
    const index = m.geometry.index;
    const v = (k) => new THREE.Vector3().fromBufferAttribute(p, index ? index.getX(k) : k).applyMatrix4(m.matrixWorld);
    const out = [];
    for (let t = 0; t < (index ? index.count : p.count) / 3; t++) {
        const tri = new THREE.Triangle(v(3 * t), v(3 * t + 1), v(3 * t + 2));
        if (tri.getArea() > 1e-10) {
            out.push(tri);
        }
    }
    return out;
};

/** How far a mesh is drawn towards the camera (0 none; more negative: in front), as the renderer sees it when it draws it. */
// Seen from 20 m, where the depth buffer is coarsest of the distances FIGHT is worked out for.
const camera = new THREE.PerspectiveCamera(60, 1, NEAR, 100);
camera.position.set(0, 1.6, -20);
camera.updateMatrixWorld(true);
const offsetOf = (m) => {
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    m.onBeforeRender(null, null, camera, m.geometry, mat, null);
    const offset = mat && mat.polygonOffset ? mat.polygonOffsetFactor + mat.polygonOffsetUnits : 0;
    m.onAfterRender(null, null, camera, m.geometry, mat, null);
    return offset;
};

/**
 * The pairs of meshes with nearly parallel faces closer than FIGHT, at least three faces of the first.
 *
 * @param {Object} a The avatar.
 * @param {Object} scene Its scene.
 * @returns {Object[]} [{a, b, faces, gap}]
 */
const fighting = (a, scene) => {
    const meshes = [];
    a.group.traverse((o) => {
        let shown = o.visible;
        o.traverseAncestors((u) => {
            shown = shown && (u.visible || u === scene);
        });
        const skip = /shadow|label|ring|halo|handray|marks/.test(o.name);
        if (o.isMesh && shown && o.geometry && o.geometry.attributes.position && !skip) {
            meshes.push(o);
        }
    });
    const all = meshes.map((m) => ({m: m, t: triangles(m)}));
    const grid = new Map();
    all.forEach((e, mi) => e.t.forEach((tri, ti) => {
        const b = new THREE.Box3().setFromPoints([tri.a, tri.b, tri.c]);
        for (let x = Math.floor(b.min.x / CELL); x <= Math.floor(b.max.x / CELL); x++) {
            for (let y = Math.floor(b.min.y / CELL); y <= Math.floor(b.max.y / CELL); y++) {
                for (let z = Math.floor(b.min.z / CELL); z <= Math.floor(b.max.z / CELL); z++) {
                    const k = `${x},${y},${z}`;
                    grid.set(k, [...(grid.get(k) || []), [mi, ti]]);
                }
            }
        }
    }));
    const pairs = new Map();
    const q = new THREE.Vector3();
    const na = new THREE.Vector3();
    const nb = new THREE.Vector3();
    all.forEach((e, mi) => {
        const step = Math.max(1, Math.floor(e.t.length / 800));
        for (let ti = 0; ti < e.t.length; ti += step) {
            const c = e.t[ti].getMidpoint(new THREE.Vector3());
            e.t[ti].getNormal(na);
            const near = new Map();
            const [cx, cy, cz] = [c.x, c.y, c.z].map((v) => Math.floor(v / CELL));
            for (let x = cx - 1; x <= cx + 1; x++) {
                for (let y = cy - 1; y <= cy + 1; y++) {
                    for (let z = cz - 1; z <= cz + 1; z++) {
                        (grid.get(`${x},${y},${z}`) || []).forEach(([mj, tj]) => {
                            if (mj === mi) {
                                return;
                            }
                            const other = all[mj].t[tj];
                            other.getNormal(nb);
                            if (Math.abs(na.dot(nb)) < 0.87) {
                                return;
                            }
                            other.closestPointToPoint(c, q);
                            const d = q.distanceTo(c);
                            if (d < FIGHT && d < (near.get(mj) ?? 1)) {
                                near.set(mj, d);
                            }
                        });
                    }
                }
            }
            near.forEach((d, mj) => {
                const key = `${mi}~${mj}`;
                const p = pairs.get(key) || {a: e.m, b: all[mj].m, faces: 0, gap: 1};
                p.faces++;
                p.gap = Math.min(p.gap, d);
                pairs.set(key, p);
            });
        }
    });
    return [...pairs.values()].filter((p) => p.faces >= 3);
};

test('layered surfaces nearer than the depth buffer resolves at 20 m are drawn one in front of the other', () => {
    const bad = [];
    [{hair: 'short'}, {hair: 'short', beard: 'full'}, {hair: 'topknot', beard: 'moustache'}, {hair: 'short', outfit: 'nurse'},
        {hair: 'short', outfit: 'knight'}, {hair: 'short', outfit: 'guide'}, {hair: 'long', outfit: 'tailcoat'}].forEach((look) => {
        clock = 1000;
        const scene = new THREE.Scene();
        const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn', hands: 'natural', ...look}, {seed: 'z'});
        scene.add(a.group);
        a.setGround(0);
        for (; clock < 1500; clock += 33) {
            a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(clock);
        }
        a.group.updateMatrixWorld(true);
        fighting(a, scene).forEach((p) => {
            if (offsetOf(p.a) === offsetOf(p.b)) {
                bad.push(`${JSON.stringify(look)}: ${p.a.name} and ${p.b.name}, ${p.faces} faces, ${(p.gap * 1000).toFixed(2)} mm`);
            }
        });
        a.dispose();
    });
    assert.equal(bad.length, 0, `${bad.length} pairs fight (gap under ${(FIGHT * 1000).toFixed(2)} mm, same depth offset):\n` +
        bad.join('\n'));
});
