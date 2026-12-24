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
 * The picture of the eye: a right eye that looks to the exhibit's right, open towards the visitor.
 *
 * What one sees is its half on the side of the nose, cut upright through the middle of the pupil and the fovea; the half on
 * the side of the
 * temple is a layer of its own. In the sheet's frame z runs from the cornea to the retina, x to the person's right, y up, in
 * mm.
 *
 * @module     vrroomsim_phenomena/eye/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {half} from 'vrroomsim_phenomena/eye/half';
import {disc, outline} from 'vrroomsim_phenomena/eye/model';
import {ALONG as PLACES, ciliary, COAT, COUNT, floor, GLOBE, moving, opening, still, valley} from 'vrroomsim_phenomena/eye/shape';

/** Metres for a mm, where the front of the cornea is, and how high the axis runs. */
const SCALE = 0.036;
const FRONT = 0.2;
const HIGH = 0.72;

/** Ridges of the ciliary body in each half. */
const RIDGES = 35;

/** Where the widest place of the lens is in its outline. */
const LENS = (outline(0).length - 1) / 2;

/** The candle: where it stands near and far, and how high it is from its middle (m). */
const CANDLE = {near: 0.55, far: 0.9, high: 0.1};

/** The lines of light: from the cornea to the break, from there to the candle (x in m), and the light at the side (mm). */
const BREAK = {eye: 0.36, candle: 0.41, lean: 0.036, high: 0.156};
const ASIDE = 15;

/** The image once more beside the eye: where its middle is, half its width (m), how much larger, and how many copies blur it. */
const LARGE = {at: [0.66, 0.26, 0.1], wide: 0.2, times: 3, copies: 19};

/** Threads that hold the lens, in each half, two in each valley; points along one (on the ciliary body first) and round it. */
const THREADS = 2 * RIDGES;
const LYING = [54, 47, 41.5];
const ALONG = LYING.length + 5;
const ROUND = 3;

const COLOURS = {sclera: 0xefe9dc, cornea: 0x4f93b3, choroid: 0x7a3b2c, retina: 0xe39a73, fovea: 0xa85a2a, disc: 0xf6dc9c,
    nerve: 0xe9c868, aqueous: 0x5fa9c9, dark: 0x050505, muscle: 0xb4433c,
    vitreous: 0xcfe6ee, iris: 0x4d7ea8, lens: 0xf1ead2, zonules: 0xfdfdf6, body: 0x96705c, top: 0xe0701a,
    foot: 0x1f74c4, spot: 0xffffff, stand: 0x59626b,
    frame: 0x1f9e8f, ground: 0x4a2a22};

/**
 * Where a place in the eye is in the exhibit.
 *
 * @param {number} x To the person's right, mm.
 * @param {number} y Up.
 * @param {number} z Behind the front of the cornea.
 * @returns {Array} [x, y, z] in m: the person's right is towards the visitor
 */
const world = (x, y, z) => [FRONT - z * SCALE, HIGH + y * SCALE, x * SCALE];

/**
 * A place in the half on the side of the nose.
 *
 * @param {number} r From the axis.
 * @param {number} z Behind the front of the cornea.
 * @param {number} angle From the top round to the bottom.
 * @returns {Array}
 */
const far = (r, z, angle) => world(-r * Math.sin(angle), r * Math.cos(angle), z);

/**
 * A place in the half on the side of the temple.
 *
 * @param {number} r From the axis.
 * @param {number} z Behind the front of the cornea.
 * @param {number} angle From the bottom round to the top.
 * @returns {Array}
 */
const near = (r, z, angle) => world(r * Math.sin(angle), -r * Math.cos(angle), z);

/**
 * The place on the outline of the lens this far along it from its widest place.
 *
 * @param {Array} list The outline.
 * @param {number} far In mm; below 0 to the front.
 * @returns {Array} [r, z]
 */
