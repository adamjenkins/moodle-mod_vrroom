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
 * live/avatarmodel-lazy act(), stopAct(), acting(), actTravel(), armPoints()): a guard holds an arm and pushes, the
 * person pushed falls on their backside, stays sitting, and stands up again where they fell; two guards walk someone
 * out by the arms, one shoves, and they stumble forwards into the fall.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/actions.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ACTIONS, ACT_STOP_MS, ACT_BLEND_MS, actionFrame, actionTravel, mixFrames} from '../../runtime/builtin/amd/src/live/avatarmotion-lazy.js';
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
    assert.deepEqual(Object.keys(ACTIONS), ['armhold', 'push', 'fall', 'standup', 'heldwalk', 'shove', 'stumble']);
    assert.equal(ACTIONS.fall.hold, true);
    assert.equal(ACTIONS.armhold.hold, true);
    assert.equal(ACTIONS.heldwalk.hold, true);
    assert.equal(ACTIONS.stumble.hold, true);
    assert.deepEqual(ACTIONS.standup.after, ['fall', 'stumble']);
    assert.ok(ACTIONS.shove.contact > 0 && ACTIONS.shove.contact < ACTIONS.shove.duration);
    assert.equal(ACT_BLEND_MS, 300);
    // A stumble ends sitting just as a fall does, so standing up starts from either.
    const fallen = actionFrame('fall', 60000);
    const stumbled = actionFrame('stumble', 60000);
    assert.equal(stumbled.floor, 1);
    assert.ok(Math.abs(stumbled.lean - fallen.lean) < 1e-9);
    assert.ok(stumbled.hands.every((h, side) => Math.hypot(...h.wrist.map((v, k) => v - fallen.hands[side].wrist[k])) < 1e-6));
    // The stumble's travel: none before, all of it by the end of the lurch, quick at first.
    assert.equal(actionTravel('stumble', 0), 0);
    assert.equal(actionTravel('push', 500), 0);
    assert.equal(actionTravel('stumble', ACTIONS.stumble.lurch + 500), ACTIONS.stumble.travel);
    assert.ok(actionTravel('stumble', ACTIONS.stumble.lurch / 2) > ACTIONS.stumble.travel * 0.7);
    // Mixing two frames: all of one at 0, all of the other at 1.
    const a = actionFrame('heldwalk', 1000);
    const b = actionFrame('stumble', 200);
    assert.ok(Math.abs(mixFrames(a, b, 0).lean - a.lean) < 1e-9);
    assert.ok(Math.abs(mixFrames(a, b, 1).lean - b.lean) < 1e-9);
    const half = mixFrames(a, b, 0.5).hands[1].wrist;
    assert.ok(half.every((v, k) => v >= Math.min(a.hands[1].wrist[k], b.hands[1].wrist[k]) - 1e-9 &&
        v <= Math.max(a.hands[1].wrist[k], b.hands[1].wrist[k]) + 1e-9), 'a hand half way between');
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

/**
 * How far a costume's hanging cloth (a shirt's hem, a skirt, a coat's tails) reaches from the body's middle.
 *
 * @param {Object} a Avatar.
 * @returns {Object} {most (m, any way), side (m, out to the sides)}
 */
const clothReach = (a) => {
    let most = 0;
    let side = 0;
    a.group.traverse((o) => {
        if (o.name === 'costumecloth' && o.visible) {
            const p = o.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                const r = Math.hypot(p.getX(i), p.getZ(i));
                most = Math.max(most, r);
                if (Math.abs(p.getX(i)) > 0.9 * r) {
                    side = Math.max(side, r);
                }
            }
        }
    });
    return {most, side};
};

/**
 * The lowest point of a costume's hanging cloth (room y).
 *
 * @param {Object} a Avatar.
 * @returns {number}
 */
