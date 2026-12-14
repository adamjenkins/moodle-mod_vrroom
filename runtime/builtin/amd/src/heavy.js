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
 * the piece, which the server counts as a pair of hands, and the holder keeps carrying it. The server accepts the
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
