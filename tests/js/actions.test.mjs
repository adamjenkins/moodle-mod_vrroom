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
 * Tests of the avatar's actions for house rules' cut scenes (live/avatarmotion-lazy ACTIONS and actionFrame(),
 * live/avatarmodel-lazy act(), stopAct(), acting(), armPoints()): a guard holds an arm and pushes, the person pushed
 * falls on their backside, stays sitting, and stands up again where they fell.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/actions.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ACTIONS, ACT_STOP_MS, actionFrame} from '../../runtime/builtin/amd/src/live/avatarmotion-lazy.js';
import {createAvatar} from '../../runtime/builtin/amd/src/live/avatarmodel-lazy.js';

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
const FLOOR = 0;

/**
 * Run a scene of avatars on a clock of our own.
 *
 * @param {number} count How many avatars.
 * @param {Function} body (avatars, step(poses, ms)) where poses is one head pose per avatar (or a function of the time).
 */
const withAvatars = (count, body) => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const room = new THREE.Group();
    const list = Array.from({length: count}, (_, i) => {
        const a = createAvatar(THREE, null, {seed: 'act' + i, mode: 'npc'});
        room.add(a.group);
        a.setGround(FLOOR);
        return a;
    });
    try {
        body(list, (poses, ms) => {
            for (let t = 0; t < ms; t += DT) {
                at += DT;
                list.forEach((a, i) => {
                    const p = typeof poses[i] === 'function' ? poses[i](at) : poses[i];
                    a.setPose({h: p, l: null, r: null}, '3d');
                });
            }
        });
    } finally {
        globalThis.performance.now = real;
        list.forEach((a) => a.dispose());
    }
};

/** A standing head pose at [x, z] facing -Z (STANDING_HEAD_HEIGHT above the floor). */
const standingAt = (x, z) => [x, FLOOR + 1.6, z, 0, 0, 0, 1];
const bodyOf = (a) => a.group.getObjectByName('body').position.toArray();
const headOf = (a) => a.group.getObjectByName('head').position.toArray();

test('the actions are listed with their lengths, and a frame of each is sane', () => {
    assert.deepEqual(Object.keys(ACTIONS), ['armhold', 'push', 'fall', 'standup']);
    assert.equal(ACTIONS.fall.hold, true);
    assert.equal(ACTIONS.armhold.hold, true);
    assert.equal(ACTIONS.standup.after, 'fall');
    assert.equal(actionFrame('nothing', 100).weight, 0, 'an unknown action is nothing');
    assert.equal(actionFrame('push', ACTIONS.push.duration + 1).weight, 0, 'a push is over at its end');
    const sat = actionFrame('fall', 60000);
    assert.equal(sat.weight, 1, 'a fall is held');
    assert.equal(sat.floor, 1, 'on the floor');
    assert.ok(sat.lean < -0.3, 'leaning back');
    assert.ok(sat.feet && sat.feet.every((f) => f.z < -0.5), 'the feet out in front');
    assert.ok(sat.hands.every((h) => h && h.wrist[2] > 0.1), 'the hands propped behind');
    const up = actionFrame('standup', 0);
    assert.equal(up.weight, 1, 'standing up starts where the fall left off');
    assert.equal(up.floor, 1);
    assert.ok(Math.abs(up.lean - sat.lean) < 1e-9);
    assert.equal(actionFrame('standup', ACTIONS.standup.duration).weight, 0, 'and ends standing');
    // Every frame of every action, at 60 fps, has finite numbers in it.
    Object.keys(ACTIONS).forEach((name) => {
        for (let t = 0; t <= ACTIONS[name].duration + 100; t += DT) {
            const f = actionFrame(name, t);
            const nums = [f.weight, f.floor, f.lean, f.head.yaw, f.head.pitch, f.head.roll, f.kneeup, f.feetweight]
                .concat(...f.hands.filter(Boolean).map((h) => h.wrist));
            assert.ok(nums.every(Number.isFinite), name + ' at ' + t.toFixed(0) + ' ms');
        }
    });
});

test('a fall lands on the backside at the place, stays sitting, and standing up comes back to just where it stood', () => {
    withAvatars(1, ([a], step) => {
        const pose = [standingAt(1, 2)];
        step(pose, 500);
        const stood = bodyOf(a);
        const stoodhead = headOf(a);
        assert.equal(a.act('standup'), 0, 'no standing up without a fall');
        assert.equal(a.act('fall'), ACTIONS.fall.duration);
        assert.equal(a.acting(), 'fall');
        step(pose, ACTIONS.fall.duration + 400);
        const sat = bodyOf(a);
        // The capsule body's centre is about 0.34 m above its seat: on the floor.
        assert.ok(sat[1] > FLOOR + 0.25 && sat[1] < FLOOR + 0.45, 'the body on the floor: ' + sat[1].toFixed(3));
        assert.ok(Math.hypot(sat[0] - 1, sat[2] - 2) < 0.12, 'under the place');
        assert.ok(headOf(a)[1] < FLOOR + 1.05, 'the head low: ' + headOf(a)[1].toFixed(3));
        // The hands on the floor behind, and the arms still on the body.
        ['left', 'right'].forEach((side) => {
            const w = a.armPoints(side).wrist;
            assert.ok(w[1] < FLOOR + 0.2, side + ' wrist near the floor: ' + w[1].toFixed(3));
            assert.ok(w[2] > sat[2], side + ' wrist behind the body');
        });
        step(pose, 5000);
        assert.equal(a.acting(), 'fall', 'held');
        assert.ok(Math.abs(bodyOf(a)[1] - sat[1]) < 0.02, 'still sitting');
        assert.equal(a.moves().length, 0, 'no dance while sitting on the floor');
        assert.equal(a.act('standup'), ACTIONS.standup.duration);
        step(pose, ACTIONS.standup.duration / 2);
        assert.ok(bodyOf(a)[1] > sat[1] + 0.05, 'getting up');
        step(pose, ACTIONS.standup.duration / 2 + 500);
        assert.equal(a.acting(), '', 'over');
        const back = bodyOf(a);
        assert.ok(Math.hypot(back[0] - stood[0], back[1] - stood[1], back[2] - stood[2]) < 0.03, 'standing where it stood');
        assert.ok(Math.abs(headOf(a)[1] - stoodhead[1]) < 0.01);
    });
});

