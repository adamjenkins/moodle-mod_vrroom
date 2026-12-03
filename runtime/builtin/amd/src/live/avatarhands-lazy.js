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
 * The hands of an avatar: the hand styles of the appearance ("hands") and their low-poly meshes.
 *
 * Every hand is a procedural mesh in the grip frame of the pose contract (live/codec.js: -Z along
 * the index finger, +Y out of the back of the hand, the origin in the middle of a closed fist; the
 * wrist is at +Z 0.06, where the arm meets it). One geometry per style and side is shared by every
 * avatar; its base shape is the relaxed hand (every finger a little curled, more towards the little
 * finger, the thumb lying along the index) and its four morph targets (HAND_SHAPES) are the point
 * (the index straight, the others in a fist, the thumb over them), the grip (a fist), the pinch
 * (index and thumb tips together) and the spread (the fingers straight and fanned, the thumb out: a
 * wave). So a hand is one draw call (two with parts in the accent colour) and a gesture only sets
 * weights. The left hand is the right one mirrored. Far from the camera (HAND_LOD) a smooth style
 * changes to a plainer mesh with the same shapes (handGeometry() far).
 *
 * Styles:
 * - natural: a palm wider than the wrist, a heel of the hand, its back arched and its palm side
 *   flatter (a superellipse), a ridge of knuckles the back runs on into; four tapering fingers, the
 *   middle longest, the ring and index alike, the little shortest, each with two joints and each bone
 *   a little narrower between its knuckles, webbed where they leave the palm; a thumb about as long as
 *   the palm is wide, rising from a full ball of the thumb merged into the palm. At rest every finger
 *   curls a little, more from the index to the little finger, and the thumb lies along the index.
 *   Stylised to match the avatar, not anatomical. The default.
 * - cartoon: three fingers and a thumb, a little oversized, round tips and clear gaps between them.
 * - glove: the natural hand, a little fuller, with a neat cuff in the accent colour over the wrist.
 * - robot: a square palm, three square segmented fingers and a wrist joint in the accent colour.
 * - paw: a round pad with four toe beans and a pad in the accent colour, no thumb.
 * Retired (2026-11-28): "sphere" (the balls of the first version) and "mitten" (HAND_FALLBACK).
 *
 * @module     vrroomruntime_builtin/live/avatarhands-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Hand styles of the appearance ("hands"), in the order the designer offers them. */
export const HAND_STYLES = Object.freeze(['natural', 'cartoon', 'glove', 'robot', 'paw']);

/** The hand style of a new design and of a design with no (or an unknown) style. */
export const HAND_DEFAULT = 'natural';

/** Retired hand styles → the style a saved design that chose one now wears. */
export const HAND_FALLBACK = Object.freeze({sphere: 'natural', mitten: 'natural'});

/** Most triangles of one hand of any style (near the camera; HAND_LOD). */
export const HAND_TRIANGLES_MAX = 1400;

/** Distances (m) from the camera where a hand changes to its plainer mesh (handGeometry() far), and back. */
export const HAND_LOD = Object.freeze({far: 5, near: 4.2});

/** Morph target index of each shape of a hand mesh (the base shape is the relaxed open hand). */
export const HAND_SHAPES = Object.freeze({point: 0, grip: 1, pinch: 2, spread: 3});

/** The wrist in the grip frame (m): where the arm meets the hand, and where a bracelet sits. */
const WRIST = Object.freeze([0, 0.016, 0.06]);

/** How far above the palm's middle the fingers leave it (m), so the back of the hand runs on into them. */
const KNUCKLE_RISE = 0.004;

/** How far into the palm the arm's wrist goes on (grip frame z, m; handWristEnd()). */
const WRIST_END = 0.032;

/**
 * Vector helpers on [x, y, z] arrays.
 */
const v3 = Object.freeze({
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: (a) => {
        const l = Math.hypot(a[0], a[1], a[2]) || 1;
        return [a[0] / l, a[1] / l, a[2] / l];
    },
    // Rotate v about the unit axis k by angle (Rodrigues).
    rotate: (v, k, angle) => {
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const kv = v3.cross(k, v);
        const d = v3.dot(k, v) * (1 - c);
        return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
    },
});

// Smooth styles (natural, cartoon, glove): tubes through rings.

/**
 * Add a tube through rings to a mesh under construction: smooth sides, and at the ends nothing, a
 * flat cap or a round dome.
 *
 * @param {Object} out {positions: number[], normals: number[], indices: number[][] (per group)}
 * @param {number} group Index list (0 the hand, 1 the accent colour).
 * @param {Object[]} rings [{c: centre, d: direction along the tube, u: across (rx), rx, ry}]
 * @param {number} sides Vertices of a ring.
 * @param {Object} ends {cap: a flat cap at the first ring, endcap: a flat cap at the last, dome:
 *     length of a round dome after the last ring (m), simple: the dome only its apex (far meshes)}
 */
