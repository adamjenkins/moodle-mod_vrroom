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
 * Falling weather (DESIGN-weather-moods.md): rain, snow, autumn leaves, a few winter flakes or spring petals, a storm's
 * rain, and mist, sand and ash on the wind, in the
 * box a room declares for its weather (contract C5). The look of the weather (fog, tint, dimmer light) is
 * daylight.js's withWeather(); this module only lets things fall.
 *
 * Cheap on a headset: one draw call per weather (THREE.LineSegments for rain, THREE.Points for snow and leaves), a fixed
 * buffer filled once, and the fall worked out in the vertex shader from one time uniform, so nothing is done on the CPU
 * per frame but setting that number. No textures, no shadows, no depth writes. In a headset only half the buffer is
 * drawn. With reduced motion nothing falls at all (the room still looks rainy: daylight.js keeps the fog and tint).
 *
 * @module     vrroomruntime_builtin/weather
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {Object} Each kind of falling weather: how many on a screen, how fast (m/s), drift (m), size, colour, opacity. */
export const KINDS = {
    rain: {count: 1500, speed: 9, drift: 0.05, size: 0.35, color: '#b4bcc8', opacity: 0.45},
    snow: {count: 2400, speed: 0.6, drift: 0.6, size: 0.12, color: '#ffffff', opacity: 0.95},
    autumn: {count: 300, speed: 0.7, drift: 1.2, size: 0.14, color: '#c46a2b', opacity: 1},
    // The seasons (2026-12-15): winter is a still day with a few flakes (a tenth of snow), spring a few drifting petals
    // (half of autumn's leaves). Summer has nothing falling: no kind, so a box given there is ignored.
    winter: {count: 240, speed: 0.5, drift: 0.5, size: 0.1, color: '#ffffff', opacity: 0.9},
    spring: {count: 150, speed: 0.45, drift: 1.4, size: 0.1, color: '#f4c6d6', opacity: 1},
    // What a wind carries (wind: m/s to the east and south): a storm's slanting rain, slow banks of mist, sand and ash.
    storm: {count: 1800, speed: 10, drift: 0.05, size: 0.4, color: '#a4adba', opacity: 0.5, wind: [3, 1]},
    mist: {count: 70, speed: 0.02, drift: 0.8, size: 5, color: '#dfe5e8', opacity: 0.09, wind: [0.25, 0.1]},
    sand: {count: 3000, speed: 0.15, drift: 0.3, size: 0.06, color: '#d8b878', opacity: 0.8, wind: [5, 1.5]},
    ash: {count: 1200, speed: 0.3, drift: 0.8, size: 0.09, color: '#6f6a66', opacity: 0.9, wind: [0.3, 0]},
};

/** @var {string[]} The kinds that fall as streaks (two vertices each). */
const STREAKS = ['rain', 'storm'];

/** @var {number} The most keep-out boxes (shelters, tents) a weather may have. */
export const MAX_KEEPOUT = 8;

/** @var {number} The share of the buffer drawn in a headset. */
export const HEADSET_SHARE = 0.5;

/** @var {string[]} What is one plain colour, and so may be lost before air of about the same: made lighter or darker there. */
const PLAIN = ['rain', 'snow', 'winter', 'storm'];

/** @var {number} How much it must change the picture to be left as it is, and how much it does once changed (of 1). */
const SEEN = 20 / 255;
const CLEAR = 30 / 255;

/** @var {number} How much of the way to another colour is left after a second. */
const SLOW = 0.1;

/**
 * How much something falling changes the picture before some air: the least of the two ways the viewer draws, straight onto the
 * page and through its glow (render.js), where the colours are added up as light.
 *
 * @param {number[]} drop its colour, as light (r, g, b)
 * @param {number} opacity
 * @param {number[]} air the colour behind, as light
 * @returns {number} 0 to 1
 */
const contrastOf = (drop, opacity, air) => {
    const show = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
    const weigh = (change) => Math.abs(0.2126 * change(0) + 0.7152 * change(1) + 0.0722 * change(2));
    return Math.min(weigh((i) => (drop[i] - show(air[i])) * opacity),
        weigh((i) => show(air[i] + (drop[i] - air[i]) * opacity) - show(air[i])));
};

/**
 * The colour of what falls before some air: its own where that is seen, else as little lighter or darker as it takes.
 *
 * @param {number[]} own its own colour, as light (r, g, b)
 * @param {number} opacity
 * @param {number[]|null} air the colour behind, as light
 * @returns {number[]}
 */
export const seenColour = (own, opacity, air) => {
    if (!air || contrastOf(own, opacity, air) >= SEEN) {
        return own;
    }
    let best = own;
    for (let step = 1; step <= 50; step++) {
        const tries = [1, 0].map((end) => own.map((v) => v + (end - v) * step / 50));
        best = tries.concat([best]).reduce((a, b) => (contrastOf(b, opacity, air) > contrastOf(a, opacity, air) ? b : a));
        if (contrastOf(best, opacity, air) >= CLEAR) {
            break;
        }
    }
    return best;
};

