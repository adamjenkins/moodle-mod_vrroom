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
 * Darkness in a room, and lamps that truly light it.
 *
 * What a room shows is often not lit when it is drawn: its light is painted on it. So the darkness is not a matter of lights here.
 * The last step of every material of the room is changed: what it would show is taken down, and what falls on it from the lamps
 * people carry is added in the surface's own colour. That holds for pictures, signs and screens as well as for walls and people.
 * The number of lamps is the same from the first picture on (LAMPS): nothing is built anew when somebody comes in.
 *
 * A room without darkness and without lamps never loads this.
 *
 * @module     vrroomruntime_builtin/darkness-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How many lamps truly light at once; the others only glow at the glass. */
export const LAMPS = 6;

/** @var {number} What is left of the room's own light at the darkest. */
const LEAST = 0.004;

/** @var {number} At the darkest one still sees shapes so near by (see SHINE): how light they are. */
const NEARBY = 0.045;

const DEG = Math.PI / 180;

/** @var {number} How far the soft edge of a beam goes beyond its bright middle. */
const EDGE = 1.8;

/** @var {number} How often (s) it is looked whether something new has come into the room. */
const LOOK_EVERY = 0.5;

/** @var {number} The side of the picture of what a lamp sees, for its shadows (pixels). */
const SHADE = 512;

/** Names of what belongs to the page more than to the room: the names and marks over people stay readable. */
const BRIGHT = ['label', 'marks', 'ring', 'handray', 'handpulse'];

const VERTEX = `
varying vec3 vrAt;
`;

// The view's own turn and place taken away again: that needs no more than a transposed matrix.
const VERTEX_AT = `
    vrAt = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);
`;

const SHINE = `
#define VR_LAMPS ${LAMPS}
varying vec3 vrAt;
uniform float vrNight;
uniform vec4 vrEyes;
uniform int vrLit;
uniform vec4 vrLampAt[VR_LAMPS];
uniform vec4 vrLampWay[VR_LAMPS];
uniform vec4 vrLampLight[VR_LAMPS];
uniform vec4 vrLampBack[VR_LAMPS];
#ifdef VR_SHADE
uniform sampler2D vrShade;
uniform mat4 vrShadeFrom;
uniform float vrShaded;
float vrOpen(vec3 at) {
    vec4 p = vrShadeFrom * vec4(at, 1.0);
    vec3 q = p.xyz / p.w * 0.5 + 0.5;
    float open = 0.0;
    vec2 one = vec2(0.75 / ${SHADE}.0, -0.75 / ${SHADE}.0);
    open += step(q.z - 0.0012, texture2D(vrShade, q.xy + one.xx).r);
    open += step(q.z - 0.0012, texture2D(vrShade, q.xy + one.xy).r);
    open += step(q.z - 0.0012, texture2D(vrShade, q.xy + one.yx).r);
    open += step(q.z - 0.0012, texture2D(vrShade, q.xy + one.yy).r);
    return mix(1.0, open * 0.25, vrShaded);
}
#endif
vec3 vrShine(vec3 n, float turned) {
    vec3 eye = vrEyes.xyz - vrAt;
    float near = dot(eye, eye);
    float facing = mix(0.7, 0.3 + 0.7 * max(dot(n, normalize(eye)), 0.0), turned);
    vec3 light = vec3(vrEyes.w * facing / (1.0 + near * near * 0.35));
    for (int i = 0; i < VR_LAMPS; i++) {
        if (i >= vrLit) {
            break;
        }
        vec3 to = vrLampAt[i].xyz - vrAt;
        float far = length(to);
        to /= max(far, 0.001);
        float along = dot(-to, vrLampWay[i].xyz);
        float edge = vrLampWay[i].w;
        if (along > edge && far < vrLampAt[i].w) {
            // The bright middle reaches as far as the angle of the lamp; the soft edge goes on beyond it.
            float in1 = (along - edge) / (vrLampLight[i].w - edge);
            float spot = smoothstep(0.0, 1.0, in1) * 0.35 + smoothstep(0.75, 1.15, in1) * 0.65;
            float fall = (1.0 - smoothstep(0.7, 1.0, far / vrLampAt[i].w)) / (1.0 + 0.045 * far * far);
            float lies = mix(0.8, 0.12 + 0.88 * max(dot(n, to), 0.0), turned);
            float open = 1.0;
            #ifdef VR_SHADE
            if (i == 0) {
                open = vrOpen(vrAt);
            }
            #endif
            light += vrLampLight[i].rgb * (spot * fall * lies * open);
        }
        vec3 back = vrLampBack[i].xyz - vrAt;
        float off = dot(back, back);
        light += vrLampLight[i].rgb * (vrLampBack[i].w * mix(0.6, 0.35 + 0.65 * max(dot(n, back / sqrt(off + 0.001)), 0.0), turned)
            / (1.0 + 1.1 * off));
    }
    return light;
}
// As an eye gets used to it: dark things are lit fully, and pale ones do not glare.
vec3 vrSoft(vec3 seen) {
    float most = max(seen.r, max(seen.g, seen.b));
    return seen * (0.95 * (1.0 - exp(-most / 0.95)) / max(most, 0.0001));
}
`;

