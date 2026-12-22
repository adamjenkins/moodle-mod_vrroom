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
 * Motion of an avatar with no person behind it (a scripted character): named gestures, a talking
 * loop, an idle that is alive, and looking at a point. Pure functions of time: the avatar builder
 * (live/avatarmodel-lazy) asks them for the frame it draws and blends the answer over its resting pose.
 *
 * Positions are in the body's frame (the avatar looks along -Z; its left is -X),
 * metres from the body's centre; side 0 is the left hand, 1 the right.
 *
 * @module     vrroomruntime_builtin/live/avatarmotion-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The gestures a character can play, and how long each lasts (ms). */
export const GESTURES = Object.freeze({
    wave: 2000,
    point: 1800,
    nod: 1100,
    shake: 1300,
    shrug: 1300,
    beckon: 2000,
    handover: 1800,
});

/** How long a gesture blends in and out (ms). */
const BLEND_MS = 280;

/**
 * Pointing something out to a listener (a point with options.listener), step by step (ms): the arm goes out and the head
 * and eyes go to the target with it (out), a look at the target (look), the head and eyes come slowly back to the
 * listener, the eyes a little ahead (back, lead), the character looks at them, still pointing (hold), and the arm comes
 * down (down; also how long a point takes to end early). The owner, 2026-12-22: "I'd like him to slowly bring his head
 * back to the user, and then a few seconds after that, maybe lower his arm." To make a step longer, change it here.
 */
export const POINT_OUT = Object.freeze({out: BLEND_MS, look: 1000, back: 1200, hold: 2500, down: 700, lead: 150});

/** How long a gesture given up for another, or a look let go, takes to fade (ms); a point takes POINT_OUT.down. */
export const LET_GO_MS = 450;

/** The furthest the head turns from the body to look at something (radians: yaw, up, down). */
const LOOK = Object.freeze({yaw: 1.15, up: 0.45, down: 0.6, shoulders: 0.3});

/**
 * Smooth step 0..1.
 *
 * @param {number} t 0..1
 * @returns {number}
 */
const smooth = (t) => {
    const x = Math.min(1, Math.max(0, t));
    return x * x * (3 - 2 * x);
};

/**
 * How much of a gesture is showing at a time into it (blends in and out).
 *
 * @param {number} elapsed ms since it started.
 * @param {number} duration ms it lasts.
 * @returns {number} 0..1
 */
export const gestureWeight = (elapsed, duration) => {
    if (!(elapsed >= 0) || elapsed >= duration) {
        return 0;
    }
    return Math.min(smooth(elapsed / BLEND_MS), smooth((duration - elapsed) / BLEND_MS));
};

/**
 * How far behind the side of the body a pointing arm goes (the direction's share backwards: 30°), and how much it is raised
 * there (the direction's share upwards), so that it shows over the shoulder.
 */
const POINT_BACK = Object.freeze({most: 0.5, raise: 0.16});

/**
 * How long a gesture lasts.
 *
 * @param {string} name Gesture name (GESTURES).
 * @param {Object} options As gestureFrame().
 * @returns {number} ms; 0 for an unknown name.
 */
export const gestureLength = (name, options = {}) => (name === 'point' && options.listener ?
    POINT_OUT.out + POINT_OUT.look + POINT_OUT.back + POINT_OUT.hold + POINT_OUT.down : GESTURES[name] || 0);

/**
 * How far a point has the arm, the head and the eyes on its target at a time into it. To a listener they go their own
 * ways (POINT_OUT); otherwise all three go and come back together.
 *
 * @param {number} elapsed ms since it started.
 * @param {boolean} listener Whether it points something out to someone.
 * @returns {Object} {arm, head, eyes} 0..1 each, held (whether the arm is still out, not coming down yet)
 */
export const pointSteps = (elapsed, listener) => {
    const length = gestureLength('point', {listener: listener});
    if (!listener) {
        const weight = gestureWeight(elapsed, length);
        return {arm: weight, head: weight, eyes: weight > 0.5 ? 1 : 0, held: elapsed < length};
    }
    if (!(elapsed >= 0) || elapsed >= length) {
        return {arm: 0, head: 0, eyes: 0, held: false};
    }
    const out = smooth(elapsed / POINT_OUT.out);
    const turn = POINT_OUT.out + POINT_OUT.look;
    return {
        arm: Math.min(out, smooth((length - elapsed) / POINT_OUT.down)),
        head: out * (1 - smooth((elapsed - turn) / POINT_OUT.back)),
        eyes: (out > 0.5 ? 1 : 0) * (1 - smooth((elapsed - turn + POINT_OUT.lead) / POINT_OUT.back)),
        held: elapsed < length - POINT_OUT.down,
    };
};

/**
 * How much of a gesture given up, or a look let go, is left.
 *
 * @param {number} since ms since it was let go.
 * @param {number} over ms it takes.
 * @returns {number} 1..0
 */
export const letGoWeight = (since, over) => 1 - smooth(since / over);

/**
 * The small sway of the head of a character that holds still while someone looks at it (so it is alive, not frozen).
 *
 * @param {number} now ms.
 * @param {number} seed 0..1.
 * @returns {Object} {yaw, pitch} radians.
 */
export const listenSway = (now, seed = 0) => {
    const s = now / 1000;
    return {yaw: 0.035 * Math.sin(s * 0.9 + seed * 6), pitch: 0.02 * Math.sin(s * 1.3 + seed * 4)};
};

/**
 * The point gesture's arm and head, at full weight.
 *
 * @param {Object} frame The gesture's frame (changed).
 * @param {Object} options As gestureFrame().
 */
const pointFrame = (frame, options) => {
    // The arm on the target's side out towards it, the index finger pointing: the hand stays clear of the body.
    const target = options.target || [0.4, 0.25, -1];
    const near = target[0] < 0 ? 0 : 1;
    const side = options.side === 0 || options.side === 1 ? options.side : near;
    const right = options.shoulder || [0.15, 0.25, 0];
    const shoulder = side === 0 ? [-Math.abs(right[0]), right[1], right[2]] : right;
    const d = [target[0] - shoulder[0], target[1] - shoulder[1], target[2] - shoulder[2]];
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    // Not behind the body: a target behind is pointed at from the side, the arm out as far as it is held back.
    const dir = [d[0] / l, d[1] / l, Math.min(POINT_BACK.most, d[2] / l)];
    if (dir[2] > 0) {
        dir[1] = Math.min(0.7, dir[1] + POINT_BACK.raise * dir[2] / POINT_BACK.most);
    }
    if (d[2] / l > POINT_BACK.most) {
        dir[0] = (side === 0 ? -1 : 1) * Math.sqrt(Math.max(0, 1 - dir[1] * dir[1] - dir[2] * dir[2]));
    }
    const k = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    const reach = 0.46 / k;
    frame.hands[side] = {wrist: [shoulder[0] + dir[0] * reach, shoulder[1] + dir[1] * reach, shoulder[2] + dir[2] * reach],
        up: 0, forward: 1, grip: 0, point: 1};
    frame.head.yaw = Math.atan2(-dir[0], -dir[2]) * 0.6;
};

/**
 * A frame of a gesture.
 *
 * @param {string} name Gesture name (GESTURES).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {target: [x, y, z] in the body's frame (point), shoulder: [x, y, z] of the
 *     right shoulder in the body's frame, side: the arm that points (0 left, 1 right; else the target's side),
 *     listener: whether a point is made to someone (POINT_OUT)}
 * @returns {Object} {weight (0..1), hands: [left, right] each {wrist [x, y, z], up (fingers up 0..1),
 *     forward (fingers forward 0..1), grip (0..1), point (0..1)} or null, head: {yaw, pitch, roll}}
 */
export const gestureFrame = (name, elapsed, options = {}) => {
    const weight = name === 'point' ? pointSteps(elapsed, !!options.listener).arm :
        gestureWeight(elapsed, GESTURES[name] || 0);
    const s = elapsed / 1000;
    const frame = {weight: weight, hands: [null, null], head: {yaw: 0, pitch: 0, roll: 0}};
    if (!weight) {
        return frame;
    }
    if (name === 'wave') {
        // The right arm raised to the side, the forearm rocking about the elbow (MOVES' wave arm).
        frame.hands[1] = waveArm(options.shoulder || [0.15, 0.28, 0], s);
        frame.head.roll = -0.07;
    } else if (name === 'point') {
        pointFrame(frame, options);
    } else if (name === 'nod') {
        frame.head.pitch = -0.22 * Math.abs(Math.sin(s * Math.PI * 2.4));
    } else if (name === 'shake') {
        frame.head.yaw = 0.3 * Math.sin(s * Math.PI * 3.2);
    } else if (name === 'shrug') {
        // Both hands out to the sides, palms up, the head tilted.
        [0, 1].forEach((side) => {
            const sign = side === 0 ? -1 : 1;
            frame.hands[side] = {wrist: [sign * 0.32, -0.05, -0.14], up: 0, forward: 1, grip: 0, point: 0};
        });
        frame.head.roll = 0.12;
        frame.head.pitch = -0.05;
    } else if (name === 'beckon') {
        // The right forearm forwards, the fingers curling towards the body.
        frame.hands[1] = {wrist: [0.17, 0.06, -0.3], up: 0.4, forward: 0.6, grip: 0.5 + 0.5 * Math.sin(s * Math.PI * 4),
            point: 0};
    } else if (name === 'handover') {
        // Both hands forwards at chest height, offering something.
        [0, 1].forEach((side) => {
            const sign = side === 0 ? -1 : 1;
            frame.hands[side] = {wrist: [sign * 0.1, 0.04, -0.4], up: 0, forward: 1, grip: 0.15, point: 0};
        });
        frame.head.pitch = 0.1;
    }
    return frame;
};

/**
 * The talking loop: a small hand movement and a voice level for the mouth, while a speech bubble is open.
 *
 * @param {number} now ms.
 * @param {number} seed 0..1 (avatars talk out of step).
 * @returns {Object} {hand: {wrist [x, y, z], forward} for the right hand, level (0..1, the mouth)}
 */
export const talkFrame = (now, seed = 0) => {
    const s = now / 1000 + seed * 10;
    const level = Math.max(0, 0.35 + 0.3 * Math.sin(s * 9.1) + 0.2 * Math.sin(s * 5.3 + 1) - 0.15 * Math.sin(s * 2.1));
    return {
        hand: {wrist: [0.2 + 0.03 * Math.sin(s * 2.6), -0.1 + 0.03 * Math.sin(s * 3.1 + 1), -0.2 + 0.02 * Math.cos(s * 2.6)],
            forward: 0.6, up: 0.2, grip: 0.2, point: 0},
        level: Math.min(1, level),
    };
};

/**
 * Looking round while idle (idleHead()): the time cut into slots of 6 to 10 s (by the person), each holding at most one
 * look: how long turning there, staying and coming back take (ms, the stay from the shortest to the longest), and the
 * kinds of look with their share of the slots, turn (radians: yaw least and most, to either side; pitch).
 * Owner, 2026-12-03: "it should, you know, look around a little bit"; the earlier 20° glance to one side, always the
 * same, did not show at room distance.
 */
const LOOK_ROUND = Object.freeze({
    slot: [6000, 10000],
    turn: 650, stay: [1200, 3000], back: 900,
    kinds: Object.freeze([
        {share: 0.42, yaw: [0.3, 0.65], pitch: [-0.06, 0.08]},
        {share: 0.14, yaw: [0, 0.2], pitch: [-0.38, -0.25]},
        {share: 0.12, yaw: [0.15, 0.35], pitch: [0.08, 0.16]},
    ]),
});

/**
 * The idle head: small, slow, never in step with another person's (each seed has its own rhythm), and now and then a
 * real look: aside to either side, down (at the lap or the table) or up and away, held a moment and back
 * (LOOK_ROUND). A pure function of the time and the person, so every browser shows the same.
 *
 * @param {number} now ms.
 * @param {number} seed 0..1.
 * @returns {Object} {yaw, pitch} radians.
 */
export const idleHead = (now, seed = 0) => {
    const s = now / 1000;
    const a = 0.7 + 0.5 * seed;
    const b = 1.3 + 0.7 * ((seed * 7.31) % 1);
    const slot = LOOK_ROUND.slot[0] + (LOOK_ROUND.slot[1] - LOOK_ROUND.slot[0]) * seed;
    const t = now + seed * 31000;
    const n = Math.floor(t / slot);
    const into = t - n * slot;
    const pick = hash01(n + 0.5, seed * 1000 + 41);
    let look = null;
    let from = 0;
    for (const kind of LOOK_ROUND.kinds) {
        if (pick >= from && pick < from + kind.share) {
            look = kind;
        }
        from += kind.share;
    }
    let yaw = 0;
    let pitch = 0;
    if (look) {
        const r = (k) => hash01(n + k, seed * 1000 + 43);
        const stay = LOOK_ROUND.stay[0] + (LOOK_ROUND.stay[1] - LOOK_ROUND.stay[0]) * r(0.1);
        // Starting somewhere in the first part of the slot, and back before it ends.
        const start = (slot - LOOK_ROUND.turn - stay - LOOK_ROUND.back) * 0.6 * r(0.2);
        const e = into - start;
        const ease = (x) => {
            const k = Math.min(1, Math.max(0, x));
            return k * k * (3 - 2 * k);
        };
        const w = e < LOOK_ROUND.turn ? ease(e / LOOK_ROUND.turn) :
            ease(1 - (e - LOOK_ROUND.turn - stay) / LOOK_ROUND.back);
        const side = r(0.3) < 0.5 ? -1 : 1;
        yaw = side * (look.yaw[0] + (look.yaw[1] - look.yaw[0]) * r(0.4)) * w;
        pitch = (look.pitch[0] + (look.pitch[1] - look.pitch[0]) * r(0.5)) * w;
    }
    return {
        yaw: 0.05 * Math.sin(s * 0.31 * a + seed * 6) + 0.03 * Math.sin(s * 0.73 * b) + yaw,
        pitch: 0.03 * Math.sin(s * 0.41 * b + seed * 4) - 0.02 + pitch,
    };
};

/**
 * The shoulders' turn that lets the head turn as far as it wants: they stay as they are, and give way only when the head
 * would turn further from them than a neck does (LOOK.yaw).
 *
 * @param {number} shoulders The shoulders' turn (radians).
 * @param {number} head The head's.
 * @returns {number}
 */
export const shouldersFor = (shoulders, head) => Math.max(head - LOOK.yaw, Math.min(head + LOOK.yaw, shoulders));

/**
 * Where the head and the shoulders turn to look at a point, within natural limits.
 *
 * @param {number[]} from Head position [x, y, z] (room).
 * @param {number} bodyyaw The body's yaw (radians, as Object3D.rotation.y).
 * @param {number[]} point [x, y, z] (room).
 * @returns {Object} {yaw (head, relative to the body), pitch, shoulders (body yaw added)} radians.
 */
export const lookAngles = (from, bodyyaw, point) => {
    const dx = point[0] - from[0];
    const dy = point[1] - from[1];
    const dz = point[2] - from[2];
    const flat = Math.hypot(dx, dz);
    if (flat < 1e-6 && Math.abs(dy) < 1e-6) {
        return {yaw: 0, pitch: 0, shoulders: 0};
    }
    // The yaw that looks along (dx, dz), the avatar looking along -Z at yaw 0.
    let turn = Math.atan2(-dx, -dz) - bodyyaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const shoulders = Math.max(-LOOK.yaw, Math.min(LOOK.yaw, turn)) * LOOK.shoulders;
    const yaw = Math.max(-LOOK.yaw, Math.min(LOOK.yaw, turn - shoulders));
    const pitch = Math.max(-LOOK.down, Math.min(LOOK.up, Math.atan2(dy, flat)));
    return {yaw: yaw, pitch: pitch, shoulders: shoulders};
};

/**
 * A number 0..1 from a text (a character's seed).
 *
 * @param {string} text Any text.
 * @returns {number}
 */
export const seedOf = (text) => {
    let h = 7;
    const s = String(text || '');
    for (let i = 0; i < s.length; i++) {
        h = (h * 31 + s.charCodeAt(i)) % 1000003;
    }
    return (h % 1000) / 1000;
};

// Moves: short dances and flourishes a whole body plays (the designer's preview, later rooms' emotes).
// Each dance keeps to its few signature beats; the legs move with the arms in all but the two greetings.

/** Arm lengths of the avatar builder's skeleton (live/avatarbody-lazy ARM: upper arm, forearm), m. */
const UPPER = 0.27;
const FORE = 0.245;

/**
 * The moves an avatar can play, in the order a menu shows them, how long each lasts (ms) and what it
 * needs: hat (only with a hat on); seated: it can be played seated too (the wave: the arm alone). A move
 * stopped before its end fades out over STOP_MS. The cat (live/creature-lazy) has its own: CAT_MOVES.
 */
export const MOVES = Object.freeze({
    wave: Object.freeze({duration: 2200, seated: true}),
    hattip: Object.freeze({duration: 1800, hat: true}),
    dab: Object.freeze({duration: 3000}),
    horseride: Object.freeze({duration: 4900}),
    macarena: Object.freeze({duration: 7200}),
    letters: Object.freeze({duration: 3600}),
    chicken: Object.freeze({duration: 5400}),
    zombie: Object.freeze({duration: 3000}),
    moonwalk: Object.freeze({duration: 5000}),
    twist: Object.freeze({duration: 3900}),
    runningman: Object.freeze({duration: 3900}),
    charleston: Object.freeze({duration: 3300}),
    cancan: Object.freeze({duration: 3500}),
    sprinkler: Object.freeze({duration: 3700}),
    robot: Object.freeze({duration: 3300}),
    disco: Object.freeze({duration: 2800}),
    shuffle: Object.freeze({duration: 2700}),
    spin: Object.freeze({duration: 2400}),
    jump: Object.freeze({duration: 1900}),
});

/** How long a move stopped before its end takes to fade out (ms). */
export const STOP_MS = 250;

/**
 * How far the waving (or raised) hand turns about the forearm (radians). None: aimed up, the hand's own frame already
 * shows the palm to the front with the thumb in towards the head, as a real wave does; a half turn (as before 0.2.7)
 * showed the back of the hand, the thumb pointing out (the owner, 2026-12-06; tests/js/wave.test.mjs).
 */
const WAVE_TWIST = 0;

/** The cat's moves (live/creature-lazy actions) and how long each lasts (ms). */
export const CAT_MOVES = Object.freeze({stretch: 2600, tailflick: 1600, pounce: 2000, chase: 2800});

