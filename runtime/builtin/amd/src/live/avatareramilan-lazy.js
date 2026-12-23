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
 * Costumes from history for the wardrobe (live/avatarwardrobe-lazy, whose file header says how one is made):
 * Milan about 1490.
 *
 * @module     vrroomruntime_builtin/live/avatareramilan-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * The parts of the torso's picture: what the hanging cloth shows (the texture's v), and below it the strips with the
 * slashed cloth of the elbows and the sleeves' cut.
 */
const PICTURE = Object.freeze({cloth: {v0: 0.08, v1: 0.34}, slits: {top: 475, height: 9, v: (512 - 479.5) / 512},
    cut: {top: 486, height: 17, v: (512 - 494.5) / 512}});

/** The rings along a swept arm (avatarbody's armRings()): a sleeve's cut has a number for each. */
const ARM_RINGS = 23;

/** The thickest a cut may make a sleeve (m). */
const CUT_MOST = 0.05;

/**
 * How far each sleeve stands off the arm (m, from the shoulder's root to the hand; the cuff ends at ring 16): full to
 * the elbow with the shirt puffed out there and at the wrist; rolled up above the elbow, the shirt's
 * roll under it; wide and open at the hand.
 */
const CUTS = Object.freeze({
    puffed: [0, 0, 0, 0.002, 0.005, 0.009, 0.012, 0.004, 0.012, 0.013, 0.01, 0.002, 0.004, 0.003, 0.001, 0.006, 0.007, 0],
    rolled: [0, 0, 0, 0.002, 0.004, 0.007, 0.01, 0.013, 0.006, 0.007, 0.007, 0],
    wide: [0, 0, 0, 0.003, 0.006, 0.01, 0.014, 0.017, 0.019, 0.021, 0.023, 0.026, 0.031, 0.036, 0.042, 0.045, 0.048, 0],
});

/**
 * A colour as the dyers of the time gave it: a little earthier.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {string} colour '#rrggbb'
 * @returns {string}
 */
const dyed = (tools, colour) => tools.mix(colour, '#5a4632', 0.15);

/**
 * Paint deep even pleats all round: light on each ridge, dark in each fold, coming out of the plain cloth above.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} p Painter.
 * @param {string} wool '#rrggbb'
 * @param {number} count Pleats round the body (even, so that a ridge is at the front middle).
 * @param {number} top Where they begin (t).
 */
const paintPleats = (tools, p, wool, count, top) => {
    const strips = tools.TEX.width / 2;
    for (let k = 0; k < strips; k++) {
        const ridge = (1 + Math.cos((k + 0.5) / strips * tools.TAU * count)) / 2;
        const colour = ridge > 0.5 ? tools.mix(wool, '#ffffff', (ridge - 0.5) * 0.16) :
            tools.mix(wool, '#000000', Math.pow(1 - 2 * ridge, 1.5) * 0.27);
        p.rect(k / strips, top, 1 / strips, top + 1, colour);
    }
    // No edge where they begin, or they look like stripes on a bib.
    const fade = p.ctx.createLinearGradient(0, p.Y(top), 0, p.Y(top - 0.3));
    fade.addColorStop(0, wool);
    fade.addColorStop(1, wool + '00');
    p.ctx.fillStyle = fade;
    p.ctx.fillRect(0, p.Y(top), p.X(1), p.Y(top - 0.3) - p.Y(top));
};

/**
 * Paint a sleeve's cut in its strip of the picture (below what the torso and the hanging cloth show), for sleeveCloth().
 *
 * @param {Object} p Painter.
 * @param {number[]} cut One of CUTS.
 */
const paintCut = (p, cut) => {
    const {top, height} = PICTURE.cut;
    const width = p.X(1);
    const shade = p.ctx.createLinearGradient(0, 0, width, 0);
    for (let k = 0; k < ARM_RINGS; k++) {
        // The picture is read back as linear light, so it is written the other way about.
        const share = (cut[k] || 0) / CUT_MOST;
        const grey = Math.round(255 * (share > 0.0031308 ? 1.055 * Math.pow(share, 1 / 2.4) - 0.055 : share * 12.92));
        shade.addColorStop(k / (ARM_RINGS - 1), 'rgb(' + grey + ',' + grey + ',' + grey + ')');
    }
    p.ctx.fillStyle = shade;
    p.ctx.fillRect(0, top, width, height);
};

/**
 * Paint the slashed cloth of an elbow in its strip of the picture: slits in the wool with the white shirt in them.
 *
 * @param {Object} p Painter.
 * @param {string} wool '#rrggbb'
 * @param {string} linen '#rrggbb'
 */
const paintSlits = (p, wool, linen) => {
    const {top, height} = PICTURE.slits;
    const count = 5;
    const width = p.X(1) / count;
    p.ctx.fillStyle = wool;
    p.ctx.fillRect(0, top, p.X(1), height);
    p.ctx.fillStyle = linen;
    for (let k = 0; k < count; k++) {
        p.ctx.fillRect((k + 0.34) * width, top, width * 0.32, height);
    }
};

