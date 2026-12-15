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
 * The holder of a log two carry turns round on the spot (a headset's snap turn, a quick key turn on a screen) with a
 * helper on the other end (heavy.js, as the viewer's carryPose(), heavyMayMove(), helpStep() and keepToEnd() use it).
 * Designed: the log pivots round the holder's hands to their new front and the helper is put at its new far end (on a
 * screen at once, being over 2.5 m off; in a headset by the comfort jump); the holder's page gives them HELPER_CATCHUP to
 * get there and never puts it down meanwhile. The belly frame walks of 2026-12-15 (carry15: a turn with a step) lost it.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const H = await import('../../runtime/builtin/amd/src/heavy.js');
const {gripsOf, assignGrips, holdPose, handsAhead, helperSpot, helperMove, helpersNear, heavyHold, stillHelping,
    helpDistance, HOLD_HANDS, FRONT_MOST} = H;

const EYE = 1.6;

/**
 * The holder carries the log facing `ahead` from `eye`, as carryPose() poses it; the world grips and middle after.
 *
 * @param {Object} box the log's box
 * @param {number[]} eye the holder's eye
 * @param {Object} ahead THREE.Vector3, level, unit
 * @param {number|undefined} grip the holder's grip index kept from the carry's start
 * @returns {Object} {grips: [[x, y, z]], middle: [x, y, z], grip}
 */
const carried = (box, eye, ahead, grip) => {
    const hands = new THREE.Vector3(...eye).addScaledVector(ahead, handsAhead(FRONT_MOST, box));
    hands.y -= HOLD_HANDS.below;
    const pose = holdPose(THREE, {box: box, needs: 2, hands: hands, ahead: ahead, grips: [], holderAt: eye, grip: grip});
    const place = (p) => new THREE.Vector3(...p).applyQuaternion(pose.quaternion).add(pose.position).toArray();
    return {grips: gripsOf(box, 2).map((g) => place(g.at)), middle: place([0, 0, 0]), grip: pose.grip};
};

for (const length of [1.7, 2.4, 4.0]) {
    test(`the holder of a ${length} m log turns round on the spot: it pivots, the helper is put at the far end, and it `
        + 'is never put down meanwhile', () => {
        const box = {min: [-length / 2, -0.07, -0.07], max: [length / 2, 0.07, 0.07]};
        const eye = [0, EYE, 0];
        // Carried together facing west, the helper settled at their spot beyond the far grip.
        const before = carried(box, eye, new THREE.Vector3(-1, 0, 0), 0);
        const taken = assignGrips(before.grips, [0, 0, 0], ['aiko']);
        const spot = helperSpot(before.grips[taken.helpers.get('aiko')], before.grips[taken.holder], FRONT_MOST, box);
        let aiko = [spot.at[0], 0, spot.at[1]];
        const t = 1e6;
        let hold = heavyHold(undefined, 2, helpersNear(new Map([['aiko', 'logs#2']]), 'logs#2', before.middle, () => aiko),
            {on: 1, now: t});
        assert.equal(hold.move, true, 'carried together before the turn');
        // The snap turn: facing east, on the same spot.
        const after = carried(box, eye, new THREE.Vector3(1, 0, 0), before.grip);
        assert.ok(after.middle[0] > 0 && after.grips.every((g) => g[0] > 0), 'the log pivots to the holder\'s new front');
        assert.ok(helpDistance(aiko, after.grips[taken.helpers.get('aiko')]) > 2.5, 'her end swung well away from her');
        // The holder's page, the frame after the turn (her feet still where they were).
        const near = helpersNear(new Map([['aiko', 'logs#2']]), 'logs#2', after.middle, () => aiko);
        hold = heavyHold(hold, 2, near, {on: 1, now: t + 20});
        assert.equal(hold.drop, false, `not put down: she is ${helpDistance(aiko, after.middle).toFixed(2)} m off, `
            + 'catching up');
        assert.equal(hold.move, true, 'still in the holder\'s hands');
        // Her page, the first frame it sees the log moved: her hands stay on, and she is put at her new spot.
        assert.equal(stillHelping({holder: 'leo', distance: helpDistance(aiko, after.middle), carried: true}), true);
        const now = assignGrips(after.grips, [0, 0, 0], ['aiko']);
        assert.equal(now.helpers.get('aiko'), taken.helpers.get('aiko'), 'the same end is still hers');
        const next = helperSpot(after.grips[now.helpers.get('aiko')], after.grips[now.holder], FRONT_MOST, box);
        const off = helpDistance(aiko, [next.at[0], 0, next.at[1]]);
        assert.equal(helperMove(off, false, 0), 'jump', 'on a screen: put there');
        assert.equal(helperMove(off, true, 0), 'jump', 'in a headset: the comfort jump');
        aiko = [next.at[0], 0, next.at[1]];
        // The holder's page once her pose has come (a few hundred ms): carried together again.
        hold = heavyHold(hold, 2, helpersNear(new Map([['aiko', 'logs#2']]), 'logs#2', after.middle, () => aiko),
            {on: 1, now: t + 400});
        assert.deepEqual([hold.move, hold.drop], [true, false]);
        // Had she never come (her page gone quiet), it is put down when the catch-up time is up, and said
        // (carryputheavy on the holder's page): never silently.
        let lost = heavyHold({move: true, drop: false, moving: true, more: 0}, 2, 0, {on: 1, now: t});
        lost = heavyHold(lost, 2, 0, {on: 1, now: t + (H.HELPER_CATCHUP || 0) + 50});
        assert.equal(lost.drop, true);
    });
}
