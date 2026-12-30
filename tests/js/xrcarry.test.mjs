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
 * Carried by an exhibit in a headset (xrcarry.js): the head is put where the view is from, whatever the visitor's height and
 * place in their own room, outside the body, which is before them; they go along and are never turned.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrcarry.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createHeadCarry} = await import('../../runtime/builtin/amd/src/xrcarry.js');

test('bug: carried in a headset one stands outside the body, which is ahead, and is not turned as it goes round', () => {
    const rig = new THREE.Group();
    const camera = new THREE.PerspectiveCamera();
    rig.add(camera);
    // Sitting, away from the middle of their own room, looking aside.
    camera.position.set(0.8, 1.1, -0.6);
    camera.rotation.y = 0.7;
    rig.updateMatrixWorld(true);
    const moves = [];
    const taken = [];
    const head = () => camera.getWorldPosition(new THREE.Vector3());
    const carry = createHeadCarry(THREE, {rig: rig, camera: camera, fade: (move) => moves.push(move), busy: () => moves.length > 0,
        taken: (id) => taken.push(id),
        // As xrinput.js moveHeadTo().
        place: ([x, y, z], yaw) => {
            rig.rotation.y = yaw * Math.PI / 180 - camera.rotation.y;
            rig.updateMatrixWorld(true);
            const at = head();
            rig.position.set(rig.position.x + x - at.x, y, rig.position.z + z - at.z);
            rig.updateMatrixWorld(true);
        }});
    const round = (angle) => {
        const earth = [14 * Math.cos(angle), 1.5, 14 * Math.sin(angle)];
        return {id: 'orrery:2', position: [earth[0] + 3, 2.2, earth[2] + 1.5], look: earth, anchor: earth};
    };
    let view = round(0);
    carry.step(view);
    assert.equal(carry.id(), null, 'not before the fade');
    moves.pop()();
    assert.deepEqual(taken, ['orrery:2']);
    assert.ok(head().distanceTo(new THREE.Vector3(...view.position)) < 1e-6);
    const ahead = camera.getWorldDirection(new THREE.Vector3());
    const to = new THREE.Vector3(...view.look).sub(head()).setY(0).normalize();
    assert.ok(ahead.dot(to) > 0.999, 'it is ahead');
    const from = head().sub(new THREE.Vector3(...view.anchor));
    const turned = rig.rotation.y;
    for (let angle = 0.05; angle < 6.2; angle += 0.05) {
        view = round(angle);
        carry.step(view);
        assert.ok(head().sub(new THREE.Vector3(...view.anchor)).distanceTo(from) < 1e-6, 'as far from it, on the same side');
        assert.equal(rig.rotation.y, turned);
    }
    // A step of one's own stays one's own; the start of the view brings one back.
    camera.position.x += 0.5;
    carry.step(view);
    assert.ok(head().distanceTo(new THREE.Vector3(...view.position)) > 0.3);
    carry.again();
    moves.pop()();
    assert.ok(head().distanceTo(new THREE.Vector3(...view.position)) < 1e-6);
    carry.step(null);
    assert.deepEqual([carry.id(), taken.at(-1)], [null, null]);
});