const addTube = (out, group, rings, sides, ends = {}) => {
    const list = out.indices[group];
    const frames = rings.map((r) => {
        const d = v3.norm(r.d);
        const u = v3.norm(v3.sub(r.u, v3.scale(d, v3.dot(r.u, d))));
        return {c: r.c, d: d, u: u, v: v3.cross(d, u), rx: r.rx, ry: r.ry, sq: r.sq || 2, arch: r.arch || r.sq || 2};
    });
    // A ring is an ellipse, or squarer with sq over 2 (a superellipse: |x / rx|^sq + |y / ry|^sq = 1), as a palm is; its
    // +v half (the back of a hand) may be rounder (arch).
    const ring = (f, rx, ry, centre, normal) => {
        const first = out.positions.length / 3;
        for (let k = 0; k < sides; k++) {
            const a = (Math.PI * 2 * k) / sides;
            const ca = Math.cos(a);
            const sa = Math.sin(a);
            const e = 2 / (sa > 0 ? f.arch : f.sq);
            const c = Math.sign(ca) * Math.pow(Math.abs(ca), e);
            const s = Math.sign(sa) * Math.pow(Math.abs(sa), e);
            const p = v3.add(centre, v3.add(v3.scale(f.u, c * rx), v3.scale(f.v, s * ry)));
            const m = normal || v3.norm(v3.add(v3.scale(f.u, Math.sign(ca) * Math.pow(Math.abs(ca), 2 - e) / rx),
                v3.scale(f.v, Math.sign(sa) * Math.pow(Math.abs(sa), 2 - e) / ry)));
            out.positions.push(p[0], p[1], p[2]);
            out.normals.push(m[0], m[1], m[2]);
        }
        return first;
    };
    const join = (a, b) => {
        for (let k = 0; k < sides; k++) {
            const k1 = (k + 1) % sides;
            list.push(a + k, a + k1, b + k1, a + k, b + k1, b + k);
        }
    };
    const point = (p, m) => {
        out.positions.push(p[0], p[1], p[2]);
        out.normals.push(m[0], m[1], m[2]);
        return out.positions.length / 3 - 1;
    };
    const starts = frames.map((f) => ring(f, f.rx, f.ry, f.c, null));
    // Where the tube widens or narrows along its length (the ball of the thumb, a tapering finger), its normals lean back
    // along it, as on a cone, so the taper is shaded round instead of in facets.
    frames.forEach((f, i) => {
        const a = frames[Math.max(0, i - 1)];
        const b = frames[Math.min(frames.length - 1, i + 1)];
        const ds = Math.hypot(b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]);
        const slope = ds > 1e-6 ? Math.max(-3, Math.min(3, (b.rx + b.ry - a.rx - a.ry) / 2 / ds)) : 0;
        if (!slope) {
            return;
        }
        for (let k = 0; k < sides; k++) {
            const j = (starts[i] + k) * 3;
            const m = v3.norm([out.normals[j] - f.d[0] * slope, out.normals[j + 1] - f.d[1] * slope,
                out.normals[j + 2] - f.d[2] * slope]);
            out.normals[j] = m[0];
            out.normals[j + 1] = m[1];
            out.normals[j + 2] = m[2];
        }
    });
    for (let i = 1; i < starts.length; i++) {
        join(starts[i - 1], starts[i]);
    }
    if (ends.cap) {
        const f = frames[0];
        const rim = ring(f, f.rx, f.ry, f.c, v3.scale(f.d, -1));
        const centre = point(f.c, v3.scale(f.d, -1));
        for (let k = 0; k < sides; k++) {
            list.push(centre, rim + (k + 1) % sides, rim + k);
        }
    }
    const f = frames[frames.length - 1];
    if (ends.dome && ends.simple) {
        const apex = point(v3.add(f.c, v3.scale(f.d, ends.dome * 0.8)), f.d);
        for (let k = 0; k < sides; k++) {
            list.push(starts[starts.length - 1] + k, starts[starts.length - 1] + (k + 1) % sides, apex);
        }
    } else if (ends.dome) {
        // A half ellipsoid: one ring part way, then the apex.
        const mid = ring(f, f.rx * 0.72, f.ry * 0.72, v3.add(f.c, v3.scale(f.d, ends.dome * 0.7)), null);
        // Its normals lean forwards, as on a ball.
        for (let k = 0; k < sides; k++) {
            const i = (mid + k) * 3;
            const m = v3.norm(v3.add([out.normals[i], out.normals[i + 1], out.normals[i + 2]], v3.scale(f.d, 0.9)));
            out.normals[i] = m[0];
            out.normals[i + 1] = m[1];
            out.normals[i + 2] = m[2];
        }
        join(starts[starts.length - 1], mid);
        const apex = point(v3.add(f.c, v3.scale(f.d, ends.dome)), f.d);
        for (let k = 0; k < sides; k++) {
            list.push(mid + k, mid + (k + 1) % sides, apex);
        }
    } else if (ends.endcap) {
        const rim = ring(f, f.rx, f.ry, f.c, f.d);
        const centre = point(f.c, f.d);
        for (let k = 0; k < sides; k++) {
            list.push(rim + k, rim + (k + 1) % sides, centre);
        }
    }
};

/**
 * Add a finger or a thumb: a tube from inside the palm through the knuckle and two more joints to a
 * round tip, curling about one axis. A bent joint's ring is the mean of the two segments' directions
 * and grows in the bend, so the joint keeps its thickness.
 *
 * @param {Object} out Mesh under construction.
 * @param {number} group Index list.
 * @param {Object} digit {base (inside the palm), knuckle, dir (unit, at the knuckle), towards (where it
 *     curls to), lengths (3), radii (5: base, knuckle, joint, joint, tip), flat (ry / rx), sides, tip
 *     (dome length / tip radius)}
 * @param {number[]} angles Curl at the knuckle and at each joint (radians, added up along the digit).
 */
