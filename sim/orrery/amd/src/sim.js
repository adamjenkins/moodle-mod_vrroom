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
 * The Sun, the Earth and the Moon (simulation module, PLAN-airport-guards-and-orrery section 2).
 *
 * Everything is a formula of the date, so every browser draws the same sky from the exhibit's shared record:
 * - The record carries two accumulators: days gone by since the date parameter was set, and turns of the Earth.
 *   In the year view the date runs (a year in YEAR_SECONDS of the exhibit's clock) and the Earth does not spin; in the
 *   day view the date stays and the Earth spins once in DAY_SECONDS.
 * - The orbit is the real slight oval (eccentricity ECCENTRICITY, closest on about 3 January), solved with Kepler's
 *   equation; the Earth's axis keeps its tilt (OBLIQUITY) towards Polaris; the Moon goes round on an orbit tilted
 *   MOON_TILT to the Earth's, its nodes turning backwards once in 18.6 years.
 * - Not to scale: the Sun is 2 m across, the Earth 1 m at 14 m from it, the Moon 0.27 of the Earth at 2.5 m.
 *
 * The frame (contract C2 in the build sheet): the exhibit's origin is the Sun's centre, the Earth's orbit lies in the
 * x-z plane, +y is the ecliptic's north, +x the direction of the March equinox and -z that of the June solstice
 * (seen from the Earth), so the Earth is on the +z side of the Sun in June and its axis leans to -z.
 *
 * Readouts ("kind": "ideal", formulas of the date and the pin's latitude, the same in every browser): the Sun's
 * declination δ = asin(sin ε sin λ); the hours of daylight from cos h₀ = −tan φ tan δ; the daily average energy on
 * level ground Q = (S₀/π)(a/r)²(h₀ sin φ sin δ + cos φ cos δ sin h₀); the Sun's height at noon 90° − |φ − δ|. The
 * formulas take the Sun as a point and ignore the air's bending of light, so the days they give are a few minutes
 * shorter than published sunrise-to-sunset times.
 *
 * The heat map (each student's own choice, never sent): off, "now" (how directly the rays hit each point at this
 * moment) or "day average" (each latitude's Q for the day).
 *
 * @module     vrroomsim_orrery/sim
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {string[]} The parameters, in the record's order (classes/sim.php params()). */
export const PARAMS = ['day', 'view', 'moon', 'latitude', 'heat'];

/** @var {number} How many accumulators the record carries (days since the date was set, turns of the Earth). */
export const ACCUMULATORS = 2;

/** @var {number} Seconds of the exhibit's clock for a year in the year view (at speed 1). */
export const YEAR_SECONDS = 60;

/** @var {number} Seconds of the exhibit's clock for one turn of the Earth in the day view. */
export const DAY_SECONDS = 20;

/** @var {number} Days in a tropical year. */
export const YEAR_DAYS = 365.2422;

/** @var {number} The Earth's axial tilt (degrees). */
export const OBLIQUITY = 23.44;

/** @var {number} The orbit's eccentricity. */
export const ECCENTRICITY = 0.0167;

/** @var {number} When the Earth is closest to the Sun: days after 1 January 00:00 (3 January 2026, about 17:00 UT). */
export const PERIHELION_DAY = 2.7;

/** @var {number} The Sun's longitude seen from the Earth at the closest point (degrees). */
export const PERIHELION_LONGITUDE = 282.94;

/** @var {number} The solar constant (W/m²) at the mean distance. */
export const SOLAR_CONSTANT = 1361;

/** @var {number} The mean Earth-Sun distance (million km). */
export const AU_MKM = 149.598;

/** @var {number} The Moon's orbit's tilt to the Earth's (degrees). */
export const MOON_TILT = 5.14;

/** @var {number} Days from J2000.0 (2000-01-01 12:00 TT) to 2026-01-01 00:00. */
export const EPOCH_DAYS = 9496.5;

/** @var {Object} Sizes (m) in the room: not to scale (a sign says so). */
export const SIZES = {sun: 1.0, earth: 0.5, orbit: 14, moon: 0.135, moonOrbit: 2.5};

/** @var {number[]} The Earth's axis in the room (towards Polaris): (0, cos ε, −sin ε). */
const RAD = Math.PI / 180;
export const AXIS = [0, Math.cos(OBLIQUITY * RAD), -Math.sin(OBLIQUITY * RAD)];

/** @var {number} A day's average energy that is coloured hottest in the heat map (W/m²). */
export const HEAT_TOP = 550;

/**
 * A number kept within a range.
 *
 * @param {number} v The number.
 * @param {number} lo Least.
 * @param {number} hi Greatest.
 * @returns {number}
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * The values clamped to their ranges and choices.
 *
 * @param {number[]} values [day, view, moon, latitude, heat]
 * @returns {number[]}
 */
export const clampValues = (values) => {
    const v = (i, d) => (Number.isFinite(Number(values[i])) ? Number(values[i]) : d);
    return [clamp(Math.round(v(0, 1)), 1, 365), v(1, 0) >= 0.5 ? 1 : 0, v(2, 1) >= 0.5 ? 1 : 0, clamp(v(3, 35.7), -90, 90),
        clamp(Math.round(v(4, 2)), 0, 2)];
};

/**
 * Carry the accumulators on by dt seconds of the exhibit's clock: in the year view the date runs, in the day view the
 * Earth turns.
 *
 * @param {number[]} acc [days, turns]
 * @param {number[]} values The values.
 * @param {number} dt Seconds.
 * @returns {number[]}
 */
export const accumulate = (acc, values, dt) => {
    const v = clampValues(values);
    const days = Number(acc[0]) || 0;
    const turns = Number(acc[1]) || 0;
    if (v[1] === 1) {
        return [days, turns + dt / DAY_SECONDS];
    }
    return [days + YEAR_DAYS * dt / YEAR_SECONDS, turns];
};

/**
 * The accumulators after a change of values: a new date starts the days again from it (the date shown is the one
 * set); anything else carries them on.
 *
 * @param {number[]} acc The accumulators carried to the moment of the change.
 * @param {number[]} before The values before.
 * @param {number[]} after The values after.
 * @returns {number[]}
 */
export const rebase = (acc, before, after) => {
    const b = clampValues(before);
    const a = clampValues(after);
    return b[0] !== a[0] ? [0, Number(acc[1]) || 0] : acc.slice();
};

/**
 * The date: days after 1 January 00:00 of the date parameter's year, within one year.
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @returns {number} 0 ≤ d < YEAR_DAYS
 */
export const dayOf = (acc, values) => {
    const d = clampValues(values)[0] - 1 + (Number(acc[0]) || 0);
    return ((d % YEAR_DAYS) + YEAR_DAYS) % YEAR_DAYS;
};

/**
 * The values as the panel shows them: the date slider follows the running clock (the day of the year now), so it
 * reads the date shown; dragging it sets the date (rebase() then starts the days again from it).
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @returns {number[]}
 */
export const shown = (acc, values) => {
    const list = clampValues(values);
    list[0] = Math.min(365, Math.floor(dayOf(acc, values)) + 1);
    return list;
};

/**
 * Where the Earth is on its orbit on day d.
 *
 * @param {number} d Days after 1 January 00:00.
 * @returns {Object} {longitude: the Sun's seen from the Earth (degrees, 0 at the March equinox), distance: in mean
 *     distances (au), declination (degrees)}
 */
export const orbitAt = (d) => {
    const mean = 2 * Math.PI * (d - PERIHELION_DAY) / YEAR_DAYS;
    // Kepler's equation E − e sin E = M, by Newton's method (converges in a few steps for e = 0.0167).
    let ecc = mean;
    for (let i = 0; i < 8; i++) {
        ecc -= (ecc - ECCENTRICITY * Math.sin(ecc) - mean) / (1 - ECCENTRICITY * Math.cos(ecc));
    }
    const nu = 2 * Math.atan2(Math.sqrt(1 + ECCENTRICITY) * Math.sin(ecc / 2), Math.sqrt(1 - ECCENTRICITY) * Math.cos(ecc / 2));
    const longitude = (((nu / RAD + PERIHELION_LONGITUDE) % 360) + 360) % 360;
    const distance = 1 - ECCENTRICITY * Math.cos(ecc);
    const declination = Math.asin(Math.sin(OBLIQUITY * RAD) * Math.sin(longitude * RAD)) / RAD;
    return {longitude, distance, declination};
};

/**
 * The day at a latitude: daylight hours, the daily average energy on level ground and the Sun's height at noon.
 *
 * @param {number} latitude φ (degrees, north positive).
 * @param {number} declination δ (degrees).
 * @param {number} distance The Earth-Sun distance (au).
 * @returns {Object} {daylight (h), insolation (W/m²), noon (degrees above the horizon; negative: it does not rise)}
 */
export const dayAt = (latitude, declination, distance) => {
    const phi = latitude * RAD;
    const delta = declination * RAD;
    const c = clamp(-Math.tan(phi) * Math.tan(delta), -1, 1);
    const h0 = Math.acos(c);
    const q = SOLAR_CONSTANT / Math.PI / (distance * distance)
        * (h0 * Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.sin(h0));
    return {daylight: 24 * h0 / Math.PI, insolation: Math.max(0, q), noon: 90 - Math.abs(latitude - declination)};
};

/**
 * The season in each hemisphere (astronomical: from the equinoxes and solstices).
 *
 * @param {number} longitude The Sun's longitude (degrees).
 * @returns {string[]} [north, south], each spring, summer, autumn or winter
 */
export const seasonsAt = (longitude) => {
    const names = ['spring', 'summer', 'autumn', 'winter'];
    const k = Math.floor((((longitude % 360) + 360) % 360) / 90);
    return [names[k], names[(k + 2) % 4]];
};

/**
 * The Moon's place from the Earth on day d (mean motions: no perturbations), in the room's frame.
 *
 * @param {number} d Days after 1 January 2026 00:00.
 * @returns {number[]} A unit vector [x, y, z].
 */
export const moonAt = (d) => {
    const days = EPOCH_DAYS + d;
    const lon = (218.316 + 13.176396 * days) * RAD;
    const node = (125.045 - 0.0529538 * days) * RAD;
    const u = lon - node;
    const tilt = MOON_TILT * RAD;
    // Ecliptic coordinates (X to the equinox, Y to longitude 90°, Z north), then the room's (x = X, y = Z, z = −Y).
    const ex = Math.cos(node) * Math.cos(u) - Math.sin(node) * Math.sin(u) * Math.cos(tilt);
    const ey = Math.sin(node) * Math.cos(u) + Math.cos(node) * Math.sin(u) * Math.cos(tilt);
    const ez = Math.sin(u) * Math.sin(tilt);
    return [ex, ez, -ey];
};

/**
 * The Earth's place in the room on day d.
 *
 * @param {Object} orbit orbitAt()
 * @returns {number[]} [x, y, z] (m)
 */
export const earthAt = (orbit) => {
    // The Earth's own longitude is the Sun's plus 180°; ecliptic (cos, sin) → room (x, −z).
    const l = (orbit.longitude + 180) * RAD;
    const r = SIZES.orbit * orbit.distance;
    return [r * Math.cos(l), 0, -r * Math.sin(l)];
};

/**
 * The readouts for these accumulators and values: the same in every browser.
 *
 * @param {number[]} acc The accumulators.
 * @param {number[]} values The values.
 * @returns {Object} {day, declination, distance (million km), noonheight, daylight, insolation, seasons: [n, s]}
 */
export const readings = (acc, values) => {
    const v = clampValues(values);
    const d = dayOf(acc, values);
    const orbit = orbitAt(d);
    const day = dayAt(v[3], orbit.declination, orbit.distance);
    const round = (x, k) => Math.round(x * k) / k;
    return {day: d, declination: round(orbit.declination, 10), distance: round(orbit.distance * AU_MKM, 10),
        noonheight: round(Math.max(day.noon, 0), 10), daylight: round(day.daylight, 10),
        insolation: Math.round(day.insolation), seasons: seasonsAt(orbit.longitude)};
};

/**
 * A seed from a text (a polynomial hash below 2^32, in plain arithmetic): not used by the orrery (nothing in it is
 * chance), kept for the module interface.
 *
 * @param {string} text The text.
 * @returns {number}
 */
export const hashSeed = (text) => {
    let h = 7;
    const s = String(text);
    for (let i = 0; i < s.length; i++) {
        h = (h * 31 + s.charCodeAt(i)) % 4294967296;
    }
    return h;
};

/** @var {string} The bodies' shader: day and night, a grid of the special latitudes, the heat map. */
const VERTEX = `
varying vec3 vNormalW;
varying vec3 vLocal;
void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vLocal = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `
uniform vec3 uSun;
uniform vec3 uAxis;
uniform vec3 uBase;
uniform float uMode;
uniform float uGrid;
uniform float uDecl;
uniform float uDist;
uniform float uPin;
uniform float uTop;
varying vec3 vNormalW;
varying vec3 vLocal;
vec3 ramp(float k) {
    k = clamp(k, 0.0, 1.0);
    vec3 c0 = vec3(0.05, 0.10, 0.45);
    vec3 c1 = vec3(0.10, 0.55, 0.95);
    vec3 c2 = vec3(1.00, 0.85, 0.15);
    vec3 c3 = vec3(0.90, 0.12, 0.05);
    if (k < 0.33) { return mix(c0, c1, k / 0.33); }
    if (k < 0.66) { return mix(c1, c2, (k - 0.33) / 0.33); }
    return mix(c2, c3, (k - 0.66) / 0.34);
}
void main() {
    vec3 n = normalize(vNormalW);
    float lit = dot(n, normalize(uSun));
    float lat = asin(clamp(dot(n, normalize(uAxis)), -1.0, 1.0));
    float shade = 0.12 + 0.88 * smoothstep(-0.08, 0.12, lit) * max(lit, 0.25);
    vec3 colour = uBase * shade;
    if (uMode > 0.5 && uMode < 1.5) {
        colour = lit > 0.0 ? ramp(lit / (uDist * uDist)) : vec3(0.02, 0.02, 0.06);
    } else if (uMode > 1.5) {
        float c = clamp(-tan(lat) * tan(uDecl), -1.0, 1.0);
        float h0 = acos(c);
        float q = 1361.0 / 3.14159265 / (uDist * uDist) * (h0 * sin(lat) * sin(uDecl) + cos(lat) * cos(uDecl) * sin(h0));
        colour = ramp(max(q, 0.0) / uTop) * (0.55 + 0.45 * smoothstep(-0.1, 0.1, lit));
    }
    if (uGrid > 0.5) {
        float deg = lat * 57.2957795;
        float w = fwidth(deg) * 1.2;
        float line = 0.0;
        line = max(line, 1.0 - smoothstep(0.0, w, abs(deg)));
        line = max(line, 1.0 - smoothstep(0.0, w, abs(abs(deg) - 23.44)));
        line = max(line, 1.0 - smoothstep(0.0, w, abs(abs(deg) - 66.56)));
        colour = mix(colour, vec3(0.95, 0.95, 0.95), line * 0.6);
        float pin = 1.0 - smoothstep(0.0, w * 1.5, abs(deg - uPin));
        colour = mix(colour, vec3(1.0, 0.2, 0.6), pin * 0.9);
    }
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
}`;

/**
 * Draw the Sun, the Earth and the Moon in an exhibit.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {parent (the exhibit's frame, origin the Sun's centre), strings (optional words for the
 *     label: {spring, summer, autumn, winter, north, south}), lang (for the date)}
 * @returns {Object} {draw(acc, values), outputs(acc, values), dispose()}
 */
export const create = (THREE, options) => {
    const holder = new THREE.Group();
    holder.name = 'vrroomsim-orrery';
    options.parent.add(holder);
    const disposables = [];
    const keep = (thing) => {
        disposables.push(thing);
        return thing;
    };
    // The Sun: bright, unlit, with a soft halo.
    const sun = new THREE.Mesh(keep(new THREE.SphereGeometry(SIZES.sun, 48, 24)),
        keep(new THREE.MeshBasicMaterial({color: 0xffd36b})));
    sun.name = 'vrroomsim-orrery-sun';
    const halo = new THREE.Mesh(keep(new THREE.SphereGeometry(SIZES.sun * 1.35, 32, 16)),
        keep(new THREE.MeshBasicMaterial({color: 0xffb347, transparent: true, opacity: 0.18, side: THREE.BackSide,
            depthWrite: false})));
    halo.name = 'vrroomsim-orrery-halo';
    halo.raycast = () => null;
    holder.add(sun, halo);
    // The Earth's orbit: the real oval, faint.
    const points = [];
    for (let i = 0; i <= 256; i++) {
        points.push(new THREE.Vector3(...earthAt(orbitAt(YEAR_DAYS * i / 256))));
    }
    const orbit = new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints(points)),
        keep(new THREE.LineBasicMaterial({color: 0x8aa4c8, transparent: true, opacity: 0.45})));
    orbit.name = 'vrroomsim-orrery-orbit';
    orbit.raycast = () => null;
    holder.add(orbit);
    // The Earth: tilted towards Polaris (its own +y along AXIS); its spin turns it about that axis.
    const tilt = new THREE.Group();
    tilt.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...AXIS));
    const spin = new THREE.Group();
    tilt.add(spin);
    const uniforms = (base, grid) => ({uSun: {value: new THREE.Vector3(1, 0, 0)}, uAxis: {value: new THREE.Vector3(...AXIS)},
        uBase: {value: new THREE.Color(base)}, uMode: {value: 0}, uGrid: {value: grid}, uDecl: {value: 0}, uDist: {value: 1},
        uPin: {value: 35.7}, uTop: {value: HEAT_TOP}});
    const earthMaterial = keep(new THREE.ShaderMaterial({uniforms: uniforms(0x2f6fb5, 1), vertexShader: VERTEX,
        fragmentShader: FRAGMENT}));
    const earth = new THREE.Mesh(keep(new THREE.SphereGeometry(SIZES.earth, 64, 32)), earthMaterial);
    earth.name = 'vrroomsim-orrery-earth';
    spin.add(earth);
    // The axis through the poles, longer at the north end.
    const axisLine = new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -SIZES.earth * 1.4, 0),
        new THREE.Vector3(0, SIZES.earth * 1.9, 0)])), keep(new THREE.LineBasicMaterial({color: 0xffffff})));
    axisLine.name = 'vrroomsim-orrery-axis';
    axisLine.raycast = () => null;
    tilt.add(axisLine);
    // The pin: a small marker on the Earth at the latitude, on the meridian facing +x at the start.
    const pin = new THREE.Mesh(keep(new THREE.SphereGeometry(0.035, 12, 8)), keep(new THREE.MeshBasicMaterial({color: 0xff3399})));
    pin.name = 'vrroomsim-orrery-pin';
    spin.add(pin);
    holder.add(tilt);
    // The Moon, lit by the Sun in the same shader, no grid.
    const moonMaterial = keep(new THREE.ShaderMaterial({uniforms: uniforms(0xbdbdbd, 0), vertexShader: VERTEX,
        fragmentShader: FRAGMENT}));
    const moon = new THREE.Mesh(keep(new THREE.SphereGeometry(SIZES.moon, 32, 16)), moonMaterial);
    moon.name = 'vrroomsim-orrery-moon';
    holder.add(moon);
    // The label over the Earth: the date and each hemisphere's season, facing the viewer.
    const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    let label = null;
    let texture = null;
    if (canvas) {
        canvas.width = 512;
        canvas.height = 160;
        texture = keep(new THREE.CanvasTexture(canvas));
        texture.colorSpace = THREE.SRGBColorSpace;
        label = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.6, 0.5)),
            keep(new THREE.MeshBasicMaterial({map: texture, transparent: true, depthWrite: false})));
        label.name = 'vrroomsim-orrery-label';
        label.raycast = () => null;
        label.onBeforeRender = (renderer, scene, camera) => {
            label.quaternion.copy(camera.quaternion);
            if (label.parent) {
                const q = new THREE.Quaternion();
                label.parent.getWorldQuaternion(q);
                label.quaternion.premultiply(q.invert());
            }
        };
        holder.add(label);
    }
    const words = Object.assign({spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter', north: 'North',
        south: 'South'}, options.strings || {});
    const lang = options.lang || (typeof document !== 'undefined' && document.documentElement.lang) || 'en';
    let dateFormat = null;
    try {
        dateFormat = new Intl.DateTimeFormat(lang, {month: 'long', day: 'numeric', timeZone: 'UTC'});
    } catch (e) {
        dateFormat = new Intl.DateTimeFormat('en', {month: 'long', day: 'numeric', timeZone: 'UTC'});
    }
    const dateText = (d) => dateFormat.format(new Date(Date.UTC(2026, 0, 1) + Math.floor(d) * 86400000));
    let drawnLabel = '';
    // The words in the user's language, when the page has Moodle's string loader (not in the node tests).
    if (!options.strings && typeof window !== 'undefined' && typeof window.require === 'function') {
        const keys = ['spring', 'summer', 'autumn', 'winter', 'north', 'south'];
        window.require(['core/str'], (str) => {
            str.getStrings(keys.map((key) => ({key: `label_${key}`, component: 'vrroomsim_orrery'}))).then((list) => {
                const more = {};
                keys.forEach((key, i) => {
                    more[key] = list[i];
                });
                Object.assign(words, more);
                drawnLabel = '';
                return null;
            }).catch(() => null);
        });
    }
    const sunDir = new THREE.Vector3();
    const toWorld = new THREE.Vector3();

    return {
        /**
         * Place the bodies for these accumulators and values.
         *
         * @param {number[]} acc The accumulators now.
         * @param {number[]} values The values.
         */
        draw(acc, values) {
            const v = clampValues(values);
            const d = dayOf(acc, values);
            const at = orbitAt(d);
            const e = earthAt(at);
            tilt.position.set(e[0], e[1], e[2]);
            spin.rotation.y = 2 * Math.PI * ((Number(acc[1]) || 0) % 1);
            const phi = v[3] * RAD;
            pin.position.set(SIZES.earth * Math.cos(phi), SIZES.earth * Math.sin(phi), 0);
            // The direction to the Sun from the Earth, in the world (the exhibit may be turned).
            holder.updateMatrixWorld(true);
            sunDir.set(-e[0], -e[1], -e[2]).normalize().transformDirection(holder.matrixWorld);
            toWorld.set(...AXIS).transformDirection(holder.matrixWorld);
            const u = earthMaterial.uniforms;
            u.uSun.value.copy(sunDir);
            u.uAxis.value.copy(toWorld);
            u.uMode.value = v[4];
            u.uDecl.value = at.declination * RAD;
            u.uDist.value = at.distance;
            u.uPin.value = v[3];
            const m = moonAt(d);
            moon.visible = v[2] === 1;
            moon.position.set(e[0] + SIZES.moonOrbit * m[0], e[1] + SIZES.moonOrbit * m[1], e[2] + SIZES.moonOrbit * m[2]);
            const toSun = new THREE.Vector3(-moon.position.x, -moon.position.y, -moon.position.z).normalize()
                .transformDirection(holder.matrixWorld);
            moonMaterial.uniforms.uSun.value.copy(toSun);
            if (label) {
                label.position.set(e[0], e[1] + SIZES.earth + 0.55, e[2]);
                const seasons = seasonsAt(at.longitude);
                const text = [dateText(d), `${words.north}: ${words[seasons[0]]}`, `${words.south}: ${words[seasons[1]]}`];
                const key = text.join('|');
                if (key !== drawnLabel) {
                    drawnLabel = key;
                    const ctx = canvas.getContext('2d');
                    ctx.clearRect(0, 0, canvas.width, canvas.height);
                    ctx.fillStyle = 'rgba(18, 22, 28, 0.85)';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.fillStyle = '#f4f6f8';
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'top';
                    ctx.font = 'bold 44px sans-serif';
                    ctx.fillText(text[0], canvas.width / 2, 10, canvas.width - 20);
                    ctx.font = '34px sans-serif';
                    ctx.fillText(`${text[1]} · ${text[2]}`, canvas.width / 2, 84, canvas.width - 20);
                    texture.needsUpdate = true;
                }
            }
        },

        /**
         * The readouts now (the date and the seasons as text, in this browser's language).
         *
         * @param {number[]} acc The accumulators now.
         * @param {number[]} values The values.
         * @returns {Object} {date, seasonnorth, seasonsouth, distance, noonheight, daylight, insolation}
         */
        outputs(acc, values) {
            const r = readings(acc, values);
            return {date: dateText(r.day), seasonnorth: words[r.seasons[0]], seasonsouth: words[r.seasons[1]],
                distance: r.distance, noonheight: r.noonheight, daylight: r.daylight, insolation: r.insolation};
        },

        /**
         * Words for the label once the language strings are here.
         *
         * @param {Object} more {spring, summer, autumn, winter, north, south}
         */
        setStrings(more) {
            Object.assign(words, more || {});
            drawnLabel = '';
        },

        /** Release the meshes, materials and textures. */
        dispose() {
            if (holder.parent) {
                holder.parent.remove(holder);
            }
            disposables.forEach((thing) => thing.dispose());
        },
    };
};
