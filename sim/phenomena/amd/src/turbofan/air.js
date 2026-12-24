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
 * The air in the turbofan engine: grains that go through the core and grains that go round it, as many of each as their shares.
 *
 * @module     vrroomsim_phenomena/turbofan/air
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {PATHS, place} from 'vrroomsim_phenomena/turbofan/model';
import {AT, BURNS, SIZE, line} from 'vrroomsim_phenomena/turbofan/shape';

/** All grains that come in during one turn. */
export const COUNT = 610;

/** The share of the core at the edge that divides the air, by the areas before it. */
const EDGE = (line('outer', AT.split) ** 2 - line('inner', AT.split) ** 2)
    / (line('duct', AT.split) ** 2 - line('inner', AT.split) ** 2);

const strewn = (i, k) => {
    const x = Math.sin((i + 1) * 12.9898 + (k + 1) * 78.233) * 43758.5453;
    return x - Math.floor(x);
};

/**
 * Between which radii the air of a path flows at a place. Before the edge the two are not divided yet; the areas are shared as
 * the air is.
 *
 * @param {string} path
 * @param {number} x
 * @param {number} share The core's.
 * @returns {number[]} [from, to]
 */
export const passage = (path, x, share) => {
    if (x < AT.split) {
        const [low, high] = [x < 0 ? 0 : line('inner', x), line('duct', x)];
        const near = Math.max(0, (x - AT.fan[1]) / (AT.split - AT.fan[1]));
        const parted = Math.sqrt(low ** 2 + (share + (EDGE - share) * near) * (high ** 2 - low ** 2));
        return path === 'core' ? [low, parted] : [parted, high];
    }
    return path === 'core' ? [x > SIZE.whole ? 0 : line('inner', x), line('outer', x)] : [line('cowl', x), line('duct', x)];
};

/**
 * How many grains of a turn go through the core.
 *
 * @param {number} share
 * @returns {number}
 */
export const inside = (share) => Math.round(COUNT * share);

/**
 * All grains.
 *
 * @param {Object} s What state() gives.
 * @returns {Object[]} [{id, path, kind (bypass, air, burning, gas or marked), at: [x, y, z]}, ...]
 */
export const grains = (s) => {
    const list = [];
    const core = inside(s.share);
    for (let i = 0; i < COUNT; i++) {
        const path = PATHS[i < core ? 0 : 1];
        const [n, all] = i < core ? [i, core] : [i - core, COUNT - core];
        // The first one of the chosen path is the marked one: it comes in as the turn begins.
        const marked = n === 0 && path === s.path;
        const since = s.age - n / all;
        const x = place(path, since - Math.floor(since));
        if (x === null) {
            continue;
        }
        const [from, to] = passage(path, x, s.share);
        // The deeper half of the engine is there; core air is drawn where the cut opens its passage, above and below.
        const a = marked ? 0.03 : (path === 'core' ? 0.03 + 0.2 * strewn(n, 1) : 0.03 + 0.47 * strewn(n, 1)) * Math.PI;
        const up = marked || strewn(n, 2) < 0.5 ? 1 : -1;
        const r = from + (to - from) * (marked ? 0.5 : 0.14 + 0.72 * strewn(n, 0));
        let kind = path === 'core' ? 'air' : 'bypass';
        if (path === 'core' && x >= BURNS[0]) {
            kind = x < BURNS[1] ? 'burning' : 'gas';
        }
        list.push({id: i, path, kind: marked ? 'marked' : kind, at: [x, up * r * Math.cos(a), -r * Math.sin(a)]});
    }
    return list;
};
