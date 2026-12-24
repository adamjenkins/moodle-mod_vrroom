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
 * A turbofan engine, the CFM56-7B: what lies where along it, in millimetres from the tip of the spinner backward, and how far
 * from the axis (dev-docs phenomena/facts/05-turbofan-engine.md). The fan's diameter, the length between the flanges, the order
 * and the numbers of
 * stages are the engine's; the other measures are choices.
 *
 * @module     vrroomsim_phenomena/turbofan/shape
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The fan's diameter, and the whole drawing from the tip of the spinner to that of the cone behind. */
export const SIZE = {fan: 1549, whole: 2925};

/** The engine's length of 2507.5 is measured between these: the fan case's front flange, the rear one of the turbine's frame. */
export const FLANGES = [110, 2617.5];

/** The front flange's radius: half of the engine's height of 1829. */
export const RIM = 914.5;

/** From where to where the air is drawn. */
export const WAY = [-250, 3177];

/** From where to where the fuel burns. */
export const BURNS = [1741, 1911];

/** Where the parts lie. */
export const AT = {
    fan: [330, 480], split: 644, booster: [668, 914], compressor: [1125, 1664], chamber: [1676, 1934], highturbine: [1940, 2040],
    lowturbine: [2098, 2497], frame: [2515, 2600], vanes: [785, 879], struts: [961, 1043], ring: 1911,
};

/** Blades of the fan and of each stage; those of the booster and of the turbines are not known: choices. */
export const BLADES = {
    fan: [24], booster: [62, 62, 62], compressor: [38, 53, 60, 68, 75, 82, 82, 80, 76], highturbine: [72], lowturbine: [96, 96,
        96, 96],
};

/**
 * Fixed vanes: behind the fan, before the high-pressure turbine; struts; fuel nozzles; igniters; and the struts of the frame
 * behind the low-pressure turbine, whose number is a choice.
 */
export const FIXED = {vanes: 76, struts: 12, nozzle: 42, fuel: 20, igniters: 2, frame: 10};

/** How far the parts are from the axis: [[along, radius], ...], straight between. */
const LINES = {
    // The hub, then the core passage's inner side.
    inner: [[0, 0], [60, 95], [160, 170], [330, 240], [644, 300], [914, 292], [1125, 175], [1664, 225], [1711, 195], [1928, 235],
        [2040, 240], [2098, 247], [2497, 255], [2618, 255], [2717, 225], [2897, 25], [2925, 0]],
    // The core passage's outer side, from the edge that divides the air.
    outer: [[644, 416], [914, 395], [1125, 290], [1664, 252], [1711, 300], [1940, 300], [2040, 320], [2098, 330], [2497, 425],
        [2618, 425], [2717, 415], [2925, 330], [3177, 315]],
    // The core's cowl: the bypass duct's inner side.
    cowl: [[644, 416], [808, 475], [1090, 505], [1911, 480], [2497, 440], [2618, 440], [2925, 345], [3177, 330]],
    // The bypass duct's outer side.
    duct: [[-250, 850], [110, 782], [1324, 782], [1911, 700], [3177, 640]],
};

/**
 * The radius of a line at a place.
 *
 * @param {string} id
 * @param {number} x
 * @returns {number}
 */
export const line = (id, x) => {
    const list = LINES[id];
    const i = list.findIndex(([at]) => at >= x);
    if (i < 1) {
        return list.at(i)[1];
    }
    const [[a, from], [b, to]] = [list[i - 1], list[i]];
    return from + (to - from) * (x - a) / (b - a);
};

/**
 * A line's points between two places, these too.
 *
 * @param {string} id
 * @param {number} from
 * @param {number} to
 * @param {number} [more] So much farther from the axis.
 * @returns {number[][]} [[along, radius], ...]
 */
export const stretch = (id, from, to, more = 0) => [from, ...LINES[id].map(([x]) => x).filter((x) => x > from && x < to), to]
    .map((x) => [x, line(id, x) + more]);

/**
 * The rows of blades of a part: in a compressor each moving row is followed by a fixed one, in a turbine it follows one.
 *
 * @param {string} id booster, compressor, highturbine or lowturbine
 * @returns {Object[]} [{moves: [from, to], fixed: [from, to], count}, ...]
 */
export const rows = (id) => {
    const [from, to] = AT[id];
    const pitch = (to - from) / BLADES[id].length;
    return BLADES[id].map((count, i) => {
        const [a, b] = [[0.04, 0.46], [0.54, 0.96]].map((part) => part.map((x) => from + (i + x) * pitch));
        return id.endsWith('turbine') ? {moves: b, fixed: a, count} : {moves: a, fixed: b, count};
    });
};