/**
 * How much of the room's own light is left.
 *
 * @param {number} level 0 (as built) to 1 (almost nothing)
 * @returns {number} 1 to LEAST
 */
export const nightOf = (level) => {
    const left = 1 - Math.min(1, Math.max(0, level));
    return Math.max(LEAST, left * left * left * 0.6 + left * 0.4);
};

/**
 * The lamps that light when there are more than may: the visitor's own, then the nearest to them.
 *
 * @param {Object[]} lamps [{own, away (m)}]
 * @returns {Object[]} At most LAMPS of them; the same list when none is too many.
 */
export const lampsFirst = (lamps) => (lamps.length <= LAMPS ? lamps : lamps.slice()
    .sort((a, b) => (b.own ? 1 : 0) - (a.own ? 1 : 0) || a.away - b.away).slice(0, LAMPS));

/**
 * What the shader of a material becomes.
 *
 * @param {Object} shader {vertexShader, fragmentShader, uniforms}
 * @param {Object} uniforms Ours.
 * @param {Object} how {mesh (it has sides that face one way), shade}
 */
export const darken = (shader, uniforms, how) => {
    Object.assign(shader.uniforms, uniforms);
    if (shader.fragmentShader.includes('vrNight')) {
        // Copied from one that has it already.
        return;
    }
    const last = '#include <opaque_fragment>';
    if (!shader.fragmentShader.includes(last) || !shader.vertexShader.includes('#include <logdepthbuf_vertex>')) {
        // A sky, water: its own light, taken down.
        const at = shader.fragmentShader.includes('#include <tonemapping_fragment>')
            ? shader.fragmentShader.indexOf('#include <tonemapping_fragment>') : shader.fragmentShader.lastIndexOf('}');
        shader.fragmentShader = `uniform float vrNight;\n${shader.fragmentShader.slice(0, at)}\n\tgl_FragColor.rgb *= vrNight;\n${
            shader.fragmentShader.slice(at)}`;
        return;
    }
    shader.vertexShader = VERTEX + shader.vertexShader.replace('#include <logdepthbuf_vertex>',
        `#include <logdepthbuf_vertex>${VERTEX_AT}`);
    let normal = 'vec3(0.0, 1.0, 0.0), 0.0';
    if (how.mesh) {
        normal = shader.fragmentShader.includes('#include <normal_fragment_begin>') ? 'normal * mat3(viewMatrix), 1.0'
            : 'normalize(cross(dFdx(vrAt), dFdy(vrAt))), 1.0';
    }
    shader.fragmentShader = (how.shade ? '#define VR_SHADE\n' : '') + SHINE + shader.fragmentShader.replace(last,
        `${last}\n\tgl_FragColor.rgb = gl_FragColor.rgb * vrNight + vrSoft(diffuseColor.rgb * vrShine(${normal}))`
        + ' * (1.0 - 0.5 * vrNight);');
};

/**
 * @param {Object} THREE three.js namespace.
 * @param {Object} env {scene, renderer, reduced(), eyes(into) → the visitor's own in the world, walls() → meshes, shade (whether a
 *     lamp of this activity throws shadows)}
 * @returns {Object}
 */
