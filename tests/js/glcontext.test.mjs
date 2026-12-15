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
 * The room started, stopped and started again on the page's canvas (the list view and back) does not add to what is on
 * the GPU. A counting stand-in for three.js's renderer behaves as the real one was measured to on the 5.3 site
 * (2026-12-15, dev-docs gpuleak-2026-12-15): it makes four blank textures when it is built, it uploads the sprites'
 * shared geometry once per renderer when it draws, and dispose() deletes neither; the room's own textures go when the
 * room disposes them. The room gets its renderer with glcontext.js rendererFor() and gives it back with
 * releaseRenderer(), as viewer.js does.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/glcontext.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {releaseRenderer, rendererFor, startRenderer} from '../../runtime/builtin/amd/src/glcontext.js';

/** A GL context that counts what is alive on it. */
class Context {
    constructor() {
        this.live = new Set();
    }
    make(what) {
        const object = {what};
        this.live.add(object);
        return object;
    }
    free(object) {
        this.live.delete(object);
    }
}

/** A canvas: one context for its life, as in a browser. */
class Canvas {
    constructor() {
        this.context = null;
        // Its size on the page.
        this.clientWidth = 800;
        this.clientHeight = 450;
    }
    getContext() {
        if (!this.context) {
            this.context = new Context();
        }
        return this.context;
    }
}

/** three.js's Vector2 and Color, as far as the renderer's getters use them. */
class Vector2 {
    set(x, y) {
        this.x = x;
        this.y = y;
        return this;
    }
}
class Color {
    copy(color) {
        this.hex = color.hex;
        return this;
    }
    getHex() {
        return this.hex;
    }
}

/** three.js's WebGLRenderer as far as the leak and its settings go (three r186's defaults). */
class Renderer {
    constructor({canvas}) {
        built.push(this);
        this.gl = canvas.getContext('webgl2');
        // WebGLState's blank 2D, cube, 3D and array textures: dispose() keeps them.
        this.state = ['2d', 'cube', '3d', 'array'].map((t) => this.gl.make(`blank ${t} texture`));
        this.renderLists = {dispose: () => null};
        this.loop = null;
        Object.assign(this, {outputColorSpace: 'srgb', toneMapping: 0, toneMappingExposure: 1, autoClear: true,
            autoClearColor: true, autoClearDepth: true, autoClearStencil: true, sortObjects: true,
            localClippingEnabled: false, transmissionResolutionScale: 1, clippingPlanes: []});
        this.shadowMap = {enabled: false, type: 1, autoUpdate: true, needsUpdate: false};
        this.info = {autoReset: true, render: {calls: 0}, reset() {
            this.render.calls = 0;
        }};
        this.xr = {enabled: false, isPresenting: false, space: 'local-floor', setReferenceSpaceType(value) {
            this.space = value;
        }};
        this.clear = {hex: 0x000000, alpha: 1};
        this.ratio = 1;
        this.size = {x: 300, y: 150};
    }
    getClearColor(target) {
        // As three: a copy of its own colour object, which setClearColor() changes in place.
        return target.copy(this.clear);
    }
    getClearAlpha() {
        return this.clear.alpha;
    }
    setClearColor(hex, alpha = 1) {
        this.clear.hex = hex;
        this.clear.alpha = alpha;
    }
    getPixelRatio() {
        return this.ratio;
    }
    setPixelRatio(ratio) {
        this.ratio = ratio;
    }
    getSize(target) {
        return target.set(this.size.x, this.size.y);
    }
    setSize(x, y) {
        this.size = {x, y};
    }
    /**
     * Every setting, for the test to compare.
     *
     * @returns {Object}
     */
    all() {
        const {gl, state, sprite, renderLists, loop, ...settings} = this;
        return JSON.parse(JSON.stringify({...settings, space: this.xr.space}));
    }
    setAnimationLoop(loop) {
        this.loop = loop;
    }
    setRenderTarget() {
        return null;
    }
    /**
     * Draw a room: the sprites' shared geometry (uploaded once by each renderer, never disposed: it is shared) and the
     * room's own texture.
     *
     * @param {Object[]} room The room's GPU objects.
     */
    render(room) {
        if (!this.sprite) {
            this.sprite = [1, 2, 3, 4].map(() => this.gl.make('sprite buffer'));
        }
        room.push(this.gl.make('room texture'));
    }
    dispose() {
        return null;
    }
}

/** @var {Renderer[]} Every renderer built. */
const built = [];
const THREE = {WebGLRenderer: Renderer, Vector2, Color};