const addDigit = (out, group, digit, angles) => {
    const axis = v3.norm(v3.cross(digit.dir, digit.towards));
    const dirs = [];
    let angle = 0;
    digit.lengths.forEach((length, i) => {
        angle += angles[i] || 0;
        dirs.push(v3.norm(v3.rotate(digit.dir, axis, angle)));
    });
    const points = [digit.knuckle];
    dirs.forEach((d, i) => points.push(v3.add(points[i], v3.scale(d, digit.lengths[i]))));
    const flat = digit.flat || 1;
    const into = v3.norm(v3.sub(digit.knuckle, digit.base));
    const ringAt = (c, before, after, r) => {
        const bend = Math.acos(Math.max(-1, Math.min(1, v3.dot(before, after))));
        const grow = Math.min(1.35, 1 / Math.max(0.2, Math.cos(bend / 2)));
        return {c: c, d: v3.add(before, after), u: axis, rx: r, ry: r * flat * grow};
    };
    const r = digit.radii;
    const rings = [
        {c: digit.base, d: into, u: axis, rx: r[0], ry: r[0] * flat},
        ringAt(points[0], into, dirs[0], r[1]),
        ringAt(points[1], dirs[0], dirs[1], r[2]),
        ringAt(points[2], dirs[1], dirs[2], r[3]),
        {c: points[3], d: dirs[2], u: axis, rx: r[4], ry: r[4] * flat},
    ];
    if (digit.waist) {
        // Each bone a little narrower between its joints than at them (the knuckles show).
        [3, 2, 1].forEach((i) => {
            const a = rings[i];
            const b = rings[i + 1];
            const w = digit.waist;
            rings.splice(i + 1, 0, {c: v3.scale(v3.add(a.c, b.c), 0.5), d: dirs[i - 1], u: axis, rx: (a.rx + b.rx) / 2 * w,
                ry: (a.ry + b.ry) / 2 * w});
        });
    }
    addTube(out, group, rings, digit.sides, {dome: r[4] * (digit.tip || 1), simple: !!digit.simple, cap: !!digit.closed});
};

/**
 * Curl of each finger in each shape (radians at the knuckle and the two joints). At rest no finger is straight: each
 * curls a little, more from the index to the little finger. Spread: the fingers nearly straight and fanned (a wave).
 */
const CURLS = Object.freeze({
    open: {index: [0.24, 0.34, 0.2], middle: [0.3, 0.4, 0.22], ring: [0.37, 0.46, 0.25], little: [0.45, 0.52, 0.28]},
    point: {index: [0.04, 0.03, 0.02], middle: [1.45, 1.85, 1.0], ring: [1.45, 1.85, 1.0], little: [1.45, 1.8, 1.0]},
    grip: {index: [1.4, 1.85, 1.0], middle: [1.45, 1.85, 1.0], ring: [1.45, 1.85, 1.0], little: [1.45, 1.8, 1.0]},
    pinch: {index: [0.9, 0.8, 0.4], middle: [0.55, 0.6, 0.34], ring: [0.62, 0.64, 0.35], little: [0.7, 0.7, 0.37]},
    spread: {index: [0.04, 0.06, 0.04], middle: [0.04, 0.06, 0.04], ring: [0.06, 0.07, 0.05], little: [0.08, 0.09, 0.06]},
});

/** How much the fingers fan out in each shape (share of each finger's splay). */
const FAN = Object.freeze({open: 0.9, point: 0.2, grip: 0.1, pinch: 0.6, spread: 2.4});

/**
 * The thumb in each shape (right hand): the direction of its first bone from the base, where it
 * curls to, and its curl at the base and the two joints. At rest it lies close along the index finger's side, its tip
 * by the index's first joint.
 */
const THUMBS = Object.freeze({
    open: {dir: [-0.34, -0.06, -0.94], towards: [0.92, -0.2, 0.1], angles: [0, 0.2, 0.26]},
    point: {dir: [-0.26, -0.28, -0.93], towards: [0.98, -0.17, 0.14], angles: [0, 0.5, 0.75]},
    grip: {dir: [-0.32, -0.22, -0.92], towards: [1, 0.05, 0.15], angles: [0.05, 1.15, 0.55]},
    pinch: {dir: [-0.3, -0.26, -0.92], towards: [0.63, -0.54, 0.56], angles: [0, 0.27, 0.6]},
    spread: {dir: [-0.72, -0.12, -0.68], towards: [0.6, -0.3, -0.3], angles: [0, 0.08, 0.12]},
});

/**
 * The parts of the smooth styles (right hand, metres, before scale). palm: rings from the forearm to
 * the knuckles [z, rx, ry, x offset, y offset (- towards the palm side)]: a heel of the hand at the wrist, the back
 * rounded, a ridge of knuckles; fingers: knuckle x and z, curl name, segment lengths, radii (base: the web between the
 * fingers inside the palm, knuckle, joint, joint, tip: tapering), splay (radians, outwards from the middle); thumb: base
 * (deep in the ball of the thumb), bone lengths, radii (a full first bone: the ball of the thumb, merging into the palm);
 * flat: a finger's height / width; tip: a fingertip's dome / its radius; cuff: a cuff in the accent colour at the wrist
 * [z, rx, ry] rings, or none.
 */
