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
 * Each arm and each leg is one mesh swept along its bones every frame (createSweep(), armRings(), legRings()): a round
 * cap at the shoulder or the hip, an outline along the limb (a biceps, a forearm flattening towards the wrist, a calf),
 * the elbow and the knee rounded through their bend, the forearm taking the wrist's roll, and the wrist bending on into
 * the hand's palm. So there are no seams or balls at the joints. Far away (LIMB_LOD) a limb has fewer sides and is swept
 * every other frame; a limb not drawn in the last frame is not swept (only its bounds move).
 *
 * Steps (stepGait()): the receiving side has only the head's synced position over time, so the gait
 * is worked out from it. The horizontal speed, smoothed, starts the walk above GAIT.start and stops
 * it below GAIT.stop (hysteresis: a drift, a turn of the head or a lean does not step), and the walk
 * blends in and out over GAIT.blend seconds. The stride and the cadence follow the speed; the feet
 * step along the direction of travel in the body's frame (forwards, backwards or sideways), and the
 * hanging arms swing against the legs (armStride()). Mostly vertical motion (a pole slide, flying,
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
 * motion (bodyIdle(), torso.update(now)), 4 adds the legs (createLowerBody(), stepGait(), armStride()),
 * sitting, the torso with hips (options profile and rings, torsoRadiusAt()) and per-part materials, 5 the
 * swept arms and legs (createSweep(), one mesh per limb: "leftarm", "rightleg"...; the parts' old names are
 * empty objects at the joints) and the wrist bending into the hand (upper body state hands).
 */
export const AVATAR_BODY_API = 5;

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
const CALF = Object.freeze([[0, 1.0], [0.12, 1.05], [0.3, 1.07], [0.55, 0.9], [0.8, 0.66], [1, 0.6]]);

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

/**
 * The last a plain shoe is made on (lastGeometry()), from the heel (0) to the toe (1): half widths and heights in the
 * shoe's (outlineAt()), and where the heel and the toe begin to round off.
 */
const LAST = Object.freeze({
    width: [[0, 0.66], [0.2, 0.78], [0.45, 0.9], [0.66, 1.0], [0.82, 0.92], [1, 0.7]],
    height: [[0, 0.9], [0.18, 1.0], [0.36, 0.98], [0.55, 0.72], [0.75, 0.5], [1, 0.42]],
    heel: 0.14,
    toe: 0.8,
});

/** The width of the capsule body, the body the limb thicknesses are for (m). */
const CAPSULE_RADIUS = 0.18;

/** How far an arm may stretch to reach a tracked hand (times its own length). */
const STRETCH = 1.4;

/**
 * How near its full reach (a share of it) a limb that may stretch starts to bend less than the distance asks and stretch
 * the rest (solveArm()): the elbow comes onto the line smoothly instead of snapping onto it.
 */
const SOFT_REACH = 0.06;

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

/** How far up the knees' pole turns for legs in front on the floor (kneeup 1: sitting on the floor). */
const KNEE_UP = 2.5;

/**
 * Neck: a bent tube from inside the top of the body to deep inside the head, rebuilt each frame (createUpperBody()).
 * - radius (m, times neckThickness()), and overlap: how deep its foot is in the body (m);
 * - depth and behind: where its top is, in head radii from the head's centre, down and back along the head's axes
 *   taken `follow` of the way from the body's to the head's own, so it bends as the head turns, nods and tilts, and its
 *   top end stays inside the head (no rim, no gap); followed all the way, a bowed head's neck bulged out behind it;
 * - aside: how far the top may be to the side of the foot (m; more is taken back, at most `inside` head radii, so the
 *   top stays in the head): a head rolled one way over a trunk tilted the other drew a long diagonal;
 * - rise and enter: how far the curve goes on up out of the body and on into the head (in its span), so a bowed
 *   head's neck curves at the back instead of meeting the collar at a corner;
 * - stem: how far it first goes straight up along the body's axis from its foot (m: its overlap in the body and 2.5 cm
 *   above the body's top, the height of a collar), at most stemshare of the way up to its top: it bent from its foot,
 *   so a seated trunk's lean put the neck 2 cm behind the body's axis at a collar's top edge and through the back of
 *   the collar (2026-12-15: seen with the tailcoat on a bench);
 * - fold: how much of the most a ring may turn from the one before without folding behind it (the sine of the turn at most
 *   fold times the gap between them over the radius): square to a bend tighter than the neck's radius, the inside of
 *   the bend folded back (dev-docs OPEN-BUG-neck-back-jump-2026-12-15);
 * - thinnest: the least thickness (a slim body's limbs are 0.82, which made the neck a peg);
 * - flare: its outline up from its foot, [distance (m), radius in neck radii], into the slope of the shoulders;
 * - sides and rings (parameters along the curve, 0 the foot, 1 the top, which is closed);
 * - shade: how far its normals turn to the head's down, [at its foot, under the jaw]: it is lit like the jaw and the
 *   underside of the head, not like a wall facing the light (it read paler than the face).
 */
const NECK = Object.freeze({radius: 0.056, overlap: 0.03, depth: 0.55, behind: 0.06, follow: 0.5, thinnest: 0.92,
    aside: 0.03, inside: 0.2, rise: 0.5, enter: 0.3, stem: 0.072, stemshare: 0.6, fold: 0.9,
    flare: [[0, 1.24], [0.01, 1.17], [0.022, 1.08], [0.034, 1.02], [0.046, 1.0]],
    sides: 18, rings: [0, 0.08, 0.16, 0.25, 0.35, 0.45, 0.55, 0.66, 0.78, 0.9, 1], shade: [0.35, 0.95]});

/**
 * How thick the neck is on a body shape: as the limbs, but never thinner than NECK.thinnest.
 *
 * @param {number} radius The body's radius (m).
 * @returns {number}
 */
export const neckThickness = (radius) => Math.max(NECK.thinnest, limbThickness(radius));

/**
 * The neck's radius on a body shape, above its flare (m): what a collar goes round (avatarwardrobe neckBand()).
 *
 * @param {number} radius The body's radius (m).
 * @returns {number}
 */
export const neckRadius = (radius) => NECK.radius * neckThickness(radius);

/**
 * The neck's widest radius where it shows, where it leaves the top of the body (its flare there): what a collar keeps
 * clear of (avatarwardrobe neckBand(), through the kit's neckRadius()).
 *
 * @param {number} radius The body's radius (m).
 * @returns {number}
 */
export const neckOuterRadius = (radius) => neckRadius(radius) * neckFlare(NECK.overlap);

/**
 * The neck's radius at a distance up from its foot (in neck radii).
 *
 * @param {number} d (m).
 * @returns {number}
 */
const neckFlare = (d) => {
    const f = NECK.flare;
    for (let i = 1; i < f.length; i++) {
        if (d < f[i][0]) {
            const t = (d - f[i - 1][0]) / (f[i][0] - f[i - 1][0]);
            return f[i - 1][1] + (f[i][1] - f[i - 1][1]) * Math.max(0, t);
        }
    }
    return f[f.length - 1][1];
};

/**
 * Seated: how far forwards the feet stand from the hips (in thigh lengths), how far apart (m, added
 * each side), and the longest drop below the knee before the feet hang (in shin lengths).
 */
export const SEAT = Object.freeze({reach: 0.95, apart: 0.02, drop: 0.96});

/**
 * The torso's outline, bottom to top, for the lathe: [radius in body radii, height in half body
 * heights from the body's centre]. A seat rounded in under the hips (the thighs come out from under
 * it), the hips at the widest (between the waist and the hips no wider than before, so shirt hems
 * still cover them), a narrower waist, a chest, shoulders wider than the waist and a slope from the
 * shoulders up to the neck (the trapezius) rather than a dome. Above 0.93 it is as it was, so collars
 * and ties sit where they did.
 */
export const TORSO = Object.freeze([
    [0, -0.99], [0.4, -0.982], [0.66, -0.958], [0.84, -0.91], [0.94, -0.83], [0.965, -0.7], [0.948, -0.56],
    [0.905, -0.4], [0.84, -0.2], [0.83, -0.06], [0.88, 0.1], [0.95, 0.3], [1.0, 0.5], [1.015, 0.62], [0.99, 0.72],
    [0.91, 0.81], [0.78, 0.872], [0.63, 0.922], [0.5, 0.955], [0.42, 0.975], [0.22, 0.993], [0, 1.0],
]);

/**
 * Standing, the seat goes in between the thighs, which are as wide as the hips there: what is left of its radius at a height
 * (half body heights from the centre). Round as TORSO has it, it hung before and behind them like a nappy; seated, with the
 * thighs in front, it is round.
 */
const TUCK = Object.freeze([[-1, 0.3], [-0.982, 0.3], [-0.958, 0.44], [-0.91, 0.58], [-0.83, 0.79], [-0.7, 0.96], [-0.56, 1]]);

/** The torso is a little flatter front to back than side to side. */
export const TORSO_DEPTH = 0.82;

/** Lathe segments round the torso. */
const TORSO_SEGMENTS = 40;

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
 * grows with speed, how much shorter a step is on a stair (share), the most steps a second, how far apart the ankles are to
 * either side of the middle line (m at least, and in hip widths), how far the toes turn out (radians), the lean into the walk
 * (radians per m/s, and at most) and how far the hanging arms swing (m).
 */
export const GAIT = Object.freeze({
    start: 0.32,
    stop: 0.14,
    blend: 0.2,
    smooth: 0.14,
    teleport: 8,
    vertical: 1.3,
    stepmin: 0.3,
    stepmax: 0.84,
    stepgrow: 0.3,
    climbs: 0.3,
    cadencemax: 3.1,
    line: Object.freeze([0.063, 0.68]),
    toeout: 0.06,
    twist: 0.07,
    lean: 0.012,
    leanmax: 0.025,
});

/**
 * One who runs (setRunning(): a guide who hurries ahead), from start (m/s) on: longer and quicker steps, the knees softer (sink:
 * how much lower the body is, m), a little lean (the arms: ARMS).
 */
export const RUN = Object.freeze({start: 1.9, blend: 0.35, stepmin: 0.7, stepmax: 1.12, cadencemax: 3.4, sink: 0.045,
    lean: 0.07});

/**
 * What the arms do in a cycle of two steps, walking and running, each [the middle, how far either way] in radians: the upper arm
 * (forwards of hanging down), the elbow's bend, the upper arm away from the body, and the forearm towards the middle (more in
 * front). The forearm follows the upper arm by lag (radians of the cycle), the hand hangs back by trail and its fingers are
 * curled (0..1); turn is how far the chest turns with them, own how much people and their two arms differ (a share).
 */
const ARMS = Object.freeze({
    walk: Object.freeze({upper: [0.02, 0.29], elbow: [0.25, 0.155], out: [0.2, 0], inward: [0, 0.15], lag: 0.6, trail: 0.16,
        curl: 0.4, turn: 0.07}),
    run: Object.freeze({upper: [-0.33, 0.5], elbow: [1.6, 0.17], out: [0.26, -0.02], inward: [0.17, 0.23], lag: 0.35, trail: 0.1,
        curl: 0.62, turn: 0.1}),
    own: 0.09,
});

/**
 * What a foot does in a cycle of two steps, walking and running: how long it is down (share of the cycle), how far in front of
 * the hips it comes down (in steps), how far the toes are up as the heel comes down and the heel is up as the toes leave the
 * floor (radians, for a step of `full` m; less in shorter ones), when in its time on the floor it is flat (shares), and how
 * high it swings over the straight way between (m, and how early).
 */
const FEET = Object.freeze({
    full: 0.7,
    walk: Object.freeze({down: 0.59, ahead: 0.45, heel: 0.3, push: 0.74, flat: Object.freeze([0.25, 0.4]), lift: 0.035, early: 1}),
    run: Object.freeze({down: 0.36, ahead: 0.27, heel: 0.08, push: 0.8, flat: Object.freeze([0.15, 0.45]), lift: 0.2,
        early: 0.75}),
});

/** What the stiff shoe rolls over, before the ankle (m): the heel as it comes down, near its tip as it leaves; and its tip. */
const ROLL = Object.freeze({heel: -0.075, ball: 0.168, tip: 0.178});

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
 * From one value to another by a share.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} [share] 0..1; none given is 0: a gait made elsewhere walks.
 * @returns {number}
 */
