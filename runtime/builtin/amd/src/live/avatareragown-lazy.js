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
 * a scholar and a traveller of the 1680s.
 *
 * @module     vrroomruntime_builtin/live/avatareragown-lazy
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/** Linen, as white as it was washed. */
const LINEN = '#f3eee2';

/** Points round a sleeve, a cuff or a boot's top. */
const SIDES = 14;

/**
 * A colour as the dyes of the time gave it: a little earthier.
 *
 * @param {Object} tools The wardrobe's tools.
 * @param {string} colour '#rrggbb'
 * @returns {string}
 */
const dyed = (tools, colour) => tools.mix(colour, '#5a4632', 0.15);

/**
 * The joints of both arms in the avatar's group (avatarbody's markers), or none before they are there.
 *
 * @param {Object} THREE three.js.
 * @param {Object} root The avatar's group.
 * @returns {Array[]} Per arm [shoulder, elbow, wrist], each [x, y, z].
 */
const armJoints = (THREE, root) => ['left', 'right'].map((side) => {
    const [shoulder, elbow, cuff] = ['shoulder', 'elbow', 'cuff'].map((n) => root.getObjectByName(side + n));
    if (!shoulder || !elbow || !cuff) {
        return null;
    }
    // The cuff's marker is a tube from a little before the wrist to the wrist.
    const end = new THREE.Vector3(0, -cuff.scale.y / 2, 0).applyQuaternion(cuff.quaternion).add(cuff.position);
    return [shoulder.position.toArray(), elbow.position.toArray(), end.toArray()];
}).filter((joints) => joints);

/**
 * A point along a limb and the way it goes there, its middle joint rounded.
 *
 * @param {Object} THREE three.js.
 * @param {Object[]} joints Three THREE.Vector3.
 * @param {number} along 0 the first joint, 1 the middle one, 2 the last.
 * @returns {Object} {at, way} THREE.Vector3 each
 */
const alongLimb = (THREE, joints, along) => {
    const [a, b, c] = joints;
    const upper = b.clone().sub(a);
    const lower = c.clone().sub(b);
    const round = 0.22;
    // How far round the joint: 0 before it, 1 past it.
    const turn = Math.min(1, Math.max(0, (along - 1 + round) / (2 * round)));
    const way = upper.clone().normalize().multiplyScalar(1 - turn).add(lower.clone().normalize().multiplyScalar(turn));
    const at = new THREE.Vector3();
    if (turn > 0 && turn < 1) {
        const from = b.clone().addScaledVector(upper, -round);
        const to = b.clone().addScaledVector(lower, round);
        at.addScaledVector(from, (1 - turn) * (1 - turn)).addScaledVector(b, 2 * turn * (1 - turn)).addScaledVector(to,
            turn * turn);
    } else if (turn === 0) {
        at.copy(a).addScaledVector(upper, along);
    } else {
        at.copy(b).addScaledVector(lower, along - 1);
    }
    return {at: at, way: way.normalize()};
};

/**
 * Tubes of cloth or leather round both arms or both legs, shaped each frame as the limbs move: a wide sleeve, a
 * turned-back cuff, a frill, a boot's wide top. Worn as one of the costume's hanging cloths (layered()).
 *
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Its material (without a picture).
 * @param {Object} spec {limb: 'arm' or 'leg', rows: [[along (alongLimb()), radius (m), hang (0..1: how far the cloth
 *     hangs down from the limb, optional)], ...], frill (0..1: waves round it at its last row, optional)}
 * @returns {Object} {mesh, update(state)}
 */
