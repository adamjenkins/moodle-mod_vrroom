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
 * curves of five ports. A cycle is one month from new Moon to new Moon. SI units inside; times in hours, angles in degrees.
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

/** @var {number} Seconds a month takes. */
const SECONDS = 240;

export const PARAMS = [
    {id: 'ocean', min: 0, max: 1, step: 1, start: 0},
    {id: 'pull', min: 0, max: 2, step: 1, start: 2},
    {id: 'away', min: 363300, max: 405500, step: 100, start: 384400},
    {id: 'tilt', min: -20, max: 20, step: 5, start: 0},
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
 * The ideal ocean's height at a place.
 *
 * @param {number} east How far east of the Moon's line the place is (degrees).
 * @param {number} north Its latitude (degrees).
 * @param {number} hours Since new Moon.
 * @param {Object} v
 * @returns {number} m
 */
export const ideal = (east, north, hours, v) => {
    const cosine = (angle, tilt) => Math.cos(tilt * RAD) * Math.cos(north * RAD) * Math.cos(angle * RAD)
        + Math.sin(tilt * RAD) * Math.sin(north * RAD);
    // The Moon goes on eastward from the Sun, once round in a month.
    const phase = hours / MONTH * 360;
    return (v.pull !== 1 ? height(moonPull(v.away), cosine(east, v.tilt)) : 0)
        + (v.pull !== 0 ? height(sunPull(), cosine(east + phase, 0)) : 0);
};

/**
 * From low to high water at the equator, on a day of the month.
 *
 * @param {number} hours Since new Moon.
 * @param {Object} v
 * @returns {number} m
 */
export const range = (hours, v) => {
    const all = Array.from({length: 360}, (_, east) => ideal(east, 0, hours, v));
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

export const real = () => MONTH * 3600;

export const moments = (v) => {
    const at = (hours) => hours / MONTH;
    if (v.ocean === 1) {
        const round = 360 / PARTS.M2;
        return {east: 0, quarterlater: at(round / 4), west: at(round / 2)};
    }
    return {newmoon: 0, low: at(LUNARDAY / 4), far: at(LUNARDAY / 2), near: at(LUNARDAY), first: 0.25, full: 0.5, last: 0.75};
};

/** @var {number} How many points of a curve are drawn. */
const POINTS = 240;

export const state = (turn, v) => {
    const hours = turn % 1 * MONTH;
    const common = {hours: hours, day: hours / 24};
    if (v.ocean === 1) {
        const span = v.span ? MONTH : 48;
        const from = v.span ? 0 : hours - span / 2;
        return Object.assign(common, {scene: 'real', global: false, land: true, half: v.half, port: v.port,
            turned: (v.half ? -1 : 1) * PARTS.M2 * hours % 360, now: curve(v.port, hours),
            curve: Array.from({length: POINTS}, (_, i) => curve(v.port, from + span * i / (POINTS - 1))),
            at: (hours - from) / span});
    }
    // The place that is watched stands under the Moon at new Moon, and goes round with the Earth.
    const place = hours / LUNARDAY * 360 % 360;
    return Object.assign(common, {scene: 'ideal', global: true, land: false, place: place, phase: hours / MONTH * 360, tilt: v.tilt,
        away: v.away, now: ideal(place, 0, hours, v), range: range(hours, v)});
};

export const measure = (s) => ({
    day: s.day, now: s.now, range: s.scene === 'ideal' ? s.range : 0,
    turned: s.scene === 'ideal' ? s.place : (s.turned + 360) % 360,
});
