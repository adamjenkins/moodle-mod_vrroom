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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.


/**
 * What the two hands do that a room can wait for (its "gestures", room_actions.php): both arms up, arms down, arms out, one hand
 * held out towards something, a wave, and keeping still. Numbers go in; whether it is being done comes out. When it counts, for how
 * long and what is said of it is bodymoves.js.
 *
 * Every place is in the visitor's own space (the rig's), and every height is measured from the eyes: so it is the same for whoever
 * stands or sits. Shoulders are about 0.25 m under the eyes, hands that hang down or lie in a lap 0.6 m and more.
 *
 * What everybody's hands do all day must be none of it: hands that hang and swing, that reach for something and come back, that
 * scratch a head or push a headset straight, that talk before the chest, and that put the controllers down.
 *
 * @module     vrroomruntime_builtin/handmoves
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/*
 * The numbers for the hands, all together: they were chosen at a desk and wait for a trial with real arms. Heights are metres from
 * the eyes (minus: under them). What an author makes easier or harder ("ease") is the way from where hands rest.
 */

/** @var {number} Where hands rest. */
const REST = -0.65;

/** @var {number} So far over that a hand is up: at the height of the shoulders. It is up until so far under that. */
const UP = 0.35;
const UP_KEEPS = 0.12;

/** @var {number} So far under where they were up, arms are down. */
const DOWN = 0.2;

/** @var {number} So far over the rest a hand that waves is. */
const WAVES = 0.3;

/** @var {number} Over this a hand is up, however wide the arms are; arms that are out, and a hand held out, are under it. */
const TOP = 0.1;

/** @var {number} A hand so near (m) to the middle of the head, which is so far behind the eyes, does something there. */
const AT_HEAD = 0.25;
const HEAD = 0.1;

/**
 * @var {Object} Arms out: hands that rest are so far apart, so much further they must be; each so far from the head (likewise),
 *     and heights; so much closer together it is over. One hand alone: so far to its side.
 */
const OUT = {rest: 0.55, more: 0.35, far: 0.25, farther: 0.08, low: -0.75, closer: 0.2, alone: 0.3, alonemore: 0.15};

/** @var {number} Two hands on two sides of the head: the cosine of the angle between them at most. */
const OPPOSITE = -0.34;

/**
 * @var {Object} A hand held out: so far from the head it is at rest, so much further it must be; its least height; within so many
 *     degrees of what it is for, and by so many clearer than for anything else; so much nearer it is back. What is nearer than that
 *     to the head has no side.
 */
const HELD_OUT = {rest: 0.27, more: 0.15, low: -0.6, within: 20, clearer: 5, back: 0.1, near: 0.3};

/** @var {number} The shoulders are so far (m) to the sides. */
const SHOULDER = 0.18;

/** @var {number} A hand is quiet while it stays within so far (m). */
const QUIET = 0.06;

/** @var {Object} A controller that has moved no further (m) than this for so long (s) lies somewhere: no hand is so still. */
const LIES = {within: 0.001, after: 0.3};

/**
 * @var {Object} A wave: strokes of so far (m), so many changes of side within so long (s). A hand that changed sides so short a
 *     time ago (s) goes from side to side.
 */
const WAVE = {stroke: 0.08, turns: 3, within: 2, swings: 0.8, over: 1};

/** @var {Object} Still: head and hands stay within so far (m); it is over when they are further. */
const STILL = {head: 0.06, hands: 0.1, headover: 0.15, handsover: 0.25};

/**
 * @var {number} A hand counts so long (s) after it was seen first, or found again somewhere else (m); one that is out of sight is
 *     where it was for so long.
 */
const KNOWN = 0.3;
const JUMP = 0.5;
const LOST = 0.5;

/** @var {number} When only one hand has been seen for so long (s), there is only one. */
const ALONE = 5;

/** @var {number} With one hand, and where one can wave too, arms up waits so long (s) whether it waves. */
const WAIT = 0.8;

const DEG = 180 / Math.PI;
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const upFrom = (ease) => REST + UP * ease;
const reachOf = (ease) => HELD_OUT.rest + HELD_OUT.more * ease;
const asideOf = (ease) => OUT.alone + OUT.alonemore * ease;
const apartOf = (ease) => OUT.rest + OUT.more * ease;

/**
 * What the gestures of a room leave to each other: where it has arms out too, arms that are up are closer together, and so on.
 *
 * @param {Object[]} moves bodymoves.js movesOf(), those the story waits for.
 * @returns {Object} {wide (m), reach (m), waves, stroke (m)}
 */
