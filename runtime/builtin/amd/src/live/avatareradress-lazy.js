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
 * long dresses.
 *
 * @module     vrroomruntime_builtin/live/avatareradress-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** The skirt and the apron in the torso's picture, below what the torso shows (the texture's v). */
const CLOTHS = Object.freeze({skirt: {v0: 0.02, v1: 0.17}, apron: {v0: 0.19, v1: 0.34}});

/** The lace of the evening dress. */
const LACE = '#f3ead6';

/**
 * How light a colour is.
 *
 * @param {string} colour '#rrggbb'
 * @returns {number} 0 (black) to 1 (white)
 */
const lightness = (colour) => [[1, 0.3], [3, 0.59], [5, 0.11]].reduce((sum, [at, share]) =>
    sum + parseInt(colour.slice(at, at + 2), 16) / 255 * share, 0);

/**
 * The shades of a cloth: a dark one is lifted a little and its folds are drawn with light, a light one's with shadow.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {string} colour '#rrggbb'
 * @returns {Object} {base, dark, light, seam, line (a softer seam)} '#rrggbb' each
 */
const shades = (tools, colour) => {
    const {mix} = tools;
    const dim = Math.max(0, 1 - lightness(colour) / 0.3);
    const base = mix(colour, '#8a8fa0', 0.12 * dim);
    const pale = Math.max(0, (lightness(colour) - 0.5) * 2);
    const seam = dim > 0.3 ? mix(base, '#ffffff', 0.3) : mix(base, '#1c1614', 0.35);
    return {base: base, dark: mix(base, '#1c1614', 0.2 + 0.24 * dim - 0.09 * pale), light: mix(base, '#ffffff', 0.13),
        seam: seam, line: mix(base, seam, 0.55)};
};

/**
 * How a hanging cloth is painted.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} tone shades() of its colour.
 * @param {number} folds How many.
 * @param {number} hem The share of its height the hem's line is at.
 * @returns {Object} {tone, folds, hem, half, deep (a fold's edge and its middle), edge (the hem's line)}
 */
const clothLook = (tools, tone, folds, hem) => ({tone: tone, folds: folds, hem: hem,
    half: tools.mix(tone.base, tone.dark, 0.4), deep: tools.mix(tone.base, tone.dark, 0.75),
    edge: tools.mix(tone.base, tone.line, 0.6)});

/**
 * Paint a hanging cloth in its part of the picture: soft folds, wider towards the hem, and a line above the hem.
 *
 * @param {Object} p Painter.
 * @param {Object} band {v0, v1} of CLOTHS.
 * @param {Object} look clothLook()
 */
const paintFolds = (p, band, look) => {
    const low = band.v0 * 2 - 1;
    const high = band.v1 * 2 - 1;
    p.band(low - 0.012, high + 0.012, look.tone.base);
    for (let k = 0; k < look.folds; k++) {
        // Uneven, the same every time.
        const u = (k + 0.5 + 0.3 * Math.sin(k * 2.4)) / look.folds;
        const wide = 0.3 / look.folds;
        const end = high - (high - low) * (0.12 + 0.12 * Math.sin(k * 1.9));
        // (Two tones, so a fold has no hard edge.)
        p.poly([[u, end], [u + wide, low - 0.01], [u - wide, low - 0.01]], look.half);
        p.poly([[u, end - 0.03], [u + wide * 0.55, low - 0.01], [u - wide * 0.55, low - 0.01]], look.deep);
        p.line([[u + wide * 0.2, end], [u + wide * 1.3, low + (high - low) * (look.hem + 0.05)]], look.tone.light, 2);
    }
    const at = low + (high - low) * look.hem;
    p.line([[0, at], [1, at]], look.edge, 1);
};

/**
 * A skirt that stands out from the waist all round (over petticoats): a hanging cloth, widened on foot. The cloth's own
 * flare is lost where it lies out over the legs, in front and at the sides.
 *
 * @param {Object} skirt hangingCloth(), closed all round.
 * @param {Object} shape {columns (the skirt's segments), flare (m wider at the hem), round (m further out below the waist: a
 *     bell), pleats (count), deep (m, the pleats at the hem)}
 * @returns {Object} {mesh, update(state)}
 */
