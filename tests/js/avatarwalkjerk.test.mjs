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
 * A walk without jolts (owner, 2026-12-15: "as he's walking along, he sort of seems to shake a bit, vibrate a bit,
 * flicker a bit"): measured frame to frame at 60 fps, a smoothly moving head, no part of the body jumps off its path.
 *
 * Each sample is compared with the line through the frames either side of it, over half the product of the two gaps:
 * an acceleration (m/s², rad/s² for a foot's pitch). A smooth walk stays well under the limits; a corner in a curve
 * (the bob's |cos|) or a step in a value (the foot's pitch as it leaves the ground) shows as a spike on every step.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarwalkjerk.test.mjs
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

/** The most each track may jerk (m/s², rad/s² for the foot's pitch). */
const LIMITS = {shoulder: 40, elbow: 60, wrist: 40, foot: 60, footpitch: 150};

test('walking at 1.4 m/s, 60 fps: no shoulder, elbow, wrist or foot jumps off its path, no foot flips its pitch', () => {
    const scene = new THREE.Scene();
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hair: 'short'}, {seed: 'w'});
    scene.add(a.group);
    a.setGround(0);
    a.setIdle(true);
    const tracks = {};
    const add = (k, t, v) => (tracks[k] = tracks[k] || []).push([t, v]);
    for (let t = 1000; t < 8000; t += 1000 / 60) {
        clock = t;
        a.setPose({h: [0, 1.6, -1.4 * (t - 1000) / 1000, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(t);
        if (t < 3000) {
            continue;
        }
        a.group.updateMatrixWorld(true);
        ['left', 'right'].forEach((s) => {
            const j = a.armJoints(s);
            ['shoulder', 'elbow', 'wrist'].forEach((n) => add(`${s} ${n}`, t, j[n]));
            const sole = a.group.getObjectByName(s + 'shoesole');
            add(`${s} foot`, t, sole.getWorldPosition(new THREE.Vector3()).toArray());
            const e = new THREE.Euler().setFromQuaternion(sole.getWorldQuaternion(new THREE.Quaternion()), 'YXZ');
            add(`${s} footpitch`, t, [e.x, 0, 0]);
        });
    }
    a.dispose();
    const bad = [];
    Object.entries(tracks).forEach(([k, s]) => {
        const limit = LIMITS[k.split(' ')[1]];
        let worst = [0, 0];
        for (let i = 1; i + 1 < s.length; i++) {
            const [t0, a0] = s[i - 1];
            const [t1, a1] = s[i];
            const [t2, a2] = s[i + 1];
            const f = (t1 - t0) / (t2 - t0);
            const off = Math.hypot(...[0, 1, 2].map((d) => a1[d] - (a0[d] + (a2[d] - a0[d]) * f)));
            const jerk = off / ((t1 - t0) / 1000 * ((t2 - t1) / 1000) / 2);
            if (jerk > worst[0]) {
                worst = [jerk, t1];
            }
        }
        if (worst[0] > limit) {
            bad.push(`${k} ${worst[0].toFixed(0)} (limit ${limit}) at ${((worst[1] - 1000) / 1000).toFixed(2)} s`);
        }
    });
    assert.equal(bad.length, 0, `jolts: ${bad.join('; ')}`);
});
