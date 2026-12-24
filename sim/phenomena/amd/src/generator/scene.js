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
 * The picture of the three-phase generator, seen along its shaft.
 *
 * Sizes are choices (dev-docs phenomena/facts/09-three-phase-generator.md, Geometry): half of the sheet's, in metres.
 *
 * @module     vrroomsim_phenomena/generator/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram, labels, sheet} from 'vrroomsim_phenomena/diagram';
import {TOP, arrows, during, slotName, slots} from 'vrroomsim_phenomena/generator/model';

/** Where the shaft is; the ends of the stator. */
const AXLE = [-1, 0.74, 0.12];
const FRONT = 0.12;
const BACK = -0.22;

/** Radii: the stator, its slots and the wires in them, the ends of the coils, the rotor, the shaft. */
const OUTER = 0.515;
const INNER = 0.275;
const SLOT = {to: 0.325, half: 0.017};
export const WIRE = {at: 0.303, thick: 0.013, ends: 0.352};
export const ROTOR = 0.26;
const SHAFT = 0.035;

const COLOURS = {
    phases: [0xe8b030, 0x35b57a, 0xb06ad8], iron: 0x79828b, rotor: 0x596069, north: 0xc8453b, south: 0x3f6fb5, copper: 0xc9783f,
    steel: 0xb9c0c7, brass: 0xc9a94f, carbon: 0x2b2e33, base: 0x3c434b, dark: 0x1d232a, field: 0x7fc4ff, sign: 0xf4f6f8,
        zero: 0x6c757e,
};

/** The current of the model as a share of the most there is. */
const STRONG = 100 / TOP;

const TURN = 2 * Math.PI;
const rad = (deg) => deg * TURN / 360;
const round = (r, deg, z) => [r * Math.cos(rad(deg)), r * Math.sin(rad(deg)), z];
const arc = (r, from, to, steps) => Array.from({length: steps + 1}, (_, i) => round(r, from + (to - from) * i / steps,
    0).slice(0, 2));
const steps = (from, to, count) => Array.from({length: count + 1}, (_, i) => from + (to - from) * i / count);

/**
 * The hole of a stator sheet, with its slots; against the clock.
 *
 * @param {number} pairs
 * @returns {Array}
 */
const bore = (pairs) => {
    const all = slots(pairs);
    const edge = Math.asin(SLOT.half / INNER) * 360 / TURN;
    return all.flatMap(({at}) => {
        const [c, s] = [Math.cos(rad(at)), Math.sin(rad(at))];
        const deep = (side) => [SLOT.to * c - side * SLOT.half * s, SLOT.to * s + side * SLOT.half * c];
        return [deep(-1), deep(1), ...arc(INNER, at + edge, at + 360 / all.length - edge, Math.ceil(72 / all.length))];
    });
};

/**
 * One coil of the stator: through a slot, round outside the rotor's path to its partner, and back.
 *
 * @param {number} from Where its first side is (degrees).
 * @param {number} wide How far on its other side is (degrees).
 * @param {number} layer The phases' ends lie one before the other.
 * @returns {Array}
 */
const coil = (from, wide, layer) => {
    const out = [FRONT, BACK].map((z, i) => z + (i ? -1 : 1) * (0.026 + 0.029 * layer));
    const ends = steps(from, from + wide, Math.ceil(wide / 7.5));
    const [bend, near] = [0.012, WIRE.at + 0.02];
    const side = (deg, back) => {
        const list = [round(near, deg, out[1]), round(WIRE.at, deg, out[1] + bend), ...steps(out[1] + 2 * bend,
            out[0] - 2 * bend, 6)
            .map((z) => round(WIRE.at, deg, z)), round(WIRE.at, deg, out[0] - bend), round(near, deg, out[0])];
        return back ? list.reverse() : list;
    };
    return [...side(from, false), ...ends.map((deg) => round(WIRE.ends, deg, out[0])), ...side(from + wide, true),
        ...ends.map((deg) => round(WIRE.ends, deg, out[1])).reverse()];
};

/**
 * Heights moved apart where they are too close, in the same order.
 *
 * @param {number[]} heights
 * @param {number} least How far apart they are at least.
 * @returns {number[]}
 */
