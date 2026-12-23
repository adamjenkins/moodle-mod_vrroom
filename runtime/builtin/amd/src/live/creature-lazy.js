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
 * A small four-legged creature made by script for the live rooms: a house cat or a dog, in the style
 * of the avatars (smooth low-poly shapes, soft colours).
 *
 * Contract for the behaviour code (VRRoom owns paths, chasing, placement and sync):
 *
 * - createCreature(THREE, {kind: 'cat' or 'dog', coat, seed, shadow, cull}) returns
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
 *   lands; up to a perch or down from it), sniff (the nose along the floor), wag (options {target,
 *   posture: 'stand'|'sit'}: pleased to see somebody, the tail going, a dog's mouth open).
 *   stand, sit and lie also take {target} to watch a point.
 *   One-shot states (stop, stretch, jump) go on to options.then (default 'stand') and call
 *   options.onend() when they finish. During a jump the creature moves itself and setPose
 *   positions are ignored; afterwards it stands at the target until the next setPose.
 * - update(now) once a frame (now in ms, any clock; the motion is time-based, not frame-based).
 *   It is cheap when the creature is not seen: the mesh is rewritten only when the renderer drew it
 *   since the last update (onBeforeRender), so a creature out of view costs a few scalar sums.
 *   update(now, true) rewrites it anyway (pictures); createCreature option cull: false always does.
 * - setStill(true) is for a visitor who wants less motion: the creature is shown only where it rests
 *   (standing, sitting or lying), put there at once, and turns its head at most; while it walks or
 *   jumps it stays shown at the last such place. What it does, and status(), go on as ever.
 * - status() gives {state, coat, busy (a one-shot is running), position (where it is shown), speed
 *   (m/s measured), gait, triangles}.
 *
 * Built as a general small-creature rig, skinned as one continuous shape: the body is one tube swept
 * along a spline from the rump over the back and the chest up the neck into the skull, with a deep
 * chest, a waist and shoulders; each leg is one tapering tube swept through its joints (hip or
 * shoulder, knee or elbow, hock or wrist, paw: two bones solved as a chain plus a foot), thick at
 * the top so the haunches and the shoulders bulge over the legs, with no joints showing; the tail is
 * a tube swept along a chain. The head is a round skull with cheek fluff, a short muzzle and large
 * upright ears. A dog has a long muzzle with a jaw and a tongue, and ears that stand
 * or hang by its coat. A kind is a table of sizes, poses, gaits and coats (SPECS).
 *
 * Cost: one mesh with vertex colours (one draw call, one material) of about 2400 triangles,
 * written on the CPU from the pose (no skinning, no textures), and a soft shadow disc under it (one
 * more draw call, 60 triangles; option shadow: false leaves it out). Plain three.js passed in, no
 * imports.
 *
 * @module     vrroomruntime_builtin/live/creature-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Version of this module's interface. */
export const CREATURE_API = 1;

/** The kinds of creature that can be made. */
export const KINDS = Object.freeze(['cat', 'dog']);

/** The cat's coats, in the order a picker should show them. */
export const COATS = Object.freeze(['tabby', 'black', 'ginger', 'tuxedo', 'calico', 'grey', 'siamese']);

/** The dog's coats, in the order a picker should show them. */
export const DOG_COATS = Object.freeze(['shiba', 'golden', 'brown', 'black', 'white', 'spotted']);

/** What the creature can be told to do (setState()). */
export const STATES = Object.freeze(['stand', 'move', 'walk', 'trot', 'run', 'stop', 'sit', 'lie', 'groom', 'look',
    'stretch', 'jump', 'sniff', 'wag']);

/** States that end by themselves. */
const ONESHOT = ['stop', 'stretch', 'jump'];

/** States on the way from one place to another: not shown to whoever wants less motion (setStill()). */
const MOVING = ['move', 'walk', 'trot', 'run', 'stop', 'jump'];

/** What is shown of a restless state to whoever wants less motion. */
const CALM = Object.freeze({groom: 'sit', stretch: 'stand'});

/** Slower than this (m/s) a creature counts as being where it rests (setStill()). */
const RESTING = 0.02;

/** Blend time into each state (s). */
const BLEND = Object.freeze({stand: 0.35, move: 0.25, walk: 0.25, trot: 0.25, run: 0.2, stop: 0.2, sit: 0.5, lie: 0.6,
    groom: 0.45, look: 0.35, stretch: 0.4, jump: 0.15, sniff: 0.5, wag: 0.35});

/** A full turn (radians). */
const TAU = Math.PI * 2;

/**
 * Chasing its tail (move 'chase'): how long (s), how many turns, the walk's speed (m/s), the head's
 * turn back towards the tail and the tail's curl towards the head (radians a joint).
 */
const CHASE = Object.freeze({length: 2.8, turns: 2, speed: 0.45, head: 1.3, tail: -0.32});

/**
 * A number kept between two others.
 *
 * @param {number} v The number.
 * @param {number} lo Lowest.
 * @param {number} hi Highest.
 * @returns {number}
 */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * An eased 0..1 (smoothstep).
 *
 * @param {number} t Any number.
 * @returns {number}
 */
const smooth = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
};

/**
 * A number between two others.
 *
 * @param {number} a At 0.
 * @param {number} b At 1.
 * @param {number} t Share.
 * @returns {number}
 */
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * The sum of two vectors.
 *
 * @param {number[]} a [x, y, z].
 * @param {number[]} b [x, y, z].
 * @returns {number[]}
 */
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/**
 * The difference of two vectors.
 *
 * @param {number[]} a [x, y, z].
 * @param {number[]} b [x, y, z].
 * @returns {number[]}
 */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * A vector times a number.
 *
 * @param {number[]} a [x, y, z].
 * @param {number} s Factor.
 * @returns {number[]}
 */
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

/**
 * The dot product.
 *
 * @param {number[]} a [x, y, z].
 * @param {number[]} b [x, y, z].
 * @returns {number}
 */
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * The cross product.
 *
 * @param {number[]} a [x, y, z].
 * @param {number[]} b [x, y, z].
 * @returns {number[]}
 */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * A vector's length.
 *
 * @param {number[]} a [x, y, z].
 * @returns {number}
 */
const length = (a) => Math.sqrt(dot(a, a));

/**
 * A vector made one long (up for a zero vector).
 *
 * @param {number[]} a [x, y, z].
 * @returns {number[]}
 */
const unit = (a) => {
    const l = length(a);
    return l > 1e-9 ? scale(a, 1 / l) : [0, 1, 0];
};

/**
 * A point turned about the X axis.
 *
 * @param {number[]} p [x, y, z].
 * @param {number} a Radians (positive turns -Z towards +Y).
 * @returns {number[]}
 */
const rotX = (p, a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return [p[0], p[1] * c - p[2] * s, p[1] * s + p[2] * c];
};

/**
 * A repeatable pseudo-random generator from a text seed (FNV-1a hash, then mulberry32).
 *
 * @param {string} seed Any text.
 * @returns {Function} () => number in [0, 1)
 */
const random = (seed) => {
    /* eslint-disable no-bitwise */
    // A seeded generator needs 32-bit integer mixing; the bitwise operators are the point here.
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
    /* eslint-enable no-bitwise */
};

/**
 * A point and the unit tangent on a Catmull-Rom spline through points (ends extended straight).
 *
 * @param {number[][]} pts Points [x, y, z], at least two.
 * @param {number} u 0 at the first point, 1 at the last, the points evenly spaced in u.
 * @returns {Object} {p, t}
 */
const spline = (pts, u) => {
    const n = pts.length - 1;
    const x = clamp(u, 0, 1) * n;
    const i = Math.min(n - 1, Math.floor(x));
    const f = x - i;
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p0 = i > 0 ? pts[i - 1] : sub(scale(p1, 2), p2);
    const p3 = i + 2 <= n ? pts[i + 2] : sub(scale(p2, 2), p1);
    const p = [0, 0, 0];
    const t = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
        const a = p1[k];
        const b = (p2[k] - p0[k]) / 2;
        const c = p0[k] - 2.5 * p1[k] + 2 * p2[k] - 0.5 * p3[k];
        const d = (p3[k] - p0[k]) / 2 + 1.5 * (p1[k] - p2[k]);
        p[k] = a + b * f + c * f * f + d * f * f * f;
        t[k] = b + 2 * c * f + 3 * d * f * f;
    }
    return {p: p, t: unit(t)};
};

/**
 * A value read off a table [[u, v...], ...] at u, interpolated.
 *
 * @param {number[][]} table Rows sorted by their first number.
 * @param {number} u Where.
 * @returns {number[]} The other numbers of the row at u.
 */
