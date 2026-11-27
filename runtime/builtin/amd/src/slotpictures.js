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
 * Picture slots in the built-in viewer: a room's own picture in a slot gives way to the teacher's.
 *
 * A room's manifest may declare slots ({name, kind, position, yaw, size, node?}); the launch puts each
 * picture that names a slot there, fitted (scene_formatter::place_in_slot()). A slot's node is the room's
 * own picture at that place: it is hidden while a picture fills the slot, and shown again otherwise, so an
 * empty slot never looks empty.
 *
 * @module     vrroomruntime_builtin/slotpictures
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {findNode} from 'vrroomruntime_builtin/slides';

/**
 * The names of the slots that hold a picture in a room document.
 *
 * @param {Object} doc A vrroom-scene/1 document as launched.
 * @returns {Set<string>}
 */
export const filledSlots = (doc) => {
    const filled = new Set();
    ((doc && doc.interactables) || []).forEach((item) => {
        if (item && item.kind === 'image' && typeof item.slot === 'string' && Array.isArray(item.fitbox)) {
            filled.add(item.slot);
        }
    });
    return filled;
};

/**
 * Hide the room's own picture in each filled slot, and show it in each empty one.
 *
 * @param {Object|null} root The room's root group (null: nothing to do, e.g. a photo room).
 * @param {Object} doc The room document as launched (environment.slots and interactables).
 * @returns {number} How many room pictures are hidden.
 */
export const applySlotPictures = (root, doc) => {
    const slots = doc && doc.environment && Array.isArray(doc.environment.slots) ? doc.environment.slots : [];
    if (!root || !slots.length) {
        return 0;
    }
    const filled = filledSlots(doc);
    let hidden = 0;
    slots.forEach((slot) => {
        const node = slot && slot.node ? findNode(root, String(slot.node)) : null;
        if (node) {
            node.visible = !filled.has(slot.name);
            hidden += node.visible ? 0 : 1;
        }
    });
    return hidden;
};
