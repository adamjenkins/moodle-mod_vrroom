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
 * The numbers of a sarcomere: filaments that slide past each other, and the cycle of the myosin heads.
 *
 * Lengths in micrometres, along the filaments from the M-line: below 0 to the left (dev-docs phenomena/facts/22-muscle.md).
 *
 * @module     vrroomsim_phenomena/muscle/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'length', min: 2.54, max: 3.2, step: 0.01, start: 3.2},
    {id: 'calcium', min: 0, max: 1, step: 1, start: 1},
    {id: 'atp', min: 0, max: 1, step: 1, start: 1},
];

/** The filaments never change their length: thick, thin (each, from its Z-disc), and the thick one's middle without heads. */
const THICK = 1.6;
const THIN = 1.27;
const BARE = 0.2;

/** The shortest there is: here the thin filaments of both halves meet. */
const SHORTEST = 2 * THIN;

/** Rings of heads on each half of a thick filament, how far apart they are, and heads in each. */
export const CROWNS = {count: 49, apart: 0.0143, heads: 6};

/** Between thick filaments, in nm. */
const LATTICE = 45;

/** Seconds of one run, and turns of a head's cycle in it if it went on all the time. The pace is a drawing choice. */
const RUN = 48;
const CYCLES = 12;

/**
 * Where in a head's cycle each stage ends: cocked and free; attached; power stroke, phosphate leaves; ADP leaves, still
 * attached; ATP binds, the head lets go; ATP is split, the head is cocked again.
 */
const STAGES = [0.3, 0.4, 0.55, 0.7, 0.8, 1];

/** The run: calcium comes, heads begin, sliding, no ATP, ATP again, calcium is pumped back, all at rest again, put back. */
const COMES = [0.08, 0.13];
const BEGIN = 0.14;
const SLIDES = [0.185, 0.74];
const NOATP = 0.78;
const ATPBACK = 0.88;
const PUMPED = [0.9, 0.94];
const REST = 0.984;

const GOLDEN = 0.6180339887;

const part = (x) => x - Math.floor(x);

const smooth = (x) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

const between = (at, [from, to]) => (at - from) / (to - from);

/**
 * The zones of a sarcomere.
 *
 * @param {number} length From Z-disc to Z-disc.
 * @returns {Object} {a, i (both halves together), h, overlap (each side), heads (the part of it with heads), thick, thin, tip
 * (how far
 *     from the M-line the thin filaments end)}
 */
export const zones = (length) => {
    const h = Math.max(0, length - 2 * THIN);
    const overlap = (THICK - h) / 2;
    return {a: THICK, i: length - THICK, h, overlap, heads: h >= BARE ? overlap : overlap - (BARE - h) / 2,
        thick: THICK, thin: THIN, tip: length / 2 - THIN};
};

/**
 * Where a ring of heads is.
 *
 * @param {number} side -1 or 1.
 * @param {number} crown From the middle outward.
 * @returns {number}
 */
export const headAt = (side, crown) => side * (BARE / 2 + crown * CROWNS.apart);

/**
 * How far a head has come in its cycle since the calcium came.
 *
 * @param {number} at The moment of the run, 0 to 1.
 * @param {number} waits How much later than the first it begins, 0 to 1 cycle: heads work out of step.
 * @param {Object} v The settings.
 * @returns {number} Whole cycles and a part
 */
export const progress = (at, waits, v) => {
    if (!v.calcium) {
        return 0;
    }
    const bound = STAGES[3];
    const gone = v.atp ? NOATP : BEGIN;
    let p = Math.max(0, CYCLES * (Math.min(at, gone) - BEGIN) - waits);
    if (at > gone) {
        // Without ATP a head goes on to where it would need it, and stays attached.
        const holds = Math.floor(p) + bound + (part(p) >= bound ? 1 : 0);
        const later = v.atp ? 0 : waits;
        const until = v.atp ? Math.min(at, ATPBACK) : at;
        p = Math.min(p + Math.max(0, CYCLES * (until - gone) - later), holds - 1e-9);
    }
    if (v.atp && at > ATPBACK) {
        p += CYCLES * (Math.min(at, PUMPED[0]) - ATPBACK);
    }
    if (v.atp && at > PUMPED[0]) {
        // The sites are covered again: who is free stays free, who is attached goes on until ATP frees it.
        const ends = part(p) < STAGES[0] ? p : Math.ceil(p);
        p = Math.min(p + CYCLES * (at - PUMPED[0]), ends);
    }
    return p;
};