const tableAt = (table, u) => {
    for (let i = 1; i < table.length; i++) {
        if (u <= table[i][0]) {
            const a = table[i - 1];
            const b = table[i];
            const f = clamp((u - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1);
            return a.slice(1).map((v, k) => lerp(v, b[k + 1], f));
        }
    }
    return table[table.length - 1].slice(1);
};

/** The four legs: left front, right front, left hind, right hind (the creature's left is -X). */
const LEGS = Object.freeze([
    {id: 'lf', front: true, side: -1}, {id: 'rf', front: true, side: 1},
    {id: 'lh', front: false, side: -1}, {id: 'rh', front: false, side: 1},
]);

/**
 * The pose: every number the motion sets, blended key by key between states.
 * rearh/rearz, fronth/frontz: the line of the back over the hips and over the shoulders (m, body
 * frame); arch: the back's bulge up (m); neck: the neck's angle above forwards (radians); headyaw,
 * headpitch, headroll: the head's turn (radians, pitch nose up); per leg (lf, rf, lh, rh) x, y
 * (lift), z of the paw on the floor, a (the foot's angle from upright, top towards the back
 * positive) and c (the paw's curl, toes down positive); the tail's base angle up from backwards,
 * curl per joint up, side curl per joint, sway, sway rate (Hz) and puff; ears (0 up, 1 flat back),
 * blink (0 open, 1 shut), mouth (1 open, a dog panting), reach (1: the neck stretched out), squash (1 lying,
 * the body spreads), pitch (the whole body, nose up) and
 * ground (1: the paws stand on the floor; 0: they move with the body, in the air).
 */
const POSE_KEYS = ['rearh', 'rearz', 'fronth', 'frontz', 'arch', 'neck', 'headyaw', 'headpitch', 'headroll',
    'lfx', 'lfy', 'lfz', 'lfa', 'lfc', 'rfx', 'rfy', 'rfz', 'rfa', 'rfc',
    'lhx', 'lhy', 'lhz', 'lha', 'lhc', 'rhx', 'rhy', 'rhz', 'rha', 'rhc',
    'tailbase', 'tailcurl', 'tailside', 'tailwave', 'tailrate', 'tailpuff', 'ears', 'blink', 'mouth', 'reach', 'squash', 'pitch',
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
    rearh: 0.236, rearz: 0.09, fronth: 0.226, frontz: -0.09, arch: 0.01, neck: 0.72,
    headyaw: 0, headpitch: -0.1, headroll: 0,
    lfx: -0.031, lfy: 0, lfz: -0.093, lfa: 0.05, lfc: 0, rfx: 0.031, rfy: 0, rfz: -0.093, rfa: 0.05, rfc: 0,
    lhx: -0.038, lhy: 0, lhz: 0.096, lha: 0.2, lhc: 0, rhx: 0.038, rhy: 0, rhz: 0.096, rha: 0.2, rhc: 0,
    tailbase: -0.55, tailcurl: 0.11, tailside: 0, tailwave: 0.22, tailrate: 0.3, tailpuff: 0,
    ears: 0, blink: 0, mouth: 0, reach: 0, squash: 0, pitch: 0, ground: 1,
});

/**
 * A pose: the standing cat with some keys changed.
 *
 * @param {Object} over Keys to change.
 * @returns {Object} Pose.
 */
const catPose = (over) => Object.freeze(Object.assign({}, CAT_STAND, over));

/** Sitting upright, the hind legs folded flat, the tail round the side. */
const CAT_SIT = catPose({rearh: 0.1, rearz: 0.078, fronth: 0.212, frontz: -0.055, arch: 0.012, neck: 0.95,
    headpitch: -0.05, lfx: -0.026, lfz: -0.095, rfx: 0.026, rfz: -0.095,
    lhx: -0.05, lhz: -0.005, lha: 1.45, rhx: 0.05, rhz: -0.005, rha: 1.45,
    tailbase: -1.3, tailcurl: 0, tailside: 0.2, tailwave: 0.05, tailrate: 0.35});

/** Lying as a loaf: the body low and spread, the front paws out, the hind legs folded at the side. */
const CAT_LIE = catPose({rearh: 0.105, rearz: 0.09, fronth: 0.112, frontz: -0.09, arch: 0.016, neck: 0.85,
    headpitch: -0.05, squash: 1, lfx: -0.032, lfz: -0.18, lfa: 1.45, rfx: 0.032, rfz: -0.17, rfa: 1.45,
    lhx: -0.066, lhz: 0.03, lha: 1.5, rhx: 0.066, rhz: 0.03, rha: 1.5,
    tailbase: -0.9, tailcurl: 0, tailside: 0.2, tailwave: 0.05, tailrate: 0.3});

/** Sitting with the left front paw up at the mouth (grooming). */
const CAT_GROOM = Object.freeze(Object.assign({}, CAT_SIT, {lfx: -0.012, lfy: 0.15, lfz: -0.13, lfa: -2.1, lfc: -1.0,
    neck: 0.55, headpitch: -0.75, headyaw: -0.25, headroll: 0.12, blink: 0.35}));

/** Crouched before a jump. */
const CAT_CROUCH = catPose({rearh: 0.185, rearz: 0.11, fronth: 0.175, frontz: -0.09, neck: 0.6, lhz: 0.09, rhz: 0.09,
    lha: 0.75, rha: 0.75, tailbase: -0.25, tailcurl: 0.05, tailwave: 0.35, tailrate: 1.6});

/** In the air, just after the push: the hind legs out behind, the front paws tucked. */
const CAT_LAUNCH = catPose({rearh: 0.2, fronth: 0.225, arch: -0.012, neck: 0.55, ground: 0,
    lfy: 0.08, lfz: -0.15, lfa: -1.3, lfc: 1.0, rfy: 0.075, rfz: -0.14, rfa: -1.3, rfc: 1.0,
    lhy: 0.05, lhz: 0.24, lha: 1.25, lhc: -0.6, rhy: 0.055, rhz: 0.23, rha: 1.25, rhc: -0.6,
    tailbase: -0.1, tailcurl: 0.04, tailwave: 0.05});

/** In the air before landing: the front legs reach down, the hind legs gather. */
const CAT_REACH = catPose({rearh: 0.215, fronth: 0.22, arch: 0.022, neck: 0.6, ground: 0,
    lfy: 0.0, lfz: -0.15, lfa: 0.2, rfy: 0.01, rfz: -0.145, rfa: 0.2,
    lhy: 0.065, lhz: 0.07, lha: 0.9, rhy: 0.07, rhz: 0.075, rha: 0.9, tailbase: 0.2, tailcurl: 0.0});

/** The stretch: a play-bow, then a hind leg pushed out behind. */
const CAT_STRETCH = Object.freeze([
    [0, CAT_STAND],
    [0.55, catPose({rearh: 0.24, rearz: 0.1, fronth: 0.14, frontz: -0.06, arch: -0.025, neck: 0.3, headpitch: 0.2,
        lfz: -0.22, rfz: -0.215, lfa: 1.0, rfa: 1.0, tailbase: 1.2, tailcurl: -0.05, blink: 0.75, ears: 0.25})],
    [1.7, catPose({rearh: 0.245, rearz: 0.1, fronth: 0.135, frontz: -0.06, arch: -0.03, neck: 0.32, headpitch: 0.25,
        lfz: -0.225, rfz: -0.22, lfa: 1.05, rfa: 1.05, tailbase: 1.25, tailcurl: -0.06, blink: 0.85, ears: 0.3})],
    [2.3, catPose({rearh: 0.215, rearz: 0.11, fronth: 0.24, frontz: -0.12, neck: 1.0, headpitch: 0.1,
        lfz: -0.13, rfz: -0.13, lhz: 0.27, lhy: 0.012, lha: 1.35, lhc: -0.5, tailbase: 0.4, blink: 0.4})],
    [2.9, catPose({rearh: 0.215, rearz: 0.11, fronth: 0.24, frontz: -0.12, neck: 1.0, headpitch: 0.1,
        lfz: -0.13, rfz: -0.13, lhz: 0.28, lhy: 0.012, lha: 1.4, lhc: -0.55, tailbase: 0.45, blink: 0.3})],
    [3.5, CAT_STAND],
]);

/**
 * The gaits: share of the cycle each paw is down (duty), the paw's travel under the body at the
 * gait's own speed (m) and how it grows per m/s, the lift (m), each leg's place in the cycle
 * (lf, rf, lh, rh), the body's bob (m), the default speed (m/s) and what the gait changes in the pose.
 */
const GAITS = Object.freeze({
    walk: {duty: 0.62, stride: 0.13, grow: 0.05, lift: 0.03, offsets: [0.25, 0.75, 0, 0.5], bob: 0.004, speed: 0.5,
        pose: {neck: 0.66, headpitch: -0.18, tailbase: 1.15, tailcurl: -0.08, tailwave: 0.1, tailrate: 0.8}},
    trot: {duty: 0.45, stride: 0.17, grow: 0.045, lift: 0.04, offsets: [0, 0.5, 0.5, 0], bob: 0.006, speed: 1.25,
        pose: {neck: 0.68, headpitch: -0.12, tailbase: 0.7, tailcurl: -0.05, tailwave: 0.1, tailrate: 1.2}},
    run: {duty: 0.32, stride: 0.26, grow: 0.03, lift: 0.055, offsets: [0.55, 0.45, 0, 0.1], bob: 0.012, speed: 3,
        pose: {rearh: 0.215, fronth: 0.208, neck: 0.45, headpitch: 0, ears: 0.35, tailbase: 0.12, tailcurl: 0.01,
            tailwave: 0.05, tailrate: 2.5}},
});

