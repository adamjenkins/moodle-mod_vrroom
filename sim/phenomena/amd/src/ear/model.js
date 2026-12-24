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
 * The numbers of the ear: what moves when a sound arrives, and where along the cochlea it is felt.
 *
 * Along the cochlea x is 0 at the tip (apex) and 1 at the base, next to the windows (dev-docs phenomena/facts/18-ear.md).
 *
 * @module     vrroomsim_phenomena/ear/model
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The tones to choose from, in Hz; for the second one 0 is none. */
export const TONES = [20, 50, 100, 250, 500, 1000, 2000, 4000, 8000, 16000, 20000];

export const PARAMS = [
    {id: 'tone', min: 0, max: TONES.length - 1, step: 1, start: 5},
    {id: 'second', min: 0, max: TONES.length, step: 1, start: 0},
    {id: 'loudness', min: 0.25, max: 1, step: 0.25, start: 0.75},
    {id: 'unrolled', min: 0, max: 1, step: 1, start: 0},
];

/** Vibrations of one tone, or of the lower of two, in one round, and how many seconds each is drawn in. */
const SWINGS = 10;
const SECONDS = 2;

/** So many of them before the end the sound has gone, and the last wave runs out. */
const QUIET = 2;

/**
 * Two tones are slowed by the same factor while the higher makes no more than so many vibrations to one of the lower.
 * Beyond that the eye can't follow: up to a thousand to one is pressed into the rest, a larger ratio always drawn faster
 * than a smaller.
 */
const FOLLOWED = 4;
const FASTEST = 6;
const WIDEST = 1000;

/** The usual round length of the basilar membrane, in mm. */
const LENGTH = 35;

/** Its width at the tip and at the base, in mm. */
const WIDTH = {tip: 0.5, base: 0.1};

/**
 * The coil the membrane follows, in mm: so many turns, from so far off its axis to so far, and so high.
 * Its turns are the sheet's; how far off the axis it runs is chosen so that it is as long as the membrane and fits in the size
 * measured.
 */
const COIL = {turns: 2.6, base: 3.45, tip: 0.8, high: 3};

/** Eardrum and footplate in square mm, and the lever of the small bones. */
const AREAS = {eardrum: 69, footplate: 3.4};
const LEVER = 1.31;

/**
 * The shape of the wave, a drawing choice. It grows before its peak over so much of the length, or of the way there when that
 * is short (never below the last), from a part that is there from the base on, and dies after its peak; so many vibrations on
 * the way there, and beyond it no more than so many for the whole length.
 */
const GROWS = {most: 0.3, way: 0.6, least: 0.02, base: 0.25};
const DIES = 0.05;
const WAY = 1.5;
const BEYOND = 4;

/**
 * How the membrane at the base follows the stapes, measured in chinchillas: above 150 Hz as its speed, a quarter of a vibration
 * before its place; below as its acceleration, half a vibration before. The passage between these two tones is a drawing choice.
 */
const FOLLOWS = {speed: 225, push: 100};

/** Places on the membrane that the picture is drawn from. */
const PLACES = 141;

const smooth = (x) => {
    const k = Math.min(1, Math.max(0, x));
    return k * k * (3 - 2 * k);
};

/**
 * The tone felt at a place (Greenwood's function).
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @returns {number} Hz
 */
export const tone = (x) => 165.4 * (Math.pow(10, 2.1 * x) - 0.88);

/**
 * The place where a tone's wave is highest.
 *
 * @param {number} f Hz
 * @returns {number} 0 at the tip, 1 at the base.
 */
export const place = (f) => Math.log10(f / 165.4 + 0.88) / 2.1;

/**
 * That place in mm from the base, along the membrane.
 *
 * @param {number} f Hz
 * @returns {number}
 */
export const fromBase = (f) => LENGTH * (1 - place(f));

/**
 * How wide the membrane is at a place, in mm.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @returns {number}
 */
export const width = (x) => WIDTH.tip + (WIDTH.base - WIDTH.tip) * x;

/**
 * A place on the rolled-up membrane.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @param {string} side Which ear: 'right' or 'left'.
 * @returns {Array} [x, y, z] in mm: z along the coil's axis from its base to its tip
 */
export const coil = (x, side = 'right') => {
    const along = 1 - x;
    // Equal steps of x are equal lengths of the membrane, so the turns near the tip take less of it than those near the base.
    const far = Math.sqrt(COIL.base ** 2 - along * (COIL.base ** 2 - COIL.tip ** 2));
    const angle = 2 * Math.PI * COIL.turns * (COIL.base - far) / (COIL.base - COIL.tip);
    return [far * Math.cos(angle), (side === 'left' ? -1 : 1) * far * Math.sin(angle), COIL.high * along];
};

