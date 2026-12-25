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
 * The picture of the way from DNA to protein: left the nucleus with the gene and a piece of its helix, right the ribosome.
 *
 * @module     vrroomsim_phenomena/protein/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {CHANGES, INTRONS, START, meaning} from 'vrroomsim_phenomena/protein/gene';
import {createWriter} from 'vrroomsim_phenomena/protein/letters';
import {DRAWN, HELIX, LAST, PAIRS, TAIL} from 'vrroomsim_phenomena/protein/model';

/** The whole gene and the whole RNA: metres for a base, where base 1 is, heights of the gene and of the RNA. */
const GENE = {scale: 0.0005, x: -1.17, y: 1.4, rna: 1.315, before: 90, after: 110, 'long': 1608};

/** The helix: metres for a nanometre, its first pair, its axis; rows of letters of both strands and of the RNA. */
const DNA = {scale: 0.1, x: -1.24, y: 0.86, coding: 1.02, template: 0.7, rna: 0.6};
const STEP = HELIX.rise * DNA.scale;
const WIDE = HELIX.radius * DNA.scale;

/** The wall between nucleus and cytoplasm, and the pore in it. */
const WALL = {x: -0.145, half: 0.022, foot: 0.24, top: 1.5, deep: 0.16, pore: 0.055};

/**
 * The mRNA that is read: metres for a codon, height, height of a plate with a letter; how much wider the gap is; between which
 * places it is seen. The P site is at x when the start codon is in it, and goes on by `way` at most: then the row moves instead.
 * The whole of the mRNA is above, from its first base on.
 */
const READ = {codon: 0.13, y: 0.6, high: 0.0425, gap: 0.1, from: 0, to: 1.18, x: 0.34, way: 0.22};
const WHOLE = {x: 0.4, y: 1.4};

/** Where a tRNA holds the amino acid, from the middle of its codon. */
const TIP = [-0.15, 0.335, 0.08];

/** From one amino acid of the chain to the next: so many upwards, the others to the right, as there is no room above. */
const LINK = {up: 0.066, side: 0.118, most: 5};

/** Pieces that the mRNA is drawn of as it leaves, and its bases: three exons and the tail. */
const RIBBON = 69;
const ENDS = [142, 365, 628, 628 + TAIL];

const PAINT = {A: 0x8fd48f, T: 0xf5a878, U: 0xf0a0d0, G: 0xf5d860, C: 0x8fc4f5, I: 0xdfe5ea, blank: 0x7d8893,
    coding: 0x7f9fd8, template: 0xc7d3ea, rna: 0xe07a9a, exon: 0xe07a9a, intron: 0x9a90b8, beyond: 0x8a7f88, tail: 0xf0c4a0,
    gene: 0x5d74a8, cap: 0xffd166, polymerase: 0x6fc7a8, splice: 0xb98be0, factors: 0x5fa8a0, wall: 0x8d7a5c, pore: 0xd9b77a,
    small: 0x6b9ac4, large: 0x9fc3e6, trna: 0xe0a24a, factor: 0xc85a5a, acid: 0xf3ead6, ink: 0x14191f, light: 0xf4f6f8};

const mix = (a, b, k) => a + (b - a) * k;

const add = (a, b, k = 1) => a.map((x, i) => x + b[i] * k);

// Where a base of the gene, or a place on the RNA beside it, is.
const along = (base) => GENE.x + (base - 0.5) * GENE.scale;

// Where a codon's place on the mRNA is, from the start codon; the gap is wider than a codon.
const reach = (cell) => cell * READ.codon + READ.gap * Math.min(1, Math.max(0, (cell - DRAWN + 1) / 2));

// Where the P site stands in the picture when it is at a place of the mRNA.
const siteAt = (cell) => READ.x + (cell < 0 ? cell * READ.codon : READ.way * (1 - Math.exp(-cell * READ.codon / READ.way)));

// How much of something is seen at a place of the moving row.
const seenAt = (x) => Math.min(1, Math.max(0, (x - READ.from) / 0.03)) * Math.min(1, Math.max(0, (READ.to - x) / 0.03));

// Where a base of the finished mRNA lies in the drawing of the whole of it (from 0 on).
const whole = (base) => WHOLE.x + base * GENE.scale;

