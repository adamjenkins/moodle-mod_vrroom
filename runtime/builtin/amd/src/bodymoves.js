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
 * What the body does, which a room can wait for (its "gestures", room_actions.php): getting down, leaning to one side, and what the
 * hands do (handmoves.js). Numbers go in, what tasks and rules hear comes out; nothing here knows three.js or the page.
 *
 *     duck, duck-over
 *     flutes-in (what is done in a moment has no end: a hand held out, a wave, arms that go down)
 *
 * In a headset it is the body that does it; everywhere (in a headset too) a button with the author's name does the same, and once
 * more ends it. Looked at are only the gestures the story waits for, and only where they count.
 *
 * Places are in the visitor's own space (the rig's), its floor at 0: walking with a stick, a jump and a ride are no gesture.
 *
 * @module     vrroomruntime_builtin/bodymoves
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {aimedAt, createHandMove, createHands, roomOf} from 'vrroomruntime_builtin/handmoves';

/*
 * The numbers for the body, all together: they were chosen at a desk and wait for a trial with real bodies. They lean to yes.
 */

/** @var {number} Eyes lower than one's own height by this share are down; up again at so much of it. */
const DOWN = 0.16;
const DOWN_OVER = 0.6;

/** @var {number} The head so far (m) to the side of where it was within so long (s); over at so much of it, or after so long. */
const ASIDE = 0.18;
const ASIDE_WITHIN = 1.5;
const ASIDE_OVER = 0.5;
const ASIDE_MOST = 8;

/** @var {number} The neck is so far (m) behind the eyes: a head that turns does not lean. */
const NECK = 0.1;

/** @var {number} One's own height: known after so long (s); lower only when one has been lower for so long. */
const KNOWN = 1;
const SHRINKS = 30;

/** @var {number} A head that moved further (m) than this in one frame was lost and found again. */
const JUMP = 0.5;

/** @var {number} The same gesture again at the earliest after so long (ms). */
const AGAIN = 1000;

const EPSILON = 1e-6;

/**
 * @var {Object} The gestures there are: how long (s) each must last when the author has not said (0: it has a time of its own);
 *     side: where one leans to; hands: it is told from the hands, and not while something is asked that hands answer; moment: it is
 *     done and over at once; at: it is made towards something; group: of those of one group only one goes on; fades: it is over
 *     when it has been gone so long (s).
 */
export const MOVES = {
    'ducked': {lasts: 0.25, group: 'stand'},
    'leaned-left': {lasts: 0.2, group: 'stand', side: -1},
    'leaned-right': {lasts: 0.2, group: 'stand', side: 1},
    'arms-up': {lasts: 0.3, group: 'arms', hands: true},
    'arms-down': {lasts: 0.3, group: 'arms', hands: true, moment: true},
    'arms-out': {lasts: 0.5, group: 'arms', hands: true, fades: 0.5},
    'toward': {lasts: 0.5, hands: true, moment: true, at: true},
    'wave': {lasts: 0, hands: true, moment: true},
    'still': {lasts: 2, hands: true},
};

/**
 * Whether what is going on ends when something else is done: arms that go down are up no longer, one leans to one side only, and
 * whoever does anything is not still. (The list view and a headset's body follow the same.)
 *
 * @param {Object} going One of movesOf().
 * @param {Object} done Another.
 * @returns {boolean}
 */
export const endsWith = (going, done) => going.is === 'still'
    || (!!MOVES[going.is].group && MOVES[going.is].group === MOVES[done.is].group);

/**
 * A room's gestures, read.
 *
 * @param {Object|null} scene The room.
 * @returns {Object[]} [{id, is, name, after (what the button that ends it says, or ''), zone (its id, or ''), at (what it is made
 *     towards, or ''), lasts (s), ease}]
 */
export const movesOf = (scene) => (scene && Array.isArray(scene.gestures) ? scene.gestures : [])
    .filter((one) => one && one.id && MOVES[one.is] && (!MOVES[one.is].at || one.at))
    .map((one) => ({id: String(one.id), is: one.is, name: String(one.name || one.id), after: String(one.after || ''),
        zone: String(one.zone || ''), at: MOVES[one.is].at ? String(one.at) : '',
        lasts: MOVES[one.is].lasts && (Number(one.for) || MOVES[one.is].lasts), ease: Number(one.ease) || 1}));

/**
 * What a gesture is in tasks and rules (as room_actions::gesture_events()).
 *
 * @param {Object} move One of movesOf().
 * @returns {string[]} It is done; and it is over, unless it is done in a moment.
 */
export const moveEvents = (move) => (MOVES[move.is].moment ? [move.id] : [move.id, `${move.id}-over`]);

/**
 * The gesture an event is of.
 *
 * @param {Object} scene The room.
 * @param {string} event The event's id.
 * @returns {Object|null} {move, name (what is done)}
 */
export const doneBy = (scene, event) => {
    const move = movesOf(scene).find((one) => moveEvents(one).includes(event));
    return move ? {move: move, name: event === move.id ? move.name : move.after || move.name} : null;
};

