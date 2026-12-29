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
 * The gestures of the room one is in (its "gestures", room_actions.php): what the body and the hands do in a headset, and what the
 * buttons with the author's names do everywhere. What counts is bodymoves.js and handmoves.js; here is where one stands, what is
 * recorded, and that on a screen the view bends down and leans over, so that one sees under and round something. In a headset no
 * gesture moves the view.
 *
 * @module     vrroomruntime_builtin/gestures
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createMoves, moveEvents, movesOf} from 'vrroomruntime_builtin/bodymoves';
import {askedBy} from 'vrroomruntime_builtin/handlesteps';

/** @var {number} On a screen: how far (m) the eyes go down, sitting down less far, and how far aside. */
const LOW = 0.5;
const LOW_SEATED = 0.3;
const ASIDE = 0.35;

/** @var {number} Whoever has gone further (m) than this leans no more. */
const GONE = 0.4;

/** @var {number} Whoever goes faster (m/s) or turns round faster (degrees a second) than this does not keep still. */
const STEPS = 0.2;
const TURNS = 10;

/** @var {number} How often (ms) it is looked whether the room has started anew. */
const LOOK_EVERY = 500;

/**
 * @param {Object} env {graph, scenes, events() (the attempt's, since the room last started), record(event, scene), locked(id),
 *     showLocked(id), said(text), words: {stop}, pose() (xrinput.js getPose(); null on a screen, and where only buttons count),
 *     paused() (a cut scene, a room that changes), inZone(id), there(id) → whether a thing, place or person is there now, at(id) →
 *     [x, z] of it in the space of the pose, or null, asks() → whether something is open that hands answer (a reply, a menu),
 *     feet() → [x, y, z] (in a headset: of its space), yaw() (degrees, on a screen), carried() (by a ride), seated(),
 *     setStance(low, aside) (on a screen only), screen() → whether the room is on a screen, resets(), now() (ms; optional)}
 * @returns {Object}
 */
export const createGestures = (env) => {
    const now = typeof env.now === 'function' ? env.now : () => performance.now();
    const asked = askedBy(env.graph, env.scenes);
    let moves = null;
    let list = [];
    let sceneid = '';
    // Where one stood as the view last bent or leaned, and how: 'low aside'.
    let stood = null;
    let bent = '0 0';
    // Where one stood a frame ago.
    let last = null;
    let looked = -Infinity;
    let rounds = env.resets();
    // The room starts again: what went on is over without a word.
    let isSilent = false;
    const here = (move) => (!move.zone || env.inZone(move.zone)) && (!move.at || env.there(move.at));

    /**
     * Whether one goes or turns round, with a stick, keys or the mouse; not on a ride, which goes by itself.
     *
     * @param {number} dt Seconds.
     * @returns {boolean}
     */
    const walks = (dt) => {
        const [before, feet] = [last, {at: env.feet(), yaw: env.yaw()}];
        last = env.carried() ? null : feet;
        if (!before || !last || !(dt > 0)) {
            return false;
        }
        const turned = Math.abs(((feet.yaw - before.yaw) % 360 + 540) % 360 - 180);
        return Math.hypot(feet.at[0] - before.at[0], feet.at[2] - before.at[2]) / dt > STEPS || turned / dt > TURNS;
    };

    /**
     * What has happened is recorded, when somebody waits for it.
     *
     * @param {string} event
     */
    const say = (event) => {
        // (What began before the room started again does not end in the new round.)
        if (!isSilent && env.resets() === rounds && asked(event)) {
            env.record(event, sceneid);
        }
    };

    /** On a screen the view goes along with what a button did. */
    const stand = () => {
        const {low, aside} = moves.stance();
        const next = `${Number(low)} ${aside}`;
        if (next !== bent && env.screen()) {
            bent = next;
            stood = env.feet();
            const down = env.seated() ? LOW_SEATED : LOW;
            env.setStance(low ? down : 0, aside * ASIDE);
        }
    };

    /** Whether the room has started again since it was looked last: then nothing goes on. */
    const lookAnew = () => {
        if (env.resets() !== rounds) {
            api.forget();
        }
    };

    const api = {
        /**
         * A room is shown.
         *
         * @param {Object} doc The room.
         */
        enter(doc) {
            lookAnew();
            if (moves) {
                moves.stop();
                stand();
            }
            sceneid = String(doc.id);
            last = null;
            list = movesOf(doc).filter((move) => moveEvents(move).some(asked));
            moves = createMoves(list, {say: say, now: now});
            // The page was left with something under way: it is over.
            const before = env.events().filter((event) => event.verb === 'interacted'
                && (!event.scene || String(event.scene) === sceneid));
            list.forEach((move) => {
                const [done, over] = moveEvents(move);
                const final = before.filter((event) => event.id === done || event.id === over).pop();
                if (over && final && final.id === done) {
                    say(over);
                }
            });
        },

        /**
         * Once a frame.
         *
         * @param {number} dt Seconds.
         */
        update(dt) {
            if (!list.length) {
                return;
            }
            if (now() - looked >= LOOK_EVERY) {
                looked = now();
                lookAnew();
            }
            moves.step(env.paused() ? null : env.pose(), here, dt, {asks: env.asks(), walks: walks(dt), at: env.at});
            if (stood && env.screen() && moves.stance().aside) {
                const feet = env.feet();
                if (Math.hypot(feet[0] - stood[0], feet[2] - stood[2]) > GONE) {
                    moves.shown(() => true).filter(({move, on}) => on && move.is.startsWith('leaned'))
                        .forEach(({move}) => moves.choose(move.id));
                }
            }
            stand();
        },

        /**
         * A button.
         *
         * @param {string} id The gesture's.
         */
        choose(id) {
            lookAnew();
            const move = list.find((one) => one.id === id);
            if (!move || env.paused()) {
                return;
            }
            const locked = moveEvents(move).filter(asked);
            if (locked.every((event) => env.locked(event))) {
                env.showLocked(locked[0]);
                return;
            }
            const event = moves.choose(id);
            env.said(event === id ? move.name : move.after || env.words.stop);
            stand();
        },

        /**
         * What buttons there are now.
         *
         * @returns {Object[]} [{id, name}]
         */
        shown: () => (moves && !env.paused() ? moves.shown(here) : []).map(({move, on}) => ({id: move.id,
            name: on ? move.after || env.words.stop : move.name})),

        /** The headset is put on or taken off: what went on is over. */
        stop() {
            if (moves) {
                moves.stop();
                moves.forget();
                stand();
            }
        },

        /** The room starts again: nothing goes on, without a word. */
        forget() {
            isSilent = true;
            api.stop();
            isSilent = false;
            rounds = env.resets();
        },
    };
    return api;
};
