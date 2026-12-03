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
 * The avatar's body below the head: a neck, a torso with shoulders and hips, two arms that reach
 * the hands, and two legs that stand on the ground, take steps while the person moves and sit.
 *
 * The skeleton, in the body's frame (the avatar looks along -Z; its left is -X, side 0 is the left):
 * - torso: a lathe from the seat between the legs to the neck. Standing, it hangs from the head
 *   (the head is where the person is); seated, its seat is on the chair's seat and the neck reaches
 *   up to the head;
 * - arms: shoulder → elbow → wrist, a two-bone chain solved by the law of cosines, the elbow
 *   bending down, out and a little back. A tracked hand (headset) further than the arm reaches
 *   stretches it up to STRETCH times its length, and further than that it points at the hand. A
 *   hand that is not there (null) lets the arm hang;
 * - legs: hip → knee → ankle, the same solver with the knee bending forwards. A leg never
 *   stretches: a foot below its reach floats. When the head is lower than standing (crouching, a
 *   short person in a headset) the knees bend;
 * - feet: a shoe under each ankle, turned with the body.
 *
 * Steps (stepGait()): the receiving side has only the head's synced position over time, so the gait
 * is worked out from it. The horizontal speed, smoothed, starts the walk above GAIT.start and stops
 * it below GAIT.stop (hysteresis: a drift, a turn of the head or a lean does not step), and the walk
 * blends in and out over GAIT.blend seconds. The stride and the cadence follow the speed; the feet
 * step along the direction of travel in the body's frame (forwards, backwards or sideways), and the
 * hanging arms swing against the legs (armSwing()). Mostly vertical motion (a pole slide, flying,
 * a lift) does not step: the legs hang still under the body. A jump of the position (a teleport)
 * resets the gait.
 *
 * Seated (lower body state seat): the thighs go forwards from the hips, the knees bend and the
 * feet stand on the floor in front of the seat, or hang under the knees from a high stool. The
 * caller blends the seat in and out (seat.weight) and stops the walk while seated.
 *
 * The module draws nothing on its own: the avatar builder (live/avatarmodel-lazy) owns the head, the
 * hands, the poses and the materials, adds these groups to the avatar's group (all in room
 * coordinates) and calls update() each time it places the body.
 *
 * Every part has its own material slot (setMaterials()), so clothing can colour each bone: sleeves
 * on the upper arm and the forearm (skin on the forearm for short sleeves), trousers or bare legs on
 * the thigh and the shin, and shoes. Plain three.js passed in, no imports. Materials are the
 * caller's (shared, counted by the caller): this module never disposes them, only its own geometries.
 *
 * @module     vrroomruntime_builtin/live/avatarbody-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Version of this module's interface: 1 the arms and neck, 2 adds createTorso(), 3 adds the idle
 * motion (bodyIdle(), torso.update(now)), 4 adds the legs (createLowerBody(), stepGait(), armSwing()),
 * sitting, the torso with hips (options profile and rings, torsoRadiusAt()) and per-part materials.
 */
export const AVATAR_BODY_API = 4;

/** Arm sizes (m): the same length on every body shape; their thickness follows the body's width. */
const ARM = Object.freeze({
    upper: 0.27,
    fore: 0.245,
    upperradius: 0.054,
    foreradius: 0.045,
    shoulderradius: 0.054,
    elbowradius: 0.046,
    cuffradius: 0.031,
    cufflength: 0.045,
});

/**
 * Leg sizes (m): thigh and shin lengths, their radii at the top and the bottom, the hip and knee
 * balls, and the ankle height (the ankle's centre above the sole).
 */
export const LEG = Object.freeze({
    thigh: 0.374,
    shin: 0.357,
    thighradius: 0.088,
    thighend: 0.062,
    shinradius: 0.06,
    shinend: 0.04,
    hipradius: 0.084,
    kneeradius: 0.061,
    ankle: 0.072,
});

/** The shin's outline (a calf): [height from the knee down in shin lengths, radius in shin radii]. */
const CALF = Object.freeze([[0, 1.0], [0.12, 1.06], [0.3, 1.08], [0.55, 0.9], [0.8, 0.72], [1, 0.67]]);

/** How far behind the hip each standing ankle is (m). */
const FOOT_BACK = 0.02;

/** How far each foot turns outwards (radians). */
const TOE_OUT = 0.13;

/**
 * A flier's legs (createLowerBody() fly): how far each trails back from straight down along the torso (radians; the
 * two a little apart, so they do not move as one), how much of the leg's length the hip-to-ankle line keeps (a soft
 * knee), how close together the feet hang (share of the hips' width) and how far the toes point beyond square to the shin
 * (radians).
 */
export const FLY_LEGS = Object.freeze({trail: [0.22, 0.34], reach: [0.97, 0.93], together: 0.45, point: 0.55});

/**
 * Where a flier's ankle hangs, in the torso's frame: below its hip, trailing back.
 *
 * @param {number[]} hip [x, y, z] the hip joint in the torso's frame.
 * @param {number} side 0 left, 1 right.
 * @returns {number[]} [x, y, z] in the torso's frame.
 */
export const flyingAnkle = (hip, side) => {
    const trail = FLY_LEGS.trail[side];
    const reach = (LEG.thigh + LEG.shin) * FLY_LEGS.reach[side];
    return [hip[0] * FLY_LEGS.together, hip[1] - reach * Math.cos(trail), hip[2] + reach * Math.sin(trail)];
};

/** Shoe sizes (m): half width, height of the upper, length, how far the toe is ahead of the ankle, sole thickness. */
export const SHOE = Object.freeze({width: 0.05, height: 0.068, length: 0.25, toe: 0.175, sole: 0.022});

/** The width of the capsule body, the body the limb thicknesses are for (m). */
const CAPSULE_RADIUS = 0.18;

/** How far an arm may stretch to reach a tracked hand (times its own length). */
const STRETCH = 1.4;

/** Where the shoulder joint sits: out from the axis in body radii, down from the top in half body heights. */
const SHOULDER = Object.freeze({out: 0.86, down: 0.2});

/** Where the hip joints sit: out from the axis in body radii, up from the bottom in half heights. */
const HIP = Object.freeze({out: 0.47, up: 0.22});

/** Closest the hip joints come to the axis (m), so legs on the slim body still stand apart. */
const HIP_MIN = 0.075;

/** Which way the elbow bends, in the body's frame: mostly back, then down and a little out (left arm; x is mirrored). */
const POLE = Object.freeze([-0.25, -0.7, 1]);

/**
 * Where an arm's elbow points with no pole given (in the body's frame): down, back and a little out.
 *
 * @param {number} side 0 left, 1 right.
 * @returns {number[]}
 */
