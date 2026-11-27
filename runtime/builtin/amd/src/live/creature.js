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
 * A small four-legged creature made by script for the live rooms: for now a house cat, in the style
 * of the avatars (smooth low-poly shapes, soft colours) with crisp low-poly coat patches.
 *
 * Contract for the behaviour code (VRRoom owns paths, chasing, placement and sync):
 *
 * - createCreature(THREE, {kind: 'cat', coat, seed, shadow, cull}) returns
 *   {group, setPose(pose), setState(name, options), update(now, force), setCoat(coat), status(), dispose()}.
 *   The group's origin is on the floor under the middle of the creature; it faces -Z. Add it to the
 *   room (metres); the creature places itself in the group's parent with setPose().
 * - setPose({position: [x, y, z], yaw, pitch}) says where it is: position on the floor (y is the
 *   floor's height, so a stair or a perch top), yaw as Object3D.rotation.y (0 faces -Z), pitch
 *   (radians, nose up positive) optional: without it the body pitches by itself from the climb or
 *   the descent of the positions (stairs). Call it as often as the creature moves; it is cheap.
 * - The gait drives itself from the positions given to setPose over time: in state 'move' the
 *   measured speed picks the gait (still: stand, under 0.85 m/s walk, under 1.8 m/s trot, faster: a
 *   bounding gallop), the stride and the cadence follow the speed and the paws do not slide. States
 *   'walk', 'trot' and 'run' force that gait: at the measured speed, or at options.speed (m/s) when
 *   the creature is not being moved (treading on the spot, for previews), or a default speed.
 * - setState(name, options) changes what it does, blending over 0.2 to 0.6 s from the pose it is in
 *   (any state to any state). Names are STATES:
 *   stand (idle: breathing, blinks, glances, tail sway), move (as above), walk, trot, run (options
 *   {speed, flee: true for ears flat and a bottle-brush tail}), stop (a short settling halt, then
 *   stand), sit, lie (a loaf with the front paws out), groom (sits and licks a front paw, wipes its
 *   face; loops), look (looks round; options {target: [x, y, z] in the parent's frame to look at
 *   one point, posture: 'stand'|'sit'|'lie'}), stretch (a play-bow and a back-leg stretch, then
 *   stand), jump (options {target: [x, y, z]}: crouches, turns to the target, leaps along an arc and
 *   lands; up to a perch or down from it). stand, sit and lie also take {target} to watch a point.
 *   One-shot states (stop, stretch, jump) go on to options.then (default 'stand') and call
 *   options.onend() when they finish. During a jump the creature moves itself and setPose
 *   positions are ignored; afterwards it stands at the target until the next setPose.
 * - update(now) once a frame (now in ms, any clock; the motion is time-based, not frame-based).
 *   It is cheap when the creature is not seen: the mesh is rewritten only when the renderer drew it
 *   since the last update (onBeforeRender), so a creature out of view costs a few scalar sums.
 *   update(now, true) rewrites it anyway (pictures); createCreature option cull: false always does.
 * - status() gives {state, busy (a one-shot is running), position (where it is shown), speed (m/s
 *   measured), gait}.
 *
 * Built as a general small-creature rig: a spine (a bending tube swept along a curve), four
 * three-segment legs solved as two-bone chains plus a foot (the hind leg's hock), a neck, a head
 * with its parts and a tail swept along a chain. A kind is a table of sizes, a base pose and coats
 * (SPECS); only the cat exists now.
 *
 * Cost: one mesh with vertex colours (one draw call, one material) of about 2400 triangles,
 * written on the CPU from the pose (no skinning), and a soft shadow disc under it (one more draw
 * call, 60 triangles; option shadow: false leaves it out). Plain three.js passed in, no imports.
 *
 * @module     vrroomruntime_builtin/live/creature
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Version of this module's interface. */
export const CREATURE_API = 1;

/** The kinds of creature that can be made. */
export const KINDS = Object.freeze(['cat']);

/** The cat's coats, in the order a picker should show them. */
export const COATS = Object.freeze(['tabby', 'black', 'ginger', 'tuxedo', 'calico', 'grey', 'siamese']);

/** What the creature can be told to do (setState()). */
export const STATES = Object.freeze(['stand', 'move', 'walk', 'trot', 'run', 'stop', 'sit', 'lie', 'groom', 'look',
    'stretch', 'jump']);

/** States that end by themselves. */
const ONESHOT = ['stop', 'stretch', 'jump'];

/** Blend time into each state (s). */
const BLEND = Object.freeze({stand: 0.35, move: 0.25, walk: 0.25, trot: 0.25, run: 0.2, stop: 0.2, sit: 0.5, lie: 0.6,
    groom: 0.45, look: 0.35, stretch: 0.4, jump: 0.15});

// Small helpers on numbers and [x, y, z] arrays.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
};
const lerp = (a, b, t) => a + (b - a) * t;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a) => Math.sqrt(dot(a, a));
const unit = (a) => {
    const l = length(a);
    return l > 1e-9 ? scale(a, 1 / l) : [0, 1, 0];
};
const rotX = (p, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
};
const TAU = Math.PI * 2;

/**
 * A repeatable pseudo-random generator from a text seed.
 *
 * @param {string} seed Any text.
 * @returns {Function} () => number in [0, 1)
 */
