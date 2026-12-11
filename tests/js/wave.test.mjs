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
 * Which way the waving hand and the raised hand face (live/avatarmotion-lazy waveArm and raisedArm).
 *
 * The owner (2026-12-06): when an avatar waves, its thumb points outward, away from the body; a real wave has the palm
 * facing the person waved to, so the thumb points in. The same holds for a hand raised to ask to speak.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/wave.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAvatar, DEFAULT_APPEARANCE} from '../../runtime/builtin/amd/src/live/avatarmodel-lazy.js';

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

/**
 * Where the right hand's palm, thumb and fingers point (world, unit vectors) at a few moments of a pose an avatar plays.
 *
 * The avatar stands at the origin with its head pose unturned, so it faces -z (as a camera looks) and its right is +x.
 * A hand's own frame (live/avatarhands-lazy): the back of the hand +y, the fingers -z, the right thumb's base -x.
 *
 * @param {Function} start (avatar) → void: starts the pose.
 * @param {number[]} moments Milliseconds after the start to read the hand at.
 * @returns {Object[]} [{ms, palm, thumb, fingers, wrist}]
 */
const rightHand = (start, moments) => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const a = createAvatar(THREE, {...DEFAULT_APPEARANCE, hands: 'natural'}, {seed: 'wave'});
    const pose = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};
    const read = [];
    try {
        for (let i = 0; i < 10; i++) {
            at += 33;
            a.setPose(pose, '3d');
        }
        start(a);
        let ms = 0;
        moments.forEach((when) => {
            while (ms < when) {
                at += 16;
                ms += 16;
                a.setPose(pose, '3d');
            }
            a.group.updateMatrixWorld(true);
            const holder = a.group.getObjectByName('righthand').parent;
            const q = holder.getWorldQuaternion(new THREE.Quaternion());
            read.push({
                ms: when,
                palm: new THREE.Vector3(0, -1, 0).applyQuaternion(q),
                thumb: new THREE.Vector3(-1, 0, 0).applyQuaternion(q),
                fingers: new THREE.Vector3(0, 0, -1).applyQuaternion(q),
                wrist: holder.getWorldPosition(new THREE.Vector3()),
            });
        });
    } finally {
        a.dispose();
        globalThis.performance.now = real;
    }
    return read;
};

/**
 * Check that an open right hand up beside the head shows its palm to the front, the thumb in towards the body.
 *
 * @param {Object[]} hands rightHand()'s readings.
 * @param {string} what What is being checked, for the messages.
 */
const palmToTheFront = (hands, what) => {
    hands.forEach((h) => {
        const at = `${what} at ${h.ms} ms`;
        assert.ok(h.wrist.y > 1.55, `${at}: the hand up (${h.wrist.y.toFixed(2)})`);
        assert.ok(h.fingers.y > 0.7, `${at}: the fingers up (${h.fingers.y.toFixed(2)})`);
        assert.ok(h.palm.z < -0.7, `${at}: the palm to the front, -z (palm z ${h.palm.z.toFixed(2)})`);
        assert.ok(h.thumb.x < -0.3, `${at}: the thumb in towards the body, -x (thumb x ${h.thumb.x.toFixed(2)})`);
    });
};

test('the wave (a move): the palm to the person waved to, the thumb in, all through the swings', () => {
    palmToTheFront(rightHand((a) => a.move('wave'), [600, 800, 1000, 1200, 1400]), 'move wave');
});

test('the wave (the room gesture): the same arm, the palm to the front, the thumb in', () => {
    palmToTheFront(rightHand((a) => a.gesture('wave'), [600, 900]), 'gesture wave');
});

test('a raised hand (asking to speak): the palm to the front, the thumb in', () => {
    palmToTheFront(rightHand((a) => a.raiseHand(true), [800, 1500]), 'raised hand');
});
