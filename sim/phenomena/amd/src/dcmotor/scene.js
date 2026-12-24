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
 * The picture of the brushed DC motor, seen from the commutator's end: that end is toward the visitor, the shaft lies along z.
 *
 * Ten times as large as the sheet's example; the angles are those of the model.
 *
 * @module     vrroomsim_phenomena/dcmotor/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram, sheet} from 'vrroomsim_phenomena/diagram';
import {AXES, BRUSH, COILS, FACE, GAP, curve, gaps} from 'vrroomsim_phenomena/dcmotor/model';

/** How high the shaft is; the coils' iron from back to front. */
const AXIS = 0.72;
const BACK = -0.32;
const FRONT = 0.2;

/** Radii: the loop, the two layers in a slot, the iron core, the poles' faces, the commutator. */
const LOOP = 0.2;
const LAYERS = [0.218, 0.186];
const CORE = 0.245;
const POLE = 0.3;
const RING = {inner: 0.035, outer: 0.07, from: 0.275, deep: 0.115};

const COLOURS = {
    north: 0xc8453b, south: 0x3f6fb5, toward: 0xf0a030, away: 0x9a5fd0, none: 0x8d8378, core: 0x7b828a, copper: 0xc9783f,
    pale: 0xe3a06a, dark: 0x2b2e33, steel: 0xb9c0c7, brass: 0xc9a94f, base: 0x3c434b, field: 0x7fc4ff, push: 0x4fd07a,
    mark: 0xffffff,
};

/** On a core no arrow is drawn for less than such a share of the longest: it would be no arrow any more. */
export const LEAST = 0.1;

/** How long the arrows of the pushes are. */
const PUSH = 0.14;

const TURN = 2 * Math.PI;
const rad = (deg) => deg * TURN / 360;
const round = (r, angle, z) => [r * Math.cos(angle), r * Math.sin(angle), z];

/**
 * Points on an arc round the shaft.
 *
 * @param {number} r
 * @param {number} from Degrees.
 * @param {number} to Degrees.
 * @param {number} steps
 * @returns {Array} [[x, y], ...]
 */
const arc = (r, from, to, steps) => Array.from({length: steps + 1},
    (_, i) => round(r, rad(from + (to - from) * i / steps), 0).slice(0, 2));

/**
 * A pole: right of the shaft, its curved face to the coils. The other one is the same, half a turn round the shaft.
 *
 * @returns {Array}
 */
const poleOutline = () => [...arc(POLE, FACE, -FACE, 24), [0.19, -0.28], [0.56, -0.28], [0.56, 0.28], [0.19, 0.28]];

/**
 * A sheet of the iron core: round, with a slot for each pair of coil sides.
 *
 * @param {number} slots
 * @returns {Array}
 */
const coreOutline = (slots) => Array.from({length: slots}, (_, i) => {
    const middle = i * 360 / slots;
    const half = 0.0125;
    const edge = Math.asin(half / CORE) * 360 / TURN;
    const [c, s] = [Math.cos(rad(middle)), Math.sin(rad(middle))];
    const inside = (side) => [0.17 * c - side * half * s, 0.17 * s + side * half * c];
    return [inside(-1), inside(1), ...arc(CORE, middle + edge, middle + 360 / slots - edge, Math.ceil(72 / slots))];
}).flat();

/**
 * The two halves of the single loop: a side, half of the far end, and the way to its segment.
 *
 * @param {number} side 1 the marked one, -1 the other.
 * @returns {Array}
 */
const loopHalf = (side) => [[side * 0.066, 0, 0.29], [side * 0.066, 0, 0.255], [side * 0.08, 0, 0.243], [side * 0.18, 0, 0.243],
    [side * LOOP, 0, 0.225], [side * LOOP, 0, 0.15], [side * LOOP, 0, -0.1], [side * LOOP, 0, BACK - 0.02],
    [side * 0.18, 0, BACK - 0.04], [side * 0.1, 0, BACK - 0.04], [0, 0, BACK - 0.04]];

/**
 * One half of a coil of the drum: its side in the slot, half of the end turn round the shaft, and the way to its segment.
 *
 * @param {number} layer 0 the marked side, outside in its slot; 1 the other, under the marked side of another coil.
 * @param {number} coils
 * @returns {Array}
 */
