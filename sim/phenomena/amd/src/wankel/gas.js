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
 * The grains that stand for the gas in the Wankel engine: where each is, and what it is.
 *
 * Each of the three chambers has the same grains, a third of the cycle apart. A grain follows from its chamber's angle alone: it
 * comes in
 * through a side wall, is carried round, burns, and leaves through the exhaust port.
 *
 * @module     vrroomsim_phenomena/wankel/gas
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BURNS, CYCLE, OPEN, SPARKS, burntAt} from 'vrroomsim_phenomena/wankel/model';
import {EXHAUST, HALF, HOLLOW, INTAKE, PLUGS, clear, covers, inside, outward, wall,
    within} from 'vrroomsim_phenomena/wankel/shape';

/** Grains in a chamber. */
export const COUNT = 90;

/** So many of them never leave: the smallest volume is not nothing, so some burnt gas stays behind. */
export const STAY = 7;

/** How far the exhaust duct goes from the wall, how deep it is, and how far outside a side wall a grain begins. */
export const DUCT = {far: 64, z: [-22, HALF], before: 24};

/** For how many degrees a grain comes from outside, finds its place, goes to the exhaust port, and goes out. */
const TAKES = {before: 10, settle: 22, leave: 24, out: 18};

/** For how many degrees a grain burns. */
const BURNING = 12;

/**
 * A number for a grain, always the same, without a pattern one could see.
 *
 * @param {number} i
 * @param {number} k Which of its numbers.
 * @returns {number} 0 to 1
 */
const strewn = (i, k) => {
    const x = Math.sin((i + 1) * 12.9898 + (k + 1) * 78.233) * 43758.5453;
    return x - Math.floor(x);
};
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
const smooth = (k) => k * k * (3 - 2 * k);

/** How far along a fired chamber the leading and the trailing plug stand. */
const LIT = PLUGS.map((t) => (t - 30) / 120);

/**
 * When the flame comes to a place, roughly, in degrees: from the leading plug, then from the trailing one. It runs faster in the
 * direction of turning; the rear end burns last, its corners last of all (as measured with ion gaps on the rotor).
 *
 * @param {number} along In the chamber, 0 (rear) to 1 (front).
 * @param {number} deep -HALF to HALF
 * @returns {number}
 */
const reached = (along, deep) => {
    const [lead, trail] = LIT;
    const corner = (deep / HALF) ** 2;
    return Math.min(-10 + (along > lead ? (along - lead) / 0.005 : (lead - along) / 0.0035),
        5 + (along > trail ? (along - trail) / 0.009 : (trail - along) / 0.0044))
        + corner * (68 * Math.max(0, 1 - along / 0.3) + 18 * Math.max(0, 1 - (1 - along) / 0.3));
};

/**
 * Where in its chamber a place is, as inside() counts.
 *
 * @param {number[]} place [x, y]
 * @param {number} shaft
 * @returns {number[]} [along, off]
 */
const placed = (place, shaft) => {
    const far = ([along, off]) => {
        const [x, y] = inside(0, along, off, shaft);
        return Math.hypot(x - place[0], y - place[1]);
    };
    const near = [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b]));
    return Array.from({length: 24}, (_, i) => 0.25 * 0.7 ** i).reduce((best, step) => near.map(([a, b]) => [best[0] + a * step,
        best[1] + b * step].map((x) => Math.max(0, Math.min(1, x)))).reduce((least, p) => (far(p) < far(least) ? p : least), best),
    [0.5, 0.5]);
};

/** Places in the two intake ports, a little inside their edges. */
const HOLES = Object.fromEntries(Object.entries(INTAKE).map(([id, outline]) => {
    const list = Array.from({length: 1600}, (_, i) => [strewn(i, 5) * 90 - 10, strewn(i, 6) * -65 - 30]);
    return [id, list.filter(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => covers(outline, x + a, y + b)))];
}));

