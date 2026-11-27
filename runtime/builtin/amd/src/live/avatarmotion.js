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
        // The right hand raised beside the head, waving from the elbow.
        frame.hands[1] = {wrist: [0.27 + 0.06 * Math.sin(s * Math.PI * 5), 0.46, -0.06], up: 1, forward: 0, grip: 0,
            point: 0};
        frame.head.roll = -0.06;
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
