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
 * Corners of a loaded model without a direction for the light (a normal of length zero, or not a number): such a corner
 * turns into broken pixels, which are drawn as black squares (the paper flowers of the pop-up book, 24 December 2026).
 *
 * Without the module normals.js the models are read as they were before it, so that the tests fail on the corner itself.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/normals.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from '../../runtime/builtin/amd/src/three-lazy.js';
import {buildEnvironment} from '../../runtime/builtin/amd/src/environment.js';

const THREE = T.default || T;
const {register, mendNormals} = await import('../../runtime/builtin/amd/src/normals.js')
    .catch(() => ({register: (loader) => loader, mendNormals: () => 0}));

const CONE = new URL('../fixtures/normals/cone-no-normal.glb', import.meta.url);

/**
 * A loader as the viewer has it, but reading from the disk.
 *
 * @returns {Object}
 */
const diskLoader = () => {
    const loader = register(new THREE.GLTFLoader());
    loader.loadAsync = (url) => {
        const buf = readFileSync(new URL(url));
        return loader.parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');
    };
    return loader;
};

/**
 * The corners of a geometry whose normal the light cannot use.
 *
 * @param {Object} geometry The geometry.
 * @returns {string[]} "corner: x y z"
 */
const broken = (geometry) => {
    const n = geometry.attributes.normal;
    const out = [];
    for (let i = 0; i < n.count; i++) {
        const v = [n.getX(i), n.getY(i), n.getZ(i)];
        if (!(Math.abs(Math.hypot(...v) - 1) < 0.02)) {
            out.push(`${i}: ${v.join(' ')}`);
        }
    }
    return out;
};

/**
 * A geometry of loose triangles or, with an index, of shared corners.
 *
 * @param {number[]} positions Three numbers a corner.
 * @param {Object} normal The normals' attribute.
 * @param {number[]|null} index The index.
 * @returns {Object}
 */
const shape = (positions, normal, index = null) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    g.setAttribute('normal', normal);
    if (index) {
        g.setIndex(index);
    }
    return g;
};
const floats = (...n) => new THREE.BufferAttribute(new Float32Array(n), 3);
const at = (g, i) => ['getX', 'getY', 'getZ'].map((get) => Math.round(g.attributes.normal[get](i) * 100) / 100 + 0);
// A triangle on the floor, seen from above: its own direction is straight up. One on the wall looks along z.
const FLOOR = [0, 0, 0, 0, 0, 1, 1, 0, 0];
const WALL = [0, 0, 0, 1, 0, 0, 0, 1, 0];

test('a world whose model has corners without a normal gets one for each of them', async() => {
    const env = await buildEnvironment(THREE, {type: 'pack', pack: 'p', room: 'r', url: CONE.href}, diskLoader());
    const found = [];
    env.model.traverse((o) => o.isMesh && found.push(...broken(o.geometry)));
    assert.deepEqual(found, []);
});

test('such a corner gets the direction of its triangle; the good corners stay as they are', () => {
    const g = shape(WALL, floats(0, 0, 0, 0, 1, 0, NaN, 0, 0));
    assert.equal(mendNormals([g]), 2);
    assert.deepEqual([at(g, 0), at(g, 1), at(g, 2)], [[0, 0, 1], [0, 1, 0], [0, 0, 1]]);
});

test('a corner of several triangles gets their common direction, the larger ones counting more', () => {
    const g = shape([...FLOOR, 0, 3, 0], floats(0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1), [0, 1, 2, 0, 2, 3]);
    mendNormals([g]);
    // The floor's half square metre looks up, the wall's one and a half look along z.
    assert.deepEqual(at(g, 0), [0, 0.32, 0.95]);
});

test('two sides of one sheet that share a corner do not cancel each other out', () => {
    const g = shape(WALL, floats(0, 0, 0, 0, 0, 1, 0, 0, 1), [0, 1, 2, 0, 2, 1]);
    mendNormals([g]);
    assert.equal(Math.abs(at(g, 0)[2]), 1);
});

test('a corner whose triangles have no area looks straight up', () => {
    const g = shape([0, 0, 0, 1, 0, 0, 2, 0, 0], floats(0, 0, 0, 0, 0, 0, 0, 0, 0));
    assert.equal(mendNormals([g]), 3);
    assert.deepEqual([at(g, 0), at(g, 1), at(g, 2)], [[0, 1, 0], [0, 1, 0], [0, 1, 0]]);
});

test('normals packed into bytes or shorts, and those that lie between other data, are mended too', () => {
    [[Int8Array, 127], [Int16Array, 32767]].forEach(([Type, one]) => {
        const g = shape(WALL, new THREE.BufferAttribute(new Type([0, 0, 0, 0, one, 0, 0, 0, 0]), 3, true));
        assert.equal(mendNormals([g]), 2, Type.name);
        assert.deepEqual([at(g, 0), at(g, 1), at(g, 2)], [[0, 0, 1], [0, 1, 0], [0, 0, 1]], Type.name);
    });
    // Position and normal in one buffer, corner by corner.
    const data = new Float32Array([0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0]);
    const buffer = new THREE.InterleavedBuffer(data, 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(buffer, 3, 0));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(buffer, 3, 3));
    assert.equal(mendNormals([g]), 2);
    assert.deepEqual([...data], [0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1]);
});

test('two parts of a model that share their corners are mended together', () => {
    const normal = floats(0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0);
    const position = new THREE.BufferAttribute(new Float32Array([...FLOOR, 0, 3, 0]), 3);
    const part = (index) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', position);
        g.setAttribute('normal', normal);
        return g.setIndex(index);
    };
    const first = part([0, 1, 2]);
    assert.equal(mendNormals([first, part([0, 2, 3])]), 2);
    // Corner 3 belongs to the second part alone: not straight up, as for a corner without a triangle.
    assert.deepEqual([at(first, 0), at(first, 3)], [[0, 0.32, 0.95], [0, 0, 1]]);
});

test('a model without the fault is not touched, not even marked as changed', () => {
    // Shorter than one is no fault: the graphics card makes it one long.
    const g = shape(WALL, floats(0, 0, 0.3, 0, 0.8, 0.6, 0, 0, 1));
    const before = [...g.attributes.normal.array];
    assert.equal(mendNormals([g]), 0);
    assert.deepEqual([...g.attributes.normal.array], before);
    assert.equal(g.attributes.normal.version, 0);
    // Nor one without normals.
    g.deleteAttribute('normal');
    assert.equal(mendNormals([g]), 0);
    assert.equal(g.attributes.normal, undefined);
});

test('every loader whose models are drawn mends them', () => {
    const root = new URL('../../', import.meta.url);
    const bare = [];
    ['runtime/builtin/amd/src/viewer.js', 'amd/src/editor_view-lazy.js', 'amd/src/composer_view-lazy.js'].forEach((file) => {
        readFileSync(new URL(file, root), 'utf8').split('\n').forEach((line) => {
            // The animals' loader reads only the floor they walk on, which is never drawn.
            if (line.includes('new GLTFLoader()') && !line.includes('mendingNormals(') && !line.includes('loader: new GLTFLoader()')) {
                bare.push(`${file}: ${line.trim()}`);
            }
        });
    });
    assert.deepEqual(bare, []);
});
