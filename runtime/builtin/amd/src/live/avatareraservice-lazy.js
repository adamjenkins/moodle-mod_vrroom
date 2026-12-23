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
 * aprons and plain dresses.
 *
 * @module     vrroomruntime_builtin/live/avatareraservice-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** White linen. */
const LINEN = '#f3f0e8';

/** The colour of a fold in white cloth. */
const FOLD = '#8f8a80';

/** Two pieces of cloth in the torso's picture, below what the torso shows (v, bottom to top), as the Greek costumes'. */
const CLOTHS = Object.freeze({under: {v0: 0.055, v1: 0.17}, over: {v0: 0.19, v1: 0.32}});

/** The strip of the torso's picture that holds the sleeves' cut (px from its top, and its middle's v). */
const CUT = Object.freeze({top: 489, height: 12, v: (512 - 495) / 512});

/** The rings along a swept arm (avatarbody's armRings()): a sleeve's cut has a number for each. */
const ARM_RINGS = 23;

/** The thickest a cut may make a sleeve (m). */
const CUT_MOST = 0.05;

/**
 * How far each sleeve stands off the arm (m, from the shoulder's root to the hand; the elbow is about ring 9, the cuff
 * ends at ring 16): a little full with the shift's cuff puffed out at the elbow; full at a padded shoulder and again at
 * its hem; wide down to the gathers at the wrist.
 */
const CUTS = Object.freeze({
    shift: [0, 0, 0, 0.003, 0.006, 0.008, 0.008, 0.005, 0.013, 0.016, 0.014, 0],
    padded: [0, 0, 0.002, 0.008, 0.009, 0.007, 0.005, 0.005, 0.006, 0.007, 0.008, 0],
    gathered: [0, 0, 0, 0.004, 0.009, 0.013, 0.016, 0.018, 0.019, 0.02, 0.022, 0.024, 0.026, 0.026, 0.02, 0.003, 0.004, 0],
});

/** Columns round a skirt that carries another cloth. */
const COLUMNS = 40;

/**
 * A cloth over a skirt (an apron, a smock's lower half): the skirt's own points, moved out by its thickness, so that the
 * skirt never comes through it, standing, walking or seated.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} kit The avatar's kit.
 * @param {Object} under The skirt: hangingCloth() all round with COLUMNS segments.
 * @param {Object} material Its material (its picture runs once across it, the front in the middle).
 * @param {Object} spec {half (columns either side of the front middle; COLUMNS / 2 all round), rings (how many of the
 *     skirt's rings down it goes), off (m out from the skirt, a function of the share of the way down)}
 * @returns {Object} {mesh, update(state)}
 */
const overSkirt = (tools, kit, under, material, spec) => {
    const from = under.mesh.geometry.attributes;
    const cols = spec.half * 2;
    const all = COLUMNS + 1;
    const geometry = tools.grid(kit, cols, spec.rings, (a, b) => [a, -b, 0, a, 1 - b], () => [0, 0, 1]);
    const index = [];
    for (let r = 0; r < spec.rings; r++) {
        for (let i = 0; i < cols; i++) {
            const a = r * (cols + 1) + i;
            index.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
        }
    }
    geometry.setIndex(index);
    const mesh = new kit.THREE.Mesh(kit.bg(geometry), material);
    mesh.name = 'costumecloth';
    mesh.frustumCulled = false;
    const to = geometry.attributes.position;
    return {
        mesh: mesh,
        /**
         * Lie over the skirt as it is in this frame (the skirt is shaped first).
         */
        update() {
            for (let r = 0; r <= spec.rings; r++) {
                for (let i = 0; i <= cols; i++) {
                    const column = (i - spec.half + COLUMNS) % COLUMNS;
                    const k = r * all + column;
                    // The skirt's first and last columns are one line: its normal is the mean of the two.
                    const twin = column ? k : k + COLUMNS;
                    const n = [from.normal.getX(k) + from.normal.getX(twin), from.normal.getY(k) + from.normal.getY(twin),
                        from.normal.getZ(k) + from.normal.getZ(twin)];
                    const out = spec.off(r / spec.rings) / (Math.hypot(...n) || 1);
                    to.setXYZ(r * (cols + 1) + i, from.position.getX(k) + n[0] * out, from.position.getY(k) + n[1] * out,
                        from.position.getZ(k) + n[2] * out);
                }
            }
            to.needsUpdate = true;
            geometry.computeVertexNormals();
            mesh.position.copy(under.mesh.position);
            mesh.rotation.copy(under.mesh.rotation);
        },
    };
};