const wide = (skirt, shape) => ({
    mesh: skirt.mesh,
    /**
     * Shape it for this frame.
     *
     * @param {Object} state As hangingCloth's update().
     */
    update(state) {
        skirt.update(state);
        const seated = state.seat ? state.seat.weight : 0;
        const share = 1 - seated;
        const {position, uv} = skirt.mesh.geometry.attributes;
        // Seated it spreads below the lap, in front and at the sides.
        const lap = seated > 0 ? state.seat.top - state.centre[1] + 0.06 : 0;
        for (let k = 0; k < position.count; k++) {
            const angle = uv.getX(k) * Math.PI * 2;
            const down = 1 - uv.getY(k);
            const below = seated > 0 ? Math.max(0, Math.min(1, (lap - position.getY(k)) / 0.45)) : 0;
            const spread = seated * below * (0.5 + 0.5 * Math.cos(angle)) *
                (shape.flare * 0.6 + shape.deep * Math.cos(angle * shape.pleats));
            const out = spread + share * (shape.flare * down + shape.round * Math.sin(Math.PI * Math.pow(down, 0.6)) +
                shape.deep * down * Math.cos(angle * shape.pleats));
            position.setX(k, position.getX(k) - Math.sin(angle) * out);
            position.setZ(k, position.getZ(k) - Math.cos(angle) * out);
        }
        // Its two edges meet in front: no slit between them.
        for (let a = 0; a < position.count; a += shape.columns + 1) {
            const b = a + shape.columns;
            position.setXYZ(b, position.getX(a), position.getY(a), position.getZ(a));
        }
        skirt.mesh.geometry.computeVertexNormals();
    },
});

/**
 * Cloth lying on a skirt (an apron, a shawl's point): it takes the skirt's own shape there, a little further out, so no
 * pose brings the skirt through it.
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} skirt The cloth under it (hangingCloth(), closed all round), shaped before it.
 * @param {Object} material Its material.
 * @param {Object} spec {columns (of the skirt, in all), middle (the column its middle is on: 0 the front), side
 *     (columns it covers each side of it), rings (of the skirt it covers), off (m), depth (optional: share of its rings it
 *     reaches down, by the place across it, -1 to 1)}
 * @returns {Object} {mesh, update(state)}
 */
