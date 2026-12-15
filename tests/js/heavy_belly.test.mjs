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
 * A heavy log's ends clear of its carriers' bodies, across both modules (heavy.js places the log and the helper;
 * avatarmodel-lazy's torsoFront() says how far each body, with what it wears, reaches ahead of the head's middle line).
 * The pose audit of 2026-12-15 (VR Avatar, item 4): the 1.7 m log's near end went 13 cm into a broad belly.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const H = await import('../../runtime/builtin/amd/src/heavy.js');
const {torsoFront} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

const WR = await import('../../runtime/builtin/amd/src/live/avatarwardrobe-lazy.js');
// Every body in every costume (as VR Avatar's pose audit measures them; without the schema a look is the default one).
const LOOKS = ['capsule', 'slim', 'broad'].flatMap((body) => [{}, ...Object.keys(WR.GROUPS).map((o) => ({outfit: o}))]
    .map((dress) => ({schema: 'vrroom-avatar/1', body: body, hair: 'short', ...dress})));
// The campground's heavy log, a short one, and a long beam.
const LOGS = [[1.7, 0.18], [0.45, 0.13], [2.4, 0.2], [4.0, 0.3]];

/**
 * How far ahead of the eye the holder's hands go (the viewer's carryPose(); before the fix, HOLD_HANDS.ahead for all).
 *
 * @param {number} front torsoFront()
 * @param {Object} box
 * @returns {number}
 */
const handsAhead = (front, box) => (typeof H.handsAhead === 'function' ? H.handsAhead(front, box)
    : H.HOLD_HANDS.ahead);

test('the holder: the log\'s near end is ahead of the front of their chest and belly, every body and costume', () => {
    for (const [length, thick] of LOGS) {
        const box = {min: [-length / 2, -thick / 2, -thick / 2], max: [length / 2, thick / 2, thick / 2]};
        for (const look of LOOKS) {
            const front = torsoFront(look);
            const eye = new THREE.Vector3(1, 1.6, 2);
            const ahead = new THREE.Vector3(0.6, 0, -0.8);
            const hands = eye.clone().addScaledVector(ahead, handsAhead(front, box));
            hands.y -= H.HOLD_HANDS.below;
            const pose = H.holdPose(THREE, {box: box, needs: 2, hands: hands, ahead: ahead, grip: 0});
            // The log's two end points in the room; the nearer one's distance ahead of the eye.
            const ends = [-length / 2, length / 2].map((x) => new THREE.Vector3(x, 0, 0).applyQuaternion(pose.quaternion)
                .add(pose.position).sub(eye).dot(ahead));
            const near = Math.min(...ends);
            assert.ok(handsAhead(front, box) <= 0.4 + 1e-9, 'the hands within reach (VR Avatar: 0.40 m ahead of the eye)');
            assert.ok(near >= front + 0.04, `${length} m log, ${JSON.stringify(look)}: near end ${near.toFixed(3)} m ahead,`
                + ` the body's front ${front.toFixed(3)} m`);
        }
    }
});

test('the helper: the log\'s far end stops short of the front of their chest and belly, every body and costume', () => {
    for (const [length, thick] of LOGS) {
        const box = {min: [-length / 2, -thick / 2, -thick / 2], max: [length / 2, thick / 2, thick / 2]};
        const grips = H.gripsOf(box, 2).map((g) => g.at);
        const end = [length / 2, 0, 0];
        for (const look of LOOKS) {
            const front = torsoFront(look);
            const spot = H.helperSpot(grips[1], grips[0], front, box);
            // From where the helper stands, facing the holder: how far ahead of them the log's far end is.
            const toward = [grips[0][0] - spot.at[0], grips[0][2] - spot.at[1]];
            const len = Math.hypot(...toward);
            const ahead = ((end[0] - spot.at[0]) * toward[0] + (end[2] - spot.at[1]) * toward[1]) / len;
            assert.ok(ahead >= front + 0.04, `${length} m log, ${JSON.stringify(look)}: far end ${ahead.toFixed(3)} m`
                + ` ahead of the helper, their front ${front.toFixed(3)} m`);
            // Still within reach of their grip (VR Avatar: hands reach 0.40 m ahead of the eye, not farther).
            assert.ok(Math.hypot(grips[1][0] - spot.at[0], grips[1][2] - spot.at[1]) <= 0.4 + 1e-9, `${length} m log,`
                + ` ${JSON.stringify(look)}: the helper's grip out of reach`);
        }
    }
});

test('no body or costume reaches farther ahead than FRONT_MOST (the grips near a long log\'s ends are set for it)', () => {
    const deepest = Math.max(...LOOKS.map((look) => torsoFront(look)));
    assert.ok(deepest <= H.FRONT_MOST, `the deepest front ${deepest.toFixed(3)} m`);
});
