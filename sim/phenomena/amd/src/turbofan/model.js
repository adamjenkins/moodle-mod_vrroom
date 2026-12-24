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
 * The turbofan engine: two shafts at their speeds, how the air is shared, and one parcel of air on its way through
 * (dev-docs phenomena/facts/05-turbofan-engine.md). One turn is the time in which core air passes from the picture's left end to
 * its right.
 *
 * @module     vrroomsim_phenomena/turbofan/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {AT, BURNS, SIZE, WAY} from 'vrroomsim_phenomena/turbofan/shape';

export const PARAMS = [
    {id: 'path', min: 0, max: 1, step: 1, start: 0},
    {id: 'ratio', min: 1.1, max: 9.1, step: 1, start: 5.1},
];

/** Turns a minute of the two shafts at 100 %. */
export const SPEED = {fan: 5175, core: 14460};

/** This engine's bypass ratio (the model with the highest thrust). */
export const RATIO = 5.1;

/** How much slower than in truth it is shown; how often the fan turns while core air passes: a choice. */
const SLOW = 1400;
const TURNS = 1.5;

/** How fast air moves, against that before the fan, up to each place: choices, but the core jet is faster than the ring. */
const PACE = {
    core: [[AT.compressor[0], 1], [AT.compressor[1], 0.8], [AT.highturbine[0], 0.4], [AT.lowturbine[1], 1.2], [WAY[1], 1.8]],
    bypass: [[AT.ring, 1], [WAY[1], 1.3]],
};
export const PATHS = ['core', 'bypass'];

/** When air is at each of those places, from the picture's left end on; in turns. */
const TIMES = (() => {
    const all = Object.fromEntries(PATHS.map((id) => {
        let [x, t] = [WAY[0], 0];
        return [id, [[x, t], ...PACE[id].map(([to, pace]) => {
            t += (to - x) / pace;
            x = to;
            return [x, t];
        })]];
    }));
    const whole = all.core.at(-1)[1];
    return Object.fromEntries(PATHS.map((id) => [id, all[id].map(([x, t]) => [x, t / whole])]));
})();

const between = (list, from, to, value) => {
    const i = Math.max(1, list.findIndex((p) => p[from] >= value));
    const [a, b] = [list[i - 1], list[i]];
    return a[to] + (b[to] - a[to]) * (value - a[from]) / (b[from] - a[from]);
};

/**
 * How far air has come.
 *
 * @param {string} path core or bypass
 * @param {number} age Since it came in at the left end, in turns, 0 to 1.
 * @returns {number|null} Its place along the engine; null when it has left the picture
 */
export const place = (path, age) => (age > TIMES[path].at(-1)[1] ? null : between(TIMES[path], 1, 0, age));

/**
 * When air comes to a place.
 *
 * @param {string} path
 * @param {number} x
 * @returns {number} In turns.
 */
const when = (path, x) => between(TIMES[path], 0, 1, x);

/** Where the air can be, as the readout names it. */
export const WHERE = {
    before: 0, fan: 1, split: 2, booster: 3, between: 4, compressor: 5, chamber: 6, highturbine: 7, lowturbine: 8, nozzle: 9,
    behind: 10, duct: 11, vanes: 12,
};

/** From which place on it is where; a gap between two parts belongs to the one before it. */
const PLAN = {
    core: [['before', -Infinity], ['fan', AT.fan[0]], ['split', AT.fan[1]], ['booster', AT.split], ['between', AT.booster[1]],
        ['compressor', AT.compressor[0]], ['chamber', AT.compressor[1]], ['highturbine', AT.highturbine[0]],
        ['lowturbine', AT.lowturbine[0]], ['nozzle', AT.lowturbine[1]], ['behind', SIZE.whole]],
    bypass: [['before', -Infinity], ['fan', AT.fan[0]], ['split', AT.fan[1]], ['duct', AT.split], ['vanes', AT.vanes[0]],
        ['duct', AT.vanes[1]], ['behind', AT.ring]],
};

/** What happens to pressure (rises a little, rises, falls slightly, falls) and temperature (a little, rises, strongly, falls). */
const DOES = {
    pressure: {fan: 0, booster: 1, compressor: 1, chamber: 2, highturbine: 3, lowturbine: 3},
    temperature: {fan: 0, booster: 1, compressor: 1, chamber: 2, highturbine: 3, lowturbine: 3, unlit: 4},
};

export const rate = () => SPEED.fan / 60 / TURNS / SLOW;

export const real = () => 60 * TURNS / SPEED.fan;

export const moments = (v) => {
    const path = PATHS[v.path];
    const all = Object.assign({inlet: 150, fan: 405, split: 610}, v.path ? {vanes: 832, ring: 1860} : {
        booster: 791, compressed: 1640, hottest: 1925, highturbine: 2016, lowturbine: 2298, jet: 2880,
    });
    return Object.fromEntries(Object.entries(all).map(([id, x]) => [id, when(path, x)]));
};

/**
 * How long a moment's title is true once it runs on: until the marked air comes to the next part.
 *
 * @param {Object} v
 * @returns {Object} In turns.
 */
export const lasts = (v) => {
    const path = PATHS[v.path];
    const ends = [...PLAN[path].map(([, from]) => from), BURNS[0]].filter((x) => x > 0).map((x) => when(path, x));
    return Object.fromEntries(Object.entries(moments(v)).map(([id, at]) => [id,
        Math.min(1, ...ends.filter((end) => end > at).map((end) => (end - at) * 0.98))]));
};

export const state = (turn, v) => {
    const age = turn - Math.floor(turn);
    const x = place(PATHS[v.path], age);
    return {
        age, x, path: PATHS[v.path],
        where: x === null ? 'behind' : PLAN[PATHS[v.path]].filter(([, from]) => x >= from).at(-1)[0],
        // In degrees, clockwise seen from behind.
        fan: turn * TURNS * 360, core: turn * TURNS * 360 * SPEED.core / SPEED.fan,
        share: 1 / (v.ratio + 1),
    };
};

export const measure = (s, v) => ({
    where: WHERE[s.where],
    pressure: DOES.pressure[s.where] ?? null,
    // In the chamber it rises only from where the fuel burns.
    temperature: DOES.temperature[s.where === 'chamber' && s.x < BURNS[0] ? 'unlit' : s.where] ?? null,
    core: 100 * s.share,
    bypass: 100 * (1 - s.share),
    engine: Math.abs(v.ratio - RATIO) < 0.01 ? 0 : 1,
    // Another bypass ratio would be another engine, whose speeds nobody knows.
    fanspeed: Math.abs(v.ratio - RATIO) < 0.01 ? SPEED.fan : null,
    corespeed: Math.abs(v.ratio - RATIO) < 0.01 ? SPEED.core : null,
});