/**
 * A skirt that widens evenly to its hem on foot: hangingCloth() itself only flares where no leg holds it out, so from the
 * front it hangs as a tube.
 *
 * @param {Object} skirt hangingCloth() all round with COLUMNS segments.
 * @param {number} flare How much wider than the waist its hem is (m).
 * @returns {Object} {mesh, update(state)}
 */
const flared = (skirt, flare) => ({
    mesh: skirt.mesh,
    /**
     * Shape the skirt for this frame, then widen it.
     *
     * @param {Object} state As hangingCloth's update().
     */
    update(state) {
        skirt.update(state);
        const share = 1 - (state.seat ? state.seat.weight : 0);
        if (share <= 0) {
            return;
        }
        const p = skirt.mesh.geometry.attributes.position;
        const columns = COLUMNS + 1;
        const rings = p.count / columns - 1;
        let [x, z] = [0, 0];
        for (let i = 0; i < COLUMNS; i++) {
            x += p.getX(i) / COLUMNS;
            z += p.getZ(i) / COLUMNS;
        }
        for (let k = columns; k < p.count; k++) {
            const i = k % columns;
            const down = Math.floor(k / columns) / rings;
            const least = Math.hypot(p.getX(i) - x, p.getZ(i) - z) + flare * Math.pow(down, 0.9);
            const now = Math.hypot(p.getX(k) - x, p.getZ(k) - z);
            const wider = now < least ? 1 + (least / now - 1) * share : 1;
            p.setX(k, x + (p.getX(k) - x) * wider);
            p.setZ(k, z + (p.getZ(k) - z) * wider);
        }
        p.needsUpdate = true;
        skirt.mesh.geometry.computeVertexNormals();
    },
});

/**
 * A band round the waist that closes on to the bodice at its upper edge.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} kit The avatar's kit.
 * @param {number} half Half the body's height (m).
 * @param {number} t Its middle (half heights).
 * @param {number} height Its height (m).
 * @param {number} off Out from the surface (m).
 * @returns {Object} THREE.BufferGeometry
 */
const closedBand = (tools, kit, half, t, height, off) => {
    const reach = height / half / 2;
    return tools.layer(kit, half, {from: 0, to: tools.TAU, t0: t - reach, t1: t + reach, cols: 32, rows: 6,
        off: (at) => (at > t + reach * 0.9 ? 0.0005 : off)});
};

/**
 * Paint a piece of cloth with soft folds down it in its part of the picture.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} p Painter.
 * @param {Object} band {v0, v1} of CLOTHS.
 * @param {Object} look {colour, fold ('#rrggbb' each), folds (count), deep (how dark the folds are, 0..1), lit (how
 *     light beside them)}
 * @returns {Function} (share up the cloth, 0 its hem) → t
 */
const foldedCloth = (tools, p, band, look) => {
    const [low, high] = [band.v0 * 2 - 1, band.v1 * 2 - 1];
    p.band(low - 0.012, high + 0.012, look.colour);
    for (let k = 0; k < look.folds; k++) {
        // Uneven, the same every time.
        const u = (k + 0.5 + 0.3 * Math.sin(k * 2.4)) / look.folds;
        p.line([[u, low], [u, high]], tools.mix(look.colour, look.fold, look.deep * (1 + 0.4 * Math.sin(k * 1.7))), 3);
        p.line([[u + 0.008, low], [u + 0.008, high]], tools.mix(look.colour, '#ffffff', look.lit || 0.05), 2);
    }
    return (share) => low + (high - low) * share;
};

/**
 * A soft step from 0 to 1.
 *
 * @param {number} from Where it starts.
 * @param {number} to Where it ends.
 * @param {number} x The place.
 * @returns {number} 0..1
 */
