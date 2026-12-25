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
/**
 * The picture of the four-cylinder engine: drawn from model.js, in mm, in a group that brings it to its size in the room.
 *
 * Seen from the side, its front (the belt, cylinder 1) to the left. What the fact sheet has no measure for is drawn plainly: the
 * distance between cylinders, valves, ports, the outside. Which side the intake is on is no fact either: here it is the visitor's.
 *
 * @module     vrroomsim_phenomena/engine/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram} from 'vrroomsim_phenomena/diagram';
import {EXAMPLE, SIZE, camOutline, pressure} from 'vrroomsim_phenomena/engine/model';

/** @var {number} Metres in the room for a millimetre of the engine: nearly three times its size. */
export const SCALE = 0.0029;

/** @var {number[]} Where the cylinders stand along the crankshaft (mm). */
export const ACROSS = [-135, -45, 45, 135];

/** @var {Object} Heights in the room (m): the crankshaft's axis. */
export const HIGH = {crank: 0.27};

/** @var {number} How far to the left of the exhibit's middle the engine stands (m): the pressure's curve is beside it. */
const ASIDE = 0.34;

/** @var {number} The pressure at the upper end of the curve's axis (bar). */
const MOST = 25;

/** @var {number} From the piston's pin to its crown, and to the end of its skirt (mm). */
const PISTON = {crown: 35, skirt: 25};

/** @var {number} Where the block ends and the head begins, over the crankshaft: a piston at the top is just there. */
const DECK = SIZE.crank + SIZE.rod + PISTON.crown;

/**
 * The chamber over the piston: a dome of such a height that its volume is the swept one divided by the compression ratio less one
 * (49.9 cm3); round: the radius of its sphere.
 */
const DOME = {high: 19.3, round: 49.06};

/** @var {Object} The cams: the radius where they don't push, their width, and how far from the valve's seat their axis is (mm). */
export const CAM = {base: 20, wide: 13, far: 105};

/** @var {Object} The valves: how far they lean, how far from the cylinder's middle, their radii (mm). */
const VALVE = {lean: 22 * Math.PI / 180, beside: 17, intake: 14.5, exhaust: 12.5};

/**
 * A valve's spring (mm): how far above the seat it stands on the head, how long it is while the valve is shut (up to the plate
 * at the valve's top), the coil's radius and the wire's.
 */
export const SPRING = {foot: 52, 'long': CAM.far - CAM.base - 7 - 52, wide: 8.5, wire: 1.3};

/** @var {number} Half the engine's length, without belt and flywheel (mm). */
const HALF = 183;

/** @var {number} The belt's wheel on the crankshaft; those on the camshafts are twice as large, so that they turn half as fast. */
const WHEEL = 25;

const COLOURS = {block: 0x8d98a5, head: 0xa9b2bc, rod: 0xe0c27a, crank: 0x6f7a86, piston: 0xdfe3e6, intake: 0x3f8fd0,
    exhaust: 0xa8704a, plug: 0xf1efe8, spark: 0xfff6c0, belt: 0x23272c, mark: 0x8a9199, spring: 0xd5dadf,
    fresh: 0x3d9be0, fire: 0xff7a1a, hot: 0x8a3f78, burnt: 0x77706a};

/** @var {Object} Which side of the engine: towards the visitor or away. */
const SIDE = {intake: 1, exhaust: -1};

const RAD = Math.PI / 180;

/** A plate drawn across the crankshaft: its outline [[to the back, up], ...] stands up, its thickness runs along the shaft. */
const ALONG = [0, Math.PI / 2, 0];

/** A rod or a pipe along the crankshaft. */
const LYING = [0, 0, Math.PI / 2];

const circle = (r, x = 0, y = 0, n = 32) => Array.from({length: n},
    (_, i) => [x + r * Math.cos(i / n * 2 * Math.PI), y + r * Math.sin(i / n * 2 * Math.PI)]);

/**
 * The outline of a band laid tightly round points.
 *
 * @param {number[][]} points
 * @returns {number[][]} Against the clock.
 */
