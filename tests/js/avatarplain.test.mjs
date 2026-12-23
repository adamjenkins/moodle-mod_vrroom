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
 * Somebody far away is drawn with a few thousand triangles at most (live/avatarplain-lazy), looking as they do near by: the
 * same outline, no flicker at the border, and fully again for whoever looks closer, talks to them or hears them.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarplain.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

// A stand-in 2D context: every call answers with something that takes any call in turn (a gradient, measured text).
const anything = () => new Proxy(function() {
    return undefined;
}, {get: (t, k) => (k in t ? t[k] : ({width: 10, data: []})[k] ?? anything()), apply: () => anything(),
    set: (t, k, v) => {
        t[k] = v;
        return true;
    }});
globalThis.document = {createElement: () => ({width: 0, height: 0, getContext: () => anything(), toJSON: () => ({})})};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const AM = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');

let clock = 1000;
globalThis.performance.now = () => clock;

const LOOKS = {
    robe: {outfit: 'scholargown', hat: 'wizard', beard: 'long', skin: 'light'},
    longskirt: {body: 'slim', outfit: 'eveningdress', hair: 'bun', skin: 'fair'},
    hat: {body: 'broad', outfit: 'oldsuit', hat: 'tophat', skin: 'dark'},
    longhair: {hair: 'longwavy', outfit: 'cardigan', haircolor: 'black', skin: 'light'},
    child: {body: 'child', outfit: 'hoodie', hair: 'shaggy', skin: 'tan'},
};

/** @var {number} The most triangles of somebody far away (the owner's words: a few thousand). */
const MOST = 4500;

/**
 * Somebody in a room, looked at from a distance.
 *
 * @param {Object} look
 * @param {Object} [options] As createAvatar()'s.
 * @returns {Object} {avatar, from(metres, fov): looks on for two seconds, triangles(), corners(): the drawn points}
 */
const person = (look, options = {}) => {
    const avatar = AM.createAvatar(THREE, Object.assign({schema: 'vrroom-avatar/1', hands: 'natural', face: 'drawn',
        handcolor: 'skin'}, look), Object.assign({seed: 'p', mode: 'npc', name: ''}, options));
    avatar.setGround(0);
    const shown = () => {
        const list = [];
        avatar.group.traverseVisible((o) => {
            if (o.isMesh && (o.layers.mask & 1) && o.geometry) {
                list.push(o);
            }
        });
        return list;
    };
    let high = 1080;
    const renderer = {getRenderTarget: () => null, xr: {isPresenting: false}, getSize: (v) => v.set(high * 16 / 9, high),
        getPixelRatio: () => 1};
    return {
        avatar: avatar,
        from(metres, fov = 70, tall = 1080) {
            high = tall;
            const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.05, 100);
            camera.position.set(0, 1, metres);
            camera.updateMatrixWorld(true);
            for (let i = 0; i < 60; i++) {
                clock += 33;
                avatar.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
                avatar.update(clock);
                avatar.group.updateMatrixWorld(true);
                shown().forEach((o) => o.onBeforeRender(renderer, null, camera, o.geometry, o.material, null));
            }
            avatar.group.updateMatrixWorld(true);
        },
        triangles: () => shown().reduce((sum, o) => {
            const all = (o.geometry.index || o.geometry.attributes.position).count;
            return sum + Math.min(o.geometry.drawRange.count, all) / 3;
        }, 0),
        box() {
            const box = new THREE.Box3();
            const at = new THREE.Vector3();
            const bone = new THREE.Matrix4();
            shown().filter((o) => o.name === 'joined').forEach((o) => {
                o.skeleton.update();
                const {position, skinIndex} = o.geometry.attributes;
                for (let i = 0; i < o.geometry.drawRange.count; i++) {
                    const v = o.geometry.index.array[i];
                    bone.fromArray(o.skeleton.boneMatrices, skinIndex.getX(v) * 16);
                    box.expandByPoint(at.fromBufferAttribute(position, v).applyMatrix4(bone));
                }
            });
            return box;
        },
    };
};

test('from 12 m a few thousand triangles at most, whatever they wear, in the same outline; near by all of them', () => {
    Object.entries(LOOKS).forEach(([name, look]) => {
        const p = person(look);
        p.from(3);
        const near = p.triangles();
        assert.ok(near > 10000, `${name}: ${near} near by`);
        p.from(12);
        assert.ok(p.triangles() < MOST, `${name}: ${p.triangles()} triangles from 12 m`);
        const far = p.box();
        // The same moment, drawn fully: the outline within about a dot of the screen (a dot is some 12 mm there).
        p.avatar.setFull(true);
        p.avatar.group.updateMatrixWorld(true);
        const box = p.box();
        p.avatar.setFull(false);
        ['min', 'max'].forEach((end) => ['x', 'y'].forEach((axis) => {
            assert.ok(Math.abs(far[end][axis] - box[end][axis]) < 0.012, `${name}: ${end} ${axis} ${far[end][axis]}, not ${
                box[end][axis]}`);
        }));
        p.from(3);
        assert.equal(p.triangles(), near, `${name}: all of them again`);
        p.avatar.dispose();
    });
});

test('at the border they stay as they are, whichever way they came', () => {
    const p = person(LOOKS.child);
    p.from(9.5);
    assert.ok(p.triangles() > 8000, 'coming from near by: still full');
    p.from(10.5);
    assert.ok(p.triangles() < MOST);
    p.from(9.5);
    assert.ok(p.triangles() < MOST, 'coming from far away: still plain');
    p.from(8.5);
    assert.ok(p.triangles() > 8000);
    p.avatar.dispose();
});

