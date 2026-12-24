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
 * Earthquake waves through the Earth: the numbers (dev-docs phenomena/facts/31-seismic-waves.md).
 *
 * Rays are traced through the sheet's Earth model: along a ray p = r sin(i) / v stays the same. Between two rows of the table the
 * speed is interpolated; within thin shells it follows v = a r^b, for which distance and time have exact formulas.
 * Angles are distances from the earthquake, seen from the Earth's centre (degrees); r in km, times in minutes.
 *
 * @module     vrroomsim_phenomena/earthquake/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The Earth's radius, the outer core's and the inner core's (km). */
export const EARTH = 6371;
export const CORE = 3480;
export const INNER = 1221.5;

/** @var {number[][]} Depth (km), speed of P, speed of S (km/s). Two rows of one depth are a jump. */
const TABLE = [
    [0, 5.80, 3.20], [15, 5.80, 3.20], [15, 6.80, 3.90], [24.4, 6.80, 3.90], [24.4, 8.11, 4.49], [220, 7.99, 4.42],
    [220, 8.56, 4.64], [400, 8.91, 4.77], [400, 9.13, 4.93], [670, 10.27, 5.57], [670, 10.75, 5.95], [771, 11.07, 6.24],
    [1071, 11.58, 6.44], [1571, 12.29, 6.73], [2071, 12.90, 6.97], [2571, 13.48, 7.19], [2741, 13.68, 7.27], [2891, 13.72, 7.26],
    [2891, 8.06, 0], [3371, 8.80, 0], [3871, 9.38, 0], [4371, 9.84, 0], [4871, 10.19, 0], [5149.5, 10.36, 0],
    [5149.5, 11.03, 3.50], [6371, 11.26, 3.67],
];

/** @var {number} The thickest shell the rays are traced through (km). */
const SHELL = 25;

/** @var {number} How long one run is (minutes of the truth), and how long it takes here (s). */
const RUN = 30;
const SECONDS = 60;

/** @var {number[]} Where direct P and direct S are said to be missing (degrees): the usual teaching numbers, "about". */
export const SHADOWS = {p: [104, 140], s: [104, 180]};

/** @var {string[]} How P comes to a station. */
export const WAYS = ['direct', 'creeping', 'outer', 'inner'];

export const PARAMS = [
    {id: 'waves', min: 0, max: 2, step: 1, start: 2},
    {id: 'view', min: 0, max: 2, step: 1, start: 2},
    {id: 'station', min: 5, max: 180, step: 5, start: 60},
    {id: 'place', min: -180, max: 180, step: 15, start: 0},
];

/**
 * The speed of a wave at a depth.
 *
 * @param {string} wave p or s
 * @param {number} depth km
 * @param {boolean} [below] At a jump: the speed under it.
 * @returns {number} km/s
 */
export const speed = (wave, depth, below = false) => {
    const k = wave === 'p' ? 1 : 2;
    // The pieces between two rows that hold this depth: two of them at a row, the upper one first.
    const holds = TABLE.slice(1).map((row, i) => [TABLE[i], row])
        .filter(([a, b]) => b[0] > a[0] && depth >= a[0] && depth <= b[0]);
    const [a, b] = below ? holds[holds.length - 1] : holds[0];
    return a[k] + (b[k] - a[k]) * (depth - a[0]) / (b[0] - a[0]);
};

/**
 * The shells a wave goes through, from the surface to the centre.
 *
 * @param {string} wave
 * @returns {Object[]} {top, foot (radii), over, under (speeds there), bend (the b of v = a r^b)}
 */
const shellsOf = (wave) => {
    const k = wave === 'p' ? 1 : 2;
    const list = [];
    for (let i = 1; i < TABLE.length; i++) {
        const [a, b] = [TABLE[i - 1], TABLE[i]];
        const n = Math.ceil((b[0] - a[0]) / SHELL);
        for (let j = 0; j < n; j++) {
            const [from, to] = [j / n, (j + 1) / n];
            const top = EARTH - a[0] - (b[0] - a[0]) * from;
            const foot = EARTH - a[0] - (b[0] - a[0]) * to;
            const over = a[k] + (b[k] - a[k]) * from;
            const under = a[k] + (b[k] - a[k]) * to;
            // The innermost one, round the centre, has one speed.
            const bend = foot < 1 || !over || !under ? 0 : Math.log(over / under) / Math.log(top / foot);
            list.push({top: top, foot: foot < 1 ? 0 : foot, over: over, under: foot < 1 ? over : under, bend: bend});
        }
    }
    return list;
};

const SHELLS = {p: shellsOf('p'), s: shellsOf('s')};

