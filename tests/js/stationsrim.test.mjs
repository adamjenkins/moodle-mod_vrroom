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
 * The amber rim round what is pointed at (vrroomruntime_builtin/stations): a machine whose grips are within reach of the mouse
 * or finger has none, its grips light up themselves; from a distance, in a headset and round anything else it stays. Whoever
 * walks by keyboard sees it round the exhibit in the middle of the view, the one that Enter opens.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createStations} from '../../runtime/builtin/amd/src/stations.js';

/**
 * A room with a machine and a vase, and the helper that gives the rim.
 *
 * @param {Object} how {touch, xr, reachable() → whether the machine's grips are within reach}
 * @returns {Object} {point(item) → how many rims there are after it}
 */
const room = (how) => {
    const listeners = {};
    globalThis.document = {pointerLockElement: null, createElement: () => ({style: {}, classList: {}, setAttribute: () => undefined})};
    const canvas = {style: {}, getBoundingClientRect: () => ({left: 0, top: 0, width: 100, height: 100}),
        addEventListener: (type, f) => {
            listeners[type] = f;
        }, removeEventListener: () => undefined};
    const scene3 = new THREE.Scene();
    const items = new Map(['machine', 'vase'].map((id) => {
        const group = new THREE.Group();
        group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
        scene3.add(group);
        return [id, {id, group, item: {id}}];
    }));
    const handle = {items, setHover: () => undefined};
    let at = null;
    const stations = createStations(THREE, {canvas, scene3, camera: new THREE.PerspectiveCamera(),
        stage: {classList: {contains: () => !!how.touch}, appendChild: () => undefined}, getHandle: () => handle, pick: () => at,
        keyed: () => at, unkeyed: () => undefined,
        reach: () => 6, isXr: () => !!how.xr, onComplete: () => undefined, announce: () => undefined, openZones: () => [],
        idle: (item) => (how.idle || []).includes(item.id),
        inHand: (item) => item.id === 'machine' && how.reachable()});
    const rims = () => {
        stations.update(1, []);
        return scene3.getObjectByName('vrroom-outline').children.length;
    };
    return {items, scene3, stations, shown: () => {
        stations.update(1, []);
        stations.follow();
        return scene3.getObjectByName('vrroom-outline').children.filter((o) => o.visible).length;
    }, point: (id) => {
        at = id ? {id, kind: 'exhibit'} : null;
        listeners.pointermove({pointerType: 'mouse', clientX: 50, clientY: 50});
        return rims();
    }, press: (key, id, kind = 'exhibit') => {
        at = id ? {id, kind} : null;
        (listeners.keydown || (() => undefined))({key, code: key});
        return rims();
    }, cursor: () => canvas.style.cursor};
};

test('a machine within reach of the mouse has no rim, a vase has', () => {
    const {point} = room({reachable: () => true});
    assert.equal(point('machine'), 0);
    assert.equal(point('vase'), 1);
    assert.equal(point('machine'), 0);
    assert.equal(point(null), 0);
});

test('what is cut open or see-through has no rim: one would look into it, and see only the rim', () => {
    const {point, items, shown} = room({reachable: () => false});
    const mesh = items.get('vase').group.children[0];
    point('vase');
    assert.equal(shown(), 1);
    mesh.material.clippingPlanes = [new THREE.Plane()];
    assert.equal(shown(), 0);
    mesh.material.clippingPlanes = null;
    mesh.userData.vrroomXray = true;
    assert.equal(shown(), 0);
    mesh.userData.vrroomXray = false;
    assert.equal(shown(), 1);
    items.get('vase').group.remove(mesh);
    assert.equal(shown(), 0, 'it is gone from the room');
});

test('the rim is where its thing is now, not where it was a frame ago', () => {
    const {point, items, scene3, stations} = room({reachable: () => false});
    const {group} = items.get('vase');
    point('vase');
    [1, 2, 3].forEach((x) => {
        // As a frame goes: what the pointer is on, then an exhibit moves its parts, then the rim.
        stations.update(1 / 60, []);
        group.position.x = x;
        stations.follow();
        const [rim] = scene3.getObjectByName('vrroom-outline').children;
        assert.equal(new THREE.Vector3().setFromMatrixPosition(rim.matrix).x, x);
    });
});

test('a finger, too, sees the grips only', () => {
    assert.equal(room({touch: true, reachable: () => true}).point('machine'), 0);
});

test('from a distance the machine has its rim, and loses it as one comes near', () => {
    let near = false;
    const {point} = room({reachable: () => near});
    assert.equal(point('machine'), 1);
    near = true;
    assert.equal(point('machine'), 0);
    near = false;
    assert.equal(point('machine'), 1);
});

test('by keyboard the exhibit in the middle has its rim, near too, until the mouse moves', () => {
    const {point, press, cursor} = room({reachable: () => true});
    assert.equal(press('ArrowUp', 'machine'), 1);
    assert.notEqual(cursor(), 'pointer');
    assert.equal(point('machine'), 0, 'the mouse sees the grips');
    assert.equal(press('w', 'machine'), 1);
    assert.equal(press('w', null), 0, 'nothing in the middle');
});

test('by keyboard whatever Enter would take has its rim, and a finger\'s screen keeps its own', () => {
    assert.equal(room({reachable: () => true}).press('ArrowUp', 'vase', 'model'), 1);
    assert.equal(room({touch: true, reachable: () => true}).press('ArrowUp', 'machine'), 1);
});

test('scenery that does nothing has neither a rim nor the hand of the mouse', () => {
    const {point, press, cursor} = room({reachable: () => false, idle: ['vase']});
    assert.equal(point('vase'), 0, 'a rim on scenery');
    assert.notEqual(cursor(), 'pointer');
    assert.equal(press('ArrowUp', 'vase', 'model'), 0);
    assert.equal(point('machine'), 1);
    assert.equal(cursor(), 'pointer');
});

test('the rim of a wide thing stays at its edge; a small one has it as it was', () => {
    const edge = (size, scale = 1) => {
        const {point, items, scene3, stations} = room({reachable: () => false});
        const [mesh] = items.get('vase').group.children;
        mesh.geometry = new THREE.BoxGeometry(size, 1, 1);
        mesh.scale.x = scale;
        point('vase');
        stations.follow();
        const [rim] = scene3.getObjectByName('vrroom-outline').children;
        return new THREE.Vector3(size / 2, 0, 0).applyMatrix4(rim.matrix).x - size * scale / 2;
    };
    assert.ok(edge(20) < 0.05, `the rim is ${edge(20).toFixed(2)} m off the end of a counter of 20 m`);
    assert.ok(edge(1, 20) < 0.05, `${edge(1, 20)}: made wide by its scale`);
    assert.ok(Math.abs(edge(1) - 0.015) < 1e-6);
});
