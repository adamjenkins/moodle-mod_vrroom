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
 * The numbers of the open car differential: how fast each gear turns, and the torque and power each wheel gets.
 *
 * As in a car seen by its driver: x forward, y to the left, z up. Speeds in rad/s; a turning is a vector along its axis,
 * by the right hand (dev-docs phenomena/facts/10-differential.md).
 *
 * @module     vrroomsim_phenomena/differential/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'speed', min: 1, max: 7, step: 0.5, start: 5},
    {id: 'radius', min: 5, max: 25, step: 1, start: 10},
    {id: 'side', min: 0, max: 1, step: 1, start: 0},
    {id: 'ice', min: 0, max: 1, step: 1, start: 0},
];

/** Teeth, and the car: wheel radius and track in m; the torque on the drive shaft, N m. */
export const TEETH = {pinion: 11, ring: 44, side: 24, spider: 16};
export const CAR = {wheel: 0.3, track: 1.5};
export const SHAFT = 100;

const FINAL = TEETH.ring / TEETH.pinion;
const RPM = 30 / Math.PI;

/** How much slower than in truth it is shown. */
const SLOW = 8;

/** What the car does, as the readout names it. */
export const DOES = {straight: 0, turn: 1, ice: 2, lock: 3, onewheel: 4, held: 5, still: 6};

/** One round, in s of the truth: from when on it does what. In between it stands still, while something is put on or taken off. */
const ROUND = 11.2;
const PLAN = [[0, 'straight'], [1, 'turn'], [3, 'ice'], [4.6, 'still'], [4.8, 'lock'], [6.6, 'still'], [7.1, 'onewheel'],
    [8.7, 'still'], [8.9, 'held'], [10.5, 'still'], [10.8, 'straight']];

/** From when to when there is ice under a wheel, and what holds the wheel and the drive shaft is there. */
const THERE = {ice: [3, 6.7], wheel: [7, 8.8], shaft: [8.8, 10.55]};

/** When the lock goes in and has gone in, begins to come out and is out; and the same for raising the car. */
const LOCKING = [4.6, 4.8, 6.6, 6.8];
const RAISING = [6.8, 7, 10.6, 10.8];

/** The most a car in a normal bend is pushed sideways, m/s2: half its weight. */
export const SIDEWAYS = 0.5 * 9.81;

const smooth = (k) => k * k * (3 - 2 * k);

/**
 * The area under smooth() from 0 to k.
 *
 * @param {number} k
 * @returns {number}
 */
const smoothed = (k) => k ** 3 - k ** 4 / 2;

/**
 * The wheels in a turn, rolling without slipping: each as fast as its way round the middle of the turn is long.
 *
 * @param {number} speed Of the car, m/s.
 * @param {number} radius Of the turn, to the middle of the axle, in m.
 * @param {number} side 0 a left turn, 1 a right turn.
 * @returns {Object} {left, right}
 */
export const turning = (speed, radius, side) => {
    const [inner, outer] = [-1, 1].map((k) => speed * (radius + k * CAR.track / 2) / (CAR.wheel * radius));
    return side ? {left: outer, right: inner} : {left: inner, right: outer};
};

/**
 * What the gears do with it: the case, the pinion, and the spider gears about their own pin, from how fast the wheels turn.
 *
 * @param {number} left
 * @param {number} right
 * @returns {Object} {left, right, carrier, pinion, spider}
 */
export const gears = (left, right) => {
    const carrier = (left + right) / 2;
    return {left, right, carrier, pinion: FINAL * carrier, spider: (right - left) / 2 * TEETH.side / TEETH.spider};
};

/**
 * The other wheel, when the case and one wheel are known.
 *
 * @param {number} carrier
 * @param {number} one
 * @returns {number}
 */
export const other = (carrier, one) => 2 * carrier - one;

/**
 * With the lock on, both wheels turn with the case, whatever the road does.
 *
 * @param {number} carrier
 * @returns {Object}
 */
export const locked = (carrier) => gears(carrier, carrier);

/**
 * How fast the car goes through the turn: slower than straight on where that would push it sideways too much.
 *
 * @param {Object} v The settings.
 * @returns {number} m/s
 */
export const inTurn = (v) => Math.min(v.speed, Math.sqrt(SIDEWAYS * v.radius));

/**
 * How fast the wheels turn at certain times; between two of them the speed goes smoothly from one to the other.
 *
 * @param {Object} v The settings.
 * @returns {Array} [[s, left, right], ...] over one round
 */
