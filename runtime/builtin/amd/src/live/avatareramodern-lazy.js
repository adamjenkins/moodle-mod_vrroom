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
 * the 1940s and japan about 1958.
 *
 * @module     vrroomruntime_builtin/live/avatareramodern-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** How far either side of the elbow and the knee a loose sleeve or trouser leg rounds the bend (m, before thickness). */
const BEND = Object.freeze({arm: 0.05, leg: 0.07});

/** Columns round a loose sleeve or trouser leg. */
const COLUMNS = 12;

/**
 * The sum of vectors, each times its factor.
 *
 * @param {Array[]} terms [[x, y, z], factor] each.
 * @returns {number[]} [x, y, z]
 */
const sum = (terms) => [0, 1, 2].map((k) => terms.reduce((all, [v, f]) => all + v[k] * f, 0));

/**
 * The cross product of two vectors.
 *
 * @param {number[]} a [x, y, z]
 * @param {number[]} b [x, y, z]
 * @returns {number[]} [x, y, z]
 */
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * A vector at length 1 (nothing stays nothing).
 *
 * @param {number[]} v [x, y, z]
 * @returns {number[]} [x, y, z]
 */
const unit = (v) => {
    const l = Math.hypot(...v) || 1;
    return v.map((n) => n / l);
};

/**
 * Cloth that is wider than the limb in it, on both arms or both legs: a full trouser leg, the leg of a pair of shorts, a
 * wide or a rolled-up sleeve, a padded shoulder, a patch on the elbow. Rings round the limb's own two bones, bent with
 * them every frame; it is worn as a hanging cloth is (alone, or in layered()). The arms' joints are read off the
 * avatar's own markers (avatarbody createUpperBody(): leftshoulder, leftelbow, leftforearm, leftcuff ...).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Its material.
 * @param {string} limb 'arm' or 'leg'.
 * @param {Array[]} pieces Each a list of rings [at (0 the shoulder or hip, 1 the elbow or knee, 2 the wrist or ankle; less
 *     than 0 is above the shoulder), radius (m, on a body of thickness 1), half (optional: only this many radians either
 *     side of the elbow's or the knee's outside, for a patch)].
 * @returns {Object} {mesh, update(state)}
 */