const SMOOTH = Object.freeze({
    natural: {scale: 1, palmsides: 20, sides: 10, thumbsides: 14, flat: 0.86, tip: 1.05, sq: 2.6, arch: 2.0, waist: 0.93,
        palm: [[0.066, 0.0275, 0.0195, 0, -0.001], [0.052, 0.0305, 0.0196, -0.001, -0.0018],
            [0.034, 0.0342, 0.0189, -0.002, -0.003], [0.012, 0.0384, 0.0176, -0.002, -0.0018],
            [-0.01, 0.0398, 0.0158, -0.001, -0.0008], [-0.024, 0.0386, 0.0138, 0, 0], [-0.032, 0.0352, 0.0112, 0.0005, 0.0005],
            [-0.036, 0.027, 0.0068, 0.001, 0.001]],
        fingers: [
            {x: -0.0265, z: -0.028, curl: 'index', lengths: [0.031, 0.02, 0.016], radii: [0.0112, 0.0095, 0.0083, 0.0071, 0.006],
                splay: -0.05},
            {x: -0.0088, z: -0.0305, curl: 'middle', lengths: [0.035, 0.022, 0.017],
                radii: [0.0114, 0.0098, 0.0086, 0.0074, 0.0062], splay: 0},
            {x: 0.0088, z: -0.0295, curl: 'ring', lengths: [0.032, 0.021, 0.016], radii: [0.0108, 0.0092, 0.0081, 0.007, 0.0059],
                splay: 0.05},
            {x: 0.0255, z: -0.024, curl: 'little', lengths: [0.025, 0.017, 0.014], radii: [0.0098, 0.0082, 0.0072, 0.0063, 0.0053],
                splay: 0.12},
        ],
        thumb: {base: [-0.012, 0.006, 0.06], lengths: [0.032, 0.027, 0.021], radii: [0.009, 0.0155, 0.0118, 0.0104, 0.0091]}},
    cartoon: {scale: 1.1, palmsides: 20, sides: 12, thumbsides: 14, flat: 0.95, tip: 1.45, sq: 2.4, arch: 2.0, waist: 0.97,
        palm: [[0.066, 0.0275, 0.0195, 0, -0.001], [0.058, 0.029, 0.0198, 0, -0.0015], [0.03, 0.038, 0.0205, -0.001, -0.002],
            [-0.004, 0.0415, 0.019, 0, -0.0005], [-0.016, 0.037, 0.0145, 0, 0], [-0.021, 0.029, 0.009, 0, 0.0005]],
        fingers: [
            {x: -0.026, z: -0.013, curl: 'index', lengths: [0.024, 0.016, 0.011], radii: [0.0125, 0.011, 0.0104, 0.0099, 0.0094],
                splay: -0.14},
            {x: 0, z: -0.016, curl: 'middle', lengths: [0.026, 0.017, 0.012], radii: [0.0128, 0.0113, 0.0107, 0.0101, 0.0096],
                splay: 0},
            {x: 0.026, z: -0.012, curl: 'ring', lengths: [0.022, 0.015, 0.011], radii: [0.0121, 0.0107, 0.0101, 0.0096, 0.0091],
                splay: 0.16},
        ],
        thumb: {base: [-0.012, 0.006, 0.058], lengths: [0.028, 0.019, 0.013], radii: [0.009, 0.0152, 0.0122, 0.0114, 0.0107]}},
    glove: {scale: 1, palmsides: 20, sides: 10, thumbsides: 12, flat: 0.88, tip: 0.85, accent: true, sq: 2.6, arch: 2.05,
        waist: 0.95,
        palm: [[0.066, 0.0285, 0.02, 0, -0.001], [0.052, 0.031, 0.0203, -0.001, -0.0018],
            [0.034, 0.0352, 0.0197, -0.002, -0.0028], [0.012, 0.0396, 0.0186, -0.002, -0.0017],
            [-0.01, 0.041, 0.0168, -0.001, -0.0008], [-0.024, 0.0398, 0.0148, 0, 0], [-0.032, 0.0364, 0.0122, 0.0005, 0.0005],
            [-0.036, 0.0282, 0.0078, 0.001, 0.001]],
        fingers: [
            {x: -0.027, z: -0.028, curl: 'index', lengths: [0.031, 0.02, 0.016], radii: [0.0118, 0.0101, 0.0091, 0.0082, 0.0073],
                splay: -0.05},
            {x: -0.009, z: -0.0305, curl: 'middle', lengths: [0.035, 0.022, 0.017], radii: [0.012, 0.0104, 0.0094, 0.0085, 0.0076],
                splay: 0},
            {x: 0.009, z: -0.0295, curl: 'ring', lengths: [0.032, 0.021, 0.016], radii: [0.0114, 0.0098, 0.0089, 0.0081, 0.0072],
                splay: 0.05},
            {x: 0.026, z: -0.024, curl: 'little', lengths: [0.025, 0.017, 0.014], radii: [0.0104, 0.0089, 0.008, 0.0073, 0.0065],
                splay: 0.12},
        ],
        thumb: {base: [-0.012, 0.006, 0.06], lengths: [0.032, 0.027, 0.021], radii: [0.0095, 0.0161, 0.0124, 0.011, 0.0098]},
        // A short cuff over the wrist, a little wider than the forearm's sleeve end, flaring slightly.
        cuff: [[0.08, 0.036, 0.031], [0.063, 0.034, 0.028], [0.046, 0.031, 0.024]]},
});

/** The plainer mesh of a smooth style far from the camera (handGeometry() far): fewer sides, no knuckle waists. */
const FAR_DETAIL = Object.freeze({palmsides: 10, sides: 6});

/**
 * A smooth style's palm as a field (grip frame, right hand, before the style's scale): at a point, the palm's normal
 * there and how much of it to take: all of it inside the palm, none from band metres outside it, smoothly between; none
 * beyond the palm's ends. So a finger, the thumb or the arm's wrist running into the palm is shaded as the palm is where
 * they meet, and the join shows no crease.
 *
 * @param {Object} spec SMOOTH entry.
 * @param {number} band How far out the blend fades (m).
 * @returns {Function} (x, y, z, out) => share 0..1, the normal written to out.
 */
const palmField = (spec, band) => {
    const rings = spec.palm;
    const sq = spec.sq;
    const arch = spec.arch || sq;
    return (x, y, z, out) => {
        if (z > rings[0][0] || z < rings[rings.length - 1][0]) {
            return 0;
        }
        let i = 1;
        while (i < rings.length - 1 && rings[i][0] > z) {
            i++;
        }
        const [z0, rx0, ry0, dx0, dy0] = rings[i - 1];
        const [z1, rx1, ry1, dx1, dy1] = rings[i];
        const t = Math.min(1, Math.max(0, (z0 - z) / Math.max(1e-6, z0 - z1)));
        const rx = rx0 + (rx1 - rx0) * t;
        const ry = ry0 + (ry1 - ry0) * t;
        const px = x - ((dx0 || 0) + ((dx1 || 0) - (dx0 || 0)) * t);
        const py = y - WRIST[1] - ((dy0 || 0) + ((dy1 || 0) - (dy0 || 0)) * t);
        const e = py > 0 ? arch : sq;
        const ax = Math.abs(px / rx);
        const ay = Math.abs(py / ry);
        const g = Math.pow(Math.pow(ax, sq) + Math.pow(ay, e), 1 / Math.max(sq, e));
        const outside = (g - 1) * Math.min(rx, ry);
        // Out of reach, or deep inside the palm (not seen): left as it is.
        if (outside >= band || outside < -band) {
            return 0;
        }
        const nx = Math.sign(px) * sq * Math.pow(ax, sq - 1) / rx;
        const ny = Math.sign(py) * e * Math.pow(ay, e - 1) / ry;
        const l = Math.hypot(nx, ny);
        if (l < 1e-9) {
            return 0;
        }
        out[0] = nx / l;
        out[1] = ny / l;
        out[2] = 0;
        const s = Math.min(1, Math.max(0, 1 - outside / band));
        return s * s * (3 - 2 * s);
    };
};