const soft = (from, to, x) => {
    const k = Math.max(0, Math.min(1, (x - from) / (to - from)));
    return k * k * (3 - 2 * k);
};

/**
 * Paint a sleeve's cut in its strip of the picture, for sleeveCloth() (as the renaissance costumes').
 *
 * @param {Object} p Painter.
 * @param {number[]} cut One of CUTS.
 */
const paintCut = (p, cut) => {
    const width = p.X(1);
    const shade = p.ctx.createLinearGradient(0, 0, width, 0);
    for (let k = 0; k < ARM_RINGS; k++) {
        // The picture is read back as linear light, so it is written the other way about.
        const share = (cut[k] || 0) / CUT_MOST;
        const grey = Math.round(255 * (share > 0.0031308 ? 1.055 * Math.pow(share, 1 / 2.4) - 0.055 : share * 12.92));
        shade.addColorStop(k / (ARM_RINGS - 1), 'rgb(' + grey + ',' + grey + ',' + grey + ')');
    }
    p.ctx.fillStyle = shade;
    p.ctx.fillRect(0, CUT.top, width, CUT.height);
};

/**
 * A cut, ring by ring along the whole arm (m), for whoever draws the arm without its picture (avatarjoin-lazy).
 *
 * @param {number[]} cut One of CUTS.
 * @returns {number[]}
 */
const swell = (cut) => Array.from({length: ARM_RINGS}, (_, k) => cut[k] || 0);

/**
 * The cloth of a sleeve that stands off the arm by the cut in the picture (paintCut()): the arm itself, made thicker.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} w workshop(), painted.
 * @param {string} colour '#rrggbb'
 * @param {number[]} shape The cut that was painted, one of CUTS.
 * @returns {Object} MeshStandardMaterial
 */
const sleeveCloth = (tools, w, colour, shape) => {
    if (!w.map) {
        return w.cloth(colour);
    }
    const cut = w.kit.bt(w.map.clone());
    // Turned a quarter: along the arm is along the strip, and round the arm nothing changes.
    cut.rotation = Math.PI / 2;
    cut.repeat.set(1, 0);
    cut.offset.set(0, CUT.v);
    return tools.cloth(w.kit, colour, null, {displacementMap: cut, displacementScale: CUT_MOST,
        userData: {swell: swell(shape)}});
};

/**
 * Court shoes on a low heel: the plain shoe with its front let down, on a thin sole and a block under the heel.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} kit The avatar's kit.
 * @returns {Object} {upper, collar, sole} geometries for setShoe()
 */
const courtShoes = (tools, kit) => {
    const shoe = tools.footwear(kit, {width: 0.9, height: 0.66, sole: 1.5});
    shoe.sole.computeBoundingBox();
    const {min, max} = shoe.sole.boundingBox;
    const high = max.y - min.y;
    // How far the foot is let down at z (the toes at -Z).
    const drop = (z) => (high - 0.009) * soft(0.03, -0.075, z);
    const at = shoe.upper.attributes.position;
    for (let k = 0; k < at.count; k++) {
        at.setY(k, at.getY(k) - drop(at.getZ(k)));
    }
    shoe.upper.computeVertexNormals();
    // The sole from the side: along its top to the toe, and back along the ground, the arch and the heel's block.
    const top = Array.from({length: 17}, (_, k) => max.z + (min.z - max.z) * k / 16);
    const under = top.slice().reverse().map((z) => [z, z > 0.022 ? min.y : Math.max(min.y, max.y - drop(z) - 0.009)]);
    const side = new kit.THREE.Shape([...top.map((z) => [z, max.y - drop(z)]), ...under]
        .map(([z, y]) => new kit.THREE.Vector2(z, y)));
    const sole = new kit.THREE.ExtrudeGeometry(side, {depth: 2, bevelEnabled: false, steps: 1});
    const p = sole.attributes.position;
    const [middle, reach] = [(min.z + max.z) / 2, (max.z - min.z) / 2];
    for (let k = 0; k < p.count; k++) {
        const z = p.getX(k);
        const wide = max.x * Math.sqrt(Math.max(0.02, 1 - Math.pow((z - middle) / reach, 2)));
        p.setXYZ(k, (1 - p.getZ(k)) * wide, p.getY(k), z);
    }
    sole.computeVertexNormals();
    sole.userData.costume = true;
    return {upper: shoe.upper, collar: shoe.collar, sole: kit.bg(sole)};
};

