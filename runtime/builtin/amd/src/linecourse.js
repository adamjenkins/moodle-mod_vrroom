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
 * The way of a thing that goes along a line (a boat, a whale, a basket, a lift; an item's `line`), worked out without a picture:
 * where it is after so many seconds, from stop to stop. By time and not by frames, so that a slow computer arrives when a fast one
 * does. It sets off and stops gently, corners are rounded, and at a stop it stands exactly where its point is.
 *
 * @module     vrroomruntime_builtin/linecourse
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} m/s where the line says nothing. */
const SPEED = 2;

/** @var {number} How fast it gets faster and slower (m/s²): gentle, for headsets too. */
const GENTLE = 0.8;

/** @var {number} So far before and after a corner (m) the way is rounded. */
const ROUND = 1.2;

/** @var {number} How long it stands at a stop on its way (s). */
export const REST = 5;

/** @var {number} The steps a leg is reckoned in. */
const STEPS = 200;

const between = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * The course of a line.
 *
 * @param {Object} line {points: [[x, y, z], ...], stops: [{id, at: which point, name, off, gate}], speed, speeds: [m/s or null for
 *     each point], goes: 'back' | 'round' | 'once'}
 * @param {number} [most] The fastest it may go (m/s): a headset's.
 * @returns {Object} {stops: [{metres, at, id, name, off, gate}] in order, legs(from, to) → seconds, place(from, to, seconds)
 *     → {at: [x, y, z], ahead: [x, y, z] (a unit vector along the way), done}, next(stop, way) → {to, way} or null, round,
 *     period(), nearest(point) → {metres, at, far (how far off the point is), ahead (as the points go)}, when(seconds) →
 *     {stop} or {from, to, seconds}}
 */