/**
 * A cut, ring by ring along the whole arm (m), for whoever draws the arm without its picture (avatarjoin-lazy).
 *
 * @param {number[]} cut One of CUTS.
 * @returns {number[]}
 */
const swell = (cut) => Array.from({length: ARM_RINGS}, (_, k) => cut[k] || 0);

/**
 * The cloths of a sleeve that stands off the arm by the cut in the picture (paintCut()): the arm itself, made thicker.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} w workshop(), painted.
 * @param {string[]} colours '#rrggbb' each.
 * @param {number[]} shape The cut that was painted, one of CUTS.
 * @returns {Object[]} MeshStandardMaterial each
 */
const sleeveCloth = (tools, w, colours, shape) => {
    if (!w.map) {
        return colours.map((colour) => w.cloth(colour));
    }
    const cut = w.kit.bt(w.map.clone());
    // Turned a quarter: along the arm is along the strip, and round the arm nothing changes.
    cut.rotation = Math.PI / 2;
    cut.repeat.set(1, 0);
    cut.offset.set(0, PICTURE.cut.v);
    return colours.map((colour) => tools.cloth(w.kit, colour, null, {displacementMap: cut, displacementScale: CUT_MOST,
        userData: {swell: swell(shape)}}));
};

/**
 * The upper part of a pleated garment: ridges and folds that begin at the yoke and deepen down to the belt, a little
 * full above it.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} w workshop().
 * @param {Object} spec {count (pleats), top (t: the yoke), low (t: the belt), deep (m), full (m)}
 * @returns {Object} THREE.BufferGeometry
 */
const pleatedTop = (tools, w, spec) => tools.layer(w.kit, w.half, {from: 0, to: tools.TAU, t0: spec.low, t1: spec.top,
    cols: spec.count * 4, rows: 8,
    off: (t, phi) => {
        const down = (spec.top - t) / (spec.top - spec.low);
        return 0.002 + spec.deep * Math.min(1, down * 3) * (1 + Math.cos(phi * spec.count)) / 2 +
            spec.full * Math.sin(Math.PI * Math.pow(down, 2.4));
    }});

/**
 * Soft leather shoes without a heel.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} w workshop().
 * @param {string} colour '#rrggbb'
 * @returns {Object} {shoe, shoegeometry} for the dressing.
 */
const softShoes = (tools, w, colour) => ({
    shoe: w.shoes(colour, tools.mix(colour, '#000000', 0.35), 0.7),
    shoegeometry: tools.footwear(w.kit, {height: 0.8, sole: 0.45, length: 1.03, width: 0.96}),
});

/**
 * The makers of these costumes.
 *
 * @param {Object} tools The wardrobe's own tools (TOOLS).
 * @returns {Object} Costume id => (kit, options) => dressing
 */
