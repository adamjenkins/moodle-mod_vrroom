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
 * Where a guided tour's riders stand at a stop (tour.js): numbered places on half rings round the guide, on the side of it
 * away from what it shows, so that a whole class sees the guide and the thing, each beside or between the ones in front.
 *
 * A place depends only on the stop and its own number, never on how many there are: every browser works out the same places
 * without a message, and someone who comes later moves nobody. No drawing and no room here: the room's questions are given.
 *
 * @module     vrroomruntime_builtin/tourplaces
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * How riders stand (m): the first ring's radius, how far apart the rings and the people on them are, and the last ring's
 * radius (a narrow corridor needs the far ones); how far round the guide a ring goes to each side (degrees); how near what
 * is shown anyone stands; and how clear a line of sight passes the head of the guide or of someone in front. Clear of
 * whole bodies instead, a class of twenty would stand up to 6.5 m off; of heads, 3.7 m.
 */
export const PLACES = Object.freeze({first: 1.6, apart: 0.7, last: 8, side: 75, thing: 0.8, head: 0.15});

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * How near a line of sight passes to someone standing between its ends.
 *
 * @param {number[]} from Whose eyes, [x, y, z].
 * @param {number[]} to What they look at.
 * @param {number[]} who The one who may be in the way.
 * @returns {number} m; Infinity for one who is not between them
 */
export const passes = (from, to, who) => {
    const length = flat(from, to);
    const along = length > 0 ? ((who[0] - from[0]) * (to[0] - from[0]) + (who[2] - from[2]) * (to[2] - from[2])) / length : -1;
    if (along <= 0 || along >= length) {
        return Infinity;
    }
    return Math.abs((who[0] - from[0]) * (to[2] - from[2]) - (who[2] - from[2]) * (to[0] - from[0])) / length;
};

/**
 * The spots of the rings, the nearest ring first and on each the middle first, each ring's between those of the one before.
 *
 * @param {number[]} guide The guide's feet.
 * @param {number} way The way from what it shows to the guide, and on (radians, as atan2(x, z)).
 * @param {number} side How far round to each side (radians).
 * @returns {number[][]} [[x, y, z]]
 */
const ringSpots = (guide, way, side) => {
    const spots = [];
    for (let ring = 0; PLACES.first + ring * PLACES.apart <= PLACES.last + 1e-9; ring++) {
        const radius = PLACES.first + ring * PLACES.apart;
        const step = 2 * Math.asin(PLACES.apart / 2 / radius) * 1.001;
        const angles = [];
        for (let angle = ring % 2 ? 0 : step / 2; angle <= side + 1e-9; angle += step) {
            angles.push(angle);
            // All the way round, the last must not meet the first.
            if (angle > 0 && 2 * (Math.PI - angle) >= step) {
                angles.push(-angle);
            }
        }
        angles.forEach((angle) => spots.push([guide[0] + Math.sin(way + angle) * radius, guide[1],
            guide[2] + Math.cos(way + angle) * radius]));
    }
    return spots;
};

/**
 * The places of a stop.
 *
 * @param {Object} stop {guide: its feet [x, y, z], shows: what it points at [x, y, z] or null (then they stand all round it),
 *     faces: the way the guide faces (degrees, as an item's rotation y; only without shows)}
 * @param {number} count How many are wanted.
 * @param {Object} [room] {canStand(point) → boolean, reaches(point) → whether it is in the same open space as the guide (not
 *     behind a wall)}: the room itself, not its people, or two browsers would answer differently
 * @returns {Object[]} [{at: [x, y, z], look: [x, y, z] (between the guide and what it shows)}], in the order of their
 *     numbers; fewer than count when the room has no more
 */
export const tourPlaces = (stop, count, room = {}) => {
    const {guide} = stop;
    const shows = stop.shows && flat(stop.shows, guide) > 0.05 ? stop.shows : null;
    const way = shows ? Math.atan2(guide[0] - shows[0], guide[2] - shows[2]) : (Number(stop.faces) || 0) * Math.PI / 180;
    const free = ringSpots(guide, way, shows ? PLACES.side * Math.PI / 180 : Math.PI)
        .filter((spot) => !shows || flat(spot, shows) >= PLACES.thing);
    // The room is asked about a spot only when it is wanted: a ray through all its meshes takes its time.
    const open = new Map();
    const isOpen = (spot) => {
        if (!open.has(spot)) {
            open.set(spot, (!room.canStand || room.canStand(spot)) && (!room.reaches || room.reaches(spot)));
        }
        return open.get(spot);
    };
    const look = shows ? guide.map((v, axis) => (axis === 1 ? shows[1] : (v + shows[axis]) / 2)) : guide.slice();
    const seen = shows || guide;
    const taken = [];
    // Those who see past everyone in front first; when no such place is left, any that is free.
    const clear = (spot) => taken.concat(shows ? [guide] : []).every((who) => passes(spot, seen, who) >= PLACES.head);
    while (taken.length < count && free.length) {
        const best = free.findIndex((spot) => clear(spot) && isOpen(spot));
        const index = best >= 0 ? best : free.findIndex(isOpen);
        if (index < 0) {
            break;
        }
        taken.push(free.splice(index, 1)[0]);
    }
    return taken.map((at) => ({at: at, look: look.slice()}));
};
