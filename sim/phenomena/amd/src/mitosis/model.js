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
 * The numbers of a mitosis: a human cell from the end of G2 to two cells, and where each of its chromosomes is.
 *
 * Micrometres and minutes; x along the spindle, from the left pole to the right one, y up, z to the viewer; time from when the
 * nuclear envelope breaks down (dev-docs phenomena/facts/23-mitosis.md). What the sheet has no number for is a drawing choice,
 * and said to be one here.
 *
 * @module     vrroomsim_phenomena/mitosis/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export const PARAMS = [
    {id: 'all', min: 0, max: 1, step: 1, start: 1},
    {id: 'follow', min: 0, max: 1, step: 1, start: 0},
];

/**
 * When things happen (min). Measured: down, anaphase (F15), long (the spindle has its length, F16), apart (F10), furrow (F12), late
 * (F23). The others are drawing choices between them, in the sheet's order.
 */
export const TIMES = {
    begin: -10, prophase: -8, down: 0, gone: 1, attach: 1.5, 'long': 6.5, facing: 7, plate: 10,
    anaphase: 20, apart: 20 + 40 / 60,
    furrow: 21.5, late: 20 + 200 / 60, nuclei: 24, closed: 28, loose: 34, twocells: 42, end: 46,
};
const LONG = TIMES.end - TIMES.begin;

/** So many times faster than in reality it is shown. */
export const FASTER = 40;

/** Pole to pole in metaphase and in late anaphase, and in prophase, when the centrosomes lie on the nucleus (the last: drawn). */
export const POLES = {before: 11.2, metaphase: 14, late: 21};

/** A chromatid's width in metaphase, the whole chromosome's, and how far apart its two kinetochores are. */
export const WIDE = {chromatid: 0.68, both: 1.23, kinetochores: 1.1};

/** Chromosome 1 in early prometaphase and in metaphase. */
export const FIRST = {early: 13.4, metaphase: 7.3};

/** How far apart joined kinetochores are while the chromosome is a thin thread (µm, drawn). */
const CLOSE = 0.3;

/** How far apart the two sets are, s after anaphase began: [s, µm]. The first is the distance of the joined kinetochores. */
const SETS = [[0, WIDE.kinetochores], [50, 3.4], [200, 11.1]];

/** Drawn, without a source: the round cell's radius, the nucleus, the two new nuclei and where they are, the bridge at the end. */
export const CELL = {round: 10.5, late: 14, 'long': 15.5, bridge: 0.5};
export const NUCLEUS = {before: 5, after: 3.9, at: 6.2};

/** The human chromosomes: length, and from the end of the short arm to the centromere (millions of base pairs, hg38 ideogram). */
export const HUMAN = [
    ['1', 249.0, 123.4], ['2', 242.2, 93.9], ['3', 198.3, 90.9], ['4', 190.2, 50.0], ['5', 181.5, 48.8], ['6', 170.8, 59.8],
    ['7', 159.3, 60.1], ['X', 156.0, 61.0], ['8', 145.1, 45.2], ['9', 138.4, 43.0], ['11', 135.1, 53.4], ['10', 133.8, 39.8],
    ['12', 133.3, 35.5], ['13', 114.4, 17.7], ['14', 107.0, 17.2], ['15', 102.0, 19.0], ['16', 90.3, 36.8], ['17', 83.3, 25.1],
    ['18', 80.4, 18.5], ['20', 64.4, 28.1], ['19', 58.6, 26.2], ['22', 50.8, 15.0], ['21', 46.7, 12.0],
];

/** Which are drawn when only six are: two of each. */
const FEW = ['1', '4', '16'];

/**
 * Where the 46 lie on the plate: small ones towards the middle (F32), and so that none runs through another. For
 * each, from the smallest to the largest: in front of the middle of the spindle or behind it (1, -1), y and z of its centromere
 * (µm), which way it looks, and how far its short and its long arm lean that way (radians).
 */
