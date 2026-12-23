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
 * The note a rule shows the student (the action show_item): the bag opens at it once nobody talks and nothing else is open.
 *
 * @module     vrroomruntime_builtin/notes
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * The note that waits to be shown.
 *
 * @param {Object} env {free() → whether nothing is open that it would cover, held(id) → whether the student still has it,
 *     open(id)}
 * @returns {Object} {show(id), update() (each frame), forget() (the room begins again)}
 */
export const createNotes = (env) => {
    let waiting = '';
    return {
        show(id) {
            // The last one asked for: one bag opens at one place.
            waiting = String(id);
        },
        update() {
            if (!waiting || !env.free()) {
                return;
            }
            const id = waiting;
            waiting = '';
            if (env.held(id)) {
                env.open(id);
            }
        },
        forget() {
            waiting = '';
        },
    };
};
