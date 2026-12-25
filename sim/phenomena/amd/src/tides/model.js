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
 * Three scenes that are never mixed. The ideal ocean, deep everywhere and without land, shows the cause: seen from above the
 * north pole, the Moon to the right. Then a simple basin in which high water runs round a still point, and typical
 * curves of five ports. A cycle is 57 days by the Moon, nearly two months from new Moon to new Moon: then place, Moon and Sun
 * are as they were (to 0.76 degrees); the curve of a port begins anew
 * on a new sheet. SI units inside; times in hours, angles in degrees.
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
    {id: 'ocean', min: 0, max: 2, step: 1, start: 0},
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
    // The Moon goes on eastward from the Sun, once round in a month. The Sun stays over the equator here; so the Moon is only
    // off it when it pulls alone: both together would make a sky that cannot be.
    ...(v.pull !== 1 ? [{id: 'moon', pull: moonPull(v.away), east: 0, north: v.pull === 0 ? v.tilt : 0}] : []),
    // Alone, the Sun is what the view turns with.
    ...(v.pull !== 0 ? [{id: 'sun', pull: sunPull(), east: v.pull === 1 ? 0 : -hours / MONTH * 360, north: 0}] : []),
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

/**
 * How long after new or full Moon the spring tide comes at a port (NOAA's glossary: age of phase inequality).
 *
 * @param {number} port Its number.
 * @returns {number} hours
 */
export const springDelay = (port) => 0.984 * (PORTS[port].lag[1] - PORTS[port].lag[0]);

/**
 * How long a round is (h): for a port full sheets of paper, 29 of two days or two of a month,
 * so that the next round begins on a new one.
 *
 * @param {Object} v
 * @returns {number}
 */
const roundOf = (v) => (v.ocean === 2 ? (v.span ? 2 * MONTH : 58 * 24) : CYCLE); // eslint-disable-line no-nested-ternary

export const rate = (v) => CYCLE / roundOf(v) / SECONDS;

/**
 * Another round is as long as it is: the time that has gone by stays.
 *
 * @param {number} turn
 * @param {Object} before
 * @param {Object} next
 * @returns {number}
 */
export const rebase = (turn, before, next) => turn % 1 * roundOf(before) / roundOf(next) % 1;

export const real = (v) => roundOf(v) * 3600;

/**
 * The settings that count: the others are not offered.
 *
 * @param {Object} v
 * @returns {string[]} Their ids
 */
export const offers = (v) => [
    ['ocean', 'pull', ...(v.pull === 1 ? [] : ['away']), ...(v.pull === 0 ? ['tilt'] : []), 'north'],
    ['ocean', 'half'],
    ['ocean', 'port', 'span'],
][v.ocean];

/**
 * The readouts that count: days are counted from new Moon only where Moon and Sun are both there.
 *
 * @param {Object} v
 * @returns {string[]} Their ids
 */
export const shows = (v) => [[v.pull === 2 ? 'day' : 'days', 'now', 'range'], ['days', 'shore'], ['days', 'port']][v.ocean];

// The place turns with the Earth, once in a day by the Moon, or by the Sun alone.
const dayOf = (v) => (v.pull === 1 ? 24 : LUNARDAY);
const placeAt = (hours, v) => hours / dayOf(v) * 360 % 360;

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
        const high = way * ideal(placeAt(hours, v), v.north || 0, hours, v);
        [best, most] = high > most ? [hours, high] : [best, most];
    }
    return best;
};

export const moments = (v) => {
    const at = (hours) => hours / roundOf(v);
    if (v.ocean === 1) {
        const round = 360 / PARTS.M2;
        return {eastshore: 0, quarter: at(round / 4), westshore: at(round / 2)};
    }
    if (v.ocean === 2) {
        // The highest and the lowest water of the first day by the Moon, away from its ends.
        const all = Array.from({length: 1400}, (_, i) => 0.5 + i / 60).map((hours) => [hours, curve(v.port, hours)])
            .filter(([hours, high]) => (high - curve(v.port, hours - 0.3)) * (high - curve(v.port, hours + 0.3)) > 0);
        const most = (way) => all.reduce((best, q) => (way * q[1] > way * best[1] ? q : best))[0];
        return {porthigh: at(most(1)), portlow: at(most(-1))};
    }
    // The low water between the two high ones, the second high water, and the next first one.
    const day = dayOf(v);
    const far = turning(v, 0.4 * day, 0.6 * day, 1);
    const list = {low: at(turning(v, 0, far, -1)), far: at(far), near: at(turning(v, 0.9 * day, 1.1 * day, 1))};
    // Only Sun and Moon together make spring and neap tides.
    return v.pull === 2 ? Object.assign({newmoon: 0}, list, Object.fromEntries(['first', 'full', 'last'].map((id, i) =>
        [id, at((i + 1) / 4 * MONTH)]))) : list;
};

/**
 * How long a moment's title is true: the water doesn't stand still.
 *
 * @param {Object} v
 * @returns {Object} {moment: turns}
 */
export const lasts = (v) => [
    {low: 1 / CYCLE, far: 1 / CYCLE, near: 1 / CYCLE},
    {eastshore: 1.5 / CYCLE, quarter: 1.5 / CYCLE, westshore: 1.5 / CYCLE},
    {porthigh: 1 / roundOf(v), portlow: 1 / roundOf(v)},
][v.ocean];

/** @var {number[]} How many points of a curve are drawn: of two days, of a month. */
const POINTS = [240, 1440];

export const state = (turn, v) => {
    const hours = turn % 1 * roundOf(v);
    const common = {hours: hours, day: hours % MONTH / 24, days: hours / 24};
    if (v.ocean === 1) {
        return Object.assign(common, {scene: 'basin', global: false, land: true, half: v.half,
            turned: (v.half ? -1 : 1) * PARTS.M2 * hours % 360});
    }
    if (v.ocean === 2) {
        // A sheet of paper, along which the time runs; then the next one. So one sees where the curve begins anew.
        const span = v.span ? MONTH : 48;
        const from = Math.floor(hours / span) * span;
        const count = POINTS[Number(v.span === 1)];
        return Object.assign(common, {scene: 'port', global: false, land: true, port: v.port, now: curve(v.port, hours),
            curve: Array.from({length: count}, (_, i) => curve(v.port, from + span * i / (count - 1))),
            from: from, span: span, at: (hours - from) / span});
    }
    // The place that is watched stands under the Moon at new Moon, and goes round with the Earth.
    const place = placeAt(hours, v);
    return Object.assign(common, {scene: 'ideal', global: true, land: false, place: place, north: v.north || 0,
        phase: v.pull === 1 ? 0 : hours / MONTH * 360 % 360, tilt: v.pull === 0 ? v.tilt : 0,
        away: v.away, pull: v.pull, bodies: bodies(hours, v),
        now: ideal(place, v.north || 0, hours, v), range: range(hours, v)});
};

export const measure = (s) => {
    const [ideally, basinly] = [s.scene === 'ideal', s.scene === 'basin'];
    const both = ideally && s.pull === 2;
    return {
        day: both ? s.day : null, days: both ? null : s.days, now: ideally ? s.now : null, range: ideally ? s.range : null,
        // At which shore high water is: 0 east, 1 north, 2 west, 3 south; the nearest.
        shore: basinly ? Math.round((s.turned + 360) % 360 / 90) % 4 : null, port: s.scene === 'port' ? s.now : null,
    };
};
