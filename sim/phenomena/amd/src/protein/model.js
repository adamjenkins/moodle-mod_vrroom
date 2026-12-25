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
 * The numbers of the way from DNA to protein: one RNA made on a gene, finished, carried out of the nucleus, and read by a ribosome.
 *
 * From dev-docs phenomena/facts/24-dna-to-protein.md. Bases of the gene are counted from 1, the first one of the RNA. The RNA is
 * made from its 5' end to its 3' end, left to right in the picture; the ribosome reads it the same way.
 *
 * @module     vrroomsim_phenomena/protein/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {ANTICODONS, CHANGES, INTRONS, START, across, coding, meaning, messenger, read, taken}
    from 'vrroomsim_phenomena/protein/gene';

export const PARAMS = [{id: 'change', min: 0, max: 3, step: 1, start: 0}];

/**
 * The helix: pairs for one turn, rise for each pair and radius (nm); from coding to template backbone (degrees), so that
 * across the narrow groove the nearest places are about four pairs towards the other strand's 3' end.
 */
export const HELIX = {turn: 10.5, rise: 0.34, radius: 1, other: 140};
const TWIST = 360 / HELIX.turn;

/** The gene's length and the tail's; the open stretch of DNA and the longest DNA-RNA hybrid, in bases. */
const LONG = 1608;
export const TAIL = 200;
export const OPEN = 11;
export const HYBRID = 9;

/**
 * Pairs drawn close up; the first one of them follows the enzyme, as far as the start codon. So many are behind the
 * newest base at first, and from that number of bases on, when the 5' end with its cap has to be in the picture.
 */
export const PAIRS = 30;
const BEHIND = {least: 19, most: 27, from: 24};

/** How fast it goes in life: bases for each second (3000 a minute), amino acids for each second. */
const SPEED = {rna: 50, chain: 5.6};

/** Codons drawn letter by letter from the start on; those after them are left out, but for the last two. */
export const DRAWN = 10;
export const LAST = read(messenger(0)).length - 1;

/** The run in seconds as shown. The RNA: how many bases there are, when. */
const MADE = [[7, 0], [9, 10], [12.5, 25], [14.2, 28], [20, 66], [30, 92], [41, 1345], [46.5, LONG], [47.6, 1660],
    [49.2, 1700]];
const FACTORS = [1.2, 2.7];
const ARRIVES = [3.9, 5];
const OPENS = [5.2, 6];
const LEAVES = [49.2, 50];
const TAILED = [48.2, 50];
const [FOLDS, GOES, UNFOLDS] = [[53, 54], [54, 57], [57, 58]];
/** How much of its way the mRNA has gone when it is in the pore, and when it is out. */
const [ENTERS, OUT] = [0.37, 0.63];
const SMALL = [58.3, 59.3];
const SCANS = [59.3, 61.3];
const LARGE = [62.5, 63.5];
const READS = 64.7;

/** With how many bases the cap is put on, and between which numbers each intron is cut out; seconds until its lariat is gone. */
const CAPPED = 25;
const SPLICED = [[600, 900], [1400, 1560]];
const FADES = 2.5;

/** A round of the ribosome (s): the tRNA is in the A site; the bond is made from, to; the step from, to; the old tRNA is gone. */
const ROUND = {enters: 0.8, bond: [1, 1.5], step: [2.5, 3.2], gone: 0.7};

/** The left out codons; then the release factor comes, the chain is let go, the subunits part, the end (s after one another). */
const RUNS = 5;
const [WAITS, COMES, HOLDS, FREES, PARTS, RESTS] = [0.6, 1, 1.2, 1.2, 1.5, 3.5];

/** The order of the codons' names in the readouts: 0 for no codon, 1 for one that is left out. */
export const NAMED = ['', '', 'AUG', 'GUG', 'CAU', 'CUG', 'CUA', 'ACU', 'CCU', 'GAG', 'UAG', 'AAG', 'UCU', 'CAC', 'UAA'];

const part = (x) => x - Math.floor(x);

