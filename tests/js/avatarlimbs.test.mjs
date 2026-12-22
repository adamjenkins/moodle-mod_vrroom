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
 * A walking person's arms and legs stay on the body whatever the frames do (2026-12-22: on a slow machine a shopper in a
 * street was drawn with her legs and an arm a step behind the rest of her). A limb's shape is not made again every
 * frame when it is far away or was not in view; it must be when it has moved.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarlimbs.test.mjs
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


const LIMBS = /(arm|leg)$/;

/**
 * The middle of each ring of an avatar's limbs, along each limb: the shoulders, elbows, wrists, hips, knees and ankles are
 * among them.
 *
 * @param {Object} avatar The avatar.
 * @returns {Object[]} Per limb {name, rings: [x, y, z][]}
 */
const limbsOf = (avatar) => {
    const found = [];
    avatar.group.traverse((o) => {
        if (!o.isMesh || !LIMBS.test(o.name) || !o.geometry.groups.length || !Array.isArray(o.material)) {
            return;
        }
        const p = o.geometry.attributes.position;
        const uv = o.geometry.attributes.uv;
        let round = 1;
        while (uv.getY(round) === uv.getY(0)) {
            round++;
        }
        const rings = [];
        for (let i = 0; i < p.count; i += round) {
            const c = [0, 0, 0];
            // The last point of a ring is its first again.
            for (let k = 0; k < round - 1; k++) {
                c[0] += p.getX(i + k) / (round - 1);
                c[1] += p.getY(i + k) / (round - 1);
                c[2] += p.getZ(i + k) / (round - 1);
            }
            rings.push(c);
        }
        found.push({name: o.name, rings: rings, mesh: o});
    });
    return found;
};

/**
 * Walk a person along a street, drawn by a camera, beside a twin that no camera ever draws (its limbs are made every
 * frame): how far any limb is from where it belongs, over every frame that is drawn.
 *
 * @param {Object[]} frames Per frame {ms: since the last, x: metres walked along the street, seen: whether it is in view}
 * @param {number} away How far the camera is from the street (m).
 * @returns {number} The worst (m).
 */
const worst = (frames, away) => {
    clock = 1000;
    const make = () => AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn'}, {seed: 'walk', mode: 'npc'});
    const [person, twin] = [make(), make()];
    let x = 0;
    let most = 0;
    frames.forEach((frame) => {
        clock += frame.ms;
        x += frame.x;
        [person, twin].forEach((a) => {
            a.setPose({h: [x, 1.6, 0, 0, -Math.SQRT1_2, 0, Math.SQRT1_2], l: null, r: null}, '3d');
            a.update(clock);
            a.group.updateMatrixWorld(true);
        });
        if (!frame.seen) {
            return;
        }
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(x, 1.6, away);
        camera.updateMatrixWorld(true);
        const drawn = limbsOf(person);
        const right = limbsOf(twin);
        assert.equal(drawn.length, 4, 'two arms and two legs');
        drawn.forEach((limb, i) => {
            limb.rings.forEach((c, r) => {
                most = Math.max(most, Math.hypot(...c.map((v, axis) => v - right[i].rings[r][axis])));
            });
            limb.mesh.onBeforeRender(null, null, camera);
        });
    });
    [person, twin].forEach((a) => a.dispose());
    return most;
};

const WALK = 1.1;
const steps = (list, seen = () => true) => list.map((ms, i) => ({ms: ms, x: WALK * ms / 1000, seen: seen(i)}));
const NEAR = 3;
const FAR = 10;
const MOST = 0.02;

test('far away, at two frames a second and with uneven frames, the arms and legs stay on the body', () => {
    const slow = worst(steps(Array(12).fill(500)), FAR);
    assert.ok(slow < MOST, `two frames a second: a limb ${slow.toFixed(2)} m from where it belongs`);
    const uneven = worst(steps([16, 16, 700, 16, 33, 1200, 90, 16, 400, 16, 16, 2000, 50, 16]), FAR);
    assert.ok(uneven < MOST, `uneven frames: ${uneven.toFixed(2)} m`);
});

test('coming back into view, the arms and legs are where the body is in the first picture', () => {
    const back = worst(steps(Array(80).fill(50), (i) => i < 10 || i > 60), NEAR);
    assert.ok(back < MOST, `out of view for two and a half seconds: ${back.toFixed(2)} m`);
});

test('moved to another place at once, near or far, in view or not', () => {
    [NEAR, FAR].forEach((away) => [true, false].forEach((seen) => {
        // Both ways round for the frame it is far away and sits out.
        [8, 9].forEach((at) => {
            const frames = steps(Array(20).fill(16), (i) => i < 5 || i > at || seen);
            frames[at].x = 5;
            const jump = worst(frames, away);
            assert.ok(jump < MOST, `${away} m away, ${seen ? 'in view' : 'out of view'}: ${jump.toFixed(2)} m`);
        });
    }));
});

test('somebody standing still, out of view, still costs nothing: the limbs are not made again', () => {
    clock = 1000;
    const avatar = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn'}, {seed: 'still', mode: 'npc'});
    const step = () => {
        clock += 16;
        avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
        avatar.update(clock);
        avatar.group.updateMatrixWorld(true);
    };
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, NEAR);
    camera.updateMatrixWorld(true);
    step();
    const legs = limbsOf(avatar).filter((l) => l.name.endsWith('leg'));
    legs.forEach((l) => l.mesh.onBeforeRender(null, null, camera));
    step();
    assert.equal(legs.length, 2);
    const made = legs.map((l) => l.mesh.geometry.attributes.position.version);
    for (let i = 0; i < 30; i++) {
        step();
    }
    const again = legs.reduce((n, l, i) => n + l.mesh.geometry.attributes.position.version - made[i], 0);
    assert.ok(again <= 6, `two legs in 30 frames, made again ${again} times`);
    avatar.dispose();
});
