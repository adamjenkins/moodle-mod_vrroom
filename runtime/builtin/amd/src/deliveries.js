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
 * Carried pieces and the room's rules (room mechanics, step 2): what the room is told, and what it does with them.
 *
 * A piece is a carryable physical thing (physics.js): its own id, or <id>#<n> for a copy of a set. Picking one up
 * records "took" on its thing (object <id>), naming the piece. Let go (put down, dropped, thrown, pushed), it is watched
 * for WATCH_SECONDS of the room's own time: the first zone it is in meanwhile records "carried" on that zone, naming the
 * piece, once. A graph's
 * remove_object effect uses the one piece it names up (a thing's own id is its first piece): it is hidden, and comes back where it
 * stood when the room was built after its thing's physics.respawn.every seconds, or never without it. The server
 * refuses a took of a used-up piece before then (xapi handler), so the two agree.
 *
 * Dependency-free (its world comes in options), so that node --test loads it.
 *
 * @module     vrroomruntime_builtin/deliveries
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} How long (s) a piece let go of is watched for landing in a zone. */
export const WATCH_SECONDS = 3;

/**
 * @var {number} The most (s) one frame counts for: physics.js moves things on by no more in one, so on a slow computer a piece
 * is still falling long after WATCH_SECONDS by the clock.
 */
export const FRAME_SECONDS = 0.25;

/**
 * The thing a piece belongs to: "wood" for "wood#3", the piece itself otherwise.
 *
 * @param {string} piece
 * @returns {string}
 */
export const thingOf = (piece) => String(piece).split('#')[0];

/**
 * When each used-up piece comes back, from the attempt so far (a reload): each remove_object effect at its event's time.
 *
 * @param {Object[]} effects The evaluator's effects ({event, do, target}).
 * @param {Object[]} events The attempt's events (each with t, seconds into the attempt, where known).
 * @param {string[]} pieces Every piece in the room.
 * @param {Function} respawnOf thing id => seconds before it comes back, or null for never
 * @param {number} now Seconds into the attempt now.
 * @returns {Map} piece => seconds into the attempt it comes back (Infinity: never), for the pieces still used up
 */
export const usedUp = (effects, events, pieces, respawnOf, now) => {
    const out = new Map();
    (Array.isArray(effects) ? effects : []).forEach((effect) => {
        if (effect && effect.do === 'start_again') {
            // Every piece is back in its place.
            out.clear();
        }
        if (!effect || effect.do !== 'remove_object') {
            return;
        }
        const event = events[effect.event];
        const at = event && typeof event.t === 'number' ? event.t : now;
        if (pieces.includes(effect.target)) {
            const every = respawnOf(thingOf(effect.target));
            out.set(effect.target, typeof every === 'number' && every > 0 ? at + every : Infinity);
        }
    });
    out.forEach((back, piece) => {
        if (back <= now) {
            out.delete(piece);
        }
    });
    return out;
};

/**
 * Create the pieces' watcher.
 *
 * Options: record(verb, type, id, piece) → status (the session's record), zoneAt(piece) → the id of a zone the piece is
 * in, or null, remove(piece) and restore(piece) (physics.js), pieces() → every piece in the room, respawnOf(thing) →
 * seconds or null, now() → seconds into the attempt, onUsed(piece, seconds) (optional: a piece this browser's rules
 * used up just now, back in that many seconds, 0 never; not called for a replay).
 *
 * @param {Object} o The options.
 * @returns {Object} {taken(piece), released(piece), step(), effects(list), replay(effects, events), isUsedUp(piece),
 *     usedUp(), reset()}
 */
export const createDeliveries = (o) => {
    // Pieces let go of: piece => how long (s) it is still watched.
    const watching = new Map();
    // When the last frame was (seconds into the attempt).
    let last = null;
    // Used-up pieces: piece => when it comes back (Infinity: never).
    const gone = new Map();

    const useUp = (piece, back) => {
        watching.delete(piece);
        if (o.remove(piece) || !gone.has(piece)) {
            gone.set(piece, back);
        }
    };

    return {
        /**
         * A piece picked up: "took" on its thing.
         *
         * @param {string} piece
         * @returns {string} the record's status
         */
        taken(piece) {
            watching.delete(piece);
            return o.record('took', 'object', thingOf(piece), piece);
        },

        /**
         * A piece let go of: watched for landing in a zone.
         *
         * @param {string} piece
         */
        released(piece) {
            if (!gone.has(piece)) {
                watching.set(piece, WATCH_SECONDS);
            }
        },

        /**
         * Each frame: a watched piece in a zone is carried there; used-up pieces whose time has come are back.
         */
        step() {
            const now = o.now();
            const passed = last === null ? 0 : Math.min(FRAME_SECONDS, Math.max(0, now - last));
            last = now;
            watching.forEach((left, piece) => {
                const zone = o.zoneAt(piece);
                if (zone) {
                    watching.delete(piece);
                    o.record('carried', 'zone', zone, piece);
                } else if (left <= passed) {
                    watching.delete(piece);
                } else {
                    watching.set(piece, left - passed);
                }
            });
            gone.forEach((back, piece) => {
                if (now >= back) {
                    gone.delete(piece);
                    o.restore(piece);
                }
            });
        },

        /**
         * New effects of the graph: remove_object uses its pieces up.
         *
         * @param {Object[]} list The effects.
         */
        effects(list) {
            const pieces = o.pieces();
            (Array.isArray(list) ? list : []).forEach((effect) => {
                if (!effect || effect.do !== 'remove_object') {
                    return;
                }
                if (pieces.includes(effect.target)) {
                    const every = o.respawnOf(thingOf(effect.target));
                    useUp(effect.target, typeof every === 'number' && every > 0 ? o.now() + every : Infinity);
                    // In a live room the authority uses it up for everyone (worldsync useUp).
                    if (typeof o.onUsed === 'function') {
                        o.onUsed(effect.target, typeof every === 'number' && every > 0 ? every : 0);
                    }
                }
            });
        },

        /**
         * The room built (or built again): the pieces the attempt used up and are not back yet are hidden.
         *
         * @param {Object[]} effects The evaluator's effects so far.
         * @param {Object[]} events The attempt's events so far.
         */
        replay(effects, events) {
            usedUp(effects, events, o.pieces(), o.respawnOf, o.now()).forEach((back, piece) => useUp(piece, back));
        },

        /**
         * A piece someone else's rules used up, in a live room this browser drives: hidden here (so the room's state
         * says so to everyone) and back after that many seconds (0: never).
         *
         * @param {string} piece
         * @param {number} seconds
         */
        useUpFor(piece, seconds) {
            if (o.pieces().includes(piece)) {
                useUp(piece, seconds > 0 ? o.now() + seconds : Infinity);
            }
        },

        /**
         * Whether a piece is used up now.
         *
         * @param {string} piece
         * @returns {boolean}
         */
        isUsedUp: (piece) => gone.has(piece),

        /**
         * The pieces used up now (the scene's own hiding must not show them again).
         *
         * @returns {string[]}
         */
        usedUp: () => Array.from(gone.keys()),

        /**
         * Forget everything (another room).
         */
        reset() {
            last = null;
            watching.clear();
            gone.clear();
        },
    };
};