export const restPole = (side) => {
    const sign = side === 0 ? -1 : 1;
    return [sign * -POLE[0], POLE[1], POLE[2]];
};

/** Which way the knee bends, in the body's frame: forwards and a little out (left leg; x is mirrored). */
const KNEE_POLE = Object.freeze([-0.12, 0, -1]);

/** Neck: radius and how far it reaches into the head and the body (m). */
const NECK = Object.freeze({radius: 0.056, overlap: 0.03});

/**
 * Seated: how far forwards the feet stand from the hips (in thigh lengths), how far apart (m, added
 * each side), and the longest drop below the knee before the feet hang (in shin lengths).
 */
export const SEAT = Object.freeze({reach: 0.95, apart: 0.02, drop: 0.96});

/**
 * The torso's outline, bottom to top, for the lathe: [radius in body radii, height in half body
 * heights from the body's centre]. A rounded seat between the legs, hips, a narrower waist, a chest,
 * shoulders wider than the waist and a rounded top round the neck.
 */
export const TORSO = Object.freeze([
    [0, -0.99], [0.62, -0.985], [0.86, -0.95], [0.95, -0.84], [0.96, -0.62], [0.91, -0.38], [0.84, -0.16],
    [0.86, 0.06], [0.94, 0.3], [1.0, 0.5], [1.01, 0.64], [0.92, 0.78], [0.7, 0.9], [0.42, 0.975], [0, 1.0],
]);

/** The torso is a little flatter front to back than side to side. */
export const TORSO_DEPTH = 0.82;

/** Lathe segments round the torso. */
const TORSO_SEGMENTS = 28;

/** Where the top (the body colour) meets the hips (the legwear), in half body heights: the belt. */
export const WAIST = -0.3;

/** Accent rings on the torso: [height in half body heights, radius in body radii, tube (m)]. */
const TORSO_RINGS = Object.freeze({collar: [0.962, 0.47, 0.01]});

/** Breathing: how far the shoulders rise (m), how much the chest widens (share) and the period (s). */
const BREATH = Object.freeze({rise: 0.01, chest: 0.015, period: 4.6});

/** A slow weight shift: how far the body tilts to each side (radians) and the period (s). */
const SHIFT = Object.freeze({tilt: 0.022, period: 6.5});

/**
 * The gait: start and stop speeds (m/s, hysteresis), the blend time (s), the smoothing of the
 * measured velocity (s), the speed above which a jump is a teleport (m/s), the share of vertical
 * motion above which the legs hang (flying, sliding, a lift), the step length range (m) and how it
 * grows with speed, the most steps a second, how high a foot lifts (m), the lean into the walk
 * (radians per m/s, and at most) and how far the hanging arms swing (m).
 */
export const GAIT = Object.freeze({
    start: 0.32,
    stop: 0.14,
    blend: 0.2,
    smooth: 0.14,
    teleport: 8,
    vertical: 1.3,
    stepmin: 0.28,
    stepmax: 0.74,
    stepgrow: 0.25,
    cadencemax: 2.4,
    lift: 0.11,
    bob: 0.025,
    twist: 0.07,
    lean: 0.035,
    leanmax: 0.07,
    armswing: 0.26,
});

/**
 * The calm idle motion at a moment, shared by the torso and the limbs so they move together.
 *
 * @param {number} now Time (ms), the avatar's own idle clock (each person's runs at their own pace); NaN for none.
 * @param {number} depth How deep the breathing is (1 the standard; seated deeper).
 * @param {number} sway How much of the slow weight shift (0 none, under reduced motion).
 * @returns {Object} {rise (m, shoulders up), chest (share, chest wider), tilt (radians about the
 *     body's front-to-back axis, as Object3D.rotation.z of the torso)}
 */
export const bodyIdle = (now, depth = 1, sway = 1) => {
    if (!Number.isFinite(now)) {
        return {rise: 0, chest: 0, tilt: 0};
    }
    const b = Math.sin((now / 1000) * (Math.PI * 2 / BREATH.period));
    const d = Number.isFinite(Number(depth)) ? Number(depth) : 1;
    const w = Number.isFinite(Number(sway)) ? Number(sway) : 1;
    return {
        rise: BREATH.rise * b * d,
        chest: BREATH.chest * b * d,
        tilt: SHIFT.tilt * w * Math.sin((now / 1000) * (Math.PI * 2 / SHIFT.period)),
    };
};

// Small vector helpers on [x, y, z] arrays.
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a) => Math.sqrt(dot(a, a));
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = (a) => {
    const l = length(a);
    return l > 1e-9 ? scale(a, 1 / l) : [0, -1, 0];
};
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/**
 * A point given in the body's frame (x right of the avatar's left, z behind it), in room
 * coordinates, for a body whose axis passes through centre and that is turned by yaw.
 *
 * @param {number[]} centre [x, y, z] on the body's axis.
 * @param {number} yaw Body yaw (radians, as Object3D.rotation.y).
 * @param {number[]} local [x, y, z] in the body's frame.
 * @returns {number[]} [x, y, z]
 */
export const bodyPoint = (centre, yaw, local) => {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return [centre[0] + local[0] * c + local[2] * s, centre[1] + local[1], centre[2] - local[0] * s + local[2] * c];
};

/**
 * A point of the torso's frame after the idle tilt (about z) and the lean into the walk (about x),
 * both about the body's centre, in the body's frame. Matches the torso group's rotation.set(lean, 0,
 * tilt) (three.js Euler XYZ: the point turns about z first, then about x).
 *
 * @param {number[]} p [x, y, z] in the torso's frame.
 * @param {number} tilt Radians (as rotation.z).
 * @param {number} lean Radians (as rotation.x; positive leans the top forwards, to -Z).
 * @returns {number[]} [x, y, z] in the body's frame.
 */
export const torsoFrame = (p, tilt, lean) => {
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const x = p[0] * ct - p[1] * st;
    const y = p[0] * st + p[1] * ct;
    const cl = Math.cos(-lean);
    const sl = Math.sin(-lean);
    return [x, y * cl - p[2] * sl, y * sl + p[2] * cl];
};

/**
 * How thick the limbs are on a body shape: thinner on a slim body, thicker on a broad one.
 *
 * @param {number} radius The body's radius (m).
 * @returns {number} Factor on the limb radii.
 */
export const limbThickness = (radius) => clamp(Math.pow((Number(radius) || CAPSULE_RADIUS) / CAPSULE_RADIUS, 0.9), 0.8, 1.3);

