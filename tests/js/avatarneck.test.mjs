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
 * The neck stays inside the collar, 3 mm off it (owner, 2026-12-15: the tailcoat seated on a bench, "the neck fading in and out of
 * the collar").
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=600000 tests/js/avatarneck.test.mjs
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
const WARD = await import('../../runtime/builtin/amd/src/live/avatarwardrobe-lazy.js');
const MOTION = await import('../../runtime/builtin/amd/src/live/avatarmotion-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;

// A desktop visitor's head, still, over a bench seat at the origin.
const HEAD = [0, 1.2, -0.05, 0, 0, 0, 1];
const SEAT = {position: [0, 0.45, 0], yaw: 0, wide: true};

/**
 * Sit an avatar down and play it on, calling back on every frame after it has settled.
 *
 * @param {Object} look The appearance.
 * @param {string} seed Its seed (which fidgets play when).
 * @param {Object} seat The seat (sit()).
 * @param {number} seconds How long.
 * @param {Function} each Called with the avatar and the seconds since sitting.
 */
const play = (look, seed, seat, seconds, each) => {
    const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE, ...look}, {seed: seed});
    a.setIdle(true);
    a.sit(seat);
    const start = clock;
    for (; clock < start + seconds * 1000; clock += 66) {
        a.setPose({h: HEAD, l: null, r: null}, '3d');
        a.update(clock);
        if (clock - start >= 1500) {
            a.group.updateMatrixWorld(true);
            each(a, (clock - start) / 1000);
        }
    }
    a.dispose();
};

/**
 * Points of a mesh in another object's frame.
 *
 * @param {Object} mesh The mesh.
 * @param {Object} frame The object whose frame.
 * @returns {number[][]}
 */
const pointsIn = (mesh, frame) => {
    const m = frame.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    const p = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    const out = [];
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(m);
        out.push([v.x, v.y, v.z]);
    }
    return out;
};

const BINS = 36;

/** The least gap between the neck and the collar (m): nearer, the two flicker at a distance (the depth buffer). */
const GAP = 0.003;

/**
 * How far the neck is outside the collar now (m, the most; below 0 inside it all round) and the least gap between them
 * (m, out's opposite at the nearest point), in the torso's frame: the
 * collar is the costume's ring at its top (3.5 cm deep), in 36 sectors round the neck; only the neck above the top of
 * the body counts (below it the neck flares into the shoulders, under the cloth).
 *
 * @param {Object} a The avatar.
 * @returns {?{out: number, at: number[], gap: number, gapat: number[]}} Null without a costume.
 */
const outside = (a) => {
    const costumes = [];
    a.group.traverse((o) => {
        if (o.isMesh && o.name === 'costumepart' && o.visible) {
            costumes.push(o);
        }
    });
    const neck = a.group.getObjectByName('neck');
    if (!costumes.length || !neck) {
        return null;
    }
    const torso = costumes[0].parent;
    const costume = costumes.flatMap((m) => pointsIn(m, torso));
    const body = torso.getObjectByName('torsobody');
    const bodytop = Math.max(...pointsIn(body, torso).filter((p) => Math.hypot(p[0], p[2]) < 0.06).map((p) => p[1]));
    const top = Math.max(...costume.filter((p) => Math.hypot(p[0], p[2]) < 0.14).map((p) => p[1]));
    const band = costume.filter((p) => p[1] > top - 0.035 && Math.hypot(p[0], p[2]) < 0.14);
    const low = Math.min(...band.map((p) => p[1]));
    const sector = (p) => Math.floor(((Math.atan2(p[0], p[2]) + Math.PI) / (2 * Math.PI)) * BINS) % BINS;
    const bins = Array.from({length: BINS}, () => []);
    band.forEach((p) => bins[sector(p)].push([p[1], Math.hypot(p[0], p[2])]));
    let out = -Infinity;
    let at = null;
    let gap = Infinity;
    let gapat = null;
    for (const p of pointsIn(neck, torso)) {
        const list = bins[sector(p)];
        if (p[1] < Math.max(low, bodytop) || p[1] > top || !list.length) {
            continue;
        }
        // The collar's radius at this height: the innermost of the three collar points nearest in height.
        const near = list.map((c) => [Math.abs(c[0] - p[1]), c[1]]).sort((x, y) => x[0] - y[0]).slice(0, 3);
        const e = Math.hypot(p[0], p[2]) - Math.min(...near.map((c) => c[1]));
        if (-e < gap) {
            gap = -e;
            gapat = [sector(p) * 360 / BINS - 180, +(p[1] - top).toFixed(3)];
        }
        if (e > out) {
            out = e;
            at = [sector(p) * 360 / BINS - 180, p[1] - top];
        }
    }
    return {out: out, at: at, gap: gap, gapat: gapat};
};

test('the tailcoat seated back on a bench reading its watch: the trunk stays under the head, the neck in the collar', () => {
    clock = 1000;
    // Seed neck-n's watch check comes at 8-11 s from a fresh clock (the schedule follows the clock); sitting back, it
    // sat the trunk up out of the lean, away from the still head: the head went 12.8 cm behind the trunk's axis (4.6 cm
    // at most otherwise, in 16 seeds of a minute).
    let far = 0;
    let when = 0;
    let worst = {gap: Infinity};
    play({outfit: 'tailcoat', hat: 'tophat'}, 'neck-n', {...SEAT, way: 'back'}, 14, (a, t) => {
        const torso = a.group.getObjectByName('torso');
        const head = a.group.getObjectByName('head').getWorldPosition(new THREE.Vector3())
            .applyMatrix4(torso.matrixWorld.clone().invert());
        const d = Math.hypot(head.x, head.z);
        if (d > far) {
            far = d;
            when = t;
        }
        const o = outside(a);
        if (o && o.gap < worst.gap) {
            worst = {...o, t: t};
        }
    });
    assert.ok(far < 0.06, `the head ${(far * 100).toFixed(1)} cm off the trunk's axis at ${when.toFixed(1)} s`);
    assert.ok(worst.gap >= GAP, `the neck ${(worst.gap * 1000).toFixed(1)} mm inside the collar at ${worst.t} s ` +
        `(${JSON.stringify(worst.gapat)})`);
});

test('every costume\'s collar keeps 3 mm off the neck in every way of sitting, through a watch or phone check', () => {
    const bad = [];
    const ways = [undefined, ...MOTION.SEAT_POSTURES.map((p) => p.name)];
    for (const outfit of WARD.COSTUMES) {
        let worst = {gap: Infinity};
        ways.forEach((way) => {
            // Seed neck-n's watch or phone check comes at 8-11 s from a fresh clock.
            clock = 1000;
            play({outfit: outfit}, 'neck-n', {...SEAT, way: way}, 12, (a, t) => {
                const o = outside(a);
                if (o && o.gap < worst.gap) {
                    worst = {...o, t: t, way: way || 'default'};
                }
            });
        });
        if (worst.gap < GAP) {
            bad.push(`${outfit} ${(worst.gap * 1000).toFixed(1)} mm sitting ${worst.way} at ${JSON.stringify(worst.gapat)}`);
        }
    }
    assert.deepEqual(bad, []);
});