/** A shoe's ankle height above the sole, and how far ahead of the ankle its ball touches the floor (m). */
const SOLE = Object.freeze({ankle: 0.072, ball: 0.13});

const unit3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
};
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mixn = (a, b, t) => a + (b - a) * t;
/**
 * 0..1 between a and b, smoothed; 0 before, 1 after.
 *
 * @param {number} t Time (s).
 * @param {number} a Start (s).
 * @param {number} b End (s).
 * @returns {number}
 */
const ramp = (t, a, b) => smooth((t - a) / (b - a));
/**
 * 0 → 1 → 0 over a..b.
 *
 * @param {number} t Time (s).
 * @param {number} a Start (s).
 * @param {number} b End (s).
 * @returns {number}
 */
const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin(((t - a) / (b - a)) * Math.PI));
/**
 * How much of a dance is on: in after a, out before the end.
 *
 * @param {number} t Time (s).
 * @param {number} end The move's length (s).
 * @param {number} a When it is fully in (s).
 * @returns {number} 0..1
 */
const inOut = (t, end, a = 0.35) => ramp(t, a - 0.25, a) * (1 - ramp(t, end - 0.45, end - 0.2));
/**
 * A back-and-forth between -1 and 1 that dwells at the ends (a dance's count), period 2 * beat.
 *
 * @param {number} t Time (s).
 * @param {number} beat One swing (s).
 * @param {boolean} sharp Snap between the ends instead of easing.
 * @returns {number}
 */
const swing = (t, beat, sharp = false) => {
    const x = ((t / beat) % 2 + 2) % 2;
    const ease = sharp ? (v) => smooth(smooth(v)) : smooth;
    const s = x < 1 ? ease(x) : 1 - ease(x - 1);
    return 2 * s - 1;
};

/**
 * A foot standing on its ball with the heel up (radians): the ankle's lift and the pitch (toe down).
 *
 * @param {number} angle How far the heel is raised (radians).
 * @returns {Object} {lift, pitch}
 */
const heelUp = (angle) => ({lift: SOLE.ball * Math.sin(angle) - SOLE.ankle * (1 - Math.cos(angle)), pitch: -angle});

/**
 * A planted foot of a frame.
 *
 * @param {number} x Across (m, the body's frame at the start).
 * @param {number} z Forwards is negative (m).
 * @param {number} lift Above the floor (m).
 * @param {number} pitch Toe up positive (radians).
 * @returns {Object} {x, z, lift, pitch}
 */
const foot = (x, z, lift = 0, pitch = 0) => ({x: x, z: z, lift: lift, pitch: pitch});

/**
 * A point of the body's frame turned with the body (about the vertical, as root.yaw).
 *
 * @param {number} x
 * @param {number} z
 * @param {number} yaw Radians.
 * @returns {number[]} [x, z]
 */
const turnXZ = (x, z, yaw) => [x * Math.cos(yaw) + z * Math.sin(yaw), -x * Math.sin(yaw) + z * Math.cos(yaw)];

/**
 * A quadratic curve from a to b through near via (a hand that goes round, not through, the body).
 *
 * @param {number[]} a
 * @param {number[]} b
 * @param {number[]} via
 * @param {number} u 0..1
 * @returns {number[]}
 */
const arc = (a, b, via, u) => [0, 1, 2].map((k) => (1 - u) * (1 - u) * a[k] + 2 * u * (1 - u) * via[k] + u * u * b[k]);

/**
 * A hand of a frame moved part way to another (its wrist, pole, and shape).
 *
 * @param {Object} a A hand.
 * @param {Object} b A hand.
 * @param {number} u 0 a .. 1 b.
 * @param {number[]} via A point the wrist goes round (optional).
 * @returns {Object}
 */
const blendHand = (a, b, u, via = null) => Object.assign({}, u < 0.5 ? a : b, {
    wrist: via ? arc(a.wrist, b.wrist, via, u) : mix3(a.wrist, b.wrist, u),
    pole: mix3(a.pole || [0, -1, 1], b.pole || [0, -1, 1], u),
    up: mixn(a.up || 0, b.up || 0, u),
    forward: mixn(a.forward || 0, b.forward || 0, u),
    grip: mixn(a.grip || 0, b.grip || 0, u),
    point: mixn(a.point || 0, b.point || 0, u),
    roll: mixn(a.roll || 0, b.roll || 0, u),
    twist: mixn(a.twist || 0, b.twist || 0, u),
});

/**
 * An arm aimed from its shoulder: the upper arm along one direction, the forearm along another
 * (both given for the right arm, x outwards; mirrored for the left), with the elbow's pole so the
 * arm bends where it was aimed.
 *
 * @param {number[]} shoulder Right shoulder [x, y, z] in the body's frame.
 * @param {number} side 0 left, 1 right.
 * @param {number[]} upper Upper arm direction (right arm).
 * @param {number[]} fore Forearm direction (right arm).
 * @param {Object} hand {up, forward, grip, point, roll} the hand's shape and turn.
 * @returns {Object} A hand of a frame: {wrist, pole, up, forward, grip, point, roll}.
 */
const aimArm = (shoulder, side, upper, fore, hand = {}) => {
    const m = side === 1 ? 1 : -1;
    const sh = [m * Math.abs(shoulder[0]), shoulder[1], shoulder[2] || 0];
    const u = unit3([m * upper[0], upper[1], upper[2]]);
    const f = unit3([m * fore[0], fore[1], fore[2]]);
    const elbow = [sh[0] + u[0] * UPPER, sh[1] + u[1] * UPPER, sh[2] + u[2] * UPPER];
    const wrist = [elbow[0] + f[0] * FORE, elbow[1] + f[1] * FORE, elbow[2] + f[2] * FORE];
    const middle = mix3(sh, wrist, 0.5);
    return Object.assign({up: 0, forward: 0, grip: 0, point: 0, roll: 0}, hand, {
        wrist: wrist,
        pole: [elbow[0] - middle[0], elbow[1] - middle[1], elbow[2] - middle[2]],
        roll: m * (hand.roll || 0),
        twist: m * (hand.twist || 0),
    });
};

/**
 * A wrist at a point in the body's frame with a pole for the elbow (right-arm values, mirrored for the left).
 *
 * @param {number} side 0 left, 1 right.
 * @param {number[]} wrist [x, y, z] (right arm).
 * @param {number[]} pole [x, y, z] (right arm).
 * @param {Object} hand {up, forward, grip, point, roll}
 * @returns {Object} A hand of a frame.
 */
const reachTo = (side, wrist, pole, hand = {}) => {
    const m = side === 1 ? 1 : -1;
    return Object.assign({up: 0, forward: 0, grip: 0, point: 0, roll: 0}, hand,
        {wrist: [m * wrist[0], wrist[1], wrist[2]], pole: [m * pole[0], pole[1], pole[2]], roll: m * (hand.roll || 0)});
};

/**
 * A hand hanging at the side, where the arm rests (live/avatarbody-lazy's resting arm).
 *
 * @param {number[]} shoulder Right shoulder [x, y, z] in the body's frame.
 * @param {number} side 0 left, 1 right.
 * @returns {Object} A hand of a frame.
 */
const hang = (shoulder, side) => reachTo(side, [Math.abs(shoulder[0]) + 0.075, shoulder[1] - 0.475, -0.03], [1, -0.4, 1]);

/**
 * A hand on the hip: the elbow out to the side, a little back.
 *
 * @param {number[]} shoulder Right shoulder [x, y, z] in the body's frame.
 * @param {number} side 0 left, 1 right.
 * @param {number} hipx The hip joint's distance from the middle (m).
 * @returns {Object} A hand of a frame.
 */
const onHip = (shoulder, side, hipx) => reachTo(side, [Math.abs(hipx) + 0.1, -0.12, -0.03], [1, 0.1, 0.5], {grip: 0.4});

/**
 * The waving arm (right): the upper arm out to the side at about shoulder height, the forearm
 * up and rocking side to side about the elbow, the hand following a moment later.
 *
 * @param {number[]} shoulder Right shoulder [x, y, z] in the body's frame.
 * @param {number} t Seconds into the wave.
 * @returns {Object} A hand of a frame.
 */
const waveArm = (shoulder, t) => {
    // Up in 0.3 s, then about three swings a second and a half, ±24°, tilted a little outwards.
    const rock = (at) => 0.12 + 0.42 * Math.sin(Math.max(0, at - 0.3) * Math.PI * 2 * 1.25) * ramp(at, 0.2, 0.45);
    const angle = rock(t);
    const lag = rock(t - 0.07);
    return aimArm(shoulder, 1, [1, 0.22, -0.28], [Math.sin(angle), Math.cos(angle), -0.12], {up: 1, roll: -lag * 1.1,
        twist: WAVE_TWIST});
};

/** How long a raised hand takes to go up or come down (ms). */
export const RAISE_MS = 320;

/** How far the middle of a raised arm passes outside a hat's brim (m: the arm's own radius and a little air). */
export const RAISE_CLEAR = 0.07;

/**
 * Where an arm (shoulder, elbow, wrist) is, at a height, nearest the head's middle line: how far out from it (m),
 * or Infinity if the arm does not pass that height.
 *
 * @param {number[][]} joints [shoulder, elbow, wrist] in the body's frame.
 * @param {number} y The height.
 * @param {number[]} centre [x, z] the head's middle line.
 * @returns {number}
 */
const armOutAt = (joints, y, centre) => {
    let out = Infinity;
    for (let i = 0; i + 1 < joints.length; i++) {
        const [a, b] = [joints[i], joints[i + 1]];
        if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) {
            const k = (y - a[1]) / (b[1] - a[1]);
            out = Math.min(out, Math.hypot(a[0] + (b[0] - a[0]) * k - centre[0], a[2] + (b[2] - a[2]) * k - centre[1]));
        }
    }
    return out;
};

/**
 * A raised hand (asking to speak): one arm up above the head, almost straight, the elbow a little out,
 * the open hand upright with its palm to the front. Held as long as it is asked for; while held the arm
 * sways a few degrees and the hand rocks a little now and then, so it looks alive but never like a wave.
 * Under a hat the arm is tipped out until it passes the brim RAISE_CLEAR outside it (pose audit 2026-12-15: it went up
 * through a sun hat's brim).
 *
 * @param {number[]} shoulder Right shoulder [x, y, z] in the body's frame.
 * @param {number} side 0 left, 1 right.
 * @param {number} t Seconds since it went up.
 * @param {boolean} still No living motion (reduced motion).
 * @param {Object} hat The worn hat's box in the body's frame ({min, max}: [x, y, z]), or null.
 * @returns {Object} A hand of a frame: {wrist, pole, up, forward, grip, point, roll, twist}.
 */
export const raisedArm = (shoulder, side, t, still = false, hat = null) => {
    const live = still ? 0 : ramp(t, 0.4, 1.4);
    // A slow sway of the whole arm (about 2.5 degrees), and every few seconds a small eager stretch.
    const sway = live * 0.045 * Math.sin(t * Math.PI * 2 * 0.23);
    const stretch = live * 0.05 * bump(((t % 5.5) + 5.5) % 5.5, 3.6, 4.6);
    const arm = (out) => aimArm(shoulder, side, [0.2 + out + sway, 1, -0.12 + stretch * 0.3],
        [0.06 + out + sway * 1.3, 1, -0.05 - stretch], {up: 1, twist: WAVE_TWIST, roll: -0.06 + sway * 0.8});
    if (!hat || !Array.isArray(hat.min) || !Array.isArray(hat.max)) {
        return arm(0);
    }
    const centre = [(hat.min[0] + hat.max[0]) / 2, (hat.min[2] + hat.max[2]) / 2];
    const brim = Math.max(hat.max[0] - hat.min[0], hat.max[2] - hat.min[2]) / 2 + RAISE_CLEAR;
    const m = side === 1 ? 1 : -1;
    const sh = [m * Math.abs(shoulder[0]), shoulder[1], shoulder[2] || 0];
    let made = arm(0);
    for (let out = 0; out <= 1.5; out += 0.05) {
        made = arm(out);
        const middle = mix3(sh, made.wrist, 0.5);
        const elbow = [middle[0] + made.pole[0], middle[1] + made.pole[1], middle[2] + made.pole[2]];
        const joints = [sh, elbow, made.wrist];
        // The brim's height, and a little above it (its edge may be turned up).
        if (armOutAt(joints, hat.min[1], centre) >= brim && armOutAt(joints, hat.min[1] + 0.03, centre) >= brim) {
            break;
        }
    }
    return made;
};

/**
 * The feet where they stand (body's frame), for moves that step: [left, right] {x, z, lift}.
 *
 * @param {number} hipx The hip joint's distance from the middle (m).
 * @returns {Object[]}
 */
const homeFeet = (hipx) => [{x: -(Math.abs(hipx) + 0.012), z: 0.02, lift: 0}, {x: Math.abs(hipx) + 0.012, z: 0.02, lift: 0}];

/**
 * Feet that step rather than slide: each foot lifts while it moves across the floor (feet given as a
 * function of time; the lift added is from the foot's speed).
 *
 * @param {Function} at (t) => [left, right] feet.
 * @param {number} t Time (s).
 * @param {number} most Highest lift added (m).
 * @returns {Object[]}
 */
const stepping = (at, t, most = 0.07) => {
    const d = 0.03;
    const a = at(t - d);
    const b = at(t + d);
    return at(t).map((f, i) => {
        const speed = Math.hypot(b[i].x - a[i].x, b[i].z - a[i].z) / (2 * d);
        return Object.assign({}, f, {lift: (f.lift || 0) + Math.min(most, speed * 0.22)});
    });
};

// The dances: each gets (frame, t, end, body) and fills the frame; body is {sh, hipx, head, home}.

/**
 * The wave (a greeting): the right arm waving, the weight shifted a little onto the right foot.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const wave = (frame, t, end, b) => {
    const into = inOut(t, end, 0.4);
    frame.hands[1] = waveArm(b.sh, t);
    frame.head.roll = -0.08;
    frame.head.yaw = -0.08;
    frame.tilt = -0.035;
    frame.root.x = 0.018 * into;
    frame.root.y = -0.008 * into;
    // The left knee eases: its heel just off the floor.
    const heel = heelUp(0.12 * into);
    frame.feet = [foot(b.home[0].x, b.home[0].z, heel.lift, heel.pitch), foot(b.home[1].x, b.home[1].z)];
};

/**
 * The hat tip (a greeting): the right hand to the brim and a nod, with a small bow: the right foot
 * drawn back onto its toe and the knees giving.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const hattip = (frame, t, end, b) => {
    const reach = ramp(t, 0.1, 0.5) * (1 - ramp(t, 1.15, 1.55));
    // The wrist just under the brim at the side: the hand, beyond it, meets the brim. (2 cm lower since the body hangs
    // lower under the longer neck: at 4 cm over the head's centre the arm came straight and the elbow flipped.)
    const brim = reachTo(1, [0.14, b.head[1] + 0.02, -0.1], [1, -0.3, 0.1], {grip: 0.7, up: 1});
    frame.hands[1] = Object.assign({}, brim, {wrist: mix3(hang(b.sh, 1).wrist, brim.wrist, reach)});
    const bow = bump(t, 0.45, 1.25);
    frame.head.pitch = -0.24 * bow;
    frame.head.roll = -0.06 * reach;
    frame.head.yaw = -0.1 * reach;
    frame.tilt = -0.02 * reach;
    frame.lean = 0.08 * bow;
    frame.root.y = -0.03 * bow;
    frame.root.z = 0.012 * reach;
    const back = ramp(t, 0.25, 0.55) * (1 - ramp(t, 1.2, 1.55));
    const toe = heelUp(0.55 * back);
    frame.feet = [foot(b.home[0].x, b.home[0].z), foot(b.home[1].x + 0.01 * back, b.home[1].z + 0.11 * back,
        toe.lift + 0.03 * bump(back, 0, 0.5), toe.pitch)];
};

/**
 * One dab: the arms both pointing up and out to one side, the arm on that side straight, the other
 * bent across the face, the head dropped into its elbow.
 *
 * @param {number[]} sh Right shoulder.
 * @param {number} dir 1 to the avatar's left, -1 to its right.
 * @returns {Object[]} [left, right] hands.
 */
const dabArms = (sh, dir) => {
    const straight = dir > 0 ? 0 : 1;
    const hands = [null, null];
    hands[straight] = aimArm(sh, straight, [0.83, 0.52, -0.14], [0.8, 0.6, -0.12], {point: 1});
    // The bent arm (given as a right arm: x out to its own side): the elbow up in front of the chin, the
    // forearm across and up towards the straight arm's side.
    hands[1 - straight] = aimArm(sh, 1 - straight, [-0.12, 0.36, -0.92], [-0.86, 0.5, -0.05], {point: 1});
    return hands;
};