/** How often the coil goes round. */
export const turns = () => COIL.turns;

/** How much the eardrum's size and the lever of the bones would raise the pressure if nothing were lost. */
export const idealGain = () => AREAS.eardrum / AREAS.footplate * LEVER;

/**
 * How far the wave of a tone has turned on its way from the base, in vibrations.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @param {number} f Hz
 * @returns {number}
 */
export const lag = (x, f) => {
    const there = place(f);
    return x >= there ? WAY * Math.pow((1 - x) / (1 - there), 1.5)
        : WAY + Math.min(BEYOND, 1.5 * WAY / (1 - there)) * (there - x);
};

/**
 * How much earlier than the stapes the membrane at the base is farthest to the tympanic side, in vibrations.
 *
 * @param {number} f Hz
 * @returns {number} From 1/4 (it follows the stapes' speed) to 1/2 (its acceleration)
 */
export const lead = (f) => 0.25 + 0.25 * smooth(Math.log(FOLLOWS.speed / f) / Math.log(FOLLOWS.speed / FOLLOWS.push));

/**
 * How high the wave of a tone gets at a place, 1 at its peak.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @param {number} f Hz
 * @returns {number}
 */
export const height = (x, f) => {
    const past = place(f) - x;
    const grows = Math.max(GROWS.least, Math.min(GROWS.most, GROWS.way * (1 - place(f))));
    const bell = Math.exp(-Math.pow(past / (past > 0 ? DIES : grows), 2));
    return past > 0 ? bell : GROWS.base + (1 - GROWS.base) * bell;
};

/**
 * How many vibrations of a tone are drawn while the lowest that sounds makes one.
 *
 * @param {number} ratio How many there are in reality.
 * @returns {number}
 */
export const pace = (ratio) => (ratio <= FOLLOWED ? ratio
    : FOLLOWED + (FASTEST - FOLLOWED) * Math.log(ratio / FOLLOWED) / Math.log(WIDEST / FOLLOWED));

/**
 * How loud a tone is: it comes, lasts, and goes.
 *
 * @param {number} swings The time, in vibrations of the lowest tone.
 * @param {number} fast How many of this tone are drawn in one of those.
 * @returns {number} 0 to 1
 */
const loud = (swings, fast) => smooth(swings * fast) * smooth(SWINGS - QUIET - swings);

/**
 * One tone at the eardrum and the stapes; above 0 inward.
 *
 * @param {number} swings The time, in vibrations of the lowest tone.
 * @param {number} fast How many of this tone are drawn in one of those.
 * @returns {number}
 */
export const push = (swings, fast = 1) => loud(swings, fast) * Math.sin(2 * Math.PI * fast * swings);

/**
 * The membrane at a place: what the stapes did a while ago; above 0 to the vestibular side.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @param {number} f Hz
 * @param {number} swings The time, in vibrations of the lowest tone.
 * @param {number} fast How many of this tone are drawn in one of those.
 * @returns {number}
 */
export const wave = (x, f, swings, fast = 1) => {
    const then = swings - lag(x, f) / fast;
    return -height(x, f) * loud(then, fast) * Math.sin(2 * Math.PI * (fast * then + lead(f)));
};

/**
 * The tones that sound, in Hz.
 *
 * @param {Object} v The settings.
 * @returns {Array}
 */
export const sounding = (v) => [TONES[v.tone], ...(v.second ? [TONES[v.second - 1]] : [])];

/**
 * How often each tone vibrates against the lowest that sounds.
 *
 * @param {Object} v The settings.
 * @returns {Array} [{f, ratio (in reality), fast (as drawn)}, ...]
 */
const beats = (v) => {
    const tones = sounding(v);
    return tones.map((f) => ({f, ratio: f / Math.min(...tones), fast: pace(f / Math.min(...tones))}));
};

/**
 * What all tones do to the eardrum together. They share the room there is, so that the sum stays within what one may be.
 *
 * @param {number} swings The time, in vibrations of the lowest tone.
 * @param {Array} all From beats().
 * @returns {number}
 */
const together = (swings, all) => all.reduce((sum, {fast}) => sum + push(swings, fast), 0) / all.length;

export const rate = () => 1 / (SWINGS * SECONDS);

/**
 * What all tones do to the membrane at a place together.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @param {number} swings The time, in vibrations of the lowest tone.
 * @param {Array} all From beats().
 * @returns {number}
 */
const sum = (x, swings, all) => all.reduce((total, {f, fast}) => total + wave(x, f, swings, fast), 0) / all.length;

/** Times to look through, in vibrations of the lowest tone: when all waves have come, until the sound goes. */
const LOOK = Array.from({length: 401}, (_, i) => 3 + i / 100);

