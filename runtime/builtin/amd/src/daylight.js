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
 * A room's time of day (room_looks moods, contract C4): the sky, lights, environment, fog, tints and glows of day, dusk
 * and night, the activity's start and day cycle (daylight settings), and the blend between two moods drawn on the room.
 *
 * A room without moods is never touched: createDaylight() returns null for it, and the viewer draws it as before.
 * The day is counted on the server's clock from a start the viewer gives (since()): the attempt's start, so a fresh
 * attempt begins at the start time of day and a resumed one carries on; in a live room, the room's shared start, so
 * everyone there sees the same light. Each mood holds for HOLD of its share of the day, then blends into the next; with reduced
 * motion it changes in one step at the middle of the blend instead, and a person may keep the light where it is.
 *
 * @module     vrroomruntime_builtin/daylight
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string[]} The times of day, in the order a day cycles through them. */
export const MOODS = ['day', 'dusk', 'night'];

/** @var {number} The share of each mood's stretch of the day it holds before blending into the next. */
export const HOLD = 0.6;

/** @var {number} Fog "off": so far it never shows (m). */
const NO_FOG = 1000;

/** @var {Object} How the viewer draws a light it is given without a value (environment.js addLights). */
const LIGHT_DEFAULTS = {intensity: 1, position: [4, 10, 6], color: '#ffffff', skycolor: '#ffffff', groundcolor: '#444444'};

/**
 * A #rrggbb colour as [r, g, b] 0..1; white for anything else.
 *
 * @param {*} hex
 * @returns {number[]}
 */
export const rgb = (hex) => {
    const m = typeof hex === 'string' ? /^#([0-9a-f]{6})$/i.exec(hex) : null;
    if (!m) {
        return [1, 1, 1];
    }
    return [0, 2, 4].map((at) => parseInt(m[1].slice(at, at + 2), 16) / 255);
};

const mix = (a, b, k) => a + (b - a) * k;
const mixAll = (a, b, k) => a.map((v, i) => mix(v, b[i], k));

/**
 * A room's lights as the viewer draws them today: colours white (a room's own light colours are not used), values
 * filled in as environment.js does.
 *
 * @param {Object[]} lights The room's lights.
 * @param {Object[]|null} own A mood's lights (their colours are used), or null.
 * @returns {Object[]} [{type, intensity, position, color, skycolor, groundcolor}] with colours as [r, g, b]
 */
const lightsOf = (lights, own) => {
    const list = Array.isArray(lights) && lights.length ? lights : [
        {type: 'ambient', intensity: 0.7},
        {type: 'directional', intensity: 0.9, position: [4, 10, 6]},
    ];
    return list.map((def, i) => {
        const mood = own && own[i] && own[i].type === def.type ? own[i] : null;
        const from = mood || def;
        const position = [from.position, def.position, LIGHT_DEFAULTS.position].find((p) => Array.isArray(p));
        return {
            type: def.type,
            intensity: Number.isFinite(Number(from.intensity)) ? Number(from.intensity) : LIGHT_DEFAULTS.intensity,
            position: position.map(Number),
            // Today's look draws ambient and directional lights white whatever the room says; a mood's colour is used.
            color: rgb(mood && mood.color ? mood.color : LIGHT_DEFAULTS.color),
            skycolor: rgb(from.skycolor || def.skycolor || LIGHT_DEFAULTS.skycolor),
            groundcolor: rgb(from.groundcolor || def.groundcolor || LIGHT_DEFAULTS.groundcolor),
        };
    });
};

/**
 * The room's moods in the order a day goes through them, each a whole look (what a mood leaves out is the room's own);
 * null when the room has none.
 *
 * @param {Object} environment The scene's environment (a pack room's: sky, lights, env, moods).
 * @returns {Object|null} {list: [{name, look}], first: index of the room's first mood}
 */
