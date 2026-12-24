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
 * The tides: the numbers (dev-docs phenomena/facts/32-tides.md).
 *
 * Two scenes that are never mixed. The ideal ocean, deep everywhere and without land, shows the cause: seen from above the
 * north pole, the Moon to the right. The real ocean shows one basin in which high water runs round a still point, and typical
 * curves of five ports. A cycle is 57 days by the Moon, nearly two months from new Moon to new Moon: then place, Moon and Sun
 * are as they were (to 0.7 degrees), and nothing jumps. SI units inside; times in hours, angles in degrees.
 *
 * @module     vrroomsim_phenomena/tides/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const RAD = Math.PI / 180;

/** @var {number} Gravity's constant, the Earth's radius (m) and pull (m/s2). */
const G = 6.674e-11;
const RADIUS = 6.371e6;
const PULL = 9.81;

/** @var {Object} Mass (kg) and mean distance (m). */
const MOON = {mass: 7.346e22, away: 3.844e8};
const SUN = {mass: 1.9884e30, away: 1.496e11};

/** @var {number} From new Moon to new Moon (h), and the day by the Moon (h). */
export const MONTH = 29.53 * 24;
export const LUNARDAY = 24 * 29.53 / 28.53;

/** @var {number} How long a cycle is (h). */
export const CYCLE = 57 * LUNARDAY;

/** @var {Object} The parts of a tide: degrees an hour. */
export const PARTS = {M2: 28.984104, S2: 30, N2: 28.43973, K1: 15.041069, O1: 13.943035};

/** @var {Object[]} Ports: height (m) and lag (degrees) of each part, in the order of PARTS. NOAA CO-OPS. */
export const PORTS = [
    {id: 'boston', high: [1.371, 0.208, 0.305, 0.143, 0.116], lag: [109.2, 146.2, 76.7, 205.6, 187.1]},
    {id: 'sanfrancisco', high: [0.576, 0.137, 0.122, 0.370, 0.230], lag: [208.2, 216.2, 183.2, 225.4, 208.4]},
    {id: 'pensacola', high: [0.017, 0.005, 0.003, 0.125, 0.122], lag: [172.1, 175.9, 195.9, 58.2, 47.9]},
    {id: 'honolulu', high: [0.171, 0.056, 0.033, 0.149, 0.081], lag: [59.4, 54.7, 48.8, 226.8, 215.9]},
    {id: 'eastport', high: [2.648, 0.415, 0.542, 0.155, 0.118], lag: [98.4, 138.8, 67.0, 195.5, 176.3]},
];

/** @var {number} Seconds a cycle takes: a day goes by in about 8. */
const SECONDS = 480;

export const PARAMS = [
    {id: 'ocean', min: 0, max: 1, step: 1, start: 0},
    {id: 'pull', min: 0, max: 2, step: 1, start: 2},
    {id: 'away', min: 363300, max: 405500, step: 100, start: 384400},
    {id: 'tilt', min: -20, max: 20, step: 5, start: 0},
    {id: 'north', min: 0, max: 30, step: 30, start: 0},
    {id: 'half', min: 0, max: 1, step: 1, start: 0},
    {id: 'port', min: 0, max: 4, step: 1, start: 0},
    {id: 'span', min: 0, max: 1, step: 1, start: 0},
];

/**
 * How much more the near side of the Earth is pulled than its middle.
 *
 * @param {Object} body MOON or SUN
 * @param {number} [away] m
 * @returns {number} m/s2
 */
const stretch = (body, away = body.away) => 2 * G * body.mass * RADIUS / Math.pow(away, 3);

/**
 * The tidal pull along the line to the Moon, and to the Sun.
 *
 * @param {number} [away] The Moon's distance (km).
 * @returns {number} m/s2
 */
export const moonPull = (away = MOON.away / 1000) => stretch(MOON, away * 1000);
export const sunPull = () => stretch(SUN);

/**
 * The sideways pull on the water, along the ground.
 *
 * @param {number} angle From the place right under the Moon (degrees).
 * @param {number} [away] The Moon's distance (km).
 * @returns {number} m/s2; above 0: towards the place under the Moon, below 0: towards the one opposite
 */
export const sideways = (angle, away = MOON.away / 1000) => 0.75 * moonPull(away) * Math.sin(2 * angle * RAD);