const onLimbs = (kit, material, spec) => {
    const THREE = kit.THREE;
    const rows = spec.rows.length;
    const positions = new Float32Array(2 * rows * SIDES * 3);
    const index = [];
    [0, rows * SIDES].forEach((first) => {
        for (let r = 0; r < rows - 1; r++) {
            for (let k = 0; k < SIDES; k++) {
                const [a, b] = [first + r * SIDES + k, first + r * SIDES + (k + 1) % SIDES];
                index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
            }
        }
    });
    const geometry = kit.bg(new THREE.BufferGeometry());
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(index);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'costumecloth';
    mesh.frustumCulled = false;
    return {
        mesh: mesh,
        /**
         * Shape the tubes for this frame.
         *
         * @param {Object} state As hangingCloth's update().
         */
        update(state) {
            const root = mesh.parent ? mesh.parent.parent : null;
            const legs = (state.legs || []).filter((leg) => leg && leg.hip && leg.knee && leg.ankle);
            const limbs = spec.limb === 'leg' || !root ? legs.map((leg) => [leg.hip, leg.knee, leg.ankle]) :
                armJoints(THREE, root);
            mesh.visible = limbs.length === 2 && (spec.limb === 'leg' || !!root);
            if (!mesh.visible) {
                return;
            }
            limbs.forEach((limb, side) => {
                const joints = limb.map((p) => new THREE.Vector3(...p));
                const across = new THREE.Vector3(-Math.sin(state.yaw), 0, -Math.cos(state.yaw));
                spec.rows.forEach(([along, radius, hang = 0], r) => {
                    const {at, way} = alongLimb(THREE, joints, along);
                    // Each ring turned from the last no more than the limb turns, so that the tube never twists.
                    across.addScaledVector(way, -across.dot(way)).normalize();
                    const other = way.clone().cross(across);
                    const size = radius * state.thick;
                    if (hang) {
                        const down = new THREE.Vector3(0, -1, 0);
                        at.addScaledVector(down.addScaledVector(way, -down.dot(way)), (size - 0.045 * state.thick) * hang);
                    }
                    for (let k = 0; k < SIDES; k++) {
                        const a = k / SIDES * Math.PI * 2;
                        const wave = spec.frill && r === rows - 1 && k % 2 ? 1 - spec.frill : 1;
                        const p = at.clone().addScaledVector(across, Math.cos(a) * size * wave).addScaledVector(other,
                            Math.sin(a) * size * wave);
                        p.toArray(positions, ((side * rows + r) * SIDES + k) * 3);
                    }
                });
            });
            geometry.attributes.position.needsUpdate = true;
            geometry.computeVertexNormals();
        },
    };
};

/** The two cloths below the waist in the torso's picture: the waistcoat's skirts and the gown's or coat's (v). */
const CLOTHS = Object.freeze({vest: {v0: 0.02, v1: 0.05}, coat: {v0: 0.07, v1: 0.34}});

/**
 * The skirts of a long waistcoat, to the middle of the thigh, under an open coat: closed all round, parted in the middle
 * by a painted line. Seated they bunch on the lap as a shirt's hem does (longer, they stood out over it like a shelf).
 *
 * @param {Object} tools The wardrobe's tools.
 * @param {Object} w The costume's workshop.
 * @param {string} colour '#rrggbb'
 * @param {number} length (m)
 * @returns {Object} {mesh, update(state)}
 */
const waistcoatSkirts = (tools, w, colour, length) => {
    // Short behind, where the coat hides it (as long as in front, its corners came through the coat's folds).
    const hemline = (angle) => 0.4 + 0.6 * Math.min(1, Math.max(0, 0.5 + 1.5 * Math.cos(angle)));
    const own = {top: -0.3, hug: true, length: length, flare: 0.02, opening: 0, pleats: 0, gap: 0.002, hemline: hemline};
    const cloth = tools.hangingCloth(w.kit, w.fabric(1, colour, 0.5, CLOTHS.vest), own);
    return {
        mesh: cloth.mesh,
        /**
         * Shape the cloth for this frame.
         *
         * @param {Object} state As hangingCloth's update().
         */
        update(state) {
            own.length = state.seat && state.seat.weight > 0.4 ? tools.CLOTH.hem : length;
            cloth.update(state);
        },
    };
};

/**
 * Paint the waistcoat's skirts in their part of the picture.
 *
 * @param {Object} tools The wardrobe's tools.
 * @param {Object} p Painter.
 * @param {string} colour '#rrggbb'
 */