const clothLow = (a) => {
    let low = Infinity;
    const v = new THREE.Vector3();
    a.group.updateMatrixWorld(true);
    a.group.traverse((o) => {
        if (o.name === 'costumecloth' && o.visible) {
            const p = o.geometry.attributes.position;
            for (let i = 0; i < p.count; i++) {
                low = Math.min(low, v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).y);
            }
        }
    });
    return low;
};

test('sitting on the floor after a fall, and standing up, the hem of a top lies as on a chair, never a brim', () => {
    // Overseer, 2026-12-13, from 3-fallen.png: the top's hem flared out flat at the hips, over the trousers. The cloth
    // was not told the body sat (only a seat did that), so it spread over the legs stretched out on the floor.
    const reachOf = (outfit) => {
        const look = {schema: 'vrroom-avatar/1', outfit: outfit};
        const out = {};
        withAvatars(1, ([chair], step) => {
            chair.setAppearance(look, '', {});
            chair.sit({position: [0, 0.46, 0], yaw: 0});
            step([[0, 1.28, 0, 0, 0, 0, 1]], 2000);
            out.chair = clothReach(chair);
        });
        withAvatars(1, ([a], step) => {
            a.setAppearance(look, '', {});
            const pose = [standingAt(0, 0)];
            step(pose, 500);
            a.act('fall');
            step(pose, 2000);
            out.fallen = clothReach(a);
            out.low = clothLow(a);
            a.act('standup');
            step(pose, 700);
            out.rising = clothReach(a);
        });
        return out;
    };
    // Tops: the hem as sitting on a chair (bunched on the lap), in the fall and getting up.
    ['none', 'summer', 'hoodie', 'suit'].forEach((outfit) => {
        const r = reachOf(outfit);
        [['fallen', r.fallen], ['standing up', r.rising]].forEach(([when, got]) => {
            assert.ok(got.most <= r.chair.most + 0.02, outfit + ' ' + when + ': ' + got.most.toFixed(3) + ' m out, on a chair ' +
                r.chair.most.toFixed(3));
            assert.ok(got.side <= r.chair.side + 0.02, outfit + ' ' + when + ', to the sides: ' + got.side.toFixed(3) +
                ' m, on a chair ' + r.chair.side.toFixed(3));
        });
    });
    // Skirts and coats lie over the legs stretched out: no further than the feet, and never through the floor.
    ['dress', 'skirt', 'gown', 'labcoat', 'kilt', 'detective'].forEach((outfit) => {
        const r = reachOf(outfit);
        assert.ok(r.fallen.most < 0.8, outfit + ' fallen: ' + r.fallen.most.toFixed(3) + ' m out');
        assert.ok(r.low > FLOOR - 0.01, outfit + ' fallen: the cloth at ' + r.low.toFixed(3) + ' m');
    });
});

/** The distance between two points. */
const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

/**
 * How far a guard's nearer hand is from where it holds the student's arm (the upper arm), and its other hand from the
 * forearm.
 *
 * @param {Object} guard Avatar.
 * @param {Object} student Avatar.
 * @param {string} arm The student's arm held.
 * @returns {number[]} [the hand on the upper arm, the one on the forearm] (m).
 */
const onArm = (guard, student, arm) => {
    const p = student.armPoints(arm);
    const w = ['left', 'right'].map((side) => guard.armPoints(side).wrist);
    const upper = Math.min(apart(w[0], p.upper), apart(w[1], p.upper));
    const fore = Math.min(apart(w[0], p.fore), apart(w[1], p.fore));
    return [upper, fore];
};

