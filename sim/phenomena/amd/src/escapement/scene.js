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
 * The picture of a pendulum clock's deadbeat escapement, seen from the dial: escape wheel, pallets, crutch, pendulum, seconds hand.
 *
 * @module     vrroomsim_phenomena/escapement/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {ARBOR, INNER, OUTER, PALLETS, TEETH, TOOTH, tooth} from 'vrroomsim_phenomena/escapement/model';

/** The escape wheel's radius here, and the height of the pallets' axle, where the pendulum hangs too (m). */
const WHEEL = 0.16;
const HIGH = 1.62;

const DEG = Math.PI / 180;

/** How far the pallets' bodies reach on behind their faces, degrees. */
const BODY = 7;

/** How deep behind the dial the back plate, the crutch and the pendulum are, one behind the other (m). */
const DEEP = {plate: -0.09, crutch: -0.118, pendulum: -0.14};
/** How far below the pallets' axle the crutch's fork holds the rod (m). */
const FORK = 0.42;

/**
 * The two pallets once more: how many times larger; the ring round each, from and to (m); between which angles to the pallet its
 * four teeth go, all hidden behind the ring at both ends; and where they are (m).
 */
const LARGER = 3;
const RING = [0.185, 0.22];
const SEEN = [-22.5, 25.5];
const ASIDE = [0.62, 1.52];

