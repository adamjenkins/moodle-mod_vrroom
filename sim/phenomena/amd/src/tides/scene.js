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
 * The tides, as one sees them (dev-docs phenomena/facts/32-tides.md).
 *
 * A round table, seen from above the north pole: the way to the Moon to the right, north up. On it either the ideal ocean, a
 * globe of water without land, or the real one: a basin with land round it, and behind it a port's curve. Never both.
 *
 * @module     vrroomsim_phenomena/tides/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createStrips} from 'vrroomsim_phenomena/strip';
import {PORTS, basin, towards, water} from 'vrroomsim_phenomena/tides/model';

const RAD = Math.PI / 180;

/** @var {number} The table's top and radius; the middle of the globe above it (m). */
const TOP = 0.72;
const TABLE = 0.8;
const MIDDLE = 1.12;

/** @var {number} The sea floor's radius, the calm water's, and how high a metre of tide is drawn (m): about 4 million times. */
const FLOOR = 0.225;
const CALM = 0.28;
const TIDE = 0.15;

/** @var {number} How long the sideways pull is drawn (m for a m/s2), and how far away the Moon is at its mean distance (m). */
const PULL = 0.1e6;
const MOONAT = 0.57;

/** @var {Object} The basin: its radius, the calm water and the land above the table, how high the tide is drawn at the shore. */
const BASIN = {r: 0.5, calm: 0.13, land: 0.2, tide: 0.05};

/** @var {Object} The board with the curve: its middle, how wide and high the paper is (m). */
const BOARD = {at: [0, 1.25, 0], wide: 1.3, high: 0.5};

/** @var {number[]} What the board reaches up to (m): the smallest that a port's highest water fits in. */
const REACH = [0.5, 1.5, 2.5, 4];

const AWAY = [0, -60, 0];
const LINES = 1440;

const COLOURS = {stand: 0x3b4148, top: 0x59646c, floor: 0x9a8a6a, line: 0x5d5138, water: 0x4fa6df, calm: 0xf4f6f8, moon: 0xd9d9d4,
    night: 0x23262b, sun: 0xffd34d, moonway: 0xd9d9d4, pull: 0xc8ff3d, place: 0xb13fc4, land: 0x8d8259, shore: 0xc9b98a,
    paper: 0xf4f1e8, ink: 0x1f4e79, grid: 0xb3b0a6, dark: 0x4a4d50, now: 0xe0442e, still: 0x15181c, high: 0xffa62b, axis: 0x15181c};

/** @var {string[]} The parts of each scene. */
const IDEAL = ['floor', 'ocean', 'calm', 'moon', 'sun', 'pull', 'place', 'axis'];
const BASINS = ['basin', 'land', 'still', 'highwater'];
const PORT = ['curve', 'now'];