const between = (at, [from, to]) => Math.min(1, Math.max(0, (at - from) / (to - from)));

const mix = (a, b, k) => a + (b - a) * k;

const smooth = (k) => k * k * (3 - 2 * k);

/** What follows from the chosen base, once for each choice. letters: the codons that are drawn, read or not. */
const RUN = CHANGES.map((change, i) => {
    const rna = messenger(i);
    const codons = read(rna);
    const chain = codons.length - 1;
    // The rounds that are shown: until the last codon before a stop, or the last one that is drawn.
    const rounds = Math.min(chain, DRAWN) - 1;
    const reached = READS + rounds * ROUND.step[1];
    const stops = reached + (chain > DRAWN ? RUNS : 0) + WAITS;
    const letters = [...Array.from({length: DRAWN}, (_, n) => n + 1), LAST, LAST + 1]
        .map((n) => rna.slice(START + 3 * n - 4, START + 3 * n - 1));
    return {change, codons, letters, chain, rounds, dna: coding(i), run: reached, stops, free: stops + COMES + HOLDS,
        ends: stops + COMES + HOLDS + FREES + PARTS + RESTS};
});

/**
 * How many bases the RNA has, before anything is cut from it.
 *
 * @param {number} time s
 * @returns {number}
 */
const made = (time) => {
    const i = MADE.findIndex(([at]) => at > time);
    if (i < 1) {
        return i ? MADE.at(-1)[1] : 0;
    }
    return MADE[i - 1][1] + (MADE[i][1] - MADE[i - 1][1]) * between(time, [MADE[i - 1][0], MADE[i][0]]);
};

/**
 * When the RNA has so many bases.
 *
 * @param {number} count
 * @returns {number} s
 */
const when = (count) => {
    const i = MADE.findIndex(([, n]) => n >= count);
    const [[t0, n0], [t1, n1]] = [MADE[i - 1], MADE[i]];
    return t0 + (t1 - t0) * (count - n0) / (n1 - n0);
};

/**
 * Where a codon lies in the drawing of the mRNA, in codons from the start codon; one place stands for all that are left out.
 *
 * @param {number} codon Counted from 1.
 * @param {number} all How many there are, with the stop.
 * @returns {number}
 */
// eslint-disable-next-line no-nested-ternary
const cell = (codon, all) => (codon <= DRAWN ? codon - 1 : codon >= all - 1 ? DRAWN + 2 - (all - codon)
    : DRAWN - 1 + 2 * (codon - DRAWN) / (all - 1 - DRAWN));

/**
 * The DNA close up, and the RNA on it.
 *
 * @param {number} count Bases of RNA (with a part of the next one).
 * @param {number} open How far the DNA is open, 0 to 1.
 * @param {string} dna The coding strand.
 * @returns {Object} {first, middle, pairs, rna}
 */
const helix = (count, open, dna) => {
    const first = Math.min(START, count - mix(BEHIND.least, BEHIND.most, smooth(between(count, [0, BEHIND.from]))));
    // The open stretch: the hybrid, one base before it and one after it. Far beyond the picture it counts no more.
    const middle = Math.min(count, START + PAIRS + 14) - (HYBRID - 1) / 2;
    const isOpen = (i) => open * Math.min(1, Math.max(0, (OPEN + 1) / 2 - Math.abs(i - middle)));
    // The DNA turns so that the open stretch always lies upright; where it is open it isn't wound.
    const edge = Math.floor(middle - (OPEN + 1) / 2);
    const pairs = [];
    let angle = 90 - TWIST * (middle - (OPEN + 1) / 2 - edge);
    const from = Math.ceil(first);
    const angles = new Map();
    for (let i = edge, a = angle; i >= from; i--, a -= TWIST) {
        angles.set(i, a);
    }
    for (let i = edge + 1; i <= from + PAIRS; i++) {
        angle += TWIST * (1 - isOpen(i));
        angles.set(i, angle);
    }
    for (let i = from; i < first + PAIRS; i++) {
        const base = i > 0 ? dna[i - 1] : '';
        pairs.push({i, at: i - first, angle: angles.get(i), open: isOpen(i), coding: base, template: base && across(base)});
    }
    // The RNA in the picture: how much of each base there is, and how far it has left the template.
    const rna = pairs.filter(({i}) => i > 0 && i < count + 1).map(({i, at, template}) => ({i, at, base: taken(template),
        there: Math.min(1, count + 1 - i), off: Math.min(1, Math.max(0, (count - HYBRID + 1 - i) / 3)),
        paired: i > count - HYBRID + 1e-6}));
    return {first, middle, pairs, rna};
};