const paintWaistcoat = (tools, p, colour) => {
    p.band(-1, -0.88, colour);
    p.line([[0.5, -1], [0.5, -0.89]], tools.mix(colour, '#000000', 0.6), 4);
};

/**
 * The skirts of an open coat: seated, its fronts fall open behind the thighs, on the seat.
 *
 * @param {Object} tools The wardrobe's tools.
 * @param {Object} kit The avatar's kit.
 * @param {Object} material Its material.
 * @param {Object} spec As hangingCloth's, with an opening.
 * @returns {Object} {mesh, update(state)}
 */
const coatSkirts = (tools, kit, material, spec) => {
    const own = Object.assign({}, spec);
    const cloth = tools.hangingCloth(kit, material, own);
    return {
        mesh: cloth.mesh,
        /**
         * Shape the cloth for this frame.
         *
         * @param {Object} state As hangingCloth's update().
         */
        update(state) {
            const seated = state.seat ? state.seat.weight : 0;
            own.opening = spec.opening + (0.78 - spec.opening) * seated;
            cloth.update(state);
        },
    };
};

/**
 * Low black shoes with a high tongue and a buckle on the instep.
 *
 * @param {Object} tools The wardrobe's tools.
 * @param {Object} kit The avatar's kit.
 * @returns {Object} {upper, collar (the buckle), sole} geometries
 */
const buckledShoes = (tools, kit) => {
    const THREE = kit.THREE;
    const shoe = tools.footwear(kit, {height: 1.02, sole: 1.2});
    // The top of the foot where the buckle sits.
    const at = shoe.upper.attributes.position;
    let top = -0.03;
    for (let i = 0; i < at.count; i++) {
        if (Math.abs(at.getX(i)) < 0.02 && at.getZ(i) < -0.05 && at.getZ(i) > -0.085) {
            top = Math.max(top, at.getY(i));
        }
    }
    const bars = [[0.044, 0.007, 0, -0.014], [0.044, 0.007, 0, 0.014], [0.007, 0.035, -0.0185, 0],
        [0.007, 0.035, 0.0185, 0]];
    const buckle = tools.join(kit, bars.map(([w, d, x, z]) => {
        const bar = new THREE.BoxGeometry(w, 0.006, d);
        bar.translate(x, 0, z);
        bar.rotateX(-0.5);
        bar.translate(0, top + 0.001, -0.068);
        return bar;
    }));
    const upper = tools.join(kit, [shoe.upper, shoe.collar]);
    [upper, buckle].forEach((g) => {
        g.userData.costume = true;
    });
    return {upper: upper, collar: buckle, sole: shoe.sole};
};

/**
 * Folds down a cloth in its part of the torso's picture.
 *
 * @param {Object} tools The wardrobe's tools.
 * @param {Object} p Painter.
 * @param {string} colour The cloth's '#rrggbb'.
 * @param {number} count How many folds.
 * @param {number} low Lower end (t).
 * @param {number} high Upper end (t).
 */
const folds = (tools, p, colour, count, low, high) => {
    for (let k = 0; k < count; k++) {
        // Uneven, the same every time.
        const u = (k + 0.5 + 0.3 * Math.sin(k * 2.4)) / count;
        p.line([[u, low], [u, high]], tools.mix(colour, '#000000', 0.2 + 0.08 * Math.sin(k * 1.7)), 4);
        p.line([[u + 0.009, low], [u + 0.009, high]], tools.mix(colour, '#ffffff', 0.09), 3);
    }
};

/**
 * The makers of these costumes.
 *
 * @param {Object} tools The wardrobe's own tools (TOOLS).
 * @returns {Object} Costume id => (kit, options) => dressing
 */
