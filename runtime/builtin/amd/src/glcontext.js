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
 * One renderer for the page's canvas. The room draws on the page's canvas, which stays when the room stops (the list
 * view, then the room again). A new THREE.WebGLRenderer at each start, on the same GL context, left on the GPU what
 * renderer.dispose() does not delete: the four blank textures a renderer makes when it is built, and what it uploaded
 * for objects that outlive the room (the sprites' shared geometry, a geometry's morph texture). Each round trip to the
 * list view left 7 textures and 6 to 31 buffers that way (2026-12-15). So the renderer is kept with its canvas and
 * used again by the next start, with every setting a room may change put back as it was built (releaseRenderer()), so
 * a room starts as on a fresh page; the room's own GPU memory still goes with the room (its handle disposes its
 * geometries, materials and textures, and the renderer deletes theirs). Losing the context instead freed it all but
 * blocked the page for 14-16 s while the GPU finished the shaders still compiling.
 *
 * @module     vrroomruntime_builtin/glcontext
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {WeakMap} The renderer kept for each canvas. */
const renderers = new WeakMap();
/** @var {WeakMap} Each kept renderer's settings as it was built, by renderer. */
const fresh = new WeakMap();
/** @var {string[]} The plain settings a room may change. */
const PLAIN = ['outputColorSpace', 'toneMapping', 'toneMappingExposure', 'autoClear', 'autoClearColor', 'autoClearDepth',
    'autoClearStencil', 'sortObjects', 'localClippingEnabled', 'transmissionResolutionScale'];
/** @var {string[]} The shadow map's. */
const SHADOW = ['enabled', 'type', 'autoUpdate', 'needsUpdate'];

/**
 * A renderer's settings: everything a room may change that the next room must not inherit. (Tone mapping, exposure,
 * output colour space and foveation are set again by every start too, render.js configureRenderer(). So are the pixel
 * ratio and the size (startRenderer(), then the viewer's resize), which are not put back here: resizing the canvas waits
 * for the GPU, which blocked each switch to the list view for 1-5 s while shaders were still compiling.)
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} renderer THREE.WebGLRenderer.
 * @returns {Object}
 */
export const settingsOf = (THREE, renderer) => {
    const plain = {};
    PLAIN.filter((key) => key in renderer).forEach((key) => {
        plain[key] = renderer[key];
    });
    const shadow = {};
    SHADOW.forEach((key) => {
        shadow[key] = renderer.shadowMap[key];
    });
    const xr = renderer.xr || {};
    return {plain, shadow,
        clippingPlanes: (renderer.clippingPlanes || []).slice(),
        // A copy: three's own clear colour changes with every setClearColor().
        clearColor: renderer.getClearColor(new THREE.Color()).getHex(),
        clearAlpha: renderer.getClearAlpha(),
        infoAutoReset: renderer.info.autoReset,
        xrEnabled: !!xr.enabled,
    };
};

/**
 * Put a renderer's settings back.
 *
 * @param {Object} renderer THREE.WebGLRenderer.
 * @param {Object} settings From settingsOf().
 */
const restore = (renderer, settings) => {
    Object.entries(settings.plain).forEach(([key, value]) => {
        renderer[key] = value;
    });
    Object.entries(settings.shadow).forEach(([key, value]) => {
        renderer.shadowMap[key] = value;
    });
    renderer.clippingPlanes = settings.clippingPlanes.slice();
    renderer.setClearColor(settings.clearColor, settings.clearAlpha);
    renderer.info.autoReset = settings.infoAutoReset;
    renderer.info.reset();
    const xr = renderer.xr;
    if (xr && !xr.isPresenting) {
        xr.enabled = settings.xrEnabled;
        // The three.js default; xr.js chooses again at each session (local-floor, or local for AR).
        if (typeof xr.setReferenceSpaceType === 'function') {
            xr.setReferenceSpaceType('local-floor');
        }
    }
};

/**
 * The renderer for a canvas: the one it already has, or a new one.
 *
 * @param {Object} THREE three.js namespace.
 * @param {HTMLCanvasElement} canvas The page's canvas.
 * @returns {Object} THREE.WebGLRenderer
 */
export const rendererFor = (THREE, canvas) => {
    const kept = renderers.get(canvas);
    if (kept) {
        return kept;
    }
    const renderer = new THREE.WebGLRenderer({canvas: canvas, antialias: true});
    renderers.set(canvas, renderer);
    fresh.set(renderer, settingsOf(THREE, renderer));
    return renderer;
};

/**
 * A room's start: the canvas's renderer at the screen's pixel ratio (at most 2) and the canvas's size on the page.
 *
 * @param {Object} THREE three.js namespace.
 * @param {HTMLCanvasElement} canvas The page's canvas.
 * @param {number} devicepixelratio window.devicePixelRatio.
 * @returns {Object} THREE.WebGLRenderer
 */
export const startRenderer = (THREE, canvas, devicepixelratio) => {
    const renderer = rendererFor(THREE, canvas);
    renderer.setPixelRatio(Math.min(devicepixelratio || 1, 2));
    renderer.setSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight), false);
    return renderer;
};

/**
 * The room is done with the renderer: it stops drawing, nothing of the room's is left on it, and every setting is as
 * it was when the renderer was built, so the next room starts as on a fresh page.
 *
 * @param {Object} renderer THREE.WebGLRenderer.
 */
export const releaseRenderer = (renderer) => {
    renderer.setAnimationLoop(null);
    renderer.setRenderTarget(null);
    // The lists of what was drawn hold the room's objects.
    renderer.renderLists.dispose();
    if (fresh.has(renderer)) {
        restore(renderer, fresh.get(renderer));
    }
};