/**
 * How low the eyes are, for somebody whose height nobody asked: it is the highest the eyes have been in the last half minute.
 *
 * @returns {Object} {step(height (m), dt) → the share the eyes are lower than one's own height, or 0 while that is not known}
 */
export const createHeight = () => {
    // The highest of each of the last seconds.
    let seconds = [];
    let part = 0;
    let known = 0;
    return {
        step(height, dt) {
            if (!(height > 0)) {
                return 0;
            }
            known += dt;
            if (known < KNOWN) {
                // (Somebody who sits is as high as on the screen in the first picture: that is nobody's height.)
                return 0;
            }
            part += dt;
            if (!seconds.length || part >= 1) {
                part = 0;
                seconds.push(height);
                seconds = seconds.slice(-SHRINKS);
            }
            seconds[seconds.length - 1] = Math.max(seconds[seconds.length - 1], height);
            const own = Math.max(...seconds);
            return (own - height) / own;
        },
    };
};

/**
 * Whether one leans, and to which side: a head that has gone sideways in a short time, until it is back.
 *
 * @param {number} ease How many times as far as usual.
 * @returns {Object} {step(neck ([x, z]), ahead ([x, z], where the head looks, one long), dt) → -1 (left), 0 or 1 (right), lost()}
 */
export const createLeaning = (ease) => {
    let time = 0;
    let trail = [];
    // Leaning: from where, across which way, to which side, since when.
    let from = null;
    // It lasted too long to be a lean, but the way back is none either.
    let stays = false;
    const aside = (then, neck) => (neck[0] - then.neck[0]) * -then.ahead[1] + (neck[1] - then.neck[1]) * then.ahead[0];
    const along = (then, neck) => (neck[0] - then.neck[0]) * then.ahead[0] + (neck[1] - then.neck[1]) * then.ahead[1];
    return {
        step(neck, ahead, dt) {
            time += dt;
            if (from) {
                const back = aside(from, neck) * from.side < ASIDE * ease * ASIDE_OVER;
                stays = !back && (stays || time - from.time > ASIDE_MOST);
                if (back || time - from.time > 2 * ASIDE_MOST) {
                    from = null;
                    trail = [];
                }
            }
            if (!from) {
                trail = trail.filter((then) => time - then.time <= ASIDE_WITHIN);
                const then = trail.find((one) => Math.abs(aside(one, neck)) >= ASIDE * ease
                    && Math.abs(aside(one, neck)) > Math.abs(along(one, neck)));
                if (then) {
                    from = {neck: then.neck, ahead: then.ahead, side: Math.sign(aside(then, neck)), time: time};
                    stays = false;
                }
                trail.push({neck: neck.slice(), ahead: ahead.slice(), time: time});
            }
            return from && !stays ? from.side : 0;
        },
        lost() {
            trail = [];
            from = null;
            stays = false;
        },
    };
};

/**
 * What tells a lean, as handmoves.js createHandMove() tells what hands do.
 *
 * @param {Object} move One of movesOf().
 * @returns {Object}
 */
const createLeans = (move) => {
    const leaning = createLeaning(move.ease);
    return {
        now: (view, on, {neck, ahead}, dt) => leaning.step(neck, ahead, dt) === MOVES[move.is].side,
        lost: () => leaning.lost(),
    };
};

const createDucks = (move) => ({
    now: (view, on, {low}) => low >= DOWN * move.ease * (on ? DOWN_OVER : 1) - EPSILON,
});

const createDetector = (move) => {
    if (MOVES[move.is].side) {
        return createLeans(move);
    }
    return move.is === 'ducked' ? createDucks(move) : createHandMove(move);
};

/**
 * The gestures of a room.
 *
 * @param {Object[]} moves movesOf(), those the story waits for.
 * @param {Object} env {say(event), now() (ms)}
 * @returns {Object}
 */