export const createCourse = (line, most = Infinity) => {
    const round = line.goes === 'round';
    const points = round ? line.points.concat([line.points[0]]) : line.points;
    const marks = [0];
    points.slice(1).forEach((p, i) => marks.push(marks[i] + between(points[i], p)));
    const length = marks[marks.length - 1];
    const last = line.points.length - 1;
    const named = (line.stops || []).filter((stop) => stop.at >= 0 && stop.at <= last);
    // The ends of a line are stops, and a loop's first point is.
    const all = (round ? [0] : [0, last]).filter((at) => !named.some((stop) => stop.at === at)).map((at) => ({at: at}))
        .concat(named).sort((a, b) => a.at - b.at);
    const stops = all.map((stop) => ({metres: marks[stop.at], at: points[stop.at], id: stop.id || '',
        name: stop.name || '', off: stop.off || null, gate: stop.gate || ''}));
    const wrap = (m) => (round ? ((m % length) + length) % length : Math.max(0, Math.min(length, m)));

    const straight = (metres) => {
        const m = wrap(metres);
        let i = 1;
        while (i < marks.length - 1 && marks[i] < m) {
            i++;
        }
        const t = (m - marks[i - 1]) / ((marks[i] - marks[i - 1]) || 1);
        return points[i - 1].map((v, axis) => v + (points[i][axis] - v) * t);
    };

    // Evened out over a stretch that shrinks to nothing at a stop, and at the ends of a line.
    const rounded = (metres) => {
        const m = wrap(metres);
        const near = Math.min(...stops.flatMap((stop) => [Math.abs(m - stop.metres), length - Math.abs(m - stop.metres)]));
        const half = Math.min(ROUND, near);
        const some = Array.from({length: 9}, (_, i) => straight(m + (i / 4 - 1) * half));
        return [0, 1, 2].map((axis) => some.reduce((sum, p) => sum + p[axis], 0) / some.length);
    };

    const speedAt = (metres) => {
        const m = wrap(metres);
        let i = 0;
        while (i < line.points.length - 1 && marks[i + 1] <= m) {
            i++;
        }
        const own = Array.isArray(line.speeds) ? Number(line.speeds[i]) : 0;
        return Math.min(most, own > 0 ? own : Number(line.speed) || SPEED);
    };

    // From one stop to the next, either way: [metres from its start, seconds] in STEPS steps.
    const tables = new Map();
    const span = (from, to) => {
        const far = stops[to].metres - stops[from].metres;
        // Round a loop it only goes on: past its end back to the first.
        return round && far <= 0 ? far + length : far;
    };
    const table = (from, to) => {
        const key = `${from} ${to}`;
        if (!tables.has(key)) {
            const far = span(from, to);
            const step = Math.abs(far) / STEPS;
            const speeds = Array.from({length: STEPS}, (_, i) => speedAt(stops[from].metres + far * (i + 0.5) / STEPS));
            // No faster than it can have become since the last slower stretch, nor than it can still slow down.
            const eased = speeds.map((v) => v * v);
            let now = 0;
            for (let i = 0; i < STEPS; i++) {
                eased[i] = Math.min(eased[i], now + GENTLE * step);
                now = Math.min(speeds[i] ** 2, now + 2 * GENTLE * step);
            }
            now = 0;
            for (let i = STEPS - 1; i >= 0; i--) {
                eased[i] = Math.min(eased[i], now + GENTLE * step);
                now = Math.min(speeds[i] ** 2, now + 2 * GENTLE * step);
            }
            const times = [0];
            eased.forEach((square, i) => times.push(times[i] + (step ? step / Math.sqrt(square) : 0)));
            tables.set(key, {far, times});
        }
        return tables.get(key);
    };

    // The place of the way nearest to a point: along the straight stretches first, then on the rounded way.
    const nearest = (point) => {
        let [best, metres] = [Infinity, 0];
        points.slice(1).forEach((end, i) => {
            const start = points[i];
            const size = (marks[i + 1] - marks[i]) ** 2 || 1;
            const t = Math.max(0, Math.min(1, [0, 1, 2].reduce((sum, axis) => sum
                + (point[axis] - start[axis]) * (end[axis] - start[axis]), 0) / size));
            const far = between(point, start.map((v, axis) => v + (end[axis] - v) * t));
            if (far < best) {
                [best, metres] = [far, marks[i] + (marks[i + 1] - marks[i]) * t];
            }
        });
        if (best > 2 * ROUND) {
            return {metres: metres, at: straight(metres), far: best, ahead: [0, 0, 1]};
        }
        for (let step = ROUND / 2; step > 0.005; step /= 2) {
            metres = [metres - step, metres, metres + step].map(round ? wrap : (m) => Math.max(0, Math.min(length, m)))
                .reduce((a, b) => (between(point, rounded(b)) < between(point, rounded(a)) ? b : a));
        }
        const [back, on] = [rounded(metres - 0.25), rounded(metres + 0.25)];
        const size = between(back, on) || 1;
        const at = rounded(metres);
        return {metres: metres, at: at, far: between(point, at), ahead: on.map((v, axis) => (v - back[axis]) / size)};
    };

    const legs = (from, to) => table(from, to).times[STEPS];

    const place = (from, to, seconds) => {
        const {far, times} = table(from, to);
        const t = Math.max(0, Math.min(times[STEPS], seconds));
        let [low, high] = [0, STEPS];
        while (high - low > 1) {
            const middle = Math.floor((low + high) / 2);
            [low, high] = times[middle] <= t ? [middle, high] : [low, middle];
        }
        const part = (low + (t - times[low]) / ((times[high] - times[low]) || 1)) / STEPS;
        const m = stops[from].metres + far * part;
        const way = Math.sign(far) || 1;
        // Which way it goes there, looked at a little before and behind.
        const [back, on] = [rounded(m - way * 0.25), rounded(m + way * 0.25)];
        const size = between(back, on) || 1;
        return {at: rounded(m), ahead: on.map((v, axis) => (v - back[axis]) / size), done: seconds >= times[STEPS]};
    };

    const next = (stop, way = 1) => {
        if (stops.length < 2) {
            return round ? {to: 0, way: 1} : null;
        }
        if (round) {
            return {to: (stop + 1) % stops.length, way: 1};
        }
        const to = stop + way;
        if (to >= 0 && to < stops.length) {
            return {to: to, way: way};
        }
        return line.goes === 'once' ? null : {to: stop - way, way: -way};
    };

    // One that goes by itself: all its legs, there (and back), with a rest at each stop.
    const trip = () => {
        const list = [];
        let [stop, way] = [0, 1];
        do {
            const on = next(stop, way);
            if (!on) {
                break;
            }
            list.push({from: stop, to: on.to, seconds: legs(stop, on.to)});
            [stop, way] = [on.to, on.way];
        } while (stop !== 0);
        return list;
    };
    const period = () => trip().reduce((sum, leg) => sum + REST + leg.seconds, 0);

    return {
        stops, legs, place, next, round, period, nearest,
        when(seconds) {
            const list = trip();
            const whole = period();
            let left = whole > 0 ? ((seconds % whole) + whole) % whole : 0;
            for (const leg of list) {
                if (left < REST) {
                    return {stop: leg.from};
                }
                left -= REST;
                if (left < leg.seconds) {
                    return {from: leg.from, to: leg.to, seconds: left};
                }
                left -= leg.seconds;
            }
            return {stop: 0};
        },
    };
};