const drumHalf = (layer, coils) => {
    const [r, from, way] = [LAYERS[layer], layer * Math.PI, layer ? -1 : 1];
    // Both ends go to the segments on either side of the gap that is a quarter turn on.
    const swing = way * (Math.PI / 2 - Math.PI / coils);
    const flat = layer ? 0.225 : 0.25;
    const spiral = Array.from({length: 13}, (_, i) => round(r + (0.066 - r) * i / 12, from + swing * i / 12, flat));
    const behind = Array.from({length: 9}, (_, i) => round(r, from + way * Math.PI / 2 * i / 8, BACK - 0.02 - 0.06 * i / 8));
    return [round(0.066, from + swing, 0.29), ...spiral.reverse(), ...[FRONT, -0.06, BACK].map((z) => round(r, from, z)),
        ...behind,
        round((LAYERS[0] + LAYERS[1]) / 2, from + way * Math.PI / 2, BACK - 0.085)];
};

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What the axes of the diagrams are called: angle, effect, speed, torque; and what the wires'
 *     colours say: toward, away.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    const own = [];
    const node = (id, ...inside) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inside);
        nodes[id].position.y = AXIS;
        parent.add(nodes[id]);
        return nodes[id];
    };
    const plain = (object) => {
        object.traverse((o) => {
            o.userData.plain = true;
        });
        return object;
    };
    const free = (object) => {
        own.push(plain(object));
        parent.add(object);
        return object;
    };
    const metal = (colour, rough = 0.45) => kit.paint(colour, {metal: 0.5, rough});
    const sign = (text, at) => {
        const made = kit.plate(text);
        if (made) {
            made.position.set(...at);
            made.userData.plain = true;
        }
        return made ? [made] : [];
    };

    // The magnets. Whichever is the north pole stands left or right as the field is chosen.
    [['north', 'N'], ['south', 'S']].forEach(([id, letter]) => {
        node(id, kit.mesh(shape.plate(poleOutline(), FRONT - BACK, {at: [0, 0, BACK]}), kit.paint(COLOURS[id], {rough: 0.5})),
            ...sign(letter, [0.45, 0, FRONT + 0.03]));
    });

    // What turns, once for each number of coils.
    const looks = {'1': kit.paint(COLOURS.toward, {rough: 0.4}), '-1': kit.paint(COLOURS.away, {rough: 0.4}),
        '0': kit.paint(COLOURS.none, {rough: 0.4})};
    const sets = COILS.map((coils) => {
        const [wires, irons, ring] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
        const halves = Array.from({length: coils}, (_, k) => [0, 1].map((side) => {
            const line = coils === 1 ? loopHalf(side ? -1 : 1) : drumHalf(side, coils);
            const half = kit.mesh(shape.tube(line, coils === 1 ? 0.011 : 0.0085, {sides: 8, steps: 64}), looks['0']);
            half.rotation.z = k * TURN / coils;
            wires.add(half);
            return half;
        }));
        // The mark on the first coil.
        const outside = coils === 1 ? LOOP : LAYERS[0];
        wires.add(kit.mesh(shape.rod(coils === 1 ? 0.017 : 0.0125, 0.03, [outside, 0, coils === 1 ? 0.17 : FRONT + 0.02],
            [Math.PI / 2, 0, 0], {sides: 16}), kit.paint(COLOURS.mark, {rough: 0.4})));
        if (coils > 1) {
            irons.add(kit.mesh(shape.plate(coreOutline(coils), FRONT - BACK, {holes: [arc(0.0125, 360, 0, 24).slice(1)],
                at: [0, 0, BACK]}), metal(COLOURS.core, 0.6)));
        }
        const open = gaps(coils);
        const segment = (from) => {
            const [a, b] = [from + GAP / 2, from + 360 / open.length - GAP / 2];
            const steps = Math.ceil((b - a) / 6);
            return shape.plate([...arc(RING.outer, a, b, steps), ...arc(RING.inner, b, a, steps)], RING.deep,
                {at: [0, 0, RING.from]});
        };
        // One segment lighter, the next darker.
        [COLOURS.copper, COLOURS.pale].forEach((colour, odd) => {
            ring.add(kit.piece(open.filter((_, i) => i % 2 === odd).map(segment), metal(colour, 0.35)));
        });
        return {coils, halves, groups: [wires, irons, ring]};
    });
    ['coil', 'core', 'commutator'].forEach((id, i) => node(id, ...sets.map((set) => set.groups[i])));
    nodes.commutator.add(kit.mesh(shape.pipe(0.0125, RING.inner, RING.deep + 0.01, [0, 0, RING.from + RING.deep / 2],
        [Math.PI / 2, 0, 0]), kit.paint(COLOURS.dark)));
    node('shaft', kit.mesh(shape.rod(0.0125, 0.89, null, [Math.PI / 2, 0, 0]), metal(COLOURS.steel, 0.3)));

    // What stands still: a brush covers so many degrees of the ring.
    const at = RING.from + RING.deep / 2;
    const high = 2 * RING.outer * Math.sin(rad(BRUSH / 2));
    const spring = (side) => shape.tube(Array.from({length: 49}, (_, i) => [side * (0.125 + 0.055 * i / 48),
        0.009 * Math.cos(i * TURN / 8), at + 0.009 * Math.sin(i * TURN / 8)]), 0.0025, {sides: 6, steps: 160});
    node('brushes',
        kit.piece([1, -1].map((side) => shape.box(0.058, high, 0.07, [side * (RING.outer + 0.028), 0, at])),
            kit.paint(COLOURS.dark)),
        kit.piece([1, -1].flatMap((side) => [spring(side), shape.box(0.014, 0.05, 0.05, [side * 0.187, 0, at]),
            shape.box(0.014, AXIS - 0.04, 0.02, [side * 0.187, (0.04 - AXIS) / 2, at])]), metal(COLOURS.brass, 0.35)));
    const signs = [1, -1].map((side) => [1, -1].map((plus) => sign(plus > 0 ? '+' : '\u2212', [side * 0.34, 0.17 - AXIS,
        0.4])[0]));
    node('supply', kit.piece([1, -1].flatMap((side) => [
        shape.tube([[side * 0.187, 0.05 - AXIS, at], [side * 0.22, 0.05 - AXIS, 0.38], [side * 0.34, 0.05 - AXIS, 0.4]], 0.006,
            {sides: 8}),
        shape.rod(0.022, 0.05, [side * 0.34, 0.065 - AXIS, 0.4])]), metal(COLOURS.brass, 0.35)),
    ...signs.flat().filter(Boolean));

    // The stand.
    free(kit.piece([shape.box(1.24, 0.04, 0.9, [0, 0.02, 0]),
        ...[1, -1].map((side) => shape.box(0.3, AXIS - 0.32, 0.4, [side * 0.4, (AXIS - 0.28 + 0.04) / 2, (BACK + FRONT) / 2])),
        shape.box(0.07, AXIS + 0.01, 0.022, [0, (AXIS + 0.05) / 2, -0.437]),
        // In front a thin rod with a ring round the shaft's end, so that the commutator is free.
        shape.rod(0.006, AXIS - 0.055, [0, (AXIS + 0.015) / 2, 0.432]),
        shape.pipe(0.0125, 0.021, 0.018, [0, AXIS, 0.432], [Math.PI / 2, 0, 0], 24)], kit.paint(COLOURS.base, {rough: 0.7})));

    // What the wires' colours say, by the motor's ends: it is so from every side.
    const legend = new THREE.Group();
    legend.position.set(0, 0.13, 0.44);
    legend.add(kit.mesh(shape.box(0.5, 0.1, 0.008, [0, 0, -0.008]), kit.paint(COLOURS.dark, {rough: 0.9})),
        ...['toward', 'away'].map((id, i) => kit.mesh(shape.box(0.045, 0.022, 0.004, [-0.21, 0.023 - 0.046 * i, 0]),
            kit.paint(COLOURS[id], {light: true}))));
    const told = sheet(THREE, 0.42, 0.1, ['toward', 'away'].filter((id) => words[id])
        .map((id, i) => ({text: words[id], at: [0, 0.023 - 0.046 * i], size: 0.024})));
    if (told) {
        told.position.set(0.035, 0, 0.002);
        legend.add(told);
    }
    free(legend);

    // The arrows: directions only.
    const pointer = (long, r) => shape.lathe([[0, 0], [r, 0], [r, long - 5 * r], [2.6 * r, long - 5 * r], [0, long]], null, null,
        {sides: 12, sharp: true});
    const field = [2 * POLE * 0.86, 0.052].map((long, i) => free(kit.swarm(6, pointer(long, i ? 0.004 : 0.007),
        kit.paint(COLOURS.field, {light: true}))));
    const pushes = free(kit.swarm(12, pointer(PUSH, 0.008), kit.paint(COLOURS.push, {light: true})));
    const [matrix, turned, stretched] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()];
    const up = new THREE.Vector3(0, 1, 0);
    const way = new THREE.Vector3();
    const point = (swarm, i, place, to, size = [1, 1, 1]) => {
        turned.setFromUnitVectors(up, way.set(...to));
        swarm.setMatrixAt(i, matrix.compose(new THREE.Vector3(...place), turned, stretched.set(...size)));
        swarm.instanceMatrix.needsUpdate = true;
    };

    // The curves, on two boards above.
    const boards = [
        createDiagram(THREE, kit, {wide: 0.44, tall: 0.17, across: {word: words.angle, marks: [0, 90, 180, 270, 360]
            .map((deg) => [deg / 360, `${deg}°`])}, up: {word: words.effect}}),
        createDiagram(THREE, kit, {wide: 0.44, tall: 0.17, across: {word: words.speed,
            marks: [0, 600, 1200, 1800].map((x) => [x / AXES.speed, String(x)])},
        up: {word: words.torque, marks: [0, 10, 20, 30].map((x) => [x / AXES.torque, String(x)])}}),
    ];
    ['anglecurve', 'speedcurve'].forEach((id, i) => node(id, boards[i].group).position.set(i ? 0.31 : -0.31, 1.27, -0.3));
    const curves = COILS.map((coils) => boards[0].curve(curve(coils).map((y, deg) => [deg / 360, y])
        .filter((_, deg) => deg % 3 === 0)));

    return {
        nodes,
        tags: {
            north: {at: [-0.62, 1.08, 0.1], to: [0.45, 0.28, 0.1]}, south: {at: [0.62, 1.08, 0.1], to: [0.45, 0.28, 0.1]},
            coil: {at: [0.02, 1.1, 0.25], to: [0.15, 0, 0.243]}, core: {at: [0.26, 0.36, 0.3], to: [0.1, -0.1, FRONT]},
            commutator: {at: [-0.36, 0.4, 0.42], to: [0, -0.07, 0.38]}, shaft: {at: [0.25, 1.02, 0.42], to: [0, 0, 0.44]},
            brushes: {at: [-0.5, 0.52, 0.42], to: [-0.1, 0, 0.36]}, supply: {at: [0.55, 0.2, 0.42], to: [0.34, 0.09 - AXIS, 0.4]},
            anglecurve: {at: [-0.31, 1.47, -0.28], to: [0, 0.14, 0]}, speedcurve: {at: [0.31, 1.47, -0.28], to: [0, 0.14, 0]},
        },
        draw(s, v) {
            nodes.north.rotation.z = s.field > 0 ? Math.PI : 0;
            nodes.south.rotation.z = s.field > 0 ? 0 : Math.PI;
            ['coil', 'core', 'commutator', 'shaft'].forEach((id) => {
                nodes[id].rotation.z = s.angle;
            });
            sets.forEach((set, i) => set.groups.forEach((group) => {
                group.visible = i === v.coils;
            }));
            curves.forEach((line, i) => {
                line.visible = i === v.coils;
            });
            const one = s.coils.length === 1;
            const {halves} = sets[v.coils];
            s.coils.forEach((pair, k) => pair.forEach((side, i) => {
                halves[k][i].material = looks[side.current];
            }));
            // The sign of the supply at each terminal.
            signs.forEach((pair, i) => pair.forEach((made, k) => {
                if (made) {
                    made.visible = s.brushes[i].sign === (k ? -1 : 1);
                }
            }));

            // The field: right through the loop; with an iron core along the radius, toward the shaft at the north pole and away
            // from it at the south pole.
            const reach = 2 * POLE * 0.86;
            [0.13, 0, -0.13].forEach((y, i) => [-1, 1].forEach((side, k) => {
                if (one) {
                    point(field[0], 2 * i + k, [-s.field * reach / 2, AXIS + y, [-0.2, 0.05][k]], [s.field, 0, 0]);
                    return;
                }
                const [right, up] = [side * Math.sqrt(1 - y * y / POLE / POLE), y / POLE];
                const inward = side === -s.field;
                const r = inward ? POLE - 0.002 : CORE + 0.002;
                point(field[1], 2 * i + k, [r * right, AXIS + r * up, FRONT + 0.006], inward ? [-right, -up, 0] : [right, up, 0]);
            }));
            field.forEach((swarm, i) => swarm.shown(i === (one ? 0 : 1) ? 6 : 0));

            // The pushes: on the loop up or down; on a core along the rim, the longer the more the wire adds to the turning
            // effect.
            const pushed = (one ? s.coils[0] : s.coils.map(([side]) => side))
                .filter((side) => side.force && (one || Math.abs(side.at[0]) >= LEAST));
            pushed.forEach((side, i) => {
                const [x, y] = side.at;
                if (one) {
                    point(pushes, i, [x * LOOP, AXIS + y * LOOP + side.force * 0.014, -0.06], [0, side.force, 0]);
                    return;
                }
                // Round the shaft the way that has the push up or down on this side.
                const round = side.force * Math.sign(x);
                const to = [-y * round, x * round];
                const long = Math.abs(x);
                point(pushes, i, [x * LAYERS[0] - to[0] * PUSH * long / 2, AXIS + y * LAYERS[0] - to[1] * PUSH * long / 2,
                    FRONT + 0.06],
                    [...to, 0], [0.6 + 0.4 * long, long, 0.6 + 0.4 * long]);
            });
            pushes.shown(pushed.length);

            boards[0].dot(s.pushed ? s.along : null, s.share);
            // At a lower voltage both ends come nearer: the line moves, its slope stays.
            boards[1].only(s.line.most, () => [[0, s.line.most], [s.line.most, 0]]);
            boards[1].dot(s.line.speed, s.line.torque);
        },
        dispose() {
            boards.forEach((b) => b.dispose());
            if (told) {
                told.userData.release();
            }
            Object.values(nodes).concat(own).forEach((o) => parent.remove(o));
        },
    };
};
