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
 * Facing the way of travel (MAVR, 2026-12-15: "once running or flying faster than a walk, the body turns to the
 * direction of travel and the head turns toward the look (within the neck's range); standing or walking slowly stays as
 * now ... so others see a runner running, not crabbing").
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test --test-timeout=60000 tests/js/avatartravel.test.mjs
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

const DEG = Math.PI / 180;
let clock = 1000;
globalThis.performance.now = () => clock;

/**
 * Move an avatar's head along -Z at speed while it looks look radians to the left, and read the body's turn.
 *
 * @param {number} speed m/s
 * @param {number} look radians (as rotation.y)
 * @param {Object} options {fly}
 * @returns {Object} {body (the body's yaw), head (the head's yaw), feet: the feet's spread along the way of travel and
 *     across it (m)}
 */
const travel = (speed, look, options = {}) => {
    const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE}, {seed: 'travel'});
    if (options.fly) {
        a.setFlying(true);
    }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, look, 0, 'YXZ'));
    const start = clock;
    const y = options.fly ? 2.6 : 1.6;
    let along = 0;
    let across = 0;
    for (; clock <= start + 1500; clock += 33) {
        const z = -speed * (clock - start) / 1000;
        a.setPose({h: [0, y, z, q.x, q.y, q.z, q.w], l: null, r: null}, '3d');
        a.update(clock);
        if (clock > start + 900) {
            a.group.updateMatrixWorld(true);
            const feet = ['leftfoot', 'rightfoot'].map((n) => a.group.getObjectByName(n));
            if (feet[0] && feet[1]) {
                const l = feet[0].getWorldPosition(new THREE.Vector3());
                const r = feet[1].getWorldPosition(new THREE.Vector3());
                along = Math.max(along, Math.abs(l.z - r.z));
                across = Math.max(across, Math.abs(l.x - r.x));
            }
        }
    }
    const body = a.group.getObjectByName('body').rotation.y;
    a.dispose();
    return {body, head: look, along, across};
};

test('travelTurn: none at a walk, towards the way of travel faster, within reach of the look, none backing off', () => {
    assert.equal(AM.travelTurn(0, -1.4, 0.8), 0, 'a walk keeps the look');
    // Along -Z (yaw 0) at 5 m/s, looking 60° left (yaw +60°): the body turns 60° back to the right.
    assert.ok(Math.abs(AM.travelTurn(0, -5, 60 * DEG) + 60 * DEG) < 1e-9);
    // Looking 100° left: as far as the neck lets it (70°).
    assert.ok(Math.abs(AM.travelTurn(0, -5, 100 * DEG) + AM.TRAVEL.most) < 1e-9);
    // Backing off (the way of travel behind the look): the look's way.
    assert.equal(AM.travelTurn(0, 5, 0), 0);
    assert.equal(AM.travelTurn(NaN, undefined, 0), 0);
});

test('running and flying look-aside: the body faces the way of travel, the head keeps the look, the legs stride along '
    + 'the way run', () => {
    const run = travel(5, 60 * DEG);
    assert.ok(Math.abs(run.body) < 8 * DEG, 'the running body faces the way run (yaw 0): ' + (run.body / DEG).toFixed(1));
    assert.ok(run.along > 2 * run.across, 'the feet apart along the way run, not across it: ' + run.along.toFixed(3)
        + ' vs ' + run.across.toFixed(3));
    const fly = travel(5, 60 * DEG, {fly: true});
    assert.ok(Math.abs(fly.body) < 8 * DEG, 'the flying body faces the way flown: ' + (fly.body / DEG).toFixed(1));
    const walk = travel(1.4, 60 * DEG);
    assert.ok(Math.abs(walk.body - 60 * DEG) < 3 * DEG, 'a walk keeps the look: ' + (walk.body / DEG).toFixed(1));
    const back = travel(5, 180 * DEG);
    assert.ok(Math.abs(Math.cos(back.body) + 1) < 0.01, 'backing off keeps the look: ' + (back.body / DEG).toFixed(1));
});
