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
 * Carried behind a guide (vrroomruntime_builtin/tourride): how near the visitor ever comes to the guide at a stop where there is
 * no place to stand, or no way to it at that moment.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/tourride.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTourRide} from '../../runtime/builtin/amd/src/tourride.js';

/** No nearer than this to the guide (m). */
const APART = 1;

/**
 * A guide who walks 10 m along x and stops; the visitor is carried from 2 m behind her.
 *
 * @param {Object} given {canStand(point), findPath(from, to, now), reduced}
 * @returns {Object} {nearest (m), feet, settled}
 */
const walked = (given) => {
    let now = 0;
    let passenger = null;
    let feet = [-2, 0, 0];
    const guide = [0, 0, 0];
    const controls = {getPosition: () => feet.slice(), getLook: () => ({yaw: 0, pitch: 0}), setLook: () => undefined,
        mount: (one) => {
            passenger = one;
            return true;
        }, unmount: () => undefined, stepOff: () => undefined};
    const ride = createTourRide({controls: controls, vector: (x, y, z) => ({x: x, y: y, z: z}), sight: () => true,
        canStand: given.canStand, findPath: (from, to) => given.findPath(from, to, now), showing: {of: () => null},
        reduced: () => !!given.reduced, now: () => now, fade: (move) => {
            move();
            return true;
        }});
    ride.board({at: () => guide.slice(), stays: true, off: () => undefined});
    ride.leave();
    let nearest = Infinity;
    const frames = (count, each) => {
        for (let i = 0; i < count; i++) {
            now += 1000 / 30;
            each();
            const {eye} = passenger.drive({forward: 0, right: 0});
            feet = [eye.x, eye.y - 1.6, eye.z];
            nearest = Math.min(nearest, Math.hypot(feet[0] - guide[0], feet[2] - guide[2]));
        }
    };
    frames(150, () => {
        guide[0] = Math.min(10, guide[0] + 2.5 / 30);
    });
    ride.arrive(guide.slice(), null);
    frames(300, () => undefined);
    return {nearest: nearest, feet: feet, guide: guide, settled: ride.settled()};
};

const straight = (from, to) => ({points: [from.slice(), to.slice()]});

test('At a stop with no place to stand round the guide, the visitor stays behind and is not carried into the guide', () => {
    const end = walked({canStand: () => false, findPath: straight});
    assert.ok(end.nearest >= APART, end.nearest + ' m from the guide');
    assert.ok(end.settled, 'and the tour can go on');
});

test('While there is no way to the place at a stop, the visitor waits behind, and goes there once there is one', () => {
    const end = walked({canStand: () => true, findPath: (from, to, now) => (now > 4900 && now < 6500 ? null : straight(from, to))});
    assert.ok(end.nearest >= APART, end.nearest + ' m from the guide');
    assert.ok(end.settled);
    assert.ok(Math.abs(Math.hypot(end.feet[0] - end.guide[0], end.feet[2] - end.guide[2]) - 1.6) < 0.1, 'at a place of the stop');
});

test('With less movement the fade to a stop with no place to stand does not end in the guide', () => {
    const end = walked({canStand: () => false, findPath: straight, reduced: true});
    assert.ok(end.nearest >= APART, end.nearest + ' m from the guide');
});