export const create = (THREE, {parent, kit, words = {}}) => {
    const {paint, mesh, shape, piece, arrow} = kit;
    const {strip, dispose} = createStrips(THREE);
    const nodes = Object.fromEntries([...IDEAL, ...BASINS, ...PORT].map((id) => {
        const group = new THREE.Group();
        parent.add(group);
        return [id, group];
    }));
    // Whether a part shows is its layer's business; which scene it belongs to, that of what is in it.
    const inner = Object.fromEntries(Object.entries(nodes).map(([id, node]) => {
        const group = new THREE.Group();
        node.add(group);
        return [id, group];
    }));
    const plain = (made) => {
        made.userData.plain = true;
        return made;
    };
    const shine = {light: true, both: true};
    const own = [];
    // The table of the globe and the basin; the board of a port stands alone.
    const table = new THREE.Group();
    parent.add(table);
    table.add(piece([shape.rod(0.34, 0.05, [0, 0.025, 0]), shape.rod(0.09, TOP - 0.05, [0, TOP / 2, 0])], paint(COLOURS.stand)),
        mesh(shape.rod(TABLE, 0.04, [0, TOP - 0.02, 0], null, {sides: 64}), paint(COLOURS.top, {rough: 0.9})));

    // ---- The ideal ocean: a globe all under water. [to the Moon, north, east] of the model is [x, y, -z] here.
    const out = (way, r) => [way[0] * r, MIDDLE + way[1] * r, -way[2] * r];
    const floor = new THREE.Group();
    floor.position.y = MIDDLE;
    // Lines from pole to pole: one sees it turn.
    floor.add(mesh(new THREE.SphereGeometry(FLOOR, 40, 26), paint(COLOURS.floor, {rough: 1})),
        plain(piece(Array.from({length: 6}, (_, i) => shape.tube(Array.from({length: 24}, (__, k) => {
            const [x, y, z] = towards(i * 30, k * 15);
            return [x * FLOOR, y * FLOOR, z * FLOOR];
        }), 0.0025, {sides: 5, steps: 48, closed: true})), paint(COLOURS.line))));
    inner.floor.add(floor);
    const sea = new THREE.SphereGeometry(1, 72, 44);
    own.push(sea);
    const ways = Array.from({length: sea.attributes.position.count}, (_, i) => {
        const p = sea.attributes.position;
        return [p.getX(i), p.getY(i), -p.getZ(i)];
    });
    const ocean = plain(new THREE.Mesh(sea, paint(COLOURS.water, {clear: 0.5, rough: 0.25})));
    ocean.frustumCulled = false;
    inner.ocean.add(ocean);
    // Where the water would stand without Moon and Sun: round the equator, and upright through the poles.
    const dashes = (point) => Array.from({length: 40}, (_, i) => shape.tube([0, 3, 6].map((more) =>
        point((i * 9 + more - 3) * RAD)), 0.003, {sides: 5, steps: 3}));
    inner.calm.add(plain(piece([...dashes((a) => [Math.cos(a) * CALM, MIDDLE, Math.sin(a) * CALM]),
        ...dashes((a) => [Math.cos(a) * CALM, MIDDLE + Math.sin(a) * CALM, 0])], paint(COLOURS.calm, {light: true}))));
    // The axis, and which way the Earth turns.
    const spin = Array.from({length: 11}, (_, i) => [Math.cos((i * 24 - 30) * RAD) * 0.07, MIDDLE + 0.37,
        -Math.sin((i * 24 - 30) * RAD) * 0.07]);
    const spinhead = plain(arrow(paint(COLOURS.calm, {light: true}), 0.005));
    spinhead.set(spin[9], spin[10].map((x, k) => x + (x - spin[9][k]) * 0.9));
    inner.axis.add(plain(mesh(shape.rod(0.005, 0.8, [0, MIDDLE, 0], null, {sides: 10}), paint(COLOURS.axis))),
        plain(mesh(shape.tube(spin, 0.005, {sides: 6}), paint(COLOURS.calm, {light: true}))), spinhead);

    // A bar without a head: where something is, not which way it goes.
    const bar = (colour, thick) => {
        const made = plain(mesh(shape.rod(thick, 1, [0, 0.5, 0], null, {sides: 10}), paint(colour, {light: true})));
        const upright = new THREE.Vector3(0, 1, 0);
        return {made, set(a, b) {
            const way = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
            made.position.set(...a);
            made.scale.set(1, way.length(), 1);
            made.quaternion.setFromUnitVectors(upright, way.normalize());
        }};
    };

    // The Moon, one half of it lit by the Sun; a line to the Earth's middle; the way to the Sun.
    const ball = new THREE.Group();
    const R = FLOOR * 0.273;
    ball.add(plain(mesh(new THREE.SphereGeometry(R, 28, 18, -Math.PI / 2, Math.PI), paint(COLOURS.moon, {rough: 0.9}))),
        plain(mesh(new THREE.SphereGeometry(R, 28, 18, Math.PI / 2, Math.PI), paint(COLOURS.night, {rough: 1}))));
    const moonway = bar(COLOURS.moonway, 0.003);
    inner.moon.add(ball, moonway.made);
    const sunways = [-0.05, 0, 0.05].map((off) => ({off, made: plain(arrow(paint(COLOURS.sun, {light: true}), 0.007))}));
    inner.sun.add(...sunways.map(({made}) => made));

    // The pull along the ground, on two rings: round the equator, and upright through the poles.
    const spots = [...Array.from({length: 16}, (_, i) => towards(i * 22.5 + 11.25, 0)),
        ...Array.from({length: 16}, (_, i) => towards(0, i * 22.5 + 11.25))];
    const many = (geometry) => {
        own.push(geometry);
        const made = plain(new THREE.InstancedMesh(geometry, paint(COLOURS.pull, {light: true}), spots.length));
        made.frustumCulled = false;
        inner.pull.add(made);
        return made;
    };
    const shafts = many(shape.rod(1, 1, [0, 0.5, 0], null, {sides: 8}));
    const heads = many(shape.rod(1, 1, [0, 0.5, 0], null, {top: 0, sides: 12}));
    // The place: a pole with a flag, and a ring on it where the water is.
    const pole = bar(COLOURS.place, 0.005);
    const flag = strip(2, paint(COLOURS.place, shine), [0, 1, 0]);
    const buoy = plain(mesh(shape.pipe(0.008, 0.02, 0.012, null, null, 20), paint(COLOURS.place, {light: true})));
    inner.place.add(pole.made, flag, buoy);

    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const drawIdeal = (s) => {
        floor.rotation.y = s.place * RAD;
        ways.forEach((way, i) => {
            const {high, side} = water(way, s.bodies);
            const r = CALM + high * TIDE;
            sea.attributes.position.setXYZ(i, way[0] * r, MIDDLE + way[1] * r, -way[2] * r);
            // Its slope is the sideways pull divided by gravity, as many times steeper as it is drawn higher.
            const steep = 6.371e6 / 9.81 * TIDE / r;
            const n = way.map((x, k) => x - side[k] * steep);
            const long = Math.hypot(...n);
            sea.attributes.normal.setXYZ(i, n[0] / long, n[1] / long, -n[2] / long);
        });
        sea.attributes.position.needsUpdate = true;
        sea.attributes.normal.needsUpdate = true;
        spots.forEach((way, i) => {
            const {high, side} = water(way, s.bodies);
            const size = Math.hypot(...side);
            const long = size * PULL;
            const from = new THREE.Vector3(...out(way, CALM + high * TIDE + 0.012));
            const to = new THREE.Vector3(side[0], side[1], -side[2]).divideScalar(size || 1);
            turn.setFromUnitVectors(up, to);
            // Where there is hardly any pull there is no arrow.
            const on = long > 0.008 ? 1 : 0;
            const head = Math.min(0.026, long * 0.6);
            const body = long - head;
            shafts.setMatrixAt(i, matrix.compose(from, turn, new THREE.Vector3(0.0035 * on, body * on, 0.0035 * on)));
            heads.setMatrixAt(i, matrix.compose(from.clone().addScaledVector(to, body), turn,
                new THREE.Vector3(head * 0.4 * on, head * on, head * 0.4 * on)));
        });
        shafts.instanceMatrix.needsUpdate = true;
        heads.instanceMatrix.needsUpdate = true;
        // The Moon stays to the right, the Sun goes round.
        const far = MOONAT * s.away / 384400;
        const moon = towards(0, s.tilt);
        ball.position.set(...out(moon, far));
        const phase = s.phase * RAD;
        const [sx, sz] = [Math.cos(phase), Math.sin(phase)];
        ball.rotation.y = -phase + Math.PI;
        moonway.set(out(moon, CALM + 0.16), out(moon, far - R - 0.012));
        inner.moon.visible = s.pull !== 1;
        inner.sun.visible = s.pull !== 0;
        sunways.forEach(({off, made}) => made.set([sx * 0.67 - sz * off, TOP + 0.012, sz * 0.67 + sx * off],
            [sx * 0.785 - sz * off, TOP + 0.012, sz * 0.785 + sx * off]));
        // The place: a pole on the sea floor, and the water at it.
        const here = towards(s.place, s.north);
        const level = CALM + s.now * TIDE;
        pole.set(out(here, FLOOR), out(here, 0.4));
        buoy.position.set(...out(here, level));
        buoy.quaternion.copy(pole.made.quaternion);
        // The flag hangs from the pole's end, along the way the Earth turns.
        const [fx, fy, fz] = out(here, 0.4);
        const [bx2, by2, bz2] = out(here, 0.36);
        const [ax, az] = [Math.cos((s.place + 90) * RAD) * 0.07, -Math.sin((s.place + 90) * RAD) * 0.07];
        flag.pair(0, [fx, fy, fz], [bx2, by2, bz2]);
        flag.pair(1, [fx + ax, fy, fz + az], [bx2 + ax, by2, bz2 + az]);
        return {
            floor: {at: [-0.32, 0.84, 0.5], to: [Math.cos(2.4) * FLOOR * 0.8, MIDDLE - 0.12, 0.13]},
            ocean: {at: [-0.74, 1.2, 0.05], to: out(towards(190, 8), CALM + 0.03)},
            calm: {at: [0.3, 0.86, 0.42], to: [Math.cos(1.1) * CALM, MIDDLE, Math.sin(1.1) * CALM]},
            moon: {at: [far + 0.08, out(moon, far)[1] + 0.17, 0], to: out(moon, far)},
            sun: {at: [sx * 0.74, TOP + 0.14, sz * 0.74], to: [sx * 0.74, TOP + 0.02, sz * 0.74]},
            place: {at: out(here, 0.44).map((c, k) => c + (k === 1 ? 0.42 : 0)), to: out(here, 0.4)},
        };
    };

    // ---- The real ocean: x is east, -z is north.
    const ring = (r) => Array.from({length: 64}, (_, i) => [Math.cos(i / 32 * Math.PI) * r, Math.sin(i / 32 * Math.PI) * r]);
    const flat = [-Math.PI / 2, 0, 0];
    inner.land.add(mesh(shape.plate(ring(0.7), BASIN.land, {holes: [ring(BASIN.r).reverse()], at: [0, TOP, 0], turn: flat}),
        paint(COLOURS.land, {rough: 1})));
    // A light line on the wall: the calm water.
    inner.land.add(plain(mesh(shape.pipe(BASIN.r - 0.004, BASIN.r, 0.004, [0, TOP + BASIN.calm, 0], null, 64),
        paint(COLOURS.calm, {light: true}))));
    const simple = words.simple ? kit.plate(words.simple) : null;
    if (simple) {
        simple.position.set(0, TOP - 0.1, 0.86);
        simple.userData.plain = true;
        inner.basin.add(simple);
    }
    const shores = ['east', 'north', 'west', 'south'].map((id, i) => {
        const made = words[id] ? kit.plate(words[id]) : null;
        if (made) {
            const [x, z] = [Math.cos(i * Math.PI / 2), -Math.sin(i * Math.PI / 2)];
            made.position.set(x * 0.62, TOP + BASIN.land + 0.05, z * 0.62);
            made.userData.plain = true;
            inner.land.add(made);
        }
        return made;
    });
    const lake = new THREE.Group();
    lake.position.y = TOP + BASIN.calm;
    lake.add(mesh(shape.rod(BASIN.r - 0.003, 0.02, [0, -0.01, 0], null, {sides: 64}), paint(COLOURS.water, {rough: 0.3})),
        // Rings on the water, on which one sees it lean.
        plain(piece([0.17, 0.33].map((r) => shape.pipe(r - 0.002, r + 0.002, 0.002, [0, 0.001, 0], null, 48)),
            paint(COLOURS.calm, {light: true}))));
    inner.basin.add(lake);
    inner.still.add(plain(piece([shape.rod(0.008, 0.2, [0, TOP + 0.1, 0]), shape.ball(0.022, [0, TOP + 0.2, 0], 16)],
        paint(COLOURS.still, {rough: 0.6}))));
    const crest = plain(arrow(paint(COLOURS.high, {light: true}), 0.011));
    const runs = strip(24, paint(COLOURS.high, shine), [0, 1, 0]);
    const runshead = plain(arrow(paint(COLOURS.high, {light: true}), 0.009));
    inner.highwater.add(crest, runs, runshead);

    // The board with the curve.
    const board = (x, y, off) => [BOARD.at[0] + x * BOARD.wide, BOARD.at[1] + y * BOARD.high / 2, BOARD.at[2] + off];
    const [bx, by, bz] = BOARD.at;
    inner.curve.add(piece([shape.box(BOARD.wide + 0.06, BOARD.high + 0.06, 0.02, [bx, by, bz - 0.014]),
        ...[-0.4, 0.4].map((x) => shape.box(0.04, by - 0.2, 0.03, [x, (by - 0.2) / 2, bz - 0.03]))], paint(COLOURS.stand)),
        mesh(shape.box(BOARD.wide, BOARD.high, 0.006, [bx, by, bz - 0.003]), paint(COLOURS.paper)));
    const marks = strip(2 * 34, paint(COLOURS.grid, shine), [0, 0, 1], 2);
    const middle = strip(2, paint(COLOURS.dark, shine), [0, 0, 1]);
    const line = strip(LINES, paint(COLOURS.ink, shine), [0, 0, 1]);
    [board(-0.5, 0, 0.0015), board(0.5, 0, 0.0015)].forEach((p, i) =>
        middle.pair(i, [p[0], p[1] + 0.0015, p[2]], [p[0], p[1] - 0.0015, p[2]]));
    inner.curve.add(marks, middle, line);
    const ends = REACH.map((reach) => ['above', 'below'].map((id, k) => {
        const made = words[id] ? kit.plate(words[id].replace('{n}', reach)) : null;
        if (made) {
            made.position.set(bx - BOARD.wide / 2 - 0.13, by + (k ? -1 : 1) * BOARD.high / 2 * 0.9, bz + 0.02);
            made.userData.plain = true;
            inner.curve.add(made);
        }
        return made;
    }));
    const spans = ['two', 'month'].map((id) => {
        const made = words[id] ? kit.plate(words[id]) : null;
        if (made) {
            made.position.set(bx, by - BOARD.high / 2 - 0.07, bz + 0.03);
            made.userData.plain = true;
            inner.curve.add(made);
        }
        return made;
    });
    // Which port it is, large, above the paper.
    const ports = PORTS.map(({id}) => {
        const made = words[id] ? kit.plate(words[id]) : null;
        if (made) {
            made.scale.multiplyScalar(2);
            made.position.set(bx, by + BOARD.high / 2 + 0.24, bz + 0.03);
            made.userData.plain = true;
            inner.curve.add(made);
        }
        return made;
    });
    const cursor = strip(2, paint(COLOURS.now, shine), [0, 0, 1]);
    const dot = plain(mesh(shape.ball(0.016, null, 14), paint(COLOURS.now, {light: true})));
    inner.now.add(cursor, dot);

    const drawBasin = (s) => {
        const [ex, nx] = [basin(1, 0, s.hours, s.half), basin(0, 1, s.hours, s.half)];
        // A plane that leans the way of high water.
        const lean = BASIN.tide / BASIN.r;
        lake.quaternion.setFromUnitVectors(up, new THREE.Vector3(-ex * lean, 1, nx * lean).normalize());
        const angle = s.turned * RAD;
        const shore = (a, r, y) => [Math.cos(a) * r, TOP + y, -Math.sin(a) * r];
        crest.set(shore(angle, BASIN.r - 0.02, BASIN.land + 0.2), shore(angle, BASIN.r - 0.02, BASIN.calm + BASIN.tide + 0.012));
        // Which way it runs, on the land round the basin.
        const way = s.half ? -1 : 1;
        const height = BASIN.land + 0.006;
        for (let i = 0; i < 24; i++) {
            const a = angle + way * (12 + i * 1.6) * RAD;
            runs.pair(i, shore(a, 0.565, height), shore(a, 0.551, height));
        }
        const last = angle + way * 49 * RAD;
        const tip = angle + way * 56 * RAD;
        runshead.set(shore(last, 0.558, height), shore(tip, 0.562, height));
        return {
            still: {at: [0, TOP + 0.36, 0.05], to: [0, TOP + 0.21, 0]},
            highwater: {at: shore(angle, BASIN.r + 0.02, BASIN.land + 0.27), to: shore(angle, BASIN.r - 0.02, BASIN.land + 0.19)},
        };
    };

    const drawPort = (s) => {
        const count = s.curve.length;
        const most = PORTS[s.port].high.reduce((sum, x) => sum + x, 0);
        const reach = REACH.findIndex((x) => x >= most);
        const y = (i) => s.curve[i] / REACH[reach];
        const thick = s.span > 48 ? 0.0016 : 0.0032;
        for (let i = 0; i < count; i++) {
            const p = board(i / (count - 1) - 0.5, y(i), 0.003);
            const q = board((i + 1) / (count - 1) - 0.5, y(Math.min(count - 1, i + 1)), 0.003);
            // Equally thick where it is steep: across its way.
            const step = [q[0] - p[0], q[1] - p[1]];
            const long = Math.hypot(...step) || 1;
            const [wx, wy] = i < count - 1 ? [-step[1] / long * thick, step[0] / long * thick] : [0, thick];
            line.pair(i, [p[0] + wx, p[1] + wy, p[2]], [p[0] - wx, p[1] - wy, p[2]]);
        }
        line.upTo((count - 1) / (LINES - 1));
        // A line each 12 hours; for a month each day.
        const every = s.span > 48 ? 24 : 12;
        const first = Math.ceil(s.from / every - 1e-9) * every;
        for (let i = 0; i < 34; i++) {
            const at = (first + i * every - s.from) / s.span;
            const on = at <= 1 + 1e-9 ? 0.0012 : 0;
            const x = Math.min(1, at) - 0.5;
            [1, -1].forEach((end, k) => {
                const [mx, my, mz] = board(x, end, 0.001);
                marks.pair(i * 2 + k, [mx - on, my, mz], [mx + on, my, mz]);
            });
        }
        const now = board(s.at - 0.5, s.now / REACH[reach], 0.006);
        [1, -1].forEach((end, i) => {
            const p = board(s.at - 0.5, end, 0.004);
            cursor.pair(i, [p[0] - 0.002, p[1], p[2]], [p[0] + 0.002, p[1], p[2]]);
        });
        dot.position.set(...now);
        ends.forEach((pair, i) => pair.filter(Boolean).forEach((made) => {
            made.visible = i === reach;
        }));
        spans.forEach((made, i) => {
            if (made) {
                made.visible = i === Number(s.span > 48);
            }
        });
        ports.forEach((made, i) => {
            if (made) {
                made.visible = i === s.port;
            }
        });
        return {
            curve: {at: [bx + 0.42, by + BOARD.high / 2 + 0.09, bz + 0.03], to: board(0.33, 0.95, 0.01)},
            now: {at: [now[0], by + BOARD.high / 2 + 0.09, bz + 0.03], to: now},
        };
    };

    const tags = Object.fromEntries(['floor', 'ocean', 'calm', 'moon', 'sun', 'place', 'still', 'highwater', 'curve', 'now']
        .map((id) => [id, {at: [...AWAY], to: [...AWAY]}]));
    const whole = words.whole ? kit.plate(words.whole) : null;
    if (whole) {
        whole.position.set(0, TOP - 0.1, 0.86);
        whole.userData.plain = true;
        inner.ocean.add(whole);
    }
    const plates = [simple, whole, ...shores, ...ends.flat(), ...spans, ...ports].filter(Boolean);

    return {
        nodes: nodes,
        tags: tags,
        handles: [],
        draw(s) {
            const scenes = {ideal: [IDEAL, drawIdeal], basin: [BASINS, drawBasin], port: [PORT, drawPort]};
            Object.entries(scenes).forEach(([id, [list]]) => list.forEach((part) => {
                inner[part].visible = id === s.scene;
            }));
            table.visible = s.scene !== 'port';
            const places = scenes[s.scene][1](s);
            Object.entries(tags).forEach(([id, tag]) => ['at', 'to'].forEach((end) =>
                tag[end].splice(0, 3, ...(places[id] && inner[id].visible ? places[id][end] : AWAY))));
        },
        dispose() {
            dispose();
            own.forEach((geometry) => geometry.dispose());
            [shafts, heads].forEach((made) => made.dispose());
            plates.forEach((made) => {
                made.material.map.dispose();
                made.material.dispose();
            });
        },
    };
};
