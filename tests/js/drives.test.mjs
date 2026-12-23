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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * What a machine sets going (drives.js): two models that are one wheel, lamps that come on round the rim, less motion.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createDrives, CREEP, LAMPS} from '../../runtime/builtin/amd/src/drives.js';

/**
 * A wheel as the scene builder makes it: a part "rotor" with four lamps, the first at the top, then left, below and right.
 *
 * @returns {Object} {group, rotor}
 */
const wheel = () => {
    const pieces = [0, 1, 2, 3].map((i) => new THREE.BoxGeometry(0.1, 0.1, 0.1)
        .translate(-Math.sin(i * Math.PI / 2), Math.cos(i * Math.PI / 2), 0));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(
        pieces.flatMap((g) => Array.from(g.attributes.position.array))), 3));
    geometry.setIndex(pieces.flatMap((g, i) => Array.from(g.index.array).map((k) => k + i * g.attributes.position.count)));
    const rotor = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    rotor.name = 'rotor';
    const model = new THREE.Group();
    model.add(rotor);
    const group = new THREE.Group();
    group.add(model);
    group.userData.vrroomModel = {model: model, clips: []};
    return {group, rotor};
};
const DRIVES = [{object: 'wheel', part: 'rotor', axis: 'z', speed: -2},
    {object: 'lights', part: 'rotor', axis: 'z', speed: -2, lamps: true}];
const degrees = (o) => o.rotation.z * 180 / Math.PI;
const lampsOn = (o) => o.geometry.drawRange.count / 36;
const fair = (options) => {
    const things = {wheel: wheel(), lights: wheel()};
    const drives = createDrives(THREE, options);
    const go = (state, seconds) => {
        for (let i = 0; i < Math.round(seconds * 20); i++) {
            drives.step('crank', DRIVES, state, 0.05, (id) => (things[id] ? things[id].group : null));
        }
    };
    return {things, drives, go};
};

test('The wheel answers the hand heavily at first, more with each turn, the way its speed says', () => {
    const {things, go} = fair();
    const at = [1, 2, 3].map((turns) => {
        go({share: turns / 3, runs: false}, 5);
        return -degrees(things.wheel.rotor);
    });
    assert.ok(Math.abs(at[2] - CREEP) < 0.1, String(at));
    assert.ok(at[0] > 1 && at[1] - at[0] > 2 * at[0] && at[2] - at[1] > at[1] - at[0], String(at));
    assert.equal(lampsOn(things.lights.rotor), 0, 'dark until it has caught');
});

test('Caught, both run on at their speed at one angle, also when one is there later, and the lamps come on one by one', () => {
    const {things, go} = fair();
    const {lights} = things;
    delete things.lights;
    go({share: 1, runs: false}, 3);
    go({share: 1, runs: true}, 0.5);
    things.lights = lights;
    go({share: 1, runs: true}, 0.1);
    assert.equal(lampsOn(lights.rotor), 1);
    // The first after the top, clockwise, is the one on the right: the last piece of the model.
    const seen = lights.rotor.geometry.index.getX(36);
    assert.ok(lights.rotor.geometry.attributes.position.getX(seen) > 0.9);
    go({share: 1, runs: true}, LAMPS * 0.3);
    assert.equal(lampsOn(lights.rotor), 2);
    go({share: 1, runs: true}, LAMPS);
    assert.equal(lampsOn(lights.rotor), 4);
    assert.equal(things.wheel.rotor.quaternion.angleTo(lights.rotor.quaternion), 0);
    const before = things.wheel.rotor.quaternion.clone();
    go({share: 1, runs: true}, 1);
    assert.ok(Math.abs(before.angleTo(things.wheel.rotor.quaternion) * 180 / Math.PI - 12) < 0.5, '2 turns a minute');
    assert.equal(things.wheel.rotor.geometry.drawRange.count, Infinity);
});

test('Coming back to a wheel that runs: it turns at once, and is lit', () => {
    const {things, go} = fair();
    go({share: 1, runs: true}, 1);
    assert.ok(Math.abs(degrees(things.wheel.rotor) + 12) < 0.01);
    assert.equal(lampsOn(things.lights.rotor), 4);
});

test('Less motion wanted: nothing turns, the lamps come on', () => {
    const {things, go} = fair({reduced: () => true});
    go({share: 0.5, runs: false}, 1);
    assert.equal(lampsOn(things.lights.rotor), 0);
    go({share: 1, runs: true}, 0.05);
    assert.equal(degrees(things.wheel.rotor), 0);
    assert.equal(lampsOn(things.lights.rotor), 4);
});

test('A room that starts again: the wheel goes home and is dark', () => {
    const {things, go} = fair();
    go({share: 1, runs: true}, 20);
    go({share: 0, runs: false}, 5);
    assert.ok(Math.abs(degrees(things.wheel.rotor)) < 0.1);
    assert.equal(lampsOn(things.lights.rotor), 0);
});
