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
 * Nobody in the clothes of a time without phones takes one out, or looks at a wristwatch before there were any (VRRoom,
 * 2026-12-23: Mr Batchelor took out a smartphone at supper in 1879). Who wears a waistcoat has a pocket watch.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarpast.test.mjs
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
const MOTION = await import('../../runtime/builtin/amd/src/live/avatarmotion-lazy.js');
const WARD = await import('../../runtime/builtin/amd/src/live/avatarwardrobe-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;

/**
 * What six people in an outfit do in four minutes, seated.
 *
 * @param {string} outfit
 * @returns {Object} {phone, watch} in how many moments each shows
 */
const seen = (outfit) => {
    const count = {phone: 0, watch: 0};
    for (let k = 0; k < 6; k++) {
        const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn', outfit}, {seed: `ph-${k}`});
        a.setIdle(true);
        a.sit({position: [0, 0.45, 0], yaw: 0});
        const [phone, watch] = ['phone', 'watch'].map((name) => a.group.getObjectByName(name));
        for (clock = 1000; clock < 241000; clock += 150) {
            a.setPose({h: [0, 1.2, 0, 0, 1, 0, 0], l: null, r: null}, '3d');
            a.update(clock);
            count.phone += phone.visible ? 1 : 0;
            count.watch += watch.visible ? 1 : 0;
        }
        a.dispose();
    }
    return count;
};

test('today a phone comes out', () => {
    const now = seen('suit');
    assert.ok(now.phone > 20, `phone in ${now.phone} moments`);
});

test('a wristwatch is looked at, but not in the clothes of a time before there were any', () => {
    const looks = (ctx) => Array.from({length: 4000}, (_, k) => MOTION.fidgetAt(0.37, k * 1000, ctx))
        .filter((pick) => pick && pick.name === 'wrist').length;
    [true, false].forEach((seated) => {
        assert.ok(looks({seated}) > 10, 'today');
        assert.equal(looks({seated, nowatch: true}), 0, 'then');
    });
    ['workapron', 'eveningdress', 'renaissancetunic', 'knight'].forEach((id) => assert.ok(WARD.BEFORE_WATCHES.includes(id), id));
    ['tweed', 'suit', 'longcoat'].forEach((id) => assert.ok(!WARD.BEFORE_WATCHES.includes(id), id));
});

test('never a phone in the clothes of 1490, 1684, 1880 or 1940; a pocket watch from a waistcoat', () => {
    [['renaissancetunic', false], ['oldgown', false], ['workapron', false], ['shirtsleeves', true], ['tweed', false]]
        .forEach(([outfit, pocket]) => {
            const then = seen(outfit);
            assert.equal(then.phone, 0, `${outfit}: a phone in ${then.phone} moments`);
            assert.equal(then.watch > 0, pocket, `${outfit}: a pocket watch in ${then.watch} moments`);
        });
});

test('every costume from history has its time told, but those worn today', () => {
    const today = ['longcoat', 'borrowedcoat'];
    const history = WARD.COSTUMES.filter((id) => WARD.GROUPS[id] === 'history');
    assert.deepEqual(history.filter((id) => !WARD.BEFORE_PHONES.includes(id)), today);
    assert.deepEqual([...WARD.BEFORE_PHONES, ...WARD.POCKET_WATCHES].filter((id) => !WARD.COSTUMES.includes(id)), []);
});
