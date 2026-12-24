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
 * Salt dissolving in water: the numbers (dev-docs phenomena/facts/27-salt-dissolving.md).
 *
 * A crystal of 64 ions in 1000 water molecules: a film, calculated once with published models of water and of the ions
 * (film-lazy.js). Which ion leaves when is staged there; what the water does is not. The film stops several times: there one sees
 * how the molecules move, always slowed down equally. Beside it a glass with 200 g of water: how much salt it can take.
 * Inside angstroms and picoseconds; the readouts in picometres.
 *
 * @module     vrroomsim_phenomena/salt/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {reader, readTurn} from 'vrroomsim_phenomena/film';
import {CUTS, DATA, EDGE, GAPS, RANGE} from 'vrroomsim_phenomena/salt/film-lazy';

export {EDGE};

/** @var {number} How many water molecules and how many ions there are, and ions along an edge of the crystal. */
export const WATERS = 1000;
export const IONS = 64;
const ALONG = 4;

export const PARAMS = [
    {id: 'size', min: 0, max: 1, step: 1, start: 0},
    {id: 'grams', min: 10, max: 120, step: 10, start: 80},
    {id: 'warmth', min: 0, max: 100, step: 5, start: 25},
];

/** @var {Object} The free molecule (A, degrees). */
export const MOLECULE = {'long': 0.958, angle: 104.48};

/** @var {number} The edge of the crystal's cell, and from an ion to the next one (A). */
export const CELL = 5.6404;
export const STEP = CELL / 2;

/**
 * @var {Object} Radii (A): the ions'; of water, half the way from one molecule to the next in the liquid. The hydrogen's is a
 * choice of ours.
 */
export const RADIUS = {sodium: 1.02, chloride: 1.81, oxygen: 1.4, hydrogen: 0.6};

/** @var {number[]} How large the atoms are drawn, of that: small, to see between them; and as they are. */
export const DRAWN = [0.4, 1];

/**
 * @var {Object} How near a water molecule counts as being at an ion (A): its oxygen at a sodium ion, a hydrogen at a chloride ion.
 * There the film's molecules are rarest between the first ones and the next.
 */
export const NEAR = {sodium: 3.2, chloride: 3};

/** @var {number} Over this much more (A) it changes from a thin molecule to a full one. */
const FADE = 0.5;

/** @var {number} So near is an ion's next one in the crystal, at most (A). */
export const TOUCH = 3.4;

/** @var {number} How large it is drawn: m for an angstrom, 250 million times, as the exhibit of ice and water. */
export const SCALE = 0.025;

/** @var {Object[]} The ions: charge (1 sodium, -1 chloride), and their places in the crystal (A). */
export const CHARGES = [];
export const SITES = [];
for (let n = 0; n < IONS; n++) {
    const at = [Math.floor(n / ALONG / ALONG), Math.floor(n / ALONG) % ALONG, n % ALONG];
    CHARGES.push((at[0] + at[1] + at[2]) % 2 ? -1 : 1);
    SITES.push(at.map((k) => (k - (ALONG - 1) / 2) * STEP + EDGE / 2));
}

const share = (x) => Math.min(1, Math.max(0, x));
const RAD = Math.PI / 180;

// ---- The film: all its pictures one after the other.

const film = (() => {
    const take = reader(DATA);
    const total = GAPS.length;
    const place = new Float32Array(total * WATERS * 3);
    const turned = new Float32Array(total * WATERS * 4);
    const ions = new Float32Array(total * IONS * 3);
    const spot = () => RANGE.low + take(11) / 2047 * RANGE.wide;
    for (let k = 0; k < total; k++) {
        for (let i = 0; i < WATERS; i++) {
            const at = k * WATERS + i;
            place.set([spot(), spot(), spot()], at * 3);
            turned.set(readTurn(take, 7), at * 4);
        }
        for (let n = 0; n < IONS; n++) {
            ions.set([spot(), spot(), spot()], (k * IONS + n) * 3);
        }
    }
    // When each picture is (ps), and where each stretch begins.
    let clock = 0;
    const when = GAPS.map((gap) => {
        clock += gap;
        return clock;
    });
    const begin = {};
    let first = 0;
    CUTS.forEach(({id, pictures}) => {
        begin[id] = [first, first + pictures - 1];
        first += pictures;
    });
    return {place, turned, ions, when, begin, total};
})();

/** @var {number} ps in a second while it stops, and in between. */
export const SLOW = 0.5;
const QUICK = 8;

/** The four things to see when all has dissolved, one after the other: so many pictures each. */
const LAST = film.begin.dissolved;
const PART = (LAST[1] - LAST[0]) / 4;

