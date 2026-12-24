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
 * The picture of the ear: a right ear seen from the front, so its outside is on the visitor's left.
 *
 * Canal, eardrum, small bones, inner ear and nerve are one scanned ear, the outer ear is another's (models/ear.md). The outer
 * part of the canal, the basilar membrane and the middle channel were not in the scan: they are drawn.
 *
 * @module     vrroomsim_phenomena/ear/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {TONES, place, width} from 'vrroomsim_phenomena/ear/model';
import {CANAL, FOOTPLATE, HINGE, RING, SCANNED, UMBO, along} from 'vrroomsim_phenomena/ear/shape';

/** Metres for a mm, and where the middle of the eardrum is. */
const SCALE = 0.025;
const MIDDLE = [0.11, 0.7, 0];

/** How much wider than it is the membrane is drawn in the coil and in the strip, and how far it swings there (mm, m). */
const WIDER = {coil: 1.5, strip: 6};
const SWING = {coil: 0.8, strip: 0.06};

/** Points round the drawn part of the canal, in rows from the scan outward. */
const AROUND = 28;

/** Places along the membrane, and points across it on either side of its middle. */
const PLACES = 141;
const ACROSS = 5;

/** The strip: where the membrane's base and tip are, its height, how far in front, and its channels (m). */
const STRIP = {base: 0.04, tip: 0.86, high: 0.27, front: 0.36, channel: 0.085, deep: 0.1, open: 0.03};

/** The hair cell: where it stands, and its hairs' heights, row by row toward the tallest (m). */
const CELL = [0.72, 1.26, 0.02];
const HAIRS = [0.055, 0.085, 0.12];

/** The place on the membrane, 0 at the tip and 1 at the base, that the hair cell is shown to stand at. */
const CELLAT = 0.72;

/** Potassium ions drawn, and how many of them find an open channel at rest too. */
const IONS = 8;
const RESTING = 2;

const COLOURS = {pinna: 0xd9a68c, canal: 0xf6dccc, canalouter: 0xb9c6d2, hoop: 0xdfe7ee, eardrum: 0xf0cfc6,
    ring: 0xc98f7c, malleus: 0xd8893a, incus: 0x8fbf62, stapes: 0xd8574a,
    window: 0x8f2f2a, roundwindow: 0x33506e, tympani: 0x5c86dc, vestibuli: 0xa06ad0, media: 0xe88bb0, vestibule: 0x9a78c8,
    canals: 0x9a78c8, nerve: 0xe6cc3e, lamina: 0x8d8674, still: 0x0b3f47, strong: 0x4dfff0,
    pressure: 0x2f7bff, line: 0xf4f6f8, stand: 0x59626b,
    cell: 0xe8b48c, nucleus: 0x9a5a48, hair: 0xf3ead8, potassium: 0x7a3cff, tones: [0xffffff, 0xff3fb4]};

/** The tones written at the strip: the others would stand too close. */
const WRITTEN = [20, 250, 1000, 4000, 20000];

/**
 * Where a place of the scan is in the exhibit.
 *
 * @param {Array} p [x, y, z] in mm
 * @returns {Array} in m
 */
const world = (p) => p.map((x, i) => MIDDLE[i] + x * SCALE);

const plus = (a, b, k = 1) => a.map((x, i) => x + b[i] * k);

/**
 * A band of points that is moved: rows along, points across, seen from both sides.
 *
 * @param {Object} THREE three.js namespace.
 * @param {number} rows
 * @param {number} across
 * @returns {Object} BufferGeometry with position and colour
 */
const band = (THREE, rows, across) => {
    const geometry = new THREE.BufferGeometry();
    ['position', 'color'].forEach((id) => geometry.setAttribute(id,
        new THREE.BufferAttribute(new Float32Array(rows * across * 3), 3)));
    const corners = [];
    for (let i = 0; i < rows - 1; i++) {
        for (let k = 0; k < across - 1; k++) {
            const a = i * across + k;
            corners.push(a, a + 1, a + across, a + 1, a + across + 1, a + across);
        }
    }
    geometry.setIndex(corners);
    return geometry;
};

