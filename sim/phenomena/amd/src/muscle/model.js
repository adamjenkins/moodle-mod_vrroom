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

/**
 * The pace, a drawing choice: seconds for one cycle of a head, and how far the filaments slide past each other in it (nm). A
 * head holds the thin filament for 0.4 of its cycle, so one stroke is 0.4 of that.
 */
const CYCLE = 4;
const SLIDE = 22;
export const STROKE = 8.8;

/**
 * Where in a head's cycle each stage ends: cocked and free; attached; power stroke, phosphate leaves; ADP leaves, still
 * attached; ATP binds, the head lets go; ATP is split, the head is cocked again.
 */
const STAGES = [0.3, 0.4, 0.55, 0.7, 0.8, 1];
const [HOLDS, PULLS, , LETSGO] = STAGES;

/** The run, in cycles of a head: calcium comes from, to; the first head begins; the least the heads work. */
const COMES = [1, 1.6];
const BEGIN = 1.7;
const LEAST = 2;

/** After the work, in cycles: calcium is pumped back until; all is at rest; the sarcomere is put back from, to; the end. */
const PUMPED = 0.8;
const REST = 1.3;
const BACK = [2, 4];
const END = 4.5;

/** The head of the close-up: its ring, on the right half; and which rings are seen there beside it, one head of each. */
export const FOLLOWED = 40;
const SEEN = [FOLLOWED - 3, FOLLOWED, FOLLOWED + 3];

/** Actin's beads along a strand, how many of them a tropomyosin covers, and how long a piece the close-up shows (nm). */
export const ACTIN = {bead: 5.5, covered: 7, window: 100};

/** Spreads the heads evenly over the cycle, neighbours far apart in it. */
const SPREAD = 0.7548776662;

const part = (x) => x - Math.floor(x);

const smooth = (x) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

const between = (at, [from, to]) => (at - from) / (to - from);

const mix = (a, b, k) => a + (b - a) * k;

/**
 * How a run goes with these settings, in cycles of a head.
 *
 * @param {Object} v The settings.
 * @returns {Object} {slides: whether the filaments do, from: when they begin to, ends: when the work does, all: how long a run is}
 */
const plan = (v) => {
    const slides = Boolean(v.calcium && v.atp);
    const from = BEGIN + PULLS;
    const ends = BEGIN + Math.max(PULLS + (v.length - SHORTEST) * 500 / SLIDE, LEAST);
    return {slides, from, ends, all: ends + END};
};

/**
 * How far each thin filament has slid towards the M-line.
 *
 * @param {number} time In cycles since the run began.
 * @param {Object} v The settings.
 * @returns {number} nm
 */
const slid = (time, v) => {
    const {slides, from, ends} = plan(v);
    return slides ? Math.min(Math.max(0, time - from) * SLIDE, (v.length - SHORTEST) * 500)
        * (1 - smooth(between(time - ends, BACK))) : 0;
};

/**
 * How much calcium there is.
 *
 * @param {number} time In cycles since the run began.
 * @param {Object} v The settings.
 * @returns {number} 0 to 1
 */
const signal = (time, v) => {
    const {slides, ends} = plan(v);
    return v.calcium ? smooth(between(time, COMES)) * (slides ? 1 - smooth(between(time - ends, [0, PUMPED])) : 1) : 0;
};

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
 * @param {number} time In cycles since the run began.
 * @param {number} waits How much later than the first it begins, 0 to 1 cycle: heads work out of step.
 * @param {Object} v The settings.
 * @returns {number} Whole cycles and a part
 */
export const progress = (time, waits, v) => {
    if (!v.calcium) {
        return 0;
    }
    if (!v.atp) {
        // Without ATP a head goes on to where it would need it, and stays attached.
        return Math.min(Math.max(0, time - BEGIN - waits), LETSGO - 1e-9);
    }
    const {ends} = plan(v);
    const p = Math.max(0, Math.min(time, ends) - BEGIN - waits);
    // Once calcium is pumped back the sites are covered: who is free stays free, who is attached goes on until ATP frees it.
    return time > ends ? Math.min(p + time - ends, part(p) < HOLDS ? p : Math.ceil(p)) : p;
};