const clothOver = (kit, skirt, material, spec) => {
    const THREE = kit.THREE;
    const across = spec.side * 2 + 1;
    const count = across * (spec.rings + 1);
    const uvs = new Float32Array(count * 2);
    const index = [];
    for (let k = 0; k < count; k++) {
        const i = k % across;
        const r = Math.floor(k / across);
        uvs[k * 2] = i / (across - 1);
        uvs[k * 2 + 1] = 1 - r / spec.rings;
        if (r < spec.rings && i < across - 1) {
            index.push(k, k + across, k + 1, k + 1, k + across, k + across + 1);
        }
    }
    const geometry = kit.bg(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'costumecloth';
    mesh.frustumCulled = false;
    return {
        mesh: mesh,
        /** Lay it on the skirt as the skirt is now. */
        update() {
            const {position, normal} = skirt.mesh.geometry.attributes;
            const to = geometry.attributes.position;
            for (let k = 0; k < count; k++) {
                const i = k % across;
                const share = spec.depth ? spec.depth(i / spec.side - 1) : 1;
                const down = Math.floor(k / across) * share;
                const ring = Math.min(spec.rings - 1, Math.floor(down));
                const part = down - ring;
                const upper = ring * (spec.columns + 1) + (spec.middle + i - spec.side + spec.columns) % spec.columns;
                const lower = upper + spec.columns + 1;
                // Its sides lie closer to the skirt.
                const off = i === 0 || i === across - 1 ? spec.off * 0.5 : spec.off;
                const at = ['getX', 'getY', 'getZ'].map((get) => (position[get](upper) + normal[get](upper) * off) *
                    (1 - part) + (position[get](lower) + normal[get](lower) * off) * part);
                to.setXYZ(k, at[0], at[1], at[2]);
            }
            to.needsUpdate = true;
            geometry.computeVertexNormals();
            mesh.position.copy(skirt.mesh.position);
            mesh.rotation.copy(skirt.mesh.rotation);
        },
    };
};

/**
 * The bodice running out over the skirt's top edge, so no gap shows between them.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} kit The avatar's kit.
 * @param {Object} f sizes() of the body.
 * @param {number} low Its lower edge (t).
 * @param {number} off How far out that is (m).
 * @returns {Object} THREE.BufferGeometry
 */
const overWaist = (tools, kit, f, low, off) => tools.layer(kit, f.half, {from: 0, to: tools.TAU, t0: low, t1: low + 0.1,
    cols: 28, rows: 2, off: (t) => 0.002 + (off - 0.002) * Math.pow(Math.max(0, 1 - (t - low) / 0.1), 1.5)});

/**
 * Ankle boots with a row of small buttons up the outer side (made with the sole: they take its colour).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} tools The wardrobe's own tools.
 * @returns {Object} Geometries {upper, collar, sole}
 */
const buttonedBoots = (kit, tools) => {
    const {footwear, join, FOOT} = tools;
    const made = footwear(kit, {width: 1, height: 1.05, sole: 1.2, collar: 0.1});
    const dots = [-1, 1].flatMap((side) => [0.05, 0.072, 0.094].map((y) => {
        const dot = new kit.THREE.SphereGeometry(0.005, 6, 4);
        dot.translate(side * FOOT.width * 0.8, y - FOOT.ankle + 0.02, -FOOT.width * 0.5);
        return dot;
    }));
    const sole = join(kit, [made.sole.clone(), ...dots]);
    sole.userData.costume = true;
    return {upper: made.upper, collar: made.collar, sole: sole};
};

/**
 * The makers of these costumes.
 *
 * @param {Object} tools The wardrobe's own tools (TOOLS).
 * @returns {Object} Costume id => (kit, options) => dressing
 */
export const dresses = (tools) => ({
    // Working dress (about 1880-1900): a long everyday wool dress in the person's colour, with a small high collar, a close
    // buttoned bodice and the sleeves pushed up, a long apron in the accent colour tied at the back, dark buttoned boots.
    workdress: (kit, o) => {
        const {workshop, hangingCloth, layered, layer, neckBand, waistBand, buttons, pressed, mix, TAU} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const wool = shades(tools, mix(o.colour, '#5a4632', 0.08));
        const linen = shades(tools, o.accent);
        w.paint((p) => {
            p.fill(wool.base);
            p.shade(0.1);
            // The bodice's seams: two darts each side in front, two at the back, and the edge it buttons along.
            [[0.43, 0.38, 0.455], [0.37, 0.3, 0.41], [0.06, 0.12, 0.04]].forEach(([low, high, waist]) =>
                p.line(Array.from({length: 13}, (_, k) => {
                    const g = k / 12;
                    return [high * (1 - g) * (1 - g) + 2 * low * g * (1 - g) + waist * g * g, 0.72 - 1.02 * g];
                }), wool.line, 2, true));
            p.line([[0.482, 0.95], [0.482, -0.32]], wool.line, 2);
            p.line([[0.518, 0.95], [0.518, -0.32]], wool.dark, 2);
            // Small gathers above the waist.
            for (let k = -4; k <= 4; k++) {
                p.line([[0.5 + k * 0.022, -0.3], [0.5 + k * 0.027, -0.12]], k % 2 ? wool.dark : wool.light, 2);
            }
            paintFolds(p, CLOTHS.apron, clothLook(tools, linen, 9, 0.07));
            paintFolds(p, CLOTHS.skirt, clothLook(tools, wool, 22, 0.05));
            // The apron's ties hang down the back.
            const [low, high] = [CLOTHS.skirt.v0 * 2 - 1, CLOTHS.skirt.v1 * 2 - 1];
            [[0.016, 0.55], [0.984, 0.62]].forEach(([u, drop]) => p.line([[u < 0.5 ? 0.004 : 0.996, high],
                [u, high - (high - low) * drop]], linen.base, 7));
        });
        w.part(wool.base, neckBand(kit, f, {top: 1.07, bottom: 0.95, ease: 0.008, off: 0.004, gap: 0, rows: 2,
            cols: 22}));
        w.part(wool.seam, neckBand(kit, f, {top: 1.085, bottom: 1.055, ease: 0.01, off: 0.03, gap: 0, rows: 1,
            cols: 22}));
        w.part(wool.seam, buttons(kit, Array.from({length: 9}, (_, k) => [0, f.half * (0.86 - k * 0.12)]), 0.0075));
        w.raised(overWaist(tools, kit, f, -0.275, 0.013));
        // The apron's waistband, over the skirt's own, and its bow at the back.
        w.part(linen.base, [waistBand(kit, f, -0.29, 0.042, 0.016), ...[-1, 1].map((s) => pressed(kit, [[0, f.half * -0.27],
            [s * 0.05, f.half * -0.2], [s * 0.062, f.half * -0.29], [s * 0.045, f.half * -0.37], [0, f.half * -0.31]],
        0.008, 0.018, true, true))]);
        w.part(linen.dark, layer(kit, f.half, {from: -0.07, to: 0.07, t0: -0.33, t1: -0.25, off: 0.029, cols: 3, rows: 2}));
        const skirt = wide(hangingCloth(kit, w.fabric(1, wool.base, 0.5, CLOTHS.skirt), {top: -0.3, length: 0.84, flare: 0,
            gap: 0.004, over: 0.012, opening: 0, pleats: 0, segments: 52}),
        {columns: 52, flare: 0.12, round: 0.012, pleats: 13, deep: 0.01});
        const boot = w.metal('#26211f', 0.05, 0.45);
        return w.done({
            // The sleeves' ends are turned up: the wool's lighter wrong side.
            arms: Object.assign(w.sleeves('rolled', w.cloth(wool.base)), {elbow: w.cloth(mix(wool.base, '#d8d2c8', 0.09))}),
            legs: w.legwear('bare', w.cloth('#2b2729')),
            shoe: {shoe: boot, sole: w.metal('#6a5a4c', 0.1, 0.5), collar: boot},
            shoegeometry: buttonedBoots(kit, tools),
            cloth: layered(kit, [skirt, clothOver(kit, skirt, w.fabric(1, linen.base, 0, CLOTHS.apron),
                {columns: 52, middle: 0, side: Math.round(52 * 1.15 / TAU), rings: 12, off: 0.009})]),
        });
    },
    // Evening dress (about 1843): silk in the person's colour with a soft sheen, a wide neckline with a deep lace collar
    // round the shoulders, a close bodice pointed at the waist, half-length sleeves and a very full bell skirt
    // to the floor; a long light shawl in the accent colour across the back and over the elbows, its ends down the skirt.
    eveningdress: (kit, o) => {
        const {workshop, hangingCloth, layered, layer, stick, footwear, mix, TAU} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const silk = shades(tools, o.colour);
        const shawl = shades(tools, o.accent);
        const neckline = (phi) => 0.79 + 0.06 * Math.cos(phi * 2) * (Math.cos(phi) < 0 ? -1.4 : -0.6);
        const scallop = (phi) => neckline(phi) - 0.25 - 0.022 * Math.abs(Math.sin(phi * 11));
        // The shawl's upper edge, by the angle from the back: low across the back from elbow to elbow, and down to the waist
        // in front of the arms, where its ends hang on the skirt.
        const away = (phi) => Math.abs(phi > Math.PI ? phi - TAU : phi);
        const top = (phi) => {
            const g = Math.max(0, Math.min(1, (away(phi) - 1.5) / 0.85));
            return 0.26 - 0.06 * Math.cos(away(phi) * 2) - 0.42 * g * g * (3 - 2 * g);
        };
        const low = -0.34;
        w.paint((p) => {
            p.fill(silk.base);
            p.shade(0.1);
            // The bodice's seams run together to the point.
            [0.47, 0.435, 0.39].forEach((u, k) => p.line([[u - 0.02 - k * 0.022, 0.55], [u, 0.05],
                [0.494 - k * 0.012, -0.33]], k % 2 ? silk.light : silk.line, 2, true));
            [0.03, 0.09].forEach((u) => p.line([[u * 1.7, 0.55], [u, -0.33]], silk.line, 2, true));
            p.columns(neckline, 1, o.skin);
            // The lace: rows of small holes, and a denser edge.
            p.columns((phi) => scallop(phi) - 0.02, neckline, LACE);
            for (let k = 0; k < 44; k++) {
                const phi = (k + 0.5) / 44 * TAU;
                [0.075, 0.135, 0.195].forEach((down, row) => p.oval((k + 0.5 * (row % 2) + 0.25) / 44, neckline(phi) - down,
                    0.0038, mix(LACE, silk.base, 0.28)));
            }
            p.line(Array.from({length: 65}, (_, k) => [k / 64, neckline(k / 64 * TAU) - 0.025]),
                mix(LACE, '#8a7550', 0.3), 2);
            // The shawl, its folds from elbow to elbow, and a woven edging.
            p.columns((phi) => (away(phi) < 2.4 ? low : 2), top, shawl.base);
            for (let k = 1; k < 7; k++) {
                const fold = (d) => Array.from({length: 41}, (_, i) => {
                    const phi = (i / 20 - 1) * 2.2;
                    return [phi / TAU, top(phi) - (top(phi) - low) * (k + 0.5 * Math.sin(k * 2.4)) / 7 + d];
                });
                p.back((turn) => {
                    p.line(fold(0).map(([u, t]) => [u + turn, t]), shawl.dark, k % 3 ? 2 : 3.5);
                    p.line(fold(0.018).map(([u, t]) => [u + turn, t]), shawl.light, 2);
                });
            }
            p.columns((phi) => (away(phi) < 2.4 ? top(phi) - 0.04 : 2), (phi) => top(phi) - 0.018, shawl.seam);
            paintFolds(p, CLOTHS.apron, clothLook(tools, shawl, 5, 0.09));
            paintFolds(p, CLOTHS.skirt, clothLook(tools, silk, 20, 0.05));
        });
        w.top.roughness = 0.5;
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: scallop, t1: neckline, cols: 66, rows: 5,
            off: (t, phi) => 0.004 + 0.05 * Math.max(0, neckline(phi) - t)}));
        w.raised(layer(kit, f.half, {from: -2.38, to: 2.38, t0: low, t1: top, cols: 44, rows: 8,
            off: (t, phi) => 0.02 + 0.004 * Math.sin((top(phi) - t) * 18 + Math.abs(phi) * 4) *
                Math.min(1, (top(phi) - t) * 5)}));
        w.raised(overWaist(tools, kit, f, -0.32, 0.018));
        const brooch = new kit.THREE.SphereGeometry(0.013, 12, 6);
        brooch.scale(1, 1.25, 0.45);
        w.add(w.metal('#c9a24e', 0.7, 0.35), stick(kit, brooch, 0, f.half * (neckline(Math.PI) - 0.05), 0.01));
        const satin = w.fabric(1, silk.base, 0.5, CLOTHS.skirt);
        satin.roughness = 0.5;
        const sleeve = w.cloth(silk.base, 0.5);
        const wrap = w.fabric(1, shawl.base, 0, CLOTHS.apron);
        const skirt = wide(hangingCloth(kit, satin, {top: -0.3, length: 0.9, flare: 0, gap: 0.004, over: 0.012, opening: 0,
            pleats: 0, segments: 60}), {columns: 60, flare: 0.2, round: 0.06, pleats: 15, deep: 0.014});
        const over = (material, spec) => clothOver(kit, skirt, material, Object.assign({columns: 60}, spec));
        const point = (reach) => (x) => 0.12 + (reach - 0.12) * (1 - Math.abs(x));
        return w.done({
            // The shawl lies over the elbows.
            arms: Object.assign(w.sleeves('short', sleeve), {elbow: w.cloth(mix(shawl.base, '#000000', 0.09))}),
            legs: w.legwear('bare', w.cloth('#e9e2d6')),
            shoe: w.shoes(silk.dark, '', 0.4),
            shoegeometry: footwear(kit, {height: 0.72, sole: 0.8}),
            cloth: layered(kit, [skirt,
                // The bodice's point, piped.
                over(w.cloth(silk.seam), {middle: 0, side: 6, rings: 3, off: 0.012, depth: point(1)}),
                over(sleeve, {middle: 0, side: 6, rings: 3, off: 0.016, depth: point(0.88)}),
                // The shawl behind, and its two ends, each to a point on its inner side.
                over(wrap, {middle: 30, side: 13, rings: 7, off: 0.02, depth: point(1)}),
                ...[[7, -1], [53, 1]].map(([middle, inner]) => over(wrap, {middle: middle, side: 2, rings: 9, off: 0.02,
                    depth: (x) => 0.8 + 0.2 * inner * x}))]),
        });
    },
});
