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
 * Tests of the fly modes' look (vrroomruntime_builtin/live/avatarmodel-lazy setFlyMode()): the red cape in 'fly' and
 * 'noclip', and the ghost (see-through, drawn after a depth pass) in 'noclip' only, put back exactly on landing.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/flycape.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAvatar, CAPE, GHOST, FADE_MS} from '../../runtime/builtin/amd/src/live/avatarmodel-lazy.js';

/** A page for the avatar's canvases (its face, name tag): drawing on them does nothing. */
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' ? 10 : nothing), apply: () => nothing});
const canvasContext = () => new Proxy({}, {
    get: (target, key) => (key in target ? target[key] : nothing),
    set: (target, key, value) => {
        target[key] = value;
        return true;
    },
});
globalThis.document = globalThis.document || {
    createElement: () => ({width: 0, height: 0, getContext: canvasContext}),
};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

const DT = 1000 / 60;

/**
 * Run an avatar on a clock of its own.
 *
 * @param {Function} body (avatar, step(pose, n), clock()) → void
 * @param {Object} look Its appearance (or null).
 */
const withAvatar = (body, look = null) => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const a = createAvatar(THREE, look, {seed: 'cape'});
    try {
        body(a, (pose, n = 1) => {
            for (let i = 0; i < n; i++) {
                at += DT;
                a.setPose(typeof pose === 'function' ? pose(at) : pose, '3d');
            }
        });
    } finally {
        globalThis.performance.now = real;
        a.dispose();
    }
};

const still = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
const capeOf = (a) => a.group.getObjectByName('cape');
const points = (cape) => {
    const p = cape.geometry.attributes.position;
    return Array.from({length: p.count}, (_, i) => [p.getX(i), p.getY(i), p.getZ(i)]);
};

test('the cape is worn exactly in the fly modes, never seated', () => {
    withAvatar((a, step) => {
        step(still, 5);
        assert.equal(capeOf(a).visible, false, 'walking: none');
        a.setFlyMode('fly');
        step(still, 5);
        assert.equal(capeOf(a).visible, true, 'fly');
        a.setFlyMode('noclip');
        step(still, 5);
        assert.equal(capeOf(a).visible, true, 'noclip');
        a.setFlyMode('swim');
        step(still, 5);
        assert.equal(capeOf(a).visible, false, 'not a fly mode: none');
        a.setFlyMode('fly');
        a.sit({position: [0, 0.46, 0], yaw: 0});
        step({h: [0, 1.28, 0, 0, 0, 0, 1], l: null, r: null}, 60);
        assert.equal(capeOf(a).visible, false, 'seated: none');
    });
});

test('hovering, the cape hangs down the back; flying, it streams out behind, never in front, and moves smoothly', () => {
    withAvatar((a, step) => {
        a.setFlying(true);
        a.setFlyMode('fly');
        step({h: [0, 3, 0, 0, 0, 0, 1], l: null, r: null}, 180);
        const cols = CAPE.cols + 1;
        const hang = points(capeOf(a));
        const top = hang.slice(0, cols);
        const hem = hang.slice(-cols);
        const mean = (list, k) => list.reduce((sum, p) => sum + p[k], 0) / list.length;
        assert.ok(mean(top, 1) - mean(hem, 1) > 0.75 * CAPE.length, 'hanging: the hem below the shoulders');
        assert.ok(Math.abs(mean(hem, 2) - mean(top, 2)) < 0.15, 'and under them');
        // Flying forwards (-Z) at 3 m/s, speeding up smoothly over a second.
        const v = 3;
        let start = null;
        const path = [];
        step((at) => {
            start = start === null ? at : start;
            const t = (at - start) / 1000;
            const z = t < 1 ? -v * t * t / 2 : -v / 2 - v * (t - 1);
            return {h: [0, 3, z, 0, 0, 0, 1], l: null, r: null};
        }, 150);
        for (let i = 0; i < 60; i++) {
            step((at) => ({h: [0, 3, -v / 2 - v * ((at - start) / 1000 - 1), 0, 0, 0, 1], l: null, r: null}));
            path.push(points(capeOf(a)).slice(-cols));
        }
        const flown = points(capeOf(a));
        const head = a.group.getObjectByName('head').position;
        assert.ok(mean(flown.slice(-cols), 2) - mean(flown.slice(0, cols), 2) > 0.35, 'the hem streams out behind');
        // Only the top edge comes round to the front of the shoulders (the clasps); the cloth below streams back.
        const front = Math.min(...flown.slice(0, cols).map((p) => p[2]));
        flown.slice(cols).forEach((p) => assert.ok(p[2] >= front - 0.02, 'nothing of it ahead of the clasps'));
        flown.slice(2 * cols).forEach((p) => assert.ok(p[2] >= head.z - 0.02, 'nothing below the shoulders in front of the face'));
        let worst = 0;
        for (let i = 2; i < path.length; i++) {
            path[i].forEach((p, k) => {
                const a2 = [0, 1, 2].map((j) => p[j] - 2 * path[i - 1][k][j] + path[i - 2][k][j]);
                worst = Math.max(worst, Math.hypot(...a2) / (DT / 1000) ** 2);
            });
        }
        assert.ok(worst < 500, 'the hem changes speed at ' + Math.round(worst) + ' m/s²');
    });
});

