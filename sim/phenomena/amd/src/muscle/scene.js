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
 * The picture of a sarcomere: the long view with its bands, cuts across it, and one myosin head close up.
 *
 * @module     vrroomsim_phenomena/muscle/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {ACTIN, CROWNS, FOLLOWED, bundle, headAt, lattice} from 'vrroomsim_phenomena/muscle/model';

/** The long view: metres for a micrometre along and across, its height, and how much of the neighbours' thin filaments shows. */
const ALONG = 0.5;
const ACROSS = 2.5;
const HIGH = 1.02;
const STUB = 0.25;

/** Thickness of the filaments (radius, nm). */
const THICK = 7.5;
const THIN = 4;

/** The bars over it: their heights (m). */
const BARS = {sarcomere: 1.53, aband: 1.42, zones: 1.31};

/** The cuts: metres for a nanometre, a disc's radius, their height and places from left to right. */
const CUT = {scale: 0.00155, radius: 0.13, high: 0.35, at: {hsection: -0.24, osection: -0.54, isection: -0.84}};

/** The close-up: metres for a nanometre, and where the thick filament's middle is under the followed ring. */
const NEAR = 0.009;
const CLOSE = [0.42, 0.18];
/**
 * The close-up's measures in nm: from filament to filament; the head's half height and half width; how far a free one hangs
 * lower.
 */
const GAP = 26;
const MOTOR = [3, 3.8];
const FREE = 3.6;

/** How far a head that holds reaches up between actin's beads (nm): it lies against them. */
const REACH = 2.1;

/** The lever arm: its length (nm) and how far it leans to each side of upright. */
const LEVER = 7.7;
const LEAN = 35 * Math.PI / 180;