const keys = (v) => {
    const w = v.speed / CAR.wheel;
    const bend = turning(inTurn(v), v.radius, v.side);
    // The wheel on the ice spins; the one that grips stands.
    const ice = v.ice ? [0, other(w, 0)] : [other(w, 0), 0];
    const hand = w / 2;
    return [[0, w, w], [1, w, w], [1.4, bend.left, bend.right], [2.6, bend.left, bend.right], [3, 0, 0],
        [3.4, ...ice], [4.2, ...ice], [4.6, 0, 0],
        [4.8, 0, 0], [5.2, w, w], [6.2, w, w], [6.6, 0, 0],
        [7.1, 0, 0], [7.5, 0, other(w, 0)], [8.3, 0, other(w, 0)], [8.7, 0, 0],
        [8.9, 0, 0], [9.3, hand, other(0, hand)], [10.1, hand, other(0, hand)], [10.5, 0, 0],
        [10.8, 0, 0], [ROUND, w, w]];
};

/**
 * Where a round is after some time.
 *
 * @param {number} t s of the truth.
 * @param {Object} v The settings.
 * @returns {Object} {left, right (rad/s), turned: {left, right} (rad)}
 */
const drive = (t, v) => {
    const now = {left: 0, right: 0, turned: {left: 0, right: 0}};
    const list = keys(v);
    list.slice(1).forEach(([end, ...to], i) => {
        const [begin, ...from] = list[i];
        if (t < begin) {
            return;
        }
        const long = end - begin;
        const k = Math.min(1, (t - begin) / long);
        ['left', 'right'].forEach((id, n) => {
            now[id] = from[n] + (to[n] - from[n]) * smooth(k);
            now.turned[id] += long * (from[n] * k + (to[n] - from[n]) * smoothed(k));
        });
    });
    return now;
};

/**
 * How far something is that goes in and comes out again.
 *
 * @param {number} t s
 * @param {number[]} times When it begins to go in, is in, begins to come out, is out.
 * @returns {number} 0 to 1
 */
const inward = (t, [a, b, c, d]) => smooth(Math.max(0, Math.min(1, (t - a) / (b - a), (d - t) / (d - c))));

/**
 * The ways of the two wheels over the road, seen from above, while the middle of the axle would go so far straight on.
 *
 * @param {Object} s What state() gives.
 * @param {Object} v The settings.
 * @param {number} far m
 * @param {number} count How many points each.
 * @returns {Object|null} {left, right}: [[to the right, forward], ...] in m from the middle of the axle; null while the car does
 *     not roll
 */
export const paths = (s, v, far, count) => {
    if (!s.rolls) {
        return null;
    }
    const [left, right] = [s.speeds.left, s.speeds.right].map((w) => w * CAR.wheel * far / v.speed);
    const [long, turned] = [(left + right) / 2, (right - left) / CAR.track];
    const at = (k, side) => {
        const angle = turned * k;
        const [across, ahead] = Math.abs(angle) < 1e-6 ? [0, long * k]
            : [-long * k * (1 - Math.cos(angle)) / angle, long * k * Math.sin(angle) / angle];
        return [across + side * CAR.track / 2 * Math.cos(angle), ahead + side * CAR.track / 2 * Math.sin(angle)];
    };
    const line = (side) => Array.from({length: count}, (_, i) => at(i / (count - 1), side));
    return {left: line(-1), right: line(1)};
};

export const rate = () => 1 / (ROUND * SLOW);

export const real = () => ROUND;

export const moments = () => Object.fromEntries(Object.entries({
    straight: 0.5, entering: 1.2, steady: 2, ice: 3.8, lock: 5.7, onewheel: 7.9, held: 9.7,
}).map(([id, t]) => [id, t / ROUND]));

/**
 * How long what a moment's title says goes on: then the car stops, or the next thing begins.
 *
 * @returns {Object} In turns.
 */
export const lasts = () => ({straight: 0.044, steady: 0.088, ice: 0.07, lock: 0.079, onewheel: 0.07, held: 0.07});

/**
 * The turnings as vectors.
 *
 * @param {Object} g What gears() gives.
 * @returns {Object} {left, right, carrier, ring, pinion}: [x, y, z] rad/s
 */
export const vectors = (g) => ({
    // Forward: the top moves forward.
    left: [0, g.left, 0],
    right: [0, g.right, 0],
    carrier: [0, g.carrier, 0],
    ring: [0, g.carrier, 0],
    // The ring gear is on the left of the pinion's axis: its front edge goes down, and so does the pinion's left side.
    pinion: [-g.pinion, 0, 0],
});

/**
 * Where each pair of gears meets, seen with the pin upright, in units of half a tooth's share of the pitch circle.
 *
 * The first is seen from the car, the others from the case; each has the two gears' centres, turnings and the point they share.
 *
 * @param {Object} g What gears() gives.
 * @returns {Array} [{gears: [a, b], point, centres: [[], []], turning: [[], []]}]
 */