/**
 * The torso's radius at a height, from its outline (before TORSO_DEPTH flattens it front to back).
 *
 * @param {Object} shape {radius, length} of the body shape (m).
 * @param {number} y Height from the body's centre (m).
 * @param {number[][]|null} profile Outline as TORSO (default TORSO).
 * @returns {number} Radius (m), 0 above or below the torso.
 */
export const torsoRadiusAt = (shape, y, profile = null) => {
    const points = profile || TORSO;
    const half = shape.length / 2 + shape.radius;
    const t = y / half;
    for (let i = 1; i < points.length; i++) {
        const [r0, y0] = points[i - 1];
        const [r1, y1] = points[i];
        if (t >= y0 && t <= y1) {
            const f = y1 > y0 ? (t - y0) / (y1 - y0) : 0;
            return (r0 + (r1 - r0) * f) * shape.radius;
        }
    }
    return 0;
};

/**
 * Solve one two-bone limb: where the middle joint (elbow or knee) goes.
 *
 * @param {number[]} start [x, y, z] (shoulder or hip).
 * @param {number[]} end [x, y, z] wanted (wrist or ankle).
 * @param {number} upper First bone's length (m).
 * @param {number} fore Second bone's length (m).
 * @param {number[]} pole Direction the middle joint bends towards (any length).
 * @param {number} maxstretch How far the limb may stretch (1: not at all; then it points at the end).
 * @returns {Object} {elbow (the middle joint), wrist (where the second bone ends), stretch (1 when not stretched)}
 */
export const solveArm = (start, end, upper, fore, pole, maxstretch = STRETCH) => {
    const toward = sub(end, start);
    const distance = length(toward);
    const dir = unit(toward);
    const reach = upper + fore;
    // Out of reach: stretch evenly up to maxstretch, then straight towards the end.
    let stretch = 1;
    let a = upper;
    let b = fore;
    if (distance > reach * 0.999) {
        stretch = Math.max(1, Math.min(maxstretch, distance / (reach * 0.999)));
        a *= stretch;
        b *= stretch;
    }
    const d = Math.min(distance, (a + b) * 0.999);
    // Too close (a hand at the shoulder): keep a sensible fold.
    const dd = Math.max(d, Math.abs(a - b) + 1e-3);
    const along = (a * a - b * b + dd * dd) / (2 * dd);
    const across = Math.sqrt(Math.max(0, a * a - along * along));
    // The pole without its part along the limb: the direction the middle joint goes out.
    let side = sub(pole, scale(dir, dot(pole, dir)));
    if (length(side) < 1e-6) {
        side = Math.abs(dir[1]) < 0.9 ? [0, -1, 0] : [1, 0, 0];
        side = sub(side, scale(dir, dot(side, dir)));
    }
    side = unit(side);
    const elbow = add(start, add(scale(dir, along), scale(side, across)));
    const tip = add(elbow, scale(unit(sub(add(start, scale(dir, dd)), elbow)), b));
    return {elbow: elbow, wrist: tip, stretch: stretch};
};

/**
 * A fresh gait state (standing still, nothing measured yet).
 *
 * @returns {Object}
 */
export const newGait = () => ({
    at: null, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, speed: 0, walking: false, weight: 0, phase: 0,
    dir: [0, 0, -1], step: GAIT.stepmin,
});

/**
 * Move the gait on to a new head position.
 *
 * @param {Object} gait State from newGait() (changed in place and returned).
 * @param {number[]} head [x, y, z] head position (m).
 * @param {number} yaw Body yaw (radians).
 * @param {number} at Time (ms).
 * @param {boolean} still No steps (reduced motion, or seated): the gait is measured, the legs stand.
 * @returns {Object} The gait: {speed (m/s, smoothed), walking, weight (0..1, the walk's blend),
 *     phase (radians), dir ([x, 0, z] unit direction of travel in the body's frame), step (m)}
 */
export const stepGait = (gait, head, yaw, at, still = false) => {
    if (gait.at === null || !Number.isFinite(at)) {
        gait.at = at;
        [gait.x, gait.y, gait.z] = head;
        return gait;
    }
    const dt = (at - gait.at) / 1000;
    if (dt < 0) {
        // The clock went back (a caller's own clock restarted): measure from here.
        gait.at = at;
        [gait.x, gait.y, gait.z] = head;
        return gait;
    }
    if (dt === 0) {
        return gait;
    }
    const raw = [(head[0] - gait.x) / dt, (head[1] - gait.y) / dt, (head[2] - gait.z) / dt];
    gait.at = at;
    [gait.x, gait.y, gait.z] = head;
    if (Math.hypot(raw[0], raw[1], raw[2]) > GAIT.teleport || dt > 1) {
        // A teleport, or a long gap: start again standing.
        Object.assign(gait, newGait(), {at: at, x: head[0], y: head[1], z: head[2]});
        return gait;
    }
    const k = 1 - Math.exp(-dt / GAIT.smooth);
    gait.vx += (raw[0] - gait.vx) * k;
    gait.vy += (raw[1] - gait.vy) * k;
    gait.vz += (raw[2] - gait.vz) * k;
    const flat = Math.hypot(gait.vx, gait.vz);
    gait.speed = flat;
    // Mostly vertical: a slide, a lift or flying; the legs hang still.
    const hanging = Math.abs(gait.vy) > GAIT.vertical * Math.max(flat, 0.2);
    gait.walking = flat > (gait.walking ? GAIT.stop : GAIT.start) && !hanging && !still;
    const target = gait.walking ? 1 : 0;
    const rate = dt / GAIT.blend;
    gait.weight = target > gait.weight ? Math.min(target, gait.weight + rate) : Math.max(target, gait.weight - rate);
    if (flat > 0.05) {
        // The direction of travel in the body's frame (the body looks along -Z).
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        gait.dir = [(gait.vx * c - gait.vz * s) / flat, 0, (gait.vx * s + gait.vz * c) / flat];
    }
    if (gait.walking || gait.weight > 0) {
        const speed = Math.max(flat, GAIT.start);
        gait.step = clamp(GAIT.stepmin + GAIT.stepgrow * speed, GAIT.stepmin, GAIT.stepmax);
        // One cycle is two steps.
        const cadence = Math.min(GAIT.cadencemax / 2, speed / (2 * gait.step));
        gait.phase = (gait.phase + dt * cadence * Math.PI * 2) % (Math.PI * 2);
    } else {
        // Standing: the next walk starts with a step from the left foot.
        gait.phase = 0;
    }
    return gait;
};

/**
 * Where a foot is in its step: forward offset along the direction of travel, lift (m) and pitch.
 *
 * @param {Object} gait From stepGait().
 * @param {number} side 0 left, 1 right.
 * @returns {Object} {forward, lift, pitch (radians, toe up positive)}
 */
