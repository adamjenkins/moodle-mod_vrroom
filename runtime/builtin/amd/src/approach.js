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
 * The walk up to a station clicked from afar: it opens once the visitor has arrived there and faces it.
 *
 * @module     vrroomruntime_builtin/approach
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} The longest walk up to a station, in the room's own seconds. */
const LONGEST = 120;

/** @var {number} The longest step of one frame, in seconds: on a slow computer the walk takes longer, and so does this. */
const STEP = 0.1;

/**
 * The walk up to a station.
 *
 * @param {Object} env {controls (isWalking(), isTurning(), inView(view)), isRoom(room) → whether that room still shows, open(item)}
 * @returns {Object} {begin(item, room, view): the walk to that view has begun, update(dt): each frame, stop()}
 */
export const createApproach = (env) => {
    let going = null;
    return {
        begin(item, room, view) {
            going = {item: item, room: room, view: view, time: 0};
        },

        stop() {
            going = null;
        },

        update(dt) {
            if (!going) {
                return;
            }
            going.time += Math.min(STEP, Math.max(0, Number(dt) || 0));
            if ((env.controls.isWalking() || env.controls.isTurning()) && going.time < LONGEST) {
                return;
            }
            const {item, room, view} = going;
            going = null;
            // A walk cut short by a key, the stick or another click is not an arrival: open nothing.
            if (env.isRoom(room) && env.controls.inView(view)) {
                env.open(item);
            }
        },
    };
};
