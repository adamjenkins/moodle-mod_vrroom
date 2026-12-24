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
 * Tests of a short walk to an exhibit (vrroomruntime_builtin/controls): it stays in view all the way.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/stepaside.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

/**
 * Walk to a place, looking at a thing at the origin from there.
 *
 * @param {number[]} from [x, y, z]
 * @param {number[]} to [x, y, z]
 * @returns {Object} {off: the most the view was turned away from the thing on the way (degrees), end: at the end, at}
 */
const walk = (from, to) => {
    const canvas = {addEventListener: noop, removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}), focus: noop, style: {}};
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const controls = attach(camera, canvas, {obstacles: () => [], walkmesh: () => null, isRoom: () => true});
    controls.teleport(from, 0);
    const off = () => {
        const [x, , z] = controls.getPosition();
        const forward = camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
        return forward.angleTo(new THREE.Vector3(-x, 0, -z).normalize()) * 180 / Math.PI;
    };
    controls.update(1 / 30);
    assert.ok(off() < 1, `it is looked at to begin with: ${off()}`);
    assert.ok(controls.walkToGoal(to, {face: [0, 1, 0], tilt: true}));
    let most = 0;
    for (let i = 0; i < 300; i++) {
        controls.update(1 / 30);
        most = Math.max(most, off());
    }
    const at = controls.getPosition();
    controls.detach();
    return {off: most, end: off(), at};
};

test('a step aside before an exhibit keeps it in view', () => {
    const short = walk([0, 0, 2.6], [-0.45, 0, 2.05]);
    assert.ok(Math.hypot(short.at[0] + 0.45, short.at[2] - 2.05) < 0.1, `there: ${short.at}`);
    assert.ok(short.end < 1, `looked at in the end: ${short.end}`);
    assert.ok(short.off < 15, `and on the way: ${short.off}`);
});

test('a longer walk to an exhibit looks where it goes', () => {
    const long = walk([0, 0, 8], [6, 0, 2]);
    assert.ok(long.end < 1, `looked at in the end: ${long.end}`);
    assert.ok(long.off > 15, `not on the way: ${long.off}`);
});
