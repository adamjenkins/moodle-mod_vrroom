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
 * Things too heavy for one (physics.needs, DESIGN-shared-state §7.1): what a pick-up does alone, in a live room, as the
 * first or a helper, and for a student who can do group tasks alone.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {needsOf, pickUp, helpersNear, helpersOn, heavyHold, HELPER_CATCHUP, standableSpot, HANDS_MOST, FRONT_MOST, stillHelping, helpDistance, HELP_REACH, gripsOf, assignGrips, helperSpot,
    GRIP_INSET, PAST_GRIP_MOST, helperMove, HELPER_SLACK, HELPER_WALK_MOST} from '../../runtime/builtin/amd/src/heavy.js';

test('needsOf reads physics.needs 2 to 4, else 1', () => {
    assert.equal(needsOf({physics: {needs: 2}}), 2);
    assert.equal(needsOf({physics: {needs: 4}}), 4);
    assert.equal(needsOf({physics: {needs: 5}}), 1);
    assert.equal(needsOf({physics: {needs: 2.5}}), 1);
    assert.equal(needsOf({physics: {}}), 1);
    assert.equal(needsOf(undefined), 1);
});

test('a pick-up of a heavy thing: alone no, unless allowed; in a live room the first takes it, a near second helps', () => {
    const heavy = {needs: 2, live: false, groupalone: false, holder: '', distance: 1};
    assert.equal(pickUp({...heavy, needs: 1}), 'take');
    assert.equal(pickUp(heavy), 'alone');
    assert.equal(pickUp({...heavy, groupalone: true}), 'take');
    assert.equal(pickUp({...heavy, live: true}), 'take');
    assert.equal(pickUp({...heavy, live: true, holder: 'me'}), 'take');
    assert.equal(pickUp({...heavy, live: true, holder: 'p2'}), 'help');
    assert.equal(pickUp({...heavy, live: true, holder: 'p2', distance: 6}), 'far');
});

test('the hands on a piece: helping with that piece, in this room, within reach on the floor', () => {
    const helping = new Map([['leo', 'logs#0'], ['aiko', 'logs#0'], ['kai', 'logs#1'], ['mia', '']]);
    const feet = {leo: [1, 0, 0], aiko: [0, 0, HELP_REACH + 0.5], kai: [0, 0, 0], mia: [0, 0, 0]};
    const feetOf = (peer) => feet[peer] || null;
    // Aiko is 4.5 m off; Kai helps with another piece; Mia with none.
    assert.equal(helpersNear(helping, 'logs#0', [0, 1, 0], feetOf), 1);
    // Height does not count (a log on the ground, feet on the floor).
    assert.equal(helpDistance([0, 0, 3], [0, 2, 0]), 3);
    // Not in this room (no feet): not a pair of hands.
    assert.equal(helpersNear(new Map([['leo', 'logs#0']]), 'logs#0', [0, 0, 0], () => null), 0);
});

test('a piece for two moves only while the second pair of hands is on it; a helper walking off puts it down', () => {
    // Taken alone: it waits where it is, one more pair of hands short; no put-down (it never moved).
    let now = heavyHold(undefined, 2, 0);
    assert.deepEqual(now, {move: false, drop: false, moving: false, more: 1});
    now = heavyHold(now, 2, 0);
    assert.equal(now.move, false);
    assert.equal(now.drop, false, 'waiting is not a put-down');
    // The helper takes hold: it moves.
    now = heavyHold(now, 2, 1);
    assert.deepEqual(now, {move: true, drop: false, moving: true, more: 0});
    now = heavyHold(now, 2, 1);
    assert.equal(now.move, true);
    // The helper walks off beyond reach: put down.
    now = heavyHold(now, 2, 0);
    assert.equal(now.move, false);
    assert.equal(now.drop, true);
    // A piece for three with one helper: short one, waits.
    assert.deepEqual(heavyHold(undefined, 3, 1), {move: false, drop: false, moving: false, more: 1});
    // More hands than needed: moves.
    assert.equal(heavyHold(undefined, 2, 3).move, true);
});

test('a helper\'s hands stay on while someone else holds it and they are within reach', () => {
    assert.equal(stillHelping({holder: 'leo', distance: 1}), true);
    assert.equal(stillHelping({holder: 'leo', distance: HELP_REACH + 0.1}), false, 'walked off');
    // The holder jumps on with it (a teleport, as in a headset): the piece is carried away from the helper, who is moved
    // to their end after it; their hands stay on (the walk at 10:01: 4.15 m from it, hands off, the log put down).
    assert.equal(stillHelping({holder: 'leo', distance: HELP_REACH + 0.2, carried: true}), true, 'carried on: kept on');
    assert.equal(stillHelping({holder: '', distance: 1, carried: true}), false, 'put down');
    assert.equal(stillHelping({holder: '', distance: 1}), false, 'the holder put it down');
    assert.equal(stillHelping({holder: 'me', distance: 1}), false, 'it is this visitor\'s own now');
});

