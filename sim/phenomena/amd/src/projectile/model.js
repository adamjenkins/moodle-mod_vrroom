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
 * The numbers of a throw: one ball without air, one with, thrown together.
 *
 * Metres and seconds; x along the ground, y up, from the launch point. The ball in air has no closed solution, so its path is
 * worked out once for its settings, and looked up (dev-docs phenomena/facts/13-projectile.md).
 *
 * @module     vrroomsim_phenomena/projectile/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'angle', min: 5, max: 90, step: 1, start: 45},
    {id: 'speed', min: 5, max: 30, step: 1, start: 30},
    {id: 'heavy', min: 1, max: 20, step: 1, start: 1},
    {id: 'air', min: 0, max: 1, step: 1, start: 1},
];

export const G = 9.80665;
/** A tennis ball (kg, m), its drag coefficient, and the air (kg/m3). */
export const BALL = {mass: 0.058, across: 0.0657, drag: 0.507};
export const AIR = 1.21;

/** The step of the calculation, and the time between two marks on the trails (s). */
const STEP = 0.005;
export const MARK = 0.25;
/** The time between two points of a trail; so many of them there are at most. */
const DOT = 0.05;
export const DOTS = 125;

/** A ball counts as lying only so long after its landing, s: a moment is rounded, and at its landing it still flies. */
const LYING = 0.001;

/** How long both balls lie before the next throw, s. */
const REST = 2;

/**
 * How strongly the air slows a ball: its slowing is this times the square of its speed.
 *
 * @param {number} mass kg
 * @returns {number} 1/m
 */
export const slowing = (mass) => AIR * BALL.drag * Math.PI * BALL.across ** 2 / 4 / (2 * mass);

/**
 * The speed at which the air holds a falling ball's weight.
 *
 * @param {number} k What slowing() gives.
 * @returns {number} m/s
 */
export const terminal = (k) => Math.sqrt(G / k);

/**
 * What a ball in air does next: how its place and its speed change.
 *
 * @param {number[]} s [x, y, vx, vy]
 * @param {number} k
 * @param {number} g
 * @returns {number[]}
 */
const change = ([, , vx, vy], k, g) => {
    // The air holds against the whole speed, not against each part of it by itself.
    const v = Math.hypot(vx, vy);
    return [vx, vy, -k * v * vx, -g - k * v * vy];
};

/**
 * A throw through air, step by step (Runge-Kutta of the fourth order).
 *
 * @param {Object} o
 * @param {number} o.speed
 * @param {number} o.angle Degrees.
 * @param {number} o.k
 * @param {number} [o.g]
 * @param {number} [o.falls] It goes on below the ground, for so many seconds.
 * @returns {Array} [[x, y, vx, vy], ...], one each STEP; the last but for falls just below the ground
 */
export const fly = ({speed, angle, k, g = G, falls = 0}) => {
    const a = angle * Math.PI / 180;
    let s = [0, 0, speed * Math.cos(a), speed * Math.sin(a)];
    const list = [s];
    const on = (d, h) => s.map((x, i) => x + d[i] * h);
    while (falls ? list.length * STEP <= falls : s[1] >= 0 && list.length < 20000) {
        const d1 = change(s, k, g);
        const d2 = change(on(d1, STEP / 2), k, g);
        const d3 = change(on(d2, STEP / 2), k, g);
        const d4 = change(on(d3, STEP), k, g);
        s = s.map((x, i) => x + STEP / 6 * (d1[i] + 2 * d2[i] + 2 * d3[i] + d4[i]));
        list.push(s);
    }
    return list;
};

const between = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);

/**
 * A path's greatest height, and its landing.
 *
 * @param {Array} list What fly() gives.
 * @returns {Object} {top: {t, at}, land: {t, at}}, at: [x, y, vx, vy]
 */
export const ends = (list) => {
    const cross = (from, id) => {
        const i = list.findIndex((s, n) => n >= from && s[id] <= 0);
        const k = list[i - 1][id] / (list[i - 1][id] - list[i][id]);
        return {t: (i - 1 + k) * STEP, at: between(list[i - 1], list[i], k)};
    };
    return {top: cross(1, 3), land: cross(1, 1)};
};