/**
 * The dab: a quick hit to one side with a step and the knees giving, a release, then to the other side.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const dab = (frame, t, end, b) => {
    const into = inOut(t, end, 0.3);
    // Hits: [start, held from, released from, back down by, direction].
    const hits = [[0.5, 0.68, 1.2, 1.45, 1], [1.55, 1.73, 2.3, 2.6, -1]];
    let hand = [hang(b.sh, 0), hang(b.sh, 1)];
    let on = 0;
    let dir = 1;
    hits.forEach(([a, h, r, d, side]) => {
        const u = t < h ? ramp(t, a, h) : 1 - ramp(t, r, d);
        // Only a hit under way: the next one's window opened while this one was still letting go, and with nothing of
        // it showing yet it put the arms straight back down (K9).
        if (t >= a - 0.25 && t < d + 0.01 && u > 0) {
            on = u;
            dir = side;
            const pose = dabArms(b.sh, side);
            hand = [0, 1].map((s) => {
                const rest = hang(b.sh, s);
                const via = [(s === 1 ? 1 : -1) * 0.2, 0.05, -0.42];
                return blendHand(rest, pose[s], u, via);
            });
        }
    });
    // Before each hit: a little bounce down with the arms swung back.
    const prep = bump(t, 0.22, 0.5) + bump(t, 1.3, 1.58);
    frame.hands = hand;
    frame.head.pitch = -0.5 * on;
    frame.head.yaw = -0.32 * dir * on;
    frame.head.roll = 0.15 * dir * on;
    frame.tilt = -0.13 * dir * on;
    frame.lean = 0.12 * on;
    frame.root.y = -0.05 * on - 0.04 * prep;
    frame.root.x = 0.03 * dir * on;
    // The step: the foot on the side the arms point steps out, the other heel up.
    frame.feet = stepping((at) => {
        let lx = 0;
        let rx = 0;
        hits.forEach(([a, h, r, d, side]) => {
            const u = at < h ? ramp(at, a - 0.05, h) : 1 - ramp(at, r, d);
            if (side > 0) {
                lx -= 0.1 * u;
            } else {
                rx += 0.1 * u;
            }
        });
        return [foot(b.home[0].x + lx * into, b.home[0].z), foot(b.home[1].x + rx * into, b.home[1].z)];
    }, t);
    const other = heelUp(0.3 * on);
    frame.feet[dir > 0 ? 1 : 0] = Object.assign({}, frame.feet[dir > 0 ? 1 : 0], {lift: other.lift, pitch: other.pitch});
};

/**
 * The horse-riding dance: legs wide and bent, a skipping hop from foot to foot; the wrists crossed in
 * front as if holding reins, bouncing on the beat; then the right arm swings a lasso round over the head.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const horseride = (frame, t, end, b) => {
    const into = inOut(t, end, 0.4);
    const beat = 0.36;
    const x = Math.max(0, t - 0.35) / beat;
    const k = Math.floor(x);
    const f = x - k;
    // The weight changes side every two beats: left, left, right, right.
    const side = Math.floor(k / 2) % 2 === 0 ? -1 : 1;
    const shift = swing(Math.max(0, t - 0.35) - beat * 0.5, beat * 2) * into;
    const bounce = Math.abs(Math.sin(f * Math.PI));
    frame.root.y = (-0.07 - 0.035 * bounce) * into;
    frame.root.x = 0.035 * shift;
    frame.tilt = -0.05 * shift;
    frame.lean = 0.1 * into;
    const wide = 0.12 * into;
    // The free foot skips: a little kick up, mid-beat, on the side away from the weight.
    const kick = 0.1 * bump(f, 0.15, 0.85) * into;
    const lfree = side > 0 ? kick : 0;
    const rfree = side < 0 ? kick : 0;
    frame.feet = [foot(b.home[0].x - wide, b.home[0].z - 0.03 * into, lfree, 2 * lfree),
        foot(b.home[1].x + wide, b.home[1].z - 0.03 * into, rfree, 2 * rfree)];
    frame.head.pitch = 0.04 * bounce - 0.02;
    frame.head.roll = 0.04 * shift;
    // Reins: the wrists crossed in front of the waist, bouncing.
    const lasso = ramp(t, 2.75, 3.05) * (1 - ramp(t, end - 0.5, end - 0.25));
    const rein = (s) => reachTo(s, [-0.035, 0.02 + 0.05 * bounce, -0.36], [1, -0.7, 0.2], {grip: 1, forward: 1});
    frame.hands[0] = reachTo(0, [lasso > 0 ? -0.01 : -0.035, 0.02 + 0.05 * bounce, -0.36], [1, -0.7, 0.2],
        {grip: 1, forward: 1});
    const reins = rein(1);
    if (lasso > 0) {
        // The lasso: the upper arm up and out, the hand circling over and to the side of the head.
        const a = (t - 2.75) * Math.PI * 2 / 0.72;
        const circle = aimArm(b.sh, 1, [0.95, 1, 0.02], [0.55 * Math.cos(a) + 0.2, 1, 0.55 * Math.sin(a)], {grip: 1, up: 1});
        frame.hands[1] = blendHand(reins, circle, lasso, [0.42, 0.2, -0.3]);
        frame.head.yaw = -0.12 * lasso;
        frame.head.pitch += 0.08 * lasso;
    } else {
        frame.hands[1] = reins;
    }
};

/**
 * The moonwalk: turned side on to the front, gliding backwards, one heel up and its knee bent while
 * the other foot, flat, slides back past it; then they change. After four glides the avatar walks
 * forwards back to where it started and turns to the front again.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const moonwalk = (frame, t, end, b) => {
    const into = inOut(t, end, 0.3);
    const s = 0.15;
    const glide = 0.55;
    const steps = 4;
    const start = 0.65;
    const back = start + glide * steps;
    const walk = 0.34;
    const home = back + walk * 4;
    const z0 = b.home[0].z;
    const p = (n) => z0 + n * s;
    const feet = [{z: z0, heel: 0, lift: 0}, {z: z0, heel: 0, lift: 0}];
    let pop = 0;
    // Side on: turned to its left (the front sees its right side), and back at the end; a step of
    // each foot on each turn.
    const turnin = ramp(t, 0.05, 0.45);
    const turnout = ramp(t, home + 0.02, home + 0.4);
    const yaw = Math.PI / 2 * (turnin - turnout);
    feet[0].lift = 0.05 * (bump(t, 0.05, 0.25) + bump(t, home + 0.02, home + 0.21));
    feet[1].lift = 0.05 * (bump(t, 0.25, 0.45) + bump(t, home + 0.21, home + 0.4));
    if (t < start) {
        // Onto the right toe.
        feet[1].heel = ramp(t, 0.45, start);
    } else if (t < back) {
        const x = (t - start) / glide;
        const k = Math.min(steps - 1, Math.floor(x));
        const u = Math.min(1, x - k);
        // Glide k: one foot planted on its toe at p(k), the other flat, sliding from p(k - 1) to p(k + 1).
        const slider = k % 2 === 0 ? 0 : 1;
        const planted = 1 - slider;
        feet[planted].z = p(k);
        feet[slider].z = mixn(p(Math.max(0, k - 1)), p(k + 1), u);
        // The change: the slider's heel pops up as the planted heel drops, quickly, at the end of the glide.
        const change = k < steps - 1 ? ramp(u, 0.82, 1) : ramp(u, 0.75, 1);
        feet[planted].heel = 1 - change;
        feet[slider].heel = k < steps - 1 ? change : 0;
        pop = bump(u, 0.8, 1);
    } else {
        // Four steps forwards back to the start (lifted, not slid).
        const order = [[1, steps, steps - 2], [0, steps - 1, steps - 3], [1, steps - 2, 0], [0, steps - 3, 0]];
        feet[0].z = p(steps - 1);
        feet[1].z = p(steps);
        const x = (t - back) / walk;
        order.forEach(([side, from, to], i) => {
            const u = ramp(x, i, i + 0.95);
            if (x >= i) {
                feet[side].z = mixn(p(from), p(Math.max(0, to)), u);
                feet[side].lift += 0.06 * bump(u, 0, 1);
            }
        });
    }
    const ride = ((feet[0].z + feet[1].z) / 2 - z0) * into;
    frame.feet = [0, 1].map((i) => {
        const h = heelUp(0.75 * feet[i].heel);
        const at = turnXZ(b.home[i].x * 0.95, feet[i].z, yaw);
        return foot(at[0], at[1], h.lift + feet[i].lift, h.pitch);
    });
    // The body rides between the feet.
    const r = turnXZ(0, ride, yaw);
    frame.root.x = r[0];
    frame.root.z = r[1];
    frame.root.yaw = yaw;
    frame.root.y = (-0.035 - 0.015 * pop) * into;
    frame.lean = 0.05 * into;
    // Arms loose, the elbows bent, a small swing against the feet; the head bobbing with the change
    // and turned a little to the front.
    const sw = Math.sin((Math.max(0, t - start) / glide) * Math.PI) * into * (t < back ? 1 : 0.3);
    [0, 1].forEach((side) => {
        const m = side === 1 ? 1 : -1;
        frame.hands[side] = aimArm(b.sh, side, [0.18, -1, 0.15 - 0.3 * m * sw], [0.15, -0.4, -1], {grip: 0.6});
    });
    frame.head.pitch = -0.05 * pop + 0.03;
    frame.head.roll = 0.04 * sw;
    frame.head.yaw = -0.35 * (turnin - turnout);
};

/**
 * The twist: knees bent, the hips and the feet swivelling one way on the balls of the feet while the
 * arms (forearms level, as if drying the back with a towel) swing the other; sinking low and rising.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const twist = (frame, t, end, b) => {
    const into = inOut(t, end, 0.4);
    const beat = 0.29;
    const p = swing(Math.max(0, t - 0.35) + beat, beat) * into;
    const yaw = 0.5 * p;
    frame.root.yaw = yaw;
    const low = Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 0.4) / (end - 0.9))));
    frame.root.y = (-0.05 - 0.1 * low) * into;
    frame.lean = (0.08 + 0.08 * low) * into;
    // The feet pivot on their balls (the ankles swing round them); in the second half the left foot
    // goes forwards onto its ball and the twist goes on over it.
    const forward = ramp(t, 1.9, 2.15) * (1 - ramp(t, end - 0.7, end - 0.45));
    const ball = heelUp(0.5 * forward);
    frame.feet = stepping((at) => {
        const fw = ramp(at, 1.9, 2.15) * (1 - ramp(at, end - 0.7, end - 0.45));
        return b.home.map((f, i) => {
            const z = f.z - (i === 0 ? 0.16 * fw : 0);
            return foot(f.x + SOLE.ball * Math.sin(yaw), z - SOLE.ball + SOLE.ball * Math.cos(yaw), 0.004 * into, 0);
        });
    }, t, 0.06);
    frame.feet[0] = Object.assign({}, frame.feet[0], {lift: frame.feet[0].lift + ball.lift, pitch: ball.pitch});
    // The arms the other way (in the turned body's frame: twice as far back).
    const turn = -1.7 * yaw;
    [0, 1].forEach((side) => {
        const m = side === 1 ? 1 : -1;
        const w = turnXZ(m * 0.27, -0.24, turn);
        const height = -0.06 - 0.04 * low;
        frame.hands[side] = reachTo(side, [m * w[0], height, w[1]], [0.7, -1, 0.5], {grip: 1, forward: 1});
    });
    frame.head.yaw = -0.9 * yaw;
    frame.head.pitch = 0.06 * low;
    frame.tilt = 0.04 * p;
};

/**
 * The running man: one knee comes up while the other foot slides back along the floor, then that
 * foot lands in front and slides back while the other knee comes up; the arms pump as in running.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const runningman = (frame, t, end, b) => {
    const into = inOut(t, end, 0.45);
    const cycle = 0.84;
    const x = Math.max(0, t - 0.4) / cycle;
    const leg = (phase) => {
        const q = ((phase % 1) + 1) % 1;
        if (q < 0.5) {
            // On the floor: lands in front and slides back.
            return {z: mixn(-0.13, 0.2, q / 0.5), lift: 0, pitch: 0};
        }
        // Up: the knee lifts, the foot comes forwards under the hip, then reaches down in front.
        const r = (q - 0.5) / 0.5;
        return {z: mixn(0.2, -0.13, smooth(r)), lift: 0.3 * Math.sin(Math.PI * Math.min(1, r * 1.1)),
            pitch: -0.4 * bump(r, 0, 0.6)};
    };
    const legs = [leg(x + 0.5), leg(x)];
    frame.feet = [0, 1].map((i) => foot(b.home[i].x, b.home[i].z + legs[i].z * into, legs[i].lift * into,
        legs[i].pitch * into));
    // The body drops as a foot lands, and rises as the knee comes up.
    const land = Math.cos(x * Math.PI * 4);
    frame.root.y = (-0.06 + 0.025 * land) * into;
    frame.lean = 0.12 * into;
    // Arms: elbows bent, fists, the arm against the raised knee forwards.
    const pump = Math.sin(x * Math.PI * 2) * into;
    [0, 1].forEach((side) => {
        const m = side === 1 ? 1 : -1;
        const fwd = m * pump;
        frame.hands[side] = aimArm(b.sh, side, [0.22, -1, -0.8 * fwd], [0.1, 0.5 + 0.5 * fwd, -1], {grip: 1, forward: 1});
    });
    frame.head.pitch = 0.04 * land;
    frame.head.roll = 0.04 * pump;
};

/**
 * The robot: stiff right angles, a new pose every beat, snapping between them and shuddering to a
 * stop; the body turns in clicks with a stiff step of one foot, the head clicking round.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const robot = (frame, t, end, b) => {
    // [right upper, right fore, left upper, left fore, head yaw, body yaw, the foot that steps].
    const poses = [
        [[1, 0, 0], [0, 1, 0], [1, -1, 0.2], [0, -0.2, -1], 0.45, 0, -1],
        [[1, -1, 0.2], [0, -0.2, -1], [1, 0, 0], [0, 1, 0], -0.45, 0.5, 1],
        [[1, 0, 0], [0, -1, 0], [1, 0, 0], [0, 1, 0], 0, 0, 0],
        [[1, -0.2, -1], [-0.6, 0, -1], [1, -0.2, -1], [-0.6, 0, -1], 0.35, -0.5, 0],
        [[1, 0, -0.1], [0, 1, -0.1], [1, 0, -0.1], [0, 1, -0.1], 0, 0, 1],
    ];
    const beat = 0.52;
    const step = Math.max(0, (t - 0.3) / beat);
    const i = Math.min(poses.length - 1, Math.floor(step));
    const prev = poses[Math.max(0, i - 1)];
    const next = poses[i];
    const into = ramp(t, 0.1, 0.3) * (1 - ramp(t, end - 0.4, end - 0.2));
    const since = (step - i) * beat;
    const snap = i === 0 ? 1 : smooth(since / 0.12);
    // A short shudder as each pose stops.
    const shudder = i === 0 ? 0 : 0.035 * Math.exp(-since / 0.09) * Math.sin(since * 60) * (since > 0.1 ? 1 : 0);
    const r = aimArm(b.sh, 1, mix3(prev[0], next[0], snap), mix3(prev[1], next[1], snap + shudder), {up: 1});
    const l = aimArm(b.sh, 0, mix3(prev[2], next[2], snap), mix3(prev[3], next[3], snap - shudder), {up: 1});
    frame.hands = [l, r];
    frame.head.yaw = (prev[4] + (next[4] - prev[4]) * snap) * into;
    const yaw = (prev[5] + (next[5] - prev[5]) * snap) * into;
    frame.root.yaw = yaw;
    frame.root.y = (-0.015 * bump(since, 0, 0.18) + 0.008 * shudder - 0.01) * into;
    // The feet turn with the body: the stepping foot lifts stiffly and is put down turned; the other pivots.
    const lift = i > 0 ? 0.07 * bump(since, 0, 0.2) : 0;
    frame.feet = b.home.map((f, k) => {
        const p = turnXZ(f.x, f.z, yaw);
        const stepper = next[6] !== 0 && (next[6] > 0 ? k === 1 : k === 0);
        return foot(p[0], p[1], stepper ? lift * into : 0, 0);
    });
};

/**
 * The disco point: the right arm straight, diagonally up and out, the index pointing, the hip out to
 * the other side and the left hand on it; the pointing arm sweeps down across the body and back up,
 * twice. The right foot points out on the up and comes back on the down, the knees giving.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const disco = (frame, t, end, b) => {
    const into = inOut(t, end, 0.35);
    const beat = 0.6;
    const phase = Math.max(0, t - 0.35) / beat;
    // 1 up, 0 down: up for most of each beat, a quick sweep down and back, eased at both ends (sin²: with bump()'s
    // plain sine the hand stopped dead at the top in one frame, K9).
    const hi = phase <= 0 ? 1 : 1 - Math.pow(bump(phase % 2, 1.15, 1.95), 2);
    // Nearly straight (a slight bend gives the elbow a side to go), the elbow always down and out.
    const up = aimArm(b.sh, 1, [0.6, 0.74, -0.28], [0.56, 0.8, -0.24], {point: 1});
    const low = [-0.1, -0.16, -0.3];
    // The sweep curves out in front of the chest, away from the face.
    frame.hands[1] = Object.assign({}, up, {wrist: arc(up.wrist, low, [0.2, 0.1, -0.5], 1 - hi), pole: [0.5, -1, 0.15]});
    frame.hands[0] = onHip(b.sh, 0, b.hipx);
    // The hip out to the left (away from the point), the shoulders tipping towards the point; down
    // on the sweep, the weight goes over to the right foot.
    frame.root.x = (-0.035 * hi + 0.02 * (1 - hi)) * into;
    frame.root.y = (-0.015 - 0.035 * (1 - hi)) * into;
    frame.tilt = (-0.08 * hi + 0.05 * (1 - hi)) * into;
    frame.head.yaw = (-0.25 * hi + 0.15 * (1 - hi)) * into;
    frame.head.pitch = (0.22 * hi - 0.12 * (1 - hi)) * into;
    const point = hi * into;
    const toe = heelUp(0.55 * point);
    frame.feet = stepping((at) => {
        const ph = Math.max(0, at - 0.35) / beat;
        const h = (ph <= 0 ? 1 : 1 - Math.pow(bump(ph % 2, 1.15, 1.95), 2)) * inOut(at, end, 0.35);
        return [foot(b.home[0].x - 0.06 * inOut(at, end, 0.35), b.home[0].z),
            foot(b.home[1].x + 0.07 * h, b.home[1].z - 0.09 * h)];
    }, t, 0.05);
    frame.feet[1] = Object.assign({}, frame.feet[1], {lift: frame.feet[1].lift + toe.lift, pitch: toe.pitch});
};

/**
 * The shuffle: a step-touch from side to side on the beat, the knees giving, the leading foot stepping
 * out and the other closing in to touch on its toe; fists pumping in front, the shoulders against the hips.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const shuffle = (frame, t, end, b) => {
    const beat = 0.5;
    const into = inOut(t, end, 0.4);
    const sway = swing(Math.max(0, t - 0.15), beat) * into;
    const dip = Math.abs(Math.sin((Math.max(0, t - 0.15) / beat) * Math.PI)) * into;
    frame.root.x = 0.075 * sway;
    frame.root.y = -(0.02 + 0.04 * (1 - Math.abs(Math.sin((Math.max(0, t - 0.15) / beat) * Math.PI)))) * into;
    frame.tilt = -0.08 * sway;
    frame.head.yaw = 0.18 * sway;
    frame.head.roll = 0.05 * sway;
    frame.feet = stepping((at) => {
        const s = swing(Math.max(0, at - 0.15), beat) * inOut(at, end, 0.4);
        const r = Math.max(0, s);
        const l = Math.max(0, -s);
        // Stepping right: the right foot out, the left foot in after it; and the other way.
        return [foot(b.home[0].x - 0.12 * l + 0.07 * r, b.home[0].z), foot(b.home[1].x + 0.12 * r - 0.07 * l, b.home[1].z)];
    }, t, 0.06);
    // The closing foot touches on its toe.
    const lt = heelUp(0.45 * Math.max(0, sway));
    const rt = heelUp(0.45 * Math.max(0, -sway));
    frame.feet[0] = Object.assign({}, frame.feet[0], {lift: frame.feet[0].lift + lt.lift, pitch: lt.pitch});
    frame.feet[1] = Object.assign({}, frame.feet[1], {lift: frame.feet[1].lift + rt.lift, pitch: rt.pitch});
    frame.hands[1] = reachTo(1, [0.2, 0.04 + 0.03 * dip, -0.26 + 0.07 * sway], [1, -0.6, 0.4], {grip: 1, forward: 1});
    frame.hands[0] = reachTo(0, [0.2, 0.04 + 0.03 * dip, -0.26 - 0.07 * sway], [1, -0.6, 0.4], {grip: 1, forward: 1});
};

/**
 * The spin: a step out and a dip, a full turn on the ball of the right foot with the left knee drawn
 * up, landing wide with the knees giving: one arm high, the other on the hip.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const spin = (frame, t, end, b) => {
    const turn = ramp(t, 0.45, 1.5);
    const yaw = Math.PI * 2 * turn;
    frame.root.yaw = yaw;
    const up = bump(t, 0.4, 1.6);
    const dip = bump(t, 0.1, 0.5);
    const land = bump(t, 1.45, 1.95);
    frame.root.y = -0.05 * dip - 0.05 * land + 0.025 * up;
    const finish = ramp(t, 1.45, 1.75);
    const out = aimArm(b.sh, 1, [1, -0.55, -0.15], [0.5, -0.1, -1], {grip: 0.3});
    const high = aimArm(b.sh, 1, [0.75, 1, -0.35], [0.55, 1, -0.3], {point: 1, up: 1});
    frame.hands[1] = finish > 0 ? Object.assign({}, high, {wrist: mix3(out.wrist, high.wrist, finish),
        pole: mix3(out.pole, high.pole, finish)}) : out;
    const lout = aimArm(b.sh, 0, [1, -0.55, -0.15], [0.5, -0.1, -1], {grip: 0.3});
    const hip = onHip(b.sh, 0, b.hipx);
    frame.hands[0] = finish > 0 ? Object.assign({}, hip, {wrist: mix3(lout.wrist, hip.wrist, finish),
        pole: mix3(lout.pole, hip.pole, finish)}) : lout;
    frame.head.pitch = 0.12 * finish;
    frame.head.yaw = -0.25 * finish;
    frame.tilt = 0.05 * finish;
    // The feet: the right steps out a little before the turn and in under the body for it; the left
    // knee comes up during the turn; both land wide.
    const tuck = ramp(t, 0.4, 0.55) * (1 - ramp(t, 1.35, 1.55));
    const wide = ramp(t, 1.4, 1.6) * (1 - ramp(t, end - 0.45, end - 0.2));
    const ball = heelUp(0.5 * up);
    frame.feet = stepping((at) => {
        const tk = ramp(at, 0.4, 0.55) * (1 - ramp(at, 1.35, 1.55));
        const wd = ramp(at, 1.4, 1.6) * (1 - ramp(at, end - 0.45, end - 0.2));
        const pre = ramp(at, 0.1, 0.35);
        const y = Math.PI * 2 * ramp(at, 0.45, 1.5);
        const r = [b.home[1].x + 0.04 * pre - 0.07 * tk + 0.05 * wd, b.home[1].z];
        const l = [b.home[0].x + 0.05 * tk - 0.06 * wd, b.home[0].z - 0.03 * tk];
        const rt = turnXZ(r[0], r[1], y);
        const lt = turnXZ(l[0], l[1], y);
        return [foot(lt[0], lt[1]), foot(rt[0], rt[1])];
    }, t, 0.05);
    // The right foot pivots on its ball during the turn (it steps only before and after).
    frame.feet[1] = Object.assign({}, frame.feet[1], {lift: frame.feet[1].lift * (1 - tuck) + ball.lift, pitch: ball.pitch});
    frame.feet[0] = Object.assign({}, frame.feet[0], {lift: frame.feet[0].lift + 0.2 * tuck + 0.02 * up * (1 - tuck),
        pitch: -0.4 * tuck});
    frame.lean = 0.04 * wide;
};

/**
 * The star jump: crouch, spring, arms and legs out wide in the air, land with the knees giving, stand.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const jump = (frame, t, end, b) => {
    const crouch = 0.1 * bump(t, 0.1, 0.62);
    const fly = t > 0.55 && t < 0.98 ? Math.sin(((t - 0.55) / 0.43) * Math.PI) * 0.2 : 0;
    const air = t > 0.55 && t < 0.98 ? Math.sin(((t - 0.55) / 0.43) * Math.PI) : 0;
    const land = 0.08 * bump(t, 0.92, 1.4);
    frame.root.y = fly - crouch - land;
    // In the air the legs spread wide; the toes point at take-off and landing.
    frame.feet = b.home.map((f, i) => foot(f.x + (i === 1 ? 1 : -1) * 0.2 * air, f.z, Math.max(0, fly - 0.01 * air),
        -0.5 * air));
    const back = reachTo(1, [0.24, -0.18, 0.16], [0.6, 0, 1]);
    const arms = ramp(t, 0.42, 0.62) * (1 - ramp(t, 1.0, 1.35));
    const windup = bump(t, 0.05, 0.6);
    [0, 1].forEach((side) => {
        const m = side === 1 ? 1 : -1;
        const bk = Object.assign({}, back, {wrist: [m * back.wrist[0], back.wrist[1], back.wrist[2]],
            pole: [m * back.pole[0], back.pole[1], back.pole[2]]});
        const v = aimArm(b.sh, side, [0.75, 1, -0.2], [0.55, 1, -0.1], {up: 1});
        const rest = hang(b.sh, side);
        const w1 = mix3(rest.wrist, bk.wrist, windup);
        frame.hands[side] = Object.assign({}, v, {wrist: mix3(w1, v.wrist, arms), pole: mix3(bk.pole, v.pole, arms),
            up: arms});
    });
    frame.head.pitch = 0.22 * arms - 0.1 * crouch / 0.1;
    frame.lean = 0.12 * crouch / 0.1;
};

// ---------- The party dances (2026-11-28): the Macarena, arm letters, chicken dance, zombie walk, sprinkler,
// Charleston and can-can kick. Each moves the arms and the legs; hands that go to the head or the body are
// placed from the body's own measures (b.r its radius, b.hat the hat's box) so they meet it, not pass into it.

/**
 * A hand of a frame at a wrist point with an elbow pole, given for the right arm (x outwards) and
 * mirrored for the left, its roll and twist mirrored too.
 *
 * @param {number} side 0 left, 1 right.
 * @param {number[]} wrist [x, y, z] (right arm).
 * @param {number[]} pole [x, y, z] (right arm).
 * @param {Object} hand {up, forward, grip, point, roll, twist}
 * @returns {Object} A hand of a frame.
 */