/** How far from the palm a finger's or the thumb's root takes the palm's shading (m; palmField()). */
const ROOT_BLEND = 0.006;

/** How far from the palm the arm's wrist takes the palm's shading (m; palmSurface()). */
const WRIST_BLEND = 0.008;

/**
 * The vertices of one shape of a smooth style.
 *
 * @param {Object} spec SMOOTH entry.
 * @param {string} shape 'open', 'point', 'grip' or 'pinch'.
 * @param {boolean} far The plainer mesh (FAR_DETAIL).
 * @returns {Object} {positions, normals, indices: [hand, accent]}
 */
const smoothShape = (spec, shape, far = false) => {
    const palmsides = far ? FAR_DETAIL.palmsides : spec.palmsides;
    const sides = far ? FAR_DETAIL.sides : spec.sides;
    const waist = far ? 0 : spec.waist;
    const sq = far ? 2.2 : spec.sq;
    const out = {positions: [], normals: [], indices: [[], []]};
    const curls = CURLS[shape] || CURLS.open;
    const fan = FAN[shape] === undefined ? 1 : FAN[shape];
    const y = WRIST[1];
    // The palm: from inside the sleeve, the wrist narrowing into the forearm, to the knuckles.
    addTube(out, 0, spec.palm.map(([z, rx, ry, dx, dy]) => ({c: [dx, y + (dy || 0), z], d: [0, 0, -1], u: [1, 0, 0], rx: rx,
        ry: ry, sq: sq, arch: far ? sq : spec.arch || sq})), palmsides, {dome: 0.005});
    const palmend = out.positions.length;
    spec.fingers.forEach((finger) => {
        const dir = v3.norm(v3.rotate([0, 0, -1], [0, 1, 0], -finger.splay * fan));
        // The knuckles as high as the back of the hand runs on to them (the palm's pads stand below the fingers).
        addDigit(out, 0, {base: [finger.x * 0.9, y + KNUCKLE_RISE * 0.6, finger.z + 0.014],
            knuckle: [finger.x, y + KNUCKLE_RISE, finger.z], dir: dir,
            towards: [0, -1, 0], lengths: finger.lengths, radii: finger.radii, flat: spec.flat, sides: sides, tip: spec.tip,
            waist: waist, simple: far, closed: !far}, curls[finger.curl]);
    });
    const pose = THUMBS[shape] || THUMBS.open;
    const thumb = spec.thumb;
    const dir = v3.norm(pose.dir);
    const angles = pose.angles;
    // The thumb's first bone starts deep in the heel of the hand (the ball of the thumb).
    const knuckle = v3.add(thumb.base, v3.scale(v3.norm(v3.rotate(dir, v3.norm(v3.cross(dir, pose.towards)), angles[0])), 0.012));
    const thumbdir = v3.norm(v3.rotate(dir, v3.norm(v3.cross(dir, pose.towards)), angles[0]));
    addDigit(out, 0, {base: thumb.base, knuckle: knuckle, dir: thumbdir,
        towards: pose.towards, lengths: thumb.lengths, radii: thumb.radii, flat: 0.9, sides: far ? sides : spec.thumbsides || sides,
        tip: spec.tip, waist: waist, simple: far, closed: !far},
        [0, angles[1], angles[2]]);
    // The fingers' and the thumb's roots shaded as the palm where they run into it.
    if (!far) {
        const field = palmField(spec, ROOT_BLEND);
        const n = [0, 0, 0];
        for (let j = palmend; j < out.positions.length; j += 3) {
            const w = field(out.positions[j], out.positions[j + 1], out.positions[j + 2], n);
            if (w > 0) {
                const m = v3.norm([out.normals[j] * (1 - w) + n[0] * w, out.normals[j + 1] * (1 - w) + n[1] * w,
                    out.normals[j + 2] * (1 - w) + n[2] * w]);
                out.normals[j] = m[0];
                out.normals[j + 1] = m[1];
                out.normals[j + 2] = m[2];
            }
        }
    }
    if (spec.cuff) {
        addTube(out, 1, spec.cuff.map(([z, rx, ry]) => ({c: [0, y, z], d: [0, 0, -1], u: [1, 0, 0], rx: rx, ry: ry})),
            palmsides, {cap: true, endcap: true});
    }
    for (let i = 0; i < out.positions.length; i++) {
        out.positions[i] *= spec.scale;
    }
    return out;
};

// Faceted styles (robot, paw): tapered prisms, as the first styled hands were made.

