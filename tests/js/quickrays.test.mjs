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
 * Quick rays (vrroomruntime_builtin/quickrays): with boxes round runs of triangles a ray finds exactly what it found without:
 * in rooms on two floors, on stairs, at a door that turns, a thing put down later, a shape that changes; and it tests few
 * triangles for it.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {quicken, LEAST} from '../../runtime/builtin/amd/src/quickrays.js';

let seed = 3;
const random = () => {
    seed = seed * 48271 % 2147483647;
    return seed / 2147483647;
};
const between = (a, b) => a + random() * (b - a);

let tested = 0;
const real = THREE.Ray.prototype.intersectTriangle;
THREE.Ray.prototype.intersectTriangle = function(...args) {
    tested++;
    return real.apply(this, args);
};

/** One piece of many boxes, as a joined room is. */
const joined = (boxes, {indexed = true, material = new THREE.MeshBasicMaterial({side: THREE.DoubleSide})} = {}) => {
    const [position, index] = [[], []];
    boxes.forEach(([x, y, z, w, h, d]) => {
        const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z);
        const first = position.length / 3;
        position.push(...g.attributes.position.array);
        index.push(...Array.from(g.index.array, (i) => i + first));
    });
    let geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    geometry = indexed ? geometry : geometry.toNonIndexed();
    return new THREE.Mesh(geometry, material);
};

/** Two floors with a stair between them, posts and tables on both. */
const house = () => {
    const boxes = [];
    for (let x = -10; x < 10; x++) {
        for (let z = -10; z < 10; z++) {
            boxes.push([x + 0.5, -0.05, z + 0.5, 1, 0.1, 1]);
            if (Math.abs(x) > 2) {
                boxes.push([x + 0.5, 2.95, z + 0.5, 1, 0.1, 1]);
            }
        }
    }
    for (let k = 0; k < 18; k++) {
        boxes.push([k * 0.28 - 2, k * 0.17, 0, 0.28, 0.17, 1.6]);
    }
    for (let k = 0; k < 60; k++) {
        boxes.push([between(-9, 9), (k % 2) * 3 + 0.5, between(-9, 9), 0.4, 1, 0.4]);
    }
    return joined(boxes);
};

const ray = new THREE.Raycaster();
const look = (object, [o, d, far, near]) => {
    ray.set(o, d);
    ray.far = far;
    ray.near = near;
    return ray.intersectObject(object, true).map((hit) => [hit.distance, hit.faceIndex, hit.object.name, ...hit.point.toArray(),
        ...(hit.face ? hit.face.normal.toArray() : [])]);
};

/** Rays as they are cast in a room: steps, looks, the floor under the feet; from anywhere, some along a wall or an axis. */
const rays = (n, size = 10, high = 5) => Array.from({length: n}, (_, k) => {
    const o = new THREE.Vector3(between(-size, size), between(-0.5, high), between(-size, size));
    if (k % 5 === 0) {
        o.set(Math.round(o.x), Math.round(o.y * 2) / 2, Math.round(o.z));
    }
    const d = [() => new THREE.Vector3(between(-1, 1), 0, between(-1, 1)), () => new THREE.Vector3(0, -1, 0),
        () => new THREE.Vector3(between(-1, 1), between(-1, 1), between(-1, 1)), () => new THREE.Vector3(1, 0, 0)][k % 4]();
    return [o, d.normalize(), [0.35, 6, Infinity, 30][k % 4], k % 7 === 0 ? 0.2 : 0];
});

/** Compare an object with itself before and after it got its boxes. */
const same = (object, all, plain = object.clone()) => {
    const before = all.map((r) => look(plain, r));
    all.forEach((r, i) => assert.deepEqual(look(object, r), before[i], `ray ${i}`));
    return before.reduce((sum, hits) => sum + hits.length, 0);
};

test('two floors and a stair: the same hits, with few triangles tested', () => {
    const room = house();
    const plain = room.clone();
    assert.equal(quicken(room), 1);
    const all = rays(1500);
    assert.ok(same(room, all, plain) > 1000);
    const steps = all.filter((r) => r[2] === 0.35);
    const count = (object) => {
        tested = 0;
        steps.forEach((r) => look(object, r));
        return tested;
    };
    const [now, was] = [count(room), count(plain)];
    assert.ok(now * 8 < was, `${now} of ${was} triangles`);
});

test('a shape without an index, a scaled and turned one, one seen from one side only', () => {
    const loose = joined(Array.from({length: 90}, () => [between(-9, 9), between(0, 4), between(-9, 9), 0.6, 0.6, 0.6]),
        {indexed: false, material: new THREE.MeshBasicMaterial()});
    const group = new THREE.Group();
    group.add(loose);
    group.scale.set(0.5, 2, 1.3);
    group.rotation.set(0.3, 1, -0.2);
    group.updateMatrixWorld(true);
    const plain = group.clone();
    plain.updateMatrixWorld(true);
    assert.equal(quicken(group), 1);
    assert.ok(same(group, rays(1200), plain) > 100);
});

