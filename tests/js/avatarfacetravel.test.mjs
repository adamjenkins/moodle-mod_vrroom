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
 * In the follow view the body faces the way it walks (owner, 2026-12-15: "In follow views, when walking, the avatar needs
 * to walk in the direction that he's walking. ... And only when it stops does it turn to face the direction that the
 * camera is pointed in."): at any walking speed, strafing, on a diagonal or backwards; a smooth turn; on a stop, after
 * a short settle, back to the look. Off (first person), a walk keeps the look.
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarfacetravel.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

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
const FRAME = 1000 / 60;
let clock = 1000;
globalThis.performance.now = () => clock;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Walk at speed along a heading (radians, as rotation.y: 0 is -Z) for walkms, looking yaw 0, then stand for standms.
 *
 * @param {number} speed m/s
 * @param {number} heading radians
 * @param {Object} options {follow (the follow view on), walkms, standms}
 * @returns {Object[]} per frame {t (ms from the start), walking, body (yaw), head (yaw), feet: {along, across}}
 */
const walk = (speed, heading, options = {}) => {
    const scene = new THREE.Scene();
    const a = AM.createAvatar(THREE, {...AM.DEFAULT_APPEARANCE}, {seed: 'follow'});
    scene.add(a.group);
    a.setGround(0);
    if (options.follow && typeof a.setFaceTravel === 'function') {
        a.setFaceTravel(true);
    }
    const walkms = options.walkms || 2000;
    const standms = options.standms || 1000;
    const start = clock;
    const frames = [];
    let x = 0;
    let z = 0;
    for (; clock <= start + walkms + standms; clock += FRAME) {
        const walking = clock - start < walkms;
        if (walking && clock > start) {
            x -= Math.sin(heading) * speed * FRAME / 1000;
            z -= Math.cos(heading) * speed * FRAME / 1000;
        }
        a.setPose({h: [x, 1.6, z, 0, 0, 0, 1], l: null, r: null}, '3d');
        a.update(clock);
        a.group.updateMatrixWorld(true);
        const head = new THREE.Vector3(0, 0, -1).applyQuaternion(a.group.getObjectByName('head')
            .getWorldQuaternion(new THREE.Quaternion()));
        const feet = ['leftfoot', 'rightfoot'].map((n) => a.group.getObjectByName(n).getWorldPosition(new THREE.Vector3()));
        const d = feet[0].sub(feet[1]);
        const c = Math.cos(heading);
        const s = Math.sin(heading);
        frames.push({t: clock - start, walking, body: a.group.getObjectByName('body').rotation.y,
            head: Math.atan2(-head.x, -head.z), along: Math.abs(-d.x * s - d.z * c), across: Math.abs(d.x * c - d.z * s)});
    }
    a.dispose();
    return frames;
};

test('follow view, strafing right at a walk: the body faces the way walked, the head leads towards the look; stopped, '
    + 'it turns back to the look within 0.5 s', () => {
    const f = walk(1.4, -90 * DEG, {follow: true});
    const walked = f.filter((r) => r.walking && r.t > 1200);
    walked.forEach((r) => {
        assert.ok(Math.abs(wrap(r.body + 90 * DEG)) < 6 * DEG, `at ${r.t.toFixed(0)} ms the body faces ${(r.body / DEG).toFixed(1)}°, `
            + 'not the way walked (-90°)');
        const lead = wrap(r.head - r.body);
        assert.ok(lead >= -1 * DEG && lead < 45 * DEG, `the head ${(lead / DEG).toFixed(1)}° from the body: it leads `
            + 'towards the look, a little');
    });
    assert.ok(Math.max(...walked.map((r) => r.along)) > 2 * Math.max(...walked.map((r) => r.across)), 'the feet stride '
        + 'along the way walked');
    // Stopped at 2000 ms: a short settle (a quick stop and start does not wobble), then the look's way.
    const settle = f.find((r) => r.t >= 2100);
    assert.ok(Math.abs(wrap(settle.body + 90 * DEG)) < 15 * DEG, `just stopped, it waits: ${(settle.body / DEG).toFixed(1)}°`);
    f.filter((r) => r.t >= 2500).forEach((r) => {
        assert.ok(Math.abs(wrap(r.body)) < 3 * DEG, `${(r.t - 2000).toFixed(0)} ms after the stop the body faces `
            + `${(r.body / DEG).toFixed(1)}°, not the look (0°)`);
    });
});

test('follow view, walking backwards: the body turns round and walks towards the camera', () => {
    const f = walk(1.4, 180 * DEG, {follow: true});
    const walked = f.filter((r) => r.walking && r.t > 1200);
    walked.forEach((r) => {
        assert.ok(Math.abs(wrap(r.body - Math.PI)) < 6 * DEG, `at ${r.t.toFixed(0)} ms the body faces `
            + `${(r.body / DEG).toFixed(1)}°, not the way walked (180°)`);
        assert.ok(Math.abs(wrap(r.head - r.body)) < 45 * DEG, 'the head faces the way walked too, not over its back');
    });
    assert.ok(Math.max(...walked.map((r) => r.along)) > 2 * Math.max(...walked.map((r) => r.across)), 'the feet stride '
        + 'along the way walked');
});

test('follow view: slowly and on a diagonal too; the turn is smooth, about a quarter second for 90°', () => {
    const slow = walk(0.6, 45 * DEG, {follow: true});
    const late = slow.filter((r) => r.walking && r.t > 1200);
    late.forEach((r) => assert.ok(Math.abs(wrap(r.body - 45 * DEG)) < 6 * DEG, `slow diagonal: ${(r.body / DEG).toFixed(1)}°`));
    const f = walk(1.4, -90 * DEG, {follow: true});
    const turned = f.find((r) => Math.abs(wrap(r.body + 90 * DEG)) < 10 * DEG);
    assert.ok(turned && turned.t < 450, `90° turned in ${turned ? turned.t.toFixed(0) : 'never'} ms`);
    for (let i = 1; i < f.length; i++) {
        assert.ok(Math.abs(wrap(f[i].body - f[i - 1].body)) < 9 * DEG, `no snap: ${(wrap(f[i].body - f[i - 1].body) / DEG)
            .toFixed(1)}° in one frame at ${f[i].t.toFixed(0)} ms`);
    }
});

test('first person (the follow view off): a walk keeps the look', () => {
    const f = walk(1.4, -90 * DEG);
    f.filter((r) => r.walking && r.t > 1200).forEach((r) => assert.ok(Math.abs(wrap(r.body)) < 3 * DEG,
        `a strafe in first person turned the body ${(r.body / DEG).toFixed(1)}°`));
});

test('in a live room the others see it: a state\'s ft (seen in the follow view) is carried, nothing else in its place',
    async() => {
        const {encode, decode} = await import('../../runtime/builtin/amd/src/live/codec.js');
        const state = {t: 's', m: '3d', sc: 'main', mic: 'off'};
        assert.equal(decode('state', encode('state', Object.assign({}, state, {ft: true}))).ft, true, 'ft kept');
        ['yes', 1, false, null].forEach((ft) => assert.equal(decode('state', encode('state', Object.assign({}, state,
            {ft: ft}))).ft, undefined, `ft ${ft} left out`));
    });
