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
 * The picture of the refrigerator, seen from the back, one side of the cabinet left off.
 *
 * Sizes and places are choices (dev-docs phenomena/facts/07-refrigerator.md, Geometry): in metres, as large as a real one.
 *
 * @module     vrroomsim_phenomena/refrigerator/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram, labels, sheet} from 'vrroomsim_phenomena/diagram';
import {PARTS, PRESSING, SCALES, STARTS, chart, drains, place, shade} from 'vrroomsim_phenomena/refrigerator/model';

/** The cabinet: from its closed side to the open one, from the door to the back, its walls, the freezer's floor. */
const BOX = {left: -0.7, right: -0.1, front: -0.12, back: 0.48, low: 0.38, top: 1.74, wall: 0.045, floor: 1.22};

/** In the back wall a window, through which one sees the evaporator; and in the freezer's floor two slots for the air. */
const WINDOW = {left: -0.655, right: -0.17, low: 1.28, high: 1.695};
const SLOTS = [[-0.075, -0.015], [0.345, 0.405]];

/** So far to the right it all is built. */
const ASIDE = 0.8;

/** Pipes on the back stand off from it. */
const OUT = BOX.back + 0.05;
const COIL = {right: -0.29, wide: 0.22, low: 1.355, step: 0.05, z: 0.36};
const RIGHT = BOX.right - 0.03;

/** Radii of the pipes as drawn. */
export const PIPES = {compressor: 0.011, condenser: 0.011, drier: 0.011, capillary: 0.004, evaporator: 0.011, suction: 0.012};

/** An arrow is so many watts. */
export const ARROW = 20;

/** Bodies of refrigerant in the loop. */
const BODIES = 460;

const COLOURS = {
    skin: 0xe9ecef, foam: 0xf0d59a, shelf: 0xb8d6e2, shell: 0x202327, wire: 0x4a5058, back: 0x272d34, rack: 0x9aa4ae,
        copper: 0xc9783f,
    low: 0x2460e6, middle: 0xc9c3b8, high: 0xe0301c, heat: 0xff8a2a, mark: 0xffd23f, air: 0x128a84, dark: 0x1d232a, milk: 0xf6f7f8,
        blue: 0x4a86c5,
    apple: 0xc23b34, green: 0x4f9a56, ice: 0xa9cfe4,
};

/**
 * A pipe laid to and fro, with round bends.
 *
 * @param {number} rows
 * @param {Function} at (across, row) to a place; across from 0 to 1, rows may be in between
 * @returns {Array}
 */
const zigzag = (rows, at) => Array.from({length: rows}, (_, i) => {
    const [from, to] = i % 2 ? [1, 0] : [0, 1];
    const bend = i < rows - 1 ? [at(to + (to ? 0.055 : -0.055), i + 0.25), at(to + (to ? 0.075 : -0.075), i + 0.5),
        at(to + (to ? 0.055 : -0.055), i + 0.75)] : [];
    return [0, 0.25, 0.5, 0.75, 1].map((k) => at(from + (to - from) * k, i)).concat(bend);
}).flat();

/**
 * The way of the refrigerant through each part. Each begins where the one before ends, and the last ends where the
 * first begins.
 */
