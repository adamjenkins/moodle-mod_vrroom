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
 * The numbers of a pendulum clock's deadbeat escapement (Graham's): pendulum, pallets and escape wheel.
 *
 * Seen from the dial, in radii of the escape wheel: x to the right, y up, the wheel's middle at 0, 0. Angles in degrees; the
 * pendulum's is above 0 with the bob to the right, and the wheel turns clockwise (dev-docs phenomena/facts/11-clock-escapement.md).
 *
 * @module     vrroomsim_phenomena/escapement/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'length', min: 0.5, max: 1.5, step: 0.002, start: 0.994},
    {id: 'swing', min: 1.5, max: 3, step: 0.25, start: 2},
];

const G = 9.80665;
const DEG = Math.PI / 180;

export const TEETH = 30;
/** From tooth to tooth. */
const PITCH = 360 / TEETH;

/** The pallets' axle, above the wheel's: where the tangents at the two pallets cross. */
export const ARBOR = Math.SQRT2;

/** The pallets lie between two circles round their axle. */
export const OUTER = 1.0302;
export const INNER = 0.9698;

/**
 * The two ends of each pallet's sloping face, with the pallets in the middle: [distance from their axle, direction].
 * The first is the corner to the dead face, at the second the tooth leaves.
 */
export const PALLETS = {
    entry: {dead: [OUTER, -135.725], leaves: [INNER, -133.725]},
    exit: {dead: [INNER, -44.275], leaves: [OUTER, -46.275]},
};

/** A tooth: how far out its foot is, and how far its front and its back lean from a radius. The point leads. */
export const TOOTH = {foot: 0.86, front: 10, back: 20};

/** The push begins so far before the middle, and ends so far behind it. */
export const UNLOCK = 0.75;
export const ESCAPE = 1.25;

/** How long the wheel's fall to the next tooth is drawn, in swings to and fro. */
const DROP = 0.02;

/** How much slower than in truth it is shown. */
const SLOW = 4;

/**
 * Where a point of the pallets is.
 *
 * @param {number[]} point [distance from their axle, direction in the middle position]
 * @param {number} angle The pendulum's.
 * @returns {number[]} [x, y]
 */
export const placed = ([r, direction], angle) => [r * Math.cos((direction + angle) * DEG),
    ARBOR + r * Math.sin((direction + angle) * DEG)];

// The direction from the wheel's middle, clockwise from the top.
const clock = ([x, y]) => Math.atan2(x, y) / DEG;

/**
 * Where a tooth's point touches a pallet's sloping face: where that straight face crosses the circle of the points.
 *
 * @param {Object} pallet One of PALLETS:
 * @param {number[]} pallet.dead its corner to the dead face,
 * @param {number[]} pallet.leaves and the one where the tooth leaves.
 * @param {number} angle The pendulum's.
 * @returns {number} Degrees, clockwise from the top.
 */
const touches = ({dead, leaves}, angle) => {
    const [[x, y], [x1, y1]] = [placed(dead, angle), placed(leaves, angle)];
    const [dx, dy] = [x1 - x, y1 - y];
    const [a, b, c] = [dx * dx + dy * dy, x * dx + y * dy, x * x + y * y - 1];
    const root = Math.sqrt(Math.max(0, b * b - a * c));
    const along = [(-b - root) / a, (-b + root) / a].sort((p, q) => Math.abs(p - 0.5) - Math.abs(q - 0.5))[0];
    return clock([x + along * dx, y + along * dy]);
};

/** Where a tooth's point lies at rest on the entry pallet, and how far the wheel turns during a push. */
const REST = touches(PALLETS.entry, UNLOCK);
export const PUSH = touches(PALLETS.entry, -ESCAPE) - REST;

/**
 * How far the wheel has turned since a push began.
 *
 * @param {number} half 0 on the entry pallet, 1 on the exit pallet.
 * @param {number} angle The pendulum's.
 * @returns {number}
 */
const pushed = (half, angle) => (half ? touches(PALLETS.exit, angle) - touches(PALLETS.exit, -UNLOCK)
    : touches(PALLETS.entry, angle) - REST);

