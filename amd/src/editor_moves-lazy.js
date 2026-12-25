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
 * Moving a thing by a rule, in the rules editor: which things can be moved, where from and where to.
 *
 * @module     mod_vrroom/editor_moves-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {hasLine} from 'mod_vrroom/editor_lines-lazy';

/** @var {string} The field that takes over the place of something else for a move: nothing of its own is kept. */
export const MOVE_PLACE = 'moveplace';

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = (value) => (Array.isArray(value) ? value : []);
const scenesOf = (doc) => list(doc.scenes).filter(isObject);

// What a rule can move: things, no people (they walk) and nothing on a line (it rides).
const movablesIn = (scene) => list(scene.interactables).filter((o) => isObject(o) && !hasLine(o))
    .concat(list(scene.props).filter(isObject));

/**
 * The things of a room a rule can move, as options.
 *
 * @param {Object} scene The room.
 * @returns {Object[]} {value, label}
 */
export const movablesOf = (scene) => movablesIn(scene).map((o) => ({value: String(o.id), label: String(o.name || o.id)}));

const thingOf = (doc, id) => scenesOf(doc).flatMap(movablesIn).find((o) => String(o.id) === id) || {};
const threeOf = (value) => [0, 1, 2].map((axis) => Number(list(value)[axis]) || 0);

/**
 * A move from where a thing stands: its own place and turn, to be changed.
 *
 * @param {Object} doc The document.
 * @param {string} id The thing.
 * @returns {Object} {object, position, rotation}
 */
export const moveOf = (doc, id) => ({object: id, position: threeOf(thingOf(doc, id).position),
    rotation: threeOf(thingOf(doc, id).rotation)});

/**
 * The places of a thing's room that a move can take over: start points and things.
 *
 * @param {Object} doc The document.
 * @param {string} id The thing.
 * @returns {Object[]} {id, name, position, rotation}
 */
export const movePlaces = (doc, id) => scenesOf(doc).filter((scene) => movablesOf(scene).some((o) => o.value === id))
    .flatMap((scene) => list(scene.spawn).filter(isObject).map((s) => ({id: String(s.id), name: String(s.name || s.id),
        position: threeOf(s.position), rotation: [0, Number(s.yaw) || 0, 0]}))
        .concat(movablesIn(scene).map((o) => ({id: String(o.id), name: String(o.name || o.id),
            position: threeOf(o.position), rotation: threeOf(o.rotation)}))));

/**
 * Set a field of a move action that is no property of its own: another thing, a place taken over, one number of three.
 *
 * @param {Object} draft The document being edited.
 * @param {Object} node The action.
 * @param {string} key The field.
 * @param {string} raw Its value.
 * @returns {boolean} Whether it was one.
 */
export const setMove = (draft, node, key, raw) => {
    if (node.do !== 'move') {
        return false;
    }
    const [name, axis] = key.split('.');
    if (key === 'object') {
        Object.assign(node, moveOf(draft, raw));
    } else if (key === MOVE_PLACE) {
        const place = movePlaces(draft, String(node.object)).find((p) => p.id === raw);
        Object.assign(node, place ? {position: place.position, rotation: place.rotation} : {});
    } else if (axis !== undefined) {
        node[name] = threeOf(node[name]);
        node[name][Number(axis)] = Number(raw) || 0;
    } else {
        return false;
    }
    return true;
};
