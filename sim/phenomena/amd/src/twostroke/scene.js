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
 * The picture of the two-stroke engine: cut open along the middle, the exhaust to the right, and beside it a ring that shows
 * when what is
 * open.
 *
 * @module     vrroomsim_phenomena/twostroke/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {sheet} from 'vrroomsim_phenomena/diagram';
import {FLAME, OPEN, SIZE} from 'vrroomsim_phenomena/twostroke/model';
import {BORE, DECK, DOME, DUCT, END, GRAINS, HOLE, PISTON, PORT, grains, roof, stays} from 'vrroomsim_phenomena/twostroke/gas';

/** Five times its size, its crank's axis there (m). */
export const SCALE = 0.005;
export const AXIS = [-0.36, 0.46, 0.06];

/** The ring of times: its middle, and the radius of each band (m). */
const RING = [0.48, 1.0, -0.1];
const BANDS = {transfer: 0.25, exhaust: 0.212, inlet: 0.174, burning: 0.212};
const BAND = 0.032;
/** The board of the ring, and the one below it that tells the grains apart: width, height; how large is written on both (m). */
const BOARD = [0.74, 0.82];
const KEY = [0.74, 0.13];
const LETTERS = 0.038;

/** The crankcase inside and outside; the cylinder's wall and its fins outside. */
const CASE = {r: 50, out: 58, back: -23, wall: 8};
const WALL = {liner: DUCT.inner, out: 50, fin: 62};

/** Half of the width of the ports, in degrees round the cylinder; where the transfer passages' middles are. */
const HALF = {exhaust: 39.5, transfer: 41.5};
const ASIDE = 100;

const COLOURS = {
    casing: 0x79828b, cut: 0xb9a27a, piston: 0xd3d8dc, steel: 0xaab2ba, crank: 0x8f99a3, valve: 0xe8c23a, plug: 0xf1efe8,
        dark: 0x1d232a,
    back: 0x8a939b, glass: 0xa9c8dc, base: 0x3c434b, line: 0xf4f6f8, spark: 0xfff6c0, groove: 0x4b535c,
    fresh: 0x6cc4ff, burning: 0xffa01f, burnt: 0xb04a30, exhaust: 0x8a4b32, duct: 0x4a3630, transfer: 0x1f7a6b, inlet: 0x2b62a8,
        flame: 0xb3541a,
};

const RAD = Math.PI / 180;

/**
 * Points of an arc.
 *
 * @param {number} r
 * @param {number} from Degrees against the clock from the right.
 * @param {number} to
 * @returns {number[][]}
 */
