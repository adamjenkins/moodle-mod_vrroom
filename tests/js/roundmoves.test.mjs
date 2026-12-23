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
 * Tests of what people do at the places of their round (vrroomruntime_builtin/roundmoves): the server knows the same ids,
 * the hands stay where arms reach, nothing jumps, each motion starts and ends at rest, and it can be ended at any time.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/roundmoves.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// A stand-in 2D context: every call answers with something that takes any call in turn (a gradient, measured text).
const anything = () => new Proxy(function() {
    return undefined;
}, {get: (t, k) => (k in t ? t[k] : ({width: 10, data: []})[k] ?? anything()), apply: () => anything(),
    set: (t, k, v) => {
        t[k] = v;
        return true;
    }});
globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => anything(), toJSON: () => ({})})};

const {ROUND_ACTS, endAct} = await import('../../runtime/builtin/amd/src/roundmoves.js');
const {entryOf, lengthOf, needsTarget} = await import('../../runtime/builtin/amd/src/actions.js');
const {gestureFrame} = await import('../../runtime/builtin/amd/src/live/avatarmotion-lazy.js');
const {armReach} = await import('../../runtime/builtin/amd/src/live/avatarbody-lazy.js');
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

const IDS = Object.keys(ROUND_ACTS);
const FRAME = 1000 / 60;
const SEEDS = [undefined, 0, 0.13, 0.5, 0.77, 1, 12, 4711];
const SHOULDERS = [[0.15, 0.28, 0], [0.19, 0.24, 0]];

let clock = 1000;
globalThis.performance.now = () => clock;

/**
 * Every frame of a motion at 60 frames a second, the last one included.
 *
 * @param {string} id
 * @param {Object} options The gesture's options.
 * @returns {Object[]} The frames.
 */
const frames = (id, options) => {
    const list = [];
    for (let at = 1; at < ROUND_ACTS[id].ms; at += FRAME) {
        list.push(gestureFrame(id, at, options));
    }
    return list.concat(gestureFrame(id, ROUND_ACTS[id].ms - 1, options));
};

/**
 * Call for every motion, seed and body.
 *
 * @param {Function} check Given (id, options, name for the messages).
 */
const each = (check) => IDS.forEach((id) => SEEDS.forEach((seed) => SHOULDERS.forEach((shoulder) =>
    check(id, {seed: seed, shoulder: shoulder}, `${id}, seed ${seed}, shoulder ${shoulder}`))));

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

test('the server\'s list has the same ids, and an avatar plays each as a gesture', () => {
    const php = readFileSync(new URL('../../classes/local/scene/scene_validator.php', import.meta.url), 'utf8');
    const found = /const (?:array )?ROUND_ACTS\s*=\s*\[([^\]]*)\]/.exec(php);
    assert.ok(found, 'scene_validator::ROUND_ACTS');
    assert.deepEqual(Array.from(found[1].matchAll(/'([a-z0-9]+)'/g), (m) => m[1]).sort(), IDS.slice().sort());
    IDS.forEach((id) => {
        assert.equal(typeof entryOf('gesture', id).motion, 'function', id);
        assert.equal(lengthOf(id), ROUND_ACTS[id].ms, id);
        assert.equal(needsTarget(id), false, id);
        assert.equal(entryOf('gesture', id).listed, false, id);
    });
});

test('the hands stay where the arms reach, with a bent elbow, on their own side and in front', () => {
    each((id, options, name) => frames(id, options).forEach((frame) => frame.hands.forEach((hand, side) => {
        if (!hand) {
            assert.equal(id, 'look', name);
            return;
        }
        const m = side === 1 ? 1 : -1;
        const from = [m * options.shoulder[0], options.shoulder[1], options.shoulder[2]];
        const far = apart(hand.wrist, from);
        assert.ok(far < armReach() * 0.96 && far > 0.15, `${name}: ${far.toFixed(3)} m from the shoulder`);
        assert.ok(hand.wrist[0] * m > 0, `${name}: the hand crossed over (${hand.wrist[0].toFixed(3)})`);
        assert.ok(hand.wrist[2] < 0, `${name}: the hand behind the body`);
        // An elbow that points along the arm points nowhere.
        const arm = hand.wrist.map((v, k) => (v - from[k]) / far);
        const pole = hand.pole.map((v) => v / Math.hypot(...hand.pole));
        assert.ok(Math.abs(arm[0] * pole[0] + arm[1] * pole[1] + arm[2] * pole[2]) < 0.97, `${name}: the elbow has no side`);
    })));
});