export const roomOf = (moves) => {
    const eases = (is) => moves.filter((move) => move.is === is).map((move) => move.ease);
    return {
        wide: Math.min(Infinity, ...eases('arms-out').map(apartOf)),
        reach: Math.min(Infinity, ...eases('toward').map(reachOf), ...eases('arms-out').map(asideOf)),
        waves: eases('wave').length > 0,
        stroke: WAVE.stroke * Math.min(...eases('wave').concat(eases('wave').length ? [] : [1])),
    };
};

/**
 * Where a hand is, for one who stands there.
 *
 * @param {Object} hand (changed)
 * @param {Object} pose
 * @param {number[]} pose.eyes
 * @param {number[]} pose.ahead
 */
const place = (hand, {eyes, ahead}) => {
    const [x, y, z] = hand.at.map((v, i) => v - eyes[i]);
    hand.up = y;
    hand.from = [x, z];
    hand.far = Math.hypot(x, z);
    hand.right = -x * ahead[1] + z * ahead[0];
    hand.head = Math.hypot(x + ahead[0] * HEAD, y, z + ahead[1] * HEAD);
};

/**
 * Count how often a hand that is up changes sides.
 *
 * @param {Object} hand (changed)
 * @param {Object} pose
 * @param {number[]} pose.eyes
 * @param {number[]} pose.ahead
 * @param {number} stroke So far (m) it goes at least.
 * @param {number} time
 */
const swing = (hand, {eyes, ahead}, stroke, time) => {
    if (hand.up < REST + UP - UP_KEEPS || !hand.axis) {
        // Sides are as one looked when the hand came up, and beside the neck: a head that shakes waves no hand.
        hand.axis = ahead.slice();
        hand.sides = null;
        hand.turns = [];
        return;
    }
    const [x, , z] = hand.at.map((v, i) => v - eyes[i]);
    const at = -(x + ahead[0] * HEAD) * hand.axis[1] + (z + ahead[1] * HEAD) * hand.axis[0];
    const sides = hand.sides || {least: at, most: at, way: 0};
    hand.sides = sides;
    sides.least = Math.min(sides.least, at);
    sides.most = Math.max(sides.most, at);
    const isRight = at - sides.least >= stroke && sides.way <= 0;
    const isLeft = !isRight && sides.most - at >= stroke && sides.way >= 0;
    if (isRight || isLeft) {
        if (sides.way) {
            hand.turns.push(time);
        }
        sides.way = isRight ? 1 : -1;
        sides.least = at;
        sides.most = at;
    }
    hand.turns = hand.turns.filter((turn) => time - turn <= WAVE.within);
};

/**
 * The hands of a visitor, followed from frame to frame.
 *
 * @param {Object} room roomOf().
 * @returns {Object} {step(pose, dt) → what the gestures below are told from, lost(), forget()}
 */
export const createHands = (room) => {
    let hands = new Map();
    let time = 0;
    // Whether there are two hands; for how long there has been one only.
    let two = false;
    let one = 0;

    const follow = (seen, side, pose, dt) => {
        let hand = hands.get(side);
        if (!hand || distance(hand.at, seen.at) > JUMP) {
            hand = {side: side, known: 0, rest: seen.at.slice(), quiet: 0, lay: seen.at.slice(), lain: 0,
                turns: []};
            hands.set(side, hand);
        }
        hand.at = seen.at.slice();
        hand.busy = !!seen.busy;
        hand.known += dt;
        hand.gone = 0;
        if (distance(hand.rest, hand.at) > QUIET) {
            hand.rest = hand.at.slice();
            hand.quiet = 0;
        } else {
            hand.quiet += dt;
        }
        if (distance(hand.lay, hand.at) > LIES.within) {
            hand.lay = hand.at.slice();
            hand.lain = 0;
        } else {
            hand.lain += dt;
        }
        place(hand, pose);
        swing(hand, pose, room.stroke, time);
    };

    const api = {
        /**
         * @param {Object} pose {eyes: [x, y, z], ahead: [x, z] (one long), hands: [{at: [x, y, z], side (left or right), busy,
         *     joints (of a bare hand)}]}
         * @param {number} dt Seconds.
         * @returns {Object} {eyes, ahead, time, all: every hand there was, seen: those that are there (busy too), free: those that
         *     count, alone: there is one hand only, room}
         */
        step(pose, dt) {
            time += dt;
            hands.forEach((hand) => {
                hand.gone += dt;
            });
            const now = pose.hands || [];
            now.forEach((seen, i) => follow(seen, seen.side || String(i), pose, dt));
            if (now.length > 1) {
                two = true;
                one = 0;
            } else if (now.length === 1 && !(two && now[0].joints)) {
                // (A controller that is gone is switched off; a bare hand is only where the headset does not see it.)
                one += dt;
                if (two && one >= ALONE) {
                    two = false;
                    hands.forEach((hand, side) => hand.gone && hands.delete(side));
                }
            }
            const all = Array.from(hands.values());
            const seen = all.filter((hand) => hand.gone < LOST);
            return {eyes: pose.eyes, ahead: pose.ahead, time: time, all: all, seen: seen,
                free: seen.filter((hand) => !hand.busy && hand.known >= KNOWN), alone: !two && one >= ALONE, room: room};
        },

        /** Where the hands were says nothing of where they are. */
        lost() {
            hands = new Map();
        },

        /** Somebody else has the headset on, perhaps. */
        forget() {
            api.lost();
            two = false;
            one = 0;
        },
    };
    return api;
};

