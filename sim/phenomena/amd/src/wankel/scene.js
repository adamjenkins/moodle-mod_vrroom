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
 * The picture of the Wankel engine: looked at along the shaft with the front wall taken off, and beside it how large each
 * chamber is.
 *
 * @module     vrroomsim_phenomena/wankel/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram, sheet} from 'vrroomsim_phenomena/diagram';
import {BURNS, CYCLE, OPEN, SIZE, volume} from 'vrroomsim_phenomena/wankel/model';
import {EXHAUST, GEARS, HALF, HOLLOW, INTAKE, PLUGS, RAD, centre, outward, side, wall} from 'vrroomsim_phenomena/wankel/shape';
import {COUNT, DUCT, grains} from 'vrroomsim_phenomena/wankel/gas';

/** Four times its size, the shaft's axis there (m). */
export const SCALE = 0.004;
export const AXIS = [-0.44, 1.02, 0];

const BOARD = [0.63, 1.2, -0.12];
/** The volume at the diagram's upper edge (cm3). */
const FULL = 1000;

const THICK = 22;
const BACK = 10;
/** Shaft, eccentric, their holes (radii); from where to where in the depth the gears lie. */
const ROUND = {shaft: 19, lobe: 37, bore: 38.5, ring: 49};
const GEAR = [22, 38];

const COLOURS = {
    casing: 0x79828b, face: 0xb9a27a, wall: 0x59626c, rotor: 0xd3d8dc, side: 0xb4bcc4, seal: 0x3a4149, ring: 0x7d9bb5,
        fixed: 0xe8c23a,
    shaft: 0x8f99a3, lobe: 0x5f7f6c, plug: 0xf1efe8, dark: 0x1d232a, back: 0x8a939b, base: 0x3c434b, line: 0xf4f6f8,
        spark: 0xfff6c0,
    duct: 0x4a3630, marked: 0xff7ac0, other: 0xc3ccd4,
    fresh: 0x6cc4ff, burning: 0xffa01f, burnt: 0xb04a30, exhaust: 0xa65a3c, intake: 0x3f7fd0, flame: 0xe08a1e,
};

const arc = (r, from = 0, to = 355, steps = 72) => Array.from({length: steps}, (_,
    i) => (from + (to - from) * i / (steps - 1)) * RAD)
    .map((a) => [r * Math.cos(a), r * Math.sin(a)]);
const range = (from, to, step) => {
    const steps = Math.max(1, Math.ceil((to - from) / step));
    return Array.from({length: steps + 1}, (_, i) => from + (to - from) * i / steps);
};

/**
 * The outline of a gear's teeth.
 *
 * @param {Object} gear
 * @param {number} gear.teeth How many.
 * @param {number} gear.r The pitch radius.
 * @param {number} out How far the teeth go beyond the pitch circle outward.
 * @param {number} down How far inward.
 * @param {number} wide The tooth's share of the pitch at the pitch circle.
 * @param {boolean} [inward] The teeth point inward.
 * @returns {number[][]}
 */