test('nothing jumps from one frame to the next, and nothing hurries', () => {
    each((id, options, name) => frames(id, options).reduce((before, frame) => {
        frame.hands.forEach((hand, side) => {
            if (!hand) {
                return;
            }
            const step = apart(hand.wrist, before.hands[side].wrist);
            assert.ok(step < 0.03, `${name}: the wrist moved ${step.toFixed(3)} m in a frame`);
            ['up', 'grip', 'roll', 'twist'].forEach((k) =>
                assert.ok(Math.abs(hand[k] - before.hands[side][k]) < 0.06, `${name}: ${k}`));
        });
        ['yaw', 'pitch', 'roll'].forEach((k) => {
            const step = Math.abs(frame.head[k] - before.head[k]);
            assert.ok(step < 0.03, `${name}: the head's ${k} moved ${step.toFixed(3)} rad in a frame`);
        });
        return frame;
    }));
});

test('each starts and ends at rest: the hands hanging, the head straight', () => {
    each((id, options, name) => {
        const all = frames(id, options);
        [all[0], all[all.length - 1]].forEach((frame) => {
            assert.ok(frame.weight < 0.01, name);
            Object.values(frame.head).forEach((v) => assert.ok(Math.abs(v) < 0.01, `${name}: the head`));
            frame.hands.filter((hand) => hand).forEach((hand) => {
                assert.ok(hand.wrist[1] < options.shoulder[1] - 0.45 && Math.abs(hand.wrist[2]) < 0.05, `${name}: the hands`);
            });
        });
    });
});

test('each goes where it says', () => {
    const middle = (id, options = {}) => gestureFrame(id, ROUND_ACTS[id].ms / 2, options);
    const [, shoulder] = SHOULDERS[0];
    const heights = (id) => middle(id).hands.map((hand) => hand.wrist[1] - shoulder);
    ['reach', 'stretch'].forEach((id) => heights(id).forEach((y) => assert.ok(y > 0.15, `${id}: up`)));
    ['wipe', 'work', 'bend'].forEach((id) => heights(id).forEach((y) => assert.ok(y < -0.25, `${id}: down`)));
    assert.ok(middle('reach').head.pitch > 0.15 && middle('bend').head.pitch < -0.4);
    const yaws = frames('look', {}).map((frame) => frame.head.yaw);
    assert.ok(Math.max(...yaws) > 0.3 && Math.min(...yaws) < -0.3, 'to both sides');
    assert.ok(Math.abs(middle('bend', {looking: true}).head.pitch) < 0.1, 'the look at a thing has the head');
});

test('a seed gives the same motion again, another seed another one', () => {
    IDS.forEach((id) => {
        const at = ROUND_ACTS[id].ms * 0.45;
        assert.deepEqual(gestureFrame(id, at, {seed: 3}), gestureFrame(id, at, {seed: 3}), id);
        assert.notDeepEqual(gestureFrame(id, at, {seed: 3}), gestureFrame(id, at, {seed: 4}), id);
    });
});

/**
 * An avatar of a character standing at the origin.
 *
 * @returns {Object} {avatar, hands(): both hands' places, run(ms): the furthest a hand moved in one frame (m)}
 */
const standing = () => {
    const avatar = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn'}, {seed: 'round', mode: 'npc'});
    avatar.setGround(0);
    // No fidgets of its own while the hands are measured.
    avatar.setIdle(false);
    const hands = () => ['left', 'right'].map((side) => avatar.group.getObjectByName(`${side}handholder`).position.toArray());
    const run = (ms) => {
        let most = 0;
        let before = null;
        for (const end = clock + ms; clock < end;) {
            clock += FRAME;
            avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
            avatar.update(clock);
            const now = hands();
            most = Math.max(most, ...(before ? now.map((p, side) => apart(p, before[side])) : [0]));
            before = now;
        }
        return most;
    };
    run(500);
    return {avatar, hands, run};
};

test('an avatar plays each to its end, and its hands hang again', () => {
    IDS.forEach((id) => {
        const {avatar, hands, run} = standing();
        const before = hands();
        assert.equal(avatar.gesture(id, {seed: 0.3}), ROUND_ACTS[id].ms, id);
        const step = run(ROUND_ACTS[id].ms + 300);
        assert.ok(step < 0.06, `${id}: a hand moved ${step.toFixed(3)} m in a frame`);
        hands().forEach((p, side) => assert.ok(apart(p, before[side]) < 0.05, `${id}: the hand is back`));
        avatar.dispose();
    });
});