/** Curl angles of each finger of the faceted styles in each shape (radians per segment). */
const PRISM_CURLS = Object.freeze({
    open: {index: [0.12, 0.12, 0.08], middle: [0.14, 0.14, 0.08], ring: [0.16, 0.14, 0.1], thumb: [0.1, 0.1, 0.05],
        toe: [0.15, 0.1], pointer: [0.15, 0.1]},
    point: {index: [0.02, 0, 0], middle: [1.45, 1.55, 1.1], ring: [1.45, 1.55, 1.1], thumb: [0.9, 0.5, 0.3],
        toe: [1.3, 1.3], pointer: [0, 0]},
    grip: {index: [1.45, 1.55, 1.1], middle: [1.45, 1.55, 1.1], ring: [1.45, 1.55, 1.1], thumb: [1.0, 0.6, 0.4],
        toe: [1.3, 1.3], pointer: [1.3, 1.3]},
    pinch: {index: [0.55, 0.65, 0.45], middle: [0.3, 0.4, 0.3], ring: [0.25, 0.3, 0.2], thumb: [0.55, 0.35, 0.2],
        toe: [0.5, 0.4], pointer: [0.6, 0.5]},
    spread: {index: [0.02, 0.02, 0.01], middle: [0.02, 0.02, 0.01], ring: [0.03, 0.02, 0.01], thumb: [0, 0, 0],
        toe: [0.02, 0.02], pointer: [0.02, 0.02]},
});

/** The wrist end of the faceted palm, its length, and the knuckles' y and z (m). */
const PALM_WRIST = Object.freeze([0, 0.016, 0.06]);
const PALM_LENGTH = 0.088;
const KNUCKLE_Y = 0.012;
const KNUCKLE_Z = -0.026;

/** Base of the faceted thumb, its open direction and the direction it curls towards (right hand). */
const THUMB_BASE = Object.freeze([-0.03, 0.002, 0.034]);
const THUMB_DIRECTION = Object.freeze([-0.5, -0.35, -0.8]);
const THUMB_CURL_TOWARDS = Object.freeze([0.6, -0.5, -0.4]);

/**
 * The parts of the faceted styles (right hand, metres). palm: rx/ry half sizes at the wrist and
 * knuckles; fingers: base x (and z, default KNUCKLE_Z), curl name, segment lengths, radius; thumb:
 * segment lengths, radius (none for null); sides of the prisms; spread: how much the fingers fan out;
 * taper: end radius share of each segment; gap: space between finger segments (a robot's joints
 * show); extras: more fixed parts (prisms; group 1 is the accent colour).
 *
 * The robot: a square palm with three square segmented fingers and a wrist joint in the accent
 * colour. The paw: a round pad with four toe beans and a pad in the accent colour, no thumb; to
 * point, the first toe stretches out (pointlengths) while the others curl under.
 */
const FACETED = Object.freeze({
    robot: {sides: 4, palm: {rx: 0.05, ry: 0.025, rx2: 0.05}, accent: true, spread: 0.4, taper: 1, gap: 0.007,
        fingers: [{x: -0.031, curl: 'index', lengths: [0.026, 0.022, 0.017], radius: 0.0125},
            {x: 0, curl: 'middle', lengths: [0.028, 0.024, 0.017], radius: 0.0125},
            {x: 0.031, curl: 'ring', lengths: [0.026, 0.022, 0.017], radius: 0.0125}],
        thumb: {lengths: [0.026, 0.022], radius: 0.0125},
        extras: [
            // The wrist joint: a round collar in the accent colour between the palm and the forearm.
            {group: 1, start: [0, 0.016, 0.074], direction: [0, 0, -1], length: 0.022, p1: [1, 0, 0], rx: 0.033, ry: 0.033,
                sides: 8},
        ]},
    paw: {sides: 8, palm: {rx: 0.045, ry: 0.026, rx2: 0.052}, accent: true, spread: 1.2, taper: 0.95,
        fingers: [{x: -0.04, z: -0.018, curl: 'pointer', lengths: [0.016, 0.012], pointlengths: [0.03, 0.024], radius: 0.0148},
            {x: -0.0133, curl: 'toe', lengths: [0.016, 0.011], radius: 0.016},
            {x: 0.0133, curl: 'toe', lengths: [0.016, 0.011], radius: 0.016},
            {x: 0.04, z: -0.018, curl: 'toe', lengths: [0.014, 0.01], radius: 0.0148}],
        thumb: null,
        extras: [
            // The big pad on the palm side, in the accent colour.
            {group: 1, start: [0, -0.006, 0.004], direction: [0, -1, 0], length: 0.008, p1: [1, 0, 0], rx: 0.027, ry: 0.021,
                sides: 8},
        ]},
});

/**
 * Add a tapered prism to a mesh under construction: rings at both ends, the sides with smooth
 * normals and flat caps at both ends.
 *
 * @param {Object} out Mesh under construction.
 * @param {number} group Index list (0 the hand, 1 the accent colour).
 * @param {Object} part {start, direction (unit), length, p1 (unit, across), rx, ry, rx2, ry2, sides}
 */
const addPrism = (out, group, part) => {
    const d = part.direction;
    const p1 = part.p1;
    const p2 = v3.cross(d, p1);
    const end = v3.add(part.start, v3.scale(d, part.length));
    const n = part.sides;
    const turn = n === 4 ? Math.PI / 4 : 0;
    const ring = (centre, rx, ry, normal) => {
        const first = out.positions.length / 3;
        for (let k = 0; k < n; k++) {
            const a = turn + (Math.PI * 2 * k) / n;
            const c = Math.cos(a);
            const s = Math.sin(a);
            const p = v3.add(centre, v3.add(v3.scale(p1, c * rx), v3.scale(p2, s * ry)));
            const m = normal || v3.norm(v3.add(v3.scale(p1, c / rx), v3.scale(p2, s / ry)));
            out.positions.push(p[0], p[1], p[2]);
            out.normals.push(m[0], m[1], m[2]);
        }
        return first;
    };
    const rx2 = part.rx2 === undefined ? part.rx : part.rx2;
    const ry2 = part.ry2 === undefined ? part.ry : part.ry2;
    const list = out.indices[group];
    const a = ring(part.start, part.rx, part.ry, null);
    const b = ring(end, rx2, ry2, null);
    for (let k = 0; k < n; k++) {
        const k1 = (k + 1) % n;
        list.push(a + k, a + k1, b + k1, a + k, b + k1, b + k);
    }
    const bottom = ring(part.start, part.rx, part.ry, v3.scale(d, -1));
    const top = ring(end, rx2, ry2, d);
    for (let k = 1; k < n - 1; k++) {
        list.push(bottom, bottom + k + 1, bottom + k);
        list.push(top, top + k, top + k + 1);
    }
};