/**
 * How far a lathe angle is from the front middle.
 *
 * @param {number} phi Lathe angle (π the front).
 * @param {number} turn A full turn.
 * @returns {number} 0 the front .. π the back
 */
const fromFront = (phi, turn) => Math.abs(((phi % turn) + turn) % turn - turn / 2);

/**
 * A tied bow at the back of the waist: two loops, a knot and two hanging ends.
 *
 * @param {Object} tools The wardrobe's own tools.
 * @param {Object} kit The avatar's kit.
 * @param {number} y Height from the body's centre (m).
 * @param {number} off Out from the surface (m).
 * @returns {Object[]} THREE.BufferGeometry each
 */
const backBow = (tools, kit, y, off) => {
    const list = [-1, 1].map((s) => {
        const loop = new kit.THREE.SphereGeometry(1, 10, 6);
        loop.scale(0.04, 0.021, 0.011);
        loop.rotateZ(s * 0.3);
        loop.translate(s * 0.035, 0.004, 0);
        return tools.stick(kit, loop, 0, y, off + 0.006, true);
    });
    [-1, 1].forEach((s) => {
        const end = new kit.THREE.BoxGeometry(0.02, 0.13, 0.004);
        end.rotateZ(s * 0.16);
        end.translate(s * 0.018, -0.066, 0);
        list.push(tools.stick(kit, end, 0, y, off + 0.012, true));
    });
    const knot = new kit.THREE.SphereGeometry(0.012, 8, 6);
    list.push(tools.stick(kit, knot, 0, y, off + 0.012, true));
    return list;
};

/**
 * The makers of these costumes.
 *
 * @param {Object} tools The wardrobe's own tools (TOOLS).
 * @returns {Object} Costume id => (kit, options) => dressing
 */