export const createDarkness = (THREE, env) => {
    const four = () => Array.from({length: LAMPS}, () => new THREE.Vector4());
    const shared = {vrEyes: {value: new THREE.Vector4()}, vrLit: {value: 0}, vrLampAt: {value: four()}, vrLampWay: {value: four()},
        vrLampLight: {value: four()}, vrLampBack: {value: four()}};
    if (env.shade) {
        Object.assign(shared, {vrShade: {value: null}, vrShadeFrom: {value: new THREE.Matrix4()}, vrShaded: {value: 0}});
    }
    const night = {value: 1};
    const uniforms = {...shared, vrNight: night};
    const kinds = {
        room: uniforms,
        // What glows on in the dark.
        glow: {...shared, vrNight: {value: 1}},
        // The visitor's own figure, seen from outside: what they see near by is not light on themselves.
        self: {...uniforms, vrEyes: {value: new THREE.Vector4()}},
    };
    // Each material that is dealt with, and as what.
    const done = new WeakMap();
    let room = null;
    let glows = new Set();
    let level = 0;
    let from = 0;
    let to = 0;
    let since = 0;
    let lasts = 0;
    let clock = LOOK_EVERY;
    let known = -1;
    const eyes = new THREE.Vector3();
    const place = new THREE.Vector3();
    const ray = new THREE.Raycaster();
    // The sky and the fog are colours of the scene: what they were, and what is made of it.
    const seen = {sky: new THREE.Color(), skynow: new THREE.Color(-1, 0, 0), fog: new THREE.Color(),
        fognow: new THREE.Color(-1, 0, 0)};
    let eye = null;
    let target = null;
    let plain = null;

    const deal = (material, kind, mesh) => {
        done.set(material, kind);
        if (material.isShaderMaterial && !material.fragmentShader.includes('gl_FragColor')) {
            return;
        }
        // (A copy of one that is dealt with: what that one had before is wanted, not ours twice.)
        const old = material.onBeforeCompile && material.onBeforeCompile.vrroomDark;
        if (old && old.kind === kind) {
            return;
        }
        const {before, was} = old || {before: material.onBeforeCompile, was: material.customProgramCacheKey()};
        const how = {mesh: mesh, shade: !!env.shade};
        const own = kinds[kind];
        const hook = (shader, renderer) => {
            if (typeof before === 'function') {
                before.call(material, shader, renderer);
            }
            darken(shader, own, how);
        };
        hook.vrroomDark = {before: before, was: was, kind: kind};
        material.onBeforeCompile = hook;
        material.customProgramCacheKey = () => `${was}|vrdark${mesh ? 1 : 0}${how.shade ? 1 : 0}`;
        material.needsUpdate = true;
    };
    const dealWith = (node, kind) => {
        const mesh = node.isMesh === true;
        const one = (material) => {
            const now = glows.has(material.name) ? 'glow' : kind;
            if (!done.has(material)) {
                deal(material, now, mesh);
            } else if (done.get(material) !== now) {
                // The same paint on something that glows and on something that does not.
                const copy = material.clone();
                deal(copy, now, mesh);
                return copy;
            }
            return material;
        };
        if (Array.isArray(node.material)) {
            node.material.forEach((material, i) => {
                node.material[i] = one(material);
            });
        } else {
            node.material = one(node.material);
        }
    };
    const look = (node, kind) => {
        if (node.userData.vrroomBright || (BRIGHT.includes(node.name) && !node.userData.vrroomItem)) {
            return;
        }
        const now = (node.name && glows.has(node.name))
            || (node.userData.vrroomItem !== undefined && glows.has(String(node.userData.vrroomItem))) ? 'glow' : kind;
        if (node.material) {
            dealWith(node, now);
        }
        node.children.forEach((child) => look(child, now));
    };
    const lookAll = () => {
        if (room) {
            look(room, 'room');
            env.scene.children.filter((node) => node.userData.vrroomDims)
                .forEach((node) => look(node, node.userData.vrroomDims));
        }
    };

    const ease = (now) => {
        const share = lasts > 0 ? Math.min(1, (now - since) / lasts) : 1;
        level = from + (to - from) * share * share * (3 - 2 * share);
        night.value = nightOf(level);
        shared.vrEyes.value.w = NEARBY * level * level;
    };
    const paintSky = () => {
        const {background, fog} = env.scene;
        if (background && background.isColor) {
            if (!background.equals(seen.skynow)) {
                seen.sky.copy(background);
            }
            background.copy(seen.sky).multiplyScalar(night.value);
            seen.skynow.copy(background);
        } else {
            env.scene.backgroundIntensity = night.value;
        }
        if (fog) {
            if (!fog.color.equals(seen.fognow)) {
                seen.fog.copy(fog.color);
            }
            fog.color.copy(seen.fog).multiplyScalar(night.value);
            seen.fognow.copy(fog.color);
        }
    };

    // Where a beam falls: from there a little light goes back into the room.
    const throwBack = (lamp, now) => {
        if (now - (lamp.thrown || -1) < 0.12) {
            return;
        }
        lamp.thrown = now;
        ray.set(lamp.at, lamp.way);
        ray.near = 0.05;
        ray.far = lamp.far;
        const hit = ray.intersectObjects(env.walls(), false)[0];
        lamp.back = lamp.back || new THREE.Vector4();
        if (hit) {
            const off = Math.max(0, hit.distance - 0.25);
            lamp.back.set(...place.copy(lamp.way).multiplyScalar(off).add(lamp.at).toArray(),
                0.1 * (1 - hit.distance / lamp.far) + 0.015);
        } else {
            lamp.back.w = 0;
        }
    };
    const light = (lamps, now) => {
        lamps.forEach((lamp) => {
            lamp.away = lamp.at.distanceTo(eyes);
        });
        const lit = lampsFirst(lamps);
        shared.vrLit.value = lit.length;
        lit.forEach((lamp, i) => {
            throwBack(lamp, now);
            shared.vrLampAt.value[i].set(lamp.at.x, lamp.at.y, lamp.at.z, lamp.far);
            shared.vrLampWay.value[i].set(lamp.way.x, lamp.way.y, lamp.way.z, Math.cos(Math.min(85, lamp.angle * EDGE) * DEG));
            shared.vrLampLight.value[i].set(3.4 * lamp.shine, 3.2 * lamp.shine, 2.75 * lamp.shine, Math.cos(lamp.angle * DEG));
            shared.vrLampBack.value[i].copy(lamp.back);
        });
        return lit;
    };

    /**
     * What the visitor's own lamp sees, so that what is behind it stays dark.
     *
     * @param {Object} lamp
     */
    const shadeFrom = (lamp) => {
        if (!target) {
            target = new THREE.WebGLRenderTarget(SHADE, SHADE, {depthTexture: new THREE.DepthTexture(SHADE, SHADE)});
            eye = new THREE.PerspectiveCamera(40, 1, 0.2, 10);
            plain = new THREE.MeshBasicMaterial({colorWrite: false, side: THREE.DoubleSide});
            shared.vrShade.value = target.depthTexture;
        }
        const {renderer, scene} = env;
        eye.fov = Math.min(150, lamp.angle * EDGE * 2 + 2);
        eye.far = lamp.far;
        eye.updateProjectionMatrix();
        eye.position.copy(lamp.at);
        eye.lookAt(place.copy(lamp.at).add(lamp.way));
        eye.updateMatrixWorld(true);
        const kept = {xr: renderer.xr.enabled, to: renderer.getRenderTarget(), over: scene.overrideMaterial, sky: scene.background};
        renderer.xr.enabled = false;
        scene.overrideMaterial = plain;
        scene.background = null;
        shared.vrShade.value = null;
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, eye);
        renderer.setRenderTarget(kept.to);
        scene.overrideMaterial = kept.over;
        scene.background = kept.sky;
        renderer.xr.enabled = kept.xr;
        shared.vrShade.value = target.depthTexture;
        shared.vrShadeFrom.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    };

    return {
        /**
         * A room is there: before its first picture.
         *
         * @param {Object} root
         * @param {string[]} names Things, or parts and paints of the room's model, that glow on in the dark.
         * @param {number} dark How dark it is.
         */
        enter(root, names, dark) {
            room = root;
            glows = new Set(names);
            from = dark;
            to = dark;
            level = dark;
            lasts = 0;
            seen.skynow.setRGB(-1, 0, 0);
            seen.fognow.setRGB(-1, 0, 0);
            lookAll();
        },

        /**
         * It gets darker, or lighter.
         *
         * @param {number} dark 0 to 1
         * @param {number} seconds
         */
        turn(dark, seconds) {
            if (dark !== to) {
                from = level;
                to = dark;
                since = performance.now() / 1000;
                lasts = Math.max(0, seconds);
            }
        },

        /** @returns {number} How dark it is now, 0 to 1. */
        level: () => level,

        /**
         * Before each picture.
         *
         * @param {number} dt Seconds.
         * @param {Object[]} lamps [{at, way (of length 1), far, angle (degrees), shine (0 to 1), own, shadows}]; each the same
         *     object from picture to picture.
         */
        update(dt, lamps) {
            const now = performance.now() / 1000;
            clock += dt;
            const {geometries, textures} = env.renderer.info.memory;
            if (clock >= LOOK_EVERY || geometries + textures !== known) {
                clock = 0;
                known = geometries + textures;
                lookAll();
            }
            ease(now);
            env.eyes(eyes);
            shared.vrEyes.value.x = eyes.x;
            shared.vrEyes.value.y = eyes.y;
            shared.vrEyes.value.z = eyes.z;
            paintSky();
            const lit = light(lamps, now);
            if (env.shade) {
                const mine = lit[0] && lit[0].own && lit[0].shadows;
                shared.vrShaded.value = mine ? 1 : 0;
                if (mine) {
                    shadeFrom(lit[0]);
                }
            }
        },

        dispose() {
            room = null;
            if (target) {
                target.depthTexture.dispose();
                target.dispose();
                plain.dispose();
            }
        },
    };
};
