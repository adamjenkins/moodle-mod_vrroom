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
 * Tests of the place a solid exhibit takes up (vrroomruntime_builtin/exhibitstand, controls): nobody walks through it, by keys or
 * by a click, whoever stands in it walks out, and nobody is set down in it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/exhibitstand.test.mjs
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
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');

const {standsOf} = await import('../../runtime/builtin/amd/src/exhibitstand.js');

const floor = () => {
    const v = [-20, 0, -20, -20, 0, 20, 20, 0, 20, -20, 0, -20, 20, 0, 20, 20, 0, -20];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(geometry));
    return createWalk(THREE, root);
};

/**
 * An exhibit 2 m wide and 0.8 m deep in the middle of the room.
 *
 * @param {Object} [described] More of its description.
 * @returns {Object} One of the room's things.
 */
const thing = (described = {solid: true}) => {
    const group = new THREE.Group();
    group.rotation.y = Math.PI / 2;
    return {kind: 'exhibit', item: {id: 'e', plinth: 0.4}, group, exhibit: Object.assign({size: [2, 1, 0.8]}, described)};
};

/**
 * A visitor in a room with these things.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} yaw
 * @param {Object[]} things
 * @returns {Object} {walker, camera, down(code), feet(), go(seconds) → the places on the way}
 */
const visitor = (x, z, yaw, things) => {
    const listeners = {};
    const canvas = {addEventListener: (type, fn) => {
        (listeners[type] = listeners[type] || []).push(fn);
    }, removeEventListener: noop, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
    setPointerCapture: noop, releasePointerCapture: noop, focus: noop, style: {}};
    const walk = floor();
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    const stands = standsOf(THREE, things);
    const walker = attach(camera, canvas, {obstacles: () => stands, walkmesh: () => walk, isRoom: () => false});
    walker.setBounds({min: [-20, 0, -20], max: [20, 4, 20]});
    walker.teleport([x, 0, z], yaw);
    const event = (code) => ({code, key: code, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, repeat: false,
        preventDefault: noop});
    const feet = () => walker.getPosition().slice();
    return {walker, camera, feet, down: (code) => (listeners.keydown || []).forEach((fn) => fn(event(code))),
        go: (seconds) => Array.from({length: Math.round(seconds * 60)}, () => {
            walker.update(1 / 60);
            return feet();
        })};
};

/**
 * Until the visitor's paths are worked out (in idle time).
 *
 * @param {Object} one A visitor.
 */
const ready = async(one) => {
    for (let i = 0; i < 400 && !one.walker.findPathBetween([-3, 0, 0], [-3, 0, 1]); i++) {
        one.go(0.1);
        await new Promise((resolve) => {
            setTimeout(resolve, 5);
        });
    }
};

// Turned by a quarter: 0.8 m along x, 2 m along z, and the plinth's edge.
const isIn = ([x, , z]) => Math.abs(x) < 0.46 && Math.abs(z) < 1.06;

test('one does not walk through a solid exhibit by the keys, and comes right up to it', () => {
    const one = visitor(-3, 0, -90, [thing()]);
    one.down('KeyW');
    assert.ok(!one.go(4).some(isIn), 'in it');
    assert.ok(one.feet()[0] < -0.46 && one.feet()[0] > -0.85, `right up to it: ${one.feet()}`);
});

test('through one that is not solid, and one that is hidden, one walks as before', () => {
    const hidden = thing();
    hidden.group.visible = false;
    [thing({}), thing({solid: false}), hidden].forEach((other) => {
        const one = visitor(-3, 0, -90, [other]);
        one.down('KeyW');
        one.go(4);
        assert.ok(one.feet()[0] > 1, `through: ${one.feet()}`);
    });
});

test('a walk to a place behind it goes round it, for the visitor and for the people of the room', async() => {
    const one = visitor(-3, 0, -90, [thing()]);
    await ready(one);
    const {points} = one.walker.findPathBetween([-3, 0, 0], [3, 0, 0]);
    assert.ok(Math.max(...points.map((p) => Math.abs(Array.isArray(p) ? p[2] : p.z))) > 1.06, 'round it');
    assert.ok(one.walker.walkToGoal([3, 0, 0], {}));
    const way = one.go(8);
    assert.ok(!way.some(isIn), 'in it');
    assert.ok(Math.hypot(one.feet()[0] - 3, one.feet()[2]) < 0.3, `there: ${one.feet()}`);
});

test('the floor behind it can be clicked', async() => {
    const one = visitor(-3, 0, -90, [thing()]);
    await ready(one);
    one.camera.updateMatrixWorld(true);
    const at = new THREE.Vector3(4, 0, 0).project(one.camera);
    one.walker.click({x: at.x, y: at.y});
    one.go(9);
    assert.ok(one.feet()[0] > 3.5, `there: ${one.feet()}`);
});

test('whoever stands in it when it appears walks out, every way', () => {
    [0, 90, 180, -90].forEach((yaw) => {
        const one = visitor(0.1, 0.2, yaw, [thing()]);
        one.walker.teleport([0.1, 0, 0.2], yaw);
        assert.ok(isIn(one.feet()), 'in it to begin with');
        one.down('KeyW');
        one.go(2);
        assert.ok(!isIn(one.feet()), `out, facing ${yaw}: ${one.feet()}`);
    });
});

test('nobody is set down in it', () => {
    const one = visitor(-3, 0, -90, [thing()]);
    assert.equal(one.walker.canStand([0, 0, 0]), false);
    const {position, free} = one.walker.findStart([0, 0, 0], 0, {});
    assert.ok(free && !isIn(position), `beside it: ${position}`);
});

test('no path, and no search for a free place, finds one within a big one', async() => {
    const big = Object.assign(thing({solid: true, size: [2.4, 1, 2.4]}), {item: {id: 'e'}});
    const one = visitor(-3, 0, -90, [big]);
    await ready(one);
    [[0, 0], [0.4, 0.3], [-0.7, 0.6], [0.9, -0.9]].forEach(([x, z]) => {
        assert.equal(one.walker.freeAt([x, 0, z]), false, `${x} ${z}`);
    });
    assert.equal(one.walker.freeAt([-2, 0, 0]), true);
});
