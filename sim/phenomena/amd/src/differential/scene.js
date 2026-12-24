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
 * The picture of the differential: a car's rear axle seen from behind, its case see-through, all gears with their teeth.
 *
 * @module     vrroomsim_phenomena/differential/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {createDiagram} from 'vrroomsim_phenomena/diagram';
import {CAR, DOES, TEETH, cone, paths} from 'vrroomsim_phenomena/differential/model';

/** The middle of the axle. Left is the car's left, forward is away from the viewer (-z). Wheels and track have their size. */
export const AXLE = [0, 0.64, 0.16];

/** A tooth's module (m): of the gears in the case, and of ring gear and pinion. A choice: larger than in a car. */
const SMALL = 0.009;
const LARGE = 0.0096;

/** Where the pinion's axis meets the axle. */
export const PINION = -0.09;

/** A tooth in modules: how far out of the pitch cone and into it, half as thick there as..., and its flanks' slope. */
export const TOOTH = {out: 0.9, deep: 1.1, half: 0.74, slope: Math.tan(20 * Math.PI / 180)};

/** The case: how far its ends are from the middle, how far out it reaches. */
const CASE = {end: 0.115, r: 0.147};
const SHAFT = 0.018;

const COLOURS = {
    ring: 0xc9a94f, pinion: 0x9a86d8, housing: 0x9fb6c8, left: 0xe8833a, right: 0x3fa7d6, spider: 0x5cc46a, pin: 0xc3cad1,
    lock: 0xc8453b, clamp: 0xff7ac0, tyre: 0x2a2e33, tread: 0x4a5058, rim: 0x9aa3ab, mark: 0xf4f6f8, base: 0x3c434b,
        road: 0x6b6f73, ice: 0xbfe6f5,
    steel: 0xaab2ba, zero: 0x6c757e,
};

const TURN = 2 * Math.PI;
const rad = (deg) => deg * TURN / 360;

/**
 * A bevel gear's measures; its axis is y, its cone's point the origin.
 *
 * @param {number} teeth
 * @param {number} others The other gear's.
 * @param {number} module
 * @returns {Object} {teeth, module, angle (of the pitch cone, rad), far (from the point to the outer end of the teeth)}
 */
export const bevel = (teeth, others, module) => ({teeth, module, angle: rad(cone(teeth, others)),
    far: module / 2 * Math.hypot(teeth, others)});

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written: speed, left, case, right, above, ice, hand, held,
 * wheelheld.
 * @returns {Object} {nodes, tags, draw(state, v), dispose()}
 */
