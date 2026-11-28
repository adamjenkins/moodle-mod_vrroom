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
 * (live/avatarmodel) asks them for the frame it draws and blends the answer over its resting pose.
 *
 * Positions are in the body's frame (the avatar looks along -Z; its left is -X),
 * metres from the body's centre; side 0 is the left hand, 1 the right.
 *
 * @module     vrroomruntime_builtin/live/avatarmotion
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
 * A frame of a gesture.
 *
 * @param {string} name Gesture name (GESTURES).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {target: [x, y, z] in the body's frame (point), shoulder: [x, y, z] of the
 *     right shoulder in the body's frame}
 * @returns {Object} {weight (0..1), hands: [left, right] each {wrist [x, y, z], up (fingers up 0..1),
 *     forward (fingers forward 0..1), grip (0..1), point (0..1)} or null, head: {yaw, pitch, roll}}
 */
export const gestureFrame = (name, elapsed, options = {}) => {
    const duration = GESTURES[name] || 0;
    const weight = gestureWeight(elapsed, duration);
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
        // The right arm out towards the target, the index finger pointing.
        const shoulder = options.shoulder || [0.15, 0.25, 0];
        const target = options.target || [0.4, 0.25, -1];
        const d = [target[0] - shoulder[0], target[1] - shoulder[1], target[2] - shoulder[2]];
        const l = Math.hypot(d[0], d[1], d[2]) || 1;
        // Not behind the body: a target behind is pointed at from the side.
        const dir = [d[0] / l, d[1] / l, Math.min(0.2, d[2] / l)];
        const k = Math.hypot(dir[0], dir[1], dir[2]) || 1;
        const reach = 0.46 / k;
        frame.hands[1] = {wrist: [shoulder[0] + dir[0] * reach, shoulder[1] + dir[1] * reach, shoulder[2] + dir[2] * reach],
            up: 0, forward: 1, grip: 0, point: 1};
        frame.head.yaw = Math.atan2(-dir[0], -dir[2]) * 0.6;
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
 * The idle head: small, slow, never in step with another character's (each seed has its own rhythm),
 * a glance aside now and then.
 *
 * @param {number} now ms.
 * @param {number} seed 0..1.
 * @returns {Object} {yaw, pitch} radians.
 */
export const idleHead = (now, seed = 0) => {
    const s = now / 1000;
    const a = 0.7 + 0.5 * seed;
    const b = 1.3 + 0.7 * ((seed * 7.31) % 1);
    // A glance: about once every 7-11 s, a short turn to one side and back.
    const period = 7 + 4 * seed;
    const into = ((s + seed * 31) % period) / period;
    const glance = into < 0.12 ? Math.sin(into / 0.12 * Math.PI) * (seed > 0.5 ? 0.35 : -0.35) : 0;
    return {
        yaw: 0.05 * Math.sin(s * 0.31 * a + seed * 6) + 0.03 * Math.sin(s * 0.73 * b) + glance,
        pitch: 0.03 * Math.sin(s * 0.41 * b + seed * 4) - 0.02,
    };
};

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

/** Arm lengths of the avatar builder's skeleton (live/avatarbody ARM: upper arm, forearm), m. */
const UPPER = 0.27;
const FORE = 0.245;

/**
 * The moves an avatar can play, how long each lasts (ms) and what it needs: hat (only with a hat on).
 * The cat (live/creature) has its own: CAT_MOVES.
 */
export const MOVES = Object.freeze({
    wave: Object.freeze({duration: 2200}),
    spin: Object.freeze({duration: 2300}),
    shuffle: Object.freeze({duration: 2700}),
    disco: Object.freeze({duration: 2700}),
    jump: Object.freeze({duration: 1800}),
    robot: Object.freeze({duration: 2900}),
    hattip: Object.freeze({duration: 1600, hat: true}),
});

/** How far the waving hand turns about the forearm so its open palm faces the front (radians). */
const WAVE_TWIST = Math.PI;

/** The cat's moves (live/creature actions) and how long each lasts (ms). */
export const CAT_MOVES = Object.freeze({stretch: 2600, tailflick: 1600, pounce: 2000});

const unit3 = (v) => {
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / l, v[1] / l, v[2] / l];
};
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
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

/**
 * The feet where they stand (body's frame), for moves that step: [left, right] {x, z, lift}.
 *
 * @param {number} hipx The hip joint's distance from the middle (m).
 * @returns {Object[]}
 */
const homeFeet = (hipx) => [{x: -(Math.abs(hipx) + 0.012), z: 0.02, lift: 0}, {x: Math.abs(hipx) + 0.012, z: 0.02, lift: 0}];

/**
 * A frame of a move.
 *
 * Positions are in the body's frame where the move started (the avatar looks along -Z; its right
 * is +X), metres; the avatar builder blends the frame in and out by its weight.
 *
 * @param {string} name Move name (MOVES).
 * @param {number} elapsed ms since it started.
 * @param {Object} body {shoulder: [x, y, z] of the right shoulder, hipx (m), head: [x, y, z] of the
 *     head's centre, all from the body's centre}
 * @returns {Object} {weight, root: {x, y, z, yaw} (the whole avatar's offset and turn), tilt (radians,
 *     the torso sideways, + to its left), lean (forwards), head: {yaw, pitch, roll}, hands: [left,
 *     right] each null or {wrist, pole, up, forward, grip, point, roll}, feet: [left, right] each null
 *     or {x, z, lift} (planted there, the body's frame at the start)}
 */
// eslint-disable-next-line complexity
export const moveFrame = (name, elapsed, body = {}) => {
    const move = MOVES[name];
    const duration = move ? move.duration : 0;
    const frame = {weight: gestureWeight(elapsed, duration), root: {x: 0, y: 0, z: 0, yaw: 0}, tilt: 0, lean: 0,
        head: {yaw: 0, pitch: 0, roll: 0}, hands: [null, null], feet: null};
    if (!frame.weight) {
        return frame;
    }
    const t = elapsed / 1000;
    const end = duration / 1000;
    const sh = body.shoulder || [0.15, 0.28, 0];
    const hipx = Math.abs(body.hipx || 0.085);
    const head = body.head || [0, 0.52, 0];
    const home = homeFeet(hipx);
    if (name === 'wave') {
        frame.hands[1] = waveArm(sh, t);
        frame.head.roll = -0.08;
        frame.head.yaw = -0.08;
        frame.tilt = -0.035;
        frame.root.x = 0.015;
    } else if (name === 'spin') {
        // A dip, a full turn on the spot, and a finish: one arm high, the other on the hip.
        const turn = ramp(t, 0.3, 1.45);
        frame.root.yaw = Math.PI * 2 * turn;
        frame.root.y = -0.04 * bump(t, 0.05, 0.45) - 0.03 * bump(t, 1.35, 1.75);
        const finish = ramp(t, 1.4, 1.7);
        const out = aimArm(sh, 1, [1, -0.55, -0.15], [0.5, -0.1, -1], {grip: 0.3});
        const high = aimArm(sh, 1, [0.75, 1, -0.35], [0.55, 1, -0.3], {point: 1, up: 1});
        frame.hands[1] = finish > 0 ? Object.assign({}, high, {wrist: mix3(out.wrist, high.wrist, finish),
            pole: mix3(out.pole, high.pole, finish)}) : out;
        const lout = aimArm(sh, 0, [1, -0.55, -0.15], [0.5, -0.1, -1], {grip: 0.3});
        const hip = onHip(sh, 0, hipx);
        frame.hands[0] = finish > 0 ? Object.assign({}, hip, {wrist: mix3(lout.wrist, hip.wrist, finish),
            pole: mix3(lout.pole, hip.pole, finish)}) : lout;
        frame.head.pitch = 0.12 * finish;
        frame.head.yaw = -0.25 * finish;
        frame.tilt = 0.05 * finish;
    } else if (name === 'shuffle') {
        // Side to side on the beat, the knees giving, the shoulders against the hips, the feet stepping out.
        const beat = 0.5;
        const into = ramp(t, 0.15, 0.4) * (1 - ramp(t, end - 0.45, end - 0.2));
        const sway = Math.sin((t / beat) * Math.PI) * into;
        const dip = Math.abs(Math.sin((t / beat) * Math.PI)) * into;
        frame.root.x = 0.055 * sway;
        frame.root.y = -0.045 * dip;
        frame.tilt = -0.08 * sway;
        frame.head.yaw = 0.18 * sway;
        frame.head.roll = 0.05 * sway;
        const right = Math.max(0, sway);
        const left = Math.max(0, -sway);
        frame.feet = [{x: home[0].x - 0.09 * left, z: home[0].z, lift: 0.045 * bump(left, 0, 1)},
            {x: home[1].x + 0.09 * right, z: home[1].z, lift: 0.045 * bump(right, 0, 1)}];
        frame.hands[1] = reachTo(1, [0.2, 0.04 + 0.03 * dip, -0.26 + 0.07 * sway], [1, -0.6, 0.4], {grip: 1, forward: 1});
        frame.hands[0] = reachTo(0, [0.2, 0.04 + 0.03 * dip, -0.26 - 0.07 * sway], [1, -0.6, 0.4], {grip: 1, forward: 1});
    } else if (name === 'disco') {
        // The disco point: the right arm straight, diagonally up and out, the index finger pointing, the
        // hip pushed to the other side and the left hand on it; the pointing arm sweeps down across the
        // body to the left hip and back up, twice. The hand stays well away from the head.
        const into = ramp(t, 0.1, 0.35) * (1 - ramp(t, end - 0.45, end - 0.2));
        const beat = 0.6;
        const phase = Math.max(0, t - 0.35) / beat;
        // 1 up, 0 down: up for most of each beat, a quick sweep down and back.
        const hi = phase <= 0 ? 1 : 1 - bump(phase % 2, 0.9, 1.9);
        // Nearly straight (a slight bend gives the elbow a side to go), the elbow always down and out.
        const up = aimArm(sh, 1, [0.6, 0.74, -0.28], [0.56, 0.8, -0.24], {point: 1});
        const low = [-0.16, -0.3, -0.26];
        // The sweep curves out in front of the chest, away from the face.
        const front = [0.2, 0.1, -0.5];
        const u = 1 - hi;
        const swept = [0, 1, 2].map((k) => (1 - u) * (1 - u) * up.wrist[k] + 2 * u * (1 - u) * front[k] + u * u * low[k]);
        frame.hands[1] = Object.assign({}, up, {wrist: swept, pole: [0.5, -1, 0.15]});
        frame.hands[0] = onHip(sh, 0, hipx);
        // The hip out to the left (away from the point), the shoulders tipping towards the point.
        frame.root.x = -0.035 * into;
        frame.root.y = -0.025 * (1 - hi) * into;
        frame.tilt = -0.08 * into;
        frame.head.yaw = (-0.25 * hi + 0.15 * (1 - hi)) * into;
        frame.head.pitch = (0.22 * hi - 0.12 * (1 - hi)) * into;
        frame.feet = [{x: home[0].x - 0.06 * into, z: home[0].z, lift: 0},
            {x: home[1].x + 0.03 * into, z: home[1].z - 0.04 * into, lift: 0.01 * into}];
    } else if (name === 'jump') {
        // Crouch, spring, arms up in the air, land with the knees giving, stand.
        const crouch = 0.1 * bump(t, 0.1, 0.62);
        const fly = t > 0.55 && t < 0.98 ? Math.sin(((t - 0.55) / 0.43) * Math.PI) * 0.2 : 0;
        const land = 0.08 * bump(t, 0.92, 1.4);
        frame.root.y = fly - crouch - land;
        frame.feet = home.map((f) => ({x: f.x, z: f.z, lift: fly}));
        const back = reachTo(1, [0.26, -0.33, 0.12], [0.6, 0, 1]);
        const arms = ramp(t, 0.42, 0.62) * (1 - ramp(t, 1.0, 1.35));
        const windup = bump(t, 0.05, 0.6);
        [0, 1].forEach((side) => {
            const m = side === 1 ? 1 : -1;
            const b = Object.assign({}, back, {wrist: [m * back.wrist[0], back.wrist[1], back.wrist[2]],
                pole: [m * back.pole[0], back.pole[1], back.pole[2]]});
            const v = aimArm(sh, side, [0.6, 1, -0.2], [0.35, 1, -0.1], {up: 1});
            const rest = reachTo(side, [Math.abs(sh[0]) + 0.08, -0.45, -0.04], [1, -0.4, 1]);
            const w1 = mix3(rest.wrist, b.wrist, windup);
            frame.hands[side] = Object.assign({}, v, {wrist: mix3(w1, v.wrist, arms), pole: mix3(b.pole, v.pole, arms),
                up: arms});
        });
        frame.head.pitch = 0.22 * arms - 0.1 * crouch / 0.1;
        frame.lean = 0.12 * crouch / 0.1;
    } else if (name === 'robot') {
        // Stiff right angles, a new pose every beat, snapping between them; the head clicks round.
        const poses = [
            [[1, 0, 0], [0, 1, 0], [1, -1, 0.2], [0, -0.2, -1], 0.4],
            [[1, -1, 0.2], [0, -0.2, -1], [1, 0, 0], [0, 1, 0], -0.4],
            [[1, 0, 0], [0, -1, 0], [1, 0, 0], [0, 1, 0], 0],
            [[1, -0.2, -1], [-0.6, 0, -1], [1, -0.2, -1], [-0.6, 0, -1], 0.3],
        ];
        const beat = 0.45;
        const step = Math.max(0, (t - 0.3) / beat);
        const i = Math.min(poses.length - 1, Math.floor(step));
        const prev = poses[Math.max(0, i - 1)];
        const next = poses[i];
        const snap = i === 0 ? 1 : smooth((step - i) / 0.25);
        const into = ramp(t, 0.1, 0.3);
        const r = aimArm(sh, 1, mix3(prev[0], next[0], snap), mix3(prev[1], next[1], snap), {up: 1});
        const l = aimArm(sh, 0, mix3(prev[2], next[2], snap), mix3(prev[3], next[3], snap), {up: 1});
        frame.hands = [l, r];
        frame.head.yaw = (prev[4] + (next[4] - prev[4]) * snap) * into;
        frame.root.y = -0.012 * bump(step - i, 0, 0.3);
    } else if (name === 'hattip') {
        // The right hand to the brim at the side of the front, a nod, and back.
        const reach = ramp(t, 0.1, 0.5) * (1 - ramp(t, 1.0, 1.4));
        // The wrist just under the brim at the side: the hand, beyond it, meets the brim.
        const brim = reachTo(1, [0.14, head[1] + 0.04, -0.1], [1, -0.3, 0.1], {grip: 0.7, up: 1});
        const rest = reachTo(1, [Math.abs(sh[0]) + 0.08, -0.45, -0.04], [1, -0.4, 1]);
        frame.hands[1] = Object.assign({}, brim, {wrist: mix3(rest.wrist, brim.wrist, reach)});
        frame.head.pitch = -0.22 * bump(t, 0.45, 1.05);
        frame.head.roll = -0.06 * reach;
        frame.head.yaw = -0.1 * reach;
        frame.tilt = -0.02 * reach;
    }
    return frame;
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
