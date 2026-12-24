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
 * Salt dissolving in water, as one sees it (dev-docs phenomena/facts/27-salt-dissolving.md).
 *
 * A piece of water with a crystal in it, 250 million times too large; what is at an ion is drawn full, the water farther away thin.
 * At both sides one sodium and one chloride ion of it with what is beside them, larger. Before it a glass and the curve of how
 * much salt water can take.
 *
 * @module     vrroomsim_phenomena/salt/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram} from 'vrroomsim_phenomena/diagram';
import {CHARGES, CHLORIDE, DRAWN, EDGE, GLASS, IONS, MOLECULE, RADIUS, SCALE, SLOPE, SODIUM, SOLUBLE, STEP, TUMBLER, WATERS,
    heap, hydrogens, ionsAt} from 'vrroomsim_phenomena/salt/model';

/** @var {number} How high the piece of water begins (m). */
const BASE = 0.82;

/** @var {number} The close-ups: how many times larger than the rest, and where their middles are (m). */
const CLOSE = 2.4;
const ASIDE = {sodium: [0.82, 1.28, 0.1], chloride: [-0.82, 1.28, 0.1]};

/** @var {number} The radius of a thin molecule's lines (A). */
const THIN = 0.075;

/** @var {number} The most molecules drawn full at once: at the ions; in a close-up. */
const FULL = 520;
const BESIDE = 24;

/** @var {number} The glass: how many times larger than a real one, and inside (cm). */
const LARGER = 2.2;
const {wide: WIDE, high: HIGH} = TUMBLER;

const COLOURS = {stand: 0x3b4148, oxygen: 0xd23b30, hydrogen: 0xf4f4f0, sodium: 0x8b5fd0, chloride: 0x3f9d4b, sign: 0xffffff,
    link: 0xffc33d, outline: 0x2b4a68, glass: 0xd8e6ea, wet: 0x4f9fd0, salt: 0xffffff};

const AWAY = [0, -60, 0];
const PARTS = ['sodium', 'chloride', 'near', 'far', 'sodiumclose', 'chlorideclose', 'place', 'piece', 'glass', 'solid', 'curve'];

const spot = (a) => [(a[0] - EDGE / 2) * SCALE, BASE + a[1] * SCALE, (a[2] - EDGE / 2) * SCALE];

