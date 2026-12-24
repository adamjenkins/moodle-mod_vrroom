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
 * The numbers of a ripple tank: two dippers tap the water together, and their ripples meet.
 *
 * Seen from above, in cm: x to the right, z to the front; the dippers are at z = 0, one on each side of the middle. Heights are
 * in the height of one dipper's ripples near it (dev-docs phenomena/facts/15-ripple-tank.md).
 *
 * @module     vrroomsim_phenomena/rippletank/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'frequency', min: 5, max: 30, step: 1, start: 15},
    {id: 'apart', min: 0.5, max: 8, step: 0.5, start: 4},
    {id: 'depth', min: 3, max: 10, step: 1, start: 5},
    {id: 'second', min: 0, max: 1, step: 1, start: 1},
    {id: 'opposite', min: 0, max: 1, step: 1, start: 0},
    {id: 'across', min: -18, max: 18, step: 0.5, start: 4},
    {id: 'away', min: 0, max: 30, step: 0.5, start: 14},
    {id: 'marked', min: 0, max: 2, step: 1, start: 1},
];

/** Water at 20 degrees: surface tension (N/m) and density (kg/m3); gravity (m/s2). */
const [TENSION, DENSITY, G] = [0.07275, 998.2, 9.80665];

/** The water's edges, cm. */
export const TANK = {left: -20, right: 20, back: -8, front: 32};

/** Up to here a ripple is as high as at the dipper, cm; from here on it gets lower. */
export const NEAR = 0.5;

/** So many times slower than they are all ripples are shown: so slow ones stay slower than fast ones. */
const SLOWED = 30;

/**
 * How fast ripples swing, from how short they are.
 *
 * @param {number} k 1/m
 * @param {number} depth m
 * @returns {number} rad/s
 */
export const swings = (k, depth) => Math.sqrt((G * k + TENSION * k ** 3 / DENSITY) * Math.tanh(k * depth));

/**
 * How long the ripples are.
 *
 * @param {number} frequency Hz
 * @param {number} depth m
 * @returns {number} m
 */
export const wavelength = (frequency, depth) => {
    let [low, high] = [1e-3, 1e5];
    for (let i = 0; i < 80; i++) {
        const middle = Math.sqrt(low * high);
        [low, high] = swings(middle, depth) < 2 * Math.PI * frequency ? [middle, high] : [low, middle];
    }
    return 2 * Math.PI / low;
};

/** The depth at which waves of different lengths go almost equally fast, and the length at which weight and tension do alike, m. */
export const BEST = Math.sqrt(3 * TENSION / (DENSITY * G));
export const EVEN = 2 * Math.PI * Math.sqrt(TENSION / (DENSITY * G));

let known = {};

/**
 * The ripples' length for the settings, cm.
 *
 * @param {Object} v
 * @returns {number}
 */
const long = (v) => {
    const key = `${v.frequency} ${v.depth}`;
    if (known.key !== key) {
        known = {key, cm: 100 * wavelength(v.frequency, v.depth / 1000)};
    }
    return known.cm;
};

/**
 * The lines that stay, by how much farther it is to the one dipper than to the other (cm; below 0: nearer to the right one).
 *
 * @param {number} length The ripples', cm.
 * @param {number} apart The dippers, cm.
 * @param {number} opposite 1: one goes up while the other goes down
 * @returns {Object} {calm: [], strong: []}, from left to right
 */
export const lines = (length, apart, opposite) => {
    const whole = [0];
    const half = [];
    for (let m = 0; (m + 0.5) * length < apart; m++) {
        half.push((m + 0.5) * length, -(m + 0.5) * length);
    }
    for (let m = 1; m * length < apart; m++) {
        whole.push(m * length, -m * length);
    }
    [whole, half].forEach((list) => list.sort((a, b) => a - b));
    return opposite ? {calm: whole, strong: half} : {calm: half, strong: whole};
};