/**
 * One ray from the surface, down and up again.
 *
 * @param {string} wave p or s
 * @param {number} p The ray's constant, r sin(i) / v (s for each radian).
 * @returns {Object|null} {wave, p, ends ('surface', 'core'), points ([{r, angle, t}], in degrees and minutes), distance, time,
 *     deepest (km), through ('mantle', 'outer', 'inner')}; null for one that a jump throws back
 */
export const trace = (wave, p) => {
    const down = [{r: EARTH, angle: 0, t: 0}];
    let [angle, t] = [0, 0];
    let ends = 'surface';
    for (const shell of SHELLS[wave]) {
        if (!shell.over) {
            // S comes to a liquid: here it stops.
            ends = 'core';
            break;
        }
        const over = shell.top / shell.over;
        const under = shell.foot / shell.under;
        if (p >= over) {
            // It turned at the jump above this shell, not by bending.
            return null;
        }
        const turns = p >= under;
        const share = 1 / (1 - shell.bend);
        angle += share * (Math.acos(p / over) - (turns ? 0 : Math.acos(p / under)));
        t += share * (Math.sqrt(over * over - p * p) - (turns ? 0 : Math.sqrt(under * under - p * p)));
        const r = turns ? shell.top * Math.pow(p / over, share) : shell.foot;
        down.push({r: r, angle: angle * 180 / Math.PI, t: t / 60});
        if (turns) {
            break;
        }
    }
    const last = down[down.length - 1];
    // Up again as it went down.
    const up = down.slice(0, -1).reverse().map((q) => ({r: q.r, angle: 2 * last.angle - q.angle, t: 2 * last.t - q.t}));
    const points = ends === 'core' ? down : [...down, ...up];
    const end = points[points.length - 1];
    const under = last.r > INNER ? 'outer' : 'inner';
    return {wave: wave, p: p, ends: ends, points: points, distance: end.angle, time: end.t, deepest: EARTH - last.r,
        through: last.r >= CORE - 1e-6 ? 'mantle' : under};
};

/**
 * A distance the short way round: a ray that went more than half round comes up on the other side.
 *
 * @param {number} angle degrees
 * @returns {number} 0 to 180
 */
const folded = (angle) => 180 - Math.abs(180 - angle % 360);

/**
 * All rays of one wave, close together, from the steepest to the flattest.
 *
 * @param {string} wave
 * @returns {Object[]} {p, distance, time, deepest, through}, null where none comes up
 */
const curveOf = (wave) => {
    const most = EARTH / speed(wave, 0);
    // Wherever the speed jumps or begins to change otherwise, rays that turn just above and just below it come up far apart:
    // there they are taken closer and closer together. Evenly spread ones step over whole bundles (the first waves at 10 degrees).
    const k = wave === 'p' ? 1 : 2;
    const edges = TABLE.filter((row) => row[k] > 0 && row[0] < EARTH).map((row) => (EARTH - row[0]) / row[k]);
    const list = [1e-6, ...edges.flatMap((e) => Array.from({length: 25}, (_, i) => Math.pow(10, -6 + i / 4))
        .flatMap((off) => [e - off, e + off]))].filter((p) => p > 0 && p < most);
    for (let i = 1; i < 1600; i++) {
        list.push(most * i / 1600);
    }
    return list.sort((a, b) => a - b).map((p) => {
        const ray = trace(wave, p);
        return ray && ray.ends === 'surface'
            ? {p: p, distance: ray.distance, time: ray.time, deepest: ray.deepest, through: ray.through} : null;
    });
};

const curves = {};

/**
 * The rays of one wave (worked out once).
 *
 * @param {string} wave
 * @returns {Object[]}
 */
const curve = (wave) => {
    curves[wave] = curves[wave] || curveOf(wave);
    return curves[wave];
};

/**
 * Where direct rays end and rays through the core begin (degrees).
 *
 * @returns {Object} {p: the last direct P, s: the last direct S, outer: the first P through the outer core,
 *     inner: the first through the inner core}
 */
export const edges = () => {
    const of = (wave, through) => curve(wave).filter((ray) => ray && ray.through === through).map((ray) => folded(ray.distance));
    return {p: Math.max(...of('p', 'mantle')), s: Math.max(...of('s', 'mantle')), outer: Math.min(...of('p', 'outer')),
        inner: Math.min(...of('p', 'inner'))};
};

/**
 * The ray between two others that comes up at a distance.
 *
 * @param {string} wave
 * @param {Object} a One ray of curve().
 * @param {Object} b The next one.
 * @param {number} wanted degrees
 * @returns {Object|null} null when there is none: a jump lies between the two, and throws back what comes between them
 */
