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
 * States of water, as one sees them (dev-docs phenomena/facts/26-states-of-water.md).
 *
 * A piece cut out of ice, then of water, 250 million times too large; round it a frame, so far as one sees the steam; before it a
 * desk with the temperature over the heat.
 *
 * @module     vrroomsim_phenomena/water/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram} from 'vrroomsim_phenomena/diagram';
import {BOX, COLDEST, COUNT, HOTTEST, MARKED, MOLECULE, NEXT, RING, SCALE, STEPS, VIEW, warmth}
    from 'vrroomsim_phenomena/water/model';

/** @var {number} How high the sample's lowest molecules are (m). */
const BASE = 0.8;

/** @var {number} Drawn radii (A): smaller than atoms are, so that one sees between them. */
const OXYGEN = 0.68;
const HYDROGEN = 0.42;

/** @var {number} The room of the sample as ice: from half a layer below its lowest molecules on (A). */
const BELOW = 1.3;

/** @var {number} From so many molecules on the water has its name. */
const SOME = 10;

const AWAY = [0, -60, 0];
const PARTS = ['ice', 'water', 'steam', 'bonds', 'ring', 'four', 'marked', 'outline', 'view', 'curve'];

const COLOURS = {stand: 0x3b4148, top: 0x59646c, oxygen: 0xd23b30, hydrogen: 0xf4f4f0, bond: 0x2b4a68, ring: 0xffb52e,
    four: 0x35c26b, marked: 0xffe45c, outline: 0x2b4a68, view: 0x59646c};