export const plainDresses = (tools) => ({
    // Housekeeper: a servant's plain dress of about 1684, laced at the front, with a white kerchief crossed at the neck,
    // sleeves rolled to the elbow over white shift cuffs, a full skirt to the ankle and a big white apron.
    housekeeper: (kit, o) => {
        const {workshop, hangingCloth, layered, layer, ribbon, onBody, footwear, mix, TAU} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const dress = mix(o.colour, '#5a4632', 0.15);
        const trim = mix(o.accent, '#5a4632', 0.15);
        const dark = mix(dress, '#000000', 0.28);
        // The kerchief: its upper edge round the neck, its lower one in a point at the front and at the back.
        const upper = (phi) => 0.955 - 0.17 * Math.pow(1 - soft(0, 0.62, fromFront(phi, TAU)), 1.4);
        const lower = (phi) => {
            const d = fromFront(phi, TAU);
            return d < 1.5 ? 0.24 + 0.36 * Math.pow(d / 1.5, 0.8) : 0.6 - 0.3 * Math.pow((d - 1.5) / (Math.PI - 1.5), 1.3);
        };
        w.paint((p) => {
            p.fill(dress);
            // The bodice: its seams, and the lacing over a paler piece.
            p.poly([[0.462, 0.5], [0.538, 0.5], [0.522, -0.34], [0.478, -0.34]], mix(dress, '#ffffff', 0.3));
            p.line([[0.462, 0.5], [0.478, -0.34]], dark, 3, true);
            p.line([[0.36, 0.5], [0.43, -0.34]], dark, 2, true);
            p.back((d) => p.line([[0.08 + d, 0.6], [0.04 + d, -0.34]], dark, 2).line([[d - 0.08, 0.6], [d - 0.04, -0.34]],
                dark, 2));
            p.shade(0.1);
            p.columns(lower, upper, LINEN);
            for (let k = 1; k < 5; k++) {
                const g = k / 5;
                p.line(Array.from({length: 65}, (_, i) => {
                    const phi = i / 64 * TAU;
                    return [i / 64, lower(phi) + (upper(phi) - lower(phi)) * g];
                }), mix(LINEN, FOLD, 0.2), 2);
            }
            p.columns(upper, 1, o.skin);
            const at = foldedCloth(tools, p, CLOTHS.under, {colour: dress, fold: '#000000', folds: 20, deep: 0.2});
            p.band(-1, at(0.3), trim);
            const hem = foldedCloth(tools, p, CLOTHS.over, {colour: LINEN, fold: FOLD, folds: 11, deep: 0.26});
            p.band(hem(0.06), hem(0.075), mix(LINEN, FOLD, 0.4));
            paintCut(p, CUTS.shift);
        });
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: lower, t1: upper, cols: 48, rows: 7,
            off: (t, phi) => 0.004 + 0.008 * soft(0, 0.12, upper(phi) - t)}));
        // The fold where its left half crosses the right one.
        w.part(mix(LINEN, FOLD, 0.35), ribbon(kit, f, onBody(kit, f, [[Math.PI + 0.13, 0.8], [Math.PI - 0.16, 0.36]], 0.0135,
            8), 0.006));
        const lace = [];
        for (let k = 0; k < 4; k++) {
            const [a, b] = [0.2 - k * 0.11, 0.09 - k * 0.11];
            [-1, 1].forEach((s) => lace.push(ribbon(kit, f, onBody(kit, f, [[Math.PI - s * 0.2, a], [Math.PI + s * 0.18, b]],
                0.004, 5), 0.008)));
        }
        w.part(trim, lace);
        w.part(LINEN, [closedBand(tools, kit, f.half, -0.29, 0.034, 0.017), ...backBow(tools, kit, -f.half * 0.29, 0.017)]);
        const skirt = flared(hangingCloth(kit, w.fabric(1, dress, 0.5, CLOTHS.under), {top: -0.29, length: 0.85, flare: 0.06,
            gap: 0.004, over: 0.012, opening: 0, pleats: 13, gathered: true, segments: COLUMNS, hemband: 0.5}), 0.17);
        return w.done({
            arms: Object.assign(w.sleeves('rolled', sleeveCloth(tools, w, dress, CUTS.shift)),
                {elbow: sleeveCloth(tools, w, LINEN, CUTS.shift)}),
            legs: w.legwear('bare', w.cloth('#d9d3c4')),
            shoe: w.shoes('#33261d', '#1f1712', 0.6),
            shoegeometry: footwear(kit, {height: 0.95}),
            cloth: layered(kit, [skirt, overSkirt(tools, kit, skirt, w.fabric(1, LINEN, 0, CLOTHS.over), {half: 11,
                rings: 12, off: (g) => 0.007 + 0.006 * g})]),
        });
    },
    // Day dress of about 1940: square shoulders, a small V neck with a flat collar, sleeves to the elbow, a narrow belt,
    // a skirt flaring gently to just below the knee and plain dark court shoes.
    dress1940: (kit, o) => {
        const {workshop, hangingCloth, layer, pressed, neckBand, buttons, stick, mix, TAU} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const base = o.colour;
        const dark = mix(base, '#000000', 0.28);
        const neck = (phi) => 0.66 + 0.3 * Math.min(1, fromFront(phi, TAU) / 0.42);
        w.paint((p) => {
            p.fill(base);
            // Gathers under the shoulders and over the belt, and the front's seam.
            [0.405, 0.42, 0.435].forEach((u) => p.line([[u, 0.6], [u + 0.004, 0.42]], dark, 2, true));
            [0.41, 0.43, 0.45].forEach((u) => p.line([[u, -0.28], [u - 0.004, -0.06]], dark, 2, true));
            p.back((d) => p.line([[d, 0.88], [d, -0.3]], dark, 2));
            p.line([[0.5, 0.66], [0.5, -0.3]], dark, 2);
            p.columns(neck, 1, o.skin);
            p.shade(0.1);
            foldedCloth(tools, p, CLOTHS.under, {colour: base, fold: '#000000', folds: 8, deep: 0.22});
            paintCut(p, CUTS.padded);
        });
        /**
         * One half of the flat collar, a little larger for its edging.
         *
         * @param {number} s The side (-1, 1).
         * @param {number} more How much larger (m).
         * @returns {number[][]} [x, y] corners
         */
        const collar = (s, more) => [[s * (0.045 - more * 0.2), f.half * 0.93], [s * (0.088 + more), f.half * 0.82],
            [s * (0.092 + more), f.half * 0.66 - more], [s * 0.045, f.half * 0.6 - more * 1.3],
            [s * 0.004, f.half * 0.6 - more * 0.4], [s * 0.004, f.half * 0.655], [s * 0.032, f.half * 0.82]];
        w.part(o.accent, [...[-1, 1].map((s) => pressed(kit, collar(s, 0.007), 0.003, 0.003, false, true)),
            closedBand(tools, kit, f.half, -0.265, 0.032, 0.014)]);
        w.part(mix(base, '#ffffff', 0.14), [...[-1, 1].map((s) => pressed(kit, collar(s, 0), 0.003, 0.006, false, true)),
            neckBand(kit, f, {top: 0.97, bottom: 0.89, ease: 0.012, off: 0.007, gap: 0.62, cols: 22})]);
        // The padded shoulders: a rise over the end of each, sunk into the dress all round.
        w.part(base, layer(kit, f.half, {from: 0, to: TAU, t0: 0.3, t1: 0.95, cols: 48, rows: 11, off: (t, phi) => {
            const side = soft(0.95, 0.3, Math.abs(fromFront(phi, TAU) - Math.PI / 2));
            return -0.004 + 0.024 * side * soft(0.3, 0.76, t) * soft(0.95, 0.82, t);
        }}));
        w.part(mix(o.accent, '#ffffff', 0.35), buttons(kit, [0.46, 0.28, 0.1, -0.08].map((t) => [0, f.half * t]), 0.0075));
        w.add(w.metal('#b9b2a2', 0.5, 0.4), stick(kit, new kit.THREE.BoxGeometry(0.032, 0.036, 0.005), 0, -f.half * 0.265,
            0.016));
        const skin = o.skinmaterial;
        return w.done({
            arms: w.sleeves('rolled', sleeveCloth(tools, w, base, CUTS.padded)),
            legs: w.legwear('bare', null),
            shoe: {shoe: w.metal('#1c1a1c', 0.05, 0.35), sole: w.metal('#141214', 0, 0.6), collar: skin},
            shoegeometry: courtShoes(tools, kit),
            cloth: flared(hangingCloth(kit, w.fabric(1, base, 0.5, CLOTHS.under), {top: -0.29, length: 0.57, flare: 0.05,
                gap: 0.003, opening: 0, pleats: 8, gathered: true, segments: COLUMNS}), 0.12),
        });
    },
    // Kappogi: a Japanese cook's white smock-apron of the 1950s over an everyday dress: a square neck with a little lace,
    // long sleeves gathered at the wrist, two patch pockets, tied behind, to the knee; socks and slippers.
    kappogi: (kit, o) => {
        const {workshop, hangingCloth, layered, layer, neckBand, stick, footwear, mix, TAU} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const white = '#f6f5f0';
        const seam = mix(white, FOLD, 0.42);
        // The smock's neck: square at the front.
        const edge = (phi) => 0.66 + 0.21 * soft(0.5, 0.72, fromFront(phi, TAU));
        // The lace's lower edge, in scallops.
        const frill = (phi) => edge(phi) - 0.05 - 0.03 * Math.abs(Math.sin(phi * 14));
        w.paint((p) => {
            p.fill(o.colour);
            const print = (low, high, step, tall) => {
                for (let row = 0, t = low; t < high; row++, t += step) {
                    for (let k = 0; k < 24; k++) {
                        const u = (k + (row % 2) / 2) / 24;
                        p.oval(u, t, 0.0085, o.accent, '', tall);
                        p.oval(u, t, 0.003, mix(o.colour, '#ffffff', 0.7), '', tall);
                    }
                }
            };
            print(0.6, 1, 0.07, 1);
            p.columns((phi) => 0.955 - 0.12 * Math.max(0, 1 - fromFront(phi, TAU) / 0.5), 1, o.skin);
            p.columns(-0.42, edge, white);
            p.columns((phi) => frill(phi) - 0.022, edge, seam);
            // The yoke's seam, and folds falling from it.
            p.line([[0, 0.5], [1, 0.5]], seam, 2);
            for (let k = 0; k < 22; k++) {
                const u = (k + 0.5 + 0.25 * Math.sin(k * 2.4)) / 22;
                p.line([[u, 0.48], [u, k % 2 ? -0.4 : 0.1]], mix(white, FOLD, 0.24), 2.5);
            }
            const low = CLOTHS.under.v0 * 2 - 1;
            p.band(-1, CLOTHS.under.v1 * 2 - 0.988, o.colour);
            print(low + 0.025, CLOTHS.under.v1 * 2 - 1, 0.057, 0.48);
            const at = foldedCloth(tools, p, CLOTHS.over, {colour: white, fold: FOLD, folds: 18, deep: 0.2});
            p.band(at(0.07), at(0.085), seam);
            // The patch pockets, their upper edge hemmed.
            [0.385, 0.615].forEach((u) => {
                p.rect(u - 0.058, at(0.76), 0.116, at(0.76) - at(0.46), mix(white, FOLD, 0.55));
                p.rect(u - 0.052, at(0.74), 0.104, at(0.74) - at(0.48), white);
                p.rect(u - 0.052, at(0.69), 0.104, at(0.69) - at(0.67), seam);
            });
            paintCut(p, CUTS.gathered);
        });
        // Its lower edge lies over the lower half's upper one. It hangs loose from the yoke; behind, the ties draw it in.
        w.raised(layer(kit, f.half, {from: 0, to: TAU, t0: -0.345, t1: edge, cols: 48, rows: 9, off: (t, phi) => {
            const down = soft(0, 1.2, edge(phi) - t);
            const loose = 0.012 + 0.018 * soft(0.6, 2, Math.PI - fromFront(phi, TAU));
            return 0.006 + down * (loose + 0.004 * Math.cos(phi * 11));
        }}));
        w.part('#ffffff', layer(kit, f.half, {from: 0, to: TAU, t0: frill, t1: (phi) => edge(phi) + 0.012, cols: 112,
            rows: 1, off: 0.0105}));
        w.part(o.colour, neckBand(kit, f, {top: 0.985, bottom: 0.9, ease: 0.01, off: 0.005, gap: 0.42, cols: 20}));
        // The ties behind, at the neck and at the waist.
        w.part(mix(white, FOLD, 0.16), [...backBow(tools, kit, -f.half * 0.2, 0.036), ...backBow(tools, kit, f.half *
            0.74, 0.012)
            .slice(0, 2), stick(kit, new kit.THREE.SphereGeometry(0.01, 8, 6), 0, f.half * 0.74, 0.014, true)]);
        const dress = flared(hangingCloth(kit, w.fabric(1, o.colour, 0.5, CLOTHS.under), {top: -0.3, length: 0.6,
            flare: 0.04, gap: 0.004, over: 0.008, opening: 0, pleats: 0, segments: COLUMNS, hemband: 0.5}), 0.09);
        const smock = w.fabric(1, white, 0, CLOTHS.over);
        const sleeve = sleeveCloth(tools, w, white, CUTS.gathered);
        return w.done({
            arms: w.sleeves('long', sleeve, sleeveCloth(tools, w, mix(white, FOLD, 0.2), CUTS.gathered)),
            legs: Object.assign(w.legwear('bare', null), {ankle: w.cloth('#efece4')}),
            shoe: {shoe: w.metal('#7a4a3c', 0, 0.75), sole: w.metal('#4a352b', 0, 0.8), collar: w.cloth('#efece4')},
            shoegeometry: footwear(kit, {width: 1.04, height: 0.8, sole: 0.9}),
            cloth: layered(kit, [dress, overSkirt(tools, kit, dress, smock, {half: COLUMNS / 2, rings: 6,
                off: (g) => 0.001 + 0.016 * soft(0, 0.16, g)})]),
        });
    },
});
