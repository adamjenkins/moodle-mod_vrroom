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
 * Things that turn by a rule (turning.js): a part, a whole object, one of a model's own animations.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';
import {createTurning} from '../../runtime/builtin/amd/src/turning.js';

const THREE = T.default || T;

/**
 * An object of a room as the scene builder makes it: a group with its model, a motor with a pulley off its middle.
 *
 * @returns {Object} {group, pulley, model}
 */
const motor = () => {
    const box = (x) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
        mesh.position.x = x;
        return mesh;
    };
    const model = new THREE.Group();
    const pulley = box(2);
    // The loader cleans a node's name for its own use and keeps the real one here.
    pulley.name = 'pulley1';
    pulley.userData.name = 'pulley.1';
    pulley.rotation.y = 0.5;
    model.add(box(0), pulley);
    const lid = new THREE.VectorKeyframeTrack('pulley1.position', [0, 1], [2, 0, 0, 2, 1, 0]);
    const group = new THREE.Group();
    group.position.set(5, 1, -3);
    group.add(model);
    group.userData.vrroomModel = {model: model, clips: [new THREE.AnimationClip('lift', 1, [lid])]};
    return {group: group, pulley: pulley, model: model};
};

/**
 * Let time pass, a twentieth of a second a frame.
 *
 * @param {Object} turning What is tested.
 * @param {Function} objectOf fn(id) → object
 * @param {number} seconds How long.
 */
const pass = (turning, objectOf, seconds) => {
    for (let i = 0; i < Math.round(seconds * 20); i++) {
        turning.update(0.05, objectOf);
    }
};

/**
 * How far a node has turned from a rotation, in degrees.
 *
 * @param {Object} node The node.
 * @param {Object} from The rotation it had.
 * @returns {number}
 */
const turned = (node, from) => Math.round(THREE.MathUtils.radToDeg(node.quaternion.angleTo(from)) * 1000) / 1000;

const RUN = {'do': 'turn', target: 'motor', part: 'pulley.1', clip: '', axis: 'z', speed: 10};

test('a part turns about its own axis where it is, comes up to speed gently, and stops where it stands', () => {
    const m = motor();
    const of = (id) => (id === 'motor' ? m.group : null);
    const rest = m.pulley.quaternion.clone();
    const turning = createTurning(THREE);
    turning.update(0.05, of);
    turning.apply({...RUN, over: 2}, true);
    pass(turning, of, 0.2);
    // At once it hardly moves; over the two seconds it does half of what full speed does (10 turns a minute: 60 degrees a second).
    assert.ok(turned(m.pulley, rest) > 0 && turned(m.pulley, rest) < 1);
    pass(turning, of, 1.8);
    assert.ok(Math.abs(turned(m.pulley, rest) - 60) < 3, String(turned(m.pulley, rest)));
    // Its own axis: the shaft points where it pointed.
    const shaft = new THREE.Vector3(0, 0, 1);
    assert.ok(shaft.clone().applyQuaternion(rest).distanceTo(shaft.clone().applyQuaternion(m.pulley.quaternion)) < 1e-6);
    assert.deepEqual(m.pulley.position.toArray(), [2, 0, 0]);
    turning.apply({...RUN, speed: 0, over: 1}, true);
    pass(turning, of, 1.5);
    const stopped = m.pulley.quaternion.clone();
    pass(turning, of, 1);
    assert.equal(turned(m.pulley, stopped), 0);
    assert.ok(turned(m.pulley, rest) > 5);
});

test('a room shown as it already stood turns at full speed at once', () => {
    const m = motor();
    const rest = m.pulley.quaternion.clone();
    const turning = createTurning(THREE);
    turning.apply({...RUN, over: 5});
    pass(turning, () => m.group, 0.5);
    assert.ok(Math.abs(turned(m.pulley, rest) - 30) < 0.01);
});

test('a visitor who wants less motion sees nothing turn, and it starts when they want it again', () => {
    const m = motor();
    const rest = m.pulley.quaternion.clone();
    let reduced = true;
    const turning = createTurning(THREE, {reduced: () => reduced});
    turning.apply(RUN, true);
    turning.apply({...RUN, part: '', clip: 'lift', speed: 1}, true);
    pass(turning, () => m.group, 1);
    assert.equal(turned(m.pulley, rest), 0);
    assert.equal(m.pulley.position.y, 0);
    reduced = false;
    pass(turning, () => m.group, 1.5);
    assert.ok(turned(m.pulley, rest) > 5);
});

test('a whole object turns about its middle, wherever the model has its origin', () => {
    const m = motor();
    const middle = () => new THREE.Box3().setFromObject(m.group, true).getCenter(new THREE.Vector3());
    m.pulley.rotation.y = 0;
    const before = middle();
    const turning = createTurning(THREE);
    turning.apply({...RUN, part: '', axis: 'y', speed: 30});
    pass(turning, () => m.group, 1);
    assert.ok(Math.abs(turned(m.model, new THREE.Quaternion()) - 180) < 0.5);
    assert.ok(middle().distanceTo(before) < 0.01);
    assert.deepEqual(m.group.position.toArray(), [5, 1, -3]);
});

test('one of the model\'s own animations plays, at its speed, and holds where it is stopped', () => {
    const m = motor();
    const turning = createTurning(THREE);
    const of = () => m.group;
    turning.apply({...RUN, part: '', clip: 'lift', speed: 0.5});
    pass(turning, of, 1);
    assert.ok(Math.abs(m.pulley.position.y - 0.5) < 0.03, String(m.pulley.position.y));
    turning.apply({...RUN, part: '', clip: 'lift', speed: 0});
    pass(turning, of, 1);
    assert.ok(Math.abs(m.pulley.position.y - 0.5) < 0.03);
    // It goes round: its end is followed by its start.
    turning.apply({...RUN, part: '', clip: 'lift', speed: 1});
    pass(turning, of, 0.8);
    assert.ok(Math.abs(m.pulley.position.y - 0.3) < 0.05, String(m.pulley.position.y));
});

test('an object that comes later, is hidden, is built again or has no such part does no harm', () => {
    let m = null;
    const turning = createTurning(THREE);
    const of = (id) => (id === 'motor' && m ? m.group : null);
    turning.apply(RUN);
    turning.apply({...RUN, part: 'gone'});
    turning.apply({...RUN, part: '', clip: 'gone'});
    turning.apply({...RUN, target: ''});
    pass(turning, of, 1);
    m = motor();
    const first = m.pulley;
    const rest = first.quaternion.clone();
    m.group.visible = false;
    pass(turning, of, 1);
    assert.equal(turned(first, rest), 0);
    m.group.visible = true;
    pass(turning, of, 1);
    assert.ok(turned(first, rest) > 5);
    // The room is entered again: the new object turns, from its own rest.
    m = motor();
    pass(turning, of, 0.5);
    assert.ok(Math.abs(turned(m.pulley, rest) - 30) < 0.01 || turned(m.pulley, rest) > 5);
    turning.dispose();
    const now = m.pulley.quaternion.clone();
    pass(turning, of, 1);
    assert.equal(turned(m.pulley, now), 0);
});
