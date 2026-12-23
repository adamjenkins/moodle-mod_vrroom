// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.

/**
 * What people do at the places of their round (a routine's stops, "do"): look round, reach up to a lamp or a shelf, wipe a
 * table, work with both hands, bend to something low, stretch. Loading this module adds them to the library of actions
 * (actions.js), so an avatar plays one with its own gesture(id, {seed, looking}):
 * - seed: any number, another for each time; it changes which hand leads, the pace and the size a little. The same number
 *   gives the same motion, so every browser of a live room can show the same. Without it, the plain motion.
 * - looking: the avatar is looking at a thing (lookAt()): the head's own bow or lift is then left to that look.
 *
 * A place on the arm's way is given for the right arm, from its shoulder: [outwards, up, forwards is negative], in metres,
 * so it holds for every body shape.
 *
 * @module     vrroomruntime_builtin/roundmoves
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {entryOf, register} from 'vrroomruntime_builtin/actions';

/** The motions by id, and how long each lasts (ms). The server's list: scene_validator::ROUND_ACTS. */
export const ROUND_ACTS = Object.freeze({
    look: Object.freeze({ms: 6000}),
    reach: Object.freeze({ms: 5600}),
    wipe: Object.freeze({ms: 6000}),
    work: Object.freeze({ms: 6400}),
    bend: Object.freeze({ms: 4800}),
    stretch: Object.freeze({ms: 5000}),
});

/** How far somebody who bends leans forwards (radians) and goes down in the knees (m), and how far one leans over a table. */
const LOW = Object.freeze({lean: 0.9, drop: 0.32, table: 0.2});

/** What somebody does with the cloth or tool they hold: it stays in the hand (the others put it away meanwhile). */
const WITH_IT = Object.freeze(['wipe', 'work', 'bend']);

/** The furthest a wrist goes from its shoulder (m): the arm is 0.515 long, and its elbow stays a little bent. */
const REACH = 0.484;

/** The shoulder where an avatar gives none (as avatarmotion gestureFrame()). */
const SHOULDER = Object.freeze([0.15, 0.28, 0]);

/** The hand hanging at the side, the palm to the leg: where every motion starts and ends. */
const HANG = Object.freeze({at: Object.freeze([0.075, -0.47, -0.03]), pole: Object.freeze([1, -0.4, 1]), up: -0.9, grip: 0,
    inward: 0, turn: 1.2});

/** How much of the head's own bow or lift is left while it looks at a thing. */
const LOOKING = 0.15;

/**
 * 0..1 between a and b, starting and stopping without a jolt; 0 before, 1 after.
 *
 * @param {number} t Time (s).
 * @param {number} a Start (s).
 * @param {number} b End (s).
 * @returns {number}
 */
const ease = (t, a, b) => {
    const k = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return k * k * k * (k * (k * 6 - 15) + 10);
};

/**
 * A small difference from one time to the next.
 *
 * @param {Object} options The gesture's options ({seed}).
 * @param {number} k Which difference (each its own number).
 * @returns {number} -1..1; 0 without a seed.
 */
const vary = (options, k) => {
    if (!Number.isFinite(options.seed)) {
        return 0;
    }
    const x = Math.sin(options.seed * 127.1 + k * 311.7) * 43758.5453;
    return 2 * (x - Math.floor(x)) - 1;
};

/**
 * The hand that leads: the right one when it holds something (a cloth), else one or the other.
 *
 * @param {Object} options The gesture's options.
 * @returns {number} 0 left, 1 right.
 */
const leading = (options) => (!options.holding && vary(options, 1) < 0 ? 0 : 1);

/**
 * How far the hands are from hanging (0) to where they work (1).
 *
 * @param {number} t Time (s).
 * @param {number} end The motion's length (s).
 * @param {number} over How long the way there takes, and the way back (s).
 * @param {number} late How much later this hand sets off (s).
 * @returns {number} 0..1
 */
const there = (t, end, over, late = 0) => ease(t, 0.1 + late, 0.1 + late + over) * (1 - ease(t, end - 0.15 - over, end - 0.15));

/**
 * A hand on its way from hanging at the side to a place, round the front of the body, never beyond the arm.
 *
 * @param {Object} options The gesture's options ({shoulder}).
 * @param {number} side 0 left, 1 right.
 * @param {Object} goal {at, pole (where the elbow points), up (the fingers: -1 down, 0 forwards, 1 up), grip (0..1), inward
 *     (radians the palm turns to the other hand)}, for the right arm.
 * @param {number[]} via The place its way bends towards.
 * @param {number} u 0 hanging .. 1 there.
 * @returns {Object} A hand of a gesture's frame.
 */