/**
 * How high the ideal ocean stands.
 *
 * @param {number} pull The tidal pull of what lifts it (m/s2).
 * @param {number} cosine Of the angle between the place and what lifts it.
 * @returns {number} m
 */
const height = (pull, cosine) => pull * RADIUS / (4 * PULL) * (3 * cosine * cosine - 1);

/**
 * The ideal ocean's height under the Moon alone.
 *
 * @param {number} angle From the place right under it (degrees).
 * @param {number} [away] km
 * @returns {number} m
 */
export const moonHeight = (angle, away) => height(moonPull(away), Math.cos(angle * RAD));

/**
 * What lifts the ideal ocean, and where it stands.
 *
 * @param {number} hours Since new Moon.
 * @param {Object} v
 * @returns {Object[]} {id, pull (m/s2), east (degrees from the Moon's line), north (degrees from the equator)}
 */
export const bodies = (hours, v) => [
    // The Moon goes on eastward from the Sun, once round in a month. The Sun stays over the equator here.
    ...(v.pull !== 1 ? [{id: 'moon', pull: moonPull(v.away), east: 0, north: v.tilt}] : []),
    ...(v.pull !== 0 ? [{id: 'sun', pull: sunPull(), east: -hours / MONTH * 360, north: 0}] : []),
];

/**
 * A direction: which way, how far from the equator, as a vector: [to the Moon's line, to the north, to the east].
 *
 * @param {number} east degrees
 * @param {number} north degrees
 * @returns {number[]} One long
 */
export const towards = (east, north) => [Math.cos(north * RAD) * Math.cos(east * RAD), Math.sin(north * RAD),
    Math.cos(north * RAD) * Math.sin(east * RAD)];

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * How high the water stands in a direction, and which way it is pulled along the ground.
 *
 * @param {number[]} way As towards() gives it.
 * @param {Object[]} list As bodies() gives it.
 * @returns {Object} {high (m), side: [x, y, z] (m/s2)}
 */
export const water = (way, list) => {
    const side = [0, 0, 0];
    let high = 0;
    list.forEach(({pull, east, north}) => {
        const to = towards(east, north);
        const cosine = dot(way, to);
        high += height(pull, cosine);
        [0, 1, 2].forEach((k) => {
            side[k] += 1.5 * pull * cosine * (to[k] - cosine * way[k]);
        });
    });
    return {high, side};
};

/**
 * The ideal ocean's height at a place.
 *
 * @param {number} east How far east of the Moon's line the place is (degrees).
 * @param {number} north Its latitude (degrees).
 * @param {number} hours Since new Moon.
 * @param {Object} v
 * @returns {number} m
 */
export const ideal = (east, north, hours, v) => water(towards(east, north), bodies(hours, v)).high;

/**
 * From the lowest to the highest water in one turn, at the latitude of the place that is watched.
 *
 * @param {number} hours Since new Moon.
 * @param {Object} v
 * @returns {number} m
 */
export const range = (hours, v) => {
    const list = bodies(hours, v);
    const all = Array.from({length: 180}, (_, i) => water(towards(i * 2, v.north || 0), list).high);
    return Math.max(...all) - Math.min(...all);
};

/**
 * How fast a long wave runs, and how deep the sea would have to be for it to keep up with the Moon at the equator.
 *
 * @param {number} deep m
 * @returns {number} m/s
 */
export const waveSpeed = (deep) => Math.sqrt(PULL * deep);
export const depthNeeded = () => Math.pow(4.0075e7 / (LUNARDAY * 3600), 2) / PULL;

/**
 * The water of a simple basin: high water runs round a still point.
 *
 * @param {number} x East of the still point, -1 to 1.
 * @param {number} y North of it.
 * @param {number} hours
 * @param {number} half 0: the northern half of the Earth, 1: the southern.
 * @returns {number} -1 to 1 at the shore
 */
export const basin = (x, y, hours, half) => {
    const turn = PARTS.M2 * hours * RAD;
    return x * Math.cos(turn) + (half ? -1 : 1) * y * Math.sin(turn);
};

/**
 * A port's typical curve: no prediction for a date.
 *
 * @param {number} port Its number.
 * @param {number} hours
 * @param {string[]} [parts] Which parts; all without.
 * @returns {number} m above and below the mean
 */