const round = (points) => {
    const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list) => list.reduce((edge, p) => {
        const left = () => {
            const [a, b] = edge.slice(-2);
            return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9;
        };
        while (edge.length > 1 && !left()) {
            edge.pop();
        }
        edge.push(p);
        return edge;
    }, []).slice(0, -1);
    return half(sorted).concat(half(sorted.reverse()));
};

/**
 * The block with its four bores, open below, and the head with a dome over each.
 *
 * @param {Object} shape The kit's shapes.
 * @returns {Object} {block, head}: shapes
 */
const casing = (shape) => {
    const flat = [Math.PI / 2, 0, 0];
    const outline = [[-HALF, -58], [HALF, -58], [HALF, 58], [-HALF, 58]];
    const bores = ACROSS.map((x) => circle(SIZE.bore / 2, x, 0, 48).reverse());
    const foot = 72;
    const over = 26;
    // A plate that lies: its outline from above, its thickness down from `top`.
    const slab = (top, thick, holes) => shape.plate(outline, thick, {holes, at: [0, top, 0], turn: flat});
    const pan = [[-82, foot], [-82, -84], [82, -84], [82, foot], [72, foot], [72, -74], [-72, -74], [-72, foot]];
    // The crankcase is wider than the cylinders: a deck shuts it beside them, and leaves the rods their way.
    const deck = {holes: [[[-178, -50], [-178, 50], [178, 50], [178, -50]]], at: [0, foot + 3, 0], turn: flat};
    const end = [[-82, foot], [-82, -84], [82, -84], [82, foot]];
    // Walls between the cylinders carry the crankshaft's middle bearings (F23); a little inside the block's own faces.
    const wall = [[-80, foot + 2], [-80, -82], [80, -82], [80, foot + 2]];
    const dome = Array.from({length: 13}, (_, i) => {
        const r = SIZE.bore / 2 * i / 12;
        return [r, DOME.high - DOME.round + Math.sqrt(DOME.round ** 2 - r * r)];
    });
    dome[12][1] = 0;
    return {
        block: [slab(DECK, DECK - foot, bores),
            shape.plate([[1 - HALF, -83], [HALF - 1, -83], [HALF - 1, 83], [1 - HALF, 83]], 9, deck),
            shape.plate(pan, 2 * HALF - 20, {at: [-HALF + 10, 0, 0], turn: ALONG}),
            ...[-90, 0, 90].map((x) => shape.plate(wall, 14, {holes: [circle(26).reverse()], at: [x - 7, 0, 0], turn: ALONG})),
            ...[-HALF, HALF - 10].map((x) => shape.plate(end, 10, {holes: [circle(26).reverse()], at: [x, 0, 0], turn: ALONG}))],
        // (The pieces go into one another a little: two faces in the same place would flicker where the head is cut.)
        head: [slab(DECK + over, over, bores), slab(DECK + 62, 62 - over + 1.5),
            ...ACROSS.map((x) => shape.lathe([...dome, [SIZE.bore / 2 + 1, 0], [SIZE.bore / 2 + 1, over - 0.5], [0, over - 0.5]],
                [x, DECK, 0], null, {sharp: true}))],
    };
};

/**
 * The crankshaft: outer pins up, inner pins down (F6), a weight opposite each; the belt's wheel in front, the flywheel behind.
 *
 * @param {Object} shape The kit's shapes.
 * @returns {Object[]} Shapes
 */
const crankshaft = (shape) => {
    const list = [];
    const main = [-HALF - 24, ...ACROSS.flatMap((x) => [x - 24, x + 24]), HALF + 8];
    for (let i = 0; i < main.length; i += 2) {
        list.push(shape.rod(24, main[i + 1] - main[i], [(main[i] + main[i + 1]) / 2, 0, 0], LYING));
    }
    ACROSS.forEach((x, i) => {
        const up = i === 0 || i === 3 ? 1 : -1;
        list.push(shape.rod(21, 24, [x, up * SIZE.crank, 0], LYING));
        const web = round([...circle(27, 0, up * SIZE.crank), ...circle(60).filter(([, y]) => y * up < -22)]);
        [x - 24, x + 12].forEach((from) => list.push(shape.plate(web, 12, {at: [from, 0, 0], turn: ALONG})));
    });
    list.push(shape.plate(circle(70, 0, 0, 64), 18, {holes: circle(46, 0, 0, 6).map(([a, b]) => circle(10, a, b, 20).reverse()),
        at: [HALF + 6, 0, 0], turn: ALONG}));
    list.push(shape.plate(circle(WHEEL), 16, {holes: [circle(4, 0, 15, 16).reverse()], at: [-HALF - 22, 0, 0], turn: ALONG}));
    return list;
};

