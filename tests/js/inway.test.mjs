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
 * In a headset a talk's panel comes nearer before a thing of the room (a door, a counter), as before the room's own walls: the
 * trigger's ray stops at the thing, and nobody could answer behind it (viewer.js openBetween, inway.js, xrtalk.js placeTalk).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/inway.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {placeTalk} from '../../runtime/builtin/amd/src/xrtalk.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const inway = await import('../../runtime/builtin/amd/src/inway.js').catch(() => ({}));

const EYE = [0, 1.6, 0];
const SIZE = {width: 0.6, height: 0.7};

/** A box of the room, `kind` 'item' or 'prop'. */
const box = (id, size, at, kind = 'item') => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshBasicMaterial());
    mesh.position.set(...at);
    mesh.userData[kind === 'item' ? 'vrroomItem' : 'vrroomProp'] = id;
    mesh.updateMatrixWorld(true);
    return mesh;
};

/** The viewer's own openBetween, with stand-ins round it. */
const openBetween = ({things = [], walls = [], scenery = []}) => {
    const source = fs.readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    const start = source.indexOf('const openBetween = ');
    assert.ok(start >= 0, 'viewer.js has openBetween');
    const code = source.slice(start, source.indexOf('const ensureXrPanels', start));
    const group = new THREE.Group();
    walls.forEach((wall) => group.add(wall));
    group.updateMatrixWorld(true);
    const findPickable = (object) => (object.userData.vrroomItem ? {kind: 'interactable', id: object.userData.vrroomItem}
        : {kind: 'prop', id: object.userData.vrroomProp});
    const current = {handle: {environment: {group: group}, pickTargets: () => [group, ...things], findPickable: findPickable}};
    return new Function('THREE', 'current', 'camera', 'sceneryNow', 'thingBetween', `${code}\nreturn openBetween;`)(
        THREE, current, new THREE.PerspectiveCamera(), () => scenery, inway.thingBetween);
};
const far = (put) => Math.hypot(put.at[0] - EYE[0], put.at[2] - EYE[2]);
const talkOver = (z) => ({eye: EYE, yaw: 0, floor: 0, unasked: false, head: [0, 1.5, z]});

test('a shut door that is a thing of the room: the panel stands before it, not behind it', () => {
    ['item', 'prop'].forEach((kind) => {
        const clear = openBetween({things: [box('door', [3, 2.4, 0.1], [0, 1.2, -1.6], kind)]});
        const put = placeTalk(talkOver(-2.2), SIZE, clear);
        assert.ok(far(put) < 1.55, `${kind}: the panel is ${far(put).toFixed(2)} m off, the door 1.55 m`);
    });
});

test('a counter that is a thing of the room: the replies at the foot of the panel are before it', () => {
    const clear = openBetween({things: [box('counter', [3, 1.2, 0.6], [0, 0.6, -1.4])]});
    const put = placeTalk(talkOver(-2.2), SIZE, clear);
    const foot = new THREE.Vector3(put.at[0], put.at[1] - 0.4 * SIZE.height * put.scale, put.at[2]);
    const hand = new THREE.Vector3(0, 1.15, 0);
    const way = foot.clone().sub(hand);
    const met = new THREE.Raycaster(hand, way.clone().normalize(), 0, way.length())
        .intersectObject(box('counter', [3, 1.2, 0.6], [0, 0.6, -1.4]));
    assert.equal(met.length, 0, `the panel is ${far(put).toFixed(2)} m off and its replies are behind the counter`);
});

test('nothing in the way: the panel stands where it did; scenery, a thing in the hand and a sprite do not count', () => {
    const plain = placeTalk(talkOver(-2.2), SIZE, () => true);
    const things = [box('beam', [3, 3, 0.1], [0, 1.5, -1.5]), box('cup', [0.2, 0.2, 0.2], [0.1, 1.3, -0.3]),
        new THREE.Sprite(new THREE.SpriteMaterial())];
    things[2].position.set(0.6, 1.4, -1.4);
    things[2].updateMatrixWorld(true);
    assert.deepEqual(placeTalk(talkOver(-2.2), SIZE, openBetween({things: things, scenery: ['beam']})).at, plain.at);
});

test('a hidden thing does not count; a wall of the room does, as before', () => {
    const door = box('door', [3, 2.4, 0.1], [0, 1.2, -1.6]);
    door.visible = false;
    assert.deepEqual(placeTalk(talkOver(-2.2), SIZE, openBetween({things: [door]})).at,
        placeTalk(talkOver(-2.2), SIZE, () => true).at);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 0.1), new THREE.MeshBasicMaterial());
    wall.position.set(0, 1.5, -1.6);
    const clear = openBetween({walls: [wall]});
    assert.ok(far(placeTalk(talkOver(-2.2), SIZE, clear)) < 1.55);
    assert.equal(clear([0, 1.6, 0], [0, 1.6, -2]), false);
    assert.equal(openBetween({things: [box('door', [3, 2.4, 0.1], [0, 1.2, -1.6])]})([0, 1.6, 0], [0, 1.6, -2]), true,
        'without a panel\'s points only the room itself is asked (a mirror, a notice)');
});