/** Speeds (m/s) between the gaits in state 'move': start and stop walking, walk to trot, trot to run. */
const SPEEDS = Object.freeze({start: 0.06, stop: 0.03, trot: 0.85, run: 1.8, hysteresis: 0.1});

/**
 * The cat's sizes (m). body: the swept body's rings and faces round, its cross-section along it
 * [u, half width, half height, drop below the line] where u runs over the points rump tip (0),
 * hips (0.2), middle (0.4), shoulders (0.6), neck (0.8) and the back of the skull (1); hip and
 * shoulder: where the legs hang below the back's line; front and hind: bone lengths and the swept
 * leg's radii at its points (inside the body, the joint at the top, knee or elbow, hock or wrist,
 * paw) [side, front to back]; head: the parts in the head's frame (drawn scale times).
 */
const CAT = Object.freeze({
    body: {rings: 24, around: 14, rumpout: 0.042, profile: [
        [0, 0.016, 0.016, 0.03], [0.06, 0.043, 0.046, 0.034], [0.14, 0.054, 0.058, 0.038], [0.22, 0.056, 0.062, 0.04],
        [0.32, 0.05, 0.059, 0.042], [0.42, 0.047, 0.058, 0.042], [0.52, 0.051, 0.066, 0.045], [0.6, 0.053, 0.07, 0.044],
        [0.68, 0.046, 0.058, 0.034], [0.78, 0.037, 0.042, 0.014], [0.9, 0.034, 0.036, 0.004], [1, 0.028, 0.028, 0]]},
    hip: {down: 0.046, out: 0.034},
    shoulder: {down: 0.062, out: 0.028, fwd: 0.004},
    front: {upper: 0.062, lower: 0.078, foot: 0.028, rings: 8, around: 10,
        radii: [[0.031, 0.036], [0.028, 0.032], [0.019, 0.02], [0.0135, 0.015], [0.013, 0.014]],
        paw: [0.0175, 0.012, 0.022], pole: [0, -0.35, 1]},
    hind: {upper: 0.08, lower: 0.08, foot: 0.066, rings: 8, around: 10,
        radii: [[0.036, 0.052], [0.034, 0.047], [0.021, 0.024], [0.0135, 0.016], [0.013, 0.014]],
        paw: [0.0175, 0.012, 0.023], pole: [0, -0.2, -1]},
    neck: {length: 0.068},
    head: {radius: 0.045, shape: [1.08, 1.0, 1.0], scale: 1.12,
        cheek: [0.025, -0.016, -0.013, 0.021], pad: [0.012, -0.019, -0.037, 0.0155],
        chin: [0, -0.031, -0.03, 0.011], nose: [0, -0.006, -0.0502, 0.0065],
        eye: [0.0185, 0.006, -0.0385, 0.0115], ear: [0.025, 0.033, 0.004], earsize: [0.021, 0.043, 0.009]},
    tail: {length: 0.27, joints: 12, around: 8, radius: [0.021, 0.011]},
});

/**
 * The coats: fur colours (base, dark markings, light parts), the nose, the inside of the ears, the
 * eyes' colour, and the pattern that places them.
 */
const CAT_COATS = Object.freeze({
    tabby: {pattern: 'stripes', base: '#8d7b64', dark: '#4a3d31', light: '#ddd0bb', nose: '#c4837a', ear: '#d6a29a',
        iris: '#97b346'},
    black: {pattern: 'solid', base: '#2d2c31', dark: '#1e1d22', light: '#38363c', nose: '#3b3236', ear: '#55454b',
        iris: '#e2bd2f'},
    ginger: {pattern: 'stripes', base: '#dc8c46', dark: '#b2602a', light: '#f4dcb9', nose: '#d9897a', ear: '#e7a99b',
        iris: '#d49a35'},
    tuxedo: {pattern: 'tuxedo', base: '#26252a', dark: '#18171b', light: '#f2efe8', nose: '#d68e8c', ear: '#7a5c62',
        iris: '#86b64f'},
    calico: {pattern: 'calico', base: '#f2ede3', dark: '#2c2a2c', light: '#d8873f', nose: '#d8948e', ear: '#e3aaa2',
        iris: '#cf7d2b'},
    grey: {pattern: 'solid', base: '#7f8794', dark: '#6b7380', light: '#959ca7', nose: '#6f6870', ear: '#a08e96',
        iris: '#7fbf5a'},
    siamese: {pattern: 'points', base: '#ecdfc8', dark: '#4b3a31', light: '#f6eee0', nose: '#4b3a31', ear: '#6b5248',
        iris: '#5d9fd8'},
});

/** The cat with its nose to the floor. */
const CAT_SNIFF = catPose({fronth: 0.2, neck: -0.75, headpitch: -0.55, tailbase: 0.4, tailcurl: -0.04});

/** The dog standing: about 0.38 m at the shoulder. */
const DOG_STAND = Object.freeze({
    rearh: 0.362, rearz: 0.155, fronth: 0.372, frontz: -0.14, arch: 0.004, neck: 0.92,
    headyaw: 0, headpitch: -0.08, headroll: 0,
    lfx: -0.052, lfy: 0, lfz: -0.15, lfa: 0.08, lfc: 0, rfx: 0.052, rfy: 0, rfz: -0.15, rfa: 0.08, rfc: 0,
    lhx: -0.06, lhy: 0, lhz: 0.185, lha: 0.12, lhc: 0, rhx: 0.06, rhy: 0, rhz: 0.185, rha: 0.12, rhc: 0,
    tailbase: -0.62, tailcurl: 0.05, tailside: 0, tailwave: 0.16, tailrate: 0.7, tailpuff: 0,
    ears: 0, blink: 0, mouth: 0, reach: 0, squash: 0, pitch: 0, ground: 1,
});

/**
 * A pose: the standing dog with some keys changed.
 *
 * @param {Object} over Keys to change.
 * @returns {Object} Pose.
 */
const dogPose = (over) => Object.freeze(Object.assign({}, DOG_STAND, over));

/** Keys of a pose that are lengths (m): they grow with the animal; the others are angles and shares. */
const LENGTHS = /^(rearh|rearz|fronth|frontz|arch|[lr][fh][xyz])$/;

/**
 * A pose of the cat as the dog takes it: as far from the standing dog as it is from the standing cat, in the dog's size.
 *
 * @param {Object} pose The cat's pose.
 * @param {Object} over Keys to change.
 * @returns {Object} Pose.
 */
const fromCat = (pose, over = {}) => {
    const out = {};
    POSE_KEYS.forEach((k) => {
        out[k] = DOG_STAND[k] + (pose[k] - CAT_STAND[k]) * (LENGTHS.test(k) ? 1.75 : 1);
    });
    return Object.freeze(Object.assign(out, over));
};

/** The dog sitting: upright on straight front legs. */
const DOG_SIT = dogPose({rearh: 0.16, rearz: 0.14, fronth: 0.342, frontz: -0.07, arch: 0.016, neck: 1.0, headpitch: -0.04,
    lfx: -0.046, lfz: -0.115, rfx: 0.046, rfz: -0.115, lhx: -0.088, lhz: 0.03, lha: 1.45, rhx: 0.088, rhz: 0.03, rha: 1.45,
    tailbase: -0.7, tailcurl: 0.03, tailside: 0.05, tailwave: 0.12, tailrate: 0.9});

/** The dog lying on its belly, the front legs out before it. */
const DOG_LIE = dogPose({rearh: 0.165, rearz: 0.16, fronth: 0.185, frontz: -0.15, arch: 0.01, neck: 0.95, squash: 0.7,
    lfx: -0.06, lfz: -0.33, lfa: 1.5, rfx: 0.06, rfz: -0.31, rfa: 1.5, lhx: -0.115, lhz: 0.06, lha: 1.5, rhx: 0.115,
    rhz: 0.06, rha: 1.5, tailbase: -0.75, tailcurl: 0, tailside: 0.12, tailwave: 0.05, tailrate: 0.5});

/** The dog dozing: lying, the chin on its front legs. */
const DOG_DOZE = Object.freeze(Object.assign({}, DOG_LIE, {neck: -0.32, headpitch: -0.02, reach: 0.35, blink: 1, ears: 0.3,
    tailwave: 0, fronth: 0.17}));

/** The dog's nose on the floor. */
const DOG_SNIFF = dogPose({fronth: 0.3, frontz: -0.17, neck: -0.95, headpitch: -0.7, reach: 1, lfz: -0.2, rfz: -0.135,
    tailbase: 0.1, tailwave: 0.3, tailrate: 1.5});

/** The dog's gaits. */
const DOG_GAITS = Object.freeze({
    walk: {duty: 0.62, stride: 0.26, grow: 0.12, lift: 0.05, offsets: [0.25, 0.75, 0, 0.5], bob: 0.006, speed: 0.8,
        pose: {neck: 0.72, headpitch: -0.12, tailbase: -0.05, tailcurl: 0.05, tailwave: 0.22, tailrate: 1.2}},
    trot: {duty: 0.44, stride: 0.31, grow: 0.08, lift: 0.075, offsets: [0, 0.5, 0.5, 0], bob: 0.012, speed: 1.6,
        pose: {neck: 0.7, headpitch: -0.08, tailbase: 0.25, tailcurl: 0.05, tailwave: 0.16, tailrate: 2, mouth: 0.5}},
    run: {duty: 0.3, stride: 0.46, grow: 0.05, lift: 0.1, offsets: [0.55, 0.45, 0, 0.1], bob: 0.022, speed: 3.6,
        pose: {rearh: 0.34, fronth: 0.345, neck: 0.5, headpitch: 0, ears: 0.5, tailbase: 0.25, tailcurl: 0.02,
            tailwave: 0.08, tailrate: 2.5, mouth: 0.7}},
});