const spot = (a) => [(a[0] - BOX[0] / 2) * SCALE, BASE + a[1] * SCALE, (a[2] - BOX[2] / 2) * SCALE];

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

    parent.add(piece([shape.rod(0.34, 0.04, [0, 0.02, 0]), shape.rod(0.07, BASE - 0.12, [0, (BASE - 0.12) / 2 + 0.02, 0]),
        shape.box(BOX[0] * SCALE + 0.12, 0.03, BOX[2] * SCALE + 0.12, [0, BASE - 0.085, 0])], paint(COLOURS.stand)));

    // ---- The molecules: one shape, an oxygen with its two hydrogens; ice, water and steam each in one piece.
    const [wide, high] = [Math.sin, Math.cos].map((f) => MOLECULE.long * SCALE * f(MOLECULE.angle * Math.PI / 360));
    const tinted = (geometry, colour) => {
        const c = new THREE.Color(colour);
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3)
            .map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
        return geometry;
    };
    const atoms = [tinted(new THREE.SphereGeometry(OXYGEN * SCALE, 14, 9), COLOURS.oxygen),
        ...[wide, -wide].map((x) => tinted(new THREE.SphereGeometry(HYDROGEN * SCALE, 10, 7).translate(x, high, 0),
            COLOURS.hydrogen))];
    const molecule = piece(atoms, paint(0xffffff, {vertex: true, rough: 0.45}));
    const many = (count, geometry, material, part) => {
        own.push(geometry);
        const made = new THREE.InstancedMesh(geometry, material, count);
        made.frustumCulled = false;
        made.userData.plain = true;
        nodes[part].add(made);
        return made;
    };
    const kinds = ['ice', 'water', 'steam'].map((id) => many(COUNT, molecule.geometry, molecule.material, id));

    // ---- Lines from place to place: rods along y, one long.
    const rods = (count, geometry, colour, part) => {
        const made = many(count, geometry, paint(colour, {light: true}), part);
        made.put = (i, a, b) => {
            from.set(...a);
            way.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            const long = way.length();
            turn.setFromUnitVectors(upright, way.divideScalar(long || 1));
            made.setMatrixAt(i, matrix.compose(from, turn, size.set(1, long, 1)));
            made.instanceMatrix.needsUpdate = true;
        };
        return made;
    };
    // Dashed: weaker than what holds a molecule together, and not to be taken for it.
    const dash = kit.piece([0.08, 0.41, 0.74].map((y) => shape.rod(0.0032, 0.18, [0, y + 0.09, 0], null, {sides: 6})),
        paint(COLOURS.bond));
    const bonds = rods(COUNT * 2 + 60, dash.geometry, COLOURS.bond, 'bonds');
    const ring = rods(6, shape.rod(0.0075, 1, [0, 0.5, 0], null, {sides: 10}), COLOURS.ring, 'ring');
    const four = rods(4, shape.rod(0.0085, 1, [0, 0.5, 0], null, {sides: 10}), COLOURS.four, 'four');
    // The six edges between the four: the tetrahedron itself.
    const pyramid = rods(6, shape.rod(0.0035, 1, [0, 0.5, 0], null, {sides: 8}), COLOURS.four, 'four');
    // The marked one's ball: nearly clear as long as its neighbours are shown, so that it doesn't hide them.
    const [full, faint] = [0.38, 0.14].map((clear) => paint(COLOURS.marked, {clear, light: true}));
    const halo = mesh(shape.ball(1.75 * SCALE, null, 24), full);
    halo.userData.plain = true;
    nodes.marked.add(halo);

    // ---- Edges of a box.
    const edges = (low, top, thick, colour, part) => {
        const [a, b] = [spot(low), spot(top)];
        const list = [0, 1, 2].flatMap((axis) => [0, 1].flatMap((p) => [0, 1].map((q) => {
            const [m, n] = [(axis + 1) % 3, (axis + 2) % 3];
            const at = [0, 0, 0];
            at[axis] = (a[axis] + b[axis]) / 2;
            at[m] = [a, b][p][m];
            at[n] = [a, b][q][n];
            const box = [thick, thick, thick];
            box[axis] = b[axis] - a[axis] + thick;
            return shape.box(...box, at);
        })));
        const made = piece(list, paint(colour, {light: true}));
        made.userData.plain = true;
        nodes[part].add(made);
        return made;
    };
    edges([0, -BELOW, 0], [BOX[0], BOX[1] - BELOW, BOX[2]], 0.003, COLOURS.outline, 'outline');
    const view = edges(VIEW.low, VIEW.high, 0.004, COLOURS.view, 'view');

    // ---- The desk: temperature over heat.
    const all = STEPS[4];
    const up = (degrees) => (degrees - COLDEST) / (HOTTEST - COLDEST);
    const diagram = createDiagram(THREE, kit, {wide: 0.86, tall: 0.27,
        across: {word: words.heat, marks: [0, 1000, 2000, 3000].map((x) => [x / all, String(x)])},
        up: {word: words.warmth, marks: [COLDEST, 0, 100, HOTTEST].map((x) => [up(x), String(x).replace('-', '\u2212')])},
        notes: [...(words.melting ? [[0.17, 0.05, words.melting]] : []), ...(words.boiling ? [[0.62, 0.76, words.boiling]] : [])]});
    diagram.curve([0, ...STEPS].map((heat) => [heat / all, up(warmth(heat))]));
    diagram.group.position.set(0, 0.42, 0.46);
    diagram.group.rotation.x = -0.6;
    nodes.curve.add(diagram.group);

    const tags = Object.fromEntries(PARTS.map((id) => [id, {at: [...AWAY]}]));
    tags.curve = {at: [0.68, 0.58, 0.4], to: [0.42, 0.53, 0.39]};
    const tag = (id, at, to) => {
        const on = !!at;
        tags[id].at.splice(0, 3, ...(on ? at : AWAY));
        tags[id].to = on ? to : AWAY;
    };
    const right = BOX[0] / 2 * SCALE;

    // The molecule of steam its name hangs at.
    const forName = (s, at, over) => {
        const taken = [over, [-right - 0.24, BASE + BOX[1] * SCALE + 0.02]];
        const free = Array.from(s.kind, (kind, i) => i).filter((i) => s.kind[i] === 2 && s.seen[i] && i !== MARKED).map(at);
        const score = (p) => p[2] - 1.5 * Math.abs(p[1] - 1.4)
            - (taken.some(([x, y]) => Math.abs(p[0] - x) < 0.42 && Math.abs(p[1] + 0.1 - y) < 0.16) ? 5 : 0);
        return free.length ? free.reduce((best, p) => (score(p) > score(best) ? p : best)) : null;
    };
    // The names: at what one sees now.
    const name = (s, at, counts) => {
        const [icy, watery, steamy] = counts;
        // The one furthest right of its kind, near the visitor: the line ends at a molecule.
        const edge = (kind, height) => {
            let best = null;
            for (let i = 0; i < COUNT; i++) {
                if (s.seen[i] && s.kind[i] === kind && i !== MARKED) {
                    const p = at(i);
                    const score = p[0] + p[2] * 0.6 - Math.abs(p[1] - height) * 1.5;
                    best = best && best.score >= score ? best : {p, score};
                }
            }
            return best.p;
        };
        tag('ice', icy ? [right + 0.2, BASE + 0.12, 0.2] : null, icy && edge(0, BASE + 0.12));
        // (Only when some have melted: a single one that comes loose still sits in the pattern.)
        tag('water', watery >= SOME ? [right + 0.22, BASE + (s.boiled ? 0.2 : 0.42), 0.2] : null,
            watery >= SOME && edge(1, BASE + (s.boiled ? 0.15 : 0.4)));
        // One in front, at the height of the eyes, clear of the other names (over the sample and at its left).
        const m = at(MARKED);
        const over = s.kind[MARKED] === 2 ? [m[0], m[1] + 0.14, m[2]] : [0.02, BASE + BOX[1] * SCALE + 0.12, 0.25];
        const flying = steamy ? forName(s, at, over) : null;
        // (On the left its name hangs below it, clear of the outline's.)
        tag('steam', flying && [flying[0], flying[1] + (flying[0] < -right ? -0.13 : 0.13), flying[2]], flying);
        const link = s.bonds.length ? s.bonds.reduce((best, b) => (b.h[2] - b.h[0] > best.h[2] - best.h[0] ? b : best)) : null;
        tag('bonds', link && [-right - 0.24, BASE + 0.1, 0.2], link && spot(link.h).map((x, n) => (x + at(link.to)[n]) / 2));
        const [r, n] = [at(RING[0]), at(NEXT[MARKED][0])];
        tag('ring', s.crystal ? [-right - 0.2, BASE + 0.27, 0.22] : null, r);
        tag('four', s.crystal ? [right + 0.24, BASE + 0.27, 0.22] : null, at(MARKED).map((x, k) => (x + n[k]) / 2));
        tag('marked', s.seen[MARKED] ? over : null, m);
        tag('outline', s.melted > 0 ? [-right - 0.24, BASE + BOX[1] * SCALE + 0.02, 0.1] : null,
            [-right, BASE + (BOX[1] - BELOW) * SCALE, 0.1]);
        const above = spot(VIEW.high)[1];
        tag('view', s.boiled > 0 ? [-0.75, above + 0.07, 0] : null, [-0.75, above, spot(VIEW.low)[2]]);
    };

    return {
        nodes, tags,
        draw(s) {
            const at = (i) => spot(s.place.subarray(i * 3, i * 3 + 3));
            const counts = [0, 0, 0];
            for (let i = 0; i < COUNT; i++) {
                if (!s.seen[i]) {
                    continue;
                }
                const k = s.kind[i];
                from.set(...at(i));
                turn.set(...s.turned.subarray(i * 4, i * 4 + 4));
                kinds[k].setMatrixAt(counts[k]++, matrix.compose(from, turn, size.set(1, 1, 1)));
            }
            kinds.forEach((made, k) => {
                made.count = counts[k];
                made.instanceMatrix.needsUpdate = true;
            });
            // From the hydrogen's edge to the oxygen's.
            bonds.count = Math.min(s.bonds.length, COUNT * 2 + 60);
            s.bonds.slice(0, bonds.count).forEach(({to, h}, i) => {
                const [a, b] = [spot(h), at(to)];
                const long = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
                const [p, q] = [HYDROGEN * SCALE / long, 1 - OXYGEN * SCALE / long];
                bonds.put(i, a.map((x, n) => x + (b[n] - x) * p), a.map((x, n) => x + (b[n] - x) * q));
            });
            [ring, four, pyramid].forEach((made) => {
                made.visible = s.crystal;
            });
            halo.material = s.crystal ? faint : full;
            RING.forEach((i, k) => ring.put(k, at(i), at(RING[(k + 1) % 6])));
            NEXT[MARKED].forEach((i, k) => four.put(k, at(MARKED), at(i)));
            NEXT[MARKED].flatMap((i, k) => NEXT[MARKED].slice(k + 1).map((j) => [i, j]))
                .forEach(([i, j], k) => pyramid.put(k, at(i), at(j)));
            halo.position.set(...at(MARKED));
            halo.visible = s.seen[MARKED];
            // Only steam goes on outside the frame.
            view.visible = s.boiled > 0;
            diagram.dot(s.heat / all, up(s.warmth));
            name(s, at, counts);
        },
        dispose() {
            diagram.dispose();
            own.forEach((geometry) => geometry.dispose());
        },
    };
};