const between = (wave, a, b, wanted) => {
    const end = [a, b].find((ray) => Math.abs(ray.distance - wanted) < 0.001);
    if (end) {
        return trace(wave, end.p);
    }
    let [from, to] = [a, b];
    for (let i = 0; i < 30; i++) {
        const middle = trace(wave, (from.p + to.p) / 2);
        if (!middle) {
            return null;
        }
        if ((middle.distance > wanted) === (from.distance > wanted)) {
            from = middle;
        } else {
            to = middle;
        }
    }
    return Math.abs(from.distance - wanted) < 0.01 ? from : null;
};

/**
 * The first direct or refracted wave of a kind at a distance.
 *
 * @param {string} wave
 * @param {number} distance degrees
 * @returns {Object|null} {time (minutes), deepest (km), through, p}; null when none comes
 */
export const arrival = (wave, distance) => {
    const rays = curve(wave);
    let first = null;
    for (let i = 1; i < rays.length; i++) {
        const [a, b] = [rays[i - 1], rays[i]];
        if (!a || !b || a.through !== b.through) {
            continue;
        }
        // Between two rays of one kind; the far side is passed by going on, not by folding back.
        for (const wanted of [distance, 360 - distance]) {
            const [low, high] = [Math.min(a.distance, b.distance), Math.max(a.distance, b.distance)];
            if (wanted < low - 1e-3 || wanted > high + 1e-3) {
                continue;
            }
            const ray = between(wave, a, b, wanted);
            if (ray && (!first || ray.time < first.time)) {
                first = {time: ray.time, deepest: ray.deepest, through: ray.through, p: ray.p};
            }
        }
    }
    return first;
};

/**
 * The angle a P ray leaves the core's edge with, going down into the core.
 *
 * @param {number} angle The angle it comes with, from the vertical (degrees).
 * @returns {number} degrees
 */
export const bent = (angle) => Math.asin(Math.sin(angle * Math.PI / 180) * speed('p', 2891, true) / speed('p', 2891))
    * 180 / Math.PI;

const stations = new Map();

/**
 * What comes to a station, and when.
 *
 * @param {number} distance degrees
 * @returns {Object} {p, s (minutes, null: none direct), way (of WAYS), deepest}
 */
export const record = (distance) => {
    if (!stations.has(distance)) {
        const [p, s] = [arrival('p', distance), arrival('s', distance)];
        // Past the last direct P it creeps round the core's edge, until the first through the inner core comes.
        const way = p ? {mantle: 'direct', outer: 'outer', inner: 'inner'}[p.through] : 'creeping';
        const late = way === 'creeping' ? creeping(distance - edges().p).time : null;
        stations.set(distance, {p: p ? p.time : late, s: s ? s.time : null, way: way, deepest: p ? p.deepest : 0});
    }
    return stations.get(distance);
};

/**
 * Where on a ray a wave is.
 *
 * @param {Object} ray
 * @param {number} t minutes
 * @returns {Object|null} {r, angle, way (which way it goes there, degrees from straight up)}; null when it has come to the
 *     ray's end
 */
export const along = (ray, t) => {
    if (t >= ray.time) {
        return null;
    }
    const i = Math.max(1, ray.points.findIndex((q) => q.t > t));
    const [a, b] = [ray.points[i - 1], ray.points[i]];
    const share = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0;
    const r = a.r + (b.r - a.r) * share;
    return {r: r, angle: a.angle + (b.angle - a.angle) * share,
        way: Math.atan2((b.angle - a.angle) * Math.PI / 180 * r, b.r - a.r) * 180 / Math.PI};
};

/**
 * P that creeps round the edge of the core: down along the last direct ray, a way along the edge, and up again.
 *
 * @param {number} more How far it creeps (degrees).
 * @returns {Object} A ray, as from trace()
 */
export const creeping = (more) => {
    const p = CORE / speed('p', 2891) + 1e-6;
    const ray = trace('p', p);
    const low = (ray.points.length - 1) / 2;
    const late = p * more * Math.PI / 180 / 60;
    const steps = Array.from({length: Math.max(1, Math.round(more))}, (_, i, all = Math.max(1, Math.round(more))) => ({
        r: ray.points[low].r, angle: ray.points[low].angle + more * (i + 1) / all, t: ray.points[low].t + late * (i + 1) / all}));
    const up = ray.points.slice(low + 1).map((q) => ({r: q.r, angle: q.angle + more, t: q.t + late}));
    return Object.assign({}, ray, {points: [...ray.points.slice(0, low + 1), ...steps, ...up], distance: ray.distance + more,
        time: ray.time + late, creeps: true});
};