/**
 * The round, piece by piece: at (s), secs, pictures from and to; stops: one looks at the molecules there.
 */
export const TIMELINE = (() => {
    const list = [];
    let [at, before] = [0, 0];
    const add = (from, to, stops) => {
        const pace = stops ? SLOW : QUICK;
        const secs = (film.when[to] - film.when[from]) / pace;
        list.push({at, secs, pictures: [from, to], stops: stops || null, fast: !stops});
        [at, before] = [at + secs, to];
    };
    ['crystal', 'first', 'half', 'few'].forEach((id) => {
        const [from, to] = film.begin[id];
        if (from > before) {
            add(before, from);
        }
        add(from, to, id);
    });
    add(before, LAST[0]);
    ['spread', 'sodium', 'chloride', 'glass'].forEach((id, k) =>
        add(LAST[0] + Math.round(PART * k), LAST[0] + Math.round(PART * (k + 1)), id));
    return list;
})();

/** @var {number} How long a round is (s). */
export const CYCLE = TIMELINE.reduce((sum, piece) => sum + piece.secs, 0);

/** @var {Object[]} Where it stops. */
export const STOPS = TIMELINE.filter((piece) => piece.stops);

export const rate = () => 1 / CYCLE;

export const moments = () => Object.fromEntries(STOPS.map((piece) => [piece.stops, piece.at / CYCLE]));

/**
 * A title goes when the time runs fast again, or the next thing is looked at.
 *
 * @returns {Object} {moment: turns}
 */
export const lasts = () => Object.fromEntries(STOPS.map((piece) => [piece.stops, (piece.secs - 0.01) / CYCLE]));

const far = (list, a, b) => Math.hypot(list[a] - b[0], list[a + 1] - b[1], list[a + 2] - b[2]);

/** @var {number[]} In which picture each ion is out: from there on farther from its place than half the way to the next ion. */
export const OUT = SITES.map((site, n) => {
    let k = 0;
    while (k < film.total && far(film.ions, (k * IONS + n) * 3, site) <= STEP / 2) {
        k++;
    }
    return k;
});

/** @var {number[]} The ions as they leave. */
export const ORDER = OUT.map((_, n) => n).sort((a, b) => OUT[a] - OUT[b] || a - b);

// The film's picture at a time (with its part to the next), never one of another stretch.
const pictureAt = (time, piece) => {
    const [from, to] = piece.pictures;
    const clock = film.when[from] + share((time - piece.at) / piece.secs) * (film.when[to] - film.when[from]);
    let k = from;
    while (k < to - 1 && film.when[k + 1] <= clock) {
        k++;
    }
    return {k, clock, u: share((clock - film.when[k]) / (film.when[k + 1] - film.when[k]))};
};

/**
 * A smooth way from a picture to the next: how much of each of four pictures is in it.
 *
 * @param {Object} now From pictureAt()
 * @param {number[]} ends The first and the last picture of the stretch.
 * @returns {Array} [[picture, share], ...]
 */
const mixed = (now, [from, to]) => {
    const {k, u} = now;
    const {when} = film;
    const long = when[k + 1] - when[k];
    const [a, d] = [Math.max(from, k - 1), Math.min(to, k + 2)];
    // How it goes at both ends: from the picture before to the one after.
    const [p, q] = [long / (when[k + 1] - when[a]), long / (when[d] - when[k])];
    const [start, end] = [u * (1 - u) * (1 - u), u * u * (u - 1)];
    const there = u * u * (3 - 2 * u);
    return [[a, -start * p], [k, 1 - there - end * q], [k + 1, there + start * p], [d, end * q]];
};

const blend = (list, four, i, axis, count) => four.reduce((sum, [k, part]) => sum + list[(k * count + i) * 3 + axis] * part, 0);

const [WIDE, HIGH] = [Math.sin, Math.cos].map((f) => MOLECULE.long * f(MOLECULE.angle / 2 * RAD));

/**
 * Where a water molecule's two hydrogens are.
 *
 * @param {Object} s A state.
 * @param {number} i
 * @returns {number[][]} A
 */
export const hydrogens = (s, i) => {
    const {place, turned} = s;
    const [x, y, z, w] = turned.subarray(i * 4, i * 4 + 4);
    return [WIDE, -WIDE].map((a) => [
        place[i * 3] + (1 - 2 * (y * y + z * z)) * a + 2 * (x * y - w * z) * HIGH,
        place[i * 3 + 1] + 2 * (x * y + w * z) * a + (1 - 2 * (x * x + z * z)) * HIGH,
        place[i * 3 + 2] + 2 * (x * z - w * y) * a + 2 * (y * z + w * x) * HIGH,
    ]);
};