export const contacts = (g) => {
    const t = TEETH;
    const all = vectors(g);
    const list = [{gears: ['pinion', 'ring'], point: [t.ring, t.pinion, 0], centres: [[t.ring, 0, 0], [0, t.pinion, 0]],
        turning: [all.pinion, all.ring]}];
    [['upper', 1], ['lower', -1]].forEach(([spider, up]) => [['left', 1], ['right', -1]].forEach(([side, y]) => list.push({
        gears: [spider, side],
        point: [0, y * t.spider, up * t.side],
        centres: [[0, 0, up * t.side], [0, y * t.spider, 0]],
        // Each spider gear turns the same way as seen from its own end of the pin.
        turning: [[0, 0, up * g.spider], [0, g[side] - g.carrier, 0]],
    })));
    return list;
};

/**
 * Half of a pitch cone's opening, for a gear on an axis at right angles to the other's.
 *
 * @param {number} own Its teeth.
 * @param {number} others The teeth of the other gear.
 * @returns {number} degrees
 */
export const cone = (own, others) => Math.atan(own / others) * 180 / Math.PI;

export const state = (turn, v) => {
    const whole = Math.floor(turn);
    const t = (turn - whole) * ROUND;
    const now = drive(t, v);
    const g = gears(now.left, now.right);
    const each = drive(ROUND, v).turned;
    const turned = gears(now.turned.left + whole * each.left, now.turned.right + whole * each.right);
    const name = PLAN.filter(([from]) => t >= from).pop()[1];
    const there = (id) => t >= THERE[id][0] && t < THERE[id][1];
    const rolls = ['straight', 'turn', 'lock'].includes(name) && g.carrier > 0;
    // What does not roll holds no torque: a wheel without grip, so that the other gets none either, and a wheel that is raised.
    const straight = v.speed / CAR.wheel;
    const torque = rolls ? SHAFT * Math.min(1, g.carrier / (name === 'turn' ? inTurn(v) / CAR.wheel : straight)) : 0;
    const lock = inward(t, LOCKING);
    // With the lock all of it goes to the wheel that grips.
    const grips = name === 'lock' ? [v.ice ? 2 : 0, v.ice ? 0 : 2] : [1, 1];
    const [left, right] = grips.map((share) => share * FINAL * torque / 2);
    return {
        doing: DOES[name],
        rolls,
        locked: lock >= 1,
        lock,
        raised: inward(t, RAISING),
        // What holds the left wheel, and the drive shaft.
        holds: {wheel: there('wheel'), shaft: there('shaft')},
        speeds: g,
        // How far each has turned, in rad, about its own axis.
        turned,
        shaft: torque,
        torque: {left, right},
        power: {shaft: torque * g.pinion, left: left * g.left, right: right * g.right},
        ice: there('ice') ? v.ice : null,
    };
};

/** How many rounds further rebase() looks: few, for it is asked at each step of a slider. */
const ROUNDS = 200;

/**
 * With another setting the car is at the same place of its round. All rounds look alike but for the angles; of the next ones
 * that is
 * taken in which wheels, case, small gears and drive shaft jump the least.
 *
 * @param {number} turn
 * @param {Object} before The settings.
 * @param {Object} next
 * @returns {number}
 */
export const rebase = (turn, before, next) => {
    const share = turn - Math.floor(turn);
    const was = state(turn, before).turned;
    const first = drive(share * ROUND, next).turned;
    const each = drive(ROUND, next).turned;
    let best = {round: 0, jump: Infinity};
    for (let round = 0; round < ROUNDS; round++) {
        const now = gears(first.left + round * each.left, first.right + round * each.right);
        const jump = Object.keys(now).reduce((most, id) => {
            // How far apart the two angles look.
            const turns = (now[id] - was[id]) / (2 * Math.PI);
            return Math.max(most, Math.abs(turns - Math.round(turns)));
        }, 0);
        if (jump < best.jump) {
            best = {round, jump};
        }
    }
    return best.round + share;
};

export const measure = (s) => ({
    doing: s.doing,
    // Where it stands it has no speed worth a number.
    car: s.rolls ? s.speeds.carrier * CAR.wheel : null,
    left: s.speeds.left * RPM,
    right: s.speeds.right * RPM,
    carrier: s.speeds.carrier * RPM,
    pinion: s.speeds.pinion * RPM,
    spider: Math.abs(s.speeds.spider) * RPM,
    shaft: s.shaft,
    lefttorque: s.torque.left,
    righttorque: s.torque.right,
    leftpower: s.power.left,
    rightpower: s.power.right,
    lock: s.locked ? 1 : 0,
});
