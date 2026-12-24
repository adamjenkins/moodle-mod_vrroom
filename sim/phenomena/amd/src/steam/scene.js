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
 * The picture of the steam engine: cylinder and steam chest cut open along the middle, on the right the crank with its flywheel.
 *
 * @module     vrroomsim_phenomena/steam/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram, sheet} from 'vrroomsim_phenomena/diagram';
import {CLEARANCE, ROD, VALVE, ends, loop} from 'vrroomsim_phenomena/steam/model';

/** A crank's length and the valve's unit, the eccentric's throw (m): choices. */
export const CRANK = 0.12;
export const UNIT = 0.03;

/** The cylinder's middle; the height of all shafts and rods; how far the cut is from the back. */
export const AXIS = [-0.66, 0.42, 0.08];
const BORE = 0.085;
const DEEP = 0.075;
const PISTON = 0.04;

/** From the piston's middle to the crosshead's pin; the shaft. */
export const STEM = 0.375;
export const SHAFT = AXIS[0] - CRANK + STEM + (ROD + 1) * CRANK;

/** Half of the room for the piston; the walls round it. */
const HALF = CRANK * (1 + 2 * CLEARANCE) + PISTON / 2;
const WALL = 0.022;
const SHELL = 0.014;

/** Heights over the cylinder's middle: the passages, the valve's seat, the chest. */
const PASSAGE = [0.1, 0.118];
const SEAT = 0.142;
const CHEST = {half: 0.118, top: 0.225};
const VALVEROD = SEAT + 0.036;

/** Along the seat, from its middle: the ports' and the exhaust's edges, and the valve's (m). */
const EXHAUST = VALVE.middle / 2 * UNIT;
const PORT = [EXHAUST + VALVE.bridge * UNIT, EXHAUST + (VALVE.bridge + VALVE.port) * UNIT];
const HOLLOW = EXHAUST + (VALVE.bridge - VALVE.exhaust) * UNIT;

/** How long the eccentric's rod is; how far behind the cut it runs, and the wheel. */
const REACH = 0.44;
const ECCENTRIC = {z: -0.1, r: 0.062};
const WHEEL = {z: -0.25, r: 0.3};

const COLOURS = {
    casing: 0x79828b, cut: 0xb9a27a, fresh: 0xd9482f, used: 0x4a86c5, piston: 0xc9d0d6, steel: 0xaab2ba, valve: 0xe8c23a,
    crank: 0x9aa3ab, eccentric: 0x35a58a, wheel: 0x4b535c, base: 0x3c434b, packing: 0x4d6b3c, dark: 0x1d232a, light: 0xffe3c2,
        pale: 0xd8ecff,
    line: 0xf4f6f8,
};

/** Bits of steam in one end at the most, and on their way through one port. */
const BITS = 150;
const STREAM = 16;

/** The greatest pressure the diagrams show, kPa. */
const FULL = 800;

/**
 * Evenly strewn numbers from 0 to 1.
 *
 * @param {number} i
 * @param {number} k Which row of them.
 * @returns {number}
 */
