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
 * How wide a walker is (controls.js): 0.2 m to each side before the things given as wide (what stands round a ride), a line
 * before everything else, as ever; and whoever stands in a narrow place already walks out of it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/walkwidth.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

const box = (x, z, width, depth) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, 0.9, depth), new THREE.MeshBasicMaterial());
    mesh.position.set(x, 0.45, z);
    mesh.updateMatrixWorld(true);
    return mesh;
};

// Two boards in a row across the way at z 0, with a gap between them.
const boards = (gap) => [box(-gap / 2 - 1.5, 0, 3, 0.1), box(gap / 2 + 1.5, 0, 3, 0.1)];

/**
 * A walker on the flat floor, by the keyboard.
 *
 * @param {Object[]} meshes What is in the way.
 * @param {Object[]} wide Those of them that are met with the whole body.
 * @returns {Object} {walker, hold(code, seconds) → where they are then}
 */
const walkerAmong = (meshes, wide) => {
    const listeners = {};
    const hear = (where) => (type, fn) => {
        (listeners[where + type] = listeners[where + type] || []).push(fn);
    };
    const canvas = {addEventListener: hear('c:'), removeEventListener: noop, setPointerCapture: noop, releasePointerCapture: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}), focus: noop, style: {}};
    window.addEventListener = hear('w:');
    const walker = attach(new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500), canvas,
        {obstacles: () => meshes, wide: () => wide, isRoom: () => true});
    const fire = (type, code) => (listeners[type] || []).forEach((fn) => fn({code: code, key: code, shiftKey: false,
        altKey: false, ctrlKey: false, metaKey: false, repeat: false, preventDefault: noop}));
    return {walker, hold: (code, seconds) => {
        fire('c:keydown', code);
        for (let i = 0; i < seconds * 60; i++) {
            walker.update(1 / 60);
        }
        fire('w:keyup', code);
        return walker.getPosition();
    }};
};

test('nobody slips through a gap of 0.3 m beside a ride, straight on or at an angle', () => {
    const meshes = boards(0.3);
    [[0, 0], [0.08, 0], [-0.1, 0], [0.4, 20], [-0.5, -25], [1, 45], [1.5, 60]].forEach(([x, yaw]) => {
        const w = walkerAmong(meshes, meshes);
        w.walker.teleport([x, 0, 1.2], yaw);
        const end = w.hold('KeyW', 5);
        assert.ok(end[2] > 0, `from ${x} at ${yaw} degrees: through, at ${JSON.stringify(end)}`);
    });
});

test('a gap of 0.5 m is wide enough', () => {
    const meshes = boards(0.5);
    const w = walkerAmong(meshes, meshes);
    w.walker.teleport([0, 0, 1.2], 0);
    assert.ok(w.hold('KeyW', 3)[2] < -1);
});

test('everything else in a room is met with a line, as ever: no way is lost', () => {
    const w = walkerAmong(boards(0.3), []);
    w.walker.teleport([0, 0, 1.2], 0);
    assert.ok(w.hold('KeyW', 3)[2] < -1);
});

test('whoever stands in the gap walks out of it, either way, and at an angle', () => {
    const meshes = [box(-0.65, 0, 1, 2), box(0.65, 0, 1, 2)];
    [[0, -1], [180, 1], [25, -1], [205, 1]].forEach(([yaw, way]) => {
        const w = walkerAmong(meshes, meshes);
        w.walker.teleport([0, 0, 0.1], yaw);
        const end = w.hold('KeyW', 6);
        assert.ok(end[2] * way > 1, `at ${yaw} degrees: stuck at ${JSON.stringify(end)}`);
    });
});

test('one slides along a barrier and past its end', () => {
    const meshes = [box(0, 0, 3, 0.1)];
    const w = walkerAmong(meshes, meshes);
    w.walker.teleport([0, 0, 1], -60);
    const end = w.hold('KeyW', 5);
    assert.ok(end[0] > 2 && end[2] < 0, JSON.stringify(end));
});
