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
 * A seated jumper's hem lies on the hips (pose audit fault 6, 2026-12-15: "seated, arms folded", the hoodie and the
 * default jumper showed a ring floating at the waist, 55 mm off the body behind the hips), flush with the jumper: no
 * ledge at the waist and no hollow under it (MAVR Overseer, 2026-12-15: "the hem still reads as a separate band standing
 * proud of the jumper ... a visible ledge at the waist with a dark, jagged gap under it").
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarhemlip.test.mjs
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
const SAT = [0, 1.2, -0.05, 0, 0, 0, 1];
const STAND = [0, 1.6, 0, 0, 0, 0, 1];
const SURFACE = ['torsobody', 'torsohips', 'costumepart', 'leftleg', 'rightleg'];
const BODY = ['torsohips', 'torsobody', 'leftthigh', 'rightthigh', 'leftleg', 'rightleg', 'leftshin', 'rightshin'];

/**
 * A mesh's points in the world.
 *
 * @param {Object} mesh The mesh.
 * @returns {Object[]} THREE.Vector3s.
 */
const points = (mesh) => {
    const p = mesh.geometry.attributes.position;
    return Array.from({length: p.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld));
};

/**
 * How far the hem's cloth behind the hips' middle stands off the body, at its worst (m), seated or standing.
 *
 * @param {Object} look The avatar's look.
 * @param {boolean} seated Seated on a chair.
 * @returns {Object} {gap, at, cloth (point count)}
 */
const pose = (look, seated) => {
    clock = 1000;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', ...look}, {seed: 'audit'});
    new THREE.Scene().add(a.group);
    a.setGround(0);
    a.setIdle(true);
    if (seated) {
        a.sit({position: [0, 0.45, 0], yaw: 0, wide: false, back: true, ground: 0, way: 'settled'});
    }
    for (const start = clock; clock < start + 6000; clock += 33) {
        a.setPose({h: seated ? SAT : STAND, l: null, r: null}, '3d');
        a.update(clock);
    }
    a.group.updateMatrixWorld(true);
    return a;
};

/**
 * How far the hem's cloth behind the hips' middle stands off the body, at its worst (m), seated or standing.
 *
 * @param {Object} look The avatar's look.
 * @param {boolean} seated Seated on a chair.
 * @returns {Object} {gap, at, cloth (point count)}
 */
const hemGap = (look, seated) => {
    const a = pose(look, seated);
    a.group.updateMatrixWorld(true);
    const cloth = [];
    const body = [];
    a.group.traverse((o) => {
        if (o.isMesh && o.visible && o.name === 'costumecloth') {
            cloth.push(...points(o));
        } else if (o.isMesh && o.visible && BODY.includes(o.name)) {
            body.push(...points(o));
        }
    });
    let worst = {gap: 0, at: null, cloth: cloth.length};
    cloth.filter((p) => p.z > 0.02).forEach((p) => {
        const gap = Math.min(...body.map((q) => q.distanceTo(p)));
        if (gap > worst.gap) {
            worst = {gap, at: p.toArray().map((v) => +v.toFixed(3)), cloth: cloth.length};
        }
    });
    a.dispose();
    return worst;
};

test('seated, the default jumper\'s and the hoodie\'s hem lie on the hips behind (within 30 mm), as standing does', () => {
    const bad = [];
    [{}, {outfit: 'hoodie'}].forEach((look) => {
        [false, true].forEach((seated) => {
            const w = hemGap(look, seated);
            const name = `${look.outfit || 'default'} ${seated ? 'seated' : 'standing'}`;
            console.log(name, JSON.stringify(w));
            assert.ok(w.cloth > 0, `${name}: no costumecloth`);
            if (w.gap > 0.03) {
                bad.push(`${name}: ${(w.gap * 1000).toFixed(0)} mm off at ${w.at}`);
            }
        });
    });
    assert.deepEqual(bad, [], `the hem stands off the hips: ${bad.join('; ')}`);
});

/**
 * How the hem stands off what lies under it, measured along rays from outside in towards its middle at each point's
 * height (the jumper, the hips, the legs; three.js's own Mesh raycast, the avatar's meshes being unpickable): its top edge
 * on average, and every ring at its worst where it does not lie on the lap (seated: the points facing back of 25 degrees
 * short of the front).
 *
 * @param {Object} look The avatar's look.
 * @param {boolean} seated Seated on a chair.
 * @returns {Object} {top (m, mean), worst (m), at, front (m, worst all round, the lap too), inside (m, deepest inside the
 *     body, 0 for none), step (m, most the lower edge's height changes from one column to the next)}
 */
const hemStep = (look, seated) => {
    const a = pose(look, seated);
    let cloth = null;
    const surface = [];
    a.group.traverse((o) => {
        if (o.isMesh && o.visible && o.name === 'costumecloth') {
            cloth = o;
        } else if (o.isMesh && o.visible && SURFACE.includes(o.name)) {
            o.geometry.computeBoundingSphere();
            o.geometry.computeBoundingBox();
            surface.push(o);
        }
    });
    const uv = cloth.geometry.attributes.uv;
    const all = points(cloth);
    const top = all.filter((p, i) => uv.getY(i) > 0.999);
    const cx = top.reduce((sum, p) => sum + p.x, 0) / top.length;
    const cz = top.reduce((sum, p) => sum + p.z, 0) / top.length;
    const ray = new THREE.Raycaster();
    // How far a point stands off the surface under it (m), or null where nothing is under it.
    const off = (p) => {
        const dir = new THREE.Vector3(p.x - cx, 0, p.z - cz);
        const r = dir.length();
        dir.normalize();
        ray.set(new THREE.Vector3(cx + dir.x, p.y, cz + dir.z), dir.clone().negate());
        ray.far = 1;
        const hits = [];
        surface.forEach((m) => THREE.Mesh.prototype.raycast.call(m, ray, hits));
        return hits.length ? r - (1 - Math.min(...hits.map((h) => h.distance))) : null;
    };
    const tops = top.map(off).filter((d) => d !== null);
    let worst = {d: 0, at: null};
    let front = 0;
    let inside = 0;
    all.forEach((p) => {
        const d = off(p);
        if (d === null) {
            return;
        }
        front = Math.max(front, d);
        inside = Math.max(inside, -d);
        if (seated && (p.z - cz) / Math.hypot(p.x - cx, p.z - cz) < -0.25) {
            return;
        }
        if (d > worst.d) {
            worst = {d, at: p.toArray().map((v) => +v.toFixed(3))};
        }
    });
    // The lower edge: the points of the last ring, in column order round the ring.
    const edge = all.map((p, i) => ({p, u: uv.getX(i), v: uv.getY(i)})).filter((q) => q.v < 0.001).sort((x, y) => x.u - y.u);
    let step = 0;
    for (let i = 1; i < edge.length; i++) {
        step = Math.max(step, Math.abs(edge[i].p.y - edge[i - 1].p.y));
    }
    a.dispose();
    return {top: tops.reduce((sum, d) => sum + d, 0) / tops.length, worst: worst.d, at: worst.at, front, inside, step};
};

test('the jumper\'s and the hoodie\'s hem lie flush with the jumper, seated and standing: its top edge under 5 mm off '
    + 'on average, no ring off the lap standing out more than 20 mm (a ledge)', () => {
    const bad = [];
    [{}, {outfit: 'hoodie'}].forEach((look) => {
        [false, true].forEach((seated) => {
            const w = hemStep(look, seated);
            const name = `${look.outfit || 'default'} ${seated ? 'seated' : 'standing'}`;
            console.log(name, `top ${(w.top * 1000).toFixed(1)} mm, worst off the lap ${(w.worst * 1000).toFixed(1)} mm at ${w.at}`);
            if (w.top > 0.005) {
                bad.push(`${name}: the top edge ${(w.top * 1000).toFixed(1)} mm off the jumper on average`);
            }
            if (w.worst > 0.02) {
                bad.push(`${name}: a ledge ${(w.worst * 1000).toFixed(1)} mm off the body at ${w.at}`);
            }
        });
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

test('seated, the hem\'s lower edge runs smoothly round (no notch where the lap begins, no flap beside the hands) and stays '
    + 'out of the hips on both sides', () => {
    // MAVR Overseer, 2026-12-15: "the stepped notch at the band's lower corners behind ... the flap near the hand in seated
    // side and low side (a small triangle sticking out)".
    const bad = [];
    [{}, {outfit: 'hoodie'}].forEach((look) => {
        const w = hemStep(look, true);
        const name = `${look.outfit || 'default'} seated`;
        console.log(name, `all round ${(w.front * 1000).toFixed(1)} mm out at most, ${(w.inside * 1000).toFixed(1)} mm inside ` +
            `at most, the lower edge's steepest step ${(w.step * 1000).toFixed(1)} mm`);
        if (w.front > 0.02) {
            bad.push(`${name}: a flap ${(w.front * 1000).toFixed(1)} mm out`);
        }
        if (w.inside > 0.001) {
            bad.push(`${name}: ${(w.inside * 1000).toFixed(1)} mm inside the hips`);
        }
        if (w.step > 0.008) {
            bad.push(`${name}: a notch, the lower edge stepping ${(w.step * 1000).toFixed(1)} mm between columns`);
        }
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

test('seated, long skirts have no shard behind or at the sides: no point folds out of its ring', () => {
    // MAVR Overseer, 2026-12-15, the regression sheet: stopping the lap's spread behind the hips for all cloth (it is for
    // the snug hem only) left the skirt's, the dress's and the hanbok's seated hem with a shard behind the left hip. The
    // measure: a point's distance off the line between its neighbours in its ring, over their spacing (main: 0.27 at most).
    // The gown and the wizard's robe folded behind (0.47, 0.44: a column given a small share of the lap hung straight
    // between flaring ones; MAVR Overseer, 2026-12-15, round 3), and are held to it too.
    const bad = [];
    ['skirt', 'dress', 'hanbok', 'sari', 'kilt', 'yukata', 'qipao', 'gown', 'wizard'].forEach((outfit) => {
        const a = pose({outfit}, true);
        let worst = {ratio: 0, at: null};
        a.group.traverse((o) => {
            if (!(o.isMesh && o.visible && o.name === 'costumecloth')) {
                return;
            }
            const uv = o.geometry.attributes.uv;
            const rings = new Map();
            points(o).forEach((p, i) => {
                const v = uv.getY(i).toFixed(4);
                rings.set(v, [...(rings.get(v) || []), {u: uv.getX(i), p}]);
            });
            rings.forEach((ring) => {
                ring.sort((x, y) => x.u - y.u);
                for (let i = 1; i < ring.length - 1; i++) {
                    const [a0, q, b0] = [ring[i - 1].p, ring[i].p, ring[i + 1].p];
                    // Behind and at the sides only (the avatar faces -Z): the lap's front corners fold by design.
                    if (q.z <= -0.15) {
                        continue;
                    }
                    const ab = b0.clone().sub(a0);
                    const t = Math.max(0, Math.min(1, q.clone().sub(a0).dot(ab) / ab.lengthSq()));
                    const ratio = q.distanceTo(a0.clone().add(ab.multiplyScalar(t))) / a0.distanceTo(b0);
                    if (ratio > worst.ratio) {
                        worst = {ratio, at: q.toArray().map((v) => +v.toFixed(3))};
                    }
                }
            });
        });
        a.dispose();
        console.log(outfit, `worst fold behind or at the sides ${worst.ratio.toFixed(2)} at ${worst.at}`);
        if (worst.ratio > 0.3) {
            bad.push(`${outfit}: a shard, a point folded ${worst.ratio.toFixed(2)} of its neighbours' spacing out at ${worst.at}`);
        }
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

test('seated, a long skirt\'s hem has no strip or point: no point of it hangs more than 10 mm below both its neighbours', () => {
    // MAVR Overseer, 2026-12-15, round 3: "the seated skirt's narrow strip at its right edge from three-quarter behind and
    // the point under it from behind left". The column at a lap's corner, beside a knee where the cloth beyond rests on the
    // seat, hung longest of all (main: the skirt's 50 mm below the next).
    const bad = [];
    ['skirt', 'dress', 'hanbok', 'sari', 'kilt', 'yukata', 'qipao', 'gown', 'wizard'].forEach((outfit) => {
        const a = pose({outfit}, true);
        let worst = {drop: 0, at: null};
        a.group.traverse((o) => {
            if (!(o.isMesh && o.visible && o.name === 'costumecloth')) {
                return;
            }
            const uv = o.geometry.attributes.uv;
            const rings = new Map();
            points(o).forEach((p, i) => {
                const v = uv.getY(i).toFixed(4);
                rings.set(v, [...(rings.get(v) || []), {u: uv.getX(i), p}]);
            });
            rings.forEach((ring) => {
                ring.sort((x, y) => x.u - y.u);
                for (let i = 1; i < ring.length - 1; i++) {
                    const drop = Math.min(ring[i - 1].p.y, ring[i + 1].p.y) - ring[i].p.y;
                    if (drop > worst.drop) {
                        worst = {drop, at: ring[i].p.toArray().map((v) => +v.toFixed(3))};
                    }
                }
            });
        });
        a.dispose();
        // eslint-disable-next-line no-console
        console.log(outfit, `seated, a point at most ${(worst.drop * 1000).toFixed(1)} mm below both its neighbours at ${worst.at}`);
        if (worst.drop > 0.01) {
            bad.push(`${outfit}: a point ${(worst.drop * 1000).toFixed(0)} mm below both its neighbours at ${worst.at}`);
        }
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

test('seated, a skirt to mid-calf comes down from the seat to the knees gently: no sheer edge in its hem', () => {
    // MAVR Overseer, 2026-12-15, round 3: "in 'skirt, seated, behind right three-quarter' ... the vertical strip at the
    // skirt's right edge". It was the side of the cloth hanging from the knees, ending in a sheer edge beside the cloth
    // resting on the seat (main: the skirt's hem 147 mm down between two neighbouring points). Robes to the ankle fall from
    // the knees to the floor beside the seat, and are not held to it.
    const bad = [];
    ['skirt', 'dress', 'kilt'].forEach((outfit) => {
        const a = pose({outfit}, true);
        let worst = {step: 0, at: null};
        a.group.traverse((o) => {
            if (!(o.isMesh && o.visible && o.name === 'costumecloth')) {
                return;
            }
            const uv = o.geometry.attributes.uv;
            const hem = points(o).map((p, i) => ({p, u: uv.getX(i), v: uv.getY(i)})).filter((q) => q.v < 0.001)
                .sort((x, y) => x.u - y.u);
            for (let i = 1; i < hem.length; i++) {
                const step = Math.abs(hem[i].p.y - hem[i - 1].p.y);
                if (step > worst.step) {
                    worst = {step, at: hem[i].p.toArray().map((v) => +v.toFixed(3))};
                }
            }
        });
        a.dispose();
        // eslint-disable-next-line no-console
        console.log(outfit, `seated, the hem's steepest step ${(worst.step * 1000).toFixed(1)} mm at ${worst.at}`);
        if (worst.step > 0.04) {
            bad.push(`${outfit}: the hem ${(worst.step * 1000).toFixed(0)} mm down between neighbours at ${worst.at}`);
        }
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

/**
 * Where a seated long robe's cloth is: the lowest point beside the seat (past its side, within its depth) and how far
 * the hem's middle front stands back from its front-most point.
 *
 * @param {string} outfit The costume.
 * @returns {Object} {side: y (m, Infinity if none), back: m}
 */
const drape = (outfit) => {
    const a = pose({outfit}, true);
    let side = Infinity;
    let front = Infinity;
    let middle = -Infinity;
    a.group.traverse((o) => {
        if (!(o.isMesh && o.visible && o.name === 'costumecloth')) {
            return;
        }
        const uv = o.geometry.attributes.uv;
        points(o).forEach((p, i) => {
            if (Math.abs(p.x) > 0.23 && p.z > -0.2 && p.z < 0.25) {
                side = Math.min(side, p.y);
            }
            front = Math.min(front, p.z);
            if (uv.getY(i) < 0.001 && Math.abs(p.x) < 0.05 && p.z < 0) {
                middle = Math.max(middle, p.z);
            }
        });
    });
    a.dispose();
    return {side, back: middle - front};
};

test('seated on a chair, a long robe falls over the seat\'s sides and sags back between the shins, 25 to 40 mm', () => {
    // MAVR Overseer, 2026-12-15: "seated, the long garments (wizard, hanbok, gown) read as a box with the front panels
    // hanging as flat blades beside and between the shins, seen from behind" (then: "start A1+A2 ... seat-edge fall and
    // sag between the shins, more rings"). On main the cloth beside the seat ended in a flat ring at the seat's top
    // (0.45 m), and the front hung plumb from the knees, its middle level with its front-most point.
    const bad = [];
    ['gown', 'wizard', 'hanbok', 'sari', 'yukata'].forEach((outfit) => {
        const {side, back} = drape(outfit);
        // eslint-disable-next-line no-console
        console.log(outfit, `seated, beside the seat down to ${side.toFixed(2)} m; the hem's middle front ` +
            `${(back * 1000).toFixed(0)} mm behind its front-most point`);
        if (!(side < 0.3)) {
            bad.push(`${outfit}: beside the seat the cloth ends at ${side.toFixed(2)} m (the seat is at 0.45 m)`);
        }
        if (outfit !== 'gown' && back < 0.025) {
            bad.push(`${outfit}: the hem's middle front only ${(back * 1000).toFixed(0)} mm behind its front-most point`);
        }
        // MAVR Overseer, 2026-12-15 (second round): "front relief from knee to sag no more than about 40 mm; your hanbok
        // sag of 69 mm is too deep".
        if (back > 0.04) {
            bad.push(`${outfit}: the hem's middle front ${(back * 1000).toFixed(0)} mm behind its front-most point (40 at most)`);
        }
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

test('seated on a chair, a robe\'s front is gentle: no point more than 30 mm off its neighbours\' middle', () => {
    // MAVR Overseer, 2026-12-15: "the hanbok's front: the knees make a round bulge that reads as a belly ... the knee push
    // should show as two gentle ridges with the sag between, not one dome; your front-roughness number for the hanbok
    // should come back near main's (≤30 mm)". Each ring in plan, in front: how far a point stands off the middle of its two
    // neighbours (main, before the drape: gown 30, wizard 36, hanbok 27, sari 40, yukata 39 mm).
    const bad = [];
    ['gown', 'wizard', 'hanbok', 'sari', 'yukata'].forEach((outfit) => {
        const a = pose({outfit}, true);
        let worst = {d: 0, at: null};
        a.group.traverse((o) => {
            if (!(o.isMesh && o.visible && o.name === 'costumecloth')) {
                return;
            }
            const uv = o.geometry.attributes.uv;
            const pts = points(o);
            let cols = 0;
            for (let k = 0; k < uv.count; k++) {
                cols += uv.getY(k) === 1 ? 1 : 0;
            }
            for (let r = 1; r < pts.length / cols; r++) {
                for (let i = 1; i < cols - 1; i++) {
                    const p = pts[r * cols + i];
                    const q = pts[r * cols + i - 1];
                    const s = pts[r * cols + i + 1];
                    const d = Math.hypot(p.x - (q.x + s.x) / 2, p.z - (q.z + s.z) / 2);
                    if (p.z < 0 && p.y > 0.05 && d > worst.d) {
                        worst = {d, at: p.toArray().map((v) => +v.toFixed(2))};
                    }
                }
            }
        });
        a.dispose();
        // eslint-disable-next-line no-console
        console.log(outfit, `seated, its front's worst point ${(worst.d * 1000).toFixed(0)} mm off its neighbours' middle`);
        if (worst.d > 0.03) {
            bad.push(`${outfit}: a point ${(worst.d * 1000).toFixed(0)} mm off its neighbours' middle at ${worst.at}`);
        }
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

/**
 * The room kit's own seats, as boxes [min, max] round a sitter at the origin facing -z, the seat's top at 0.45 m:
 * room-kit tools/props.py chair() (it faces +z, its seat point at (0, 0.47, -0.01)) and rooms/lecture.py seat_proto() (it
 * faces -z, its seat point at (0, 0.47, -0.04); its pan down, sat on).
 */
const KIT_SEATS = {
    chair: [[[-0.22, 0.43, -0.22], [0.22, 0.47, 0.2]],
        ...[-1, 1].flatMap((sx) => [-1, 1].map((sz) => [[sx * 0.19 - 0.015, 0, sz * 0.18 - 0.015],
            [sx * 0.19 + 0.015, 0.43, sz * 0.18 + 0.015]])),
        [[-0.2, 0.47, -0.22], [-0.17, 0.88, -0.19]], [[0.17, 0.47, -0.22], [0.2, 0.88, -0.19]],
        [[-0.21, 0.62, -0.24], [0.21, 0.86, -0.2]]].map(([a, b]) => [[-a[0], a[1] - 0.02, -(a[2] + 0.01)],
        [-b[0], b[1] - 0.02, -(b[2] + 0.01)]]),
    lecture: [[[-0.24, 0.42, -0.3], [0.24, 0.47, 0.14]], [[-0.25, 0.47, 0.16], [0.25, 0.74, 0.25]],
        [[-0.25, 0.74, 0.21], [0.25, 0.95, 0.31]], [[-0.24, 0.95, 0.27], [0.24, 1.02, 0.36]],
        ...[-0.29, 0.29].flatMap((ax) => [[[ax - 0.02, 0, 0.1], [ax + 0.02, 0.62, 0.15]],
            [[ax - 0.03, 0.62, 0.05], [ax + 0.03, 0.66, 0.22]]])].map(([a, b]) => [[a[0], a[1] - 0.02, a[2] + 0.04],
        [b[0], b[1] - 0.02, b[2] + 0.04]]),
};

test('seated on a chair, no part of the legs comes out through a robe\'s front: its hem is one edge', () => {
    // MAVR Overseer, 2026-12-15 (second round): "no separate flaps at the shins (the hem is one continuous edge)". The flaps
    // were the shins: where a robe's front fell back from the knees, a shin going forwards was taken to be wholly in front
    // of it and left out, and came through (the hanbok's 82 mm, the yukata's 51, the wizard's 29). Each shin point in front,
    // below the seat and above the shoes, against the cloth's front-most point near it (within 60 mm across, 80 mm up or down).
    const bad = [];
    ['wizard', 'hanbok', 'sari', 'yukata'].forEach((outfit) => {
        const a = pose({outfit}, true);
        const cloth = [];
        const legs = [];
        a.group.traverse((o) => {
            if (o.isMesh && o.visible && o.name === 'costumecloth') {
                cloth.push(...points(o));
            } else if (o.isMesh && o.visible && (o.name === 'leftleg' || o.name === 'rightleg')) {
                legs.push(...points(o).filter((p) => p.z < -0.25 && p.y > 0.05 && p.y < 0.4));
            }
        });
        a.dispose();
        let worst = {d: 0, at: null};
        legs.forEach((p) => {
            const near = cloth.filter((c) => c.z < 0 && Math.abs(c.x - p.x) < 0.06 && Math.abs(c.y - p.y) < 0.08);
            const front = near.length ? Math.min(...near.map((c) => c.z)) : Infinity;
            if (front - p.z > worst.d) {
                worst = {d: front - p.z, at: p.toArray().map((v) => +v.toFixed(2))};
            }
        });
        // eslint-disable-next-line no-console
        console.log(outfit, `seated, the legs at most ${(worst.d * 1000).toFixed(0)} mm out through the front`);
        if (worst.d > 0.005) {
            bad.push(`${outfit}: a leg ${(worst.d * 1000).toFixed(0)} mm out through the front at ${worst.at}`);
        }
    });
    assert.deepEqual(bad, [], bad.join('; '));
});

/**
 * Whether a segment meets a box (slabs).
 *
 * @param {Object} p One end (THREE.Vector3).
 * @param {Object} q The other end.
 * @param {number[]} min The box's lowest corner.
 * @param {number[]} max Its highest.
 * @returns {boolean}
 */
const segmentInBox = (p, q, min, max) => {
    let from = 0;
    let to = 1;
    const a = [p.x, p.y, p.z];
    const d = [q.x - p.x, q.y - p.y, q.z - p.z];
    for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-9) {
            if (a[k] <= min[k] || a[k] >= max[k]) {
                return false;
            }
        } else {
            const t1 = (min[k] - a[k]) / d[k];
            const t2 = (max[k] - a[k]) / d[k];
            from = Math.max(from, Math.min(t1, t2));
            to = Math.min(to, Math.max(t1, t2));
            if (from >= to) {
                return false;
            }
        }
    }
    return true;
};

/**
 * Whether a segment crosses a triangle (Möller-Trumbore).
 *
 * @param {number[]} p One end [x, y, z].
 * @param {number[]} q The other end.
 * @param {Object[]} tri The triangle's corners (THREE.Vector3).
 * @returns {boolean}
 */
const segmentThroughTriangle = (p, q, tri) => {
    const o = new THREE.Vector3(...p);
    const dir = new THREE.Vector3(...q).sub(o);
    const e1 = tri[1].clone().sub(tri[0]);
    const e2 = tri[2].clone().sub(tri[0]);
    const h = dir.clone().cross(e2);
    const det = e1.dot(h);
    if (Math.abs(det) < 1e-12) {
        return false;
    }
    const s = o.clone().sub(tri[0]);
    const u = s.dot(h) / det;
    const qv = s.clone().cross(e1);
    const v = dir.dot(qv) / det;
    const t = e2.dot(qv) / det;
    return u >= 0 && v >= 0 && u + v <= 1 && t > 0 && t < 1;
};

/**
 * A mesh's triangles in the world.
 *
 * @param {Object} mesh The mesh.
 * @returns {Object[][]} Each [a, b, c] (THREE.Vector3s).
 */
const triangles = (mesh) => {
    const pts = points(mesh);
    const index = mesh.geometry.index;
    const corner = index ? (k) => index.getX(k) : (k) => k;
    const count = index ? index.count : pts.length;
    const out = [];
    for (let k = 0; k + 2 < count; k += 3) {
        out.push([pts[corner(k)], pts[corner(k + 1)], pts[corner(k + 2)]]);
    }
    return out;
};

test('seated, no cloth goes into the room kit\'s chair or the lecture theatre\'s seat: its seat, legs, back or arms', () => {
    // MAVR Overseer, 2026-12-15: "Render the next sheets seated on a real kit chair (and one with arms, e.g. the lecture
    // hall seat), so we judge it as students will see it, including the cloth not going through the chair's legs, arms
    // or back." Draping over the seat's sides, a robe first went 1 to 4 cm down into the seat's board.
    const bad = [];
    ['gown', 'wizard', 'hanbok', 'sari', 'yukata', 'qipao', 'skirt', 'dress', 'kilt'].forEach((outfit) => {
        const a = pose({outfit}, true);
        const tris = [];
        a.group.traverse((o) => {
            if (o.isMesh && o.visible && o.name === 'costumecloth') {
                tris.push(...triangles(o));
            }
        });
        a.dispose();
        Object.entries(KIT_SEATS).forEach(([kind, boxes]) => boxes.forEach((box) => {
            const min = box[0].map((v, i) => Math.min(v, box[1][i]) + 0.003);
            const max = box[0].map((v, i) => Math.max(v, box[1][i]) - 0.003);
            // Not only the cloth's points: its triangles' edges through the box, and the box's edges through its
            // triangles (a thin arm or rail through one wide triangle has no point of the cloth in it; MAVR Overseer,
            // 2026-12-15: "Show me ... no cloth passes through the arm or the rail").
            const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1 ? max[0] : min[0], c & 2 ? max[1] : min[1],
                c & 4 ? max[2] : min[2]]);
            const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
            const through = tris.filter((tri) => tri.some((p, k) => segmentInBox(p, tri[(k + 1) % 3], min, max)) ||
                edges.some(([e, f]) => segmentThroughTriangle(corners[e], corners[f], tri)));
            if (through.length) {
                bad.push(`${outfit} on the ${kind}: ${through.length} triangles through the box ${JSON.stringify(min)}, ` +
                    `${JSON.stringify(max)}, at ${through[0][0].toArray().map((v) => +v.toFixed(2))}`);
            }
        }));
    });
    assert.deepEqual(bad, [], bad.join('; '));
});