/** The dog's speeds between the gaits. */
const DOG_SPEEDS = Object.freeze({start: 0.06, stop: 0.03, trot: 1.15, run: 2.6, hysteresis: 0.12});

/** The dog's sizes (m), as the cat's; its muzzle is the pads' (padsize), with a jaw (chin) and a tongue. */
const DOG = Object.freeze({
    body: {rings: 26, around: 16, rumpout: 0.07, profile: [
        [0, 0.03, 0.03, 0.05], [0.06, 0.07, 0.075, 0.056], [0.14, 0.09, 0.1, 0.064], [0.22, 0.091, 0.102, 0.068],
        [0.32, 0.082, 0.09, 0.064], [0.42, 0.084, 0.1, 0.072], [0.52, 0.092, 0.118, 0.084], [0.6, 0.092, 0.122, 0.08],
        [0.68, 0.084, 0.106, 0.054], [0.78, 0.07, 0.084, 0.02], [0.9, 0.063, 0.069, 0.004], [1, 0.052, 0.054, 0]]},
    hip: {down: 0.085, out: 0.05},
    shoulder: {down: 0.125, out: 0.046, fwd: 0.006},
    front: {upper: 0.094, lower: 0.1, foot: 0.045, rings: 14, around: 12,
        radii: [[0.03, 0.04], [0.043, 0.057], [0.036, 0.042], [0.025, 0.027], [0.025, 0.026]],
        paw: [0.034, 0.024, 0.044], pole: [0, -0.35, 1]},
    hind: {upper: 0.115, lower: 0.108, foot: 0.092, rings: 15, around: 12,
        radii: [[0.02, 0.028], [0.05, 0.072], [0.044, 0.056], [0.024, 0.029], [0.025, 0.026]],
        paw: [0.034, 0.023, 0.044], pole: [0, -0.2, -1]},
    neck: {length: 0.125, reach: 0.09},
    head: {radius: 0.064, shape: [1.06, 0.97, 1.0], scale: 1.34,
        cheek: [0.031, -0.02, -0.022, 0.034], pad: [0.013, -0.0175, -0.068, 0.03], padsize: [0.027, 0.0265, 0.046],
        chin: [0, -0.04, -0.058, 0.02], chinsize: [0.0235, 0.0115, 0.041], nose: [0, -0.005, -0.111, 0.0125],
        eye: [0.03, 0.014, -0.0545, 0.0115], ear: [0.037, 0.044, 0.004], earsize: [0.028, 0.054, 0.014],
        flap: [0.052, 0.034, 0.008], flapsize: [0.012, 0.05, 0.03], tongue: [0.0145, 0.0035, 0.029]},
    tail: {length: 0.27, joints: 12, around: 8, radius: [0.036, 0.02]},
});

/** A tail that curls this much (radians a joint) is carried over the back. */
const CURLED = 0.1;

/**
 * The dog's coats: as the cat's, with ears 'up' or 'down' and how much the tail curls; one that curls over
 * the back (CURLED or more) is carried there at rest too, the others hang.
 */
const DOG_COATS_TABLE = Object.freeze({
    shiba: {pattern: 'cream', base: '#c9833f', dark: '#9c5f2b', light: '#f3e4cb', nose: '#231f20', ear: '#e2b79a',
        iris: '#3a241a', ears: 'up', curl: 0.27},
    golden: {pattern: 'feather', base: '#d5a55f', dark: '#b98544', light: '#ecd2a0', nose: '#2b2323', ear: '#c08f50',
        iris: '#3b2417', ears: 'down', curl: 0},
    brown: {pattern: 'solid', base: '#6d452c', dark: '#54331f', light: '#7d5236', nose: '#4a3026', ear: '#5b3823',
        iris: '#22120c', ears: 'down', curl: 0},
    black: {pattern: 'tan', base: '#2b2829', dark: '#1d1b1c', light: '#b4713a', nose: '#171516', ear: '#3a3334',
        iris: '#3a2214', ears: 'up', curl: 0.02},
    white: {pattern: 'solid', base: '#f0eadf', dark: '#ddd3c3', light: '#f8f4ec', nose: '#262223', ear: '#e6bfb0',
        iris: '#33221a', ears: 'up', curl: 0.2},
    spotted: {pattern: 'patches', base: '#f3eee4', dark: '#3a2c26', light: '#8d5630', nose: '#262122', ear: '#8d5630',
        iris: '#38241a', ears: 'down', curl: 0.02},
});

/** The kinds' tables. eyeheight: how high (m) its eyes are, standing; pivot: how high the body turns when it pitches. */
const SPECS = Object.freeze({
    cat: {size: CAT, stand: CAT_STAND, sit: CAT_SIT, lie: CAT_LIE, groom: CAT_GROOM, sniff: CAT_SNIFF, crouch: CAT_CROUCH,
        launch: CAT_LAUNCH, reach: CAT_REACH, stretch: CAT_STRETCH, gaits: GAITS, speeds: SPEEDS, coats: CAT_COATS,
        eyeheight: 0.28, pivot: 0.15, shadow: [0.1, 0.21], extent: 0.62},
    dog: {size: DOG, stand: DOG_STAND, sit: DOG_SIT, lie: DOG_LIE, groom: DOG_DOZE, sniff: DOG_SNIFF,
        crouch: fromCat(CAT_CROUCH), launch: fromCat(CAT_LAUNCH), reach: fromCat(CAT_REACH),
        stretch: Object.freeze(CAT_STRETCH.map(([t, pose]) => [t, fromCat(pose)])), gaits: DOG_GAITS, speeds: DOG_SPEEDS,
        coats: DOG_COATS_TABLE, eyeheight: 0.49, pivot: 0.24, shadow: [0.16, 0.36], extent: 1.05},
});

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
 * The colour of one point of the coat.
 *
 * @param {Object} coat Colours (THREE.Color each) and pattern, with its random phases.
 * @param {string} region Which part: body, tail, head, cheek, pad, chin, nose, eye, ear, leg, paw.
 * @param {number[]} at Where on the part: body and tail [u along, side (x), up (e)]; a leg or paw
 *     [v down the leg 0..1, side (-1 left, 1 right), front 1 or 0]; the head's parts the point on
 *     the unit sphere (an ear adds its normal's z).
 * @returns {Object} THREE.Color
 */
// eslint-disable-next-line complexity
const coatColour = (coat, region, at) => {
    const c = coat.colours;
    const kind = coat.pattern;
    const ph = coat.phase;
    /**
     * Smooth patches: a sum of waves over two coordinates.
     *
     * @param {number} a First coordinate.
     * @param {number} b Second coordinate.
     * @param {number} k Phase.
     * @returns {number} About -2.7..2.7.
     */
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
            return (at[0] < 0) === coat.flip ? c.light : c.dark;
        }
        return kind === 'stripes' ? c.mid : c.base;
    }
    if (region === 'pad' || region === 'chin') {
        if (kind === 'points') {
            return c.dark;
        }
        if (kind === 'calico') {
            return c.base;
        }
        return kind === 'solid' ? c.base : c.light;
    }
    if (region === 'head' || region === 'cheek') {
        const [x, y, z] = at;
        if (kind === 'points') {
            // The mask: darkest at the front of the face.
            // eslint-disable-next-line no-nested-ternary
            return z < -0.5 ? c.dark : (z < -0.15 ? c.mid : c.base);
        }
        if (kind === 'tuxedo') {
            if (region === 'cheek') {
                return y < 0.1 && z < 0.2 ? c.light : c.base;
            }
            return (z < -0.5 && y < -0.15) || (Math.abs(x) < 0.15 && z < -0.6 && y < 0.3) ? c.light : c.base;
        }
        if (kind === 'calico') {
            if (region === 'cheek' || (z < -0.6 && y < -0.1)) {
                return c.base;
            }
            if ((x < -0.12) === coat.flip && y > -0.4) {
                return c.light;
            }
            return (x > 0.2) === coat.flip ? c.base : c.dark;
        }
        if (kind === 'stripes') {
            if (region === 'cheek') {
                // A dark line back from the eye's corner across the cheek, light below it.
                // eslint-disable-next-line no-nested-ternary
                return y > 0.15 && y < 0.55 && z > -0.2 ? c.dark : (y < -0.1 ? c.light : c.base);
            }
            if (y < -0.5 && z < 0) {
                return c.light;
            }
            // Lines over the crown from the brow back (the "M").
            if (y > 0.3 && Math.sin(x * 14 + 1.57 + z * 2) > 0.35) {
                return c.dark;
            }
        }
        return c.base;
    }
    if (region === 'body') {
        const [u, x, e] = at;
        if (kind === 'tuxedo') {
            return (u > 0.42 && e < -0.25) || e < -0.62 || (u > 0.66 && e < 0.15) ? c.light : c.base;
        }
        if (kind === 'calico') {
            if (e < -0.4 || (u > 0.66 && e < 0.2)) {
                return c.base;
            }
            // Round patches: discs measured in metres over the body's surface (u along about 0.45 m,
            // the angle round about 0.05 m per radian), the first that holds the point wins.
            const a = Math.atan2(e, x);
            const hit = coat.patches.find((p) => {
                let da = a - p.a;
                da = Math.atan2(Math.sin(da), Math.cos(da));
                return Math.hypot((u - p.u) * 0.45, da * 0.05) < p.r;
            });
            return hit ? c[hit.colour] : c.base;
        }
        if (kind === 'points') {
            // eslint-disable-next-line no-nested-ternary
            return u > 0.8 ? c.mid : (e > 0.55 && u < 0.66 ? c.shade : c.base);
        }
        if (kind === 'stripes') {
            if (e < -0.45 || (u > 0.64 && e < 0.05)) {
                return c.light;
            }
            if (e > 0.9 && u < 0.7) {
                return c.dark;
            }
            // Mackerel stripes: rings round the body, curving back as they go down the flanks.
            const band = Math.sin(TAU * (u * 8 - 0.22 * (1 - e) * (1 - e)) + ph[0]);
            return band > 0.38 && e > -0.35 ? c.dark : c.base;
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
            return u > 0.86 || Math.sin(TAU * u * 6.2 + ph[2]) > 0.3 ? c.dark : c.base;
        }
        return c.base;
    }
    if (region === 'leg' || region === 'paw') {
        const [v, side, front] = at;
        if (kind === 'tuxedo') {
            return v > 0.72 || region === 'paw' ? c.light : c.base;
        }
        if (kind === 'calico') {
            return !front && v < 0.35 && (side > 0) === coat.flip ? c.light : c.base;
        }
        if (kind === 'points') {
            // eslint-disable-next-line no-nested-ternary
            return v > 0.4 || region === 'paw' ? c.dark : (v > 0.25 ? c.mid : c.base);
        }
        if (kind === 'stripes') {
            if (region === 'paw' || v > 0.85) {
                return c.base;
            }
            return v > 0.2 && Math.sin(TAU * v * 4.5 + ph[1]) > 0.4 ? c.dark : c.base;
        }
        return c.base;
    }
    return c.base;
};

