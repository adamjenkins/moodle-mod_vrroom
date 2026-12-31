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
 * What the arms of people who walk and run do, measured: against the leg on their own side, the elbow nearly straight behind and
 * bent in front (walking) or bent all the time (running), the hands beside the body and a little inwards in front, no jumps, not
 * everybody the same, and a raised hand as it was.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatararms.test.mjs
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
const RADIUS = {slim: 0.145, capsule: 0.18, broad: 0.225};
const DEGREES = 180 / Math.PI;
const WALK = 1.35;
const RUNS = 3.2;
const most = (list) => Math.max(...list);
const least = (list) => Math.min(...list);
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/**
 * Somebody who goes straight on, and what their arms do in every frame.
 *
 * @param {string} body
 * @param {Function} pace (seconds) => m/s
 * @param {Object} options {seconds, from (s: what is seen begins), seed, each (avatar, seconds)}
 * @returns {Object} {left, right: [{upper (degrees in front of hanging down), elbow (degrees from straight), wrist, joint: [x, y,
 *     z] seen from the head, high (the wrist over the shoulder, m), leg (m: the ankle before the hip)}]}
 */
const going = (body, pace, {seconds = 6, from = 3, seed = 'w', each = () => null} = {}) => {
    clock = 1000;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', body: body, hands: 'natural'}, {seed: seed, mode: 'npc'});
    a.setGround(0);
    const seen = {left: [], right: []};
    for (let i = 0, z = 0; i < FPS * seconds; i++) {
        clock += 1000 / FPS;
        z -= pace(i / FPS) / FPS;
        a.setRunning(pace(i / FPS) > 2);
        each(a, i / FPS);
        a.setPose({h: [0, 1.6, z, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(clock);
        if (i < FPS * from) {
            continue;
        }
        ['left', 'right'].forEach((side) => {
            const [shoulder, elbow, wrist] = ['shoulder', 'elbow', 'wrist'].map((part) =>
                new THREE.Vector3(...a.armJoints(side)[part]));
            const leg = a.legPoints(side);
            const up = elbow.clone().sub(shoulder);
            seen[side].push({
                upper: Math.atan2(-up.z, -up.y) * DEGREES,
                elbow: up.angleTo(wrist.clone().sub(elbow)) * DEGREES,
                wrist: [wrist.x, wrist.y, wrist.z - z], joint: [elbow.x, elbow.y, elbow.z - z],
                high: wrist.y - shoulder.y,
                leg: leg.hip[2] - leg.ankle[2],
            });
        });
    }
    return seen;
};
const walk = Object.fromEntries(BODIES.map((body) => [body, going(body, () => WALK)]));
const run = Object.fromEntries(BODIES.map((body) => [body, going(body, () => RUNS)]));
const arms = (seen) => BODIES.flatMap((body) => [seen[body].left, seen[body].right]);
const say = (list) => list.map((v) => v.toFixed(2)).join();
/** How two things go together, -1 to 1. */
const together = (a, b) => {
    const [ma, mb] = [mean(a), mean(b)];
    const dot = (p, mp, q, mq) => p.reduce((s, v, i) => s + (v - mp) * (q[i] - mq), 0);
    return dot(a, ma, b, mb) / Math.sqrt(dot(a, ma, a, ma) * dot(b, mb, b, mb));
};
/** The frames with the arm furthest in front, and furthest behind (a tenth of the swing). */
const ends = (arm) => {
    const [low, high] = [least(arm.map((f) => f.upper)), most(arm.map((f) => f.upper))];
    return {front: arm.filter((f) => f.upper > high - (high - low) / 10), back: arm.filter((f) => f.upper < low + (high - low) / 10)};
};

test('Walking, each arm swings against its own leg, further in front than behind', () => {
    const legs = arms(walk).map((arm) => together(arm.map((f) => f.upper), arm.map((f) => f.leg)));
    assert.ok(most(legs) < -0.8, 'arm and leg: ' + say(legs));
    const front = arms(walk).map((arm) => most(arm.map((f) => f.upper)));
    const back = arms(walk).map((arm) => least(arm.map((f) => f.upper)));
    assert.ok(least(front) > 12 && most(front) < 27, 'in front: ' + say(front));
    assert.ok(least(back) > -22 && most(back) < -9, 'behind: ' + say(back));
});

test('Walking, the elbow is nearly straight behind and bends as the arm comes forward', () => {
    const back = arms(walk).map((arm) => mean(ends(arm).back.map((f) => f.elbow)));
    const front = arms(walk).map((arm) => mean(ends(arm).front.map((f) => f.elbow)));
    assert.ok(most(back) < 15, 'behind: ' + say(back));
    assert.ok(least(front) > 17 && most(front) < 34, 'in front: ' + say(front));
});

test('Walking, the forearm follows the upper arm a little later', () => {
    arms(walk).forEach((arm) => {
        const late = [0, 6, 12, 18, 24].map((k) => together(arm.slice(0, -30).map((f) => f.upper),
            arm.slice(k, arm.length - 30 + k).map((f) => f.elbow)));
        const best = late.indexOf(most(late)) * 6 / FPS;
        assert.ok(best >= 0.05 && best <= 0.2, 'seconds later: ' + best + ' of ' + say(late));
    });
});

test('Running, the elbows stay bent and close in front, the upper arms go mostly back', () => {
    const bent = arms(run).flatMap((arm) => [least(arm.map((f) => f.elbow)), most(arm.map((f) => f.elbow))]);
    assert.ok(least(bent) > 74 && most(bent) < 110, 'elbows: ' + say(bent));
    arms(run).forEach((arm) => {
        const {front, back} = ends(arm);
        assert.ok(mean(front.map((f) => f.elbow)) > mean(back.map((f) => f.elbow)) + 5, 'the elbow opens in front');
        const [f, b] = [mean(front.map((v) => v.upper)), mean(back.map((v) => v.upper))];
        assert.ok(f > 3 && f < 20 && b < -38 && b > -56, 'the upper arm in front ' + f.toFixed(0) + ', behind ' + b.toFixed(0));
        const [hf, hb] = [front, back].map((list) => mean(list.map((v) => v.high)));
        assert.ok(hf > -0.24 && hb < hf - 0.1, 'the hand comes up to the chest: ' + say([hf, hb]));
    });
});

test('The hands pass beside the hips and come inwards in front, never across the middle or out to the side', () => {
    [walk, run].forEach((seen, runs) => BODIES.forEach((body) => ['left', 'right'].forEach((side) => {
        const sign = side === 'left' ? -1 : 1;
        const arm = seen[body][side];
        const out = arm.map((f) => sign * f.wrist[0]);
        const {front, back} = ends(arm);
        const name = [body, side, runs ? 'running' : 'walking'].join(' ');
        // Round the body's outline (flatter front to back), a centimetre outside it at the wrist's middle.
        const near = arm.map((f) => Math.hypot(f.wrist[0] / (RADIUS[body] + 0.01), f.wrist[2] / (RADIUS[body] * 0.82 + 0.01)));
        assert.ok(least(near) > 1, name + ': into the body ' + least(near).toFixed(3));
        assert.ok(most(out) < RADIUS[body] + 0.12, name + ': out to the side ' + most(out).toFixed(3));
        assert.ok(least(out) > 0.03, name + ': over the middle ' + least(out).toFixed(3));
        const inwards = mean(back.map((f) => sign * f.wrist[0])) - mean(front.map((f) => sign * f.wrist[0]));
        assert.ok(inwards > 0.03, name + ': inwards in front ' + inwards.toFixed(3));
    })));
});

test('The arms never jump: standing, walking, running and back', () => {
    const pace = (t) => {
        const steps = [[1, 0], [3, WALK], [5, RUNS], [7, WALK], [9, 0]];
        return (steps.find((s) => t < s[0]) || [0, 0])[1];
    };
    BODIES.forEach((body) => {
        const seen = going(body, pace, {seconds: 10, from: 0.5});
        ['left', 'right'].forEach((side) => ['wrist', 'joint'].forEach((part) => {
            const steps = seen[side].slice(1).map((f, i) => f[part].map((v, k) => v - seen[side][i][part][k]));
            // A runner's hand goes at 3 m/s: 2.5 cm in a frame; and its way changes little from one frame to the next, even
            // where the speed itself changes at once, as here.
            const far = steps.map((v) => Math.hypot(...v));
            assert.ok(most(far) < 0.03, body + side + part + ' goes ' + most(far).toFixed(4));
            const jerks = steps.slice(1).map((v, i) => Math.hypot(...v.map((x, k) => x - steps[i][k])));
            assert.ok(most(jerks) < 0.0078, body + side + part + ' jerks ' + most(jerks).toFixed(4));
        }));
    });
});

test('Two people, and the two arms of one, do not swing quite alike', () => {
    const swing = (arm) => most(arm.map((f) => f.upper)) - least(arm.map((f) => f.upper));
    const all = ['ada', 'ben', 'cho'].map((seed) => going('capsule', () => WALK, {seed: seed}));
    const people = all.map((seen) => swing(seen.left));
    assert.ok(most(people) - least(people) > 0.5, 'people: ' + say(people));
    assert.ok(all.some((seen) => Math.abs(swing(seen.left) - swing(seen.right)) > 0.5), 'arms');
});

test('A raised hand stays raised while running, and the other arm goes on swinging', () => {
    const seen = going('capsule', () => RUNS, {each: (a, t) => (t === 1 ? a.raiseHand(true, {side: 'right'}) : null)});
    assert.ok(least(seen.right.map((f) => f.high)) > 0.1, 'raised: ' + least(seen.right.map((f) => f.high)).toFixed(2));
    const still = [0, 1, 2].map((k) => most(seen.right.map((f) => f.wrist[k])) - least(seen.right.map((f) => f.wrist[k])));
    assert.ok(most(still) < 0.12, 'it swings: ' + say(still));
    assert.ok(least(seen.left.map((f) => f.upper)) < -38);
});