export const moodsOf = (environment) => {
    const env = environment && typeof environment === 'object' ? environment : {};
    const moods = Array.isArray(env.moods) ? env.moods.filter((m) => m && MOODS.includes(m.name)) : [];
    if (!moods.length) {
        return null;
    }
    const sorted = MOODS.map((name) => moods.find((m) => m.name === name)).filter(Boolean);
    const list = sorted.map((mood) => ({
        name: mood.name,
        look: {
            sky: rgb(mood.sky || env.sky || '#20242a'),
            lights: lightsOf(env.lights, Array.isArray(mood.lights) ? mood.lights : null),
            env: mood.env && typeof mood.env === 'object' ? mood.env : null,
            fog: mood.fog ? {color: rgb(mood.fog.color), near: Number(mood.fog.near), far: Number(mood.fog.far)} : null,
            tint: Object.fromEntries(Object.entries(mood.tint || {}).map(([name, colour]) => [name, rgb(colour)])),
            glow: Object.fromEntries((mood.glow || []).map((g) => [g.node, rgb(g.color).map((c) => c * Number(g.intensity))])),
            partlight: mood.partlights === true ? 1 : 0,
        },
    }));
    return {list: list, first: Math.max(0, list.findIndex((m) => m.name === moods[0].name))};
};

/**
 * The activity's weather as the room declares it (contract C5, DESIGN-weather-moods.md), ready to lay over a look; null
 * when the activity has none or the room does not declare it (then nothing changes).
 *
 * @param {Object} environment The scene's environment (a pack room's: weathers).
 * @param {string} name The activity's weather (config.weather): rain, snow, autumn, winter, spring, summer, storm,
 *     mist, sand, ash or '' (clear).
 * @returns {Object|null} {name, sky: [r, g, b]|null, light: [r, g, b]|null, fog: {color, near, far}|null,
 *     tint: {material: [r, g, b]} (multiplied),
 *     wash: {material: {color: [r, g, b], mix}} (the material's colour blended toward color), dim,
 *     particles: {area, follow, keepout}|null}
 */
export const weatherOf = (environment, name) => {
    const list = environment && Array.isArray(environment.weathers) ? environment.weathers : [];
    const w = name ? list.find((x) => x && x.name === name) : null;
    if (!w) {
        return null;
    }
    const dim = Number(w.dim);
    const area = w.particles && w.particles.area;
    const tints = Object.entries(w.tint && typeof w.tint === 'object' ? w.tint : {});
    const mixOf = (value) => (Number.isFinite(Number(value)) ? Math.min(1, Math.max(0, Number(value))) : 0);
    return {
        name: w.name,
        sky: typeof w.sky === 'string' ? rgb(w.sky) : null,
        light: typeof w.light === 'string' ? rgb(w.light) : null,
        fog: w.fog ? {color: rgb(w.fog.color), near: Number(w.fog.near), far: Number(w.fog.far)} : null,
        tint: Object.fromEntries(tints.filter(([, colour]) => typeof colour === 'string')
            .map(([material, colour]) => [material, rgb(colour)])),
        wash: Object.fromEntries(tints.filter(([, colour]) => colour && typeof colour === 'object')
            .map(([material, wash]) => [material, {color: rgb(wash.color), mix: mixOf(wash.mix)}])),
        dim: Number.isFinite(dim) ? Math.min(1, Math.max(0.3, dim)) : 1,
        particles: area && Array.isArray(area.center) && Array.isArray(area.size)
            ? {area: {center: area.center.map(Number), size: area.size.map(Number)}, follow: w.particles.follow === true,
                keepout: (Array.isArray(w.particles.keepout) ? w.particles.keepout : [])
                    .filter((k) => k && Array.isArray(k.min) && Array.isArray(k.max))
                    .map((k) => ({min: k.min.map(Number), max: k.max.map(Number)}))} : null,
    };
};

