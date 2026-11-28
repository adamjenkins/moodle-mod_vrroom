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
 * Where a group stands round an exhibit (after the lab test of 2026-11-28: one viewing ring sent every student to the
 * same spot, and those behind saw backs).
 *
 * In the exhibit's own frame (its middle on the floor at the origin, its front towards +z):
 * - the front row: places on an arc ±ARC in front of it at its framing distance (the ring's), ROW_GAP apart;
 * - the back row: one place behind each gap of the front row (so each looks between two heads), far enough back
 *   that a walker whose view stays level sees all of it;
 * - the presenter's place: beside it on the side away from its gauge boards, level with its middle, turned half to the
 *   group.
 * Each place faces the exhibit's middle (a presenter's, the middle of the front row). The viewer drops places in the
 * room's furniture and offers only those no one else stands on (exhibit.js).
 *
 * @module     vrroomruntime_builtin/exhibitplaces
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** @var {number} Half the arc the places cover round the exhibit's front (radians: 60°). */
export const ARC = Math.PI / 3;

/** @var {number} Distance between neighbouring places of a row (m): two people side by side. */
export const ROW_GAP = 0.75;

/** @var {number} Least distance between the rows (m). */
const ROW_DEPTH = 0.9;

/** @var {number} Half the height a level view shows with a margin (radians; controls.js LEVEL_HALF). */
const LEVEL_HALF = 0.49;

/** @var {number} Eye height of a standing walker (m). */
const EYE = 1.6;

/**
 * The yaw (radians, the walker's: θ looks toward (−sin θ, 0, −cos θ)) that looks from one floor point to another.
 *
 * @param {number[]} from [x, z]
 * @param {number[]} to [x, z]
 * @returns {number}
 */
const yawTo = (from, to) => Math.atan2(-(to[0] - from[0]), -(to[1] - from[1]));

/**
 * How far from an exhibit's middle a walker whose view stays level must stand to see all of it.
 *
 * @param {number[]} size [w, h, d] (m)
 * @param {number} mounted Its plinth's height (m).
 * @returns {number}
 */
export const levelDistance = (size, mounted) => {
    const span = Math.max(EYE - mounted, mounted + size[1] - EYE);
    return span / Math.tan(LEVEL_HALF) + size[2] / 2;
};

/**
 * How far from an exhibit's middle its back row stands: a row's depth behind the front row at least, as far back as a
 * level view needs, two rows' depth at most.
 *
 * @param {number[]} size [w, h, d] (m)
 * @param {number} mounted Its plinth's height (m).
 * @param {number} front Its framing distance (m).
 * @returns {number}
 */
export const backDistance = (size, mounted, front) =>
    Math.min(front + 2 * ROW_DEPTH, Math.max(front + ROW_DEPTH, levelDistance(size, mounted)));

/**
 * The places round an exhibit.
 *
 * @param {number[]} size [w, h, d] (m)
 * @param {number} mounted Its plinth's height (m).
 * @param {number} front Its framing distance (the viewing ring's, from its middle; m).
 * @param {number} side Which side its gauge boards stand on (+1 right, -1 left, 0 none).
 * @returns {Object} {front: [], back: [], presenter} each {x, z, yaw, row: 'front'|'back'|'presenter'}
 */
export const placesFor = (size, mounted, front, side) => {
    const count = Math.max(1, Math.floor(front * 2 * ARC / ROW_GAP) + 1);
    const angles = count === 1 ? [0] : Array.from({length: count}, (v, i) => -ARC + 2 * ARC * i / (count - 1));
    const at = (r, a, row) => {
        const x = r * Math.sin(a);
        const z = r * Math.cos(a);
        return {x: x, z: z, yaw: yawTo([x, z], [0, 0]), row: row};
    };
    const back = backDistance(size, mounted, front);
    const gaps = angles.slice(1).map((a, i) => (a + angles[i]) / 2);
    // Beside it, away from the boards (on the left when it has none), level with its middle: out of the lines from the
    // back row's end places to it.
    const px = -(side || 1) * (size[0] / 2 + 0.6);
    const pz = 0;
    return {
        front: angles.map((a) => at(front, a, 'front')),
        back: (gaps.length ? gaps : [0]).map((a) => at(back, a, 'back')),
        presenter: {x: px, z: pz, yaw: yawTo([px, pz], [0, front]), row: 'presenter'},
    };
};

/**
 * The place a walker takes: the presenter's when they present; else the nearest free one of the row their view suits
 * (a level view: the back row, from where all of it fits; else the front row), then of the other row.
 *
 * @param {Object[]} places Free places (world {x, z, row}).
 * @param {number[]} feet The walker [x, y, z].
 * @param {Object} who {presenter: bool, level: bool}
 * @returns {Object|null}
 */
export const choosePlace = (places, feet, who) => {
    const near = (list) => list.slice().sort((a, b) => Math.hypot(a.x - feet[0], a.z - feet[2]) -
        Math.hypot(b.x - feet[0], b.z - feet[2]))[0] || null;
    if (who.presenter) {
        const p = places.find((q) => q.row === 'presenter');
        if (p) {
            return p;
        }
    }
    const rows = who.level ? ['back', 'front'] : ['front', 'back'];
    for (const row of rows) {
        const p = near(places.filter((q) => q.row === row));
        if (p) {
            return p;
        }
    }
    return null;
};