test('the room started three times on the page\'s canvas holds no more on the GPU than after the first time', () => {
    built.length = 0;
    const canvas = new Canvas();
    const after = [];
    for (let start = 1; start <= 3; start++) {
        const renderer = rendererFor(THREE, canvas);
        renderer.setAnimationLoop(() => null);
        renderer.localClippingEnabled = true;
        const room = [];
        renderer.render(room);
        renderer.render(room);
        // The room's handle disposes its own; the renderer deletes their GPU copies.
        room.forEach((o) => renderer.gl.free(o));
        releaseRenderer(renderer);
        assert.equal(renderer.loop, null, `start ${start}: the renderer stops drawing`);
        assert.equal(renderer.localClippingEnabled, false, `start ${start}: no clipping left for the next room`);
        after.push(canvas.context.live.size);
    }
    assert.deepEqual(after, [after[0], after[0], after[0]], 'GPU objects after each stop');
    assert.equal(built.length, 1, 'one renderer for the canvas');
});

test('nothing but glcontext.js keeps the page\'s canvas past a start', () => {
    // Who reads the canvas looks it up when it needs it (region(root, 'vrroom-canvas')), or is built by the viewer for
    // one start and disposed by its stop (stagebar, coach, the role cards, keycapture...). Only the renderer is kept
    // with it, by glcontext.js; anything else kept on a long-lived object or in a module's scope would hold a stopped
    // room's state.
    const dir = new URL('../../runtime/builtin/amd/src/', import.meta.url);
    const kept = [];
    readdirSync(dir, {recursive: true}).filter((f) => f.endsWith('.js') && !f.startsWith('three')).forEach((file) => {
        readFileSync(new URL(file, dir), 'utf8').split('\n').forEach((line, i) => {
            const looks = /(region\([^)]*'vrroom-canvas'|querySelector\([^)]*vrroom-canvas)/.test(line);
            if (looks && (/^(const|let|var) /.test(line) || /this\.[A-Za-z_$]+\s*=/.test(line))) {
                kept.push(`${file}:${i + 1} ${line.trim()}`);
            }
        });
    });
    assert.deepEqual(kept, [], 'the canvas kept beyond a start');
});

test('a room that changes the renderer\'s settings leaves none to the next room, which starts as on a fresh page', () => {
    const canvas = new Canvas();
    const first = startRenderer(THREE, canvas, 1.5);
    // A room that sets them all: shadows, a clear colour, its own size and quality, clipping, XR, its own counters.
    first.outputColorSpace = 'srgb-linear';
    first.toneMapping = 7;
    first.toneMappingExposure = 1.6;
    first.autoClear = false;
    first.sortObjects = false;
    first.localClippingEnabled = true;
    first.clippingPlanes.push('a plane');
    first.transmissionResolutionScale = 0.5;
    Object.assign(first.shadowMap, {enabled: true, type: 2, autoUpdate: false, needsUpdate: true});
    first.setClearColor(0x336699, 0.5);
    // Its quality setting and an immersive session's size.
    first.setPixelRatio(2);
    first.setSize(1280, 720);
    first.info.autoReset = false;
    first.info.render.calls = 42;
    first.xr.enabled = true;
    first.xr.setReferenceSpaceType('local');
    releaseRenderer(first);
    // The next room, which sets none of them, sees what a room started on a fresh page has, size and ratio included.
    const second = startRenderer(THREE, canvas, 1.5);
    assert.equal(second, first, 'the same renderer');
    const onfresh = startRenderer(THREE, new Canvas(), 1.5);
    assert.notEqual(onfresh, first);
    assert.deepEqual(second.all(), onfresh.all());
});

test('giving the renderer back does not resize the canvas', () => {
    // A canvas resize waits for the GPU: putting back the size cost each switch to the list view 1-5 s on the 5.3 site,
    // with shaders still compiling (2026-12-15).
    const renderer = rendererFor(THREE, new Canvas());
    renderer.setPixelRatio(2);
    renderer.setSize(1280, 720);
    let resized = 0;
    renderer.setSize = () => resized++;
    renderer.setPixelRatio = () => resized++;
    releaseRenderer(renderer);
    assert.equal(resized, 0);
});

test('a room\'s instanced meshes give back their instance buffers when the room is disposed', async () => {
    // A model with an InstancedMesh (a courtyard's plants): three uploads its instance matrix and colours as buffers
    // of their own, and deletes them only on the mesh's own dispose(), not its geometry's or material's (three r186
    // WebGLObjects, onInstancedMeshDispose). The courtyard kept 25 of them per round trip (2026-12-15).
    const {disposeTree} = await import('../../runtime/builtin/amd/src/scenebuilder.js');
    const disposed = [];
    const node = (name, extra = {}) => ({name, children: [], ...extra,
        traverse(visit) {
            visit(this);
            this.children.forEach((child) => child.traverse(visit));
        }});
    const geometry = {dispose: () => disposed.push('geometry')};
    const material = {dispose: () => disposed.push('material')};
    const plants = node('plants', {isMesh: true, isInstancedMesh: true, geometry, material,
        dispose: () => disposed.push('instances')});
    const wall = node('wall', {isMesh: true, geometry: {dispose: () => disposed.push('wall geometry')}, material});
    const model = node('model');
    model.children.push(plants, wall);
    disposeTree(model);
    assert.ok(disposed.includes('instances'), `disposed: ${disposed.join(', ')}`);
    assert.ok(disposed.includes('wall geometry'));
});