/**
 * A look with a weather laid over it: the weather's sky and fog instead of the mood's, its tint over the mood's, the
 * lights dimmed and, when it has a light colour, lit in that colour (a sun's and an ambient light's colour, a hemisphere
 * light's sky colour; its ground colour stays). (Its washes are not part of a look: createDaylight sets them once.)
 *
 * @param {Object} look A look (moodsOf(), blendLooks()).
 * @param {Object|null} weather weatherOf()
 * @returns {Object} the look (the same object when there is no weather)
 */
export const withWeather = (look, weather) => {
    if (!weather) {
        return look;
    }
    return Object.assign({}, look, {
        lights: look.lights.map((l) => Object.assign({}, l, {intensity: l.intensity * weather.dim},
            weather.light ? {color: weather.light, skycolor: weather.light} : {})),
        sky: weather.sky || look.sky,
        fog: weather.fog || look.fog,
        tint: Object.assign({}, look.tint, weather.tint),
    });
};

/**
 * Wash a material toward a colour: after its texture and vertex colours, before the light, its colour becomes
 * mix(colour, wash colour, mix). The only way to whiten green grass for snow (a tint can only darken it).
 *
 * @param {Object} THREE
 * @param {Object} material A lit three.js material (its shader has color_fragment).
 * @param {Object} wash {color: [r, g, b] (sRGB), mix: 0 to 1}
 * @returns {Object} the shader's uniforms {vrroomWash, vrroomWashMix}
 */
export const addWash = (THREE, material, wash) => {
    const uniforms = {
        vrroomWash: {value: new THREE.Color().setRGB(...wash.color, THREE.SRGBColorSpace)},
        vrroomWashMix: {value: wash.mix},
    };
    const before = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
        if (typeof before === 'function') {
            before.call(material, shader, renderer);
        }
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = 'uniform vec3 vrroomWash;\nuniform float vrroomWashMix;\n' + shader.fragmentShader.replace(
            '#include <color_fragment>',
            '#include <color_fragment>\n\tdiffuseColor.rgb = mix(diffuseColor.rgb, vrroomWash, vrroomWashMix);');
    };
    const key = material.customProgramCacheKey;
    material.customProgramCacheKey = () => (typeof key === 'function' ? key.call(material) : '') + '|vrroomwash';
    material.needsUpdate = true;
    return uniforms;
};

/**
 * Where the day stands: the mood it is in, the next, and how far the blend between them has gone.
 *
 * @param {Object} moods moodsOf()
 * @param {Object} daylight The activity's {start, cycle (minutes, 0: still), since (server seconds)}.
 * @param {number} now Server time, seconds.
 * @param {boolean} [reduced] Reduced motion: one step at the middle of a blend, never a blend.
 * @returns {Object} {from, to (indices into moods.list), k (0..1)}
 */
export const timeOfDay = (moods, daylight, now, reduced = false) => {
    const d = daylight && typeof daylight === 'object' ? daylight : {};
    const n = moods.list.length;
    const named = moods.list.findIndex((m) => m.name === d.start);
    const start = named >= 0 ? named : moods.first;
    const cycle = Number(d.cycle) * 60;
    if (!(cycle > 0) || n < 2) {
        return {from: start, to: start, k: 0};
    }
    const elapsed = Math.max(0, Number(now) - Number(d.since || 0));
    const p = start + (elapsed / cycle) * n;
    const whole = Math.floor(p);
    const from = ((whole % n) + n) % n;
    const f = p - whole;
    let k = f < HOLD ? 0 : (f - HOLD) / (1 - HOLD);
    // Smooth at both ends.
    k = k * k * (3 - 2 * k);
    if (reduced) {
        k = k < 0.5 ? 0 : 1;
    }
    return {from: from, to: (from + 1) % n, k: k};
};

/**
 * The look between two moods.
 *
 * @param {Object} a A mood's look.
 * @param {Object} b The next mood's look.
 * @param {number} k 0 (a) to 1 (b).
 * @returns {Object} a look; env is the nearer mood's (an environment map is not blended)
 */