/**
 * A throw without air.
 *
 * @param {number} speed
 * @param {number} angle degrees
 * @returns {Object} {at(t): [x, y, vx, vy], top: {t, at}, land: {t, at}}
 */
export const vacuum = (speed, angle) => {
    const a = angle * Math.PI / 180;
    const [vx, vy] = [speed * Math.cos(a), speed * Math.sin(a)];
    const at = (t) => [vx * t, vy * t - G * t * t / 2, vx, vy - G * t];
    const when = (t) => ({t, at: at(t)});
    return {at, top: when(vy / G), land: when(2 * vy / G)};
};

let last = {};

/**
 * Both throws for the settings; the one in air is kept until they change.
 *
 * @param {Object} v
 * @returns {Object} {free, held}: each {at(t), top, land}
 */
export const throws = (v) => {
    const key = [v.angle, v.speed, v.heavy, v.air].join(' ');
    if (last.key !== key) {
        const free = vacuum(v.speed, v.angle);
        let held = free;
        if (v.air) {
            const list = fly({speed: v.speed, angle: v.angle, k: slowing(BALL.mass * v.heavy)});
            held = Object.assign(ends(list), {at: (t) => {
                const i = Math.min(list.length - 2, Math.floor(t / STEP));
                return between(list[i], list[i + 1], t / STEP - i);
            }});
        }
        last = {key, free, held};
    }
    return last;
};

export const real = (v) => vacuum(v.speed, v.angle).land.t + REST;

// It is shown as fast as it is.
export const rate = (v) => 1 / real(v);

export const moments = (v) => {
    const {free, held} = throws(v);
    const list = {launch: 0, freetop: free.top.t, freeland: free.land.t};
    if (v.air) {
        Object.assign(list, {airtop: held.top.t, airland: held.land.t});
    }
    return Object.fromEntries(Object.entries(list).map(([id, t]) => [id, t / real(v)]));
};

/** Another throw begins at its launch. */
export const rebase = () => 0;

/**
 * One ball at a time.
 *
 * @param {Object} path One of throws().
 * @param {number} t
 * @param {number} k What the air does to it.
 * @param {number} mass
 * @returns {Object}
 */
const ball = (path, t, k, mass) => {
    const down = t > path.land.t + LYING;
    const [x, y, vx, vy] = down ? path.land.at : path.at(t);
    const speed = Math.hypot(vx, vy);
    return {
        down, x, y: Math.max(0, y),
        // A ball on the ground lies still.
        speed: down ? [0, 0] : [vx, vy],
        weight: [0, -mass * G],
        drag: down ? [0, 0] : [-mass * k * speed * vx, -mass * k * speed * vy],
        // Where it has been: a point each DOT, every fifth of them a mark.
        trail: Array.from({length: Math.floor(Math.min(t, path.land.t) / DOT + 1e-9) + 1}, (_, i) => path.at(i * DOT).slice(0, 2)),
        range: path.land.at[0], height: path.top.at[1], time: path.land.t,
    };
};

export const state = (turn, v) => {
    const {free, held} = throws(v);
    const t = (turn - Math.floor(turn)) * real(v);
    const mass = BALL.mass * v.heavy;
    return {t, free: ball(free, t, 0, mass), held: ball(held, t, v.air ? slowing(mass) : 0, mass)};
};

const long = ([x, y]) => Math.hypot(x, y);

// Without air for it there are no numbers for a ball in air: it flies as the other one.
export const measure = (s, v) => Object.assign({
    time: Math.min(s.t, s.free.time),
    freespeed: long(s.free.speed),
    weight: long(s.held.weight),
    freerange: s.free.range,
    freeheight: s.free.height,
    freetime: s.free.time,
}, v.air ? {
    airspeed: long(s.held.speed), drag: long(s.held.drag),
    airrange: s.held.range, airheight: s.held.height, airtime: s.held.time,
} : {airspeed: null, drag: null, airrange: null, airheight: null, airtime: null});