const onLens = (list, far) => {
    const step = Math.sign(far);
    const walk = (i, left) => {
        const [a, b] = [list[i], list[i + step]];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return long < left ? walk(i + step, left - long) : a.map((x, n) => x + (b[n] - x) * left / long);
    };
    return step ? walk((list.length - 1) / 2, Math.abs(far)) : list[(list.length - 1) / 2];
};

/**
 * The threads between the ciliary body and the lens, in one half.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Function} place
 * @returns {Object} BufferGeometry with form(s)
 */
const threads = (THREE, place) => {
    const geometry = new THREE.BufferGeometry();
    const each = ALONG * ROUND;
    const position = new THREE.BufferAttribute(new Float32Array(THREADS * each * 3), 3);
    const corners = [];
    for (let n = 0; n < THREADS; n++) {
        for (let i = 0; i < ALONG - 1; i++) {
            for (let k = 0; k < ROUND; k++) {
                const [a, b] = [i * ROUND + k, i * ROUND + (k + 1) % ROUND].map((x) => n * each + x);
                corners.push(a, b, b + ROUND, a, b + ROUND, a + ROUND);
            }
        }
        const last = n * each + (ALONG - 1) * ROUND;
        corners.push(n * each, n * each + 2, n * each + 1, last, last + 1, last + 2);
    }
    geometry.setAttribute('position', position);
    geometry.setIndex(corners);
    geometry.form = (s) => {
        const ring = s.lens.ring / 2;
        // They hold the lens before its widest place, at it, and behind.
        const holds = [-1.5, 0, 1].map((x) => onLens(s.outline, x));
        for (let n = 0; n < THREADS; n++) {
            const hold = holds[n % 3];
            // Through the middle of a valley, two side by side.
            const angle = Math.PI * (Math.floor(n / 2) + 0.5 + (n % 2 ? 0.08 : -0.08)) / RIDGES;
            const lying = LYING.map((at) => {
                const [r, z] = ciliary(at, angle, ring);
                return [r + valley(at) - 0.05, z + 0.03];
            });
            const wall = ciliary(37.5, angle, ring);
            const from = [wall[0] + valley(37.5) - 0.06, wall[1] + (n % 3 - 1) * 0.12];
            // A slack thread hangs a little out of its straight line, one this way, the next that way.
            const slack = (1 - s.tension) * 0.1 * (n % 2 ? 1 : -1);
            for (let i = 0; i < ALONG; i++) {
                const k = (i - LYING.length) / (ALONG - 1 - LYING.length);
                const [r, z] = k < 0 ? lying[i] : [from[0] + (hold[0] - from[0]) * k,
                    from[1] + (hold[1] - from[1]) * k + slack * Math.sin(Math.PI * k)];
                for (let q = 0; q < ROUND; q++) {
                    const round = 2 * Math.PI * q / ROUND;
                    position.setXYZ(n * each + i * ROUND + q, ...place(r, z + 0.03 * Math.cos(round),
                        angle + 0.03 * Math.sin(round) / r));
                }
            }
        }
        position.needsUpdate = true;
        geometry.computeVertexNormals();
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        return geometry;
    };
    return geometry;
};

/**
 * Straight thin rods between places, many in one drawn piece.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} kit
 * @param {number} count
 * @param {number} thick Radius, m.
 * @returns {Object} THREE.InstancedMesh with put(i, from, to, colour); without from it is not shown
 */