export const blendLooks = (a, b, k) => {
    if (k <= 0) {
        return a;
    }
    if (k >= 1) {
        return b;
    }
    const fogOf = (look, other) => look.fog || {color: (other.fog || {color: look.sky}).color, near: NO_FOG, far: NO_FOG + 1};
    const fa = fogOf(a, b);
    const fb = fogOf(b, a);
    const names = (key) => [...new Set([...Object.keys(a[key]), ...Object.keys(b[key])])];
    const tint = Object.fromEntries(names('tint').map((n) => [n, mixAll(a.tint[n] || [1, 1, 1], b.tint[n] || [1, 1, 1], k)]));
    const glow = Object.fromEntries(names('glow').map((n) => [n, mixAll(a.glow[n] || [0, 0, 0], b.glow[n] || [0, 0, 0], k)]));
    return {
        sky: mixAll(a.sky, b.sky, k),
        lights: a.lights.map((l, i) => ({
            type: l.type,
            intensity: mix(l.intensity, b.lights[i].intensity, k),
            position: mixAll(l.position, b.lights[i].position, k),
            color: mixAll(l.color, b.lights[i].color, k),
            skycolor: mixAll(l.skycolor, b.lights[i].skycolor, k),
            groundcolor: mixAll(l.groundcolor, b.lights[i].groundcolor, k),
        })),
        env: k < 0.5 ? a.env : b.env,
        fog: a.fog || b.fog ? {color: mixAll(fa.color, fb.color, k), near: mix(fa.near, fb.near, k), far: mix(fa.far, fb.far, k)}
            : null,
        tint: tint,
        glow: glow,
        partlight: mix(a.partlight, b.partlight, k),
    };
};

/**
 * Draw a room's times of day on it, and the activity's weather over them. Null for a room without moods or weather (it is
 * never touched).
 *
 * Options: environment (the scene's environment), group (the room's environment group, holding its lights in the
 * order of its light list), model (the room's model), background (the THREE.Color the viewer draws as the sky),
 * scene (for the fog), daylight (the activity's settings), now() (server seconds), since() (the server second the day
 * counts from; daylight.since when not given), reduced() (reduced motion),
 * setEnv(env|null) (the environment map of a mood's env, null for the room's own), weather (weatherOf(): laid over every
 * look; with it a room without moods is drawn too).
 *
 * @param {Object} THREE three.js.
 * @param {Object} options Options.
 * @returns {Object|null} {update(), partLight(), mood(), holdStill(bool), still()}
 */