/**
 * The whole RNA beside the gene: its exons, introns and tail, each at a place on the gene's scale.
 *
 * @param {number} time s
 * @param {number} count Bases made.
 * @returns {Object} {bands: [{kind, from, long}], introns: [{done, gone, from, to}], length, begins}
 */
const transcript = (time, count) => {
    const introns = SPLICED.map((span, i) => {
        const done = between(count, span);
        // The exons are drawn together while the intron between them bulges out; then it is loose.
        return {done, closed: smooth(between(done, [0.15, 0.7])), gone: between(time, [when(span[1]), when(span[1]) + FADES]),
            from: INTRONS[i][0], to: INTRONS[i][1]};
    });
    const cut = count >= 1660;
    const end = cut ? LONG : count;
    const [one, two] = introns.map((intron) => (intron.to - intron.from + 1) * intron.closed);
    const spans = [['exon', 1, 142, one + two], ['intron', 143 + one, 272, two], ['exon', 273, 495, two],
        ['intron', 496 + two, 1345, 0], ['exon', 1346, LONG, 0], ...(time < LEAVES[1] ? [['beyond', LONG + 1, 1700, 0]] : [])];
    const bands = spans.map(([kind, from, to, shift]) =>
        ({kind, from: from + shift, 'long': Math.min(to, kind === 'beyond' ? count : end) - from + 1}))
        .filter(({long}) => long > 1e-6);
    const tail = Math.floor(TAIL * between(time, TAILED) + 1e-6);
    if (tail) {
        bands.push({kind: 'tail', from: LONG + 1, 'long': tail});
    }
    const out = introns.reduce((n, intron) => n + (intron.done === 1 ? intron.to - intron.from + 1 : 0), 0);
    return {bands, introns, cut, tail, length: Math.floor(end + 1e-6) - out + tail, begins: 1 + one + two};
};

/**
 * What the ribosome does.
 *
 * @param {number} time s
 * @param {Object} one Of RUN.
 * @returns {Object}
 */
