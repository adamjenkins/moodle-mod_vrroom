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
 * Tests for the birds' bodies (live/bird-lazy): every state gives a whole mesh, they stand on the floor, a flight ends
 * on its target, and whoever wants less motion sees them only where they rest.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createCreature, KINDS, COATS, STATES} from '../../runtime/builtin/amd/src/live/bird-lazy.js';

/** Most triangles of each kind's mesh. */
const MOST = {parrot: 1800, songbird: 700, hen: 1600};

/**
 * A bird and its clock.
 *
 * @param {string} kind Kind.
 * @param {Object} more Further options.
 * @returns {Object} {bird, mesh, run(seconds, each)}
 */
const make = (kind, more = {}) => {
    const bird = createCreature(THREE, Object.assign({kind: kind, seed: 'test', cull: false}, more));
    let now = 1000;
    bird.setPose({position: [0, 0, 0], yaw: 0});
    bird.update(now);
    let mesh = null;
    bird.group.traverse((o) => {
        mesh = o.name === 'creature-body' ? o : mesh;
    });
    return {bird: bird, mesh: mesh, run: (seconds, each = () => undefined) => {
        for (let t = 0; t < seconds - 1e-9; t += 0.02) {
            now += 20;
            bird.update(now);
            each(t);
        }
    }};
};

/**
 * The lowest point of a mesh in its own frame; fails when a number in it is none.
 *
 * @param {Object} mesh THREE.Mesh
 * @param {string} what For the message.
 * @returns {number}
 */
const lowest = (mesh, what) => {
    let low = Infinity;
    ['position', 'normal', 'color'].forEach((name) => {
        const list = mesh.geometry.attributes[name].array;
        assert.ok(list.every(Number.isFinite), `${what}: ${name}`);
    });
    const p = mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
        low = Math.min(low, p.getY(i));
    }
    return low;
};

test('every kind takes every state and coat, and an unknown state is a stand', () => {
    KINDS.forEach((kind) => {
        const {bird, mesh, run} = make(kind);
        STATES.forEach((state) => {
            assert.equal(bird.setState(state, {}), true, state);
            for (let i = 0; i < 12; i++) {
                run(0.3);
                lowest(mesh, `${kind} ${state}`);
            }
        });
        COATS[kind].forEach((coat) => {
            assert.equal(bird.setCoat(coat), true);
            assert.equal(bird.status().coat, coat);
            lowest(mesh, `${kind} ${coat}`);
        });
        assert.equal(bird.setState('swim'), false);
        assert.equal(bird.status().state, 'stand');
        assert.equal(bird.setCoat('tartan'), false);
    });
});

test('they stand on the floor, and nothing goes through it at rest or on the way', () => {
    KINDS.forEach((kind) => {
        const {bird, mesh, run} = make(kind);
        ['stand', 'sit', 'look', 'preen', 'peck', 'talk', 'walk', 'run'].forEach((state) => {
            bird.setState(state, {});
            run(0.7);
            run(6, () => {
                const low = lowest(mesh, state);
                assert.ok(low > -0.004, `${kind} ${state}: ${low.toFixed(4)} m`);
                assert.ok(state !== 'stand' || low < 0.01, `${kind} stands ${low.toFixed(4)} m up`);
            });
        });
    });
});

test('a flight ends exactly on its target, once, wings folded', () => {
    KINDS.forEach((kind) => {
        [[1.5, 1.2, -2], [-2, 0, 1], [0.3, 0.6, 0]].forEach((target) => {
            const {bird, mesh, run} = make(kind);
            let ends = 0;
            let high = 0;
            bird.setState('fly', {target: target, onend: () => ends++, then: 'sit', perch: true});
            run(0.4);
            bird.setPose({position: [9, 9, 9], yaw: 2});
            run(5, () => {
                high = Math.max(high, bird.group.position.y);
                lowest(mesh, kind);
            });
            assert.equal(ends, 1);
            assert.deepEqual(bird.status().position, target);
            assert.deepEqual(bird.group.position.toArray(), target);
            assert.equal(bird.status().state, 'sit');
            assert.ok(high > target[1] + 0.005, `${kind} comes down on it from above: ${high.toFixed(3)} m`);
        });
    });
});

test('flying without a target goes where it is put', () => {
    const {bird, run} = make('parrot');
    bird.setState('fly', {});
    let x = 0;
    run(2, () => {
        x += 0.03;
        bird.setPose({position: [x, 1, 0], yaw: -Math.PI / 2});
    });
    assert.equal(bird.status().state, 'fly');
    assert.ok(Math.abs(bird.group.position.x - x) < 0.04);
});

test('with less motion wanted only the place it rests at is shown, and only the head turns there', () => {
    KINDS.forEach((kind) => {
        const {bird, mesh, run} = make(kind);
        bird.setStill(true);
        run(0.1);
        const places = new Set();
        /** Note where it is shown. */
        const see = () => places.add(bird.group.position.toArray().join());
        bird.setState('fly', {target: [2, 1, 0], then: 'sit'});
        run(5, see);
        assert.deepEqual([...places], ['0,0,0', '2,1,0'], kind);
        const height = () => mesh.geometry.attributes.position.array.slice(0, 60).join();
        const before = height();
        run(3, () => assert.equal(height(), before, `${kind}: the trunk keeps still`));
        places.clear();
        bird.setState('walk', {});
        let x = 2;
        run(2, () => {
            x += 0.01;
            bird.setPose({position: [x, 1, 0], yaw: 0});
            see();
        });
        assert.equal(places.size, 1);
        bird.setState('stand', {});
        run(2, see);
        assert.equal(places.size, 2);
    });
});

test('triangles, and nothing left behind', () => {
    KINDS.forEach((kind) => {
        const {bird, mesh} = make(kind);
        const count = mesh.geometry.attributes.position.count / 3;
        assert.ok(count <= MOST[kind], `${kind}: ${count}`);
        const freed = [];
        bird.group.traverse((o) => {
            if (o.geometry) {
                o.geometry.addEventListener('dispose', () => freed.push('g'));
                o.material.addEventListener('dispose', () => freed.push('m'));
            }
        });
        const room = new THREE.Group();
        room.add(bird.group);
        bird.dispose();
        assert.equal(room.children.length, 0);
        assert.deepEqual(freed.sort(), ['g', 'g', 'm', 'm']);
    });
});