test('walked out by two guards: a hand of each on each upper arm all the way, the arms back, the legs walking', () => {
    [false, true].forEach((backwards) => {
        withAvatars(3, ([student, left, right], step) => {
            // Walking towards -Z; pulled backwards, the student faces +Z (turned half round) and the guards -Z.
            let z = 0;
            const turned = backwards ? [0, 1, 0, 0] : [0, 0, 0, 1];
            const beside = ACTIONS.heldwalk.beside;
            const poses = [() => [0, 1.6, z].concat(turned), () => standingAt(backwards ? beside : -beside, z),
                () => standingAt(backwards ? -beside : beside, z)];
            step(poses, 300);
            // The guard on the student's left holds their left arm (pulled backwards, the student's left is at +X).
            assert.equal(student.act('heldwalk', {by: [left, right], backwards: backwards}), ACTIONS.heldwalk.duration);
            assert.equal(left.acting(), 'armhold', 'the left guard takes hold');
            assert.equal(right.acting(), 'armhold', 'the right guard takes hold');
            step(poses, 600);
            const body = bodyOf(student);
            ['left', 'right'].forEach((side) => {
                const w = student.armPoints(side).wrist;
                // Behind the body: +Z facing -Z, -Z facing +Z.
                const behind = backwards ? body[2] - w[2] : w[2] - body[2];
                assert.ok(behind > (backwards ? 0.15 : 0.05), side + ' hand held back: ' + behind.toFixed(3));
            });
            let worst = 0;
            const depth = [];
            const legs = student.group.getObjectByName('lowerbody');
            for (let i = 0; i < 120; i++) {
                z -= 1.2 / 60;
                step(poses, DT);
                worst = Math.max(worst, ...onArm(left, student, 'left'), ...onArm(right, student, 'right'));
                const box = new THREE.Box3().setFromObject(legs);
                depth.push(box.max.z - box.min.z);
            }
            assert.ok(worst < 0.16, (backwards ? 'backwards' : 'forwards') + ': hands on the arms, at worst ' +
                worst.toFixed(3) + ' m off');
            assert.ok(Math.max(...depth) - Math.min(...depth) > 0.15, 'the legs step: ' +
                (Math.max(...depth) - Math.min(...depth)).toFixed(3));
            assert.equal(student.acting(), 'heldwalk', 'held');
        });
    });
});

test('a shove goes from the arm to the back, shoves forwards and lets go, with no snap from the hold', () => {
    withAvatars(2, ([student, guard], step) => {
        const poses = [standingAt(0, 0), standingAt(-0.5, 0)];
        step(poses, 300);
        guard.act('armhold', {of: student, side: 'left'});
        step(poses, 800);
        const held = onArm(guard, student, 'left');
        assert.ok(held[0] < 0.12 && held[1] < 0.16, 'holding the arm');
        const hands = () => ['left', 'right'].map((side) => guard.armPoints(side).wrist);
        let last = hands();
        let jump = 0;
        const track = (ms) => {
            for (let t = 0; t < ms; t += DT) {
                step(poses, DT);
                const now = hands();
                jump = Math.max(jump, apart(now[0], last[0]), apart(now[1], last[1]));
                last = now;
            }
        };
        assert.equal(guard.act('shove', {target: student, side: 'left'}), ACTIONS.shove.duration);
        track(ACTIONS.shove.contact);
        // At the back: one hand behind the student's left shoulder, the other in the middle of the back.
        const back = student.armPoints('left').back;
        const body = bodyOf(student);
        assert.ok(back[2] > body[2] + 0.05, 'the back point is behind the body');
        const onBack = Math.min(...hands().map((w) => apart(w, back)));
        assert.ok(onBack < 0.12, 'a hand on the back: ' + onBack.toFixed(3));
        const before = hands();
        track(200);
        const shoved = hands();
        [0, 1].forEach((side) => assert.ok(before[side][2] - shoved[side][2] > 0.2, 'shoved forwards: ' +
            (before[side][2] - shoved[side][2]).toFixed(3)));
        track(ACTIONS.shove.duration);
        assert.equal(guard.acting(), '', 'over');
        assert.ok(jump < 0.06, 'the hands never jump: at most ' + jump.toFixed(3) + ' m in a frame');
    });
});