const ribosome = (time, one) => { // eslint-disable-line complexity
    const {codons, chain, rounds} = one;
    const all = RUN[0].codons.length;
    const place = (codon) => cell(codon, all);
    const carrier = (codon, more) => Object.assign({codon, at: place(codon), anticodon: ANTICODONS[codons[codon - 1]], away: 0,
        loaded: 1}, more);
    const small = smooth(between(time, SMALL));
    const parts = smooth(between(time, [one.free + FREES, one.free + FREES + PARTS]));
    const base = {small, large: smooth(between(time, LARGE)), parts, factor: 0, bond: 0, freed: 0, passed: 0, trnas: [], doing: 7,
        holds: 1, count: 1, at: 0, reads: 0};
    if (time < READS) {
        // The small subunit comes with the first tRNA and moves from the cap to the start codon.
        base.at = -1.2 * (1 - smooth(between(time, SCANS)));
        base.trnas = small ? [carrier(1, {at: base.at, away: 1 - small, anticodon: ANTICODONS.AUG, comes: true})] : [];
        base.doing = time < LARGE[0] ? 7 : 8;
        return Object.assign(base, {reads: time < SCANS[1] ? 0 : 1, count: small === 1 ? 1 : 0});
    }
    if (time < one.run) {
        const n = Math.min(rounds - 1, Math.floor((time - READS) / ROUND.step[1]));
        const u = time - READS - n * ROUND.step[1];
        const [bond, step] = [smooth(between(u, ROUND.bond)), smooth(between(u, ROUND.step))];
        const leaves = between(u, [0, ROUND.gone]);
        base.trnas = [carrier(n + 1, {loaded: bond < 1 ? 1 : 0}),
            carrier(n + 2, {away: 1 - smooth(between(u, [0, ROUND.enters])), comes: true})];
        if (n > 0 && leaves < 1) {
            base.trnas.push(carrier(n, {away: smooth(leaves), loaded: 0}));
        }
        return Object.assign(base, {at: n + step, reads: n + 1, bond, holds: n + 1, count: n + 1 + (bond === 1 ? 1 : 0),
            doing: u < ROUND.bond[0] ? 9 : u < ROUND.step[0] ? 10 : 11}); // eslint-disable-line no-nested-ternary
    }
    // The last tRNA with the chain; the codons that are left out go by.
    const passed = chain > DRAWN ? between(time, [one.run, one.run + RUNS]) : 0;
    const runs = chain > DRAWN && passed < 1;
    const codon = chain > DRAWN ? Math.min(chain, DRAWN + Math.floor(passed * (chain - DRAWN) + 1e-6)) : chain;
    const at = chain > DRAWN ? DRAWN - 1 + 2 * smooth(passed) : place(chain);
    const freed = smooth(between(time, [one.free, one.free + FREES]));
    const leaves = between(time, [one.run, one.run + ROUND.gone]);
    base.trnas = parts < 1 ? [carrier(codon,
        Object.assign({at, loaded: freed ? 0 : 1, away: parts}, runs ? {anticodon: ''} : {}))] : [];
    if (leaves < 1) {
        base.trnas.push(carrier(rounds, {away: smooth(leaves), loaded: 0}));
    }
    const factor = smooth(between(time, [one.stops, one.stops + COMES]));
    return Object.assign(base, {at, passed, runs, reads: codon, holds: codon, count: codon, factor, freed,
        doing: runs ? 14 : time < one.free ? 12 : 13}); // eslint-disable-line no-nested-ternary
};

export const rate = (v) => 1 / RUN[v.change].ends;

// The times (s) of the moments.
const times = (v) => {
    const one = RUN[v.change];
    const round = (n) => READS + n * ROUND.step[1];
    return Object.assign({promoter: 2.8, opens: 6.05, starts: 8.1, cap: when(CAPPED) + 0.05, copying: when(76) + 0.1,
        intron1: when(SPLICED[0][1]) + 0.05, intron2: when(SPLICED[1][1]) + 0.05, tail: TAILED[1] + 0.05,
        pore: (GOES[0] + GOES[1]) / 2, scan: SCANS[1] + 0.05, joined: LARGE[1] + 0.05, bond: READS + ROUND.bond[1] + 0.02,
        step: READS + (ROUND.step[0] + ROUND.step[1]) / 2, stop: one.stops + COMES + 0.05, free: one.free + FREES + PARTS + 0.05},
    // (Where the change makes a stop codon, "stop" is the moment at it.)
    one.change && meaning(one.codons[one.change.codon - 1]) !== 'stop'
        ? {changed: round(one.change.codon - 2) + ROUND.enters + 0.02} : {});
};

export const moments = (v) => Object.fromEntries(Object.entries(times(v)).map(([id, time]) => [id, time / RUN[v.change].ends]));

/** How long (s) the titles are true. */
const TRUE = {promoter: 2, opens: 0.9, starts: 1.5, cap: 1.5, copying: 2, intron1: 2, intron2: 1.8, tail: 1.8, pore: 0.3, scan: 1.1,
    joined: 1.1, bond: 0.9, step: 0.3, changed: 0.15, stop: 1.1, free: 3.4};

export const lasts = (v) => Object.fromEntries(Object.entries(TRUE).map(([id, time]) =>
    [id, time / RUN[v.change].ends]));

/**
 * Another base: the same second of a run in which the DNA had it from the beginning.
 *
 * @param {number} turn
 * @param {Object} before The settings until now.
 * @param {Object} next The new ones.
 * @returns {number} The turn to go on from.
 */