let fans = null;

/**
 * The rays that are drawn: evenly spread by the angle they leave the earthquake with, those a jump throws back left out.
 *
 * @returns {Object} {p: rays, s: rays, faint: P that creeps round the core's edge, and P through the inner core that comes up in
 *     the P shadow}
 */
export const fan = () => {
    if (!fans) {
        const of = (wave, count) => Array.from({length: count}, (_, i) =>
            trace(wave, EARTH / speed(wave, 24.4, true) * Math.sin(Math.PI / 2 * (i + 0.02) / count))).filter(Boolean);
        const inner = [118, 122, 126, 130, 134, 138, 142].map((angle) => trace('p', arrival('p', angle).p));
        // The last ones that come up directly, so that one sees where the shadows begin.
        const last = (wave, angles) => angles.map((angle) => trace(wave, arrival(wave, angle).p));
        fans = {p: [...of('p', 32), ...last('p', [94, 98])], s: [...of('s', 32), ...last('s', [93, 98, 103])],
            faint: [...[2, 5, 8, 11, 14, 17].map(creeping), ...inner]};
    }
    return fans;
};

const paths = new Map();

/**
 * The paths on which the first P and the first S come to a station.
 *
 * @param {number} distance degrees
 * @returns {Object} {p, s: a ray, as from trace(), or null; its side is -1 when it comes the long way round}
 */
export const path = (distance) => {
    if (!paths.has(distance)) {
        const of = (wave) => {
            const first = arrival(wave, distance);
            if (!first && wave === 'p' && record(distance).way === 'creeping') {
                return creeping(distance - edges().p);
            }
            const ray = first ? trace(wave, first.p) : null;
            return ray && Object.assign(ray, {side: ray.distance > 180 ? -1 : 1});
        };
        paths.set(distance, {p: of('p'), s: of('s')});
    }
    return paths.get(distance);
};

/**
 * What the station's pen writes: still until a wave comes, then shaking. How strong it shakes is not worked out: every wave is
 * drawn alike.
 *
 * @param {number} t minutes
 * @param {Object} at record()
 * @returns {number} -1 to 1
 */
export const pen = (t, at) => [at.p, at.s].reduce((sum, from) => sum + (from !== null && t > from
    ? Math.sin((t - from) * 14) * Math.min(1, (t - from) * 6) * Math.exp(-(t - from) * 0.9) : 0), 0) * 0.7;

export const rate = () => 1 / SECONDS;

export const real = () => RUN * 60;

let named = null;

export const moments = () => {
    if (!named) {
        const minutes = {quake: 0, pcore: toCore('p'), score: toCore('s'), p60: record(60).p, p90: record(90).p, s60: record(60).s,
            pfar: record(180).p, s90: record(90).s, shadows: 26};
        named = Object.fromEntries(Object.entries(minutes).map(([id, t]) => [id, t / RUN]));
    }
    return Object.assign({}, named);
};

/**
 * How long a wave takes straight down to the core's edge.
 *
 * @param {string} wave
 * @returns {number} minutes
 */
function toCore(wave) {
    return trace(wave, 1e-6).points.find((q) => q.r <= CORE + 1e-6).t;
}

/** @var {number} How much too early something counts as come (min): the room rounds a moment to a millionth of the turn. */
const NEAR = 1e-4;

export const state = (turn, v) => {
    const minutes = turn % 1 * RUN;
    const at = record(v.station);
    const shows = {p: v.waves !== 1, s: v.waves !== 0, faint: v.waves !== 1};
    const fronts = (wave) => (shows[wave] ? fan()[wave].map((ray) => along(ray, minutes)) : []);
    return {minutes: minutes, place: v.place, station: v.station, record: at, shows: shows,
        rays: v.view !== 1, fronts: v.view !== 0,
        p: fronts('p'), s: fronts('s'), faint: fronts('faint'), path: path(v.station),
        // What the pen writes: of the waves that are shown.
        writes: {p: shows.p ? at.p : null, s: shows.s ? at.s : null},
        // How the ground shakes: P along the way the wave goes, S across it.
        shake: Math.sin(minutes * 9), run: RUN, shadows: minutes >= 26 - NEAR,
        came: {p: shows.p && at.p !== null && minutes >= at.p - NEAR, s: shows.s && at.s !== null && minutes >= at.s - NEAR}};
};

export const measure = (s) => ({
    minutes: s.minutes,
    way: WAYS.indexOf(s.record.way),
    ptime: s.record.p,
    sway: s.record.s === null ? 1 : 0,
    stime: s.record.s,
    came: Number(s.came.p) + Number(s.came.s),
});
