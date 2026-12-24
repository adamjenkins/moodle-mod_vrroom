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
 * The numbers of the two-stroke petrol engine: the piston, and what opens and shuts when, over one turn of the crank.
 *
 * Angles in degrees after the top, the way the crank turns (clockwise as one sees it); lengths in mm
 * (dev-docs phenomena/facts/03-two-stroke-engine.md).
 *
 * @module     vrroomsim_phenomena/twostroke/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'speed', min: 600, max: 3000, step: 100, start: 1800},
];

/** The engine: bore and stroke as measured; the connecting rod is a choice. */
export const SIZE = {bore: 63.5, stroke: 50.8, crank: 25.4, rod: 97.12};

/** When what is open, from and to; past 360 it goes on in the next turn. */
export const OPEN = {exhaust: [105, 255], transfer: [120, 240], inlet: [220, 410]};

/** When the spark comes before the top, at three speeds (rev/min), as read from the engine's graph. */
const SPARK = [[600, 23], [1800, 25], [3000, 30]];

/**
 * From the spark until all is burnt: half of the usual advance until it begins, and 50 more. An example from other engines (F19).
 */
export const FLAME = 62;

/** How much of what is in the cylinder is fresh when the ports are shut, at five speeds, as measured; the rest is burnt gas. */
const FRESH = [[600, 0.56], [1200, 0.6], [1800, 0.63], [2400, 0.65], [3000, 0.65]];

/** How much slower than in truth it is shown. */
const SLOW = 200;

const RAD = Math.PI / 180;

/**
 * How far the piston is below its top.
 *
 * @param {number} angle
 * @returns {number} mm
 */
export const depth = (angle) => {
    const {crank, rod} = SIZE;
    return crank + rod - crank * Math.cos(angle * RAD) - Math.sqrt(rod ** 2 - (crank * Math.sin(angle * RAD)) ** 2);
};

/**
 * Between the values of a table.
 *
 * @param {number[][]} table [[x, y], ...]
 * @param {number} x
 * @returns {number}
 */
const read = (table, x) => {
    const i = Math.max(0, Math.min(table.length - 2, table.findIndex(([to]) => to >= x) - 1));
    const [[a, from], [b, to]] = [table[i], table[i + 1]];
    return from + (to - from) * (x - a) / (b - a);
};

/**
 * How much of the filling is fresh mixture.
 *
 * @param {number} speed rev/min
 * @returns {number} 0 to 1
 */
export const fresh = (speed) => read(FRESH, speed);

/**
 * How long before the top the spark comes.
 *
 * @param {number} speed rev/min
 * @returns {number} degrees
 */
export const advance = (speed) => read(SPARK, speed);

/**
 * Whether something is open.
 *
 * @param {string} which exhaust, transfer or inlet.
 * @param {number} angle From 0 to 360.
 * @returns {boolean}
 */
export const isOpen = (which, angle) => {
    const [from, to] = OPEN[which];
    return (angle >= from && angle < to) || angle + 360 < to;
};

export const rate = (v) => v.speed / 60 / SLOW;

export const real = (v) => 60 / v.speed;

export const moments = (v) => Object.fromEntries(Object.entries({
    top: 0, burnt: FLAME - advance(v.speed), inletshuts: OPEN.inlet[1] - 360, exhaust: OPEN.exhaust[0], transfer: OPEN.transfer[0],
    bottom: 180, inletopens: OPEN.inlet[0], transfershuts: OPEN.transfer[1], compression: OPEN.exhaust[1],
    spark: 360 - advance(v.speed),
    // A hair later, so that it has begun however the room rounds it.
}).map(([id, angle]) => [id, (angle + 0.01) / 360]));

/** What goes on above the piston and below it, as the readouts name it. */
export const ABOVE = {burning: 0, expansion: 1, blowdown: 2, scavenging: 3, late: 4, compression: 5};
export const BELOW = {filling: 0, squeezed: 1, flowing: 2, both: 3};

export const state = (turn, v) => {
    const angle = (turn - Math.floor(turn)) * 360;
    const early = advance(v.speed);
    // From the spark on; the flame has crossed after the top.
    const since = (angle + early) % 360;
    const open = Object.fromEntries(Object.keys(OPEN).map((id) => [id, isOpen(id, angle)]));
    const above = () => {
        if (since < FLAME) {
            return ABOVE.burning;
        }
        if (open.transfer) {
            return ABOVE.scavenging;
        }
        if (open.exhaust) {
            return angle < 180 ? ABOVE.blowdown : ABOVE.late;
        }
        return angle < 180 ? ABOVE.expansion : ABOVE.compression;
    };
    const below = () => {
        if (open.transfer) {
            return open.inlet ? BELOW.both : BELOW.flowing;
        }
        return open.inlet ? BELOW.filling : BELOW.squeezed;
    };
    return {
        angle, down: depth(angle), early, open, above: above(), below: below(),
        // How far the flame has got, 0 to 1; null while nothing burns.
        flame: since < FLAME ? since / FLAME : null,
        // Whether what is above the piston from the last charge is burnt.
        burnt: since >= FLAME && angle < OPEN.exhaust[1],
        spark: since < 6,
        // How much of the filling is fresh; the gas is counted by it.
        fresh: fresh(v.speed),
    };
};

export const measure = (s) => ({
    above: s.above,
    below: s.below,
    angle: s.angle,
    piston: s.down,
    exhaust: s.open.exhaust ? 1 : 0,
    transfer: s.open.transfer ? 1 : 0,
    inlet: s.open.inlet ? 1 : 0,
    early: s.early,
    // Only while the ports are shut and nothing burns yet.
    filling: s.above === ABOVE.compression ? 100 * s.fresh : null,
});