test('whoever one talks to or hears, or looks at through a lens, is drawn fully; and so is one\'s own avatar', () => {
    const p = person(LOOKS.robe);
    p.avatar.setFull(true);
    p.from(12);
    assert.ok(p.triangles() > 8000, 'one talks to them');
    p.avatar.setFull(false);
    p.avatar.setSpeaking(0.5);
    p.from(12);
    assert.ok(p.triangles() > 8000, 'one hears them');
    p.avatar.setSpeaking(0);
    p.from(12, 12);
    assert.ok(p.triangles() > 8000, 'a lens brings them near');
    p.from(12);
    assert.ok(p.triangles() < MOST);
    p.from(6, 70, 400);
    assert.ok(p.triangles() < MOST, 'on a phone they look as small from 6 m');
    p.from(4.5, 70, 200);
    assert.ok(p.triangles() > 8000, 'never plain this near');
    p.avatar.dispose();
    const mine = person(LOOKS.robe, {mode: 'self', joined: false});
    mine.from(12);
    assert.ok(mine.triangles() > 8000, 'one\'s own');
    mine.avatar.dispose();
});

test('a ball made plain is closed, a ball still, and made of its own points; colours keep their border', async() => {
    const {thinning} = await import('../../runtime/builtin/amd/src/live/avatarplain-lazy.js');
    const ball = new THREE.SphereGeometry(0.2, 48, 32);
    const size = ball.index.count;
    const at = ball.attributes.position;
    // Its upper half another colour.
    const colour = new Float32Array(at.count * 3).map((none, i) => (at.getY(Math.floor(i / 3)) > 0.001 ? 1 : 0));
    ball.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    const next = thinning(ball, 0, size, new THREE.Matrix4().elements);
    let some = null;
    while (!some) {
        some = next();
    }
    assert.ok(some.length < size / 4, `${some.length / 3} of ${size / 3}`);
    const point = (v) => new THREE.Vector3().fromBufferAttribute(at, v);
    const edges = new Map();
    const key = (v) => point(v).toArray().map((x) => Math.round(x * 1e5)).join();
    for (let i = 0; i < some.length; i += 3) {
        const [a, b, c] = [some[i], some[i + 1], some[i + 2]];
        [[a, b], [b, c], [c, a]].forEach(([p, q]) => {
            const edge = [key(p), key(q)].sort().join('|');
            edges.set(edge, (edges.get(edge) || 0) + 1);
        });
        const middle = point(a).add(point(b)).add(point(c)).divideScalar(3);
        // The picture's seam, where it ends and begins again, runs where it ran.
        const across = [a, b, c].map((v) => ball.attributes.uv.getX(v));
        assert.ok(Math.max(...across) - Math.min(...across) < 0.5, `a triangle over the seam: ${across}`);
        assert.ok(middle.length() > 0.185, `${middle.length()} m from its middle`);
        if (new Set([a, b, c].map((v) => colour[v * 3])).size > 1) {
            assert.ok(Math.abs(middle.y) < 0.03, `a border at ${middle.y} m`);
        }
    }
    assert.ok(Array.from(edges.values()).every((n) => n === 2), 'no holes');
});

test('it is worked out a moment each frame while they are near, and once for two in the same clothes', async() => {
    const {PLAIN, plainRun, workOn} = await import('../../runtime/builtin/amd/src/live/avatarplain-lazy.js');
    const shape = () => new THREE.SphereGeometry(0.211, 40, 30);
    const m = new THREE.Matrix4().elements;
    const [one, two] = [shape(), shape()];
    const ask = (g) => plainRun(g, 0, g.index.count, m, 'cloth');
    // A clock that goes on by 1 ms whenever it is looked at.
    let ms = 1e7;
    const ticking = () => ms++;
    assert.equal(ask(one), null);
    let frames = 0;
    while (!ask(one)) {
        ms += 16;
        workOn(ticking);
        frames++;
        assert.ok(frames < 100);
    }
    assert.ok(frames > 2, `${frames} frames: not all at once`);
    assert.ok(PLAIN.spend <= 3);
    assert.equal(ask(two), ask(one), 'the second is there at once');
    // Another size of the same: its own.
    const big = plainRun(shape(), 0, one.index.count, new THREE.Matrix4().makeScale(2, 2, 2).elements, 'cloth');
    assert.equal(big, null);
});

test('buttons on a coat stay: each small piece keeps some of itself', async() => {
    const {thinning} = await import('../../runtime/builtin/amd/src/live/avatarplain-lazy.js');
    // Four buttons 16 mm wide in one geometry, 48 triangles each.
    const at = [];
    for (let i = 0; i < 4; i++) {
        const button = new THREE.SphereGeometry(0.008, 6, 5).scale(1, 1, 0.5).translate(0, i * 0.08, 0).toNonIndexed();
        at.push(...button.attributes.position.array);
    }
    const buttons = new THREE.BufferGeometry();
    buttons.setAttribute('position', new THREE.BufferAttribute(new Float32Array(at), 3));
    const next = thinning(buttons, 0, at.length / 3, new THREE.Matrix4().elements);
    let some = null;
    while (!some) {
        some = next();
    }
    const left = [0, 1, 2, 3].map((i) => some.filter((v) => Math.round(at[v * 3 + 1] / 0.08) === i).length / 3);
    assert.ok(left.every((n) => n >= 6 && n < 40), `${left} triangles of each`);
});