test('stumbling forwards from a held walk: a couple of steps, sitting where they stop, facing on, up again there', () => {
    withAvatars(1, ([a], step) => {
        let z = 0;
        const pose = [() => standingAt(0, z)];
        step(pose, 300);
        a.act('heldwalk');
        for (let i = 0; i < 60; i++) {
            z -= 1 / 60;
            step(pose, DT);
        }
        const path = [];
        const hands = [];
        assert.equal(a.act('stumble'), ACTIONS.stumble.duration);
        const from = z;
        for (let t = 0; t < ACTIONS.stumble.duration + 1500; t += DT) {
            // The scene moves them on as the stumble asks.
            z = from - a.actTravel();
            step(pose, DT);
            path.push(bodyOf(a));
            hands.push(['left', 'right'].map((side) => a.armPoints(side).wrist));
        }
        assert.equal(a.acting(), 'stumble', 'held sitting');
        assert.ok(Math.abs(z - (from - ACTIONS.stumble.travel)) < 1e-9, 'moved on its travel');
        const sat = bodyOf(a);
        assert.ok(sat[1] > FLOOR + 0.25 && sat[1] < FLOOR + 0.45, 'on the floor: ' + sat[1].toFixed(3));
        assert.ok(Math.hypot(sat[0], sat[2] - z) < 0.12, 'where it stopped');
        // Still facing the way it went (-Z): the feet out in front of the body.
        const feet = new THREE.Box3().setFromObject(a.group.getObjectByName('lowerbody'));
        assert.ok(feet.min.z < sat[2] - 0.5, 'legs out in front: ' + (sat[2] - feet.min.z).toFixed(3));
        // The arms out in front during the lurch.
        const lurching = hands[Math.round(ACTIONS.stumble.lurch * 0.5 / DT)];
        const then = path[Math.round(ACTIONS.stumble.lurch * 0.5 / DT)];
        lurching.forEach((w) => assert.ok(then[2] - w[2] > 0.2, 'arms out in front: ' + (then[2] - w[2]).toFixed(3)));
        let most = 0;
        let fling = 0;
        for (let i = 1; i < path.length; i++) {
            const d = apart(path[i], path[i - 1]);
            // The body is carried along by the travel: what is beyond it is a jump.
            most = Math.max(most, d);
            fling = Math.max(fling, apart(hands[i][0], hands[i - 1][0]) - d, apart(hands[i][1], hands[i - 1][1]) - d);
        }
        assert.ok(most < 0.07, 'the body never jumps: ' + most.toFixed(3));
        // The arms are flung out at the shove and thrown back to break the fall: quick (up to 4 m/s), never a snap (a
        // hand from one place to another in a frame or two, like a fidget caught halfway: 0.49 m in a frame).
        assert.ok(fling < 0.075, 'the hands never jump: ' + fling.toFixed(3));
        assert.equal(a.act('standup'), ACTIONS.standup.duration, 'standing up after a stumble');
        step(pose, ACTIONS.standup.duration + 500);
        assert.equal(a.acting(), '');
        assert.ok(Math.hypot(bodyOf(a)[0], bodyOf(a)[2] - z) < 0.05, 'standing where it fell');
    });
});

/**
 * The costume's hanging cloth shown (a shirt's hem, a skirt, a coat's tails).
 *
 * @param {Object} a Avatar.
 * @returns {Object|null} Its mesh, matrices up to date.
 */
const shownCloth = (a) => {
    let found = null;
    a.group.traverse((o) => {
        if (o.name === 'costumecloth' && o.visible && !found) {
            found = o;
        }
    });
    a.group.updateMatrixWorld(true);
    return found;
};


/**
 * How far the cloth's worst vertex stands out from the middle of its two neighbours in its ring (m): a fin or a sliver
 * of cloth sticking out alone.
 *
 * @param {Object} a Avatar.
 * @returns {number}
 */