export const footStep = (gait, side) => {
    const s = gait.phase + (side === 0 ? 0 : Math.PI);
    const w = gait.weight;
    // Forwards through the swing (sin < 0), back along the ground through the stance.
    const swing = Math.max(0, -Math.sin(s));
    return {
        forward: (gait.step / 2) * Math.cos(s) * w,
        // The swing lifts the foot; at the ends of the stride the heel (in front) or the toe (behind)
        // stays down while the ankle rises, so the legs reach without crouching.
        lift: (GAIT.lift * Math.min(1, 0.6 + gait.speed * 0.3) * swing + 0.045 * Math.abs(Math.cos(s))) * w,
        pitch: 0.28 * Math.cos(s) * w * (swing > 0 ? 1 : 0.4),
    };
};

/**
 * How far a hanging arm swings forwards (m) with the walk: against the leg on its side.
 *
 * @param {Object|null} gait From stepGait().
 * @param {number} side 0 left, 1 right.
 * @returns {number} Forward offset (m, along the direction the body looks).
 */
export const armSwing = (gait, side) => {
    if (!gait || !gait.weight) {
        return 0;
    }
    const s = gait.phase + (side === 0 ? 0 : Math.PI);
    return -GAIT.armswing * Math.min(1, 0.5 + gait.speed * 0.4) * Math.cos(s) * gait.weight * -gait.dir[2];
};

/**
 * How far the shoulders turn with the walk (radians about the vertical; the hips turn the other
 * way): the shoulder of the arm that swings forwards goes forwards.
 *
 * @param {Object|null} gait From stepGait().
 * @returns {number} Radians (positive: the right shoulder forwards).
 */
export const walkTwist = (gait) => (gait && gait.weight ? GAIT.twist * Math.cos(gait.phase) * gait.weight : 0);

/**
 * How far the body sinks with the walk (m, negative): lowest at contact, with the feet apart (the
 * legs straight from the hips to the heel in front and the toe behind), at full height as one leg
 * passes the other (the support leg straight under the hips).
 *
 * @param {Object|null} gait From stepGait().
 * @returns {number} Metres (zero or below).
 */
export const walkBob = (gait) => (gait && gait.weight ?
    -GAIT.bob * Math.abs(Math.cos(gait.phase)) * gait.weight : 0);

/**
 * How far the torso leans into the walk (radians, top forwards when walking forwards).
 *
 * @param {Object|null} gait From stepGait().
 * @returns {number} Lean (positive: the top forwards, -Z).
 */
export const walkLean = (gait) => {
    if (!gait || !gait.weight) {
        return 0;
    }
    return Math.min(GAIT.leanmax, GAIT.lean * gait.speed) * gait.weight * -gait.dir[2];
};

/**
 * Where the left shoulder joint is for a body shape, in the torso's frame (x is mirrored for the right).
 *
 * @param {Object} body {radius, length} (m).
 * @param {number} rise Breathing rise (m).
 * @returns {number[]} [x, y, z]
 */
export const shoulderPoint = (body, rise = 0) => {
    const half = body.length / 2 + body.radius;
    return [-body.radius * SHOULDER.out, half * (1 - SHOULDER.down) + rise, 0];
};

/**
 * Where the left hip joint is for a body shape, in the torso's frame (x is mirrored for the right).
 *
 * @param {Object} body {radius, length} (m).
 * @returns {number[]} [x, y, z]
 */
export const hipPoint = (body) => {
    const half = body.length / 2 + body.radius;
    return [-Math.max(HIP_MIN, body.radius * HIP.out), -half * (1 - HIP.up), 0];
};

/**
 * How far the body's centre is above the seat when seated (m): the torso's seat rests on it.
 *
 * @param {Object} body {radius, length} (m).
 * @returns {number}
 */
export const seatLift = (body) => (body.length / 2 + body.radius) * 0.97;

/**
 * How low a hanging arm's wrist is below the shoulder (m), for resting hands.
 *
 * @returns {number}
 */
export const armDrop = () => (ARM.upper + ARM.fore) * 0.93;

/**
 * The longest an arm reaches, shoulder to wrist (m): the upper arm and the forearm in a line.
 *
 * @returns {number}
 */
export const armReach = () => ARM.upper + ARM.fore;

/**
 * Where a resting hand lies on the lap when seated, in the torso's frame (left; x is mirrored).
 *
 * @param {Object} body {radius, length} (m).
 * @returns {number[]} [x, y, z]
 */
export const lapPoint = (body) => {
    const hip = hipPoint(body);
    return [hip[0] * 0.8, hip[1] + LEG.thighradius + 0.03, -LEG.thigh * 0.5];
};

/**
 * Create the upper body of one avatar: the neck and two arms.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} materials {sleeve, skin, accent} MeshStandardMaterial, the caller's; optional per-part
 *     slots override them: neck (default skin), shoulder, upper, elbow, fore (each default sleeve)
 *     and cuff (default accent).
 * @returns {Object} {group, joints, setMaterials(materials), update(state), setVisible(bool), dispose()}
 */