/**
 * The water molecules at an ion, and how near they are.
 *
 * @param {Object} s {place, turned, ions}
 * @param {number} n The ion.
 * @returns {Object[]} {i, oxygen (A), hydrogen (the nearer one's, A), other (A), h (where the nearer one is), full (0 to 1:
 *     how much it belongs to it)}
 */
export const watersAt = (s, n) => {
    const at = s.ions.subarray(n * 3, n * 3 + 3);
    const reach = (CHARGES[n] > 0 ? NEAR.sodium : NEAR.chloride + MOLECULE.long) + FADE;
    const found = [];
    for (let i = 0; i < WATERS; i++) {
        const [x, y, z] = [s.place[i * 3] - at[0], s.place[i * 3 + 1] - at[1], s.place[i * 3 + 2] - at[2]];
        if (x * x + y * y + z * z < reach * reach) {
            const oxygen = Math.sqrt(x * x + y * y + z * z);
            const both = hydrogens(s, i).map((h) => ({h, reach: far(h, 0, at)})).sort((a, b) => a.reach - b.reach);
            const over = CHARGES[n] > 0 ? oxygen - NEAR.sodium : both[0].reach - NEAR.chloride;
            if (over < FADE) {
                found.push({i, oxygen, hydrogen: both[0].reach, other: both[1].reach, h: both[0].h, full: share(1 - over / FADE)});
            }
        }
    }
    return found;
};

// Those that count: inside the border, not only near it.
export const counted = (list) => list.filter((one) => one.full >= 1);

/**
 * The ions beside an ion.
 *
 * @param {Object} s {ions}
 * @param {number} n
 * @returns {Object[]} {n, reach (A), full (0 to 1)}
 */
export const ionsAt = (s, n) => {
    const at = s.ions.subarray(n * 3, n * 3 + 3);
    return CHARGES.map((_, m) => ({n: m, reach: far(s.ions, m * 3, at)}))
        .filter((one) => one.n !== n && one.reach < TOUCH + FADE)
        .map((one) => Object.assign(one, {full: share(1 - (one.reach - TOUCH) / FADE)}));
};

const pictureState = (k) => ({place: film.place.subarray(k * WATERS * 3, (k + 1) * WATERS * 3),
    turned: film.turned.subarray(k * WATERS * 4, (k + 1) * WATERS * 4),
    ions: film.ions.subarray(k * IONS * 3, (k + 1) * IONS * 3)});

/**
 * The two ions one looks at closely: a sodium and a chloride ion that stand by themselves, with a usual number of waters, all the
 * time after all has dissolved; of those the first to have left.
 *
 * @param {number} charge
 * @returns {number} Which one
 */
const watched = (charge) => {
    const looks = Array.from({length: LAST[1] - LAST[0] + 1}, (_, k) => pictureState(LAST[0] + k));
    const wanted = charge > 0 ? [5, 6] : [5, 7];
    const score = (n) => looks.reduce((sum, s) => {
        const count = counted(watersAt(s, n)).length;
        const alone = ionsAt(s, n).length === 0;
        return sum + (alone ? 0 : 3) + Math.max(0, wanted[0] - count, count - wanted[1]);
    }, 0);
    return ORDER.filter((n) => CHARGES[n] === charge).map((n) => ({n, bad: score(n)}))
        .reduce((best, one) => (one.bad < best.bad ? one : best)).n;
};
export const SODIUM = watched(1);
export const CHLORIDE = watched(-1);

// ---- The glass.

/** @var {number} Water in the glass (g). */
export const GLASS = 200;

/** @var {number[][]} How much salt 100 g of water can take: [degrees, g]. Straight lines in between. */
export const SOLUBLE = [[0, 35.65], [20, 35.89], [25, 35.96], [40, 36.37], [60, 37.04], [80, 37.93], [100, 38.99]];

export const soluble = (degrees) => {
    const k = Math.max(1, SOLUBLE.findIndex(([t]) => t >= degrees));
    const [[a, low], [b, high]] = [SOLUBLE[k - 1], SOLUBLE[k]];
    return low + (high - low) * (degrees - a) / (b - a);
};

/** @var {number} The crystal's density (g/cm3), and the heat that dissolving takes up (kJ for a mole). */
export const DENSITY = 4 * 58.443 / (6.02214076e23 * CELL ** 3 * 1e-24);
export const HEAT = 3.9;

/** @var {Object} The glass inside (cm). */
export const TUMBLER = {wide: 3.4, high: 8.5};

