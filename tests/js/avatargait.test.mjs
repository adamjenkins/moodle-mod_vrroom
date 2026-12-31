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
 * How people walk and run, measured: a calm adult walk. The feet near the middle line, the standing leg almost straight, a step
 * as long as the speed asks for, a planted foot that stays where it is, no foot under the floor, an upright back, and no bowl of
 * a seat hanging before the thighs.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatargait.test.mjs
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
const FPS = 120;
const BODIES = ['slim', 'capsule', 'broad'];
const DEGREES = 180 / Math.PI;

/**
 * Somebody who goes straight on, and where their legs are in every frame of the last seconds.
 *
 * @param {string} body
 * @param {number} speed m/s
 * @param {boolean} runs
 * @returns {Object} {left, right: [{z, x, y, knee (degrees from straight), ahead (m before the body), low (the lowest of the
 *     sole), pitch}], lean (degrees), avatar}
 */
const going = (body, speed, runs = false) => {
    clock = 1000;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', body: body}, {seed: 'w', mode: 'npc'});
    a.setGround(0);
    a.setRunning(runs);
    const seen = {left: [], right: [], lean: 0, avatar: a};
    const at = (name) => a.group.getObjectByName(name).getWorldPosition(new THREE.Vector3());
    for (let i = 0, z = 0; i < FPS * 5; i++) {
        clock += 1000 / FPS;
        z -= speed / FPS;
        a.setPose({h: [0, 1.6, z, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(clock);
        if (i < FPS * 2) {
            continue;
        }
        a.group.updateMatrixWorld(true);
        seen.lean = Math.max(seen.lean, Math.abs(a.group.getObjectByName('torso').rotation.x) * DEGREES);
        ['left', 'right'].forEach((side) => {
            const [hip, knee, ankle] = ['hip', 'knee', 'ankle'].map((part) => at(side + part));
            const sole = a.group.getObjectByName(side + 'shoesole');
            const p = sole.geometry.attributes.position;
            let low = Infinity;
            for (let k = 0; k < p.count; k++) {
                low = Math.min(low, new THREE.Vector3().fromBufferAttribute(p, k).applyMatrix4(sole.matrixWorld).y);
            }
            seen[side].push({x: ankle.x, y: ankle.y, z: ankle.z, ahead: z - ankle.z, low: low,
                knee: knee.clone().sub(hip).angleTo(ankle.clone().sub(knee)) * DEGREES,
                pitch: new THREE.Euler().setFromQuaternion(sole.getWorldQuaternion(new THREE.Quaternion()), 'YXZ').x});
        });
    }
    return seen;
};
/** The frames in which a foot stands flat under the body. */
const standing = (foot) => foot.filter((f) => Math.abs(f.ahead) < 0.04 && Math.abs(f.pitch) < 0.03 && f.low < 0.015);
/** How long one step is (m): the way between two moments a foot is furthest ahead, halved. */
const stepLength = (foot, speed) => {
    const tops = foot.map((f, i) => i).filter((i) => i > 0 && i + 1 < foot.length && foot[i].ahead > 0.05
        && foot[i].ahead > foot[i - 1].ahead && foot[i].ahead >= foot[i + 1].ahead);
    return (tops.at(-1) - tops[0]) / (tops.length - 1) / FPS * speed / 2;
};
const most = (list) => list.reduce((a, b) => Math.max(a, b), -Infinity);

test('Walking, the feet go near the middle line, not on two tracks', () => {
    const wide = BODIES.map((body) => {
        const w = going(body, 1.35);
        return most(w.right.map((f, i) => f.x - w.left[i].x));
    });
    assert.ok(most(wide) < 0.16, 'between the ankles: ' + wide.map((v) => v.toFixed(3)).join());
    assert.ok(wide.every((v) => v > 0.11), 'and one shoe passes the other: ' + wide.map((v) => v.toFixed(3)).join());
});

test('Standing and walking, the leg that bears the body is almost straight', () => {
    const stood = BODIES.map((body) => most(going(body, 0).left.map((f) => f.knee)));
    assert.ok(most(stood) < 18, 'standing: ' + stood.map((v) => v.toFixed(0)).join());
    const bent = BODIES.map((body) => most(standing(going(body, 1.35).left).map((f) => f.knee)));
    assert.ok(most(bent) < 20, 'walking: ' + bent.map((v) => v.toFixed(0)).join());
});

test('Reaching for the next step, the leg in front is almost straight', () => {
    const bent = BODIES.map((body) => {
        const {left} = going(body, 1.35);
        const far = most(left.map((f) => f.ahead));
        return most(left.filter((f) => f.ahead > far - 0.01).map((f) => f.knee));
    });
    assert.ok(most(bent) < 25, bent.map((v) => v.toFixed(0)).join());
});

test('A step is as long as the speed asks for', () => {
    const steps = [0.8, 1.35, 1.8].map((v) => stepLength(going('capsule', v).left, v));
    const wanted = [[0.5, 0.6], [0.67, 0.76], [0.76, 0.86]];
    steps.forEach((step, i) => assert.ok(step > wanted[i][0] && step < wanted[i][1], 'steps of ' + steps.map((v) => v.toFixed(2))));
});

test('A foot that stands flat stays where it is, and no foot goes into the floor', () => {
    [[1.35, false], [2.4, false], [3.2, true]].forEach(([speed, runs]) => BODIES.forEach((body) => {
        const w = going(body, speed, runs);
        const flat = w.left.map((f, i) => [f, w.left[i + 1]]).filter(([f, next]) => next && standing([f, next]).length === 2);
        assert.ok(flat.length > 5, `${body} at ${speed}: flat in ${flat.length} frames`);
        const slides = most(flat.map(([f, next]) => Math.abs(next.z - f.z) * FPS));
        assert.ok(slides < 0.25, `${body} at ${speed}: slides at ${slides.toFixed(2)} m/s`);
        const under = -Math.min(...w.left.concat(w.right).map((f) => f.low));
        assert.ok(under < 0.012, `${body} at ${speed}: ${(under * 100).toFixed(1)} cm under the floor`);
    }));
});

test('The back is upright, walking; running it leans a little', () => {
    const lean = [going('slim', 1.35).lean, going('slim', 3.2, true).lean];
    assert.ok(lean[0] < 2, 'walking: ' + lean[0].toFixed(1));
    assert.ok(lean[1] > 2 && lean[1] < 6, 'running: ' + lean[1].toFixed(1));
});

test('The seat does not hang before and behind the thighs like a bowl', () => {
    const out = BODIES.map((body) => {
        const {avatar} = going(body, 0);
        const box = (name, below, high) => {
            const o = avatar.group.getObjectByName(name);
            const p = o.geometry.attributes.position;
            const all = Array.from({length: p.count}, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
            return all.filter((v) => v.y < below && v.y > below - high);
        };
        const joint = avatar.group.getObjectByName('lefthip').getWorldPosition(new THREE.Vector3());
        // From 3 cm under the hip joints down, front and back.
        const seat = box('torsohips', joint.y - 0.03, 0.05).map((v) => Math.abs(v.z - joint.z));
        const thigh = box('leftleg', joint.y, 0.15).map((v) => Math.abs(v.z - joint.z));
        return most(seat) - most(thigh);
    });
    assert.ok(most(out) < 0.003, 'further out than the thighs (m): ' + out.map((v) => v.toFixed(3)).join());
});