export const createUpperBody = (THREE, materials) => {
    const group = new THREE.Group();
    group.name = 'upperbody';
    const geometries = [];
    const keep = (geometry) => {
        geometries.push(geometry);
        return geometry;
    };
    // Unit pieces, sized per frame: open tubes along +Y (length 1, centred) and balls (radius 1).
    const tube = keep(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true));
    const ball = keep(new THREE.SphereGeometry(1, 14, 10));
    const cufftube = keep(new THREE.CylinderGeometry(1, 1, 1, 12, 1, false));

    let mats = {};
    const mesh = (geometry, name) => {
        const m = new THREE.Mesh(geometry);
        m.name = name;
        m.castShadow = false;
        group.add(m);
        return m;
    };

    const neck = mesh(tube, 'neck');
    const arms = [0, 1].map((side) => {
        const n = side === 0 ? 'left' : 'right';
        return {
            side: side,
            shoulder: mesh(ball, n + 'shoulder'),
            upper: mesh(tube, n + 'upperarm'),
            elbow: mesh(ball, n + 'elbow'),
            fore: mesh(tube, n + 'forearm'),
            cuff: mesh(cufftube, n + 'cuff'),
        };
    });

    const apply = () => {
        neck.material = mats.neck || mats.skin;
        arms.forEach((arm) => {
            arm.shoulder.material = mats.shoulder || mats.upper || mats.sleeve;
            arm.upper.material = mats.upper || mats.sleeve;
            arm.elbow.material = mats.elbow || mats.fore || mats.sleeve;
            arm.fore.material = mats.fore || mats.sleeve;
            arm.cuff.material = mats.cuff || mats.accent;
        });
    };
    const setMaterials = (next) => {
        // The base slots are kept; the per-part ones are replaced each time (a costume taken off).
        const n = next || {};
        mats = {sleeve: n.sleeve || mats.sleeve, skin: n.skin || mats.skin, accent: n.accent || mats.accent,
            neck: n.neck, shoulder: n.shoulder, upper: n.upper, elbow: n.elbow, fore: n.fore, cuff: n.cuff};
        apply();
    };
    setMaterials(materials);

    const up = new THREE.Vector3(0, 1, 0);
    const vec = new THREE.Vector3();

    /**
     * Lay a unit tube (or cuff) from a to b with a radius.
     *
     * @param {Object} piece THREE.Mesh.
     * @param {number[]} a [x, y, z].
     * @param {number[]} b [x, y, z].
     * @param {number} radius (m).
     */
    const lay = (piece, a, b, radius) => {
        const span = sub(b, a);
        const l = length(span);
        piece.visible = l > 1e-4;
        if (!piece.visible) {
            return;
        }
        piece.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
        vec.set(span[0] / l, span[1] / l, span[2] / l);
        piece.quaternion.setFromUnitVectors(up, vec);
        piece.scale.set(radius, l, radius);
    };

    /**
     * Put a ball at a point.
     *
     * @param {Object} piece THREE.Mesh.
     * @param {number[]} at [x, y, z].
     * @param {number} radius (m).
     */
    const place = (piece, at, radius) => {
        piece.position.set(at[0], at[1], at[2]);
        piece.scale.setScalar(radius);
        piece.visible = true;
    };

    // The last solved joints, for clothing that follows the arms.
    const joints = [{}, {}];

    return {
        /** @type {Object} THREE.Group, to add to the avatar's group (room coordinates). */
        group: group,

        /** @type {Object[]} Per arm {shoulder, elbow, wrist} of the last update ([x, y, z] each). */
        joints: joints,

        /**
         * Use other materials (after an appearance change).
         *
         * @param {Object} next {sleeve, skin, accent, neck?, shoulder?, upper?, elbow?, fore?, cuff?}
         */
        setMaterials: setMaterials,

        /**
         * Place the neck and the arms.
         *
         * @param {Object} state {head: [x, y, z] head centre, headradius (m), yaw (radians),
         *     body: {radius, length} (m), centre: [x, y, z] the body's centre, wrists: [left, right]
         *     each [x, y, z] or null, now (ms, NaN for no idle motion), lean (radians, into the walk),
         *     swing: [left, right] forward offsets of hanging arms (m), lap (0..1: hanging hands go
         *     to the lap, seated), tilt (radians, a move's sideways tilt added to the idle one), poles:
         *     [left, right] each [x, y, z] in the body's frame (where the elbow points) or null}
         */
        update(state) {
            const head = state.head;
            const body = state.body;
            const yaw = Number(state.yaw) || 0;
            const lean = Number(state.lean) || 0;
            const centre = state.centre || [head[0], head[1] - body.drop, head[2]];
            const half = body.length / 2 + body.radius;
            const thick = limbThickness(body.radius);
            const idle = bodyIdle(state.now, state.depth, state.sway);
            const tilt = idle.tilt + (Number(state.tilt) || 0);
            const frame = (p) => bodyPoint(centre, yaw, torsoFrame(p, tilt, lean));
            const lap = clamp(Number(state.lap) || 0, 0, 1);

            // Neck: from inside the head down into the top of the body.
            const headradius = Number(state.headradius) || 0.15;
            const necktop = [head[0], head[1] - headradius + NECK.overlap, head[2]];
            lay(neck, frame([0, half - NECK.overlap, 0]), necktop, NECK.radius * thick);

            arms.forEach((arm) => {
                const sign = arm.side === 0 ? -1 : 1;
                const sp = shoulderPoint(body, idle.rise);
                const turn = walkTwist(state.gait || null) * (1 - lap);
                const shoulder = frame([sign * -sp[0] * Math.cos(turn), sp[1], sign * sp[0] * Math.sin(turn)]);
                const given = state.poles ? state.poles[arm.side] : null;
                const local = Array.isArray(given) && given.length === 3 ? given : restPole(arm.side);
                const pole = sub(bodyPoint([0, 0, 0], yaw, local), [0, 0, 0]);
                let wrist = state.wrists ? state.wrists[arm.side] : null;
                if (!Array.isArray(wrist) || wrist.length !== 3 || !wrist.every((v) => Number.isFinite(v))) {
                    // No hand: the arm hangs beside the body, the elbow a little bent, swinging with the
                    // walk; seated, the hand lies on the lap.
                    const forward = state.swing ? Number(state.swing[arm.side]) || 0 : 0;
                    const lp = lapPoint(body);
                    wrist = frame(mix([sign * (Math.abs(sp[0]) + 0.075), sp[1] - armDrop(), -0.02 - forward],
                        [sign * -lp[0], lp[1] + 0.04, lp[2] + 0.06], lap));
                }
                const solved = solveArm(shoulder, wrist, ARM.upper, ARM.fore, pole);
                const stretch = solved.stretch;
                place(arm.shoulder, shoulder, ARM.shoulderradius * thick);
                lay(arm.upper, shoulder, solved.elbow, ARM.upperradius * thick);
                place(arm.elbow, solved.elbow, ARM.elbowradius * thick);
                // The forearm stops a cuff short of the wrist; the cuff covers the join with the hand.
                const forearmdir = unit(sub(solved.wrist, solved.elbow));
                const cuffstart = sub(solved.wrist, scale(forearmdir, ARM.cufflength));
                lay(arm.fore, solved.elbow, cuffstart, ARM.foreradius * thick / Math.sqrt(stretch));
                lay(arm.cuff, cuffstart, solved.wrist, ARM.cuffradius * thick);
                joints[arm.side] = {shoulder: shoulder, elbow: solved.elbow, wrist: solved.wrist};
            });
        },

        /**
         * Show or hide the whole upper body (a model costume brings its own).
         *
         * @param {boolean} visible
         */
        setVisible(visible) {
            group.visible = !!visible;
        },

        /** Free the geometries (the materials are the caller's). */
        dispose() {
            group.removeFromParent();
            geometries.forEach((geometry) => geometry.dispose());
            geometries.length = 0;
        },
    };
};

/**
 * A shoe as geometries, in the foot's frame: the ankle at the origin, the sole at y = -LEG.ankle,
 * the toe towards -Z. A rounded upper and a heel collar over a sole a little wider and longer.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} size {width, height, length, toe, sole} (m), as SHOE.
 * @returns {Object} {upper, collar, sole}: BufferGeometry each
 */
