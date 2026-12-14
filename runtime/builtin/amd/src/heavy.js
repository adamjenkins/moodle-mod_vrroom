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
 * Things too heavy for one (DESIGN-shared-state §7.1, physics.needs: 2 to 4 people). What a pick-up of one does here:
 * alone (not in a live room) it cannot be lifted, unless the student can do group tasks alone; in a live room the first
 * to take it carries it, and anyone else within reach who takes it while it is held helps: their pick-up is a "took" of
 * the piece, which the server counts as a pair of hands. The helper's live state says which piece their hands are on
 * (hc), and the holder's piece moves only while enough helpers within reach have their hands on it; a helper walking off
 * makes the holder put it down (multi-holder carry, heavyHold()). The server accepts the
 * carry only when enough people took it since its last carry (evaluator.php heavy_enough()).
 *
 * @module     vrroomruntime_builtin/heavy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Most people a thing may need (scene_validator MAX_NEEDS). */
export const MAX_NEEDS = 4;

/** @var {number} How near (m) a helper must be to the thing to help: a person within the room's move reach. */
export const HELP_REACH = 4;

/**
 * How many people a thing takes to carry (physics.needs, 2 to MAX_NEEDS), or 1.
 *
 * @param {Object} thing a prop or interactable
 * @returns {number}
 */
export const needsOf = (thing) => {
    const needs = thing && thing.physics ? thing.physics.needs : undefined;
    return Number.isInteger(needs) && needs >= 2 && needs <= MAX_NEEDS ? needs : 1;
};

/**
 * What a pick-up of a thing does.
 *
 * @param {Object} o {needs: needsOf(), live: in a live room, groupalone: can do group tasks alone, holder: who holds it
 *     now ('' nobody, 'me', else a peer id), distance: from this visitor to it, in metres}
 * @returns {string} 'take' (picked up as usual), 'alone' (too heavy to lift alone), 'help' (a pair of hands on what
 *     someone else carries) or 'far' (held by someone else, and too far to help)
 */
export const pickUp = (o) => {
    if (!(o.needs > 1)) {
        return 'take';
    }
    if (!o.live) {
        return o.groupalone ? 'take' : 'alone';
    }
    if (!o.holder || o.holder === 'me') {
        return 'take';
    }
    return o.distance <= HELP_REACH ? 'help' : 'far';
};

/**
 * How far (m, on the floor) one is from a thing: feet [x, y, z] to the thing [x, y, z].
 *
 * @param {number[]} feet
 * @param {number[]} at
 * @returns {number}
 */
export const helpDistance = (feet, at) => Math.hypot(feet[0] - at[0], feet[2] - at[2]);

/**
 * How many others have their hands on a thing now: in the live room, helping with that piece (their live state's hc),
 * and within HELP_REACH of it.
 *
 * @param {Map} helping peer id → the piece they help to carry ('' or none for nothing)
 * @param {string} key the piece
 * @param {number[]} at where the piece is (world [x, y, z])
 * @param {Function} feetOf peer id → their feet (world [x, y, z]) in this room, or null
 * @returns {number}
 */
export const helpersNear = (helping, key, at, feetOf) => {
    let count = 0;
    helping.forEach((piece, peerid) => {
        const feet = piece === key ? feetOf(peerid) : null;
        if (Array.isArray(feet) && helpDistance(feet, at) <= HELP_REACH) {
            count++;
        }
    });
    return count;
};

/**
 * Whether a heavy thing the holder took moves this frame (multi-holder carry, stage 4): only while enough others have
 * their hands on it (needs - 1 helpers). Until they have, it waits where it is, held; once it has moved, a helper too
 * few (walked off beyond reach, let go, left) makes the holder put it down.
 *
 * @param {Object|undefined} was what the last call gave for this piece (undefined on the first frame)
 * @param {number} needs needsOf() the thing
 * @param {number} helpers helpersNear() the piece now
 * @returns {Object} {move: it follows the holder this frame, drop: put it down now, moving: it has moved since taken,
 *     more: how many more hands it needs (0 when enough)}
 */
export const heavyHold = (was, needs, helpers) => {
    const more = Math.max(0, needs - 1 - helpers);
    const moving = !!(was && was.moving);
    if (more === 0) {
        return {move: true, drop: false, moving: true, more: 0};
    }
    return {move: false, drop: moving, moving: moving, more: more};
};

/**
 * Whether a helper's hands stay on a piece: someone else still holds it, and the helper is still within reach.
 *
 * @param {Object} o {holder: who holds the piece now ('' nobody, 'me', else a peer id), distance: from the helper to it, in
 *     metres, on the floor}
 * @returns {boolean}
 */
export const stillHelping = (o) => !!o.holder && o.holder !== 'me' && o.distance <= HELP_REACH;