const handAt = (side, wrist, pole, hand = {}) => {
    const m = side === 1 ? 1 : -1;
    return Object.assign({up: 0, forward: 0, grip: 0, point: 0}, hand, {wrist: [m * wrist[0], wrist[1], wrist[2]],
        pole: [m * pole[0], pole[1], pole[2]], roll: m * (hand.roll || 0), twist: m * (hand.twist || 0)});
};

/**
 * The top of whatever is on the head (the hat's top, or the head's own), in the body's frame (m).
 *
 * @param {Object} b The body.
 * @returns {number}
 */
const headTop = (b) => Math.max(b.head[1] + 0.13, b.hat ? b.hat.max[1] : -Infinity);

/**
 * How high hands behind the head go: at the nape, below the lowest edge of a hat's brim at the back.
 *
 * @param {Object} b The body.
 * @returns {number} y of the wrists (m, the body's frame).
 */
const napeY = (b) => Math.min(b.head[1] - 0.045, b.hat ? b.hat.min[1] - 0.075 : Infinity);

/**
 * Which pose an arm holds in a sequence of beats: each beat moves one arm into its next pose, the
 * other holds; the move into a pose takes part of a beat.
 *
 * @param {Array[]} seq [[side, pose (a hand), via (optional: a point the wrist goes round on its way in)], ...] one per
 *     beat.
 * @param {number} x Beats in (fractional).
 * @param {Object[]} start [left, right] hands before the first beat.
 * @param {number} share How much of a beat a move takes.
 * @returns {Object[]} [left, right] hands.
 */
const beatHands = (seq, x, start, share = 0.55) => {
    const now = start.slice();
    const before = start.slice();
    for (let k = 0; k < seq.length && k <= x; k++) {
        const [side, pose, via] = seq[k];
        before[side] = now[side];
        now[side] = pose;
        if (k + 1 > x) {
            return now.map((hand, s) => (s === side ? blendHand(before[s], hand, smooth((x - k) / share), via || null) : hand));
        }
    }
    return now;
};

