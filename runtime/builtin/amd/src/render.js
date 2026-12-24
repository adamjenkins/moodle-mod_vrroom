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
 * How the room is drawn: tone mapping, the environment map for reflections, a small glow (bloom)
 * pass and the picture quality switch. It also starts each room's life (loop animations, clocks and
 * ambient sound, see environment.js).
 *
 * Tone mapping is Khronos PBR Neutral at exposure 1.0 with sRGB output. The environment map is the
 * PMREM of a gradient sky, horizon and ground (from the room's env colours, else derived from its
 * sky colour, with a soft sun disc when given), or of the room's own equirectangular picture
 * (env: "env.jpg"). It lights and reflects (scene.environmentIntensity 0.5) and is never the background.
 *
 * The glow is drawn with plain three.js classes (three.js here has no EffectComposer): the room
 * into a half-float target, a bright pass (luminance above 0.85 after exposure) at half resolution,
 * a separable 9-tap blur (about 4 px), then a composite to the screen that applies the tone mapping.
 * In a headset (renderer.xr.isPresenting) and at low quality there is no glow and the room is drawn
 * straight to the screen or the XR framebuffer.
 *
 * Quality: auto, high or low, remembered in a cookie (Moodle clears localStorage at login). Auto is
 * low on phones and when the median frame time over 3 seconds is above 22 ms. Low has no glow and
 * a pixel ratio of 1.
 *
 * @module     vrroomruntime_builtin/render
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import Log from 'core/log';
import {isPhone, createRoomLife, createAmbient, roomFileUrl} from 'vrroomruntime_builtin/environment';
import {cullByFog} from 'vrroomruntime_builtin/fogcull';
import {prime, isPrimed, audioOutput} from 'vrroomruntime_builtin/sound';

/** Cookie holding the chosen quality. */
const QUALITY_COOKIE = 'vrroom_quality';

/** The quality settings. */
const QUALITIES = ['auto', 'high', 'low'];

/** How strongly the environment map lights and reflects. */
const ENV_INTENSITY = 0.5;

/** Glow: luminance threshold (linear, after exposure), strength. */
const BLOOM_THRESHOLD = 0.85;
const BLOOM_STRENGTH = 0.35;

/** Auto quality: the window of frames measured (s), the slowest median frame kept on high (ms). */
const MEASURE_WINDOW = 3;
const SLOW_FRAME = 22;

/** Auto quality: seconds after a start or a room change before frames count (shaders compiling). */
const MEASURE_SETTLE = 2;

/** Highest pixel ratio at high quality. */
const MAX_PIXEL_RATIO = 2;

/** Metal shinier than this gets this much roughness, so screens and metal are no mirrors. */
const SHINY_METAL = 0.6;
const MIN_ROUGHNESS = 0.2;

/** Seconds a cookie lasts: one year. */
const COOKIE_AGE = 31536000;

/**
 * Read a cookie.
 *
 * @param {string} name Name.
 * @returns {string|null}
 */
export const readCookie = (name) => {
    try {
        const found = document.cookie.split(';').map((part) => part.trim()).find((part) => part.indexOf(name + '=') === 0);
        return found ? decodeURIComponent(found.substring(name.length + 1)) : null;
    } catch (e) {
        return null;
    }
};

/**
 * Write a cookie for the whole site for a year.
 *
 * @param {string} name Name.
 * @param {string} value Value.
 */