/** Whether a point of a dog's head has the coat's light (feather: soft) colour, a rule a pattern: (region, x, y, z). */
const HEAD_LIGHT = {
    // A white blaze between two coloured sides.
    patches: (region, x, y, z) => region === 'head' && Math.abs(x) > 0.22 && y > -0.35 && z > -0.95,
    // Two spots over the eyes, and the muzzle's sides.
    tan: (region, x, y, z) => {
        const spot = Math.abs(x) > 0.22 && Math.abs(x) < 0.55 && y > 0.32 && y < 0.62;
        return {head: spot && z < -0.6, chin: true, pad: y < 0.35, cheek: y < -0.1}[region];
    },
    cream: (region, x, y) => ({head: y < -0.35, chin: true, pad: true, cheek: y < 0.45}[region]),
    feather: (region) => region === 'chin' || region === 'pad',
};

/**
 * The colour of one point of a dog's head.
 *
 * @param {Object} coat As coatColour().
 * @param {string} region head, cheek, pad, chin, ear or flap.
 * @param {number[]} at As coatColour().
 * @returns {Object} THREE.Color
 */
const dogHead = (coat, region, at) => {
    const c = coat.colours;
    const kind = coat.pattern;
    if (region === 'ear' && at[3] < -0.35) {
        return c.ear;
    }
    if (region === 'ear' || region === 'flap') {
        return ['patches', 'feather', 'solid'].includes(kind) ? c.earback : c.base;
    }
    if (!HEAD_LIGHT[kind] || !HEAD_LIGHT[kind](region, at[0], at[1], at[2])) {
        return c.base;
    }
    return kind === 'feather' ? c.soft : c.light;
};

/**
 * Whether a point of the body is on the belly or the chest.
 *
 * @param {number} u Along the body, 0..1.
 * @param {number} e Up (1) or down (-1).
 * @returns {boolean}
 */
const isUnder = (u, e) => e < -0.5 || (u > 0.62 && e < -0.05);

/** The colour of one point of a dog's body, a rule a pattern: (coat, u along, x, e up) => THREE.Color. */
const BODY_COLOUR = {
    patches: (coat, u, x, e) => {
        const hit = coat.patches.slice(0, 4).find((p) => {
            const da = Math.atan2(e, x) - p.a;
            return Math.hypot((u - p.u) * 0.8, Math.atan2(Math.sin(da), Math.cos(da)) * 0.09) < p.r * 1.7;
        });
        return hit ? coat.colours[hit.colour] : coat.colours.base;
    },
    tan: (coat, u, x, e) => (u > 0.6 && u < 0.76 && e < -0.35 ? coat.colours.light : coat.colours.base),
    cream: (coat, u, x, e) => (isUnder(u, e) ? coat.colours.light : coat.colours.base),
    feather: (coat, u, x, e) => (isUnder(u, e) ? coat.colours.soft : coat.colours.base),
};

/**
 * The colour of one point of a dog's tail, leg or paw.
 *
 * @param {Object} coat As coatColour().
 * @param {string} region tail, leg or paw.
 * @param {number[]} at As coatColour().
 * @returns {Object} THREE.Color
 */
const dogLimb = (coat, region, at) => {
    const c = coat.colours;
    const kind = coat.pattern;
    if (region === 'tail') {
        // Under a curled tail (turned up over the back) the light side shows.
        return (kind === 'cream' && at[2] > 0.25) || (kind === 'feather' && at[2] < -0.1) ? c.light : c.base;
    }
    const low = region === 'paw' || at[0] > (kind === 'tan' ? 0.55 : 0.7);
    return low && (kind === 'tan' || kind === 'cream') ? c.light : c.base;
};

/**
 * The colour of one point of a dog's coat.
 *
 * @param {Object} coat As coatColour().
 * @param {string} region As coatColour(), and flap (a hanging ear) and tongue.
 * @param {number[]} at As coatColour().
 * @returns {Object} THREE.Color
 */
const dogColour = (coat, region, at) => {
    const c = coat.colours;
    if (region === 'nose' || region === 'tongue') {
        return c[region];
    }
    if (region === 'eye') {
        return at[2] < 0.05 ? c.iris : c.lid;
    }
    if (region === 'body') {
        const paint = BODY_COLOUR[coat.pattern];
        return paint ? paint(coat, at[0], at[1], at[2]) : c.base;
    }
    return ['tail', 'leg', 'paw'].includes(region) ? dogLimb(coat, region, at) : dogHead(coat, region, at);
};