/**
 * After its points were moved.
 *
 * @param {Object} geometry
 */
const settle = (geometry) => {
    Object.values(geometry.attributes).forEach((one) => {
        one.needsUpdate = true;
    });
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
};

/**
 * The membrane in the coil: at each place where it is, how wide and which way it swings.
 *
 * @returns {Array} [{inner, outer, up, edge: its side towards the axis}, ...] from the tip to the base
 */
const coiled = () => Array.from({length: PLACES}, (_, i) => {
    const x = i / (PLACES - 1);
    const {inner, outer, up} = along(x);
    const room = Math.hypot(...plus(inner, outer, -1));
    // It hangs at the outer wall; a shelf of bone reaches out to it from the axis.
    const part = Math.min(0.95, WIDER.coil * width(x) / room);
    return {inner, outer, up, edge: plus(outer, plus(inner, outer, -1), part)};
});

/**
 * The middle channel: three-cornered, on the membrane, along the outer wall.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Array} places From coiled().
 * @returns {Object} BufferGeometry, closed
 */
const media = (THREE, places) => {
    const every = places.filter((_, i) => i % 2 === 0);
    const points = every.flatMap(({outer, edge, up}, i) => {
        // It ends blind at both ends.
        const high = 0.6 * Math.min(1, i / 6 + 0.15, (every.length - 1 - i) / 4 + 0.15);
        const wide = plus(edge, plus(edge, outer, -1), 0.25);
        return [wide, outer, plus(outer, up, high)].flatMap((p) => world(plus(p, up, 0.04)));
    });
    const corners = [];
    for (let i = 0; i < every.length - 1; i++) {
        for (let k = 0; k < 3; k++) {
            const [a, b] = [i * 3 + k, i * 3 + (k + 1) % 3];
            corners.push(a, b, a + 3, b, b + 3, a + 3);
        }
    }
    const last = (every.length - 1) * 3;
    corners.push(0, 2, 1, last, last + 1, last + 2);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
    geometry.setIndex(corners);
    geometry.computeVertexNormals();
    return geometry;
};

/**
 * The numbers of some tones under the strip, on one plate.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} kit
 * @param {Function} where Tone to x.
 * @returns {Object|null} THREE.Mesh; null where nothing can be written (a test)
 */
const numbers = (THREE, kit, where) => {
    const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
    const g = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!g) {
        return null;
    }
    const [left, right] = [STRIP.base - 0.09, STRIP.tip + 0.06];
    canvas.width = 1536;
    canvas.height = 96;
    g.fillStyle = '#20262d';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.fillStyle = '#f4f6f8';
    g.font = '600 50px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    WRITTEN.forEach((f) => g.fillText(`${f.toLocaleString('en')} Hz`, (where(f) - left) / (right - left) * canvas.width, 50));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = kit.mesh(new THREE.PlaneGeometry(right - left, (right - left) * canvas.height / canvas.width),
        new THREE.MeshBasicMaterial({map}),
        [(left + right) / 2, STRIP.high - STRIP.channel - 0.055, STRIP.front + STRIP.deep / 2 + 0.03]);
    mesh.rotation.x = -0.5;
    return mesh;
};

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent The group it is drawn in.
 * @param {Object} options.kit
 * @returns {Promise<Object>} {nodes, tags, draw(state), dispose()}
 */