/**
 * Add a chain of prisms (a faceted finger or thumb) that curls about one axis.
 *
 * @param {Object} out Mesh under construction.
 * @param {Object} chain {start, direction (unit), towards (where it curls to), lengths, rx, ry, sides,
 *     taper (end radius share, default 0.88), gap (space between segments, default none)}
 * @param {number[]} angles Curl of each segment (radians, added up along the chain).
 */
const addChain = (out, chain, angles) => {
    const axis = v3.norm(v3.cross(chain.direction, chain.towards));
    let point = chain.start;
    let angle = 0;
    const taper = chain.taper || 0.88;
    chain.lengths.forEach((length, i) => {
        angle += angles[i] || 0;
        const d = v3.norm(v3.rotate(chain.direction, axis, angle));
        const shrink = Math.pow(taper, i);
        addPrism(out, 0, {start: point, direction: d, length: length, p1: axis, sides: chain.sides,
            rx: chain.rx * shrink, ry: chain.ry * shrink, rx2: chain.rx * shrink * taper, ry2: chain.ry * shrink * taper});
        // The next segment starts a little inside this one, so a bent joint shows no gap (unless the
        // style wants its joints to show).
        const advance = chain.gap ? length + chain.gap : length - chain.rx * shrink * 0.35;
        point = v3.add(point, v3.scale(d, advance));
    });
};

/**
 * The vertices of one shape of a faceted style.
 *
 * @param {Object} spec FACETED entry.
 * @param {string} shape 'open', 'point', 'grip' or 'pinch'.
 * @returns {Object} {positions, normals, indices: [hand, accent]}
 */
const facetedShape = (spec, shape) => {
    const curls = PRISM_CURLS[shape] || PRISM_CURLS.open;
    const out = {positions: [], normals: [], indices: [[], []]};
    const palm = spec.palm;
    addPrism(out, 0, {start: PALM_WRIST.slice(), direction: [0, 0, -1], length: PALM_LENGTH, p1: [1, 0, 0],
        rx: palm.rx, ry: palm.ry, rx2: palm.rx2, ry2: palm.ry, sides: spec.sides === 4 ? 4 : 8});
    spec.fingers.forEach((finger) => {
        const z = finger.z === undefined ? KNUCKLE_Z : finger.z;
        addChain(out, {start: [finger.x, KNUCKLE_Y, z], direction: v3.norm([finger.x * spec.spread, 0, -1]),
            towards: [0, -1, 0], lengths: shape === 'point' && finger.pointlengths ? finger.pointlengths : finger.lengths,
            rx: finger.radius, ry: finger.radius,
            sides: spec.sides, taper: spec.taper, gap: spec.gap}, curls[finger.curl]);
    });
    if (spec.thumb) {
        addChain(out, {start: THUMB_BASE.slice(), direction: v3.norm(THUMB_DIRECTION.slice()), towards: THUMB_CURL_TOWARDS.slice(),
            lengths: spec.thumb.lengths, rx: spec.thumb.radius, ry: spec.thumb.radius, sides: spec.sides, taper: spec.taper,
            gap: spec.gap}, curls.thumb);
    }
    (spec.extras || []).forEach((part) => addPrism(out, part.group === 1 ? 1 : 0, part));
    return out;
};

/**
 * A known hand style: the style, a retired style's replacement, or the default.
 *
 * @param {*} style Hand style.
 * @returns {string} A HAND_STYLES value.
 */
export const knownHandStyle = (style) => {
    if (HAND_STYLES.indexOf(style) >= 0) {
        return style;
    }
    return typeof style === 'string' && Object.prototype.hasOwnProperty.call(HAND_FALLBACK, style) ?
        HAND_FALLBACK[style] : HAND_DEFAULT;
};

/**
 * The vertices of one hand shape of a style (right hand, grip frame).
 *
 * @param {string} style A HAND_STYLES value (another is drawn as knownHandStyle() says).
 * @param {string} shape 'open', 'point', 'grip' or 'pinch'.
 * @param {boolean} far The plainer mesh for far from the camera (the same for the faceted styles).
 * @returns {Object} {positions: number[], normals: number[], indices: number[][]} ([hand, accent])
 */
export const handShapeData = (style, shape, far = false) => {
    const known = knownHandStyle(style);
    return SMOOTH[known] ? smoothShape(SMOOTH[known], shape, far) : facetedShape(FACETED[known], shape);
};

/**
 * Triangles of one hand of a style.
 *
 * @param {string} style A HAND_STYLES value.
 * @param {boolean} far The plainer mesh for far from the camera.
 * @returns {number}
 */
export const handTriangles = (style, far = false) => {
    const data = handShapeData(style, 'open', far);
    return (data.indices[0].length + data.indices[1].length) / 3;
};

/**
 * Whether a hand style has parts in the accent colour (the glove's cuff, the robot's wrist joint,
 * the paw's pad): a second material.
 *
 * @param {string} style Hand style.
 * @returns {boolean}
 */
export const handHasCuff = (style) => {
    const known = knownHandStyle(style);
    return !!((SMOOTH[known] && SMOOTH[known].accent) || (FACETED[known] && FACETED[known].accent));
};