export const apart = (heights, least) => {
    const order = heights.map((_, i) => i).sort((a, b) => heights[a] - heights[b] || a - b);
    const [low, middle, high] = order.map((i) => heights[i]);
    const gaps = [Math.max(least, middle - low), Math.max(least, high - middle)];
    // The middle one gives way to both sides.
    const at = middle + (Math.max(0, least - (middle - low)) - Math.max(0, least - (high - middle))) / 2;
    const placed = [];
    order.forEach((i, k) => {
        placed[i] = at + [-gaps[0], 0, gaps[1]][k];
    });
    return placed;
};

/**
 * What the rotor is made of, with so many pairs of poles.
 *
 * @param {Object} shape The kit's shapes.
 * @param {number} pairs
 * @returns {Object} {iron, faces: [north, south], wires}: lists of shapes
 */
const rotorOf = (shape, pairs) => {
    const [front, back] = [FRONT - 0.01, BACK + 0.01];
    const block = (outline, more = 0) => shape.plate(outline, front - back + 2 * more, {at: [0, 0, back - more]});
    const ring = (r, to, a, b) => [...arc(to, a, b, Math.ceil((b - a) / 5)), ...arc(r, b, a, Math.ceil((b - a) / 5))];
    const poles = Array.from({length: 2 * pairs}, (_, i) => i * 180 / pairs);
    const loop = (list) => shape.tube(list, 0.0075, {sides: 8, steps: list.length * 5, closed: true});
    if (pairs === 1) {
        // Smooth: the coils lie in slots on both sides of the pole faces.
        const turns = [57, 68, 79];
        const teeth = [[50, 53.5], [60.5, 64.5], [71.5, 75.5], [82.5, 97.5], [104.5, 108.5], [115.5, 119.5], [126.5, 130]];
        return {
            iron: [block(arc(0.215, 0, 360, 72).slice(1)), ...[0, 180].flatMap((side) => teeth.map(([a, b]) => block(ring(0.21,
                ROTOR, a + side,
                b + side))))],
            faces: poles.map((at) => [block(ring(0.21, ROTOR, at - 50, at + 50), 0.0015)]),
            wires: poles.flatMap((at) => turns.map((far, k) => {
                const z = [front + 0.012 + 0.017 * k, back - 0.012 - 0.017 * k];
                const over = steps(at - far, at + far, 18);
                return loop([...over.map((deg) => round(0.236, deg, z[0])), ...steps(front, back, 5).map((x) => round(0.236,
                    at + far, x)),
                    ...over.reverse().map((deg) => round(0.236, deg, z[1])), ...steps(back, front, 5).map((x) => round(0.236,
                        at - far, x))]);
            })),
        };
    }
    // Poles that stick out, each with its own coil round it.
    const [half, shoe, hub] = pairs === 2 ? [0.052, 30, 0.115] : [0.036, 20, 0.125];
    const turned = (list, deg) => list.map(([x, y, z]) => {
        const [c, s] = [Math.cos(rad(deg)), Math.sin(rad(deg))];
        return z === undefined ? [x * c - y * s, x * s + y * c] : [x * c - y * s, x * s + y * c, z];
    });
    const inner = 0.212;
    return {
        iron: [block(arc(hub, 0, 360, 48).slice(1))],
        faces: poles.map((at) => [block(turned([[hub - 0.02, -half], [inner, -half], [inner, -inner * Math.sin(rad(shoe))],
            ...arc(ROTOR, -shoe, shoe, 10), [inner, inner * Math.sin(rad(shoe))], [inner, half], [hub - 0.02, half]], at),
                0.0015)]),
        wires: poles.flatMap((at) => [0.142, 0.16, 0.178, 0.196].map((x) => {
            const [w, a, b] = [half + 0.011, front + 0.013, back - 0.013];
            return loop(turned([...steps(-w + 0.012, w - 0.012, 4).map((y) => [x, y, a]), ...steps(a - 0.012, b + 0.012,
                6).map((z) => [x, w, z]),
                ...steps(w - 0.012, -w + 0.012, 4).map((y) => [x, y, b]), ...steps(b + 0.012, a - 0.012, 6).map((z) => [x, -w,
                    z])], at));
        })),
    };
};

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written on the diagrams: angle, voltage, toward, away.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    const own = [];
    const written = [];
    const node = (id, at, ...inside) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inside);
        nodes[id].position.set(...at);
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
    const write = (texts, size, into, colours) => {
        const made = labels(THREE, texts, size, colours);
        written.push(made);
        if (made.mesh) {
            into.add(made.mesh);
        }
        return made;
    };
    const lying = [Math.PI / 2, 0, 0];

    // Once for each number of poles: the stator, its three windings, the rotor and its winding.
    const phases = ['windinga', 'windingb', 'windingc'];
    const sets = [1, 2, 3].map((pairs) => {
        const list = slots(pairs);
        const [stator, rotor, wires] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
        stator.add(kit.mesh(shape.plate(arc(OUTER, 0, 360, 96).slice(1), FRONT - BACK, {holes: [bore(pairs).reverse()], at: [0,
            0, BACK]}),
            metal(COLOURS.iron, 0.6)));
        // Beside each slot its name, in its winding's colour.
        const rims = [0, 1,
            2].map((phase) => plain(kit.piece(list.filter((s) => s.phase === phase).map(({at}) => shape.pipe(0.0215, 0.0265, 0.004,
            round(0.42, at, FRONT + 0.003), lying, 24)), kit.paint(COLOURS.phases[phase], {light: true}))));
        stator.add(...rims, plain(kit.piece(list.map(({at}) => shape.rod(0.0215, 0.004, round(0.42, at, FRONT + 0.003), lying,
            {sides: 24})),
            kit.paint(COLOURS.dark))));
        const names = write(list.map((s) => slotName(s).replace('\'', '′')), 0.042, stator);
        list.forEach(({at}, i) => names.put(i, round(0.42, at, FRONT + 0.007)));
        const windings = phases.map((_, phase) => kit.piece(list.filter((s) => s.phase === phase && s.start).map(({at}) =>
            // The other side is behind it: the coil's axis lies between them.
            shape.tube(coil(at - 180 / pairs, 180 / pairs, phase), WIRE.thick, {sides: 10, steps: 180, closed: true})),
        kit.paint(COLOURS.phases[phase], {rough: 0.4})));
        const parts = rotorOf(shape, pairs);
        rotor.add(kit.piece(parts.iron, metal(COLOURS.rotor, 0.6)), ...[COLOURS.north, COLOURS.south].map((colour,
            south) => kit.piece(parts.faces
            .filter((_, i) => i % 2 === south).flat(), kit.paint(colour, {rough: 0.5}))));
        wires.add(kit.piece(parts.wires, metal(COLOURS.copper, 0.35)));
        return {pairs, list, groups: {stator, windinga: windings[0], windingb: windings[1], windingc: windings[2], rotor,
            fieldcoil: wires}};
    });
    ['stator', ...phases, 'rotor', 'fieldcoil'].forEach((id) => node(id, AXLE, ...sets.map((set) => set.groups[id])));

    node('shaft', AXLE, kit.mesh(shape.rod(SHAFT, 0.86, [0, 0, -0.21], lying), metal(COLOURS.steel, 0.3)),
        // A mark, to see it turn from behind too.
        kit.mesh(shape.box(0.012, 0.006, 0.09, [0, SHAFT, -0.58]), kit.paint(COLOURS.dark)));
    const places = [-0.37, -0.45];
    node('sliprings', AXLE, kit.piece(places.map((z) => shape.pipe(SHAFT + 0.008, 0.062, 0.035, [0, 0, z], lying)),
        metal(COLOURS.brass, 0.25)),
        kit.mesh(shape.pipe(SHAFT, SHAFT + 0.008, 0.14, [0, 0, -0.41], lying), kit.paint(COLOURS.carbon)));
    node('brushes', AXLE, kit.piece(places.map((z) => shape.box(0.03, 0.05, 0.024, [0, 0.087, z])), kit.paint(COLOURS.carbon)),
        kit.piece(places.flatMap((z) => [shape.box(0.04, 0.03, 0.03, [0, 0.122, z]), shape.box(0.17, 0.012, 0.012, [0.085, 0.13,
            z]),
            shape.box(0.012, 0.136 + AXLE[1] - 0.04, 0.012, [0.17, (0.136 - AXLE[1] + 0.04) / 2, z])]), metal(COLOURS.brass,
                0.35)));

    const LEG = {from: SHAFT + 0.01, to: (AXLE[1] - 0.035) / Math.sin(rad(60))};
    // The stand: two feet for the stator, bearings for the shaft.
    free(kit.piece([shape.box(1.08, 0.04, 0.98, [AXLE[0], 0.02, -0.06]),
        ...[-1, 1].map((side) => shape.box(0.2, 0.3, 0.26, [AXLE[0] + side * 0.29, 0.19, AXLE[2] + (FRONT + BACK) / 2])),
        shape.box(0.07, AXLE[1] - 0.085, 0.022, [AXLE[0], (AXLE[1] - SHAFT) / 2, AXLE[2] - 0.53]),
        // In front two thin legs, which hide no slot's name whatever the number of poles.
        ...[240, 300].map((deg) => shape.box(LEG.to - LEG.from, 0.012, 0.016,
            round((LEG.from + LEG.to) / 2, deg, AXLE[2] + 0.2).map((x, i) => x + (i < 2 ? AXLE[i] : 0)), [0, 0, rad(deg)])),
        ...[-0.53, 0.2].map((z) => shape.pipe(SHAFT, SHAFT + 0.016, 0.022, [AXLE[0], AXLE[1], AXLE[2] + z], lying))],
    kit.paint(COLOURS.base, {rough: 0.7})));

    // The rotor's field: an arrow on each pole's front, out of a north pole and into a south pole, and its letter.
    const pointer = shape.lathe([[0, 0], [0.006, 0], [0.006, 0.045], [0.016, 0.045], [0, 0.075]], null, null, {sides: 12,
        sharp: true});
    const field = free(kit.swarm(6, pointer, kit.paint(COLOURS.field, {light: true})));
    const letters = write(['N', 'S', 'N', 'S', 'N', 'S'], 0.055, parent);
    if (letters.mesh) {
        own.push(letters.mesh);
    }
    const [matrix, turned, size, up] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Vector3(0, 1,
        0)];

    // The current in each wire, as one sees it from the front: a dot toward the viewer, a cross away.
    const circle = () => shape.pipe(0.0155, 0.019, 0.004, null, lying, 24);
    const signs = [[circle(), shape.rod(0.0065, 0.004, null, lying, {sides: 16})], [circle(), ...[1,
        -1].map((k) => shape.box(0.032, 0.0045, 0.004,
        null, [0, 0, k * TURN / 8]))]];
    const paper = kit.paint(COLOURS.sign, {light: true});
    const [toward, away] = signs.map((list) => free(kit.swarm(18, kit.piece(list, paper).geometry, paper)));

    // The diagrams: three turning arrows, and beside them, equally high, the voltages during one turn.
    const TALL = 0.8;
    const LARGE = 1.35;
    const volts = [-300, -200, -100, 0, 100, 200, 300];
    // A little room above the highest peak, for the arrow's letter.
    const FULL = 1.12 * TOP;
    const high = (x) => (x / FULL + 1) / 2;
    const marks = volts.map((x) => [high(x), String(x).replace('-', '−')]);
    const boards = {
        phasors: createDiagram(THREE, kit, {wide: 0.76, tall: TALL, large: LARGE, across: {}, up: {word: words.voltage, marks}}),
        curves: createDiagram(THREE, kit, {wide: 0.76, tall: TALL, large: LARGE, across: {word: words.angle, marks: [0, 90, 180,
            270, 360]
            .map((deg) => [deg / 360, `${deg}°`])}, up: {marks}}),
    };
    node('phasors', [0.01, 1.15, -0.2], boards.phasors.group);
    node('curves', [0.95, 1.15, -0.2], boards.curves.group);
    free(kit.piece([0.01, 0.95].flatMap((x) => [shape.rod(0.012, 0.72, [x, 0.36, -0.215]), shape.rod(0.12, 0.02, [x, 0.01,
        -0.215])]),
        kit.paint(COLOURS.base, {rough: 0.7})));
    Object.values(boards).forEach((board) => {
        board.dot(null);
        const [[from, y], [to]] = [board.spot(0, 0.5), board.spot(1, 0.5)];
        board.group.add(plain(kit.mesh(shape.box(to - from, 0.002, 0.002, [(from + to) / 2, y, 0]), kit.paint(COLOURS.zero,
            {light: true}))));
    });
    const POINTS = 181;
    const HAND = 0.005;
    const lines = COLOURS.phases.map((colour) => boards.curves.live(POINTS, colour, 0.0075));
    const hands = COLOURS.phases.map((colour) => plain(kit.arrow(kit.paint(colour, {light: true}), HAND)));
    boards.phasors.group.add(...hands);
    const now = plain(kit.swarm(3, shape.ball(0.015, null, 16), kit.paint(0xffffff, {light: true})));
    boards.curves.group.add(now);
    // Behind each letter on the curves a small plate, so that no curve runs through it.
    const backs = plain(kit.swarm(3, shape.box(0.036, 0.044, 0.001), kit.paint(COLOURS.dark, {light: true})));
    boards.curves.group.add(backs);
    const tips = [boards.phasors, boards.curves].map((board) => write(['A', 'B', 'C'], 0.055, board.group,
        COLOURS.phases));

    // What the signs mean.
    const key = new THREE.Group();
    key.position.set(0.95, 0.56, -0.19);
    key.scale.set(1.35, 1.35, 1);
    key.add(kit.mesh(shape.box(0.56, 0.13, 0.008, [0, 0, -0.008]), kit.paint(COLOURS.dark, {rough: 0.9})),
        kit.mesh(shape.box(0.56, 0.13, 0.003, [0, 0, -0.0135]), kit.paint(0x8a939b, {rough: 0.9})),
        kit.piece(signs.flatMap((_, i) => [shape.pipe(0.0155, 0.019, 0.004, [-0.24, 0.03 - 0.06 * i, 0], lying, 24),
            ...(i ? [1, -1].map((k) => shape.box(0.032, 0.0045, 0.004, [-0.24, -0.03, 0], [0, 0, k * TURN / 8]))
                : [shape.rod(0.0065, 0.004, [-0.24, 0.03, 0], lying, {sides: 16})])]), paper));
    const told = sheet(THREE, 0.44, 0.13, ['toward', 'away'].filter((id) => words[id])
        .map((id, i) => ({text: words[id], at: [0, 0.03 - 0.06 * i], size: 0.026})));
    if (told) {
        told.position.set(0.04, 0, 0.003);
        key.add(told);
    }
    free(key);

    return {
        nodes,
        tags: {
            // Not all at once: the letters at the slots name the windings, and every part has its card.
            stator: {at: [-1.42, 1.34, 0.3], to: [-0.31, 0.36, FRONT]}, windinga: {at: [-1, 1.4, 0.35], to: [0, WIRE.at, FRONT]},
            rotor: {at: [-0.46, 0.95, 0.4], to: [0.06, 0.02, FRONT]}, fieldcoil: {at: [-1.52, 0.9, 0.4], to: [0.236, 0, FRONT]},
            sliprings: {at: [-0.6, 1.42, -0.4], to: [0.06, 0, -0.41]},
            phasors: {at: [0.01, 1.7, -0.18], to: [0, 0.47, 0]}, curves: {at: [0.95, 1.7, -0.18], to: [0, 0.47, 0]},
        },
        draw(s, v) {
            sets.forEach((set, i) => Object.values(set.groups).forEach((group) => {
                group.visible = i === v.poles;
            }));
            ['rotor', 'fieldcoil', 'shaft'].forEach((id) => {
                nodes[id].rotation.z = rad(s.rotor);
            });
            // The coil's name goes with its end that is farthest to the left.
            const ends = Array.from({length: 2 * s.pairs}, (_, i) => i * 180 / s.pairs);
            const left = ends.reduce((a, b) => (Math.cos(rad(b + s.rotor)) < Math.cos(rad(a + s.rotor)) ? b : a));
            this.tags.fieldcoil.to = round(...(s.pairs === 1 ? [0.236, left, 0.163] : [0.17, left, 0.131]));
            const face = AXLE[2] + FRONT + (s.pairs === 1 ? 0.05 : 0.025);
            const place = ([x, y]) => [AXLE[0] + x, AXLE[1] + y, face];
            // The arrows are as thick as the field is strong.
            const strong = 0.5 + v.field / 200;
            s.poles.forEach(({at, north}, i) => {
                const [x, y] = round(1, at, 0);
                turned.setFromUnitVectors(up, new THREE.Vector3(x, y, 0).multiplyScalar(north ? 1 : -1));
                matrix.compose(new THREE.Vector3(...place(round(north ? 0.075 : 0.15, at, 0))), turned, size.set(strong, 1,
                    strong));
                field.setMatrixAt(i, matrix);
                letters.put(i, place(round(0.19, at, 0)));
            });
            field.instanceMatrix.needsUpdate = true;
            field.shown(s.poles.length);
            for (let i = s.poles.length; i < 6; i++) {
                // Those that aren't needed are put behind the stand's foot.
                letters.put(i, [AXLE[0], 0.02, -0.06]);
            }

            // Above 0 the current comes toward the viewer in a coil's start side, and goes away in the other.
            const count = [0, 0];
            sets[v.poles].list.forEach(({phase, start, at}) => {
                const flows = s.current[phase] * (start ? 1 : -1) * STRONG;
                if (Math.abs(flows) > 0.01) {
                    const kind = flows > 0 ? 0 : 1;
                    const [x, y] = round(0.476, at, 0);
                    [toward, away][kind].put(count[kind]++, AXLE[0] + x, AXLE[1] + y, AXLE[2] + FRONT + 0.004,
                        0.45 + 0.75 * Math.abs(flows));
                }
            });
            toward.shown(count[0]);
            away.shown(count[1]);

            const list = Array.from({length: POINTS}, (_, i) => during(i / (POINTS - 1), v));
            lines.forEach((line, phase) => line.set(list.map((e, i) => [i / (POINTS - 1), high(e[phase])])));
            const middle = boards.phasors.spot(0.5, 0.5);
            const long = Math.max(...list.map((e) => Math.abs(e[0]))) / FULL * (boards.phasors.spot(0,
                1)[1] - boards.phasors.spot(0, 0)[1]) / 2;
            // Beside the dots their letters, the higher voltage's higher.
            const beside = apart(s.voltage.map((e) => boards.curves.spot(0, high(e))[1]), 0.048);
            arrows(s.turned, v).forEach((deg, phase) => {
                const [x, y] = round(1, deg, 0);
                const z = 0.004 + 0.003 * phase;
                hands[phase].set([middle[0], middle[1], z], [middle[0] + x * long, middle[1] + y * long, z]);
                // A short one is thinner, so that its head is never more than 40 % of it and one sees where it points.
                const part = Math.min(1, long / (HAND * 6 / 0.4));
                const [shaft, head] = hands[phase].children;
                shaft.scale.set(part, long - HAND * 6 * part, part);
                head.scale.setScalar(part);
                tips[0].put(phase, [middle[0] + x * (long + 0.036), middle[1] + y * (long + 0.036), 0.012]);
                const [a, b] = boards.curves.spot(s.turned, high(s.voltage[phase]));
                now.put(phase, a, b, 0.006, 1, COLOURS.phases[phase]);
                const aside = a + (s.turned > 0.9 ? -0.04 : 0.04);
                tips[1].put(phase, [aside, beside[phase], 0.02]);
                backs.put(phase, aside, beside[phase], 0.017);
            });
        },
        dispose() {
            Object.values(boards).forEach((b) => b.dispose());
            written.forEach((one) => one.dispose());
            if (told) {
                told.userData.release();
            }
            Object.values(nodes).concat(own).forEach((o) => parent.remove(o));
        },
    };
};
