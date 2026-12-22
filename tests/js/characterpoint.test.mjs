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
 * Tests of where a scripted character points (vrroomruntime_builtin/characters pointOptions, and the arm of
 * live/avatarmotion gestureFrame): a line whose point names a door, a thing or a place of the room is pointed at, the
 * body turned to it, wherever the visitor stands. Market Street's hotel doorman, asked for the Corner Café, pointed
 * the wrong way: his line had a point and nothing to point at, so the arm went forward and a little right of the
 * visitor he faced (the owner, 2026-12-22: "if it's going to point, it needs to point in the right direction").
 *
 * The characters passed the avatar no target before (characters.js show(): gesture(name, {})), which is what this
 * test takes when the module has no pointOptions.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterpoint.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as characters from '../../runtime/builtin/amd/src/characters.js';
import {gestureFrame} from '../../runtime/builtin/amd/src/live/avatarmotion-lazy.js';

// Market Street (cm 1651 on the 5.3 test site, 2026-12-22): the doorman and the four doors (zones of the street).
const STREET = {
    zones: [
        {id: 'door-cafe', name: 'Door: The Corner Café', center: [-34.4, 1.175, -3], size: [2, 2.35, 1]},
        {id: 'door-hotel', name: 'Door: The Park View Hotel', center: [-14, 1.4, -3.8], size: [3, 2.8, 1]},
        {id: 'door-fire', name: 'Door: Westfield Fire Station', center: [4.7, 1.175, -7.85], size: [2, 2.35, 1]},
        {id: 'door-post', name: 'Door: The Post Office', center: [26, 1.475, -4.1], size: [2, 2.95, 1]},
    ],
    interactables: [{id: 'p-out', kind: 'portal', name: 'Out', position: [-60, 1, 10]}],
};
const DOORMAN = {at: [-10.8, 0, 1.5], dialogue: {start: 'a', lines: {
    a: {text: 'Are you looking for somewhere?', gesture: 'wave', replies: [{text: 'The Corner Café', next: 'cafe'},
        {text: 'The Post Office', next: 'post'}]},
    cafe: {text: 'The Corner Café is just along there.', gesture: 'point', point: 'door-cafe',
        replies: [{text: 'Thanks', end: 'Cafe'}]},
    post: {text: 'Go that way, past the fire station.', gesture: 'point', point: 'door-post',
        replies: [{text: 'Thanks', end: 'Post'}]},
}}};

/**
 * The bearing (degrees, as an item's rotation y: 0 is +z, 90 is +x) from a point to another across the floor.
 *
 * @param {number[]} from
 * @param {number[]} to
 * @returns {number}
 */
const bearing = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]) * 180 / Math.PI;

/** @returns {number} The difference of two bearings, -180..180. */
const off = (a, b) => ((((a - b) % 360) + 540) % 360) - 180;

/** @var {number[]} The right shoulder in the body's frame (the left one is its mirror). */
const SHOULDER = [0.15, 0.25, 0];

/**
 * How the character points as it says a turn, for a visitor standing somewhere: the turn's point options (none before;
 * the facing it talks from is the visitor's bearing), the body turned to their facing (else still to the visitor), the
 * arm of the gesture at its full weight. Returns where the arm aims as a bearing in the room, and how far to the side of
 * the body's middle the visitor sees the shoulder and the hand (m, to the target's side): the body itself takes 0.18 m.
 *
 * @param {Object} turn The turn the dialogue gives.
 * @param {number[]} visitor The visitor's feet.
 * @returns {Object} {bearing (degrees), facing (degrees), shoulder, hand (m), towards (m the arm
 *     comes towards the visitor; less than 0: away from them), side (0 left, 1 right)}
 */
const pointing = (turn, visitor) => {
    const facingvisitor = bearing(DOORMAN.at, visitor);
    const options = typeof characters.pointOptions === 'function' ?
        characters.pointOptions(turn, DOORMAN.at, STREET, facingvisitor) : {};
    const facing = options.facing === undefined ? facingvisitor : options.facing;
    const yaw = (facing * Math.PI / 180) + Math.PI;
    // A room point in the body's frame (avatarmodel toBody(), from the body's centre at the feet here).
    const body = (point) => {
        const dx = point[0] - DOORMAN.at[0];
        const dz = point[2] - DOORMAN.at[2];
        return [dx * Math.cos(yaw) - dz * Math.sin(yaw), point[1] - 1.2, dx * Math.sin(yaw) + dz * Math.cos(yaw)];
    };
    const gesture = {shoulder: SHOULDER};
    if (options.target) {
        gesture.target = body(options.target);
    }
    if (options.side !== undefined) {
        gesture.side = options.side;
    }
    const frame = gestureFrame('point', 900, gesture);
    const side = frame.hands[0] ? 0 : 1;
    const wrist = frame.hands[side].wrist;
    const shoulder = side === 0 ? [-SHOULDER[0], SHOULDER[1], SHOULDER[2]] : SHOULDER;
    const bx = wrist[0] - shoulder[0];
    const bz = wrist[2] - shoulder[2];
    // Body frame to room (the inverse of toBody's turn).
    const rx = bx * Math.cos(yaw) + bz * Math.sin(yaw);
    const rz = -bx * Math.sin(yaw) + bz * Math.cos(yaw);
    // To the visitor's right or left as they look at him, towards the target's side.
    const v = body(visitor);
    const l = Math.hypot(v[0], v[2]);
    const across = (p) => (p[0] * -v[2] + p[2] * v[0]) / l * (side === 0 ? -1 : 1);
    return {bearing: Math.atan2(rx, rz) * 180 / Math.PI, facing: facing, shoulder: across(shoulder), hand: across(wrist),
        towards: ((wrist[0] - shoulder[0]) * v[0] + (wrist[2] - shoulder[2]) * v[2]) / l, side: side};
};