test('the body moves smoothly through a fall and a stand, never jumping between frames', () => {
    withAvatars(1, ([a], step) => {
        const pose = [standingAt(0, 0)];
        step(pose, 300);
        const path = [];
        const track = (ms) => {
            for (let t = 0; t < ms; t += DT) {
                step(pose, DT);
                path.push(bodyOf(a));
            }
        };
        a.act('fall');
        track(ACTIONS.fall.duration + 500);
        a.act('standup');
        track(ACTIONS.standup.duration + 500);
        let most = 0;
        for (let i = 1; i < path.length; i++) {
            const p = path[i];
            const q = path[i - 1];
            most = Math.max(most, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
        }
        assert.ok(most < 0.06, 'at most ' + most.toFixed(3) + ' m in a frame');
    });
});

test('stopAct() gets a sitting avatar up quickly, and a seated or unknown one plays nothing', () => {
    withAvatars(1, ([a], step) => {
        const pose = [standingAt(0, 0)];
        step(pose, 300);
        const stood = bodyOf(a)[1];
        a.act('fall');
        step(pose, 2000);
        a.stopAct();
        step(pose, ACT_STOP_MS + 100);
        assert.equal(a.acting(), '');
        assert.ok(Math.abs(bodyOf(a)[1] - stood) < 0.03, 'up again');
        assert.equal(a.act('cartwheel'), 0);
        a.sit({position: [0, 0.46, 0], yaw: 0});
        assert.equal(a.act('fall'), 0, 'not from a chair');
    });
});

test('a push puts both hands out in front at chest height, then back', () => {
    withAvatars(1, ([a], step) => {
        const pose = [standingAt(0, 0)];
        step(pose, 300);
        const rest = ['left', 'right'].map((side) => a.armPoints(side).wrist);
        assert.equal(a.act('push'), ACTIONS.push.duration);
        step(pose, 480);
        const body = bodyOf(a);
        ['left', 'right'].forEach((side, k) => {
            const w = a.armPoints(side).wrist;
            assert.ok(body[2] - w[2] > 0.35, side + ' hand out in front: ' + (body[2] - w[2]).toFixed(3));
            assert.ok(w[1] > rest[k][1] + 0.3, side + ' hand up at the chest');
        });
        step(pose, ACTIONS.push.duration);
        assert.equal(a.acting(), '');
        ['left', 'right'].forEach((side, k) => {
            const w = a.armPoints(side).wrist;
            assert.ok(Math.hypot(w[0] - rest[k][0], w[1] - rest[k][1], w[2] - rest[k][2]) < 0.03, side + ' hand back');
        });
    });
});

test('an arm hold puts the near hand on the upper arm and the other on the forearm, follows them, and lets go', () => {
    withAvatars(3, ([student, left, right], step) => {
        // The student at the origin facing -Z; a guard at each side, facing the same way, walking with them.
        let z = 0;
        const poses = [() => standingAt(0, z), () => standingAt(-0.55, z), () => standingAt(0.55, z)];
        step(poses, 300);
        assert.equal(left.act('armhold', {}), 0, 'nobody to hold');
        assert.equal(left.act('armhold', {of: left}), 0, 'not its own arm');
        assert.equal(left.act('armhold', {of: student}), ACTIONS.armhold.duration);
        assert.equal(right.act('armhold', {of: student}), ACTIONS.armhold.duration);
        step(poses, 800);
        const near = (guard, side, hand) => {
            const arm = student.armPoints(side);
            const w = guard.armPoints(hand).wrist;
            return Math.min(Math.hypot(w[0] - arm.upper[0], w[1] - arm.upper[1], w[2] - arm.upper[2]),
                Math.hypot(w[0] - arm.fore[0], w[1] - arm.fore[1], w[2] - arm.fore[2]));
        };
        // The guard on the student's left holds the student's left arm, with its right hand (nearer) and its left.
        assert.ok(near(left, 'left', 'right') < 0.15, 'left guard, right hand: ' + near(left, 'left', 'right').toFixed(3));
        assert.ok(near(left, 'left', 'left') < 0.2, 'left guard, left hand: ' + near(left, 'left', 'left').toFixed(3));
        assert.ok(near(right, 'right', 'left') < 0.15, 'right guard, left hand: ' + near(right, 'right', 'left').toFixed(3));
        // Walking them towards the doors, 1 m/s: the hands stay on.
        for (let i = 0; i < 90; i++) {
            z -= 1 / 60;
            step(poses, DT);
        }
        assert.ok(near(left, 'left', 'right') < 0.2, 'still holding while walking');
        assert.equal(left.acting(), 'armhold', 'held');
        // A push ends the hold.
        left.act('push');
        assert.equal(left.acting(), 'push');
        right.stopAct();
        step(poses, ACT_STOP_MS + 600);
        assert.equal(right.acting(), '');
        assert.ok(near(right, 'right', 'left') > 0.15, 'let go');
    });
});