export const shoeGeometry = (THREE, size = SHOE) => {
    const groundy = -LEG.ankle;
    const back = size.length - size.toe;
    const middle = -(size.toe - back) / 2;
    const upper = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    upper.scale(size.width, size.height, size.length / 2);
    upper.translate(0, groundy + size.sole, middle);
    const collar = new THREE.CylinderGeometry(size.width * 0.8, size.width * 0.9, size.height * 0.8, 12, 1, true);
    collar.translate(0, groundy + size.sole + size.height * 0.5, back * 0.1);
    const sole = new THREE.CylinderGeometry(1, 1, size.sole, 16, 1, false);
    sole.scale(size.width * 1.1, 1, size.length / 2 * 1.04);
    sole.translate(0, groundy + size.sole / 2, middle);
    return {upper: upper, collar: collar, sole: sole};
};

/** How far a seated foot stays below the knee at least (m), whatever floor is given: most of a shin, so the knee never rises. */
const FOOT_UNDER_KNEE = LEG.shin * 0.8;

/**
 * Crossed ankles (an idle fidget), at full cross (m, the body's frame): the left ankle over to the right one, a little
 * forwards and up; the right one in a little and back.
 */
const CROSS = Object.freeze({left: Object.freeze([0.17, 0.035, -0.06]), right: Object.freeze([-0.03, 0, 0.03])});

/**
 * Where a seated foot's ankle is: on the floor in front of the seat, or hanging under the knee from a high stool. The
 * feet are planted: measured from the hip without the idle weight shift and without a fidget's shift in the chair
 * (planttilt, plantlean), so breathing, the slow sway and a shuffle move the hips and the knees take it up. With crossed
 * ankles (state.cross) the left goes over the right.
 *
 * @param {Object} state The lower body's update() state.
 * @param {number} side 0 left, 1 right.
 * @param {number[]} at The hip in the torso's frame [x, y, z].
 * @param {number} ground The floor (m).
 * @returns {number[]} [x, y, z]
 */
const seatedFoot = (state, side, at, ground) => {
    const sign = side === 0 ? -1 : 1;
    const yaw = Number(state.yaw) || 0;
    const tilt = state.planttilt === undefined ? Number(state.tilt) || 0 : Number(state.planttilt) || 0;
    const lean = state.plantlean === undefined ? Number(state.lean) || 0 : Number(state.plantlean) || 0;
    const hip = bodyPoint(state.centre, yaw, torsoFrame(at, tilt, lean));
    const knee = bodyPoint(hip, yaw, [sign * SEAT.apart, 0, -LEG.thigh * SEAT.reach]);
    const floor = (state.seat && Number.isFinite(state.seat.ground) ? state.seat.ground : ground) + LEG.ankle;
    // Never above the knee: whatever floor is passed (one at the seat or above it planted the feet in the face), the
    // foot stays a little below the knee, and the shin hangs from it.
    const foot = [knee[0], Math.min(knee[1] - FOOT_UNDER_KNEE, Math.max(floor, knee[1] - LEG.shin * SEAT.drop)), knee[2]];
    const cross = clamp(Number(state.cross) || 0, 0, 1);
    if (!cross) {
        return foot;
    }
    const c = side === 0 ? CROSS.left : CROSS.right;
    const shift = bodyPoint([0, 0, 0], yaw, [c[0] * cross, 0, c[2] * cross]);
    return [foot[0] + shift[0], foot[1] + c[1] * cross, foot[2] + shift[2]];
};

/**
 * Create the lower body of one avatar: hips, two legs with knees and two shoes.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} materials {legs, shoe, sole} MeshStandardMaterial, the caller's; optional per-part
 *     slots: hip, thigh, knee, shin, ankle (each default legs) and collar (default shoe).
 * @returns {Object} {group, joints, setMaterials(materials), setShoe(geometries|null), update(state),
 *     setVisible(bool), dispose()}
 */