/**
 * The Macarena: one arm after the other forwards palm down, palm up, to the opposite shoulder, behind
 * the head, to the opposite hip, to its own back pocket; the hips sway; then a hop a quarter turn to
 * the right four times, round to the front again. The knees bounce on every beat.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const macarena = (frame, t, end, b) => {
    const beat = 0.34;
    const t0 = 0.3;
    const x = Math.max(0, t - t0) / beat;
    const sx = Math.abs(b.sh[0]);
    const sy = b.sh[1];
    const r = b.r;
    const out = (side) => aimArm(b.sh, side, [0.06, -0.06, -1], [0.03, 0, -1], {forward: 1});
    const up = (side) => Object.assign(out(side), {roll: side === 1 ? Math.PI : -Math.PI});
    // The hand on the far shoulder, from the front: the wrist just in front of the chest, the fingers over it.
    const shoulder = (side) => handAt(side, [-(sx - 0.07), sy - 0.035, -(r + 0.075)], [1, -0.7, -0.4], {up: 0.75});
    const nape = (side) => handAt(side, [0.105, napeY(b), 0.135], [1, 0.35, 0.25], {up: 0.35, twist: Math.PI / 2});
    const hip = (side) => handAt(side, [-0.05, -0.16, -(r + 0.06)], [1, -0.4, -0.3], {up: -0.7, twist: Math.PI / 2});
    const back = (side) => handAt(side, [r * 0.6, -0.19, r + 0.05], [0.7, -0.1, 1], {up: -0.75});
    // From behind the head to the far hip the wrist comes round in front of the face, and from the far shoulder to
    // behind the head it goes up over its own shoulder: in straight lines it passed a hand's width from its own
    // shoulder, and the elbow swung over in two frames (K9).
    const front = () => [0, sy + 0.2, -(r + 0.25)];
    const over = (side) => [(side === 1 ? 1 : -1) * 0.05, sy + 0.32, -(r - 0.02)];
    const vias = new Map([[hip, front], [nape, over]]);
    const seq = [];
    [out, up, shoulder, nape, hip, back].forEach((pose) => {
        [1, 0].forEach((side) => seq.push([side, pose(side), vias.has(pose) ? vias.get(pose)(side) : null]));
    });
    const into = inOut(t, end, 0.3);
    frame.hands = beatHands(seq, x, [hang(b.sh, 0), hang(b.sh, 1)]).map((hand, s) =>
        blendHand(hang(b.sh, s), hand, into));
    // The knees on every beat while the arms go; the hips sway round for three beats; then four hops.
    const k = Math.floor(x);
    const f = x - k;
    const sway = x >= 12 && x < 15 ? Math.sin((x - 12) / 3 * Math.PI * 3) : 0;
    const hops = Math.max(0, Math.min(4, x - 15));
    const hop = x >= 15 && x < 19 ? Math.sin((hops % 1) * Math.PI) : 0;
    const yaw = -Math.PI / 2 * (Math.floor(hops) + smooth(Math.min(1, (hops % 1) / 0.8)));
    frame.root.yaw = x >= 19 ? -Math.PI * 2 : yaw;
    frame.root.y = (x < 15 ? -0.02 - 0.022 * Math.abs(Math.sin(f * Math.PI)) : 0.09 * hop - 0.03 * (1 - hop)) * into;
    frame.root.x = 0.045 * sway * into;
    frame.tilt = -0.1 * sway * into;
    frame.head.yaw = x < 12 ? 0.12 * Math.sin(x * Math.PI) * into : 0;
    // Weight from foot to foot on the beat (the free heel up), the feet turning with each hop.
    const shift = x < 12 ? (k % 2 === 0 ? 1 : -1) * Math.sin(f * Math.PI) * into : 0;
    const turned = frame.root.yaw;
    frame.feet = b.home.map((home, i) => {
        const p = turnXZ(home.x, home.z, turned);
        const free = (i === 1 ? 1 : -1) * shift > 0 ? 0 : Math.abs(shift);
        const h = heelUp(0.3 * free + 0.25 * Math.abs(sway) * (i === (sway > 0 ? 0 : 1) ? 1 : 0));
        return foot(p[0], p[1], h.lift + 0.11 * hop, h.pitch - 0.3 * hop);
    });
};

/**
 * The arm letters Y, M, C and A, each hit with a little hop and held, the weight stepping side to side
 * between them; the M and the A meet over the head (over a hat, never through it).
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const letters = (frame, t, end, b) => {
    const top = headTop(b);
    const sy = b.sh[1];
    const into = inOut(t, end, 0.3);
    // Over a hat the hands meet beside it, outside its box: a tall or wide hat can be out of the arms' reach. The M's
    // hands go to its sides at half its height.
    const beside = b.hat ? Math.max(Math.abs(b.hat.min[0]), Math.abs(b.hat.max[0])) + 0.03 : 0;
    const my = b.hat ? (b.hat.min[1] + b.hat.max[1]) / 2 : top + 0.07;
    const Y = [0, 1].map((s) => aimArm(b.sh, s, [0.62, 1, -0.12], [0.6, 1, -0.12], {up: 1, twist: Math.PI}));
    // The M's elbows out and a little down: pointing up, the elbow's side lay along the arm on the way in from the Y,
    // and the elbow flipped over in a frame (K9).
    const M = [0, 1].map((s) => handAt(s, [Math.max(0.115, beside + (b.hat ? 0.03 : 0)), my, -0.03], [1, -0.2, -0.1],
        {up: 0, twist: Math.PI / 2}));
    // The C, as the audience reads it: both arms curved out to the avatar's left, one over the head, one at the waist.
    // (The raised arm's elbow out, not up along the arm: it flipped on the way to the A, K9.)
    const C = [handAt(0, [0.44, sy + 0.32, -0.12], [1, 0.3, -0.3], {up: 0.4, twist: -Math.PI / 2}),
        handAt(1, [-0.12, sy - 0.25, -0.3], [0.6, -0.8, -0.4], {up: 0.2, twist: Math.PI / 2})];
    const A = [0, 1].map((s) => handAt(s, [Math.max(0.045, beside), top + 0.12, -0.05], [1, 0.25, -0.15],
        {up: 1, twist: Math.PI / 2}));
    const hits = [[0.35, Y], [1.05, M], [1.75, C], [2.45, A]];
    let hands = [hang(b.sh, 0), hang(b.sh, 1)];
    let which = -1;
    hits.forEach(([at, pose], i) => {
        if (t >= at - 0.2) {
            const u = smooth((t - (at - 0.2)) / 0.2);
            hands = hands.map((h, s) => blendHand(h, pose[s], u));
            which = i;
        }
    });
    const down = ramp(t, end - 0.55, end - 0.25);
    frame.hands = hands.map((h, s) => blendHand(h, hang(b.sh, s), down));
    // A hop on each letter; the C leans the body into the curve.
    const hop = hits.reduce((sum, [at]) => sum + bump(t, at - 0.22, at + 0.06), 0);
    frame.root.y = (0.035 * hop - 0.03) * into;
    frame.tilt = which === 2 ? 0.12 * ramp(t, 1.55, 1.75) * (1 - ramp(t, 2.25, 2.45)) : 0;
    frame.head.pitch = which === 0 || which === 3 ? -0.12 * into : 0;
    // The feet: wide for the Y and the A, a step to the side and back for the M and the C.
    frame.feet = stepping((at) => {
        const wide = 0.06 * (ramp(at, 0.15, 0.35) * (1 - ramp(at, 0.85, 1.05)) + ramp(at, 2.25, 2.45) *
            (1 - ramp(at, end - 0.5, end - 0.25)));
        const m = 0.1 * ramp(at, 0.85, 1.05) * (1 - ramp(at, 1.55, 1.75));
        const c = 0.1 * ramp(at, 1.55, 1.75) * (1 - ramp(at, 2.25, 2.45));
        return [foot(b.home[0].x - wide - m, b.home[0].z), foot(b.home[1].x + wide + c, b.home[1].z)];
    }, t);
};

/**
 * The chicken dance: beaks (hands pinching at the shoulders, four times), wings (fists in the armpits,
 * elbows flapping, four times), tail feathers (wiggling down low and back up), and four claps.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const chicken = (frame, t, end, b) => {
    const beat = 0.3;
    const x = Math.max(0, t - 0.3) / beat;
    const f = x % 1;
    const sy = b.sh[1];
    const r = b.r;
    const into = inOut(t, end, 0.3);
    const part = Math.min(3, Math.floor(x / 4));
    const pulse = Math.sin(f * Math.PI);
    const pose = (p) => [0, 1].map((s) => {
        if (p === 0) {
            // The beak: hands up at the shoulders, fingers forwards, opening and closing.
            return handAt(s, [Math.abs(b.sh[0]) + 0.03, sy + 0.03, -(r + 0.2)], [1, -0.6, 0.1],
                {forward: 1, grip: x < 4 ? pulse : 0});
        }
        if (p === 1) {
            // The wings: fists tucked at the front of the armpits, the elbows going out and up and back in.
            // sin², not |sin|: the elbows start and stop each flap with no bounce (K9).
            const flap = x >= 4 && x < 8 ? pulse * pulse : 0;
            return handAt(s, [Math.abs(b.sh[0]) - 0.01, sy - 0.1, -(r * 0.55 + 0.07)], [1, -0.7 + 1.1 * flap, 0.3 - 0.2 * flap],
                {grip: 1, up: 0.6});
        }
        if (p === 2) {
            // The tail: the arms back and out a little, hands open.
            return handAt(s, [r + 0.12, -0.2, r * 0.5], [0.8, -0.2, 0.8], {up: -0.6});
        }
        // The claps: the hands meet in front of the chest on each beat.
        const apart = x >= 12 ? 0.04 + 0.13 * (1 - pulse) : 0.17;
        return handAt(s, [apart, sy - 0.12, -(r + 0.22)], [1, -0.6, 0], {up: 1, twist: Math.PI / 2});
    });
    const now = pose(part);
    const prev = part > 0 ? pose(part - 1) : [hang(b.sh, 0), hang(b.sh, 1)];
    const u = smooth(Math.min(1, (x - part * 4) / 0.4));
    frame.hands = now.map((h, s) => blendHand(hang(b.sh, s), blendHand(prev[s], h, u), into));
    // The legs: a bounce on each beat; low down for the tail with the hips wiggling; up again for the claps.
    const low = x >= 8 && x < 12 ? Math.sin((x - 8) / 4 * Math.PI) : 0;
    const wiggle = x >= 8 && x < 12 ? Math.sin((x - 8) * Math.PI * 2) : 0;
    frame.root.y = (-0.025 * pulse - 0.27 * low) * into;
    frame.root.x = 0.04 * wiggle * into;
    frame.root.z = 0.06 * low * into;
    frame.tilt = -0.12 * wiggle * into;
    frame.lean = (0.25 * low + (part === 0 ? 0.06 : 0)) * into;
    frame.head.pitch = (part === 0 ? -0.08 * pulse : 0) + (part === 1 ? 0.1 * pulse : 0);
    // On the wings the heels lift in turn; low down the knees go out.
    const side = Math.floor(x) % 2 === 0 ? 0 : 1;
    frame.feet = b.home.map((home, i) => {
        const h = heelUp(part === 1 && i === side ? 0.35 * pulse : 0);
        return foot(home.x + (i === 1 ? 1 : -1) * 0.07 * low, home.z - 0.02 * low, h.lift, h.pitch);
    });
};

/**
 * The zombie walk: hunched, both clawed hands up to one side, dragging step by step sideways with the head
 * jerking, two steps one way and two back the other way with the hands thrown to that side.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const zombie = (frame, t, end, b) => {
    const beat = 0.55;
    const x = Math.max(0, t - 0.35) / beat;
    const k = Math.min(3, Math.floor(x));
    const f = Math.min(1, x - k);
    const into = inOut(t, end, 0.35);
    // Steps: right, right, left, left (ends where it began).
    const dirs = [1, 1, -1, -1];
    const dir = dirs[k];
    const claw = {grip: 0.6, up: 0.65, forward: 0.4};
    const sideways = (d) => [handAt(0, [d > 0 ? -0.06 : 0.42, b.sh[1] + 0.1, -0.24], [0.7, -0.5, 0.2], claw),
        handAt(1, [d > 0 ? 0.42 : -0.06, b.sh[1] + 0.1, -0.24], [0.7, -0.5, 0.2], claw)];
    const snap = smooth(Math.min(1, f / 0.25));
    const prev = k === 0 ? [hang(b.sh, 0), hang(b.sh, 1)] : sideways(dirs[k - 1]);
    const hands = sideways(dir).map((h, s) => blendHand(prev[s], h, k === 0 || dirs[k - 1] !== dir ? snap : 1));
    frame.hands = hands.map((h, s) => blendHand(hang(b.sh, s), h, into));
    // Hunched, the head lolling towards the hands and jerking on each step.
    frame.lean = 0.2 * into;
    frame.root.y = (-0.05 - 0.03 * bump(f, 0, 0.5)) * into;
    // The head and the trunk go over to the new side with the hands, not in one frame (K9).
    const towards = k === 0 ? dir : mixn(dirs[k - 1], dir, snap);
    frame.head.roll = (-0.22 * towards + 0.08 * Math.sin(t * 9)) * into;
    frame.head.pitch = (0.12 + 0.1 * bump(f, 0, 0.3)) * into;
    frame.tilt = -0.08 * towards * into;
    // The leading foot steps out, the other is dragged after it, its toe on the floor.
    const travel = (at) => {
        const xx = Math.max(0, at - 0.35) / beat;
        let px = 0;
        dirs.forEach((d, i) => {
            px += d * 0.16 * ramp(xx, i, i + 0.4);
        });
        let trail = 0;
        dirs.forEach((d, i) => {
            trail += d * 0.16 * ramp(xx, i + 0.4, i + 0.95);
        });
        return [px, trail];
    };
    const [lead, trail] = travel(t);
    const leadleft = dir < 0;
    const lx = (leadleft ? lead : trail) * into;
    const rx = (leadleft ? trail : lead) * into;
    frame.root.x = (lead + trail) / 2 * into;
    const dragged = bump(f, 0.4, 0.95);
    const h = heelUp(0.5 * dragged);
    const lifted = 0.05 * bump(f, 0, 0.4);
    frame.feet = [foot(b.home[0].x + lx, b.home[0].z, leadleft ? lifted : h.lift, leadleft ? 0 : h.pitch),
        foot(b.home[1].x + rx, b.home[1].z, leadleft ? h.lift : lifted, leadleft ? h.pitch : 0)];
};

/**
 * The sprinkler: one hand behind the head (at the nape, under a hat's brim), the other arm straight out in
 * front, turning in jerky clicks across to one side and sweeping back smoothly, twice; the knees dip on
 * each click.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const sprinkler = (frame, t, end, b) => {
    const into = inOut(t, end, 0.35);
    const round = 1.45;
    const x = Math.max(0, t - 0.4);
    const n = Math.min(1, Math.floor(x / round));
    const u = Math.min(round, x - n * round);
    // Four clicks to the right over 0.9 s, then a smooth sweep back to the left in 0.45 s.
    const clicks = 4;
    const from = 0.55;
    const to = -0.55;
    let yaw;
    let click = 0;
    if (u < 0.9) {
        const c = u / 0.9 * clicks;
        const i = Math.floor(c);
        click = bump(c - i, 0, 0.35);
        yaw = from + (to - from) * (i + smooth(Math.min(1, (c - i) / 0.25))) / clicks;
    } else {
        yaw = to + (from - to) * smooth((u - 0.9) / 0.45);
    }
    const start = ramp(t, 0.1, 0.4);
    const finish = 1 - ramp(t, end - 0.55, end - 0.3);
    frame.root.yaw = yaw * start * finish;
    frame.hands[0] = blendHand(hang(b.sh, 0), handAt(0, [0.105, napeY(b), 0.135], [1, 0.35, 0.25],
        {up: 0.35, twist: Math.PI / 2}), into);
    frame.hands[1] = blendHand(hang(b.sh, 1), aimArm(b.sh, 1, [0.12, 0.02, -1], [0.1, 0.04, -1], {forward: 1, grip: 0.2}), into);
    frame.root.y = (-0.04 - 0.03 * click) * into;
    frame.head.yaw = 0.1 * frame.root.yaw;
    // The feet pivot with the body, the right a step forwards; the left heel up on each click.
    const lh = heelUp(0.3 * click);
    frame.feet = b.home.map((home, i) => {
        const p = turnXZ(home.x, home.z - (i === 1 ? 0.1 * into : 0), frame.root.yaw);
        return foot(p[0], p[1], i === 0 ? lh.lift : 0, i === 0 ? lh.pitch : 0);
    });
};

/**
 * The Charleston: step forwards with the right foot and kick the left forwards, step back with the left
 * and tap the right toe behind, the knees bouncing and the heels swivelling, the arms swinging the other
 * way to the legs, hands flat; twice.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const charleston = (frame, t, end, b) => {
    const beat = 0.32;
    const into = inOut(t, end, 0.35);
    const x = Math.max(0, t - 0.35) / beat;
    const k = Math.floor(x);
    const f = x - k;
    // After the eighth count the dance settles from where count 3 left it (the feet, the swing, the heel), and stays
    // there: before, they dropped back in one frame (K9).
    const kk = Math.min(8, k);
    const ff = Math.min(1, x - kk);
    const count = kk % 4;
    const live = x < 8 ? 1 : 0;
    // Positions of each count: [right z, left z, left lift (the kick), right on its toe].
    const at = (c) => [[-0.22, 0, 0, 0], [-0.22, -0.32, 0.2, 0], [-0.22, 0.02, 0, 0], [0.24, 0.02, 0, 1]][c];
    const a = at(count);
    const p = at((count + 3) % 4);
    const u = smooth(Math.min(1, ff / 0.45));
    const rz = mixn(k === 0 ? 0 : p[0], a[0], u) * into;
    const lz = mixn(k === 0 ? 0 : p[1], a[1], u) * into;
    const kick = (count === 1 ? a[2] * bump(f, 0, 1) : 0) * live * into;
    // Up on the toe on count 3, and down again on the next count 0.
    const lifting = count === 3 ? smooth(Math.min(1, ff / 0.4)) : 0;
    const dropping = count === 0 && kk > 0 ? 1 - smooth(Math.min(1, ff / 0.4)) : 0;
    const toe = (lifting + dropping) * into;
    const swivel = Math.sin(x * Math.PI) * 0.25 * live * into;
    const rt = heelUp(0.6 * toe + Math.max(0, swivel));
    const lt = heelUp(Math.max(0, -swivel));
    frame.feet = [foot(b.home[0].x, b.home[0].z + lz, kick + lt.lift, 0.5 * kick / 0.2 + lt.pitch),
        foot(b.home[1].x, b.home[1].z + rz, rt.lift, rt.pitch)];
    // The body goes over the front foot, leans back on the kick, the knees bounce on every count.
    frame.root.z = (rz + lz) / 2;
    frame.root.y = (-0.04 - 0.035 * Math.abs(Math.sin(f * Math.PI)) * live) * into;
    frame.lean = (-0.12 * kick / 0.2 + 0.08 * toe) * into;
    // The arms swing against the legs: forward with the back foot, back with the front; hands flat.
    // Counts 1 and 3 swing the arms, opposite ways; counts 0 and 2 hold them still.
    // Each count swings on from where the last one left the arms (it used to start from still, so the arms jumped).
    const swings = [0, -1, 0, 1];
    const sw = mixn(kk === 0 ? 0 : swings[(count + 3) % 4], swings[count], smooth(Math.min(1, ff / 0.4)));
    [0, 1].forEach((s) => {
        const m = s === 1 ? -1 : 1;
        // The elbow's side as the hanging arm's, both ways: the swung arms are nearly straight, so their own came out a
        // few centimetres long and swung round as the arm got there, flipping the elbow (K9).
        const rest = hang(b.sh, s);
        const fwd = Object.assign(aimArm(b.sh, s, [0.35, -0.6, -0.7], [0.5, 0.35, -0.8], {forward: 1}), {pole: rest.pole});
        const bk = Object.assign(aimArm(b.sh, s, [0.3, -0.85, 0.42], [0.6, -0.2, 0.75], {up: -0.5}), {pole: rest.pole});
        const v = m * sw;
        const w = v >= 0 ? blendHand(hang(b.sh, s), fwd, v) : blendHand(hang(b.sh, s), bk, -v);
        frame.hands[s] = blendHand(hang(b.sh, s), w, into);
    });
    frame.head.yaw = 0.1 * sw;
};

/**
 * The can-can kick: hands on the hips, a hop on one foot while the other knee comes up and the leg kicks
 * high to the front, twice on each side, leaning back; at the end one arm goes up with a flourish.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds in.
 * @param {number} end Its length (s).
 * @param {Object} b The body.
 */
const cancan = (frame, t, end, b) => {
    const beat = 0.3;
    const into = inOut(t, end, 0.35);
    const x = Math.max(0, t - 0.35) / beat;
    const k = Math.floor(x);
    const f = x - k;
    // Beats: right knee, right kick, right knee, right kick, left knee, left kick, left knee, left kick.
    const live = x < 8;
    const side = k < 4 ? 1 : 0;
    const kicking = live && k % 2 === 1;
    const kneeing = live && k % 2 === 0;
    // The square of the sine, not its size: each knee and kick starts and stops with no bounce between beats (K9).
    const amount = live ? Math.pow(Math.sin(f * Math.PI), 2) * into : 0;
    // The kicking leg goes high and far forward, the knee comes up less, and any other count stays down.
    const reach = kicking ? [0.58, -0.46] : [0.4 * Number(kneeing), -0.12 * Number(kneeing)];
    const lift = reach[0] * amount;
    const z = reach[1] * amount;
    const hop = live ? 0.04 * Math.abs(Math.sin(f * Math.PI)) * into : 0;
    frame.feet = b.home.map((home, i) => {
        if (i === side && live) {
            return foot(home.x, home.z + z, lift + hop, kicking ? 0.6 * amount : -0.3 * amount);
        }
        const h = heelUp(0.3 * amount);
        return foot(home.x, home.z, h.lift + hop, h.pitch);
    });
    frame.root.y = (-0.03 + hop) * into;
    frame.lean = -0.14 * (kicking ? amount : 0.4 * amount);
    frame.tilt = 0.06 * (side === 1 ? 1 : -1) * amount;
    const flourish = ramp(t, 0.35 + 8 * beat, 0.35 + 8 * beat + 0.25) * into;
    [0, 1].forEach((s) => {
        const hipped = blendHand(hang(b.sh, s), onHip(b.sh, s, b.hipx), into);
        frame.hands[s] = s === 1 ? blendHand(hipped, aimArm(b.sh, 1, [0.5, 1, -0.2], [0.4, 1, -0.2], {up: 1, twist: Math.PI}),
            flourish) : hipped;
    });
    frame.head.pitch = -0.08 * (kicking ? amount : 0) - 0.1 * flourish;
};

/**
 * A hand kept within the arm's reach of its shoulder (pulled in along the line to it).
 *
 * @param {Object|null} hand A hand of a frame.
 * @param {number} side 0 left, 1 right.
 * @param {number[]} shoulder Right shoulder [x, y, z].
 * @param {number} share How much of the arm's length at most.
 * @returns {Object|null}
 */
const withinReach = (hand, side, shoulder, share = 0.985) => {
    if (!hand) {
        return hand;
    }
    const m = side === 1 ? 1 : -1;
    const sh = [m * Math.abs(shoulder[0]), shoulder[1], shoulder[2] || 0];
    const d = [hand.wrist[0] - sh[0], hand.wrist[1] - sh[1], hand.wrist[2] - sh[2]];
    const l = Math.hypot(d[0], d[1], d[2]);
    const most = (UPPER + FORE) * share;
    if (l <= most) {
        return hand;
    }
    return Object.assign({}, hand, {wrist: [sh[0] + d[0] * most / l, sh[1] + d[1] * most / l, sh[2] + d[2] * most / l]});
};

const DANCES = {wave, hattip, dab, horseride, macarena, letters, chicken, zombie, moonwalk, twist, runningman, charleston,
    cancan, sprinkler, robot, disco, shuffle, spin, jump};

/**
 * A frame of a move.
 *
 * Positions are in the body's frame where the move started (the avatar looks along -Z; its right
 * is +X), metres; the avatar builder blends the frame in and out by its weight.
 *
 * @param {string} name Move name (MOVES).
 * @param {number} elapsed ms since it started.
 * @param {Object} body {shoulder: [x, y, z] of the right shoulder, hipx (m), head: [x, y, z] of the
 *     head's centre, all from the body's centre; radius (m, the torso's), hat: {min, max} the hat's box
 *     in the same frame, or null}
 * @returns {Object} {weight, root: {x, y, z, yaw} (the whole avatar's offset and turn), tilt (radians,
 *     the torso sideways, + to its left), lean (forwards), head: {yaw, pitch, roll}, hands: [left,
 *     right] each null or {wrist, pole, up, forward, grip, point, roll}, feet: [left, right] each null
 *     or {x, z, lift, pitch} (planted there, the body's frame at the start; pitch: toe up positive)}
 */
export const moveFrame = (name, elapsed, body = {}) => {
    const move = Object.prototype.hasOwnProperty.call(MOVES, name) ? MOVES[name] : null;
    const duration = move ? move.duration : 0;
    const frame = {weight: gestureWeight(elapsed, duration), root: {x: 0, y: 0, z: 0, yaw: 0}, tilt: 0, lean: 0,
        head: {yaw: 0, pitch: 0, roll: 0}, hands: [null, null], feet: null};
    if (!frame.weight) {
        return frame;
    }
    const hipx = Math.abs(body.hipx || 0.085);
    const sh = body.shoulder || [0.15, 0.28, 0];
    DANCES[name](frame, elapsed / 1000, duration / 1000, {sh: sh, hipx: hipx, head: body.head || [0, 0.52, 0],
        home: homeFeet(hipx), r: Number(body.radius) || 0.18, hat: body.hat || null});
    frame.hands = frame.hands.map((hand, side) => withinReach(hand, side, sh));
    return frame;
};

// Actions: what one person does to another in a scene (house rules' cut scenes, 2026-12-13): a guard holds someone's
// arm and pushes them, and they fall on their backside and stand up again; two guards walk someone out by the arms
// (forwards, or pulled backwards), shove them, and they stumble forwards into the fall. Unlike a move, an action never moves the
// avatar across the floor (the scene moves the people) and one that holds stays at its last frame until it is ended.

/**
 * The actions an avatar can play (the avatar builder's act()): how long each takes (ms); hold: it stays at its last
 * frame until it is ended (armhold holds a person's arm; fall and stumble stay sitting on the floor; heldwalk is held
 * by the arms); after: it plays only from one of those actions' held frame (standup only after a fall or a stumble);
 * beside: how far to each side of the person held a guard walks (m, heldwalk); contact: when a shove starts moving
 * the person shoved (ms: start their stumble then); travel, lurch: the scene moves a stumbling person this far
 * forwards (m) over this long (ms, actionTravel()), and the fall follows where they stop.
 */
export const ACTIONS = Object.freeze({
    armhold: Object.freeze({duration: 300, hold: true}),
    push: Object.freeze({duration: 900}),
    fall: Object.freeze({duration: 1300, hold: true}),
    standup: Object.freeze({duration: 1600, after: Object.freeze(['fall', 'stumble'])}),
    heldwalk: Object.freeze({duration: 300, hold: true, beside: 0.5}),
    shove: Object.freeze({duration: 1100, contact: 300}),
    stumble: Object.freeze({duration: 2000, hold: true, travel: 1.0, lurch: 850}),
});

/** How long an action ended before its end (or a held one) takes to fade out (ms). */
export const ACT_STOP_MS = 250;

/** How long one action takes to give way to the next played on top of it (ms): no snap between them. */
export const ACT_BLEND_MS = 300;