export const sixteenEighties = (tools) => ({
    // Scholar at home (about 1684): a long loose gown to mid-calf in the person's colour, open in front with turned-back
    // fronts and wide sleeves, over a long plain waistcoat in the accent colour, a linen shirt with a soft falling band,
    // knee breeches, stockings and buckled shoes.
    oldgown: (kit, o) => {
        const {mix, layer, layered, strap, neckBand, onBody, pressed, workshop} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const gown = dyed(tools, o.colour);
        const facing = mix(gown, '#ffffff', 0.13);
        const vest = dyed(tools, o.accent);
        const open = 0.4;
        w.paint((p) => {
            p.fill(gown);
            p.rect(0.43, 1, 0.14, 1.32, vest);
            p.poly([[0.42, 1], [0.58, 1], [0.5, 0.56]], LINEN);
            p.line([[0.5, 0.56], [0.5, -0.32]], mix(vest, '#000000', 0.35), 2);
            for (let t = 0.5; t > -0.3; t -= 0.1) {
                p.oval(0.509, t, 0.0065, mix(vest, '#000000', 0.5), mix(vest, '#ffffff', 0.25));
            }
            p.back((d) => [-0.12, -0.04, 0.04, 0.12].forEach((u) => p.line([[d + u, 0.75], [d + u * 1.3, -0.32]],
                mix(gown, '#000000', 0.22), 4)));
            p.shade(0.1);
            p.band(-1, -0.32, gown);
            folds(tools, p, gown, 13, -1, -0.32);
            p.rect(0, -0.32, 0.052, 0.68, facing);
            p.rect(0.948, -0.32, 0.052, 0.68, facing);
            paintWaistcoat(tools, p, vest);
        });
        // The gown falls straight from the chest, not in at the waist.
        const chest = Math.max(...[0, 0.1, 0.2, 0.3, 0.4, 0.5].map((t) => kit.torsoRadius(t * f.half)));
        const fall = (t) => (t < 0.4 ? Math.max(0, chest - kit.torsoRadius(t * f.half)) : 0);
        const off = (t) => 0.007 + Math.max(0, 0.5 - t) * 0.012 + fall(t);
        w.raised(layer(kit, f.half, {from: Math.PI + open, to: Math.PI * 3 - open, t0: -0.32, t1: 0.92, off: off, cols: 32,
            rows: 12}));
        const front = [0.95, 0.7, 0.5, 0.3, 0.1, -0.1, -0.35];
        w.part(facing, [-1, 1].map((s) => strap(kit, f, front.map((t) => onBody(kit, f, [[Math.PI + s * (open + 0.06), t],
            [Math.PI + s * (open + 0.06), t]], off(t) + 0.005, 1)[0]), 0.05)));
        w.part(facing, neckBand(kit, f, {top: 0.99, bottom: 0.86, ease: 0.018, off: 0.016, gap: 0.27, bulge: 0.008,
            cols: 20}));
        // The falling band: a soft collar turned down, its two broad ends on the chest.
        w.part(LINEN, [neckBand(kit, f, {top: 1.04, bottom: 0.955, ease: 0.012, off: 0.006, gap: 0, cols: 22}),
            ...[-1, 1].map((s) => pressed(kit, [[s * 0.004, f.half * 0.95], [s * 0.05, f.half * 0.93],
                [s * 0.062, f.half * 0.74], [s * 0.05, f.half * 0.67], [s * 0.012, f.half * 0.66],
                [s * 0.004, f.half * 0.7]], 0.004, 0.016, false, true))]);
        const cloth = w.cloth(gown);
        const linen = w.cloth(LINEN);
        const breeches = w.cloth(mix(vest, '#1c1917', 0.55));
        return w.done({
            hips: breeches,
            // Linen below the elbow, seen in the wide sleeves.
            arms: {shoulder: cloth, upper: cloth, elbow: linen, fore: linen, cuff: linen},
            legs: w.legwear('boots', breeches, w.cloth('#d8d0c0')),
            shoe: Object.assign(w.shoes('#1b1816', '#3a2a1c', 0.45), {collar: w.metal('#b9b4a6', 0.7, 0.35)}),
            shoegeometry: buckledShoes(tools, kit),
            cloth: layered(kit, [
                waistcoatSkirts(tools, w, vest, 0.24),
                coatSkirts(tools, kit, w.fabric(1, gown, 0, CLOTHS.coat), {top: -0.27, hug: true, length: 0.69,
                    flare: 0.1, gap: off(-0.27) - 0.004, over: 0.024, opening: 0.31, pleats: 9, gathered: true}),
                onLimbs(kit, cloth, {limb: 'arm', rows: [[0.08, 0.046], [0.2, 0.0565], [0.35, 0.0575], [0.6, 0.06, 0.6],
                    [0.85, 0.066, 0.7], [1, 0.071, 0.8], [1.15, 0.076, 0.9], [1.35, 0.084, 0.9], [1.6, 0.093, 0.9]]}),
                onLimbs(kit, w.cloth(facing), {limb: 'arm', rows: [[1.42, 0.088, 0.9], [1.42, 0.094, 0.9], [1.63, 0.1, 0.9],
                    [1.63, 0.092, 0.9]]})]),
        });
    },
    // Traveller on horseback (about 1684): a collarless coat to the knee in the person's colour with a long row of
    // buttons, flared skirts vented at the sides and big turned-back cuffs in the accent colour, a waistcoat of the same,
    // a linen cravat with lace ends, breeches and tall riding boots with wide tops.
    ridingcoat: (kit, o) => {
        const {mix, layered, neckBand, buttons, pressed, strap, onBody, workshop} = tools;
        const w = workshop(kit, o);
        const f = w.f;
        const coat = dyed(tools, o.colour);
        const dark = mix(coat, '#000000', 0.35);
        const vest = dyed(tools, o.accent);
        const brass = '#b99a56';
        const edge = 0.3;
        const rows = Array.from({length: 11}, (v, k) => 0.76 - k * 0.1);
        w.paint((p) => {
            p.fill(coat);
            const side = edge / (Math.PI * 2);
            p.rect(0.5 - side, 1, side * 2, 1.32, vest);
            p.poly([[0.45, 1], [0.55, 1], [0.5, 0.7]], LINEN);
            p.line([[0.5, 0.7], [0.5, -0.32]], mix(vest, '#000000', 0.4), 2);
            rows.slice(1).forEach((t) => p.oval(0.508, t, 0.0055, brass));
            // The seams of the back and its middle.
            p.back((d) => p.line([[d, 0.88], [d, -0.32]], dark, 2));
            p.line([[0.12, 0.7], [0.08, 0.2], [0.07, -0.32]], dark, 2, true);
            p.shade(0.12);
            // The skirts, from the wearer's left front edge round the back to the right one.
            p.band(-1, -0.32, coat);
            p.rect(0.485, -0.32, 0.03, 0.68, mix(coat, '#000000', 0.25));
            [0.235, 0.765].forEach((u) => {
                [-0.03, -0.016, 0.016, 0.03].forEach((d) => p.line([[u + d * 0.5, -0.36], [u + d, -1]], dark, 3));
                p.line([[u, -0.42], [u, -1]], mix(coat, '#000000', 0.7), 7);
                p.oval(u, -0.37, 0.011, brass, '', 0.5);
            });
            // Pocket flaps, and the long row of buttons and their holes on down the front edges.
            [0.075, 0.8].forEach((u) => {
                p.rect(u, -0.55, 0.125, 0.09, mix(coat, '#ffffff', 0.05));
                p.line([[u, -0.55], [u, -0.64], [u + 0.125, -0.64], [u + 0.125, -0.55]], dark, 2.5);
                [0.02, 0.0625, 0.105].forEach((d) => p.oval(u + d, -0.67, 0.008, brass, '', 0.5));
            });
            for (let t = -0.36; t > -0.86; t -= 0.06) {
                p.oval(0.978, t, 0.0075, brass, '', 0.55);
                p.line([[0.008, t], [0.04, t]], dark, 2.5);
            }
            paintWaistcoat(tools, p, vest);
        });
        // The coat's front edges, standing off the waistcoat; buttons on the right one, holes on the left.
        const heights = [0.95, 0.7, 0.5, 0.3, 0.1, -0.1, -0.34];
        w.part(coat, [-1, 1].map((s) => strap(kit, f, heights.map((t) => onBody(kit, f, [[Math.PI + s * (edge + 0.05), t],
            [Math.PI + s * (edge + 0.05), t]], 0.008, 1)[0]), 0.042)));
        const across = (t) => Math.sin(edge + 0.07) * kit.torsoRadius(t * f.half);
        const studs = buttons(kit, rows.map((t) => [across(t), t * f.half]), 0.0095);
        studs.forEach((g) => g.translate(0, 0, -0.008));
        w.add(w.metal(brass, 0.65, 0.4), studs);
        w.part(dark, rows.map((t) => pressed(kit, [[-across(t) - 0.014, t * f.half - 0.002], [-across(t) + 0.014,
            t * f.half - 0.002], [-across(t) + 0.014, t * f.half + 0.002], [-across(t) - 0.014, t * f.half + 0.002]], 0.001,
        0.0085)));
        // The coat has no collar: a plain edge round the neck below the linen.
        w.part(coat, neckBand(kit, f, {top: 0.93, bottom: 0.86, ease: 0.02, off: 0.007, gap: 0.45, cols: 20}));
        w.part(LINEN, neckBand(kit, f, {top: 1.05, bottom: 0.92, ease: 0.01, off: 0.018, gap: 0,
            bulge: 0.006, edge: 0.016, cols: 22}));
        const lace = mix(LINEN, '#8d8064', 0.28);
        if (o.tie !== false) {
            w.part(LINEN, tools.stick(kit, new kit.THREE.SphereGeometry(0.017, 10, 6), 0, f.half * 0.925, 0.018));
            [[0.012, 0.6, 0.016], [-0.01, 0.52, 0.021]].forEach(([x, low, lift]) => {
                const y = (t) => t * f.half;
                w.part(LINEN, pressed(kit, [[x * 0.3 - 0.014, y(0.93)], [x * 0.3 + 0.014, y(0.93)],
                    [x + 0.031, y(low + 0.09)], [x - 0.031, y(low + 0.09)]], 0.005, lift, false, true));
                // Its lace end, scalloped.
                const scallops = Array.from({length: 9}, (v, k) => [x + 0.034 - k * 0.0085, y(low + (k % 2 ? 0 : 0.022))]);
                w.part(lace, pressed(kit, [[x - 0.031, y(low + 0.09)], [x + 0.031, y(low + 0.09)], ...scallops], 0.005, lift,
                    false, true));
            });
        }
        const sleeve = w.cloth(coat);
        const linen = w.cloth(LINEN);
        const breeches = w.cloth(mix(vest, '#1c1917', 0.45));
        const boots = w.metal('#4a3120', 0.05, 0.55);
        return w.done({
            hips: breeches,
            arms: w.sleeves('long', sleeve, linen),
            legs: w.legwear('boots', breeches, boots),
            shoe: {shoe: boots, sole: w.metal('#1a1310', 0, 0.8), collar: boots},
            shoegeometry: tools.footwear(kit, {width: 1.04, height: 1.08, sole: 1.5, collar: 0.075}),
            cloth: layered(kit, [
                waistcoatSkirts(tools, w, vest, 0.27),
                coatSkirts(tools, kit, w.fabric(1, coat, 0, CLOTHS.coat), {top: -0.27, hug: true, length: 0.48,
                    flare: 0.15, gap: 0.014, over: 0.002, opening: 0.24, pleats: 6, gathered: true, segments: 36}),
                onLimbs(kit, w.cloth(vest), {limb: 'arm', rows: [[1.4, 0.044], [1.4, 0.069], [1.42, 0.071], [1.65, 0.067],
                    [1.84, 0.062], [1.84, 0.036]]}),
                onLimbs(kit, linen, {limb: 'arm', frill: 0.14, rows: [[1.8, 0.037], [1.96, 0.044], [2.14, 0.054]]}),
                onLimbs(kit, boots, {limb: 'leg', rows: [[1.62, 0.05], [1.45, 0.067], [1.3, 0.078], [1.12, 0.097],
                    [1.1, 0.097], [1.11, 0.09], [1.3, 0.062]]})]),
        });
    },
});