export const createLowerBody = (THREE, materials) => {
    const group = new THREE.Group();
    group.name = 'lowerbody';
    const geometries = [];
    const keep = (geometry) => {
        geometries.push(geometry);
        return geometry;
    };
    // Tapered unit tubes (radius 1 at the top, the end's share at the bottom), sized per frame.
    const thightube = keep(new THREE.CylinderGeometry(1, LEG.thighend / LEG.thighradius, 1, 12, 1, true));
    // The shin with a calf: a lathe from the ankle (y -0.5) to the knee (y 0.5), radius 1 at the knee.
    const shintube = keep(new THREE.LatheGeometry(CALF.slice().reverse().map(([h, r]) => new THREE.Vector2(r, 0.5 - h)), 12));
    const ball = keep(new THREE.SphereGeometry(1, 14, 10));
    // A trouser hem: a short flared tube from above the ankle down over the top of the shoe.
    const hemtube = keep(new THREE.CylinderGeometry(1, 1.35, 1, 14, 1, true));
    const defaultshoe = shoeGeometry(THREE);
    Object.values(defaultshoe).forEach(keep);

    let mats = {};
    const mesh = (geometry, name, parent = group) => {
        const m = new THREE.Mesh(geometry);
        m.name = name;
        m.castShadow = false;
        parent.add(m);
        return m;
    };
    const legs = [0, 1].map((side) => {
        const n = side === 0 ? 'left' : 'right';
        const foot = new THREE.Group();
        foot.name = n + 'foot';
        group.add(foot);
        return {
            side: side,
            hip: mesh(ball, n + 'hip'),
            thigh: mesh(thightube, n + 'thigh'),
            knee: mesh(ball, n + 'knee'),
            shin: mesh(shintube, n + 'shin'),
            ankle: mesh(ball, n + 'ankle'),
            hem: mesh(hemtube, n + 'hem'),
            foot: foot,
            shoe: {
                upper: mesh(defaultshoe.upper, n + 'shoeupper', foot),
                collar: mesh(defaultshoe.collar, n + 'shoecollar', foot),
                sole: mesh(defaultshoe.sole, n + 'shoesole', foot),
            },
        };
    });

    const apply = () => {
        legs.forEach((leg) => {
            leg.hip.material = mats.hip || mats.thigh || mats.legs;
            leg.thigh.material = mats.thigh || mats.legs;
            leg.knee.material = mats.knee || mats.shin || mats.legs;
            leg.shin.material = mats.shin || mats.legs;
            leg.ankle.material = mats.ankle || mats.shin || mats.legs;
            leg.hem.material = mats.hem || mats.shin || mats.legs;
            leg.hem.visible = !!mats.hem;
            leg.shoe.upper.material = mats.shoe;
            leg.shoe.collar.material = mats.collar || mats.shoe;
            leg.shoe.sole.material = mats.sole || mats.shoe;
        });
    };
    const setMaterials = (next) => {
        const n = next || {};
        mats = {legs: n.legs || mats.legs, shoe: n.shoe || mats.shoe, sole: n.sole || mats.sole,
            hip: n.hip, thigh: n.thigh, knee: n.knee, shin: n.shin, ankle: n.ankle, collar: n.collar, hem: n.hem};
        apply();
    };
    setMaterials(materials);

    const up = new THREE.Vector3(0, 1, 0);
    const vec = new THREE.Vector3();
    // A tapered tube from a (its wide end) to b.
    const lay = (piece, a, b, radius) => {
        const span = sub(a, b);
        const l = length(span);
        piece.visible = l > 1e-4;
        if (!piece.visible) {
            return;
        }
        piece.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
        vec.set(span[0] / l, span[1] / l, span[2] / l);
        piece.quaternion.setFromUnitVectors(up, vec);
        piece.scale.set(radius, l, radius);
    };
    const place = (piece, at, radius) => {
        piece.position.set(at[0], at[1], at[2]);
        piece.scale.setScalar(radius);
    };
    const joints = [{}, {}];

    return {
        /** @type {Object} THREE.Group, to add to the avatar's group (room coordinates). */
        group: group,

        /** @type {Object[]} Per leg {hip, knee, ankle, yaw, pitch} of the last update. */
        joints: joints,

        /**
         * Use other materials (after an appearance change).
         *
         * @param {Object} next {legs, shoe, sole, hip?, thigh?, knee?, shin?, ankle?, collar?}
         */
        setMaterials: setMaterials,

        /**
         * Wear other shoe geometries (a costume's shoes), or the plain shoes again (null). The
         * geometries are the caller's (not disposed here); a shoe without a collar shows none.
         *
         * @param {Object|null} shoe {upper, collar?, sole} as shoeGeometry() gives
         */
        setShoe(shoe) {
            const g = shoe || defaultshoe;
            legs.forEach((leg) => {
                leg.shoe.upper.geometry = g.upper;
                leg.shoe.collar.geometry = g.collar || defaultshoe.collar;
                leg.shoe.collar.visible = !!g.collar;
                leg.shoe.sole.geometry = g.sole;
            });
        },

        /**
         * Place the legs and the feet.
         *
         * @param {Object} state {centre: [x, y, z] the body's centre, yaw, body: {radius, length},
         *     ground (y of the floor, m), gait (stepGait()) or null, now (ms, NaN for no idle
         *     motion), lean (radians), seat: {weight (0..1), ground (floor under the feet, m)} or null,
         *     tilt (radians, a move's sideways tilt), planttilt and plantlean (radians, the parts of tilt and lean
         *     the seated feet follow; optional, all of them), depth and sway (bodyIdle()), cross (0..1, crossed
         *     ankles when seated), feet: [left, right] each {at: [x, z] (room), lift (m),
         *     pitch (radians, toe up positive; optional, default 0), weight (0..1)} or null: a foot planted
         *     there (a move's step) instead of under the hip, fly (0..1, optional): the legs hang from the hips
         *     together, trailing back, the toes pointing (flyingAnkle())}
         */
        update(state) {
            const centre = state.centre;
            const body = state.body;
            const yaw = Number(state.yaw) || 0;
            const lean = Number(state.lean) || 0;
            const idle = bodyIdle(state.now, state.depth, state.sway);
            const thick = limbThickness(body.radius);
            const gait = state.gait || null;
            const ground = Number(state.ground) || 0;
            const seated = state.seat ? clamp(Number(state.seat.weight) || 0, 0, 1) : 0;
            const fly = seated ? 0 : clamp(Number(state.fly) || 0, 0, 1);
            const hp = hipPoint(body);
            legs.forEach((leg) => {
                const sign = leg.side === 0 ? -1 : 1;
                // The hips follow the torso's tilt and lean.
                const turn = -walkTwist(gait) * (1 - seated);
                const hx = sign * -hp[0] * Math.cos(turn);
                const hz = sign * hp[0] * Math.sin(turn);
                const hip = bodyPoint(centre, yaw, torsoFrame([hx, hp[1], hz], idle.tilt + (Number(state.tilt) || 0), lean));
                const step = gait && !seated ? footStep(gait, leg.side) : {forward: 0, lift: 0, pitch: 0};
                const dir = gait ? gait.dir : [0, 0, -1];
                // Standing: the feet under the hips, a little apart, moved along the direction of travel.
                const fx = sign * (Math.abs(hp[0]) + 0.012) + dir[0] * step.forward;
                // Standing, the ankle sits a little behind the hip (the line from the ear through the
                // shoulder and the hip falls just in front of the ankle).
                const fz = FOOT_BACK + dir[2] * step.forward;
                const standfoot = bodyPoint([centre[0], ground, centre[2]], yaw, [fx, 0, fz]);
                let ankle = [standfoot[0], ground + LEG.ankle + step.lift, standfoot[2]];
                const planted = state.feet ? state.feet[leg.side] : null;
                // A planted foot's own pitch (a move's heel or toe up), blended in with it.
                let footpitch = step.pitch;
                if (planted && Array.isArray(planted.at) && !seated) {
                    const w = clamp(Number(planted.weight) || 0, 0, 1);
                    ankle = mix(ankle, [planted.at[0], ground + LEG.ankle + (Number(planted.lift) || 0), planted.at[1]], w);
                    footpitch += (Number(planted.pitch) || 0) * w;
                }
                if (seated > 0) {
                    ankle = mix(ankle, seatedFoot(state, leg.side, [hx, hp[1], hz], ground), seated);
                }
                if (fly > 0) {
                    const tilted = idle.tilt + (Number(state.tilt) || 0);
                    ankle = mix(ankle, bodyPoint(centre, yaw, torsoFrame(flyingAnkle([hx, hp[1], hz], leg.side), tilted, lean)),
                        fly);
                    // The foot points on along the shin (which trails back by the leg's trail and the body's lean).
                    footpitch = footpitch * (1 - fly) - (FLY_LEGS.point + FLY_LEGS.trail[leg.side] + lean) * fly;
                }
                const kpole = bodyPoint([0, 0, 0], yaw, [sign * -KNEE_POLE[0], seated * 0.6, KNEE_POLE[2]]);
                const solved = solveArm(hip, ankle, LEG.thigh, LEG.shin, kpole, 1);
                place(leg.hip, hip, LEG.hipradius * thick);
                lay(leg.thigh, hip, solved.elbow, LEG.thighradius * thick);
                place(leg.knee, solved.elbow, LEG.kneeradius * thick);
                lay(leg.shin, solved.elbow, solved.wrist, LEG.shinradius * thick);
                leg.hem.visible = !!mats.hem;
                place(leg.ankle, solved.wrist, LEG.shinend * thick * 1.02);
                if (mats.hem) {
                    // From a little above the ankle down along the shin to just over the shoe.
                    const down = unit(sub(solved.wrist, solved.elbow));
                    const top = sub(solved.wrist, scale(down, 0.06));
                    lay(leg.hem, top, add(solved.wrist, scale(down, 0.025)), LEG.shinend * thick * 1.25);
                }
                // The shoe hangs from the ankle (a foot below the reach floats with it), turned with
                // the body, the toe lifting at the heel strike and the heel at the push-off.
                leg.foot.position.set(solved.wrist[0], solved.wrist[1], solved.wrist[2]);
                leg.foot.rotation.set(footpitch, yaw + (leg.side === 0 ? TOE_OUT : -TOE_OUT) * (1 - seated * 0.5), 0, 'YXZ');
                joints[leg.side] = {hip: hip, knee: solved.elbow, ankle: solved.wrist, yaw: yaw, pitch: footpitch};
            });
        },

        /**
         * Show or hide the legs (a model costume brings its own).
         *
         * @param {boolean} visible
         */
        setVisible(visible) {
            group.visible = !!visible;
        },

        /** Free the geometries (the materials are the caller's). */
        dispose() {
            group.removeFromParent();
            geometries.forEach((geometry) => geometry.dispose());
            geometries.length = 0;
        },
    };
};

