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
 * coats of the 1840s to today.
 *
 * @module     vrroomruntime_builtin/live/avatareracoat-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * The makers of these costumes.
 *
 * @param {Object} tools The wardrobe's own tools (TOOLS).
 * @returns {Object} Costume id => (kit, options) => dressing
 */
export const coats = (tools) => {
    const {TAU, FOOT, BAND, DEPTH, OVER_CLOTH, mix, around, bowTie, buttons, castOut, cord, footwear, grid, hangingCloth, join,
        layer, layered, neckBand, onShoulders, ownTie, pressed, ringRadius, ringSquash, sashPoints, stick, strap, tieShape,
        waistBand, workshop} = tools;

    /** The front middle by the lathe angle. */
    const FRONT = Math.PI;
    /** Linen. */
    const LINEN = '#f3f0e8';

    /**
     * A height in the coat skirts' picture (the hips band of the torso's, which the skirts hide).
     *
     * @param {number} share 0 the hem .. 1 the waist.
     * @returns {number} t for the painter.
     */
    const skirtHeight = (share) => (BAND.v0 + (BAND.v1 - BAND.v0) * share) * 2 - 1;

    /**
     * Paint a coat's cloth: its colour, the back seams, and in the hips band the skirts (0 and 1 across: the front
     * edges) with their folds and the vent at the back.
     *
     * @param {Object} p The painter.
     * @param {string} colour '#rrggbb'
     * @param {number} folds How many folds the skirts show.
     * @param {number} edge Where the front edge is on closed skirts (u from the middle); 0: an open coat's two edges.
     */
    const coatPaint = (p, colour, folds = 10, edge = 0) => {
        const seam = mix(colour, '#000000', 0.35);
        p.fill(colour);
        p.shade(0.1);
        p.back((d) => {
            p.line([[d, 0.9], [d, -0.32]], seam, 2);
            [-1, 1].forEach((s) => p.line([[d + s * 0.17, 0.62], [d + s * 0.1, 0.3], [d + s * 0.055, -0.32]], seam, 2));
        });
        const [low, high] = [skirtHeight(0), skirtHeight(1)];
        p.band(-1, high + 0.01, colour);
        for (let k = 1; k < folds; k++) {
            p.line([[k / folds, low], [k / folds, high]], mix(colour, '#000000', k % 2 ? 0.12 : 0.2), k % 2 ? 6 : 3);
        }
        p.line([[0.5, low], [0.5, skirtHeight(0.75)]], mix(colour, '#000000', 0.45), 3);
        p.line([[edge || 0.012, low], [edge || 0.012, high]], seam, 2, !edge);
    };

    /**
     * The fleck of a woven tweed over the whole picture: short light and dark threads, always the same.
     *
     * @param {Object} p The painter.
     * @param {string} colour '#rrggbb' of the cloth.
     */
    const tweed = (p, colour) => {
        const [light, dark] = [mix(colour, '#f0e2c4', 0.42), mix(colour, '#000000', 0.36)];
        for (let k = 0; k < 2600; k++) {
            const u = (k * 0.61803) % 1;
            const t = ((k * 0.75487) % 1) * 1.98 - 1;
            // The skirts stretch the lowest part of the picture, so its threads are shorter.
            const long = t < skirtHeight(1) ? 0.004 : 0.011;
            p.line([[u, t], [u + (k % 4 < 2 ? 0.003 : -0.003), t + long]], k % 5 < 2 ? light : dark,
                long < 0.01 ? 0.8 : 1.4);
        }
    };

    /**
     * Half the opening of a coat's front at a height.
     *
     * @param {Object} front {low (t where it closes), wide (radians at the collar), least (radians where it is closed)}
     * @param {number} t Height.
     * @returns {number} Radians from the front middle.
     */
    const opening = (front, t) => front.least + (front.wide - front.least) * Math.max(0,
        (t - front.low) / (0.93 - front.low));

    /**
     * The outline of what is seen of the clothes under an open coat: up to its edges,
     * so that the coat stays its own colour.
     *
     * @param {Object} front As opening()'s.
     * @returns {number[][]} [u, t] corners, for the painter's poly()
     */
    const underCoat = (front) => {
        const side = Array.from({length: 13}, (_, k) => {
            const t = -0.31 + 1.31 * k / 12;
            return [opening(front, t) / TAU, t];
        });
        return [...side.map(([u, t]) => [0.5 - u, t]), ...side.reverse().map(([u, t]) => [0.5 + u, t])];
    };

    /**
     * Lapels turned back along a coat's opening, so that what is worn under it shows between them.
     *
     * @param {Object} w The workshop.
     * @param {Object} front As opening()'s.
     * @param {number} broad How broad they are at the chest (m).
     * @param {number} off Out from the torso (m).
     * @returns {Object[]} THREE.BufferGeometry each
     */
    const turned = (w, front, broad, off) => [-1, 1].map((s) => grid(w.kit, 3, 12, (a, b) => {
        const t = front.low + (0.9 - front.low) * b;
        // Broadest at the chest, narrower at the collar, nothing where the coat closes; a notch below the collar.
        const notch = b > 0.68 && b < 0.78 ? 0.7 : 1;
        const wide = broad * notch * (b < 0.68 ? Math.pow(b / 0.68, 0.7) : 1 - (b - 0.68) * 1.3);
        const phi = opening(front, t) + (wide * a) / Math.max(0.05, w.kit.torsoRadius(t * w.half));
        return around(w.kit, w.half, FRONT + s * phi, t, off + 0.003 * Math.sin(Math.PI * (0.2 + 0.8 * a)));
    }));

    /**
     * A strap over a shoulder with half as many points as sashPoints() gives.
     *
     * @param {Object} w The workshop.
     * @param {number} x Where it crosses the shoulder (m, + the avatar's right).
     * @param {number[][]} ends Its front and its back end ([lathe angle, height] each).
     * @param {number} off Out from the torso (m).
     * @param {number} width (m).
     * @returns {Object} THREE.BufferGeometry
     */
    const shoulderStrap = (w, x, ends, off, width) => strap(w.kit, w.f, sashPoints(w.kit, w.f, x, ends[0], ends[1], off)
        .filter((p, k, all) => k % 2 === 0 || k === all.length - 1), width);

    /**
     * A coat's body over what is worn under it, open in front from the collar to where it closes (or all the way).
     *
     * @param {Object} w The workshop.
     * @param {Object} front As opening()'s.
     * @returns {Object} THREE.BufferGeometry, showing the torso's picture
     */
    const coatBody = (w, front) => grid(w.kit, 40, 12, (a, b) => {
        const t = -0.33 + 1.26 * b;
        const open = opening(front, t);
        const phi = FRONT + open + (TAU - 2 * open) * a;
        const p = around(w.kit, w.half, phi, t, 0.002 + 0.01 * Math.min(1, (0.93 - t) / 0.14));
        return [...p, phi / TAU, (t + 1) / 2];
    });

    /**
     * What holds a hanging cloth out on foot: a bell under it, for hangingCloth()'s `outside`. Where the legs reach
     * further than the waist the cloth hangs straight from them without its flare, so that skirts flared at the sides
     * only, in two wings, and on a slim body not at all.
     *
     * @param {Object} w The workshop.
     * @param {Object} spec The cloth's own, with its segments.
     * @returns {Object} {mesh} with the bell's points, as many columns as the cloth has.
     */
    const bell = (w, spec) => {
        const [rings, top] = [8, spec.top * w.half];
        const from = spec.arc ? spec.arc[0] : spec.opening;
        const to = spec.arc ? spec.arc[1] : TAU - spec.opening;
        const points = [];
        for (let r = 0; r <= rings; r++) {
            const f = r / rings;
            for (let i = 0; i <= spec.segments; i++) {
                const angle = from + (to - from) * i / spec.segments;
                const [dx, dz] = [-Math.sin(angle), -Math.cos(angle)];
                const waist = (w.kit.torsoRadius(top) + 0.008) / Math.hypot(dx, dz / DEPTH) + spec.gap - OVER_CLOTH;
                const out = (waist + spec.flare * Math.pow(f, 0.85)) * (1 + 0.04 * f * Math.cos(angle * spec.pleats) *
                    Math.sign(spec.pleats));
                // A little longer than the cloth, so that its hem is held too.
                points.push(dx * out, top - spec.length * 1.05 * f, dz * out);
            }
        }
        return {mesh: {geometry: {attributes: {position: {array: points}}}}};
    };

    /**
     * Cloth hanging from the waist that keeps its flare all round.
     *
     * @param {Object} w The workshop.
     * @param {Object} material Its material.
     * @param {Object} spec As hangingCloth()'s, over the usual ones.
     * @returns {Object} hangingCloth()
     */
    const belled = (w, material, spec) => {
        const all = Object.assign({top: -0.28, hug: true, length: 0.5, flare: 0.08, opening: 0, pleats: 0, gap: 0.004,
            over: 0.01, segments: 32}, spec);
        return hangingCloth(w.kit, material, Object.assign({outside: bell(w, all)}, all));
    };

    /**
     * A coat's skirts, showing their own part of the torso's picture.
     *
     * @param {Object} w The workshop.
     * @param {string} colour '#rrggbb' without a picture.
     * @param {Object} spec As hangingCloth()'s, over the usual ones.
     * @returns {Object} hangingCloth()
     */
    const skirts = (w, colour, spec) => belled(w, w.fabric(1, colour), spec);

    /**
     * A knitted scarf: two turns round the neck and two ribbed ends with a fringe.
     *
     * @param {Object} w The workshop.
     * @param {string} colour '#rrggbb'
     * @param {number[]} lengths How many ribs each end has.
     */
    const knitScarf = (w, colour, lengths) => {
        const [kit, f] = [w.kit, w.f];
        const dark = mix(colour, '#000000', 0.13);
        [[0.9, 0.024, 0.03, 0.05], [0.985, 0.02, 0.022, -0.09]].forEach(([t, tube, ease, tilt], k) => {
            const roll = new kit.THREE.TorusGeometry(ringRadius(kit, f, ease, tube), tube, 6, 20);
            roll.rotateX(Math.PI / 2);
            roll.scale(1, 1, ringSquash(kit, roll, 0.92));
            roll.rotateZ(tilt);
            roll.translate(0, f.half * t, 0);
            w.part(k ? colour : mix(colour, '#000000', 0.1), roll);
        });
        lengths.forEach((count, k) => {
            const x = k ? 0.03 : -0.026;
            const high = 0.021 / f.half;
            // From under the turns round the neck.
            w.part(colour, pressed(kit, [[x * 0.6 - 0.018, f.half * 0.97], [x * 0.6 + 0.018, f.half * 0.97],
                [x + 0.028, f.half * 0.86], [x - 0.028, f.half * 0.86]], 0.008, 0.017 + k * 0.007, false, true));
            for (let s = 0; s < count; s++) {
                const top = f.half * (0.86 - s * high);
                const low = f.half * (0.86 - (s + 1) * high);
                w.part(s % 2 ? dark : colour, pressed(kit, [[x - 0.028, top], [x + 0.028, top], [x + 0.028, low],
                    [x - 0.028, low]], 0.008, 0.017 + k * 0.007));
            }
            const end = f.half * (0.86 - count * high);
            w.part(colour, [-0.021, -0.007, 0.007, 0.021].map((d) => pressed(kit, [[x + d - 0.0045, end], [x + d + 0.0045,
                end],
                [x + d + 0.003, end - 0.024], [x + d - 0.003, end - 0.024]], 0.005, 0.018 + k * 0.007)));
        });
    };

    /**
     * Sturdy laced shoes: the laces are of the sole's colour.
     *
     * @param {Object} kit The avatar's kit.
     * @returns {Object} Geometries for setShoe().
     */
    const lacedShoes = (kit) => {
        const made = footwear(kit, {width: 1.02, height: 1.05, sole: 1.5, collar: 0.045});
        const p = made.upper.attributes.position;
        const laces = [-0.045, -0.062, -0.079].map((z) => {
            let top = -FOOT.ankle;
            for (let i = 0; i < p.count; i++) {
                if (Math.abs(p.getZ(i) - z) < 0.014 && Math.abs(p.getX(i)) < 0.02) {
                    top = Math.max(top, p.getY(i));
                }
            }
            const lace = new kit.THREE.BoxGeometry(0.034, 0.005, 0.006);
            lace.translate(0, top + 0.001, z);
            return lace;
        });
        const sole = join(kit, [made.sole.clone(), ...laces]);
        sole.userData.costume = true;
        return Object.assign(made, {sole: sole});
    };

    /**
     * A row of buttons down the front.
     *
     * @param {Object} w The workshop.
     * @param {number} x Across (m).
     * @param {number[]} heights t each.
     * @param {number} size Radius (m).
     * @returns {Object[]} THREE.BufferGeometry each
     */
    const row = (w, x, heights, size) => buttons(w.kit, heights.map((t) => [x, w.half * t]), size);

    return {
        // Frock coat: a gentleman of about 1843: a coat close at the waist with full skirts to the knee, a waistcoat in the
        // accent colour, a high white collar with a wide black silk cravat, light trousers strapped under black shoes.
        frockcoat: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const [coat, vest] = [o.colour, mix(o.accent, '#5a4632', 0.12)];
            const front = {low: -0.14, wide: 0.4, least: 0.02};
            const [silk, facing] = ['#222127', mix(coat, '#000000', 0.28)];
            w.paint((p) => {
                coatPaint(p, coat, 14);
                // Under the coat: the waistcoat, and the shirt in its opening.
                p.poly(underCoat(front), vest);
                p.poly([[0.44, 1], [0.56, 1], [0.545, 0.86], [0.5, 0.42], [0.455, 0.86]], LINEN);
                p.line([[0.455, 0.86], [0.5, 0.42], [0.545, 0.86]], mix(vest, '#000000', 0.35), 4);
                p.line([[0.5, 0.42], [0.5, -0.3]], mix(vest, '#000000', 0.35), 2);
            });
            w.raised(coatBody(w, front));
            w.part(facing, [...turned(w, front, 0.045, 0.0125), neckBand(kit, f, {top: 0.99, bottom: 0.86,
                ease: 0.026, off: 0.014, gap: 0.5, cols: 18})]);
            w.part(LINEN, neckBand(kit, f, {top: 1.09, bottom: 0.97, ease: 0.008, off: 0, gap: 0.09, cols: 20}));
            if (o.tie !== false) {
                w.part(silk, [neckBand(kit, f, {top: 1.05, bottom: 0.89, ease: 0.014, off: 0.004, cols: 20}),
                    ...bowTie(kit, f, 0.05), pressed(kit, [[-0.03, f.half * 0.94], [0.03, f.half * 0.94],
                        [0.036, f.half * 0.8], [0.004, f.half * 0.54], [-0.004, f.half * 0.54], [-0.036, f.half * 0.8]],
                    0.005, 0.006, false, true)]);
            }
            w.add(w.metal('#c9a050', 0.6, 0.35), row(w, 0, [0.34, 0.22, 0.1], 0.006));
            const dark = w.metal(mix(coat, '#000000', 0.55), 0.1, 0.35);
            w.add(dark, [...row(w, -0.022, [-0.16, -0.27], 0.01), ...buttons(kit, [[-0.035, -f.half * 0.27],
                [0.035, -f.half * 0.27]], 0.01, true)]);
            const sleeve = w.cloth(coat);
            const trousers = w.cloth('#a39c8e');
            const shoes = w.shoes('#111113', '', 0.22);
            return w.done({
                hips: trousers,
                arms: w.sleeves('long', sleeve, w.cloth(facing)),
                legs: w.legwear('trousers', trousers),
                // The trousers go on over the instep, held by the strap under the shoe.
                shoe: Object.assign(shoes, {collar: trousers}),
                shoegeometry: footwear(kit, {width: 0.95, height: 0.9, sole: 0.7, collar: 0.05}),
                // Its skirts fall nearly straight and stand open in front.
                cloth: skirts(w, coat, {length: 0.5, flare: 0.045, opening: 0.26, pleats: 4, gathered: true, segments: 44,
                    gap: 0.013}),
            });
        },
        // Borrowed coat: an old dark frock coat, too short in the sleeves, open over today's hoodie (in the person's
        // colour) and trousers (in the accent colour), with trainers.
        borrowedcoat: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const [coat, top] = ['#24232a', o.colour];
            const [rib, facing] = [mix(top, '#000000', 0.15), mix(coat, '#000000', 0.3)];
            const front = {low: -0.33, wide: 0.62, least: 0.4};
            w.paint((p) => {
                coatPaint(p, coat, 14);
                p.poly(underCoat(front), top);
                p.rect(0.44, 0.06, 0.12, 0.32, mix(top, '#000000', 0.12));
            });
            w.raised(coatBody(w, front));
            w.part(facing, turned(w, front, 0.045, 0.0125));
            // The hoodie's hood over the coat's collar, and its strings.
            w.part(mix(top, '#000000', 0.08), layer(kit, f.half, {from: -0.95, to: 0.95, t0: 0.3, t1: 0.95, cols: 14, rows: 10,
                off: (t, phi) => 0.016 + 0.045 * Math.pow(Math.sin(Math.PI * (t - 0.3) / 0.65), 0.7) *
                    Math.cos(phi / 0.95 * Math.PI / 2)}));
            w.part(rib, neckBand(kit, f, {top: 1.03, bottom: 0.84, ease: 0.018, off: 0.03, gap: 0.32, bulge: 0.02, rows: 4,
                cols: 24}));
            w.part('#f2f2f0', [-1, 1].map((s) => cord(kit, [0.9, 0.72, 0.55].map((t) => castOut(kit, [s * 0.03, f.half * t, 0],
                [0, 0, -1], 0.012)), 0.004, 8)));
            const [trousers, sleeve] = [w.cloth(o.accent), w.cloth(coat)];
            return w.done({
                hips: trousers,
                arms: w.sleeves('long', sleeve, w.cloth(rib)),
                legs: w.legwear('trousers', trousers),
                shoe: w.shoes('#2a2c30', '#f2f2f0', 0.6),
                cloth: skirts(w, coat, {length: 0.47, flare: 0.045, opening: 0.42, pleats: 4, gathered: true, segments: 40,
                    gap: 0.013}),
            });
        },
        // Laboratory apron: a scientist of about 1890: a dark frock coat under a long white apron with a bib, tied behind,
        // a stiff white collar and a tie in the accent colour.
        labapron: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const coat = o.colour;
            const [white, fold] = ['#eeece4', '#cfccc1'];
            w.paint((p) => {
                coatPaint(p, coat, 14);
                p.poly([[0.42, 1], [0.58, 1], [0.566, 0.88], [0.52, 0.36], [0.48, 0.36], [0.434, 0.88]], LINEN);
            });
            w.part(mix(coat, '#000000', 0.25), turned(w, {low: 0.3, wide: 0.42, least: 0.08}, 0.036, 0.003));
            w.part(LINEN, [neckBand(kit, f, {top: 1.07, bottom: 0.94, ease: 0.008, off: 0.004, gap: 0.04, cols: 20})]);
            w.part(mix(o.accent, '#ffffff', 0.06), ownTie(o, () => tieShape(kit, f, 0.42, 0.018)));
            w.part(white, [
                layer(kit, f.half, {from: FRONT - 0.78, to: FRONT + 0.78, t0: -0.36, t1: 0.5, off: 0.018, cols: 16,
                    rows: 8}),
                waistBand(kit, f, -0.3, 0.03, 0.024),
                // Its straps go over the shoulders to the band behind.
                ...[-1, 1].map((s) => shoulderStrap(w, s * f.radius * 0.58, [[FRONT - s * 0.7, 0.48], [s * 0.3, -0.3]],
                    0.017, 0.024)),
                ...[-1, 1].map((s) => pressed(kit, [[0, -f.half * 0.3], [s * 0.05, -f.half * 0.2], [s * 0.066,
                    -f.half * 0.3],
                    [s * 0.05, -f.half * 0.39]], 0.008, 0.026, true)),
            ]);
            w.part(fold, [
                pressed(kit, [[-f.radius * 0.6, f.half * 0.5], [f.radius * 0.6, f.half * 0.5], [f.radius * 0.6,
                    f.half * 0.465],
                    [-f.radius * 0.6, f.half * 0.465]], 0.003, 0.0175, false, true),
                stick(kit, new kit.THREE.SphereGeometry(0.013, 8, 6), 0, -f.half * 0.3, 0.034, true),
            ]);
            const apron = belled(w, w.cloth(white), {top: -0.3, length: 0.66, flare: 0.09, arc: [-1.32, 1.32],
                segments: 26, gap: 0.02, over: 0.03, pleats: 7, gathered: true,
                // Rounded corners: square ones hung down beside the seat.
                hemline: (angle) => 1 - 0.4 * Math.pow(Math.max(0, Math.abs(angle) - 0.85) / 0.47, 2)});
            // The ends of its strings, down the back of the coat.
            const strings = belled(w, w.cloth(fold), {top: -0.3, length: 0.3, flare: 0.075,
                arc: [FRONT - 0.13, FRONT + 0.13], segments: 2, gap: 0.024, over: 0.03});
            const trousers = w.cloth('#34343a');
            return w.done({
                hips: trousers,
                arms: w.sleeves('long', w.cloth(coat), w.cloth(LINEN)),
                legs: w.legwear('trousers', trousers),
                shoe: w.shoes('#111113', '', 0.25),
                cloth: layered(kit, [skirts(w, coat, {length: 0.5, flare: 0.075, arc: [1.2, TAU - 1.2],
                    pleats: 7, gathered: true, segments: 32}), apron, strings]),
            });
        },
        // Old uniform: a porter or a caretaker of about 1890: a long coat with a standing collar, two rows of brass
        // buttons, piping in the accent colour, and a leather belt with a ring of keys.
        olduniform: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const [coat, piping] = [o.colour, o.accent];
            w.paint((p) => {
                coatPaint(p, coat, 8, 0.056);
                p.line([[0.578, 0.88], [0.594, 0.7], [0.578, 0.3], [0.56, -0.08], [0.556, -0.31]], piping, 4);
                // Piping down the front edge of the skirts, and round their hem.
                p.line([[0.056, skirtHeight(0)], [0.056, skirtHeight(1)]], piping, 4);
                p.line([[0, skirtHeight(0.05)], [1, skirtHeight(0.05)]], piping, 2);
            });
            w.part(coat, neckBand(kit, f, {top: 1.05, bottom: 0.9, ease: 0.01, off: 0.006, gap: 0.02, cols: 24}));
            const edging = new kit.THREE.TorusGeometry(ringRadius(kit, f, 0.011, 0.0035), 0.0035, 5, 28);
            edging.rotateX(Math.PI / 2);
            edging.scale(1, 1, ringSquash(kit, edging, 0.96));
            edging.translate(0, f.half * 1.05, 0);
            w.part(piping, [edging, ...onShoulders(kit, f, {from: 0.55, to: 0.86, wide: 0.046, low: 0, high: 0.007})]);
            w.part(mix(coat, '#000000', 0.12), onShoulders(kit, f, {from: 0.56, to: 0.85, wide: 0.036, low: 0.004,
                high: 0.01}));
            w.part('#3a2415', waistBand(kit, f, -0.3, 0.042, 0.016));
            const brass = w.metal('#c79a3c', 0.7, 0.3);
            const rows = [0.68, 0.49, 0.3, 0.11, -0.08];
            w.add(brass, [-1, 1].flatMap((s) => buttons(kit, rows.map((t, k) => [s * f.radius * (0.42 - k * 0.045),
                f.half * t]), 0.011)));
            const buckle = new kit.THREE.TorusGeometry(0.026, 0.005, 4, 4);
            buckle.rotateZ(Math.PI / 4);
            const x = f.radius * 0.62;
            const ring = new kit.THREE.TorusGeometry(0.03, 0.0035, 5, 16);
            w.add(brass, [stick(kit, buckle, 0, -f.half * 0.3, 0.02), stick(kit, ring, x, -f.half * 0.3 - 0.042, 0.034)]);
            // Three keys on the ring, fanned out.
            const steel = w.metal('#8d8f94', 0.7, 0.35);
            [-0.4, 0, 0.4].forEach((turn, k) => {
                const key = [new kit.THREE.BoxGeometry(0.008, 0.065, 0.005), new kit.THREE.BoxGeometry(0.02, 0.016, 0.005)];
                key[0].translate(0, -0.034, 0);
                key[1].translate(0.008, -0.06, 0);
                w.add(steel, key.map((g) => stick(kit, g.rotateZ(turn), x, -f.half * 0.3 - 0.066, 0.034 + k * 0.004)));
            });
            const trousers = w.cloth(mix(coat, '#000000', 0.25));
            return w.done({
                hips: trousers,
                arms: w.sleeves('long', w.cloth(coat), w.cloth(mix(coat, '#000000', 0.3))),
                legs: w.legwear('trousers', trousers),
                shoe: w.shoes('#141416', '', 0.25),
                shoegeometry: footwear(kit, {width: 1.05, height: 1.05, sole: 1.3}),
                cloth: skirts(w, coat, {length: 0.56, flare: 0.08}),
            });
        },
        // Tweed overcoat: a heavy woollen coat of about 1890 to the calf, with wide lapels and big buttons, and a knitted
        // scarf in the accent colour.
        overcoat: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const wool = mix(o.colour, '#5a4632', 0.1);
            const [dark, edge] = [mix(wool, '#000000', 0.2), mix(wool, '#000000', 0.45)];
            w.paint((p) => {
                coatPaint(p, wool, 6, 0.03);
                tweed(p, wool);
                p.line([[0.53, 0.5], [0.53, -0.32]], edge, 2.5);
                // Big flapped pockets on the skirts.
                [0.13, 0.74].forEach((u) => {
                    p.rect(u, skirtHeight(0.86), 0.13, 0.055, dark);
                    p.line([[u, skirtHeight(0.86) - 0.055], [u + 0.13, skirtHeight(0.86) - 0.055]], edge, 2.5);
                });
            });
            w.part(dark, [...turned(w, {low: 0.28, wide: 0.24, least: 0.02}, 0.075, 0.006), neckBand(kit, f, {top: 0.98,
                bottom: 0.84,
                ease: 0.026,
                off: 0.016, gap: 0.5, cols: 18})]);
            knitScarf(w, o.accent, [13, 9]);
            w.add(w.metal('#2e2118', 0.1, 0.4), [-1, 1].flatMap((s) => row(w, s * f.radius * 0.4, [0.22, 0, -0.22],
                0.016)));
            const sleeve = w.fabric(1, wool);
            const trousers = w.cloth('#38342f');
            return w.done({
                hips: trousers,
                arms: w.sleeves('long', sleeve, w.cloth(dark)),
                legs: w.legwear('trousers', trousers),
                shoe: w.shoes('#2c1c12', '#15110d', 0.4),
                shoegeometry: footwear(kit, {width: 1.06, height: 1.08, sole: 1.4, collar: 0.05}),
                cloth: skirts(w, wool, {length: 0.64, flare: 0.1}),
            });
        },
        // Long coat: a plain coat of today to the calf, worn open over plain clothes in the accent colour, with narrow
        // lapels and many small pockets inside, seen along its open edges.
        longcoat: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const [coat, under] = [o.colour, o.accent];
            const front = {low: -0.33, wide: 0.4, least: 0.32};
            const [lining, pocket] = [mix(coat, '#b9b4a8', 0.16), mix(coat, '#b9b4a8', 0.26)];
            const dark = mix(coat, '#000000', 0.55);
            /**
             * A small pocket with its opening and its stitches.
             *
             * @param {Object} p The painter.
             * @param {number} u Its left edge.
             * @param {number} t Its top.
             * @param {number} wide Its width (u).
             * @param {number} high Its height (t).
             */
            const small = (p, u, t, wide, high) => {
                p.rect(u, t, wide, high, pocket);
                p.line([[u, t], [u + wide, t]], dark, 3);
            };
            w.paint((p) => {
                coatPaint(p, coat, 6);
                p.poly(underCoat(front), under);
                p.line([[0.5, 0.9], [0.5, -0.31]], mix(under, '#ffffff', 0.16), 2);
                // The lining turned out along the open edges, on the body and on the skirts.
                [-1, 1].forEach((s) => {
                    const at = (points) => points.map(([u, t]) => [0.5 + s * u, t]);
                    p.poly(at([[0.055, 0.62], [0.05, -0.32], [0.106, -0.32], [0.104, 0.1], [0.09, 0.36]]), lining);
                    p.line(at([[0.055, 0.62], [0.09, 0.36], [0.104, 0.1], [0.106, -0.32]]), dark, 2);
                });
                [0.24, 0.06, -0.12].forEach((t) => [0.404, 0.559].forEach((u) => small(p, u, t, 0.037, 0.1)));
                [0, 0.931].forEach((u) => p.rect(u, skirtHeight(1), 0.069, 0.64, lining));
                [0.069, 0.931].forEach((u) => p.line([[u, skirtHeight(0)], [u, skirtHeight(1)]], dark, 2));
                [0.93, 0.75, 0.57, 0.39, 0.21].forEach((share) => [0.012, 0.946].forEach((u) => small(p, u,
                    skirtHeight(share), 0.042, 0.05)));
            });
            w.raised(coatBody(w, front));
            w.part(mix(coat, '#000000', 0.22), turned(w, Object.assign({}, front, {low: 0.05}), 0.03, 0.0125));
            w.part(mix(coat, '#000000', 0.22), neckBand(kit, f, {top: 0.99, bottom: 0.86, ease: 0.02, off: 0.014, gap: 0.5,
                cols: 18}));
            w.part(mix(under, '#000000', 0.12), neckBand(kit, f, {top: 0.985, bottom: 0.92, ease: 0.008, off: 0.004,
                cols: 20}));
            const trousers = w.cloth(mix(under, '#15161a', 0.45));
            return w.done({
                hips: trousers,
                arms: w.sleeves('long', w.cloth(coat), w.cloth(mix(coat, '#000000', 0.15))),
                legs: w.legwear('trousers', trousers),
                shoe: w.shoes('#1b1a1a', '#0e0e0f', 0.45),
                shoegeometry: footwear(kit, {width: 1.04, height: 1.05, sole: 1.4, collar: 0.05}),
                cloth: skirts(w, coat, {length: 0.64, flare: 0.08, opening: 0.32, gap: 0.013}),
            });
        },
        // Coat of about 1940: a wool coat to below the knee, buttoned up and belted, with square shoulders, a knitted scarf
        // and knitted cuffs in the accent colour, a canvas satchel across the chest, stockings and laced shoes.
        coat1940: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const wool = mix(o.colour, '#5a4632', 0.08);
            const [dark, canvas, web] = [mix(wool, '#000000', 0.25), '#9a8760', '#7b6a48'];
            w.paint((p) => {
                coatPaint(p, wool, 8, 0.03);
                p.line([[0.53, 0.8], [0.53, -0.32]], mix(wool, '#000000', 0.45), 2.5);
            });
            w.part(wool, onShoulders(kit, f, {from: 0.46, to: 0.84, wide: 0.1, low: -0.004, high: 0.009}));
            w.part(dark, [...turned(w, {low: 0.48, wide: 0.24, least: 0.02}, 0.06, 0.006), waistBand(kit, f, -0.3, 0.04,
                0.022)]);
            knitScarf(w, o.accent, [8, 5]);
            const horn = w.metal('#2b2019', 0.1, 0.4);
            const buckle = new kit.THREE.TorusGeometry(0.026, 0.005, 4, 4);
            buckle.rotateZ(Math.PI / 4);
            w.add(horn, [...row(w, 0, [0.38, 0.16, -0.06], 0.012), stick(kit, buckle, 0, -f.half * 0.3, 0.026)]);
            // The satchel at the left hip, its strap over the right shoulder.
            const low = -f.half * 0.36;
            const x = -kit.torsoRadius(low) * Math.sin(1.0);
            w.part(web, [shoulderStrap(w, f.radius * 0.46, [[FRONT + 0.95, -0.2], [-1.95, -0.2]], 0.018, 0.03),
                stick(kit, new kit.THREE.BoxGeometry(0.19, 0.075, 0.066), x, low + 0.036, 0.066)]);
            w.part(canvas, stick(kit, new kit.THREE.BoxGeometry(0.18, 0.14, 0.058), x, low, 0.066));
            w.part('#4a3018', [-0.05, 0.05].map((d) => {
                const tab = new kit.THREE.BoxGeometry(0.014, 0.05, 0.07);
                tab.translate(d, 0, 0);
                return stick(kit, tab, x, low, 0.066);
            }));
            return w.done({
                hips: w.cloth(dark),
                arms: w.sleeves('long', w.cloth(wool, 0.9), w.cloth(o.accent, 0.95)),
                legs: w.legwear('bare', w.cloth('#7d6a5a')),
                shoe: w.shoes('#4a2c1a', '#c9b48c', 0.4),
                shoegeometry: lacedShoes(kit),
                cloth: skirts(w, wool, {length: 0.52, flare: 0.09}),
            });
        },
    };
};