const handTo = (options, side, goal, via, u) => {
    const m = side === 1 ? 1 : -1;
    const shoulder = options.shoulder || SHOULDER;
    const mix = (a, b) => a + (b - a) * u;
    const at = [0, 1, 2].map((k) => (1 - u) * (1 - u) * HANG.at[k] + 2 * u * (1 - u) * via[k] + u * u * goal.at[k]);
    const within = Math.min(1, REACH / Math.hypot(at[0], at[1], at[2]));
    return {
        wrist: [m * (Math.abs(shoulder[0]) + at[0] * within), shoulder[1] + at[1] * within, (shoulder[2] || 0) + at[2] * within],
        pole: [m * mix(HANG.pole[0], goal.pole[0]), mix(HANG.pole[1], goal.pole[1]), mix(HANG.pole[2], goal.pole[2])],
        up: mix(HANG.up, goal.up),
        forward: 0,
        grip: mix(HANG.grip, goal.grip),
        point: 0,
        roll: -m * mix(HANG.inward, goal.inward || 0),
        twist: -m * mix(HANG.turn, 0),
    };
};

/**
 * The head's bow (-) or lift (+) of a motion: little of it while the avatar looks at a thing.
 *
 * @param {Object} options The gesture's options ({looking}).
 * @param {number} pitch Radians.
 * @returns {number}
 */
const bow = (options, pitch) => pitch * (options.looking ? LOOKING : 1);

/**
 * Looking round, slowly: to one side, to the other a little higher, and back.
 *
 * @param {Object} frame The gesture's frame (changed).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {seed, looking}
 */
const look = (frame, elapsed, options) => {
    const t = elapsed / 1000;
    const first = leading(options) === 1 ? -1 : 1;
    const one = first * (0.58 + 0.12 * vary(options, 2));
    const other = -first * (0.5 + 0.14 * vary(options, 3));
    const turn = 2.2 + 0.25 * vary(options, 4);
    const second = ease(t, turn, turn + 1.9);
    const home = 1 - ease(t, 4.6, 5.85);
    frame.head.yaw = (one * ease(t, 0.1, 1.3) + (other - one) * second) * home;
    frame.head.pitch = bow(options, -0.05 * ease(t, 0.1, 1.3) + (0.17 + 0.06 * vary(options, 5)) * second) * home;
};

/**
 * Both hands up to a thing at head height; the leading one sees to it, the other steadies it.
 *
 * @param {Object} frame The gesture's frame (changed).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {seed, looking, shoulder}
 */
const reach = (frame, elapsed, options) => {
    const t = elapsed / 1000;
    const end = ROUND_ACTS.reach.ms / 1000;
    const lead = leading(options);
    const beat = 2 * Math.PI * t / (1.5 + 0.2 * vary(options, 2));
    const high = 0.02 * vary(options, 3);
    const via = [0.04, -0.1, -0.42];
    frame.hands[lead] = handTo(options, lead, {at: [-0.02 + 0.015 * Math.cos(beat), 0.3 + high + 0.02 * Math.sin(beat), -0.31],
        pole: [0.7, -1, 0.1], up: 0.75, grip: 0.4 + 0.2 * Math.sin(beat), inward: 0.3}, via, there(t, end, 1.5));
    frame.hands[1 - lead] = handTo(options, 1 - lead, {at: [-0.04, 0.22 + high, -0.33], pole: [0.7, -1, 0.1], up: 0.6, grip: 0.3,
        inward: 0.5}, via, there(t, end, 1.5, 0.18));
    frame.head.pitch = bow(options, 0.24) * there(t, end, 1.2);
};

/**
 * Wiping a table: one flat hand goes round over it, the other leans on its edge.
 *
 * @param {Object} frame The gesture's frame (changed).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {seed, looking, shoulder}
 */
const wipe = (frame, elapsed, options) => {
    const t = elapsed / 1000;
    const end = ROUND_ACTS.wipe.ms / 1000;
    const lead = leading(options);
    const on = there(t, end, 1.1);
    const round = 2 * Math.PI * t / (1.5 + 0.2 * vary(options, 2)) * (vary(options, 3) < 0 ? -1 : 1);
    const wide = 0.085 + 0.015 * vary(options, 4);
    const via = [0.05, -0.36, -0.28];
    frame.hands[lead] = handTo(options, lead, {at: [wide * Math.sin(round), -0.4, -0.2 + 0.035 * Math.cos(round)],
        pole: [0.7, -0.1, 1], up: -0.2, grip: 0, inward: 0}, via, on);
    frame.hands[1 - lead] = handTo(options, 1 - lead, {at: [0.06, -0.41, -0.17], pole: [0.8, -0.1, 1], up: -0.2, grip: 0,
        inward: 0}, via, there(t, end, 1.1, 0.12));
    // A cloth lies on the table under the hand.
    frame.hands[lead].flat = on;
    frame.lean = LOW.table * on;
    frame.head.pitch = bow(options, -0.36) * on;
    // The head follows the hand a little.
    frame.head.yaw = -(lead === 1 ? 1 : -1) * (0.08 + 0.06 * Math.sin(round - 0.4)) * on;
};