export const create = async(THREE, {parent, kit}) => {
    const scan = await kit.load('ear.glb');
    const {shape} = kit;
    const nodes = {};
    const node = (id, ...meshes) => {
        nodes[id] = new THREE.Group();
        meshes.filter(Boolean).forEach((mesh) => nodes[id].add(mesh));
        parent.add(nodes[id]);
        return nodes[id];
    };
    // A scanned part, turned and moved about a point of its own (mm).
    const scanned = (id, look, about = [0, 0, 0]) => {
        const mesh = scan.getObjectByName(id);
        mesh.material = look;
        mesh.scale.setScalar(SCALE);
        mesh.position.set(...about.map((x) => -x * SCALE));
        const made = node(id, mesh);
        made.position.set(...world(about));
        return mesh;
    };
    const glass = (id, clear) => kit.paint(COLOURS[id], {clear, rough: 0.35});
    const plain = (id) => kit.paint(COLOURS[id], {rough: 0.55});
    // Of the outer ear only the nearest surface is painted, or its folds would shine through each other with ragged edges: it is
    // drawn unseen first, after everything one sees through it.
    const skinned = scanned('pinna', glass('pinna', 0.3));
    const nearest = kit.mesh(skinned.geometry, new THREE.MeshBasicMaterial({colorWrite: false, transparent: true}));
    nearest.scale.copy(skinned.scale);
    nearest.position.copy(skinned.position);
    nearest.renderOrder = 1;
    skinned.renderOrder = 2;
    nodes.pinna.add(nearest);
    scanned('canal', glass('canal', 0.4));
    // The drawn part of the canal has hoops, so that nobody takes it for scanned.
    const outer = scanned('canalouter', glass('canalouter', 0.4)).geometry.attributes.position;
    const spot = (i) => [outer.getX(i), outer.getY(i), outer.getZ(i)].map((x) => x * SCALE);
    const hoops = [2, 6, 10, 14].map((row) => shape.tube(Array.from({length: AROUND}, (_, i) => spot(row * AROUND + i)), 0.0035,
        {sides: 6, steps: 56, closed: true}));
    nodes.canalouter.add(kit.piece(hoops, plain('hoop')));
    const drum = scanned('eardrum', plain('eardrum'));
    const held = RING.map((p) => p.map((x) => x * SCALE));
    nodes.eardrum.add(kit.mesh(shape.tube(held, 0.34 * SCALE, {sides: 10, steps: 96, closed: true}), plain('ring')));
    scanned('malleus', plain('malleus'), HINGE.at);
    scanned('incus', plain('incus'), HINGE.at);
    scanned('stapes', plain('stapes'));
    const skin = scanned('roundwindow', plain('roundwindow'));
    scanned('tympani', glass('tympani', 0.24));
    scanned('vestibuli', glass('vestibuli', 0.13));
    scanned('vestibule', glass('vestibule', 0.6));
    scanned('canals', glass('canals', 0.6));
    scanned('nerve', plain('nerve'));

    // The skin of the oval window, a little larger than the footplate's 2.9 by 1.6 mm.
    const oval = kit.mesh(shape.rod(1, 0.12 * SCALE, null, null, {sides: 32}), plain('window'));
    const [long, inward] = [FOOTPLATE.long, FOOTPLATE.way].map((a) => new THREE.Vector3(...a));
    oval.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(long, inward, long.clone().cross(inward)));
    oval.scale.set(1.6 * SCALE, 1, 0.95 * SCALE);
    node('ovalwindow', oval);

    const places = coiled();
    node('media', kit.mesh(media(THREE, places), glass('media', 0.14)));

    // In the coil: the shelf of bone stands still, the membrane swings.
    const shelf = band(THREE, PLACES, 2);
    places.forEach(({inner, edge}, i) => [inner, edge].forEach((p, k) => {
        shelf.attributes.position.setXYZ(i * 2 + k, ...world(p));
    }));
    settle(shelf);
    const both = {both: true, rough: 0.5};
    const wavy = kit.paint(0xffffff, {both: true, vertex: true, light: true});
    const coil = band(THREE, PLACES, ACROSS);
    // The first tone's place has a ball, the second one's a cube.
    const mark = (i, size, at) => (i ? shape.box(size * 1.7, size * 1.7, size * 1.7, at) : shape.ball(size, at, 16));
    const pins = [0, 1].map((i) => kit.mesh(mark(i, 0.011, [0, 0, 0]), kit.paint(COLOURS.tones[i], {light: true})));
    node('membrane', kit.mesh(shelf, kit.paint(COLOURS.lamina, both)), kit.mesh(coil, wavy), ...pins);

    // Unrolled: the middle channel on it, the vestibular one above that, the tympanic one below; these two are joined at the tip.
    const where = (x) => STRIP.tip + (STRIP.base - STRIP.tip) * x;
    const flat = band(THREE, PLACES, ACROSS);
    const end = STRIP.tip + STRIP.open;
    const wide = end - STRIP.base;
    const room = (up) => kit.mesh(shape.box(wide, STRIP.channel, STRIP.deep, [STRIP.base + wide / 2,
        STRIP.high + up * (STRIP.channel / 2 + 0.002), STRIP.front]), glass(up > 0 ? 'vestibuli' : 'tympani', up > 0 ? 0.12 : 0.3));
    const lid = (up, id) => kit.mesh(shape.rod(0.03, 0.012, null, [0, 0, Math.PI / 2]), plain(id),
        [STRIP.base, STRIP.high + up * (STRIP.channel / 2 + 0.002), STRIP.front]);
    const lids = [lid(1, 'window'), lid(-1, 'roundwindow')];
    const ledge = band(THREE, PLACES, 4);
    for (let i = 0; i < PLACES; i++) {
        const half = width(i / (PLACES - 1)) * WIDER.strip * SCALE / 2;
        [-STRIP.deep / 2, -half, half, STRIP.deep / 2].forEach((z, k) => ledge.attributes.position.setXYZ(i * 4 + k,
            where(i / (PLACES - 1)), STRIP.high, STRIP.front + z));
    }
    // The bone on both sides of the membrane, not the membrane itself.
    ledge.setIndex([...ledge.index.array].filter((_, i) => Math.floor(i / 6) % 3 !== 1));
    settle(ledge);
    const marks = kit.piece(TONES.map((f) => shape.box(0.003, 0.012, 0.012, [where(place(f)), STRIP.high - STRIP.channel - 0.008,
        STRIP.front + STRIP.deep / 2])), kit.paint(0xf4f6f8));
    const needles = [0, 1].map((i) => kit.piece([shape.rod(0.0022, 0.13, [0, 0.065, 0], null, {sides: 8}),
        mark(i, 0.012, [0, 0.135, 0])], kit.paint(COLOURS.tones[i], {light: true})));
    const feet = kit.piece([STRIP.base + 0.08, STRIP.tip - 0.08].flatMap((x) => [shape.rod(0.008, STRIP.high - STRIP.channel - 0.01,
        [x, (STRIP.high - STRIP.channel) / 2, STRIP.front]), shape.rod(0.05, 0.012, [x, 0.006, STRIP.front])]), plain('stand'));
    const strip = new THREE.Group();
    // Three-cornered as in the coil: its inner side toward the visitor, the outer wall behind.
    const middle = band(THREE, 2, 4);
    [STRIP.base, STRIP.tip].forEach((x, i) => [[0.003, 0.042], [0.003, -STRIP.deep / 2], [0.055, -STRIP.deep / 2], [0.003, 0.042]]
        .forEach(([y, z], k) => middle.attributes.position.setXYZ(i * 4 + k, x, STRIP.high + y, STRIP.front + z)));
    settle(middle);
    const duct = kit.mesh(middle, kit.paint(COLOURS.media, {clear: 0.13, both: true}));
    const written = numbers(THREE, kit, (f) => where(place(f)));
    [kit.mesh(flat, wavy), kit.mesh(ledge, kit.paint(COLOURS.lamina, both)), room(1), room(-1), ...lids, marks, feet, ...needles,
        duct, written].filter(Boolean).forEach((mesh) => strip.add(mesh));
    node('strip', strip);

    // One hair cell, much larger than all the rest.
    const body = kit.mesh(shape.lathe([[0, -0.2], [0.02, -0.196], [0.036, -0.186], [0.047, -0.17], [0.052, -0.148], [0.052, -0.125],
        [0.049, -0.095], [0.046, -0.065],
        [0.046, -0.04], [0.048, -0.02], [0.049, -0.008], [0.045, 0], [0, 0]],
    null, null, {sides: 28}), glass('cell', 0.6));
    const core = kit.mesh(shape.ball(0.024, [0, -0.14, 0], 18), plain('nucleus'));
    const rows = HAIRS.map((high, r) => {
        const row = kit.piece([-2, -1, 0, 1, 2].flatMap((n) => [shape.rod(0.005, high, [0, high / 2, n * 0.015], null, {sides: 10}),
            shape.ball(0.005, [0, high, n * 0.015], 10)]), plain('hair'));
        row.position.x = (r - 1) * 0.022;
        return row;
    });
    // A thin line to the place on the membrane where such a cell stands.
    const spotted = places[Math.round(CELLAT * (PLACES - 1))];
    const home = plus(world(plus(spotted.edge, plus(spotted.outer, spotted.edge, -1), 0.5)), CELL, -1);
    const thread = kit.piece([shape.tube([home, plus(home, [0.02, 0.06, 0.02]), [0, -0.2, 0]], 0.0018, {sides: 6, steps: 24})],
        kit.paint(COLOURS.line, {light: true}));
    thread.userData.plain = true;
    node('haircell', body, core, ...rows, thread).position.set(...CELL);
    const ions = kit.swarm(IONS, shape.ball(0.0075, null, 12), kit.paint(COLOURS.potassium));
    node('potassium', ions).position.set(...CELL);

    const push = kit.arrow(kit.paint(COLOURS.pressure, {light: true}), 0.009);
    push.userData.plain = true;
    node('pressure', push);

    const stand = kit.piece([shape.rod(0.17, 0.02, [0.2, 0.01, -0.05]), shape.rod(0.009, 0.5, [0.02, 0.26, -0.04]),
        shape.rod(0.009, 0.62, [0.5, 0.32, -0.02]), shape.rod(0.009, 0.48, [0.26, 0.025, -0.045], [0, 0, Math.PI / 2])],
    plain('stand'));
    parent.add(stand);

    const hinge = new THREE.Vector3(...HINGE.way);
    const [still, strong, tint] = [COLOURS.still, COLOURS.strong, 0].map((c) => new THREE.Color(c));
    const swing = (geometry, membrane, at) => {
        for (let i = 0; i < PLACES; i++) {
            // One colour: the brighter, the farther from its middle.
            tint.copy(still).lerp(strong, Math.min(1, 1.2 * Math.pow(Math.abs(membrane[i]), 0.5)));
            for (let k = 0; k < ACROSS; k++) {
                // Held at both sides, it bulges in between.
                const side = k / (ACROSS - 1);
                geometry.attributes.position.setXYZ(i * ACROSS + k, ...at(i, side, membrane[i] * Math.sin(Math.PI * side)));
                geometry.attributes.color.setXYZ(i * ACROSS + k, tint.r, tint.g, tint.b);
            }
        }
        settle(geometry);
    };

    const drawIons = ({bend, channels, gone}) => {
        const top = HAIRS.map((high, r) => [(r - 1) * 0.022 + high * Math.sin(bend * 0.45), high * Math.cos(bend * 0.45)]);
        for (let i = 0; i < IONS; i++) {
            // The channels are in the two shorter rows, at the tips. At rest some are open, none when the hairs are bent away.
            const [x, y] = top[i % 2];
            const goes = channels === 1 || (channels === 0 && i < RESTING);
            const way = goes ? Math.max(0, gone * 1.6 - (i / IONS) * 0.6) : 0;
            const from = [x + 0.035 * Math.cos(i * 2.4), 0.17 + 0.02 * Math.sin(i * 1.7), 0.035 * Math.sin(i * 2.4)];
            const z = [-2, -1, 1, 2][Math.floor(i / 2)] * 0.015;
            const k = Math.min(1, way);
            ions.put(i, from[0] + (x - from[0]) * k, from[1] + (y - from[1]) * k, from[2] + (z - from[2]) * k, way > 1 ? 0 : 1);
        }
    };

    return {
        nodes,
        tags: {
            // Only the main ones; every other part says its name when it is pointed at.
            pinna: {at: [-0.72, 1.56, 0.1], to: [-0.8, 0.55, -0.2]},
            canal: {at: [-0.12, 0.5, 0.2], to: CANAL[2].map((x) => x * SCALE)},
            // (In front of the outer ear, which hides what is behind it.)
            canalouter: {at: [-0.45, 0.4, 0.42], to: CANAL[SCANNED + 2].map((x) => x * SCALE)},
            eardrum: {at: [0.13, 0.4, 0.2], to: [0.02, -0.08, 0.05]},
            malleus: {at: [0.04, 1.02, 0.1], to: plus([0, 6.6, 1.6], HINGE.at, -1).map((x) => x * SCALE)},
            incus: {at: [0.1, 1.13, 0.05], to: plus([0.6, 7.2, -0.6], HINGE.at, -1).map((x) => x * SCALE)},
            stapes: {at: [0.27, 0.51, 0.2], to: [3.4, 2.7, -1.4].map((x) => x * SCALE)},
            canals: {at: [0.36, 1.12, 0], to: [6.4, 12.2, -5].map((x) => x * SCALE)},
            membrane: {at: [0.53, 0.44, 0.2], to: world(places[112].edge)},
            nerve: {at: [0.8, 0.6, 0.1], to: [17, 0.5, 1].map((x) => x * SCALE)},
            strip: {at: [0.45, 0.05, 0.47], to: [0.45, STRIP.high - 0.04, STRIP.front + 0.05]},
            haircell: {at: [0.9, 1.04, 0.06], to: [0.03, -0.17, 0.02]},
        },
        draw(s) {
            drum.morphTargetInfluences[0] = s.eardrum;
            // Its key shape bulges out of the inner ear; the number is above 0 inward.
            skin.morphTargetInfluences[0] = -s.round;
            ['malleus', 'incus'].forEach((id) => nodes[id].quaternion.setFromAxisAngle(hinge, HINGE.turn * s.eardrum));
            nodes.stapes.position.set(...world(FOOTPLATE.way.map((x) => x * FOOTPLATE.goes * s.stapes)));
            nodes.ovalwindow.position.set(...world(plus(FOOTPLATE.at, FOOTPLATE.way, FOOTPLATE.goes * s.oval)));
            // Along the canal, its point where the eardrum is; longer the farther the eardrum is pushed or drawn.
            const far = CANAL[SCANNED];
            const [out, drumside] = [world(far), world(plus(UMBO, plus(far, UMBO, -1), 0.13))];
            const size = Math.min(1, Math.abs(s.eardrum));
            const back = drumside.map((x, i) => x + (out[i] - x) * size * 0.85);
            const shown = size > 0.03;
            // Not shown it still lies where it always lies then.
            push.set(...(shown && s.eardrum < 0 ? [drumside, back] : [shown ? back : out, drumside]));
            push.visible = shown;
            swing(coil, s.membrane, (i, side, up) => {
                const {edge, outer, up: way} = places[i];
                return world(plus(plus(edge, plus(outer, edge, -1), side), way, up * SWING.coil));
            });
            strip.visible = s.unrolled > 0;
            swing(flat, s.membrane, (i, side, up) => {
                const x = i / (PLACES - 1);
                return [where(x), STRIP.high + up * SWING.strip, STRIP.front + (0.5 - side) * width(x) * WIDER.strip * SCALE];
            });
            lids[0].position.x = STRIP.base + 0.014 * s.oval;
            lids[1].position.x = STRIP.base + 0.014 * s.round;
            [0, 1].forEach((i) => {
                const peak = s.peaks[i];
                pins[i].visible = needles[i].visible = !!peak;
                const {outer, up} = along(peak ? peak.x : 0);
                pins[i].position.set(...world(plus(outer, up, 0.2)));
                needles[i].position.set(where(peak ? peak.x : 0), STRIP.high, STRIP.front - STRIP.deep / 2);
            });
            rows.forEach((row) => {
                row.rotation.z = -s.bundle.bend * 0.45;
            });
            drawIons(s.bundle);
        },
        dispose() {
            if (written) {
                written.material.map.dispose();
                written.material.dispose();
            }
            Object.values(nodes).forEach((n) => parent.remove(n));
            parent.remove(stand);
        },
    };
};