/**
 * Which stage of its cycle a head is in.
 *
 * @param {number} p From progress().
 * @returns {number} 0 to 5
 */
export const stage = (p) => STAGES.findIndex((end) => part(p) < end);

/**
 * Whether a head in this stage holds the thin filament.
 *
 * @param {number} n From stage().
 * @returns {boolean}
 */
const holding = (n) => n >= 1 && n <= 3;

/**
 * The filaments cut across, seen along them.
 *
 * @param {number} rings Thick ones round the middle one.
 * @returns {Object} {thick, thin: [[x, y], ...] in nm}
 */
export const lattice = (rings) => {
    const spot = (a, b) => [LATTICE * (a + b / 2), LATTICE * b * Math.sqrt(3) / 2];
    const thick = [];
    const thin = [];
    for (let a = -rings; a <= rings; a++) {
        for (let b = -rings; b <= rings; b++) {
            if (Math.abs(a + b) <= rings) {
                thick.push(spot(a, b));
            }
            // The middles of the two triangles that begin here.
            [[1 / 3, 1 / 3], [2 / 3, 2 / 3]].forEach(([x, y]) => {
                if (Math.abs(a + b + x + y) <= rings && Math.abs(a + x) <= rings && Math.abs(b + y) <= rings) {
                    thin.push(spot(a + x, b + y));
                }
            });
        }
    }
    return {thick, thin};
};

export const rate = () => 1 / RUN;

export const moments = (v) => {
    const cycle = (x) => BEGIN + x / CYCLES;
    // When the sliding comes to a length; where it began shorter, when the sliding begins.
    const at = (length) => SLIDES[0] + (SLIDES[1] - SLIDES[0])
        * (v.length > SHORTEST ? Math.max(0, (v.length - length) / (v.length - SHORTEST)) : 0);
    return {rest: 0.02, calcium: COMES[1], attach: cycle(0.35), stroke: cycle(0.475), release: cycle(0.75), recocked: cycle(0.95),
        'long': at(3), best: at(2.64), closed: SLIDES[1], rigor: 0.87, relaxed: REST};
};

export const state = (turn, v) => {
    const at = part(turn);
    const works = v.calcium && v.atp;
    const slid = Math.min(1, Math.max(0, between(at, SLIDES)));
    const back = Math.max(0, between(at, [REST, 1]));
    const length = v.length - (works ? (v.length - SHORTEST) * slid * (1 - smooth(back)) : 0);
    // Pumping calcium back costs ATP too.
    const calcium = v.calcium ? smooth(between(at, COMES)) * (v.atp ? 1 - smooth(between(at, PUMPED)) : 1) : 0;
    const z = zones(length);
    const heads = [];
    [-1, 1].forEach((side) => {
        for (let crown = 0; crown < CROWNS.count; crown++) {
            for (let arm = 0; arm < CROWNS.heads; arm++) {
                const n = crown * CROWNS.heads + arm;
                const p = progress(at, n ? part(n * GOLDEN) : 0, v);
                const x = headAt(side, crown);
                // Only where a thin filament of its own half lies beside it.
                const beside = Math.abs(x) >= z.tip;
                const now = beside ? stage(p) : 0;
                heads.push({side, crown, arm, x, stage: now, along: beside ? part(p) : 0, attached: holding(now)});
            }
        }
    });
    const followed = progress(at, 0, v);
    return {
        at, length, zones: z, calcium, open: calcium, heads,
        atp: v.atp && !(v.calcium && at > NOATP && at < ATPBACK) ? 1 : 0,
        attached: heads.filter((one) => one.attached).length / heads.length,
        // The head of the close-up: where it is in its cycle.
        head: {stage: stage(followed), along: part(followed), attached: holding(stage(followed))},
    };
};

export const measure = (s) => ({
    sarcomere: s.length,
    aband: s.zones.a,
    iband: s.zones.i,
    hzone: s.zones.h,
    overlap: s.zones.overlap,
    withheads: s.zones.heads,
    calcium: s.calcium > 0.5 ? 1 : 0,
    atp: s.atp,
    head: s.head.stage,
    attached: s.attached * 100,
});