/** @var {number} Loose salt, grains with gaps between them (g/cm3), and how steeply a heap of grains lies (degrees). */
export const LOOSE = 1.2;
export const SLOPE = 28;

/**
 * The heap of salt that stays solid: a cone, once it reaches the glass all round one on a layer.
 *
 * @param {number} grams
 * @returns {Object} {wide: the cone's radius, high: its height, layer: how thick it lies below the cone} (cm)
 */
export const heap = (grams) => {
    const steep = Math.tan(SLOPE * RAD);
    const much = grams / LOOSE;
    const wide = Math.min(TUMBLER.wide, Math.cbrt(3 * much / Math.PI / steep));
    const high = wide * steep;
    return {wide, high, layer: Math.max(0, much / (Math.PI * wide * wide || 1) - high / 3)};
};

const pieceAt = (time) => TIMELINE.reduce((found, one) => (time >= one.at - 2e-4 ? one : found), TIMELINE[0]);

/**
 * The readouts that count now: those of an ion looked at closely, and of the glass, only while one looks at it.
 *
 * @param {Object} v
 * @param {number} [turn]
 * @returns {string[]} Their ids
 */
export const shows = (v, turn = 0) => ({
    sodium: ['stage', 'pace', 'sodiumwaters', 'sodiumfar'],
    chloride: ['stage', 'pace', 'chloridewaters', 'chloridefar', 'chlorideoxygen'],
    glass: ['most', 'dissolved', 'solid', 'full'],
}[pieceAt(turn % 1 * CYCLE).stops] || ['stage', 'pace', 'sodiumin', 'chloridein', 'sodiumout', 'chlorideout']);

export const state = (turn, v) => {
    const time = turn % 1 * CYCLE;
    const piece = pieceAt(time);
    const now = pictureAt(time, piece);
    // While it stops, pictures of the stop only: outside they follow at other intervals, and more happens from one to the next.
    const four = mixed(now, piece.pictures);
    const place = Float32Array.from({length: WATERS * 3}, (_, j) => blend(film.place, four, Math.floor(j / 3), j % 3, WATERS));
    const ions = Float32Array.from({length: IONS * 3}, (_, j) => blend(film.ions, four, Math.floor(j / 3), j % 3, IONS));
    const turned = new Float32Array(WATERS * 4);
    for (let i = 0; i < WATERS; i++) {
        const [q, r] = [now.k, now.k + 1].map((k) => film.turned.subarray((k * WATERS + i) * 4, (k * WATERS + i) * 4 + 4));
        const same = q[0] * r[0] + q[1] * r[1] + q[2] * r[2] + q[3] * r[3] < 0 ? -1 : 1;
        const mix = [0, 1, 2, 3].map((n) => q[n] * (1 - now.u) + r[n] * same * now.u);
        const size = Math.hypot(...mix);
        turned.set(mix.map((x) => x / size), i * 4);
    }
    const s = {time, piece, stops: piece.stops, fast: piece.fast, place, turned, ions, out: OUT.map((k) => now.k >= k)};
    // How much each molecule belongs to some ion: that is how full it is drawn.
    s.full = new Float32Array(WATERS);
    s.at = CHARGES.map((_, n) => watersAt(s, n));
    s.at.flat().forEach(({i, full}) => {
        s.full[i] = Math.max(s.full[i], full);
    });
    const most = soluble(v.warmth) * GLASS / 100;
    return Object.assign(s, {most, dissolved: Math.min(v.grams, most), solid: Math.max(0, v.grams - most)});
};

const mean = (list, what) => (list.length ? list.reduce((sum, one) => sum + one[what], 0) / list.length * 100 : null);

export const measure = (s) => {
    const left = (charge) => s.out.filter((out, n) => !out && CHARGES[n] === charge).length;
    const [atSodium, atChloride] = [SODIUM, CHLORIDE].map((n) => counted(s.at[n]));
    const [na, cl] = [left(1), left(-1)];
    return {
        // The crystal, partly dissolved, all dissolved.
        stage: [na + cl < IONS, na + cl === 0].filter(Boolean).length,
        sodiumin: na, chloridein: cl, sodiumout: IONS / 2 - na, chlorideout: IONS / 2 - cl,
        sodiumwaters: atSodium.length, sodiumfar: mean(atSodium, 'oxygen'),
        chloridewaters: atChloride.length, chloridefar: mean(atChloride, 'hydrogen'), chlorideoxygen: mean(atChloride, 'oxygen'),
        pace: s.fast ? 1 : 0,
        most: s.most, dissolved: s.dissolved, solid: s.solid, full: s.solid > 0 ? 1 : 0,
    };
};