export const WAYS = (() => {
    const pump = [-0.46, 0.17, 0.37];
    const ways = {
        compressor: [pump, [-0.5, 0.12, 0.37], [-0.55, 0.17, 0.37], [-0.55, 0.24, 0.37], [-0.55, 0.3, 0.37], [-0.56, 0.35, 0.42],
            [-0.64, 0.38, 0.51], [-0.672, 0.45, OUT], [-0.672, 0.7, OUT], [-0.672, 0.95, OUT], [-0.672, 1.11, OUT],
            [-0.655, 1.165, OUT], [-0.62, 1.18, OUT]],
        condenser: [[-0.62, 1.18, OUT], ...zigzag(9, (across, line) => [-0.585 + 0.4 * across, 1.18 - 0.0685 * line, OUT]),
            [-0.165, 0.625, OUT], [-0.155, 0.6, OUT], [-0.155, 0.56, OUT]],
        drier: [[-0.155, 0.56, OUT], [-0.155, 0.51, OUT], [-0.155, 0.46, OUT]],
        capillary: [[-0.155, 0.46, OUT], [-0.155, 0.43, OUT], ...Array.from({length: 33}, (_,
            i) => [-0.185 + 0.03 * Math.cos(i * Math.PI / 4),
            0.4 - 0.0022 * i, OUT + 0.03 * Math.sin(i * Math.PI / 4)]), [RIGHT - 0.0175, 0.36, OUT], [RIGHT - 0.0175, 0.45, OUT],
        [RIGHT - 0.0175, 0.9, OUT], [RIGHT - 0.0175, 1.29, OUT], [RIGHT - 0.0175, COIL.low, OUT - 0.03],
        [RIGHT - 0.0175, COIL.low, 0.4], [-0.2, COIL.low, 0.365], [COIL.right, COIL.low, COIL.z]],
        evaporator: [[COIL.right, COIL.low, COIL.z], ...zigzag(6, (across,
            line) => [COIL.right - 0.01 - (COIL.wide - 0.02) * across,
            COIL.low + COIL.step * line, COIL.z]).slice(1, -1), [COIL.right, COIL.low + 5 * COIL.step, COIL.z]],
        suction: [[COIL.right, COIL.low + 5 * COIL.step, COIL.z], [-0.2, COIL.low + 5 * COIL.step, 0.365],
            [RIGHT, 1.605, 0.4], [RIGHT, 1.605, OUT - 0.03],
            [RIGHT, 1.57, OUT], [RIGHT, 1.4, OUT], [RIGHT, 0.9, OUT], [RIGHT, 0.45, OUT], [RIGHT, 0.26, OUT],
            [RIGHT - 0.02, 0.2, OUT - 0.02], [RIGHT - 0.08, 0.17, 0.44], [-0.3, 0.17, 0.38], [-0.4, 0.17, 0.37], pump],
    };
    return ways;
})();

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] The diagram's axes and the scale of colour: enthalpy, pressure, temperature; and what the
 *     bodies are: liquid, vapour, marked.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    // The cabinet stands on the right, its open side free; the diagram on the left.
    const stage = new THREE.Group();
    stage.position.x = ASIDE;
    parent.add(stage);
    const node = (id, ...inside) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inside);
        stage.add(nodes[id]);
        return nodes[id];
    };
    const free = (object) => {
        object.traverse((o) => {
            o.userData.plain = true;
        });
        stage.add(object);
        return object;
    };
    // A box from corner to corner.
    const block = (a, b) => shape.box(...a.map((x, i) => Math.abs(b[i] - x)), a.map((x, i) => (x + b[i]) / 2));

    // The cabinet: closed on the left, above and below, and at the back but for a window; its cut walls show the insulation.
    const {left, right, front, back, low, top, wall, floor} = BOX;
    const cut = right + 0.0015;
    const between = [front, ...SLOTS.flat(), back - wall];
    const floors = [0, 2, 4].map((i) => [[left + wall, floor, between[i]], [right, floor + wall, between[i + 1]]]);
    const walls = [[[left, low, back - wall], [right, WINDOW.low, back]], [[left, WINDOW.high, back - wall], [right, top, back]],
        [[left, WINDOW.low, back - wall], [WINDOW.left, WINDOW.high, back]],
        [[WINDOW.right, WINDOW.low, back - wall], [right, WINDOW.high, back]], ...floors, [[left, low, front], [left + wall, top,
            back - wall]],
        [[left + wall, top - wall, front], [right, top, back - wall]], [[left + wall, low, front], [right, low + wall,
            back - wall]],
        [[left, 0.02, front], [right, low, front + 0.03]],
        [[left, 0.02, front + 0.03], [left + 0.03, low, back]]];
    const faces = [[[right, low, back - wall], [cut, top, back]], [[right, top - wall, front], [cut, top, back - wall]],
        [[right, low, front], [cut, low + wall, back - wall]], ...floors.map(([a, b]) => [[right, floor, a[2]], [cut,
            floor + wall, b[2]]]),
        // Round the window.
        [[WINDOW.left, WINDOW.low, back - wall], [WINDOW.right, WINDOW.low + 0.0015, back]],
        [[WINDOW.left, WINDOW.high - 0.0015, back - wall], [WINDOW.right, WINDOW.high, back]],
        [[WINDOW.left, WINDOW.low, back - wall], [WINDOW.left + 0.0015, WINDOW.high, back]],
        [[WINDOW.right - 0.0015, WINDOW.low, back - wall], [WINDOW.right, WINDOW.high, back]]];
    const leaf = (from, to) => [[left, from, front - wall], [right, to, front - 0.004]];
    node('cabinet', kit.piece([...walls, leaf(floor + 0.025, top)].map((b) => block(...b)), kit.paint(COLOURS.skin, {rough: 0.5})),
        kit.piece([...faces, [[right, floor + 0.03, front - wall + 0.006], [cut, top - 0.005,
            front - 0.01]]].map((b) => block(...b)),
            kit.paint(COLOURS.foam, {rough: 0.9})),
        kit.piece([0.68, 0.95].map((y) => block([left + wall, y, front + 0.02], [right - 0.01, y + 0.008, back - wall - 0.02])),
            kit.paint(COLOURS.shelf, {clear: 0.5})),
        // The outside of the back.
        kit.piece([block([left + 0.002, low + 0.002, back], [right - 0.002, WINDOW.low - 0.004, back + 0.003])],
            kit.paint(COLOURS.back,
            {rough: 0.8})),
        // Something to keep cold.
        kit.piece([block([-0.56, 0.688, 0.12], [-0.48, 0.88, 0.2])], kit.paint(COLOURS.milk)),
        kit.piece([block([-0.561, 0.74, 0.119], [-0.479, 0.8, 0.201]), shape.rod(0.035, 0.09, [-0.3, 1.003, 0.1])],
            kit.paint(COLOURS.blue)),
        kit.piece([[-0.3, 0.12], [-0.22, 0.15], [-0.25, 0.06]].map(([x, z]) => shape.ball(0.036, [x, 0.724, z], 16)),
            kit.paint(COLOURS.apple)),
        kit.piece([shape.ball(0.075, [-0.45, 0.5, 0.12], 18), shape.rod(0.03, 0.14, [-0.45, 1.028, 0.14])],
            kit.paint(COLOURS.green)),
        kit.piece([block([-0.4, floor + wall, 0.02], [-0.22, floor + wall + 0.07, 0.16])], kit.paint(COLOURS.ice)));
    // The food space's door, on its hinge at the closed side.
    const door = node('door', kit.piece([shape.box(right - left, floor + 0.015 - low, wall - 0.004,
        [(right - left) / 2, (floor + 0.015 + low) / 2, -wall / 2])], kit.paint(COLOURS.skin, {rough: 0.5})),
    kit.piece([shape.box(0.02, 0.25, 0.02, [right - left - 0.06, 0.95, -wall - 0.008])], kit.paint(COLOURS.wire, {metal: 0.4})));
    door.position.set(left, 0, front);

    // The loop: pipes one can see into, with the refrigerant in them.
    // Of each pipe one sees the far wall, which has the colour of what flows there.
    const inside = new THREE.MeshBasicMaterial({vertexColors: true, side: THREE.BackSide});
    const pipes = [];
    const metal = kit.paint(COLOURS.wire, {metal: 0.5, rough: 0.5});
    const pipe = (id, steps) => {
        const sides = 10;
        const geometry = shape.tube(WAYS[id], PIPES[id] + 0.0015, {sides, steps});
        const colours = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
        geometry.setAttribute('color', colours);
        // Where on the way round each ring of the tube is.
        const part = PARTS.indexOf(id);
        pipes.push({colours, sides, ways: Array.from({length: steps + 1}, (_, i) => STARTS[part]
            + (STARTS[part + 1] - STARTS[part]) * Math.min(1 - 1e-6, Math.max(1e-6, i / steps)))});
        return kit.mesh(geometry, inside);
    };
    const line = new Map(PARTS.map((id) => [id, new THREE.CatmullRomCurve3(WAYS[id].map((p) => new THREE.Vector3(...p)))
        .getSpacedPoints(400)]));
    const shell = [[0, 0.055], [0.075, 0.06], [0.1, 0.085], [0.104, 0.15], [0.104, 0.175], [0.1, 0.24], [0.075, 0.27], [0, 0.278]];
    node('compressor', kit.mesh(shape.lathe(shell, [-0.5, 0, 0.36]), kit.paint(COLOURS.shell, {metal: 0.3, rough: 0.35})),
        kit.piece([shape.box(0.26, 0.012, 0.2, [-0.5, 0.05, 0.36]), ...[[-0.6, 0.28], [-0.4, 0.28], [-0.6, 0.44], [-0.4, 0.44]]
            .map(([x, z]) => shape.rod(0.014, 0.044, [x, 0.022, z]))], metal), pipe('compressor', 200));
    node('condenser', pipe('condenser', 560), kit.piece(Array.from({length: 17}, (_, i) => shape.box(0.0022, 0.62, 0.0022,
        [-0.585 + 0.4 * i / 16, 0.905, OUT + (i % 2 ? 0.0135 : -0.0135)])),
    kit.paint(COLOURS.rack, {metal: 0.3, rough: 0.5})));
    node('drier', kit.mesh(shape.lathe([[0, 0.462], [0.008, 0.465], [0.022, 0.482], [0.022, 0.538], [0.008, 0.555], [0, 0.558]],
        [-0.155, 0, OUT], null, {sides: 24}), kit.paint(COLOURS.copper, {metal: 0.5, rough: 0.35})));
    node('capillary', pipe('capillary', 520));
    node('evaporator', pipe('evaporator', 320), kit.piece(Array.from({length: 7}, (_, i) =>
        shape.box(0.0018, 0.3, 0.02, [COIL.right - 0.02 - 0.18 * i / 6, COIL.low + 2.5 * COIL.step, COIL.z - 0.013])),
        kit.paint(COLOURS.rack, {metal: 0.4,
            rough: 0.4})));
    node('suction', pipe('suction', 320));

    /**
     * Where a place on the way round is.
     *
     * @param {Object} spot What place() gives.
     * @returns {Object} THREE.Vector3, to be read at once
     */
    const reached = new THREE.Vector3();
    const where = (spot) => {
        const list = line.get(PARTS[spot.part]);
        const k = spot.along * (list.length - 1);
        const i = Math.min(list.length - 2, Math.floor(k));
        return reached.lerpVectors(list[i], list[i + 1], k - i);
    };
    const bodies = free(kit.swarm(BODIES, shape.ball(1, null, 10), kit.paint(0xffffff, {rough: 0.4})));
    // Spread evenly over the bodies, one after the other: how much vapour there may be for this one still to be a drop.
    const drops = Array.from({length: BODIES}, (_, i) => (i * 0.6180339887 + 0.5) % 1);
    const marked = free(kit.piece([shape.ball(0.017, null, 20), shape.pipe(0.026, 0.031, 0.006, null, [Math.PI / 2, 0, 0])],
        kit.paint(COLOURS.mark, {light: true})));
    const [cold, half, hot, tint] = [COLOURS.low, COLOURS.middle, COLOURS.high, 0].map((c) => new THREE.Color(c));
    const coloured = (k) => (k < 0.5 ? tint.lerpColors(cold, half, k * 2) : tint.lerpColors(half, hot, k * 2 - 1));

    // Heat: from the condenser to the room, from the cold space into the evaporator, and what comes in from the room. Each
    // whole arrow is so many watts, everywhere; the last one is as long as what is left.
    const pointer = (long, r) => shape.lathe([[0, 0], [r, 0], [r, long - 6 * r], [2.8 * r, long - 6 * r], [0, long]], null, null,
        {sides: 12, sharp: true});
    const warm = kit.paint(COLOURS.heat, {light: true});
    const up = new THREE.Vector3(0, 1, 0);
    const [matrix, turned, stretched] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3()];
    const point = (swarm, i, from, to, long = 1) => {
        turned.setFromUnitVectors(up, new THREE.Vector3(...to).normalize());
        swarm.setMatrixAt(i, matrix.compose(new THREE.Vector3(...from), turned, stretched.set(0.6 + 0.4 * long, long,
            0.6 + 0.4 * long)));
        swarm.instanceMatrix.needsUpdate = true;
    };
    const arrows = (places) => {
        const swarm = free(kit.swarm(places.length, pointer(0.1, 0.0065), warm));
        return (watts) => {
            const count = Math.min(places.length, Math.ceil(watts / ARROW - 0.03));
            places.slice(0, count).forEach(([from, to], i) => point(swarm, i, from, to, Math.min(1, watts / ARROW - i)));
            swarm.shown(count);
        };
    };
    // From the condenser's bends, in front of the pipe that comes from the compressor.
    const given = arrows([1.1, 1.02, 0.94, 0.86, 0.78, 0.7, 0.62].map((y) => [[-0.615, y, OUT + 0.022], [-0.88, 0.47, 0]]));
    const taken = arrows([0, 1, 2, 3, 4, 5].map((i) => [[WINDOW.left + 0.012, COIL.low + i * COIL.step, COIL.z],
        [1, 0, 0]]));
    // It comes through the door, aslant so that one sees them as arrows from in front and from behind, and through a wall.
    const slant = [-0.3, 0.62, 0.72];
    const leaking = arrows([[[-0.12, 0.8, front - 0.02], slant], [[left + wall + 0.004, 0.8, 0.12], [1, 0, 0]],
        ...[[-0.12, 1.07], [-0.3, 0.8], [-0.3, 1.07], [-0.12, 0.55]].map(([x, y]) => [[x, y, front - 0.02], slant])]);
    // The air a fan moves: down into the food space at the back, forward, and up again at the front.
    const air = free(kit.swarm(3, pointer(0.17, 0.0035), kit.paint(COLOURS.air, {light: true})));
    [[[-0.2, floor + 0.1, 0.375], [0, -1, 0]], [[-0.2, 1.1, 0.33], [0, 0, -1]], [[-0.2, floor - 0.07, -0.045], [0, 1, 0]]]
        .forEach(([from, to], i) => point(air, i, from, to));

    // The five numbered points: beside the loop, and in the diagram.
    const beside = {'1': [-0.33, 0.235, 0.42], '2': [-0.63, 0.31, 0.44], '3': [-0.21, 0.58, OUT],
        '4': [COIL.right, 1.308, COIL.z], '5': [COIL.right, 1.652, COIL.z]};
    // Each faces whoever looks, from any side.
    const numbers = Object.entries(beside).map(([id, at]) => [kit.plate(id), at]).filter(([plate]) => plate);
    numbers.forEach(([plate, at]) => free(plate).position.set(...at));
    const diagram = createDiagram(THREE, kit, {wide: 0.5, tall: 0.36,
        across: {word: words.enthalpy, marks: [200, 300, 400, 500, 600, 700].map((h) => [chart({h, pressure: 0})[0], String(h)])},
        up: {word: words.pressure, marks: [0, 2, 4, 6].map((pressure) => [chart({h: 200, pressure})[1], String(pressure)])}});
    const holder = node('chart', diagram.group);
    holder.position.set(-1.22, 1.45, 0.2);
    free(kit.piece([shape.rod(0.012, 1.22, [-1.22, 0.61, 0.186]), shape.rod(0.14, 0.02, [-1.22, 0.01, 0.186])], metal));
    const corners = labels(THREE, ['1', '2', '3', '4', '5'], 0.04);
    if (corners.mesh) {
        diagram.group.add(corners.mesh);
    }
    const aside = {'1': [0.05, 0], '2': [0.02, 0.018], '3': [-0.02, 0.018], '4': [0.04, 0.02], '5': [-0.012, 0.028]};
    const cycle = (points) => {
        diagram.only(points[3].h, () => {
            const [x, y] = chart(points[5]);
            // At point 5, on the way from 4 to 1, a small mark.
            // From 1 to 2 at one entropy, which is not a straight line.
            const pressing = PRESSING.filter(([pressure]) => pressure > points[1].pressure && pressure < points[2].pressure)
                .map(([pressure, , h]) => chart({pressure, h}));
            return [chart(points[1]), ...pressing, ...[2, 3, 4].map((id) => chart(points[id])), [x, y], [x, y + 0.03], [x, y],
                chart(points[1])];
        });
        Object.entries(aside).forEach(([id, [right, up]]) => {
            const [x, y] = diagram.spot(...chart(points[id]));
            corners.put(id - 1, [x + right, y + up, 0.006]);
        });
    };

    // What the colours and the bodies mean, on the same stand.
    const key = new THREE.Group();
    key.position.set(-1.22, 1.09, 0.2);
    const steps = 32;
    key.add(kit.mesh(shape.box(0.6, 0.19, 0.012, [0, 0, -0.012]), kit.paint(COLOURS.dark, {rough: 0.9})),
        kit.piece(Array.from({length: steps}, (_, i) => {
            const piece = shape.box(0.32 / steps, 0.024, 0.004, [(i + 0.5) / steps * 0.32 - 0.16, 0.02, 0]);
            const {r, g, b} = coloured((i + 0.5) / steps);
            piece.setAttribute('color',
                new THREE.BufferAttribute(new Float32Array(Array.from({length: piece.attributes.position.count},
                () => [r, g, b]).flat()), 3));
            return piece;
        }), kit.paint(0xffffff, {light: true, vertex: true})),
        kit.mesh(shape.box(0.003, 0.034, 0.005, [0, 0.02, 0]), kit.paint(COLOURS.dark)),
        kit.piece([shape.ball(0.0085, [-0.27, -0.055, 0.004], 14), shape.ball(0.0034, [-0.08, -0.055, 0.004], 10)],
            kit.paint(0xffffff, {light: true})),
        kit.piece([shape.ball(0.0085, [0.11, -0.055, 0.004], 16), shape.pipe(0.013, 0.0155, 0.003, [0.11, -0.055, 0.004],
            [Math.PI / 2, 0, 0], 24)], kit.paint(COLOURS.mark, {light: true})));
    const told = [['temperature', 'room', (x) => `${x} °C`.replace('-', '\u2212')], ['pressure', 'air',
        (x) => `${x.toFixed(1)} bar`]]
        .map(([id, middle, say]) => {
        const text = sheet(THREE, 0.6, 0.19, [[words[id], [0, 0.066], 0.026], [words[middle], [0, -0.01], 0.02],
            [say(SCALES[id][0]), [-0.225, 0.02], 0.022],
            [say(SCALES[id][1]), [0.225, 0.02], 0.022], [words.liquid, [-0.185, -0.055], 0.022], [words.vapour, [0.005, -0.055],
                0.022],
            [words.marked, [0.205, -0.055], 0.022]].filter(([word]) => word).map(([word, at, size]) => ({text: word, at, size})));
        if (text) {
            text.position.z = 0.004;
            key.add(text);
        }
        return {id, text};
    });
    free(key);

    let shown = '';

    return {
        nodes,
        tags: {
            cabinet: {at: [0.7, 1.84, 0.2], to: [-0.2, 1.74, 0.3]}, door: {at: [0.08, 1.1, -0.5], to: [0.55, 1.0, -0.03]},
            compressor: {at: [0.02, 0.12, 0.6], to: [-0.55, 0.18, 0.46]}, condenser: {at: [-0.1, 0.52, 0.6], to: [-0.585, 0.7,
                OUT]},
            drier: {at: [0.9, 0.55, 0.6], to: [-0.14, 0.51, OUT]}, capillary: {at: [0.92, 0.36, 0.6], to: [-0.16, 0.36, OUT]},
            evaporator: {at: [0.4, 1.76, 0.6], to: [-0.4, 1.605, COIL.z]}, suction: {at: [0.92, 0.95, 0.6], to: [RIGHT, 0.95,
                OUT]},
            chart: {at: [-0.42, 1.76, 0.21], to: [0, 0.23, 0]},
        },
        draw(s, v) {
            door.rotation.y = s.door ? 1.3 : 0;
            for (let i = 0; i < BODIES; i++) {
                const spot = place(drains((i / BODIES + s.flowed) % 1, s.drained), v.room, s.apart, s.on);
                const {x, y, z} = where(spot);
                const full = PIPES[PARTS[spot.part]];
                // Drops fill the pipe, dots of vapour do not.
                bodies.put(i, x, y, z, drops[i] >= spot.vapour ? full * 0.95 : full * 0.4);
            }
            // The pipes' colours change only with the room and as the pressures do.
            const looks = `${s.colour} ${v.room} ${s.apart} ${s.on}`;
            if (looks !== shown) {
                shown = looks;
                pipes.forEach(({colours, sides, ways}) => {
                    ways.forEach((way, i) => {
                        const {r, g, b} = coloured(shade(place(way, v.room, s.apart, s.on), s));
                        for (let k = 0; k <= sides; k++) {
                            colours.setXYZ(i * (sides + 1) + k, r, g, b);
                        }
                    });
                    colours.needsUpdate = true;
                });
            }
            marked.position.copy(where(s.marked));
            given(s.given);
            taken(s.cooling);
            leaking(s.leaks);
            // The fan runs with the compressor.
            air.visible = s.on;
            cycle(s.points);
            diagram.dot(...(s.on ? chart(s.marked) : [null, null]));
            told.forEach(({id, text}) => {
                if (text) {
                    text.visible = id === s.colour;
                }
            });
        },
        dispose() {
            corners.dispose();
            numbers.forEach(([{material}]) => {
                material.map.dispose();
                material.dispose();
            });
            told.forEach(({text}) => text && text.userData.release());
            diagram.dispose();
            inside.dispose();
            parent.remove(stage);
        },
    };
};
