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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.


/**
 * Where a thing is that a rule has moved, for the list view: the place it stands in or next to, when that has a name.
 *
 * @module     vrroomruntime_builtin/listmoved
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {hiddenWith} from 'vrroomruntime_builtin/lieswith';
import {whereaboutsOf} from 'vrroomruntime_builtin/listpeople';
import {plainText, zoneContains} from 'vrroomruntime_builtin/util';

/** @var {number} So near (m) to somebody, or to a station, a thing is next to them. */
const BESIDE = 2;

const listOf = (value) => (Array.isArray(value) ? value.filter((one) => one && typeof one === 'object') : []);
const nameOf = (one) => plainText(one.name || '').trim();

/**
 * The named place at a point of a room: the smallest zone round it, else the person or the station next to it. What is hidden, or
 * still locked, is not told of; nor a zone that is named after a task ("Go to the counter"), which is no name of a place.
 *
 * @param {Object} scene The room.
 * @param {number[]|null} at The point [x, y, z].
 * @param {Object} session The session (getState, isZoneLocked).
 * @param {Object[]} scenes The activity's rooms.
 * @returns {Object|null} {key: the string that says it (vrroomruntime_builtin), place: its name}; null when it has none
 */
export const placeAt = (scene, at, session, scenes) => {
    if (!scene || !Array.isArray(at)) {
        return null;
    }
    const state = session.getState();
    const gone = hiddenWith(scenes, state.hidden);
    const tasks = new Set(listOf(state.objectives).map((task) => String(task.title || '').trim()));
    const area = (zone) => (Array.isArray(zone.size) ? zone.size[0] * zone.size[2] : 0);
    const zone = listOf(scene.zones).filter((one) => nameOf(one) && !tasks.has(nameOf(one)) && !gone.has(String(one.id))
        && zoneContains(one, at) && !session.isZoneLocked(one.id)).sort((a, b) => area(a) - area(b))[0];
    if (zone) {
        return {key: 'thingmovedzone', place: nameOf(zone)};
    }
    const far = (point) => Math.hypot(point[0] - at[0], point[2] - at[2]);
    const beside = whereaboutsOf(scene, state, scenes).filter((person) => person.name && !person.away)
        .map((person) => ({name: person.name, far: far(person.at)}))
        .concat(listOf(scene.interactables).filter((one) => one.kind === 'hotspot' && nameOf(one) && Array.isArray(one.position)
            && !gone.has(String(one.id))).map((one) => ({name: nameOf(one), far: far(one.position)})))
        .filter((one) => one.far <= BESIDE).sort((a, b) => a.far - b.far)[0];
    return beside ? {key: 'thingmovednear', place: beside.name} : null;
};
