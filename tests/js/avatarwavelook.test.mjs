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
 * Somebody who waves looks at whoever sees it (the owner, 2026-12-22: "when somebody waves in the room, should they look at
 * the person they're waving to? ... Just look at the camera and wave"): the head and the eyes turn to the camera the
 * avatar is drawn for, within the neck's limits, for as long as the wave lasts, and back. Nothing is sent for it: on
 * each viewer's page it is that viewer's own camera.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarwavelook.test.mjs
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

/**
 * An avatar standing at the origin, facing -Z, seen from a place.
 *
 * @param {number[]} from Where the viewer's camera is.
 * @param {Object} options {npc: a scripted character, mode: how the person takes part, turned: the scene's own turn}
 * @returns {Object} {avatar, frame(ms): the largest step of the head's yaw between two frames (radians), yaw(), pitch()}
 */
const seen = (from, options = {}) => {
    clock = 1000;
    const avatar = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn'},
        {seed: 'wave', mode: options.npc ? 'npc' : undefined});
    const scene = new THREE.Group();
    scene.rotation.y = options.turned || 0;
    scene.add(avatar.group);
    avatar.setGround(0);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(...from);
    camera.updateMatrixWorld(true);
    const face = avatar.group.getObjectByName('facescreen');
    const way = () => new THREE.Vector3(0, 0, -1).applyQuaternion(avatar.group.getObjectByName('head').quaternion);
    const yaw = () => Math.atan2(-way().x, -way().z);
    const frame = (ms) => {
        let most = 0;
        for (const end = clock + ms; clock < end;) {
            const before = yaw();
            clock += 1000 / 60;
            avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, options.mode || '3d');
            avatar.update(clock);
            scene.updateMatrixWorld(true);
            face.onBeforeRender(null, null, camera);
            most = Math.max(most, Math.abs(yaw() - before));
        }
        return most;
    };
    frame(500);
    return {avatar, frame, yaw, pitch: () => Math.asin(way().y)};
};

/** The way from the avatar's head to a place, as a yaw. */
const towards = ([x, , z]) => Math.atan2(-x, -z);

for (const [who, wave, options] of [['a person', (a) => a.move('wave'), {}],
    ['a character', (a) => a.gesture('wave'), {npc: true}]]) {
    test(`${who} who waves looks at each viewer, and then ahead again`, () => {
        for (const from of [[-1.4, 1.6, -2], [1.4, 1.6, -2]]) {
            const {avatar, frame, yaw} = seen(from, options);
            const before = yaw();
            const length = wave(avatar);
            assert.ok(length > 0);
            let step = frame(length / 2);
            assert.ok(Math.abs(yaw() - towards(from)) < 0.25, `half way it looks at the viewer at ${from[0]}: ${yaw().toFixed(2)}`
                + ` rad, the viewer is at ${towards(from).toFixed(2)}`);
            step = Math.max(step, frame(length / 2 + 600));
            assert.ok(Math.abs(yaw() - before) < 0.2, `ahead again: ${yaw().toFixed(2)} rad, ${before.toFixed(2)} before`);
            assert.ok(step < 0.12, `without a jump: ${step.toFixed(3)} rad in one frame at most`);
            avatar.dispose();
        }
    });
}

test('it looks up at a tall viewer, and at the right one when the scene itself is turned', () => {
    const tall = seen([0, 2.6, -1.5]);
    tall.frame(tall.avatar.move('wave') / 2);
    assert.ok(tall.pitch() > 0.2, `up: ${tall.pitch().toFixed(2)} rad`);
    tall.avatar.dispose();
    // The scene turned a quarter: the avatar faces -X, and a viewer straight ahead of it needs no turn.
    const round = seen([-2, 1.6, 0], {turned: Math.PI / 2});
    round.frame(round.avatar.move('wave') / 2);
    assert.ok(Math.abs(round.yaw()) < 0.25, `ahead: ${round.yaw().toFixed(2)} rad`);
    round.avatar.dispose();
});

test('not at somebody behind it, not past the neck\'s limits, and never with a head of the person\'s own in a headset', () => {
    const behind = seen([0.3, 1.6, 2]);
    behind.frame(behind.avatar.move('wave') / 2);
    assert.ok(Math.abs(behind.yaw()) < 0.3, `behind: ${behind.yaw().toFixed(2)} rad`);
    behind.avatar.dispose();
    const aside = seen([-2, 1.6, 0]);
    aside.frame(aside.avatar.move('wave') / 2);
    assert.ok(aside.yaw() > 0.5 && aside.yaw() < 1.5, `beside: ${aside.yaw().toFixed(2)} rad, as far as a neck goes`);
    aside.avatar.dispose();
    // In a headset the head turns as it does for any viewer.
    const [left, right] = [-1.4, 1.4].map((x) => {
        const headset = seen([x, 1.6, -2], {mode: 'vr'});
        headset.avatar.move('wave');
        headset.frame(800);
        const yaw = headset.yaw();
        headset.avatar.dispose();
        return yaw;
    });
    assert.ok(Math.abs(left - right) < 0.02, `in a headset: ${left.toFixed(2)} and ${right.toFixed(2)} rad`);
});