export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = {};
    const own = [];
    const node = (id, ...inside) => {
        nodes[id] = new THREE.Group();
        nodes[id].add(...inside);
        nodes[id].position.set(...AXLE);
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
    const metal = (colour, rough = 0.4) => kit.paint(colour, {metal: 0.4, rough});
    const along = [0, 0, Math.PI / 2];
    const lying = [Math.PI / 2, 0, 0];

    /**
     * A bevel gear as a solid: rings of points round its axis, one joined to the next.
     *
     * @param {Object} g Its measures.
     * @param {Object} how
     * @param {number} how.wide Of the teeth.
     * @param {number} how.back The body behind them.
     * @param {number} [how.hole] Its radius.
     * @param {number} [how.first] Where the first tooth is (rad).
     * @returns {Object} {body, mark}: geometries
     */
    const gear = (g, {wide, back, hole = 0, first = 0}) => {
        const {out, deep, half, slope} = TOOTH;
        const flank = [[-1, -deep], [-1, 0], [-1, out], [1, out], [1, 0], [1, -deep]];
        const round = Array.from({length: g.teeth}, (_, k) => first + k * TURN / g.teeth)
            .flatMap((middle) => flank.map(([side, high]) => ({angle: middle + side * (half - high * slope) * 2 / g.teeth,
                high})));
        const place = (far, high, angle) => {
            const open = g.angle + high * g.module / g.far;
            return [far * Math.sin(open) * Math.cos(angle), far * Math.cos(open), -far * Math.sin(open) * Math.sin(angle)];
        };
        const level = (y, radius) => round.map(({angle}) => [radius * Math.cos(angle), y, -radius * Math.sin(angle)]);
        const near = g.far - wide;
        const low = g.angle - deep * g.module / g.far;
        const behind = g.far * Math.cos(g.angle) + back;
        const front = near * Math.cos(low) - 0.0005;
        const rings = [level(front, hole), round.map(({angle, high}) => place(near, high, angle)),
            round.map(({angle, high}) => place(g.far, high, angle)), level(behind, g.far * Math.sin(low) * 0.96), level(behind,
                hole)];
        if (hole) {
            rings.push(rings[0]);
        }
        const points = [];
        rings.slice(1).forEach((to, i) => to.forEach((_, k) => {
            const n = (k + 1) % to.length;
            const [a, b, c, d] = [rings[i][k], rings[i][n], to[k], to[n]];
            points.push(...a, ...b, ...c, ...b, ...d, ...c);
        }));
        const body = new THREE.BufferGeometry();
        body.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
        body.computeVertexNormals();
        // One tooth is marked: a light strip on it.
        const tip = g.angle + (out + 0.12) * g.module / g.far;
        const middle = g.far - wide / 2;
        const mark = shape.box(g.module * 0.3, wide * 0.96, g.module * (half - out * slope) * 2, null, [0, 0, -tip])
            .translate(middle * Math.sin(tip), middle * Math.cos(tip), 0).applyMatrix4(new THREE.Matrix4().makeRotationY(first));
        return {body, mark};
    };
    const mark = kit.paint(COLOURS.mark, {light: true});
    const geared = (id, g, how, colour, turn) => {
        const made = gear(g, how);
        const group = new THREE.Group();
        const body = kit.mesh(made.body, metal(colour));
        body.name = id;
        group.add(body, plain(kit.mesh(made.mark, mark)));
        group.rotation.set(...turn);
        return group;
    };

    const [side, spider] = [bevel(TEETH.side, TEETH.spider, SMALL), bevel(TEETH.spider, TEETH.side, SMALL)];
    const [ring, pinion] = [bevel(TEETH.ring, TEETH.pinion, LARGE), bevel(TEETH.pinion, TEETH.ring, LARGE)];

    // The drive: ring gear on the left, the pinion before it.
    const large = geared('ring', ring, {wide: 0.045, back: 0.03, hole: 0.158}, COLOURS.ring, along);
    large.position.x = PINION;
    node('ring', large);
    node('driveshaft', geared('pinion', pinion, {wide: 0.045, back: 0.02}, COLOURS.pinion, [-Math.PI / 2, 0, 0]),
        kit.piece([shape.rod(SHAFT, 0.34, [0, 0, -0.39], lying), shape.rod(0.045, 0.02, [0, 0, -0.55], lying)],
            metal(COLOURS.pinion)),
        plain(kit.mesh(shape.box(0.012, 0.008, 0.02, [0, 0.046, -0.55]), mark))).position.x += PINION;

    // The case: two ends, joined by two arms that hold the pin; on its left the flange with the ring gear.
    const flange = PINION - LARGE * TEETH.pinion / 2 - 0.03;
    const disc = (x, r, hole, thick) => shape.pipe(hole, r, thick, [x, 0, 0], along, 64);
    const glass = kit.paint(COLOURS.housing, {clear: 0.38, rough: 0.3});
    node('case', kit.piece([disc(-CASE.end, CASE.r, 0.03, 0.01), disc(CASE.end, CASE.r, 0.03, 0.01),
        disc(flange - 0.006, 0.2, 0.03, 0.012), shape.pipe(0.022, 0.03, 0.14, [flange + 0.01, 0, 0], along, 32),

        ...[-1, 1].map((k) => shape.box(2 * CASE.end - 0.01, 0.012, 0.05, [0, k * (CASE.r - 0.0075), 0]))], glass),
    plain(kit.mesh(shape.box(0.03, 0.004, 0.012, [0.07, CASE.r, 0]), mark)));
    node('pin', kit.mesh(shape.rod(0.011, 2 * CASE.r - 0.004), metal(COLOURS.pin, 0.25)));
    const half = {wide: 0.04, back: 0.018, first: Math.PI / TEETH.spider};
    const spiders = [geared('upper', spider, half, COLOURS.spider, [0, 0, 0]), geared('lower', spider, half, COLOURS.spider, [0,
        0, 0])];
    const lower = new THREE.Group();
    lower.rotation.z = Math.PI;
    lower.add(spiders[1]);
    node('spiders', spiders[0], lower);

    // Left and right: side gear, axle shaft, wheel; all of a side turn as one.
    const track = CAR.track / 2;
    const tread = 0.15;
    [['left', -1], ['right', 1]].forEach(([name, k]) => {
        node(`side${name}`, geared(name, side, {wide: 0.04, back: 0.018}, COLOURS[name], [0, 0, -k * Math.PI / 2]));
        const from = 0.085;
        node(`axle${name}`, kit.mesh(shape.rod(SHAFT, track - from, [k * (track + from) / 2, 0, 0], along), metal(COLOURS[name])),
            // A stripe along it, to see it turn.
            plain(kit.mesh(shape.box(0.32, 0.004, 0.007, [k * 0.45, SHAFT, 0]), mark)));
        const r = CAR.wheel;
        node(`wheel${name}`, kit.piece([shape.lathe([[0.2, -tread / 2], [r - 0.035, -tread / 2], [r - 0.008, -tread / 2 + 0.02],
            [r - 0.008, tread / 2 - 0.02], [r - 0.035, tread / 2], [0.2, tread / 2], [0.2, -tread / 2]], [k * track, 0, 0], along,
        {sides: 72, sharp: true})], kit.paint(COLOURS.tyre, {rough: 0.9})),
        kit.piece(Array.from({length: 11}, (_, i) => shape.box(tread - 0.05, 0.01, 0.03, [k * track, r - 0.005, 0])
            .applyMatrix4(new THREE.Matrix4().makeRotationX((i + 1) * TURN / 12))), kit.paint(COLOURS.tread, {rough: 0.9})),
        plain(kit.mesh(shape.box(tread - 0.05, 0.01, 0.03, [k * track, r - 0.005, 0]), mark)),
        kit.piece([shape.pipe(0.185, 0.202, tread - 0.02, [k * track, 0, 0], along, 64), shape.rod(0.05, 0.05, [k * track, 0, 0],
            along),
            ...Array.from({length: 5}, (_, i) => shape.box(0.03, 0.15, 0.035, [k * track, 0.115, 0])
                .applyMatrix4(new THREE.Matrix4().makeRotationX(i * TURN / 5)))], metal(COLOURS[name], 0.5)));
    });

    // The lock: a plate on the right axle shaft, pressed against the case.
    node('lock', kit.piece([shape.pipe(SHAFT, 0.075, 0.012, [0, 0, 0], along), shape.pipe(SHAFT, 0.032, 0.04, [0.02, 0, 0],
        along)],
        metal(COLOURS.lock)), plain(kit.mesh(shape.box(0.014, 0.006, 0.012, [0, 0.0745, 0]), mark)));

    // The stand, and under each wheel a piece of road.
    const post = (x, z, r = 0.012) => [shape.box(0.03, AXLE[1] - 0.06, 0.03, [x, (AXLE[1] - 0.02) / 2 + 0.004, z]),
        shape.pipe(SHAFT, SHAFT + r, 0.03, [x, AXLE[1], z], z === AXLE[2] ? along : lying, 32)];
    free(kit.piece([shape.box(1.86, 0.04, 1.0, [0, 0.02, -0.03]), ...post(-0.45, AXLE[2]), ...post(0.45, AXLE[2]),
        ...post(PINION, AXLE[2] - 0.44)], kit.paint(COLOURS.base, {rough: 0.7})));
    const ROAD = AXLE[1] - CAR.wheel;
    const roads = [-1, 1].map((k) => {
        const road = new THREE.Group();
        road.add(kit.mesh(shape.box(0.28, 0.05, 0.62, [0, -0.025, 0]), kit.paint(COLOURS.road, {rough: 0.95})),
            kit.mesh(shape.box(0.2, 0.2, 0.3, [0, -0.15, 0]), kit.paint(COLOURS.base, {rough: 0.7})));
        const ice = new THREE.Group();
        ice.add(kit.mesh(shape.box(0.284, 0.012, 0.624, [0, -0.005, 0]), kit.paint(COLOURS.ice, {rough: 0.1})),
            kit.piece([[-0.06, 0.2, 0.5], [0.05, 0.12, -0.4], [0.02, 0.26, 1.2], [-0.03, -0.18, 0.9], [0.07, -0.24, -0.7]]
                .map(([x, z, a]) => shape.box(0.09, 0.001, 0.003, [x, 0.0015, z], [0, a, 0])), mark));
        road.add(ice);
        road.position.set(k * track, ROAD, AXLE[2]);
        free(road);
        return {road, ice};
    });
    // What holds the drive shaft while a wheel is turned by hand.
        const clamp = free(kit.piece([[-1, 1].map((k) => shape.box(0.03, 0.09, 0.05, [k * (SHAFT + 0.014), 0, 0])),
        shape.box(0.1, 0.02, 0.05, [0, 0.055, 0]), shape.box(0.03, 0.2, 0.03, [0, 0.165, 0])].flat(), metal(COLOURS.clamp)));
    clamp.position.set(PINION, AXLE[1], AXLE[2] - 0.34);
    // And what holds the left wheel: it stands on the lowered road, one jaw on each side of the tyre.
    const jaws = free(kit.piece([...[-1, 1].map((k) => shape.box(0.03, 0.2, 0.12, [k * (tread / 2 + 0.017), 0.1, 0])),
        shape.box(tread + 0.064, 0.03, 0.12, [0, 0.015, 0])], metal(COLOURS.clamp)));
    const signs = Object.fromEntries([['ice', 0.2], ['hand', 0.2], ['held', 0.6], ['wheelheld', 0.2]].map(([id, before]) => {
        const sign = words[id] ? kit.plate(words[id], before) : null;
        return [id, sign && free(sign)];
    }));

    // Two diagrams: how fast each side turns, with the case always half-way between; and the ways of the wheels from above.
    const [WIDE, TALL] = [0.6, 0.4];
    const [LOW, HIGH] = [-1, 2.2];
    const high = (x) => (x - LOW) / (HIGH - LOW);
    const places = [0.17, 0.5, 0.83];
    const speeds = createDiagram(THREE, kit, {wide: WIDE, tall: TALL, large: 1.35,
        across: {marks: ['left', 'case', 'right'].map((id, i) => [places[i], words[id] || ''])},
        up: {word: words.speed, marks: [-1, 0, 1, 2].map((x) => [high(x), String(x).replace('-', '−')])}});
    // The plan's scale: so many m of the diagram to 1 m of road.
    const PLAN = 0.135;
    const plan = createDiagram(THREE, kit, {wide: WIDE, tall: TALL, large: 1.35, axes: false, across: {word: words.above,
        marks: []},
        up: {marks: []}});
    const spot = ([x, y]) => [0.5 + x * PLAN / WIDE, 0.16 + y * PLAN / TALL];
    [speeds, plan].forEach((board, i) => {
        board.dot(null);
        board.group.position.set(i ? 0.44 : -0.42, 1.36, -0.2);
    });
    node('speeds', speeds.group).position.set(0, 0, 0);
    node('paths', plan.group).position.set(0, 0, 0);
    free(kit.piece([-0.42, 0.44].map((x) => shape.rod(0.011, 1.14, [x, 0.6, -0.225])), kit.paint(COLOURS.base, {rough: 0.7})));
    const [zero, end] = [speeds.spot(0, high(0)), speeds.spot(1, high(0))];
    speeds.group.add(plain(kit.mesh(shape.box(end[0] - zero[0], 0.002, 0.002, [(zero[0] + end[0]) / 2, zero[1], 0]),
        kit.paint(COLOURS.zero, {light: true}))));
    const bar = speeds.live(2, COLOURS.mark);
    const dots = plain(kit.swarm(3, shape.ball(0.014, null, 16), kit.paint(0xffffff, {light: true})));
    speeds.group.add(dots);
    const POINTS = 41;
    const ways = [plan.live(POINTS, COLOURS.left, 0.009), plan.live(POINTS, COLOURS.right, 0.009)];
    const wheels = [-1, 1].map((k) => [spot([k * track, 0]), COLOURS[k < 0 ? 'left' : 'right']]);
    plan.group.add(plain(kit.mesh(shape.box(CAR.track * PLAN, 0.004, 0.003, plan.spot(...spot([0, 0]))), kit.paint(COLOURS.steel,
        {light: true}))),
        ...wheels.map(([at, colour]) => plain(kit.mesh(shape.box(tread * PLAN, 2 * CAR.wheel * PLAN, 0.006, plan.spot(...at)),
            kit.paint(colour, {light: true})))));
    const tips = plain(kit.swarm(2, shape.ball(0.011, null, 12), kit.paint(0xffffff, {light: true})));
    plan.group.add(tips);

    // The parts named at the start, not all at once: every part has its card. [Name's place, the spot it points to, by which
    // speed it
    // turns]: the spot stays where one sees it, while the part turns under it.
    const spots = {
        ring: [[-0.36, 1.0, 0.2], [PINION - 0.066, 0.2, 0.05], 'carrier'], 'case': [[0.3, 0.92, 0.3], [CASE.end, 0.1, 0.1],
            'carrier'],
        lock: [[0.36, 0.78, 0.35], [0, 0.06, 0.045], 'right'], wheelleft: [[-0.76, 1.04, 0.2], [-track, 0.25, 0.16], 'left'],
        wheelright: [[0.76, 1.04, 0.2], [track, 0.25, 0.16], 'right'], spiders: [[0.02, 0.97, 0.35], [0, 0.128, 0], null],
    };
    const tags = Object.fromEntries(Object.entries(spots).map(([id, [place, to]]) => [id, {at: place, to: to.slice()}]));

    return {
        nodes,
        tags,
        draw(s, v) {
            const {turned} = s;
            // Forward is away from the viewer: the tops go that way.
            [['case', 'carrier'], ['ring', 'carrier'], ['pin', 'carrier'], ['spiders', 'carrier'], ['sideleft', 'left'],
                ['axleleft', 'left'],
                ['wheelleft', 'left'], ['sideright', 'right'], ['axleright', 'right'], ['wheelright', 'right'], ['lock', 'right']]
                .forEach(([id, by]) => {
                    nodes[id].rotation.x = -turned[by];
                });
            nodes.driveshaft.rotation.z = turned.pinion;
            Object.entries(spots).forEach(([id, [, [x, y, z], by]]) => {
                const [a, b] = by ? [Math.cos(turned[by]), Math.sin(turned[by])] : [Math.sign(Math.cos(turned.carrier)) || 1, 0];
                tags[id].to.splice(0, 3, x, y * a - z * b, y * b + z * a);
            });
            // Each spider gear turns the same way, seen from its own end of the pin.
            spiders.forEach((one) => {
                one.rotation.y = turned.spider;
            });
            nodes.lock.position.x = AXLE[0] + CASE.end + 0.0111 + 0.04 * (1 - s.lock);
                        // The axle stays in its place; the road goes down instead.
            const low = ROAD - 0.06 * s.raised;
            roads.forEach(({road, ice}, i) => {
                road.position.y = low;
                ice.visible = s.ice === i;
            });
            clamp.visible = s.holds.shaft;
            jaws.visible = s.holds.wheel;
            jaws.position.set(-track, low, AXLE[2]);
            const show = (id, on, x, y, z = AXLE[2] + 0.36) => {
                if (signs[id]) {
                    signs[id].visible = on;
                    signs[id].position.set(x, y, z);
                }
            };
            show('ice', s.ice !== null, (s.ice ? 1 : -1) * track, ROAD + 0.02);
            show('hand', s.doing === DOES.held, -track, ROAD + 0.02);
            show('wheelheld', s.holds.wheel, -track, ROAD + 0.02);
            show('held', s.holds.shaft, PINION, AXLE[1] + 0.3, AXLE[2] - 0.34);

            const whole = v.speed / CAR.wheel;
            const list = [s.speeds.left, s.speeds.carrier, s.speeds.right].map((w) => high(w / whole));
            bar.set([[places[0], list[0]], [places[2], list[2]]]);
            list.forEach((y, i) => {
                const [a, b] = speeds.spot(places[i], y);
                dots.put(i, a, b, 0.006, 1, [COLOURS.left, COLOURS.housing, COLOURS.right][i]);
            });
            const way = paths(s, v, 2, POINTS);
            ways.forEach((line, i) => {
                line.mesh.visible = way !== null;
                if (way) {
                    const own = way[i ? 'right' : 'left'];
                    line.set(own.map(spot));
                    const [a, b] = plan.spot(...spot(own[POINTS - 1]));
                    tips.put(i, a, b, 0.004, 1, i ? COLOURS.right : COLOURS.left);
                }
            });
            tips.shown(way ? 2 : 0);
        },
        dispose() {
            speeds.dispose();
            plan.dispose();
            Object.values(signs).filter(Boolean).forEach((sign) => {
                sign.material.map.dispose();
                sign.material.dispose();
            });
            Object.values(nodes).concat(own).forEach((o) => parent.remove(o));
        },
    };
};