/**
 * How many fall: the kind's budget, half of it in a headset, none with reduced motion.
 *
 * @param {string} kind One of KINDS.
 * @param {boolean} headset In a WebXR session.
 * @param {boolean} reduced Reduced motion.
 * @returns {number}
 */
export const countFor = (kind, headset, reduced) => {
    const def = KINDS[kind];
    if (!def || reduced) {
        return 0;
    }
    return headset ? Math.floor(def.count * HEADSET_SHARE) : def.count;
};

/**
 * A small seeded random generator (the same weather every time: no flicker between loads, testable).
 *
 * @param {number} seed
 * @returns {function(): number} 0..1
 */
const seeded = (seed) => {
    let n = 0;
    return () => {
        n += 1;
        // A sine hash: the same numbers for the same seed, spread evenly enough for falling weather.
        const x = Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453;
        return x - Math.floor(x);
    };
};

/**
 * The fixed buffers of a weather: start points inside the unit box, a seed each, and for streaks a tail flag (each streak
 * is two vertices).
 *
 * @param {string} kind One of KINDS.
 * @param {number} count How many.
 * @returns {Object} {position: Float32Array, seed: Float32Array, tail: Float32Array, vertices}
 */
export const buffersOf = (kind, count) => {
    const per = STREAKS.includes(kind) ? 2 : 1;
    const random = seeded(count * 31 + kind.length);
    const position = new Float32Array(count * per * 3);
    const seed = new Float32Array(count * per);
    const tail = new Float32Array(count * per);
    for (let i = 0; i < count; i++) {
        const x = random();
        const y = random();
        const z = random();
        const s = random();
        for (let j = 0; j < per; j++) {
            const v = i * per + j;
            position.set([x, y, z], v * 3);
            seed[v] = s;
            tail[v] = j;
        }
    }
    return {position: position, seed: seed, tail: tail, vertices: count * per};
};

const VERTEX = `
uniform float time;
uniform vec3 boxmin;
uniform vec3 boxsize;
uniform float speed;
uniform float drift;
uniform vec2 wind;
uniform float size;
uniform vec3 keepmin[KEEPOUT];
uniform vec3 keepmax[KEEPOUT];
uniform int keepcount;
attribute float seed;
attribute float tail;
varying float vseed;
varying float vfar;
void main() {
    float fall = speed * (0.8 + 0.4 * seed);
    // Each point keeps its place in the room as the box moves with the walker: wrapped into the box in room metres.
    vec3 at = position * boxsize + vec3(drift * sin(time * (0.7 + seed) + seed * 6.2831), -time * fall,
        drift * cos(time * 0.9 + seed * 9.0)) + vec3(wind.x, 0.0, wind.y) * time * (0.8 + 0.4 * seed);
    vec3 p = boxmin + mod(at - boxmin, boxsize);
    // A streak leans the way it falls.
    p += tail * size * vec3(-wind.x / speed, 1.0, -wind.y / speed);
    for (int i = 0; i < KEEPOUT; i++) {
        if (i < keepcount && all(greaterThan(p, keepmin[i])) && all(lessThan(p, keepmax[i]))) {
            // Under a roof: put behind the camera's far plane (not drawn).
            gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
            return;
        }
    }
    vseed = seed;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vfar = -mv.z;
    gl_PointSize = min(size * 300.0 / max(0.5, vfar), 400.0);
    #ifdef GRAINS
    // One right before the eyes is a grain still, not a ball.
    gl_PointSize = min(gl_PointSize, 6.0);
    #endif
}`;

const FRAGMENT = `
uniform vec3 color;
uniform float opacity;
varying float vseed;
varying float vfar;
void main() {
#ifdef ROUND
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) {
        discard;
    }
#endif
#ifdef SOFT
    // A bank of mist has no edge, and is not there right before the eyes.
    gl_FragColor = vec4(color, opacity * (1.0 - 4.0 * dot(c, c)) * smoothstep(1.0, 5.0, vfar));
    return;
#endif
#ifdef LEAVES
#ifdef PETALS
    vec3 shade = mix(color, vec3(1.0), vseed * 0.6);
#else
    vec3 shade = mix(color, vec3(0.55, 0.32, 0.08), vseed);
#endif
    gl_FragColor = vec4(shade, opacity);
#elif defined(GRAINS)
    // From dark to light: some of them show before any sky.
    gl_FragColor = vec4(color * mix(0.45, 1.3, vseed), opacity);
#else
    gl_FragColor = vec4(color, opacity);
#endif
}`;

