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
 * Somebody who is smaller than a grown-up (look.size): eyes, head, seat, name tag, what a click meets and the talk are where
 * the small person is (vrroomruntime_builtin/personsize, characters).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/personsize.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {atSize, sizeOf} from '../../runtime/builtin/amd/src/personsize.js';
import {headOf, crownOf} from '../../runtime/builtin/amd/src/characters.js';
import {SEATED_EYE} from '../../runtime/builtin/amd/src/seats.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-6, `${what || ''}: ${a} for ${b}`);

/** An avatar that keeps what it is told, with its head where its pose has it. */
const avatar = (more = {}) => {
    const told = {};
    const group = new THREE.Group();
    const head = new THREE.Object3D();
    group.add(head);
    const own = {group: group, told: told, headWorldPosition: (into) => head.getWorldPosition(into)};
    ['setPose', 'setGround', 'sit', 'lookAt', 'gesture', 'setAttention'].forEach((name) => {
        own[name] = (...args) => {
            told[name] = args;
            if (name === 'setPose') {
                head.position.fromArray(args[0].h);
            }
        };
    });
    return Object.assign(own, more);
};

test('a size within the range counts; none, or a strange one, is a grown-up\'s', () => {
    assert.deepEqual([{size: 0.65}, {size: 1.25}, {}, null, {size: 0.1}, {size: '0.7'}, {size: NaN}].map(sizeOf),
        [0.65, 1.25, 1, 1, 1, 1, 1]);
    const own = avatar();
    assert.equal(atSize(THREE, own, 1), own, 'everybody else is drawn as before');
});

test('eyes and crown: standing, on a seat, and as a figure of the room', () => {
    near(headOf({at: [0, 2, 0], seated: false}), 3.6);
    near(headOf({at: [0, 2, 0], seated: false, size: 0.6}), 2 + 0.96, 'standing');
    near(crownOf({at: [0, 0, 0], seated: false, size: 0.5}), 0.9, 'crown');
    near(headOf({at: [0, 0.45, 0], seated: true, size: 0.6}), 0.45 + 0.6 * SEATED_EYE, 'seated');
    const figure = {eye: 0.8, height: 1, seat: 0.4};
    near(headOf({at: [0, 0, 0], figure: figure, size: 0.5}), 0.4, 'a figure');
    near(crownOf({at: [0, 0, 0], figure: figure, size: 0.5}), 0.5, 'a figure\'s crown');
});

test('they stand, sit and look where the room says, in its own metres', () => {
    const own = avatar({pace: 1.2});
    const child = atSize(THREE, own, 0.6);
    child.setPose({h: [3, 2.96, -4, 0, 0, 0, 1], l: null, r: null}, '3d');
    child.group.updateMatrixWorld(true);
    const at = child.headWorldPosition(new THREE.Vector3());
    [3, 2.96, -4].forEach((v, i) => near(at.getComponent(i), v, 'the head'));
    assert.deepEqual([own.told.setPose[0].l, own.told.setPose[1]], [null, '3d']);
    child.setGround(2);
    near(own.told.setGround[0], 2 / 0.6);
    child.sit({position: [3, 2.4, -4], yaw: 1});
    near(own.told.sit[0].position[1], 4, 'the seat');
    assert.equal(own.told.sit[0].yaw, 1);
    child.lookAt([0, 1.2, 0]);
    near(own.told.lookAt[0][1], 2);
    child.lookAt(null);
    assert.equal(own.told.lookAt[0], null);
    child.gesture('point', {target: [0.6, 0, 0], side: 1});
    near(own.told.gesture[1].target[0], 1);
    assert.equal(own.told.gesture[1].side, 1);
    child.gesture('nod');
    near(child.eyes, 0.96, 'the eyes for a cut scene');
    near(child.pace, 0.72);
    child.group.visible = false;
    assert.equal(child.headWorldPosition(new THREE.Vector3()), null, 'hidden: no head');
});

test('what a click meets is as small as they are', () => {
    const child = atSize(THREE, avatar({shape: () => ({geometry: 'g', at: [2, 0, 4], yaw: 1}), headOver: () => [2, 4]}), 0.5);
    assert.deepEqual(child.shape(), {geometry: 'g', at: [1, 0, 2], yaw: 1, size: 0.5});
    assert.deepEqual(child.headOver(), [1, 2]);
});