/**
 * Sitting on the floor after a fall: the spine leaning back (radians, + forwards), the feet this far in front of
 * the hips' place (m) and this far apart beyond the hips, the hands propped behind (m behind the body's centre, out
 * beyond the shoulders) and the wrists this high over the floor.
 */
const FLOOR_SIT = Object.freeze({lean: -0.45, feet: 0.66, apart: 0.05, behind: 0.2, out: 0.11, wrist: 0.06});

/**
 * A foot of an action's frame: planted at [x, z] from the place the avatar stands or sits on (the body's frame), a
 * planted heel's toe up by pitch.
 *
 * @param {number} x Across (m).
 * @param {number} z Forwards is negative (m).
 * @param {number} pitch Toe up positive (radians).
 * @returns {Object} {x, z, lift, pitch}
 */
const actFoot = (x, z, pitch = 0) => ({x: x, z: z, lift: 0, pitch: pitch});

/**
 * The hands propped on the floor behind the body (sitting after a fall), right-arm values mirrored per side.
 *
 * @param {Object} b {sh, seat}
 * @param {number} side 0 left, 1 right.
 * @returns {Object} A hand of a frame.
 */
const propped = (b, side) => reachTo(side, [Math.abs(b.sh[0]) + FLOOR_SIT.out, FLOOR_SIT.wrist - b.seat, FLOOR_SIT.behind],
    [0.4, 0.3, -1], {up: 0, forward: 1, grip: 0.1});

/**
 * The feet of someone sitting on the floor: in front, a little apart, the heels down and the toes up.
 *
 * @param {Object} b {hipx}
 * @param {number} reach How far in front of the place (m).
 * @returns {Object[]} [left, right]
 */
const sittingFeet = (b, reach) => [0, 1].map((side) => actFoot((side === 1 ? 1 : -1) * (b.hipx + FLOOR_SIT.apart), -reach,
    0.35));

/**
 * Holding someone's arm: only the blend in and a slight lean towards them (the avatar builder puts the hands on the
 * arm, read every frame).
 *
 * @param {Object} frame
 * @param {number} t Seconds.
 * @param {number} end Seconds.
 */
const armhold = (frame, t, end) => {
    frame.weight = ramp(t, 0, end);
    frame.lean = 0.06;
};

/**
 * A two-handed shove: the hands come up to the chest, shoot out at chest height with the body leaning in, stay a
 * moment and come back down.
 *
 * @param {Object} frame
 * @param {number} t Seconds.
 * @param {number} end Seconds.
 * @param {Object} b {sh}
 */
const push = (frame, t, end, b) => {
    frame.weight = gestureWeight(t * 1000, end * 1000);
    const x = Math.abs(b.sh[0]);
    const ready = [0, 1].map((side) => reachTo(side, [x + 0.01, b.sh[1] - 0.14, -0.2], [1, -0.6, 0.3],
        {up: 1, forward: 0, grip: 0}));
    const out = [0, 1].map((side) => reachTo(side, [x + 0.02, b.sh[1] - 0.1, -0.47], [1, -0.4, 0.2],
        {up: 1, forward: 0, grip: 0}));
    const shove = ramp(t, 0.25, 0.42);
    frame.hands = [0, 1].map((side) => blendHand(ready[side], out[side], shove));
    frame.lean = -0.05 * bump(t, 0, 0.3) + 0.24 * shove * (1 - ramp(t, 0.6, end));
    frame.head.pitch = -0.06 * shove;
};

/**
 * A stumble back and a fall on the backside: the arms fly up as the body tips back, the body drops onto the floor,
 * the legs out in front, and the hands land propped behind; a small nod as it lands. Held sitting.
 *
 * @param {Object} frame
 * @param {number} t Seconds.
 * @param {number} end Seconds.
 * @param {Object} b {sh, hipx, seat}
 */
const fall = (frame, t, end, b) => {
    frame.weight = ramp(t, 0, 0.15);
    const x = Math.abs(b.sh[0]);
    const drop = ramp(t, 0.42, 0.95);
    frame.floor = drop;
    frame.lean = -0.25 * ramp(t, 0, 0.4) + (FLOOR_SIT.lean + 0.25) * drop;
    // The arms fly up and out as it tips back, then come down behind to break the fall.
    const flail = [0, 1].map((side) => {
        const wobble = 0.05 * Math.sin(t * Math.PI * 7 + side * 1.7);
        return reachTo(side, [x + 0.24, b.sh[1] + 0.2 + wobble, -0.12], [1, 0.2, 0.4], {up: 1, forward: 0, grip: 0});
    });
    const up = ramp(t, 0, 0.3);
    const down = ramp(t, 0.55, 1.0);
    frame.hands = [0, 1].map((side) => blendHand(blendHand(hang(b.sh, side), flail[side], up), propped(b, side), down,
        [x + 0.3, b.sh[1] - 0.1, 0.05]));
    frame.head.pitch = 0.2 * bump(t, 0.05, 0.7) - 0.12 * bump(t, 0.9, end) - 0.03 * ramp(t, 1.0, end);
    frame.feet = sittingFeet(b, FLOOR_SIT.feet);
    frame.feetweight = drop;
    frame.kneeup = drop;
};

/**
 * Standing up from the floor: the hands push off beside the hips as the feet come in and the body leans forwards,
 * the body rises over the feet, and the hands brush the seat of the trousers.
 *
 * @param {Object} frame
 * @param {number} t Seconds.
 * @param {number} end Seconds.
 * @param {Object} b {sh, hipx, seat}
 */
const standup = (frame, t, end, b) => {
    // From the fall's last frame (weight 1 at once), out at the end.
    frame.weight = 1 - ramp(t, end - 0.25, end);
    const x = Math.abs(b.sh[0]);
    const tuck = ramp(t, 0, 0.45);
    const rise = ramp(t, 0.4, 1.15);
    frame.floor = 1 - rise;
    frame.lean = FLOOR_SIT.lean * (1 - tuck) + 0.4 * tuck - 0.4 * ramp(t, 0.75, 1.3);
    const beside = [0, 1].map((side) => reachTo(side, [x + 0.12, FLOOR_SIT.wrist - b.seat, -0.04], [1, 0.4, 0.5],
        {up: 0, forward: 1, grip: 0}));
    const brush = [0, 1].map((side) => reachTo(side, [x - 0.02, -0.28 + 0.03 * Math.sin(t * Math.PI * 9 + side * Math.PI),
        0.13], [1, -0.2, -0.6], {up: 0.3, forward: 0, grip: 0}));
    frame.hands = [0, 1].map((side) => {
        const pushed = blendHand(propped(b, side), beside[side], tuck);
        const up = blendHand(pushed, hang(b.sh, side), ramp(t, 0.7, 1.05));
        return blendHand(up, brush[side], bump(t, 1.05, end - 0.05));
    });
    frame.head.pitch = -0.1 * tuck * (1 - ramp(t, 0.8, 1.2));
    // The feet come in under the knees, then stay where they stand.
    frame.feet = sittingFeet(b, FLOOR_SIT.feet * (1 - tuck) + 0.3 * tuck);
    frame.feetweight = 1 - ramp(t, 0.9, 1.2);
    frame.kneeup = 1 - rise;
};

/**
 * Being walked out by guards: the arms held a little back and out to the sides, where the guards hold them, the hands
 * loose, the body bent a little and the head down; pulled backwards (facing away from the way they go) the arms are
 * drawn further back and higher, and the head turns now and then to see where it is going. Each held arm tugs now and
 * then. The legs are the walk's (the scene moves the person). Held.
 */
const HELD = Object.freeze({out: 0.14, back: 0.1, drop: 0.43, pulledback: 0.22, pulleddrop: 0.36});

/**
 * Being walked out by guards (above).
 *
 * @param {Object} frame
 * @param {number} t Seconds.
 * @param {number} end Seconds.
 * @param {Object} b {sh}
 * @param {Object} o {backwards (boolean), held ([left, right] booleans: that arm is held; default both)}
 */
const heldwalk = (frame, t, end, b, o) => {
    frame.weight = ramp(t, 0, end);
    const x = Math.abs(b.sh[0]);
    const pulled = o.backwards ? 1 : 0;
    const back = mixn(HELD.back, HELD.pulledback, pulled);
    const drop = mixn(HELD.drop, HELD.pulleddrop, pulled);
    const held = Array.isArray(o.held) ? o.held : [true, true];
    frame.hands = [0, 1].map((side) => {
        if (!held[side]) {
            return null;
        }
        const tug = 0.025 * Math.sin(t * 5.1 + side * 2.3) * Math.max(0, Math.sin(t * 1.3 + side));
        return reachTo(side, [x + HELD.out + tug, b.sh[1] - drop, back + tug], [0.6, 0, 1], {up: 0, forward: 0.3, grip: 0.4});
    });
    frame.lean = pulled ? 0.14 : 0.05;
    frame.head.pitch = pulled ? 0.05 : 0.12;
    frame.head.yaw = pulled ? 0.35 * Math.sin(t * 0.7) : 0.12 * Math.sin(t * 0.9);
};

/**
 * A shove from holding someone's arm: the hands go from the arm to their back, shoot forwards with the body behind
 * them, let go, and come down. With nobody to shove (or once let go) the hands are a push's, from the chest out.
 * grip (s, the hands go from the arm to the back), push (s, start and end of the shove), release (s, they let go),
 * letgo (s, how long letting go takes), reach (m, how far forwards the hands shove).
 */
const SHOVE = Object.freeze({grip: 0.3, push: [0.3, 0.45], release: 0.47, letgo: 0.45, reach: 0.32});

/**
 * A shove (above). Besides a frame's own: grip (0..1, how much the hands are on the person), to (0..1, from the arm
 * to the back) and push (m forwards from there): the avatar builder puts the hands there.
 *
 * @param {Object} frame
 * @param {number} t Seconds.
 * @param {number} end Seconds.
 * @param {Object} b {sh}
 */
const shove = (frame, t, end, b) => {
    frame.weight = ramp(t, 0, 0.12) * (1 - ramp(t, end - 0.3, end));
    const x = Math.abs(b.sh[0]);
    const ready = [0, 1].map((side) => reachTo(side, [x + 0.01, b.sh[1] - 0.14, -0.2], [1, -0.6, 0.3],
        {up: 1, forward: 0, grip: 0}));
    const out = [0, 1].map((side) => reachTo(side, [x + 0.02, b.sh[1] - 0.1, -0.47], [1, -0.4, 0.2],
        {up: 1, forward: 0, grip: 0}));
    const go = ramp(t, SHOVE.push[0], SHOVE.push[1]);
    const down = ramp(t, 0.65, end - 0.1);
    frame.hands = [0, 1].map((side) => blendHand(blendHand(ready[side], out[side], go), hang(b.sh, side), down));
    frame.lean = -0.04 * bump(t, 0, SHOVE.push[0]) + 0.24 * go * (1 - ramp(t, 0.6, end));
    frame.head.pitch = -0.06 * go;
    frame.grip = 1 - ramp(t, SHOVE.release, SHOVE.release + SHOVE.letgo);
    frame.to = ramp(t, 0, SHOVE.grip);
    frame.push = go * SHOVE.reach;
};

/**
 * Shoved forwards into a fall: jolted, the head snaps back and the body pitches forwards ahead of the feet, the arms
 * reaching out in front, low, to keep balance, for a couple of steps (the scene moves the person: actionTravel()); then the
 * legs go and it is a fall onto the backside, held sitting on the floor. lean (radians forwards), arms (m: out beyond
 * the shoulder, down from it, in front), the fall's first seconds left out (s), and the time it takes to go from one to
 * the other (s).
 */
const STUMBLE = Object.freeze({lean: 0.32, arms: [0.12, 0.28, -0.34], skip: 0.15, blend: 0.3});

/**
 * Shoved forwards into a fall (above).
 *
 * @param {Object} frame
 * @param {number} t Seconds.
 * @param {number} end Seconds.
 * @param {Object} b {sh, hipx, seat}
 */
const stumble = (frame, t, end, b) => {
    const lurch = ACTIONS.stumble.lurch / 1000;
    frame.weight = ramp(t, 0, 0.2);
    const x = Math.abs(b.sh[0]);
    frame.lean = STUMBLE.lean * ramp(t, 0, 0.18);
    frame.head.pitch = -0.2 * bump(t, 0, 0.35) + 0.08 * ramp(t, 0.35, lurch);
    frame.hands = [0, 1].map((side) => {
        const wobble = 0.06 * Math.sin(t * 9 + side * 2.1);
        return reachTo(side, [x + STUMBLE.arms[0], b.sh[1] - STUMBLE.arms[1] + wobble, STUMBLE.arms[2] - wobble],
            [1, -0.3, 0.2], {up: 1, forward: 0, grip: 0});
    });
    const from = lurch - STUMBLE.blend / 2;
    if (t <= from) {
        return;
    }
    const fallen = {weight: 0, floor: 0, lean: 0, head: {yaw: 0, pitch: 0, roll: 0}, hands: [null, null], feet: null,
        feetweight: 0, kneeup: 0};
    fall(fallen, Math.min(t - from + STUMBLE.skip, ACTIONS.fall.duration / 1000), ACTIONS.fall.duration / 1000, b);
    fallen.weight = 1;
    const mixed = mixFrames(Object.assign({}, frame, {weight: 1}), fallen, ramp(t, from, from + STUMBLE.blend), b.sh);
    Object.assign(frame, mixed, {weight: frame.weight});
};

const ACTS = {armhold, push, fall, standup, heldwalk, shove, stumble};

/**
 * Two frames of actions blended: the one ending giving way to the next (ACT_BLEND_MS), as drawn (each by its weight). A
 * hand one of them leaves alone is taken as hanging at the side.
 *
 * @param {Object} a The frame giving way.
 * @param {Object} b The frame coming in.
 * @param {number} u 0 a .. 1 b.
 * @param {number[]} shoulder Right shoulder [x, y, z] in the body's frame.
 * @returns {Object} A frame (b's grip, to and push, if any).
 */
export const mixFrames = (a, b, u, shoulder = [0.15, 0.28, 0]) => {
    const weight = mixn(a.weight, b.weight, u);
    // How much of the pose drawn is b's.
    const k = weight > 0 ? u * b.weight / weight : 1;
    const scalar = (key) => mixn(Number(a[key]) || 0, Number(b[key]) || 0, k);
    const frame = Object.assign({}, b, {
        weight: weight,
        floor: scalar('floor'),
        lean: scalar('lean'),
        kneeup: scalar('kneeup'),
        head: {yaw: mixn(a.head.yaw, b.head.yaw, k), pitch: mixn(a.head.pitch, b.head.pitch, k),
            roll: mixn(a.head.roll, b.head.roll, k)},
        hands: [0, 1].map((side) => (a.hands[side] || b.hands[side] ? blendHand(a.hands[side] || hang(shoulder, side),
            b.hands[side] || hang(shoulder, side), k) : null)),
        feetweight: mixn(a.feet ? a.feetweight : 0, b.feet ? b.feetweight : 0, k),
    });
    if (a.feet && b.feet) {
        frame.feet = [0, 1].map((side) => Object.assign({}, b.feet[side], {x: mixn(a.feet[side].x, b.feet[side].x, k),
            z: mixn(a.feet[side].z, b.feet[side].z, k), pitch: mixn(a.feet[side].pitch, b.feet[side].pitch, k)}));
    } else {
        frame.feet = a.feet || b.feet || null;
    }
    return frame;
};

/**
 * How far the scene moves a person along their facing during an action, so far (m): a stumble's couple of steps
 * forwards, quick at first and slowing, over its lurch; nothing for the others.
 *
 * @param {string} name Action name.
 * @param {number} elapsed ms since it started.
 * @returns {number}
 */
export const actionTravel = (name, elapsed) => {
    const action = Object.prototype.hasOwnProperty.call(ACTIONS, name) ? ACTIONS[name] : null;
    if (!action || !action.travel || !(elapsed > 0)) {
        return 0;
    }
    const u = Math.min(1, elapsed / action.lurch);
    return action.travel * (1 - (1 - u) * (1 - u));
};

/**
 * The frame of an action.
 *
 * Positions are in the body's frame (the avatar looks along -Z, its right is +X), from the body's centre for the
 * hands and from the place it stands or sits on for the feet; the avatar builder blends the frame by its weight.
 *
 * @param {string} name Action name (ACTIONS).
 * @param {number} elapsed ms since it started.
 * @param {Object} body {shoulder: [x, y, z] of the right shoulder, hipx (m), seat (m, the body's centre above the floor
 *     when sitting on it)}
 * @param {Object} options The action's options (heldwalk: {backwards, held}).
 * @returns {Object} {weight (0..1), floor (0..1, how far down onto the floor the body is), lean (radians, + forwards),
 *     head: {yaw, pitch, roll}, hands: [left, right] each null or a hand, feet: null or [left, right] {x, z, lift,
 *     pitch}, feetweight (0..1), kneeup (0..1, the knees bend upwards: legs in front on the floor)}
 */
export const actionFrame = (name, elapsed, body = {}, options = {}) => {
    const action = Object.prototype.hasOwnProperty.call(ACTIONS, name) ? ACTIONS[name] : null;
    const frame = {weight: 0, floor: 0, lean: 0, head: {yaw: 0, pitch: 0, roll: 0}, hands: [null, null], feet: null,
        feetweight: 0, kneeup: 0};
    if (!action || !(elapsed >= 0)) {
        return frame;
    }
    const end = action.duration / 1000;
    // A held action stays at its last frame.
    const t = action.hold ? Math.min(elapsed / 1000, end) : elapsed / 1000;
    if (!action.hold && t >= end) {
        return frame;
    }
    const b = {sh: body.shoulder || [0.15, 0.28, 0], hipx: Math.abs(body.hipx || 0.085),
        seat: Number(body.seat) > 0 ? Number(body.seat) : 0.34};
    ACTS[name](frame, t, end, b, options && typeof options === 'object' ? options : {});
    frame.hands = frame.hands.map((hand, side) => withinReach(hand, side, b.sh));
    return frame;
};

/**
 * Small things people do while idle (an avatar no one is moving): name → {duration (ms), seated, standing (whether it
 * is done in a chair, standing), needs ('hat' or 'glasses': only when worn), not ('audience': never there, the fidget
 * context's flag)}.
 */