/**
 * Create one creature.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options {kind (one of KINDS), coat (one of the kind's; default from the seed), seed (text: the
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
     * @param {Function} where (unit point, unit normal) => coat coordinates.
     * @param {boolean} soft Colour each corner (soft markings) rather than each face (crisp).
     * @returns {Object} The part ({matrix} to set each frame).
     */
    const rigid = (geometry, region, where, soft) => {
        const flat = geometry.index ? geometry.toNonIndexed() : geometry;
        const pos = Float32Array.from(flat.attributes.position.array);
        const nrm = Float32Array.from(flat.attributes.normal.array);
        if (flat !== geometry) {
            flat.dispose();
        }
        geometry.dispose();
        const part = {kind: 'rigid', start: vertexcount, count: pos.length / 3, pos: pos, nrm: nrm, region: region,
            where: where, soft: soft, matrix: new THREE.Matrix4(), normal: new THREE.Matrix3()};
        vertexcount += part.count;
        parts.push(part);
        return part;
    };

    /**
     * Add a swept tube: rings placed each frame, closed at both ends, coloured at each corner.
     *
     * @param {number} rings How many rings.
     * @param {number} around Faces round each ring.
     * @param {string} region For the coat ('body', 'tail' or 'leg').
     * @param {Function} where (u along 0..1, cos, sin of the angle round) => coat coordinates.
     * @returns {Object} The part ({rings: [{c, x, y, rx, ry}], caps: [{p, n}, {p, n}]} to set each frame).
     */
    const sweep = (rings, around, region, where) => {
        const ring = [];
        const ang = [];
        /**
         * Add one corner.
         *
         * @param {number} r Ring (-1 the start pole, -2 the end pole).
         * @param {number} k Corner round the ring.
         */
        const vertex = (r, k) => {
            ring.push(r);
            ang.push(k);
        };
        for (let r = 0; r < rings - 1; r++) {
            for (let k = 0; k < around; k++) {
                vertex(r, k);
                vertex(r + 1, k + 1);
                vertex(r, k + 1);
                vertex(r, k);
                vertex(r + 1, k);
                vertex(r + 1, k + 1);
            }
        }
        for (let k = 0; k < around; k++) {
            vertex(0, k);
            vertex(0, k + 1);
            vertex(-1, 0);
            vertex(rings - 1, k);
            vertex(-2, 0);
            vertex(rings - 1, k + 1);
        }
        /**
         * The angle of a corner round the ring.
         *
         * @param {number} k Corner.
         * @returns {number} Radians.
         */
        const angle = (k) => (k / around) * TAU;
        const part = {kind: 'sweep', start: vertexcount, count: ring.length, ring: Int16Array.from(ring),
            cos: Float32Array.from(ang.map((k) => Math.cos(angle(k)))),
            sin: Float32Array.from(ang.map((k) => Math.sin(angle(k)))),
            region: region, where: where, total: rings,
            rings: Array.from({length: rings}, () => ({c: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], rx: 0.01, ry: 0.01})),
            caps: [{p: [0, 0, 0], n: [0, 0, 1]}, {p: [0, 0, 0], n: [0, 0, -1]}]};
        vertexcount += part.count;
        parts.push(part);
        return part;
    };

    /**
     * A unit sphere geometry.
     *
     * @param {number} w Segments round.
     * @param {number} h Segments up.
     * @param {number} phistart Where the first segment starts (radians).
     * @returns {Object} THREE.SphereGeometry
     */
    const sphere = (w, h, phistart = 0) => new THREE.SphereGeometry(1, w, h, phistart);

    /**
     * Coat coordinates of a point of a head part: the point itself.
     *
     * @param {number[]} p Point on the unit shape.
     * @returns {number[]}
     */
    const onSphere = (p) => [p[0], p[1], p[2]];

    const body = sweep(S.body.rings, S.body.around, 'body', (u, c, s) => [u, c, s]);
    const tail = sweep(S.tail.joints + 1, S.tail.around, 'tail', (u, c, s) => [u, c, s]);
    const cranium = rigid(sphere(14, 10), 'head', onSphere, true);
    const cheeks = [-1, 1].map((side) => rigid(sphere(6, 5), 'cheek', (p) => [p[0] * side, p[1], p[2]], true));
    const pads = [-1, 1].map(() => rigid(sphere(8, 5), 'pad', onSphere, true));
    const chin = rigid(sphere(8, 5), 'chin', onSphere, true);
    const nose = rigid(sphere(6, 4), 'nose', onSphere, false);
    // The eye's front column is centred on -Z, so the pupil is one column of faces.
    const eyes = [-1, 1].map(() => rigid(sphere(10, 6, Math.PI * 1.4), 'eye', onSphere, false));
    const ears = [-1, 1].map((side) => rigid(new THREE.ConeGeometry(1, 1, 6, 1, false), 'ear',
        (p, n) => [p[0] * side, p[1], p[2], n[2]], false));
    // A dog's hanging ears (a coat's ears: 'down') and its tongue.
    const flaps = S.head.flap ? [-1, 1].map(() => rigid(sphere(8, 6), 'flap', onSphere, false)) : [];
    const tongue = S.head.tongue ? rigid(sphere(8, 4), 'tongue', onSphere, false) : null;
    const colourOf = kindname === 'dog' ? dogColour : coatColour;
    const legs = LEGS.map((leg) => {
        const L = leg.front ? S.front : S.hind;
        const f = leg.front ? 1 : 0;
        return {
            leg: leg,
            sizes: L,
            tube: sweep(L.rings, L.around, 'leg', (u) => [u, leg.side, f]),
            paw: rigid(sphere(8, 4), 'paw', () => [1, leg.side, f], false),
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
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.2, 0), spec.extent);
    geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-spec.extent, 0.2 - spec.extent, -spec.extent),
        new THREE.Vector3(spec.extent, 0.2 + spec.extent, spec.extent));
    const material = new THREE.MeshStandardMaterial({vertexColors: true, roughness: 0.9, metalness: 0});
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
     * Colour every corner for a coat.
     *
     * @param {string} name One of COATS.
     */
    const paint = (name) => {
        const def = spec.coats[name];
        /**
         * A colour from its hex.
         *
         * @param {string} hex '#rrggbb'.
         * @returns {Object} THREE.Color
         */
        const col = (hex) => new THREE.Color(hex);
        const colours0 = {base: col(def.base), dark: col(def.dark), light: col(def.light), nose: col(def.nose),
            ear: col(def.ear), iris: col(def.iris), pupil: col('#141214'), lid: col(def.dark), tongue: col('#d9828a'),
            earback: col(def.pattern === 'patches' ? def.light : def.dark)};
        colours0.soft = colours0.base.clone().lerp(colours0.light, 0.6);
        colours0.mid = colours0.base.clone().lerp(colours0.dark, 0.5);
        colours0.shade = colours0.base.clone().lerp(colours0.dark, 0.18);
        // The calico's patches on the back and flanks, from the seed.
        const prnd = random(seed + ':patches');
        const patches = [0, 1, 2, 3, 4, 5].map((i) => ({u: 0.08 + prnd() * 0.56, a: 0.2 + prnd() * 2.75,
            r: 0.036 + prnd() * 0.03, colour: i % 2 ? 'dark' : 'light'}));
        const coat = {pattern: def.pattern, colours: colours0, phase: phases, flip: flip, patches: patches};
        /**
         * Write one corner's colour.
         *
         * @param {number} index Corner.
         * @param {Object} c THREE.Color
         */
        const write = (index, c) => {
            colours[index * 3] = c.r;
            colours[index * 3 + 1] = c.g;
            colours[index * 3 + 2] = c.b;
        };
        parts.forEach((part) => {
            if (part.kind === 'sweep') {
                for (let v = 0; v < part.count; v++) {
                    const r = part.ring[v];
                    const pole = r < 0;
                    // eslint-disable-next-line no-nested-ternary
                    const u = pole ? (r === -1 ? 0 : 1) : r / (part.total - 1);
                    const at = part.where(u, pole ? 0 : part.cos[v], pole ? 0 : part.sin[v]);
                    write(part.start + v, colourOf(coat, part.region, at));
                }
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
                const face = colourOf(coat, part.region, part.where(p, n));
                for (let v = 0; v < 3; v++) {
                    const i = (f * 3 + v) * 3;
                    const corner = part.soft ? colourOf(coat, part.region,
                        part.where([part.pos[i], part.pos[i + 1], part.pos[i + 2]], n)) : face;
                    write(part.start + f * 3 + v, corner);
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

    /**
     * Lay a swept part's rings along a spline through points, with radii from a table.
     *
     * @param {Object} part Sweep part.
     * @param {number[][]} pts Points the tube passes through.
     * @param {Function} size (u) => [half width (side), half height, drop below the line].
     */
    const laySweep = (part, pts, size) => {
        const n = part.total;
        const X = [1, 0, 0];
        for (let i = 0; i < n; i++) {
            const u = i / (n - 1);
            const at = spline(pts, u);
            let x = sub(X, scale(at.t, at.t[0]));
            x = length(x) < 1e-3 ? [0, 0, 1] : unit(x);
            const y = cross(x, at.t);
            const [w, h, drop] = size(u);
            const ring = part.rings[i];
            ring.c = sub(at.p, scale(y, drop));
            ring.x = x;
            ring.y = y;
            ring.rx = w;
            ring.ry = h;
        }
        const t0 = spline(pts, 0).t;
        const t1 = spline(pts, 1).t;
        const first = part.rings[0];
        const last = part.rings[n - 1];
        part.caps[0] = {p: sub(first.c, scale(t0, Math.min(first.rx, first.ry) * 0.9)), n: scale(t0, -1)};
        part.caps[1] = {p: add(last.c, scale(t1, Math.min(last.rx, last.ry) * 0.9)), n: t1};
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
                    const ax = n[0] * nx + n[3] * ny + n[6] * nz;
                    const ay = n[1] * nx + n[4] * ny + n[7] * nz;
                    const az = n[2] * nx + n[5] * ny + n[8] * nz;
                    const l = Math.sqrt(ax * ax + ay * ay + az * az) || 1;
                    normals[o] = ax / l;
                    normals[o + 1] = ay / l;
                    normals[o + 2] = az / l;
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
                const nx = R.x[0] * c * R.ry + R.y[0] * s * R.rx;
                const ny = R.x[1] * c * R.ry + R.y[1] * s * R.rx;
                const nz = R.x[2] * c * R.ry + R.y[2] * s * R.rx;
                const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
                normals[o] = nx / l;
                normals[o + 1] = ny / l;
                normals[o + 2] = nz / l;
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
        // The body's frame: its own pitch about PIVOT, then the floor's slope about the origin.
        const own = tilt - slope;
        /**
         * A point of the group's frame in the body's frame.
         *
         * @param {number[]} p [x, y, z].
         * @returns {number[]}
         */
        const toBody = (p) => add(rotX(sub(rotX(p, -slope), PIVOT), -own), PIVOT);
        /**
         * A point of the body's frame in the group's frame.
         *
         * @param {number[]} p [x, y, z].
         * @returns {number[]}
         */
        const toRoot = (p) => rotX(add(rotX(sub(p, PIVOT), own), PIVOT), slope);

        // The back's line over the hips (R) and the shoulders (F), bulging by arch.
        const R = [0, pose.rearh, pose.rearz];
        const F = [0, pose.fronth, pose.frontz];
        const dir = unit(sub(F, R));
        const U = cross(X, dir);
        const middle = add(scale(add(R, F), 0.5), scale(U, pose.arch));
        const rump = add(sub(R, scale(dir, S.body.rumpout)), scale(U, -0.012));

        // The neck and the head.
        const H = S.head;
        const yaw = pose.headyaw;
        // The neck keeps most of its angle to the room when the body pitches (stairs, a leap).
        const neckangle = pose.neck - tilt * 0.75;
        const nd = [-Math.sin(yaw * 0.5) * Math.cos(neckangle), Math.sin(neckangle),
            -Math.cos(yaw * 0.5) * Math.cos(neckangle)];
        const base = add(F, scale(dir, 0.03));
        const necklength = S.neck.length + pose.reach * (S.neck.reach || 0);
        const head = add(base, scale(nd, necklength));
        euler.set(pose.headpitch - tilt * 0.6, yaw, pose.headroll, 'YXZ');
        quat.setFromEuler(euler);
        headmatrix.compose(pvec.set(head[0], head[1], head[2]), quat, scl.setScalar(H.scale));
        const hm = headmatrix.elements;
        /**
         * A point of the head's frame in the body's frame.
         *
         * @param {number[]} p [x, y, z].
         * @returns {number[]}
         */
        const inHead = (p) => [hm[0] * p[0] + hm[4] * p[1] + hm[8] * p[2] + hm[12],
            hm[1] * p[0] + hm[5] * p[1] + hm[9] * p[2] + hm[13], hm[2] * p[0] + hm[6] * p[1] + hm[10] * p[2] + hm[14]];

        // One body: rump, hips, middle, shoulders, neck, the back of the skull.
        const neckmid = add(add(base, scale(nd, necklength * 0.45)), scale(dir, -0.004));
        const skull = inHead([0, -0.012, 0.012]);
        const sq = pose.squash;
        const breath = still ? 1 : 1 + 0.018 * Math.sin(T * TAU * 0.45);
        laySweep(body, [rump, R, middle, F, neckmid, skull], (u) => {
            const [w, h, drop] = tableAt(S.body.profile, u);
            const chest = u > 0.45 && u < 0.66 ? breath : 1;
            return [w * (1 + 0.16 * sq) * chest, h * (1 - 0.16 * sq) * chest, drop * (1 - 0.1 * sq)];
        });

        legs.forEach((L) => {
            const leg = L.leg;
            const k = leg.id;
            const sz = L.sizes;
            const top = leg.front ?
                add(add(F, scale(U, -S.shoulder.down)),
                    add([leg.side * S.shoulder.out, 0, 0], scale(dir, S.shoulder.fwd))) :
                add(add(R, scale(U, -S.hip.down)), [leg.side * S.hip.out, 0, 0]);
            const g = clamp(pose.ground, 0, 1);
            // The paw's floor point: on the floor (in the root frame) or carried by the body.
            const bodypaw = [pose[k + 'x'], pose[k + 'y'], pose[k + 'z']];
            const rootz = toRoot([bodypaw[0], 0, bodypaw[2]])[2];
            const floorpaw = toBody([bodypaw[0], -rootz * Math.tan(slope) + pose[k + 'y'], rootz]);
            const contact = [lerp(bodypaw[0], floorpaw[0], g), lerp(bodypaw[1], floorpaw[1], g),
                lerp(bodypaw[2], floorpaw[2], g)];
            const level = -own * g;
            const pawc = add(contact, rotX([0, sz.paw[1], -0.004], level));
            const footdir = rotX([0, Math.cos(pose[k + 'a']), Math.sin(pose[k + 'a'])], level);
            const ankle = add(pawc, scale(footdir, sz.foot));
            const solved = solveLimb(top, ankle, sz.upper, sz.lower, sz.pole);
            let mid = solved.mid;
            // Keep the elbow or knee above the floor.
            const rootmid = toRoot(mid);
            const floor = -rootmid[2] * Math.tan(slope) + sz.radii[2][0];
            if (g > 0.5 && rootmid[1] < floor) {
                mid = toBody([rootmid[0], floor, rootmid[2]]);
            }
            const inside = add(top, scale(U, 0.04));
            const radii = sz.radii;
            laySweep(L.tube, [inside, top, mid, solved.end, pawc], (u) => {
                const x = u * (radii.length - 1);
                const i = Math.min(radii.length - 2, Math.floor(x));
                const f = tongue ? smooth(x - i) : x - i;
                return [lerp(radii[i][0], radii[i + 1][0], f), lerp(radii[i][1], radii[i + 1][1], f), 0];
            });
            const curl = level - pose[k + 'c'];
            basis(L.paw, pawc, X, rotX([0, 1, 0], curl), rotX([0, 0, 1], curl), sz.paw);
        });

        cranium.matrix.multiplyMatrices(headmatrix,
            local.makeScale(H.radius * H.shape[0], H.radius * H.shape[1], H.radius * H.shape[2]));
        [-1, 1].forEach((side, i) => {
            const ck = H.cheek;
            headPart(cheeks[i], [side * ck[0], ck[1], ck[2]], [0, side * 0.3, 0], [ck[3], ck[3] * 0.8, ck[3] * 0.95]);
            const pad = H.pad;
            headPart(pads[i], [side * pad[0], pad[1], pad[2]], [0, 0, 0], H.padsize || [pad[3], pad[3] * 0.85, pad[3]]);
            const e = H.eye;
            const shut = clamp(pose.blink, 0, 1);
            headPart(eyes[i], [side * e[0], e[1], e[2] + 0.006 * shut], [0, -side * 0.32, side * 0.2],
                [e[3], e[3] * 0.8 * (1 - 0.88 * shut), e[3] * 0.55]);
            // Ears: up and a little out; back and flat with pose.ears; now and then one twitches.
            const beat = (T + phases[i]) % (i ? 7.3 : 6.1);
            const twitch = beat < 0.25 && !still ? Math.sin((beat / 0.25) * Math.PI) : 0;
            const back = pose.ears;
            const er = H.ear;
            const es = H.earsize;
            const down = flaps.length > 0 && spec.coats[coatname].ears === 'down';
            if (flaps.length) {
                const fl = H.flap;
                const swing = side * (0.2 + twitch * 0.3 + back * 0.25);
                headPart(flaps[i], [side * (fl[0] + 0.006), fl[1] - H.flapsize[1] * 0.75, fl[2] + back * 0.02],
                    [back * 0.5, 0, swing],
                    down ? H.flapsize : [1e-5, 1e-5, 1e-5]);
            }
            const rot = [-0.1 - back * 0.9, -side * (0.3 + back * 0.7 + twitch * 0.5), -side * (0.22 + back * 0.4)];
            euler.set(rot[0], rot[1], rot[2], 'XYZ');
            const lift = new THREE.Vector3(0, es[1] * 0.42, 0).applyEuler(euler);
            headPart(ears[i], [side * er[0] + lift.x, er[1] + lift.y, er[2] + lift.z], rot, down ? [1e-5, 1e-5, 1e-5] : es);
        });
        // The jaw drops when the mouth opens, and a dog's tongue shows over it.
        const open = clamp(pose.mouth, 0, 1);
        headPart(chin, [H.chin[0], H.chin[1] - 0.012 * open, H.chin[2]], [-0.28 * open, 0, 0],
            H.chinsize || [H.chin[3] * 1.1, H.chin[3] * 0.8, H.chin[3]]);
        if (tongue) {
            const out = smooth((open - 0.15) / 0.5);
            headPart(tongue, [0, H.chin[1] + 0.004 - 0.014 * open, H.chin[2] - 0.006 - 0.024 * out], [-0.4 * open, 0, 0],
                H.tongue.map((v) => Math.max(1e-5, v * out)));
        }
        headPart(nose, [H.nose[0], H.nose[1], H.nose[2]], [0, 0, 0], [H.nose[3] * 1.3, H.nose[3] * 0.8, H.nose[3] * 0.9]);

        // The tail: a chain from the top of the rump, swept as a tube, kept above the floor.
        const TL = S.tail;
        const seg = TL.length / TL.joints;
        let joint = add(add(R, scale(dir, -0.035)), scale(U, -0.012));
        const points = [joint];
        // Some dogs carry the tail curled over the back.
        const curl = spec.coats[coatname].curl || 0;
        const tailbase = curl >= CURLED ? Math.max(pose.tailbase, 0.5) : pose.tailbase;
        for (let i = 0; i < TL.joints; i++) {
            const f = i / TL.joints;
            const sway = still ? 0 : pose.tailwave * Math.sin(TAU * pose.tailrate * T - 0.5 * i) * (0.35 + f);
            const flick = still ? 0 : 0.5 * Math.max(0, Math.sin(TAU * (T * 0.21 + phases[2]))) ** 12 * f * f;
            // A tail flick (move 'tailflick'): three quick lashes from side to side, the tip most.
            const lash = T - flickat < 1.4 ? 0.55 * Math.sin(TAU * (T - flickat) / 0.45) * Math.sin(Math.PI * (T - flickat) / 1.4) *
                (0.2 + f) : 0;
            const pitch = tailbase + (pose.tailcurl + curl) * i + flick + Math.abs(lash) * 0.4;
            const side = pose.tailside * i * wrap + sway + lash;
            const d = [Math.sin(side) * Math.cos(pitch), Math.sin(pitch), Math.cos(side) * Math.cos(pitch)];
            let next = add(joint, scale(d, i === 0 ? seg * 1.4 : seg));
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
                next = toBody([rootjoint[0] + flat[0] / hl * across, rootjoint[1] + rise,
                    rootjoint[2] + flat[2] / hl * across]);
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
            // Past the vertical (a tail curled over the back) the same side goes on, or the tube would pinch there.
            side = dot(side, prevside) < 0 ? scale(side, -1) : side;
            prevside = side;
            const f = i / TL.joints;
            const r = lerp(TL.radius[0], TL.radius[1], Math.sqrt(f)) * (1 + pose.tailpuff * (0.6 + 0.6 * f)) *
                (i === TL.joints ? 0.85 : 1);
            const ring = tail.rings[i];
            ring.c = p;
            ring.x = side;
            ring.y = cross(side, t);
            ring.rx = r;
            ring.ry = r;
        });
        const tfirst = unit(sub(points[1], points[0]));
        const tlast = unit(sub(points[TL.joints], points[TL.joints - 1]));
        tail.caps[0] = {p: sub(points[0], scale(tfirst, 0.01)), n: scale(tfirst, -1)};
        tail.caps[1] = {p: add(points[TL.joints], scale(tlast, tail.rings[TL.joints].rx * 1.1)), n: tlast};

        writeParts();
        // The shadow under the middle of the body, on the floor.
        if (shadow) {
            const mid = toRoot(scale(add(R, F), 0.5));
            shadow.position.set(mid[0], -mid[2] * Math.tan(slope) + 0.003 - air.height / sizefactor, mid[2]);
            shadow.rotation.x = slope;
            const fade = clamp(1 - air.height * 2, 0.15, 1);
            shadow.scale.set(spec.shadow[0] * (1 + 0.3 * sq) * fade + 0.02, 1, spec.shadow[1] * fade + 0.02);
        }
    };

    /** The point the body's own pitch turns about (m, body frame). */
    const PIVOT = [0, spec.pivot, 0];

    /** How high the creature is above the floor under it (m): in the air during a jump. */
    const air = {height: 0};

    // ---- State and motion. ----
    // Whether less motion is wanted (setStill()).
    let still = false;
    let clock = null;
    let T = 0;
    // When the last tail flick started (s, the creature's clock).
    let flickat = -Infinity;
    // When the last chase after its own tail started (s).
    let chaseat = -Infinity;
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
        pose.headpitch = clamp(Math.atan2(d[1] - spec.eyeheight, Math.hypot(lx, lz)), -0.8, 0.9);
        pose.ears = Math.min(pose.ears, 0);
    };

    /**
     * A panting mouth.
     *
     * @param {number} much 0 shut to 1.
     * @returns {number} How far it is open now.
     */
    const pant = (much) => much * (still ? 0.6 : 0.65 + 0.2 * Math.sin(T * TAU * 2.6));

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
        if (tongue && posture !== 'stand') {
            // A dog pants now and then.
            pose.mouth = pant(smooth(Math.sin(T * 0.17 + phases[1]) * 2 - 0.4));
        }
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
        const G = spec.gaits[name];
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
            case 'sniff':
                // Along the floor, a little from side to side, with quick breaths.
                pose = Object.assign({}, spec.sniff);
                pose.headyaw = 0.35 * Math.sin(t * 1.5 + phases[0]) + 0.1 * Math.sin(t * 3.7);
                pose.headpitch += 0.03 * Math.sin(TAU * 4 * t) * (Math.sin(t * 1.9) > 0 ? 1 : 0);
                break;
            case 'wag':
                pose = Object.assign({}, opts.posture === 'sit' ? spec.sit : spec.stand);
                Object.assign(pose, {ears: 0.2, mouth: tongue ? pant(1) : 0, tailwave: tongue ? 0.75 : 0.2,
                    tailrate: tongue ? 2.6 : 0.8, tailbase: opts.posture === 'sit' ? pose.tailbase : 0.8});
                break;
            case 'groom': {
                pose = Object.assign({}, spec.groom);
                if (tongue) {
                    // A dog dozes instead: slow breaths.
                    pose.fronth += 0.003 * Math.sin(t * 1.6);
                    break;
                }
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
                pose = keyframes(t, spec.stretch);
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
        if (opts.target && ['stand', 'sit', 'lie', 'look', 'wag'].includes(st.name)) {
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
            const pose = mixPose(spec.stand, spec.crouch, smooth(t / 0.25));
            pose.headpitch = clamp(Math.atan2(j.rise, Math.max(j.reach, 0.2)) * 0.8, -0.6, 0.8);
            return pose;
        }
        if (t < j.crouch + j.air) {
            const tau = (t - j.crouch) / j.air;
            const pose = mixPose(spec.launch, spec.reach, smooth((tau - 0.3) / 0.45));
            const dy = j.rise + j.bump * 4 * (1 - 2 * tau);
            pose.pitch = clamp(Math.atan2(dy, Math.max(j.reach, 0.3)) * 0.55, -0.6, 0.6);
            pose.ground = smooth((tau - 0.85) / 0.15);
            pose.headpitch = -pose.pitch * 0.5;
            return pose;
        }
        const x = (t - j.crouch - j.air) / j.land;
        const pose = mixPose(spec.crouch, spec.stand, smooth(x));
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
            current.length = spec.stretch[spec.stretch.length - 1][0];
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
        const chase = !still && T - chaseat < CHASE.length && current.name !== 'jump' ? T - chaseat : -1;
        let speed = where.speed;
        if (chase >= 0) {
            // Chasing its tail: the legs step as if walking quickly round.
            speed = Math.max(speed, CHASE.speed);
        }
        if (forced && speed < 0.05) {
            speed = Number(current.opts.speed) > 0 ? Number(current.opts.speed) : spec.gaits[name].speed;
        }
        if (name === 'move') {
            const v = where.speed;
            const h = spec.speeds.hysteresis;
            gait.active = v > (gait.active ? spec.speeds.stop : spec.speeds.start);
            if (gait.choice === 'walk' && v > spec.speeds.trot + h) {
                gait.choice = 'trot';
            } else if (gait.choice === 'trot' && v > spec.speeds.run + h) {
                gait.choice = 'run';
            } else if (gait.choice === 'run' && v < spec.speeds.run - h) {
                gait.choice = 'trot';
            } else if (gait.choice === 'trot' && v < spec.speeds.trot - h) {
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
            // At the target it stays there (not a step back down and up again every other frame).
            gait.weights[g] = target >= w ? Math.min(target, w + rate) : Math.max(target, w - rate);
            const G = spec.gaits[g];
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
        // Where it is.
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
        if (chase >= 0) {
            // Round twice to its right, after the tail, ending where it faced.
            yaw -= CHASE.turns * TAU * smooth(chase / CHASE.length);
        }
        if (still && written && (MOVING.includes(current.name) || where.speed > RESTING)) {
            // On its way, and less motion is wanted: it stays shown where it rested last.
            return;
        }
        group.position.set(where.shown[0], where.shown[1], where.shown[2]);
        group.rotation.set(0, yaw, 0);

        // The pose: the state's, blended in from the one it had (at once when less motion is wanted).
        let pose = statePose(still && CALM[current.name] ? Object.assign({}, current, {name: CALM[current.name]}) : current);
        const w = still ? 1 : smooth((T - blendstart) / blendtime);
        if (from && w < 1) {
            pose = mixPose(from, pose, w);
        } else {
            from = null;
        }
        if (chase >= 0) {
            // The chase: walking round, the head turned back after the tail, the tail curled towards it.
            const k = smooth(chase / 0.3) * smooth((CHASE.length - chase) / 0.3);
            const round = Object.assign(gaitPose('walk', CHASE.speed, {}), {headyaw: CHASE.head, headroll: 0.2,
                tailside: CHASE.tail, tailbase: -0.2, tailcurl: 0.05, tailwave: 0.1, ears: -0.2});
            pose = mixPose(pose, round, k);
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

        /**
         * Show it only where it rests, turning its head at most (for a visitor who wants less motion), or as it is.
         *
         * @param {boolean} on Whether less motion is wanted.
         */
        setStill(on) {
            still = !!on;
        },

        /**
         * Play one of the cat's moves (avatarmotion CAT_MOVES): 'stretch' (the stretch, then stand),
         * 'tailflick' (lashes the tail, whatever it is doing), 'pounce' (a short leap forwards that
         * lands sitting) or 'chase' (round twice after its own tail, on the spot).
         *
         * @param {string} name Move name.
         * @returns {boolean} False for an unknown move.
         */
        move(name) {
            if (name === 'stretch') {
                return setState('stretch', {});
            }
            if (name === 'tailflick') {
                flickat = T;
                return true;
            }
            if (name === 'chase') {
                chaseat = T;
                return true;
            }
            if (name === 'pounce') {
                const p = where.shown;
                return setState('jump', {target: [p[0] - Math.sin(where.yaw) * 0.55, p[1], p[2] - Math.cos(where.yaw) * 0.55],
                    then: 'sit'});
            }
            return false;
        },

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