export const writeCookie = (name, value) => {
    try {
        document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${COOKIE_AGE}; SameSite=Lax`;
    } catch (e) {
        // Not remembered: cookies blocked.
    }
};

/**
 * The chosen quality setting.
 *
 * @returns {string} 'auto', 'high' or 'low'
 */
const storedQuality = () => {
    const value = readCookie(QUALITY_COOKIE);
    return QUALITIES.includes(value) ? value : 'auto';
};

/**
 * Whether a scene has calm things that move (rods, counters): a dynamic item that is calm itself, or in a calm scene.
 *
 * @param {Object|null} doc The scene document.
 * @returns {boolean}
 */
export const hasCalmThings = (doc) => {
    // A scene's physical things are its interactables and props (physics.js hasPhysics()).
    const items = doc ? [doc.interactables, doc.props].filter(Array.isArray).flat() : [];
    const scenecalm = !!(doc && doc.physics && typeof doc.physics === 'object' && doc.physics.calm);
    return items.some((item) => {
        const p = item && item.physics && typeof item.physics === 'object' ? item.physics : null;
        return p !== null && p.body !== 'fixed' && (p.calm === undefined ? scenecalm : !!p.calm);
    });
};

/**
 * Fixed foveation in a headset: 0 renders the whole view at full resolution, 1 (three.js's default) the edges at
 * the lowest. At 1 thin, high-contrast lines at the edge of the view crawled as the head turned
 * (FLICKER-2026-11-23); a moderate value keeps most of the saving.
 */
export const XR_FOVEATION = 0.3;

/**
 * Set up a new renderer: Neutral tone mapping at exposure 1, sRGB output, moderate fixed foveation in a headset.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} renderer THREE.WebGLRenderer.
 */
export const configureRenderer = (THREE, renderer) => {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    if (renderer.xr && typeof renderer.xr.setFoveation === 'function') {
        renderer.xr.setFoveation(XR_FOVEATION);
    }
};

/**
 * Give shiny metal some roughness: screens and metal are not mirrors of the environment map.
 * Every other material stays as authored.
 *
 * @param {Object} root THREE.Object3D.
 */
export const tameMaterials = (root) => {
    if (!root) {
        return;
    }
    root.traverse((node) => {
        if (!node.material) {
            return;
        }
        (Array.isArray(node.material) ? node.material : [node.material]).forEach((m) => {
            if (m && typeof m.metalness === 'number' && typeof m.roughness === 'number' &&
                    m.metalness > SHINY_METAL && m.roughness < MIN_ROUGHNESS) {
                m.roughness = MIN_ROUGHNESS;
            }
        });
    });
};

/**
 * What the gradient of an environment map depends on (gradientOf()): two rooms with the same have the same map.
 *
 * @param {Object} env The scene's environment.
 * @returns {string}
 */
export const gradientKey = (env) => JSON.stringify([(env && env.sky) || null, (env && env.env) || null]);

/** @var {number} How long the shaders of the room just left are kept, in seconds: its successor's people come within them. */
const SHADERS_HELD = 15;

/**
 * Keep every shader there is now, also those whose last user goes: when a room is left its people go, and the next room's
 * people are drawn with the very same shaders, which would all be built again. They are counted as this material's, so
 * that three.js lets them go itself, as it is disposed of: a shader deleted any other way would still be handed out.
 *
 * @param {Object} renderer THREE.WebGLRenderer.
 * @param {Object} keeper A material of its own that renderer.compile() has seen.
 */
export const holdShaders = (renderer, keeper) => {
    const kept = renderer.properties.get(keeper).programs;
    renderer.info.programs.forEach((program) => {
        if (!kept.has(program.cacheKey)) {
            program.usedTimes++;
            kept.set(program.cacheKey, program);
        }
    });
};

/**
 * A "#rrggbb" colour, or null.
 *
 * @param {*} value Value.
 * @returns {string|null}
 */
const hex = (value) => (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null);

/**
 * The gradient of an environment map: the room's env colours, else derived from its sky colour.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} env The scene's environment.
 * @returns {Object} {sky, horizon, ground, sun: {color, direction}|null} (THREE.Color, THREE.Vector3)
 */
const gradientOf = (THREE, env) => {
    const e = env && typeof env === 'object' ? env : {};
    const given = e.env && typeof e.env === 'object' ? e.env : {};
    const base = new THREE.Color(hex(e.sky) || '#9aa6b2');
    const white = new THREE.Color('#ffffff');
    // A neutral studio: a bright top, a lighter horizon and a dark floor, tinted by the sky colour.
    const sky = hex(given.sky) ? new THREE.Color(given.sky) : base.clone().lerp(white, 0.55);
    const ground = hex(given.ground) ? new THREE.Color(given.ground) : base.clone().lerp(new THREE.Color('#3a3a3a'), 0.7);
    const horizon = hex(given.horizon) ? new THREE.Color(given.horizon) : sky.clone().lerp(white, 0.4).lerp(ground, 0.2);
    let sun = null;
    if (given.sun && typeof given.sun === 'object') {
        const d = Array.isArray(given.sun.direction) ? given.sun.direction.map(Number) : [];
        const direction = d.length === 3 && d.every(Number.isFinite)
            ? new THREE.Vector3(d[0], d[1], d[2]) : new THREE.Vector3(0.4, 0.8, 0.3);
        if (direction.lengthSq() < 1e-6) {
            direction.set(0.4, 0.8, 0.3);
        }
        // The direction towards the sun; one pointing down is taken as the way the light travels.
        if (direction.y < 0) {
            direction.negate();
        }
        sun = {color: new THREE.Color(hex(given.sun.color) || '#fff4e0'), direction: direction.normalize()};
    }
    return {sky, horizon, ground, sun};
};

/** Shaders of the gradient sphere the environment map is made from. */
const GRADIENT_VERTEX = `
varying vec3 vDir;
void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const GRADIENT_FRAGMENT = `
uniform vec3 sky;
uniform vec3 horizon;
uniform vec3 ground;
uniform vec3 sunColor;
uniform vec3 sunDir;
uniform float sunOn;
varying vec3 vDir;
void main() {
    vec3 d = normalize(vDir);
    vec3 c = d.y >= 0.0 ? mix(horizon, sky, pow(smoothstep(0.0, 1.0, d.y), 0.6))
        : mix(horizon, ground, smoothstep(0.0, 0.35, -d.y));
    float s = max(dot(d, sunDir), 0.0);
    c += sunOn * sunColor * (pow(s, 600.0) * 12.0 + pow(s, 24.0) * 0.35);
    gl_FragColor = vec4(c, 1.0);
}`;

/** Shaders of the glow passes (a full-screen triangle pair). */
const QUAD_VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
const BRIGHT_FRAGMENT = `
uniform sampler2D tInput;
uniform float threshold;
uniform float exposure;
varying vec2 vUv;
void main() {
    vec3 c = texture2D(tInput, vUv).rgb;
    float l = dot(c * exposure, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor = vec4(c * smoothstep(threshold, threshold + 0.2, l), 1.0);
}`;
const BLUR_FRAGMENT = `
uniform sampler2D tInput;
uniform vec2 direction;
varying vec2 vUv;
void main() {
    vec3 c = texture2D(tInput, vUv).rgb * 0.2270270;
    c += (texture2D(tInput, vUv + direction).rgb + texture2D(tInput, vUv - direction).rgb) * 0.1945946;
    c += (texture2D(tInput, vUv + direction * 2.0).rgb + texture2D(tInput, vUv - direction * 2.0).rgb) * 0.1216216;
    c += (texture2D(tInput, vUv + direction * 3.0).rgb + texture2D(tInput, vUv - direction * 3.0).rgb) * 0.0540541;
    c += (texture2D(tInput, vUv + direction * 4.0).rgb + texture2D(tInput, vUv - direction * 4.0).rgb) * 0.0162162;
    gl_FragColor = vec4(c, 1.0);
}`;
const COMPOSITE_FRAGMENT = `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float strength;
varying vec2 vUv;
void main() {
    gl_FragColor = vec4(texture2D(tScene, vUv).rgb + texture2D(tBloom, vUv).rgb * strength, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

/**
 * The glow pass: render targets, the passes' materials and the full-screen quad.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} renderer THREE.WebGLRenderer.
 * @returns {Object|null} {render(scene, camera), dispose()}, or null when the GPU cannot hold half floats
 */
const createBloom = (THREE, renderer) => {
    const ext = renderer.extensions;
    if (!ext || !(ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float'))) {
        return null;
    }
    const size = new THREE.Vector2();
    const scenetarget = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4});
    const half = () => new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false});
    const bright = half();
    const blurx = half();
    const blury = half();
    const pass = (fragment, uniforms, tonemapped) => {
        const material = new THREE.ShaderMaterial({
            uniforms: uniforms,
            vertexShader: QUAD_VERTEX,
            fragmentShader: fragment,
            depthTest: false,
            depthWrite: false,
        });
        material.toneMapped = tonemapped;
        return material;
    };
    const brightpass = pass(BRIGHT_FRAGMENT, {tInput: {value: null}, threshold: {value: BLOOM_THRESHOLD},
        exposure: {value: 1}}, false);
    const blurpass = pass(BLUR_FRAGMENT, {tInput: {value: null}, direction: {value: new THREE.Vector2()}}, false);
    const compositepass = pass(COMPOSITE_FRAGMENT, {tScene: {value: null}, tBloom: {value: null},
        strength: {value: BLOOM_STRENGTH}}, true);
    const quadscene = new THREE.Scene();
    const quadcamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), brightpass);
    quad.frustumCulled = false;
    quadscene.add(quad);
    let width = 0;
    let height = 0;

    /**
     * Draw a full-screen pass into a target (null: the screen).
     *
     * @param {Object} material The pass.
     * @param {Object|null} target THREE.WebGLRenderTarget.
     */
    const draw = (material, target) => {
        quad.material = material;
        renderer.setRenderTarget(target);
        renderer.render(quadscene, quadcamera);
    };

    return {
        /**
         * Draw a frame with the glow.
         *
         * @param {Object} scene THREE.Scene.
         * @param {Object} camera THREE.Camera.
         */
        render(scene, camera) {
            renderer.getDrawingBufferSize(size);
            if (size.x !== width || size.y !== height) {
                width = size.x;
                height = size.y;
                const hw = Math.max(1, Math.floor(width / 2));
                const hh = Math.max(1, Math.floor(height / 2));
                scenetarget.setSize(width, height);
                [bright, blurx, blury].forEach((t) => t.setSize(hw, hh));
            }
            const previous = renderer.getRenderTarget();
            renderer.setRenderTarget(scenetarget);
            renderer.render(scene, camera);
            brightpass.uniforms.tInput.value = scenetarget.texture;
            brightpass.uniforms.exposure.value = renderer.toneMappingExposure;
            draw(brightpass, bright);
            blurpass.uniforms.tInput.value = bright.texture;
            blurpass.uniforms.direction.value.set(1 / bright.width, 0);
            draw(blurpass, blurx);
            blurpass.uniforms.tInput.value = blurx.texture;
            blurpass.uniforms.direction.value.set(0, 1 / blurx.height);
            draw(blurpass, blury);
            compositepass.uniforms.tScene.value = scenetarget.texture;
            compositepass.uniforms.tBloom.value = blury.texture;
            draw(compositepass, null);
            renderer.setRenderTarget(previous);
        },

        /** @returns {Object} The target the room is drawn into. */
        target: () => scenetarget,

        /** Release the targets and materials. */
        dispose() {
            [scenetarget, bright, blurx, blury].forEach((t) => t.dispose());
            [brightpass, blurpass, compositepass].forEach((m) => m.dispose());
            quad.geometry.dispose();
        },
    };
};

/**
 * The drawing of a room: environment map, glow, quality, and the room's life.
 *
 * Options: root (the VR room root: holds the quality select data-action="vrroom-quality"), stage
 * (the element whose first click or key starts the ambient sound), isPanorama() (a 360° photo room
 * is drawn without glow), reduced() (less movement is asked for: the room's loops stand still).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} renderer THREE.WebGLRenderer (configureRenderer() already applied).
 * @param {Object} scene The room's THREE.Scene.
 * @param {Object} [options] Options.
 * @returns {Object} {setRoom(handle, doc), update(dt), render(scene, camera), getQuality(), setQuality(q),
 *     isLow(), bindQualityControl(select), door(clip, how ('close', 'open', 'shut' or 'rest'), seconds),
 *     setMoodEnvironment(env), dispose()}
 */
export const createRenderPipeline = (THREE, renderer, scene, options = {}) => {
    const isPanorama = typeof options.isPanorama === 'function' ? options.isPanorama : () => false;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const textureloader = new THREE.TextureLoader();
    let envtarget = null;
    // The gradient sphere an environment map is made from: {scene, sphere}.
    let gradient = null;
    // The environment map of the next room, made ahead: {key, target}, or null.
    let readymap = null;
    const dropReady = () => {
        if (readymap) {
            readymap.target.dispose();
            readymap = null;
        }
    };
    // The shaders held since the last change of room (holdShaders()): {keeper, left (seconds)}, or null.
    let shaders = null;
    const releaseShaders = () => {
        if (shaders) {
            shaders.keeper.dispose();
            shaders = null;
        }
    };
    let roomtoken = 0;
    // The room's environment, and the time of day's own environment colours drawn in its place (daylight.js), if any.
    let roomenv = null;
    let moodenv = null;
    let life = null;
    let ambient = null;
    let bloom = null;
    let bloomfailed = false;
    let quality = storedQuality();
    // Auto quality turned low by slow frames (stays low in this page).
    let slow = false;
    let samples = [];
    let measured = 0;
    let settle = MEASURE_SETTLE;
    let disposed = false;
    let ratio = null;

    scene.environmentIntensity = ENV_INTENSITY;
    const uncull = cullByFog(THREE, scene);

    const phone = isPhone();

    /**
     * Whether the room is drawn at low quality now.
     *
     * @returns {boolean}
     */
    const isLow = () => quality === 'low' || (quality === 'auto' && (slow || phone));

    // Whether the room has calm things (rods, counters): a phone on auto then draws it at its own pixel ratio, so a 1 cm
    // rod is not a few pixels across (REVIEW-rods-readiness C.9); the glow stays off on a phone either way (isLow()).
    let sharp = false;

    /**
     * The pixel ratio of the quality: 1 when low, on a slow device, or on a phone in a room with nothing calm.
     *
     * @returns {number}
     */
    const pixelRatio = () => {
        if (quality === 'low' || (quality === 'auto' && (slow || (phone && !sharp)))) {
            return 1;
        }
        return Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
    };

    /** Apply the pixel ratio of the quality (not while in a headset). */
    const applyPixelRatio = () => {
        if (renderer.xr && renderer.xr.isPresenting) {
            return;
        }
        const wanted = pixelRatio();
        if (wanted !== ratio) {
            ratio = wanted;
            renderer.setPixelRatio(wanted);
        }
    };

    /**
     * Use a new environment map (the old one is released).
     *
     * @param {Object|null} target PMREM render target.
     * @param {number} token The room it was made for.
     */
    const useEnvironment = (target, token) => {
        if (disposed || token !== roomtoken) {
            if (target) {
                target.dispose();
            }
            return;
        }
        if (envtarget) {
            envtarget.dispose();
        }
        envtarget = target;
        scene.environment = target ? target.texture : null;
    };

    /**
     * The PMREM of a gradient sphere.
     *
     * @param {Object} env The scene's environment.
     * @returns {Object} the PMREM render target
     */
    const gradientEnvironment = (env) => {
        const key = gradientKey(env);
        if (readymap && readymap.key === key) {
            const ready = readymap.target;
            readymap = null;
            return ready;
        }
        const g = gradientOf(THREE, env);
        if (!gradient) {
            // Kept for every room: letting it go would let its shader go too, to be built again in the next room.
            const material = new THREE.ShaderMaterial({
                uniforms: {sky: {value: null}, horizon: {value: null}, ground: {value: null}, sunColor: {value: null},
                    sunDir: {value: null}, sunOn: {value: 0}},
                vertexShader: GRADIENT_VERTEX,
                fragmentShader: GRADIENT_FRAGMENT,
                side: THREE.BackSide,
                depthWrite: false,
            });
            gradient = {scene: new THREE.Scene(), sphere: new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), material)};
            gradient.scene.add(gradient.sphere);
        }
        const uniforms = gradient.sphere.material.uniforms;
        uniforms.sky.value = g.sky;
        uniforms.horizon.value = g.horizon;
        uniforms.ground.value = g.ground;
        uniforms.sunColor.value = g.sun ? g.sun.color : new THREE.Color(0);
        uniforms.sunDir.value = g.sun ? g.sun.direction : new THREE.Vector3(0, 1, 0);
        uniforms.sunOn.value = g.sun ? 1 : 0;
        const target = pmrem.fromScene(gradient.scene, 0.02);
        return target;
    };

    /**
     * Make the environment map of a room: its picture (env: "env.jpg"), else a gradient.
     *
     * @param {Object} env The scene's environment.
     * @param {number} token The room.
     */
    const buildEnvironmentMap = (env, token) => {
        const e = env && typeof env === 'object' ? env : {};
        const url = typeof e.env === 'string' && e.env !== '' ? roomFileUrl(e, e.env) : null;
        try {
            useEnvironment(gradientEnvironment(e), token);
        } catch (error) {
            Log.debug(error);
        }
        if (!url) {
            return;
        }
        textureloader.loadAsync(url).then((texture) => {
            if (disposed || token !== roomtoken) {
                texture.dispose();
                return undefined;
            }
            texture.mapping = THREE.EquirectangularReflectionMapping;
            texture.colorSpace = THREE.SRGBColorSpace;
            const target = pmrem.fromEquirectangular(texture);
            texture.dispose();
            useEnvironment(target, token);
            return undefined;
        }).catch((error) => {
            // The gradient stays.
            Log.debug(error);
        });
    };

    /**
     * Choose the quality and remember it.
     *
     * @param {string} value 'auto', 'high' or 'low'.
     */
    const setQuality = (value) => {
        if (!QUALITIES.includes(value)) {
            return;
        }
        quality = value;
        slow = false;
        samples = [];
        measured = 0;
        settle = MEASURE_SETTLE;
        writeCookie(QUALITY_COOKIE, value);
        applyPixelRatio();
    };

    /**
     * Pick up the quality select of the settings panel.
     *
     * @param {HTMLElement|null} select The select (data-action="vrroom-quality").
     * @returns {Function} Stops listening.
     */
    const bindQualityControl = (select) => {
        if (!select) {
            return () => null;
        }
        select.value = quality;
        const onChange = () => {
            setQuality(select.value);
        };
        select.addEventListener('change', onChange);
        return () => select.removeEventListener('change', onChange);
    };

    const unbindquality = bindQualityControl(options.root ? options.root.querySelector('[data-action="vrroom-quality"]') : null);
    applyPixelRatio();

    /**
     * Measure a frame for auto quality.
     *
     * @param {number} dt Seconds.
     */
    const measure = (dt) => {
        if (quality !== 'auto' || slow || phone || (renderer.xr && renderer.xr.isPresenting)) {
            return;
        }
        if (settle > 0) {
            settle -= dt;
            return;
        }
        samples.push(dt * 1000);
        measured += dt;
        if (measured < MEASURE_WINDOW) {
            return;
        }
        const sorted = samples.slice().sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        samples = [];
        measured = 0;
        if (median > SLOW_FRAME) {
            slow = true;
            applyPixelRatio();
        }
    };

    return {
        /**
         * Draw the environment map of a time of day (its env colours), or the room's own again (null).
         *
         * @param {Object|null} env A mood's env {sky, ground, horizon?, sun?}, or null.
         */
        setMoodEnvironment(env) {
            if (env === moodenv) {
                return;
            }
            moodenv = env;
            if (env) {
                try {
                    useEnvironment(gradientEnvironment({env: env}), roomtoken);
                } catch (error) {
                    Log.debug(error);
                }
            } else {
                buildEnvironmentMap(roomenv, roomtoken);
            }
        },

        /**
         * Start drawing a room: its environment map, tamed metal, loop animations, clocks and sound.
         *
         * @param {Object} handle The room handle (buildScene).
         * @param {Object} doc The scene document.
         */
        setRoom(handle, doc) {
            roomtoken++;
            const token = roomtoken;
            const env = (doc && doc.environment) || {};
            if (life) {
                life.dispose();
                life = null;
            }
            if (ambient) {
                ambient.dispose();
                ambient = null;
            }
            settle = MEASURE_SETTLE;
            sharp = hasCalmThings(doc);
            applyPixelRatio();
            roomenv = env;
            moodenv = null;
            buildEnvironmentMap(env, token);
            tameMaterials(handle.root);
            Promise.resolve(handle.ready).then(() => {
                if (token === roomtoken) {
                    tameMaterials(handle.root);
                }
                return undefined;
            }).catch(() => null);
            try {
                life = createRoomLife(THREE, handle.environment, options.reduced);
            } catch (error) {
                Log.debug(error);
            }
            const def = env.ambient && typeof env.ambient === 'object' ? env.ambient : null;
            const src = def && typeof def.src === 'string' && def.src !== '' ? def.src : null;
            let url = src ? roomFileUrl(env, src) : null;
            if (def && typeof def.url === 'string' && def.url !== '') {
                url = def.url;
            }
            if (url) {
                const gain = Number(def.gain);
                ambient = createAmbient(url, Number.isFinite(gain) ? Math.max(0, Math.min(1, gain)) : 0.35, {
                    target: options.stage || null,
                    sound: {prime, isPrimed, audioOutput},
                });
            }
        },

        /**
         * Each frame: the room's life and the frame clock of auto quality.
         *
         * @param {number} dt Seconds since the last frame.
         */
        update(dt) {
            if (life) {
                life.update(dt);
            }
            if (shaders) {
                shaders.left -= dt;
                if (shaders.left <= 0) {
                    releaseShaders();
                }
            }
            measure(dt);
        },

        /**
         * Move one of the room's doors (its clip, the room's doors entry): createRoomLife's door().
         *
         * @param {string} clip The clip's name ("door:front").
         * @param {string} how 'close', 'open', 'shut' or 'rest'.
         * @param {number} seconds How long it takes.
         * @returns {boolean} whether the room has that clip
         */
        door(clip, how, seconds) {
            return life ? life.door(clip, how, seconds) : false;
        },

        /**
         * Draw a frame: with the glow at high quality, straight to the screen otherwise and in XR.
         *
         * @param {Object} scene THREE.Scene.
         * @param {Object} camera THREE.Camera.
         */
        render(scene, camera) {
            const xr = renderer.xr && renderer.xr.isPresenting;
            if (xr || isLow() || isPanorama() || bloomfailed) {
                renderer.render(scene, camera);
                return;
            }
            if (!bloom) {
                bloom = createBloom(THREE, renderer);
                if (!bloom) {
                    bloomfailed = true;
                    renderer.render(scene, camera);
                    return;
                }
            }
            try {
                bloom.render(scene, camera);
            } catch (error) {
                Log.debug(error);
                bloomfailed = true;
                renderer.setRenderTarget(null);
                renderer.render(scene, camera);
            }
        },

        /**
         * Make the environment map of a room that is not shown yet. The room is drawn with this one when it comes.
         *
         * @param {Object} env A room's environment, or {env: a mood's env}.
         * @returns {Object} THREE.Texture.
         */
        prepareEnvironment(env) {
            dropReady();
            const target = gradientEnvironment(env);
            readymap = {key: gradientKey(env), target: target};
            return target.texture;
        },

        /** That room does not come. */
        dropEnvironment: dropReady,

        /** The visitor leaves the room: what it was drawn with is kept until the next one is drawn (holdShaders()). */
        leaveRoom() {
            const before = shaders;
            shaders = null;
            if (gradient && envtarget) {
                // Drawn as the gradient sphere is, so that no shader is built for it.
                const keeper = gradient.sphere.material.clone();
                const previous = renderer.getRenderTarget();
                renderer.setRenderTarget(envtarget);
                renderer.compile(new THREE.Mesh(gradient.sphere.geometry, keeper), new THREE.PerspectiveCamera(), gradient.scene);
                renderer.setRenderTarget(previous);
                holdShaders(renderer, keeper);
                shaders = {keeper: keeper, left: SHADERS_HELD};
            }
            if (before) {
                before.keeper.dispose();
            }
        },

        /**
         * Do something with the target set that a room is drawn into: a shader is built for the target it draws to.
         *
         * @param {Function} fn
         * @param {boolean} panorama Whether that room is a 360° photo.
         */
        asDrawn(fn, panorama) {
            const straight = (renderer.xr && renderer.xr.isPresenting) || isLow() || panorama || bloomfailed || !bloom;
            const previous = renderer.getRenderTarget();
            if (!straight) {
                renderer.setRenderTarget(bloom.target());
            }
            try {
                fn();
            } finally {
                if (!straight) {
                    renderer.setRenderTarget(previous);
                }
            }
        },

        /**
         * The chosen quality.
         *
         * @returns {string} 'auto', 'high' or 'low'
         */
        getQuality() {
            return quality;
        },

        setQuality: setQuality,

        isLow: isLow,

        // Another quality select (bindQualityControl(select) → unbind function); the settings panel's is bound already.
        bindQualityControl: bindQualityControl,

        /**
         * Lower the room's ambient sound while a voice I hear is speaking (environment.js duckLevel).
         *
         * @param {boolean} on Whether to duck.
         */
        duck(on) {
            if (ambient) {
                ambient.duck(on);
            }
        },

        /** Release the maps, targets, sound and listeners. */
        dispose() {
            disposed = true;
            unbindquality();
            uncull();
            if (life) {
                life.dispose();
                life = null;
            }
            if (ambient) {
                ambient.dispose();
                ambient = null;
            }
            if (bloom) {
                bloom.dispose();
                bloom = null;
            }
            if (envtarget) {
                envtarget.dispose();
                envtarget = null;
            }
            scene.environment = null;
            releaseShaders();
            dropReady();
            if (gradient) {
                gradient.sphere.geometry.dispose();
                gradient.sphere.material.dispose();
                gradient = null;
            }
            pmrem.dispose();
        },
    };
};