export const curve = (port, hours, parts = Object.keys(PARTS)) => Object.entries(PARTS).reduce((sum, [id, speed], i) =>
    sum + (parts.includes(id) ? PORTS[port].high[i] * Math.cos((speed * hours - PORTS[port].lag[i]) * RAD) : 0), 0);

/**
 * From one spring tide to the next.
 *
 * @returns {number} days
 */
export const springs = () => 360 / (PARTS.S2 - PARTS.M2) / 24;

export const rate = () => 1 / SECONDS;

export const real = () => CYCLE * 3600;

/**
 * The settings that count: the others are not offered.
 *
 * @param {Object} v
 * @returns {string[]} Their ids
 */
export const offers = (v) => (v.ocean === 1 ? ['ocean', 'half', 'port', 'span']
    : ['ocean', 'pull', ...(v.pull === 1 ? [] : ['away', 'tilt']), 'north']);

/**
 * The readouts that count.
 *
 * @param {Object} v
 * @returns {string[]} Their ids
 */
export const shows = (v) => (v.ocean === 1 ? ['shore', 'port'] : ['day', 'now', 'range']);

// The place turns with the Earth, once in a day by the Moon.
const placeAt = (hours) => hours / LUNARDAY * 360 % 360;

/**
 * When the water at the place is highest or lowest, between two times.
 *
 * @param {Object} v
 * @param {number} from h
 * @param {number} to h
 * @param {number} way 1: highest, -1: lowest
 * @returns {number} h
 */
const turning = (v, from, to, way) => {
    let best = from;
    let most = -Infinity;
    for (let hours = from; hours <= to; hours += 1 / 30) {
        const high = way * ideal(placeAt(hours), v.north || 0, hours, v);
        [best, most] = high > most ? [hours, high] : [best, most];
    }
    return best;
};

export const moments = (v) => {
    const at = (hours) => hours / CYCLE;
    if (v.ocean === 1) {
        const round = 360 / PARTS.M2;
        return {east: 0, quarterlater: at(round / 4), west: at(round / 2)};
    }
    // The low water between the two high ones, the second high water, and the next first one.
    const day = v.pull === 1 ? 24 : LUNARDAY;
    const far = turning(v, 0.4 * day, 0.6 * day, 1);
    const list = {low: at(turning(v, 0, far, -1)), far: at(far), near: at(turning(v, 0.9 * day, 1.1 * day, 1))};
    // Only Sun and Moon together make spring and neap tides.
    return v.pull === 2 ? Object.assign({newmoon: 0}, list, Object.fromEntries(['first', 'full', 'last'].map((id, i) =>
        [id, at((i + 1) / 4 * MONTH)]))) : list;
};

/** @var {number[]} How many points of a curve are drawn: of two days, of a month. */
const POINTS = [240, 1440];

export const state = (turn, v) => {
    const hours = turn % 1 * CYCLE;
    const common = {hours: hours, day: hours % MONTH / 24};
    if (v.ocean === 1) {
        const span = v.span ? MONTH : 48;
        const from = v.span ? Math.floor(hours / MONTH) * MONTH : hours - span / 2;
        const count = POINTS[Number(v.span === 1)];
        return Object.assign(common, {scene: 'real', global: false, land: true, half: v.half, port: v.port,
            turned: (v.half ? -1 : 1) * PARTS.M2 * hours % 360, now: curve(v.port, hours),
            curve: Array.from({length: count}, (_, i) => curve(v.port, from + span * i / (count - 1))),
            from: from, span: span, at: (hours - from) / span});
    }
    // The place that is watched stands under the Moon at new Moon, and goes round with the Earth.
    const place = placeAt(hours);
    return Object.assign(common, {scene: 'ideal', global: true, land: false, place: place, north: v.north || 0,
        phase: hours / MONTH * 360 % 360, tilt: v.tilt, away: v.away, pull: v.pull, bodies: bodies(hours, v),
        now: ideal(place, v.north || 0, hours, v), range: range(hours, v)});
};

export const measure = (s) => ({
    day: s.scene === 'ideal' ? s.day : null, now: s.scene === 'ideal' ? s.now : null, port: s.scene === 'real' ? s.now : null,
    range: s.scene === 'ideal' ? s.range : null,
    // At which shore high water is: 0 east, 1 north, 2 west, 3 south; the nearest.
    shore: s.scene === 'ideal' ? null : Math.round((s.turned + 360) % 360 / 90) % 4,
});