const arc = (r, from, to) => {
    const steps = Math.max(2, Math.ceil(Math.abs(to - from) / 6));
    return Array.from({length: steps + 1}, (_, i) => (from + (to - from) * i / steps) * RAD).map((a) => [r * Math.cos(a),
        r * Math.sin(a)]);
};
const sector = (inner, outer, from, to) => [...arc(outer, from, to), ...arc(inner, to, from)];

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written: exhaust, transfer, inlet, burning, top, bottom, fresh, burnt.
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
    const node = (id, ...inside) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inside);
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
    const casing = metal(COLOURS.casing, 0.65);
    const cut = kit.paint(COLOURS.cut, {rough: 0.8});
    // Part of a wall round the cylinder: 0 degrees at the exhaust, 90 behind, 180 at the left.
    const band = (low, high, from, to, inner, outer) => shape.plate(sector(inner, outer, from, to), high - low, {at: [0, low, 0],
        turn: [-Math.PI / 2, 0, 0]});
    // What the cut goes through, as thin plates: [x0, y0, x1, y1].
    const faces = (list) => kit.piece(list.map(([x0, y0, x1, y1]) => shape.box(x1 - x0, y1 - y0, 0.4, [(x0 + x1) / 2,
        (y0 + y1) / 2,
        0.2])), cut);
    // The back half of something turned: each piece of its profile has its own edge.
    const half = (...profiles) => profiles.map((points) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r,
        y)), 40,
        Math.PI / 2, Math.PI));
    const flat = (outline, material, z = 0) => kit.mesh(shape.plate(outline, 0.4, {at: [0, 0, z]}), material);

    // The cylinder: behind the transfer passage a wall of its own, the port in the thin wall before it.
    const [ex0, ex1] = PORT.exhaust;
    const [tr0, tr1] = PORT.transfer;
    const FOOT = 38;
    const MOUTH = 48;
    const [left, right] = [ASIDE + HALF.transfer, ASIDE - HALF.transfer];
    const fins = Array.from({length: 11}, (_, i) => 68 + 8 * i).filter((y) => y < DECK - 2);
    node('cylinder', kit.piece([
        band(FOOT, ex0, 0, HALF.exhaust, BORE, WALL.out), band(ex1, DECK, 0, HALF.exhaust, BORE, WALL.out),
        band(FOOT, DECK, HALF.exhaust, right, BORE, WALL.out), band(FOOT, DECK, left, 180, BORE, WALL.out),
        band(MOUTH, tr0, right, left, BORE, WALL.liner), band(tr1, DECK, right, left, BORE, DUCT.outer),
        band(DUCT.low - 4, DECK, right, left, DUCT.outer, WALL.out),
        // The floor of the passage behind; from there it is open to the crankcase.
        shape.plate(arc(WALL.out, 28, 152), 4, {at: [0, DUCT.low - 4, 0], turn: [-Math.PI / 2, 0, 0]}),
        ...fins.map((y) => band(y, y + 2, y < ex1 + 8 ? 48 : 0, 180, WALL.out - 1, WALL.fin)),
    ], casing), faces([[BORE, FOOT, WALL.out, ex0], [BORE, ex1, WALL.out, DECK], [-WALL.out, FOOT, -BORE, DECK],
        ...fins.flatMap((y) => [[-WALL.fin, y, -WALL.out, y + 2], ...(y < ex1 + 8 ? [] : [[WALL.out, y, WALL.fin, y + 2]])])]));

    const dome = Array.from({length: 13}, (_, i) => [BORE * i / 12, roof(BORE * i / 12)]);
    const TOP = DECK + 27;
    const ribs = [5, 13, 21].map((y) => DECK + y);
    node('head', kit.piece([...half(dome, [[BORE, DECK], [WALL.out, DECK]], [[WALL.out, DECK], [WALL.out, TOP]], [[WALL.out,
        TOP], [0,
        TOP]]), ...ribs.map((y) => band(y, y + 2, 0, 180, WALL.out - 1, WALL.fin))], casing),
    flat([...dome.slice().reverse().map(([x, y]) => [-x, y]), ...dome.slice(1), [WALL.out, DECK], [WALL.out, TOP], [-WALL.out,
        TOP],
        [-WALL.out, DECK]], cut), faces(ribs.flatMap((y) => [[-WALL.fin, y, -WALL.out, y + 2], [WALL.out, y, WALL.fin, y + 2]])));

    // The crankcase: round, shut but for the cylinder above, the passages and the hole of the rotary valve.
    const gap = Math.acos(BORE / CASE.r) / RAD;
    const hull = sector(CASE.r, CASE.out, 180 - gap, 360 + gap);
    const hole = (more) => sector(HOLE.inner - more, HOLE.outer + more, HOLE.middle - HOLE.half - more,
        HOLE.middle + HOLE.half + more);
    const deep = CASE.wall - CASE.back;
    node('crankcase', kit.piece([shape.plate(hull, deep, {at: [0, 0, -deep]}),
        // Its back wall, open above, where the passage comes in.
        shape.plate(arc(CASE.out, 142, 398), CASE.wall, {holes: [hole(0).reverse(), arc(12, 0, 354).reverse()], at: [0, 0,
            -deep]}),
        shape.plate(hole(3), 26, {holes: [hole(0).reverse()], at: [0, 0, -deep - 26]})], casing), flat(hull, cut),
    // The hole has a rim one can see when the disc has uncovered it.
    plain(kit.mesh(shape.plate(hole(1.8), 0.5, {holes: [hole(0).reverse()], at: [0, 0, CASE.back]}), paper(COLOURS.line))),
    // Behind the hole, fresh mixture.
    plain(kit.mesh(shape.plate(hole(0), 1, {at: [0, 0, CASE.back - 1.5]}), paper(COLOURS.inlet))));

    // The way out: half a duct, like all that is cut.
    node('exhaustport', kit.piece([shape.box(END - 38, 4, 24, [(END + 38) / 2, ex1 + 2, -12]), shape.box(END - 38, 4, 24,
        [(END + 38) / 2,
        ex0 - 2, -12]), shape.box(END - 28, ex1 - ex0 + 8, 4, [(END + 28) / 2, (ex0 + ex1) / 2, -24])], metal(COLOURS.duct, 0.7)),
    faces([[WALL.out, ex1, END, ex1 + 4], [WALL.out, ex0 - 4, END, ex0]]));

    // The passage toward the viewer, of glass; the one behind is in the wall.
    const glass = kit.paint(COLOURS.glass, {clear: 0.22, rough: 0.2});
    const rim = [[right, right + 1.2], [left - 1.2, left]].map(([a, b]) => band(DUCT.low, tr1, -b, -a, DUCT.inner,
        DUCT.outer + 1));
    node('transfer', plain(kit.mesh(band(DUCT.low, tr1, -left, -right, DUCT.outer, DUCT.outer + 1), glass)),
        plain(kit.piece([...rim, band(tr1, tr1 + 1.2, -left, -right, DUCT.inner, DUCT.outer + 1), band(DUCT.low,
            DUCT.low + 1.2, -left,
            -right, DUCT.outer - 0.5, DUCT.outer + 1.2)], metal(COLOURS.transfer, 0.5))));

    // The piston, cut like the cylinder; its pin, the rod, the crank with the web behind.
    const skin = BORE - 0.3;
    node('piston', kit.piece(half([[0, 22], [28.5, 22]], [[28.5, 22], [28.5, -PISTON.skirt]], [[28.5, -PISTON.skirt], [skin,
        -PISTON.skirt]],
        [[skin, -PISTON.skirt], [skin, PISTON.crown]], [[skin, PISTON.crown], [0, PISTON.crown]]), kit.paint(COLOURS.piston,
            {metal: 0.45,
        rough: 0.4})), faces([[-skin, 22, skin, PISTON.crown], [-skin, -PISTON.skirt, -28.5, 22], [28.5, -PISTON.skirt, skin,
            22]]),
    kit.piece([shape.rod(6.5, 36, [0, 0, -11], [Math.PI / 2, 0, 0]), ...[17.5, 23].flatMap((y) => [-1,
        1].map((k) => shape.box(1.6, 1.6, 0.6,
        [k * (skin - 0.8), y, 0.4])))], metal(COLOURS.groove, 0.4)));
    const lying = [Math.PI / 2, 0, 0];
    node('rod', kit.piece([shape.pipe(8, 14, 12, null, lying, 32), shape.pipe(6.5, 11, 12, [0, SIZE.rod, 0], lying, 32),
        shape.box(10,
        SIZE.rod - 23, 7, [0, (SIZE.rod + 3) / 2, 0])], metal(COLOURS.steel, 0.35)));
    node('crankshaft', kit.piece([
        shape.rod(8, 16, [0, SIZE.crank, -1], lying), shape.plate(arc(35, 0, 354), 10, {at: [0, 0, -18]}),
        shape.rod(12, 44, [0, 0, -40], lying)], metal(COLOURS.crank, 0.4)));
    // The rotary valve: a disc on the shaft with a piece cut out, which passes the hole while it is open.
    const [opens, shuts] = OPEN.inlet;
    const wide = shuts - opens - 2 * HOLE.half;
    const first = HOLE.middle + HOLE.half + opens;
    node('valve', kit.mesh(shape.plate([...arc(49, first + wide, first + 360), ...arc(38.5, first, first + wide)], 2,
        {holes: [arc(12, 0,
        340).reverse()], at: [0, 0, HOLE.z - 1]}), kit.paint(COLOURS.valve, {rough: 0.6})));

    node('plug', kit.piece([shape.rod(5, 34, [0, DECK + DOME + 16, 0]), shape.rod(9, 9, [0, TOP + 7, 0], null, {sides: 6}),
        shape.rod(1.2, 5,
        [0, DECK + DOME - 1, 0], null, {sides: 8})], kit.paint(COLOURS.plug, {rough: 0.35})));
    const spark = plain(kit.mesh(shape.ball(3.4, [0, DECK + DOME - 4, 0], 12), paper(COLOURS.spark)));
    nodes.plug.add(spark);

    // The gas: each kind has a shape of its own too.
    const most = 2 * GRAINS.all + GRAINS.below + stays(0.5);
    const kinds = {fresh: shape.ball(1.6, null, 8), burning: new THREE.OctahedronGeometry(2.6), burnt: shape.box(2.5, 2.5, 2.5)};
    const swarms = Object.fromEntries(Object.entries(kinds).map(([id, one]) => [id, plain(kit.swarm(most, one,
        paper(COLOURS[id])))]));
    node('gas', ...Object.values(swarms));

    // When what is open, once round: the top above, as the crank stands.
    const board = new THREE.Group();
    const ring = (id, [from, to], colour) => {
        const made = kit.mesh(shape.plate(sector(BANDS[id] - BAND / 2, BANDS[id] + BAND / 2, 90 - to, 90 - from), 0.004),
            kit.paint(colour, {light: true}));
        board.add(made);
        return made;
    };
    board.add(kit.mesh(shape.box(...BOARD, 0.01, [0, 0, -0.006]), kit.paint(COLOURS.dark, {rough: 0.9})),
        kit.mesh(shape.box(...BOARD, 0.003, [0, 0, -0.0125]), kit.paint(COLOURS.back, {rough: 0.9})));
    ['exhaust', 'transfer', 'inlet'].forEach((id) => ring(id, OPEN[id], COLOURS[id]));
    // It turns with the spark: from its middle.
    const burning = ring('burning', [-FLAME / 2, FLAME / 2], COLOURS.flame);
    const hand = kit.piece([shape.box(0.006, 0.235, 0.004, [0, 0.1175, 0.01]), shape.rod(0.012, 0.004, [0, 0, 0.01], lying)],
        paper(COLOURS.line));
    board.add(hand);
    const names = sheet(THREE, BOARD[0] - 0.02, BOARD[1] - 0.02, [['top', 0, 0.37], ['bottom', 0, -0.37], ['exhaust', 0.268, 0.01],
        ['transfer', 0.262, -0.31], ['inlet', -0.222, 0.312], ['burning', 0.262, 0.312]].filter(([id]) => words[id])
        .map(([id, x, y]) => ({text: words[id], at: [x, y], size: LETTERS})));
    // From each word a line to its band.
    board.add(kit.piece([[0.225, -0.285, 0.185, -0.185], [-0.2, 0.287, -0.13, 0.128], [0.2, 0.287, 0.085, 0.205]].map(([a, b, c,
        d]) =>
        shape.box(Math.hypot(c - a, d - b), 0.0025, 0.002, [(a + c) / 2, (b + d) / 2, 0.006], [0, 0, Math.atan2(d - b, c - a)])),
    paper(COLOURS.line)));
    // What the grains stand for.
    const key = new THREE.Group();
    key.position.set(0, -(BOARD[1] + KEY[1]) / 2 - 0.02, 0);
    key.add(kit.mesh(shape.box(...KEY, 0.01, [0, 0, -0.006]), kit.paint(COLOURS.dark, {rough: 0.9})),
        kit.mesh(shape.box(...KEY, 0.003, [0, 0, -0.0125]), kit.paint(COLOURS.back, {rough: 0.9})));
    const spots = {fresh: [-0.33, -0.145, 0.029], burning: [0.09, 0.22, 0.029], burnt: [-0.33, -0.175, -0.029]};
    Object.entries(kinds).forEach(([id, one]) => {
        const grain = kit.mesh(one, paper(COLOURS[id]), [spots[id][0], spots[id][2], 0.006]);
        grain.scale.setScalar(SCALE * 1.4);
        key.add(grain);
    });
    const told = sheet(THREE, KEY[0] - 0.02, KEY[1] - 0.01, Object.entries(spots).filter(([id]) => words[id])
        .map(([id, [, x, y]]) => ({text: words[id], at: [x, y], size: LETTERS})));
    [[names, board, 0.008], [told, key, 0.004]].forEach(([one, on, z]) => {
        if (one) {
            one.position.z = z;
            on.add(one);
        }
    });
    board.add(key);
    board.position.set(...RING);
    nodes.chart = plain(board);
    parent.add(board);

    free(kit.piece([shape.box(1.62, 0.04, 0.74, [0, 0.02, -0.06]), shape.box(0.34, 0.14, 0.14, [AXIS[0], 0.105, AXIS[2] - 0.08]),
        ...[-0.2, 0.2].map((x) => shape.rod(0.011, 1.0, [RING[0] + x, 0.54, RING[2] - 0.026]))], kit.paint(COLOURS.base,
            {rough: 0.7})));

    const high = (y) => AXIS[1] + y * SCALE;
    return {
        nodes,
        tags: {
            plug: {at: [-0.6, high(200), 0.1], to: [-5, DECK + DOME + 26, 3]}, piston: {at: [-0.78, high(100), 0.15], to: [-20,
                24, 1]},
            exhaustport: {at: [-0.08, 1.48, 0.1], to: [74, ex1 + 3, 0]}, transfer: {at: [-0.84, high(60), 0.2],
                to: [DUCT.outer * Math.cos(left * RAD), 70, DUCT.outer * Math.sin(left * RAD)]},
            crankshaft: {at: [0.1, high(-20), 0.25], to: [0, 0, -8]}, valve: {at: [-0.8, high(18), 0.15], to: [0, 0, 0]},
            crankcase: {at: [-0.74, high(-62), 0.15], to: [-38, -38, 0]},
        },
        draw(s) {
            const turned = -s.angle * RAD;
            nodes.crankshaft.rotation.z = nodes.valve.rotation.z = hand.rotation.z = turned;
            // Its name stays below the shaft, inside of what is cut out of the disc.
            const [a, b] = [Math.cos(-turned), Math.sin(-turned)];
            const at = arc(37, HOLE.middle, HOLE.middle)[0];
            this.tags.valve.to = [at[0] * a - at[1] * b, at[0] * b + at[1] * a, HOLE.z];
            const pin = [-SIZE.crank * Math.sin(turned), SIZE.crank * Math.cos(turned)];
            nodes.rod.position.set(...pin, 0);
            nodes.rod.rotation.z = Math.asin(pin[0] / SIZE.rod);
            nodes.piston.position.y = SIZE.crank + SIZE.rod - s.down;
            burning.rotation.z = (s.early - FLAME / 2) * RAD;
            spark.visible = s.spark;
            const count = {fresh: 0, burning: 0, burnt: 0};
            grains(s).forEach(({kind, at: place}) => swarms[kind].put(count[kind]++, ...place));
            Object.entries(swarms).forEach(([id, swarm]) => swarm.shown(count[id]));
        },
        dispose() {
            [names, told].filter(Boolean).forEach((one) => one.userData.release());
            [engine, board, ...own].forEach((o) => parent.remove(o));
        },
    };
};