export const createMoves = (moves, env) => {
    // On: it goes on, by a button or not. Out: it was done in a moment, and the hand has not come back yet.
    const states = moves.map((move) => ({move: move, on: false, button: false, out: false, lasted: 0, gone: 0, last: -Infinity,
        detect: createDetector(move)}));
    const hands = createHands(roomOf(moves));
    const aims = states.filter((state) => MOVES[state.move.is].at);
    let height = createHeight();
    let before = null;
    // How long nothing counts still: after the start, a jump, and while the headset is off.
    let wait = KNOWN;

    const end = (state) => {
        state.on = false;
        state.button = false;
        state.lasted = 0;
        state.gone = 0;
        env.say(`${state.move.id}-over`);
    };
    const begin = (state, button) => {
        const {move} = state;
        // (The body can do two of a group at once, getting down and leaning over; a button does one.)
        states.filter((other) => other !== state && other.on && endsWith(other.move, move) && (button || other.button
            || MOVES[move.is].group !== 'stand' || (MOVES[other.move.is].side && MOVES[move.is].side))).forEach(end);
        state.lasted = 0;
        state.last = env.now();
        if (MOVES[move.is].moment) {
            state.out = !button;
            if (state.detect.fired) {
                state.detect.fired();
            }
        } else {
            state.on = true;
            state.button = button;
        }
        env.say(move.id);
    };

    /**
     * What the body does of one gesture.
     *
     * @param {Object} state
     * @param {Object} view handmoves.js createHands() step().
     * @param {Object} about {low, neck, ahead, aimed, walks, id, may: whether it can begin}
     * @param {number} dt Seconds.
     */
    const follow = (state, view, about, dt) => {
        const {move, detect} = state;
        const isDone = detect.now(view, state.on, about, dt);
        if (state.button) {
            return;
        }
        if (state.on) {
            state.gone = isDone ? 0 : state.gone + dt;
            if (!isDone && state.gone >= (MOVES[move.is].fades || 0) - EPSILON) {
                end(state);
            }
            return;
        }
        if (MOVES[move.is].moment) {
            // While something else was asked of the hands they were up and out for that.
            state.out = about.asks || (state.out && !!detect.back && !detect.back(view, about));
        }
        const least = Math.max(move.lasts, detect.lasts ? detect.lasts(view) : 0);
        state.lasted = isDone && about.may && !state.out ? state.lasted + dt : 0;
        if (state.lasted > 0 && state.lasted >= least - EPSILON && env.now() - state.last >= AGAIN) {
            begin(state, false);
        }
    };

    const api = {
        /**
         * Once a frame.
         *
         * @param {Object|null} pose In a headset: {eyes: [x, y, z], ahead: [x, z] (where the head looks, one long), hands: [{at,
         *     side, busy}] (xrinput.js getPose())}; null on a screen, or while tracking is lost.
         * @param {Function} here fn(move) → whether it counts where one is
         * @param {number} dt Seconds.
         * @param {Object} [now] {asks: whether something is open that the hands answer, walks: whether one goes with a stick or
         *     keys, at(id) → [x, z] of a thing, place or person in the space of the pose, or null}
         */
        step(pose, here, dt, now = {}) {
            states.filter((state) => state.on && (!here(state.move) || (state.move.is === 'still' && now.walks))).forEach(end);
            if (!pose) {
                api.lost();
                return;
            }
            const {eyes, ahead} = pose;
            if (before && Math.hypot(...eyes.map((v, i) => v - before[i])) > JUMP) {
                api.lost();
            }
            before = eyes.slice();
            wait = Math.max(0, wait - dt);
            const about = {
                low: height.step(eyes[1], dt),
                neck: [eyes[0] - ahead[0] * NECK, eyes[2] - ahead[1] * NECK],
                ahead: ahead,
                walks: !!now.walks,
            };
            const view = hands.step(pose, dt);
            about.aimed = !aims.length || !now.at ? '' : aimedAt(view, aims.filter(({move}) => here(move))
                .map(({move}) => ({id: move.id, ease: move.ease, at: now.at(move.at)})));
            states.forEach((state) => {
                const asks = !!now.asks && !!MOVES[state.move.is].hands;
                follow(state, view, Object.assign({id: state.move.id, asks: asks, may: !wait && !asks && here(state.move)}, about),
                    dt);
            });
        },

        /** Where the head was says nothing of where it is now. What the body did is over; what a button did is not. */
        lost() {
            before = null;
            wait = KNOWN;
            hands.lost();
            states.forEach((state) => {
                state.lasted = 0;
                state.out = false;
                if (state.detect.lost) {
                    state.detect.lost();
                }
                if (state.on && !state.button) {
                    end(state);
                }
            });
        },

        /** The headset has been taken off, or given to somebody else. */
        forget() {
            api.lost();
            hands.forget();
            height = createHeight();
        },

        /**
         * A button: it is done, or over.
         *
         * @param {string} id The gesture's.
         * @returns {string} The event it was, or ''
         */
        choose(id) {
            const state = states.find((one) => one.move.id === id);
            if (!state) {
                return '';
            }
            if (state.on) {
                end(state);
                return `${id}-over`;
            }
            begin(state, true);
            return id;
        },

        /** One has gone away: what a button did to one's stand is over. */
        stop() {
            states.filter((state) => state.on).forEach(end);
        },

        /**
         * @param {Function} here fn(move) → whether it counts where one is
         * @returns {Object[]} [{move, on}] those there is a button for
         */
        shown: (here) => states.filter((state) => here(state.move)).map((state) => ({move: state.move, on: state.on})),

        /** @returns {Object} {low, aside (-1 left, 1 right, or 0)}: how one stands by a button, for the view on a screen. */
        stance() {
            const by = states.filter((state) => state.on && state.button).map((state) => state.move.is);
            return {low: by.includes('ducked'), aside: Number(by.includes('leaned-right')) - Number(by.includes('leaned-left'))};
        },
    };
    return api;
};