export const createDaylight = (THREE, options) => {
    // A weather in a room without times of day is laid over the room's own look: one mood, "day", is the room as it is.
    // options.weathers: the weathers the room's rules may turn to (setWeather()); none: today's room exactly.
    const weather = options.weather || null;
    const possible = (Array.isArray(options.weathers) ? options.weathers : []).filter(Boolean)
        .concat(weather ? [weather] : []);
    const moods = moodsOf(options.environment) || (possible.length
        ? moodsOf(Object.assign({}, options.environment, {moods: [{name: 'day'}]})) : null);
    if (!moods) {
        return null;
    }
    const lights = options.group ? options.group.children.filter((o) => o.isLight) : [];
    const model = options.model || null;
    const now = typeof options.now === 'function' ? options.now : () => Date.now() / 1000;
    const reduced = typeof options.reduced === 'function' ? options.reduced : () => false;
    const settings = () => (typeof options.since === 'function'
        ? Object.assign({}, options.daylight, {since: options.since()}) : options.daylight);
    const setEnv = typeof options.setEnv === 'function' ? options.setEnv : () => null;
    // Materials a mood tints (by name, with their own colour) and nodes a mood lights (a material each, own emissive).
    const tinted = new Map();
    const glowing = new Map();
    const tintnames = new Set(moods.list.flatMap((m) => Object.keys(m.look.tint))
        .concat(possible.flatMap((w) => Object.keys(w.tint))));
    const glownames = new Set(moods.list.flatMap((m) => Object.keys(m.look.glow)));
    // Materials a weather washes (snow on the grass, autumn on the leaves), every weather this visit may show: hooked
    // once, washed by the weather of the moment (a mix of 0 is the material as it is).
    const washed = new Map();
    const washes = {};
    possible.forEach((w) => Object.entries(w.wash || {}).forEach(([name, wash]) => {
        washes[name] = washes[name] || wash;
    }));
    const washFor = (w, name) => (w && w.wash && w.wash[name]) || null;
    if (model) {
        model.traverse((o) => {
            const materials = [].concat(o.material || []);
            materials.forEach((material) => {
                if (tintnames.has(material.name) && material.color && !tinted.has(material)) {
                    tinted.set(material, {name: material.name, base: material.color.clone()});
                }
                if (Object.hasOwn(washes, material.name) && !washed.has(material)) {
                    washed.set(material, addWash(THREE, material,
                        washFor(weather, material.name) || {color: washes[material.name].color, mix: 0}));
                }
            });
            if (glownames.has(o.name) && !glowing.has(o.name)) {
                const nodes = [];
                o.traverse((c) => {
                    if (c.material && !Array.isArray(c.material) && c.material.emissive) {
                        c.material = c.material.clone();
                        nodes.push(c.material);
                    }
                });
                glowing.set(o.name, nodes);
            }
        });
    }
    const colour = new THREE.Color();
    // Colours are given as the room's maker wrote them (sRGB), like THREE.Color('#rrggbb').
    const SRGB = THREE.SRGBColorSpace;
    let held = null;
    let shown = null;
    let envshown = null;
    // The weather of the moment and the one it fades from (setWeather()): the fade's start and length (seconds).
    let weatherfrom = weather;
    let weatherto = weather;
    let fadestart = 0;
    let fadelength = 0;
    const clock = typeof options.clock === 'function' ? options.clock : () => Date.now() / 1000;
    const fadeK = () => (fadelength > 0 ? Math.min(1, Math.max(0, (clock() - fadestart) / fadelength)) : 1);
    /**
     * A look with the weather of the moment laid over it (in a fade, a blend of the two weathers' looks).
     *
     * @param {Object} look
     * @param {number} k how far the fade has gone
     * @returns {Object}
     */
    const weatherLook = (look, k) => (k >= 1 || weatherfrom === weatherto ? withWeather(look, weatherto)
        : blendLooks(withWeather(look, weatherfrom), withWeather(look, weatherto), k));
    /**
     * Wash each washed material as the weather of the moment does (in a fade, between the two).
     *
     * @param {number} k how far the fade has gone
     */
    const washNow = (k) => {
        washed.forEach((uniforms, material) => {
            const a = washFor(weatherfrom, material.name);
            const b = washFor(weatherto, material.name);
            const from = a || {color: (b || washes[material.name]).color, mix: 0};
            const to = b || {color: from.color, mix: 0};
            const t = k >= 1 ? 1 : k;
            uniforms.vrroomWash.value.setRGB(...from.color.map((c, i) => mix(c, to.color[i], t)), SRGB);
            uniforms.vrroomWashMix.value = mix(from.mix, to.mix, t);
        });
    };

    /**
     * Draw a look.
     *
     * @param {Object} look
     */
    const draw = (look) => {
        if (options.background) {
            options.background.setRGB(...look.sky, SRGB);
        }
        look.lights.forEach((def, i) => {
            const light = lights[i];
            if (!light) {
                return;
            }
            light.intensity = def.intensity;
            if (def.type === 'hemisphere') {
                light.color.setRGB(...def.skycolor, SRGB);
                light.groundColor.setRGB(...def.groundcolor, SRGB);
            } else {
                light.color.setRGB(...def.color, SRGB);
                if (def.type === 'directional') {
                    light.position.set(...def.position);
                }
            }
        });
        if (options.scene) {
            if (look.fog) {
                if (!options.scene.fog || !options.scene.fog.isFog) {
                    options.scene.fog = new THREE.Fog(0xffffff, look.fog.near, look.fog.far);
                }
                options.scene.fog.color.setRGB(...look.fog.color, SRGB);
                options.scene.fog.near = look.fog.near;
                options.scene.fog.far = look.fog.far;
            } else if (options.scene.fog) {
                options.scene.fog = null;
            }
        }
        tinted.forEach((t, material) => {
            material.color.copy(t.base).multiply(colour.setRGB(...(look.tint[t.name] || [1, 1, 1]), SRGB));
        });
        glowing.forEach((materials, name) => {
            const glow = look.glow[name] || [0, 0, 0];
            materials.forEach((material) => {
                material.emissive.setRGB(...glow, SRGB);
                material.emissiveIntensity = 1;
            });
        });
        if (look.env !== envshown) {
            envshown = look.env;
            setEnv(look.env);
        }
    };

    /**
     * Where the day stands now (or where it was held).
     *
     * @returns {Object} {from, to, k}
     */
    const position = () => held || timeOfDay(moods, settings(), now(), reduced());

    return {
        /** Draw the room at this moment's time of day (a frame). */
        update() {
            const at = position();
            const k = fadeK();
            const key = `${at.from}:${at.to}:${at.k.toFixed(4)}:${weatherto ? weatherto.name : ''}:${k.toFixed(3)}`;
            if (key === shown) {
                return;
            }
            shown = key;
            draw(weatherLook(blendLooks(moods.list[at.from].look, moods.list[at.to].look, at.k), k));
            washNow(k);
        },

        /**
         * Turn to another weather (a rule's weather action), fading over some seconds; null: clear.
         *
         * @param {Object|null} next weatherOf() of the new weather
         * @param {number} seconds how long the fade takes (0: at once)
         */
        setWeather(next, seconds = 0) {
            weatherfrom = weatherto;
            weatherto = next || null;
            fadestart = clock();
            fadelength = Math.max(0, Number(seconds) || 0);
            shown = null;
        },

        /**
         * The weather of the moment.
         *
         * @returns {Object|null} weatherOf(), null: clear
         */
        weather() {
            return weatherto;
        },

        /**
         * How much a room part's light is a real light at this moment (0 by day, 1 at dusk and night, between in a
         * blend).
         *
         * @returns {number}
         */
        partLight() {
            const at = position();
            return mix(moods.list[at.from].look.partlight, moods.list[at.to].look.partlight, at.k);
        },

        /**
         * For tests: where the day stands and the colours of the materials it tints.
         *
         * @returns {Object} {at: {from, to, k}, since (the server second the day counts from), tints: [{name, uuid, color}]}
         */
        testState() {
            return {at: position(), since: settings().since, tints: Array.from(tinted.keys()).map((m) => ({name: m.name,
                uuid: m.uuid, color: m.color.getHexString(SRGB)})), washes: Array.from(washed.entries()).map(([m, u]) => ({
                name: m.name, color: u.vrroomWash.value.getHexString(SRGB), mix: u.vrroomWashMix.value}))};
        },

        /**
         * The time of day now, by name (the nearer of two in a blend).
         *
         * @returns {string}
         */
        mood() {
            const at = position();
            return moods.list[at.k < 0.5 ? at.from : at.to].name;
        },

        /**
         * Whether days cycle in this activity (so a person may keep the light still).
         *
         * @returns {boolean}
         */
        cycles() {
            return Number((options.daylight || {}).cycle) > 0 && moods.list.length > 1;
        },

        /**
         * Keep the light where it is now (true), or let the day go on (false).
         *
         * @param {boolean} still
         */
        holdStill(still) {
            held = still ? timeOfDay(moods, settings(), now(), reduced()) : null;
            shown = null;
        },

        /**
         * Whether the light is kept still.
         *
         * @returns {boolean}
         */
        still() {
            return held !== null;
        },
    };
};