export const FIDGETS = Object.freeze({
    wrist: Object.freeze({duration: 2400, seated: true, standing: true}),
    scratch: Object.freeze({duration: 2200, seated: true, standing: true}),
    hat: Object.freeze({duration: 1700, seated: true, standing: true, needs: 'hat'}),
    glasses: Object.freeze({duration: 1300, seated: true, standing: true, needs: 'glasses'}),
    fold: Object.freeze({duration: 5200, seated: true, standing: true}),
    stretch: Object.freeze({duration: 2800, standing: true}),
    shift: Object.freeze({duration: 3200, standing: true}),
    settle: Object.freeze({duration: 1800, seated: true}),
    ankles: Object.freeze({duration: 7000, seated: true}),
    elbow: Object.freeze({duration: 5000, seated: true}),
    // Checking a phone (owner, 2026-12-04): seated only, and never in audience seating (a lecture hall, a theatre).
    phone: Object.freeze({duration: 6400, seated: true, not: 'audience'}),
});

/**
 * Folded arms (the fold fidget): the chest's front as a share of the body's radius (the trunk is flatter front to back),
 * and how far out from it each wrist goes [right, left] (m: the forearm's own thickness, the left over the right).
 */
const FOLD = Object.freeze({front: 0.82, out: [0.07, 0.1]});

/** How much of the arm's length a fidget's hand reaches out at most (the elbow always a little bent). */
const FIDGET_REACH = 0.88;

/** How long a fidget takes to blend in and out (ms): slower than a gesture's, it is done without hurry. */
const FIDGET_BLEND = 550;

/**
 * How much of a fidget shows at a moment (0..1): in and out over FIDGET_BLEND with no jolt at either end (smootherstep:
 * it starts and stops with no speed and no acceleration).
 *
 * @param {number} elapsed ms since it started.
 * @param {number} duration ms.
 * @returns {number}
 */
const fidgetWeight = (elapsed, duration) => {
    if (!(elapsed >= 0) || elapsed >= duration) {
        return 0;
    }
    const k = Math.min(1, elapsed / FIDGET_BLEND, (duration - elapsed) / FIDGET_BLEND);
    return k * k * k * (k * (k * 6 - 15) + 10);
};

/** How the idle time is cut up (ms): at most one fidget in each slot, starting at least FIDGET_LEAD into it. */
const FIDGET_SLOT = 14000;
const FIDGET_LEAD = 4000;

/**
 * A repeatable number in [0, 1) for two numbers (the same two give the same number in every browser).
 *
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
const hash01 = (a, b) => {
    const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * The fidget an idle avatar is doing at a moment, if any: a pure function of the person (seed) and the time, so
 * every browser shows the same one, placing the body any number of times gives the same, and no two people are in
 * step. About half of the 14 s slots hold one, at an irregular point in the slot.
 *
 * @param {number} seed 0..1 (seedOf()).
 * @param {number} now Time (ms).
 * @param {Object} ctx {seated, hat, glasses, audience (seated in audience seating)} (booleans).
 * @returns {Object|null} {name, start (ms)}
 */
export const fidgetAt = (seed, now, ctx = {}) => {
    if (!Number.isFinite(now)) {
        return null;
    }
    const names = Object.keys(FIDGETS).filter((n) => {
        const f = FIDGETS[n];
        return (ctx.seated ? f.seated : f.standing) && (!f.needs || !!ctx[f.needs]) && !(f.not && ctx[f.not]);
    });
    if (!names.length) {
        return null;
    }
    const shift = (Number(seed) || 0) * 997000;
    const slot = Math.floor((now + shift) / FIDGET_SLOT);
    if (hash01(seed * 1000 + 3, slot) > 0.5) {
        return null;
    }
    const name = names[Math.floor(hash01(slot, seed * 1000 + 7) * names.length) % names.length];
    const duration = FIDGETS[name].duration;
    const start = slot * FIDGET_SLOT - shift + FIDGET_LEAD + hash01(slot + 0.5, seed * 1000) *
        Math.max(0, FIDGET_SLOT - FIDGET_LEAD - duration);
    return now >= start && now < start + duration ? {name: name, start: start} : null;
};

/** How long idle eyes rest on one place (ms, on the person's own idle clock) before the next jump. */
const EYE_SLOT = 2300;

/**
 * Where idle eyes rest at a moment (radians from the head's ahead, yaw + to the left as the head's turn, pitch + up):
 * about half the time ahead, otherwise a small look aside, up or down, held and then a jump (a saccade) to the next, as
 * eyes move. A pure function of the person (seed) and the time, so no two people's eyes move together.
 *
 * @param {number} now Time (ms), the person's own idle clock; NaN for none.
 * @param {number} seed 0..1 (seedOf()).
 * @returns {Object} {yaw, pitch} (radians)
 */
export const idleEyes = (now, seed = 0) => {
    if (!Number.isFinite(now)) {
        return {yaw: 0, pitch: 0};
    }
    const s = Number(seed) || 0;
    const slot = Math.floor((now + s * 7919) / EYE_SLOT);
    if (hash01(slot, s * 1000 + 11) < 0.45) {
        return {yaw: 0, pitch: 0};
    }
    return {yaw: (hash01(slot + 0.3, s * 1000 + 13) * 2 - 1) * 0.25, pitch: (hash01(slot + 0.7, s * 1000 + 17) * 2 - 1) * 0.1};
};

/**
 * The pace of a person's own idle clock (breathing and the weight shift): no two people breathe in step.
 *
 * @param {number} seed 0..1 (seedOf()).
 * @returns {Object} {rate (0.88..1.21: a breath every 3.8 to 5.2 s), offset (ms)}
 */
export const idleClock = (seed) => {
    const s = Number(seed) || 0;
    return {rate: 0.88 + 0.33 * ((s * 7.77) % 1), offset: s * 1000003};
};

/**
 * How a person sits at ease (owner, 2026-12-03: "not just rigid, sitting, facing forwards"; MAVR Moodle's round 2: the
 * trunk, the legs and the hands differ visibly at 4 m). Each is one way of sitting:
 * - lean (radians, the trunk round the hips: + forwards, a slump or the forearms on the thighs; - back against a
 *   backrest), tilt (radians, sideways: + the weight on the left hip, the left shoulder lower); with no headset the
 *   head goes with the trunk (in a headset the real head is where it is, and the trunk follows it as ever);
 * - roll, look, nod (radians): where the head rests, a little to one side (roll), turned (look, + to the left) and
 *   bowed (nod, + down);
 * - cross (0..1): the ankles crossed, the left over the right;
 * - legs [left, right], each {apart (m, the knee further out), foot (m, the ankle in front of the knee: a leg stretched
 *   out; negative: tucked back under the seat), toe (radians, turned out)};
 * - hands [left, right], each one of these, with curl (0..1, the fingers loosely curled) and spread (0..1, laid out
 *   flat):
 *   - {on: 'thigh', along (share of the thigh from the hip), out (m), turn, roll (radians, fingers turned in, palm
 *     tipped out)};
 *   - {on: 'middle', along, above (m), x (m across, + to the hand's own side), turn}: the hands together on the lap,
 *     one over the other's wrist;
 *   - {on: 'seat', out (m beside the hip), back (m behind it), turn}: palm down on the seat beside the hip; only on a
 *     wide seat;
 *   - {on: 'table', x (m from the middle), in (m beyond the near edge), turn}: only with a table.
 * Those with table: true are only for a seat with a table in front of it, back: true only with a backrest, wide: true
 * only on a seat wide enough for a hand beside the hips (a bench, a sofa).
 */
export const SEAT_POSTURES = Object.freeze([
    {name: 'settled', lean: 0.05, tilt: 0.05, roll: 0.08, look: 0.07, nod: 0, cross: 0,
        legs: [{apart: 0.06, foot: 0.09, toe: 0.3}, {apart: 0.08, foot: 0.02, toe: 0.36}],
        hands: [{on: 'thigh', along: 0.5, out: 0.01, turn: 0.32, roll: 0.15, curl: 0.45, spread: 0},
            {on: 'thigh', along: 0.72, out: 0.02, turn: 0.2, roll: 0.1, curl: 0.35, spread: 0}]},
    {name: 'together', lean: 0.12, tilt: -0.03, roll: -0.06, look: 0, nod: 0.1, cross: 0,
        legs: [{apart: 0, foot: -0.2, toe: 0.05}, {apart: 0.02, foot: 0.1, toe: 0.15}],
        hands: [{on: 'middle', along: 0.5, above: 0, x: 0.01, turn: 0.95, curl: 0.3, spread: 0},
            {on: 'middle', along: 0.4, above: 0.03, x: 0.03, turn: 1.15, curl: 0.15, spread: 0.2}]},
    {name: 'knee', lean: 0.07, tilt: -0.08, roll: 0.05, look: -0.08, nod: 0.02, cross: 1,
        legs: [{apart: 0.02, foot: 0.16, toe: 0.08}, {apart: 0.03, foot: 0.18, toe: 0.2}],
        hands: [{on: 'thigh', along: 0.92, out: 0, turn: 0.25, roll: 0.1, curl: 0, spread: 0.35},
            {on: 'thigh', along: 0.6, out: 0.02, turn: 0.3, roll: 0.15, curl: 0.5, spread: 0}]},
    {name: 'forearms', lean: 0.3, tilt: 0, roll: 0, look: 0.05, nod: 0.12, cross: 0,
        legs: [{apart: 0.09, foot: 0.05, toe: 0.35}, {apart: 0.1, foot: 0.02, toe: 0.32}],
        hands: [{on: 'middle', along: 0.95, above: -0.01, x: 0.02, turn: 0.9, curl: 0.5, spread: 0},
            {on: 'middle', along: 0.9, above: 0.02, x: 0.04, turn: 1.1, curl: 0.4, spread: 0}]},
    {name: 'stretch', lean: 0.02, tilt: 0.07, roll: 0.07, look: 0.1, nod: -0.03, cross: 0,
        legs: [{apart: 0.03, foot: -0.12, toe: 0.12}, {apart: 0.06, foot: 0.24, toe: 0.3}],
        hands: [{on: 'thigh', along: 0.55, out: 0.02, turn: 0.3, roll: 0.15, curl: 0.2, spread: 0.2},
            {on: 'thigh', along: 0.45, out: 0.02, turn: 0.25, roll: 0.15, curl: 0.4, spread: 0}]},
    {name: 'back', back: true, lean: -0.3, tilt: 0.03, roll: 0.1, look: 0, nod: -0.06, cross: 1,
        legs: [{apart: 0.03, foot: 0.2, toe: 0.15}, {apart: 0.04, foot: 0.18, toe: 0.25}],
        hands: [{on: 'thigh', along: 0.45, out: 0.01, turn: 0.35, roll: 0.15, curl: 0.4, spread: 0},
            {on: 'thigh', along: 0.6, out: 0.02, turn: 0.25, roll: 0.1, curl: 0.15, spread: 0.25}]},
    {name: 'hip', wide: true, lean: 0, tilt: -0.13, roll: -0.08, look: -0.1, nod: 0, cross: 0,
        legs: [{apart: 0.02, foot: 0.15, toe: 0.12}, {apart: 0.04, foot: -0.14, toe: 0.25}],
        hands: [{on: 'thigh', along: 0.6, out: 0.01, turn: 0.3, roll: 0.15, curl: 0.4, spread: 0},
            {on: 'seat', out: 0.2, back: 0.02, turn: -1.1, curl: 0, spread: 0.45}]},
    {name: 'table', table: true, lean: 0.14, tilt: 0.03, roll: 0.03, look: 0, nod: 0.03, cross: 0,
        legs: [{apart: 0.04, foot: 0.06, toe: 0.2}, {apart: 0.05, foot: -0.1, toe: 0.25}],
        hands: [{on: 'thigh', along: 0.6, out: 0.01, turn: 0.3, roll: 0.15, curl: 0.4, spread: 0},
            {on: 'table', x: 0.16, 'in': 0.06, turn: 0.45, curl: 0.15, spread: 0.2}]},
    {name: 'tableboth', table: true, lean: 0.26, tilt: -0.02, roll: -0.03, look: 0.04, nod: 0.05, cross: 1,
        legs: [{apart: 0.03, foot: 0.12, toe: 0.15}, {apart: 0.03, foot: 0.1, toe: 0.15}],
        hands: [{on: 'table', x: 0.13, 'in': 0.08, turn: 0.75, curl: 0.3, spread: 0},
            {on: 'table', x: 0.09, 'in': 0.12, turn: 0.8, curl: 0.15, spread: 0.2}]},
]);

/** How long a person keeps one way of sitting (ms, the shortest and the longest), and how long a change takes. */
const SEAT_HOLD = Object.freeze({min: 35000, max: 70000, change: 2600});

/**
 * Watching themselves (See yourself), a person settles sooner and more often: the first way of sitting kept only 8 to
 * 12 s from opening it (MAVR Moodle: "nothing else happens in the time a person looks at themselves"), then each 15 to
 * 25 s.
 */
const SELF_HOLD = Object.freeze({first: [8000, 12000], min: 15000, max: 25000});

/**
 * The ways of sitting a seat allows: those needing a table, a backrest or a wide seat only with one; with a table its
 * two count four times (a hand on the table is the most natural there), with a backrest leaning back counts twice.
 *
 * @param {Object|boolean} place {table, back, wide} (booleans), or a boolean: whether there is a table.
 * @returns {Object[]} SEAT_POSTURES entries, some more than once.
 */
const seatWays = (place) => {
    const at = typeof place === 'object' && place !== null ? place : {table: !!place};
    const fits = (p) => (!p.table || at.table) && (!p.back || at.back) && (!p.wide || at.wide);
    const list = SEAT_POSTURES.filter(fits);
    if (at.table) {
        SEAT_POSTURES.filter((p) => p.table).forEach((p) => list.push(p, p, p));
    }
    if (at.back) {
        SEAT_POSTURES.filter((p) => p.back && fits(p)).forEach((p) => list.push(p));
    }
    return list;
};

/**
 * The way a person sits now (SEAT_POSTURES): a pure function of the person, the idle time and the seat, so every
 * browser shows the same and placing the body any number of times gives the same. Each person keeps one for their own
 * while (SEAT_HOLD), then eases into another; when still (reduced motion, or no idle life) they keep their own one.
 * Watching themselves (self: the idle time See yourself opened at) they change sooner and more often (SELF_HOLD).
 *
 * @param {number} seed 0..1 (seedOf()).
 * @param {number} now The idle time (ms), NaN for none.
 * @param {Object|boolean} place {table, back, wide}, or whether there is a table (seatWays()).
 * @param {boolean} still Never change.
 * @param {number} self The idle time (ms) See yourself opened at; NaN (the default) when not watching themselves.
 * @returns {Object} {from, to (SEAT_POSTURES entries), k (0..1 from from to to, eased)}
 */
export const seatPostureAt = (seed, now, place, still, self = NaN) => {
    const s = Number(seed) || 0;
    const list = seatWays(place);
    const pick = (slot) => list[Math.floor(hash01(slot + 0.25, s * 1000 + 29) * list.length) % list.length];
    if (still || !Number.isFinite(now)) {
        const one = pick(0);
        return {from: one, to: one, k: 1};
    }
    // Never the same twice in a row: the next one along instead.
    const at = (n) => {
        const p = pick(n);
        return p === pick(n - 1) ? list[(list.indexOf(p) + 1) % list.length] : p;
    };
    const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    if (Number.isFinite(self) && now >= self) {
        // Their own way first, for a short while (at a table one with a hand on it, where they see their hands); then
        // shorter holds of the ways that follow it.
        const tableways = list.filter((p) => p.table);
        const opening = tableways.length ? tableways[Math.floor(hash01(0.25, s * 1000 + 31) * tableways.length) %
            tableways.length] : pick(0);
        const first = SELF_HOLD.first[0] + (SELF_HOLD.first[1] - SELF_HOLD.first[0]) * ((s * 3.71) % 1);
        const since = now - self;
        if (since < first) {
            return {from: opening, to: opening, k: 1};
        }
        const hold = SELF_HOLD.min + (SELF_HOLD.max - SELF_HOLD.min) * ((s * 5.17) % 1);
        const slot = Math.floor((since - first) / hold);
        // The first change always changes (the next one along if it would be the same).
        const own = (n) => {
            if (n < 0) {
                return opening;
            }
            if (tableways.length) {
                // At a table, from one table way to the other: the hands stay in view.
                return tableways[(tableways.indexOf(opening) + n + 1) % tableways.length];
            }
            const p = at(n + 1000);
            return n === 0 && p === opening ? list[(list.indexOf(p) + 1) % list.length] : p;
        };
        const to = own(slot);
        const from = own(slot - 1);
        return {from: from, to: to, k: ease(Math.min(1, Math.max(0, (since - first - slot * hold) / SEAT_HOLD.change)))};
    }
    const hold = SEAT_HOLD.min + (SEAT_HOLD.max - SEAT_HOLD.min) * ((s * 13.37) % 1);
    const slot = Math.floor(now / hold);
    const to = at(slot);
    const from = at(slot - 1);
    const t = Math.min(1, Math.max(0, (now - slot * hold) / SEAT_HOLD.change));
    return {from: from, to: to, k: ease(t)};
};

/**
 * Small moves within a way of sitting while watching themselves (See yourself), so something happens in the seconds a
 * person looks: every 3.5 to 6 s one of a hand lifting and settling, a finger tap, a weight shift. A pure function of
 * the person and the idle time.
 *
 * @param {number} seed 0..1 (seedOf()).
 * @param {number} now The idle time (ms), NaN for none.
 * @returns {Object} {side (0 left, 1 right), lift (m, the hand up), tap (0..1, the fingers curling), tilt (radians,
 *     sideways)}
 */
export const seatSettleAt = (seed, now) => {
    const none = {side: 0, lift: 0, tap: 0, tilt: 0};
    if (!Number.isFinite(now)) {
        return none;
    }
    const s = Number(seed) || 0;
    const slotms = 3500 + 2500 * ((s * 2.93) % 1);
    const slot = Math.floor(now / slotms);
    const t = now - slot * slotms;
    const kind = hash01(slot + 0.61, s * 1000 + 41);
    const side = hash01(slot + 0.83, s * 1000 + 43) < 0.5 ? 0 : 1;
    // Up and down again, eased.
    const bump = (ms) => (t < ms ? Math.pow(Math.sin(Math.PI * t / ms), 2) : 0);
    if (kind < 0.4) {
        return {side: side, lift: 0.05 * bump(1600), tap: 0.25 * bump(1600), tilt: 0};
    }
    if (kind < 0.7) {
        // Three taps of the fingers.
        const tap = t < 1500 ? Math.pow(Math.sin(Math.PI * t / 500), 2) : 0;
        return {side: side, lift: 0.006 * tap, tap: 0.6 * tap, tilt: 0};
    }
    return {side: side, lift: 0, tap: 0, tilt: (side === 0 ? -1 : 1) * 0.05 * bump(2400)};
};