const swings = (hand, time) => hand.turns.some((turn) => time - turn <= WAVE.swings);

/**
 * Whether the arms are up.
 *
 * @param {Object} view createHands() step().
 * @param {Object[]} view.free
 * @param {boolean} view.alone
 * @param {Object} view.room roomOf()
 * @param {number} view.time
 * @param {number} ease
 * @param {boolean} on Whether they were: then less keeps it up.
 * @returns {boolean}
 */
const areUp = ({free, alone, room, time}, ease, on) => {
    const from = upFrom(ease);
    if (free.length !== (alone ? 1 : 2)) {
        return false;
    }
    if (on) {
        return free.every((hand) => hand.up >= from - UP_KEEPS);
    }
    if (!free.every((hand) => !hand.gone && hand.up >= from && hand.head >= AT_HEAD)) {
        return false;
    }
    if (alone) {
        // One hand held out, and one that waves, are something else, where the room has that.
        const [hand] = free;
        return !(hand.up <= TOP && hand.far >= room.reach) && !(room.waves && swings(hand, time));
    }
    return distance(free[0].at, free[1].at) < room.wide || free.every((hand) => hand.up > TOP);
};

const areOut = ({free, alone, ahead}, ease, on) => {
    if (free.length !== (alone ? 1 : 2) || !free.every((hand) => hand.up <= TOP + (on ? UP_KEEPS : 0)
            && hand.up >= OUT.low - (on ? UP_KEEPS : 0))) {
        return false;
    }
    if (alone) {
        const [hand] = free;
        const least = asideOf(ease);
        // (Once it is out one may look round.)
        const deep = Math.abs(hand.from[0] * ahead[0] + hand.from[1] * ahead[1]);
        return on ? hand.far >= least - HELD_OUT.back : Math.abs(hand.right) >= least && deep < Math.abs(hand.right);
    }
    const [a, b] = free;
    const least = OUT.far + OUT.farther * ease - (on ? HELD_OUT.back : 0);
    return distance(a.at, b.at) >= apartOf(ease) - (on ? OUT.closer : 0) && a.far >= least && b.far >= least
        && (a.from[0] * b.from[0] + a.from[1] * b.from[1]) / (a.far * b.far) <= OPPOSITE;
};

const angle = (a, b) => {
    const far = Math.hypot(...a) * Math.hypot(...b);
    return far > 1e-6 ? Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / far))) * DEG : 180;
};

/**
 * Where the shoulder of a hand is, from the eyes.
 *
 * @param {Object} hand
 * @param {number[]} ahead [x, z]
 * @returns {number[]} [x, z]
 */
const shoulderOf = (hand, ahead) => {
    const sides = {left: -1, right: 1};
    const aside = (sides[hand.side] || Math.sign(hand.right)) * SHOULDER;
    return [-ahead[0] * HEAD - ahead[1] * aside, -ahead[1] * HEAD + ahead[0] * aside];
};

/**
 * What a hand is held out to.
 *
 * People point past their eyes or straight from the shoulder: both count. Where a hand can mean two things, the one that is looked
 * at more is meant, and when that is no clearer, none.
 *
 * @param {Object} view createHands() step().
 * @param {Object[]} aims [{id, ease, at: [x, z] in the visitor's space, or null while it is not there}]
 * @returns {string} The id of one of them, or ''
 */
