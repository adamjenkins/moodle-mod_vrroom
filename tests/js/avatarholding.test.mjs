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
 * What a person holds in the right hand (an appearance's holding): it is in the hand standing and walking, upright, clear of
 * the body, and away while the hand waves or the person sits; nobody folds their arms or stretches with it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarholding.test.mjs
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
const MOTION = await import('../../runtime/builtin/amd/src/live/avatarmotion-lazy.js');
const {register} = await import('../../runtime/builtin/amd/src/actions.js');
const HOLDING = await import('../../runtime/builtin/amd/src/live/avatarholding-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;

const THINGS = HOLDING.APPEARANCE.holding.values.filter((id) => id !== 'none');

/**
 * Somebody holding something.
 *
 * @param {string} holding
 * @param {string} body
 * @returns {Object} The avatar, with step(ms, speed): it goes on for so long, walking at a speed (m/s)
 */
const person = (holding, body = 'capsule') => {
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', outfit: 'oldsuit', body, holding},
        {seed: 'h', mode: 'npc'});
    a.setGround(0);
    a.setIdle(true);
    let z = 0;
    a.step = (ms, speed = 0, high = 1.6) => {
        for (const until = clock + ms; clock < until; clock += 33) {
            z -= 0.033 * speed;
            a.setPose({h: [0, high, z, 0, 0, 0, 1], l: null, r: null}, '3d');
            a.update(clock);
        }
        a.group.updateMatrixWorld(true);
    };
    a.thing = () => a.group.getObjectByName('holding');
    return a;
};

test('nothing in the hand by default, and an unknown thing is nothing', () => {
    assert.equal(AM.DEFAULT_APPEARANCE.holding, 'none');
    ['none', 'sword', undefined].forEach((holding) => assert.equal(person(holding).thing(), undefined));
});

for (const id of THINGS) {
    test(`${id}: in the hand, upright, outside the body, standing and walking, on every body`, () => {
        ['capsule', 'slim', 'broad'].forEach((body) => [0, 1.2].forEach((speed) => {
            const a = person(id, body);
            a.step(1500, speed);
            const thing = a.thing();
            assert.ok(thing && thing.visible, `${body} at ${speed} m/s: shown`);
            const at = thing.getWorldPosition(new THREE.Vector3());
            const hand = a.group.getObjectByName('righthandholder').getWorldPosition(new THREE.Vector3());
            assert.ok(at.distanceTo(hand) < 0.06, `in the hand: ${at.distanceTo(hand).toFixed(3)} m off`);
            const up = new THREE.Vector3(0, 1, 0).applyQuaternion(thing.getWorldQuaternion(new THREE.Quaternion()));
            assert.ok(up.y > 0.999, 'upright');
            // Its middle is outside the trunk.
            const middle = new THREE.Box3().setFromObject(thing).getCenter(new THREE.Vector3());
            const torso = a.group.getObjectByName('torso').getWorldPosition(new THREE.Vector3());
            const off = Math.hypot(middle.x - torso.x, middle.z - torso.z);
            assert.ok(off > 0.2, `${body}: ${off.toFixed(2)} m from the body's middle`);
            a.dispose();
        }));
    });
}

test('it is away while the hand waves, and back after it; and for somebody seated', () => {
    const a = person('lamp');
    a.step(600);
    a.gesture('wave', {listener: false});
    a.step(700);
    assert.equal(a.thing().visible, false, 'waving');
    a.step(6000);
    assert.equal(a.thing().visible, true, 'after it');
    a.sit({position: [0, 0.45, 0], yaw: 0, ground: 0, way: 'settled'});
    a.step(1500, 0, 1.24);
    assert.equal(a.thing().visible, false, 'seated');
});

test('nobody folds their arms, stretches or scratches their head with something in the hand', () => {
    const names = new Set(Array.from({length: 6000}, (_, k) => MOTION.fidgetAt(0.61, k * 1000, {holding: true, hat: true,
        glasses: true})).filter(Boolean).map((pick) => pick.name));
    assert.deepEqual([...names].sort(), ['shift', 'wrist']);
});

test('a gesture registered with keeps: true leaves it in the hand, and knows that something is held', () => {
    const seen = [];
    const motion = (frame, elapsed, options) => {
        seen.push(options.holding);
        frame.hands[1] = {wrist: [0.15, -0.05, -0.35], up: 0, forward: 1, grip: 0.4, point: 0};
    };
    const out = [register('keepsit', {ms: 3000, keeps: true, motion}), register('putsaway', {ms: 3000, motion})];
    try {
        const a = person('lamp');
        a.step(600);
        a.gesture('keepsit', {});
        a.step(1500);
        assert.equal(a.thing().visible, true, 'kept while the hand works');
        const hand = a.group.getObjectByName('righthandholder').getWorldPosition(new THREE.Vector3());
        assert.ok(a.thing().getWorldPosition(new THREE.Vector3()).distanceTo(hand) < 0.06, 'and it goes with the hand');
        assert.deepEqual([...new Set(seen)], [true], 'the motion is told');
        a.step(3000);
        a.gesture('putsaway', {});
        a.step(1500);
        assert.equal(a.thing().visible, false, 'any other gesture puts it away');
        seen.length = 0;
        const b = person('none');
        b.step(600);
        b.gesture('keepsit', {});
        b.step(1500);
        assert.deepEqual([...new Set(seen)], [false], 'nothing held');
        const c = person('lamp');
        c.sit({position: [0, 0.45, 0], yaw: 0, ground: 0, way: 'settled'});
        c.step(1500, 0, 1.24);
        seen.length = 0;
        c.gesture('keepsit', {});
        c.step(1500, 0, 1.24);
        assert.deepEqual([...new Set(seen)], [false], 'seated it is put away');
        assert.equal(c.thing().visible, false);
    } finally {
        out.forEach((f) => f());
    }
});

test('a gesture lays a cloth flat under the hand (flat: 1 of the frame\'s hand); what cannot lie is put away', () => {
    const out = register('lays', {ms: 3000, keeps: true, motion: (frame) => {
        frame.hands[1] = {wrist: [0.15, -0.12, -0.35], up: -0.2, forward: 0, grip: 0, point: 0, flat: 1};
    }});
    // The shown parts, as a box round their points, from where the hand has the thing.
    const size = (a) => {
        const box = new THREE.Box3();
        a.thing().children.filter((o) => o.visible).forEach((o) => box.expandByObject(o, true));
        const at = a.thing().getWorldPosition(new THREE.Vector3());
        return {up: box.max.y - at.y, down: at.y - box.min.y, wide: box.max.x - box.min.x, deep: box.max.z - box.min.z};
    };
    try {
        const a = person('cloth');
        a.step(600);
        assert.ok(size(a).down > 0.2, 'it hangs');
        a.gesture('lays', {});
        a.step(1500);
        assert.equal(a.thing().visible, true);
        const flat = size(a);
        assert.ok(flat.down < 0.027 && flat.down > 0.015, `on the table under the hand, not in it: ${flat.down}`);
        assert.ok(flat.up < 0, `under the fingers: ${flat.up}`);
        assert.ok(flat.wide > 0.15 && flat.deep > 0.15, 'spread out');
        a.step(3000);
        assert.ok(size(a).down > 0.2, 'and it hangs again');
        const b = person('lamp');
        b.step(600);
        b.gesture('lays', {});
        b.step(1500);
        assert.equal(b.thing().visible, false, 'a lamp is put away');
        b.step(3000);
        assert.equal(b.thing().visible, true, 'and comes back');
    } finally {
        out();
    }
});