const clothFin = (a) => {
    const mesh = shownCloth(a);
    const pos = mesh.geometry.attributes.position;
    // Its grid, from itself (avatarwardrobe CLOTH: 28 segments, 7 rings, or 14 for long cloth): the top ring is at v = 1.
    const uv = mesh.geometry.attributes.uv;
    let columns = 0;
    for (let k = 0; k < uv.count; k++) {
        columns += uv.getY(k) === 1 ? 1 : 0;
    }
    const CLOTH_GRID = {columns, rings: pos.count / columns};
    const at = (r, i) => new THREE.Vector3().fromBufferAttribute(pos, r * CLOTH_GRID.columns + i);
    let most = 0;
    for (let r = 1; r < CLOTH_GRID.rings; r++) {
        for (let i = 1; i < CLOTH_GRID.columns - 1; i++) {
            most = Math.max(most, at(r, i).distanceTo(at(r, i - 1).add(at(r, i + 1)).multiplyScalar(0.5)));
        }
    }
    return most;
};

/**
 * How far a world point is inside the torso (m, < 0 outside): against the torso mesh's own vertices near it in height and
 * direction, in the torso's frame (whatever its lean).
 *
 * @param {Object} a Avatar.
 * @returns {Function} (point: THREE.Vector3) => number
 */
const torsoDepth = (a) => {
    let torso = null;
    a.group.getObjectByName('body').traverse((o) => {
        if (o.isMesh && !torso) {
            torso = o;
        }
    });
    torso.updateMatrixWorld(true);
    const inverse = torso.matrixWorld.clone().invert();
    const pos = torso.geometry.attributes.position;
    const verts = Array.from({length: pos.count}, (_, k) => new THREE.Vector3().fromBufferAttribute(pos, k));
    return (point) => {
        const p = point.clone().applyMatrix4(inverse);
        const flat = Math.hypot(p.x, p.z);
        if (flat < 1e-6) {
            return 0;
        }
        const dir = [p.x / flat, p.z / flat];
        let surface = -Infinity;
        verts.forEach((v) => {
            const r = Math.hypot(v.x, v.z);
            if (Math.abs(v.y - p.y) < 0.025 && r > 1e-6 && (v.x * dir[0] + v.z * dir[1]) / r > Math.cos(0.25)) {
                surface = Math.max(surface, v.x * dir[0] + v.z * dir[1]);
            }
        });
        return surface - flat;
    };
};

/**
 * How deep the cloth goes inside the torso (m, at worst over its vertices).
 *
 * @param {Object} a Avatar.
 * @returns {number}
 */
const clothInTorso = (a) => {
    const mesh = shownCloth(a);
    const depth = torsoDepth(a);
    const pos = mesh.geometry.attributes.position;
    let most = -Infinity;
    for (let k = 0; k < pos.count; k++) {
        most = Math.max(most, depth(new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(mesh.matrixWorld)));
    }
    return most;
};

/**
 * How deep a leg comes through the cloth where it shows (m, at worst): the cloth's triangles against slim legs (thigh
 * 0.07 m, shin 0.05 m round the joints' line), leaving out cloth on or in the torso (within 0.03 m of its surface: the
 * waist band, where a thigh drawn up against the belly in a crouch meets the body itself, not the cloth).
 *
 * @param {Object} a Avatar.
 * @returns {number}
 */
const legThroughCloth = (a) => {
    const mesh = shownCloth(a);
    const inTorso = torsoDepth(a);
    const pos = mesh.geometry.attributes.position;
    const index = mesh.geometry.index.array;
    const legs = ['left', 'right'].map((side) => a.legPoints(side));
    const into = (p, from, to, radius) => {
        const s = new THREE.Vector3(...from);
        const d = new THREE.Vector3(...to).sub(s);
        const t = Math.max(0, Math.min(1, p.clone().sub(s).dot(d) / d.lengthSq()));
        return radius - p.distanceTo(s.add(d.multiplyScalar(t)));
    };
    let most = 0;
    for (let k = 0; k < index.length; k += 3) {
        const c = new THREE.Vector3();
        [0, 1, 2].forEach((j) => c.add(new THREE.Vector3().fromBufferAttribute(pos, index[k + j])));
        c.multiplyScalar(1 / 3).applyMatrix4(mesh.matrixWorld);
        if (inTorso(c) > -0.03) {
            continue;
        }
        legs.forEach((leg) => {
            most = Math.max(most, into(c, leg.hip, leg.knee, 0.07), into(c, leg.knee, leg.ankle, 0.05));
        });
    }
    return most;
};

