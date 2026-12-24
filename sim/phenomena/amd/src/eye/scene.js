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

/** Metres for a mm, where the front of the cornea is, and how high the axis runs. */
const SCALE = 0.036;
const FRONT = 0.2;
const HIGH = 0.72;

/** The globe: its middle, and the outsides of its coats and the inside of the last. How thick each is, is a drawing choice. */
const GLOBE = 13.03;
const COATS = {sclera: 12, choroid: 11.35, retina: 11.2, inside: 10.97};

/** The edge of the cornea, half its 12 mm. */
const EDGE = 6;

/** How far the retina reaches forward. */
const RETINAEDGE = 8.6;

/** The candle: where it stands near and far, and how high it is from its middle (m). */
const CANDLE = {near: 0.55, far: 0.9, high: 0.1};

/** Threads that hold the lens, in each half, and points along one and round it. */
const THREADS = 42;
const ALONG = 7;
const ROUND = 4;

const COLOURS = {sclera: 0xefe9dc, cornea: 0xa9d6ea, choroid: 0x7a3b2c, retina: 0xe39a73, fovea: 0xa85a2a, disc: 0xf6dc9c,
    nerve: 0xe9c868,
    vitreous: 0xcfe6ee, iris: 0x4d7ea8, lens: 0xf4d58a, zonules: 0xfdfdf6, ciliary: 0xb4433c, top: 0xe0701a,
    foot: 0x1f74c4, spot: 0xffffff, stand: 0x59626b};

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

const line = (count, of) => Array.from({length: count}, (_, i) => of(i / (count - 1)));

/**
 * How far a face with the sheet's radius and conic constant lies behind its pole.
 *
 * @param {number} r From the axis.
 * @param {number} radius
 * @param {number} conic
 * @returns {number}
 */
const face = (r, radius, conic) => r * r / (radius * (1 + Math.sqrt(1 - (1 + conic) * r * r / (radius * radius))));

/**
 * A coat of the globe from its back pole forward to a plane.
 *
 * @param {number} radius
 * @param {number} z Where it ends.
 * @param {number} count
 * @returns {Array}
 */
const coat = (radius, z, count) => {
    const end = Math.acos((z - GLOBE) / radius);
    return line(count, (k) => [radius * Math.sin(end * k), GLOBE + radius * Math.cos(end * k)]);
};

/** What does not move. */
const still = () => {
    // The outer coat ends at the edge of the cornea, inside and outside.
    const rim = GLOBE - Math.sqrt(COATS.sclera ** 2 - EDGE ** 2);
    const inner = 0.55 + face(EDGE, 6.5, -0.25);
    return {
        sclera: [coat(COATS.choroid, inner, 30), coat(COATS.sclera, rim, 30)],
        choroid: [coat(COATS.retina, RETINAEDGE - 0.6, 30), coat(COATS.choroid, RETINAEDGE - 0.6, 30)],
        retina: [coat(COATS.inside, RETINAEDGE, 30), coat(COATS.retina, RETINAEDGE, 30)],
        cornea: [line(14, (k) => [EDGE * k, face(EDGE * k, 7.8, -0.25)]), line(14, (k) => [EDGE * k, 0.55 + face(EDGE * k,
            6.5, -0.25)])],
        vitreous: [line(30, (k) => {
            const r = 9.8 * k;
            return [r, r < 4.8 ? 7.4 - 0.045 * r * r : 6.36 + 0.09 * (r - 4.8) ** 2];
        }), coat(10.9, 8.7, 30)],
    };
};

/**
 * What moves: iris, lens, ciliary body.
 *
 * @param {Object} s The model's state.
 * @returns {Object} {id: [front, back]}
 */