/**
 * Points on such a line, from the back edge to the front one.
 *
 * @param {number} difference What lines() gives.
 * @param {number} apart
 * @param {number} step From point to point, cm.
 * @returns {Array} [[x, z], ...]
 */
export const curve = (difference, apart, step) => {
    // A hyperbola with the dippers at its foci.
    const a = difference / 2;
    const b = Math.sqrt(apart * apart / 4 - a * a);
    const go = (way) => {
        const list = [];
        const along = (t) => way * step / Math.hypot(a * Math.sinh(t), b * Math.cosh(t));
        for (let t = 0; ;t += along(t + along(t) / 2)) {
            const [x, z] = [a * Math.cosh(t), b * Math.sinh(t)];
            if (x < TANK.left || x > TANK.right || z < TANK.back || z > TANK.front) {
                return list;
            }
            list.push([x, z]);
        }
    };
    return go(-1).reverse().concat(go(1).slice(1));
};

/**
 * How the water swings at a place: the two parts of its swing, a quarter of a tap apart.
 *
 * @param {number} x
 * @param {number} z
 * @param {Object} s What state() gives.
 * @returns {number[]} The height at a phase p is [0] cos p + [1] sin p
 */
export const swing = (x, z, s) => s.dippers.reduce((sum, dipper) => {
    const r = Math.hypot(x - dipper.x, z);
    const high = dipper.way * Math.sqrt(NEAR / Math.max(r, NEAR));
    return [sum[0] + high * Math.cos(s.k * r), sum[1] + high * Math.sin(s.k * r)];
}, [0, 0]);

/**
 * How high the water is at a place now.
 *
 * @param {number} x
 * @param {number} z
 * @param {Object} s What state() gives.
 * @returns {number}
 */
export const height = (x, z, s) => {
    const [a, b] = swing(x, z, s);
    return a * Math.cos(s.phase) + b * Math.sin(s.phase);
};

export const rate = (v) => v.frequency / SLOWED;

export const real = (v) => 1 / v.frequency;

/** A cycle is one tap: the crests at the dippers, and half a tap later the troughs. */
export const moments = () => ({crest: 0, trough: 0.5});

export const state = (turn, v) => {
    const length = long(v);
    const dippers = [{x: -v.apart / 2, way: 1}].concat(v.second ? [{x: v.apart / 2, way: v.opposite ? -1 : 1}] : []);
    return {
        phase: 2 * Math.PI * (turn - Math.floor(turn)),
        length, k: 2 * Math.PI / length, dippers,
        lines: v.second ? lines(length, v.apart, v.opposite) : {calm: [], strong: []},
        point: {x: v.across, z: v.away, ways: [-1, 1].map((side) => Math.hypot(v.across - side * v.apart / 2, v.away))},
    };
};

/**
 * What the chosen place is.
 *
 * @param {Object} s
 * @param {Object} v
 * @returns {number} 0 one dipper only, 1 on a strong line, 2 on a calm line, 3 on neither
 */
const place = (s, v) => {
    if (!v.second) {
        return 0;
    }
    // On one of the lines there are, or as good as on it.
    const on = (list) => list.some((difference) => Math.abs(s.point.ways[0] - s.point.ways[1] - difference) < 0.05 * s.length);
    if (on(s.lines.strong)) {
        return 1;
    }
    return on(s.lines.calm) ? 2 : 3;
};

export const measure = (s, v) => {
    const [first, second] = s.point.ways;
    // Without a second dipper there are no lines, and no second way.
    const two = (x) => (v.second ? x : null);
    return {
        length: s.length * 10,
        speed: s.length * v.frequency,
        calm: two(s.lines.calm.length),
        strong: two(s.lines.strong.length),
        first,
        second: two(second),
        off: two(Math.abs(first - second) / s.length),
        place: place(s, v),
        swing: 100 * Math.hypot(...swing(s.point.x, s.point.z, s)),
        height: 100 * height(s.point.x, s.point.z, s),
    };
};