const strewn = (i, k) => (0.5 + (i + 1) * [0.7548776662, 0.5698402910, 0.3819660113][k]) % 1;

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written: stroke, pressure, fresh, used, head, crankend.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    const own = [];
    const node = (id, ...inside) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inside);
        nodes[id].position.set(...AXIS);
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
    const metal = (colour, rough = 0.4) => kit.paint(colour, {metal: 0.5, rough});
    const block = ([x0, y0, z0], [x1, y1, z1]) => shape.box(x1 - x0, y1 - y0, z1 - z0, [(x0 + x1) / 2, (y0 + y1) / 2,
        (z0 + z1) / 2]);
    const lying = [Math.PI / 2, 0, 0];
    const along = [0, 0, Math.PI / 2];

    // The casing in slabs behind the cut; each has a face of its own in the cut.
    const casing = (list) => [
        kit.piece(list.map(([x0, y0, x1, y1]) => block([x0, y0, -DEEP], [x1, y1, 0])), metal(COLOURS.casing, 0.6)),
        kit.piece(list.map(([x0, y0, x1, y1]) => block([x0, y0, 0], [x1, y1, 0.002])), kit.paint(COLOURS.cut, {rough: 0.8})),
    ];
    const ring = (r, from, to) => Array.from({length: 25}, (_, i) => (from + (to - from) * i / 24) * Math.PI / 180)
        .map((a) => [r * Math.cos(a), r * Math.sin(a)]);
    // What fills a stuffing box, over and under its rod, as the cut shows it.
    const packing = ([x, y], from, to) => kit.piece([1, -1].map((k) => block([x, y + Math.min(k * from, k * to), -DEEP],
        [x + 0.026, y + Math.max(k * from, k * to), 0.003])), kit.paint(COLOURS.packing, {rough: 0.95}));
    const both = (list) => [...list, ...list.map(([x0, y0, x1, y1]) => [-x1, y0, -x0, y1])];
    const slot = [HALF - 0.02, HALF];
    const out = HALF + WALL;
    node('cylinder', ...casing([
        // Below, the two covers (the right one with the hole for the rod), above between the ways to the ends.
        [-out, -BORE - WALL, out, -BORE], [-out, -BORE, -HALF, SEAT], [HALF, 0.014, out, SEAT], [HALF, -BORE, out, -0.014],
        [-slot[0], BORE, slot[0], PASSAGE[0]],
        // The box in which the rod is kept tight.
        [out, 0.022, out + 0.035, 0.034], [out, -0.034, out + 0.035, -0.022],
    ]), kit.piece([[-out, -slot[1], 90], [-slot[1], -slot[0], 40], [-slot[0], slot[0], 90], [slot[0], slot[1], 40], [slot[1],
        out, 90]]
        // Of the round wall the back half; at each end it is open above, for the steam.
        .map(([from, to, top]) => shape.plate([...ring(BORE + SHELL, -90, top), ...ring(BORE, -90, top).reverse()], to - from,
            {at: [from, 0, 0], turn: [0, Math.PI / 2, 0]})), kit.paint(COLOURS.casing, {metal: 0.5, rough: 0.6})));

    // Both ends are closed behind the cut too, and packing lies round the rod.
    nodes.cylinder.add(kit.piece([-out, HALF].map((x) => shape.plate(ring(BORE + SHELL, -90, 90), WALL, {at: [x, 0, 0],
        turn: [0, Math.PI / 2, 0]})), kit.paint(COLOURS.casing, {metal: 0.5, rough: 0.6})), packing([out + 0.002, 0], 0.012,
            0.022));
    const behind = (list) => kit.piece(list.map(([x0, y0, x1, y1]) => block([x0, y0, -DEEP - 0.012], [x1, y1, -DEEP])),
        metal(COLOURS.casing, 0.6));

    node('ports', ...casing([
        ...both([[PORT[1], PASSAGE[1], HALF, SEAT], [EXHAUST, PASSAGE[1], PORT[0], SEAT]]),
        // Between the two passages, under the exhaust port.
        [-PORT[0], PASSAGE[0], PORT[0], PASSAGE[0] + 0.006], ...both([[EXHAUST, PASSAGE[0] + 0.006, PORT[0], PASSAGE[1]]]),
    ]));
    node('chest', ...casing([
        [-CHEST.half - WALL, SEAT, -CHEST.half, CHEST.top + WALL], [-CHEST.half, CHEST.top, CHEST.half, CHEST.top + WALL],
        // The box in which the valve's rod is kept tight.
        ...[[0.013, 0.021], [-0.021, -0.013]].map(([a, b]) => [CHEST.half + WALL, VALVEROD + a, CHEST.half + WALL + 0.03,
            VALVEROD + b]),
        [CHEST.half, SEAT, CHEST.half + WALL, VALVEROD - 0.007], [CHEST.half, VALVEROD + 0.007, CHEST.half + WALL,
            CHEST.top + WALL],
    ]), kit.piece([shape.rod(0.026, 0.12, [-0.06, CHEST.top + WALL + 0.05, -DEEP / 2])], metal(COLOURS.casing, 0.6)),
    packing([CHEST.half + WALL + 0.002, VALVEROD], 0.006, 0.013),
    behind([[-CHEST.half - WALL, SEAT, CHEST.half + WALL, CHEST.top + WALL]]));
    nodes.ports.add(behind([[-out, 0.06, out, SEAT]]));
    // Where the used steam leaves, at the back.
    nodes.ports.add(kit.mesh(shape.rod(0.0165, 0.1, [0, 0.124, -DEEP - 0.05], lying), metal(COLOURS.casing, 0.6)));

    // The steam: the walls behind it have its colour.
    const paper = (colour) => kit.paint(colour, {light: true});
    const [fresh, used] = [paper(COLOURS.fresh), paper(COLOURS.used)];
    const back = -DEEP + 0.004;
    free(kit.mesh(block([-CHEST.half, SEAT, -DEEP], [CHEST.half, CHEST.top, back]), fresh)).position.set(...AXIS);
    free(kit.mesh(block([-EXHAUST, PASSAGE[0] + 0.006, -DEEP], [EXHAUST, SEAT, back]), used)).position.set(...AXIS);
    // The hole through which it leaves.
    free(kit.mesh(shape.rod(0.0135, 0.002, [0, 0.124, back + 0.001], lying, {sides: 32}),
        paper(COLOURS.dark))).position.set(...AXIS);
    // Each end: the round wall as long as the room there is, the way to its port, and the piston's side of it.
    const ways = [-1, 1].map((side) => {
        const flip = (a, b) => (side < 0 ? [-b, -a] : [a, b]);
        const part = ([a, b], y0, y1) => {
            const [x0, x1] = flip(a, b);
            return block([x0, y0, -DEEP], [x1, y1, back]);
        };
        const passage = free(kit.piece([part([PORT[0], HALF], ...PASSAGE), part(PORT, PASSAGE[1], SEAT), part(slot, BORE - 0.03,
            PASSAGE[0])],
            fresh));
        passage.position.set(...AXIS);
        // Half a round wall, 1 m long from its end, seen from inside.
        const wall = new THREE.CylinderGeometry(BORE - 0.001, BORE - 0.001, 1, 32, 1, true, Math.PI / 2, Math.PI);
        wall.rotateZ(-Math.PI / 2).translate(0.5, 0, 0);
        const paint = (colour) => {
            const made = new THREE.MeshBasicMaterial({color: colour, side: THREE.DoubleSide});
            return made;
        };
        const paints = [paint(COLOURS.fresh), paint(COLOURS.used)];
        const room = free(kit.mesh(wall, paints[0]));
        return {side, passage, room, paints};
    });
    const bits = [shape.ball(0.0045, null, 10), shape.box(0.0072, 0.0072, 0.0072)];
    const swarms = [free(kit.swarm(2 * (BITS + STREAM), bits[0], paper(COLOURS.light))),
        free(kit.swarm(2 * (BITS + STREAM), bits[1], paper(COLOURS.pale)))];

    // What moves with the piston.
    node('piston', kit.mesh(shape.rod(BORE - 0.002, PISTON, null, along, {sides: 48}), metal(COLOURS.piston, 0.3)),
        kit.mesh(shape.rod(0.012, STEM - PISTON / 2, [(STEM + PISTON / 2) / 2, 0, 0], along), metal(COLOURS.steel, 0.25)));
    node('crosshead', kit.piece([block([-0.035, -0.036, -0.024], [0.03, 0.036, -0.016]), block([-0.035, -0.036, 0.016], [0.03,
        0.036, 0.024]),
        block([-0.035, -0.02, -0.018], [-0.02, 0.02, 0.018]), shape.rod(0.011, 0.056, null, lying)], metal(COLOURS.crank, 0.35)));
    const long = ROD * CRANK;
    node('rod', kit.piece([shape.pipe(0.011, 0.02, 0.028, null, lying, 32), shape.pipe(0.014, 0.025, 0.028, [long, 0, 0], lying,
        32),
        shape.box(long - 0.043, 0.018, 0.014, [long / 2 - 0.0025, 0, 0])], metal(COLOURS.steel, 0.3)));
    node('crank', kit.piece([shape.rod(0.014, 0.05, [CRANK, 0, -0.006], lying), shape.rod(0.03, 0.022, [CRANK, 0, -0.034], lying),
        shape.rod(0.04, 0.022, [0, 0, -0.034], lying), shape.box(CRANK, 0.05, 0.022, [CRANK / 2, 0, -0.034]),
        shape.rod(0.022, 0.31, [0, 0, -0.18], lying)], metal(COLOURS.crank, 0.35)));
    // Its disc's middle is a throw away from the shaft's.
    node('eccentric', kit.mesh(shape.rod(ECCENTRIC.r, 0.026, [UNIT, 0, ECCENTRIC.z], lying, {sides: 48}),
        kit.paint(COLOURS.eccentric,
        {rough: 0.5})), plain(kit.piece([shape.rod(0.007, 0.004, [UNIT, 0, ECCENTRIC.z + 0.015], lying),
        shape.box(UNIT, 0.005, 0.004, [UNIT / 2, 0, ECCENTRIC.z + 0.015])], paper(COLOURS.line))));
    const spokes = Array.from({length: 6}, (_, i) => i * Math.PI / 3);
    node('flywheel', kit.piece([shape.pipe(WHEEL.r - 0.04, WHEEL.r, 0.05, [0, 0, WHEEL.z], lying, 72), shape.rod(0.045, 0.06, [0,
        0, WHEEL.z], lying),
        ...spokes.map((a) => shape.box(WHEEL.r - 0.07, 0.024, 0.02, [Math.cos(a) * WHEEL.r * 0.5, Math.sin(a) * WHEEL.r * 0.5,
            WHEEL.z], [0, 0, a]))],
    metal(COLOURS.wheel, 0.5)), plain(kit.mesh(shape.box(0.03, 0.02, 0.054, [WHEEL.r - 0.02, 0, WHEEL.z]), paper(COLOURS.line))));

    // The valve, cut like its chest: two feet and the arch over its hollow.
    const foot = EXHAUST + (VALVE.bridge + VALVE.port) * UNIT;
    const valve = [];
    const hollow = kit.mesh(block([-HOLLOW, SEAT, -DEEP + 0.006], [HOLLOW, SEAT + 0.024, -DEEP + 0.01]), used);
    node('valve', plain(hollow));
    const makeValve = (lap) => {
        const edge = foot + lap * UNIT;
        const list = [[-edge, SEAT, -HOLLOW, SEAT + 0.024], [HOLLOW, SEAT, edge, SEAT + 0.024], [-HOLLOW - 0.012, SEAT + 0.024,
            HOLLOW + 0.012, SEAT + 0.048]];
        const made = kit.piece(list.map(([x0, y0, x1, y1]) => block([x0, y0 + 0.0005, -DEEP + 0.005], [x1, y1, 0.004])),
            metal(COLOURS.valve, 0.45));
        nodes.valve.add(made);
        return made;
    };
    // Its rod goes to a bracket, and that to a slide at the height of the shaft: so it moves just as the eccentric does.
    const pin = SHAFT - REACH - AXIS[0];
    const rodz = -0.03;
    node('valverod', kit.piece([shape.rod(0.006, pin - HOLLOW, [(pin + HOLLOW) / 2, VALVEROD, rodz], along),
        block([pin - 0.008, VALVEROD - 0.01, ECCENTRIC.z - 0.008], [pin + 0.008, VALVEROD + 0.01, rodz + 0.008]),
        block([pin - 0.008, 0, ECCENTRIC.z - 0.008], [pin + 0.008, VALVEROD, ECCENTRIC.z + 0.008]),
        block([pin - 0.03, -0.014, ECCENTRIC.z - 0.013], [pin + 0.03, 0.014, ECCENTRIC.z + 0.013])], metal(COLOURS.valve, 0.45)));
    const strap = free(kit.piece([shape.pipe(ECCENTRIC.r, ECCENTRIC.r + 0.014, 0.02, [0, 0, 0], lying, 48)], metal(COLOURS.steel,
        0.3)));
    const link = free(kit.mesh(shape.box(1, 0.014, 0.012, [0.5, 0, 0]), metal(COLOURS.steel, 0.3)));

    // Guides, bearings and the bed.
    const guide = [out + 0.045, SHAFT - AXIS[0] - (ROD - 1) * CRANK + 0.04];
    const slide = [pin - 0.07, pin + 0.07];
    const world = (list) => list.map((g) => g.translate(...AXIS));
    free(kit.piece([...world([
        ...[-1, 1].map((k) => shape.box(guide[1] - guide[0], 0.012, 0.05, [(guide[0] + guide[1]) / 2, k * 0.0425, 0])),
        ...[-1, 1].map((k) => shape.box(slide[1] - slide[0], 0.008, 0.028, [pin, k * 0.0185, ECCENTRIC.z])),
        shape.box(0.03, AXIS[1] - 0.09, 0.04, [guide[0] + 0.03, -(AXIS[1] + 0.05) / 2 + 0.024, 0]),
        shape.box(0.03, AXIS[1] - 0.09, 0.04, [guide[1] - 0.03, -(AXIS[1] + 0.05) / 2 + 0.024, 0]),
        shape.box(0.02, 0.05, 0.05, [guide[0] + 0.01, 0, -0.045]),
        shape.box(0.03, AXIS[1] - 0.062, 0.03, [pin, -(AXIS[1] + 0.022) / 2 + 0.02, ECCENTRIC.z]),
        shape.box(0.24, AXIS[1] - BORE - WALL - 0.04, DEEP, [0, -(AXIS[1] + BORE + WALL - 0.04) / 2, -DEEP / 2]),
        shape.box(0.07, AXIS[1] - 0.07, 0.04, [SHAFT - AXIS[0], -(AXIS[1] + 0.03) / 2 + 0.005, -0.165]),
        shape.pipe(0.022, 0.04, 0.04, [SHAFT - AXIS[0], 0, -0.165], lying, 32),
    ]), block([-0.9, 0, -0.27], [0.8, 0.04, 0.16])], kit.paint(COLOURS.base, {rough: 0.7})));

    // The diagrams: pressure in each end, by how far the piston is from that end.
    const POINTS = 121;
    const boards = ['head', 'crank'].map((id, i) => {
        const board = createDiagram(THREE, kit, {wide: 0.6, tall: 0.46, large: 1.4,
            across: {word: words.stroke, marks: [0, 25, 50, 75, 100].map((x) => [x / 100, String(x)])},
            up: {word: words.pressure, marks: [0, 200, 400, 600].map((x) => [x / FULL, String(x)])},
            notes: [[0.62, 0.95, words[id === 'head' ? 'head' : 'crankend'] || '']]});
        board.group.position.set(i ? 0.41 : -0.43, 1.22, -0.12);
        return {id, board, line: board.live(POINTS, COLOURS.line)};
    });
    node('chart', ...boards.map(({board}) => board.group)).position.set(0, 0, 0);
    free(kit.piece([-0.43, 0.41].flatMap((x) => [shape.rod(0.011, 0.9, [x, 0.45, -0.29]), shape.box(0.03, 0.03, 0.17, [x, 0.89,
        -0.212])]),
        kit.paint(COLOURS.base, {rough: 0.7})));

    // Where steam comes in and goes out.
    const signs = [['inlet', [-0.06, CHEST.top + WALL + 0.14, -DEEP / 2]], ['outlet', [0, 0.05, -DEEP - 0.13]]]
        .filter(([id]) => words[id]).map(([id, at]) => {
            const sign = kit.plate(words[id]);
            if (sign) {
                free(sign).position.set(...at.map((x, i) => x + AXIS[i]));
            }
            return sign;
        }).filter(Boolean);

    // What the bits of steam are.
    const key = new THREE.Group();
    key.position.set(-0.01, 0.8, -0.12);
    key.add(kit.mesh(shape.box(0.6, 0.07, 0.008, [0, 0, -0.008]), kit.paint(COLOURS.dark, {rough: 0.9})),
        kit.mesh(shape.box(0.6, 0.07, 0.003, [0, 0, -0.0135]), kit.paint(0x8a939b, {rough: 0.9})),
        ...[fresh, used].map((paint, i) => kit.mesh(shape.box(0.06, 0.04, 0.003, [-0.26 + 0.3 * i, 0, -0.002]), paint)),
        kit.mesh(shape.ball(0.009, [-0.26, 0, 0.003], 12), paper(COLOURS.light)),
        kit.mesh(shape.box(0.0144, 0.0144, 0.0144, [0.04, 0, 0.003]), paper(COLOURS.pale)));
    // The two ends' names at the cylinder too.
    const ending = sheet(THREE, 0.4, 0.045, [['head', -0.1], ['crankend', 0.1]].filter(([id]) => words[id])
        .map(([id, x]) => ({text: words[id], at: [x, 0], size: 0.026})));
    if (ending) {
        ending.position.set(AXIS[0], AXIS[1] - BORE - WALL - 0.03, AXIS[2] + 0.004);
        free(ending);
        free(kit.mesh(shape.box(0.4, 0.045, 0.004, [AXIS[0], AXIS[1] - BORE - WALL - 0.03, AXIS[2]]), kit.paint(COLOURS.dark,
            {rough: 0.9})));
    }
    const told = sheet(THREE, 0.6, 0.07, ['fresh', 'used'].filter((id) => words[id])
        .map((id, i) => ({text: words[id], at: [-0.13 + 0.3 * i, 0], size: 0.026})));
    if (told) {
        told.position.z = 0.004;
        key.add(told);
    }
    free(key);

    // Where steam comes in past the valve's outer edge, and where it goes out under its hollow; along the middle of its way.
    const waysOf = (side, s) => {
        const open = s.ports[side < 0 ? 'head' : 'crank'];
        // The middle of what the valve's feet leave free of the exhaust port.
        const hollowed = s.valve * UNIT;
        const free = (Math.max(-EXHAUST, hollowed - HOLLOW) + Math.min(EXHAUST, hollowed + HOLLOW)) / 2;
        const middle = (PASSAGE[0] + PASSAGE[1]) / 2;
        const rest = [[side * (PORT[0] + PORT[1]) / 2, PASSAGE[1]], [side * (PORT[0] + PORT[1]) / 2, middle],
            [side * (slot[0] + slot[1]) / 2, middle], [side * (slot[0] + slot[1]) / 2, BORE - 0.02]];
        if (open.steam > 0) {
            const gap = side * (PORT[1] - Math.min(open.steam, VALVE.port) * UNIT / 2);
            return [[side * (CHEST.half - 0.014), SEAT + 0.055], [side * (CHEST.half - 0.014), SEAT + 0.018], [gap,
                SEAT + 0.006], [gap, SEAT - 0.004], ...rest];
        }
        if (open.exhaust > 0) {
            const gap = side * (PORT[0] + open.exhaust * UNIT / 2);
            return [...rest.slice().reverse(), [gap, SEAT - 0.004], [gap, SEAT + 0.008], [free, SEAT + 0.015], [free,
                SEAT - 0.006], [0, 0.124]];
        }
        return null;
    };
    const alongWay = (list, share) => {
        const lengths = list.slice(1).map(([x, y], i) => Math.hypot(x - list[i][0], y - list[i][1]));
        let left = share * lengths.reduce((a, b) => a + b, 0);
        let i = 0;
        while (i < lengths.length - 1 && left > lengths[i]) {
            left -= lengths[i++];
        }
        const k = Math.min(1, left / lengths[i]);
        return [0, 1].map((n) => list[i][n] + (list[i + 1][n] - list[i][n]) * k);
    };

    return {
        nodes,
        tags: {
            cylinder: {at: [-0.93, 0.32, 0.3], to: [-0.12, -BORE - WALL / 2, 0]}, chest: {at: [-0.93, 0.74, 0.2],
                to: [-CHEST.half, CHEST.top, 0]},
            valve: {at: [-0.58, 0.75, 0.25], to: [0.02, SEAT + 0.036, 0]}, piston: {at: [-0.62, 0.22, 0.32], to: [0, -0.03,
                BORE - 0.01]},
            crosshead: {at: [-0.13, 0.25, 0.32], to: [0, 0, 0.024]}, rod: {at: [0.12, 0.2, 0.32], to: [0.25, 0, 0.014]},
            crank: {at: [0.42, 0.16, 0.32], to: [0.08, 0, 0.0]}, eccentric: {at: [0.72, 0.74, 0.2], to: [0.05, 0,
                ECCENTRIC.z + 0.013]},
            flywheel: {at: [0.86, 0.3, 0.1], to: [0.2, -0.2, WHEEL.z]},
        },
        draw(s, v) {
            const deg = Math.PI / 180;
            const x = AXIS[0] - CRANK + 2 * CRANK * s.piston;
            nodes.piston.position.x = x;
            nodes.crosshead.position.x = x + STEM;
            nodes.rod.position.x = x + STEM;
            // The crank pin's height is the rod's.
            nodes.rod.rotation.z = Math.asin(CRANK * Math.sin(s.crank * deg) / long);
            ['crank', 'flywheel', 'eccentric'].forEach((id) => {
                nodes[id].position.x = SHAFT;
                nodes[id].rotation.z = (id === 'eccentric' ? s.eccentric : s.crank) * deg;
            });
            const shift = s.valve * UNIT;
            nodes.valve.position.x = AXIS[0] + shift;
            nodes.valverod.position.x = AXIS[0] + shift;
            const step = Math.round(v.lap * 20);
            if (!valve[step]) {
                valve[step] = makeValve(v.lap);
            }
            valve.forEach((one, i) => {
                one.visible = i === step;
            });
            const [ex, ey] = [SHAFT + UNIT * Math.cos(s.eccentric * deg), AXIS[1] + UNIT * Math.sin(s.eccentric * deg)];
            const z = AXIS[2] + ECCENTRIC.z;
            strap.position.set(ex, ey, z);
            const [px, py] = [SHAFT - REACH + shift, AXIS[1]];
            const span = Math.hypot(px - ex, py - ey);
            link.position.set(ex + (px - ex) * (ECCENTRIC.r + 0.01) / span, ey + (py - ey) * (ECCENTRIC.r + 0.01) / span, z);
            link.rotation.z = Math.atan2(py - ey, px - ex);
            link.scale.x = span - ECCENTRIC.r - 0.01;

            const count = [0, 0];
            const put = (kind, at) => swarms[kind].put(count[kind]++, AXIS[0] + at[0], AXIS[1] + at[1], AXIS[2] + at[2]);
            ways.forEach(({side, passage, room, paints}) => {
                const id = side < 0 ? 'head' : 'crank';
                const {stage, pressure} = s.ends[id];
                // Steam that enters and expands is fresh; what leaves and is pressed together at last is used.
                const kind = stage > 1 ? 1 : 0;
                passage.material = kind ? used : fresh;
                room.material = paints[kind];
                const size = 2 * CRANK * ((side < 0 ? s.piston : 1 - s.piston) + CLEARANCE);
                room.position.set(AXIS[0] + (side < 0 ? -HALF : HALF - size), AXIS[1], AXIS[2]);
                room.scale.x = size;
                // As many bits as there is steam: pressure times room.
                const many = Math.round(BITS * pressure / 720 * size / (2 * CRANK * (1 + CLEARANCE)));
                for (let i = 0; i < many; i++) {
                    const angle = Math.PI * (1.04 + 0.92 * strewn(i, 1));
                    const far = (BORE - 0.012) * Math.sqrt(0.05 + 0.95 * strewn(i, 2));
                    put(kind, [side * (HALF - 0.006 - (size - 0.012) * strewn(i, 0)), far * Math.cos(angle),
                        far * Math.sin(angle)]);
                }
                const way = waysOf(side, s);
                for (let i = 0; i < (way ? STREAM : 0); i++) {
                    put(kind, [...alongWay(way, (i / STREAM + s.t / 60) % 1), -0.02 - 0.03 * strewn(i, 1)]);
                }
            });
            swarms.forEach((swarm, kind) => swarm.shown(count[kind]));

            const shown = `${v.lap} ${v.pressure}`;
            boards.forEach((one) => {
                if (one.shown !== shown) {
                    one.shown = shown;
                    one.line.set(loop(one.id, v, POINTS).map(([far, kpa]) => [far, kpa / FULL]));
                }
                one.board.dot(one.id === 'head' ? s.piston : 1 - s.piston, ends(s.t, v)[one.id].pressure / FULL);
            });
        },
        dispose() {
            boards.forEach(({board}) => board.dispose());
            ways.forEach(({paints}) => paints.forEach((paint) => paint.dispose()));
            [told, ending].filter(Boolean).forEach((one) => one.userData.release());
            signs.forEach((sign) => {
                sign.material.map.dispose();
                sign.material.dispose();
            });
            Object.values(nodes).concat(own).forEach((o) => parent.remove(o));
        },
    };
};