export const renaissance = (tools) => ({
    // Italian tunic: pleated wool in the person's colour to just above the knee, belted, over a white shirt that shows at
    // the round neck, the elbows and the wrists; close hose and the belt in the accent colour; soft leather shoes.
    renaissancetunic: (kit, o) => {
        const {workshop, neckBand, waistBand, hangingCloth, stick, mix} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const linen = '#f3eee2';
        const [wool, accent] = [dyed(tools, o.colour), dyed(tools, o.accent)];
        const edge = mix(wool, '#000000', 0.3);
        w.paint((p) => {
            p.fill(wool);
            paintPleats(tools, p, wool, 14, 0.76);
            p.band(0.89, 1, linen);
            p.shade(0.08);
            paintSlits(p, wool, linen);
            paintCut(p, CUTS.puffed);
        });
        w.raised(pleatedTop(tools, w, {count: 14, top: 0.76, low: -0.31, deep: 0.007, full: 0.009}));
        w.part(linen, neckBand(kit, f, {top: 0.985, bottom: 0.905, ease: 0.008, off: 0.002, cols: 24}));
        w.part(edge, neckBand(kit, f, {top: 0.925, bottom: 0.84, ease: 0.02, off: 0.007, bulge: 0.003, cols: 24}));
        w.part(accent, waistBand(kit, f, -0.3, 0.03, 0.016));
        w.add(w.metal('#b08a3e', 0.7, 0.35), stick(kit, new kit.THREE.TorusGeometry(0.016, 0.0035, 6, 14), 0, -0.3 * f.half,
            0.019));
        const [sleeve, shirt, elbow] = sleeveCloth(tools, w, [wool, linen, linen], CUTS.puffed);
        if (w.map) {
            elbow.map = kit.bt(w.map.clone());
            elbow.map.repeat.set(1, 0);
            elbow.map.offset.set(0, PICTURE.slits.v);
            elbow.color.set('#ffffff');
        }
        return w.done(Object.assign({
            arms: {shoulder: sleeve, upper: sleeve, elbow: elbow, fore: sleeve, cuff: shirt},
            legs: w.legwear('bare', w.cloth(accent)),
            cloth: hangingCloth(kit, w.fabric(1, wool, 0.5, PICTURE.cloth), {top: -0.31, length: 0.43, flare: 0.075,
                gap: 0.006, opening: 0, pleats: 14, gathered: true, segments: 56}),
        }, softShoes(tools, w, '#5b3a22')));
    },
    // Workshop pupil: a plain short tunic in the person's colour, its sleeves and the shirt's rolled up, hose in the
    // accent colour, a leather apron with a bib and a strap round the neck; soft leather shoes.
    apprentice: (kit, o) => {
        const {workshop, neckBand, waistBand, hangingCloth, layered, layer, onBody, strap, mix, TAU} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const linen = '#e9e1cf';
        const leather = '#a9794a';
        const thong = '#5a3a20';
        const [wool, accent] = [dyed(tools, o.colour), dyed(tools, o.accent)];
        w.paint((p) => {
            p.fill(wool);
            paintPleats(tools, p, wool, 10, -0.26);
            p.band(0.9, 1, linen);
            p.shade(0.1);
            paintCut(p, CUTS.rolled);
        });
        w.part(linen, neckBand(kit, f, {top: 0.965, bottom: 0.905, ease: 0.008, off: 0.002, cols: 24}));
        w.part(mix(wool, '#000000', 0.22), neckBand(kit, f, {top: 0.92, bottom: 0.84, ease: 0.02, off: 0.006, cols: 24}));
        const bib = (wide, top, off) => layer(kit, f.half, {from: Math.PI - wide, to: Math.PI + wide, t0: -0.34, t1: top,
            off: off, cols: 14, rows: 8});
        w.part(thong, [bib(0.74, 0.52, 0.009), waistBand(kit, f, -0.29, 0.022, 0.016),
            // The strap: from one corner of the bib round the back of the neck to the other.
            strap(kit, f, onBody(kit, f, [[Math.PI - 0.6, 0.47], [Math.PI - 0.72, 0.76], [Math.PI / 2, 0.83], [0, 0.81],
                [-Math.PI / 2, 0.83], [0.72 - Math.PI, 0.76], [0.6 - Math.PI, 0.47]], 0.012, 6), 0.02)]);
        w.part(leather, bib(0.7, 0.495, 0.012));
        const [sleeve, shirt] = sleeveCloth(tools, w, [wool, linen], CUTS.rolled);
        // The tunic's skirt leaves out what the apron covers (seated, the two would lie through each other on the lap).
        const side = 0.95;
        return w.done(Object.assign({
            arms: Object.assign(w.sleeves('rolled', sleeve), {elbow: shirt}),
            legs: w.legwear('bare', w.cloth(accent)),
            cloth: layered(kit, [
                hangingCloth(kit, w.fabric(1 - 2 * side / TAU, wool, 0.5 + side / TAU, PICTURE.cloth), {top: -0.29,
                    length: 0.33, flare: 0.05, gap: 0.004, arc: [side, TAU - side], opening: 0, pleats: 10,
                    gathered: true, segments: 40}),
                hangingCloth(kit, w.cloth(leather, 0.65), {top: -0.29, length: 0.4, flare: 0.065, arc: [-1.25, 1.25],
                    segments: 18, gap: 0.016, over: 0.014, opening: 0, pleats: 0})]),
        }, softShoes(tools, w, '#4a3020')));
    },
    // Scholar's gown: wool in the person's colour to the ankle in deep even pleats from a yoke, a narrow belt, a standing
    // collar and wide sleeves lined in the accent colour, the edge of a white shirt at the neck; soft shoes.
    scholargown: (kit, o) => {
        const {workshop, neckBand, waistBand, hangingCloth, mix} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const linen = '#f3eee2';
        const [wool, accent] = [dyed(tools, o.colour), dyed(tools, o.accent)];
        const seam = mix(wool, '#000000', 0.35);
        w.paint((p) => {
            p.fill(wool);
            paintPleats(tools, p, wool, 12, 0.72);
            p.line([[0.5, 0.95], [0.5, 0.73]], seam, 3);
            p.shade(0.06);
            paintCut(p, CUTS.wide);
        });
        w.raised(pleatedTop(tools, w, {count: 12, top: 0.72, low: -0.29, deep: 0.011, full: 0.006}));
        w.part(linen, neckBand(kit, f, {top: 1.085, bottom: 0.96, ease: 0.007, off: 0.002, cols: 24}));
        w.part(accent, [neckBand(kit, f, {top: 1.055, bottom: 0.93, ease: 0.013, off: 0.008, cols: 24}),
            waistBand(kit, f, -0.28, 0.02, 0.018)]);
        const [sleeve, lining] = sleeveCloth(tools, w, [wool, accent], CUTS.wide);
        return w.done(Object.assign({
            arms: w.sleeves('long', sleeve, lining),
            legs: w.legwear('bare', w.cloth('#2b2724')),
            cloth: hangingCloth(kit, w.fabric(1, wool, 0.5, PICTURE.cloth), {top: -0.29, length: 0.87, flare: 0.1,
                gap: 0.008, opening: 0, pleats: 12, gathered: true, segments: 60}),
        }, softShoes(tools, w, '#2f231b')));
    },
});