export const aimedAt = (view, aims) => {
    const {free, eyes, ahead, time, alone, room} = view;
    const up = upFrom(1) - UP_KEEPS;
    // How far off each is, for the hand that is held out to it best.
    const found = new Map();
    free.filter((hand) => !hand.gone && hand.up >= HELD_OUT.low && hand.up <= TOP && hand.quiet > 0 && hand.lain < LIES.after
            && !swings(hand, time)).forEach((hand) => {
            const from = shoulderOf(hand, ahead);
            // (With one hand, one that is held out to the side is an arm that is out, where the room has that.)
            const isAside = alone && room.wide < Infinity && Math.abs(hand.right) > hand.far * Math.SQRT1_2;
            aims.filter((aim) => aim.at && !isAside && hand.far >= reachOf(aim.ease)).forEach((aim) => {
                // Both hands: that is no hand held out to one.
                const isBoth = free.some((other) => other !== hand && (other.up >= up + UP_KEEPS
                    || (other.up >= up && other.far >= reachOf(aim.ease))));
                const to = [aim.at[0] - eyes[0], aim.at[1] - eyes[2]];
                const off = Math.min(angle(hand.from, to),
                    angle(hand.from.map((v, i) => v - from[i]), to.map((v, i) => v - from[i])));
                if (!isBoth && Math.hypot(...to) >= HELD_OUT.near && off <= HELD_OUT.within) {
                    found.set(aim.id, Math.min(found.get(aim.id) ?? Infinity, (off + angle(ahead, to)) / 2));
                }
            });
        });
    const [best, next] = Array.from(found).sort((a, b) => a[1] - b[1]);
    return best && (!next || next[1] - best[1] >= HELD_OUT.clearer) ? best[0] : '';
};

const createStill = (ease) => {
    let from = null;
    const most = (key) => STILL[key] / ease;
    return {
        now({eyes, seen}, on, {walks}) {
            const isNear = !!from && !walks && distance(from.eyes, eyes) <= most(on ? 'headover' : 'head')
                && seen.every((hand) => !from.hands.has(hand.side)
                    || distance(from.hands.get(hand.side), hand.at) <= most(on ? 'handsover' : 'hands'));
            if (!isNear) {
                from = {eyes: eyes.slice(), hands: new Map()};
            }
            // (A hand that was out of sight begins anew.)
            Array.from(from.hands.keys()).filter((side) => !seen.some((hand) => hand.side === side))
                .forEach((side) => from.hands.delete(side));
            seen.filter((hand) => !from.hands.has(hand.side)).forEach((hand) => from.hands.set(hand.side, hand.at));
            return isNear;
        },
        lost() {
            from = null;
        },
    };
};

const createDown = (ease) => {
    let raised = 0;
    let isReady = false;
    return {
        now(view, on, about, dt) {
            raised = areUp(view, ease, false) ? raised + dt : 0;
            isReady = isReady || raised >= Math.max(KNOWN, view.alone && view.room.waves ? WAIT : 0) - 1e-6;
            const down = upFrom(ease) - DOWN * ease;
            // (Hands that hang are out of the sight of a headset's cameras: one that vanished on its way down is down.)
            return isReady && view.all.length > 0 && view.all.every((hand) => !hand.busy
                && hand.up < (hand.gone ? upFrom(ease) - UP_KEEPS : down));
        },
        fired() {
            isReady = false;
            raised = 0;
        },
        lost() {
            isReady = false;
            raised = 0;
        },
    };
};

const createWave = (ease) => ({
    now({free, seen, time}) {
        const from = REST + WAVES * ease;
        const [hand, ...others] = free.filter((one) => !one.gone && one.up >= from && one.head >= AT_HEAD);
        return !!hand && !others.length && !seen.some((other) => other !== hand && !other.busy && other.up >= from)
            && hand.turns.filter((turn) => time - turn <= WAVE.within).length >= WAVE.turns;
    },
    back: ({seen, time}) => !seen.some((hand) => hand.turns.some((turn) => time - turn <= WAVE.over)),
});

const createToward = (ease) => ({
    now: (view, on, {aimed, id}) => aimed === id,
    back: ({free}, {aimed, id}) => (!!aimed && aimed !== id)
        || !free.some((hand) => hand.up >= HELD_OUT.low && hand.far > reachOf(ease) - HELD_OUT.back),
});

/**
 * What tells one gesture of the hands.
 *
 * @param {Object} move One of bodymoves.js movesOf().
 * @returns {Object|null} {now(view, on, about, dt) → whether it is being done (about: {id, aimed (aimedAt()), walks}), lasts(view)
 *     → the least seconds it must last (optional), back(view, about) → whether it can be done again (optional), fired() (optional),
 *     lost() (optional)}; null when it is none of the hands
 */
export const createHandMove = (move) => {
    const {ease} = move;
    switch (move.is) {
        case 'arms-up':
            return {now: (view, on) => areUp(view, ease, on), lasts: ({alone, room}) => (alone && room.waves ? WAIT : 0)};
        case 'arms-down':
            return createDown(ease);
        case 'arms-out':
            return {now: (view, on) => areOut(view, ease, on)};
        case 'toward':
            return createToward(ease);
        case 'wave':
            return createWave(ease);
        case 'still':
            return createStill(ease);
    }
    return null;
};