/**
 * Both hands busy with something at waist height: the leading one turns and presses, the other holds.
 *
 * @param {Object} frame The gesture's frame (changed).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {seed, looking, shoulder}
 */
const work = (frame, elapsed, options) => {
    const t = elapsed / 1000;
    const end = ROUND_ACTS.work.ms / 1000;
    const lead = leading(options);
    const on = there(t, end, 1);
    const beat = 2 * Math.PI * t / (1.3 + 0.2 * vary(options, 2));
    const slow = 2 * Math.PI * (t / 2.9 + 0.5 * vary(options, 3));
    const via = [0.05, -0.36, -0.26];
    frame.hands[lead] = handTo(options, lead, {at: [-0.05 + 0.025 * Math.sin(beat), -0.31 + 0.02 * Math.sin(slow),
        -0.26 + 0.02 * Math.cos(beat)], pole: [0.6, -0.4, 1], up: -0.1, grip: 0.45 + 0.25 * Math.sin(beat), inward: 0.6}, via, on);
    frame.hands[1 - lead] = handTo(options, 1 - lead, {at: [-0.05, -0.33 + 0.01 * Math.sin(slow + 1), -0.25],
        pole: [0.6, -0.4, 1], up: -0.05, grip: 0.4, inward: 1}, via, there(t, end, 1, 0.1));
    frame.head.pitch = bow(options, -0.34 + 0.05 * Math.sin(slow)) * on;
    frame.head.roll = 0.05 * vary(options, 4) * on;
};

/**
 * Down to something low, and up: the trunk leans and the knees bend, one hand goes down in front and closes, the other to the
 * thigh, the head bowed.
 *
 * @param {Object} frame The gesture's frame (changed).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {seed, looking, shoulder}
 */
const bend = (frame, elapsed, options) => {
    const t = elapsed / 1000;
    const end = ROUND_ACTS.bend.ms / 1000;
    const lead = leading(options);
    const over = 1.4 + 0.15 * vary(options, 2);
    const closed = ease(t, 1.7, 2.3) * (1 - ease(t, end - 1.1, end - 0.4));
    const stir = Math.sin(2 * Math.PI * t / 1.7);
    frame.hands[lead] = handTo(options, lead, {at: [-0.06 + 0.02 * vary(options, 3), -0.46 + 0.01 * stir, -0.12],
        pole: [0.6, -0.1, 1], up: -0.7, grip: 0.1 + 0.6 * closed, inward: 0.2}, [0.05, -0.4, -0.26], there(t, end, over));
    frame.hands[1 - lead] = handTo(options, 1 - lead, {at: [0.01, -0.41, -0.14], pole: [1, -0.1, 0.8], up: -0.55, grip: 0,
        inward: 0}, [0.07, -0.43, -0.13], there(t, end, over, 0.1));
    frame.lean = LOW.lean * there(t, end, over);
    frame.drop = LOW.drop * there(t, end, over);
    frame.head.pitch = bow(options, -0.52) * there(t, end, over);
};

/**
 * A stretch: both arms up and out, one a moment after the other, the face up.
 *
 * @param {Object} frame The gesture's frame (changed).
 * @param {number} elapsed ms since it started.
 * @param {Object} options {seed, looking, shoulder}
 */
const stretch = (frame, elapsed, options) => {
    const t = elapsed / 1000;
    const end = ROUND_ACTS.stretch.ms / 1000;
    const lead = leading(options);
    const wide = 0.22 + 0.03 * vary(options, 2);
    const further = 0.03 * ease(t, 1.7, end - 1.7);
    [0, 1].forEach((side) => {
        frame.hands[side] = handTo(options, side, {at: [wide + further, 0.41, -0.03], pole: [1, -0.5, 0.3], up: 0.95, grip: 0.35,
            inward: 0}, [0.42, -0.04, -0.3], there(t, end, 1.6, side === lead ? 0 : 0.14));
    });
    const on = there(t, end, 1.4);
    frame.head.pitch = bow(options, 0.2) * on;
    frame.head.roll = 0.05 * vary(options, 3) * on;
};

/** How each one moves: motion(frame, elapsed, options), called by avatarmotion gestureFrame(). */
const MOTIONS = {look, reach, wipe, work, bend, stretch};

// Not for a list of gestures (listed): the server knows these as things to do on a round only.
Object.keys(ROUND_ACTS).filter((id) => !entryOf('gesture', id)).forEach((id) => {
    register(id, {ms: ROUND_ACTS[id].ms, head: id === 'look', listed: false, keeps: WITH_IT.includes(id),
        motion: MOTIONS[id]});
});

/**
 * End what an avatar does now, softly from wherever it is: its arms come down, its head back and its body up. Harmless with
 * nothing playing. A gesture made next ends it just as softly, without this.
 *
 * @param {Object|null} avatar The avatar.
 */
export const endAct = (avatar) => {
    if (avatar && avatar.stopGesture) {
        avatar.stopGesture();
    }
};