const PLACES = [
    [1, -0.64, -0.94, -1.92, 1.24, 1.44], [-1, 0.77, 1.12, 0.93, 1.44, 1.41], [1, -0.77, 0.85, 1.77, -0.28, -0.29],
    [-1, 1.16, -0.74, -0.43, -0.3, 1.45], [1, 0.17, -1.41, -0.86, -0.29, 1.04], [1, 0.08, 1.58, 1.06, 1.45, 1.34],
    [1, 1.67, 0.45, 0.12, 1.41, 0.82], [-1, 0.59, -1.81, -2.14, -0.29, -0.3], [1, -1.97, -0.55, -2.55, 1.45, 0.17],
    [-1, -0.98, 1.93, 2.51, -0.29, 0.09], [1, 1.97, -1.04, -1.02, 1.15, 0.04], [1, -1.16, -1.96, -1.91, -0.25, 1.45],
    [1, -1.9, 1.48, -2.32, -0.23, 1.1], [-1, 2.48, 0.16, -0.39, 1.45, 1.45], [1, 1.37, -2.25, -1, 1.45, 1.44],
    [-1, -1.77, 2.03, 2.27, 0.98, 1.45], [-1, -0.89, -2.6, -0.38, -0.3, -0.3], [1, -2.72, -0.9, 2.94, 0.9, -0.15],
    [-1, -2.64, 1.18, 1.71, 1.43, -0.3], [1, -1.17, -2.81, -2.6, 1.45, -0.14], [1, -1, 2.89, 1.44, 1.45, -0.24],
    [-1, -3.09, -0.26, 2.05, 1.28, -0.3], [-1, -3.06, -1.08, -1.01, 1.05, -0.1], [1, 1.96, 2.72, -1.66, 0.02, -0.3],
    [1, -2.06, 2.68, 0.9, 0.27, -0.28], [-1, 0.86, 3.33, 2.32, -0.3, 1.44], [-1, 2.65, 2.32, 0.85, 1.45, -0.26],
    [-1, 2.02, -3.01, -1.08, 1.45, 0.04], [-1, -0.6, -3.59, 2.71, -0.12, -0.2], [-1, -0.86, 3.64, 1.69, 1.44, 1.45],
    [1, 1.7, -3.34, -1.23, -0.3, 1.45], [-1, -2.98, -2.47, 2.63, 1.44, -0.3], [-1, -2.97, 2.52, 2.18, 1.45, -0.19],
    [1, 3.9, 0.37, 0.03, -0.3, 1.44], [-1, 1.91, 3.53, 2.35, -0.29, -0.11], [-1, -1.47, -3.81, 2.9, 1.45, 0.03],
    [-1, 0.34, -4.09, -1.44, 1.45, 1.45], [1, -4.07, 0.96, 2.85, -0.3, 1.45], [1, -3.59, -2.22, 3.02, 0.09, -0.13],
    [-1, -4.34, 0.19, -1.26, -0.29, 0.34], [1, -4.22, -1.11, 3.07, 1.43, 0.03], [-1, 4.3, -0.83, -0.77, 1.25, -0.3],
    [1, 0.06, 4.43, 1.31, 0.06, -0.29], [-1, 3.68, 2.56, 0.61, 1.22, 0.22], [1, 3.47, 3, 0.14, -0.3, -0.21],
    [1, 4.59, -0.26, -0.11, 1.44, 1.44],
];
/** How far in front or behind (µm): two chromosomes fit one behind the other. */
const LAYER = 0.63;

/** How far the ends of the arms keep from the middle between the sisters in anaphase; how much the arms are drawn out then. */
const TAIL = 0.42;
const STRETCH = 0.34;

/** The distance between two points along a chromatid in metaphase; how tight the threads curl in a nucleus. */
const STEP = 0.4;
const CURL = {before: 1.1, after: 0.85};

const {PI} = Math;
const clamp = (x) => Math.min(1, Math.max(0, x));
// From 0 to 1 between two times, gently at both ends.
const ease = (t, from, to) => {
    const k = clamp((t - from) / (to - from));
    return k * k * (3 - 2 * k);
};
const mix = (a, b, k) => a + (b - a) * k;
// A number from 0 to 1 that belongs to i and k, always the same.
const spread = (i, k) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a) => Math.hypot(...a);
const unit = (a) => a.map((x) => x / size(a));

