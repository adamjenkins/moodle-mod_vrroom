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
 * With reduced motion the avatar does not blink (2026-12-22: in the designer "the avatar can be left standing with its
 * eyes shut after a change"): a page that keeps still draws a picture only when something changes, and one drawn in the
 * middle of a blink stayed.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarblink.test.mjs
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

let still = false;
globalThis.window = {matchMedia: () => ({matches: still, addEventListener: () => undefined}), addEventListener: () => undefined};
globalThis.matchMedia = globalThis.window.matchMedia;

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;

/**
 * How often the face is drawn again in a minute of looking at a still avatar.
 *
 * @returns {number}
 */
const redraws = () => {
    clock = 1000;
    const a = AM.createAvatar(THREE, {schema: 'vrroom-avatar/1', face: 'drawn', eyes: 'round'}, {seed: 'blink'});
    a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
    const face = a.group.getObjectByName('facescreen');
    face.onBeforeRender(null, null, new THREE.PerspectiveCamera());
    const from = face.material.map.version;
    for (let t = 0; t < 60000; t += 50) {
        clock += 50;
        face.onBeforeRender(null, null, new THREE.PerspectiveCamera());
    }
    const drawn = face.material.map.version - from;
    a.dispose();
    return drawn;
};

test('with reduced motion the eyes never shut, whenever a picture is drawn', () => {
    still = true;
    assert.equal(redraws(), 0, 'the face is not drawn again: no blink');
});

test('without it the avatar blinks', () => {
    still = false;
    assert.ok(redraws() >= 10, 'shut and open again, several times a minute');
});