export const rebase = (turn, before, next) => Math.floor(turn)
    + Math.min(0.999, part(turn) * RUN[before.change].ends / RUN[next.change].ends);

/**
 * The readouts that count: those of the nucleus until the mRNA leaves, then those of the ribosome.
 *
 * @param {Object} v The settings.
 * @param {number} turn
 * @returns {string[]}
 */
export const shows = (v, turn) => {
    const time = part(turn) * RUN[v.change].ends;
    return ['where', 'doing', ...(time < FOLDS[0] ? ['bases', 'open', 'hybrid', 'cap', 'introns', 'tail', 'rnatime'] : ['bases']),
        ...(time < SMALL[0] ? [] : ['psite', 'asite', 'chain', 'chaintime'])];
};

export const state = (turn, v) => {
    const one = RUN[v.change];
    const time = part(turn) * one.ends;
    const count = made(time);
    const open = smooth(between(time, OPENS)) * (1 - between(time, LEAVES));
    const rna = transcript(time, count);
    const go = between(time, GOES);
    const reading = time >= SMALL[0] ? ribosome(time, one) : null;
    const splicing = rna.introns.some((intron) => intron.done > 0 && intron.done < 1);
    const nuclear = [[FOLDS[0], 6], [TAILED[1], 16], [when(1660), 5], [splicing ? 0 : Infinity, 4], [MADE[0][0], 3], [OPENS[0], 2],
        [FACTORS[0], 1], [0, 0]];
    // The codon after the one in the P site; the release factor may be there, and later nothing.
    const isReading = reading && reading.large === 1 && !reading.parts;
    const codon = (n) => (reading.runs || (n > DRAWN && n < LAST) ? '' : one.codons[n - 1]);
    return {
        time, count, open, one,
        factors: smooth(between(time, FACTORS)),
        polymerase: {there: smooth(between(time, ARRIVES)) * (1 - between(time, LEAVES)), at: count - (HYBRID - 1) / 2},
        helix: helix(count, open, one.dna), rna, capped: count >= CAPPED,
        // (After the cut the RNA that is counted has left the enzyme.)
        hybrid: open && !rna.cut ? Math.min(HYBRID, Math.floor(count + 1e-6)) : 0,
        // The mRNA on its way out: folded together, how far it has gone (the pore is halfway), and how much of its letters shows.
        carry: {on: time >= TAILED[1], fold: smooth(between(time, FOLDS)) * (1 - smooth(between(time, UNFOLDS))), go},
        letters: smooth(between(time, UNFOLDS)), row: 1 - between(time, LEAVES),
        where: count < 1 ? 0 : go < ENTERS ? 1 : go < OUT ? 2 : 3, // eslint-disable-line no-nested-ternary
        // eslint-disable-next-line no-nested-ternary
        doing: reading ? reading.doing : go >= OUT ? 15 : nuclear.find(([from]) => time >= from)[1],
        ribosome: reading, sites: reading && {E: reading.at - 1, P: reading.at, A: reading.at + 1},
        codons: {p: isReading || (reading && reading.reads === 1 && !reading.parts) ? codon(reading.reads) : null,
            a: isReading ? codon(reading.reads + 1) : null},
    };
};

export const measure = (s) => {
    const name = (codon) => (codon === null ? 0 : codon ? NAMED.indexOf(codon) : 1); // eslint-disable-line no-nested-ternary
    return {
        where: s.where, doing: s.doing, bases: s.rna.length, open: s.open > 0.5 ? OPEN : 0, hybrid: s.hybrid, cap: s.capped ? 1 : 0,
        introns: s.rna.introns.filter((one) => one.done === 1).length, tail: s.rna.tail,
        rnatime: Math.min(LONG, s.count) / SPEED.rna,
        psite: name(s.codons.p), asite: name(s.codons.a), chain: s.ribosome ? s.ribosome.count : 0,
        chaintime: s.ribosome ? s.ribosome.count / SPEED.chain : 0,
    };
};