/**
 * A turning as [x, y, z, w] that brings the x, y and z axes to u, v and w.
 *
 * @param {number[]} u
 * @param {number[]} v
 * @param {number[]} w
 * @returns {number[]}
 */
const turning = (u, v, w) => {
    // The four ways to read it off; the largest is the safe one.
    const four = [
        [1 + u[0] - v[1] - w[2], v[0] + u[1], w[0] + u[2], v[2] - w[1]],
        [v[0] + u[1], 1 - u[0] + v[1] - w[2], w[1] + v[2], w[0] - u[2]],
        [w[0] + u[2], w[1] + v[2], 1 - u[0] - v[1] + w[2], u[1] - v[0]],
        [v[2] - w[1], w[0] - u[2], u[1] - v[0], 1 + u[0] + v[1] + w[2]],
    ];
    return unit(four.reduce((best, one) => (size(one) > size(best) ? one : best)));
};

/**
 * The three axes after a turning on the way from one to another.
 *
 * @param {number[]} a
 * @param {number[]} b
 * @param {number} k 0 to 1
 * @returns {number[][]} [u, v, w]
 */
const between = (a, b, k) => {
    const near = a.reduce((sum, x, i) => sum + x * b[i], 0) < 0 ? b.map((x) => -x) : b;
    const [x, y, z, w] = unit(a.map((one, i) => mix(one, near[i], k)));
    return [
        [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
        [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
        [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)],
    ];
};

const sets = {};

/**
 * The chromosomes that are drawn, with all that stays the same about each: how long its arms are, where it is in the nucleus and on
 * the plate, when its sisters are attached.
 *
 * @param {boolean} all
 * @returns {Object[]}
 */
export const chromosomes = (all) => {
    const key = all ? 'all' : 'few';
    if (sets[key]) {
        return sets[key];
    }
    // The small ones in the middle of the plate; the two of a kind follow each other, and so lie far apart.
    const kinds = (all ? HUMAN : HUMAN.filter(([name]) => FEW.includes(name))).slice().reverse();
    const list = kinds.flatMap(([name, whole, short], kind) => [0, 1].map((copy) => ({name, whole, short, kind, copy})));
    const scale = FIRST.metaphase / HUMAN[0][1];
    sets[key] = list.map((one, i) => {
        const n = list.length;
        const angle = (one.kind / 3 + one.copy) * PI;
        const [layer, y, z, heading, ...lean] = all ? PLACES[i]
            : [0, 2.2 * Math.cos(angle), 2.2 * Math.sin(angle), angle, 1.15, 1.15];
        const plate = [layer * LAYER, y, z];
        // On the plate: one sister to each pole, the arms outwards.
        const side = spread(i, 1) < 0.5 ? -1 : 1;
        const u = [side, 0, 0];
        const w = [0, Math.cos(heading), Math.sin(heading)];
        const arms = [one.short * scale, (one.whole - one.short) * scale];
        // In the nucleus: anywhere, but with room for its thread.
        const wide = Math.min(2 * CURL.before, Math.max(...arms) * FIRST.early / FIRST.metaphase);
        const high = 1 - 2 * (i + 0.5) / n;
        const round = i * 2.39996 + 1;
        const from = (NUCLEUS.before - 0.4 - wide) * Math.cbrt(0.25 + 0.75 * spread(i, 2));
        const across = Math.sqrt(1 - high * high);
        const start = [from * across * Math.cos(round), from * high, from * across * Math.sin(round)];
        const any = unit([spread(i, 3) - 0.5, spread(i, 4) - 0.5, spread(i, 5) - 0.45]);
        const other = unit(cross(any, Math.abs(any[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]));
        const attach = mix(TIMES.attach, TIMES.facing - 1, i / (n - 1));
        return Object.assign(one, {
            id: `${one.name}${'ab'[one.copy]}`, arms, lean, plate, start, side,
            steps: arms.map((long) => Math.max(3, Math.ceil(long / STEP))),
            before: turning(any, other, cross(any, other)),
            after: turning(u, cross(w, u), w),
            // First one sister, a little later the other one: from then on they face opposite poles.
            attach: i % 2 ? [attach, attach + 1] : [attach + 1, attach],
            loose: mix(TIMES.nuclei, TIMES.nuclei + 2, spread(i, 6)),
        });
    });
    return sets[key];
};

/**
 * Minutes since the envelope broke down.
 *
 * @param {number} turn
 * @returns {number}
 */
export const clock = (turn) => TIMES.begin + (turn - Math.floor(turn)) * LONG;

/**
 * How far apart the poles are.
 *
 * @param {number} t min
 * @returns {number} µm
 */
export const poles = (t) => (t < TIMES.apart ? mix(POLES.before, POLES.metaphase, ease(t, TIMES.down, TIMES.long))
    : mix(POLES.metaphase, POLES.late, clamp((t - TIMES.apart) / (TIMES.late - TIMES.apart))));

/**
 * How far apart sister kinetochores are, along the spindle.
 *
 * @param {number} t min
 * @returns {number} µm
 */
export const separation = (t) => {
    if (t < TIMES.anaphase) {
        return mix(CLOSE, WIDE.kinetochores, ease(t, TIMES.prophase, TIMES.plate));
    }
    const s = (t - TIMES.anaphase) * 60;
    const next = SETS.findIndex(([at]) => at > s);
    if (next < 0) {
        return SETS[SETS.length - 1][1];
    }
    const [[a, from], [b, to]] = [SETS[next - 1], SETS[next]];
    return mix(from, to, (s - a) / (b - a));
};

/** How round the furrow's bottom is, and what the lobes beside it add to the volume (of the shape in outline()). */
const SOFT = 0.1;
const lobe = (k) => (1 - k * k) * (Math.sqrt(k * k + SOFT * SOFT) - SOFT);
const FULL = Array.from({length: 1000}, (_, i) => lobe((i + 0.5) / 1000) / 1000).reduce((a, b) => a + b, 0);

/**
 * The cell's outline: half its length, and its radius at any place along the spindle. Its volume stays the same.
 *
 * @param {number} t min
 * @returns {Object} {half, at(x), waist}
 */
export const outline = (t) => {
    const half = t < TIMES.late ? mix(CELL.round, CELL.late, ease(t, TIMES.apart, TIMES.late))
        : mix(CELL.late, CELL.long, ease(t, TIMES.late, TIMES.twocells));
    const cut = clamp((t - TIMES.furrow) / (TIMES.twocells - TIMES.furrow));
    // Without the furrow it would be an ellipsoid as long as that.
    const whole = CELL.round ** 3 / half;
    const waist = mix(Math.sqrt(whole), CELL.bridge, cut ** 0.7) ** 2;
    const lobes = 2 / 3 * (whole - waist) / FULL;
    return {half, waist: Math.sqrt(waist), at: (x) => {
        const k = Math.min(1, Math.abs(x) / half);
        return Math.sqrt((1 - k * k) * waist + lobes * lobe(k));
    }};
};

/**
 * One chromatid's middle line, and its kinetochore.
 *
 * @param {Object} one Of chromosomes().
 * @param {number} sister 0 or 1
 * @param {number} t min
 * @param {Object} how
 * @param {number} how.apart Between the sister kinetochores.
 * @param {number[][]} how.axes The chromosome's own three: towards the first sister's pole, along, outwards.
 * @param {number[]} how.centre
 * @param {number} how.spreads 0 to 1: how far it has gone to its place in the new nucleus.
 * @returns {Object} {id, name, sister, pole (-1 left, 1 right), kinetochore, line ([[x, y, z], ...]), mid (which of its points
 *     is the centromere), wide}
 */
const chromatid = (one, sister, t, {apart, axes, centre, spreads}) => {
    const out = sister ? -1 : 1;
    const [u, v, w] = axes;
    const face = u.map((x) => x * out);
    const pole = one.side * out;
    const home = one.start.map((x, i) => x * 0.72 + (i ? 0 : pole * NUCLEUS.at));
    const kinetochore = centre.map((x, i) =>
        // eslint-disable-next-line no-nested-ternary
        mix(t < TIMES.nuclei ? x + face[i] * apart / 2 : (i ? x : pole * apart / 2), home[i], spreads));
    // Beside its sister, so that both together are as wide as measured.
    const thick = mix(0.12, 1, ease(t, TIMES.prophase, TIMES.plate)) * mix(1, 0.16, ease(t, TIMES.nuclei + 1, TIMES.loose));
    const wide = WIDE.chromatid * thick;
    const deep = (WIDE.kinetochores - WIDE.both + WIDE.chromatid) / 2;
    const root = kinetochore.map((x, i) => x - face[i] * (t < TIMES.anaphase ? mix(apart / 2 - 0.55 * wide, deep, thick) : deep));
    const long = mix(FIRST.early / FIRST.metaphase, 1, ease(t, TIMES.gone, TIMES.plate));
    // Curled up in a nucleus; on the plate the arms point outwards; on the way to the poles they trail.
    const curl = t < TIMES.anaphase ? 1 - ease(t, TIMES.down, TIMES.plate) : ease(t, TIMES.late, TIMES.closed);
    const round = t < TIMES.anaphase ? CURL.before : CURL.after;
    const trail = t < TIMES.anaphase ? 0 : mix(1, 0.15, ease(t, TIMES.late, TIMES.closed));
    // Each end hangs back towards the sister's, but stays on its own side of the middle between them.
    const back = Math.max(0, apart / 2 - deep - TAIL);
    const drawn = long * (1 + STRETCH * ease(t, TIMES.apart, TIMES.late) * (1 - ease(t, TIMES.nuclei, TIMES.closed)));
    const arm = (which) => {
        const points = [];
        const steps = one.steps[which];
        // The rounded end is half as long as the chromatid is wide.
        const step = Math.max(0.1, one.arms[which] * drawn - wide / 2) / steps;
        const bends = Array.from({length: steps}, (_, n) => 1 - Math.exp(-(n + 0.5) * step / 0.5));
        const share = back / (step * bends.reduce((a, b) => a + b, 0));
        let at = root;
        for (let n = 1; n <= steps; n++) {
            const s = (n - 0.5) * step;
            const spreading = one.lean[which] * bends[n - 1];
            const flat = mix(which ? spreading : PI - spreading, which ? s / round : PI + s / round, curl);
            const e = -trail * Math.min(0.97, share * bends[n - 1]);
            const [c, d] = [Math.cos(flat), Math.sin(flat)].map((x) => x * Math.sqrt(1 - e * e));
            at = at.map((x, i) => x + step * (c * v[i] + d * w[i] + e * face[i]));
            points.push(at);
        }
        return points;
    };
    return {
        id: one.id, name: one.name, kind: one.kind, copy: one.copy, sister, pole, kinetochore, wide,
        line: [...arm(0).reverse(), root, ...arm(1)], mid: one.steps[0],
        attached: t >= one.attach[sister] && t < one.loose,
    };
};

/** The spindle's other microtubules: how many from each pole overlap in the middle, and how many point outwards. */
export const DRAWN = {overlap: 22, astral: 16};

/**
 * All that is drawn of the spindle but the fibres to the kinetochores: lines of points.
 *
 * @param {number} t min
 * @param {number[][]} at Where the poles are: [left, right].
 * @param {Object} cell What outline() gives.
 * @returns {Object} {overlap: [{pole, line}], astral: [{pole, line}]}
 */
const microtubules = (t, at, cell) => {
    const apart = at[1][0] - at[0][0];
    const grown = ease(t, TIMES.down + 0.2, TIMES.long);
    // At the end only their middle parts are left, between the new nuclei, and the furrow presses them together.
    const left = ease(t, TIMES.nuclei, TIMES.nuclei + 2);
    const overlap = [];
    const astral = [];
    const young = mix(0.45, 1, ease(t, TIMES.prophase, TIMES.long)) * mix(1, 0.4, ease(t, TIMES.nuclei, TIMES.closed));
    [-1, 1].forEach((pole, k) => {
        for (let i = 0; i < (grown > 0 ? DRAWN.overlap : 0); i++) {
            const angle = (i + k * 0.5) * 2 * PI / DRAWN.overlap;
            const off = 1 + 4.6 * spread(i, 7);
            // They end beyond the middle: an overlap of 4 to 5 µm in metaphase and 2 in late anaphase.
            const past = mix(2.05, 0.95, clamp((t - TIMES.apart) / (TIMES.late - TIMES.apart))) + 0.2 * spread(i, 8 + k);
            const long = (apart / 2 + past) * grown;
            const first = Math.max(0, apart / 2 - 2) * left;
            overlap.push({pole, line: Array.from({length: 9}, (_, n) => {
                const along = mix(first, long, n / 8);
                const x = pole * (apart / 2 - along);
                const r = Math.min(off * Math.sin(PI * clamp(along / apart)) ** 0.8, 0.8 * cell.at(x),
                    0.8 * cell.waist + 0.15 * Math.abs(x));
                return [x, r * Math.cos(angle), r * Math.sin(angle)];
            })});
        }
        const outwards = unit(at[k]);
        for (let i = 0; i < DRAWN.astral; i++) {
            // Over the half that looks away from the middle.
            const high = 1 - 0.95 * (i + 0.5) / DRAWN.astral;
            const [side, round] = [Math.sqrt(1 - high * high), i * 2.39996];
            const a = unit(cross(outwards, [0, 0, 1]));
            const b = cross(outwards, a);
            const way = outwards.map((x, j) => x * high + side * (a[j] * Math.cos(round) + b[j] * Math.sin(round)));
            const long = young * (2 + 0.9 * spread(i, 9 + k));
            astral.push({pole, line: [0.25, long].map((d) => at[k].map((x, j) => x + way[j] * d))});
        }
    });
    return {overlap, astral};
};

/**
 * A new envelope: it forms close round its set of chromosomes, whatever the set's shape, and becomes round with it.
 *
 * @param {number} t min
 * @param {number} pole -1 or 1
 * @param {Object[]} chromatids
 * @returns {Object} {at, axes (half as long as it is along x, y and z), edge (2: like an ellipsoid, more: like a drum), whole}
 */
const envelope = (t, pole, chromatids) => {
    const points = chromatids.filter((c) => c.pole === pole)
        .flatMap(({line, wide}) => line.map(([x, y, z]) => [x * pole, Math.hypot(y, z), wide]));
    const [least, most] = [Math.min(...points.map(([x]) => x)), Math.max(...points.map(([x]) => x))];
    const round = ease(t, TIMES.nuclei, TIMES.closed);
    const middle = mix((least + most) / 2, NUCLEUS.at, round);
    const half = [mix((most - least) / 2, NUCLEUS.after, round), mix(Math.max(...points.map(([, r]) => r)), NUCLEUS.after, round)];
    // As large as it takes to have all of them inside.
    const edge = mix(8, 2, round ** 0.4);
    const scale = Math.max(round, ...points.map(([x, r, wide]) =>
        (((Math.abs(x - middle) + wide / 2) / half[0]) ** edge + ((r + wide / 2) / half[1]) ** edge) ** (1 / edge)));
    return {at: [pole * middle, 0, 0], axes: [half[0], half[1], half[1]].map((x) => x * scale), edge,
        whole: mix(0.55, 1, clamp((t - TIMES.nuclei) / (TIMES.closed - TIMES.nuclei)))};
};

/**
 * The cell at a moment.
 *
 * @param {number} turn
 * @param {Object} v
 * @returns {Object}
 */
export const state = (turn, v) => {
    const t = clock(turn);
    const [apart, pair, cell] = [poles(t), separation(t), outline(t)];
    // Copied in S phase: two centrosomes side by side above the nucleus, which part round it to its two sides.
    const angle = mix(0.12, PI / 2, ease(t, TIMES.prophase, TIMES.down));
    const at = [-1, 1].map((k) => [k * Math.sin(angle) * apart / 2, Math.cos(angle) * apart / 2, 0]);
    const close = mix(1, 0.55, ease(t, TIMES.anaphase, TIMES.closed));
    // The two layers of the plate close up as the sisters leave it.
    const flat = 1 - clamp((t - TIMES.anaphase) / (TIMES.apart - TIMES.anaphase));
    const chromatids = chromosomes(!!v.all).flatMap((one) => {
        const there = ease(t, TIMES.gone, mix(TIMES.facing + 1, TIMES.plate, spread(one.kind, one.copy)));
        const centre = one.start.map((x, i) => mix(x, one.plate[i] * (i ? close : flat), there));
        // Turned round by the time both are attached. In the new nuclei they spread, and lie any way again.
        const spreads = ease(t, TIMES.nuclei, TIMES.closed);
        const axes = between(one.before, one.after, ease(t, TIMES.gone, Math.max(...one.attach)) * (1 - 0.8 * spreads));
        return [0, 1].map((sister) => chromatid(one, sister, t, {apart: pair, axes, centre, spreads}));
    });
    const down = t < TIMES.gone;
    return {
        t, poles: at, apart, pair, cell, chromatids,
        // How whole the envelopes are, 0 to 1: one round the nucleus, later two.
        // eslint-disable-next-line no-nested-ternary
        nuclei: down ? [{at: [0, 0, 0], axes: [1, 1, 1].map((x) => x * NUCLEUS.before), edge: 2,
            whole: t < TIMES.down ? 1 : 0.75 * (1 - t / TIMES.gone)}]
            : (t < TIMES.nuclei ? [] : [-1, 1].map((k) => envelope(t, k, chromatids))),
        nucleolus: 1 - ease(t, TIMES.prophase, TIMES.down - 1),
        // The ring lies in the middle, under the membrane.
        ring: t < TIMES.furrow ? 0 : cell.waist,
        // Seen only while they are at work: how a kinetochore is built is not shown.
        beads: t >= TIMES.prophase && t < TIMES.closed,
        centrioles: at.flatMap((pole, k) => [0, 1].map((n) => ({pole: k ? 1 : -1, at: pole, way: n ? [0, 0, 1] : [0, 1, 0],
            from: n ? [k ? 0.3 : -0.3, 0, 0.1] : [0, 0, 0]}))),
        spindle: microtubules(t, at, cell),
    };
};

/** What begins when; each has lasted until the next. */
const STAGES = [TIMES.begin, TIMES.prophase, TIMES.down, TIMES.plate, TIMES.anaphase, TIMES.nuclei, TIMES.twocells];

export const real = () => LONG * 60;

export const rate = () => FASTER / real();

export const moments = () => Object.fromEntries(Object.entries({
    g2: TIMES.begin, prophase: TIMES.prophase, breakdown: TIMES.down, attached: TIMES.attach, facing: TIMES.facing,
    plate: TIMES.plate,
    anaphase: TIMES.anaphase, apart: TIMES.apart, furrow: TIMES.furrow, nuclei: TIMES.nuclei, twocells: TIMES.twocells,
}).map(([id, t]) => [id, (t - TIMES.begin) / LONG]));

/**
 * How long what a moment's title says goes on: until the envelope is gone, and until the new ones are closed.
 *
 * @returns {Object} In turns.
 */
export const lasts = () => ({breakdown: 0.0175, nuclei: 0.071});

// How many of a list of times have come.
const passed = (list, t) => list.filter((at) => t >= at).length;

export const measure = (s) => {
    const {t} = s;
    const parted = t >= TIMES.anaphase;
    const drawn = s.chromatids.length;
    return {
        phase: passed(STAGES, t) - 1,
        when: passed([TIMES.down, TIMES.anaphase, TIMES.furrow, TIMES.late], t),
        count: 2 * HUMAN.length * (parted ? 2 : 1),
        chromatids: parted ? 1 : 2,
        each: parted ? 2 * HUMAN.length : null,
        envelope: passed([TIMES.down, TIMES.gone, TIMES.nuclei, TIMES.closed], t),
        cell: passed([TIMES.furrow, TIMES.twocells], t),
        // In prophase they are still on their way round the nucleus.
        poles: size(s.poles[0].map((x, i) => x - s.poles[1][i])),
        // Before anaphase, and once there are nuclei, there are no two sets on their way.
        pair: parted && t < TIMES.nuclei ? s.pair : null,
        drawn: parted ? drawn : drawn / 2,
        held: s.chromatids.filter((c) => c.attached).length,
    };
};