/**
 * Let a weather fall in a room. Null when there is nothing to fall (no weather, no box, an unknown kind).
 *
 * @param {Object} THREE three.js.
 * @param {Object} options {weather (daylight.js weatherOf()), parent (the room's group), reduced() (reduced motion),
 *     headset() (in a WebXR session), air() (THREE.Color of the fog or sky behind, or null)}. A weather's particles
 *     {area: {center, size}, follow?, keepout?}: with follow the box is centred on the walker in x and z
 *     (only center's y counts); keepout boxes [{min, max}] are left dry.
 * @returns {Object|null} {object, update(seconds), dispose()}
 */
export const createWeather = (THREE, options) => {
    const weather = options.weather || null;
    const def = weather ? KINDS[weather.name] : null;
    if (!def || !weather.particles) {
        return null;
    }
    const reduced = typeof options.reduced === 'function' ? options.reduced : () => false;
    const headset = typeof options.headset === 'function' ? options.headset : () => false;
    const {center, size} = weather.particles.area;
    const follow = weather.particles.follow === true;
    const keepout = (weather.particles.keepout || []).slice(0, MAX_KEEPOUT);
    const boxmin = new THREE.Vector3(center[0] - size[0] / 2, center[1] - size[1] / 2, center[2] - size[2] / 2);
    const pad = (list) => list.concat(Array.from({length: MAX_KEEPOUT - list.length}, () => new THREE.Vector3()));
    const data = buffersOf(weather.name, def.count);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    geometry.setAttribute('seed', new THREE.BufferAttribute(data.seed, 1));
    geometry.setAttribute('tail', new THREE.BufferAttribute(data.tail, 1));
    const streaks = STREAKS.includes(weather.name);
    const defines = streaks ? {KEEPOUT: MAX_KEEPOUT} : {ROUND: '', KEEPOUT: MAX_KEEPOUT};
    if (weather.name === 'autumn' || weather.name === 'spring') {
        // Leaves and petals turn as they fall; petals go from pink to white, leaves to brown.
        defines.LEAVES = '';
        if (weather.name === 'spring') {
            defines.PETALS = '';
        }
    }
    if (weather.name === 'sand' || weather.name === 'ash') {
        defines.GRAINS = '';
    }
    if (weather.name === 'mist') {
        defines.SOFT = '';
    }
    const material = new THREE.ShaderMaterial({
        uniforms: {
            time: {value: 0},
            boxmin: {value: boxmin},
            keepmin: {value: pad(keepout.map((k) => new THREE.Vector3(...k.min)))},
            keepmax: {value: pad(keepout.map((k) => new THREE.Vector3(...k.max)))},
            keepcount: {value: keepout.length},
            boxsize: {value: new THREE.Vector3(size[0], size[1], size[2])},
            speed: {value: def.speed},
            drift: {value: def.drift},
            wind: {value: new THREE.Vector2(...(def.wind || [0, 0]))},
            size: {value: def.size},
            color: {value: new THREE.Color(def.color)},
            opacity: {value: def.opacity},
        },
        defines: defines,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
        fog: false,
    });
    const object = streaks ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
    object.name = 'vrroom-weather';
    // The box is bounded and the shader moves the points: never culled by a bounding sphere of the unit box.
    object.frustumCulled = false;
    object.renderOrder = 2;
    const per = streaks ? 2 : 1;
    const shown = () => {
        const n = countFor(weather.name, headset(), reduced());
        object.visible = n > 0;
        geometry.setDrawRange(0, n * per);
    };
    // Rain before pale fog, snow before a white sky: as much lighter or darker as it takes to be seen.
    const own = material.uniforms.color.value.toArray();
    const colour = {before: null, goal: material.uniforms.color.value.clone(), at: null};
    const follows = (seconds) => {
        const air = PLAIN.includes(weather.name) && typeof options.air === 'function' ? options.air() : null;
        if (air && !(colour.before && colour.before.equals(air))) {
            colour.before = air.clone();
            colour.goal.fromArray(seenColour(own, def.opacity, air.toArray()));
        }
        const since = colour.at === null ? Infinity : Math.max(0, seconds - colour.at);
        colour.at = seconds;
        material.uniforms.color.value.lerp(colour.goal, 1 - Math.pow(SLOW, since));
    };
    shown();
    if (options.parent) {
        options.parent.add(object);
    }
    return {
        object: object,
        /**
         * Move the weather on (a frame): only the time uniform changes.
         *
         * @param {number} seconds Seconds since the weather began.
         * @param {Object|null} [walker] The walker's position in the room (x, z), for a box that follows them.
         */
        update(seconds, walker = null) {
            shown();
            material.uniforms.time.value = Number(seconds) || 0;
            follows(Number(seconds) || 0);
            if (follow && walker && Number.isFinite(walker.x) && Number.isFinite(walker.z)) {
                boxmin.x = walker.x - size[0] / 2;
                boxmin.z = walker.z - size[2] / 2;
            }
        },
        /** Take the weather away. */
        dispose() {
            if (object.parent) {
                object.parent.remove(object);
            }
            geometry.dispose();
            material.dispose();
        },
    };
};