const PAINT = {thick: 0x7a6bd1, thin: 0xe0a13a, held: 0xff6f59, free: 0xb9b3ea, disc: 0x4c5966, line: 0xd9dee3};

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['sarcomere', 'aband', 'iband', 'overlap', 'hzone', 'thick', 'mline', 'thin', 'zdisc', 'heads',
        'isection', 'osection', 'hsection', 'myosin', 'backbone', 'actin', 'tropomyosin', 'troponin', 'calcium', 'nucleotide',
        'pull'].map((id) => {
        const made = new THREE.Group();
        parent.add(made);
        return [id, made];
    }));
    const paint = Object.fromEntries(Object.entries(PAINT).map(([id, colour]) => [id, kit.paint(colour)]));
    const white = kit.paint(0xffffff);
    const lying = [0, 0, Math.PI / 2];

    // The long view. Across, a filament's place [a, b] in nm is height and depth.
    const {thick, thin} = bundle();
    const across = ([a, b]) => [HIGH + a * ACROSS / 1000, b * ACROSS / 1000];
    const rod = (r, long, x, place, sides) => shape.rod(r * ACROSS / 1000, long * ALONG, [x * ALONG, ...across(place)],
        lying, {sides});
    nodes.thick.add(kit.piece(thick.map((one) => rod(THICK, 1.6, 0, one, 16)), paint.thick));
    // At the M-line short bridges join each to its neighbours.
    nodes.mline.add(kit.piece(thick.slice().flatMap((one, i) => thick.slice(i + 1).filter((two) =>
        Math.hypot(one[0] - two[0], one[1] - two[1]) < 46).map((two) => {
        const [from, to] = [across(one), across(two)];
        return shape.box(0.008, Math.hypot(to[0] - from[0], to[1] - from[1]), 0.008,
            [0, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2], [Math.atan2(to[1] - from[1], to[0] - from[0]), 0, 0]);
    })), paint.line));
    // Each side's thin filaments and Z-disc move as one; their place is the Z-disc's.
    const sides = [-1, 1].map((side) => {
        const filaments = new THREE.Group();
        filaments.add(kit.piece(thin.map((one) => rod(THIN, 1.27, -side * 1.27 / 2, one, 8)), paint.thin),
            kit.piece(thin.map((one) => rod(THIN, STUB, side * STUB / 2, one, 8)), kit.paint(0xa98a55)));
        const disc = kit.mesh(shape.rod(0.19, 0.012, null, lying, {sides: 48}), kit.paint(PAINT.disc, {clear: 0.55}));
        disc.position.y = HIGH;
        nodes.thin.add(filaments);
        nodes.zdisc.add(disc);
        return {side, filaments, disc};
    });

    // The heads: each a small wedge from its thick filament to the thin one it points at.
    const count = 2 * CROWNS.count * CROWNS.heads;
    const swarm = kit.swarm(count * thick.length, shape.rod(0.0032, 1, [0, 0.5, 0], null, {top: 0.006, sides: 4}), white);
    nodes.heads.add(swarm);
    const [held, free] = [PAINT.held, PAINT.free].map((colour) => new THREE.Color(colour));
    const ways = Array.from({length: CROWNS.heads}, (_, arm) => (30 + 60 * arm) * Math.PI / 180)
        .map((a) => [Math.cos(a), Math.sin(a)]);
    const foot = (THICK - 1) * ACROSS / 1000;
    const matrix = new THREE.Matrix4();
    const drawHeads = (s) => {
        let i = 0;
        thick.forEach((place, f) => {
            const [y, z] = across(place);
            s.heads.forEach((one) => {
                // Every filament has the same heads, turned on by one place, so that no two neighbours look alike.
                const [cos, sin] = ways[(one.arm + f) % CROWNS.heads];
                const long = ((one.attached ? GAP - THIN : GAP - THIN - 4) - THICK + 1) * ACROSS / 1000;
                const lean = one.side * one.tip * ALONG / 1000;
                matrix.set(1, lean, 0, one.x * ALONG, 0, cos * long, -sin, y + cos * foot, 0, sin * long, cos,
                    z + sin * foot, 0, 0, 0, 1);
                swarm.setMatrixAt(i, matrix);
                swarm.setColorAt(i++, one.attached ? held : free);
            });
        });
        swarm.instanceMatrix.needsUpdate = true;
        swarm.instanceColor.needsUpdate = true;
    };

    // The bars: one metre long as made, with a stop at each end; open where the band goes on beyond the picture.
    const bar = (node, colour, y) => {
        const material = kit.paint(colour);
        const stop = () => shape.box(0.006, 0.05, 0.014);
        const [line, ...stops] = [shape.box(1, 0.012, 0.012), stop(), stop()].map((one) => kit.mesh(one, material));
        node.add(line, ...stops);
        return (from, to, open = -1) => {
            const long = Math.max(1e-4, to - from) * ALONG;
            [line, ...stops].forEach((one, k) => {
                one.visible = to - from > 0.004 && k !== open;
                // eslint-disable-next-line no-nested-ternary
                one.position.set((k === 1 ? from : k === 2 ? to : (from + to) / 2) * ALONG, y, 0);
            });
            line.scale.x = long;
        };
    };
    const bars = {
        sarcomere: bar(nodes.sarcomere, 0xe6ebf0, BARS.sarcomere),
        aband: bar(nodes.aband, PAINT.thick, BARS.aband),
        iband: [-1, 1].map(() => bar(nodes.iband, PAINT.thin, BARS.zones)),
        overlap: [-1, 1].map(() => bar(nodes.overlap, 0x4fb3a5, BARS.zones - 0.03)),
        hzone: bar(nodes.hzone, 0x6fb1ea, BARS.zones),
    };

    // The cuts, seen along the filaments, each with a line up to its place.
    const inside = (list, r) => list.filter(([a, b]) => Math.hypot(a, b) * CUT.scale + r * CUT.scale < CUT.radius);
    const grid = lattice(4);
    const flat = [Math.PI / 2, 0, 0];
    const dots = (list, r, colour) => kit.piece(inside(list, r).map(([a, b]) => shape.rod(r * CUT.scale, 0.02,
        [b * CUT.scale, a * CUT.scale, 0.012], flat, {sides: 16})), colour);
    const back = kit.paint(0x26303a);
    const cuts = Object.entries(CUT.at).map(([id, x]) => {
        const disc = new THREE.Group();
        disc.position.set(x, CUT.high, 0);
        disc.add(kit.piece([shape.rod(CUT.radius, 0.01, null, flat, {sides: 48})], back));
        if (id !== 'isection') {
            disc.add(dots(grid.thick, THICK, paint.thick));
        }
        if (id !== 'hsection') {
            disc.add(dots(grid.thin, THIN, paint.thin));
        }
        const line = kit.mesh(shape.rod(0.0022, 1, null, null, {sides: 6}), paint.line);
        line.userData.plain = true;
        nodes[id].add(disc, line);
        return {id, x, line, disc};
    });
    const up = new THREE.Vector3(0, 1, 0);
    const way = new THREE.Vector3();
    const span = (mesh, from, to) => {
        way.set(to[0] - from[0], to[1] - from[1], (to[2] || 0) - (from[2] || 0));
        mesh.scale.y = Math.max(1e-4, way.length());
        mesh.position.set((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, ((from[2] || 0) + (to[2] || 0)) / 2);
        mesh.quaternion.setFromUnitVectors(up, way.normalize());
    };

    // The close-up: x in nm outward of the followed ring, y from the thick filament's middle.
    const spot = (x, y, z = 0) => [CLOSE[0] + x * NEAR, CLOSE[1] + y * NEAR, z * NEAR];
    const half = ACTIN.window / 2;
    nodes.backbone.add(kit.piece([shape.rod(THICK * NEAR, ACTIN.window * NEAR, spot(0, 0), lying)], paint.thick));
    // A frame round the place in the long view, and a line from it to the close-up.
    const place = headAt(1, FOLLOWED) * ALONG;
    const top = HIGH - 0.2;
    const frame = [[place - 0.026, top], [place + 0.026, top], [place + 0.026, HIGH + 0.195], [place - 0.026, HIGH + 0.195]];
    const edge = ([x, y], [u, w]) => shape.box(Math.abs(u - x) + 0.004, Math.abs(w - y) + 0.004, 0.004, [(x + u) / 2,
        (y + w) / 2, 0.2]);
    const marks = kit.mesh(shape.rod(0.0022, 1, null, null, {sides: 6}), paint.line);
    span(marks, [place - 0.026, top, 0.2], spot(-9, GAP + 17));
    marks.updateMatrix();
    const box = kit.piece([...frame.map((one, i) => edge(one, frame[(i + 1) % 4])),
        marks.geometry.clone().applyMatrix4(marks.matrix)], paint.line);
    box.userData.plain = true;
    nodes.backbone.add(box);

    // Actin's two strands, one before the other and half a bead further on; a spot for a head on each bead, low on its outer side.
    const beads = Math.floor(ACTIN.window / ACTIN.bead) + 1;
    const strand = THIN - ACTIN.bead / 2 + 0.6;
    const round = (angle, more) => [-(ACTIN.bead / 2 + more) * Math.sin(angle), strand + (ACTIN.bead / 2 + more) * Math.cos(angle)];
    const [low, clear] = [0.85, -0.15];
    const actin = kit.swarm(beads * 2, shape.ball(ACTIN.bead / 2 * NEAR, null, 18), paint.thin);
    const spots = kit.swarm(beads * 2, shape.ball(0.95 * NEAR, null, 10), kit.paint(0x5b2a12));
    nodes.actin.add(actin, spots);
    // Wraps a place round the window; what comes in or goes out at its ends grows or shrinks there.
    const wrap = (x, long) => ((x + half) % long + long) % long - half;
    const fit = (x) => (Math.abs(x) > half - 0.8 ? 0 : Math.min(1, (half - Math.abs(x)) / 3));
    const cables = [1, -1].map((front) => {
        const made = kit.mesh(shape.rod(0.85 * NEAR, ACTIN.window * NEAR, null, lying, {sides: 12}), kit.paint(0x3f8f5b));
        nodes.tropomyosin.add(made);
        return {front, made};
    });
    const repeat = ACTIN.bead * ACTIN.covered;
    const groups = Math.ceil(ACTIN.window / repeat);
    const troponin = kit.swarm(groups, shape.ball(2.1 * NEAR, null, 16), kit.paint(0x2f6fb0));
    nodes.troponin.add(troponin);
    const ions = kit.swarm(groups, shape.ball(1.1 * NEAR, null, 14), kit.paint(0xf4f1d0));
    nodes.calcium.add(ions);

    // Three heads: the piece that holds the actin, its lever arm, and the thread that ties it to the filament.
    const shapes = {
        motor: shape.ball(NEAR, null, 24).scale(MOTOR[1], MOTOR[0], 3),
        lever: shape.rod(1.1 * NEAR, 1, null, null, {top: 1.5 * NEAR, sides: 14}),
        thread: shape.rod(0.45 * NEAR, 1, null, null, {sides: 8}),
    };
    // Each twice, red and pale as in the long view: attached and free.
    const near = [0, 1, 2].map(() => [paint.free, paint.held].map((look) => {
        const made = Object.fromEntries(Object.entries(shapes).map(([id, one]) => [id, kit.mesh(one, look)]));
        nodes.myosin.add(...Object.values(made));
        return made;
    }));
    // A ring marks the one that is followed.
    const ring = kit.mesh(shape.pipe(6.2 * NEAR, 6.9 * NEAR, 0.6 * NEAR, null, [Math.PI / 2, 0, 0], 40),
        kit.paint(0xffffff, {light: true}));
    ring.userData.plain = true;
    nodes.myosin.add(ring);
    const base = kit.swarm(3, shape.ball(1.6 * NEAR, null, 18), kit.paint(0x57b6d9));
    const phosphate = kit.swarm(9, shape.ball(0.85 * NEAR, null, 12), kit.paint(0xf2d43d));
    nodes.nucleotide.add(base, phosphate);

    // The way the thin filament goes.
    const arrow = kit.arrow(paint.line, 0.006);
    arrow.set(spot(8, GAP + 10), spot(-14, GAP + 10));
    arrow.userData.plain = true;
    nodes.pull.add(arrow);

    const tags = {
        sarcomere: {at: [0, 1.6, 0], to: [0, BARS.sarcomere, 0]},
        aband: {at: [-0.22, 1.48, 0], to: [-0.22, BARS.aband, 0]},
        iband: {at: [0.86, 1.4, 0], to: [0.7, BARS.zones, 0]},
        overlap: {at: [0.52, 1.37, 0], to: [0.28, BARS.zones - 0.03, 0]},
        hzone: {at: [0.1, 1.37, 0], to: [0, BARS.zones, 0]},
        // (On the side of the nearest filament where no thin one is before it, however short the sarcomere.)
        thick: {at: [-0.16, 0.74, 0.28], to: [-0.012, 0.981, 0.107]},
        mline: {at: [0.07, 0.75, 0.1], to: [0, HIGH - 0.06, 0.05]},
        thin: {at: [0.68, 0.74, 0.1], to: [0.6, HIGH - 0.15, 0]},
        zdisc: {at: [0.93, 0.74, 0], to: [0.8, HIGH - 0.17, 0]},
        heads: {at: [0.44, 0.675, 0.28], to: [0.25, HIGH - 0.09, 0.118]},
        isection: {at: [CUT.at.isection, 0.16, 0.03], to: [CUT.at.isection, CUT.high - CUT.radius, 0]},
        osection: {at: [CUT.at.osection, 0.08, 0.03], to: [CUT.at.osection, CUT.high - CUT.radius, 0]},
        hsection: {at: [CUT.at.hsection, 0.16, 0.03], to: [CUT.at.hsection, CUT.high - CUT.radius, 0]},
        myosin: {at: spot(-21, 11, 9), to: spot(-2, 18, 3)},
        backbone: {at: spot(24, -13, 4), to: spot(24, 0, THICK)},
        actin: {at: spot(-42, 44), to: spot(-38, GAP + 2, 4)},
        tropomyosin: {at: spot(-24, 49), to: spot(-22, GAP, 5)},
        troponin: {at: spot(-26, 41), to: [0, 0, 0]},
        calcium: {at: spot(36, 39), to: [0, 0, 0]},
        nucleotide: {at: spot(24, 11, 9), to: [0, 0, 0]},
        pull: {at: spot(24, 46), to: spot(4, GAP + 10)},
    };

    return {nodes, tags, dispose: () => undefined, draw: (s) => {
        const {zones: z, length} = s;
        const end = length / 2;
        sides.forEach(({side, filaments, disc}) => {
            filaments.position.x = side * end * ALONG;
            disc.position.x = side * end * ALONG;
        });
        drawHeads(s);
        bars.sarcomere(-end, end);
        bars.aband(-z.a / 2, z.a / 2);
        bars.hzone(-z.h / 2, z.h / 2);
        bars.iband[0](-end - STUB, -z.a / 2, 1);
        bars.iband[1](z.a / 2, end + STUB, 2);
        bars.overlap[0](-z.a / 2, -z.h / 2);
        bars.overlap[1](z.h / 2, z.a / 2);
        const middle = (z.h + z.a) / 4;
        const cutAt = {isection: -(z.a / 2 + end) / 2, osection: -middle, hsection: -z.h / 4};
        cuts.forEach(({id, x, line, disc}) => {
            const there = id !== 'hsection' || z.h > 0.004;
            line.visible = there;
            disc.visible = there;
            span(line, [x, CUT.high + CUT.radius, 0], [cutAt[id] * ALONG, HIGH - 0.17, 0]);
        });
        tags.iband.to[0] = (z.a / 2 + end) / 2 * ALONG;
        tags.overlap.to[0] = middle * ALONG;
        tags.zdisc.to[0] = end * ALONG;

        // The close-up.
        const put = (made, i, x, y, depth, size = 1) => made.put(i, ...spot(x, y, depth), size);
        const angle = low + (clear - low) * s.open;
        for (let i = 0; i < beads; i++) {
            [1, -1].forEach((front, k) => {
                const x = wrap(s.bead + (i + k / 2) * ACTIN.bead, beads * ACTIN.bead);
                const [y, depth] = round(low, -0.35);
                put(actin, i * 2 + k, x, GAP, front * strand, fit(x));
                put(spots, i * 2 + k, x, GAP + y, front * depth, fit(x));
            });
        }
        cables.forEach(({front, made}) => {
            const [y, depth] = round(angle, 0.5);
            made.position.set(...spot(0, GAP + y, front * depth));
        });
        ions.visible = s.calcium > 0.01;
        for (let i = 0; i < groups; i++) {
            const x = wrap(s.bead + (i + 0.6) * repeat, groups * repeat);
            const size = fit(x);
            put(troponin, i, x, GAP + 3.4, strand, size);
            // Calcium comes from outside to its troponin and goes again.
            put(ions, i, x + 2.4 + 6 * (1 - s.calcium), GAP + 4.6 + 9 * (1 - s.calcium), strand + 1.6,
                size * Math.min(1, s.calcium * 4));
            // Their names go with the one nearest to the name.
            if (Math.abs(x + 20) <= repeat / 2) {
                tags.troponin.to = spot(x, GAP + 4, strand);
            }
            if (Math.abs(x - 20) <= repeat / 2) {
                tags.calcium.to = spot(x + 2.4 + 6 * (1 - s.calcium), GAP + 4.6 + 9 * (1 - s.calcium), strand + 1.6);
            }
        }
        let balls = 0;
        const carried = [];
        s.near.forEach((one, i) => {
            near[i].forEach((made, k) => Object.values(made).forEach((mesh) => {
                mesh.visible = k === Number(one.attached);
            }));
            const x = one.base + one.tip;
            const y = GAP - THIN + REACH - MOTOR[0] - FREE * (1 - one.hold);
            const lean = LEAN * (1 - 2 * one.swing);
            const neck = [x, y - 1.6];
            const tail = [x - LEVER * Math.sin(lean), y - 1.6 - LEVER * Math.cos(lean)];
            if (i === 1) {
                ring.position.set(...spot(x, y, 4.5));
            }
            near[i].forEach(({motor, lever, thread}) => {
                motor.position.set(...spot(x, y));
                span(lever, spot(...tail), spot(...neck));
                span(thread, spot(one.base, THICK - 0.5), spot(...tail));
            });
            // What the head carries, in front of it; what leaves goes away outward.
            const gone = Math.max(1 - one.adp, 0);
            const bound = one.atp > 0 && one.adp < 0.01 ? one.atp : one.adp;
            const far = (1 - bound) * 12;
            const at = [x + 1.2 + far, y - 0.2 - far * 0.6, 3.4];
            put(base, i, ...at, bound);
            if (bound > 0.02) {
                carried[i] = at;
            }
            for (let k = 0; k < 3; k++) {
                const own = k < 2 ? bound : one.atp && gone > 0.99 ? one.atp : one.pi; // eslint-disable-line no-nested-ternary
                const away = k < 2 || (one.atp && gone > 0.99) ? far : (1 - one.pi) * 12;
                // The third ball: on the ATP, or beside the ADP once it is split off.
                const apart = k === 2 && !one.atp ? 1 : 0;
                put(phosphate, balls++, x - 0.6 - k * 1.7 - apart + away * (k === 2 && apart ? -1 : 1),
                    y - 0.2 - away * 0.6, 3.6, own);
            }
        });
        const followed = s.near[1];
        // The name goes with what the followed head carries, or another one; there is none without ATP.
        const one = carried[1] || carried[0] || carried[2];
        nodes.nucleotide.visible = Boolean(one);
        tags.nucleotide.to = one ? spot(...one) : [0, 0, 0];
        tags.myosin.to = spot(followed.base + followed.tip - 2, GAP - THIN - 3, 2);
        arrow.visible = Boolean(s.sliding);
    }};
};
