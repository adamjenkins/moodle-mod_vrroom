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
 * A gesture that bends the body (VRRoom, 2026-12-24: "frame.lean (radians, forwards), about 0.7; frame.drop (m, hips down,
 * knees bent, feet planted), about 0.25; both weighted and faded like the gesture, and the shoulder handed to the motion
 * already leaned and lowered"), and stopGesture().
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarbend.test.mjs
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
const {register} = await import('../../runtime/builtin/amd/src/actions.js');

let clock = 1000;
globalThis.performance.now = () => clock;

let given = null;
register('testbend', {ms: 4000, listed: false, motion: (frame, elapsed, options) => {
    const on = Math.sin(Math.PI * Math.min(1, elapsed / 4000));
    frame.lean = 0.7 * on;
    frame.drop = 0.25 * on;
    given = options.shoulder || given;
    [0, 1].forEach((side) => {
        const s = options.shoulder || [0.15, 0.28, 0];
        frame.hands[side] = {wrist: [(side ? 1 : -1) * s[0], s[1] - 0.45, s[2] - 0.05], up: -0.8, forward: 0, grip: 0, point: 0};
    });
}});

/**
 * An avatar standing at the middle, looking along -Z, and a clock.
 *
 * @param {Object} look Its look.
 * @param {string} mode '3d' or 'vr'.
 * @param {number} eye How high the head is (m).
 * @returns {Object} {a, run(ms, each)}
 */
const stand = (look = {}, mode = '3d', eye = 1.6) => {
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', ...look}, {seed: 'bend', mode: 'npc'});
    new THREE.Scene().add(a.group);
    a.setGround(0);
    const run = (ms, each = () => undefined) => {
        for (let t = 0; t < ms; t += 20) {
            clock += 20;
            a.setPose({h: [0, eye, 0, 0, 0, 0, 1], l: null, r: null}, mode);
            a.update(clock);
            each();
        }
    };
    run(600);
    return {a, run};
};

for (const body of ['capsule', 'slim', 'broad']) {
    test(`a bend (${body}): head and hips go down, the feet stay, the hands come near the ground, and all comes back`, () => {
        const {a, run} = stand({body: body});
        const feet = () => [0, 1].map((side) => a.legPoints(['left', 'right'][side]).ankle.slice());
        const before = {feet: feet(), hip: a.legPoints('left').hip.slice()};
        assert.ok(a.gesture('testbend') > 0);
        let low = null;
        let last = null;
        let jump = 0;
        run(4600, () => {
            const legs = a.legPoints('left');
            if (!low || legs.hip[1] < low.hip[1]) {
                low = {hip: legs.hip.slice(), knee: legs.knee.slice(), feet: feet(), shoulder: given.slice(),
                    hand: a.armPoints('right').wrist[1]};
            }
            jump = last ? Math.max(jump, Math.hypot(...legs.hip.map((v, i) => v - last[i]))) : 0;
            last = legs.hip.slice();
        });
        const down = before.hip[1] - low.hip[1];
        assert.ok(down > 0.18 && down < 0.32, `the hips go down ${down.toFixed(2)} m`);
        low.feet.forEach((foot, side) => foot.forEach((v, i) => assert.ok(Math.abs(v - before.feet[side][i]) < 0.03,
            `foot ${side} stays: ${foot} for ${before.feet[side]}`)));
        assert.ok(low.knee[2] < Math.min(low.hip[2], low.feet[0][2]) - 0.05, `the knee goes forwards: ${low.knee}`);
        assert.ok(low.shoulder[2] < -0.1, `the shoulder given is leaned: ${low.shoulder}`);
        assert.ok(low.hand < 0.5, `the hand comes down to ${low.hand.toFixed(2)} m`);
        assert.ok(jump < 0.02, `no jolt: ${jump.toFixed(3)} m in a frame`);
        a.legPoints('left').hip.forEach((v, i) => assert.ok(Math.abs(v - before.hip[i]) < 0.02, 'back where it was'));
    });
}

test('seated, only the lean: the hips stay on the seat', () => {
    const {a, run} = stand({}, '3d', 1.25);
    a.sit({position: [0, 0.45, 0], yaw: 0, ground: 0});
    run(1500);
    const hip = a.legPoints('left').hip.slice();
    const arm = a.armPoints('left').upper.slice();
    a.gesture('testbend');
    let far = 0;
    let forwards = 0;
    run(3000, () => {
        far = Math.max(far, Math.abs(a.legPoints('left').hip[1] - hip[1]));
        forwards = Math.min(forwards, a.armPoints('left').upper[2] - arm[2]);
    });
    assert.ok(far < 0.06, `the hips stay on the seat: ${far.toFixed(3)} m`);
    assert.ok(forwards < -0.05, `the shoulders come forwards: ${forwards.toFixed(2)} m`);
});

test('in a headset the head is the person\'s own: no bend', () => {
    const {a, run} = stand({}, 'vr');
    const hip = a.legPoints('left').hip[1];
    a.gesture('testbend');
    run(2000);
    assert.ok(Math.abs(a.legPoints('left').hip[1] - hip) < 0.02);
});

test('stopGesture() ends a bend softly from where it is', () => {
    const {a, run} = stand();
    a.stopGesture();
    const hip = a.legPoints('left').hip[1];
    a.gesture('testbend');
    run(2000);
    let last = a.legPoints('left').hip[1];
    assert.ok(last < hip - 0.18, 'bent');
    a.stopGesture();
    let step = 0;
    run(1000, () => {
        const y = a.legPoints('left').hip[1];
        step = Math.max(step, Math.abs(y - last));
        last = y;
    });
    assert.ok(Math.abs(last - hip) < 0.02, 'upright a second later');
    assert.ok(step < 0.05, `no snap: ${step.toFixed(3)} m in a frame`);
});