/**
 * The wrist of a hand style in the grip frame, for what is worn on it (a bracelet, a watch): the
 * centre, the direction up the forearm, and the half sizes across (x) and through (y) the wrist.
 *
 * @param {string} style Hand style.
 * @returns {Object} {centre: [x, y, z], direction: [x, y, z], rx, ry} (m, right hand; mirror x for the left)
 */
export const handWrist = (style) => {
    const known = knownHandStyle(style);
    const spec = SMOOTH[known];
    if (spec) {
        // Over the cuff of a glove; else just above the wrist, on the forearm side.
        const ring = spec.cuff ? [0.072, spec.cuff[1][1], spec.cuff[1][2]] : [0.068, spec.palm[0][1], spec.palm[0][2]];
        return {centre: [0, WRIST[1] * spec.scale, ring[0] * spec.scale], direction: [0, 0, 1], rx: ring[1] * spec.scale,
            ry: ring[2] * spec.scale};
    }
    // The robot's wrist joint, the paw's wrist.
    return known === 'robot' ? {centre: [0, 0.016, 0.063], direction: [0, 0, 1], rx: 0.033, ry: 0.033} :
        {centre: [0, 0.016, 0.068], direction: [0, 0, 1], rx: 0.03, ry: 0.024};
};

/**
 * Where the arm's wrist ends inside the palm of a hand style (avatarbody createUpperBody() hands), in the grip frame:
 * a ring a little inside the palm's own, so the skin of the wrist runs on into the hand with no edge.
 *
 * @param {string} style Hand style.
 * @returns {Object} {y, z, rx, ry} (m, the right hand; the same for the left)
 */
export const handWristEnd = (style) => {
    const known = knownHandStyle(style);
    const spec = SMOOTH[known];
    if (!spec) {
        // Inside the robot's wrist joint, or the paw's palm.
        return {y: WRIST[1], z: 0.05, rx: 0.026, ry: 0.018};
    }
    const z = WRIST_END;
    const rings = spec.palm;
    let i = 1;
    while (i < rings.length - 1 && rings[i][0] > z) {
        i++;
    }
    const [z0, rx0, ry0, , dy0] = rings[i - 1];
    const [z1, rx1, ry1, , dy1] = rings[i];
    const t = Math.min(1, Math.max(0, (z0 - z) / Math.max(1e-6, z0 - z1)));
    const dy = (dy0 || 0) + ((dy1 || 0) - (dy0 || 0)) * t;
    return {y: (WRIST[1] + dy) * spec.scale, z: z * spec.scale, rx: (rx0 + (rx1 - rx0) * t) * 0.9 * spec.scale,
        ry: (ry0 + (ry1 - ry0) * t) * 0.88 * spec.scale};
};

/**
 * A hand style's palm as a field for the arm's wrist (avatarbody createSweep() blends), in the grip frame of the right
 * hand at the style's size: at a point, the palm's normal and how much of it to take. Null for a style with no smooth
 * palm (robot, paw).
 *
 * @param {string} style Hand style.
 * @returns {Function|null} (x, y, z, out) => share 0..1, the normal written to out.
 */
export const palmSurface = (style) => {
    const spec = SMOOTH[knownHandStyle(style)];
    if (!spec) {
        return null;
    }
    const field = palmField(spec, WRIST_BLEND);
    const k = spec.scale;
    return (x, y, z, out) => field(x / k, y / k, z / k, out);
};

/** Shared hand geometries: "style:side" → BufferGeometry (never disposed: a few small ones). */
const handgeometries = new Map();

/**
 * The shared geometry of a hand: the style's mesh with its morph targets (HAND_SHAPES), mirrored
 * for the left hand. A retired or unknown style is drawn as knownHandStyle() says.
 *
 * @param {Object} THREE three.js namespace.
 * @param {string} style Hand style.
 * @param {number} side 0 left, 1 right.
 * @param {boolean} far The plainer mesh for far from the camera (HAND_LOD; the same for the faceted styles).
 * @returns {Object} THREE.BufferGeometry
 */
export const handGeometry = (THREE, style, side, far = false) => {
    const known = knownHandStyle(style);
    const plain = far && !!SMOOTH[known];
    const key = known + ':' + (side === 0 ? 'l' : 'r') + (plain ? ':far' : '');
    let geometry = handgeometries.get(key);
    if (geometry) {
        return geometry;
    }
    const mirror = side === 0 ? -1 : 1;
    const flat = (list) => {
        const copy = list.slice();
        for (let i = 0; i < copy.length; i += 3) {
            copy[i] *= mirror;
        }
        return new THREE.Float32BufferAttribute(copy, 3);
    };
    const order = (list) => {
        if (mirror > 0) {
            return list;
        }
        // Mirrored triangles turn the other way round.
        const swapped = list.slice();
        for (let i = 0; i < swapped.length; i += 3) {
            swapped[i + 1] = list[i + 2];
            swapped[i + 2] = list[i + 1];
        }
        return swapped;
    };
    const base = handShapeData(known, 'open', plain);
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', flat(base.positions));
    geometry.setAttribute('normal', flat(base.normals));
    const hand = order(base.indices[0]);
    const accent = order(base.indices[1]);
    geometry.setIndex(hand.concat(accent));
    geometry.addGroup(0, hand.length, 0);
    if (accent.length) {
        geometry.addGroup(hand.length, accent.length, 1);
    }
    const targets = Object.keys(HAND_SHAPES).sort((a, b) => HAND_SHAPES[a] - HAND_SHAPES[b])
        .map((shape) => handShapeData(known, shape, plain));
    geometry.morphAttributes.position = targets.map((t) => flat(t.positions));
    geometry.morphAttributes.normal = targets.map((t) => flat(t.normals));
    geometry.computeBoundingSphere();
    // The curled and pointing shapes reach further than the open one.
    geometry.boundingSphere.radius += 0.05;
    geometry.userData.vrroomShared = true;
    handgeometries.set(key, geometry);
    return geometry;
};
