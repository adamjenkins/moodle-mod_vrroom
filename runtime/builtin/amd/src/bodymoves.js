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
 * What the body does, which a room can wait for (its "gestures", room_actions.php): getting down, leaning to one side. Numbers go
 * in, what tasks and rules hear comes out; nothing here knows three.js or the page.
 *
 *     duck, duck-over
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

/** @var {Object} The gestures there are: how long (s) each must last when the author has not said. */
export const MOVES = {
    'ducked': {lasts: 0.25},
    'leaned-left': {lasts: 0.2, side: -1},
    'leaned-right': {lasts: 0.2, side: 1},
};

/**
 * A room's gestures, read.
 *
 * @param {Object|null} scene The room.
 * @returns {Object[]} [{id, is, name, after (what the button that ends it says, or ''), zone (its id, or ''), lasts (s), ease}]
 */
export const movesOf = (scene) => (scene && Array.isArray(scene.gestures) ? scene.gestures : [])
    .filter((one) => one && one.id && MOVES[one.is])
    .map((one) => ({id: String(one.id), is: one.is, name: String(one.name || one.id), after: String(one.after || ''),
        zone: String(one.zone || ''), lasts: Number(one.for) || MOVES[one.is].lasts, ease: Number(one.ease) || 1}));

/**
 * What a gesture is in tasks and rules (as room_actions::gesture_events()).
 *
 * @param {Object} move One of movesOf().
 * @returns {string[]} It is done, it is over.
 */
export const moveEvents = (move) => [move.id, `${move.id}-over`];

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
            part += dt;
            if (!seconds.length || part >= 1) {
                part = 0;
                seconds.push(height);
                seconds = seconds.slice(-SHRINKS);
            }
            seconds[seconds.length - 1] = Math.max(seconds[seconds.length - 1], height);
            const own = Math.max(...seconds);
            return known < KNOWN ? 0 : (own - height) / own;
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
 * The gestures of a room.
 *
 * @param {Object[]} moves movesOf(), those the story waits for.
 * @param {Object} env {say(event), now() (ms)}
 * @returns {Object}
 */
export const createMoves = (moves, env) => {
    const states = moves.map((move) => ({move: move, on: false, button: false, lasted: 0, last: -Infinity,
        leaning: MOVES[move.is].side ? createLeaning(move.ease) : null}));
    let height = createHeight();
    let before = null;
    // How long nothing counts still: after the start, a jump, and while the headset is off.
    let wait = KNOWN;

    const begin = (state, button) => {
        // (Nobody leans to both sides, and nobody does with the body what a button does.)
        states.filter((other) => other !== state && other.on && (button || other.button
            || (other.leaning && state.leaning))).forEach(end);
        state.on = true;
        state.button = button;
        state.last = env.now();
        env.say(state.move.id);
    };
    const end = (state) => {
        state.on = false;
        state.button = false;
        state.lasted = 0;
        env.say(`${state.move.id}-over`);
    };
    const isDone = (state, low, side) => {
        const {move} = state;
        if (move.is === 'ducked') {
            return low >= DOWN * move.ease * (state.on ? DOWN_OVER : 1) - EPSILON;
        }
        return side === MOVES[move.is].side;
    };

    const api = {
        /**
         * Once a frame.
         *
         * @param {Object|null} pose In a headset: {eyes: [x, y, z], ahead: [x, z] (where the head looks, one long)}; null on a
         *     screen, or while tracking is lost.
         * @param {Function} here fn(move) → whether it counts where one is
         * @param {number} dt Seconds.
         */
        step(pose, here, dt) {
            states.filter((state) => state.on && !here(state.move)).forEach(end);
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
            const low = height.step(eyes[1], dt);
            const neck = [eyes[0] - ahead[0] * NECK, eyes[2] - ahead[1] * NECK];
            states.forEach((state) => {
                const side = state.leaning ? state.leaning.step(neck, ahead, dt) : 0;
                if (state.button) {
                    return;
                }
                const done = isDone(state, low, side);
                if (state.on) {
                    if (!done) {
                        end(state);
                    }
                    return;
                }
                state.lasted = done && !wait && here(state.move) ? state.lasted + dt : 0;
                if (state.lasted >= state.move.lasts - EPSILON && env.now() - state.last >= AGAIN) {
                    begin(state, false);
                }
            });
        },

        /** Where the head was says nothing of where it is now. What the body did is over; what a button did is not. */
        lost() {
            before = null;
            wait = KNOWN;
            states.forEach((state) => {
                state.lasted = 0;
                if (state.leaning) {
                    state.leaning.lost();
                }
                if (state.on && !state.button) {
                    end(state);
                }
            });
        },

        /** The headset has been taken off, or given to somebody else. */
        forget() {
            api.lost();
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