/**
 * The outline of a tooth.
 *
 * @param {number} at Where its point is, degrees clockwise from the top.
 * @returns {Array} [[distance from the wheel's middle, degrees], ...]: the foot of its front, its point, the foot of its back
 */
export const tooth = (at) => {
    // How far a line at so many degrees to the radius goes round between the point and the foot.
    const slant = (degrees) => Math.tan(degrees * DEG) * (1 - TOOTH.foot) / TOOTH.foot / DEG;
    return [[TOOTH.foot, at - slant(TOOTH.front)], [1, at], [TOOTH.foot, at - slant(TOOTH.back)]];
};

/**
 * How long a pendulum takes to and fro.
 *
 * @param {number} length m
 * @returns {number} s
 */
export const period = (length) => 2 * Math.PI * Math.sqrt(length / G);

/**
 * How long a pendulum must be.
 *
 * @param {number} seconds To and fro.
 * @returns {number} m
 */
export const needed = (seconds) => G * seconds * seconds / (4 * Math.PI * Math.PI);

/**
 * When, within one swing to and fro from the far right, the push on the entry pallet begins and ends.
 *
 * @param {number} swing To one side.
 * @returns {number[]|null} Shares of it; null: the swing is too small, and no tooth gets by
 */
export const times = (swing) => (swing <= ESCAPE ? null
    : [UNLOCK, -ESCAPE].map((angle) => Math.acos(angle / swing) / (2 * Math.PI)));

export const real = (v) => period(v.length);

export const rate = (v) => 1 / (period(v.length) * SLOW);

export const moments = (v) => {
    const [unlock, escape] = times(v.swing);
    // A little after: a moment is rounded. Tick and tock are heard when the tooth is stopped.
    const soon = 1e-5;
    const stops = escape + DROP + soon;
    return {
        right: 0, entryunlocks: unlock + soon, entrypush: 0.25, tick: stops,
        left: 0.5, exitunlocks: 0.5 + unlock + soon, exitpush: 0.75, tock: 0.5 + stops,
    };
};

export const state = (turn, v) => {
    const whole = Math.floor(turn);
    const at = turn - whole;
    const angle = v.swing * Math.cos(2 * Math.PI * at);
    const when = times(v.swing);
    // The second half is the first one again, with the other pallet and the pendulum on the other side.
    const half = at < 0.5 ? 0 : 1;
    const now = at - half / 2;
    let [phase, gone, share] = [0, 0, 0];
    if (when && now >= when[0]) {
        if (now < when[1]) {
            [phase, gone] = [1, pushed(half, angle)];
        } else {
            share = Math.min(1, (now - when[1]) / DROP);
            // The wheel has fallen: a tooth rests on the other pallet.
            const push = pushed(half, half ? ESCAPE : -ESCAPE);
            [phase, gone] = share < 1 ? [2, push + (PITCH / 2 - push) * share] : [3, PITCH / 2];
        }
    }
    const beats = when ? 2 * whole + half : 0;
    const wheel = beats * PITCH / 2 + gone;
    // Which pallet holds or is pushed by a tooth; none while the wheel falls.
    const holds = (half + (phase === 3 ? 1 : 0)) % 2 ? 'exit' : 'entry';
    return {
        angle, wheel,
        // The way the bob goes: below 0 to the left.
        way: -Math.sign(Math.sin(2 * Math.PI * at)) + 0,
        // 0 at rest on the entry pallet, 1 entry pushed, 2 falls, 3 at rest on the exit pallet, 4 exit pushed, 5 falls
        phase: (half * 3 + phase) % 6,
        contact: phase === 2 ? null : holds,
        // The teeth's points, clockwise from the top.
        teeth: Array.from({length: TEETH}, (_, i) => REST + i * PITCH + wheel),
        beat: period(v.length) / 2,
    };
};

export const measure = (s) => ({
    doing: s.phase,
    angle: Math.abs(s.angle),
    side: 1 + (Math.abs(s.angle) < 1e-3 ? 0 : Math.sign(s.angle)),
    wheel: s.wheel % 360,
    beat: s.beat,
    minute: 60 / s.beat,
    seconds: Math.abs(s.beat - 1) < 0.0005 ? 1 : 0,
});