export const create = (THREE, {parent, kit, words}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['gene', 'factors', 'polymerase', 'coding', 'template', 'prerna', 'cap', 'introns',
        'spliceosome', 'nucleus', 'envelope', 'pore', 'cytoplasm', 'mrna', 'changed', 'small', 'large', 'reader', 'trna', 'factor',
        'chain'].map((id) => {
        const made = new THREE.Group();
        parent.add(made);
        return [id, made];
    }));
    const white = kit.paint(0xffffff);
    const ink = kit.paint(PAINT.ink, {light: true});
    const light = kit.paint(PAINT.light, {light: true});
    const colours = Object.fromEntries(Object.entries(PAINT).map(([id, hex]) => [id, new THREE.Color(hex)]));
    const [matrix, turn, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0)];
    const [a, b, size] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];

    // Many bodies in one drawn piece, given anew for each picture.
    const many = (node, count, geometry, material = white) => {
        const mesh = kit.swarm(count, geometry, material);
        node.add(mesh);
        let n = 0;
        const put = (tint) => {
            mesh.setMatrixAt(n, matrix);
            mesh.setColorAt(n++, tint);
        };
        return {
            mesh,
            clear() {
                n = 0;
            },
            // A body that is 1 long along y, from one point to another.
            link(from, to, thick, tint) {
                b.set(...to).sub(a.set(...from));
                const long = b.length();
                if (long > 1e-6 && thick > 1e-5) {
                    turn.setFromUnitVectors(up, b.divideScalar(long));
                    matrix.compose(a.set(...add(from, to).map((x) => x / 2)), turn, size.set(thick, long, thick));
                    put(tint);
                }
            },
            at(place, [w, h, d], tint) {
                if (w > 1e-5) {
                    matrix.makeScale(w, h, d).setPosition(...place);
                    put(tint);
                }
            },
            done() {
                mesh.shown(n);
                mesh.instanceMatrix.needsUpdate = true;
                if (mesh.instanceColor) {
                    mesh.instanceColor.needsUpdate = true;
                }
            },
        };
    };
    const writer = (node, count, material) => {
        const made = createWriter(THREE, kit, count, material);
        node.add(made.mesh);
        return made;
    };
    const rod = (sides = 8) => shape.rod(1, 1, null, null, {sides});
    const ball = (sides = 14) => shape.ball(1, null, sides);
    const cube = () => shape.box(1, 1, 1);
    // Three dots where a row is cut off, though the strand goes on.
    const dotted = (node) => {
        const made = many(node, 6, ball(8), light);
        made.mesh.name = 'dots';
        return Object.assign(made, {row([x, y, z], step, share = 1) {
            [-1, 0, 1].forEach((k) => made.at([x + k * step, y, z], Array(3).fill(step * 0.36 * share), colours.light));
        }});
    };

    // The grounds: left the nucleus, right the cytoplasm; between them the envelope with a pore.
    const ground = (from, to, colour) => kit.mesh(shape.box(to - from, WALL.top - WALL.foot, 0.01,
        [(from + to) / 2, (WALL.top + WALL.foot) / 2, -WALL.deep - 0.01]), kit.paint(colour));
    nodes.nucleus.add(ground(-1.34, WALL.x, 0x2b3350));
    nodes.cytoplasm.add(ground(WALL.x, 1.33, 0x2c3f42));
    const [under, over] = [GENE.rna - WALL.pore - 0.014, GENE.rna + WALL.pore + 0.014];
    nodes.envelope.add(kit.piece([[WALL.foot, under], [over, WALL.top]].map(([from, to]) =>
        shape.box(2 * WALL.half, to - from, WALL.deep, [WALL.x, (from + to) / 2, -WALL.deep / 2])), kit.paint(PAINT.wall)));
    // The front half of both is left away, so that one sees into the pore.
    const arc = (r, back) => Array.from({length: 17}, (_, i) => (back ? 16 - i : i) / 16 * Math.PI)
        .map((k) => [r * Math.sin(k), -r * Math.cos(k)]);
    nodes.pore.add(kit.piece([shape.plate([...arc(WALL.pore + 0.018), ...arc(WALL.pore, true)], 2 * WALL.half + 0.02,
        {at: [WALL.x - WALL.half - 0.01, GENE.rna, 0], turn: [0, Math.PI / 2, 0]})], kit.paint(PAINT.pore)));

    // The whole gene, to scale: thick exons, thin introns, and the DNA before and after it.
    const span = (from, to, high) => shape.box((to - from + 1) * GENE.scale, high, high, [along((from + to) / 2), GENE.y, 0]);
    const exons = [[1, INTRONS[0][0] - 1], [INTRONS[0][1] + 1, INTRONS[1][0] - 1], [INTRONS[1][1] + 1, GENE.long]];
    nodes.gene.add(kit.piece(exons.map(([from, to]) => span(from, to, 0.034)), kit.paint(PAINT.coding)),
        kit.piece(INTRONS.map(([from, to]) => span(from, to, 0.016)), kit.paint(PAINT.intron)),
        kit.piece([span(1 - GENE.before, 0, 0.008), span(GENE.long + 1, GENE.long + GENE.after, 0.008)], kit.paint(PAINT.gene)));
    const frame = many(nodes.gene, 6, rod(6), light);

    // The strands close up: their backbones, half a rung for each base, a plate with its letter in a row.
    const strand = (id) => ({bone: many(nodes[id], PAIRS + 8, rod()), rung: many(nodes[id], PAIRS + 1, cube()),
        plate: many(nodes[id], PAIRS + 1, cube()), text: writer(nodes[id], 300, ink), end: writer(nodes[id], 40, light),
        dots: dotted(nodes[id])});
    const strands = {coding: strand('coding'), template: strand('template'), prerna: strand('prerna')};
    const bands = many(nodes.prerna, 8, cube());
    const caps = many(nodes.cap, 3, ball(18));

    // An intron that has been cut out: a loop with a tail.
    const lariats = INTRONS.map(([from, to]) => {
        const long = (to - from + 1) * GENE.scale;
        const r = long * 0.86 / (2 * Math.PI);
        const loop = Array.from({length: 24}, (_, i) => [r * Math.cos(i / 12 * Math.PI), r * Math.sin(i / 12 * Math.PI), 0]);
        const made = kit.piece([shape.tube(loop, 0.005, {sides: 8, steps: 48, closed: true}),
            shape.tube([[r, 0, 0], [r + long * 0.07, -long * 0.02, 0], [r + long * 0.14, 0, 0]], 0.005, {sides: 8})],
        kit.paint(PAINT.intron));
        made.userData.radius = r;
        nodes.introns.add(made);
        return made;
    });
    const splice = kit.mesh(shape.ball(0.05, null, 24), kit.paint(PAINT.splice, {clear: 0.6}));
    nodes.spliceosome.add(splice);

    // The enzyme that makes the RNA, close up and as a mark on the gene; the factors that bring it.
    const enzyme = kit.mesh(shape.ball(1, null, 32), kit.paint(PAINT.polymerase, {clear: 0.2}));
    const mark = kit.mesh(shape.ball(0.027, null, 20), kit.paint(PAINT.polymerase));
    nodes.polymerase.add(enzyme, mark);
    const factors = many(nodes.factors, 3, ball(20));

    // The mRNA: as it leaves and as a whole; with its letters; dots where something is left out.
    const ribbon = many(nodes.mrna, RIBBON + 1, cube());
    const letters = {plate: many(nodes.mrna, 3 * (DRAWN + 2) + 4, cube()), text: writer(nodes.mrna, 300, ink),
        end: writer(nodes.mrna, 40, light), line: many(nodes.mrna, 20, rod()),
        dots: dotted(nodes.mrna)};
    const left = kit.plate(words.gap);
    if (left) {
        nodes.mrna.add(left);
    }

    // Where the changed base is: a frame round its plate, in each strand.
    const hole = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const rings = many(nodes.changed, 7, shape.plate(hole.map(([x, y]) => [x * 1.34, y * 1.3]), 1,
        {holes: [hole.map(([x, y]) => [x * 1.06, y * 1.04])]}), light);

    // The ribosome: the small subunit under the mRNA, the large one above it; a mark on the whole mRNA.
    const round = (radii, at, material) => kit.mesh(shape.ball(1, null, 36).scale(...radii).translate(...at), material);
    const small = round([0.3, 0.098, 0.11], [0, -0.128, -0.03], kit.paint(PAINT.small));
    const sites = writer(nodes.small, 30, light);
    const reader = kit.mesh(shape.ball(0.022, null, 16), kit.paint(PAINT.small));
    nodes.small.add(small);
    nodes.reader.add(reader);
    const large = round([0.32, 0.215, 0.17], [0, 0.26, 0], kit.paint(PAINT.large, {clear: 0.3}));
    nodes.large.add(large);

    // The tRNAs: an L, one arm up from the three bases that read, the other from the bend to the place of the amino acid.
    const bend = [[0, 0.08, 0], [0, 0.15, 0], [0.001, 0.222, 0], [-0.006, 0.252, 0.004], [-0.034, 0.266, 0.016],
        [-0.09, 0.28, 0.046], [-0.15, 0.298, 0.075]];
    const trnas = {body: many(nodes.trna, 4, shape.tube(bend, 0.0135, {sides: 12, steps: 40})),
        plate: many(nodes.trna, 12, cube()), text: writer(nodes.trna, 120, ink)};
    const factor = round([0.046, 0.15, 0.046], [0, 0.19, 0.02], kit.paint(PAINT.factor));
    nodes.factor.add(factor);
    const chain = {plate: many(nodes.chain, DRAWN + 4, cube()), text: writer(nodes.chain, 360, ink),
        end: writer(nodes.chain, 20, light), link: many(nodes.chain, DRAWN + 6, rod()), dot: many(nodes.chain, 3, ball(10))};

    const all = [frame, ...Object.values(strands).flatMap((one) => Object.values(one)), bands, caps, factors, ribbon,
        ...Object.values(letters), rings, sites, ...Object.values(trnas), ...Object.values(chain)];

    const tags = {
        gene: {at: [-1.0, 1.48, 0.05], to: [-0.9, GENE.y, 0.01]},
        factors: {at: [-1.13, 1.12, 0.12], to: [0, 0, 0]},
        polymerase: {at: [-0.7, 1.18, 0.12], to: [0, 0, 0]},
        coding: {at: [-0.36, 1.1, 0.05], to: [0, 0, 0]},
        template: {at: [-0.36, 0.52, 0.05], to: [0, 0, 0]},
        prerna: {at: [-0.94, 0.51, 0.05], to: [0, 0, 0]},
        cap: {at: [-1.2, 1.24, 0.05], to: [0, 0, 0]},
        introns: {at: [-0.4, 1.2, 0.08], to: [0, 0, 0]},
        spliceosome: {at: [-0.7, 1.22, 0.08], to: [0, 0, 0]},
        nucleus: {at: [-1.2, 0.35, 0], to: [-1.05, 0.33, -WALL.deep]},
        envelope: {at: [-0.16, 0.24, 0.17], to: [WALL.x, 0.36, 0]},
        pore: {at: [-0.02, 1.48, 0.1], to: [WALL.x + 0.03, GENE.rna + 0.06, 0.02]},
        cytoplasm: {at: [1.14, 1.47, 0], to: [1.0, 1.42, -WALL.deep]},
        mrna: {at: [0.6, 1.475, 0.05], to: [0, 0, 0]},
        changed: {at: [0, 0, 0.08], to: [0, 0, 0]},
        small: {at: [0, 0.34, 0.12], to: [0, 0, 0]},
        large: {at: [0, 0.8, 0.12], to: [0, 0, 0]},
        trna: {at: [0, 0.92, 0.12], to: [0, 0, 0]},
        factor: {at: [0, 0.92, 0.12], to: [0, 0, 0]},
        reader: {at: [0, 1.475, 0.05], to: [0, 0, 0]},
        chain: {at: [0, 1.2, 0.12], to: [0, 0, 0]},
    };

    // A base on its plate.
    const letter = (one, base, at, high, share = 1) => {
        one.plate.at(at, [high * 0.94 * share, high * 1.1 * share, 0.006 * share], colours[base]);
        one.text.write(base, add(at, [0, 0, 0.005]), high * 0.72, share);
    };

    const drawDna = (s, change) => {
        const {pairs, rna, first} = s.helix;
        const x = (at) => DNA.x + at * STEP;
        const edge = (at) => Math.min(1, Math.max(0, at + 1), Math.max(0, PAIRS - at));
        const place = {coding: [], template: []};
        pairs.forEach((one) => {
            // Wound to the right: both backbones on a circle. Open: the coding strand above, the template below.
            const round = (angle) => [x(one.at), DNA.y + WIDE * Math.sin(angle * Math.PI / 180),
                -WIDE * Math.cos(angle * Math.PI / 180)];
            const [c, t] = [round(one.angle), round(one.angle + HELIX.other)];
            const middle = add(c, t).map((v) => v / 2);
            const lean = (from, to) => from.map((v, i) => mix(v, to[i], one.open));
            const open = (y) => [x(one.at), DNA.y + y, 0];
            const share = edge(one.at);
            [['coding', lean(c, open(WIDE)), lean(middle, open(WIDE * 0.55))],
                ['template', lean(t, open(-WIDE)), lean(middle, open(-WIDE * 0.52))]].forEach(([id, bone, tip]) => {
                place[id].push(bone);
                strands[id].rung.link(bone, tip, 0.011 * share, colours[one[id] || 'blank']);
                if (one[id]) {
                    letter(strands[id], one[id], [x(one.at), DNA[id], 0.02], 0.03, share);
                }
            });
        });
        Object.entries(place).forEach(([id, list]) => {
            list.slice(1).forEach((to, i) => strands[id].bone.link(list[i], to, 0.0095, colours[id]));
        });
        // Where a row is cut off: at the left or at the right edge of what is drawn.
        const cut = (one, text, y, isRight, share = 1) => {
            one.dots.row([isRight ? x(PAIRS + 0.05) : x(-1.05), y, 0.02], 0.009, share);
            one.end.write(text, [isRight ? x(PAIRS + 0.8) : x(-1.85), y, 0.02], 0.026, share);
        };
        const ends = (id, y, [one, two]) => {
            cut(strands[id], one, y, false);
            cut(strands[id], two, y, true);
        };
        ends('coding', DNA.coding, ['5\u2032', '3\u2032']);
        ends('template', DNA.template, ['3\u2032', '5\u2032']);
        tags.coding.to = place.coding.at(-3);
        tags.template.to = place.template.at(-3);

        // The RNA: paired with the template while it is in the open stretch, then it goes down to its row, before the template.
        const strip = strands.prerna;
        const spots = rna.map(({at, base, there, off}) => {
            const eased = off * off * (3 - 2 * off);
            const spot = [x(at), mix(DNA.y + 0.004, DNA.rna, eased), 0.12 * Math.sin(Math.PI * eased)];
            const share = edge(at) * there * s.row;
            strip.rung.link(spot, add(spot, [0, -0.05 * (1 - eased), 0]), 0.011 * share, colours[base]);
            letter(strip, base, add(spot, [0, 0, 0.018]), 0.03, share);
            return spot;
        });
        spots.slice(1).forEach((to, i) => strip.bone.link(spots[i], to, 0.0095 * s.row, colours.rna));
        if (spots.length && s.row) {
            // The ends: the first base, or what lies beyond the picture; and the newest one.
            const [head, tail] = [spots[0], spots.at(-1)];
            const begins = rna[0].i === 1;
            if (begins) {
                strip.end.write('5\u2032', [head[0] - (s.capped ? 0.075 : 0.05), head[1], 0.02], 0.026, s.row);
            } else {
                cut(strip, '5\u2032', head[1], false, s.row);
            }
            if (rna.at(-1).i < s.count) {
                cut(strip, '3\u2032', tail[1], true, s.row);
            } else if (s.open) {
                strip.end.write('3\u2032', [tail[0] + 0.036, tail[1] - 0.002, 0.02], 0.022);
            }
            if (begins && s.capped) {
                caps.at(add(head, [-0.034, 0, 0.004]), [0.016, 0.016, 0.016], colours.cap);
                tags.cap.at = [head[0] - 0.02, DNA.rna - 0.08, 0.08];
                tags.cap.to = add(head, [-0.034, 0, 0.004]);
            }
            tags.prerna.to = spots[Math.floor(spots.length / 2)];
            tags.prerna.at[0] = Math.min(-0.72, Math.max(-1.1, tags.prerna.to[0] + 0.12));
        }
        const {there, at} = s.polymerase;
        const here = at - first;
        const shows = there * Math.min(1, Math.max(0, (PAIRS + 1.5 - here) / 5));
        enzyme.visible = shows > 0.01;
        enzyme.position.set(x(here), DNA.y + (1 - there) * 0.3 * (s.count ? 0 : 1), 0);
        enzyme.scale.set(0.25 * shows + 1e-4, 0.142 * shows + 1e-4, 0.135 * shows + 1e-4);
        tags.polymerase.at[0] = Math.min(-0.45, x(here) + 0.05);
        tags.polymerase.to = add(enzyme.position.toArray(), [0.02, 0.11 * shows, 0.08 * shows]);
        mark.visible = there > 0.01;
        mark.scale.setScalar(Math.max(0.01, there));
        mark.position.set(along(Math.max(1, s.count)), GENE.y, 0);
        if (!enzyme.visible) {
            tags.polymerase.at[0] = mark.position.x + 0.05;
            tags.polymerase.at[1] = 1.5;
            tags.polymerase.to = mark.position.toArray();
        } else {
            tags.polymerase.at[1] = 1.18;
        }

        // The factors sit on the DNA before the first base, and stay there as the picture moves on.
        [[-15.6, 0.055, 0.055], [-12.8, -0.045, 0.045], [-11, 0.06, 0.04]].forEach(([i, y, r]) => {
            const spot = i - first;
            const share = s.factors * Math.min(1, Math.max(0, spot - 0.5));
            factors.at([x(spot), DNA.y + y + (1 - s.factors) * 0.2, 0.07], [r * share, r * share, r * share], colours.factors);
        });
        tags.factors.at[0] = Math.max(-1.12, x(-15.6 - first));
        tags.factors.to = [x(-11 - first), DNA.y + 0.095, 0.08];

        // What part of the gene is seen close up.
        const corner = [along(first), along(first + PAIRS - 1)];
        [[[corner[0], GENE.y - 0.025, 0.02], [corner[1], GENE.y - 0.025, 0.02]],
            ...corner.flatMap((at) => [[[at, GENE.y - 0.025, 0.02], [at, GENE.y + 0.025, 0.02]]]),
            [[corner[0], GENE.y - 0.025, 0.02], [x(-0.5), DNA.coding + 0.025, 0]],
            [[corner[1], GENE.y - 0.025, 0.02], [x(PAIRS - 0.5), DNA.coding + 0.025, 0]]]
            .forEach(([from, to]) => frame.link(from, to, 0.0014, colours.light));

        if (change) {
            const ring = (at, share) => rings.at(at, [0.0282 * share, 0.033 * share, 0.008 * share], colours.light);
            const pair = pairs.find((one) => one.i === change.base);
            if (pair) {
                ['coding', 'template'].forEach((id) => ring([x(pair.at), DNA[id], 0.018], edge(pair.at)));
                tags.changed.at = [x(pair.at), 1.1, 0.08];
                tags.changed.to = [x(pair.at), DNA.coding + 0.02, 0.02];
            }
            const n = rna.findIndex((one) => one.i === change.base);
            if (n >= 0) {
                ring(add(spots[n], [0, 0, 0.016]), rna[n].there * edge(rna[n].at) * s.row);
            }
        }
    };

    const drawRna = (s) => {
        // Beside the gene: what there is of the RNA, each piece under the DNA it was made on until introns are cut out.
        if (!s.carry.on) {
            s.rna.bands.forEach(({kind, from, long}) => {
                const high = {exon: 0.03, intron: 0.013, tail: 0.02, beyond: 0.013}[kind];
                bands.at([along(from + (long - 1) / 2), GENE.rna, 0], [long * GENE.scale, high, high], colours[kind]);
            });
            if (s.capped) {
                caps.at([along(s.rna.begins) - 0.012, GENE.rna, 0], [0.016, 0.016, 0.016], colours.cap);
                if (s.helix.first >= 1) {
                    tags.cap.at = [along(s.rna.begins) - 0.02, 1.235, 0.08];
                    tags.cap.to = [along(s.rna.begins) - 0.012, GENE.rna, 0];
                }
            }
        }
        splice.visible = false;
        splice.position.set(0, GENE.rna, 0);
        splice.scale.setScalar(1);
        lariats.forEach((made, i) => {
            const {done, closed, gone, to} = s.rna.introns[i];
            const r = made.userData.radius;
            made.visible = closed > 0.01 && gone < 1;
            // Where the exons meet. What is in the loop is no longer in the line, so the intron keeps its length.
            const middle = along(to + 0.5);
            const share = Math.max(0.01, closed * (1 - gone));
            made.position.set(middle, GENE.rna - 0.012 - r * share - 0.03 * Math.max(0, done - 0.7) / 0.3 - 0.02 * gone, 0.02);
            made.scale.setScalar(share);
            if (made.visible) {
                tags.introns.at = [middle + 0.24, GENE.rna - (i ? 0.12 : 0.09), 0.08];
                tags.introns.to = [middle + r * share, made.position.y, 0.02];
            }
            if (done > 0 && done < 1) {
                splice.visible = true;
                splice.scale.setScalar(Math.max(0.05, Math.min(1, done / 0.2, (1 - done) / 0.15)));
                splice.position.set(middle, GENE.rna, 0);
                tags.spliceosome.at = [splice.position.x - 0.22, GENE.rna - 0.09, 0.08];
                tags.spliceosome.to = splice.position.toArray();
            }
        });

        // Finished: it is folded together, goes through the pore, and lies stretched again in the cytoplasm.
        const {on, fold, go} = s.carry;
        if (!on) {
            return;
        }
        const long = ENDS[3];
        const straight = go < 0.5 ? along(s.rna.begins) - GENE.scale / 2 : WHOLE.x;
        const eased = go < 0.5 ? go * 2 : go * 2 - 1;
        const home = straight + long * GENE.scale / 2;
        const middle = go < 0.5 ? mix(home, WALL.x, eased) : mix(WALL.x, home, eased);
        const y = mix(GENE.rna, WHOLE.y, go < 0.63 ? 0 : (go - 0.63) / 0.37);
        const lies = fold < 1e-3;
        if (lies) {
            [['exon', 0, ENDS[2], 0.026], ['tail', ENDS[2], long, 0.018]].forEach(([kind, from, to, high]) => ribbon.at(
                [straight + (from + to) / 2 * GENE.scale, y, 0], [(to - from) * GENE.scale, high, high], colours[kind]));
        }
        const points = Array.from({length: RIBBON + 1}, (_, i) => {
            const u = i / RIBBON;
            const angle = (u * 0.98 + 0.01) * 2 * Math.PI;
            const wide = 0.027 + 0.011 * Math.cos(3 * angle);
            const knot = [middle + wide * Math.cos(2 * angle), y + wide * Math.sin(2 * angle), 0.013 * Math.sin(3 * angle)];
            return [straight + u * long * GENE.scale, y, 0].map((v, k) => mix(v, knot[k], fold));
        });
        (lies ? [] : points.slice(1)).forEach((to, i) => {
            const base = (i + 0.5) / RIBBON * long;
            const n = ENDS.findIndex((end) => base < end);
            ribbon.link(points[i], to, mix(n === 3 ? 0.016 : 0.026, 0.009, fold), colours[n === 3 ? 'tail' : 'exon']);
        });
        const head = add(points[0], [-0.012 * (1 - fold), 0, 0]);
        const r = mix(0.016, 0.01, fold);
        caps.at(head, [r, r, r], colours.cap);
        tags.cap.at = s.where === 2 ? [WALL.x - 0.12, y - 0.1, 0.08] : add(head, [-0.1, -0.06, 0.08]);
        tags.cap.to = head;
        tags.mrna.to = points[Math.floor(RIBBON * (s.where === 3 ? 0.7 : 0.5))];
        // (In the nucleus the gene is above it, in the cytoplasm the ribosome's mark has its name beside.)
        tags.mrna.at = [[middle, y - 0.1, 0.05], [middle, y - 0.1, 0.05], [middle + 0.17, y - 0.1, 0.05],
            [middle + 0.25, y + 0.075, 0.05]][s.where];
    };

    // Where the codons' places are in the picture now: the row moves along under the ribosome.
    const placer = (s) => {
        const at = s.ribosome ? s.ribosome.at : 0;
        const from = siteAt(at) - reach(at);
        return (cell) => from + reach(cell);
    };

    const drawRead = (s, change) => {
        const share = s.letters;
        if (left) {
            left.visible = false;
        }
        if (share < 0.02) {
            return;
        }
        const codonAt = placer(s);
        const spot = (cell, k = 1) => [codonAt(cell) + (k - 1) * READ.codon / 3, READ.y, 0];
        const put = (base, at) => letter(letters, base, at, READ.high, share * seenAt(at[0]));
        s.one.letters.forEach((codon, i) => [...codon].forEach((base, k) => put(base, spot(i < DRAWN ? i : i + 1, k))));
        // Thin where the letters are left out: before the start, between, behind the stop; then the tail.
        const [head, end] = [codonAt(-1.75), codonAt(DRAWN + 2.5) + 0.08];
        [[head, codonAt(-0.5)], [codonAt(DRAWN - 1) + READ.codon / 2, codonAt(DRAWN + 1) - READ.codon / 2],
            [codonAt(DRAWN + 2.5), end]].forEach((ends) => {
            const [from, to] = ends.map((x) => Math.min(READ.to, Math.max(READ.from, x)));
            letters.line.link([from, READ.y, 0], [to, READ.y, 0], 0.005 * share, colours.rna);
        });
        if (left) {
            const middle = codonAt(DRAWN);
            left.visible = share > 0.5 && middle < READ.to - 0.1;
            left.scale.set(left.userData.long * 0.038, 0.038, 1);
            left.position.set(middle, READ.y, 0.01);
        }
        ['A', 'A', 'A'].forEach((base, k) => put(base, [end + (k + 0.5) * READ.codon / 3, READ.y, 0]));
        // The ends stand where the mRNA ends; or where the picture of it does, after three dots.
        const [begins, stops] = [seenAt(head) > 0.5, end + READ.codon < READ.to];
        if (!begins) {
            letters.dots.row([READ.from - 0.022, READ.y, 0], 0.013, share);
        }
        if (!stops) {
            letters.dots.row([READ.to + 0.018, READ.y, 0], 0.013, share);
        }
        letters.end.write('5\u2032', [begins ? head - 0.07 : READ.from - 0.068, READ.y, 0], 0.036, share);
        letters.end.write('3\u2032', [stops ? end + READ.codon + 0.045 : READ.to + 0.064, READ.y, 0], 0.036, share);
        const knob = 0.024 * share * seenAt(head);
        caps.at([head, READ.y, 0], [knob, knob, knob], colours.cap);
        // On the whole mRNA: where the start and the stop codon are.
        [START - 1, START + 3 * LAST - 1 + 3].map(whole).forEach((x) =>
            letters.line.link([x, WHOLE.y - 0.026, 0], [x, WHOLE.y + 0.026, 0], 0.002 * share, colours.light));
        if (change) {
            const at = spot(change.codon - 1, (change.base - START) % 3);
            const seen = share * seenAt(at[0]);
            rings.at(add(at, [0, 0, -0.002]), [0.04 * seen, 0.047 * seen, 0.012 * seen], colours.light);
            if (seen) {
                tags.changed.at = add(at, [0.02, -0.185, 0.16]);
                tags.changed.to = add(at, [0, -0.022, 0]);
            }
        }
    };

    const drawRibosome = (s) => { // eslint-disable-line complexity
        const now = s.ribosome;
        [small, large, reader, factor].forEach((one) => {
            // What isn't shown waits at one place: the same moment is always the same picture.
            one.visible = false;
            one.position.set(0, WHOLE.y, 0);
            one.scale.setScalar(1);
        });
        if (!now || !now.small) {
            return;
        }
        const codonAt = placer(s);
        const x = codonAt(now.at);
        const {codons} = s.one;
        const shows = (one, share, at) => {
            one.visible = share > 0.01;
            one.scale.setScalar(Math.max(0.01, share));
            one.position.set(...at);
        };
        // They come from below and above; at the end they part from the mRNA and from each other, and stay to be used again.
        const apart = now.parts;
        shows(small, now.small, [x, READ.y - 0.1 * (1 - now.small) - 0.085 * apart, 0]);
        shows(large, now.large, [x + 0.31 * apart, READ.y + 0.2 * (1 - now.large) + 0.07 * apart, 0]);
        reader.visible = now.small === 1 && !apart && now.reads > 0;
        const base = now.runs ? mix(START + 3 * DRAWN - 2.5, START + 3 * LAST - 2.5, now.passed)
            : START + 3 * (now.at > DRAWN ? LAST - 1 : now.at) + 0.5;
        reader.position.set(whole(base), WHOLE.y, 0);
        tags.reader.at[0] = Math.min(0.555, whole(base) - 0.06);
        tags.reader.to = reader.position.toArray();
        if (now.small === 1) {
            ['E', 'P', 'A'].forEach((id, i) =>
                sites.write(id, [x + (i - 1) * READ.codon, small.position.y - 0.122, 0.085], 0.05));
        }
        tags.small.at = [x - 0.2, small.position.y - 0.265, 0.12];
        tags.small.to = [x - 0.12, small.position.y - 0.19, 0.05];
        tags.large.at = [large.position.x + mix(0.45, 0, apart), large.position.y + mix(0.17, 0.005, apart), 0.1];
        tags.large.to = [large.position.x + mix(0.27, 0, apart), large.position.y + mix(0.2, 0.06, apart), 0.06];

        const ends = {};
        now.trnas.forEach((one) => {
            // One comes from the right, the other leaves to the left.
            const away = one.comes ? [0.3, 0.2, 0.2] : [-0.26, 0.14, 0.24];
            const foot = add([codonAt(one.at), READ.y, 0], away, one.away);
            const share = Math.max(0, 1 - one.away * 0.9 * (one.comes ? 1 : one.away)) * (one.comes ? 1 : 1 - one.away ** 4);
            trnas.body.at(foot, [share, share, share], colours.trna);
            [...one.anticodon].forEach((letterOf, k) =>
                letter(trnas, letterOf, add(foot, [(k - 1) * READ.codon / 3 * share, 0.0535 * share, 0]), READ.high, share));
            ends[one.codon] = {tip: add(foot, TIP, share), share, loaded: one.loaded};
            if (!one.away) {
                tags.trna.at = [x + 0.46, READ.y + 0.36, 0.1];
                tags.trna.to = add(foot, [0.008, 0.2, 0]);
            }
        });
        factor.visible = now.factor > 0.01 && now.parts < 0.99;
        const off = 1 - now.factor + now.parts;
        factor.position.set(...add([x + READ.codon, READ.y, 0], [0.2, 0.15, 0.12], off));
        factor.scale.setScalar(Math.max(0.05, 1 - off * 0.9));
        tags.factor.at = [x + 0.46, READ.y + 0.5, 0.12];
        tags.factor.to = add(factor.position.toArray(), [0.02, 0.24, 0.05]);

        // The chain hangs on the tRNA of its last amino acid: newest below, the first one, Met, at the other end.
        const acid = (name, at, share, isChanged) => {
            chain.plate.at(at, [0.112, 0.057, 0.014].map((v) => v * share), colours.acid);
            chain.text.write(name, add(at, [0, 0, 0.01]), 0.039, share);
            if (isChanged) {
                rings.at(add(at, [0, 0, -0.006]), [0.103 * share, 0.0535 * share, 0.018 * share], colours.light);
            }
        };
        const name = (codon) => meaning(codons[codon - 1]);
        const changed = s.one.change && s.one.change.codon;
        const last = ends[now.holds] || {tip: add([x, READ.y, 0], TIP), share: 1};
        const next = now.bond ? ends[now.holds + 1] : null;
        let foot = next ? last.tip.map((v, i) => mix(v, next.tip[i], now.bond)) : last.tip;
        foot = add(foot, [-0.2, -0.04, 0.02], now.freed);
        // The place of the nth amino acid from the end that grows.
        const slot = (n) => add(foot, [Math.max(0, n - LINK.most) * LINK.side + 0.005 * Math.sin(n * 1.3),
            Math.min(n, LINK.most) * LINK.up, 0]);
        // Where codons are left out, so are their amino acids: three dots.
        const [opens, closes] = [Math.min(1, now.passed * 10), Math.max(0, now.passed * 10 - 9)];
        const spots = [];
        if (closes) {
            acid(name(LAST), slot(0), closes);
            spots.push(slot(0));
        }
        if (opens) {
            [-1, 0, 1].forEach((k) => chain.dot.at(add(slot(closes), [0, k * 0.017, 0]),
                Array(3).fill(0.0055 * opens), colours.light));
            spots.push(null);
        }
        const known = Math.min(DRAWN, now.holds);
        for (let codon = known; codon > 0; codon--) {
            const at = slot(known - codon + opens + closes + (next ? now.bond : 0));
            acid(name(codon), at, now.holds === 1 && !now.bond ? last.share : 1, codon === changed);
            spots.push(at);
        }
        if (next) {
            spots.unshift(next.tip);
        }
        spots.slice(1).forEach((to, i) => spots[i] && to && chain.link.link(add(spots[i], [0, 0, -0.006]), add(to, [0, 0, -0.006]),
            0.006 * (next && !i ? now.bond : 1), colours.light));
        chain.end.write('N', add(spots.at(-1), [0, 0.053, 0]), 0.034, now.count > 1 ? 1 : 0);
        chain.end.write('C', add(foot, [-0.078, 0, 0]), 0.034, now.count > 1 ? 1 : 0);
        // An amino acid that its tRNA brings.
        Object.entries(ends).filter(([codon, one]) => Number(codon) > now.holds && one.loaded).forEach(([codon, one]) =>
            acid(name(Number(codon)), one.tip, one.share, Number(codon) === changed));
        const named = spots[Math.max(0, spots.length - 3)] || spots.at(-1);
        tags.chain.at = [x + 0.12 - 0.27 * now.freed, READ.y + 0.555 - 0.05 * now.freed, 0.1];
        tags.chain.to = spots.length > 2 ? add(named, [0.05, 0.01, 0]) : add(spots.at(-1), [0.05, 0.02, 0]);
    };

    return {nodes, tags, dispose: () => undefined, draw: (s, v) => {
        const change = CHANGES[v.change];
        all.forEach((one) => one.clear());
        drawDna(s, change);
        drawRna(s);
        drawRead(s, change);
        drawRibosome(s);
        all.forEach((one) => one.done());
    }};
};
