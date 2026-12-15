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
 * Two carry a log: each carrier's hands end on their own end of it, not the other's (heavy.js holdPose(), assignGrips()
 * and the avatars' gripInRoom(), holdPoints()). The walk of 2026-12-15 (carry7) showed both pairs of hands on the far
 * end: the grips were told at the take, then the carry turned the log round.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {gripsOf, assignGrips, holdPose, HOLD_HANDS} = await import('../../runtime/builtin/amd/src/heavy.js');
const {gripInRoom, holdPoints} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mid = (pair) => [0, 1, 2].map((i) => (pair[0][i] + pair[1][i]) / 2);

// The campground log: 0.45 m along its own x, lying along the world's x (no turn), the holder east of it facing west, the
// helper west of it; as in the walk.
const situation = (length) => {
    const room = new THREE.Group();
    const log = new THREE.Mesh(new THREE.BoxGeometry(length, 0.13, 0.13));
    log.position.set(-9, 1.2, 14.4);
    room.add(log);
    room.updateMatrixWorld(true);
    const box = {min: [-length / 2, -0.065, -0.065], max: [length / 2, 0.065, 0.065]};
    const world = () => gripsOf(box, 2).map((g) => new THREE.Vector3(...g.at).applyQuaternion(log.getWorldQuaternion(
        new THREE.Quaternion())).add(log.getWorldPosition(new THREE.Vector3())).toArray());
    return {room, log, box, world};
};

for (const length of [0.45, 1.7]) {
    test(`a ${length} m log carried by two: each one's hands on their own end (told at the take, then carried)`, () => {
        const {room, log, box, world} = situation(length);
        const holderEye = [-9 + length / 2 + 0.6, 1.6, 14.4];
        const helperEye = [-9 - length / 2 - 0.6, 1.6, 14.4];
        // At the take: which grip each is told (the viewer's tellHeld(): assignGrips on the grips where the log lies).
        const taken = assignGrips(world(), [holderEye[0], 0, holderEye[2]], ['aiko']);
        const local = gripsOf(box, 2);
        const told = {leo: local[taken.holder], aiko: local[taken.helpers.get('aiko')]};
        // The holder carries it: facing west, the log out from their hands (the viewer's carryPose()).
        const ahead = new THREE.Vector3(-1, 0, 0);
        const hands = new THREE.Vector3(...holderEye).addScaledVector(ahead, HOLD_HANDS.ahead);
        hands.y -= HOLD_HANDS.below;
        const pose = holdPose(THREE, {box, needs: 2, hands, ahead, grips: world(), holderAt: holderEye});
        log.position.copy(pose.position);
        log.quaternion.copy(pose.quaternion);
        room.updateMatrixWorld(true);
        const ends = world();
        const leoEnd = ends.reduce((a, b) => (dist(a, holderEye) <= dist(b, holderEye) ? a : b));
        const aikoEnd = ends.find((e) => e !== leoEnd);
        // Each avatar's hands, as the others see them (avatars: gripInRoom() then holdPoints()).
        const handsOf = (grip, eye, yaw) => holdPoints([{at: [0, 0, 0], half: 0,
            grip: gripInRoom(THREE, {object: log, grip: grip}, room)}], eye, yaw);
        const leo = mid(handsOf(told.leo, holderEye, Math.PI / 2));
        const aiko = mid(handsOf(told.aiko, helperEye, -Math.PI / 2));
        assert.ok(dist(leo, leoEnd) < dist(leo, aikoEnd), `Leo's hands ${leo} nearer his end ${leoEnd} than ${aikoEnd}`);
        assert.ok(dist(aiko, aikoEnd) < dist(aiko, leoEnd), `Aiko's hands ${aiko} nearer her end ${aikoEnd} than ${leoEnd}`);
        assert.ok(dist(leoEnd, hands.toArray()) < 0.01, 'the holder\'s end at their hands');
    });
}

test('the holder steps past the middle of the log they carry: it does not turn round their hands', () => {
    const {box} = situation(1.7);
    const ahead = new THREE.Vector3(-1, 0, 0);
    const hands = new THREE.Vector3(-8, 1.05, 14.4);
    // Their grip was the east one (index 1) at the take; now, a step on, their eye is nearer the west grip.
    const grips = [[-8.9, 1.05, 14.4], [-7.6, 1.05, 14.4]];
    const pose = holdPose(THREE, {box, needs: 2, hands, ahead, grips, holderAt: [-9.2, 1.6, 14.4], grip: 1});
    assert.equal(pose.grip, 1);
    const east = new THREE.Vector3(...gripsOf(box, 2)[1].at).applyQuaternion(pose.quaternion).add(pose.position);
    assert.ok(east.distanceTo(hands) < 0.01, 'their kept grip is still at their hands');
});
