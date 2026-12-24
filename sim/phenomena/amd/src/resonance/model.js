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
 * The numbers of seven pendulums on a bar that is moved to and fro (Barton's pendulums).
 *
 * Metres and seconds. x is how far a bob is from its rest, as seen from the room; the bar is at D sin(w t). Small swings, so the
 * solution is known and nothing is added up from moment to moment (dev-docs phenomena/facts/14-resonance.md).
 *
 * @module     vrroomsim_phenomena/resonance/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'driver', min: 0, max: 6, step: 1, start: 3},
    {id: 'damped', min: 0, max: 2, step: 1, start: 0},
];

export const G = 9.80665;

/** The pendulums, from the bar to the middle of the bob, m. */
export const LENGTHS = [0.3, 0.4, 0.45, 0.5, 0.55, 0.6, 0.7];

/** Little, middle and much damping: so many times as far as the bar the pendulum of 0.5 m swings at its own beat. */
export const QUALITY = [20, 14, 8];

/** How far the bar goes to each side: small enough that no string leans by 15 degrees. */
export const BAR = 0.003;

/** The bar goes for this long at least, then stops in its middle; so long the swings die away. */
const DRIVEN = 60;
const FREE = 45;

/**
 * How fast a pendulum swings by itself (as an angle, rad/s): its length decides, not its mass.
 *
 * @param {number} length
 * @returns {number}
 */
export const own = (length) => Math.sqrt(G / length);

/**
 * The damping, the same for all: chosen by how many times its push the pendulum of 0.5 m swings when driven at its own beat.
 *
 * @param {number} quality
 * @returns {number} 1/s
 */
export const damping = (quality) => own(0.5) / quality;

/**
 * How a pendulum swings in the end.
 *
 * @param {number} w0 Its own beat.
 * @param {number} w The bar's.
 * @param {number} loss The damping.
 * @returns {Object} {times (its swing, in swings of the bar), lag (rad, 0 to pi)}
 */
export const steady = (w0, w, loss) => ({
    times: w0 * w0 / Math.hypot(w0 * w0 - w * w, loss * w),
    lag: Math.atan2(loss * w, w0 * w0 - w * w),
});

/**
 * A pendulum left to itself.
 *
 * @param {number} t
 * @param {number} w0
 * @param {number} loss
 * @param {number} x Where it was at 0,
 * @param {number} v and how fast.
 * @returns {number[]} [x, v]
 */
const left = (t, w0, loss, x, v) => {
    const w1 = Math.sqrt(w0 * w0 - loss * loss / 4);
    const [c, s, fade] = [Math.cos(w1 * t), Math.sin(w1 * t), Math.exp(-loss * t / 2)];
    const b = (v + loss * x / 2) / w1;
    return [fade * (x * c + b * s), fade * ((b * w1 - loss * x / 2) * c - (x * w1 + loss * b / 2) * s)];
};

/**
 * A driven pendulum at a time: its steady swing, and what is left of its beginning.
 *
 * @param {number} t
 * @param {Object} o
 * @param {number} o.w0 Its own beat, rad/s,
 * @param {number} o.w and the bar's.
 * @param {number} o.loss
 * @param {number} o.bar How far the bar goes.
 * @param {number} [o.x] Where it was at the start,
 * @param {number} [o.v] and how fast; without them at rest.
 * @returns {number[]} [x, v]
 */
export const driven = (t, {w0, w, loss, bar, x = 0, v = 0}) => {
    const {times, lag} = steady(w0, w, loss);
    const size = times * bar;
    const [fx, fv] = left(t, w0, loss, x + size * Math.sin(lag), v - size * w * Math.cos(lag));
    return [size * Math.sin(w * t - lag) + fx, size * w * Math.cos(w * t - lag) + fv];
};

/**
 * When the bar stops: in its middle.
 *
 * @param {number} w
 * @returns {number} s
 */
const stops = (w) => Math.ceil(DRIVEN * w / (2 * Math.PI)) * 2 * Math.PI / w;

// The bar's beat: that of the chosen pendulum.
const beat = (v) => own(LENGTHS[v.driver]);

export const real = (v) => stops(beat(v)) + FREE;

// It is shown as fast as it is.
export const rate = (v) => 1 / real(v);

export const moments = (v) => {
    const round = 2 * Math.PI / beat(v);
    const list = {start: 0, early: 3, leads: 20, steady: 45,
        // The bar passes its middle, on its way to the right.
        middle: Math.ceil(50 / round) * round};
    return Object.fromEntries(Object.entries(list).map(([id, t]) => [id, t / real(v)]));
};

/** Another beat, or another damping, begins from rest. */
export const rebase = () => 0;

/** So many looks at one swing of the bar. */
const LOOKS = 24;

/**
 * How far a pendulum has been from its middle within the last swing of the bar.
 *
 * @param {Function} at Its place at a time.
 * @param {number} t
 * @param {number} round The time of one swing of the bar, s.
 * @returns {number}
 */
const widest = (at, t, round) => {
    const from = Math.max(0, t - round);
    const seen = Array.from({length: LOOKS + 1}, (_, i) => Math.abs(at(from + (t - from) * i / LOOKS)));
    const i = seen.indexOf(Math.max(...seen));
    if (i === 0 || i === LOOKS) {
        return seen[i];
    }
    // Between two looks it was a little farther: the top of the curve through three of them.
    const [a, b, c] = seen.slice(i - 1, i + 2);
    const bend = a - 2 * b + c;
    return bend < 0 ? b - (a - c) ** 2 / (8 * bend) : b;
};

export const state = (turn, v) => {
    const w = beat(v);
    const loss = damping(QUALITY[v.damped]);
    const t = (turn - Math.floor(turn)) * real(v);
    const stop = stops(w);
    const bar = t < stop ? BAR * Math.sin(w * t) : 0;
    return {
        t, w, bar, drives: t < stop,
        all: LENGTHS.map((length) => {
            const w0 = own(length);
            const how = {w0, w, loss, bar: BAR};
            const end = steady(w0, w, loss);
            const last = driven(stop, how);
            const at = (when) => (when < stop ? driven(when, how) : left(when - stop, w0, loss, ...last))[0];
            const x = at(t);
            return {
                length, x,
                // How far the string leans, rad.
                lean: (x - bar) / length,
                // Its swing to each side, now.
                size: widest(at, t, 2 * Math.PI / w),
                end: end.times * BAR, lag: end.lag,
            };
        }),
    };
};

export const measure = (s) => Object.assign({
    time: s.t,
    bar: s.drives ? 1 : 0,
    beat: 2 * Math.PI / s.w,
    widest: s.all.reduce((best, p, i) => (p.end > s.all[best].end ? i : best), 0),
}, ...s.all.map((p, i) => ({[`size${i + 1}`]: p.size * 1000, [`lag${i + 1}`]: p.lag * 180 / Math.PI})));