test('a log for two has a grip at each end of its long side, in its own frame', () => {
    // A log 2 m long along x, 0.3 thick, its origin at one end's bottom (box not centred).
    const box = {min: [0, 0, -0.15], max: [2, 0.3, 0.15]};
    const grips = gripsOf(box, 2);
    assert.equal(grips.length, 2);
    assert.deepEqual(grips[0].along, [1, 0, 0]);
    // GRIP_INSET of the half length, but no more than PAST_GRIP_MOST of it past the grip (a carrier's body, 2026-12-15).
    const reach = 1 - Math.min((1 - GRIP_INSET) * 1, PAST_GRIP_MOST);
    assert.ok(Math.abs(grips[0].at[0] - (1 - reach)) < 1e-9);
    assert.ok(Math.abs(grips[1].at[0] - (1 + reach)) < 1e-9);
    assert.deepEqual(grips[0].at.slice(1), [0.15, 0], 'at the middle of the log\'s thickness');
    // Three: the ends and the middle; four: the ends and two between.
    assert.deepEqual(gripsOf(box, 3).map((g) => Math.round(g.at[0] * 100) / 100), [0.04, 1, 1.96]);
    assert.equal(gripsOf(box, 4).length, 4);
    // Long along z.
    assert.deepEqual(gripsOf({min: [-0.1, 0, -1], max: [0.1, 0.2, 1]}, 2)[1].along, [0, 0, 1]);
});

test('the holder takes the end nearest them, the helper the other; every page agrees', () => {
    const ends = [[0, 1, 0], [2, 1, 0]];
    // The holder stands by the far (+x) end: that is theirs, the helper gets the -x end.
    let taken = assignGrips(ends, [2.4, 0, 0], ['aiko']);
    assert.equal(taken.holder, 1);
    assert.equal(taken.helpers.get('aiko'), 0);
    taken = assignGrips(ends, [-0.3, 0, 0.2], ['aiko']);
    assert.equal(taken.holder, 0);
    assert.equal(taken.helpers.get('aiko'), 1);
    // Four grips, three helpers: by peer id, the farthest first; the same whatever order they are listed in.
    const four = [[0, 1, 0], [1, 1, 0], [2, 1, 0], [3, 1, 0]];
    const a = assignGrips(four, [-0.5, 0, 0], ['kai', 'aiko', 'mia']);
    const b = assignGrips(four, [-0.5, 0, 0], ['mia', 'kai', 'aiko']);
    assert.deepEqual(Array.from(a.helpers.entries()).sort(), Array.from(b.helpers.entries()).sort());
    assert.equal(a.helpers.get('aiko'), 3);
    // More helpers than grips: the extra one gets none.
    assert.equal(assignGrips(ends, [0, 0, 0], ['aiko', 'kai']).helpers.has('kai'), false);
});

test('a helper stands at their end: within 0.3 m of the far grip, beyond it, facing the holder', () => {
    const holderGrip = [0, 1, 0];
    const far = [1.7, 1, 0.4];
    const spot = helperSpot(far, holderGrip);
    const off = Math.hypot(spot.at[0] - far[0], spot.at[1] - far[2]);
    assert.ok(off <= 0.3, `the helper's body ${off} m from the far end`);
    // Beyond the end, not between the grips.
    assert.ok(Math.hypot(spot.at[0], spot.at[1]) > Math.hypot(far[0], far[2]));
    assert.deepEqual(spot.face, holderGrip);
});

test('a helper in a headset is only ever moved by the comfort jump, never a smooth walk', () => {
    // Every distance: no walk in a headset.
    [0, 0.1, 0.3, 0.6, 1, 2, 3, 10].forEach((off) => {
        assert.notEqual(helperMove(off, true), 'walk', `${off} m in a headset`);
    });
    assert.equal(helperMove(HELPER_SLACK.xr - 0.01, true), 'stay', 'a little off: left where they are');
    assert.equal(helperMove(HELPER_SLACK.xr + 0.01, true), 'jump');
    // On a screen: a short walk there (the others see it), a jump only when far behind, still within 0.3 m when settled.
    assert.equal(helperMove(0.1, false), 'stay');
    assert.ok(HELPER_SLACK.screen <= 0.3);
    assert.equal(helperMove(1, false), 'walk');
    assert.equal(helperMove(3, false), 'jump');
    // A walk that has not got there in time (a way round blocked: the end over the woodpile) becomes a jump on a screen.
    assert.equal(helperMove(1, false, HELPER_WALK_MOST - 100), 'walk');
    assert.equal(helperMove(1, false, HELPER_WALK_MOST + 100), 'jump');
    assert.equal(helperMove(0.1, false, HELPER_WALK_MOST + 100), 'stay', 'there already');
    assert.notEqual(helperMove(1, true, HELPER_WALK_MOST + 100), 'walk');
});

