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
 * The picture of a nerve impulse: a stretch of axon with what flows through its membrane, a close-up of the place that is
 * stimulated, two graphs, and a race between a bare and a myelinated fibre. Metres; the axons lie along x.
 *
 * @module     vrroomsim_phenomena/nerve/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram, sheet} from 'vrroomsim_phenomena/diagram';
import {LONG, PARAMS, TIME, run, stretch} from 'vrroomsim_phenomena/nerve/model';

/** Sodium, potassium, what is blocked, what is active, and the rest. */
const COLOURS = {na: 0xffa02e, k: 0x58b0ff, blocked: 0xe0559a, active: 0xffe14a, plus: 0xfff3c4, minus: 0xd5dee8,
    membrane: 0xb79f7c,
    leaf: 0x8d7859, axon: 0x8a7659, myelin: 0xe8e4da, pump: 0x6fbf8b, metal: 0x9aa4ae, board: 0x1d232a, back: 0x8a939b,
        base: 0x3a424b,
    gate: 0xf4f6f8};

/** From mm along the axon to the picture's x. */
const LEFT = -0.9;
const STRETCH = 0.018;
export const across = (mm) => LEFT + mm * STRETCH;

/** The large axon: its height, its radius. */
const HIGH = 0.68;
const ROUND = 0.065;

/** The close-up: its middle, half the membrane's thickness, half a pore's width, how far apart the channels are. */
const NEAR = [-0.52, 1.24];
const [HALF, PORE, APART] = [0.035, 0.011, 0.074];

/** The race: heights of the two fibres, and how thick one micrometre is drawn. */
const FIBRES = {bare: 0.42, myelinated: 0.27};
const THICK = 0.0012;

/** Of the myelinated fibre's outside diameter the axon has so much. */
const INNER = 0.66;

/** At which share of open gates each drawn channel's gate is open. */
export const SODIUM = [[5, 7], [1, 3], [9, 5], [3, 1], [11, 9], [7, 11]].map((pair) => pair.map((x) => x / 12));
export const POTASSIUM = [5, 1, 9, 3, 11, 7].map((x) => x / 12);

/**
 * How far a drawn gate is open.
 *
 * @param {number} share So many of all are open.
 * @param {number} from At this share this one opens.
 * @returns {number} 0 to 1
 */
const open = (share, from) => Math.min(1, Math.max(0, (share - from + 0.02) / 0.04));

/**
 * How far the gates of the drawn channels are open.
 *
 * @param {Object} patch m, h, n of the place
 * @param {number} patch.m
 * @param {number} patch.h
 * @param {number} patch.n
 * @returns {Object} {na: [[slide, ball], ...], k: [slide, ...]}, 0 shut to 1 open
 */
export const gates = ({m, h, n}) => ({na: SODIUM.map(([a, b]) => [open(m ** 3, a), open(h, b)]),
    k: POTASSIUM.map((a) => open(n ** 4, a))});

/** Where the channels are in the close-up: sodium and potassium in turn. */
const PORES = Object.fromEntries([['na', 0], ['k', 1]].map(([id, k]) => [id,
    Array.from({length: 6}, (_, i) => (2 * i + k - 6.3) * APART)]));

/** Three ions on their way in an open channel, from side to side so far; one passage for so many mV x ms. */
const [IONS, WAY, PASSAGE] = [3, 0.14, 25];

/** The graphs' heights: from, to. */
const VOLTS = [-90, 60];
const MOST = 40;

/**
 * Places that look scattered, always the same.
 *
 * @param {number} count
 * @param {number} seed
 * @param {number[]} heights From, to.
 * @param {number[][]} [others] Places already taken.
 * @returns {number[][]}
 */