test('a door that turns and a thing put down later are met where they are now', () => {
    const room = new THREE.Group();
    const door = joined(Array.from({length: 60}, (_, k) => [0.5, k * 0.03, 0, 1, 0.03, 0.05]));
    const hinge = new THREE.Group();
    hinge.add(door);
    room.add(hinge);
    quicken(room);
    const at = (angle) => {
        hinge.rotation.y = angle;
        room.updateMatrixWorld(true);
        return look(room, [new THREE.Vector3(0.5, 1, 2), new THREE.Vector3(0, 0, -1), 5, 0]).length > 0;
    };
    assert.deepEqual([at(0), at(Math.PI / 2), at(0)], [true, false, true]);
    hinge.visible = false;
    assert.equal(look(room, [new THREE.Vector3(0.5, 1, 2), new THREE.Vector3(0, 0, -1), 5, 0]).length > 0, true,
        'three.js meets hidden things, and those who ask look at visible themselves');
    const vase = joined(Array.from({length: 60}, (_, k) => [3, k * 0.01, 0, 0.3, 0.01, 0.3]));
    quicken(vase);
    room.add(vase);
    room.updateMatrixWorld(true);
    assert.ok(look(room, [new THREE.Vector3(3, 0.3, 2), new THREE.Vector3(0, 0, -1), 5, 0]).length > 0);
});

test('a shape that changes is met as it is now, and one that keeps changing too', () => {
    const room = house();
    quicken(room);
    const plain = new THREE.Mesh(room.geometry, room.material);
    const all = rays(200);
    for (let k = 0; k < 4; k++) {
        const {position} = room.geometry.attributes;
        for (let i = 0; i < position.count; i++) {
            position.setX(i, position.getX(i) + 1.5);
        }
        position.needsUpdate = true;
        room.geometry.computeBoundingSphere();
        same(room, all, plain);
    }
    room.geometry = joined(Array.from({length: 80}, () => [between(-5, 5), 1, between(-5, 5), 1, 1, 1])).geometry;
    same(room, all, new THREE.Mesh(room.geometry, room.material));
});

test('a part of a shape only, and several materials', () => {
    const room = house();
    quicken(room);
    room.geometry.setDrawRange(900, 2100);
    const plain = new THREE.Mesh(room.geometry, room.material);
    same(room, rays(300), plain);
    assert.deepEqual([room.geometry.drawRange.start, room.geometry.drawRange.count], [900, 2100]);
    room.geometry.setDrawRange(0, Infinity);
    room.geometry.addGroup(0, 3000, 0);
    room.geometry.addGroup(3000, 3000, 1);
    room.material = plain.material = [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial({side: THREE.DoubleSide})];
    same(room, rays(300), plain);
});

test('small, bending, copied and untouchable meshes are left alone', () => {
    const object = new THREE.Group();
    object.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
    const big = () => new THREE.SphereGeometry(1, 40, 30);
    assert.ok(big().index.count / 3 > LEAST);
    object.add(new THREE.InstancedMesh(big(), new THREE.MeshBasicMaterial(), 3));
    object.add(new THREE.SkinnedMesh(big(), new THREE.MeshBasicMaterial()));
    const morphs = new THREE.Mesh(big(), new THREE.MeshBasicMaterial());
    morphs.geometry.morphAttributes.position = [morphs.geometry.attributes.position.clone()];
    object.add(morphs);
    const mark = new THREE.Mesh(big(), new THREE.MeshBasicMaterial());
    mark.raycast = () => undefined;
    object.add(mark);
    assert.equal(quicken(object), 0);
    object.add(new THREE.Mesh(big(), new THREE.MeshBasicMaterial()));
    assert.equal(quicken(object), 1);
    assert.equal(quicken(object), 0, 'once only');
});

test('places packed as whole numbers, and laid between other things', () => {
    const room = house();
    const {array, count} = room.geometry.attributes.position;
    const packed = new THREE.InterleavedBuffer(new Int16Array(count * 5), 5);
    for (let i = 0; i < count; i++) {
        for (let axis = 0; axis < 3; axis++) {
            packed.array[i * 5 + 1 + axis] = Math.round(array[i * 3 + axis] / 12 * 32767);
        }
    }
    room.geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(packed, 3, 1, true));
    room.geometry.boundingSphere = null;
    const group = new THREE.Group();
    group.add(room);
    group.scale.setScalar(12);
    group.updateMatrixWorld(true);
    const plain = group.clone();
    plain.updateMatrixWorld(true);
    assert.equal(quicken(group), 1);
    assert.ok(same(group, rays(600), plain) > 300);
});
