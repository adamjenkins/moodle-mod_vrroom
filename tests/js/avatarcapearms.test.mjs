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
 * The cape and the arms (owner, 2026-12-15: "it interpenetrates with the arms ... when they collide, the cape should be
 * pushed out of the way"): no point of the cape inside an arm, flying, through a hand-to-the-head fidget.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarcapearms.test.mjs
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

/**
 * How far a point is inside a capsule (m, 0 outside).
 *
 * @param {number[]} p The point.
 * @param {number[]} a One end.
 * @param {number[]} b The other.
 * @param {number} r Its radius.
 * @returns {number}
 */
const inside = (p, a, b, r) => {
    const ab = [0, 1, 2].map((i) => b[i] - a[i]);
    const ap = [0, 1, 2].map((i) => p[i] - a[i]);
    const len = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1e-9;
    const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / len));
    return Math.max(0, r - Math.hypot(...[0, 1, 2].map((i) => ap[i] - ab[i] * t)));
};

test('flying, the cape is pushed out of the way of the arms: none of it inside an arm, through a hand to the head', () => {
    // Seed 'a' hovering raises a hand to its head from about 15.8 to 17.8 s; the arms' skin is some 4.4-5.4 cm from the
    // bones (upper) and 3.5-4.5 cm (fore): a cape point nearer than 4 and 3 cm to them is inside.
    const bad = [];
    [{hair: 'short'}, {outfit: 'hoodie', hair: 'curly', body: 'broad'}].forEach((look) => {
        clock = 1000;
        const scene = new THREE.Scene();
        const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', ...look}, {seed: 'a'});
        scene.add(a.group);
        a.setGround(0);
        a.setIdle(true);
        a.setFlyMode('fly');
        a.setFlying(true);
        let worst = {depth: 0};
        let frames = 0;
        for (; clock < 20000; clock += 33) {
            a.setPose({h: [0, 2.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(clock);
            if (clock < 14000) {
                continue;
            }
            frames++;
            a.group.updateMatrixWorld(true);
            const cape = a.group.getObjectByName('cape') || a.group.children.find((o) => o.isMesh && o.geometry &&
                o.geometry.attributes.position && o.geometry.attributes.position.count === 110);
            const pos = cape.geometry.attributes.position;
            ['left', 'right'].forEach((side) => {
                const j = a.armJoints(side);
                for (let i = 0; i < pos.count; i++) {
                    const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(cape.matrixWorld).toArray();
                    const depth = Math.max(inside(p, j.shoulder, j.elbow, 0.04), inside(p, j.elbow, j.wrist, 0.03));
                    if (depth > worst.depth) {
                        worst = {depth: depth, t: (clock - 1000) / 1000, side: side, i: i};
                    }
                }
            });
        }
        assert.ok(frames > 100, 'frames measured');
        if (worst.depth > 0) {
            bad.push(`${look.outfit || 'default'}: cape point ${worst.i} ${(worst.depth * 1000).toFixed(0)} mm inside the ` +
                `${worst.side} arm at ${worst.t.toFixed(2)} s`);
        }
        a.dispose();
    });
    assert.equal(bad.length, 0, bad.join('; '));
});

test('flying, the cape hangs over what a costume wears on its back (a hoodie\'s hood), not through it', () => {
    // The hood lies on the upper back up to 5.6 cm out; the cape kept 2.5 cm behind the body and the hood came through it.
    const bad = [];
    ['hoodie', 'wintercoat', 'knight', 'astronaut', 'explorer'].forEach((outfit) => {
        clock = 1000;
        const scene = new THREE.Scene();
        const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', outfit: outfit, hair: 'short', body: 'broad'}, {seed: 'a'});
        scene.add(a.group);
        a.setGround(0);
        a.setFlyMode('fly');
        a.setFlying(true);
        for (; clock < 4000; clock += 33) {
            a.setPose({h: [0, 2.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(clock);
        }
        a.group.updateMatrixWorld(true);
        const worn = [];
        a.group.traverse((o) => {
            if (o.isMesh && o.visible && o.name === 'costumepart') {
                const p = o.geometry.attributes.position;
                for (let i = 0; i < p.count; i++) {
                    worn.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
                }
            }
        });
        const cape = a.group.getObjectByName('cape');
        const p = cape.geometry.attributes.position;
        let worst = 0;
        for (let i = 11; i < p.count; i++) {
            const c = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(cape.matrixWorld);
            // Behind the body (+Z), what is worn right in front of this cape point is behind the cape: it shows through.
            worn.forEach((w) => {
                if (w.z > 0.05 && Math.abs(w.x - c.x) < 0.02 && Math.abs(w.y - c.y) < 0.02) {
                    worst = Math.max(worst, w.z - c.z);
                }
            });
        }
        if (worst > 0.003) {
            bad.push(`${outfit}: worn ${(worst * 1000).toFixed(0)} mm through the cape`);
        }
        a.dispose();
    });
    assert.equal(bad.length, 0, bad.join('; '));
});