/**
 * Create the torso that replaces the capsule body: same height and centre as the capsule of that
 * body shape, but shaped: shoulders wider than the waist, a chest, hips and a rounded seat between
 * the legs. The accent colour makes a belt and a collar that sit on the surface.
 *
 * The lathe's texture coordinates run round the body (u: 0 at the back, 0.25 the right side, 0.5
 * the front, 0.75 the left side, seen from the avatar) and up it by height (v: 0 at the bottom, 1 at
 * the top), so a costume can paint its front, buttons and pockets on a canvas.
 *
 * Place its group like the body: at the body's centre, turned by the body's yaw. Parts added to
 * the group follow the breathing, the weight shift and the lean.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} shape {radius, length} of the body shape (m), as BODIES.
 * @param {Object} materials {body, accent, hips (default body)}: the caller's MeshStandardMaterial.
 * @param {Object} options {profile (outline as TORSO), rings (false: no belt and collar), waist (where
 *     the top meets the hips, half body heights; default WAIST)}
 * @returns {Object} {group, bottom (m below the centre), setMaterials(materials), setShape(shape),
 *     update(now, lean, tilt), dispose()}
 */
export const createTorso = (THREE, shape, materials, options = {}) => {
    const group = new THREE.Group();
    group.name = 'torso';
    let mats = Object.assign({}, materials);
    let made = [];
    const api = {group: group, bottom: 0};
    const profile = options.profile || TORSO;

    const build = (spec) => {
        made.forEach((thing) => {
            thing.removeFromParent();
            thing.geometry.dispose();
        });
        made = [];
        const radius = spec.radius;
        const half = spec.length / 2 + spec.radius;
        // Two lathes that meet at the waist: the top in the body's material, the hips in the legwear's.
        const waist = options.waist === undefined ? WAIST : options.waist;
        const split = (below) => {
            const list = [];
            for (let i = 0; i < profile.length; i++) {
                const [r, y] = profile[i];
                if (below ? y <= waist : y >= waist) {
                    list.push([r, y]);
                }
                const next = profile[i + 1];
                if (next && (y - waist) * (next[1] - waist) < 0) {
                    const f = (waist - y) / (next[1] - y);
                    list.push([r + (next[0] - r) * f, waist]);
                }
            }
            return list;
        };
        [['torsobody', split(false)], ['torsohips', split(true)]].forEach(([name, part]) => {
            if (part.length < 2) {
                return;
            }
            const points = part.map(([r, y]) => new THREE.Vector2(r * radius, y * half));
            const geometry = new THREE.LatheGeometry(points, TORSO_SEGMENTS);
            // The texture's v by height over the whole torso, so a painted texture is not stretched where the outline turns.
            const position = geometry.attributes.position;
            const uv = geometry.attributes.uv;
            for (let i = 0; i < uv.count; i++) {
                uv.setY(i, (position.getY(i) / half + 1) / 2);
            }
            uv.needsUpdate = true;
            const mesh = new THREE.Mesh(geometry, name === 'torsobody' ? mats.body : mats.hips || mats.body);
            mesh.name = name;
            mesh.scale.z = TORSO_DEPTH;
            group.add(mesh);
            made.push(mesh);
        });
        if (options.rings !== false) {
            Object.keys(TORSO_RINGS).forEach((name) => {
                const [y, r, tube] = TORSO_RINGS[name];
                const ring = new THREE.Mesh(new THREE.TorusGeometry(r * radius, tube, 8, 28), mats.accent);
                ring.name = 'torso' + name;
                ring.rotation.x = Math.PI / 2;
                ring.position.y = y * half;
                ring.scale.y = TORSO_DEPTH;
                group.add(ring);
                made.push(ring);
            });
        }
        api.bottom = -profile[0][1] * half;
    };
    build(shape);

    api.setMaterials = (next) => {
        mats = Object.assign({}, mats, next || {});
        made.forEach((mesh) => {
            if (mesh.name === 'torsobody') {
                mesh.material = mats.body;
            } else if (mesh.name === 'torsohips') {
                mesh.material = mats.hips || mats.body;
            } else {
                mesh.material = mats.accent;
            }
        });
    };
    api.setShape = (next) => build(next);
    /**
     * The calm idle motion: breathing in the chest and a slow weight shift (the limbs do the same
     * from bodyIdle(), given the same time), and the lean into the walk. Call it each time the body
     * is placed.
     *
     * @param {number} now Time (ms); NaN under reduced motion.
     * @param {number} lean Radians (positive: the top forwards).
     * @param {number} tilt Radians sideways, a move's (added to the idle tilt).
     * @param {number} depth How deep the breathing is (bodyIdle()).
     * @param {number} sway How much of the weight shift (bodyIdle()).
     */
    api.update = (now, lean = 0, tilt = 0, depth = 1, sway = 1) => {
        const idle = bodyIdle(now, depth, sway);
        group.rotation.set(-lean, 0, idle.tilt + (Number(tilt) || 0));
        group.scale.set(1 + idle.chest, 1, 1 + idle.chest);
    };
    api.dispose = () => {
        made.forEach((thing) => {
            thing.removeFromParent();
            thing.geometry.dispose();
        });
        made = [];
        group.removeFromParent();
    };
    return api;
};