const blend = (a, b, share) => (share ? a + (b - a) * share : a);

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
 * @param {number} loose 0..1: the end is where the limb's own bend puts it (strideArm()), so it needs no softening near its reach.
 * @returns {Object} {elbow (the middle joint), wrist (where the second bone ends), stretch (1 when not stretched)}
 */
export const solveArm = (start, end, upper, fore, pole, maxstretch = STRETCH, loose = 0) => {
    const toward = sub(end, start);
    const distance = length(toward);
    const dir = unit(toward);
    const reach = upper + fore;
    // Out of reach: stretch evenly up to maxstretch, then straight towards the end.
    let stretch = 1;
    let a = upper;
    let b = fore;
    const soft = Math.max(1e-4, SOFT_REACH * reach * (1 - loose));
    if (maxstretch > 1 && distance > reach - soft) {
        // Near its full reach the limb bends as for a distance that comes up to its reach only slowly, and stretches by
        // the rest, so its end is still where it is wanted: bent for the very distance, the middle joint went out from
        // the line as the root of what was left of the reach and snapped onto it (a walking arm's elbow jumped 4 cm in a
        // frame as the swing straightened it; tests/js/avatarwalkjerk.test.mjs).
        const bent = reach - soft * Math.exp(-(distance - (reach - soft)) / soft);
        stretch = Math.min(maxstretch, distance / bent);
        a *= stretch;
        b *= stretch;
    } else if (distance > reach * 0.999) {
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
    dir: [0, 0, -1], step: GAIT.stepmin, runs: false, run: 0,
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
        Object.assign(gait, newGait(), {runs: gait.runs, at: at, x: head[0], y: head[1], z: head[2]});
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
    const runs = gait.runs && gait.walking && flat > RUN.start ? 1 : 0;
    gait.run = runs > gait.run ? Math.min(runs, gait.run + dt / RUN.blend) : Math.max(runs, gait.run - dt / RUN.blend);
    if (flat > 0.05) {
        // The direction of travel in the body's frame (the body looks along -Z).
        const c = Math.cos(yaw);
        const s = Math.sin(yaw);
        gait.dir = [(gait.vx * c - gait.vz * s) / flat, 0, (gait.vx * s + gait.vz * c) / flat];
    }
    if (gait.walking || gait.weight > 0) {
        const speed = Math.max(flat, GAIT.start);
        const walked = clamp(GAIT.stepmin + GAIT.stepgrow * speed, GAIT.stepmin, GAIT.stepmax);
        const climbs = 1 - GAIT.climbs * clamp(Math.abs(gait.vy) / speed / 0.5, 0, 1);
        gait.step = blend(walked, clamp(GAIT.stepmin + GAIT.stepgrow * speed, RUN.stepmin, RUN.stepmax), gait.run) * climbs;
        // One cycle is two steps.
        const cadence = Math.min(blend(GAIT.cadencemax, RUN.cadencemax, gait.run) / 2, speed / (2 * gait.step));
        gait.phase = (gait.phase + dt * cadence * Math.PI * 2) % (Math.PI * 2);
    } else {
        // Standing: the next walk starts with a step from the left foot.
        gait.phase = 0;
    }
    return gait;
};

/** @var {Object} Feet on treads: how far (m) over and under the floor at the body, how fast (m/s) one goes to the next. */
const TREADS = Object.freeze({most: 0.45, rate: 2.6});

/**
 * How far over the floor's slope a foot stands on its tread, eased from one tread to the next.
 *
 * @param {Object} leg What it was: over (m), overat (ms); changed.
 * @param {Object} state {treads, gait}
 * @param {number[]} foot [x, y, z] of the foot.
 * @param {number} ground The slope's height under the body (m).
 * @param {number} [off] Not 0: seated or flying, no feet on the floor.
 * @returns {number} m
 */
export const treadOver = (leg, state, foot, ground, off = 0) => {
    const tread = state.treads && !off ? state.treads(foot[0], foot[2]) : null;
    const want = Number.isFinite(tread) ? clamp(tread - ground, -TREADS.most, TREADS.most) : 0;
    const now = state.gait ? state.gait.at : NaN;
    const most = Number.isFinite(now - leg.overat) ? Math.max(0, now - leg.overat) / 1000 * TREADS.rate : Infinity;
    leg.over = (leg.over || 0) + clamp(want - (leg.over || 0), -most, most);
    leg.overat = now;
    return leg.over;
};

/**
 * The ankle of a foot that rolls over a point of its sole, from where it is when the foot is flat.
 *
 * @param {number} over The point, before the ankle (m).
 * @param {number} pitch Radians, toes up positive.
 * @returns {number[]} [forwards, up] m
 */
const rolled = (over, pitch) => {
    const c = Math.cos(pitch);
    const s = Math.sin(pitch);
    return [over - over * c - LEG.ankle * s, LEG.ankle * c - over * s - LEG.ankle];
};

/**
 * A foot on the floor: the heel comes down, it is flat, it rolls over its ball. The floor goes back under the body at its speed.
 *
 * @param {Object} how FEET.walk or FEET.run.
 * @param {number} step The step's length (m).
 * @param {number} roll How much it rolls (0..1).
 * @param {number} u Share of the cycle, from the heel's coming down.
 * @returns {number[]} [forwards, lift, pitch]
 */
const footDown = (how, step, roll, u) => {
    const t = u / how.down;
    const [land, leave] = how.flat;
    const rest = Math.max(0, 1 - t / land);
    const push = Math.max(0, (t - leave) / (1 - leave));
    const pitch = roll * (how.heel * rest * rest - how.push * push * push);
    const [on, up] = rolled(pitch > 0 ? ROLL.heel : ROLL.ball, pitch);
    return [step * (how.ahead - 2 * u) + on, up, pitch];
};

/**
 * From a to b as t goes from 0 to 1, leaving with slope p and arriving with slope q.
 *
 * @param {number} a
 * @param {number} b
 * @param {number} p
 * @param {number} q
 * @param {number} t
 * @returns {number}
 */
const glide = (a, b, p, q, t) => {
    const s = 1 - t;
    return s * s * ((1 + 2 * t) * a + t * p) + t * t * ((3 - 2 * t) * b - s * q);
};

/**
 * A foot in one way of going.
 *
 * @param {Object} how FEET.walk or FEET.run.
 * @param {number} step The step's length (m).
 * @param {number} roll How much it rolls (0..1).
 * @param {number} u Share of the cycle, from the heel's coming down.
 * @returns {number[]} [forwards, lift, pitch]
 */
const footOf = (how, step, roll, u) => {
    if (u < how.down) {
        return footDown(how, step, roll, u);
    }
    // In the air it goes on as it left the floor, and comes down as the floor goes.
    const d = 0.002;
    const air = 1 - how.down;
    const t = (u - how.down) / air;
    const [left, before, comes, after] = [how.down, how.down - d, 0, d].map((v) => footDown(how, step, roll, v));
    const [on, up, pitch] = left.map((v, i) => glide(v, comes[i], (v - before[i]) / d * air, (after[i] - comes[i]) / d * air, t));
    const swing = Math.sin(Math.PI * Math.pow(t, how.early));
    // Never the toes in the floor, nor the heel.
    const least = 0.01 * swing + Math.sin(Math.abs(pitch)) * (pitch < 0 ? ROLL.tip : -ROLL.heel)
        - LEG.ankle * (1 - Math.cos(pitch));
    const height = up + how.lift * swing * swing;
    return [on, least + (height - least + Math.hypot(height - least, 0.012 * swing)) / 2, pitch];
};

/**
 * Where a foot is in its step: forward offset of the ankle along the direction of travel, its lift over a flat foot's (m) and
 * pitch.
 *
 * @param {Object} gait From stepGait().
 * @param {number} side 0 left, 1 right.
 * @returns {Object} {forward, lift, pitch (radians, toe up positive)}
 */
export const footStep = (gait, side) => {
    const turn = gait.phase / (2 * Math.PI) + (side === 0 ? 0 : 0.5);
    const u = turn - Math.floor(turn);
    // Heel first and off the toes only going forwards; to the side or back the foot stays flat.
    const roll = Math.min(1, gait.step / FEET.full) * clamp(-gait.dir[2], 0, 1);
    const walk = footOf(FEET.walk, gait.step, roll, u);
    const [forward, lift, pitch] = gait.run
        ? footOf(FEET.run, gait.step, roll, u).map((v, i) => blend(walk[i], v, gait.run)) : walk;
    return {forward: forward * gait.weight, lift: lift * gait.weight, pitch: pitch * gait.weight};
};

/**
 * How far to the side of the middle line an ankle is: under the hips standing, near the line walking.
 *
 * @param {number} hip How far to the side the hip is (m).
 * @param {Object|null} gait From stepGait().
 * @returns {number} m
 */
const footAside = (hip, gait) => {
    const [least, share] = GAIT.line;
    const stood = hip + 0.012;
    return blend(stood, Math.min(stood, Math.max(least, hip * share)), gait ? gait.weight : 0);
};

/**
 * How far both thighs are in front of the hips: 0 standing and walking (one is behind), 1 seated.
 *
 * @param {Object|null} lower createLowerBody(), or null (a costume without legs of ours)
 * @returns {number}
 */
export const thighsFolded = (lower) => {
    const ahead = (lower ? lower.joints : [{}]).map((leg) => {
        if (!leg.hip || !leg.knee) {
            return 0;
        }
        const along = unit(sub(leg.knee, leg.hip));
        return -(along[0] * Math.sin(leg.yaw) + along[2] * Math.cos(leg.yaw));
    });
    return clamp((Math.min(...ahead) - 0.4) / 0.45, 0, 1);
};

/** How much of its full length a leg that bears the body has at most: the knee is never locked. */
const SOFT_KNEE = 0.995;

/** The most a body sinks as it goes (m), and how much longer a leg may be drawn at the very ends of a stride (share). */
const SINKS = 0.04;
const LEG_GIVES = 1.025;

/** How high the top of a standing body is (m): as high as a head at 1.6 m leaves it. */
const STANDS = 1.412;

/**
 * How long somebody's legs are: as long as the space under the hips when they stand, so that nobody stands with bent knees.
 *
 * @param {Object} body {radius, length} (m).
 * @returns {number} Share of LEG's lengths.
 */
export const legShare = (body) => clamp((STANDS - (body.length / 2 + body.radius) + hipPoint(body)[1] - LEG.ankle)
    / (LEG.thigh + LEG.shin), 0.94, 1);

/**
 * How long a leg is drawn: as long as standing asks for, longer only where the foot is further off.
 *
 * @param {number[]} hip [x, y, z]
 * @param {number[]} ankle [x, y, z]
 * @param {number} share legShare()
 * @returns {number} Share of LEG's lengths.
 */
const legLong = (hip, ankle, share) => {
    const far = length(sub(ankle, hip)) / SOFT_KNEE / (LEG.thigh + LEG.shin);
    // Smoothly the longer of the two: somebody who stands breathes just where they meet.
    return Math.min(LEG_GIVES, (far + share + Math.hypot(far - share, 0.012)) / 2);
};

/**
 * How far the toes turn out, standing or walking.
 *
 * @param {Object|null} gait From stepGait().
 * @returns {number} Radians.
 */
const toesOut = (gait) => blend(TOE_OUT, GAIT.toeout, gait ? gait.weight : 0);

/**
 * How far the body sinks (m) for both feet to be reached: smoothly the most that either leg asks for, a little lower running.
 *
 * @param {Object} gait From stepGait().
 * @param {number} hips How high the hips would be over the floor (m).
 * @param {number[]} over How far each foot's tread is over the floor under the body (m).
 * @returns {number}
 */
export const strideDrop = (gait, hips, over = [0, 0]) => {
    const reach = SOFT_KNEE * (LEG.thigh + LEG.shin);
    const asks = [0, 1].map((side) => {
        const step = footStep(gait, side);
        const flat = Math.min(Math.abs(step.forward - FOOT_BACK), reach * 0.9);
        return hips - Math.sqrt(reach * reach - flat * flat) - LEG.ankle - step.lift - (over[side] || 0);
    });
    // A soft "the greater of them", and never up.
    const soft = 0.01;
    const most = soft * Math.log(1 + Math.exp(asks[0] / soft) + Math.exp(asks[1] / soft));
    // The more they ask for the less of it: the head keeps its height, and the legs give the rest (LEG_GIVES).
    const sinks = most / Math.hypot(1, most / SINKS);
    return blend(sinks, Math.max(sinks, RUN.sink), gait.run) * gait.weight;
};

/**
 * A number from -1 to 1 that is somebody's own: the same each time.
 *
 * @param {number} seed Whose (0..1).
 * @param {number} side 0 left, 1 right.
 * @param {number} trait Which of their traits.
 * @returns {number}
 */
const ownTrait = (seed, side, trait) => {
    const v = Math.sin(((Number(seed) || 0) * 997 + side * 17.3 + trait * 5.7 + 1) * 12.9898) * 43758.5453;
    return (v - Math.floor(v)) * 2 - 1;
};

/**
 * How the arm of one who walks or runs is bent now: the shoulder leads, the forearm and then the hand follow a little later.
 * Against the leg on its own side; larger the faster they go, and a little different for each person and each arm.
 *
 * @param {Object|null} gait From stepGait().
 * @param {number} side 0 left, 1 right.
 * @param {number} seed Whose arm it is (0..1).
 * @returns {Object} {upper (radians: how far the upper arm is in front of hanging down), elbow (how far it is bent), out (the
 *     upper arm away from the body), inward (the forearm towards the middle), trail (how far the hand hangs back in its
 *     swing), curl (the fingers, 0..1), weight (0..1: how much of it there is, standing none)}
 */
export const armStride = (gait, side, seed = 0) => {
    if (!gait || !gait.weight) {
        return {upper: 0, elbow: 0, out: 0, inward: 0, trail: 0, curl: 0, weight: 0};
    }
    const of = (name, k) => blend(ARMS.walk[name][k], ARMS.run[name][k], gait.run);
    const pace = blend(clamp(0.5 + gait.speed * 0.38, 0.5, 1.15), clamp(0.7 + gait.speed * 0.1, 0.8, 1.1), gait.run);
    // Backwards the arms go the other way round, and sideways they hardly swing.
    const size = pace * (1 + ARMS.own * ownTrait(seed, side, 0)) * -gait.dir[2];
    const s = gait.phase + (side === 0 ? 0 : Math.PI);
    const lag = blend(ARMS.walk.lag, ARMS.run.lag, gait.run) * (1 + 0.25 * ownTrait(seed, side, 1));
    const fore = -Math.cos(s - lag) * size;
    return {
        upper: of('upper', 0) - Math.cos(s) * size * of('upper', 1),
        elbow: Math.max(0.05, of('elbow', 0) * (1 + ARMS.own * ownTrait(seed, side, 2)) + fore * of('elbow', 1)),
        out: of('out', 0) + of('out', 1) * -Math.cos(s) * size + 0.015 * ownTrait(seed, side, 3),
        inward: of('inward', 0) + fore * of('inward', 1),
        trail: Math.sin(s - 1.6 * lag) * size * blend(ARMS.walk.trail, ARMS.run.trail, gait.run),
        curl: blend(ARMS.walk.curl, ARMS.run.curl, gait.run) + 0.05 * ownTrait(seed, side, 4),
        // The arms ease into the walk and out of it.
        weight: gait.weight * gait.weight * (3 - 2 * gait.weight),
    };
};

/**
 * Where an arm bent like that has its joints.
 *
 * @param {Object} stride armStride().
 * @param {number} side 0 left, 1 right.
 * @param {Object} body {radius, length} (m).
 * @param {number[]} shoulder [x, y, z] in the body's frame (or the room's, with the yaw).
 * @param {number} yaw The body's yaw (radians).
 * @returns {Object} {elbow, wrist: [x, y, z], pole (where the elbow points), along (unit, the forearm; both in the body's frame)}
 */
export const strideArm = (stride, side, body, shoulder, yaw) => {
    const sign = side === 0 ? -1 : 1;
    // A broad body stands out further beyond the shoulder joint: the arm goes round it.
    const out = stride.out + (body.radius * (1 - SHOULDER.out) - 0.02) / ARM.upper;
    const limb = (angle, aside) => [sign * Math.sin(aside), -Math.cos(aside) * Math.cos(angle), -Math.cos(aside) * Math.sin(angle)];
    const upper = scale(limb(stride.upper, out), ARM.upper);
    const along = limb(stride.upper + stride.elbow, -stride.inward);
    const wrist = add(upper, scale(along, ARM.fore));
    return {elbow: bodyPoint(shoulder, yaw, upper), wrist: bodyPoint(shoulder, yaw, wrist),
        pole: unit(sub(upper, scale(wrist, 0.5))), along: along};
};

/**
 * Where a shoulder joint is now: on the breathing, tilted, leaning torso, turned with the walk.
 *
 * @param {number} side 0 left, 1 right.
 * @param {Object} body {radius, length} (m).
 * @param {Object} at {centre, yaw, lean, tilt, rise (bodyIdle()), turn (shoulderTurn())}
 * @returns {number[]} [x, y, z]
 */
export const shoulderAt = (side, body, at) => {
    const sign = side === 0 ? -1 : 1;
    const sp = shoulderPoint(body, at.rise);
    return bodyPoint(at.centre, at.yaw, torsoFrame([sign * -sp[0] * Math.cos(at.turn), sp[1], sign * sp[0] * Math.sin(at.turn)],
        at.tilt, at.lean));
};

/**
 * How far the chest turns against the hips as the arms swing (radians about the vertical).
 *
 * @param {Object|null} gait From stepGait().
 * @returns {number} Radians (positive: the right shoulder forwards).
 */
export const shoulderTurn = (gait) => (gait && gait.weight ?
    blend(ARMS.walk.turn, ARMS.run.turn, gait.run) * Math.cos(gait.phase) * gait.weight * -gait.dir[2] : 0);

/**
 * How far the shoulders turn with the walk (radians about the vertical; the hips turn the other
 * way): the shoulder of the arm that swings forwards goes forwards.
 *
 * @param {Object|null} gait From stepGait().
 * @returns {number} Radians (positive: the right shoulder forwards).
 */
export const walkTwist = (gait) => (gait && gait.weight ? GAIT.twist * Math.cos(gait.phase) * gait.weight : 0);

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
    return blend(Math.min(GAIT.leanmax, GAIT.lean * gait.speed), RUN.lean, gait.run) * gait.weight * -gait.dir[2];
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
 * Sides round a swept arm (createSweep()): near the camera, and beyond LIMB_LOD.far metres (it comes back to the near
 * mesh inside LIMB_LOD.near, so it does not flicker at the edge). A leg is wider, so it has more (LEG_SIDES).
 */
export const LIMB_SIDES = Object.freeze({near: 20, far: 8});

/** Sides round a swept leg, near and far (as LIMB_SIDES). */
export const LEG_SIDES = Object.freeze({near: 24, far: 10});

/** Distances (m) from the camera where a limb changes to the far mesh, and back (createSweep()). */
export const LIMB_LOD = Object.freeze({far: 7, near: 6});

/** How far (m) a joint may be from where its limb was last swept for the limb to sit a frame out (createSweep()). */
const LIMB_STILL = 0.005;

/**
 * The shape of the swept arm (m, before limbThickness): the shoulder's round cap, the upper arm's outline from the
 * shoulder to above the elbow, how far either side of the elbow and the wrist the bend is rounded, the forearm's outline
 * from below the elbow to the cuff, and the wrist (across the palm, and from its back to the palm side).
 */
const ARM_SHAPE = Object.freeze({
    cap: 0.054,
    upper: [[0, 0.054], [0.5, 0.0485], [1, 0.044]],
    elbow: 0.05,
    elbowmid: 0.0445,
    fore: [[0, 0.045], [0.3, 0.0435], [0.65, 0.039], [1, 0.0345]],
    wristbend: 0.012,
    // The sleeve's end: its band, and the edge standing off the wrist (radius before flattening, m), how far before the
    // wrist it ends, and how thick its edge is.
    cuff: [0.0335, 0.034],
    sleeveend: 0.02,
    edge: 0.0025,
    // The wrist's skin (the narrowest of the forearm, narrower than the hand): across the palm and from its back to the
    // palm side, inside the sleeve, at the bend and where it meets the hand.
    wrist: [0.0262, 0.0182],
    // A raised arm's shoulder: how far up and in it lifts (m, the collar bone).
    lift: [0.028, 0.024],
    // The arm's root inside the torso, so no end of it shows: how far from the shoulder joint (m), how much of the way
    // down rather than in, its radius (a share of the cap's), and how far along the upper arm the shoulder's bend runs.
    root: 0.07,
    rootdown: 0.45,
    rootsize: 0.62,
    rootbend: 0.06,
    // The rings round the shoulder's bend: how far along it, their radius (a share of the cap's), and how much of drop
    // lowers them.
    bend: [[0.3, 0.78, 0.6], [0.6, 0.92, 1], [0.85, 0.99, 0.4]],
    // With the arm hanging, how far the bend lowers (m), so the deltoid follows the shoulder's slope down rather than
    // standing on it as a shelf with a corner at its end (seen from a seated person's eyes).
    drop: 0.02,
    // Where the arm takes the torso's shading (its normals), so the join shows no crease: from inside the torso out to
    // this far from its surface (m), and over which of the arm's rings.
    blend: 0.035,
    blendrings: 7,
    // Wider across the palm than through it, the more towards the wrist: [share along the forearm, rx / r] and ry / r.
    flatx: [[0, 1], [0.5, 1.05], [1, 1.12]],
    flaty: [[0, 1], [0.5, 0.95], [1, 0.86]],
});

/** The upper arm's radius at the elbow end (m, before thickness). */
const UPPER_END = ARM_SHAPE.upper[ARM_SHAPE.upper.length - 1][1];

/**
 * The shape of the swept leg (m, before limbThickness): the hip's round cap, the thigh's outline, how far either side
 * of the knee its bend is rounded and its radius there, and how far into the shoe the leg goes on below the ankle.
 */
const LEG_SHAPE = Object.freeze({
    cap: 0.086,
    thigh: [[0, 0.09], [0.35, 0.082], [0.7, 0.07], [1, 0.061]],
    knee: 0.07,
    kneemid: 0.0585,
    below: 0.022,
    // Front to back over side to side along the shin (the calf deeper than wide, the ankle wider than deep), and how far
    // the calf's ring sits behind the bone (in radii): [share down the shin, depth, back].
    shin: [[0, 1.02, 0], [0.15, 1.1, 0.1], [0.35, 1.14, 0.14], [0.6, 1.0, 0.08], [0.82, 0.86, 0.02], [1, 0.82, 0]],
    // The thigh a little deeper than wide near the hip, and its ring a little forward (the front of the thigh).
    thighdepth: [[0, 1.06, -0.04], [0.5, 1.04, -0.03], [1, 0.96, 0]],
});

/**
 * Points along a two-bone limb with its middle joint rounded: a quadratic curve from f before the joint to f after it,
 * the joint its control point.
 *
 * @param {number[]} a Before the joint.
 * @param {number[]} joint The joint.
 * @param {number[]} b After the joint.
 * @param {number} t 0..1 along the curve.
 * @returns {number[]}
 */
const bend = (a, joint, b, t) => {
    const s = 1 - t;
    return [s * s * a[0] + 2 * s * t * joint[0] + t * t * b[0], s * s * a[1] + 2 * s * t * joint[1] + t * t * b[1],
        s * s * a[2] + 2 * s * t * joint[2] + t * t * b[2]];
};

/**
 * A radius from an outline [[share, radius], ...] at a share along it (linear between the points).
 *
 * @param {number[][]} outline Sorted by share, 0 to 1.
 * @param {number} s Share.
 * @returns {number}
 */
const outlineAt = (outline, s) => {
    for (let i = 1; i < outline.length; i++) {
        if (s <= outline[i][0]) {
            const [s0, r0] = outline[i - 1];
            const [s1, r1] = outline[i];
            return r0 + (r1 - r0) * (s - s0) / Math.max(1e-6, s1 - s0);
        }
    }
    return outline[outline.length - 1][1];
};

/**
 * A rotation of a vector about a unit axis (Rodrigues).
 *
 * @param {number[]} v Vector.
 * @param {number[]} axis Unit axis.
 * @param {number} angle Radians.
 * @returns {number[]}
 */
const turnAbout = (v, axis, angle) => {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const d = dot(axis, v) * (1 - c);
    return [v[0] * c + (axis[1] * v[2] - axis[2] * v[1]) * s + axis[0] * d,
        v[1] * c + (axis[2] * v[0] - axis[0] * v[2]) * s + axis[1] * d,
        v[2] * c + (axis[0] * v[1] - axis[1] * v[0]) * s + axis[2] * d];
};

const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The frames of a limb's rings: each ring's direction along the limb (from its neighbours) and a side direction carried
 * along it without turning (parallel transport) from a reference, then the twist (twist.angle at the last ring, none at
 * twist.from, growing along the way): so a bend never wrings the tube, and the forearm takes the wrist's roll.
 *
 * @param {Object[]} rings Rings with c (centre); t and u are set.
 * @param {number[]} reference A direction across the first ring (any length, not along the limb).
 * @param {Object|null} twist {from (ring index), to (a unit direction the last ring's u should face, either way)} or null.
 */
const ringFrames = (rings, reference, twist) => {
    const n = rings.length;
    for (let i = 0; i < n; i++) {
        const a = rings[Math.max(0, i - 1)].c;
        const b = rings[Math.min(n - 1, i + 1)].c;
        let t = sub(b, a);
        if (length(t) < 1e-7) {
            t = i > 0 ? rings[i - 1].t : [0, -1, 0];
        }
        rings[i].t = unit(t);
    }
    let u = sub(reference, scale(rings[0].t, dot(reference, rings[0].t)));
    if (length(u) < 1e-6) {
        u = Math.abs(rings[0].t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        u = sub(u, scale(rings[0].t, dot(u, rings[0].t)));
    }
    u = unit(u);
    rings.forEach((ring) => {
        u = unit(sub(u, scale(ring.t, dot(u, ring.t))));
        ring.u = u;
    });
    if (!twist || !twist.to) {
        return;
    }
    // The roll that turns the last ring's side onto the wanted one, the shorter way round (an ellipse looks the same
    // turned half a turn).
    const last = rings[n - 1];
    const want = sub(twist.to, scale(last.t, dot(twist.to, last.t)));
    if (length(want) < 1e-6) {
        return;
    }
    const w = unit(want);
    let angle = Math.atan2(dot(cross(last.u, w), last.t), dot(last.u, w));
    if (angle > Math.PI / 2) {
        angle -= Math.PI;
    } else if (angle < -Math.PI / 2) {
        angle += Math.PI;
    }
    const span = Math.max(1, n - 1 - twist.from);
    for (let i = twist.from + 1; i < n; i++) {
        const share = Math.min(1, (i - twist.from) / span);
        rings[i].u = turnAbout(rings[i].u, rings[i].t, angle * share);
    }
};

/** Scratch for blendNormal(). */
const blended = [0, 0, 0];

/**
 * Turn a swept vertex's normal towards the surface it runs into (createSweep() set() blends).
 *
 * @param {Object[]} blends As set()'s.
 * @param {number} ring The vertex's ring.
 * @param {Float32Array} p Positions.
 * @param {Float32Array} nm Normals (changed).
 * @param {number} o The vertex's offset.
 */
const blendNormal = (blends, ring, p, nm, o) => {
    for (let b = 0; b < blends.length; b++) {
        const blend = blends[b];
        if (ring < blend.from || ring > blend.to) {
            continue;
        }
        const w = blend.at(p[o], p[o + 1], p[o + 2], blended);
        if (w > 0) {
            const x = nm[o] * (1 - w) + blended[0] * w;
            const y = nm[o + 1] * (1 - w) + blended[1] * w;
            const z = nm[o + 2] * (1 - w) + blended[2] * w;
            const l = Math.sqrt(x * x + y * y + z * z) || 1;
            nm[o] = x / l;
            nm[o + 1] = y / l;
            nm[o + 2] = z / l;
        }
    }
};

/**
 * One limb as a single mesh, swept along its rings again each frame: no seams at the joints, the bends rounded, any
 * outline along it. The mesh has one material slot per part (the segments of the limb between rings), and parts in
 * the same material next to each other are drawn together. Far from the camera (LIMB_LOD) it changes to a mesh with
 * fewer sides; its bounding sphere follows the limb, so it is culled where it is.
 *
 * @param {Object} THREE three.js namespace.
 * @param {string} name The mesh's name.
 * @param {number[]} parts Per segment (one fewer than the rings), its material slot.
 * @param {number} slots How many material slots.
 * @param {Object} sides {near, far}: sides round the limb near and far (LIMB_SIDES, LEG_SIDES).
 * @returns {Object} {mesh, geometries, setMaterials(list), due(points), bound(points, pad), set(rings), dispose()}
 */
export const createSweep = (THREE, name, parts, slots, sides = LIMB_SIDES) => {
    const count = parts.length + 1;
    const build = (sides) => {
        const geometry = new THREE.BufferGeometry();
        const verts = count * (sides + 1);
        const position = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
        const normal = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
        position.setUsage(THREE.DynamicDrawUsage);
        normal.setUsage(THREE.DynamicDrawUsage);
        const uv = new Float32Array(verts * 2);
        const index = [];
        for (let i = 0; i < count; i++) {
            for (let k = 0; k <= sides; k++) {
                uv[(i * (sides + 1) + k) * 2] = k / sides;
                uv[(i * (sides + 1) + k) * 2 + 1] = i / (count - 1);
                if (i < count - 1 && k < sides) {
                    const a = i * (sides + 1) + k;
                    const c = a + sides + 1;
                    index.push(a, a + 1, c, a + 1, c + 1, c);
                }
            }
        }
        geometry.setAttribute('position', position);
        geometry.setAttribute('normal', normal);
        geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geometry.setIndex(index);
        geometry.boundingSphere = new THREE.Sphere();
        geometry.boundingBox = new THREE.Box3();
        return {geometry: geometry, sides: sides, cos: [], sin: []};
    };
    const near = build(sides.near);
    const far = build(sides.far);
    [near, far].forEach((g) => {
        for (let k = 0; k <= g.sides; k++) {
            g.cos.push(Math.cos(k / g.sides * Math.PI * 2));
            g.sin.push(Math.sin(k / g.sides * Math.PI * 2));
        }
    });
    const mesh = new THREE.Mesh(near.geometry, []);
    mesh.name = name;
    mesh.castShadow = false;
    let current = near;
    let distance = 0;
    // Whether it was drawn since the last sweep (and ever: with no renderer, as in a test, every sweep is made), and a
    // frame count: far away, it is swept every other frame.
    let drawn = false;
    let everdrawn = false;
    let tick = 0;
    // The joints it was last swept through. Its shape is in room coordinates: left out while the body goes on, it stays
    // behind (at two frames a second a walker's legs were half a metre behind the walker, 2026-12-22).
    let swept = null;
    const seen = new THREE.Vector3();
    const eye = new THREE.Vector3();
    mesh.onBeforeRender = (renderer, scene, camera) => {
        seen.copy(current.geometry.boundingSphere.center).applyMatrix4(mesh.matrixWorld);
        distance = seen.distanceTo(eye.setFromMatrixPosition(camera.matrixWorld));
        drawn = true;
        everdrawn = true;
    };
    let materials = [];

    /**
     * Draw the segments: runs of the same material as one group each.
     *
     * @param {Object} g Built geometry.
     */
    const group = (g) => {
        g.geometry.clearGroups();
        const per = g.sides * 6;
        let start = 0;
        for (let i = 1; i <= parts.length; i++) {
            if (i === parts.length || materials[parts[i]] !== materials[parts[start]]) {
                g.geometry.addGroup(start * per, (i - start) * per, parts[start]);
                start = i;
            }
        }
    };

    return {
        /** @type {Object} THREE.Mesh (room coordinates). */
        mesh: mesh,

        /** @type {Object[]} The two geometries, near and far (for counting). */
        geometries: [near.geometry, far.geometry],

        /**
         * Use these materials, one per slot.
         *
         * @param {Object[]} list MeshStandardMaterial per slot.
         */
        setMaterials(list) {
            const changed = list.length !== materials.length || list.some((m, i) => m !== materials[i]);
            if (!changed) {
                return;
            }
            materials = list.slice(0, slots);
            mesh.material = materials;
            group(near);
            group(far);
        },

        /**
         * Whether the limb is to be swept this frame (call once a frame, then set() if so, else bound()): while it keeps
         * still (LIMB_STILL), not when it was not drawn last frame (behind the viewer, culled), nor on every other frame
         * far away. Also picks the near or far mesh.
         *
         * @param {number[][]} points Its joints now [x, y, z], as many each time or it is swept.
         * @returns {boolean}
         */
        due(points) {
            const previous = current;
            if (distance > LIMB_LOD.far) {
                current = far;
            } else if (distance < LIMB_LOD.near) {
                current = near;
            }
            mesh.geometry = current.geometry;
            tick++;
            const still = swept !== null && swept.length === points.length && points.every((c, i) =>
                Math.hypot(c[0] - swept[i][0], c[1] - swept[i][1], c[2] - swept[i][2]) <= LIMB_STILL);
            const skip = still && previous === current && everdrawn && (!drawn || (current === far && tick % 2 === 1));
            drawn = false;
            if (!skip) {
                swept = points.map((c) => c.slice());
            }
            return !skip;
        },

        /**
         * Move only the limb's bounds (a frame it is not swept), so the cull sees where it is.
         *
         * @param {number[][]} points Points along the limb [x, y, z].
         * @param {number} pad How far the surface is from them at most (m).
         */
        bound(points, pad) {
            const box = current.geometry.boundingBox.makeEmpty();
            points.forEach((c) => {
                box.expandByPoint(seen.set(c[0] - pad, c[1] - pad, c[2] - pad));
                box.expandByPoint(seen.set(c[0] + pad, c[1] + pad, c[2] + pad));
            });
            box.getBoundingSphere(current.geometry.boundingSphere);
        },

        /**
         * Sweep the limb through these rings (after due()).
         *
         * @param {Object[]} rings Per ring {c, t, u: [x, y, z] (centre, unit direction along the limb, unit direction
         *     across it), rx (along u), ry (along t × u)}; as many as parts + 1.
         * @param {Object[]} blends Where the limb runs into another surface, so the join shows no crease: per entry
         *     {from, to (ring indices, inclusive), at(x, y, z, out): the share (0..1) of that surface's normal to take
         *     at a point, written to out [x, y, z]} (optional).
         */
        set(rings, blends = null) {
            const g = current;
            const box = g.geometry.boundingBox.makeEmpty();
            const sides = g.sides;
            const p = g.geometry.attributes.position.array;
            const nm = g.geometry.attributes.normal.array;
            let o = 0;
            for (let i = 0; i < count; i++) {
                const ring = rings[i];
                const c = ring.c;
                const t = ring.t;
                const u = ring.u;
                const v0 = t[1] * u[2] - t[2] * u[1];
                const v1 = t[2] * u[0] - t[0] * u[2];
                const v2 = t[0] * u[1] - t[1] * u[0];
                const rx = ring.rx;
                const ry = ring.ry;
                // How fast the radius changes along the limb (from the neighbours), so the normals lean with it.
                const a = rings[i > 0 ? i - 1 : 0];
                const b = rings[i < count - 1 ? i + 1 : count - 1];
                const ds = Math.hypot(b.c[0] - a.c[0], b.c[1] - a.c[1], b.c[2] - a.c[2]);
                const slope = ds > 1e-6 ? clamp((b.rx + b.ry - a.rx - a.ry) / 2 / ds, -8, 8) : 0;
                const ex = ry || 1;
                const ey = rx || 1;
                for (let k = 0; k <= sides; k++) {
                    const cs = g.cos[k];
                    const sn = g.sin[k];
                    const px = cs * rx;
                    const py = sn * ry;
                    p[o] = c[0] + u[0] * px + v0 * py;
                    p[o + 1] = c[1] + u[1] * px + v1 * py;
                    p[o + 2] = c[2] + u[2] * px + v2 * py;
                    // The ellipse's normal in its plane, leaning back along the limb where it widens.
                    const na = cs * ex;
                    const nb = sn * ey;
                    const l = Math.sqrt(na * na + nb * nb) || 1;
                    const nx = (u[0] * na + v0 * nb) / l - t[0] * slope;
                    const ny = (u[1] * na + v1 * nb) / l - t[1] * slope;
                    const nz = (u[2] * na + v2 * nb) / l - t[2] * slope;
                    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
                    nm[o] = nx / nl;
                    nm[o + 1] = ny / nl;
                    nm[o + 2] = nz / nl;
                    if (blends && g === near) {
                        blendNormal(blends, i, p, nm, o);
                    }
                    o += 3;
                }
                const r = rx > ry ? rx : ry;
                box.expandByPoint(seen.set(c[0] - r, c[1] - r, c[2] - r));
                box.expandByPoint(seen.set(c[0] + r, c[1] + r, c[2] + r));
            }
            box.getBoundingSphere(g.geometry.boundingSphere);
            g.geometry.attributes.position.needsUpdate = true;
            g.geometry.attributes.normal.needsUpdate = true;
        },

        /** Free the geometries. */
        dispose() {
            near.geometry.dispose();
            far.geometry.dispose();
        },
    };
};

/**
 * The rings of a swept arm: its root inside the torso bending round the shoulder joint, the upper arm, the rounded
 * elbow, the forearm, the cuff and the wrist bending into the hand. Its segments' material slots are ARM_PARTS.
 *
 * @param {Object} arm {shoulder, elbow, wrist: [x, y, z], thick (limbThickness), stretch (solveArm()), forward: the
 *     body's forward direction, inward: from the shoulder towards the body's middle, up: the body's up (unit), hand:
 *     {centre (where the wrist ends inside the palm), along (into the hand), across
 *     (across the palm), rx, ry} or null}
 * @returns {Object[]} Rings for createSweep().set().
 */
export const armRings = (arm) => {
    const k = arm.thick;
    const {shoulder, elbow, wrist} = arm;
    const rings = [];
    const ring = (c, rx, ry = rx) => rings.push({c: c, rx: rx, ry: ry});
    const du = unit(sub(elbow, shoulder));
    const dv = unit(sub(wrist, elbow));
    const lu = length(sub(elbow, shoulder));
    const lv = length(sub(wrist, elbow));
    const f = Math.min(ARM_SHAPE.elbow * k, lu * 0.3, lv * 0.3);
    const p0 = sub(elbow, scale(du, f));
    const p2 = add(elbow, scale(dv, f));
    // No cap: the arm grows out of a root inside the torso (in towards its middle and down), bending round the shoulder
    // joint (the deltoid over it, the armpit under it) into the upper arm, so no end of it shows in any pose.
    const cap = ARM_SHAPE.cap * k;
    const inward = arm.inward ? unit(add(unit(arm.inward), scale(arm.up || [0, 1, 0], -ARM_SHAPE.rootdown))) :
        scale(du, -1);
    const root = add(shoulder, scale(inward, ARM_SHAPE.root * k));
    const fs = Math.min(ARM_SHAPE.rootbend * k, lu * 0.3);
    const b0 = add(shoulder, scale(du, fs));
    const rootsize = cap * ARM_SHAPE.rootsize;
    ring(add(root, scale(inward, 0.004)), 0);
    ring(root, rootsize);
    // Three rings round the bend (two left a corner in the shoulder's outline), lower as the arm hangs.
    const up = arm.up || [0, 1, 0];
    const drop = ARM_SHAPE.drop * k * Math.max(0, -(du[0] * up[0] + du[1] * up[1] + du[2] * up[2]));
    ARM_SHAPE.bend.forEach(([t, r, w]) => ring(add(bend(root, shoulder, b0, t), scale(up, -drop * w)), cap * r));
    // A stretched arm is thinner all along (not only the forearm: that left a step at the elbow).
    const thin = k / Math.sqrt(arm.stretch || 1);
    ARM_SHAPE.upper.forEach(([s, r]) => ring(mix(b0, p0, s), r * (s === 0 ? k : thin)));
    [0.25, 0.5, 0.75].forEach((t) => {
        const r = t === 0.5 ? ARM_SHAPE.elbowmid : UPPER_END + (ARM_SHAPE.fore[0][1] - UPPER_END) * t;
        ring(bend(p0, elbow, p2, t), r * thin);
    });
    const hand = arm.hand;
    const into = hand ? hand.along : dv;
    const g = Math.min(ARM_SHAPE.wristbend * k, lv * 0.1);
    const cuffstart = sub(wrist, scale(dv, ARM.cufflength));
    const flat = (s) => [outlineAt(ARM_SHAPE.flatx, s), outlineAt(ARM_SHAPE.flaty, s)];
    // The forearm, from below the elbow to the cuff, flattening towards the wrist.
    const forelength = Math.max(1e-6, length(sub(cuffstart, p2)));
    ARM_SHAPE.fore.forEach(([s, r]) => {
        const at = mix(p2, cuffstart, s);
        const share = length(sub(at, p2)) / (forelength + ARM.cufflength);
        const [fx, fy] = flat(share);
        ring(at, r * thin * fx, r * thin * fy);
    });
    // The sleeve's end: its band, then an edge with a thickness standing off the wrist (no edge where the cuff is bare
    // skin, as a short sleeve's), then the narrow wrist bending round into the hand.
    const [cx, cy] = flat(0.93);
    const [wx, wy] = ARM_SHAPE.wrist;
    const end = sub(wrist, scale(dv, ARM_SHAPE.sleeveend));
    if (arm.lip === false) {
        // A bare forearm below a shorter sleeve: the sleeve ends where the forearm does (its edge, the step in to the
        // skin), and the skin narrows on to the wrist.
        ring(add(cuffstart, scale(dv, ARM_SHAPE.edge * 0.6)), wx * k * 1.2 * cx / 1.12, wy * k * 1.2 * cy / 0.86);
        ring(sub(wrist, scale(dv, ARM.cufflength * 0.6)), wx * k * 1.14, wy * k * 1.12);
        ring(end, wx * k * 1.06, wy * k * 1.04);
    } else {
        ring(sub(wrist, scale(dv, ARM.cufflength * 0.55)), ARM_SHAPE.cuff[0] * k * cx, ARM_SHAPE.cuff[0] * k * cy);
        ring(end, ARM_SHAPE.cuff[1] * k * cx, ARM_SHAPE.cuff[1] * k * cy);
        ring(add(end, scale(dv, ARM_SHAPE.edge)), wx * k * 1.02, wy * k * 1.02);
    }
    const q0 = sub(wrist, scale(dv, g));
    const q2 = add(wrist, scale(into, g));
    ring(q0, wx * k, wy * k);
    ring(bend(q0, wrist, q2, 0.5), wx * k * 1.01, wy * k * 0.98);
    ring(q2, wx * k * 1.04, wy * k * 0.93);
    if (hand) {
        ring(hand.centre, hand.rx, hand.ry);
        ring(add(hand.centre, scale(into, 0.004)), 0);
    } else {
        ring(add(q2, scale(into, 0.01)), ARM_SHAPE.wrist[0] * k * 0.7, ARM_SHAPE.wrist[1] * k * 0.7);
        ring(add(q2, scale(into, 0.016)), 0);
    }
    // The forearm's rings take the wrist's roll, none at the elbow, all of it at the hand.
    ringFrames(rings, arm.forward, {from: 11, to: hand ? hand.across : null});
    return rings;
};

/**
 * The material slot of each segment of a swept arm: 0 shoulder, 1 upper, 2 elbow, 3 fore, 4 cuff (the sleeve's band
 * and its edge), 5 wrist (the skin from under the sleeve into the hand).
 */
export const ARM_PARTS = Object.freeze([0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 5]);

/**
 * The rings of a swept leg: the hip's cap, the thigh, the rounded knee, the shin with its calf, and on below the ankle
 * into the shoe. Its segments' material slots are LEG_PARTS.
 *
 * @param {Object} leg {hip, knee, ankle: [x, y, z], thick (limbThickness), forward: the body's forward direction}
 * @returns {Object[]} Rings for createSweep().set().
 */
export const legRings = (leg) => {
    const k = leg.thick;
    const {hip, knee, ankle} = leg;
    const rings = [];
    const ring = (c, r) => rings.push({c: c, rx: r, ry: r});
    const du = unit(sub(knee, hip));
    const dv = unit(sub(ankle, knee));
    const lu = length(sub(knee, hip));
    const lv = length(sub(ankle, knee));
    const f = Math.min(LEG_SHAPE.knee * k, lu * 0.3, lv * 0.3);
    const p0 = sub(knee, scale(du, f));
    const p2 = add(knee, scale(dv, f));
    const cap = LEG_SHAPE.cap * k;
    // [ring, depth, how far back] for shaping after the frames are known.
    const shaped = [];
    [90, 62, 34].forEach((deg) => {
        const a = deg * Math.PI / 180;
        ring(sub(hip, scale(du, cap * Math.sin(a))), cap * Math.cos(a));
    });
    LEG_SHAPE.thigh.forEach(([s, r]) => {
        ring(mix(hip, p0, s), r * k);
        shaped.push([rings.length - 1, outlineAt(LEG_SHAPE.thighdepth.map(([a, d]) => [a, d]), s),
            outlineAt(LEG_SHAPE.thighdepth.map(([a, , b]) => [a, b]), s)]);
    });
    [0.25, 0.5, 0.75].forEach((t) => {
        const r = t === 0.5 ? LEG_SHAPE.kneemid : LEG_SHAPE.thigh[3][1] + (LEG.shinradius - LEG_SHAPE.thigh[3][1]) * t;
        ring(bend(p0, knee, p2, t), r * k);
    });
    // The shin, from the end of the knee's bend to the ankle, in the calf's outline (CALF, by the distance from the knee):
    // the calf deeper than wide and behind the bone, the ankle slim.
    [0, 0.15, 0.35, 0.6, 0.82, 1].forEach((share) => {
        const at = mix(p2, ankle, share);
        ring(at, outlineAt(CALF, length(sub(at, knee)) / Math.max(1e-6, lv)) * LEG.shinradius * k);
        shaped.push([rings.length - 1, outlineAt(LEG_SHAPE.shin.map(([a, d]) => [a, d]), share),
            outlineAt(LEG_SHAPE.shin.map(([a, , b]) => [a, b]), share)]);
    });
    ring(add(ankle, scale(dv, LEG_SHAPE.below)), LEG.shinend * k * 0.9);
    ring(add(ankle, scale(dv, LEG_SHAPE.below + 0.006)), 0);
    ringFrames(rings, leg.forward, null);
    // The u axis faces forwards: rx is the depth (front to back); a ring with back > 0 moves behind the bone.
    shaped.forEach(([i, depth, back]) => {
        const r = rings[i];
        const along = r.rx;
        r.c = sub(r.c, scale(r.u, back * along));
        r.rx = along * depth;
    });
    return rings;
};

/** The material slot of each segment of a swept leg: 0 hip, 1 thigh, 2 knee, 3 shin, 4 ankle. */
export const LEG_PARTS = Object.freeze([0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4]);

/**
 * How far a shoulder lifts (the collar bone) for where its upper arm points: none with the upper arm level or below,
 * all of it with the upper arm straight up.
 *
 * @param {number[]} shoulder [x, y, z].
 * @param {number[]} elbow [x, y, z] (solved without the lift).
 * @param {number[]} up The body's up (unit).
 * @returns {number} 0..1
 */
export const shoulderLift = (shoulder, elbow, up) => {
    const toward = sub(elbow, shoulder);
    const l = length(toward);
    if (l < 1e-6) {
        return 0;
    }
    const t = clamp((dot(toward, up) / l - 0.2) / 0.7, 0, 1);
    return t * t * (3 - 2 * t);
};

/** Samples of the torso's outline over its height (torsoTable()). */
const TORSO_TABLE = 128;

/** The torso's outline sampled per body shape: "radius:length" → {half, r: radii, slope: dr/dy}. */
const torsotables = new Map();

/**
 * The torso's radius and its slope sampled over its height (cached per body shape), for torsoField().
 *
 * @param {Object} body {radius, length} (m).
 * @returns {Object} {half (m), r: number[] (TORSO_TABLE + 1, m), slope: number[] (per sample, dr/dy)}
 */
const torsoTable = (body) => {
    const key = body.radius + ':' + body.length;
    let table = torsotables.get(key);
    if (!table) {
        const half = body.length / 2 + body.radius;
        const step = 2 * half / TORSO_TABLE;
        const r = [];
        for (let i = 0; i <= TORSO_TABLE; i++) {
            r.push(torsoRadiusAt(body, -half + i * step));
        }
        const slope = r.map((v, i) => (r[Math.min(TORSO_TABLE, i + 1)] - r[Math.max(0, i - 1)]) /
            (step * (Math.min(TORSO_TABLE, i + 1) - Math.max(0, i - 1))));
        table = {half: half, r: r, slope: slope};
        torsotables.set(key, table);
    }
    return table;
};

/**
 * The torso's surface as a field for createSweep() blends: at a point (room), its normal there and how much of it to
 * take (all of it at the surface, none from band metres outside it, smoothly between; none deep inside, where nothing
 * is seen).
 *
 * @param {Object} body {radius, length} (m).
 * @param {number[]} centre The body's centre [x, y, z].
 * @param {number} yaw The body's yaw.
 * @param {number} tilt Sideways (radians, as torsoFrame()).
 * @param {number} lean Into the walk (radians, as torsoFrame()).
 * @param {number} band How far out from the surface the blend fades (m).
 * @returns {Function} (x, y, z, out) => share 0..1, the normal written to out.
 */
export const torsoField = (body, centre, yaw, tilt, lean, band) => {
    const table = torsoTable(body);
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    const cl = Math.cos(-lean);
    const sl = Math.sin(-lean);
    return (x, y, z, out) => {
        // Into the torso's frame: the yaw, then the lean and the tilt undone.
        const dx = x - centre[0];
        const dy = y - centre[1];
        const dz = z - centre[2];
        const bx = dx * cy - dz * sy;
        const bz = dx * sy + dz * cy;
        const y1 = dy * cl + bz * sl;
        const lz = -dy * sl + bz * cl;
        const lx = bx * ct + y1 * st;
        const ly = -bx * st + y1 * ct;
        const f = (ly / table.half + 1) / 2 * TORSO_TABLE;
        if (f < 0 || f >= TORSO_TABLE) {
            return 0;
        }
        const i = Math.floor(f);
        const r = table.r[i] + (table.r[i + 1] - table.r[i]) * (f - i);
        if (r < 1e-4) {
            return 0;
        }
        const rz = r * TORSO_DEPTH;
        const g = Math.sqrt((lx / r) * (lx / r) + (lz / rz) * (lz / rz));
        const outside = (g - 1) * Math.min(r, rz);
        // Out of reach, or deep inside the torso (not seen): left as it is.
        if (outside >= band || outside < -band) {
            return 0;
        }
        const slope = table.slope[i];
        // The gradient of (x / r)² + (z / (r D))² with r = r(y).
        let nx = lx / (r * r);
        let ny = -((lx * lx) / (r * r * r) + (lz * lz) / (rz * rz * r)) * slope;
        let nz = lz / (rz * rz);
        // Back out of the torso's frame (tilt, lean, yaw).
        const tx = nx * ct - ny * st;
        const ty = nx * st + ny * ct;
        ny = ty * cl - nz * sl;
        nz = ty * sl + nz * cl;
        nx = tx * cy + nz * sy;
        nz = -tx * sy + nz * cy;
        const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        out[0] = nx / l;
        out[1] = ny / l;
        out[2] = nz / l;
        const t = clamp(1 - outside / band, 0, 1);
        return t * t * (3 - 2 * t);
    };
};

/**
 * The neck's mesh: NECK.sides points round each of NECK.rings, and one in the middle of the top that closes it; the
 * points are written by neckBender().
 *
 * @param {Object} THREE three.js.
 * @returns {Object} THREE.BufferGeometry.
 */
const neckGeometry = (THREE) => {
    const n = NECK.sides;
    const rings = NECK.rings.length;
    const geometry = new THREE.BufferGeometry();
    const count = n * rings + 1;
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const index = [];
    for (let r = 0; r + 1 < rings; r++) {
        for (let s = 0; s < n; s++) {
            const a = r * n + s;
            const b = (r + 1) * n + s;
            const c = r * n + (s + 1) % n;
            const d = (r + 1) * n + (s + 1) % n;
            index.push(a, c, b, c, d, b);
        }
    }
    const top = (rings - 1) * n;
    for (let s = 0; s < n; s++) {
        index.push(count - 1, top + s, top + (s + 1) % n);
    }
    geometry.setIndex(index);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    return geometry;
};

/**
 * A neck on its own, for tests and tools: its mesh (neckGeometry()) and its bender (neckBender()).
 *
 * @param {Object} THREE three.js.
 * @returns {{neck: Object, bend: Object}} The mesh and {place(state)}.
 */
export const createNeck = (THREE) => {
    const neck = new THREE.Mesh(neckGeometry(THREE));
    return {neck: neck, bend: neckBender(THREE, neck)};
};

/**
 * Bends the neck each frame: a cubic curve leaving the body along the body's up and entering the head along the
 * head's own up (from its turn), each ring square to the curve and kept from twisting by the body's side axis.
 *
 * @param {Object} THREE three.js.
 * @param {Object} neck THREE.Mesh with a neckGeometry().
 * @returns {Object} {place(state)}; the mesh's userData gets length (m, foot to top along the curve) and at(d, point,
 *     axis) (where the neck is d m up from its foot along the curve, and its direction there).
 */
const neckBender = (THREE, neck) => {
    const geometry = neck.geometry;
    const pos = geometry.attributes.position;
    const nor = geometry.attributes.normal;
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const n = NECK.sides;
    // The curve: a straight stem from the foot (to stemat of the way along), then a cubic Bézier to the top.
    let curve = null;
    let stemat = 0;
    const turned = (x, y, z) => {
        v.set(x, y, z).applyQuaternion(q);
        return [v.x, v.y, v.z];
    };
    // The curve at t (0 the foot, 1 the top): [point, unit tangent].
    const along = (t) => {
        const c = curve;
        if (t < stemat) {
            const k = t / stemat;
            return [[0, 1, 2].map((i) => c[4][i] + (c[0][i] - c[4][i]) * k), unit(sub(c[0], c[4]))];
        }
        t = stemat < 1 ? (t - stemat) / (1 - stemat) : 1;
        const u = 1 - t;
        const p = [0, 1, 2].map((i) => u * u * u * c[0][i] + 3 * u * u * t * c[1][i] + 3 * u * t * t * c[2][i] +
            t * t * t * c[3][i]);
        const d = [0, 1, 2].map((i) => 3 * u * u * (c[1][i] - c[0][i]) + 6 * u * t * (c[2][i] - c[1][i]) +
            3 * t * t * (c[3][i] - c[2][i]));
        return [p, unit(d)];
    };
    // Lengths along the curve at ARC parameters (the curve's speed varies: it rises fast out of the body).
    const ARC = 24;
    const arc = new Float64Array(ARC + 1);
    neck.userData.length = 0;
    neck.userData.at = (d, point, axis) => {
        let i = 1;
        while (i < ARC && arc[i] < d) {
            i++;
        }
        const t = (i - 1 + clamp((d - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1]), 0, 1)) / ARC;
        const [p, tangent] = along(t);
        point.splice(0, 3, ...p);
        axis.splice(0, 3, ...tangent);
    };
    neck.position.set(0, 0, 0);
    neck.quaternion.set(0, 0, 0, 1);
    neck.scale.set(1, 1, 1);
    return {
        /**
         * Lay the neck.
         *
         * @param {Object} s {foot, up, side (the body's), head (its centre), headradius (m, as drawn), turn ([x, y, z,
         *     w] the head's, or null: upright), radius (m)}
         */
        place(s) {
            q.set(0, 0, 0, 1);
            if (s.turn) {
                q.set(s.turn[0], s.turn[1], s.turn[2], s.turn[3]).normalize();
            }
            const up = unit(s.up);
            const down = unit(add(scale(up, -(1 - NECK.follow)), scale(turned(0, -1, 0), NECK.follow)));
            let top = add(add(s.head, scale(down, NECK.depth * s.headradius)),
                scale(turned(0, 0, 1), NECK.behind * s.headradius));
            const side0 = unit(s.side);
            const aside = dot(sub(top, s.foot), side0);
            const back = Math.min(Math.max(0, Math.abs(aside) - NECK.aside), NECK.inside * s.headradius);
            top = sub(top, scale(side0, Math.sign(aside) * back));
            const span = length(sub(top, s.foot));
            // Straight up first, through a collar; the bend starts above it.
            const stem = Math.max(0, Math.min(NECK.stem, dot(sub(top, s.foot), up) * NECK.stemshare));
            const from = add(s.foot, scale(up, stem));
            const rest = length(sub(top, from));
            const reach = rest * NECK.enter;
            curve = [from, add(from, scale(up, rest * NECK.rise)), add(top, scale(down, reach)), top, s.foot];
            stemat = stem / Math.max(1e-9, stem + rest);
            let prev = curve[0];
            for (let i = 1; i <= ARC; i++) {
                const p = along(i / ARC)[0];
                arc[i] = arc[i - 1] + length(sub(p, prev));
                prev = p;
            }
            neck.userData.length = arc[ARC];
            neck.visible = span > 1e-4;
            // Each ring square to the curve, but turned from the ring before at most as far as the gap between them
            // allows (NECK.fold): turned further, the inside of a bend tighter than the neck's radius folds back behind
            // the ring before (seated back, the back of a wider neck hung down over the collar's top edge). A ring
            // held back catches up further on. The top ring turns freely: it and its cap lie inside the head, where a
            // fold is not seen, square to the curve and clear of the head's surface however far it tips.
            let before = null;
            let beforeat = null;
            NECK.rings.forEach((t, r) => {
                const [p, curveway] = along(t);
                // Its flare by the distance along it from the foot (the curve's parameter is not: the stem is quick).
                const f = t * ARC;
                const j = Math.min(ARC - 1, Math.floor(f));
                const radius = s.radius * neckFlare(arc[j] + (arc[j + 1] - arc[j]) * (f - j));
                let tangent = curveway;
                if (before && r < NECK.rings.length - 1) {
                    const gap = dot(sub(p, beforeat), before);
                    const most = Math.asin(clamp(NECK.fold * gap / radius, 0, 1));
                    const turn = Math.acos(clamp(dot(before, curveway), -1, 1));
                    if (turn > most) {
                        const towards = unit(sub(curveway, scale(before, dot(before, curveway))));
                        tangent = unit(add(scale(before, Math.cos(most)), scale(towards, Math.sin(most))));
                    }
                }
                before = tangent;
                beforeat = p;
                const side = unit(sub(side0, scale(tangent, dot(side0, tangent))));
                const other = cross(tangent, side);
                // Its normals turn to the head's down, more up the neck: under the jaw it is in the jaw's light.
                const w = NECK.shade[0] + (NECK.shade[1] - NECK.shade[0]) * clamp((t - 0.2) / 0.45, 0, 1);
                for (let i = 0; i < n; i++) {
                    const a = 2 * Math.PI * i / n;
                    const out = add(scale(side, Math.cos(a)), scale(other, Math.sin(a)));
                    const k = r * n + i;
                    pos.setXYZ(k, p[0] + out[0] * radius, p[1] + out[1] * radius, p[2] + out[2] * radius);
                    const normal = unit(add(out, scale(down, w)));
                    nor.setXYZ(k, normal[0], normal[1], normal[2]);
                }
            });
            const last = n * NECK.rings.length;
            pos.setXYZ(last, top[0], top[1], top[2]);
            nor.setXYZ(last, -down[0], -down[1], -down[2]);
            pos.needsUpdate = true;
            nor.needsUpdate = true;
            const mid = scale(add(s.foot, top), 0.5);
            geometry.boundingSphere.center.set(mid[0], mid[1], mid[2]);
            geometry.boundingSphere.radius = span * (0.5 + NECK.rise) + s.radius * 1.3;
        },
    };
};

/**
 * Create the upper body of one avatar: the neck and two arms.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} materials {sleeve, skin, accent} MeshStandardMaterial, the caller's; optional per-part
 *     slots override them: neck (default skin), shoulder, upper, elbow, fore (each default sleeve)
 *     and cuff (default accent); left: the same slots for the left arm only, where it is dressed otherwise.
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
    // The neck: a tube whose points are written each frame (placeNeck()), closed at its top. The arms are swept
    // (createSweep()).
    const tube = keep(neckGeometry(THREE));

    let mats = {};
    const mesh = (geometry, name) => {
        const m = new THREE.Mesh(geometry);
        m.name = name;
        m.castShadow = false;
        group.add(m);
        return m;
    };

    const neck = mesh(tube, 'neck');
    const bend = neckBender(THREE, neck);
    // Where each part of the arm is (empty objects, not drawn: the bones as the ball-and-tube arms had them, for
    // whatever follows a joint), and the arm itself, one swept mesh.
    const marker = (name) => {
        const m = new THREE.Object3D();
        m.name = name;
        group.add(m);
        return m;
    };
    const arms = [0, 1].map((side) => {
        const n = side === 0 ? 'left' : 'right';
        const sweep = createSweep(THREE, n + 'arm', ARM_PARTS, 6);
        group.add(sweep.mesh);
        return {
            side: side,
            shoulder: marker(n + 'shoulder'),
            upper: marker(n + 'upperarm'),
            elbow: marker(n + 'elbow'),
            fore: marker(n + 'forearm'),
            cuff: marker(n + 'cuff'),
            sweep: sweep,
            // The hand's material, for the wrist where it bends into the hand (null: the cuff's).
            wrist: null,
        };
    });

    const apply = () => {
        neck.material = mats.neck || mats.skin;
        arms.forEach((arm) => {
            const m = arm.side === 0 && mats.left ? Object.assign({}, mats, mats.left) : mats;
            const cuff = m.cuff || m.accent;
            arm.sweep.setMaterials([m.shoulder || m.upper || m.sleeve, m.upper || m.sleeve,
                m.elbow || m.fore || m.sleeve, m.fore || m.sleeve, cuff, arm.wrist || cuff]);
        });
    };
    const setMaterials = (next) => {
        // The base slots are kept; the per-part ones are replaced each time (a costume taken off).
        const n = next || {};
        mats = {sleeve: n.sleeve || mats.sleeve, skin: n.skin || mats.skin, accent: n.accent || mats.accent,
            neck: n.neck, shoulder: n.shoulder, upper: n.upper, elbow: n.elbow, fore: n.fore, cuff: n.cuff, left: n.left};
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

    /**
     * Sweep an arm's mesh through its solved joints, the wrist bending into the hand it reaches (a hand out of reach: the
     * arm ends in its cuff).
     *
     * @param {Object} arm Arm entry.
     * @param {number[]} shoulder [x, y, z].
     * @param {number[]} wrist Where the wrist was wanted.
     * @param {Object} solved solveArm()'s result.
     * @param {number} thick limbThickness().
     * @param {number} yaw The body's yaw.
     * @param {Object|null} given The hand (update() state hands) or null.
     * @param {Object} frame {inward, up: [x, y, z] (the shoulder's way in to the body's middle, the body's up), torso: a
     *     torsoField()}.
     */
    const sweepArm = (arm, shoulder, wrist, solved, thick, yaw, given, frame) => {
        const hand = given && length(sub(solved.wrist, wrist)) <= 0.01 ? given : null;
        const wristmaterial = hand ? hand.material || null : null;
        if (wristmaterial !== arm.wrist) {
            arm.wrist = wristmaterial;
            apply();
        }
        const points = hand ? [shoulder, solved.elbow, solved.wrist, hand.centre] : [shoulder, solved.elbow, solved.wrist];
        if (arm.sweep.due(points)) {
            // The shoulder takes the torso's shading, and the wrist the palm's where the hand gives its surface.
            const blends = [{from: 1, to: ARM_SHAPE.blendrings, at: frame.torso}];
            if (hand && typeof hand.surface === 'function') {
                blends.push({from: ARM_PARTS.length - 4, to: ARM_PARTS.length - 1, at: hand.surface});
            }
            arm.sweep.set(armRings({shoulder: shoulder, elbow: solved.elbow, wrist: solved.wrist, thick: thick,
                stretch: solved.stretch, forward: bodyPoint([0, 0, 0], yaw, [0, 0, -1]), hand: hand, inward: frame.inward,
                up: frame.up, lip: (mats.cuff || mats.accent) !== mats.skin}), blends);
        } else {
            arm.sweep.bound(points, ARM_SHAPE.cap * thick);
        }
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
         * @param {Object} state {head: [x, y, z] head centre, headcentre: [x, y, z] where the head is drawn (optional:
         *     head; a grown head is lifted), headradius (m, as drawn), headturn: [x, y, z, w] the head's turn (optional:
         *     upright; the neck bends with it), yaw (radians),
         *     body: {radius, length} (m), centre: [x, y, z] the body's centre, wrists: [left, right]
         *     each [x, y, z] or null, now (ms, NaN for no idle motion), lean (radians, into the walk),
         *     gait (stepGait(): arms without a hand swing with it), seed (0..1, whose arms they are), loose: [left, right] 0..1,
         *     how far that hand is where the walk puts it (solveArm()), lap (0..1: hanging hands go to the lap, seated),
         *     tilt (radians, a move's sideways tilt added to the idle one), poles:
         *     [left, right] each [x, y, z] in the body's frame (where the elbow points) or null, hands: [left,
         *     right] each {centre (where the wrist ends inside the palm), along (unit, into the hand), across (unit,
         *     across the palm), rx, ry (m), material (the hand's)} or null: the wrist bends into that hand (optional),
         *     limit: (side, elbow) => that hand turned about its wrist, or null as it is (optional: once the elbow is
         *     solved, the caller may keep the wrist's bend within limits)}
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
            const torso = torsoField(body, centre, yaw, tilt, lean, ARM_SHAPE.blend * thick);

            // Neck: from inside the top of the body, square to it, to deep inside the head, square to the head's down.
            const origin = frame([0, 0, 0]);
            bend.place({foot: frame([0, half - NECK.overlap, 0]), up: sub(frame([0, 1, 0]), origin),
                side: sub(frame([1, 0, 0]), origin), head: state.headcentre || head,
                headradius: Number(state.headradius) || 0.15, turn: state.headturn || null,
                radius: neckRadius(body.radius)});

            arms.forEach((arm) => {
                const sign = arm.side === 0 ? -1 : 1;
                const sp = shoulderPoint(body, idle.rise);
                let shoulder = shoulderAt(arm.side, body, {centre: centre, yaw: yaw, lean: lean, tilt: tilt, rise: idle.rise,
                    turn: shoulderTurn(state.gait || null) * (1 - lap)});
                const given = state.poles ? state.poles[arm.side] : null;
                let local = Array.isArray(given) && given.length === 3 ? given : restPole(arm.side);
                let loose = state.loose ? Number(state.loose[arm.side]) || 0 : 0;
                let wrist = state.wrists ? state.wrists[arm.side] : null;
                if (!Array.isArray(wrist) || wrist.length !== 3 || !wrist.every((v) => Number.isFinite(v))) {
                    // No hand: the arm hangs beside the body, the elbow a little bent, swinging with the
                    // walk; seated, the hand lies on the lap.
                    const lp = lapPoint(body);
                    const stride = armStride(state.gait || null, arm.side, state.seed);
                    const own = strideArm(stride, arm.side, body, shoulder, yaw);
                    loose = stride.weight * (1 - lap);
                    wrist = mix(frame(mix([sign * (Math.abs(sp[0]) + 0.075), sp[1] - armDrop(), -0.02],
                        [sign * -lp[0], lp[1] + 0.04, lp[2] + 0.06], lap)), own.wrist, loose);
                    local = mix(unit(local), own.pole, loose);
                }
                const pole = bodyPoint([0, 0, 0], yaw, local);
                // A raised upper arm lifts its shoulder up and in (the collar bone), so the arm still rises from the torso.
                let solved = solveArm(shoulder, wrist, ARM.upper, ARM.fore, pole, STRETCH, loose);
                const bodyup = sub(frame([0, 1, 0]), frame([0, 0, 0]));
                const inward = sub(frame([0, sp[1], 0]), shoulder);
                const lift = shoulderLift(shoulder, solved.elbow, bodyup);
                if (lift > 0) {
                    const across = length(inward);
                    shoulder = add(shoulder, add(scale(sub(frame([0, 1, 0]), frame([0, 0, 0])), ARM_SHAPE.lift[0] * thick * lift),
                        across > 1e-6 ? scale(inward, ARM_SHAPE.lift[1] * thick * lift / across) : [0, 0, 0]));
                    solved = solveArm(shoulder, wrist, ARM.upper, ARM.fore, pole, STRETCH, loose);
                }
                const stretch = solved.stretch;
                let hand = state.hands ? state.hands[arm.side] || null : null;
                if (hand && typeof state.limit === 'function') {
                    // The caller may turn the hand about the wrist now the elbow is known (its wrist limits).
                    hand = state.limit(arm.side, solved.elbow) || hand;
                }
                sweepArm(arm, shoulder, wrist, solved, thick, yaw, hand, {inward: inward, up: bodyup, torso: torso});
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
            arms.forEach((arm) => arm.sweep.dispose());
        },
    };
};

/**
 * A shoe's upper on a last: from the heel to the toe, narrow at the heel, widest across the ball of the foot, a rounded
 * toe; high round the ankle, the instep sloping down to a low toe box; its sides nearly upright. Open below (on the sole).
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} size {width, height, length, toe} (m), as SHOE.
 * @param {number} base Height of its bottom (the top of the sole).
 * @param {number} back How far the heel is behind the ankle (m).
 * @returns {Object} THREE.BufferGeometry
 */
export const lastGeometry = (THREE, size, base, back) => {
    const along = 18;
    const round = 14;
    const positions = [];
    const index = [];
    for (let i = 0; i <= along; i++) {
        const u = i / along;
        const z = back - u * size.length;
        // The plan (half width) and the height along the foot; both close round at the heel and the toe.
        const w = outlineAt(LAST.width, u);
        const h = outlineAt(LAST.height, u);
        let end = 1;
        if (u < LAST.heel) {
            end = Math.sqrt(Math.max(0, 1 - Math.pow((LAST.heel - u) / LAST.heel, 2)));
        } else if (u > LAST.toe) {
            end = Math.sqrt(Math.max(0, 1 - Math.pow((u - LAST.toe) / (1 - LAST.toe), 2)));
        }
        for (let k = 0; k <= round; k++) {
            const a = Math.PI * k / round;
            const c = Math.cos(a);
            const sn = Math.sin(a);
            // Squarer than an ellipse: upright sides, a flatter top.
            const x = Math.sign(c) * Math.pow(Math.abs(c), 0.7) * w * size.width * end;
            const y = Math.pow(sn, 0.8) * h * size.height * (0.35 + 0.65 * end);
            positions.push(x, base + y, z);
            if (i < along && k < round) {
                const p = i * (round + 1) + k;
                const q = p + round + 1;
                index.push(p, q, p + 1, p + 1, q, q + 1);
            }
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return geometry;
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
    const upper = lastGeometry(THREE, size, groundy + size.sole, back);
    const collar = new THREE.CylinderGeometry(size.width * 0.8, size.width * 0.9, size.height * 0.8, 18, 1, true);
    collar.translate(0, groundy + size.sole + size.height * 0.5, back * 0.1);
    // The sole: its edge rounded into the tread below (not a flat slab seen from below), closed top and bottom.
    const h = size.sole / 2;
    const sole = new THREE.LatheGeometry([[0, -h], [0.86, -h], [0.95, -h * 0.82], [1, -h * 0.4], [1, h * 0.6], [0.96, h],
        [0, h]].map(([r, y]) => new THREE.Vector2(r, y)), 24);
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
 * How far apart (m, beyond the hips; negative: nearer) each knee is of somebody who sits with the knees together.
 *
 * @param {number} radius The body's radius (m).
 * @param {number} thick How thick the limbs are on it (limbThickness()).
 * @returns {number} For a way of sitting's legs (seatedKnee()).
 */
export const kneesTogether = (radius, thick) => LEG.thighradius * thick + 0.004 - Math.max(HIP_MIN, HIP.out * radius) - SEAT.apart;

/**
 * Where a seated knee is, for placing the foot under it and a hand on the thigh: forwards from the hip, level, a little
 * out; a way of sitting (leg) puts it further out (apart, m).
 *
 * @param {number[]} hip The hip [x, y, z] (room).
 * @param {number} yaw The legs' yaw (radians).
 * @param {number} side 0 left, 1 right.
 * @param {Object|null} leg {apart} or null.
 * @returns {number[]} [x, y, z]
 */
export const seatedKnee = (hip, yaw, side, leg = null) => {
    const sign = side === 0 ? -1 : 1;
    const apart = SEAT.apart + clamp(leg ? Number(leg.apart) || 0 : 0, -0.1, 0.1);
    return bodyPoint(hip, yaw, [sign * apart, 0, -LEG.thigh * SEAT.reach]);
};

/**
 * How far a seated foot turns its toe out, from the way of sitting (state.seat.legs), in radians.
 *
 * @param {object} state The lower body's state.
 * @param {number} side 0 left, 1 right.
 * @returns {number}
 */
const seatedToe = (state, side) => {
    const legs = state.seat && Array.isArray(state.seat.legs) ? state.seat.legs : null;
    return legs && legs[side] ? clamp(Number(legs[side].toe) || 0, 0, 0.4) : 0;
};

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
    const yaw = Number(state.yaw) || 0;
    const tilt = state.planttilt === undefined ? Number(state.tilt) || 0 : Number(state.planttilt) || 0;
    const lean = state.plantlean === undefined ? Number(state.lean) || 0 : Number(state.plantlean) || 0;
    const hip = bodyPoint(state.centre, yaw, torsoFrame(at, tilt, lean));
    const leg = state.seat && Array.isArray(state.seat.legs) ? state.seat.legs[side] : null;
    const knee = seatedKnee(hip, yaw, side, leg);
    const floor = (state.seat && Number.isFinite(state.seat.ground) ? state.seat.ground : ground) + LEG.ankle;
    // The way of sitting puts the ankle in front of the knee (a leg stretched out) or behind it (tucked back).
    const ahead = bodyPoint(knee, yaw, [0, 0, -clamp(leg ? Number(leg.foot) || 0 : 0, -0.25, 0.35)]);
    // Never above the knee: whatever floor is passed (one at the seat or above it planted the feet in the face), the
    // foot stays a little below the knee, and the shin hangs from it.
    const foot = [ahead[0], Math.min(knee[1] - FOOT_UNDER_KNEE, Math.max(floor, knee[1] - LEG.shin * SEAT.drop)), ahead[2]];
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
    // The legs are swept (createSweep()). A trouser hem: a short flared tube from above the ankle down over the top of the shoe.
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
    // Where each part of the leg is (empty objects, not drawn, for whatever follows a joint).
    const marker = (name) => {
        const m = new THREE.Object3D();
        m.name = name;
        group.add(m);
        return m;
    };
    const legs = [0, 1].map((side) => {
        const n = side === 0 ? 'left' : 'right';
        const foot = new THREE.Group();
        foot.name = n + 'foot';
        group.add(foot);
        const sweep = createSweep(THREE, n + 'leg', LEG_PARTS, 5, LEG_SIDES);
        group.add(sweep.mesh);
        return {
            side: side,
            sweep: sweep,
            hip: marker(n + 'hip'),
            thigh: marker(n + 'thigh'),
            knee: marker(n + 'knee'),
            shin: marker(n + 'shin'),
            ankle: marker(n + 'ankle'),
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
            leg.sweep.setMaterials([mats.hip || mats.thigh || mats.legs, mats.thigh || mats.legs,
                mats.knee || mats.shin || mats.legs, mats.shin || mats.legs, mats.ankle || mats.shin || mats.legs]);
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

        /** @type {Object[]} Per leg {hip, knee, ankle, yaw, pitch, over (its tread, m)} of the last update. */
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
         *     ground (y of the floor, m), treads ((x, z) → the height drawn there or null; optional, on a stair),
         *     gait (stepGait()) or null, now (ms, NaN for no idle motion), lean (radians),
         *     seat: {weight (0..1), ground (floor under the feet, m), legs (optional: [left, right]
         *     each {apart, foot, toe}, a way of sitting: seatedKnee(), seatedFoot())} or null,
         *     tilt (radians, a move's sideways tilt), planttilt and plantlean (radians, the parts of tilt and lean
         *     the seated feet follow; optional, all of them), depth and sway (bodyIdle()), cross (0..1, crossed
         *     ankles when seated), feet: [left, right] each {at: [x, z] (room), lift (m),
         *     pitch (radians, toe up positive; optional, default 0), weight (0..1)} or null: a foot planted
         *     there (a move's step) instead of under the hip, kneeup (0..1, optional): the knees bend upwards (an action's
         *     legs in front on the floor), fly (0..1, optional): the legs hang from the hips
         *     together, trailing back, the toes pointing (flyingAnkle()), base ([x, z], optional): the place the standing
         *     feet are under when it is not the body's centre (a bend)}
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
            const kneeup = seated ? 0 : clamp(Number(state.kneeup) || 0, 0, 1);
            const hp = hipPoint(body);
            const share = legShare(body);
            const steps = seated ? null : gait;
            const base = state.base || [centre[0], centre[2]];
            legs.forEach((leg) => {
                const sign = leg.side === 0 ? -1 : 1;
                // The hips follow the torso's tilt and lean.
                const turn = -walkTwist(gait) * (1 - seated);
                const hx = sign * -hp[0] * Math.cos(turn);
                const hz = sign * hp[0] * Math.sin(turn);
                const hip = bodyPoint(centre, yaw, torsoFrame([hx, hp[1], hz], idle.tilt + (Number(state.tilt) || 0), lean));
                const step = steps ? footStep(steps, leg.side) : {forward: 0, lift: 0, pitch: 0};
                const dir = gait ? gait.dir : [0, 0, -1];
                // Standing: the feet under the hips, a little apart, moved along the direction of travel.
                const fx = sign * footAside(Math.abs(hp[0]), steps) + dir[0] * step.forward;
                // Standing, the ankle sits a little behind the hip (the line from the ear through the
                // shoulder and the hip falls just in front of the ankle).
                const fz = FOOT_BACK + dir[2] * step.forward;
                const standfoot = bodyPoint([base[0], ground, base[1]], yaw, [fx, 0, fz]);
                const over = treadOver(leg, state, standfoot, ground, seated + fly);
                let ankle = [standfoot[0], ground + over + LEG.ankle + step.lift, standfoot[2]];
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
                // Seated, or sitting on the floor with the legs in front (kneeup, an action's), the knees bend upwards.
                const kpole = bodyPoint([0, 0, 0], yaw, [sign * -KNEE_POLE[0], seated * 0.6 + kneeup * KNEE_UP, KNEE_POLE[2]]);
                const long = blend(legLong(hip, ankle, share), 1, Math.max(seated, fly, kneeup));
                const solved = solveArm(hip, ankle, LEG.thigh * long, LEG.shin * long, kpole, 1);
                place(leg.hip, hip, LEG.hipradius * thick);
                lay(leg.thigh, hip, solved.elbow, LEG.thighradius * thick);
                place(leg.knee, solved.elbow, LEG.kneeradius * thick);
                lay(leg.shin, solved.elbow, solved.wrist, LEG.shinradius * thick);
                const points = [hip, solved.elbow, solved.wrist];
                if (leg.sweep.due(points)) {
                    leg.sweep.set(legRings({hip: hip, knee: solved.elbow, ankle: solved.wrist, thick: thick,
                        forward: bodyPoint([0, 0, 0], yaw, [0, 0, -1])}));
                } else {
                    leg.sweep.bound(points, LEG_SHAPE.cap * thick);
                }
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
                // Seated, a way of sitting may turn a toe further out.
                const toe = toesOut(steps) * (1 - seated * 0.5) + seatedToe(state, leg.side) * seated;
                leg.foot.rotation.set(footpitch, yaw + (leg.side === 0 ? toe : -toe), 0, 'YXZ');
                joints[leg.side] = {hip: hip, knee: solved.elbow, ankle: solved.wrist, yaw: yaw, pitch: footpitch, over: over};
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
            legs.forEach((leg) => leg.sweep.dispose());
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

    let seat = null;

    /**
     * Give the seat its shape: tucked in between the thighs, or round.
     *
     * @param {number} folded How far both thighs are in front (0 standing, 1 seated).
     */
    const tuck = (folded) => {
        if (!seat || Math.abs(folded - seat.folded) < 0.02 && folded !== 0 && folded !== 1 || folded === seat.folded) {
            return;
        }
        seat.folded = folded;
        const {geometry, half, round, normals} = seat;
        const {position, normal} = geometry.attributes;
        for (let i = 0; i < position.count; i++) {
            const [x, y, z] = [0, 1, 2].map((k) => round[i * 3 + k]);
            const height = y / half;
            const share = blend(outlineAt(TUCK, height), 1, folded);
            position.setXYZ(i, x * share, y, z * share);
            // Between the legs the trousers catch the light as the thighs do, not like the underside of a bowl.
            const keeps = blend(clamp((height + 0.8) / 0.25, 0, 1), 1, folded);
            const [nx, ny, nz] = [0, 1, 2].map((k) => normals[i * 3 + k]);
            const level = Math.hypot(nx, nz);
            const up = level > 1e-3 ? ny * keeps : ny;
            const flat = level > 1e-3 ? Math.sqrt(Math.max(0, 1 - up * up)) / level : 1;
            normal.setXYZ(i, nx * flat, up, nz * flat);
        }
        position.needsUpdate = true;
        normal.needsUpdate = true;
    };

    const build = (spec) => {
        seat = null;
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
            if (name === 'torsohips') {
                seat = {geometry: geometry, half: half, round: position.array.slice(),
                    normals: geometry.attributes.normal.array.slice(), folded: 1};
            }
        });
        tuck(0);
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
     * @param {number} folded How far both thighs are in front (thighsFolded()).
     * @param {number} turn How far the chest turns with the arms (shoulderTurn()).
     */
    api.update = (now, lean = 0, tilt = 0, depth = 1, sway = 1, folded = 0, turn = 0) => {
        tuck(folded);
        const idle = bodyIdle(now, depth, sway);
        group.rotation.set(-lean, turn, idle.tilt + (Number(tilt) || 0));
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