/**
 * Where a pocket watch is read, the right wrist (m, as PHONE_VIEW): in front of the chest, higher than the phone.
 */
const WATCH_VIEW = Object.freeze({x: 0.06, below: 0.42, ahead: 0.1});

/**
 * How far the fingers curl round the pocket watch lying in the palm (0 open, 1 as far as the grip's fist): cupped under
 * the case, not a fist round it (a grip held it outside the fingers until 2026-12-15).
 */
const WATCH_CUP = 0.55;

/**
 * The phone fidget in a tailcoat (body.prop 'watch'): the right hand to the waistcoat pocket at the waist, a pocket
 * watch out (frame.watch), held up in the palm at chest height, the head bowed to read it, a shorter look than the
 * phone's (no scrolling: one small tilt of the hand to the light), and back to the pocket; at rest for the end of the
 * slot, which is the phone's, so every browser keeps the same schedule.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds since it started.
 * @param {number} end Its length (s).
 * @param {Object} b As phoneCheck().
 */
const watchCheck = (frame, t, end, b) => {
    // The waistcoat pocket: on the right of the front, at the waist.
    const pocket = [0.07, -0.06, -(b.r + 0.03)];
    const back = Math.max(0, -(Number(b.seatlean) || 0));
    const view = [WATCH_VIEW.x, b.head[1] - WATCH_VIEW.below + 0.25 * back, -(b.r + WATCH_VIEW.ahead)];
    // Out between 0.8 and 1.5 s, read until 3.4 s, back in the pocket by 4.1 s.
    const done = Math.min(end - 0.7, 4.1);
    const up = ramp(t, 0.8, 1.5) * (1 - ramp(t, done - 0.7, done));
    const wrist = pocket.map((v, i) => v + (view[i] - v) * up);
    const tip = up * bump(t, 2.1, 2.9);
    // The fingers into the pocket, then the palm up under the watch, turned a little towards the face.
    const facing = [-0.25 * up, -0.6 + 0.85 * up + 0.08 * tip, -0.8 + 0.1 * up];
    frame.hands[1] = reachTo(1, wrist, [1, -0.6, 0.5 - 0.3 * up], {facing: facing, palm: 2.6 * up, cup: WATCH_CUP});
    frame.head.pitch = -0.1 * ramp(t, 0.2, 0.7) * (1 - up) - (0.5 + 0.4 * back) * up;
    frame.head.yaw = 0.04 * up;
    frame.lean = (0.04 + 0.7 * back) * up;
    frame.watch = t > 0.7 && t < done - 0.1 ? 1 : 0;
};

/**
 * Where the phone is looked at, the right wrist (m): x across, y below the head's centre, z in front of the torso's
 * surface (the torso's radius more): in front of the chest, a little inwards, on every body.
 */
const PHONE_VIEW = Object.freeze({x: 0.07, below: 0.48, ahead: 0.11});

/**
 * The phone fidget (in a tailcoat, watchCheck() instead): the right hand to the trouser pocket, the phone out
 * (frame.phone), up in front of the chest with the palm turned to the face, the head bowed to it, a thumb scrolling for
 * three seconds, and back to the pocket.
 *
 * @param {Object} frame The frame (changed).
 * @param {number} t Seconds since it started.
 * @param {number} end Its length (s).
 * @param {Object} b {sh, hipx, head, r, hat, seatlean (the way of sitting's lean, radians, - back)}
 */
const phoneCheck = (frame, t, end, b) => {
    if (b.prop === 'watch') {
        watchCheck(frame, t, end, b);
        return;
    }
    const pocket = [b.hipx + 0.05, -0.22, -0.12];
    // Leaning back (against a backrest), the person sits up most of the way to look (frame.lean), the phone a little
    // higher and the head bowed further for the rest.
    const back = Math.max(0, -(Number(b.seatlean) || 0));
    const view = [PHONE_VIEW.x, b.head[1] - PHONE_VIEW.below + 0.25 * back, -(b.r + PHONE_VIEW.ahead)];
    // 0 at the pocket, 1 where it is looked at; up between 0.9 and 1.8 s, down from end - 1.5 s.
    const up = ramp(t, 0.9, 1.8) * (1 - ramp(t, end - 1.5, end - 0.7));
    const wrist = pocket.map((v, i) => v + (view[i] - v) * up);
    // The thumb scrolls: the fingers close a little and open, the wrist rocks; a little lower in the second half.
    const scroll = up * Math.pow(Math.sin(Math.PI * Math.max(0, t - 1.8) / 0.7), 2);
    wrist[1] -= 0.015 * ramp(t, 3.2, 3.6) * up;
    // The fingers down into the pocket, then up and forwards with the palm (and the screen) to the face.
    const facing = [-0.2 * up, -0.85 + 1.75 * up, -0.45 - 0.1 * up];
    frame.hands[1] = reachTo(1, wrist, [1, -0.6, 0.5 - 0.3 * up], {facing: facing, palm: Math.PI * up,
        grip: 0.35 + 0.15 * scroll});
    frame.head.pitch = -0.12 * ramp(t, 0.2, 0.8) * (1 - up) - (0.45 + 0.4 * back) * up;
    frame.head.yaw = 0.06 * up;
    frame.lean = (0.03 + 0.7 * back) * up;
    frame.phone = t > 0.75 && t < end - 0.75 ? 1 : 0;
};

/**
 * One fidget's frame, in the shape of moveFrame()'s (no root and no steps), plus cross: crossed ankles (0..1).
 *
 * @param {string} name A FIDGETS name.
 * @param {number} elapsed ms since it started.
 * @param {Object} body As moveFrame()'s, plus seatlean (the way of sitting's lean now, radians; - back) and prop
 *     ('watch': the phone fidget takes out a pocket watch instead, worn with a tailcoat).
 * @returns {Object} {weight, tilt, lean, head, hands (each also arc: 1 to go round the shoulder on the way), cross, phone
 *     (0..1: a phone shows in the right hand at 1), watch (0..1: a pocket watch shows in the right hand at 1)}
 */
export const fidgetFrame = (name, elapsed, body = {}) => {
    const spec = Object.prototype.hasOwnProperty.call(FIDGETS, name) ? FIDGETS[name] : null;
    const duration = spec ? spec.duration : 0;
    const frame = {weight: fidgetWeight(elapsed, duration), tilt: 0, lean: 0, head: {yaw: 0, pitch: 0, roll: 0},
        hands: [null, null], cross: 0, phone: 0, watch: 0};
    if (!frame.weight) {
        return frame;
    }
    const t = elapsed / 1000;
    const end = duration / 1000;
    const sh = body.shoulder || [0.15, 0.28, 0];
    const b = {sh: sh, hipx: Math.abs(body.hipx || 0.085), head: body.head || [0, 0.52, 0],
        r: Number(body.radius) || 0.18, hat: body.hat || null, seatlean: body.seatlean, prop: body.prop};
    // How far into the fidget's held part (0 at the ends): it eases in and out inside the blend.
    const hold = ramp(t, 0.15, 0.55) * (1 - ramp(t, end - 0.55, end - 0.15));
    if (name === 'wrist') {
        // The left forearm comes up in front, the watch side up; a look down at it.
        frame.hands[0] = reachTo(0, [0.05, 0.08, -0.3], [1, -0.6, 0.3], {forward: 1, roll: 1.3, grip: 0.3});
        frame.head.yaw = 0.3 * hold;
        frame.head.pitch = -0.32 * hold;
    } else if (name === 'scratch') {
        // The right hand to the side of the head, low (under a hat's brim), the fingers rubbing.
        frame.hands[1] = reachTo(1, [0.14, Math.min(b.head[1] - 0.02, napeY(b) + 0.03), 0.03], [1, 0.2, 0.4],
            {up: 1, grip: 0.45 + 0.3 * Math.sin(t * 15)});
        frame.head.roll = -0.1 * hold;
        frame.head.pitch = -0.06 * hold;
    } else if (name === 'hat') {
        // The right hand to the brim and a small straightening tug.
        frame.hands[1] = reachTo(1, [0.14, b.head[1] + 0.04 - 0.01 * bump(t, 0.6, 1.1), -0.1], [1, -0.3, 0.1],
            {grip: 0.7, up: 1});
        frame.head.pitch = -0.05 * hold;
    } else if (name === 'glasses') {
        // A finger up to the bridge of the glasses, in front of the face.
        frame.hands[1] = reachTo(1, [0.05, b.head[1] - 0.16, -0.26], [1, -0.6, 0.2], {up: 1, point: 1});
        frame.head.pitch = -0.04 * hold;
    } else if (name === 'fold') {
        // The arms folded against the chest, each hand at the other elbow, the forearms on the body (pose audit
        // 2026-12-15: 8 and 13 cm out past its radius, they were held some 18 cm off it).
        frame.hands[1] = reachTo(1, [-0.1, 0.07, -(b.r * FOLD.front + FOLD.out[0])], [1, -0.3, 0.4], {grip: 0.6, forward: 0.2});
        frame.hands[0] = reachTo(0, [-0.1, 0.03, -(b.r * FOLD.front + FOLD.out[1])], [1, -0.4, 0.4], {grip: 0.6, forward: 0.2});
        frame.head.pitch = 0.04 * hold;
    } else if (name === 'stretch') {
        // Both arms up and out, a lean back and the face up.
        [0, 1].forEach((side) => {
            frame.hands[side] = aimArm(sh, side, [0.55, 0.83, -0.05], [0.45, 0.9, 0], {up: 1, grip: 0.1});
        });
        frame.head.pitch = 0.16 * hold;
        frame.lean = -0.05 * hold;
    } else if (name === 'shift') {
        // The weight onto one foot, the hips and shoulders tilting with it.
        frame.tilt = 0.05 * hold;
    } else if (name === 'settle') {
        // A shuffle in the chair: a little to one side and back.
        frame.tilt = 0.04 * bump(t, 0.1, end - 0.1);
        frame.lean = -0.04 * bump(t, 0.4, end - 0.1);
        frame.head.pitch = 0.04 * bump(t, 0.4, end - 0.1);
    } else if (name === 'ankles') {
        frame.cross = hold;
    } else if (name === 'elbow') {
        // Leaning a little on the left, the left forearm out on the armrest (within the seat).
        frame.tilt = 0.06 * hold;
        frame.hands[0] = reachTo(0, [0.26, -0.12, -0.12], [1, -0.2, 0.6], {grip: 0.2});
        frame.head.roll = 0.04 * hold;
    } else if (name === 'phone') {
        phoneCheck(frame, t, end, b);
    }
    frame.hands = fidgetHands(frame.hands, name, sh);
    return frame;
};

/**
 * A fidget's hands kept within reach, never a straight arm (at full stretch the elbow stopped dead in one frame and
 * sprang out again); a hand that goes up by the head goes round the shoulder on its way (arc), not through it.
 *
 * @param {Array} hands [left, right], each null or a hand.
 * @param {string} name The fidget.
 * @param {number[]} sh Right shoulder.
 * @returns {Array}
 */
const fidgetHands = (hands, name, sh) => {
    const round = ['scratch', 'hat', 'glasses', 'stretch'].includes(name) ? 1 : 0;
    return hands.map((hand, side) => {
        const kept = withinReach(hand, side, sh, FIDGET_REACH);
        return kept ? Object.assign({}, kept, {arc: round}) : kept;
    });
};

/**
 * The move to play next: one of names, never the one just played (when there is another).
 *
 * @param {string[]} names Moves to choose from.
 * @param {string|null} last The move played last.
 * @param {number} random 0..1 (Math.random()).
 * @returns {string|null}
 */
export const nextMove = (names, last, random) => {
    const list = names.filter((n) => n !== last);
    const from = list.length ? list : names;
    if (!from.length) {
        return null;
    }
    return from[Math.min(from.length - 1, Math.floor((Number(random) || 0) * from.length))];
};

/**
 * Poking a seated avatar (owner, 2026-12-05): a click on it flinches it away from the spot hit and it settles back.
 * rise: ms to the full flinch; settle: ms until it is back (exactly 0 from then); the most each part moves: lean (the
 * trunk back or forwards, rad), tilt (sideways, rad), turn (the chest's yaw, rad), head (rad), arm (the hand, m).
 * The counting and the bubble are poke.js's.
 */
export const POKE = Object.freeze({rise: 110, settle: 1000, lean: 0.22, tilt: 0.12, turn: 0.32, head: 0.3, arm: 0.1});

const mixPoint = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);

/**
 * Where on a body a point is: the part nearest to it, the head first when the point is within its radius.
 *
 * @param {number[]} point [x, y, z] in the avatar's frame (it faces -Z, x to its right).
 * @param {Object} joints {head: [x, y, z], headradius, neck, hips, shoulders: [left, right], elbows: [..], wrists: [..],
 *     knees: [..], ankles: [..]} in the same frame.
 * @returns {Object} {part: 'head'|'shoulder'|'chest'|'arm'|'leg', side: 0 left, 1 right (or -1)}
 */
export const pokeRegion = (point, joints) => {
    const p = point.map(Number);
    const near = (a, b) => {
        const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
        const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
        const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2));
        return Math.hypot(p[0] - a[0] - ab[0] * k, p[1] - a[1] - ab[1] * k, p[2] - a[2] - ab[2] * k);
    };
    if (Math.hypot(p[0] - joints.head[0], p[1] - joints.head[1], p[2] - joints.head[2]) <= (joints.headradius || 0.12)
        || p[1] > joints.head[1]) {
        return {part: 'head', side: -1};
    }
    const parts = [{part: 'chest', side: -1, d: near(joints.neck, joints.hips) - 0.06}];
    [0, 1].forEach((side) => {
        // A shoulder is the top of the trunk's side: nearer to it than to the chest's middle.
        parts.push({part: 'shoulder', side: side, d: Math.hypot(...[0, 1, 2].map((k) => p[k] - joints.shoulders[side][k])) - 0.07});
        parts.push({part: 'arm', side: side, d: Math.min(near(joints.elbows[side], joints.wrists[side]),
            near(mixPoint(joints.shoulders[side], joints.elbows[side], 0.35), joints.elbows[side]))});
        parts.push({part: 'leg', side: side, d: Math.min(near(joints.hips, joints.knees[side]),
            near(joints.knees[side], joints.ankles[side]))});
    });
    parts.sort((a, b) => a.d - b.d);
    return {part: parts[0].part, side: parts[0].side};
};

/**
 * How much of a flinch shows at a time after the poke: up quickly, back slowly, both eased, exactly 0 from settle on.
 *
 * @param {number} elapsed ms since the poke.
 * @returns {number} 0..1
 */
export const pokeWeight = (elapsed) => {
    if (!(elapsed > 0) || elapsed >= POKE.settle) {
        return 0;
    }
    return elapsed < POKE.rise ? smooth(elapsed / POKE.rise) : 1 - smooth((elapsed - POKE.rise) / (POKE.settle - POKE.rise));
};

/**
 * A soft limit: about x while small, never beyond most (a flurry of pokes adds up, a flinch stays a flinch).
 *
 * @param {number} x
 * @param {number} most
 * @returns {number}
 */
const soft = (x, most) => most * Math.tanh(x / most);

/**
 * The flinches of some pokes at a moment, added up and kept within POKE's limits: how far the trunk leans back (+) and
 * tilts (+ to the avatar's left), the chest turns (+ to the left), the head pitches up (+), rolls (+ to the left) and
 * turns, and each hand moves ([x, y, z] in the avatar's frame).
 *
 * @param {Object[]} pokes [{part, side, push: [x, y, z] (the way it was pushed, the avatar's frame), at (ms)}].
 * @param {number} now ms.
 * @returns {Object} {lean, tilt, turn, head: {pitch, roll, yaw}, hands: [[x, y, z], [x, y, z]], weight}
 */
export const pokeFrame = (pokes, now) => {
    const f = {lean: 0, tilt: 0, turn: 0, head: {pitch: 0, roll: 0, yaw: 0}, hands: [[0, 0, 0], [0, 0, 0]], weight: 0};
    (pokes || []).forEach((poke) => {
        const w = pokeWeight(now - poke.at);
        if (!w) {
            return;
        }
        f.weight = Math.max(f.weight, w);
        const push = unit3(poke.push || [0, 0, 1]);
        // Pushed from the front (push +z) the trunk goes back; from behind, forwards; from a side, it tilts away.
        const side = poke.side === 1 ? 1 : -1;
        if (poke.part === 'chest') {
            f.lean += push[2] * w;
            f.tilt += -push[0] * 0.6 * w;
        } else if (poke.part === 'shoulder') {
            // That shoulder goes back (a push on the right one from the front turns the chest to the right) and the
            // trunk gives a little.
            f.turn += -side * push[2] * w + 0.3 * push[0] * w;
            f.lean += 0.35 * push[2] * w;
            f.tilt += -push[0] * 0.5 * w;
        } else if (poke.part === 'head') {
            // The head tips away from the push: back from the front, down from behind, over from a side.
            f.head.pitch += push[2] * w;
            f.head.roll += -push[0] * w;
            f.head.yaw += 0.4 * push[0] * w;
            f.lean += 0.25 * push[2] * w;
        } else if (poke.part === 'arm') {
            // The hand goes the way it was pushed, the shoulder a little with it.
            [0, 1, 2].forEach((k) => {
                f.hands[poke.side][k] += push[k] * w;
            });
            f.turn += -side * 0.3 * push[2] * w;
        } else {
            // A leg (the feet stay planted on the floor): the whole trunk gives a little.
            f.lean += 0.4 * push[2] * w;
            f.tilt += -push[0] * 0.4 * w;
        }
    });
    f.lean = soft(f.lean * POKE.lean, POKE.lean);
    f.tilt = soft(f.tilt * POKE.tilt, POKE.tilt);
    f.turn = soft(f.turn * POKE.turn, POKE.turn);
    ['pitch', 'roll', 'yaw'].forEach((k) => {
        f.head[k] = soft(f.head[k] * POKE.head, POKE.head);
    });
    f.hands = f.hands.map((v) => v.map((x) => soft(x * POKE.arm, POKE.arm)));
    return f;
};