test('a holder\'s jump does not shed a helper whose hands are still on it: they get time to catch up', () => {
    // Belly frame walk (2026-12-15, cm 1321, carry14): Leo jumped 2.5 m carrying a heavy log; Aiko, helping, was then
    // over HELP_REACH from it until her own jump caught up, and Leo's page put it down at once ("a helper too few").
    const t = 1e6;
    let now = heavyHold(undefined, 2, 1, {on: 1, now: t});
    assert.equal(now.move, true, 'carried together');
    // Just after the jump: her hands are on it (hc), her feet over HELP_REACH away.
    now = heavyHold(now, 2, 0, {on: 1, now: t + 50});
    assert.equal(now.drop, false, 'not put down at once');
    assert.equal(now.move, true, 'still in the holder\'s hands');
    now = heavyHold(now, 2, 0, {on: 1, now: t + HELPER_CATCHUP - 100});
    assert.equal(now.drop, false, 'not within the catch-up time');
    // She catches up: carried together again, and a later jump gets the full time again.
    now = heavyHold(now, 2, 1, {on: 1, now: t + HELPER_CATCHUP});
    assert.equal(now.move, true);
    now = heavyHold(now, 2, 0, {on: 1, now: t + 2 * HELPER_CATCHUP});
    assert.equal(now.drop, false, 'a new jump, a new catch-up time');
    // She never catches up: put down once the time is up.
    now = heavyHold(now, 2, 0, {on: 1, now: t + 3 * HELPER_CATCHUP + 50});
    assert.equal(now.drop, true, 'put down when she has not caught up in time');
    // A helper who lets go (hands off) is gone at once.
    let other = heavyHold(undefined, 2, 1, {on: 1, now: t});
    other = heavyHold(other, 2, 0, {on: 0, now: t + 50});
    assert.equal(other.drop, true, 'hands off: put down at once');
});

test('helpers with hands on a piece are counted however far, while they are in the room', () => {
    const helping = new Map([['aiko', 'logs#2'], ['maya', 'logs#3'], ['ken', 'logs#2']]);
    const feet = {aiko: [9, 0, 0], maya: [0, 0, 0]};
    assert.equal(helpersOn(helping, 'logs#2', (id) => feet[id] || null), 1, 'aiko (far, in the room); ken not in it');
});

test('a helper\'s spot over the woodpile gives the nearest free floor within reach of their grip', () => {
    // Belly frame walks of 2026-12-15 (cm 1321): the log lifted off the woodpile lies along it, its far end's spot was over
    // the pile, and the helper's walk ended 0.45-0.69 m from her grip: past her arms' reach (HANDS_MOST).
    const grip = [-9.77, 0.95, 14.62];
    const holderGrip = [-8.05, 0.95, 14.62];
    const spot = helperSpot(grip, holderGrip, FRONT_MOST, {min: [-0.85, -0.09, -0.09], max: [0.85, 0.09, 0.09]});
    // The pile, as the walker's grid sees it (its clearance included): everything north of z 14.3.
    const free = ([x, z]) => z < 14.3;
    assert.equal(free(spot.at), false, 'the spot itself is over the pile');
    const got = standableSpot(spot, grip, holderGrip, free);
    assert.equal(free(got.at), true, 'on free floor');
    const reach = Math.hypot(got.at[0] - grip[0], got.at[1] - grip[2]);
    assert.ok(reach <= HANDS_MOST + 1e-9, `within reach of her grip (${reach.toFixed(2)} m)`);
    assert.ok(got.at[0] <= grip[0] + 1e-9, 'at her end, not along the log towards the holder');
    assert.deepEqual(got.face, spot.face, 'still facing the holder');
    // A free spot stays as it is.
    assert.deepEqual(standableSpot(spot, grip, holderGrip, () => true), spot);
    // Nothing free within reach: the spot as it was (the walk finds the nearest it can, as before).
    assert.deepEqual(standableSpot(spot, grip, holderGrip, ([x, z]) => z < 13.5), spot);
});