/**
 * Where the character's pointing arm aims, as a bearing in the room (pointing()).
 *
 * @param {Object} turn The turn the dialogue gives.
 * @param {number[]} visitor The visitor's feet.
 * @returns {number}
 */
const aim = (turn, visitor) => pointing(turn, visitor).bearing;

test('asked for the Corner Café, the hotel doorman points at the café door, wherever the visitor stands', () => {
    const say = characters.scriptedSource(DOORMAN.dialogue);
    say.start();
    const turn = say.choose(0);
    assert.equal(turn.gesture, 'point');
    const cafe = bearing(DOORMAN.at, STREET.zones[0].center);
    // In front of him on the pavement, to his left, behind him by the kerb.
    for (const visitor of [[-10.2, 0, -0.1], [-13, 0, 1.6], [-10.8, 0, 4]]) {
        const pointed = aim(turn, visitor);
        assert.ok(Math.abs(off(pointed, cafe)) < 15,
            `visitor at ${visitor}: pointed at ${pointed.toFixed(0)}°, the café door is at ${cafe.toFixed(0)}°`);
    }
});

test('asked for the Post Office, he points the other way, at the post office door', () => {
    const say = characters.scriptedSource(DOORMAN.dialogue);
    say.start();
    const turn = say.choose(1);
    const post = bearing(DOORMAN.at, STREET.zones[3].center);
    const pointed = aim(turn, [-10.2, 0, -0.1]);
    assert.ok(Math.abs(off(pointed, post)) < 15,
        `pointed at ${pointed.toFixed(0)}°, the post office door is at ${post.toFixed(0)}°`);
});

test('the visitor sees the whole pointing arm out at his side, aimed at the door', () => {
    // VR Assign's browser check of the first fix (2026-12-22): from a visitor at 50°, the doorman turned right round to
    // the café door (-101°) and his pointing arm was hidden behind his body; turned half way, only the hand showed.
    const at50 = [DOORMAN.at[0] + 2 * Math.sin(50 * Math.PI / 180), 0, DOORMAN.at[2] + 2 * Math.cos(50 * Math.PI / 180)];
    const asks = [
        ['cafe', 0, at50], ['cafe', 0, [-10.2, 0, -0.1]], ['cafe', 0, [-13, 0, 1.6]], ['cafe', 0, [-10.8, 0, 4]],
        ['post', 1, [-10.2, 0, -0.1]], ['post', 1, [-10.8, 0, 4]],
    ];
    for (const [door, reply, visitor] of asks) {
        const say = characters.scriptedSource(DOORMAN.dialogue);
        say.start();
        const turn = say.choose(reply);
        const p = pointing(turn, visitor);
        const where = `asked for ${door} by a visitor at ${bearing(DOORMAN.at, visitor).toFixed(0)}°, he faces `
            + `${p.facing.toFixed(0)}°`;
        // An arm that comes towards the visitor is in front of him; one that goes away shows only beside his body.
        assert.ok(p.towards > 0 || (p.shoulder > 0.12 && p.hand > 0.28), `${where}: the visitor sees the shoulder ${p.shoulder.toFixed(2)} m `
            + `and the hand ${p.hand.toFixed(2)} m to the side: the arm is behind his body`);
        const target = bearing(DOORMAN.at, STREET.zones[door === 'cafe' ? 0 : 3].center);
        assert.ok(Math.abs(off(p.bearing, target)) < 15,
            `${where}: pointed at ${p.bearing.toFixed(0)}°, the door is at ${target.toFixed(0)}°`);
    }
});

test('the arm rises to a place upstairs and dips to one downstairs', () => {
    const wrist = (y) => gestureFrame('point', 900, {shoulder: SHOULDER, target: [1, y, -5], side: 1}).hands[1].wrist[1];
    assert.ok(wrist(3) > wrist(0) + 0.15, `${wrist(3)} m against ${wrist(0)} m`);
    assert.ok(wrist(-3) < wrist(0) - 0.15, `${wrist(-3)} m against ${wrist(0)} m`);
});
