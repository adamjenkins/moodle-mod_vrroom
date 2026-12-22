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
 * suits and workshop clothes of the 1880s and 1890s.
 *
 * @module     vrroomruntime_builtin/live/avatareraworkshop-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The part of the torso's picture (its v) that shows on the cloth below the waist: an apron, a coat's skirt. */
const SKIRT = Object.freeze({v0: 0.02, v1: 0.28});

/** The quiet colours that never change: linen, its shade, boots, their welts and laces, watch chain. */
const FIXED = Object.freeze({linen: '#ece4d2', fold: '#d3c7ae', boot: '#2b1f18', sole: '#8a7150', brass: '#b8923f'});

/** The top edge of a waistcoat that closes high on the chest. */
const VEST = Object.freeze({v: 0.4, width: 0.42, shoulder: 0.82, arm: 0.42, back: 0.86});

/**
 * The makers of these costumes.
 *
 * @param {Object} tools The wardrobe's own tools (TOOLS).
 * @returns {Object} Costume id => (kit, options) => dressing
 */
export const workshopClothes = (tools) => {
    const {workshop, hangingCloth, layer, grid, around, edgeTop, neckBand, collarParts, tieShape, ownTie, pressed,
        stick, cord, castOut, ribbon, strap, onBody, waistBand, footwear, join, mix, TAU} = tools;

    /**
     * A colour as a period dye gives it.
     *
     * @param {string} colour '#rrggbb'
     * @returns {string}
     */
    const dye = (colour) => mix(colour, '#5a4632', 0.15);

    /**
     * A shade of a colour that shows on it whether it is dark or light: a line, a seam.
     *
     * @param {string} colour '#rrggbb'
     * @param {number} t How strong.
     * @returns {string}
     */
    const seam = (colour, t = 0.4) => {
        const light = [1, 3, 5].reduce((sum, k) => sum + parseInt(colour.slice(k, k + 2), 16), 0) / 3;
        return light < 62 ? mix(colour, '#ffffff', t * 0.35) : mix(colour, '#000000', t);
    };

    /**
     * Paint the shirt and the waistcoat over it on the torso, down to the cloth below the waist.
     *
     * @param {Object} p Painter.
     * @param {Object} look {vest ('#rrggbb'), edge (its top edge, (phi) => t)}
     */
    const paintVest = (p, look) => {
        const {vest, edge} = look;
        p.fill(FIXED.linen);
        // The shirt's front, and the folds where its sleeves are sewn in.
        p.line([[0.5, 0.95], [0.5, 0.2]], FIXED.fold, 3);
        p.line([[0.47, 0.9], [0.475, 0.3]], FIXED.fold, 2, true);
        p.columns(-0.46, (phi) => edge(phi) + 0.002, vest);
        // The back is of thin lining cloth, drawn in with a strap.
        const back = mix(vest, '#8a8378', 0.22);
        p.back((d) => {
            p.rect(d - 0.2, 0.7, 0.4, 1.16, back);
            p.line([[d - 0.1, -0.1], [d + 0.1, -0.1]], seam(back, 0.55), 6);
            p.line([[d, 0.7], [d, -0.44]], seam(back, 0.3), 2);
        });
        p.line([[0.507, 0.38], [0.507, -0.44]], seam(vest, 0.55), 2);
        [[0.4, 0.46, -0.13], [0.405, 0.45, 0.22]].forEach(([a, b, t]) => p.line(
            [[a, t + 0.01], [b, t]], seam(vest, 0.6), 4, true));
        p.shade(0.1);
    };

    /**
     * Buttons on a layer that stands off the body.
     *
     * @param {Object} w The workshop.
     * @param {number[][]} at [x (m), t] each.
     * @param {number} off How far out the layer is (m).
     * @param {number} size Radius (m).
     * @returns {Object[]} THREE.BufferGeometry each
     */
    const studs = (w, at, off, size = 0.0065) => at.map(([x, t]) => {
        const g = new w.kit.THREE.SphereGeometry(size, 8, 4);
        g.scale(1, 1, 0.5);
        return stick(w.kit, g, x, t * w.half, off);
    });

    /**
     * A watch chain: from a waistcoat button in two swags to its pockets.
     *
     * @param {Object} w The workshop.
     * @param {number} t Height of the button.
     * @param {number} reach How far out the pockets are (m).
     * @param {number} off How far out the waistcoat is (m).
     */
    const chain = (w, t, reach, off) => {
        [-1, 1].forEach((s) => {
            const points = Array.from({length: 7}, (_, k) => castOut(w.kit, [s * reach * k / 6,
                w.half * t - 0.022 * Math.sin(Math.PI * Math.pow(k / 6, 0.8)) + 0.004 * k / 6, 0], [0, 0, -1], off + 0.003));
            w.add(w.metal(FIXED.brass, 0.7, 0.35), cord(w.kit, points, 0.0022, 14));
        });
    };

    /**
     * The waistcoat over the shirt, its buttons and its watch chain; the picture must be painted (paintVest()).
     *
     * @param {Object} w The workshop.
     * @param {string} vest '#rrggbb'
     * @param {Function} edge Its top edge.
     * @param {Object} spec {top (t of its highest button), count (of buttons), off (how far out it stands, m), side (how
     *     far round it goes from the front, radians: under a coat only the front is seen)}
     */
    const addVest = (w, vest, edge, spec = {}) => {
        const {top = 0.32, count = 5, off = 0.011, side = Math.PI} = spec;
        // Its front ends in two short points.
        const low = (phi) => {
            const d = Math.abs(phi - Math.PI);
            return -0.37 - 0.05 * Math.max(0, 1 - Math.abs(d - 0.2) / 0.2);
        };
        w.raised(layer(w.kit, w.half, {from: Math.PI - side, to: Math.PI + side, t0: low, t1: edge,
            // Its upper edge and arm holes lie closer to the shirt.
            off: (t, phi) => off * Math.min(1, 0.4 + 5 * Math.max(0, edge(phi) - t)),
            cols: Math.round(14 * side), rows: 8}));
        if (count) {
            w.part(seam(vest, 0.75), studs(w, Array.from({length: count}, (_, k) => [0, top - 0.14 * k]), off + 0.001));
        }
    };

    /**
     * A small tie worn loose: a knot below the open collar, its band, and two short ends.
     *
     * @param {Object} w The workshop.
     * @returns {Object[]} THREE.BufferGeometry each
     */
    const looseTie = (w) => {
        const {kit, half} = w;
        const knot = new kit.THREE.SphereGeometry(0.014, 10, 6);
        knot.scale(1, 0.9, 0.7);
        const bands = [-1, 1].map((s) => pressed(kit, [[s * 0.014, half * 0.88], [s * 0.026, half * 0.85],
            [s * 0.008, half * 0.77], [0, half * 0.79]], 0.004, 0.006));
        const ends = [pressed(kit, [[-0.007, half * 0.78], [0.006, half * 0.78], [0.004, half * 0.4], [-0.024, half * 0.42]],
            0.004, 0.006, false, true), pressed(kit, [[-0.004, half * 0.78], [0.008, half * 0.78], [0.03, half * 0.52],
            [0.01, half * 0.47]], 0.004, 0.0075, false, true)];
        return [...bands, ...ends, stick(kit, knot, 0, half * 0.785, 0.009)];
    };

    /**
     * The shirt's low band, open at the throat, and its loose tie.
     *
     * @param {Object} w The workshop.
     * @param {string} tie '#rrggbb'
     */
    const openNeck = (w, tie) => {
        w.part(FIXED.linen, collarParts(w.kit, w.f, 0.026, 0.3, 1.0));
        w.part(tie, ownTie(w.o, () => looseTie(w)));
    };

    /**
     * Shirt sleeves rolled to the elbow, with the roll in the linen's shade.
     *
     * @param {Object} w The workshop.
     * @returns {Object} Arm materials.
     */
    const rolled = (w) => Object.assign(w.sleeves('rolled', w.cloth(FIXED.linen)), {elbow: w.cloth(FIXED.fold)});

    /**
     * Boots with laces up the instep; the laces are one mesh with the soles, in the colour of the welt.
     *
     * @param {Object} w The workshop.
     * @returns {Object} {upper, collar, sole} THREE.BufferGeometry each
     */
    const lacedBoots = (w) => {
        const boots = footwear(w.kit, {width: 0.97, height: 1, length: 0.97, sole: 1.15, collar: 0.034});
        const at = boots.upper.attributes.position;
        // The top of the instep at a distance ahead of the ankle: the highest points either side of it.
        const height = (ahead) => {
            let [sum, weight] = [0, 0];
            for (let k = 0; k < at.count; k++) {
                const near = Math.max(0, 1 - Math.abs(at.getZ(k) + ahead) / 0.0136);
                if (near && Math.abs(at.getX(k)) < 0.003) {
                    sum += near * at.getY(k);
                    weight += near;
                }
            }
            return weight ? sum / weight : 0;
        };
        const laces = [0.062, 0.076, 0.09, 0.104].map((ahead) => cord(w.kit, [[-0.017, height(ahead) - 0.003, -ahead],
            [0, height(ahead) + 0.001, -ahead - 0.002], [0.017, height(ahead) - 0.003, -ahead]], 0.0024, 4));
        const sole = join(w.kit, [boots.sole, ...laces]);
        sole.userData.costume = true;
        return {upper: boots.upper, collar: boots.collar, sole: sole};
    };

    /**
     * Straight wool trousers and laced boots, for done().
     *
     * @param {Object} w The workshop.
     * @param {string} colour '#rrggbb'
     * @param {boolean} over The trousers hang over the boots (a suit's); otherwise the boots' shafts show below them.
     * @returns {Object} {hips, legs, shoe, shoegeometry}
     */
    const lower = (w, colour, over = false) => {
        const cloth = w.cloth(colour);
        const shoe = w.shoes(FIXED.boot, FIXED.sole, 0.5);
        return {
            hips: cloth,
            legs: Object.assign(w.legwear('trousers', cloth), over ? {} : {hem: shoe.shoe}),
            shoe: shoe,
            shoegeometry: lacedBoots(w),
        };
    };

    /**
     * How far round from the front middle a column of hanging cloth is.
     *
     * @param {number} angle Radians, any turn.
     * @returns {number} 0 the front, π the back.
     */
    const aside = (angle) => Math.acos(Math.max(-1, Math.min(1, Math.cos(angle))));

    /**
     * A soft step from 0 to 1.
     *
     * @param {number} x
     * @returns {number}
     */
    const soft = (x) => {
        const k = Math.max(0, Math.min(1, x));
        return k * k * (3 - 2 * k);
    };

    /**
     * Heights in the part of the picture that shows below the waist.
     *
     * @param {number} share 0 the hem, 1 the waist.
     * @returns {number} t
     */
    const below = (share) => (SKIRT.v0 + (SKIRT.v1 - SKIRT.v0) * share) * 2 - 1;

    /**
     * Fill the picture below the waist with one cloth, a stitched hem at its lower edge.
     *
     * @param {Object} p Painter.
     * @param {string} colour '#rrggbb'
     */
    const paintSkirt = (p, colour) => {
        p.band(-1, below(1) + 0.012, colour);
        p.line([[0, below(0.05)], [1, below(0.05)]], seam(colour, 0.3), 2);
    };

    /**
     * How far round the front a width reaches at a height.
     *
     * @param {Object} w The workshop.
     * @param {number} x Half the width (m).
     * @param {number} t Height.
     * @returns {number} Radians from the front middle.
     */
    const turn = (w, x, t) => Math.asin(Math.min(0.95, x / w.kit.torsoRadius(t * w.half)));

    /**
     * An open coat as a layer of its own over the waistcoat, showing the torso's picture.
     *
     * @param {Object} w The workshop.
     * @param {Function} open (t) => half the width of its open front (m).
     * @param {number} off How far out it stands (m).
     */
    const addCoat = (w, open, off) => {
        w.raised(grid(w.kit, 28, 11, (a, b) => {
            const t = -0.36 + 1.28 * b;
            const gap = turn(w, open(t), t);
            const phi = Math.PI + gap + (TAU - 2 * gap) * a;
            // Close to the shirt at the neck, and its edges turned in to the waistcoat.
            const edge = a === 0 || a === 1 ? 0.75 : 1;
            const p = around(w.kit, w.half, phi, t, off * edge * Math.min(1, 0.35 + (0.92 - t) * 3));
            return [p[0], p[1], p[2], phi / TAU, (t + 1) / 2];
        }));
    };

    /**
     * Paint an open coat's cloth over the waistcoat, beside its open front.
     *
     * @param {Object} w The workshop.
     * @param {Object} p Painter.
     * @param {string} colour '#rrggbb'
     * @param {Function} open (t) => half the width of its open front (m).
     */
    const paintCoat = (w, p, colour, open) => {
        const inner = Array.from({length: 33}, (_, k) => {
            const t = 1 - 1.46 * k / 32;
            return [0.5 - turn(w, open(t), t) / TAU, t];
        });
        p.poly([[0, 1], ...inner, [0, -0.46]], colour, true);
        p.line(inner.map(([u, t]) => [u - 0.006, t]), seam(colour, 0.35), 2, true);
        p.back((d) => p.line([[d, 0.88], [d, -0.46]], seam(colour, 0.3), 2));
        p.line([[0.27, 0.6], [0.29, 0], [0.27, -0.46]], seam(colour, 0.18), 2, true);
    };

    /**
     * A coat's lapels, along its open front.
     *
     * @param {Object} w The workshop.
     * @param {Function} open (t) => half the width of its open front (m).
     * @param {Object} spec {low (t where they end), notch (t of the notch), reach (m, how wide), off (m)}
     * @returns {Object[]} THREE.BufferGeometry each
     */
    const turned = (w, open, spec) => [-1, 1].map((s) => {
        const {low, notch, reach, off} = spec;
        const inner = Array.from({length: 7}, (_, k) => {
            const t = 0.9 + (low - 0.9) * k / 6;
            return [s * Math.max(0.002, open(t) - 0.003), t * w.half];
        });
        const at = (t, out) => [s * (open(t) + out), t * w.half];
        return pressed(w.kit, [...inner, at(low + (notch - low) * 0.5, reach * 0.62), at(notch, reach),
            at(notch + 0.025, reach * 0.6), at(0.9, reach * 0.75)], 0.005, off, false, true);
    });

    return {
        // Shirtsleeves: the jacket off, about 1885: rolled sleeves, a loose tie, a buttoned waistcoat with a watch chain.
        shirtsleeves: (kit, o) => {
            const w = workshop(kit, o);
            const vest = dye(o.colour);
            const edge = edgeTop(VEST);
            w.paint((p) => paintVest(p, {vest: vest, edge: edge}));
            addVest(w, vest, edge);
            chain(w, 0.04, 0.085, 0.011);
            openNeck(w, dye(o.accent));
            return w.done(Object.assign({arms: rolled(w)}, lower(w, mix(vest, '#1d1a18', 0.45))));
        },
        // Work apron: shirt and waistcoat of the 1880s under a long bib apron with straps crossed behind and a tool pocket.
        workapron: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const vest = dye(o.colour);
            const apron = dye(o.accent);
            const line = seam(apron, 0.45);
            const edge = edgeTop(VEST);
            w.paint((p) => {
                paintVest(p, {vest: vest, edge: edge});
                paintSkirt(p, apron);
                p.line([[0.03, below(0)], [0.03, below(1)]], line, 2, true);
                // A wide pocket across the lap.
                p.rect(0.3, below(0.86), 0.4, below(0.86) - below(0.5), mix(apron, '#000000', 0.07), line);
                p.line([[0.5, below(0.86)], [0.5, below(0.5)]], line, 2);
            });
            // Its buttons are under the bib.
            addVest(w, vest, edge, {count: 0});
            openNeck(w, mix(vest, '#1d1a18', 0.5));
            // The bib widens from the chest to the waist.
            const [low, top, off] = [-0.36, 0.5, 0.019];
            const wide = (t) => 0.56 + 0.75 * Math.pow((top - t) / (top - low), 1.6);
            w.part(apron, grid(kit, 14, 8, (a, b) => {
                const t = low + (top - low) * b;
                return around(kit, f.half, Math.PI + wide(t) * (2 * a - 1), t, off);
            }));
            const rim = Array.from({length: 13}, (_, k) => around(kit, f.half, Math.PI + 0.54 * (k / 6 - 1), top - 0.025,
                off + 0.002));
            w.part(line, ribbon(kit, f, rim, 0.006));
            // Straps over the shoulders, crossed behind, and the strings round the waist.
            const straps = [-1, 1].map((s) => {
                const over = Array.from({length: 15}, (_, k) => {
                    const a = Math.PI * k / 14;
                    // Behind they already run towards each other.
                    const out = 0.44 + (a < Math.PI / 2 ? 0.05 : -0.2) * Math.pow(Math.cos(a), 2);
                    return castOut(kit, [s * f.radius * out, f.half * (top - 0.04), 0], [0, Math.sin(a), -Math.cos(a)],
                        0.018);
                });
                const phi = Math.asin(0.24 * f.radius / kit.torsoRadius((top - 0.04) * f.half));
                const down = onBody(kit, f, [[s * phi, top - 0.04], [-s * 0.95, -0.3]], 0.018, 9).slice(1);
                return strap(kit, f, [...over, ...down], 0.02);
            });
            w.part(mix(apron, '#000000', 0.18), [...straps, waistBand(kit, f, -0.32, 0.022, 0.022)]);
            w.add(w.metal(FIXED.brass, 0.7, 0.35), studs(w, [-1, 1].map((s) => [s * f.radius * 0.48, top - 0.05]),
                off + 0.004, 0.008));
            // A chest pocket with a pencil and a folding rule.
            const x = -f.radius * 0.2;
            const y = f.half * 0.13;
            w.part(mix(apron, '#000000', 0.12), pressed(kit, [[x - 0.036, y - 0.04], [x + 0.036, y - 0.04],
                [x + 0.036, y + 0.04], [x - 0.036, y + 0.04]], 0.004, off + 0.002, false, true));
            w.part(line, pressed(kit, [[x - 0.036, y + 0.032], [x + 0.036, y + 0.032], [x + 0.036, y + 0.04],
                [x - 0.036, y + 0.04]], 0.002, off + 0.006));
            w.part('#c9952f', [pressed(kit, [[x - 0.02, y + 0.03], [x - 0.012, y + 0.03], [x - 0.012, y + 0.075],
                [x - 0.02, y + 0.075]], 0.004, off + 0.002)]);
            w.part('#d9c79c', pressed(kit, [[x + 0.004, y + 0.03], [x + 0.022, y + 0.03], [x + 0.022, y + 0.062],
                [x + 0.004, y + 0.062]], 0.003, off + 0.002));
            return w.done(Object.assign({arms: rolled(w), cloth: hangingCloth(kit, w.fabric(1, apron, 0, SKIRT), {top: -0.33,
                hug: true, length: 0.66, flare: 0.05, arc: [-1.36, 1.36], segments: 22, gap: 0.013, opening: 0, pleats: 0,
                // Rounded corners: seated, a square one hung in a long point.
                hemline: (angle) => 1 - 0.15 * soft((aside(angle) - 0.75) / 0.61)})},
            lower(w, mix(vest, '#1d1a18', 0.45))));
        },
        // Work coat: a long loose coat of about 1890 open over waistcoat and shirt, patch pockets, a few faint stains.
        workcoat: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const coat = dye(o.colour);
            const vest = dye(o.accent);
            const line = seam(coat, 0.4);
            const edge = edgeTop(VEST);
            const open = (t) => (t > 0.5 ? 0.024 + 0.026 * (0.92 - t) / 0.42 : 0.05 - 0.012 * (0.5 - t) / 0.86);
            w.paint((p) => {
                paintVest(p, {vest: vest, edge: edge});
                paintCoat(w, p, coat, open);
                paintSkirt(p, coat);
                p.rect(0.62, 0.3, 0.075, 0.2, mix(coat, '#000000', 0.05), line);
                // The skirt's picture starts at one front edge and goes round the back to the other.
                p.rect(0.07, below(0.93), 0.15, below(0.93) - below(0.56), mix(coat, '#000000', 0.06), line);
                p.rect(0.78, below(0.93), 0.15, below(0.93) - below(0.56), mix(coat, '#000000', 0.06), line);
                p.line([[0.5, below(0)], [0.5, below(0.62)]], line, 3);
                p.ctx.globalAlpha = 0.1;
                const marks = [[0.06, 0.4, 0.016], [0.17, 0.3, 0.011], [0.84, 0.36, 0.018], [0.94, 0.24, 0.01]];
                marks.forEach(([u, share, size]) => p.oval(u, below(share), size, '#1e1710', '', 0.35));
                [[0.37, 0.02, 0.014], [0.65, -0.2, 0.011]].forEach(([u, t, size]) => p.oval(u, t, size, '#1e1710', '', 1.4));
                p.ctx.globalAlpha = 1;
            });
            w.part(seam(vest, 0.75), studs(w, [0.32, 0.18, 0.04, -0.1, -0.24].map((t) => [0, t]), 0.001));
            addCoat(w, open, 0.016);
            w.part(mix(coat, '#000000', 0.12), turned(w, open, {low: 0.34, notch: 0.7, reach: 0.045, off: 0.013}));
            w.part(mix(coat, '#000000', 0.12), neckBand(kit, f, {top: 1, bottom: 0.925, ease: 0.016, off: 0.01, gap: 0.42,
                cols: 24, edge: 0.009}));
            w.part('#3b2a1c', studs(w, [0.24, 0.04, -0.16, -0.32].map((t) => [-open(t) - 0.017, t]), 0.017, 0.0085));
            w.part(FIXED.linen, collarParts(kit, f, 0.022, 0.08, 1.03));
            w.part(mix(vest, '#15120f', 0.5), ownTie(o, () => tieShape(kit, f, 0.36, 0.013)));
            const sleeve = w.cloth(coat);
            return w.done(Object.assign({arms: w.sleeves('long', sleeve, w.cloth(mix(coat, '#000000', 0.2))),
                cloth: hangingCloth(kit, w.fabric(1, coat, 0, SKIRT), {top: -0.33, hug: true, length: 0.6, flare: 0.085,
                    opening: 0.24, gap: 0.01, segments: 32, pleats: 0})}, lower(w, mix(vest, '#24201d', 0.5))));
        },
        // Old suit: three pieces of about 1890, the short jacket closed at its top button only and cut away below.
        oldsuit: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const wool = dye(o.colour);
            const vest = seam(wool, 0.36);
            const edge = edgeTop(Object.assign({}, VEST, {v: 0.52}));
            // Closed at one height only: a small V above it, cut away in a curve below.
            const open = (t) => (t > 0.5 ? 0.003 + 0.027 * Math.min(1, (t - 0.5) / 0.3) :
                0.003 + 0.082 * Math.pow((0.5 - t) / 0.86, 0.85));
            w.paint((p) => {
                paintVest(p, {vest: vest, edge: edge});
                paintCoat(w, p, wool, open);
                paintSkirt(p, wool);
                p.line([[0.5, below(0)], [0.5, below(1)]], seam(wool, 0.4), 3);
                // The cut-away edges.
                p.line([[0.004, below(0)], [0.004, below(1)]], seam(wool, 0.4), 3, true);
                p.line([[0.61, 0.36], [0.665, 0.375]], seam(wool, 0.55), 4);
            });
            const dark = seam(wool, 0.75);
            addVest(w, vest, edge, {top: 0.26, off: 0.006, side: 1});
            addCoat(w, open, 0.019);
            chain(w, 0.12, 0.05, 0.006);
            w.part(mix(wool, '#ffffff', 0.1), turned(w, open, {low: 0.53, notch: 0.75, reach: 0.044, off: 0.016}));
            w.part(mix(wool, '#ffffff', 0.1), neckBand(kit, f, {top: 0.99, bottom: 0.925, ease: 0.018, off: 0.014, gap: 0.42,
                cols: 24, edge: 0.009}));
            w.part(dark, studs(w, [[-0.006, 0.49]], 0.021, 0.0095));
            w.part('#f4f1e8', collarParts(kit, f, 0.012, 0, 1.09));
            w.part(dye(o.accent), ownTie(o, () => {
                const knot = new kit.THREE.SphereGeometry(0.013, 10, 6);
                knot.scale(1, 1.1, 0.7);
                return [...tieShape(kit, f, 0.5, 0.017), stick(kit, knot, 0, f.half * 0.925, 0.012)];
            }));
            const sleeve = w.cloth(wool);
            // The cut-away goes on below the waist: the fronts sweep down and back to the hem.
            const hemline = (angle) => 0.15 + 0.85 * Math.sqrt(soft((aside(angle) - 0.45) / 0.95));
            return w.done(Object.assign({arms: w.sleeves('long', sleeve),
                cloth: hangingCloth(kit, w.fabric(1, wool, 0, SKIRT), {top: -0.33, hug: true, length: 0.2, flare: 0.03,
                    opening: 0.52, gap: 0.012, segments: 32, pleats: 0, hemline: hemline})}, lower(w, wool, true)));
        },
    };
};
