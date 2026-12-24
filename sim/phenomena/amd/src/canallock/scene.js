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
 * The picture of a narrow canal lock in small, true to scale; the wall in front is left out, so that one sees the water.
 *
 * @module     vrroomsim_phenomena/canallock/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BOAT, HOLE, LEAF, LOCK} from 'vrroomsim_phenomena/canallock/model';

/** One metre of the canal here, and where its x = 0 (the top gate) and the lower pound's water are. */
const SMALL = 0.043;
const LEFT = -0.44;
const LOW = 0.95;

/** Metres of the canal: its ends, the depth of the pounds and of the chamber below the lower water, the underside of it all. */
const [START, END] = [-20.6, LOCK.length + 18.6];
const DEEP = 1.3;
const FLOOR = -1.5;
const UNDER = -2.6;

/** Half the chamber's width, and how far back the ground and a pound reach. */
const HALF = LOCK.wide / 2;
/** The walls stand back so far where a gate opens: with its paddles it lies clear of the boat's way. */
const RECESS = HALF + 0.45;
const BACK = -8;
const WIDE = -4.2;

/** Where the way of the water round the top gate begins, passes its paddle and comes out: [x, z], and how high above the floor. */
const ROUND = [[-2.7, -RECESS], [-2.7, -2.5], [-1.4, -2.5], [2.3, -2.5], [2.3, -HALF]];
const MOUTH = 0.45;