export const teeth = ({teeth: count, r}, out, down, wide, inward = false) => Array.from({length: count}, (_, i) => {
    const [tip, root] = inward ? [r - down, r + out] : [r + out, r - down];
    // The tip is narrower than the root.
    return [[-wide * 0.7, root], [-wide * 0.3, tip], [wide * 0.3, tip], [wide * 0.7, root]].map(([a, radius]) => {
        const angle = (i + a) / count * 2 * Math.PI;
        return [radius * Math.cos(angle), radius * Math.sin(angle)];
    });
}).flat();

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written: volume, angle, exhaust, intake, burning, fresh, burnt, marked.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    const own = [];
    const engine = new THREE.Group();
    engine.scale.setScalar(SCALE);
    engine.position.set(...AXIS);
    parent.add(engine);
    const node = (id, ...inner) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inner);
        engine.add(nodes[id]);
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
    const metal = (colour, rough = 0.45) => kit.paint(colour, {metal: 0.45, rough});
    const paper = (colour) => kit.paint(colour, {light: true});
    const slab = (outline, from, to, holes = []) => shape.plate(outline, to - from, {at: [0, 0, from], holes});

    // The housing: a ring in three layers, open in front where the exhaust port and the plugs are cut.
    const beyond = (t, far) => {
        const [[x, y], [a, b]] = [wall(t), outward(t)];
        return [x + a * far, y + b * far];
    };
    const ring = (from, to) => [...range(from, to, 3).map((t) => beyond(t, THICK)), ...range(from, to, 3).reverse().map(wall)];
    // So many degrees on each side of a plug are cut away.
    const cut = PLUGS.map((t) => [t - 3.4, t + 3.4]).sort(([a], [b]) => a - b);
    const open = [ring(cut[0][1], cut[1][0]), ring(cut[1][1], EXHAUST[0]), ring(EXHAUST[1], cut[0][0] + 360)];
    const front = [HALF, HALF + 0.5];
    node('housing', kit.piece([slab(ring(EXHAUST[1], EXHAUST[1] + 360 - 0.01), -HALF, DUCT.z[0]), slab(ring(EXHAUST[1], EXHAUST[0]
        + 360), DUCT.z[0], 0), ...open.map((one) => slab(one, 0, HALF))], metal(COLOURS.casing, 0.6)),
    kit.piece(open.map((one) => slab(one, ...front)), kit.paint(COLOURS.face, {rough: 0.8})));
    node('sidewall', kit.piece([slab(range(0, 357, 3).map((t) => beyond(t, THICK)), -HALF - BACK, -HALF,
        [arc(ROUND.shaft + 1).reverse(),
        INTAKE.back.slice().reverse()])], metal(COLOURS.wall, 0.7)));

    // The intake: a pipe behind the wall, and the other port's edge in front, where its wall would be.
    const grown = (outline, more) => outline.map(([x, y], i) => {
        // Outward between its two neighbours.
        const [a, b] = [outline.at(i - 1), outline[(i + 1) % outline.length]];
        const far = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [x + (b[1] - a[1]) / far * more, y - (b[0] - a[0]) / far * more];
    });
    const rim = grown(INTAKE.front, 1.6).map((p, i, all) => [p, all[(i + 1) % all.length],
        INTAKE.front[(i + 1) % all.length], INTAKE.front[i]]);
    node('intake', kit.piece([slab(grown(INTAKE.back, 4), -HALF - BACK - 26, -HALF - BACK, [INTAKE.back.slice().reverse()]),
        ...rim.map((one) => slab(one, HALF + 1, HALF + 5))], kit.paint(COLOURS.intake,
            {rough: 0.5})),
    plain(kit.mesh(slab(grown(INTAKE.back, 1), -HALF - BACK - 27, -HALF - BACK - 25), paper(COLOURS.intake))));

    const way = outward((EXHAUST[0] + EXHAUST[1]) / 2);
    const duct = EXHAUST.map((t, i) => {
        const [x, y] = beyond(t, THICK - 1);
        const [a, b] = [x + way[0] * (DUCT.far - THICK), y + way[1] * (DUCT.far - THICK)];
        const [p, q] = [way[1] * 4 * (i ? -1 : 1), -way[0] * 4 * (i ? -1 : 1)];
        return {outline: i ? [[x, y], [x + p, y + q], [a + p, b + q], [a, b]] : [[x, y], [a, b], [a + p, b + q], [x + p, y + q]],
            ends: [[x, y], [a, b]]};
    });
    const wound = (outline) => (outline.reduce((sum, [x, y], i) => {
        const [a, b] = outline[(i + 1) % outline.length];
        return sum + x * b - a * y;
    }, 0) < 0 ? outline.slice().reverse() : outline);
    node('exhaust', kit.piece([...duct.map(({outline}) => slab(wound(outline), DUCT.z[0], HALF)), slab(wound([...duct[0].ends,
        ...duct[1].ends.slice().reverse()]), DUCT.z[0] - 4, DUCT.z[0])], metal(COLOURS.duct, 0.7)),
    kit.piece(duct.map(({outline}) => slab(wound(outline), ...front)), kit.paint(COLOURS.face, {rough: 0.8})));

    // The rotor: in the depth of the hollow its sides are lower; in front the ring gear lies in it.
    const round = (hollow, less = 0) => [0, 120, 240].flatMap((first) => range(1.2, 118.8, 2).map((a) => {
        const r = side(a - 60, hollow) - less;
        return [r * Math.cos((first + a) * RAD), r * Math.sin((first + a) * RAD)];
    }));
    const bore = arc(ROUND.bore).reverse();
    const wide = arc(ROUND.ring).reverse();
    const band = (from, to) => [...range(8, 112, 3).map((a) => [a, side(a - 60) - from]), ...range(8, 112, 3).reverse()
        .map((a) => [a, side(a - 60) - to])].map(([a, r]) => [r * Math.cos(a * RAD), r * Math.sin(a * RAD)]);
    node('rotor', kit.piece([slab(round(false), -HALF + 0.5, HOLLOW.z[0], [bore]), slab(round(true), HOLLOW.z[0], GEAR[0] - 2,
        [bore]),
        slab(round(false), HOLLOW.z[1], HALF - 0.5, [wide])], metal(COLOURS.rotor, 0.4)),
    plain(kit.mesh(slab(wound(band(3, 9)), HALF - 0.5, HALF + 0.3), paper(COLOURS.marked))));
    // At each tip a strip in a groove; it touches the wall.
    node('seals', kit.piece([0, 120, 240].map((a) => shape.box(9, 2.2, SIZE.deep - 1, [100.4 * Math.cos(a * RAD),
        100.4 * Math.sin(a
        * RAD), 0.4], [0, 0, a * RAD])), metal(COLOURS.seal, 0.5)));
    node('ringgear', kit.piece([slab(arc(ROUND.ring), ...GEAR, [teeth(GEARS.ring, 2.1, 1.5, 0.46, true).reverse()])],
        metal(COLOURS.ring, 0.4)));
    // The fixed gear, on a sleeve round the shaft, held from the housing (in truth from the front wall).
    node('fixedgear', kit.piece([slab(teeth(GEARS.fixed, 1.5, 2.1, 0.46), ...GEAR, [arc(ROUND.shaft + 1).reverse()]),
        shape.pipe(ROUND.shaft + 1, 25, 12, [0, 0, 44], [Math.PI / 2, 0, 0], 32), shape.box(9, 74, 6, [0, -60, 47]),
        shape.box(24, 12, 10, [0, -104, 45])], kit.paint(COLOURS.fixed, {rough: 0.55})));
    const lying = [Math.PI / 2, 0, 0];
    node('shaft', kit.piece([shape.rod(ROUND.shaft, 122, [0, 0, 0], lying)], metal(COLOURS.shaft, 0.35)),
        kit.mesh(shape.rod(ROUND.lobe, 58, [SIZE.off, 0, -10], lying), metal(COLOURS.lobe, 0.5)),
        plain(kit.mesh(shape.box(15, 3.4, 0.6, [9, 0, 61.2]), paper(COLOURS.line))));

    const along = (t, far) => [...beyond(t, far), 0];
    const leaning = (t) => [0, 0, Math.atan2(...outward(t).reverse()) - Math.PI / 2];
    node('plugs', kit.piece(PLUGS.flatMap((t) => [shape.rod(5, 34, along(t, 25), leaning(t)), shape.rod(8, 8, along(t, 30),
        leaning(t),
        {sides: 6}), shape.rod(1.3, 6, along(t, 6), leaning(t), {sides: 8})]), kit.paint(COLOURS.plug, {rough: 0.35})));
    const sparks = PLUGS.map((t) => plain(kit.mesh(shape.ball(3.6, along(t, 2.5), 12), paper(COLOURS.spark))));
    nodes.plugs.add(...sparks);

    // The gas: each kind has a shape of its own too.
    const kinds = {fresh: shape.ball(2.1, null, 8), burning: new THREE.OctahedronGeometry(3.4), burnt: shape.box(3.2, 3.2, 3.2)};
    const swarms = Object.fromEntries(Object.entries(kinds).map(([id, one]) => [id, plain(kit.swarm(3 * COUNT, one,
        paper(COLOURS[id])))]));
    node('gas', ...Object.values(swarms));

    // How large the chambers are, over a whole cycle.
    const board = createDiagram(THREE, kit, {wide: 0.62, tall: 0.46, large: 1.25,
        across: {word: words.angle, marks: [0, 270, 540, 810, 1080].map((x) => [x / CYCLE, String(x)])},
        up: {word: words.volume, marks: [0, 200, 400, 600].map((x) => [x / FULL, String(x)])},
        notes: [[0.645, 0.95, words.exhaust || ''], [0.625, 0.775, words.intake || ''], [0.232, 0.84, words.burning || '']]});
    board.dot(null, null);
    board.curve(range(0, CYCLE, 15).map((x) => [x / CYCLE, volume(x) / FULL]));
    const bar = (from, to, high, colour) => {
        const [a, b] = [board.spot(from / CYCLE, high), board.spot(to / CYCLE, high)];
        board.group.add(plain(kit.mesh(shape.box(b[0] - a[0], 0.022, 0.003, [(a[0] + b[0]) / 2, a[1], 0.001]), paper(colour))));
    };
    bar(...OPEN.exhaust, 0.95, COLOURS.exhaust);
    bar(...OPEN.front, 0.84, COLOURS.intake);
    bar(0, BURNS[1], 0.84, COLOURS.flame);
    bar(CYCLE + BURNS[0], CYCLE, 0.84, COLOURS.flame);
    const dots = [0, 1, 2].map((k) => plain(kit.mesh(shape.ball(k ? 0.0095 : 0.0155, null, 16), paper(k ? COLOURS.other
        : COLOURS.marked))));
    board.group.add(...dots);
    // What the signs stand for.
    const key = new THREE.Group();
    key.position.set(0, -0.46, 0);
    key.add(kit.mesh(shape.box(0.84, 0.12, 0.012, [0, 0, -0.012]), kit.paint(COLOURS.dark, {rough: 0.9})),
        kit.mesh(shape.box(0.84, 0.12, 0.004, [0, 0, -0.02]), kit.paint(COLOURS.back, {rough: 0.9})));
    const spots = {fresh: [-0.36, -0.22], burning: [-0.04, 0.055], burnt: [0.18, 0.285]};
    Object.entries(kinds).forEach(([id, one]) => {
        const grain = kit.mesh(one, paper(COLOURS[id]), [spots[id][0], 0.028, 0.004]);
        grain.scale.setScalar(SCALE * 1.3);
        key.add(grain);
    });
    key.add(kit.mesh(shape.ball(0.0155, null, 16), paper(COLOURS.marked), [-0.36, -0.028, 0.004]));
    const told = sheet(THREE, 0.82, 0.12, [...Object.entries(spots).map(([id, [, x]]) => [id, x, 0.028]), ['marked', -0.205,
        -0.028]]
        .filter(([id]) => words[id]).map(([id, x, y]) => ({text: words[id], at: [x, y], size: 0.027})));
    if (told) {
        told.position.z = 0.004;
        key.add(told);
    }
    board.group.add(plain(key));
    board.group.position.set(...BOARD);
    nodes.chart = board.group;
    parent.add(board.group);

    free(kit.piece([shape.box(2.14, 0.04, 0.74, [0, 0.02, -0.04]), shape.box(0.44, 0.56, 0.22, [AXIS[0], 0.31, -0.06]),
        ...[-0.25, 0.25].map((x) => shape.rod(0.011, 1.2, [BOARD[0] + x, 0.62, BOARD[2] - 0.034]))], kit.paint(COLOURS.base,
        {rough: 0.7})));

    return {
        nodes,
        tags: {
            plugs: {at: [-0.3, 1.72, 0.1], to: along(PLUGS[1], 34)}, housing: {at: [-1.0, 1.5, 0.15], to: [...beyond(140, 12),
                HALF]},
            seals: {at: [0.02, 1.61, 0.1], to: [0, 0, HALF]}, rotor: {at: [-0.76, 1.66, 0.2], to: [0, 0, HALF]},
            exhaust: {at: [-1.0, 0.44, 0.2], to: [...beyond(EXHAUST[0], 50), HALF]},
            intake: {at: [0.1, 0.5, 0.3], to: [...INTAKE.front[14], HALF + 5]},
            fixedgear: {at: [-0.2, 0.42, 0.35], to: [0, -84, 50]}, shaft: {at: [-1.06, 0.98, 0.35], to: [-8, 0, 61]},
        },
        draw(s) {
            const [x, y] = centre(s.shaft);
            [nodes.rotor, nodes.seals, nodes.ringgear].forEach((one) => {
                one.position.set(x, y, 0);
                one.rotation.z = s.shaft / 3 * RAD;
            });
            nodes.shaft.rotation.z = s.shaft * RAD;
            // The names stay at the tip on the right and at the rotor's upper side.
            const turned = s.shaft / 3;
            const near = (wanted, of) => of.reduce((best,
                a) => (Math.cos((a - wanted) * RAD) > Math.cos((best - wanted) * RAD) ? a : best));
            // (In the rotor's own frame, which turns and moves with it.)
            const at = (a, r) => [r * Math.cos((a - turned) * RAD), r * Math.sin((a - turned) * RAD), HALF];
            this.tags.seals.to = at(near(20, [0, 120, 240].map((a) => a + turned)), 101);
            this.tags.rotor.to = at(near(120, [60, 180, 300].map((a) => a + turned)), 58);
            sparks.forEach((spark, i) => {
                spark.visible = s.chambers.some((one) => one.sparks[i]);
            });
            dots.forEach((dot, k) => dot.position.set(...board.spot(s.chambers[k].psi / CYCLE, s.chambers[k].volume / FULL)));
            const count = {fresh: 0, burning: 0, burnt: 0};
            grains(s).forEach(({kind, at: place}) => swarms[kind].put(count[kind]++, ...place));
            Object.entries(swarms).forEach(([id, swarm]) => swarm.shown(count[id]));
        },
        dispose() {
            board.dispose();
            if (told) {
                told.userData.release();
            }
            [engine, board.group, ...own].forEach((o) => parent.remove(o));
        },
    };
};