const sticks = (THREE, kit, count, thick) => {
    const made = kit.swarm(count, kit.shape.rod(1, 1, null, null, {sides: 8}), kit.paint(0xffffff, {light: true}));
    const [up, way, at, size] = [new THREE.Vector3(0, 1, 0), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const [turn, matrix, tint] = [new THREE.Quaternion(), new THREE.Matrix4(), new THREE.Color()];
    made.userData.plain = true;
    made.link = (i, from, to, colour, wide = thick) => {
        const long = from ? Math.hypot(...to.map((x, n) => x - from[n])) : 0;
        if (long < 1e-6) {
            matrix.makeScale(0, 0, 0);
        } else {
            way.set(...to.map((x, n) => (x - from[n]) / long));
            at.set(...to.map((x, n) => (x + from[n]) / 2));
            matrix.compose(at, turn.setFromUnitVectors(up, way), size.set(wide, long, wide));
        }
        made.setMatrixAt(i, matrix);
        made.setColorAt(i, tint.set(colour));
        made.instanceMatrix.needsUpdate = true;
        made.instanceColor.needsUpdate = true;
    };
    return made;
};

/**
 * A shape all in one colour, to be joined with others of other colours.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} geometry
 * @param {number} colour
 * @returns {Object} The same geometry
 */
const ink = (THREE, geometry, colour) => {
    const c = new THREE.Color(colour);
    const count = geometry.attributes.position.count;
    const all = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
        c.toArray(all, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(all, 3));
    return geometry;
};

/**
 * The same candle flat, as its image is, facing z.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} kit
 * @returns {Object} BufferGeometry with colours
 */
const flatCandle = (THREE, kit) => {
    const flame = [[0, 0.45], [0.09, 0.52], [0.12, 0.62], [0.105, 0.71], [0.07, 0.8], [0.03, 0.91], [0, 1]];
    return kit.piece([
        [[[-0.42, -1], [0.42, -1], [0.42, -0.9], [0.2, -0.8], [-0.2, -0.8], [-0.42, -0.9]], 0x2f7d6d, 0],
        [[[-0.17, -0.8], [0.17, -0.8], [0.17, 0.4], [-0.17, 0.4]], 0xf3efe2, 0],
        [[[-0.02, 0.4], [0.02, 0.4], [0.02, 0.51], [-0.02, 0.51]], 0x333333, 0.02],
        [[...flame, ...flame.slice(1, -1).reverse().map(([x, y]) => [-x, y])], 0xf6a81c, 0],
    ].map(([outline, colour, z]) => ink(THREE, kit.shape.plate(outline, 0.01, {at: [0, 0, z]}), colour)),
    kit.paint(0xffffff, {vertex: true})).geometry;
};

/**
 * A candle, its middle at the origin, from -1 to 1 along y.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} kit
 * @returns {Object} BufferGeometry with colours
 */
const candle = (THREE, kit) => {
    const inked = (geometry, colour) => ink(THREE, geometry, colour);
    return kit.piece([
        inked(kit.shape.lathe([[0, -1], [0.42, -1], [0.42, -0.9], [0.2, -0.8], [0, -0.8]], null, null, {sides: 24,
            sharp: true}), 0x2f7d6d),
        inked(kit.shape.rod(0.17, 1.2, [0, -0.2, 0], null, {sides: 20}), 0xf3efe2),
        inked(kit.shape.rod(0.02, 0.12, [0, 0.45, 0], null, {sides: 8}), 0x333333),
        inked(kit.shape.lathe([[0, 0.45], [0.09, 0.52], [0.12, 0.62], [0.07, 0.8], [0, 1]], null, null, {sides: 16}), 0xf6a81c),
    ], kit.paint(0xffffff, {vertex: true, rough: 0.7}));
};

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent The group it is drawn in.
 * @param {Object} options.kit
 * @returns {Object} {nodes, tags, draw(state), dispose()}
 */
export const create = (THREE, {parent, kit}) => {
    const nodes = {};
    const node = (id, ...meshes) => {
        nodes[id] = new THREE.Group();
        meshes.forEach((mesh) => nodes[id].add(mesh));
        parent.add(nodes[id]);
        return nodes[id];
    };
    const looks = {
        sclera: kit.paint(COLOURS.sclera, {rough: 0.5}), choroid: kit.paint(COLOURS.choroid), retina: kit.paint(COLOURS.retina),
        cornea: kit.paint(COLOURS.cornea, {clear: 0.17, rough: 0.1}),
        aqueous: kit.paint(COLOURS.aqueous, {clear: 0.07, rough: 0.2}),
        vitreous: kit.paint(COLOURS.vitreous, {clear: 0.14, rough: 0.2}), iris: kit.paint(COLOURS.iris),
        dark: kit.paint(COLOURS.dark, {light: true}), lens: kit.paint(COLOURS.lens, {clear: 0.9, rough: 0.2}),
        body: kit.paint(COLOURS.body), muscle: kit.paint(COLOURS.muscle), fovea: kit.paint(COLOURS.fovea),
        edge: kit.paint(COLOURS.dark),
        zonules: kit.paint(COLOURS.zonules, {clear: 0.99}),
    };
    // The lens is drawn before its threads and hides those behind it.
    looks.lens.depthWrite = true;
    // The ridges of the ciliary body reach in to the ring, the valleys stand back from it.
    const ripple = (i, angle) => valley(PLACES[i]) * (1 - Math.cos(angle * RIDGES * 2)) / 2;
    const ways = {body: {sides: 3 * RIDGES, ripple}, iris: {sides: 30}, muscle: {sides: 30}, dark: {sides: 20}, edge: {sides: 30},
        aqueous: {sides: 30}};
    const temple = node('nearhalf');
    const forms = [];
    const both = (id, count, into = id) => [far, near].map((place, side) => {
        const geometry = half(THREE, count, place, ways[id]);
        const mesh = kit.mesh(geometry, looks[id]);
        // The pupil is a hole: only the closed eye is dark in there.
        if (side || id === 'dark') {
            temple.add(mesh);
        } else if (nodes[into]) {
            nodes[into].add(mesh);
        } else {
            node(into, mesh);
        }
        return geometry;
    });
    const sides = [1, -1].map(still);
    Object.entries({sclera: COAT, choroid: COAT, retina: COAT, vitreous: COAT, fovea: COUNT.fovea, cornea: COUNT.cornea})
        .forEach(([id, count]) => both(id, count).forEach((g, i) => g.form(...sides[i][id])));
    [['iris', COUNT.iris], ['lens', LENS + 1], ['body', COUNT.body, 'ciliary'], ['muscle', COUNT.muscle, 'ciliary'],
        ['edge', COUNT.edge, 'pupil'], ['dark', COUNT.dark], ['aqueous', COUNT.aqueous]].forEach(([id, count, into]) => {
        const pair = both(id, count, into);
        forms.push((all) => pair.forEach((g, i) => g.form(...all[i][id])));
    });
    const strings = [far, near].map((place) => threads(THREE, place));
    const held = strings.map((geometry) => kit.mesh(geometry, looks.zonules));
    held.forEach((mesh) => {
        mesh.renderOrder = 2;
    });
    node('zonules', held[0]);
    temple.add(held[1]);

    // Closed, the eye shows no cut through what is clear: this hides it, and is itself not to be seen.
    const veil = new THREE.MeshBasicMaterial({colorWrite: false, transparent: true, opacity: 0, depthWrite: true});
    const shut = kit.mesh(kit.shape.plate(opening().map(([z, y]) => world(0, y, z).slice(0, 2)), 0.0003,
        {at: [0, 0, 0.0001]}), veil);
    shut.renderOrder = -1;
    shut.userData.plain = true;
    temple.add(shut);

    // On the retina: a flat round place whose face looks to the middle of the globe.
    const middle = new THREE.Vector3(...world(0, 0, GLOBE.middle));
    const onRetina = (x, y, lift = 0) => world(x, y, floor(Math.hypot(x, y), lift));
    const facing = (mesh, at) => {
        mesh.position.set(...at);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), middle.clone().sub(mesh.position).normalize());
        return mesh;
    };
    const flat = (wide, colour) => kit.mesh(kit.shape.rod(wide / 2 * SCALE, 0.06 * SCALE, null, null, {sides: 28}),
        kit.paint(colour));
    const blind = disc('right');
    const spot = facing(flat(1.9, COLOURS.disc), onRetina(blind.x, blind.y, 0.02));
    // The sheet's 1.9 by 1.75 mm.
    spot.scale.x = 1.75 / 1.9;
    node('disc').add(spot);
    const out = spot.position.clone().sub(middle).normalize();
    const nerve = kit.mesh(kit.shape.rod(1.7 * SCALE, 6.5 * SCALE, null, null, {sides: 28}), kit.paint(COLOURS.nerve));
    nerve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    nerve.position.copy(middle).addScaledVector(out, (GLOBE.back - 0.8 + 3.25) * SCALE);
    node('nerve').add(nerve);

    const thing = candle(THREE, kit);
    thing.scale.setScalar(CANDLE.high);
    nodes.object = thing;
    parent.add(thing);
    const lamp = kit.mesh(kit.shape.ball(0.045, [CANDLE.far - 0.02, HIGH + 0.4, 0]), new THREE.MeshBasicMaterial());
    node('lamp', lamp);
    const rays = sticks(THREE, kit, 62, 0.0035);
    const glow = kit.mesh(kit.shape.ball(0.018), kit.paint(COLOURS.spot, {light: true}));
    glow.userData.plain = true;
    // The colours of the lines, once more where they begin.
    const ends = [COLOURS.top, COLOURS.foot].map((colour) => kit.mesh(kit.shape.ball(0.012), kit.paint(colour, {light: true})));
    ends.forEach((mesh) => {
        mesh.userData.plain = true;
    });
    node('rays', rays, glow, ...ends);
    const small = candle(THREE, kit).geometry;
    const [sharp, blurred] = [[1, {vertex: true, light: true}], [7, {vertex: true, light: true, clear: 0.28}]]
        .map(([count, how]) => kit.swarm(count, small, kit.paint(0xffffff, how)));
    const lit = kit.mesh(kit.shape.ball(0.011), kit.paint(COLOURS.spot, {light: true}));
    [sharp, blurred, lit].forEach((mesh) => {
        mesh.userData.plain = true;
    });
    node('image', sharp, blurred, lit);

    // The same image larger, for who stands further off: the ring on the retina and the frame have one colour.
    const [cx, cy, cz] = LARGE.at;
    const ground = kit.mesh(kit.shape.rod(LARGE.wide, 0.016, LARGE.at, [Math.PI / 2, 0, 0], {sides: 48}),
        kit.paint(COLOURS.ground, {rough: 0.9}));
    const reach = LARGE.wide / LARGE.times / SCALE;
    const ring = Array.from({length: 24}, (_, i) => onRetina(reach * Math.cos(Math.PI * i / 12), reach * Math.sin(Math.PI * i / 12),
        0.1));
    const frame = kit.piece([kit.shape.pipe(LARGE.wide, LARGE.wide + 0.012, 0.03, LARGE.at, [Math.PI / 2, 0, 0]),
        kit.shape.tube(ring, 0.0035, {sides: 6, steps: 48, closed: true})], kit.paint(COLOURS.frame, {rough: 0.6}));
    const flatly = flatCandle(THREE, kit);
    const large = [[1, {vertex: true, light: true}], [LARGE.copies, {vertex: true, light: true, clear: 0.13}]]
        .map(([count, how]) => kit.swarm(count, flatly, kit.paint(0xffffff, how)));
    node('closeup', ground, frame, ...large);
    [ground, frame, ...large].forEach((mesh) => {
        mesh.userData.plain = true;
    });

    const stand = kit.piece([kit.shape.rod(0.2, 0.03, [-0.27, 0.015, 0]), kit.shape.rod(0.022, 0.26, [-0.27, 0.16, 0])],
        kit.paint(COLOURS.stand, {metal: 0.4, rough: 0.5}));
    parent.add(stand);

    const [dim, bright] = [new THREE.Color(0x3a3220), new THREE.Color(0xfff6c8)];
    const [place, turned, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()];
    let formed = '';

    /**
     * The larger image: blurred, every point of it is spread evenly over a round patch, in true proportion.
     *
     * @param {Object} s The state.
     * @param {boolean} isSharp
     */
    const drawLarge = (s, isSharp) => {
        const {top, foot, blur} = s.picture;
        const more = SCALE * LARGE.times;
        const high = Math.abs(top - foot) / 2 * more;
        turned.setFromAxisAngle(new THREE.Vector3(0, 0, 1), top < foot ? Math.PI : 0);
        large.forEach((swarm, n) => {
            swarm.visible = isSharp === !n && !s.spot.shown;
            for (let i = 0; i < swarm.count; i++) {
                // Spread over the patch like the seeds of a sunflower, in an order that favours no side.
                const seed = i * 7 % swarm.count;
                const [r, angle] = [n ? blur / 2 * more * Math.sqrt((seed + 0.5) / swarm.count) : 0, seed * 2.39996];
                swarm.setMatrixAt(i, place.compose(new THREE.Vector3(cx + r * Math.cos(angle),
                    cy + (top + foot) / 2 * more + r * Math.sin(angle), cz + 0.01), turned, size.set(high, high, high)));
            }
            swarm.instanceMatrix.needsUpdate = true;
        });
        [ground, frame].forEach((mesh) => {
            mesh.visible = !s.spot.shown;
        });
    };

    const drawImage = (s) => {
        const {top, foot, blur} = s.picture;
        const isSharp = Math.abs(s.optics.behind) < 0.03;
        sharp.visible = isSharp;
        blurred.visible = !isSharp;
        const swarm = isSharp ? sharp : blurred;
        // Upside down, as high as the lines of light say. Blurred: each point of it is spread over a round patch.
        const high = Math.abs(top - foot) / 2 * SCALE;
        size.set(high * 0.35, high, high);
        turned.setFromAxisAngle(new THREE.Vector3(1, 0, 0), top < foot ? Math.PI : 0);
        for (let i = 0; i < swarm.count; i++) {
            const [r, angle] = [i ? blur / 2 : 0, Math.PI * i / 3];
            const at = onRetina(r * Math.cos(angle), (top + foot) / 2 + r * Math.sin(angle), 0.25);
            swarm.setMatrixAt(i, place.compose(new THREE.Vector3(...at), turned, size));
        }
        swarm.instanceMatrix.needsUpdate = true;
        drawLarge(s, isSharp);
    };

    const drawRays = (s, x) => {
        let n = 0;
        s.beams.forEach((beam, e) => {
            const [colour, end] = e ? [COLOURS.foot, -1] : [COLOURS.top, 1];
            beam.forEach(({points, focus, steep}, k) => {
                const list = points.map(([z, y]) => world(0, y, z));
                // Before the eye as steep as they really come. The way to the thing is far too long to draw: it is left out.
                // Each ends on the slanted line that marks the break.
                const lean = BREAK.lean / BREAK.high;
                const before = (from, at) => {
                    const x = (at + lean * (from[1] + steep * from[0] - HIGH)) / (1 + lean * steep);
                    return [x, from[1] - steep * (x - from[0]), 0];
                };
                const show = (from) => (s.spot.shown ? null : from);
                rays.link(n++, show(before(list[0], BREAK.eye)), list[0], colour);
                list.slice(0, 4).forEach((from, i) => rays.link(n++, show(from), list[i + 1], colour));
                const tip = [x, HIGH + end * CANDLE.high, 0];
                rays.link(n++, show(tip), before(tip, BREAK.candle), colour);
                // Beyond the retina no light goes on: dashes to where they would meet.
                const beyond = s.optics.behind > 0.03 && k !== 1;
                const goal = world(0, focus[1], focus[0]);
                const on = (q) => list[4].map((c, i) => c + (goal[i] - c) * q);
                [0.1, 0.45, 0.8].forEach((q) => rays.link(n++, beyond ? on(q) : null, on(q + 0.2), 0x9aa3ab, 0.0018));
            });
        });
        [BREAK.eye, BREAK.candle].forEach((at) => rays.link(n++, s.spot.shown ? null : [at - BREAK.lean, HIGH - BREAK.high, 0],
            [at + BREAK.lean, HIGH + BREAK.high, 0], 0xb9c0c6, 0.0025));
        const seen = s.spot.shown;
        ends.forEach((mesh, e) => {
            mesh.visible = !seen;
            mesh.position.set(x, HIGH + (e ? -1 : 1) * CANDLE.high, 0);
        });
        [glow, lit].forEach((mesh) => {
            mesh.visible = seen;
            mesh.position.set(0, HIGH, 0);
        });
        // It bends at every face, most at the cornea.
        const {points, steep} = s.spot.line;
        const list = points.slice(0, 4).map((p) => world(p.x, p.y, p.z));
        const from = world(points[0].x - steep.x * ASIDE, points[0].y - steep.y * ASIDE, -ASIDE);
        const to = onRetina(s.spot.image.x, s.spot.image.y, 0.05);
        const all = [from, ...list, to];
        list.concat([to]).forEach((next, i) => rays.link(n++, seen ? all[i] : null, next, COLOURS.spot));
        if (!seen) {
            return;
        }
        glow.position.set(...from);
        lit.position.set(...to);
    };

    return {
        nodes,
        tags: {
            cornea: {at: [0.26, 1.08, 0.1], to: world(-1, 4, 1.2)}, sclera: {at: [-0.66, 1.12, 0.1], to: world(-1, 10.6, 18.3)},
            nerve: {at: [-0.86, 1.0, 0], to: nerve.position.toArray()},
            choroid: {at: [-0.82, 0.42, 0.1], to: world(-0.3, -7.5, 21.5)}, retina: {at: [-0.86, 0.56, 0.1],
                to: world(-0.3, -4, 23.4)},
            fovea: {at: [-0.86, 0.7, 0.12], to: onRetina(0, 0)},
            disc: {at: [-0.4, 1.24, 0.2], to: onRetina(blind.x, blind.y + 0.5)},
            vitreous: {at: [-0.36, 0.24, 0.2], to: world(0, -6, 15)}, iris: {at: [0.3, 0.98, 0.1], to: world(-0.05, 4.8, 3.4)},
            pupil: {at: [0.28, 0.44, 0.1], to: world(0, -0.8, 3.5)}, aqueous: {at: [0.32, 0.54, 0.1], to: world(-0.05, -2.4, 2)},
            lens: {at: [-0.02, 1.22, 0.15], to: world(0, 3.2, 5)}, zonules: {at: [0.16, 0.3, 0.12], to: world(-0.3, -5.2,
                5.15)},
            ciliary: {at: [-0.02, 0.22, 0.12], to: world(0, -6.9, 4.16)}, object: {at: [0.72, 0.56, 0.08], to: [0, -0.8, 0]},
            lamp: {at: [0.78, 1.2, 0], to: [CANDLE.far - 0.02, HIGH + 0.4, 0]},
            image: {at: [-0.4, 0.5, 0.16], to: onRetina(0, -1, 0.3)},
            closeup: {at: [0.66, 0.02, 0.14], to: [cx, cy - LARGE.wide, cz]},
            rays: {at: [0.56, 0.98, 0.05], to: [0.45, HIGH + 0.095, 0]}, nearhalf: {at: [-0.3, 1.24, 0.44], to: world(8, 8, 13)},
        },
        draw(s) {
            const key = [s.a, s.pupil].join('|');
            if (key !== formed) {
                formed = key;
                const all = [1, -1].map((side) => Object.assign(moving(s, side), {lens: [s.outline.slice(0, LENS + 1),
                    s.outline.slice(LENS).reverse()]}));
                forms.forEach((form) => form(all));
                strings.forEach((g) => g.form(s));
            }
            const x = CANDLE.far + (CANDLE.near - CANDLE.far) * s.comes;
            thing.position.set(x, HIGH, 0);
            lamp.material.color.copy(dim).lerp(bright, s.lit);
            drawImage(s);
            drawRays(s, x);
            // The one ray of the blind spot's moment runs elsewhere: its name goes with it, half way to the eye.
            this.tags.rays.to = s.spot.shown ? glow.position.toArray().map((c, i) => (c + world(0, 0, 0)[i]) / 2)
                : [0.45, HIGH + 0.095, 0];
        },
        dispose() {
            lamp.material.dispose();
            veil.dispose();
            Object.values(nodes).forEach((n) => parent.remove(n));
            parent.remove(stand);
        },
    };
};