/* eslint-disable no-bitwise */
const random = (seed) => {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    let a = h >>> 0 || 1;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
/* eslint-enable no-bitwise */

/** The four legs: left front, right front, left hind, right hind (the creature's left is -X). */
const LEGS = Object.freeze([
    {id: 'lf', front: true, side: -1}, {id: 'rf', front: true, side: 1},
    {id: 'lh', front: false, side: -1}, {id: 'rh', front: false, side: 1},
]);

/**
 * The pose: every number the motion sets, blended key by key between states.
 * rearh/rearz, fronth/frontz: the spine over the hips and over the shoulders (m, body frame);
 * arch: the back's bulge up (m); neck: the neck's angle above forwards (radians); headyaw,
 * headpitch, headroll: the head's turn (radians, pitch nose up); per leg (lf, rf, lh, rh) x, y
 * (lift), z of the paw on the floor, a (the foot's angle from upright, top towards the back
 * positive) and c (the paw's curl, toes down positive); the tail's base angle up from backwards,
 * curl per joint up, side curl per joint, sway, sway rate (Hz) and puff; ears (0 up, 1 flat back),
 * blink (0 open, 1 shut), squash (1 lying, the body spreads), pitch (the whole body, nose up) and
 * ground (1: the paws stand on the floor; 0: they move with the body, in the air).
 */
const POSE_KEYS = ['rearh', 'rearz', 'fronth', 'frontz', 'arch', 'neck', 'headyaw', 'headpitch', 'headroll',
    'lfx', 'lfy', 'lfz', 'lfa', 'lfc', 'rfx', 'rfy', 'rfz', 'rfa', 'rfc',
    'lhx', 'lhy', 'lhz', 'lha', 'lhc', 'rhx', 'rhy', 'rhz', 'rha', 'rhc',
    'tailbase', 'tailcurl', 'tailside', 'tailwave', 'tailrate', 'tailpuff', 'ears', 'blink', 'squash', 'pitch',
    'ground'];

/**
 * A pose blended from two (key by key).
 *
 * @param {Object} a Pose.
 * @param {Object} b Pose.
 * @param {number} t 0 gives a, 1 gives b.
 * @returns {Object} Pose.
 */
const mixPose = (a, b, t) => {
    const out = {};
    POSE_KEYS.forEach((k) => {
        out[k] = a[k] + (b[k] - a[k]) * t;
    });
    return out;
};

/**
 * A pose read off keyframes [[seconds, pose], ...], eased between them.
 *
 * @param {number} t Seconds.
 * @param {Array} keys Sorted keyframes.
 * @returns {Object} Pose.
 */
const keyframes = (t, keys) => {
    if (t <= keys[0][0]) {
        return Object.assign({}, keys[0][1]);
    }
    for (let i = 1; i < keys.length; i++) {
        if (t <= keys[i][0]) {
            const [t0, a] = keys[i - 1];
            const [t1, b] = keys[i];
            return mixPose(a, b, smooth((t - t0) / Math.max(1e-6, t1 - t0)));
        }
    }
    return Object.assign({}, keys[keys.length - 1][1]);
};

/** The cat standing: the base every other pose changes. */
const CAT_STAND = Object.freeze({
    rearh: 0.235, rearz: 0.1, fronth: 0.235, frontz: -0.1, arch: 0.012, neck: 0.8,
    headyaw: 0, headpitch: -0.12, headroll: 0,
    lfx: -0.03, lfy: 0, lfz: -0.105, lfa: 0, lfc: 0, rfx: 0.03, rfy: 0, rfz: -0.105, rfa: 0, rfc: 0,
    lhx: -0.037, lhy: 0, lhz: 0.11, lha: 0.3, lhc: 0, rhx: 0.037, rhy: 0, rhz: 0.11, rha: 0.3, rhc: 0,
    tailbase: -0.55, tailcurl: 0.11, tailside: 0, tailwave: 0.22, tailrate: 0.3, tailpuff: 0,
    ears: 0, blink: 0, squash: 0, pitch: 0, ground: 1,
});

/**
 * A pose: the standing cat with some keys changed.
 *
 * @param {Object} over Keys to change.
 * @returns {Object} Pose.
 */
const catPose = (over) => Object.freeze(Object.assign({}, CAT_STAND, over));

/** Sitting upright, the hind legs folded flat, the tail round the side. */
const CAT_SIT = catPose({rearh: 0.085, rearz: 0.085, fronth: 0.205, frontz: -0.07, arch: 0.01, neck: 0.95,
    headpitch: -0.05, lfx: -0.024, lfz: -0.1, rfx: 0.024, rfz: -0.1,
    lhx: -0.048, lhz: -0.01, lha: 1.45, rhx: 0.048, rhz: -0.01, rha: 1.45,
    tailbase: -1.3, tailcurl: 0, tailside: 0.2, tailwave: 0.05, tailrate: 0.35});

/** Lying as a loaf: the body low and spread, the front paws out, the hind legs folded at the side. */
const CAT_LIE = catPose({rearh: 0.1, rearz: 0.1, fronth: 0.104, frontz: -0.1, arch: 0.016, neck: 0.85,
    headpitch: -0.05, squash: 1, lfx: -0.032, lfz: -0.2, lfa: 1.45, rfx: 0.032, rfz: -0.19, rfa: 1.45,
    lhx: -0.064, lhz: 0.02, lha: 1.5, rhx: 0.064, rhz: 0.02, rha: 1.5,
    tailbase: -0.9, tailcurl: 0, tailside: 0.2, tailwave: 0.05, tailrate: 0.3});

/** Sitting with the left front paw up at the mouth (grooming). */
const CAT_GROOM = Object.freeze(Object.assign({}, CAT_SIT, {lfx: -0.014, lfy: 0.15, lfz: -0.14, lfa: -2.1, lfc: -1.0,
    neck: 0.55, headpitch: -0.75, headyaw: -0.25, headroll: 0.12, blink: 0.35}));

/** Crouched before a jump. */
const CAT_CROUCH = catPose({rearh: 0.17, rearz: 0.13, fronth: 0.16, frontz: -0.1, neck: 0.6, lhz: 0.1, rhz: 0.1,
    lha: 0.75, rha: 0.75, tailbase: -0.25, tailcurl: 0.05, tailwave: 0.35, tailrate: 1.6});

/** In the air, just after the push: the hind legs out behind, the front paws tucked. */
const CAT_LAUNCH = catPose({rearh: 0.2, fronth: 0.23, arch: -0.015, neck: 0.55, ground: 0,
    lfy: 0.08, lfz: -0.16, lfa: -1.3, lfc: 1.0, rfy: 0.075, rfz: -0.15, rfa: -1.3, rfc: 1.0,
    lhy: 0.04, lhz: 0.28, lha: 1.25, lhc: -0.6, rhy: 0.045, rhz: 0.27, rha: 1.25, rhc: -0.6,
    tailbase: -0.1, tailcurl: 0.04, tailwave: 0.05});

/** In the air before landing: the front legs reach down, the hind legs gather. */
const CAT_REACH = catPose({rearh: 0.215, fronth: 0.225, arch: 0.025, neck: 0.6, ground: 0,
    lfy: 0.0, lfz: -0.17, lfa: 0.2, rfy: 0.01, rfz: -0.165, rfa: 0.2,
    lhy: 0.06, lhz: 0.07, lha: 0.9, rhy: 0.065, rhz: 0.075, rha: 0.9, tailbase: 0.2, tailcurl: 0.0});

/** The stretch: a play-bow, then a hind leg pushed out behind. */
const CAT_STRETCH = Object.freeze([
    [0, CAT_STAND],
    [0.55, catPose({rearh: 0.24, rearz: 0.1, fronth: 0.13, frontz: -0.06, arch: -0.03, neck: 0.3, headpitch: 0.2,
        lfz: -0.25, rfz: -0.245, lfa: 1.0, rfa: 1.0, tailbase: 1.2, tailcurl: -0.05, blink: 0.75, ears: 0.25})],
    [1.7, catPose({rearh: 0.245, rearz: 0.1, fronth: 0.125, frontz: -0.06, arch: -0.035, neck: 0.32, headpitch: 0.25,
        lfz: -0.255, rfz: -0.25, lfa: 1.05, rfa: 1.05, tailbase: 1.25, tailcurl: -0.06, blink: 0.85, ears: 0.3})],
    [2.3, catPose({rearh: 0.215, rearz: 0.13, fronth: 0.25, frontz: -0.13, neck: 1.0, headpitch: 0.1,
        lfz: -0.14, rfz: -0.14, lhz: 0.31, lhy: 0.012, lha: 1.35, lhc: -0.5, tailbase: 0.4, blink: 0.4})],
    [2.9, catPose({rearh: 0.215, rearz: 0.13, fronth: 0.25, frontz: -0.13, neck: 1.0, headpitch: 0.1,
        lfz: -0.14, rfz: -0.14, lhz: 0.32, lhy: 0.012, lha: 1.4, lhc: -0.55, tailbase: 0.45, blink: 0.3})],
    [3.5, CAT_STAND],
]);

/**
 * The gaits: share of the cycle each paw is down (duty), the paw's travel under the body at the
 * gait's own speed (m) and how it grows per m/s, the lift (m), each leg's place in the cycle
 * (lf, rf, lh, rh), the body's bob (m), the default speed (m/s) and what the gait changes in the pose.
 */
const GAITS = Object.freeze({
    walk: {duty: 0.62, stride: 0.15, grow: 0.06, lift: 0.032, offsets: [0.25, 0.75, 0, 0.5], bob: 0.004, speed: 0.5,
        pose: {neck: 0.72, headpitch: -0.2, tailbase: 1.15, tailcurl: -0.08, tailwave: 0.1, tailrate: 0.8}},
    trot: {duty: 0.45, stride: 0.2, grow: 0.05, lift: 0.042, offsets: [0, 0.5, 0.5, 0], bob: 0.006, speed: 1.25,
        pose: {neck: 0.75, headpitch: -0.12, tailbase: 0.7, tailcurl: -0.05, tailwave: 0.1, tailrate: 1.2}},
    run: {duty: 0.32, stride: 0.3, grow: 0.03, lift: 0.06, offsets: [0.55, 0.45, 0, 0.1], bob: 0.012, speed: 3,
        pose: {rearh: 0.215, fronth: 0.212, neck: 0.5, headpitch: 0, ears: 0.35, tailbase: 0.12, tailcurl: 0.01,
            tailwave: 0.05, tailrate: 2.5}},
});

/** Speeds (m/s) between the gaits in state 'move': start and stop walking, walk to trot, trot to run. */
const SPEEDS = Object.freeze({start: 0.06, stop: 0.03, trot: 0.85, run: 1.8, hysteresis: 0.1});

/**
 * The cat's sizes (m). spine: [hip and shoulder attachments]; profile: the body's cross-section
 * along the swept spine [u, half width, half height, drop below the spine line]; legs: bone lengths
 * and radii; head: the parts in the head's frame.
 */
const CAT = Object.freeze({
    ext: [0.17, 0.13],
    rings: 22,
    around: 12,
    profile: [[0, 0.014, 0.014, 0.03], [0.06, 0.04, 0.042, 0.036], [0.14, 0.052, 0.055, 0.043],
        [0.25, 0.054, 0.056, 0.047], [0.4, 0.05, 0.053, 0.05], [0.55, 0.049, 0.056, 0.056],
        [0.7, 0.052, 0.062, 0.056], [0.82, 0.052, 0.064, 0.052], [0.9, 0.048, 0.058, 0.046],
        [0.96, 0.038, 0.046, 0.036], [1, 0.016, 0.02, 0.028]],
    hip: {down: 0.035, out: 0.032},
    shoulder: {down: 0.04, out: 0.026, fwd: 0.005},
    front: {upper: 0.07, lower: 0.093, foot: 0.03, upperr: [0.025, 0.03], joint: 0.018, lowerr: [0.018, 0.014],
        ankle: 0.014, footr: 0.013, paw: [0.016, 0.011, 0.02], pole: [0, -0.35, 1]},
    hind: {upper: 0.09, lower: 0.1, foot: 0.064, upperr: [0.031, 0.041], joint: 0.02, lowerr: [0.019, 0.013],
        ankle: 0.013, footr: 0.012, paw: [0.016, 0.011, 0.021], pole: [0, -0.2, -1]},
    neck: {length: 0.064, radius: [0.033, 0.027]},
    head: {radius: 0.046, shape: [1.12, 0.95, 1.0],
        pad: [0.013, -0.017, -0.036, 0.0165], chin: [0, -0.031, -0.028, 0.0125], nose: [0, -0.004, -0.0495, 0.0068],
        eye: [0.0192, 0.008, -0.0385, 0.011], ear: [0.027, 0.032, 0.006], earsize: [0.018, 0.035, 0.008]},
    tail: {length: 0.27, joints: 12, around: 8, radius: [0.016, 0.0095]},
});

/**
 * The coats: fur colours (base, dark markings, light parts), the nose, the inside of the ears, the
 * eyes' colour, and the pattern that places them.
 */
const CAT_COATS = Object.freeze({
    tabby: {pattern: 'stripes', base: '#8d7b64', dark: '#43372c', light: '#ddd0bb', nose: '#c4837a', ear: '#d6a29a',
        iris: '#97b346'},
    black: {pattern: 'solid', base: '#2b2a2f', dark: '#1e1d22', light: '#38363c', nose: '#3b3236', ear: '#55454b',
        iris: '#e2bd2f'},
    ginger: {pattern: 'stripes', base: '#dc8c46', dark: '#b05d26', light: '#f4dcb9', nose: '#d9897a', ear: '#e7a99b',
        iris: '#d49a35'},
    tuxedo: {pattern: 'tuxedo', base: '#242328', dark: '#18171b', light: '#f2efe8', nose: '#d68e8c', ear: '#7a5c62',
        iris: '#86b64f'},
    calico: {pattern: 'calico', base: '#f2ede3', dark: '#2c2a2c', light: '#d8873f', nose: '#d8948e', ear: '#e3aaa2',
        iris: '#cf7d2b'},
    grey: {pattern: 'solid', base: '#7f8794', dark: '#6b7380', light: '#959cA7', nose: '#6f6870', ear: '#a08e96',
        iris: '#7fbf5a'},
    siamese: {pattern: 'points', base: '#ecdfc8', dark: '#4b3a31', light: '#f6eee0', nose: '#4b3a31', ear: '#6b5248',
        iris: '#5d9fd8'},
});

/** The kinds' tables (a dog or a fox would add its own here). */
const SPECS = Object.freeze({cat: {size: CAT, stand: CAT_STAND, sit: CAT_SIT, lie: CAT_LIE, groom: CAT_GROOM,
    coats: CAT_COATS}});

/**
 * Solve a two-bone limb: where the middle joint goes.
 *
 * @param {number[]} start [x, y, z] hip or shoulder.
 * @param {number[]} end [x, y, z] wanted end (hock or wrist).
 * @param {number} a First bone (m).
 * @param {number} b Second bone (m).
 * @param {number[]} pole Direction the middle joint bends towards.
 * @returns {Object} {mid, end}
 */
const solveLimb = (start, end, a, b, pole) => {
    const toward = sub(end, start);
    const dir = unit(toward);
    const d = clamp(length(toward), Math.abs(a - b) + 1e-3, (a + b) * 0.999);
    const along = (a * a - b * b + d * d) / (2 * d);
    const across = Math.sqrt(Math.max(0, a * a - along * along));
    let side = sub(pole, scale(dir, dot(pole, dir)));
    if (length(side) < 1e-6) {
        side = [0, 0, -1];
    }
    side = unit(side);
    const mid = add(start, add(scale(dir, along), scale(side, across)));
    return {mid: mid, end: add(mid, scale(unit(sub(add(start, scale(dir, d)), mid)), b))};
};

/**
 * Point on the spine curve (a quadratic Bezier) and its tangent.
 *
 * @param {Object} c {a, q, c} control points.
 * @param {number} u 0..1.
 * @returns {Object} {p, t}
 */
const spineAt = (c, u) => {
    const v = 1 - u;
    const p = add(add(scale(c.a, v * v), scale(c.q, 2 * u * v)), scale(c.c, u * u));
    const t = unit(add(scale(sub(c.q, c.a), 2 * v), scale(sub(c.c, c.q), 2 * u)));
    return {p: p, t: t};
};

/**
 * The cross-section of the body at u along it, from the profile.
 *
 * @param {Array} profile [[u, w, h, drop], ...].
 * @param {number} u 0..1.
 * @returns {number[]} [w, h, drop]
 */
const profileAt = (profile, u) => {
    for (let i = 1; i < profile.length; i++) {
        if (u <= profile[i][0]) {
            const p0 = profile[i - 1];
            const p1 = profile[i];
            const f = (u - p0[0]) / Math.max(1e-6, p1[0] - p0[0]);
            return [lerp(p0[1], p1[1], f), lerp(p0[2], p1[2], f), lerp(p0[3], p1[3], f)];
        }
    }
    const last = profile[profile.length - 1];
    return [last[1], last[2], last[3]];
};

/**
 * The colour of one face of the coat.
 *
 * @param {Object} coat Colours (THREE.Color each) and pattern, with its random phases.
 * @param {string} region Which part: torso, tail, neck, head, pad, chin, nose, eye, ear, leg.
 * @param {number[]} at Where on the part: torso and tail [u along, side (x), up (e)]; the head's
 *     parts the unit-sphere point; a leg [t down the leg 0..1, side (-1 left, 1 right), front 1 or 0].
 * @returns {Object} THREE.Color
 */
// eslint-disable-next-line complexity
const coatColour = (coat, region, at) => {
    const c = coat.colours;
    const kind = coat.pattern;
    const ph = coat.phase;
    const blotch = (a, b, k) => Math.sin(a * 7.3 + ph[0] + k) + Math.sin(b * 5.1 + a * 2.3 + ph[1]) +
        0.7 * Math.sin(a * 13.7 - b * 4.4 + ph[2] + k);
    if (region === 'nose') {
        return c.nose;
    }
    if (region === 'eye') {
        // A tall pupil in the middle of the front, the iris round it, the lid line behind.
        if (at[2] < -0.45 && Math.abs(at[0]) < 0.22) {
            return c.pupil;
        }
        return at[2] < 0.05 ? c.iris : c.lid;
    }
    if (region === 'ear') {
        if (at[3] < -0.35) {
            return kind === 'points' ? c.dark : c.ear;
        }
        if (kind === 'points' || kind === 'tuxedo') {
            return c.dark;
        }
        if (kind === 'calico') {
            return at[0] < 0 === coat.flip ? c.light : c.dark;
        }
        return kind === 'stripes' ? c.dark : c.base;
    }
    if (region === 'pad' || region === 'chin') {
        if (kind === 'points') {
            return c.dark;
        }
        if (kind === 'stripes' || kind === 'tuxedo' || kind === 'calico') {
            return kind === 'calico' ? c.base : c.light;
        }
        return c.base;
    }
    if (region === 'head') {
        const [x, y, z] = at;
        if (kind === 'points') {
            // The mask: darkest at the front of the face.
            // eslint-disable-next-line no-nested-ternary
            return z < -0.55 ? c.dark : (z < -0.25 ? c.mid : c.base);
        }
        if (kind === 'tuxedo') {
            return (z < -0.5 && y < -0.1) || (Math.abs(x) < 0.17 && z < -0.55 && y < 0.35) ? c.light : c.base;
        }
        if (kind === 'calico') {
            if (z < -0.5 && y < 0) {
                return c.base;
            }
            if ((x < -0.15) === coat.flip && y > -0.3) {
                return c.light;
            }
            return (x > 0.25) === coat.flip ? c.base : c.dark;
        }
        if (kind === 'stripes') {
            if (y < -0.45 && z < 0) {
                return c.light;
            }
            // Lines over the crown from the brow back, and one along each cheek.
            if (y > 0.35 && z < 0.55 && Math.sin(x * 13 + 1.57) > 0.35) {
                return c.dark;
            }
            if (Math.abs(x) > 0.72 && y > -0.35 && y < 0.05 && z < 0.2) {
                return c.dark;
            }
            if (y > 0.2 && z > 0.3 && Math.sin(z * 9 + ph[0]) > 0.3) {
                return c.dark;
            }
        }
        return c.base;
    }
    if (region === 'torso' || region === 'neck') {
        const [u, x, e] = at;
        if (kind === 'tuxedo') {
            return (e < -0.25 && u > 0.55) || e < -0.62 || (region === 'neck' && e < 0.1) ? c.light : c.base;
        }
        if (kind === 'calico') {
            if (e < -0.35 || (region === 'neck' && e < 0.2)) {
                return c.base;
            }
            const n = blotch(u * 0.55, (x + e) * 0.25, 0);
            // eslint-disable-next-line no-nested-ternary
            return n > 0.55 ? c.light : (n < -0.75 ? c.dark : c.base);
        }
        if (kind === 'points') {
            return e > 0.55 && region === 'torso' ? c.shade : c.base;
        }
        if (kind === 'stripes') {
            if (e < -0.5 || (region === 'neck' && e < -0.2) || (u > 0.86 && e < 0.05)) {
                return c.light;
            }
            if (e > 0.93) {
                return c.dark;
            }
            const band = Math.sin(TAU * (u * 6.5 + ph[0] * 0.1) + 1.2 * Math.abs(x) * (1 + 0.3 * Math.sin(u * 9 + ph[1])));
            return band > 0.42 && e > -0.3 ? c.dark : c.base;
        }
        return c.base;
    }
    if (region === 'tail') {
        const [u, x, e] = at;
        if (kind === 'points') {
            return u > 0.15 ? c.dark : c.mid;
        }
        if (kind === 'calico') {
            // eslint-disable-next-line no-nested-ternary
            return blotch(u * 2.2, x * 0.3 + e * 0.3, 2) > 0.2 ? c.light : (u > 0.6 ? c.dark : c.base);
        }
        if (kind === 'stripes') {
            return u > 0.88 || Math.sin(TAU * u * 6.2 + ph[2]) > 0.2 ? c.dark : c.base;
        }
        return c.base;
    }
    if (region === 'leg') {
        const [t, side, front] = at;
        if (kind === 'tuxedo') {
            return t > 0.7 ? c.light : c.base;
        }
        if (kind === 'calico') {
            return !front && t < 0.35 && (side > 0) === coat.flip ? c.light : c.base;
        }
        if (kind === 'points') {
            // eslint-disable-next-line no-nested-ternary
            return t > 0.4 ? c.dark : (t > 0.2 ? c.mid : c.base);
        }
        if (kind === 'stripes') {
            if (t > 0.86) {
                return c.base;
            }
            return Math.sin(TAU * t * 3.6 + ph[1]) > 0.45 ? c.dark : c.base;
        }
        return c.base;
    }
    return c.base;
};

/**
 * Create one creature.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {kind ('cat'), coat (one of COATS; default from the seed), seed (text: the
 *     coat's markings, the size within ±4%, which way the tail wraps), shadow (false: no shadow disc),
 *     cull (false: rewrite the mesh every update even when not seen)}
 * @returns {Object} {group, setPose(pose), setState(name, options), update(now, force), setCoat(coat),
 *     status(), dispose()}
 */
export const createCreature = (THREE, options = {}) => {
    const kindname = KINDS.includes(options.kind) ? options.kind : 'cat';
    const spec = SPECS[kindname];
    const S = spec.size;
    const seed = String(options.seed === undefined ? 'creature' : options.seed);
    const rnd = random(seed);
    const coatnames = Object.keys(spec.coats);
    let coatname = coatnames.includes(options.coat) ? options.coat : coatnames[Math.floor(rnd() * coatnames.length)];
    const sizefactor = 1 + (rnd() - 0.5) * 0.08;
    const wrap = rnd() < 0.5 ? -1 : 1;
    const phases = [rnd() * TAU, rnd() * TAU, rnd() * TAU];
    const flip = rnd() < 0.5;
    const blinkoffset = rnd() * 4;
    const cull = options.cull !== false;

    const group = new THREE.Group();
    group.name = 'creature-' + kindname;
    const inner = new THREE.Group();
    inner.scale.setScalar(sizefactor);
    group.add(inner);

    // ---- The mesh: every part's triangles in one non-indexed buffer, written from the pose. ----
    const parts = [];
    let vertexcount = 0;

    /**
     * Add a rigid part made from a unit geometry (placed each frame by a matrix).
     *
     * @param {Object} geometry THREE.BufferGeometry in unit size (disposed here).
     * @param {string} region For the coat.
     * @param {Function} where (unit point, unit normal) => coat coordinates for the face.
     * @returns {Object} The part ({matrix} to set each frame).
     */
    const rigid = (geometry, region, where) => {
        const flat = geometry.index ? geometry.toNonIndexed() : geometry;
        const pos = Float32Array.from(flat.attributes.position.array);
        const nrm = Float32Array.from(flat.attributes.normal.array);
        if (flat !== geometry) {
            flat.dispose();
        }
        geometry.dispose();
        const part = {kind: 'rigid', start: vertexcount, count: pos.length / 3, pos: pos, nrm: nrm, region: region,
            where: where, matrix: new THREE.Matrix4(), normal: new THREE.Matrix3()};
        vertexcount += part.count;
        parts.push(part);
        return part;
    };

    /**
     * Add a swept tube: rings placed each frame, closed at both ends.
     *
     * @param {number} rings How many rings.
     * @param {number} around Faces round each ring.
     * @param {string} region For the coat ('torso' or 'tail').
     * @returns {Object} The part ({rings: [{c, x, y, rx, ry}], caps: [{p, n}, {p, n}]} to set each frame).
     */
    const sweep = (rings, around, region) => {
        const ring = [];
        const ang = [];
        const coords = [];
        const vertex = (r, k) => {
            ring.push(r);
            ang.push(k);
        };
        const angle = (k) => (k / around) * TAU;
        for (let r = 0; r < rings - 1; r++) {
            for (let k = 0; k < around; k++) {
                const k1 = k + 1;
                // Two triangles, outward faces (counter-clockwise seen from outside).
                vertex(r, k);
                vertex(r + 1, k1);
                vertex(r, k1);
                vertex(r, k);
                vertex(r + 1, k);
                vertex(r + 1, k1);
                const u = (r + 0.5) / (rings - 1);
                const a = angle(k + 0.5);
                coords.push([u, Math.cos(a), Math.sin(a)], [u, Math.cos(a), Math.sin(a)]);
            }
        }
        for (let k = 0; k < around; k++) {
            // The caps: fans to the two poles (ring -1 at the start, -2 at the end).
            const a = angle(k + 0.5);
            vertex(0, k);
            vertex(0, k + 1);
            vertex(-1, 0);
            coords.push([0, Math.cos(a), Math.sin(a)]);
            vertex(rings - 1, k);
            vertex(-2, 0);
            vertex(rings - 1, k + 1);
            coords.push([1, Math.cos(a), Math.sin(a)]);
        }
        const part = {kind: 'sweep', start: vertexcount, count: ring.length, ring: Int16Array.from(ring),
            cos: Float32Array.from(ang.map((k) => Math.cos(angle(k)))), sin: Float32Array.from(ang.map((k) => Math.sin(angle(k)))),
            region: region, coords: coords,
            rings: Array.from({length: rings}, () => ({c: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], rx: 0.01, ry: 0.01})),
            caps: [{p: [0, 0, 0], n: [0, 0, 1]}, {p: [0, 0, 0], n: [0, 0, -1]}]};
        vertexcount += part.count;
        parts.push(part);
        return part;
    };

    const sphere = (w, h, phistart = 0) => new THREE.SphereGeometry(1, w, h, phistart);
    const tube = (ratio, radial) => new THREE.CylinderGeometry(ratio, 1, 1, radial, 1, true);
    const onSphere = (p) => [p[0], p[1], p[2]];

    const torso = sweep(S.rings, S.around, 'torso');
    const tail = sweep(S.tail.joints + 1, S.tail.around, 'tail');
    const neck = rigid(tube(S.neck.radius[1] / S.neck.radius[0], 12), 'neck',
        (p) => [0.95, p[0], p[2]]);
    const cranium = rigid(sphere(14, 10), 'head', onSphere);
    const pads = [-1, 1].map(() => rigid(sphere(8, 6), 'pad', onSphere));
    const chin = rigid(sphere(8, 5), 'chin', onSphere);
    const nose = rigid(sphere(6, 4), 'nose', onSphere);
    // The eye's front column is centred on -Z, so the pupil is one column of faces.
    const eyes = [-1, 1].map(() => rigid(sphere(10, 6, Math.PI * 1.4), 'eye', onSphere));
    const ears = [-1, 1].map((side) => rigid(new THREE.ConeGeometry(1, 1, 6, 1, false), 'ear',
        (p, n) => [p[0] * side, p[1], p[2], n[2]]));
    const legs = LEGS.map((leg) => {
        const L = leg.front ? S.front : S.hind;
        const f = leg.front ? 1 : 0;
        const t = (a, b) => () => [(a + b) / 2, leg.side, f];
        return {
            leg: leg,
            sizes: L,
            upper: rigid(sphere(8, 6), 'leg', (p) => [lerp(0, 0.33, (1 + p[1]) / 2), leg.side, f]),
            joint: rigid(sphere(6, 4), 'leg', () => [0.4, leg.side, f]),
            lower: rigid(tube(L.lowerr[1] / L.lowerr[0], 8), 'leg', t(0.42, 0.62)),
            ankle: rigid(sphere(6, 4), 'leg', () => [0.76, leg.side, f]),
            foot: rigid(tube(1, 8), 'leg', t(0.8, 0.86)),
            paw: rigid(sphere(8, 4), 'leg', () => [0.95, leg.side, f]),
        };
    });

    const positions = new Float32Array(vertexcount * 3);
    const normals = new Float32Array(vertexcount * 3);
    const colours = new Float32Array(vertexcount * 3);
    const geometry = new THREE.BufferGeometry();
    const posattr = new THREE.BufferAttribute(positions, 3);
    const nrmattr = new THREE.BufferAttribute(normals, 3);
    const colattr = new THREE.BufferAttribute(colours, 3);
    posattr.setUsage(THREE.DynamicDrawUsage);
    nrmattr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', posattr);
    geometry.setAttribute('normal', nrmattr);
    geometry.setAttribute('color', colattr);
    // A fixed sphere round every pose (the body's own frame), for culling.
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), 0.62);
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-0.62, -0.42, -0.62), new THREE.Vector3(0.62, 0.82, 0.62));
    const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.88, metalness: 0});
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'creature-body';
    let seen = false;
    let written = false;
    mesh.onBeforeRender = () => {
        seen = true;
    };
    inner.add(mesh);

    // A soft shadow under the body: a disc fading to nothing at its rim.
    let shadow = null;
    if (options.shadow !== false) {
        const seg = 20;
        const sp = [0, 0, 0];
        const sc = [0, 0, 0, 0.3];
        [0.55, 1].forEach((r, i) => {
            for (let k = 0; k < seg; k++) {
                sp.push(Math.cos((k / seg) * TAU) * r, 0, Math.sin((k / seg) * TAU) * r);
                sc.push(0, 0, 0, i === 0 ? 0.2 : 0);
            }
        });
        const index = [];
        for (let k = 0; k < seg; k++) {
            const k1 = (k + 1) % seg;
            index.push(0, 1 + k1, 1 + k, 1 + k, 1 + k1, 1 + seg + k1, 1 + k, 1 + seg + k1, 1 + seg + k);
        }
        const sg = new THREE.BufferGeometry();
        sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
        sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 4));
        sg.setIndex(index);
        const sm = new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false});
        shadow = new THREE.Mesh(sg, sm);
        shadow.name = 'creature-shadow';
        shadow.renderOrder = 1;
        inner.add(shadow);
    }

    // ---- The coat. ----
    /**
     * Colour every face for a coat.
     *
     * @param {string} name One of COATS.
     */
    const paint = (name) => {
        const def = spec.coats[name];
        const col = (hex) => new THREE.Color(hex);
        const colours0 = {base: col(def.base), dark: col(def.dark), light: col(def.light), nose: col(def.nose),
            ear: col(def.ear), iris: col(def.iris), pupil: col('#141214'), lid: col(def.dark)};
        colours0.mid = colours0.base.clone().lerp(colours0.dark, 0.5);
        colours0.shade = colours0.base.clone().lerp(colours0.dark, 0.18);
        const coat = {pattern: def.pattern, colours: colours0, phase: phases, flip: flip};
        const write = (index, c) => {
            colours[index * 3] = c.r;
            colours[index * 3 + 1] = c.g;
            colours[index * 3 + 2] = c.b;
        };
        parts.forEach((part) => {
            if (part.kind === 'sweep') {
                part.coords.forEach((at, f) => {
                    let c;
                    if (part.region === 'torso') {
                        c = coatColour(coat, 'torso', [at[0], at[1], at[2]]);
                    } else {
                        c = coatColour(coat, 'tail', [at[0], at[1], at[2]]);
                    }
                    for (let v = 0; v < 3; v++) {
                        write(part.start + f * 3 + v, c);
                    }
                });
                return;
            }
            for (let f = 0; f < part.count / 3; f++) {
                const p = [0, 0, 0];
                const n = [0, 0, 0];
                for (let v = 0; v < 3; v++) {
                    for (let k = 0; k < 3; k++) {
                        p[k] += part.pos[(f * 3 + v) * 3 + k] / 3;
                        n[k] += part.nrm[(f * 3 + v) * 3 + k] / 3;
                    }
                }
                const c = coatColour(coat, part.region, part.where(p, n));
                for (let v = 0; v < 3; v++) {
                    write(part.start + f * 3 + v, c);
                }
            }
        });
        colattr.needsUpdate = true;
    };
    paint(coatname);

    // ---- Writing the parts. ----
    const vx = new THREE.Vector3();
    const vy = new THREE.Vector3();
    const vz = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const headmatrix = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const pvec = new THREE.Vector3();

    /**
     * Set a part's matrix from an origin, three axes and three sizes.
     *
     * @param {Object} part Rigid part.
     * @param {number[]} o Origin.
     * @param {number[]} x X axis (unit).
     * @param {number[]} y Y axis (unit).
     * @param {number[]} z Z axis (unit).
     * @param {number[]} s Sizes along them.
     */
    const basis = (part, o, x, y, z, s) => {
        vx.set(x[0], x[1], x[2]);
        vy.set(y[0], y[1], y[2]);
        vz.set(z[0], z[1], z[2]);
        part.matrix.makeBasis(vx, vy, vz);
        part.matrix.scale(scl.set(s[0], s[1], s[2]));
        part.matrix.setPosition(o[0], o[1], o[2]);
    };

    /**
     * Axes for a bone from a to b: y along it, x as near the body's side as it can be.
     *
     * @param {number[]} a Start.
     * @param {number[]} b End.
     * @returns {Object} {x, y, z, l}
     */
    const boneAxes = (a, b) => {
        const span = sub(b, a);
        const l = length(span);
        const y = l > 1e-6 ? scale(span, 1 / l) : [0, 1, 0];
        let x = sub([1, 0, 0], scale(y, y[0]));
        x = length(x) < 1e-4 ? [0, 0, 1] : unit(x);
        return {x: x, y: y, z: cross(x, y), l: l};
    };

    /**
     * A tube from a to b (radius r at a; the geometry's taper gives the end).
     *
     * @param {Object} part Rigid tube part.
     * @param {number[]} a Start.
     * @param {number[]} b End.
     * @param {number} r Radius at a (m).
     */
    const layTube = (part, a, b, r) => {
        const ax = boneAxes(a, b);
        basis(part, scale(add(a, b), 0.5), ax.x, ax.y, ax.z, [r, Math.max(ax.l, 1e-4), r]);
    };

    /**
     * An egg along a bone: from a to b, its middle at share k, radii across (side and front).
     *
     * @param {Object} part Rigid sphere part.
     * @param {number[]} a Start.
     * @param {number[]} b End.
     * @param {number[]} r [side radius, front radius].
     */
    const layEgg = (part, a, b, r) => {
        const ax = boneAxes(a, b);
        basis(part, add(a, scale(ax.y, ax.l * 0.42)), ax.x, ax.y, ax.z, [r[0], Math.max(ax.l * 0.62, r[0]), r[1]]);
    };

    /**
     * A ball at a point.
     *
     * @param {Object} part Rigid sphere part.
     * @param {number[]} at Centre.
     * @param {number} r Radius.
     */
    const ball = (part, at, r) => {
        basis(part, at, [1, 0, 0], [0, 1, 0], [0, 0, 1], [r, r, r]);
    };

    /**
     * Set a head part from the head's frame and a local placement.
     *
     * @param {Object} part Rigid part.
     * @param {number[]} p Position in the head's frame.
     * @param {number[]} rot Euler [x, y, z] (XYZ).
     * @param {number[]} s Sizes.
     */
    const headPart = (part, p, rot, s) => {
        euler.set(rot[0], rot[1], rot[2], 'XYZ');
        quat.setFromEuler(euler);
        local.compose(pvec.set(p[0], p[1], p[2]), quat, scl.set(s[0], s[1], s[2]));
        part.matrix.multiplyMatrices(headmatrix, local);
    };

    /** Write every part's vertices into the buffers. */
    const writeParts = () => {
        parts.forEach((part) => {
            if (part.kind === 'rigid') {
                const e = part.matrix.elements;
                part.normal.getNormalMatrix(part.matrix);
                const n = part.normal.elements;
                for (let v = 0; v < part.count; v++) {
                    const i = v * 3;
                    const x = part.pos[i];
                    const y = part.pos[i + 1];
                    const z = part.pos[i + 2];
                    const o = (part.start + v) * 3;
                    positions[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
                    positions[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
                    positions[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
                    const nx = part.nrm[i];
                    const ny = part.nrm[i + 1];
                    const nz = part.nrm[i + 2];
                    let ax = n[0] * nx + n[3] * ny + n[6] * nz;
                    let ay = n[1] * nx + n[4] * ny + n[7] * nz;
                    let az = n[2] * nx + n[5] * ny + n[8] * nz;
                    const l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
                    ax /= l;
                    ay /= l;
                    az /= l;
                    normals[o] = ax;
                    normals[o + 1] = ay;
                    normals[o + 2] = az;
                }
                return;
            }
            for (let v = 0; v < part.count; v++) {
                const o = (part.start + v) * 3;
                const r = part.ring[v];
                if (r < 0) {
                    const cap = part.caps[r === -1 ? 0 : 1];
                    positions[o] = cap.p[0];
                    positions[o + 1] = cap.p[1];
                    positions[o + 2] = cap.p[2];
                    normals[o] = cap.n[0];
                    normals[o + 1] = cap.n[1];
                    normals[o + 2] = cap.n[2];
                    continue;
                }
                const R = part.rings[r];
                const c = part.cos[v];
                const s = part.sin[v];
                positions[o] = R.c[0] + R.x[0] * c * R.rx + R.y[0] * s * R.ry;
                positions[o + 1] = R.c[1] + R.x[1] * c * R.rx + R.y[1] * s * R.ry;
                positions[o + 2] = R.c[2] + R.x[2] * c * R.rx + R.y[2] * s * R.ry;
                let nx = R.x[0] * c * R.ry + R.y[0] * s * R.rx;
                let ny = R.x[1] * c * R.ry + R.y[1] * s * R.rx;
                let nz = R.x[2] * c * R.ry + R.y[2] * s * R.rx;
                const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
                nx /= l;
                ny /= l;
                nz /= l;
                normals[o] = nx;
                normals[o + 1] = ny;
                normals[o + 2] = nz;
            }
        });
        posattr.needsUpdate = true;
        nrmattr.needsUpdate = true;
    };

    // ---- Building the body from a pose. ----
    /**
     * Place every part for a pose. Works in the body's frame (the mesh carries the body's pitch).
     *
     * @param {Object} pose Pose.
     * @param {number} T Time (s), for the live extras (tail sway, ear twitches, breathing).
     * @param {number} tilt The whole body's pitch (radians, nose up) the mesh carries.
     * @param {number} slope The floor's pitch under the paws (radians; stairs).
     */
    const build = (pose, T, tilt, slope) => {
        const X = [1, 0, 0];
        // The spine: over the hips (R) and the shoulders (F), extended at both ends, bulging by arch.
        const R = [0, pose.rearh, pose.rearz];
        const F = [0, pose.fronth, pose.frontz];
        const dir = unit(sub(F, R));
        const span = length(sub(F, R));
        const U = cross(X, dir);
        const A = sub(R, scale(dir, span * S.ext[0]));
        const C = add(F, scale(dir, span * S.ext[1]));
        const curve = {a: A, c: C, q: add(scale(add(A, C), 0.5), scale(U, 2 * pose.arch))};
        const total = 1 + S.ext[0] + S.ext[1];
        const uR = S.ext[0] / total;
        const uF = (1 + S.ext[0]) / total;
        const sq = pose.squash;
        const breath = 1 + 0.018 * Math.sin(T * TAU * 0.45);
        for (let i = 0; i < S.rings; i++) {
            const u = i / (S.rings - 1);
            const at = spineAt(curve, u);
            const up = cross(X, at.t);
            const [w, h, drop] = profileAt(S.profile, u);
            const chest = u > 0.5 && u < 0.9 ? breath : 1;
            const ring = torso.rings[i];
            ring.c = sub(at.p, scale(up, drop * (1 - 0.1 * sq)));
            ring.x = X;
            ring.y = up;
            ring.rx = w * (1 + 0.16 * sq) * chest;
            ring.ry = h * (1 - 0.16 * sq) * chest;
        }
        const first = torso.rings[0];
        const last = torso.rings[S.rings - 1];
        const t0 = spineAt(curve, 0).t;
        const t1 = spineAt(curve, 1).t;
        torso.caps[0] = {p: sub(first.c, scale(t0, first.ry * 0.9)), n: scale(t0, -1)};
        torso.caps[1] = {p: add(last.c, scale(t1, last.ry * 0.9)), n: t1};

        // Where the legs hang from, on the drawn spine.
        const atR = spineAt(curve, uR);
        const atF = spineAt(curve, uF);
        const upR = cross(X, atR.t);
        const upF = cross(X, atF.t);

        // The body's frame: its own pitch about PIVOT, then the floor's slope about the origin.
        const own = tilt - slope;
        const toBody = (p) => add(rotX(sub(rotX(p, -slope), PIVOT), -own), PIVOT);
        const toRoot = (p) => rotX(add(rotX(sub(p, PIVOT), own), PIVOT), slope);

        legs.forEach((L) => {
            const leg = L.leg;
            const k = leg.id;
            const sz = L.sizes;
            const top = leg.front ?
                add(add(atF.p, scale(upF, -S.shoulder.down)),
                    add([leg.side * S.shoulder.out, 0, 0], scale(atF.t, S.shoulder.fwd))) :
                add(add(atR.p, scale(upR, -S.hip.down)), [leg.side * S.hip.out, 0, 0]);
            const g = clamp(pose.ground, 0, 1);
            // The paw's floor point: on the floor (in the root frame) or carried by the body.
            const bodypaw = [pose[k + 'x'], pose[k + 'y'], pose[k + 'z']];
            const rootz = toRoot([bodypaw[0], 0, bodypaw[2]])[2];
            const floorpaw = toBody([bodypaw[0], -rootz * Math.tan(slope) + pose[k + 'y'], rootz]);
            const contact = [lerp(bodypaw[0], floorpaw[0], g), lerp(bodypaw[1], floorpaw[1], g), lerp(bodypaw[2], floorpaw[2], g)];
            const level = -tilt * g;
            const pawc = add(contact, rotX([0, sz.paw[1], -0.004], level));
            const footdir = rotX([0, Math.cos(pose[k + 'a']), Math.sin(pose[k + 'a'])], level);
            const ankle = add(pawc, scale(footdir, sz.foot));
            const solved = solveLimb(top, ankle, sz.upper, sz.lower, sz.pole);
            let mid = solved.mid;
            // Keep the elbow or knee above the floor.
            const rootmid = toRoot(mid);
            const floor = -rootmid[2] * Math.tan(slope) + sz.joint * 0.8;
            if (g > 0.5 && rootmid[1] < floor) {
                mid = toBody([rootmid[0], floor, rootmid[2]]);
            }
            const end = solved.end;
            layEgg(L.upper, top, mid, sz.upperr);
            ball(L.joint, mid, sz.joint);
            layTube(L.lower, mid, end, sz.lowerr[0]);
            ball(L.ankle, end, sz.ankle);
            layTube(L.foot, end, pawc, sz.footr);
            const curl = level - pose[k + 'c'];
            basis(L.paw, pawc, X, rotX([0, 1, 0], curl), rotX([0, 0, 1], curl), sz.paw);
        });

        // The neck and the head.
        const H = S.head;
        const yaw = pose.headyaw;
        // The neck keeps most of its angle to the room when the body pitches (stairs, a leap).
        const neckangle = pose.neck - tilt * 0.75;
        const base = add(add(atF.p, scale(atF.t, 0.04)), scale(upF, 0.008));
        const nd = [-Math.sin(yaw * 0.5) * Math.cos(neckangle), Math.sin(neckangle), -Math.cos(yaw * 0.5) * Math.cos(neckangle)];
        const head = add(base, scale(nd, S.neck.length));
        euler.set(pose.headpitch - tilt * 0.6, yaw, pose.headroll, 'YXZ');
        quat.setFromEuler(euler);
        headmatrix.compose(pvec.set(head[0], head[1], head[2]), quat, scl.set(1, 1, 1));
        const hm = headmatrix.elements;
        const inHead = (p) => [hm[0] * p[0] + hm[4] * p[1] + hm[8] * p[2] + hm[12],
            hm[1] * p[0] + hm[5] * p[1] + hm[9] * p[2] + hm[13], hm[2] * p[0] + hm[6] * p[1] + hm[10] * p[2] + hm[14]];
        layTube(neck, sub(base, scale(atF.t, 0.03)), inHead([0, -0.016, 0.016]), S.neck.radius[0]);
        cranium.matrix.multiplyMatrices(headmatrix,
            local.makeScale(H.radius * H.shape[0], H.radius * H.shape[1], H.radius * H.shape[2]));
        [-1, 1].forEach((side, i) => {
            const pad = H.pad;
            headPart(pads[i], [side * pad[0], pad[1], pad[2]], [0, 0, 0], [pad[3], pad[3] * 0.85, pad[3]]);
            const e = H.eye;
            const shut = clamp(pose.blink, 0, 1);
            headPart(eyes[i], [side * e[0], e[1], e[2] + 0.006 * shut], [0, -side * 0.32, side * 0.2],
                [e[3], e[3] * 0.8 * (1 - 0.88 * shut), e[3] * 0.55]);
            // Ears: up and a little out; back and flat with pose.ears; now and then one twitches.
            const beat = (T + phases[i]) % (i ? 7.3 : 6.1);
            const twitch = beat < 0.25 ? Math.sin((beat / 0.25) * Math.PI) : 0;
            const back = pose.ears;
            const er = H.ear;
            const es = H.earsize;
            const rot = [-0.12 - back * 0.9, -side * (0.35 + back * 0.7 + twitch * 0.5), -side * (0.32 + back * 0.35)];
            euler.set(rot[0], rot[1], rot[2], 'XYZ');
            const lift = new THREE.Vector3(0, es[1] * 0.45, 0).applyEuler(euler);
            headPart(ears[i], [side * er[0] + lift.x, er[1] + lift.y, er[2] + lift.z], rot, es);
        });
        headPart(chin, [H.chin[0], H.chin[1], H.chin[2]], [0, 0, 0], [H.chin[3] * 1.1, H.chin[3] * 0.8, H.chin[3]]);
        headPart(nose, [H.nose[0], H.nose[1], H.nose[2]], [0, 0, 0], [H.nose[3] * 1.3, H.nose[3] * 0.8, H.nose[3] * 0.9]);

        // The tail: a chain from the top of the rump, swept as a tube, kept above the floor.
        const TL = S.tail;
        const seg = TL.length / TL.joints;
        const tb = spineAt(curve, 0.06);
        let joint = add(add(tb.p, scale(cross(X, tb.t), 0.008)), scale(tb.t, 0.01));
        const points = [joint];
        for (let i = 0; i < TL.joints; i++) {
            const f = i / TL.joints;
            const sway = pose.tailwave * Math.sin(TAU * pose.tailrate * T - 0.5 * i) * (0.35 + f);
            const flick = 0.5 * Math.max(0, Math.sin(TAU * (T * 0.21 + phases[2]))) ** 12 * f * f;
            const pitch = pose.tailbase + pose.tailcurl * i + flick;
            const side = pose.tailside * i * wrap + sway;
            let d = [Math.sin(side) * Math.cos(pitch), Math.sin(pitch), Math.cos(side) * Math.cos(pitch)];
            let next = add(joint, scale(d, seg));
            const r = lerp(TL.radius[0], TL.radius[1], f + 1 / TL.joints);
            const rootnext = toRoot(next);
            const floor = -rootnext[2] * Math.tan(slope) + r + 0.002;
            if (rootnext[1] < floor) {
                // Along the floor instead: keep the heading, drop the dip.
                const rootjoint = toRoot(joint);
                const flat = sub(rootnext, rootjoint);
                const hl = Math.hypot(flat[0], flat[2]) || 1e-6;
                const rise = clamp(floor - rootjoint[1], -seg * 0.9, seg * 0.9);
                const across = Math.sqrt(Math.max(0, seg * seg - rise * rise));
                next = toBody([rootjoint[0] + flat[0] / hl * across, rootjoint[1] + rise, rootjoint[2] + flat[2] / hl * across]);
                d = unit(sub(next, joint));
            }
            points.push(next);
            joint = next;
        }
        let prevside = [1, 0, 0];
        points.forEach((p, i) => {
            const before = points[Math.max(0, i - 1)];
            const after = points[Math.min(points.length - 1, i + 1)];
            const t = unit(sub(after, before));
            let side = cross([0, 1, 0], t);
            side = length(side) < 0.2 ? prevside : unit(side);
            prevside = side;
            const f = i / TL.joints;
            const r = lerp(TL.radius[0], TL.radius[1], f) * (1 + pose.tailpuff * (0.6 + 0.6 * f)) * (i === TL.joints ? 0.85 : 1);
            const ring = tail.rings[i];
            ring.c = p;
            ring.x = side;
            ring.y = cross(side, t);
            ring.rx = r;
            ring.ry = r;
        });
        const tfirst = unit(sub(points[1], points[0]));
        const tlast = unit(sub(points[TL.joints], points[TL.joints - 1]));
        tail.caps[0] = {p: sub(points[0], scale(tfirst, 0.008)), n: scale(tfirst, -1)};
        tail.caps[1] = {p: add(points[TL.joints], scale(tlast, tail.rings[TL.joints].rx * 1.1)), n: tlast};

        writeParts();
        // The shadow under the middle of the body, on the floor.
        if (shadow) {
            const mid = toRoot(scale(add(R, F), 0.5));
            shadow.position.set(mid[0], -mid[2] * Math.tan(slope) + 0.003 - air.height / sizefactor, mid[2]);
            shadow.rotation.x = slope;
            const fade = clamp(1 - air.height * 2, 0.15, 1);
            shadow.scale.set(0.095 * (1 + 0.3 * sq) * fade + 0.02, 1, 0.21 * fade + 0.02);
        }
    };

    /** The point the body's own pitch turns about (m, body frame). */
    const PIVOT = [0, 0.15, 0];

    /** How high the creature is above the floor under it (m): in the air during a jump. */
    const air = {height: 0};

    // ---- State and motion. ----
    let clock = null;
    let T = 0;
    const where = {pos: [0, 0, 0], yaw: 0, pitch: null, shown: [0, 0, 0], last: null, vx: 0, vy: 0, vz: 0, speed: 0,
        slope: 0, placed: false};
    let current = {name: 'stand', opts: {}, t0: 0};
    let from = null;
    let blendstart = 0;
    let blendtime = 0.3;
    let lastpose = Object.assign({}, spec.stand);
    const gait = {phase: 0, weights: {walk: 0, trot: 0, run: 0}, choice: 'walk', moving: 0, active: false, speed: 0, sum: 0};
    let jump = null;

    /**
     * Turn the head towards a point (in the parent's frame), changing the pose in place.
     *
     * @param {Object} pose Pose.
     * @param {number[]} target [x, y, z].
     */
    const lookAt = (pose, target) => {
        const d = sub(target, where.shown);
        const c = Math.cos(where.yaw);
        const s = Math.sin(where.yaw);
        const lx = d[0] * c - d[2] * s;
        const lz = d[0] * s + d[2] * c;
        const yaw = Math.atan2(-lx, -lz);
        pose.headyaw = clamp(yaw, -1.5, 1.5);
        pose.headpitch = clamp(Math.atan2(d[1] - 0.28, Math.hypot(lx, lz)), -0.8, 0.9);
        pose.ears = Math.min(pose.ears, 0);
    };

    /**
     * The calm life of a still creature: breathing, blinks, glances and a tail that sways.
     *
     * @param {Object} pose Pose (changed in place).
     * @param {string} posture stand, sit or lie.
     * @returns {Object} The pose.
     */
    const idle = (pose, posture) => {
        const b = Math.sin(T * TAU * 0.45);
        pose.rearh += 0.0012 * b;
        pose.fronth += 0.0018 * b;
        const cycle = 3.7 + blinkoffset * 0.4;
        const x = (T + blinkoffset) % cycle;
        const blink = x < 0.16 ? Math.sin((x / 0.16) * Math.PI) : 0;
        pose.blink = Math.max(pose.blink, blink);
        if (posture === 'lie') {
            pose.blink = Math.max(pose.blink, 0.45 + 0.3 * Math.sin(T * 0.37));
        }
        // Glances: a slow wander of the head, now and then a look aside.
        const wander = Math.sin(T * 0.53 + phases[0]) * Math.sin(T * 0.21 + phases[1]);
        pose.headyaw += 0.3 * wander;
        pose.headpitch += 0.08 * Math.sin(T * 0.41 + phases[2]);
        return pose;
    };

    /**
     * The pose of one gait at the current phase.
     *
     * @param {string} name walk, trot or run.
     * @param {number} speed m/s.
     * @param {Object} opts The state's options.
     * @returns {Object} Pose.
     */
    const gaitPose = (name, speed, opts) => {
        const G = GAITS[name];
        const pose = Object.assign({}, spec.stand, G.pose);
        const stride = clamp(G.stride + G.grow * (speed - G.speed), G.stride * 0.6, G.stride * 1.4);
        const stairs = 1 + 2.5 * Math.abs(Math.sin(where.slope));
        const phase = gait.phase;
        LEGS.forEach((leg, i) => {
            const k = leg.id;
            const p = (phase + G.offsets[i]) % 1;
            let dz;
            let lift = 0;
            let flex = 0;
            if (p < G.duty) {
                dz = stride * (-0.5 + p / G.duty);
            } else {
                const q = (p - G.duty) / (1 - G.duty);
                dz = stride * (0.5 - smooth(q));
                lift = G.lift * stairs * Math.sin(Math.PI * q);
                flex = Math.sin(Math.PI * q);
            }
            pose[k + 'z'] += dz;
            pose[k + 'y'] += lift;
            if (name === 'run') {
                pose[k + 'x'] *= 0.7;
            }
            if (leg.front) {
                pose[k + 'a'] += -1.2 * flex;
                pose[k + 'c'] += 0.9 * flex;
            } else {
                pose[k + 'a'] += 0.45 * flex;
                pose[k + 'c'] += 0.6 * flex;
            }
        });
        const bob = Math.cos(TAU * 2 * phase);
        pose.rearh += G.bob * bob;
        pose.fronth += G.bob * Math.cos(TAU * 2 * (phase + 0.25));
        if (name === 'run') {
            // The bound: the back gathers (arched, paws together) and stretches out once a stride.
            const c = Math.cos(TAU * (phase - 0.9));
            pose.arch += 0.035 * c;
            pose.rearz -= 0.028 * c;
            pose.frontz += 0.02 * c;
            pose.rearh += 0.012 * c;
            pose.fronth += 0.012 * c;
            pose.pitch += 0.07 * Math.cos(TAU * (phase - 0.2));
            if (opts.flee) {
                pose.ears = 1;
                pose.tailpuff = 0.7;
            }
        } else {
            pose.headpitch += 0.03 * Math.cos(TAU * 2 * phase);
        }
        return pose;
    };

    /**
     * The pose a state wants now.
     *
     * @param {Object} st {name, opts, t0}.
     * @returns {Object} Pose.
     */
    // eslint-disable-next-line complexity
    const statePose = (st) => {
        const t = Math.max(0, T - st.t0);
        const opts = st.opts || {};
        let pose;
        switch (st.name) {
            case 'sit':
                pose = idle(Object.assign({}, spec.sit), 'sit');
                break;
            case 'lie':
                pose = idle(Object.assign({}, spec.lie), 'lie');
                break;
            case 'groom': {
                pose = Object.assign({}, spec.groom);
                const x = t % 3.4;
                if (x < 2.2) {
                    // Licks: the head bobs to the paw.
                    pose.headpitch += 0.1 * Math.sin(TAU * 3.2 * x);
                    pose.lfy += 0.006 * Math.sin(TAU * 3.2 * x + 1);
                } else {
                    // A wipe: the paw goes up over the face and the ear.
                    const w = Math.sin(Math.PI * (x - 2.2) / 1.2);
                    pose.lfy += 0.07 * w;
                    pose.lfz += 0.035 * w;
                    pose.lfx -= 0.02 * w;
                    pose.headroll += 0.45 * w;
                    pose.headpitch += 0.3 * w;
                    pose.headyaw -= 0.3 * w;
                }
                pose.tailwave = 0.05;
                break;
            }
            case 'look': {
                const posture = opts.posture === 'sit' || opts.posture === 'lie' ? opts.posture : 'stand';
                pose = Object.assign({}, posture === 'stand' ? spec.stand : spec[posture]);
                pose.neck += 0.12;
                pose.ears = -0.15;
                if (!opts.target) {
                    // Looks round: left, holds, right, holds, back.
                    const scan = t % 6;
                    const keys = [[0, 0], [0.6, -1.0], [1.8, -1.0], [2.5, 0.2], [3.0, 1.05], [4.3, 1.05], [5.2, 0], [6, 0]];
                    let yaw = 0;
                    for (let i = 1; i < keys.length; i++) {
                        if (scan <= keys[i][0]) {
                            yaw = lerp(keys[i - 1][1], keys[i][1],
                                smooth((scan - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0])));
                            break;
                        }
                    }
                    pose.headyaw = yaw;
                    pose.headpitch = 0.08 + 0.1 * Math.sin(t * 1.3);
                    pose.tailwave = 0.15;
                }
                const x = (T + blinkoffset) % 3.1;
                pose.blink = x < 0.16 ? Math.sin((x / 0.16) * Math.PI) : 0;
                break;
            }
            case 'stretch':
                pose = keyframes(t, CAT_STRETCH);
                break;
            case 'stop': {
                pose = Object.assign({}, spec.stand);
                const k = Math.exp(-t / 0.18);
                pose.fronth -= 0.014 * k * Math.cos(t * 9);
                pose.rearh += 0.006 * k;
                pose.headpitch -= 0.15 * k;
                pose.tailbase += 0.8 * k;
                pose.tailwave = 0.3;
                pose.tailrate = 0.8;
                break;
            }
            case 'jump':
                pose = jumpPose(t);
                break;
            case 'move':
            case 'walk':
            case 'trot':
            case 'run': {
                const still = idle(Object.assign({}, spec.stand), 'stand');
                let moving = null;
                const speed = gait.speed;
                ['walk', 'trot', 'run'].forEach((name) => {
                    const w = gait.weights[name];
                    if (w > 0.001) {
                        const p = gaitPose(name, speed, opts);
                        moving = moving ? mixPose(moving, p, w / (w + gait.sum)) : p;
                        gait.sum += w;
                    }
                });
                gait.sum = 0;
                pose = moving ? mixPose(still, moving, gait.moving) : still;
                break;
            }
            default:
                pose = idle(Object.assign({}, spec.stand), 'stand');
        }
        if (opts.target && ['stand', 'sit', 'lie', 'look'].includes(st.name)) {
            lookAt(pose, opts.target);
        }
        return pose;
    };

    /**
     * The jump's pose at t seconds into it (also moves the creature along its arc).
     *
     * @param {number} t Seconds.
     * @returns {Object} Pose.
     */
    const jumpPose = (t) => {
        if (!jump) {
            return Object.assign({}, spec.stand);
        }
        const j = jump;
        if (t < j.crouch) {
            const pose = mixPose(spec.stand, CAT_CROUCH, smooth(t / 0.25));
            pose.headpitch = clamp(Math.atan2(j.rise, Math.max(j.reach, 0.2)) * 0.8, -0.6, 0.8);
            return pose;
        }
        if (t < j.crouch + j.air) {
            const tau = (t - j.crouch) / j.air;
            const pose = mixPose(CAT_LAUNCH, CAT_REACH, smooth((tau - 0.3) / 0.45));
            const dy = j.rise + j.bump * 4 * (1 - 2 * tau);
            pose.pitch = clamp(Math.atan2(dy, Math.max(j.reach, 0.3)) * 0.55, -0.6, 0.6);
            pose.ground = smooth((tau - 0.85) / 0.15);
            pose.headpitch = -pose.pitch * 0.5;
            return pose;
        }
        const x = (t - j.crouch - j.air) / j.land;
        const pose = mixPose(CAT_CROUCH, spec.stand, smooth(x));
        pose.fronth -= 0.025 * Math.sin(Math.PI * clamp(x * 1.6, 0, 1));
        pose.tailwave = 0.3;
        return pose;
    };

    /**
     * Where the jump puts the creature at t seconds into it, and its yaw.
     *
     * @param {number} t Seconds.
     * @returns {Object} {pos, yaw, height}
     */
    const jumpPlace = (t) => {
        const j = jump;
        const turn = smooth(t / Math.max(0.1, j.crouch * 0.7));
        let dyaw = j.yaw1 - j.yaw0;
        dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
        const yaw = j.yaw0 + dyaw * turn;
        if (t < j.crouch) {
            return {pos: j.p0.slice(), yaw: yaw, height: 0};
        }
        const tau = clamp((t - j.crouch) / j.air, 0, 1);
        const flat = [lerp(j.p0[0], j.p1[0], tau), 0, lerp(j.p0[2], j.p1[2], tau)];
        const y = j.p0[1] + j.rise * tau + 4 * j.bump * tau * (1 - tau);
        flat[1] = y;
        return {pos: flat, yaw: yaw, height: Math.max(0, y - (tau > 0.5 ? j.p1[1] : j.p0[1]))};
    };

    /**
     * Start a state.
     *
     * @param {string} name One of STATES.
     * @param {Object} opts Its options.
     * @returns {boolean} False for an unknown state.
     */
    const setState = (name, opts = {}) => {
        if (!STATES.includes(name)) {
            return false;
        }
        const options2 = opts || {};
        if (name === current.name && !ONESHOT.includes(name)) {
            current.opts = options2;
            return true;
        }
        from = Object.assign({}, lastpose);
        blendstart = T;
        blendtime = BLEND[name] || 0.3;
        current = {name: name, opts: options2, t0: T};
        jump = null;
        if (name === 'jump') {
            const target = Array.isArray(options2.target) ? options2.target : where.shown;
            const p0 = where.shown.slice();
            const dx = target[0] - p0[0];
            const dz = target[2] - p0[2];
            const reach = Math.hypot(dx, dz);
            const rise = target[1] - p0[1];
            jump = {p0: p0, p1: target.slice(), reach: reach, rise: rise, yaw0: where.yaw,
                yaw1: reach > 0.02 ? Math.atan2(-dx, -dz) : where.yaw,
                bump: rise > 0 ? rise * 0.35 + 0.12 : 0.22 + Math.abs(rise) * 0.05,
                crouch: 0.45, air: clamp(0.3 + 0.15 * Math.abs(rise) + 0.1 * reach, 0.3, 0.7), land: 0.35};
            current.length = jump.crouch + jump.air + jump.land;
        } else if (name === 'stretch') {
            current.length = CAT_STRETCH[CAT_STRETCH.length - 1][0];
        } else if (name === 'stop') {
            current.length = 0.7;
        }
        if (name === 'walk' || name === 'trot' || name === 'run') {
            gait.choice = name;
        }
        return true;
    };

    /** Finish a one-shot state and go on. */
    const finish = () => {
        const opts = current.opts || {};
        if (current.name === 'jump' && jump) {
            where.pos = jump.p1.slice();
            where.shown = jump.p1.slice();
            where.yaw = jump.yaw1;
            where.last = null;
            air.height = 0;
        }
        const next = STATES.includes(opts.then) ? opts.then : 'stand';
        setState(next, {});
        if (typeof opts.onend === 'function') {
            opts.onend();
        }
    };

    /**
     * Advance the motion and place the creature.
     *
     * @param {number} now Time (ms).
     * @param {boolean} force Rewrite the mesh even if it was not seen since the last update.
     */
    // eslint-disable-next-line complexity
    const update = (now, force = false) => {
        if (!Number.isFinite(now)) {
            return;
        }
        const dt = clock === null ? 0 : clamp((now - clock) / 1000, 0, 0.1);
        T = now / 1000;
        if (clock === null) {
            // The first update: a state set before it starts now, without a blend.
            current.t0 = T;
            blendstart = T - 10;
        }
        clock = now;
        // Measure the speed from the positions given.
        const p = where.pos;
        if (where.last && dt > 0) {
            const raw = [(p[0] - where.last[0]) / dt, (p[1] - where.last[1]) / dt, (p[2] - where.last[2]) / dt];
            if (Math.hypot(raw[0], raw[1], raw[2]) > 8) {
                where.vx = 0;
                where.vy = 0;
                where.vz = 0;
            } else {
                const k = 1 - Math.exp(-dt / 0.12);
                where.vx += (raw[0] - where.vx) * k;
                where.vy += (raw[1] - where.vy) * k;
                where.vz += (raw[2] - where.vz) * k;
            }
        }
        where.last = p.slice();
        where.speed = Math.hypot(where.vx, where.vz);
        // The floor's slope: given, or from the climb.
        let slope = 0;
        if (Number.isFinite(where.pitch)) {
            slope = where.pitch;
        } else if (where.speed > 0.08) {
            slope = clamp(Math.atan2(where.vy, where.speed), -0.65, 0.65);
        }
        where.slope += (slope - where.slope) * (1 - Math.exp(-dt / 0.15));

        // The gait.
        const name = current.name;
        const forced = name === 'walk' || name === 'trot' || name === 'run';
        let speed = where.speed;
        if (forced && speed < 0.05) {
            speed = Number(current.opts.speed) > 0 ? Number(current.opts.speed) : GAITS[name].speed;
        }
        if (name === 'move') {
            const v = where.speed;
            const h = SPEEDS.hysteresis;
            gait.active = v > (gait.active ? SPEEDS.stop : SPEEDS.start);
            if (gait.choice === 'walk' && v > SPEEDS.trot + h) {
                gait.choice = 'trot';
            } else if (gait.choice === 'trot' && v > SPEEDS.run + h) {
                gait.choice = 'run';
            } else if (gait.choice === 'run' && v < SPEEDS.run - h) {
                gait.choice = 'trot';
            } else if (gait.choice === 'trot' && v < SPEEDS.trot - h) {
                gait.choice = 'walk';
            }
        } else {
            gait.active = forced;
        }
        gait.speed = speed;
        const rate = dt / 0.25;
        gait.moving = gait.active ? Math.min(1, gait.moving + rate) : Math.max(0, gait.moving - rate);
        let freq = 0;
        let wsum = 0;
        ['walk', 'trot', 'run'].forEach((g) => {
            const target = g === gait.choice ? 1 : 0;
            const w = gait.weights[g];
            gait.weights[g] = target > w ? Math.min(1, w + rate) : Math.max(0, w - rate);
            const G = GAITS[g];
            const stride = clamp(G.stride + G.grow * (speed - G.speed), G.stride * 0.6, G.stride * 1.4);
            freq += gait.weights[g] * Math.min(4.5, speed * G.duty / stride);
            wsum += gait.weights[g];
        });
        if (wsum > 0) {
            // Walking backwards (moving against the way it faces) runs the cycle backwards.
            const fx = -Math.sin(where.yaw);
            const fz = -Math.cos(where.yaw);
            const back = where.speed > 0.05 && (where.vx * fx + where.vz * fz) < 0 ? -1 : 1;
            gait.phase = (gait.phase + back * dt * freq / wsum + 1) % 1;
        }

        // One-shot states end.
        if (ONESHOT.includes(current.name) && T - current.t0 >= current.length) {
            finish();
        }
        // Where it is shown.
        let yaw = where.yaw;
        if (current.name === 'jump' && jump) {
            const placed = jumpPlace(T - current.t0);
            where.shown = placed.pos;
            yaw = placed.yaw;
            air.height = placed.height;
        } else {
            where.shown = where.pos.slice();
            air.height = 0;
        }
        group.position.set(where.shown[0], where.shown[1], where.shown[2]);
        group.rotation.set(0, yaw, 0);

        // The pose: the state's, blended in from the one it had.
        let pose = statePose(current);
        const w = smooth((T - blendstart) / blendtime);
        if (from && w < 1) {
            pose = mixPose(from, pose, w);
        } else {
            from = null;
        }
        lastpose = pose;
        const tilt = pose.pitch + where.slope;
        // The mesh carries the body's pitch about the pivot, then the floor's slope about the origin.
        mesh.rotation.set(tilt, 0, 0);
        const moved = rotX(sub(PIVOT, rotX(PIVOT, pose.pitch)), where.slope);
        mesh.position.set(moved[0], moved[1], moved[2]);
        if (force || !cull || seen || !written) {
            build(pose, T, tilt, where.slope);
            seen = false;
            written = true;
        }
    };

    return {
        /** @type {Object} THREE.Group: add it to the room. */
        group: group,

        /**
         * Say where the creature is.
         *
         * @param {Object} pose {position: [x, y, z] on the floor, yaw (radians), pitch (radians, optional)}
         */
        setPose(pose) {
            if (!pose) {
                return;
            }
            if (current.name === 'jump') {
                return;
            }
            if (Array.isArray(pose.position) && pose.position.length === 3 && pose.position.every(Number.isFinite)) {
                where.pos = pose.position.slice();
                if (!where.placed) {
                    where.placed = true;
                    where.shown = where.pos.slice();
                    group.position.set(where.pos[0], where.pos[1], where.pos[2]);
                }
            }
            if (Number.isFinite(pose.yaw)) {
                where.yaw = pose.yaw;
            }
            where.pitch = Number.isFinite(pose.pitch) ? pose.pitch : null;
        },

        setState: setState,

        update: update,

        /**
         * Wear another coat.
         *
         * @param {string} name One of COATS.
         * @returns {boolean} False for an unknown coat.
         */
        setCoat(name) {
            if (!coatnames.includes(name)) {
                return false;
            }
            coatname = name;
            paint(name);
            return true;
        },

        /**
         * What it is doing and where it is.
         *
         * @returns {Object} {state, coat, busy, position, speed, gait, triangles}
         */
        status() {
            return {state: current.name, coat: coatname, busy: ONESHOT.includes(current.name),
                position: where.shown.slice(), speed: where.speed,
                gait: gait.moving > 0.5 ? gait.choice : null, triangles: vertexcount / 3 + (shadow ? 60 : 0)};
        },

        /** Free everything it made. */
        dispose() {
            group.removeFromParent();
            geometry.dispose();
            material.dispose();
            if (shadow) {
                shadow.geometry.dispose();
                shadow.material.dispose();
            }
            parts.length = 0;
        },
    };
};