export const create = (THREE, {parent, kit, words = {}}) => {
    const {paint, mesh, shape, piece} = kit;
    const nodes = Object.fromEntries(PARTS.map((id) => {
        const group = new THREE.Group();
        parent.add(group);
        return [id, group];
    }));
    const own = [];
    const matrix = new THREE.Matrix4();
    const upright = new THREE.Vector3(0, 1, 0);
    const [from, way, size, turn] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
    const still = new THREE.Quaternion();
    const long = EDGE * SCALE;

    parent.add(piece([shape.rod(0.36, 0.04, [0, 0.02, 0]), shape.rod(0.07, BASE - 0.1, [0, (BASE - 0.1) / 2 + 0.02, 0]),
        shape.box(long + 0.08, 0.03, long + 0.08, [0, BASE - 0.065, 0]),
        ...Object.values(ASIDE).flatMap(([x, y, z]) => [shape.rod(0.12, 0.03, [x, 0.015, z]),
            shape.rod(0.014, y - 0.34, [x, (y - 0.34) / 2, z]), shape.rod(0.1, 0.012, [x, y - 0.34, z])])],
    paint(COLOURS.stand)));

    // ---- Shapes, one angstrom to one; each point with its colour.
    const tinted = (geometry, colour) => {
        const c = new THREE.Color(colour);
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3)
            .map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
        return geometry;
    };
    const [wide, high] = [Math.sin, Math.cos].map((f) => MOLECULE.long * f(MOLECULE.angle * Math.PI / 360));
    // From the oxygen to each hydrogen: the first half the oxygen's colour.
    const lines = () => [wide, -wide].flatMap((x) => [0, 0.5].map((begin) => {
        const middle = begin + 0.25;
        // (Three sides and no ends: there are a thousand of them.)
        return tinted(new THREE.CylinderGeometry(THIN, THIN, MOLECULE.long / 2, 3, 1, true).rotateZ(-Math.atan2(x, high))
            .translate(x * middle, high * middle, 0), begin ? COLOURS.hydrogen : COLOURS.oxygen);
    }));
    // An ion with its sign on all six sides: + for sodium, - for chloride.
    const ion = (radius, colour, plus, sides) => {
        const [arm, deep, thick] = [radius * 0.72, radius * 0.16, radius * 0.17];
        const bar = (axis, along) => {
            const box = [thick, thick, thick];
            box[along] = arm;
            box[axis] = 2 * radius + deep;
            return tinted(new THREE.BoxGeometry(...box), COLOURS.sign);
        };
        // (Level where one looks from: across; on top and below from left to right.)
        return [tinted(shape.ball(radius, null, sides), colour), ...[[0, 2], [1, 0], [2, 0]].flatMap(([axis, along]) =>
            [bar(axis, along), ...(plus ? [bar(axis, 3 - axis - along)] : [])])];
    };
    const many = (count, list, part, rough = 0.45) => {
        const made = new THREE.InstancedMesh(piece(list, paint(0xffffff, {vertex: true, rough})).geometry,
            paint(0xffffff, {vertex: true, rough}), count);
        made.frustumCulled = false;
        made.userData.plain = true;
        nodes[part].add(made);
        own.push(made);
        made.begin = () => {
            made.count = 0;
        };
        made.put = (at, scale, how = still) => {
            if (made.count < count) {
                made.setMatrixAt(made.count++, matrix.compose(from.set(...at), how, size.setScalar(scale)));
                made.instanceMatrix.needsUpdate = true;
            }
        };
        return made;
    };
    const sodium = many(IONS / 2, ion(RADIUS.sodium, COLOURS.sodium, true, 12), 'sodium');
    const chloride = many(IONS / 2, ion(RADIUS.chloride, COLOURS.chloride, false, 16), 'chloride');
    const thin = {near: many(FULL, lines(), 'near'), far: many(WATERS, lines(), 'far')};
    const oxygens = many(FULL, [tinted(new THREE.SphereGeometry(RADIUS.oxygen, 9, 6), COLOURS.oxygen)], 'near');
    const whites = many(FULL * 2, [tinted(new THREE.SphereGeometry(RADIUS.hydrogen, 6, 4), COLOURS.hydrogen)], 'near');

    // ---- The close-ups: the ion itself, and what is beside it.
    // Dashed, as hydrogen bonds are in the exhibit of ice and water: not what holds a molecule together.
    const link = piece([0.06, 0.26, 0.46, 0.66, 0.86].map((y) => shape.rod(0.0045, 0.1, [0, y + 0.02, 0], null, {sides: 8})),
        paint(COLOURS.link)).geometry;
    const close = [['sodium', SODIUM], ['chloride', CHLORIDE]].map(([id, n]) => {
        const part = `${id}close`;
        const links = new THREE.InstancedMesh(link, paint(COLOURS.link, {light: true}), BESIDE);
        links.frustumCulled = false;
        links.userData.plain = true;
        nodes[part].add(links);
        own.push(links);
        return {n, id, at: ASIDE[id], links,
            sodium: many(BESIDE, ion(RADIUS.sodium, COLOURS.sodium, true, 24), part),
            chloride: many(BESIDE, ion(RADIUS.chloride, COLOURS.chloride, false, 28), part),
            lines: many(BESIDE, lines(), part),
            oxygens: many(BESIDE, [tinted(new THREE.SphereGeometry(RADIUS.oxygen, 18, 12), COLOURS.oxygen)], part),
            whites: many(BESIDE * 2, [tinted(new THREE.SphereGeometry(RADIUS.hydrogen, 12, 8), COLOURS.hydrogen)], part)};
    });
    // Which ion of the large picture each one is.
    const rings = close.map(({id}) => {
        const made = mesh(new THREE.TorusGeometry(1, 0.05, 8, 40), paint(COLOURS.link, {light: true}));
        made.userData.plain = true;
        nodes[id].add(made);
        return made;
    });

    // ---- Edges of a cube.
    const edges = (half, thick, part) => {
        const middle = spot([EDGE / 2, EDGE / 2, EDGE / 2]);
        const list = [0, 1, 2].flatMap((axis) => [-1, 1].flatMap((p) => [-1, 1].map((q) => {
            const at = [...middle];
            at[(axis + 1) % 3] += p * half;
            at[(axis + 2) % 3] += q * half;
            const box = [thick, thick, thick];
            box[axis] = 2 * half + thick;
            return shape.box(...box, at);
        })));
        const made = piece(list, paint(COLOURS.outline, {light: true}));
        made.userData.plain = true;
        nodes[part].add(made);
    };
    edges(long / 2, 0.003, 'piece');
    edges(2 * STEP * SCALE, 0.0025, 'place');

    // ---- The desk: how much salt 100 g of water can take, and a glass with 200 g.
    const MOST = 60;
    const diagram = createDiagram(THREE, kit, {wide: 0.62, tall: 0.27,
        across: {word: words.warmth, marks: [0, 25, 50, 75, 100].map((t) => [t / 100, String(t)])},
        up: {word: words.salt, marks: [0, 20, 40, 60].map((g) => [g / MOST, String(g)])},
        notes: [...(words.solid ? [[0.5, 0.87, words.solid, 0.95]] : []), ...(words.all ? [[0.5, 0.2, words.all, 0.95]] : [])]});
    diagram.curve(SOLUBLE.map(([t, g]) => [t / 100, g / MOST]));
    diagram.group.position.set(-0.16, 0.42, 0.62);
    diagram.group.rotation.x = -0.6;
    nodes.curve.add(diagram.group);

    const cm = 0.01 * LARGER;
    const foot = [0.6, 0.7, 0.6];
    const wall = 0.12;
    const side = [[WIDE, wall], [WIDE, HIGH], [WIDE + wall, HIGH], [WIDE + wall, 0], [0, 0], [0, wall], [WIDE, wall]];
    const glass = mesh(shape.lathe(side.map(([r, y]) => [r * cm, y * cm]), foot, null, {sharp: true}),
        paint(COLOURS.glass, {clear: 0.18, rough: 0.1}));
    glass.renderOrder = 2;
    // 200 g of water are 200 cubic centimetres; how much the salt in it lifts it is not shown.
    const level = GLASS / (Math.PI * WIDE * WIDE);
    const wet = mesh(shape.rod(WIDE * cm * 0.995, level * cm, [foot[0], foot[1] + (wall + level / 2) * cm, foot[2]], null,
        {sides: 40}), paint(COLOURS.wet, {clear: 0.25, rough: 0.2}));
    wet.renderOrder = 1;
    // The salt that stays solid: a cone with grains on it, as large as it can be; and what lies below it when it is more.
    const white = paint(COLOURS.salt, {rough: 0.9});
    const steep = Math.tan(SLOPE * Math.PI / 180);
    const inside = WIDE * cm * 0.985;
    const grains = Array.from({length: 150}, (_, k) => {
        const [off, around] = [0.97 * Math.sqrt((k + 0.5) / 150), k * 2.39996];
        const edge = 0.2 * cm;
        return new THREE.BoxGeometry(edge, edge, edge).rotateX(k * 1.7).rotateY(k * 2.9)
            .translate(off * inside * Math.cos(around), (1 - off) * inside * steep, off * inside * Math.sin(around));
    });
    const cone = piece([new THREE.ConeGeometry(inside, inside * steep, 40).translate(0, inside * steep / 2, 0), ...grains], white);
    const layer = mesh(shape.rod(inside, 1, [0, 0.5, 0], null, {sides: 40}), white);
    const floor = foot[1] + wall * cm;
    layer.position.set(foot[0], floor, foot[2]);
    [glass, wet].forEach((made) => nodes.glass.add(made));
    [cone, layer].forEach((made) => nodes.solid.add(made));
    [glass, wet, cone, layer].forEach((made) => {
        made.userData.plain = true;
    });
    parent.add(piece([shape.rod(0.115, 0.012, [foot[0], foot[1] - 0.007, foot[2]]), shape.rod(0.014, foot[1] - 0.012,
        [foot[0], (foot[1] - 0.012) / 2, foot[2]]), shape.rod(0.08, 0.02, [foot[0], 0.01, foot[2]])], paint(COLOURS.stand)));

    const right = long / 2;
    const top = BASE + long;
    const tags = Object.fromEntries(PARTS.map((id) => [id, {at: [...AWAY], to: AWAY}]));
    Object.assign(tags, {
        sodiumclose: {at: [ASIDE.sodium[0], ASIDE.sodium[1] + 0.33, 0.1], to: ASIDE.sodium},
        chlorideclose: {at: [ASIDE.chloride[0], ASIDE.chloride[1] + 0.33, 0.1], to: ASIDE.chloride},
        piece: {at: [-0.2, top + 0.16, 0], to: [-0.2, top, right]},
        glass: {at: [foot[0] + 0.27, foot[1] + 0.17, 0.64], to: [foot[0] + WIDE * cm, foot[1] + 0.1, foot[2]]},
        curve: {at: [-0.72, 0.17, 0.74], to: [-0.5, 0.32, 0.68]},
    });
    const tag = (id, at, to) => {
        tags[id].at.splice(0, 3, ...(at || AWAY));
        tags[id].to = at ? to : AWAY;
    };

    // One close-up as it is now; places are the film's, seen from the ion.
    const drawClose = (s, one, much) => {
        const scale = SCALE * CLOSE;
        const middle = s.ions.subarray(one.n * 3, one.n * 3 + 3);
        const put = (a) => one.at.map((x, axis) => x + (a[axis] - middle[axis]) * scale);
        const kinds = {'1': one.sodium, '-1': one.chloride};
        [one.sodium, one.chloride, one.lines, one.oxygens, one.whites].forEach((made) => made.begin());
        kinds[CHARGES[one.n]].put(one.at, much * scale);
        ionsAt(s, one.n).forEach(({n, full}) => kinds[CHARGES[n]].put(put(s.ions.subarray(n * 3, n * 3 + 3)), much * scale * full));
        one.links.count = 0;
        s.at[one.n].forEach(({i, h, full}) => {
            const o = put(s.place.subarray(i * 3, i * 3 + 3));
            // As in the large picture: first thin, then its atoms grow.
            one.lines.put(o, scale * Math.min(1, full * 4), turn.set(...s.turned.subarray(i * 4, i * 4 + 4)));
            one.oxygens.put(o, much * scale * full);
            hydrogens(s, i).forEach((white) => one.whites.put(put(white), much * scale * full));
            if (full >= 1 && one.links.count < BESIDE) {
                // From the ion to what of the water is nearest to it: the oxygen or one hydrogen.
                const end = one.id === 'sodium' ? o : put(h);
                from.set(...one.at);
                way.set(...end).sub(from);
                const reach = way.length();
                turn.setFromUnitVectors(upright, way.divideScalar(reach));
                one.links.setMatrixAt(one.links.count++, matrix.compose(from, turn, size.set(1, reach, 1)));
                one.links.instanceMatrix.needsUpdate = true;
            }
        });
    };

    // The water: at an ion with full atoms, else only its two thin lines. It is always there; it grows fuller as it comes near.
    const drawWater = (s, much) => {
        [thin.near, thin.far, oxygens, whites].forEach((made) => made.begin());
        for (let i = 0; i < WATERS; i++) {
            const at = spot(s.place.subarray(i * 3, i * 3 + 3));
            const full = s.full[i];
            thin[full > 0 ? 'near' : 'far'].put(at, SCALE, turn.set(...s.turned.subarray(i * 4, i * 4 + 4)));
            if (full > 0) {
                oxygens.put(at, SCALE * much * full);
                hydrogens(s, i).forEach((h) => whites.put(spot(h), SCALE * much * full));
            }
        }
    };

    // The one furthest to the front and to a side: the line ends at something one sees.
    const front = (list, side) => list.reduce((best, p) => (p[2] + side * p[0] > best[2] + side * best[0] ? p : best));

    return {
        nodes, tags,
        draw(s, v) {
            const much = DRAWN[v.size];
            const ions = CHARGES.map((_, n) => spot(s.ions.subarray(n * 3, n * 3 + 3)));
            [sodium, chloride].forEach((made) => made.begin());
            ions.forEach((at, n) => (CHARGES[n] > 0 ? sodium : chloride).put(at, SCALE * much));
            drawWater(s, much);
            close.forEach((one, k) => {
                drawClose(s, one, much);
                rings[k].position.set(...ions[one.n]);
                rings[k].scale.setScalar(SCALE * (RADIUS[one.id] * much + 0.5));
            });
            diagram.dot(v.warmth / 100, v.grams / GLASS * 100 / MOST);
            const lies = heap(s.solid);
            cone.visible = s.solid > 0;
            cone.scale.setScalar(Math.max(1e-5, lies.wide / WIDE));
            cone.position.set(foot[0], floor + lies.layer * cm, foot[2]);
            layer.visible = lies.layer > 1e-6;
            layer.scale.y = Math.max(1e-5, lies.layer * cm);
            tag('solid', s.solid > 0 ? [foot[0] + 0.31, foot[1] + 0.05, 0.66] : null,
                [foot[0] + lies.wide * cm / 2, floor + (lies.layer + lies.high / 2) * cm, foot[2]]);

            const some = (charge) => ions.filter((_, n) => CHARGES[n] === charge);
            const water = Array.from(s.full, (full, i) => ({full, i}));
            const places = (list) => list.map(({i}) => spot(s.place.subarray(i * 3, i * 3 + 3)));
            tag('sodium', [right + 0.13, BASE + 0.16, 0.3], front(some(1), 1));
            tag('chloride', [-right - 0.13, BASE + 0.16, 0.3], front(some(-1), -1));
            tag('near', [right + 0.12, BASE + 0.04, 0.34], front(places(water.filter(({full}) => full >= 1)), 1));
            tag('far', [-right - 0.12, BASE + 0.04, 0.34], front(places(water.filter(({full}) => full === 0)), -1));
            const corner = spot([EDGE / 2 + 2 * STEP, EDGE / 2 + 2 * STEP, EDGE / 2 + 2 * STEP]);
            tag('place', s.out.some(Boolean) ? [0.24, top + 0.08, 0.1] : null, corner);
        },
        dispose() {
            diagram.dispose();
            own.forEach((made) => made.dispose());
        },
    };
};