/** How far a paddle is wound up, and an arrow's length for each m3/s. */
const WOUND = 0.55;
const RUNS = 3.5;

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    // All below is in metres of the canal.
    const canal = new THREE.Group();
    canal.position.set(LEFT, LOW, 0);
    canal.scale.setScalar(SMALL);
    parent.add(canal);
    const nodes = Object.fromEntries(['ground', 'cill', 'upper', 'lower', 'chamber', 'topgate', 'bottomgates', 'beams',
        'toppaddles', 'gatepaddles', 'bottompaddles', 'marker', 'culvert', 'boat', 'flow'].map((id) => {
        const made = new THREE.Group();
        canal.add(made);
        return [id, made];
    }));

    const unit = shape.box(1, 1, 1);
    const block = (node, material) => {
        const made = kit.mesh(unit, material);
        node.add(made);
        made.fit = (x0, x1, y0, y1, z0, z1) => {
            made.visible = y1 - y0 > 1e-4;
            const high = made.visible ? y1 - y0 : 1;
            made.position.set((x0 + x1) / 2, y0 + high / 2, (z0 + z1) / 2);
            made.scale.set(x1 - x0, high, z1 - z0);
        };
        return made;
    };
    const stone = kit.paint(0xa9927c, {rough: 0.9});
    const grass = kit.paint(0x6d9a56, {rough: 0.95});
    const blue = kit.paint(0x3f97cf, {clear: 0.62, rough: 0.15});
    const wood = kit.paint(0x3d4650, {rough: 0.7});
    const white = kit.paint(0xf1f3f4, {rough: 0.6});
    const red = kit.paint(0xff3b2b, {rough: 0.5});
    const ledge = kit.paint(0x7d6a5a, {rough: 0.9});

    // The table it stands on.
    nodes.ground.add(kit.piece([-15, 34].flatMap((x) => [-6.5, 0].map((z) => shape.box(1.2, LOW / SMALL + UNDER, 1.2,
        [x, (UNDER - LOW / SMALL) / 2, z]))), wood));
    const floors = [0, 1, 2].map(() => block(nodes.ground, stone));
    // The walls behind: along the upper pound, its approach with room for the open gate, the chamber, the room for the open leaves.
    const walls = [0, 1, 2, 3].map(() => block(nodes.ground, stone));
    const lawns = [0, 1, 2, 3, 4, 5].map(() => block(nodes.ground, grass));
    const cill = block(nodes.cill, ledge);
    const marker = block(nodes.marker, white);
    const upper = [0, 1].map(() => block(nodes.upper, blue));
    const lower = [0, 1].map(() => block(nodes.lower, blue));
    const chamber = [0, 1, 2].map(() => block(nodes.chamber, blue));

    // A leaf, from its hinge along z, with a beam to push it by; one metre high, to be stretched.
    const thick = 0.18;
    const leaf = (node, long, way, out = 0) => {
        const [hinge, arm] = [new THREE.Group(), new THREE.Group()];
        const wall = kit.mesh(shape.box(thick, 1, long, [out, 0.5, way * long / 2]), wood);
        arm.add(kit.piece([shape.box(0.26, 0.26, long + 2.6, [out, 0, way * (long - 2.6) / 2])], white));
        hinge.add(wall);
        node.add(hinge);
        nodes.beams.add(arm);
        return {hinge, wall, arm};
    };
    // Its paddle: a plate before the hole, a rod up to the beam, and a rack that shows how far it is wound up.
    const paddle = (node, out) => {
        const hinge = new THREE.Group();
        const plate = kit.mesh(shape.box(0.1, 0.55, 0.6), red);
        const rack = kit.mesh(shape.box(0.14, 0.9, 0.3), red);
        const rod = kit.mesh(shape.box(0.1, 1, 0.1), red);
        hinge.add(plate, rack, rod);
        node.add(hinge);
        return {hinge, set(bottom, top, open) {
            const low = bottom + HOLE.middle + open * WOUND;
            const high = top + 0.35 + open * WOUND;
            plate.position.set(out, low, 0);
            rack.position.set(out, high, 0);
            rod.position.set(out, (low + high) / 2, 0);
            rod.scale.y = high - low;
        }};
    };
    const behind = -HALF - 0.12;
    const top = leaf(nodes.topgate, 2 * HALF + 0.12, 1);
    // These stand a little upstream of their hinges, so that open they lie in the wall's recess, not in the boat's way.
    const leaves = [1, -1].map((way) => leaf(nodes.bottomgates, LEAF + 0.04, way, -0.11));
    // The paddles are on the side of the higher water; open, they lie towards the wall.
    const gated = paddle(nodes.gatepaddles, -0.16);
    const ground = paddle(nodes.toppaddles, 0);
    const bottom = [0, 1].map(() => paddle(nodes.bottompaddles, -0.27));

    // The water's way round the top gate, under the bank: dashes on the grass from the one opening in the wall to the other.
    const way = kit.paint(0x8fd0ff, {light: true});
    const dashes = new THREE.Group();
    dashes.add(kit.piece(ROUND.slice(1).flatMap(([x1, z1], i) => {
        const [x0, z0] = ROUND[i];
        const long = Math.hypot(x1 - x0, z1 - z0);
        const count = Math.max(1, Math.round(long / 0.6));
        return Array.from({length: count}, (_, k) => {
            const at = (k + 0.5) / count;
            const [dx, dz] = [Math.abs(x1 - x0) / count * 0.6, Math.abs(z1 - z0) / count * 0.6];
            return shape.box(Math.max(0.14, dx), 0.03, Math.max(0.14, dz), [x0 + (x1 - x0) * at, 0.075, z0 + (z1 - z0) * at]);
        });
    }), way));
    const [inlet, mouth] = [0, 1].map(() => block(nodes.culvert, kit.paint(0x1d242b)));
    nodes.culvert.add(dashes);

    // A narrow boat: its waterline is at y = 0; the stern, with the tiller, is on the left.
    const half = BOAT.wide / 2;
    const end = BOAT.length / 2;
    const hull = [[-end, 0], [-end + 1.6, -half], [end - 1.6, -half], [end, 0], [end - 1.6, half], [-end + 1.6, half]];
    nodes.boat.add(kit.mesh(shape.plate(hull, BOAT.draught + 0.45, {at: [0, 0.45, 0], turn: [Math.PI / 2, 0, 0]}),
        kit.paint(0x26333f)),
        kit.piece([shape.box(11.2, 0.95, 1.7, [-0.6, 0.9, 0])], kit.paint(0xb3322f, {rough: 0.5})),
        kit.piece([shape.box(11.5, 0.08, 1.85, [-0.6, 1.4, 0]),
            shape.box(1.2, 0.07, 0.07, [-end + 1.5, 0.95, 0]), shape.box(0.1, 0.55, 0.1, [-end + 0.9, 0.7, 0]),
            ...[-4, -1.8, 0.4, 2.6].flatMap((x) => [-0.86, 0.86].map((z) =>
                shape.box(1, 0.4, 0.05, [x, 0.98, z])))], kit.paint(0xf0e4c4)));

    const paint = kit.paint(0xffffff, {light: true});
    const arrows = ['ground', 'gated', 'bottom'].map(() => kit.arrow(paint, 0.1));
    nodes.flow.add(...arrows);
    const point = (arrow, at, long) => {
        if (!arrow.set(at, [at[0] + long, at[1], at[2]]).visible) {
            arrow.set([0, 0, 0], [1, 0, 0]).visible = false;
        }
    };
    const places = {
        upper: {at: [-0.95, 1.4, 0], to: [-12, 0, 0]},
        topgate: {at: [-0.5, 1.4, 0], to: [0, 0, 0]},
        chamber: {at: [0.02, 1.4, 0], to: [LOCK.length / 2, 0, 0]},
        bottomgates: {at: [0.52, 1.4, 0], to: [LOCK.length, 0, 0]},
        lower: {at: [1.0, 1.4, 0], to: [LOCK.length + 12, 0, 0]},
        cill: {at: [-0.42, 0.72, 0.2], to: [0.8, 0, HALF]},
        toppaddles: {at: [-0.74, 1.53, 0], to: [ROUND[2][0], 0, ROUND[2][1]]},
        gatepaddles: {at: [-0.76, 0.72, 0.2], to: [-0.1, 0, HALF]},
        marker: {at: [-0.24, 1.53, 0], to: [LOCK.cill, 0, -HALF - 0.4]},
        bottompaddles: {at: [0.3, 1.53, 0], to: [LOCK.length - 0.6, 0, 0]},
        beams: {at: [0.76, 1.53, 0], to: [LOCK.length, 0, -HALF - 1.6]},
    };

    return {
        nodes, tags: places,
        draw(s, v) {
            const {rise, level} = s;
            const bed = rise - DEEP;
            const bank = rise + 0.45;
            floors[0].fit(START, 0, UNDER, bed, BACK, HALF);
            floors[1].fit(0, LOCK.length, UNDER, FLOOR, BACK, HALF);
            floors[2].fit(LOCK.length, END, UNDER, -DEEP, BACK, HALF);
            walls[0].fit(-3, 0, bed, bank, BACK, -RECESS);
            walls[1].fit(0, LOCK.length - LEAF - 0.2, FLOOR, bank, BACK, -HALF);
            walls[2].fit(LOCK.length - LEAF - 0.2, LOCK.length + 0.2, FLOOR, bank, BACK, -RECESS);
            walls[3].fit(LOCK.length + 0.2, LOCK.length + 3, -DEEP, 0.45, BACK, -HALF);
            lawns[0].fit(START, -3, bed, bank, BACK, WIDE);
            lawns[1].fit(-3, 0, bank, bank + 0.06, BACK, -RECESS - 0.3);
            lawns[2].fit(0, LOCK.length + 0.2, bank, bank + 0.06, BACK, -HALF - 0.6);
            lawns[3].fit(LOCK.length + 0.2, LOCK.length + 3, 0.45, 0.51, BACK, -HALF - 0.4);
            lawns[4].fit(LOCK.length + 3, END, -DEEP, 0.45, BACK, WIDE);
            lawns[5].fit(START, -3, bank, bank + 0.06, BACK, WIDE);
            cill.fit(0, LOCK.cill, FLOOR, s.cill, -HALF, HALF);
            upper[0].fit(START, -3, bed, rise, WIDE, HALF);
            upper[1].fit(-3, 0, bed, rise, -RECESS, HALF);
            chamber[0].fit(LOCK.cill, LOCK.length, FLOOR, level, -HALF, HALF);
            chamber[1].fit(0, LOCK.cill, Math.min(level, s.cill), level, -HALF, HALF);
            chamber[2].fit(LOCK.length - LEAF - 0.2, LOCK.length, FLOOR, level, -RECESS, -HALF);
            marker.fit(LOCK.cill - 0.12, LOCK.cill + 0.12, bank + 0.06, bank + 0.1, -HALF - 1.6, -HALF);
            dashes.position.y = bank;
            const [x0, z0] = ROUND[4];
            inlet.fit(ROUND[0][0] - 0.4, ROUND[0][0] + 0.4, bed + 0.1, bed + 0.6, ROUND[0][1], ROUND[0][1] + 0.015);
            mouth.fit(x0 - 0.4, x0 + 0.4, FLOOR + MOUTH - 0.3, FLOOR + MOUTH + 0.3, z0, z0 + 0.015);
            lower[0].fit(LOCK.length, LOCK.length + 3, -DEEP, 0, -HALF, HALF);
            lower[1].fit(LOCK.length + 3, END, -DEEP, 0, WIDE, HALF);
            places.upper.to[1] = rise;
            places.chamber.to[1] = level;
            places.cill.to[1] = s.cill;
            places.marker.to[1] = bank + 0.1;
            places.toppaddles.to[1] = bank + 1;

            const beam = bank + 0.35;
            const stand = ({hinge, wall, arm}, low, x, z, turn) => {
                hinge.position.set(x, 0, z);
                arm.position.set(x, beam, z);
                hinge.rotation.y = arm.rotation.y = turn;
                wall.position.y = low;
                wall.scale.y = bank - low;
            };
            // A paddle goes with its leaf, at the leaf's middle.
            const hang = (one, {hinge}, along) => {
                const turn = hinge.rotation.y;
                one.hinge.rotation.y = turn;
                one.hinge.position.set(hinge.position.x + Math.sin(turn) * along, 0, hinge.position.z + Math.cos(turn) * along);
            };
            const quarter = Math.PI / 2;
            const mitre = LOCK.mitre * Math.PI / 180;
            stand(top, s.cill, 0, behind, -quarter * s.topgate);
            const swung = mitre + (quarter - mitre) * s.bottomgates;
            stand(leaves[0], FLOOR, LOCK.length, -HALF, -swung);
            stand(leaves[1], FLOOR, LOCK.length, HALF, swung);
            hang(gated, top, HALF);
            gated.set(s.cill, beam, s.gated);
            // The names go with what swings: a place in the hinge's frame, in the canal's.
            const swing = ({position, rotation}, x, y, z) => [position.x + x * Math.cos(rotation.y) + z * Math.sin(rotation.y), y,
                position.z - x * Math.sin(rotation.y) + z * Math.cos(rotation.y)];
            places.topgate.to = swing(top.hinge, 0, bank, HALF);
            places.gatepaddles.to = swing(top.hinge, -0.1, s.cill + HOLE.middle, 2 * HALF);
            places.bottomgates.to = swing(leaves[0].hinge, -0.11, bank, LEAF * 0.9);
            places.beams.to = swing(leaves[0].arm, -0.11, beam + 0.13, -1.6);
            // The paddle in the ground: beside the gate, before the pipe under the bank.
            ground.hinge.position.set(ROUND[2][0], 0, ROUND[2][1]);
            ground.set(bank, bank + 0.6, s.ground);
            bottom.forEach((one, i) => {
                hang(one, leaves[i], (i ? -1 : 1) * LEAF / 2);
                one.set(FLOOR + 0.1, beam, s.bottom);
            });
            places.bottompaddles.to = swing(bottom[0].hinge, -0.27, beam + 0.8 + s.bottom * WOUND, 0);

            nodes.boat.position.set(s.boat, s.floats, 0);
            // Its bow goes first.
            nodes.boat.rotation.y = v.way ? 0 : Math.PI;
            // The water through each opening; that through the ground comes out of the wall behind.
            const [first, second, third] = s.through.map((x) => RUNS * x);
            point(arrows[0], [x0, FLOOR + MOUTH, -HALF + 0.2], first);
            point(arrows[1], [0.3, s.cill + HOLE.middle, HALF + 0.15], second);
            point(arrows[2], [LOCK.length + 0.3, FLOOR + 0.5, HALF + 0.15], third);
        },
        dispose() {
            parent.remove(canal);
        },
    };
};