const moving = (s) => {
    const {front} = s.lens;
    const hole = s.pupil / 2;
    const rest = front.at + face(Math.min(3, hole), front.radius, front.conic) - 0.12;
    const iris = line(12, (k) => {
        const r = hole + (6.7 - hole) * k;
        return [r, rest + (4.35 - rest) * k * k];
    });
    const list = s.outline;
    const middle = (list.length - 1) / 2;
    const ring = s.lens.ring / 2;
    // From the root of the iris over the ridged part, whose innermost edge is the ring, to the smooth part.
    const inward = [[7.05, 4.4], [6.5, 4.5], [ring + 0.2, 4.8], [ring, 5.15], [ring + 0.35, 5.7], [ring + 1.1, 6.3], [7.9, 7],
        [8.9, 7.7], [9.75, 8.3]];
    return {
        iris: [iris.map(([r, z]) => [r, z - 0.32]), iris],
        lens: [list.slice(0, middle + 1), list.slice(middle).reverse()],
        ciliary: [inward.map(([, z]) => [Math.sqrt(COATS.choroid ** 2 - (z - GLOBE) ** 2) - 0.02, z]), inward],
    };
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
        corners.push(n * each, n * each + 2, n * each + 1, n * each, n * each + 3, n * each + 2, last, last + 1, last + 2,
            last, last + 2,
            last + 3);
    }
    geometry.setAttribute('position', position);
    geometry.setIndex(corners);
    geometry.form = (s) => {
        const [edge, ring] = [s.lens.width / 2, s.lens.ring / 2];
        const list = s.outline;
        const middle = (list.length - 1) / 2;
        // They hold the lens a little before its widest place, at it, and a little behind.
        const holds = [list[middle - 5], [edge, list[middle][1]], list[middle + 5]];
        for (let n = 0; n < THREADS; n++) {
            const hold = holds[n % 3];
            const from = [ring + 0.12, 5.15 + (n % 3 - 1) * 0.3];
            const angle = Math.PI * (n + 0.5) / THREADS;
            // A slack thread hangs out of its straight line, one this way, the next that way.
            const slack = (1 - s.tension) * 0.2 * (n % 2 ? 1 : -1);
            for (let i = 0; i < ALONG; i++) {
                const k = i / (ALONG - 1);
                const r = from[0] + (hold[0] - 0.03 - from[0]) * k;
                const z = from[1] + (hold[1] - from[1]) * k + slack * Math.sin(Math.PI * k);
                for (let q = 0; q < ROUND; q++) {
                    const round = 2 * Math.PI * q / ROUND;
                    position.setXYZ(n * each + i * ROUND + q, ...place(r, z + 0.045 * Math.cos(round),
                        angle + 0.045 * Math.sin(round) / r));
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
    made.link = (i, from, to, colour) => {
        const long = from ? Math.hypot(...to.map((x, n) => x - from[n])) : 0;
        if (long < 1e-6) {
            matrix.makeScale(0, 0, 0);
        } else {
            way.set(...to.map((x, n) => (x - from[n]) / long));
            at.set(...to.map((x, n) => (x + from[n]) / 2));
            matrix.compose(at, turn.setFromUnitVectors(up, way), size.set(thick, long, thick));
        }
        made.setMatrixAt(i, matrix);
        made.setColorAt(i, tint.set(colour));
        made.instanceMatrix.needsUpdate = true;
        made.instanceColor.needsUpdate = true;
    };
    return made;
};

/**
 * A candle, its middle at the origin, from -1 to 1 along y.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} kit
 * @returns {Object} BufferGeometry with colours
 */
const candle = (THREE, kit) => {
    const inked = (geometry, colour) => {
        const c = new THREE.Color(colour);
        const count = geometry.attributes.position.count;
        const all = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            c.toArray(all, i * 3);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(all, 3));
        return geometry;
    };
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
        cornea: kit.paint(COLOURS.cornea, {clear: 0.4, rough: 0.1}), vitreous: kit.paint(COLOURS.vitreous, {clear: 0.14,
            rough: 0.2}),
        iris: kit.paint(COLOURS.iris), lens: kit.paint(COLOURS.lens, {clear: 0.75, rough: 0.2}),
            ciliary: kit.paint(COLOURS.ciliary),
        zonules: kit.paint(COLOURS.zonules),
    };
    // The ridged part of the ciliary body: its ridges stand back from the ring, never inward of it.
    const ripple = (i, angle) => ([0, 0, 0.12, 0, 0.18, 0.12, 0, 0, 0][i] || 0) * (1 - Math.cos(angle * 70)) / 2;
    const ways = {ciliary: {sides: 140, ripple}};
    const temple = node('nearhalf');
    const forms = [];
    const both = (id, count) => [far, near].map((place, side) => {
        const geometry = half(THREE, count, place, ways[id]);
        const mesh = kit.mesh(geometry, looks[id]);
        if (side) {
            temple.add(mesh);
        } else {
            node(id, mesh);
        }
        return geometry;
    });
    Object.entries(still()).forEach(([id, [front, back]]) => both(id, front.length).forEach((g) => g.form(front, back)));
    [['iris', 12], ['lens', (outline(0).length + 1) / 2], ['ciliary', 9]].forEach(([id, count]) => {
        const pair = both(id, count);
        forms.push((all) => pair.forEach((g) => g.form(...all[id])));
    });
    const strings = [far, near].map((place) => threads(THREE, place));
    node('zonules', kit.mesh(strings[0], looks.zonules));
    temple.add(kit.mesh(strings[1], looks.zonules));

    // On the retina: a flat round place whose face looks to the middle of the globe.
    const middle = new THREE.Vector3(...world(0, 0, GLOBE));
    const onRetina = (x, y, lift = 0) => {
        const h = Math.hypot(x, y);
        return world(x, y, GLOBE + Math.sqrt((COATS.inside - lift) ** 2 - h * h));
    };
    const facing = (mesh, at) => {
        mesh.position.set(...at);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), middle.clone().sub(mesh.position).normalize());
        return mesh;
    };
    const flat = (wide, colour) => kit.mesh(kit.shape.rod(wide / 2 * SCALE, 0.06 * SCALE, null, null, {sides: 28}),
        kit.paint(colour));
    node('fovea').add(facing(flat(1.5, COLOURS.fovea), onRetina(0, 0, 0.02)));
    const blind = disc('right');
    const spot = facing(flat(1.9, COLOURS.disc), onRetina(blind.x, blind.y, 0.02));
    // The sheet's 1.9 by 1.75 mm.
    spot.scale.x = 1.75 / 1.9;
    node('disc').add(spot);
    const out = spot.position.clone().sub(middle).normalize();
    const nerve = kit.mesh(kit.shape.rod(1.5 * SCALE, 6.5 * SCALE, null, null, {sides: 28}), kit.paint(COLOURS.nerve));
    nerve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), out);
    nerve.position.copy(middle).addScaledVector(out, (COATS.choroid + 0.2 + 3.25) * SCALE);
    node('nerve').add(nerve);

    const thing = candle(THREE, kit);
    thing.scale.setScalar(CANDLE.high);
    nodes.object = thing;
    parent.add(thing);
    const lamp = kit.mesh(kit.shape.ball(0.045, [CANDLE.far - 0.02, HIGH + 0.4, 0]), new THREE.MeshBasicMaterial());
    node('lamp', lamp);
    const rays = sticks(THREE, kit, 38, 0.0035);
    const glow = kit.mesh(kit.shape.ball(0.018), kit.paint(COLOURS.spot, {light: true}));
    glow.userData.plain = true;
    node('rays', rays, glow);
    const small = candle(THREE, kit).geometry;
    const [sharp, blurred] = [[1, {vertex: true, light: true}], [7, {vertex: true, light: true, clear: 0.28}]]
        .map(([count, how]) => kit.swarm(count, small, kit.paint(0xffffff, how)));
    const lit = kit.mesh(kit.shape.ball(0.011), kit.paint(COLOURS.spot, {light: true}));
    [sharp, blurred, lit].forEach((mesh) => {
        mesh.userData.plain = true;
    });
    node('image', sharp, blurred, lit);

    const stand = kit.piece([kit.shape.rod(0.2, 0.03, [-0.27, 0.015, 0]), kit.shape.rod(0.022, 0.26, [-0.27, 0.16, 0])],
        kit.paint(COLOURS.stand, {metal: 0.4, rough: 0.5}));
    parent.add(stand);

    const [dim, bright] = [new THREE.Color(0x3a3220), new THREE.Color(0xfff6c8)];
    const [place, turned, size] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()];
    let formed = '';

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
            const at = onRetina(r * Math.cos(angle), (top + foot) / 2 + r * Math.sin(angle), 0.35);
            swarm.setMatrixAt(i, place.compose(new THREE.Vector3(...at), turned, size));
        }
        swarm.instanceMatrix.needsUpdate = true;
    };

    const drawRays = (s, x) => {
        let n = 0;
        s.beams.forEach((beam, e) => {
            const [colour, end] = e ? [COLOURS.foot, -1] : [COLOURS.top, 1];
            beam.forEach(({points, focus}, k) => {
                const list = points.map(([z, y]) => world(0, y, z));
                // From one point of a near thing; side by side from one that is far away.
                const first = [x,
                    HIGH + end * CANDLE.high + (1 - s.comes) * (list[0][1] - beam[1].points[0][1] * SCALE - HIGH), 0];
                // While a spot of light goes by at the side, only its own line is shown.
                [first, ...list.slice(0, 4)].forEach((from, i) => rays.link(n++, s.spot.shown ? null : from, list[i], colour));
                // Beyond the retina, where they would meet: only to show that this is behind it.
                const beyond = s.optics.behind > 0.03 && k !== 1;
                rays.link(n++, beyond ? list[4] : null, world(0, focus[1], focus[0]), 0x9aa3ab);
            });
        });
        const seen = s.spot.shown;
        [glow, lit].forEach((mesh) => {
            mesh.visible = seen;
            mesh.position.set(0, HIGH, 0);
        });
        if (!seen) {
            rays.link(n++, null, null, COLOURS.spot);
            rays.link(n++, null, null, COLOURS.spot);
            return;
        }
        const turn = Math.PI / 180;
        const from = [FRONT + 0.6, HIGH + 0.6 * Math.tan(s.spot.up * turn), 0.6 * Math.tan(s.spot.right * turn)];
        const to = onRetina(s.spot.image.x, s.spot.image.y, 0.1);
        const pupil = world(0, 0, s.lens.front.at - 0.1);
        rays.link(n++, from, pupil, COLOURS.spot);
        rays.link(n++, pupil, to, COLOURS.spot);
        glow.position.set(...from);
        lit.position.set(...to);
    };

    return {
        nodes,
        tags: {
            cornea: {at: [0.24, 1.0, 0.1], to: world(-1, 4, 1.2)}, sclera: {at: [-0.62, 1.2, 0.1], to: world(-1, 10.6, 18.3)},
            nerve: {at: [-0.86, 1.0, 0], to: nerve.position.toArray()},
            choroid: {at: [-0.82, 0.42, 0.1], to: world(-0.3, -7.5, 21.5)}, retina: {at: [-0.86, 0.56, 0.1],
                to: world(-0.3, -4, 23.4)},
            fovea: {at: [-0.86, 0.7, 0.12], to: onRetina(0, 0)}, disc: {at: [-0.86, 0.84, 0.12], to: onRetina(blind.x,
                blind.y)},
            vitreous: {at: [-0.36, 0.24, 0.2], to: world(0, -6, 15)}, iris: {at: [0.3, 0.88, 0.1], to: world(-0.3, 4.5, 3.9)},
            lens: {at: [-0.05, 1.22, 0.15], to: world(0, 2.5, 5)}, zonules: {at: [0.16, 0.3, 0.12], to: world(-0.3, -5.2,
                5.15)},
            ciliary: {at: [-0.02, 0.22, 0.12], to: world(0, -7, 5.9)}, object: {at: [0.72, 0.56, 0.08], to: [0, -0.8, 0]},
            lamp: {at: [0.78, 1.2, 0], to: [CANDLE.far - 0.02, HIGH + 0.4, 0]}, image: {at: [-0.36, 0.86, 0.14],
                to: onRetina(0, 1, 0.3)},
            rays: {at: [0.56, 0.98, 0.05], to: [0.45, HIGH + 0.09, 0]}, nearhalf: {at: [-0.3, 1.24, 0.44], to: world(8, 8, 13)},
        },
        draw(s) {
            const key = [s.a, s.pupil].join('|');
            if (key !== formed) {
                formed = key;
                const all = moving(s);
                forms.forEach((form) => form(all));
                strings.forEach((g) => g.form(s));
            }
            const x = CANDLE.far + (CANDLE.near - CANDLE.far) * s.comes;
            thing.position.set(x, HIGH, 0);
            lamp.material.color.copy(dim).lerp(bright, s.lit);
            drawImage(s);
            drawRays(s, x);
        },
        dispose() {
            lamp.material.dispose();
            Object.values(nodes).forEach((n) => parent.remove(n));
            parent.remove(stand);
        },
    };
};