test('ended half way, the hands come down without a jump', () => {
    IDS.filter((id) => id !== 'look').forEach((id) => {
        const {avatar, hands, run} = standing();
        const before = hands();
        avatar.gesture(id, {seed: 0.3});
        run(ROUND_ACTS[id].ms / 2);
        const busy = hands();
        assert.ok(Math.max(...busy.map((p, side) => apart(p, before[side]))) > 0.1, `${id}: under way`);
        endAct(avatar);
        run(FRAME);
        hands().forEach((p, side) => assert.ok(apart(p, busy[side]) < 0.05, `${id}: no jump at the end`));
        const step = run(700);
        assert.ok(step < 0.12, `${id}: a hand moved ${step.toFixed(3)} m in a frame`);
        hands().forEach((p, side) => assert.ok(apart(p, before[side]) < 0.05, `${id}: the hand is back`));
        avatar.dispose();
    });
    endAct(null);
    endAct({});
});

test('who bends goes down to a thing on the floor, body and all, and stands up again; who wipes leans over the table', () => {
    const {avatar, hands, run} = standing();
    const before = hands();
    avatar.gesture('bend', {seed: 0.3});
    run(ROUND_ACTS.bend.ms / 2);
    const lowest = Math.min(...hands().map((p) => p[1]));
    assert.ok(lowest < 0.36, `the hand is ${lowest.toFixed(2)} m over the floor`);
    run(ROUND_ACTS.bend.ms / 2 + 300);
    hands().forEach((p, side) => assert.ok(apart(p, before[side]) < 0.05, 'upright again'));
    const wipe = gestureFrame('wipe', ROUND_ACTS.wipe.ms / 2, {});
    assert.ok(wipe.lean > 0.1 && !wipe.drop);
    each((id, options, name) => {
        const all = frames(id, options);
        all.forEach((frame, i) => ['lean', 'drop'].forEach((k) => {
            const step = Math.abs((frame[k] || 0) - (i ? all[i - 1][k] || 0 : 0));
            assert.ok(step < 0.03, `${name}: ${k} moved ${step.toFixed(3)} in a frame`);
        }));
        assert.ok(Math.abs(all[all.length - 1].lean || 0) < 0.01, name);
    });
    avatar.dispose();
});

test('to end an act is the avatar\'s own way of stopping, and harmless for one that has none', () => {
    let stopped = 0;
    endAct({gesture: () => assert.fail('no other gesture'), stopGesture: () => stopped++});
    assert.equal(stopped, 1);
    endAct(null);
    endAct({});
});

test('bug: who has something in the right hand works with that hand, every time, and keeps it there while wiping, working and '
        + 'bending', () => {
    for (const id of ['wipe', 'work', 'bend']) {
        assert.equal(entryOf('gesture', id).keeps, true, id);
        const motion = entryOf('gesture', id).motion;
        const middle = (seed, holding) => {
            const frame = {hands: [null, null], head: {yaw: 0, pitch: 0, roll: 0}};
            motion(frame, ROUND_ACTS[id].ms * 0.5, {seed: seed, holding: holding});
            // The one that leads: at work it closes and opens, wiping it goes to and fro, bending it goes lower.
            const later = {hands: [null, null], head: {yaw: 0, pitch: 0, roll: 0}};
            motion(later, ROUND_ACTS[id].ms * 0.5 + 300, {seed: seed, holding: holding});
            const moved = [0, 1].map((side) => Math.hypot(...[0, 1, 2].map((k) =>
                later.hands[side].wrist[k] - frame.hands[side].wrist[k])));
            return moved[1] > moved[0] ? 1 : 0;
        };
        const seeds = Array.from({length: 24}, (x, i) => i + 1);
        assert.ok(seeds.some((seed) => middle(seed, false) === 0), `${id}: with empty hands the left leads at times`);
        assert.ok(seeds.every((seed) => middle(seed, true) === 1), `${id}: with a cloth the right hand leads`);
    }
    assert.ok(!entryOf('gesture', 'stretch').keeps);
});

test('bug: wiping, the cloth lies under the hand that leads, and hangs again at the end; bending and working it hangs', () => {
    const at = (id, part) => gestureFrame(id, ROUND_ACTS[id].ms * part, {holding: true, seed: 3});
    assert.ok(at('wipe', 0.5).hands[1].flat > 0.99);
    assert.ok(at('wipe', 0.01).hands[1].flat < 0.01);
    assert.ok(at('wipe', 0.995).hands[1].flat < 0.01);
    assert.ok(!at('bend', 0.5).hands[1].flat && !at('work', 0.5).hands[1].flat);
});