test('in a strong wind the cape never folds through itself: rows stay in order down the wind, no face turns over', () => {
    [5, 7.5].forEach((v) => withAvatar((a, step) => {
        a.setFlying(true);
        a.setFlyMode('fly');
        step({h: [0, 3, 0, 0, 0, 0, 1], l: null, r: null}, 30);
        let start = null;
        const fly = (at) => {
            start = start === null ? at : start;
            const t = (at - start) / 1000;
            return {h: [0, 3, t < 1 ? -v * t * t / 2 : -v / 2 - v * (t - 1), 0, 0, 0, 1], l: null, r: null};
        };
        step(fly, 150);
        const cols = CAPE.cols + 1;
        const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
        const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
        const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
        let crossed = 0;
        let flipped = 0;
        for (let frame = 0; frame < 90; frame++) {
            step(fly);
            const p = points(capeOf(a));
            // Down the wind (+Z, the flight is to -Z): each point no further forward than the one above it.
            for (let i = 2 * cols; i < p.length; i++) {
                if (p[i][2] < p[i - cols][2] - 0.02) {
                    crossed++;
                }
            }
            // Each cell's facing, and its neighbours' (across and down) facing the same side.
            const facing = [];
            for (let r = 0; r < CAPE.rows; r++) {
                for (let c = 0; c < CAPE.cols; c++) {
                    const i = r * cols + c;
                    facing.push(cross(sub(p[i + cols + 1], p[i]), sub(p[i + 1], p[i + cols])));
                }
            }
            for (let r = 0; r < CAPE.rows; r++) {
                for (let c = 0; c < CAPE.cols; c++) {
                    const f = facing[r * CAPE.cols + c];
                    if ((c > 0 && dot(f, facing[r * CAPE.cols + c - 1]) < 0) || (r > 0 && dot(f, facing[(r - 1) * CAPE.cols + c]) < 0)) {
                        flipped++;
                    }
                }
            }
        }
        assert.equal(crossed, 0, v + ' m/s: a row passes the one above it ' + crossed + ' times');
        assert.equal(flipped, 0, v + ' m/s: a cell turns over ' + flipped + ' times');
    }));
});

test('flying through walls the avatar is a ghost, cape and all; flying or landing it is exactly as it was', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const a = createAvatar(THREE, null, {seed: 'g1'});
    const b = createAvatar(THREE, null, {seed: 'g1'});
    const meshes = (avatar) => {
        const list = [];
        avatar.group.traverse((o) => {
            if (o.isMesh && !o.userData.ghostdepth) {
                list.push(o);
            }
        });
        return list;
    };
    const step = (n) => {
        for (let i = 0; i < n; i++) {
            at += DT;
            a.setPose(still, '3d');
            b.setPose(still, '3d');
        }
    };
    try {
        // Past the fade-in (FADE_MS), so the opacities are settled.
        step(Math.ceil(FADE_MS / DT) + 5);
        a.setFlyMode('fly');
        step(5);
        const before = new Map(meshes(a).map((o) => [o, {material: o.material, order: o.renderOrder}]));
        const others = new Map(meshes(b).map((o) => [o, {material: o.material, opacity: [o.material].flat()[0].opacity,
            transparent: [o.material].flat()[0].transparent}]));
        a.setFlyMode('noclip');
        step(2);
        let ghosted = 0;
        meshes(a).forEach((o) => {
            const kept = GHOST.keep.indexOf(o.name) >= 0 || (o.parent && GHOST.keep.indexOf(o.parent.name) >= 0);
            const depth = o.children.find((c) => c.userData.ghostdepth);
            if (kept) {
                assert.equal(depth, undefined, o.name + ' keeps its own look');
                return;
            }
            ghosted++;
            const was = [before.get(o).material].flat();
            [o.material].flat().forEach((m, i) => {
                assert.equal(m.transparent, true);
                assert.ok(Math.abs(m.opacity - (was[i].opacity ?? 1) * GHOST.opacity) < 1e-9, o.name + ' opacity');
                assert.equal(m.depthWrite, false);
                assert.notEqual(m, was[i], 'its own copy, never the shared material');
            });
            if (was.some((m) => m.transparent || m.alphaTest > 0)) {
                assert.equal(depth, undefined, (o.name || 'a see-through part') + ': no depth pass to hide the head');
                return;
            }
            assert.ok(depth, o.name + ' has its depth pass');
            assert.ok(depth.renderOrder < o.renderOrder, 'drawn before its colour');
        });
        assert.ok(ghosted > 10, ghosted + ' meshes ghosted');
        assert.ok(capeOf(a).children.some((c) => c.userData.ghostdepth), 'the cape too');
        others.forEach((v, o) => {
            assert.equal(o.material, v.material, 'another avatar of the same look is untouched');
            assert.equal([o.material].flat()[0].opacity, v.opacity);
            assert.equal([o.material].flat()[0].transparent, v.transparent);
        });
        // Back to flying, then landed: every mesh has its own material and order back, and no depth pass.
        a.setFlyMode('fly');
        step(2);
        // The same materials (a limb's list of slots may be a new list holding them: avatarbody setMaterials()).
        const same = (o, v) => assert.deepEqual([o.material].flat().map((m) => m.uuid), [v.material].flat().map((m) => m.uuid),
            (o.name || 'a mesh') + ' has its material back');
        before.forEach((v, o) => {
            same(o, v);
            assert.equal(o.renderOrder, v.order);
            assert.equal(o.children.some((c) => c.userData.ghostdepth), false);
        });
        a.setFlyMode('noclip');
        step(2);
        a.setFlyMode('');
        step(2);
        before.forEach((v, o) => same(o, v));
    } finally {
        globalThis.performance.now = real;
        a.dispose();
        b.dispose();
    }
});