const loose = (kit, material, limb, pieces) => {
    const THREE = kit.THREE;
    const rows = pieces.reduce((all, piece) => all + piece.length, 0);
    const across = COLUMNS + 1;
    const positions = new Float32Array(rows * across * 2 * 3);
    const normals = new Float32Array(positions.length);
    const uvs = new Float32Array(rows * across * 2 * 2);
    const index = [];
    let row = 0;
    [0, 1].forEach(() => pieces.forEach((piece) => piece.forEach((ring, i) => {
        for (let j = 0; j < across; j++) {
            const a = row * across + j;
            // (Never below the picture's own part: a padded shoulder starts above the joint.)
            uvs.set([j / COLUMNS, Math.max(0.01, ring[0] / 2)], a * 2);
            if (i < piece.length - 1 && j < COLUMNS) {
                index.push(a, a + across, a + 1, a + 1, a + across, a + across + 1);
            }
        }
        row++;
    })));
    const geometry = kit.bg(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'costumecloth';
    mesh.frustumCulled = false;
    let markers = null;

    /**
     * The three joints of each limb.
     *
     * @param {Object} state As hangingCloth's update().
     * @returns {Array[]} Left and right: [start, middle, end], each [x, y, z]
     */
    const joints = (state) => {
        if (limb === 'leg') {
            return (state.legs || []).filter((leg) => leg && leg.hip && leg.knee && leg.ankle)
                .map((leg) => [leg.hip, leg.knee, leg.ankle]);
        }
        let root = mesh;
        while (root.parent && !markers) {
            root = root.parent;
            const above = root;
            const found = ['left', 'right'].map((n) => ['shoulder', 'elbow', 'forearm', 'cuff']
                .map((m) => above.getObjectByName(n + m)));
            markers = found.flat().every(Boolean) ? found : null;
        }
        return (markers || []).map((four) => {
            const [shoulder, elbow, fore, cuff] = four.map((m) => m.position.toArray());
            // The forearm's marker is half way from the elbow to the cuff, the cuff's half way from there to the wrist.
            return [shoulder, elbow, sum([[cuff, 2], [fore, -2], [elbow, 1]])];
        });
    };

    return {
        mesh: mesh,
        /**
         * Lay it round the limbs for this frame.
         *
         * @param {Object} state As hangingCloth's update().
         */
        update(state) {
            const found = joints(state);
            mesh.visible = found.length === 2;
            if (!mesh.visible) {
                return;
            }
            const ahead = limb === 'leg' ? 1 : -1;
            const outside = [-Math.sin(state.yaw) * ahead, 0, -Math.cos(state.yaw) * ahead];
            let at = 0;
            found.forEach(([start, middle, end], which) => {
                // Above its joint a sleeve leans in to the neck, or it stands beside the shoulder as a hump.
                const inward = limb === 'arm' ? unit(sum([[found[1 - which][0], 1], [start, -1]])) : [0, 0, 0];
                const [upper, lower] = [sum([[middle, 1], [start, -1]]), sum([[end, 1], [middle, -1]])];
                const lengths = [Math.hypot(...upper), Math.hypot(...lower)];
                const [du, dv] = [unit(upper), unit(lower)];
                const f = Math.min(BEND[limb] * state.thick, lengths[0] * 0.3, lengths[1] * 0.3);
                // The axis the joint bends about; of a straight limb, the one its outside is ahead of (a knee) or behind.
                const hinge = sum([[cross(du, dv), 1], [cross(outside, unit(sum([[du, 1], [dv, 1]]))), 0.08]]);
                pieces.forEach((piece) => piece.forEach(([share, r, half], i) => {
                    const along = (share - 1) * lengths[share < 1 ? 0 : 1];
                    const t = Math.min(1, Math.max(0, (along + f) / (2 * f)));
                    // Round the bend as the limb is: a curve from f before the joint to f after it.
                    const c = Math.abs(along) < f ? sum([[middle, 1], [du, -f * (1 - t) * (1 - t)], [dv, f * t * t]]) :
                        sum([[middle, 1], [along < 0 ? du : dv, along]]);
                    const lean = Math.max(0, -share) * lengths[0];
                    const axis = unit(sum([[du, 1 - t], [dv, t]]));
                    const slant = axis[0] * hinge[0] + axis[1] * hinge[1] + axis[2] * hinge[2];
                    const side = unit(sum([[hinge, 1], [axis, -slant]]));
                    const out = cross(axis, side);
                    const [before, after] = [piece[Math.max(0, i - 1)], piece[Math.min(piece.length - 1, i + 1)]];
                    const run = (after[0] - before[0]) * lengths[share < 1 ? 0 : 1];
                    const rise = (after[1] - before[1]) * state.thick;
                    for (let j = 0; j < across; j++) {
                        const angle = (j / COLUMNS * 2 - 1) * (half === undefined ? Math.PI : half);
                        const away = sum([[out, Math.cos(angle)], [side, Math.sin(angle)]]);
                        positions.set(sum([[c, 1], [away, r * state.thick], [inward, lean]]), at);
                        normals.set(unit(sum([[away, run], [axis, -rise]])), at);
                        at += 3;
                    }
                }));
            });
            geometry.attributes.position.needsUpdate = true;
            geometry.attributes.normal.needsUpdate = true;
        },
    };
};

/** The rings of full trousers from inside the hips to above the shoe (loose()). */
const STRAIGHT_LEG = Object.freeze([[-0.15, 0.05], [-0.05, 0.086], [0.1, 0.1], [0.3, 0.098], [0.6, 0.09], [0.85, 0.083],
    [1, 0.08], [1.3, 0.077], [1.8, 0.074]]);

/** The rings of plain trouser legs (loose()). */
const PLAIN_TROUSERS = Object.freeze([...STRAIGHT_LEG, [2, 0.073], [2.01, 0.066]]);

/** The rings of a craftsman's trousers, easy at the knee and narrow at the ankle (loose()). */
const WORK_TROUSERS = Object.freeze([[-0.15, 0.05], [-0.05, 0.086], [0.1, 0.095], [0.4, 0.088], [0.8, 0.08], [1, 0.078],
    [1.4, 0.076], [1.75, 0.065], [2, 0.056], [2.01, 0.047]]);

/** The rings of full trousers with turn-ups (loose()). */
const FULL_TROUSERS = Object.freeze([...STRAIGHT_LEG, [1.83, 0.074], [1.85, 0.081], [1.97, 0.082], [2.01, 0.081],
    [2.02, 0.07]]);

/** The rings of a sleeve's top on a natural shoulder (loose()). */
const SHOULDER = Object.freeze([[-0.09, 0.001], [-0.085, 0.03], [-0.04, 0.048], [0.03, 0.056]]);

/** The rings of a jacket's sleeve from the upper arm to the shirt's cuff (loose()). */
const SLEEVE = Object.freeze([[0.6, 0.056], [1, 0.052], [1.4, 0.049], [1.84, 0.044], [1.85, 0.038]]);

/** The rings of a jacket's sleeve with a padded shoulder (loose()). */
const PADDED_SLEEVE = Object.freeze([[-0.13, 0.001], [-0.125, 0.036], [-0.08, 0.054], [0, 0.063],
    [0.25, 0.061], ...SLEEVE]);

/** The rings of a jacket's sleeve with a natural shoulder (loose()). */
const SOFT_SLEEVE = Object.freeze([...SHOULDER, [0.2, 0.059], ...SLEEVE]);

/**
 * The makers of these costumes.
 *
 * @param {Object} tools The wardrobe's own tools (TOOLS).
 * @returns {Object} Costume id => (kit, options) => dressing
 */
export const fortiesAndShowa = (tools) => {
    const {workshop, hangingCloth, layered, layer, collarParts, buttons, waistBand, neckBand, footwear, ribbon,
        cord, onBody, openFront, stick, castOut, ownTie, sandals, mix, TAU, DEPTH} = tools;

    /**
     * A flat piece on the chest or the back as the wardrobe's pressed() makes it, without its underside, which is never
     * seen (half of its triangles).
     *
     * @param {Object} kit The avatar's kit.
     * @param {number[][]} outline [x, y] corners (m).
     * @param {number} depth Thickness (m).
     * @param {number} off Out from the surface (m).
     * @param {boolean} back On the back.
     * @param {boolean} fine Cut fine, so that it bends with the chest.
     * @returns {Object} THREE.BufferGeometry
     */
    const pressed = (kit, outline, depth, off, back = false, fine = false) => {
        const whole = tools.pressed(kit, outline, depth, off, back, fine);
        const from = whole.attributes.position;
        const under = (i) => {
            const r = Math.max(0.02, kit.torsoRadius(from.getY(i)));
            const across = Math.min(0.97, Math.abs(from.getX(i)) / r);
            return Math.abs(from.getZ(i)) - DEPTH * r * Math.sqrt(1 - across * across) - off < depth * 0.1;
        };
        const kept = [];
        for (let i = 0; i < from.count; i += 3) {
            if (!(under(i) && under(i + 1) && under(i + 2))) {
                kept.push(i, i + 1, i + 2);
            }
        }
        whole.setIndex(kept);
        return whole;
    };

    /**
     * A wide tie, its knot a little below the collar's button: the tie, and the slanting bars of its pattern.
     *
     * @param {Object} kit The avatar's kit.
     * @param {Object} f sizes() of the body.
     * @param {number} low Where it goes in under the jacket or the waistcoat (t).
     * @param {number} wide Half its width there (m).
     * @returns {Object[][]} THREE.BufferGeometry each: [the tie, the bars]
     */
    const wideTie = (kit, f, low, wide) => {
        const [knot, top] = [f.half * 0.955, f.half * 0.85];
        const width = (y) => 0.01 + (wide - 0.01) * Math.min(1, (top - y) / (top - f.half * low));
        const rows = Array.from({length: 8}, (v, k) => top + (f.half * low - top) * k / 7);
        const cloth = rows.slice(1).map((y, k) => pressed(kit, [[-width(rows[k]), rows[k]], [width(rows[k]), rows[k]],
            [width(y), y], [-width(y), y]], 0.004, 0.002));
        cloth.push(pressed(kit, [[-0.017, knot], [0.017, knot], [0.01, top - 0.004], [-0.01, top - 0.004]], 0.012, 0.004));
        const bars = [0.2, 0.42, 0.64, 0.86].map((share) => {
            const y = top + (f.half * low - top) * share;
            const x = width(y + 0.012) - 0.001;
            return pressed(kit, [[-x, y - 0.006], [x, y + 0.012], [x, y + 0.005], [-x, y - 0.013]], 0.001, 0.0062);
        });
        return [cloth, bars];
    };

    /**
     * The pocket flaps of a jacket, one on each side.
     *
     * @param {Object} kit The avatar's kit.
     * @param {Object} f sizes() of the body.
     * @param {number} t Their top (t).
     * @param {number} off Out from the body (m).
     * @returns {Object[]} THREE.BufferGeometry each
     */
    const flaps = (kit, f, t, off) => [-1, 1].map((s) => layer(kit, f.half, {from: Math.PI + s * 0.9 - 0.21,
        to: Math.PI + s * 0.9 + 0.21, t0: t - 0.026 / f.half, t1: t, off: off, cols: 5, rows: 1}));

    /**
     * A shirt's collar: a band round the neck and two soft points.
     *
     * @param {Object} kit The avatar's kit.
     * @param {Object} f sizes() of the body.
     * @param {number} gap The band's opening at the front (radians each side).
     * @param {number} reach How far out the points go (m).
     * @param {number} low How far down they go (t).
     * @param {number} off How far off the chest the points lie (m; over lapels, further).
     * @returns {Object[]} THREE.BufferGeometry each
     */
    const collar = (kit, f, gap, reach, low, off = 0.0125) => [...collarParts(kit, f, 0, gap),
        ...[-1, 1].map((s) => pressed(kit, [[s * 0.01, f.half * 0.955], [s * reach, f.half * 0.925],
            [s * (reach + 0.004), f.half * low], [s * 0.016, f.half * 0.875]], 0.004, off, false, true))];

    /**
     * The part of a jacket below the waist: hanging cloth that bunches in front when seated (as long there as behind, it
     * lay out over the thighs in flat blades), its back on the seat.
     *
     * @param {Object} kit The avatar's kit.
     * @param {Object} material Its material.
     * @param {Object} spec As hangingCloth's.
     * @returns {Object} {mesh, update(state)}
     */
    const jacketSkirt = (kit, material, spec) => {
        let seated = 0;
        const cloth = hangingCloth(kit, material, Object.assign({pleats: 0, opening: 0, length: 0.2, over: 0.012,
            hemline: (angle) => 1 - 0.7 * seated * Math.min(1, Math.max(0, Math.cos(angle) * 1.6 + 0.7))}, spec));
        return {
            mesh: cloth.mesh,
            /**
             * Shape it for this frame.
             *
             * @param {Object} state As hangingCloth's update().
             */
            update(state) {
                seated = state.seat ? state.seat.weight : 0;
                cloth.update(state);
            },
        };
    };

    /**
     * Woven flecks of a few tones over a band of the picture, the same every time.
     *
     * @param {Object} p Painter.
     * @param {number} t0 Lower height.
     * @param {number} t1 Upper height.
     * @param {string[]} tones '#rrggbb' each.
     * @param {number} size How high a fleck is (px).
     */
    const flecks = (p, t0, t1, tones, size) => {
        const [top, bottom] = [p.Y(t1), p.Y(t0)];
        for (let y = top, row = 0; y < bottom; y += size, row++) {
            for (let x = (row % 2) * 4; x < p.X(1); x += 8) {
                const n = Math.abs(Math.sin(x * 12.9 + row * 78.2) * 43758.5) % 1;
                p.ctx.fillStyle = tones[Math.floor(n * tones.length)];
                p.ctx.fillRect(x, y, 4 + n * 3, size);
            }
        }
    };

    return {
        // Suit of about 1940: a double-breasted jacket with padded shoulders and broad peaked lapels in the person's
        // colour, a wide striped tie and a pocket square in the accent colour, full trousers with turn-ups.
        suit1940: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const wool = mix(o.colour, '#5a4632', 0.1);
            const dark = mix(wool, '#000000', 0.45);
            const white = '#f3f1ea';
            w.paint((p) => {
                p.fill(wool);
                p.poly(openFront(kit, o.body, 0.1, 0.01), white);
                // The front edge, the wearer's left side over the right.
                p.line([[0.48, 0.02], [0.435, -0.04], [0.435, -1]], dark, 2.5);
                p.line([[0, 0.85], [0, -1]], dark, 1.5);
                p.line([[1, 0.85], [1, -1]], dark, 1.5);
                p.shade(0.1);
            });
            const r = f.radius;
            const y = (t) => f.half * t;
            w.part(mix(wool, '#ffffff', 0.09), [-1, 1].map((s) => pressed(kit, [[s * 0.028, y(0.92)],
                [s * r * 0.36, y(0.77)], [s * r * 0.41, y(0.69)], [s * r * 0.68, y(0.76)], [s * r * 0.62, y(0.58)],
                [s * r * 0.44, y(0.28)], [s * r * 0.26, y(0.08)], [0, y(-0.02)], [s * 0.004, y(0.1)], [s * 0.03, y(0.5)],
                [s * 0.03, y(0.82)]], 0.006, 0.004, false, true)));
            w.part(mix(wool, '#000000', 0.25), flaps(kit, f, -0.2, 0.005));
            w.part(white, collar(kit, f, 0.07, 0.042, 0.8, 0.017));
            const [tie, bars] = wideTie(kit, f, 0.1, 0.034);
            w.part(o.accent, [...ownTie(o, () => tie), pressed(kit, [[-0.022, -0.004], [0.022, -0.002], [0.016, 0.02],
                [0.004, 0.01], [-0.008, 0.024], [-0.018, 0.012]].map(([a, b]) => [a - r * 0.68, b + y(0.46)]), 0.004,
            0.005)]);
            w.part(mix(o.accent, '#f3ead2', 0.62), ownTie(o, () => bars));
            w.add(w.metal(mix(wool, '#1a1410', 0.7), 0.05, 0.4), buttons(kit, [[0.05, -0.05], [-0.05, -0.05], [0.05, -0.22],
                [-0.05, -0.22], [0.075, 0.12], [-0.075, 0.12]].map(([x, t]) => [x, y(t)]), 0.01));
            const cloth = w.cloth(wool);
            return w.done({
                hips: cloth,
                arms: w.sleeves('long', cloth, w.cloth(white)),
                legs: {legs: cloth},
                shoe: w.shoes('#4a2a18', '#20140d', 0.28),
                cloth: layered(kit, [jacketSkirt(kit, cloth, {top: -0.31, flare: 0.03, length: 0.27,
                    arc: [-0.41, TAU - 0.41]}),
                    loose(kit, cloth, 'arm', [PADDED_SLEEVE]), loose(kit, cloth, 'leg', [FULL_TROUSERS])]),
            });
        },
        // Tweed of an English don about 1940: a jacket of flecked tweed in the person's colour worn open, with leather
        // elbow patches, buttons and pocket flaps, over a knitted waistcoat with a pattern in the accent colour, a
        // soft collar and a wool tie; full grey flannel trousers and brown shoes.
        tweed: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const wool = mix(o.colour, '#5a4632', 0.15);
            const knit = o.accent;
            const shirt = '#ece5d3';
            const leather = '#5b3820';
            const gap = 0.4;
            w.paint((p) => {
                p.fill(wool);
                const tones = [mix(wool, '#000000', 0.14), wool,
                    mix(wool, '#f0e2c0', 0.16), wool, mix(wool, '#a8582c', 0.2)];
                flecks(p, -0.4, 0.97, tones, 4);
                // (The picture is stretched along the sleeves and the skirt.)
                flecks(p, -0.97, -0.4, tones, 2);
                // The knitted front, with rows of small diamonds.
                p.poly([[0.465, 0.85], [0.535, 0.85], [0.58, 0.5], [0.58, -0.4], [0.42, -0.4], [0.42, 0.5]], knit);
                const pale = mix(knit, '#f0e4c6', 0.62);
                const deep = mix(knit, '#000000', 0.32);
                const step = p.mu(0.026);
                for (let row = 0; row < 7; row++) {
                    const t = 0.42 - row * 0.12;
                    for (let k = -4; k <= 4; k++) {
                        const u = 0.5 + k * step;
                        if (Math.abs(u - 0.5) < 0.078) {
                            p.poly([[u, t + 0.03], [u + step * 0.36, t], [u, t - 0.03], [u - step * 0.36, t]],
                                row % 2 ? deep : pale);
                        }
                    }
                    p.line([[0.42, t - 0.06], [0.58, t - 0.06]], row % 2 ? pale : deep, 1.5);
                }
                p.line([[0.5, 0.45], [0.5, -0.4]], deep, 3);
                p.poly(openFront(kit, o.body, 0.45, 0.002), shirt);
                p.line([[0.464, 0.8], [0.5, 0.44], [0.536, 0.8]], deep, 5);
                p.shade(0.1);
            });
            // The jacket stands off the waistcoat, its front edges apart.
            w.raised(layer(kit, f.half, {from: Math.PI + gap, to: Math.PI * 3 - gap, t0: -0.36, t1: 0.93, cols: 34, rows: 10,
                off: (t) => 0.003 + 0.011 * Math.min(1, (0.93 - t) / 0.3)}));
            const y = (t) => f.half * t;
            const r = f.radius;
            const edge = r * Math.sin(gap);
            w.part(mix(wool, '#000000', 0.22), [-1, 1].map((s) => pressed(kit, [[s * 0.03, y(0.92)], [s * r * 0.42, y(0.74)],
                [s * r * 0.44, y(0.68)], [s * r * 0.64, y(0.66)], [s * r * 0.6, y(0.46)], [s * (edge + 0.012), y(0.02)],
                [s * (edge - 0.004), y(0)], [s * (edge - 0.012), y(0.4)], [s * 0.034, y(0.82)]], 0.005,
            0.014, false, true)));
            w.part(shirt, collar(kit, f, 0.07, 0.04, 0.8, 0.017));
            w.part('#8a4a2a', ownTie(o, () => wideTie(kit, f, 0.44, 0.02)[0]));
            w.part(mix(wool, '#000000', 0.22), flaps(kit, f, -0.16, 0.018));
            const horn = w.metal(leather, 0.05, 0.5);
            w.add(horn, buttons(kit, [0.32, 0.16, 0, -0.16, -0.3].map((t) => [0, y(t)]), 0.007));
            w.add(horn, buttons(kit, [-0.06, -0.24].map((t) => [-edge - 0.014, y(t)]), 0.011)
                .map((g) => g.translate(0, 0, -0.013)));
            const flannel = w.cloth('#77787a', 0.9);
            const plain = w.cloth(wool);
            return w.done({
                hips: flannel,
                arms: w.sleeves('long', plain, w.cloth(shirt)),
                legs: {legs: flannel},
                shoe: w.shoes('#5e3519', '#2a180d', 0.4),
                cloth: layered(kit, [jacketSkirt(kit, w.fabric(1, wool, 0, {v0: 0.02, v1: 0.12}), {top: -0.32,
                    flare: 0.035, length: 0.26, opening: gap, gap: 0.01}),
                loose(kit, w.fabric(0.4, wool), 'arm', [SOFT_SLEEVE]),
                loose(kit, w.cloth(leather, 0.7), 'arm', [[[0.76, 0.055, 0.1], [0.8, 0.0555, 0.6], [0.9, 0.0555, 0.9],
                    [1, 0.055, 1], [1.12, 0.055, 0.9], [1.24, 0.054, 0.6], [1.28, 0.053, 0.1]]]),
                loose(kit, flannel, 'leg', [FULL_TROUSERS])]),
            });
        },
        // Cook: a white shirt with the sleeves rolled up over the elbow, dark trousers in the person's colour and a plain
        // cotton apron with a bib in the accent colour, to the knee, dusted with a little flour; tied in a bow behind.
        cookapron: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const shirt = '#f6f4ee';
            const cotton = o.accent;
            const trousers = mix(o.colour, '#1f1f22', 0.3);
            const wide = 0.74;
            const dust = (p, spots) => spots.forEach(([u, t, m]) => {
                [1, 0.88, 0.76, 0.64, 0.52, 0.4, 0.28].forEach((share) => p.oval(u, t, m * share,
                    'rgba(255,255,255,0.07)', '', t < -0.34 ? 0.25 : 0.7));
            });
            w.paint((p) => {
                p.fill(shirt);
                p.line([[0.25, 0.75], [0.25, -0.3]], '#dddbd4', 5, true);
                p.line([[0.507, 0.9], [0.507, 0.4]], '#cfccc3', 2);
                [0.78, 0.62].forEach((t) => p.oval(0.5, t, 0.005, '#ffffff', '#a9a69d'));
                p.poly([[0.5, 0.97], [0.482, 0.95], [0.5, 0.82], [0.518, 0.95]], o.skin);
                // The bib, where its layer lies.
                p.rect(0.5 - wide / TAU, 0.5, wide / TAU * 2, 0.9, cotton);
                p.rect(0.5 - wide / TAU, 0.5, wide / TAU * 2, 0.06, mix(cotton, '#000000', 0.09));
                dust(p, [[0.46, 0.2, 0.026], [0.54, 0.02, 0.034], [0.49, -0.14, 0.022]]);
                p.shade(0.08);
                // The skirt's cloth, its front in the middle.
                p.band(-1, -0.3, cotton);
                p.band(-1, -0.93, mix(cotton, '#000000', 0.08));
                dust(p, [[0.3, -0.5, 0.05], [0.62, -0.58, 0.07], [0.45, -0.72, 0.045], [0.72, -0.44, 0.04]]);
            });
            w.raised(layer(kit, f.half, {from: Math.PI - wide, to: Math.PI + wide, t0: -0.36, t1: 0.5, off: 0.011, cols: 16,
                rows: 8}));
            const string = mix(cotton, '#000000', 0.1);
            w.part(shirt, collar(kit, f, 0.24, 0.05, 0.77));
            w.part(string, [waistBand(kit, f, -0.32, 0.034, 0.014), ...[-1, 1].map((s) => {
                const x = f.radius * 0.56;
                return ribbon(kit, f, Array.from({length: 11}, (v, k) => castOut(kit, [s * (x + (0.056 - x) * k / 10),
                    f.half * (0.47 + 0.45 * k / 10), 0], [0, 0, -1], 0.012)), 0.018);
            }), ...[-1, 1].flatMap((s) => [
                pressed(kit, [[0, 0.004], [s * 0.055, 0.024], [s * 0.06, -0.012], [0, -0.006]].map(([a, b]) =>
                    [a, b - f.half * 0.33]), 0.01, 0.016, true, true),
                pressed(kit, [[s * 0.002, 0], [s * 0.016, 0], [s * 0.04, -0.13], [s * 0.022, -0.135]].map(([a, b]) =>
                    [a, b - f.half * 0.33]), 0.003, 0.022, true, true)])]);
            const cloth = w.cloth(trousers);
            const white = w.cloth(shirt);
            return w.done({
                hips: cloth,
                arms: w.sleeves('rolled', white),
                legs: {legs: cloth},
                shoe: w.shoes('#1d1a18', '', 0.4),
                cloth: layered(kit, [hangingCloth(kit, w.fabric(1, cotton), {top: -0.33, length: 0.55, flare: 0.045,
                    arc: [-1.35, 1.35], segments: 18, gap: 0.012, over: 0.024, opening: 0, pleats: 0}),
                loose(kit, cloth, 'leg', [PLAIN_TROUSERS]),
                loose(kit, white, 'arm', [[...SHOULDER, [0.3, 0.057], [0.7, 0.056], [1, 0.054], [1.12, 0.051]],
                    [[1.08, 0.048], [1.09, 0.056], [1.18, 0.058], [1.28, 0.056], [1.29, 0.046]]])]),
            });
        },
        // Craftsman or trader in Japan about 1958: a short cotton work jacket in the person's colour, open over a white
        // undershirt, with wide three-quarter sleeves, a collar band in the accent colour down both edges and a cord to
        // tie it; narrow work trousers and sandals.
        workjacket: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const cotton = mix(o.colour, '#26211c', 0.1);
            const band = o.accent;
            const vest = '#f5f3ec';
            const gap = 0.36;
            w.paint((p) => {
                p.fill(vest);
                p.columns((phi) => 0.86 - 0.1 * Math.cos(Math.min(Math.PI / 2, Math.abs(phi - Math.PI) * 2.4)), 1, o.skin);
                p.line(Array.from({length: 13}, (v, k) => {
                    const d = (k - 6) / 6 * 0.65;
                    return [0.5 + d / TAU, 0.86 - 0.1 * Math.cos(d * 2.4)];
                }), '#d9d5c9', 4);
                // The bands' shadow, or a pale band is lost on the white.
                [-1, 1].forEach((s) => p.line([[0.5 + s * (gap - 0.02) / TAU, 0.88], [0.5 + s * (gap - 0.02) / TAU, -0.4]],
                    '#aaa496', 8));
                p.columns(-0.4, (phi) => (Math.abs(phi - Math.PI) > gap + 0.02 ? 1 : -1), cotton);
                p.shade(0.1);
                // The skirt of the jacket: the bands go on down its front edges.
                p.band(-1, -0.42, cotton);
                p.rect(0, -0.42, 0.032, 0.58, band);
                p.rect(0.968, -0.42, 0.032, 0.58, band);
            });
            w.raised(layer(kit, f.half, {from: Math.PI + gap, to: Math.PI * 3 - gap, t0: -0.34, t1: 0.95, cols: 34, rows: 10,
                off: (t) => 0.003 + 0.017 * Math.min(1, (0.95 - t) / 0.5)}));
            w.part(band, [neckBand(kit, f, {top: 1, bottom: 0.925, ease: 0.014, off: 0.012, gap: gap, rows: 2, cols: 18}),
                ...[-1, 1].map((s) => ribbon(kit, f, onBody(kit, f, [[Math.PI + s * (gap + 0.04), 0.96],
                    [Math.PI + s * (gap + 0.04), 0.4], [Math.PI + s * (gap + 0.04), -0.34]], 0.021, 7), 0.034))]);
            const x = f.radius * Math.sin(gap) + 0.014;
            const knot = f.half * 0.06;
            const front = (a, b, off) => castOut(kit, [a, knot + b, 0], [0, 0, -1], off);
            w.part(mix(band, cotton, 0.25), [cord(kit, [front(-x, 0.004, 0.026), front(-x / 2, -0.004, 0.024),
                front(0, -0.008, 0.026), front(x / 2, -0.004, 0.024), front(x, 0.004, 0.026)], 0.004, 12),
            ...[-1, 1].flatMap((s) => [
                cord(kit, [front(0, -0.008, 0.028), front(s * 0.026, 0.008, 0.032), front(s * 0.032, -0.01, 0.032),
                    front(0, -0.01, 0.028)], 0.0035, 10),
                cord(kit, [front(0, -0.008, 0.028), front(s * 0.012, -0.036, 0.028), front(s * 0.018, -0.07, 0.024)], 0.0035,
                    6)])]);
            const jacket = w.cloth(cotton, 0.92);
            const trousers = w.cloth('#4b4a48', 0.9);
            return w.done({
                hips: trousers,
                arms: w.sleeves('rolled', jacket),
                legs: {legs: trousers},
                shoe: {shoe: o.skinmaterial, sole: w.metal('#8d6a40', 0, 0.8), collar: o.skinmaterial},
                shoegeometry: sandals(kit),
                cloth: layered(kit, [jacketSkirt(kit, w.fabric(1, cotton, 0, {v0: 0.05, v1: 0.27}), {top: -0.31,
                    flare: 0.045, length: 0.25, opening: gap, gap: 0.014}),
                loose(kit, trousers, 'leg', [WORK_TROUSERS]),
                loose(kit, jacket, 'arm', [[...SHOULDER, [0.15, 0.063], [0.4, 0.069],
                    [0.8, 0.077], [1, 0.08], [1.2, 0.084], [1.45, 0.09], [1.46, 0.086], [1.3, 0.08]]])]),
            });
        },
        // Primary-school summer clothes in Japan about 1958: a white shirt with short sleeves, dark shorts in the person's
        // colour to above the knee, a belt in the accent colour, white socks and canvas shoes with a trim.
        showaschool: (kit, o) => {
            const w = workshop(kit, o);
            const f = w.f;
            const shirt = '#f7f6f0';
            const wool = mix(o.colour, '#1f2026', 0.2);
            w.paint((p) => {
                p.fill(shirt);
                p.poly([[0.5, 0.98], [0.478, 0.96], [0.5, 0.82], [0.522, 0.96]], o.skin);
                p.rect(0.491, 0.84, 0.018, 1.2, '#efede5');
                p.line([[0.491, 0.84], [0.491, -0.34]], '#cfccc2', 1.5);
                p.line([[0.509, 0.84], [0.509, -0.34]], '#cfccc2', 1.5);
                [0.72, 0.46, 0.2, -0.06].forEach((t) => p.oval(0.5, t, 0.006, '#ffffff', '#98958c'));
                p.rect(0.56, 0.48, 0.07, 0.2, '#f1efe7', '#c2bfb4');
                p.line([[0.25, 0.75], [0.25, -0.34]], '#e0ded6', 5, true);
                p.shade(0.08);
            });
            w.part(shirt, collar(kit, f, 0.26, 0.056, 0.74));
            w.part(o.accent, waistBand(kit, f, -0.33, 0.03, 0.009));
            w.add(w.metal('#c9ccd0'), stick(kit, new kit.THREE.BoxGeometry(0.036, 0.032, 0.006), 0, -f.half * 0.33, 0.012));
            const cloth = w.cloth(wool);
            const white = w.cloth(shirt);
            const shoes = w.shoes('#e8e5da', o.accent, 0.85);
            return w.done({
                hips: cloth,
                arms: Object.assign(w.sleeves('none', null), {shoulder: white}),
                legs: w.legwear('shorts', cloth, white),
                shoe: shoes,
                shoegeometry: footwear(kit, {width: 1, height: 0.95, sole: 1.1}),
                cloth: layered(kit, [loose(kit, white, 'arm', [[...SHOULDER, [0.15, 0.059], [0.3, 0.062], [0.5, 0.066],
                    [0.7, 0.069], [0.71, 0.066], [0.6, 0.062]]]),
                loose(kit, white, 'leg', [[[1.5, 0.06], [1.51, 0.069], [1.58, 0.067], [1.6, 0.063], [1.75, 0.054],
                    [1.9, 0.046], [2, 0.045]]]),
                loose(kit, cloth, 'leg', [[[-0.28, 0.06], [-0.12, 0.09], [0.05, 0.098], [0.4, 0.097], [0.84, 0.092],
                    [0.845, 0.087], [0.72, 0.058]]])]),
            });
        },
    };
};
