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

/** Vibrations in one round, and how many seconds each is drawn in, whatever the tone. */
const SWINGS = 8;
const SECONDS = 2;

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
 * The shape of the wave, a drawing choice. It grows before its peak over so much of the length, or of the way there when that is
 * short (never below the last), and dies after it; so many vibrations on the way.
 */
const GROWS = {most: 0.3, way: 0.6, least: 0.02};
const DIES = 0.05;
const WAY = 1.5;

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
export const lag = (x, f) => WAY * Math.pow((1 - x) / (1 - place(f)), 1.5);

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
    return Math.exp(-Math.pow(past / (past > 0 ? DIES : grows), 2));
};

/**
 * The sound at the eardrum, after so many vibrations: it comes, lasts, and goes; above 0 pushes inward.
 *
 * @param {number} swings
 * @returns {number}
 */
const push = (swings) => smooth(swings) * smooth(SWINGS - 0.5 - swings) * Math.sin(2 * Math.PI * swings);

/**
 * The membrane at a place, after so many vibrations: what the footplate did a while ago.
 *
 * @param {number} x 0 at the tip, 1 at the base.
 * @param {number} f Hz
 * @param {number} swings
 * @returns {number}
 */
export const wave = (x, f, swings) => height(x, f) * push(swings - lag(x, f));

/**
 * The tones that sound, in Hz.
 *
 * @param {Object} v The settings.
 * @returns {Array}
 */
export const sounding = (v) => [TONES[v.tone], ...(v.second ? [TONES[v.second - 1]] : [])];

export const rate = () => 1 / (SWINGS * SECONDS);

export const moments = (v) => {
    const there = lag(place(TONES[v.tone]), TONES[v.tone]);
    // The hair bundle's turn is a whole vibration later than the wave's peak: which way the membrane goes then is not told.
    const after = {pressure: 1.12, windows: 1.25, start: 0.3, peak: there + 2.25, channels: 5.6};
    return Object.fromEntries(Object.entries(after).map(([id, swings]) => [id, swings / SWINGS]));
};

export const state = (turn, v) => {
    const swings = (turn - Math.floor(turn)) * SWINGS;
    const tones = sounding(v);
    // Two tones share the room there is, so that the sum stays within what one may be.
    const share = v.loudness / tones.length;
    const drum = v.loudness * push(swings);
    const bend = v.loudness * smooth(swings) * smooth(SWINGS - 0.5 - swings) * Math.sin(2 * Math.PI * (swings - 5.35));
    return {
        swings, tones,
        eardrum: drum,
        stapes: drum,
        // In volume: the fluid cannot be squeezed, so the one goes out as far as the other goes in.
        oval: drum,
        round: -drum + 0,
        membrane: Array.from({length: PLACES}, (_, i) => {
            const x = i / (PLACES - 1);
            return share * tones.reduce((sum, f) => sum + wave(x, f, swings), 0);
        }),
        peaks: tones.map((f) => ({f, x: place(f), mm: fromBase(f)})),
        // The close-up of one hair bundle: above 0 toward its tallest hairs.
        bundle: {bend, open: bend > 0.02},
        unrolled: v.unrolled,
    };
};

/**
 * A window's place in words.
 *
 * @param {number} x Above 0 inward.
 * @returns {number} 0 at rest, 1 inward, 2 outward
 */
const moved = (x) => [2, 0, 1][Math.sign(Math.abs(x) < 0.02 ? 0 : x) + 1];

export const measure = (s, v) => ({
    hertz: s.tones[0],
    mm: s.peaks[0].mm,
    hertz2: s.tones[1] || 0,
    mm2: s.peaks[1] ? s.peaks[1].mm : 0,
    period: 1000 / s.tones[0],
    oval: moved(s.oval),
    round: moved(s.round),
    channels: s.bundle.open ? 1 : 0,
    unrolled: v.unrolled,
});