export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['plate', 'wheel', 'dial', 'hand', 'pallets', 'dead', 'impulse', 'crutch', 'pendulum',
        'near'].map((id) => {
        const made = new THREE.Group();
        parent.add(made);
        return [id, made];
    }));
    const axle = HIGH - ARBOR * WHEEL;
    const brass = kit.paint(0xd9ab4c, {metal: 0.2, rough: 0.4});
    const steel = kit.paint(0xd3dbe2, {metal: 0.2, rough: 0.4});
    const dark = kit.paint(0x7c8894, {metal: 0.2});

    // What holds it all: a back plate on two posts, with the axles' ends; behind it, on a bracket, hangs the pendulum. Below the
    // wheel a bar, which bears the dial and lets the crutch's fork be seen under it.
    const [low, high] = [axle - 0.05, HIGH + 0.028];
    const bar = axle - 0.172;
    nodes.plate.add(kit.piece([shape.box(0.5, high - low, 0.012, [0, (low + high) / 2, DEEP.plate]),
        shape.box(0.42, 0.012, 0.012, [0, bar, DEEP.plate]),
        shape.box(0.05, 0.03, 0.08, [0, HIGH + 0.035, DEEP.plate - 0.03]),
        ...[-0.21, 0.21].flatMap((x) => [shape.box(0.035, low + 0.02, 0.03, [x, (low + 0.02) / 2, DEEP.plate]),
            shape.box(0.08, 0.02, 0.34, [x, 0.01, -0.06])])], kit.paint(0x2c333a, {rough: 0.8})),
    // The wheel's axle ends in the plate, the pallets' goes through it to the crutch.
    kit.piece([[axle, 0.045, DEEP.plate], [HIGH, 0.02, DEEP.crutch - 0.006]].map(([y, front, back]) =>
        shape.rod(0.007, front - back, [0, y, (front + back) / 2], [Math.PI / 2, 0, 0])), dark));

    // The upper half of the spring; the lower one swings with the pendulum. It bends in line with the pallets' axle.
    const spring = (y) => shape.box(0.012, 0.021, 0.0015, [0, y, DEEP.pendulum]);
    nodes.plate.add(kit.piece([spring(HIGH + 0.0105)], steel));

    // The wheel, its first tooth at the top; the points lead, clockwise, and only they touch.
    const polar = (r, clock) => [r * WHEEL * Math.sin(clock * DEG), r * WHEEL * Math.cos(clock * DEG)];
    const pitch = 360 / TEETH;
    const outline = [];
    for (let i = 0; i < TEETH; i++) {
        outline.push(...tooth(-i * pitch).map(([r, clock]) => polar(r, clock)));
    }
    const hole = (r, from, to) => {
        const points = [];
        for (let k = 0; k <= 12; k++) {
            points.push(polar(r[1], from + (to - from) * k / 12));
        }
        for (let k = 12; k >= 0; k--) {
            points.push(polar(r[0], from + (to - from) * k / 12));
        }
        return points;
    };
    nodes.wheel.position.set(0, axle, 0);
    const holes = Array.from({length: 5}, (_, i) => hole([0.2, 0.74], i * 72 + 6, i * 72 + 66));
    nodes.wheel.add(kit.mesh(shape.plate(outline, 0.012, {holes, at: [0, 0, -0.006]}), brass));

    // The dial: a ring with a mark for each beat of a turn, held by an arm from the bar below the wheel.
    nodes.dial.position.set(0, axle, 0);
    const mark = (i) => {
        const long = i % 5 ? 0.007 : 0.012;
        return shape.box(i % 5 ? 0.0014 : 0.003, long, 0.002,
            [(0.112 - long / 2) * Math.sin(i * 6 * DEG), (0.112 - long / 2) * Math.cos(i * 6 * DEG), 0.0325], [0, 0, -i * 6 * DEG]);
    };
    nodes.dial.add(kit.piece([shape.pipe(0.096, 0.116, 0.004, [0, 0, 0.0295], [Math.PI / 2, 0, 0], 60),
        shape.box(0.01, 0.062, 0.004, [0, -0.147, 0.0295]), shape.box(0.01, 0.01, 0.12, [0, -0.173, -0.0285])],
    kit.paint(0xe9edf1, {rough: 0.6})), kit.piece(Array.from({length: 60}, (_, i) => mark(i)), kit.paint(0x1d242b)));

    // The seconds hand sits on the wheel's axle, in front.
    nodes.hand.position.set(0, axle, 0.04);
    nodes.hand.add(kit.piece([shape.box(0.004, 0.125, 0.003, [0, 0.0375, 0]), shape.rod(0.011, 0.006, null, [Math.PI / 2, 0, 0])],
        kit.paint(0xd13c6a)));

    // The pallets, round their own axle: between two circles, their ends cut off sloping.
    const arm = ([r, direction]) => [r * WHEEL * Math.cos(direction * DEG), r * WHEEL * Math.sin(direction * DEG)];
    const arc = (r, from, to) => Array.from({length: 9}, (_, i) => arm([r, from + (to - from) * i / 8]));
    const pallet = ({dead, leaves}, side) => {
        const outerEnd = dead[0] === OUTER ? dead[1] : leaves[1];
        const innerEnd = dead[0] === OUTER ? leaves[1] : dead[1];
        const back = (side < 0 ? Math.min : Math.max)(outerEnd, innerEnd) + side * BODY;
        const points = arc(OUTER, back, outerEnd).concat(arc(INNER, innerEnd, back));
        return side < 0 ? points : points.reverse();
    };
    const bodies = [[PALLETS.entry, -1], [PALLETS.exit, 1]];
    const turning = ['pallets', 'dead', 'impulse', 'crutch', 'pendulum'].map((id) => nodes[id]);
    turning.forEach((node) => node.position.set(0, HIGH, 0));
    // The anchor: from the axle an arm to each pallet's far end, outside the wheel.
    const limb = (from, to, wide) => {
        const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
        return shape.box(wide, Math.hypot(dx, dy), 0.012, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0],
            [0, 0, Math.atan2(-dx, dy)]);
    };
    const ends = bodies.map(([faces, side]) => arm([(OUTER + INNER) / 2, faces.dead[1] + side * (BODY + 1)]));
    const body = ([faces, side]) => shape.plate(pallet(faces, side), 0.016, {at: [0, 0, -0.008]});
    nodes.pallets.add(kit.piece([...bodies.map(body),
        ...ends.map((end) => limb([0, 0], end, 0.014)), shape.rod(0.016, 0.02, null, [Math.PI / 2, 0, 0])], steel));

    // The faces that work, coloured: the dead ones and the sloping ones.
    const strip = (from, to) => shape.box(0.0022, Math.hypot(to[0] - from[0], to[1] - from[1]), 0.0172,
        [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0], [0, 0, Math.atan2(from[0] - to[0], to[1] - from[1])]);
    // On the inside of the face's line, or it would stand in the tooth's way.
    const sunk = 0.0011 / WHEEL;
    const stops = ([{dead}, side]) => {
        const r = dead[0] === OUTER ? OUTER - sunk : INNER + sunk;
        const points = arc(r, dead[1], dead[1] + side * 4);
        return points.slice(1).map((to, i) => strip(points[i], to));
    };
    const slopes = ([{dead, leaves}, side]) => strip(...[dead, leaves].map(([r, at]) => arm([r, at + side * 0.35])));
    const [blue, orange] = [kit.paint(0x3f7fd0, {rough: 0.4}), kit.paint(0xe07b1a, {rough: 0.4})];
    nodes.dead.add(kit.piece(bodies.flatMap(stops), blue));
    nodes.impulse.add(kit.piece(bodies.map(slopes), orange));

    // The same two pallets once more, larger, with the teeth that pass them; each before a disc on a stand.
    const single = tooth(0).map(([r, clock]) => polar(r, clock));
    const large = bodies.map((one, k) => {
        const side = one[1];
        const [x, y] = [side * ASIDE[0], ASIDE[1]];
        const stand = shape.box(0.02, y, 0.02, [x, y / 2, -0.07]);
        nodes.near.add(kit.piece([shape.rod(0.2, 0.012, [x, y, -0.05], [Math.PI / 2, 0, 0], {sides: 48}), stand,
            shape.box(0.16, 0.02, 0.2, [x, 0.01, -0.07])], kit.paint(0x2c333a, {rough: 0.8})),
        kit.piece([shape.pipe(...RING, 0.09, [x, y, -0.013], [Math.PI / 2, 0, 0], 64)], kit.paint(0x59646f, {rough: 0.6})));
        // Where the pallet's corner is, seen from the wheel's middle, comes to the disc's middle.
        const corner = arm(one[0].dead);
        const centre = Math.atan2(corner[0], corner[1] + ARBOR * WHEEL) / DEG;
        const all = new THREE.Group();
        all.scale.setScalar(LARGER);
        all.position.set(x - LARGER * corner[0], y - LARGER * (corner[1] + ARBOR * WHEEL), 0);
        // A piece of the wheel's rim, as far as the ring's middle.
        const [far, until] = [Math.hypot(corner[0] / WHEEL, corner[1] / WHEEL + ARBOR), (RING[0] + RING[1]) / 2 / LARGER / WHEEL];
        const edge = (r) => {
            const to = Math.acos((r * r + far * far - until * until) / (2 * r * far)) / DEG;
            return Array.from({length: 13}, (_, i) => polar(r, centre + to * (i / 6 - 1)));
        };
        const band = edge(TOOTH.foot + 0.01).concat(edge(0.8).reverse());
        // And of the pallet's arm: from its end towards the axle, till behind the ring.
        const end = ends[k];
        let more = 0;
        while (Math.hypot(end[0] * (1 - more) - corner[0], end[1] * (1 - more) - corner[1]) < until * WHEEL) {
            more += 0.01;
        }
        const teeth = [0, 1, 2, 3].map(() => kit.mesh(shape.plate(single, 0.012, {at: [0, 0, -0.006]}), brass));
        const anchor = new THREE.Group();
        anchor.position.y = ARBOR * WHEEL;
        anchor.add(kit.piece([body(one), limb(end.map((x) => x * (1 - more)), end, 0.014)], steel),
            kit.piece(stops(one), blue), kit.piece([slopes(one)], orange));
        all.add(kit.mesh(shape.plate(band, 0.012, {at: [0, 0, -0.006]}), brass), anchor, ...teeth);
        nodes.near.add(all);
        const sign = [words.entry, words.exit][k] ? kit.plate([words.entry, words.exit][k]) : null;
        if (sign) {
            sign.position.set(x, y + 0.255, -0.04);
            nodes.near.add(sign);
        }
        return {centre, anchor, teeth};
    });

    // The crutch sits on the pallets' axle, behind the plate, and holds the pendulum's rod in a fork.
    nodes.crutch.add(kit.piece([shape.box(0.008, FORK, 0.006, [0, -FORK / 2, DEEP.crutch]),
        shape.rod(0.014, 0.008, [0, 0, DEEP.crutch], [Math.PI / 2, 0, 0]),
        shape.box(0.034, 0.008, 0.006, [0, -FORK, DEEP.crutch]),
        ...[-1, 1].map((k) => shape.box(0.006, 0.02, 0.036, [k * 0.013, -FORK, DEEP.crutch - 0.015]))], dark));
    // Neither light nor dark: seen before a light wall and before a dark one.
    const rod = kit.mesh(shape.rod(0.006, 1, [0, -0.5, 0], null, {sides: 12}), kit.paint(0x66727e, {rough: 0.5}));
    rod.position.set(0, -0.019, DEEP.pendulum);
    const bob = kit.mesh(shape.lathe([[0, -0.018], [0.05, -0.012], [0.07, 0], [0.05, 0.012], [0, 0.018]], null,
        [Math.PI / 2, 0, 0]), brass);
    nodes.pendulum.add(rod, bob, kit.piece([spring(-0.0105)], steel));

    return {
        nodes,
        tags: {
            pallets: {at: [-0.2, 1.78, 0], to: [-0.07, -0.05, 0.008]},
            wheel: {at: [0.36, 1.11, 0], to: [0.1, 0, 0.006]},
            hand: {at: [-0.36, 1.22, 0.04], to: [0, 0, 0]},
            crutch: {at: [0.36, 1.0, 0], to: [0, -FORK, DEEP.crutch]},
            near: {at: [ASIDE[0] + 0.04, 1.23, 0.04], to: [ASIDE[0], ASIDE[1] - 0.21, 0]},
        },
        draw(s, v) {
            nodes.wheel.rotation.z = -s.teeth[0] * DEG;
            // Its name stays at the rim, on the right.
            this.tags.wheel.to = [...polar(0.8, 110 - s.teeth[0]), 0.006];
            nodes.hand.rotation.z = -s.wheel * DEG;
            turning.forEach((node) => {
                node.rotation.z = s.angle * DEG;
            });
            rod.scale.y = v.length - 0.019;
            bob.position.set(0, -v.length, DEEP.pendulum);
            large.forEach(({centre, anchor, teeth}) => {
                anchor.rotation.z = s.angle * DEG;
                // The four teeth nearest to the pallet: each comes from behind the ring and goes behind it.
                const first = ((s.teeth[0] - centre - SEEN[0]) % pitch + pitch) % pitch;
                teeth.forEach((one, i) => {
                    one.rotation.z = -(centre + SEEN[0] + first + i * pitch) * DEG;
                });
            });
        },
        dispose() {
            Object.values(nodes).forEach((made) => parent.remove(made));
        },
    };
};
