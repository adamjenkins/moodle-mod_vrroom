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
 * The picture of seven pendulums on a bar that moves to and fro, with a scale under each bob.
 *
 * The bar lies along z, from whoever comes to the back; it and the pendulums move to the left and right (x), so that they never
 * meet and one sees who lags. The longest is in front: the others are seen above it.
 *
 * @module     vrroomsim_phenomena/resonance/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BAR, LENGTHS} from 'vrroomsim_phenomena/resonance/model';

/** The bar's height, and from pendulum to pendulum (m). */
const HIGH = 1.45;
const STEP = 0.15;
/** Where the bar's ends rest, and how wide the frame stands there, to each side. */
const END = 0.55;
const WIDE = 0.3;

/** The bob's radius. */
const BOB = 0.022;

/** How much larger than it is the bar's way is shown on its dial. */
const DIAL = 20;

/** The ring sits so far down its string (m). */
const RING = 0.15;

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['frame', 'bar', 'dial', 'bobs', 'strings', 'match', 'reach'].map((id) => {
        const made = new THREE.Group();
        parent.add(made);
        return [id, made];
    }));
    const z = (i) => (i - (LENGTHS.length - 1) / 2) * STEP;
    const steel = kit.paint(0x5b6570, {metal: 0.5, rough: 0.45});
    const dark = kit.paint(0x39424c, {metal: 0.4});

    // The frame: a gate at each end of the bar, which slides on the two rails; one looks through the front one.
    nodes.frame.add(kit.piece([-END, END].flatMap((at) => [
        ...[-WIDE, WIDE].map((side) => shape.box(0.035, HIGH - 0.025, 0.035, [side, (HIGH - 0.025) / 2, at])),
        shape.box(2 * WIDE + 0.035, 0.024, 0.035, [0, HIGH - 0.023, at])]).concat([-WIDE, WIDE].map((side) =>
        shape.box(0.05, 0.03, 2 * END + 0.035, [side, 0.015, 0]))), steel));
    nodes.bar.add(kit.piece([shape.rod(0.011, 2 * END + 0.06, [0, HIGH, 0], [Math.PI / 2, 0, 0], {sides: 20})], dark));

    const OVER = HIGH + 0.1;
    // The bar's way is only 3 mm: a hand on a dial shows it larger.
    nodes.dial.add(kit.mesh(shape.rod(0.075, 0.012, [0, OVER, END], [Math.PI / 2, 0, 0], {sides: 40}), kit.paint(0xe9edf1)),
        kit.piece([shape.pipe(0.075, 0.081, 0.014, [0, OVER, END], [Math.PI / 2, 0, 0], 40),
            shape.box(0.012, 0.05, 0.012, [0.05, HIGH + 0.012, END])], dark),
        kit.piece([-1, 0, 1].map((k) => shape.box(k ? 0.003 : 0.004, 0.018, 0.004,
            [k * BAR * DIAL, OVER + 0.045, END + 0.007])), dark));
    const hand = kit.mesh(shape.box(0.005, 0.09, 0.004, [0, 0, 0]), kit.paint(0xd13c6a));
    nodes.dial.add(hand);

    // Neither light nor dark: seen before a light wall and before a dark one.
    const thin = kit.paint(0x66727e, {light: true});
    const calm = kit.paint(0x4a7099, {rough: 0.4});
    const chosen = kit.paint(0xe07b1a, {rough: 0.4});
    const hung = LENGTHS.map((length, i) => {
        const string = kit.mesh(shape.rod(0.0024, length, [0, -length / 2, 0], null, {sides: 8}), thin);
        const bob = kit.mesh(shape.ball(BOB, null, 24), calm);
        // How far it swings now, to the left and to the right of the mark.
        const reach = kit.mesh(shape.box(1, 0.005, 0.012), kit.paint(0x1f8a7a, {light: true}));
        nodes.strings.add(string);
        nodes.bobs.add(bob);
        const under = HIGH - length - BOB - 0.02;
        nodes.reach.add(reach, kit.mesh(shape.box(0.003, 0.012, 0.014, [0, under, z(i)]), dark));
        string.position.z = bob.position.z = z(i);
        reach.position.set(0, under, z(i));
        return {length, string, bob, reach};
    });
    // A ring round the string of the pendulum at whose beat the bar moves: known by more than its colour.
    const ring = kit.mesh(new THREE.TorusGeometry(0.018, 0.005, 12, 32).rotateX(Math.PI / 2), chosen);
    nodes.match.add(ring);

    return {
        nodes,
        tags: {
            bar: {at: [-0.4, 1.68, 0.3], to: [-0.01, HIGH, 0.3]},
            match: {at: [0.62, 1.2, 0.2]},
            dial: {at: [0.3, 1.72, END], to: [0.05, OVER + 0.05, END]},
            reach: {at: [-0.6, 0.62, z(6)], to: [-0.02, HIGH - LENGTHS[6] - BOB - 0.02, z(6)]},
        },
        draw(s, v) {
            nodes.bar.position.x = s.bar;
            hand.position.set(s.bar * DIAL, OVER, END + 0.01);
            hung.forEach((one, i) => {
                const now = s.all[i];
                const lean = Math.asin((now.x - s.bar) / one.length);
                one.string.position.set(s.bar, HIGH, z(i));
                one.string.rotation.z = lean;
                one.bob.position.set(now.x, HIGH - one.length * Math.cos(lean), z(i));
                one.reach.scale.x = Math.max(0.002, 2 * now.size);
                one.bob.material = v.driver === i ? chosen : calm;
            });
            // The ring goes with its string.
            const {rotation} = hung[v.driver].string;
            nodes.match.position.set(s.bar + RING * Math.sin(rotation.z), HIGH - RING * Math.cos(rotation.z), z(v.driver));
            nodes.match.rotation.z = rotation.z;
        },
        dispose() {
            Object.values(nodes).forEach((made) => parent.remove(made));
        },
    };
};