/**
 * How a head stands and what it carries.
 *
 * @param {number} p From progress().
 * @param {Object} v The settings.
 * @param {number} [open] How far the binding sites are open, 0 to 1: a free head does not reach for covered ones.
 * @returns {Object} Each from 0 to 1: hold (at the actin), swing (the lever arm, 1 after the stroke), adp, pi, atp (1 bound, 0
 *     gone)
 */
export const pose = (p, v, open = 1) => {
    const a = part(p);
    const split = a >= STAGES[4];
    return {
        hold: a < HOLDS ? smooth(between(a, [HOLDS - 0.06, HOLDS])) * (v.calcium ? open : 0)
            : 1 - smooth(between(a, [LETSGO, LETSGO + 0.05])),
        swing: split ? 1 - smooth(between(a, [STAGES[4], STAGES[4] + 0.07])) : smooth(between(a, [PULLS, STAGES[2]])),
        // The phosphate leaves with the stroke, the ADP after it.
        pi: split ? 1 : 1 - smooth(between(a, [PULLS, PULLS + 0.12])),
        adp: split ? 1 : 1 - smooth(between(a, [STAGES[2], STAGES[2] + 0.1])),
        atp: split || !v.atp ? 0 : smooth(between(a, [LETSGO - 0.05, LETSGO])),
    };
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

/**
 * The thick filaments drawn, one with its six neighbours, and every thin one beside them.
 *
 * @returns {Object} {thick, thin: [[x, y], ...] in nm}
 */
export const bundle = () => {
    const {thick} = lattice(1);
    const near = LATTICE / Math.sqrt(3) + 0.1;
    return {thick, thin: lattice(3).thin.filter(([x, y]) => thick.some((one) => Math.hypot(one[0] - x, one[1] - y) < near))};
};

/**
 * Where the nearest of actin's beads is as a head takes hold: its end can only hold there.
 *
 * @param {number} x The head's ring, micrometres from the M-line.
 * @param {number} time When it takes hold.
 * @param {Object} v The settings.
 * @returns {number} nm outward of the ring's place
 */
const snap = (x, time, v) => {
    const from = (x - headAt(1, FOLLOWED)) * 1000;
    const bead = STROKE / 2 - slid(time, v) - from;
    return bead + Math.round((STROKE / 2 - bead) / ACTIN.bead) * ACTIN.bead;
};

/**
 * One head where it is at a time.
 *
 * @param {number} time In cycles since the run began.
 * @param {number} crown Its ring, from the middle outward.
 * @param {number} arm Which head of the ring.
 * @param {Object} v The settings.
 * @returns {Object} {x: its ring's distance from the M-line (micrometres), p, stage, along, attached, tip: how far outward of its
 *     ring's place its end is (nm)}
 */
const head = (time, crown, arm, v) => {
    const waits = part((crown - FOLLOWED) * CROWNS.heads * SPREAD + arm * SPREAD);
    const x = headAt(1, crown);
    let p = progress(time, waits, v);
    const a = part(p);
    // It takes part in a cycle only if a thin filament of its own half lay beside it when that cycle began.
    const began = time - a;
    if (x < zones(v.length - slid(began, v) / 500).tip) {
        p = 0;
    }
    const now = stage(p);
    // Held, its end goes with the thin filament; free, it swings with the lever.
    const {hold, swing} = pose(p, v, signal(time, v));
    const held = began + HOLDS;
    const site = snap(headAt(1, crown), held, v);
    const gone = p && a >= HOLDS ? slid(Math.min(time, began + LETSGO), v) - slid(held, v) : 0;
    return {x, p, stage: now, along: part(p), attached: holding(now), tip: mix(STROKE / 2 - STROKE * swing, site - gone, hold)};
};

export const rate = (v) => 1 / (CYCLE * plan(v).all);

export const moments = (v) => {
    const {slides, from, ends, all} = plan(v);
    const cycle = (x) => (BEGIN + x) / all;
    const found = {rest: 0.05 / all};
    if (v.calcium) {
        Object.assign(found, {calcium: (COMES[1] + 0.01) / all, attach: cycle(0.32), stroke: cycle(0.5)});
    }
    if (slides) {
        Object.assign(found, {release: cycle(0.76), recocked: cycle(0.88), relaxed: (ends + REST) / all});
        [['long', 3], ['best', 2.64], ['closed', SHORTEST]].forEach(([id, length]) => {
            if (v.length > length + 1e-6) {
                found[id] = (from + (v.length - length) * 500 / SLIDE) / all;
            }
        });
    } else if (v.calcium) {
        found.rigor = cycle(LEAST);
    }
    return found;
};

/**
 * How long each moment's title is true, in turns.
 *
 * @param {Object} v The settings.
 * @returns {Object}
 */
export const lasts = (v) => {
    const {all} = plan(v);
    return {attach: 0.07 / all, stroke: 0.045 / all, release: 0.035 / all, recocked: 0.11 / all,
        'long': 0.05 / all, best: 0.05 / all, closed: 0.05 / all, calcium: 0.08 / all};
};

/**
 * The settings that count: ATP does nothing while calcium is low.
 *
 * @param {Object} v The settings.
 * @returns {string[]}
 */
export const offers = (v) => (v.calcium ? ['length', 'calcium', 'atp'] : ['length', 'calcium']);

/**
 * The readouts that count: nothing slides, and ATP isn't asked for, while calcium stays low; what the heads have done isn't
 * counted back while the sarcomere is pulled long again.
 *
 * @param {Object} v The settings.
 * @param {number} turn
 * @returns {string[]}
 */
export const shows = (v, turn) => ['sarcomere', 'aband', 'iband', 'hzone', 'overlap', 'withheads', 'calcium', 'head', 'attached',
    'sliding', ...(v.calcium ? ['atp'] : []),
    ...(plan(v).slides && part(turn) * plan(v).all < plan(v).ends + REST ? ['slid', 'strokes'] : [])];

export const state = (turn, v) => {
    const {slides, ends, all} = plan(v);
    const at = part(turn);
    const time = at * all;
    const gone = slid(time, v);
    const length = v.length - gone / 500;
    const calcium = signal(time, v);
    const z = zones(length);
    const right = [];
    for (let crown = 0; crown < CROWNS.count; crown++) {
        for (let arm = 0; arm < CROWNS.heads; arm++) {
            right.push(Object.assign(head(time, crown, arm, v), {crown, arm}));
        }
    }
    const heads = [-1, 1].flatMap((side) => right.map((one) => Object.assign({}, one, {side, x: side * one.x})));
    const near = SEEN.map((crown) => {
        const one = right[crown * CROWNS.heads];
        return Object.assign({}, one, pose(one.p, v, calcium), {base: (crown - FOLLOWED) * CROWNS.apart * 1000});
    });
    const followed = near[1];
    const reach = right.filter((one) => one.x >= z.tip);
    const attached = right.filter((one) => one.attached).length;
    return {
        at, length, zones: z, calcium, open: calcium, heads, near, slid: gone,
        // Actin's beads in the close-up: one of them is this far outward of the followed ring's place.
        bead: STROKE / 2 - gone,
        // Set to none, the last of it is used up before the heads begin: 0 none, 1 there, 2 running out.
        atp: v.calcium && !v.atp ? Number(time < BEGIN) * 2 : 1,
        attached: attached ? 1 + Number(reach.every((one) => one.attached)) : 0,
        sliding: slides && gone > 0 && time < ends && length > SHORTEST + 1e-9,
        back: slides && gone > 0 && time > ends + BACK[0],
        // The head of the close-up: where it is in its cycle.
        head: {stage: followed.stage, along: followed.along, attached: followed.attached},
    };
};

export const measure = (s) => ({
    sarcomere: s.length,
    aband: s.zones.a,
    iband: s.zones.i,
    hzone: s.zones.h,
    overlap: s.zones.overlap,
    withheads: s.zones.heads,
    slid: s.slid,
    strokes: s.slid / STROKE,
    calcium: s.calcium > 0.5 ? 1 : 0,
    atp: s.atp,
    sliding: s.sliding ? 1 : 2 * Number(s.back),
    head: s.head.stage,
    attached: s.attached,
});