const scatter = (count, seed, heights, others = []) => {
    const [y0, y1] = heights;
    let x = seed;
    const next = () => {
        x = (x * 16807) % 2147483647;
        return x / 2147483647;
    };
    const list = [];
    const taken = [...PORES.na, ...PORES.k, 6.6 * APART];
    while (list.length < count) {
        const p = [(next() - 0.5) * 0.96, y0 + (y1 - y0) * next(), (next() - 0.5) * 0.1];
        // Not in the way of those that pass.
        if (taken.every((at, i) => Math.abs(at - p[0]) > (i === 12 ? 0.05 : 0.021))
            && [...others, ...list].every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02)) {
            list.push(p);
        }
    }
    return list;
};

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    const own = [];
    const written = [];
    const paper = (colour) => kit.paint(colour, {light: true});
    const plain = (object) => {
        object.traverse((o) => {
            o.userData.plain = true;
        });
        return object;
    };
    const node = (id, ...inner) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inner);
        parent.add(nodes[id]);
        return nodes[id];
    };
    const free = (object) => {
        own.push(plain(object));
        parent.add(object);
    };
    const write = (wide, high, list, at, to = null) => {
        const made = sheet(THREE, wide, high, list.filter((one) => one.text));
        if (made) {
            made.position.set(...at);
            written.push(made);
            if (to) {
                to.add(made);
            } else {
                free(made);
            }
        }
    };
    const lying = [0, 0, -Math.PI / 2];

    // The large axon: the half behind the cut.
    const wall = [[ROUND - 0.007, -0.9], [ROUND, -0.9], [ROUND, 0.9], [ROUND - 0.007, 0.9], [ROUND - 0.007, -0.9]];
    const tube = wall.slice(1).map((p, i) => new THREE.LatheGeometry([wall[i], p].map(([r, y]) => new THREE.Vector2(r, y)), 32,
        Math.PI / 2, Math.PI).applyMatrix4(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)));
    const edges = [1, -1].map((k) => shape.box(1.8, 0.007, 0.001, [0, k * (ROUND - 0.0035), 0]));
    const axon = kit.piece([...tube, ...edges], kit.paint(COLOURS.axon, {rough: 0.7, both: true}));
    axon.position.y = HIGH;
    node('axon', axon);

    // The electrode, and its spark while it stimulates.
    const spark = plain(kit.mesh(shape.ball(0.013, null, 16), paper(COLOURS.active)));
    // On the electrode, above the first cones.
    spark.position.set(LEFT - 0.036, HIGH + ROUND + 0.041, 0.01);
    node('electrode', kit.piece([shape.rod(0.003, 0.07, [0, 0.035, 0], null, {top: 0.007, sides: 12}),
        shape.rod(0.007, 0.06, [0, 0.1, 0], null, {sides: 12})].map((one) => one.applyMatrix4(new THREE.Matrix4()
        .makeTranslation(LEFT, HIGH + ROUND + 0.002, 0.01).multiply(new THREE.Matrix4().makeRotationZ(0.75)))),
    kit.paint(COLOURS.metal, {metal: 0.6, rough: 0.35})), spark);

    // Its charges: above and below it outside, in the middle inside.
    const signs = Array.from({length: 34}, (_, i) => 1 + 3 * i);
    const plus = plain(kit.swarm(108, kit.piece([shape.box(0.026, 0.006, 0.004), shape.box(0.006, 0.026, 0.004)],
        paper(COLOURS.plus)).geometry, paper(COLOURS.plus)));
    const minus = plain(kit.swarm(108, shape.box(0.026, 0.006, 0.004), paper(COLOURS.minus)));
    node('signs', plus, minus);

    // What flows through its membrane: cones inward and outward; and where sodium channels are blocked.
    const cones = Array.from({length: 33}, (_, i) => 1 + 3 * i);
    const inward = plain(kit.swarm(cones.length, shape.rod(0.013, 0.042, null, [Math.PI, 0, 0], {top: 0, sides: 12}),
        paper(COLOURS.na)));
    const outward = plain(kit.swarm(cones.length, shape.rod(0.013, 0.042, null, null, {top: 0, sides: 12}), paper(COLOURS.k)));
    node('flows', inward, outward);
    const blocked = plain(kit.swarm(101, shape.box(STRETCH, 0.01, 0.01), paper(COLOURS.blocked)));
    node('blocked', blocked);

    // The close-up: the membrane in two layers between its channels, on a dark board.
    const near = (id, ...inner) => {
        node(id, ...inner).position.set(...NEAR, 0.02);
    };
    const pores = [...PORES.na, ...PORES.k].sort((a, b) => a - b);
    const pump = 6.6 * APART;
    const holes = [...pores.map((x) => [x - PORE - 0.013, x + PORE + 0.013]), [pump - 0.034, pump + 0.034]];
    const lipid = [[-0.54, holes[0][0]], ...holes.map(([, to], i) => [to, i + 1 < holes.length ? holes[i + 1][0] : 0.54])];
    const leaves = (y, high, colour) => kit.piece(lipid.map(([a, b]) => shape.box(b - a, high, 0.05, [(a + b) / 2, y, 0])),
        kit.paint(colour, {rough: 0.8}));
    near('membrane', leaves(0, HALF * 1.1, COLOURS.leaf), leaves(HALF * 0.78, HALF * 0.44, COLOURS.membrane),
        leaves(-HALF * 0.78, HALF * 0.44, COLOURS.membrane));
    const walls = (list, colour) => kit.piece(list.flatMap((x) => [-1, 1].map((k) => shape.box(0.013, 0.094, 0.036,
        [x + k * (PORE + 0.0065), 0, 0]))), kit.paint(colour, {rough: 0.5}));
    const slide = () => plain(kit.swarm(6, shape.box(2 * PORE, 0.009, 0.05), paper(COLOURS.gate)));
    const [first, only] = [slide(), slide()];
    const balls = plain(kit.swarm(6, shape.ball(0.0135, null, 14), paper(COLOURS.blocked)));
    near('sodium', walls(PORES.na, COLOURS.na), first, balls);
    near('potassium', walls(PORES.k, COLOURS.k), only);
    const ball = (x, y, z = 0) => shape.ball(0.0085, [x, y, z], 12);
    const cube = (x, y, z = 0) => shape.box(0.014, 0.014, 0.014, [x, y, z]);
    const arrow = (x, k) => [shape.rod(0.0022, 0.05, [x, k * 0.075, 0.03], null, {sides: 8}), shape.rod(0.007, 0.018,
        [x, k * 0.109, 0.03], k > 0 ? null : [Math.PI, 0, 0], {top: 0, sides: 12})];
    near('pump', kit.piece([shape.box(0.062, 0.105, 0.08)], kit.paint(COLOURS.pump, {rough: 0.6})),
        plain(kit.piece([-0.02, 0, 0.02].map((x) => ball(pump + x, 0.136, 0.03)), paper(COLOURS.na))),
        plain(kit.piece([-0.011, 0.011].map((x) => cube(pump + x, -0.136, 0.03)), paper(COLOURS.k))),
        plain(kit.piece([...arrow(pump, 1), ...arrow(pump, -1)], paper(COLOURS.gate))));
    nodes.pump.children[0].position.x = pump;
    // The ions beside it, in the proportions of their concentrations, and those on their way.
    const [above, below] = [[0.062, 0.17], [-0.17, -0.062]];
    const sodium = [...scatter(36, 11, above), ...scatter(3, 23, below)];
    const still = {na: sodium, k: [...scatter(1, 5, above, sodium), ...scatter(39, 31, below, sodium)]};
    const swarms = {na: plain(kit.swarm(39 + 6 * IONS, ball(0, 0), paper(COLOURS.na))),
        k: plain(kit.swarm(40 + 6 * IONS, cube(0, 0), paper(COLOURS.k)))};
    near('ions', swarms.na, swarms.k);
    const rim = (x, y) => [NEAR[0] + x, NEAR[1] + y];
    free(kit.mesh(shape.box(1.14, 0.44, 0.012, [...rim(0, 0), -0.07]), kit.paint(COLOURS.board, {rough: 0.9})));
    free(kit.mesh(shape.box(1.14, 0.44, 0.004, [...rim(0, 0), -0.078]), kit.paint(COLOURS.back, {rough: 0.9})));
    write(1.14, 0.44, [{text: words.outside, at: [-0.46, 0.197], size: 0.028}, {text: words.inside, at: [-0.46, -0.197],
        size: 0.028}],
        [...rim(0, 0), -0.062]);
    // From the place of the axon to its close-up.
    const lines = [-0.57, 0.57].map((x) => {
        const [a, b] = [[LEFT, HIGH + ROUND], rim(x, -0.22)];
        return shape.box(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.002, 0.002, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, -0.066],
            [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]);
    });
    free(kit.piece(lines, paper(COLOURS.back)));

    // The graphs, over the same time.
    const marks = [0, 10, 20, 30].map((t) => [t / TIME, String(t)]);
    const volt = (v) => (v - VOLTS[0]) / (VOLTS[1] - VOLTS[0]);
    const boards = {
        voltage: createDiagram(THREE, kit, {wide: 0.78, tall: 0.24, across: {word: words.time, marks}, up: {word: words.voltage,
            marks: [-65, 0, 40].map((v) => [volt(v), String(v)])}}),
        conductance: createDiagram(THREE, kit, {wide: 0.78, tall: 0.18, across: {word: words.time, marks},
            up: {word: words.conductance,
            marks: [0, 20, 40].map((g) => [g / MOST, String(g)])}, notes: [[0.88, 0.86, words.sodium || ''],
            [0.88, 0.62, words.potassium || '']]}),
    };
    boards.voltage.group.position.set(0.59, 1.4, -0.06);
    boards.conductance.group.position.set(0.59, 1.045, -0.06);
    const POINTS = 641;
    const curves = {v: boards.voltage.live(POINTS, 0xf4f6f8, 0.005), gna: boards.conductance.live(POINTS, COLOURS.na, 0.008),
        gk: boards.conductance.live(POINTS, COLOURS.k, 0.004)};
    const more = plain(kit.mesh(shape.ball(0.0105, null, 16), paper(0xffd23f)));
    boards.conductance.group.add(more, ...[['na', 0.86, 0.008], ['k', 0.62, 0.004]].map(([id, y, thick]) => plain(kit.mesh(
        shape.box(0.04, thick, 0.003, boards.conductance.spot(0.755, y)), paper(COLOURS[id])))));
    Object.entries(boards).forEach(([id, board]) => {
        nodes[id] = board.group;
        parent.add(board.group);
    });
    let drawn = null;

    // The race: both fibres as thick as the setting says, one micrometre thick here.
    const fibre = (id, ...inner) => {
        const made = node(id, ...inner);
        made.position.y = FIBRES[id];
        return made;
    };
    const lit = plain(kit.mesh(shape.box(1, 1.25, 1.25), paper(COLOURS.active)));
    fibre('bare', kit.mesh(shape.rod(0.5, 1.8, null, lying, {sides: 24}), kit.paint(COLOURS.axon, {rough: 0.7})), lit);
    // Its stretches are as long as a fibre of that thickness has them; the gaps between them are drawn too long.
    const most = Math.floor(LONG / stretch(PARAMS[2].min) + 0.5);
    const gaps = plain(kit.swarm(most + 1, shape.rod(0.8, 1, null, lying, {sides: 12}), paper(COLOURS.active)));
    const sleeves = kit.swarm(most, shape.rod(0.5, 1, null, lying, {sides: 12}), kit.paint(COLOURS.myelin, {rough: 0.6}));
    fibre('myelinated', kit.mesh(shape.rod(0.5 * INNER, 1.8, null, lying, {sides: 16}), kit.paint(COLOURS.axon, {rough: 0.7})),
        sleeves, gaps);
    const long = new THREE.Matrix4();
    const lay = (swarm, i, from, to) => {
        swarm.setMatrixAt(i, long.makeScale(to - from, 1, 1).setPosition((from + to) / 2, 0, 0));
        swarm.instanceMatrix.needsUpdate = true;
    };
    let wrapped = null;
    write(0.5, 0.05, [{text: words.bare, at: [0, 0], size: 0.03}], [-0.67, FIBRES.bare + 0.05, 0.02]);
    write(0.5, 0.05, [{text: words.myelinated, at: [0, 0], size: 0.03}], [-0.67, FIBRES.myelinated + 0.05, 0.02]);
    write(0.3, 0.05, [{text: words.long, at: [0, 0], size: 0.03}], [0, 0.16, 0.02]);
    // What the pink bar means, beside a piece of it.
    write(0.6, 0.05, [{text: words.blocked, at: [0, 0], size: 0.028}], [0.62, HIGH - 0.165, 0.02], nodes.blocked);
    nodes.blocked.add(plain(kit.mesh(shape.box(0.05, 0.01, 0.01, [0.33, HIGH - 0.165, 0.02]), paper(COLOURS.blocked))));
    free(kit.piece([shape.box(1.8, 0.003, 0.003, [0, 0.19, 0]), ...[-0.9, 0.9].map((x) => shape.box(0.003, 0.03, 0.003,
        [x, 0.19, 0]))], paper(COLOURS.back)));

    const posts = [-0.95, 0.95].map((x) => shape.rod(0.009, 0.78, [x, 0.39, -0.03]));
    const holds = [-0.925, 0.925].flatMap((x) => [HIGH, FIBRES.bare, FIBRES.myelinated].map((y) => shape.box(0.05, 0.012, 0.012,
        [x, y, -0.02])));
    free(kit.piece([shape.box(2.1, 0.04, 0.44, [0, 0.02, -0.08]), ...posts, ...holds, ...[-0.9, -0.14, 0.2, 0.98].map((x) =>
        shape.rod(0.009, 1.06, [x, 0.55, -0.1]))], kit.paint(COLOURS.base, {rough: 0.7})));

    return {
        nodes,
        tags: {
            electrode: {at: [-1.0, 0.9, 0.12], to: [LEFT - 0.05, HIGH + 0.12, 0.01]}, axon: {at: [1.08, 0.62, 0.15], to: [0.88,
                HIGH - 0.05, 0]},
            signs: {at: [-0.5, 0.87, 0.12], to: [-0.52, HIGH + 0.105, 0]}, membrane: {at: [-1.0, 1.1, 0.15], to: [-0.53, 0, 0.05]},
            sodium: {at: [-0.85, 1.52, 0.12], to: [PORES.na[1], 0.047, 0.03]}, potassium: {at: [-0.4, 1.52, 0.12], to: [PORES.k[3],
                0.047, 0.03]},
            pump: {at: [-0.12, 1.61, 0.12], to: [pump, 0.05, 0.04]}, ions: {at: [-0.5, 0.98, 0.12], to: still.k[4]},
            voltage: {at: [0.6, 1.64, 0.05], to: [0, 0.18, 0]}, conductance: {at: [0.95, 0.87, 0.08], to: [0.3, -0.14, 0]},
            bare: {at: [1.05, 0.47, 0.1], to: [0.85, 0, 0]}, myelinated: {at: [1.05, 0.32, 0.1], to: [0.85, 0, 0]},
        },
        draw(s, v) {
            // Along the large axon.
            const count = {plus: 0, minus: 0};
            signs.forEach((mm) => {
                const one = s.along[mm];
                [[0.105, -1], [-0.105, -1], [0, 1]].forEach(([y, side]) => {
                    const size = Math.min(1, Math.abs(one.v) / 65);
                    const [id, swarm] = one.v * side > 0 ? ['plus', plus] : ['minus', minus];
                    swarm.put(count[id]++, across(mm), HIGH + y, 0.004, size);
                });
            });
            plus.shown(count.plus);
            minus.shown(count.minus);
            cones.forEach((mm, i) => {
                inward.put(i, across(mm) - 0.0135, HIGH + ROUND, 0.012, Math.max(0, -s.along[mm].na) / 800);
                outward.put(i, across(mm) + 0.0135, HIGH + ROUND, 0.012, Math.max(0, s.along[mm].k) / 800);
            });
            let shut = 0;
            s.along.forEach((one) => {
                if (one.blocked) {
                    blocked.put(shut++, across(Math.min(LONG - 0.5, Math.max(0.5, one.x))), HIGH - ROUND - 0.013, 0.004);
                }
            });
            blocked.shown(shut);
            spark.visible = s.stimulus > 0;
            spark.scale.setScalar(0.4 + s.stimulus / 40);

            // The gates, and the ions in the channels that are open.
            const now = gates(s.patch);
            now.na.forEach(([a, b], i) => {
                first.put(i, PORES.na[i] - a * 2 * PORE, -0.026, 0.012);
                balls.put(i, PORES.na[i] + b * 0.028, -0.052 - b * 0.016, 0.012);
            });
            now.k.forEach((a, i) => only.put(i, PORES.k[i] - a * 2 * PORE, -0.03, 0.012));
            [['na', -1, now.na.map(([a, b]) => Math.min(a, b))], ['k', 1, now.k]].forEach(([id, side, list]) => {
                still[id].forEach((p, i) => swarms[id].put(i, ...p));
                list.forEach((wide, i) => {
                    for (let j = 0; j < IONS; j++) {
                        const gone = (s.patch.passed[id] / PASSAGE + j / IONS + i * 0.37) % 1;
                        swarms[id].put(still[id].length + IONS * i + j, PORES[id][i], side * (gone * 2 - 1) * WAY, 0.012,
                            wide * Math.min(1, gone * 6, (1 - gone) * 6));
                    }
                });
            });

            // The graphs.
            const key = `${v.strength}|${v.delay}`;
            if (key !== drawn) {
                drawn = key;
                const {list} = run(v);
                const step = (list.length - 1) / (POINTS - 1);
                const of = (get) => Array.from({length: POINTS}, (_, i) => [i / (POINTS - 1), get(list[Math.round(i * step)])]);
                curves.v.set(of((one) => volt(one.v)));
                curves.gna.set(of((one) => one.gna / MOST));
                curves.gk.set(of((one) => one.gk / MOST));
            }
            boards.voltage.dot(s.t / TIME, volt(s.patch.v));
            boards.conductance.dot(s.t / TIME, s.patch.gna / MOST);
            more.position.set(...boards.conductance.spot(s.t / TIME, s.patch.gk / MOST));

            // The race.
            const thick = v.diameter * THICK;
            ['bare', 'myelinated'].forEach((id) => nodes[id].scale.set(1, thick, thick));
            // What is lit is never thinner than one can see.
            const seen = Math.max(1, 0.009 / thick / 1.25);
            lit.scale.set(1, seen, seen);
            gaps.scale.set(1, seen, seen);
            const [from, to] = s.race.bare;
            lit.visible = to > from;
            lit.position.x = lit.visible ? across((from + to) / 2) : 0;
            lit.scale.x = lit.visible ? (to - from) * STRETCH : 1;
            const pitch = stretch(v.diameter);
            const gap = Math.min(0.0024, 0.35 * pitch * STRETCH) / 2;
            if (wrapped !== pitch) {
                wrapped = pitch;
                let n = 0;
                for (; n * pitch < LONG - 1e-6; n++) {
                    lay(sleeves, n, across(n * pitch) + gap, across(Math.min(LONG, (n + 1) * pitch)) - gap);
                }
                sleeves.shown(n);
            }
            const [a, b] = s.race.myelinated;
            const ring = Math.min(0.0035, 0.3 * pitch * STRETCH);
            let on = 0;
            for (let n = 0; n * pitch <= LONG + 1e-6; n++) {
                if (b > a && n * pitch >= a - 1e-6 && n * pitch <= b + 1e-6) {
                    lay(gaps, on++, across(n * pitch) - ring, across(n * pitch) + ring);
                }
            }
            gaps.shown(on);
        },
        dispose() {
            Object.values(boards).forEach((board) => board.dispose());
            written.forEach((one) => one.userData.release());
            [...Object.values(nodes), ...own].forEach((o) => parent.remove(o));
        },
    };
};