/**
 * Play one avatar in a costume through some steps, measuring every frame.
 *
 * @param {string} outfit Costume.
 * @param {Function} script (avatar, step(ms, speed m/s forwards, measure?)) the steps.
 * @param {Function} measure (avatar) => number.
 * @returns {number} The most measured.
 */
const worstIn = (outfit, script, measure) => {
    let most = -Infinity;
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const room = new THREE.Group();
    const a = createAvatar(THREE, {schema: 'vrroom-avatar/1', outfit: outfit, body: 'capsule', color: 'orange'},
        {seed: 'cloth', mode: 'npc'});
    room.add(a.group);
    a.setGround(FLOOR);
    let z = 0;
    try {
        script(a, (ms, speed = 0, measuring = true) => {
            for (let t = 0; t < ms; t += DT) {
                at += DT;
                z -= speed * DT / 1000;
                a.setPose({h: standingAt(0, z), l: null, r: null}, '3d');
                if (measuring) {
                    most = Math.max(most, measure(a));
                }
            }
        });
    } finally {
        globalThis.performance.now = real;
        a.dispose();
    }
    return most;
};

const TOPS = ['none', 'hoodie', 'suit'];
const LONG = ['labcoat', 'kilt', 'dress'];

test('leaning, walked out or stumbling, the hem leans with the body: never inside it, no ragged edge at the back', () => {
    TOPS.concat(['labcoat']).forEach((outfit) => {
        const back = worstIn(outfit, (a, step) => {
            step(300, 0, false);
            a.act('heldwalk', {backwards: true});
            step(1500, -1.0);
        }, clothInTorso);
        const lurch = worstIn(outfit, (a, step) => {
            step(300, 0, false);
            a.act('stumble');
            step(700);
        }, clothInTorso);
        assert.ok(back < 0.012, outfit + ' pulled backwards: the cloth ' + back.toFixed(3) + ' m inside the body');
        assert.ok(lurch < 0.012, outfit + ' stumbling: the cloth ' + lurch.toFixed(3) + ' m inside the body');
    });
});

test('falling, sitting on the floor and getting up, no fin of cloth stands out alone (between the knees, by them)', () => {
    // A long open coat (the lab coat) keeps lying over the thighs below the waist only (tented over a raised knee its
    // front edges stood up in sheets): its edges are not measured here.
    TOPS.concat(['kilt', 'dress', 'skirt']).forEach((outfit) => {
        const fin = worstIn(outfit, (a, step) => {
            step(300, 0, false);
            a.act('fall');
            step(2500);
            a.act('standup');
            step(ACTIONS.standup.duration + 200);
        }, clothFin);
        // About as in walking and on a chair: a top's hem 0.03 m at most there, a long garment's 0.08 m (its pleats alone
        // put a column up to 0.04 m off its neighbours). Before (a fin by a raised knee): 0.11 to 0.15 m.
        const most = TOPS.indexOf(outfit) >= 0 ? 0.05 : 0.1;
        assert.ok(fin < most, outfit + ': a fin ' + fin.toFixed(3) + ' m out');
    });
});

test('sitting on the floor, the raised knees never come through a skirt or coat (it lies over them)', () => {
    LONG.forEach((outfit) => {
        const through = worstIn(outfit, (a, step) => {
            step(300, 0, false);
            a.act('fall');
            step(ACTIONS.fall.duration + 100, 0, false);
            step(1500);
        }, legThroughCloth);
        // The cloth runs straight from column to column over the round of a knee: 2 cm into a slim leg at most.
        assert.ok(through < 0.02, outfit + ': a leg ' + through.toFixed(3) + ' m through the cloth');
    });
});