/**
 * When a tone's wave is highest at its own place, with the other tone's added.
 *
 * @param {number} f Hz
 * @param {Array} all From beats().
 * @returns {number|null} The time in vibrations of the lowest tone; null if the two waves lie so close that they make one
 */
const highest = (f, all) => {
    const at = (x, swings) => Math.abs(sum(x, swings, all));
    const x = place(f);
    const when = LOOK.reduce((best, t) => (at(x, t) > at(x, best) + 1e-9 ? t : best));
    // It is a peak only if the membrane beside it is lower.
    const peak = at(x, when);
    const beside = [-0.045, -0.03, 0.03, 0.045].every((off) => x + off > 1 || x + off < 0 || at(x + off, when) < peak);
    return peak * all.length > 0.8 && beside ? when : null;
};

/** What was found for a pair of tones: the kit asks at every frame. */
const known = new Map();

export const moments = (v) => {
    const key = `${v.tone} ${v.second}`;
    if (!known.has(key)) {
        const all = beats(v);
        const quickest = Math.max(...all.map((one) => one.fast));
        // The eardrum is farthest in, once the sound has come: with two tones they decide it together.
        const farthest = Array.from({length: 101}, (_, i) => 1 + i / 100)
            .reduce((best, t) => (together(t, all) > together(best, all) + 1e-9 ? t : best));
        // At the base the membrane is farthest from its middle a quarter or half a vibration before the stapes is. The tones that
        // peak right at the base are one vibration further then, or nothing could be seen.
        const first = all.find((one) => one.fast === quickest);
        const start = (1.25 - lead(first.f) + (place(first.f) > 0.97 ? 1 : 0)) / first.fast;
        const peaks = all.map(({f}) => highest(f, all));
        // The hair bundle's turn: which way the membrane goes then is not told.
        const after = {pressure: farthest - 0.13 / quickest, windows: farthest, start, peak: peaks[0], channels: 5.6};
        if (all[1] && all[1].f !== all[0].f) {
            after.peak2 = peaks[1];
        }
        known.set(key, Object.fromEntries(Object.entries(after).filter(([, t]) => t !== null).map(([id, t]) => [id, t / SWINGS])));
    }
    return known.get(key);
};

/**
 * One round in reality: so many vibrations of the lowest tone.
 *
 * @param {Object} v The settings.
 * @returns {number} Seconds
 */
export const real = (v) => SWINGS / Math.min(...sounding(v));

export const state = (turn, v) => {
    const swings = (turn - Math.floor(turn)) * SWINGS;
    const all = beats(v);
    const drum = v.loudness * together(swings, all);
    const bend = v.loudness * smooth(swings) * smooth(SWINGS - QUIET - swings) * Math.sin(2 * Math.PI * (swings - 5.35));
    return {
        swings,
        tones: all,
        eardrum: drum,
        stapes: drum,
        // In volume: the fluid cannot be squeezed, so the one goes out as far as the other goes in.
        oval: drum,
        round: -drum + 0,
        membrane: Array.from({length: PLACES}, (_, i) => {
            const x = i / (PLACES - 1);
            return v.loudness * sum(x, swings, all);
        }),
        peaks: all.map(({f}) => ({f, x: place(f), mm: fromBase(f)})),
        // The close-up of one hair bundle: above 0 toward its tallest hairs. Some channels are open at rest (0), more when it
        // is bent that way (1), none when it is bent away (2); and how much of the time that more are open has gone.
        bundle: {bend, channels: [2, 0, 1][Math.sign(Math.abs(bend) < 0.06 ? 0 : bend) + 1],
            gone: Math.min(1, 2 * ((swings + 0.65) % 1))},
        unrolled: v.unrolled,
    };
};

/**
 * A window's place in words.
 *
 * @param {number} x Above 0 inward.
 * @returns {number} 0 in the middle, 1 inward, 2 outward
 */
const moved = (x) => [2, 0, 1][Math.sign(Math.abs(x) < 0.02 ? 0 : x) + 1];

/**
 * Two tones, of which one is higher.
 *
 * @param {Object} s From state().
 * @returns {Array|null}
 */
const higher = (s) => (s.tones[1] && s.tones[1].f !== s.tones[0].f ? s.tones : null);

export const measure = (s, v) => ({
    hertz: s.tones[0].f,
    mm: s.peaks[0].mm,
    hertz2: s.tones[1] ? s.tones[1].f : null,
    mm2: s.peaks[1] ? s.peaks[1].mm : null,
    period: 1000 / s.tones[0].f,
    ratio: higher(s) && Math.max(...s.tones.map((one) => one.ratio)),
    ratiodrawn: higher(s) && Math.max(...s.tones.map((one) => one.fast)),
    oval: moved(s.oval),
    round: moved(s.round),
    channels: s.bundle.channels,
    unrolled: v.unrolled,
});