/** Each grain's own story. */
export const STORIES = Array.from({length: COUNT}, (_, i) => {
    const wanted = 576 + 258 * strewn(i, 0);
    const which = i % 2 && wanted > OPEN.back[0] + 4 ? 'back' : 'front';
    const first = Math.floor(strewn(i, 1) * HOLES[which].length);
    const ordered = [...HOLES[which].slice(first), ...HOLES[which].slice(0, first)];
    // While the port has hardly opened, or nearly shut, there may be no room yet: then a little nearer to the middle.
    const [enters, door] = Array.from({length: 40}, (_, k) => wanted + k * Math.sign(700 - wanted)).map((x) => [x, ordered
        .find((p) => within(...p, x + 90, 1) === 0)]).find(([, one]) => one);
    // Many leave at once when the port opens, the others as the chamber shrinks.
    const u = strewn(i, 2);
    const leaves = Math.min(enters - 30, u < 0.4 ? 197 + 180 * u : 270 + (u - 0.4) * 515);
    const front = (leaves + 90) / 3;
    const gate = Math.max(EXHAUST[0], front) + (Math.min(EXHAUST[1], front + 120) - Math.max(EXHAUST[0], front)) * (0.2 + 0.6
        * strewn(i, 3));
    return {
        stays: i < STAY, enters, which, door, leaves, gate, at: [0.07 + 0.86 * strewn(i, 3), 0.16 + 0.68 * strewn(i, 4)],
        z: -32 + 64 * strewn(i, 5), from: door && placed(door, enters + 90),
    };
});

/** When each one is burnt: in the order in which the flame comes to them, and so many by each angle as was measured. */
STORIES.filter((story) => !story.stays).sort((a, b) => reached(a.at[0], a.z) - reached(b.at[0], b.z)).forEach((story, i, all) => {
    story.burnt = burntAt((i + 1) / all.length);
    // Nothing burns near the trailing plug before it has sparked.
    const [lead, trail] = LIT.map((x) => Math.abs(story.at[0] - x));
    story.lit = Math.max(trail < lead ? SPARKS[1] : BURNS[0], story.burnt - BURNING);
});

/**
 * One grain of a chamber.
 *
 * @param {Object} story
 * @param {number} k The chamber.
 * @param {number} psi The chamber's own angle.
 * @returns {number[]|null} [x, y, z]; null while it is not there
 */
const place = (story, k, psi) => {
    if (story.stays) {
        return [...clear(inside(0, ...story.at, psi + 90, false), psi + 90), story.z];
    }
    const {enters, which, door, leaves, gate, at, z, from} = story;
    // As if this chamber were the marked one: they all pass the same places.
    const shaft = psi + 90;
    const out = which === 'back' ? -1 : 1;
    if (psi < enters && psi >= enters - TAKES.before) {
        return [...door, out * (HALF + DUCT.before * (enters - psi) / TAKES.before)];
    }
    if (psi < enters && psi >= leaves) {
        const share = (psi - leaves) / TAKES.out;
        const [x, y] = wall(gate);
        const [a, b] = outward((EXHAUST[0] + EXHAUST[1]) / 2);
        return share < 1 ? [x + a * DUCT.far * share, y + b * DUCT.far * share, Math.max(DUCT.z[0] + 4, z)] : null;
    }
    let [here, deep] = [at, z];
    if (psi >= enters && psi < enters + TAKES.settle) {
        const share = smooth((psi - enters) / TAKES.settle);
        [here, deep] = [mix(from, at, share), out * HALF * (1 - share) + z * share];
    } else if (psi < leaves && psi > leaves - TAKES.leave) {
        const share = smooth(1 - (leaves - psi) / TAKES.leave);
        const end = [(gate - (leaves + 90) / 3) / 120, 1];
        [here, deep] = [mix(at, end, share), z + (Math.max(DUCT.z[0] + 4, z) - z) * share];
    }
    const hollow = deep > HOLLOW.z[0] + 3 && deep < HOLLOW.z[1] - 3;
    return [...clear(inside(0, ...here, shaft, hollow), shaft, hollow), deep];
};

/**
 * All grains.
 *
 * @param {Object} s What state() gives.
 * @returns {Array} [{id, chamber, kind (fresh, burning or burnt), at: [x, y, z], inner (whether it is in the chamber)}]
 */
export const grains = (s) => s.chambers.flatMap(({psi, burnt}, k) => STORIES.map((story, i) => {
    const at = place(story, k, psi);
    if (story.stays) {
        return {id: k * COUNT + i, chamber: k, at, inner: true, kind: 'burnt'};
    }
    // The burning begins just before the round is over.
    const since = psi > CYCLE + BURNS[0] - 1 ? psi - CYCLE : psi;
    const lit = since >= story.burnt ? 'burnt' : 'burning';
    const kind = since < story.enters - TAKES.before && since >= story.lit ? lit : 'fresh';
    return at && {
        id: k * COUNT + i, chamber: k, at, inner: psi >= story.enters || psi < story.leaves,
        kind: (burnt || psi >= story.leaves) && psi < story.enters - TAKES.before ? 'burnt' : kind,
    };
})).filter(Boolean);

/** From when on nothing burns any more, for whoever wants to know. */
export const DONE = BURNS[1];