/**
 * How far a lobe's nose is turned from upright when the cycle begins, for the valve of a cylinder.
 *
 * @param {string} which intake or exhaust.
 * @param {number} behind How far the cylinder's cycle is behind the first one's (degrees).
 * @param {number} middle Where in the cylinder's cycle the valve is open widest (degrees).
 * @returns {number}
 */
const nose = (which, behind, middle) => Math.PI + SIDE[which] * VALVE.lean - (behind + middle) / 2 * RAD;

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent The exhibit's frame.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} options.words What is written on the curve's axes.
 * @returns {Object} {nodes, tags, moving (what a test looks at), draw(state), dispose()}
 */
export const create = (THREE, {parent, kit, words}) => {
    const {shape, paint} = kit;
    const engine = new THREE.Group();
    engine.scale.setScalar(SCALE);
    engine.position.set(-ASIDE, HIGH.crank, 0);
    parent.add(engine);
    const metal = (colour, rough = 0.4) => paint(colour, {metal: 0.5, rough});
    const {block, head} = casing(shape);
    const nodes = {block: kit.piece(block, metal(COLOURS.block, 0.6)), head: kit.piece(head, metal(COLOURS.head, 0.6)),
        crankshaft: kit.piece(crankshaft(shape), metal(COLOURS.crank)), rods: new THREE.Group(), gas: new THREE.Group(),
        plugs: new THREE.Group()};

    const edge = SIZE.bore / 2 - 0.4;
    const cup = shape.lathe([[0, 25], [32, 25], [32, -PISTON.skirt], [edge, -PISTON.skirt],
        ...[14, 20, 26].flatMap((y) => [[edge, y], [edge - 2.5, y], [edge - 2.5, y + 2], [edge, y + 2]]),
        [edge, PISTON.crown], [0, PISTON.crown]], null, null, {sharp: true});
    const beam = kit.piece([shape.pipe(21, 29, 22, null, LYING), shape.pipe(9, 15, 22, [0, SIZE.rod, 0], LYING),
        shape.box(12, SIZE.rod - 41, 20, [0, (SIZE.rod + 14) / 2, 0])], metal(COLOURS.rod));
    // The gas: from the piston's crown to the dome. Its lower end goes down with the piston (a key shape).
    const inside = SIZE.bore / 2 - 1;
    const body = shape.lathe([[0, 0], [inside, 0], ...Array.from({length: 9}, (_, i) => {
        const r = inside * (1 - i / 8);
        return [r, Math.max(0.5, DOME.high - DOME.round + Math.sqrt(DOME.round ** 2 - r * r) - 0.5)];
    })], null, null, {sharp: true});
    const low = body.attributes.position.clone();
    for (let i = 0; i < low.count; i++) {
        low.setY(i, low.getY(i) - (low.getY(i) < 0.1 ? SIZE.stroke : 0));
    }
    body.morphAttributes.position = [low];
    const own = [];
    const looks = (colour, how) => {
        own.push(paint(colour, how).clone());
        return own[own.length - 1];
    };
    const cylinders = ACROSS.map((x, i) => {
        const piston = nodes[`piston${i + 1}`] = kit.mesh(cup, metal(COLOURS.piston));
        const rod = i ? beam.clone() : beam;
        const gas = kit.mesh(body, looks(COLOURS.fresh, {clear: 0.5}), [x, DECK, 0]);
        const flame = kit.mesh(body, looks(COLOURS.fire, {clear: 0.75, light: true}), [x, DECK, 0]);
        flame.renderOrder = 1;
        nodes.rods.add(rod);
        nodes.gas.add(gas, flame);
        return {piston, rod, gas, flame};
    });

    // The valves of one side stand in a group that leans; a valve moves along its y.
    const seat = Math.sqrt(DOME.round ** 2 - VALVE.beside ** 2);
    const middle = DECK + DOME.high - DOME.round;
    const valves = {};
    const cams = {};
    const springs = {};
    const matrix = new THREE.Matrix4();
    const lobes = {};
    ['intake', 'exhaust'].forEach((which) => {
        const lean = VALVE.lean * SIDE[which];
        const r = VALVE[which];
        const group = nodes[`${which}valves`] = new THREE.Group();
        group.position.y = middle;
        group.rotation.x = lean;
        const top = CAM.far - CAM.base;
        const one = shape.lathe([[0, -2], [r, -2], [r, 0], [4, 9], [3, 12], [3, top - 6], [11, top - 6], [11, top], [0, top]],
        null, null, {sharp: true, sides: 24});
        valves[which] = kit.swarm(8, one, metal(COLOURS[which]));
        // A coil round each stem, from the head to the valve's top: it shuts the valve (F24). As long as while the valve is shut.
        const coil = shape.tube(Array.from({length: 61}, (_, i) => [SPRING.wide * Math.cos(i / 6 * Math.PI), i / 60 * SPRING.long,
            SPRING.wide * Math.sin(i / 6 * Math.PI)]), SPRING.wire, {sides: 6, steps: 90});
        springs[which] = kit.swarm(8, coil, metal(COLOURS.spring));
        group.add(valves[which], springs[which]);
        const shaft = new THREE.Group();
        const from = [-HALF - 24, HALF];
        const [open, shut] = which === 'intake' ? [355, 580] : [125, 365];
        lobes[which] = [0, 540, 180, 360].map((behind) => nose(which, behind, (open + shut) / 2));
        const outline = camOutline(which, CAM.base);
        shaft.add(kit.piece([shape.rod(11, from[1] - from[0], [(from[0] + from[1]) / 2, 0, 0], LYING),
            ...ACROSS.flatMap((x, i) => [-1, 1].map((k) => shape.plate(outline, CAM.wide, {turn: ALONG})
                .applyMatrix4(new THREE.Matrix4().makeRotationX(lobes[which][i]))
                .translate(x + k * VALVE.beside - CAM.wide / 2, 0, 0))),
            shape.plate(circle(2 * WHEEL, 0, 0, 48), 16, {holes: circle(33, 0, 0, 5).map(([a, b]) => circle(8, a, b, 20).reverse()),
                at: [-HALF - 22, 0, 0], turn: ALONG})], metal(COLOURS[which])));
        // Its bearings, on the head's back half, so that they stand when the head is cut open.
        const [axle, out] = [(seat + CAM.far) * Math.cos(lean), (seat + CAM.far) * Math.sin(lean)];
        const foot = DECK + 60 - middle - axle;
        const arm = round([...circle(17), [out, foot], [out + 14, foot]]);
        const holder = nodes[`${which}cam`] = new THREE.Group();
        holder.position.set(0, middle + axle, out);
        holder.add(shaft, kit.piece([-176, -90, 0, 90, 172].map((x) => shape.plate(arm, 8,
            {holes: [circle(11.3).reverse()], at: [x - 4, 0, 0], turn: ALONG})), metal(COLOURS.head, 0.6)));
        cams[which] = shaft;
    });

    // The spark plugs, and their sparks.
    nodes.plugs.add(kit.piece(ACROSS.flatMap((x) => [shape.rod(6, 60, [x, DECK + DOME.high + 28, 0]),
        shape.rod(10, 14, [x, DECK + 68, 0], null, {sides: 6}), shape.rod(1.5, 6, [x, DECK + DOME.high - 4, 0], null, {sides: 8})]),
    paint(COLOURS.plug, {rough: 0.3})));
    const sparks = kit.swarm(4, shape.ball(5, null, 12), paint(COLOURS.spark, {light: true}));
    nodes.plugs.add(sparks);

    // The belt round the three wheels, its teeth inside (F25), with marks outside that go along.
    const wheels = [[0, 0, WHEEL], ...['intakecam', 'exhaustcam'].map((id) => nodes[id])
        .map((o) => [-o.position.z, o.position.y, 2 * WHEEL])];
    const band = (more) => round(wheels.flatMap(([x, y, r]) => circle(r + more, x, y, 64)));
    nodes.belt = new THREE.Group();
    nodes.belt.add(kit.mesh(shape.plate(band(4), 14, {holes: [band(0.5).reverse()], at: [-HALF - 21, 0, 0], turn: ALONG}),
        paint(COLOURS.belt, {rough: 0.9})));
    const path = band(5);
    const ends = path.reduce((list, p, i) => {
        const next = path[(i + 1) % path.length];
        return list.concat(list[i] + Math.hypot(next[0] - p[0], next[1] - p[1]));
    }, [0]);
    const long = ends[path.length];
    const marks = Math.round(long / 26);
    const step = long / marks;
    // In one cycle the belt goes on by the crankshaft wheel's edge, twice round: made a whole number of marks.
    const steps = Math.round(4 * Math.PI * WHEEL / step);
    const lines = kit.swarm(marks, shape.box(14.4, 1.6, 1.6), paint(COLOURS.mark, {rough: 0.8}));
    const cogs = marks * 4;
    const teeth = kit.swarm(cogs, shape.box(13, 3, 3), paint(COLOURS.belt, {rough: 0.9}));
    nodes.belt.add(lines, teeth);
    // A place on the belt, so far along it and so far in from its outside.
    const onBelt = (far, deep) => {
        const s = (far % long + long) % long;
        const i = Math.max(1, ends.findIndex((end) => end >= s)) - 1;
        const [a, b] = [path[i], path[(i + 1) % path.length]];
        const side = ends[i + 1] - ends[i] || 1;
        const k = (s - ends[i]) / side;
        const [y, z] = [(b[1] - a[1]) / side, (b[0] - a[0]) / side];
        return [-HALF - 14, a[1] + (b[1] - a[1]) * k + z * deep, -(a[0] + (b[0] - a[0]) * k - y * deep)];
    };
    engine.add(...Object.values(nodes));

    // The pressure in the cylinder one follows, over its cycle with the top in the middle.
    const cycle = (a) => (a + 360) % 720 / 720;
    const board = createDiagram(THREE, kit, {wide: 0.54, tall: 0.4, large: 1.2, across: {word: words.angle, marks: []},
        up: {word: words.pressure, marks: [0, 10, 20].map((bar) => [bar / MOST, String(bar)])},
        notes: ['intake', 'compression', 'power', 'exhaust'].map((id, i) => [(i + 0.5) / 4, -0.07, words[id], 0.23])});
    board.curve(Array.from({length: 241}, (_, i) => [i / 240, pressure((i * 3 + 360) % 720) / MOST]));
    nodes.pressurecurve = new THREE.Group();
    nodes.pressurecurve.position.set(0.665, 1.25, 0.2);
    nodes.pressurecurve.add(board.group);
    parent.add(nodes.pressurecurve);

    const [fresh, hot, burnt] = [COLOURS.fresh, COLOURS.hot, COLOURS.burnt].map((c) => new THREE.Color(c));
    const up = middle + seat * Math.cos(VALVE.lean);
    let shown = null;
    const high = (y) => HIGH.crank + y * SCALE;
    return {
        nodes,

        tags: {
            piston1: {at: [-1.08, high(150), 0.2], to: [-39, 10, 0]}, belt: {at: [-1.08, high(70), 0], to: [-HALF - 14, 100, 50]},
            crankshaft: {at: [-1.08, high(0), 0.2], to: [-HALF - 24, 0, 8]},
            exhaustvalves: {at: [-1.1, high(DECK + 60), -0.1], to: [-135 - VALVE.beside, seat + 60, 0]},
            intakevalves: {at: [0.26, high(DECK + 26), 0.24], to: [135 + VALVE.beside, seat + 36, 3]},
            plugs: {at: [-ASIDE, high(396), 0], to: [-45, DECK + 75, 0]},
            intakecam: {at: [-ASIDE - 0.3, high(388), 0.2], to: [-90, 11, 0]},
            exhaustcam: {at: [-ASIDE + 0.27, high(388), -0.2], to: [90, 11, 0]},
            head: {at: [0.32, high(DECK - 6), 0.1], to: [HALF, DECK + 40, -20]},
            rods: {at: [0.32, high(70), 0.2], to: [135, 70, 10]}, block: {at: [0.32, high(-40), 0.1], to: [HALF, -50, -50]},
        },

        moving: {
            pins: ACROSS.map((x, i) => [x, (i === 0 || i === 3 ? 1 : -1) * SIZE.crank, 0]),
            rods: cylinders.map((c) => c.rod),
            cams: Object.fromEntries(['intake', 'exhaust'].map((which) => [which,
                (i) => cams[which].rotation.x + lobes[which][i] - VALVE.lean * SIDE[which]])),
            // From a piston's crown up to the lowest edge of a valve (mm).
            gap: (i) => Math.min(...['intake', 'exhaust'].map((which) => up - (shown.cylinders[i][which] + 2) * Math.cos(VALVE.lean)
                - VALVE[which] * Math.sin(VALVE.lean))) - (DECK - shown.cylinders[i].down),
        },

        draw(s, v) {
            shown = s;
            const known = v.speed === EXAMPLE.speed && v.advance === EXAMPLE.advance;
            const followed = s.cylinders[v.cylinder - 1].angle;
            board.group.visible = known;
            board.dot(cycle(followed), pressure(followed) / MOST);
            nodes.crankshaft.rotation.x = s.angle * RAD;
            cams.intake.rotation.x = cams.exhaust.rotation.x = s.cam * RAD;
            s.cylinders.forEach((c, i) => {
                const {piston, rod, gas, flame} = cylinders[i];
                const x = ACROSS[i];
                piston.position.set(x, DECK - PISTON.crown - c.down, 0);
                rod.position.set(x, SIZE.crank * Math.cos(c.angle * RAD), SIZE.crank * Math.sin(c.angle * RAD));
                rod.rotation.x = -Math.asin(SIZE.crank / SIZE.rod * Math.sin(c.angle * RAD));
                gas.morphTargetInfluences[0] = flame.morphTargetInfluences[0] = c.down / SIZE.stroke;
                // Fresh; burnt and hot, then cooler as it expands: the colours only tell which.
                gas.material.color.copy(c.burnt ? hot : fresh);
                if (c.burnt) {
                    gas.material.color.lerp(burnt, c.cooled);
                }
                flame.visible = c.flame > 0;
                flame.scale.set(Math.max(0.01, c.flame * 0.99), 1, Math.max(0.01, c.flame * 0.99));
                ['intake', 'exhaust'].forEach((which) => [-1, 1].forEach((k, n) => {
                    valves[which].put(i * 2 + n, x + k * VALVE.beside, seat - c[which], 0);
                    matrix.makeScale(1, 1 - c[which] / SPRING.long, 1).setPosition(x + k * VALVE.beside, seat + SPRING.foot, 0);
                    springs[which].setMatrixAt(i * 2 + n, matrix);
                    springs[which].instanceMatrix.needsUpdate = true;
                }));
                sparks.put(i, x, DECK + DOME.high - 7, 0, c.spark ? 1 : 0);
            });
            // The name of the rods goes with the last one, at its middle.
            const {rod} = cylinders[3];
            const [sin, cos] = [Math.sin(rod.rotation.x), Math.cos(rod.rotation.x)];
            this.tags.rods.to = [rod.position.x, rod.position.y + 70 * cos - 10 * sin, rod.position.z + 70 * sin + 10 * cos];
            const on = s.angle / 720 * steps * step;
            for (let i = 0; i < marks; i++) {
                lines.put(i, ...onBelt(on + i * step, 0.3));
            }
            for (let i = 0; i < cogs; i++) {
                teeth.put(i, ...onBelt(on + i * step / 4, 5.5));
            }
        },

        dispose() {
            own.forEach((m) => m.dispose());
            board.dispose();
        },
    };
};
