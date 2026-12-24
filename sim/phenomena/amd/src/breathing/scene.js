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
 * The picture of breathing: a chest from the front, cut open; beside it some alveoli with their capillary, and two graphs.
 *
 * The chest is one scanned body, the lungs in it are another's (models/breathing.md). Its movement is in the file: one key shape
 * for the way down of the diaphragm, one for the swing of the ribs. The alveoli are drawn; each has a capillary beside it.
 *
 * @module     vrroomsim_phenomena/breathing/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {CAPILLARIES, CROSSINGS, GAS, air, blood, real} from 'vrroomsim_phenomena/breathing/model';
import {createDiagram} from 'vrroomsim_phenomena/diagram';

/** The chest: so many times its size, and what is moved to where (m): a place of the body, a place of the exhibit. */
const SCALE = 2.3;
const BODY = [0, 1.19, 0.1];
const CHEST = [-0.36, 0.95, 0];

/** The key shapes stand for a descent of so many cm, and for a breath up to full lungs of so many mL. */
const LOWEST = 5.5;
const FULLEST = 3600;

/** The close-up: its middle, its radius, how far its alveoli are apart, how deep they are, how thick the wall is (m). */
const CLOSE = [0.45, 1.27, 0.06];
const RIM = 0.27;
const APART = 0.185;
const DEEP = 0.085;
const WALL = 0.036;

/** Directions round an alveolus, rows from its opening to its bottom, and how far a gap in a wall reaches (directions). */
const ROUND = 72;
const ROWS = 9;
const GAP = 5;

/** A capillary's half width, how far in front of the cut, and a red cell's radius (m). */
const VESSEL = 0.012;
const FRONT = 0.004;
const CELL = 0.0098;
const CELLS = 6;

/**
 * The capillaries: where each comes in (degrees round the middle), how far round the middle alveolus it goes on, the radius of the
 * small vessels that bring and take the blood, and how far from the middle the blood begins and ends to be beside the air (m).
 */
const ENTRIES = [180, 300, 60];
const TURN = 60;
const LARGER = 0.0165;
const BESIDE = [0.165, 0.238];

/** How far from the capillary a molecule begins or ends its way (m), and how large molecules are drawn (times). */
const AWAY = 0.05;
const MOLECULE = 0.86;

/**
 * The graphs: axes (m), how much larger than usual they are written, how high a word in them is (m), where the upper one is and how
 * far down the other, how far both lean back to be read from above (radians); points of a curve, and the air at the bottom and at
 * the top (L).
 */
const GRAPH = {wide: 0.58, tall: 0.2, large: 1.7, word: 0.036, x: 0.5, y: 0.75, z: 0.08,
    down: {volume: 0, pressure: 0.405}, lean: 0.3};
const POINTS = 241;
const LITRES = [0, 6.2];

/** The pressures of a quiet and of a deep breath, bottom to top (mmHg); 0 lies at the same height in both. */
const PRESSURES = [[-8, 2], [-20, 5]];

const COLOURS = {loberu: 0xe8a3a0, loberm: 0xf0c08f, loberl: 0xc97f86, lobelu: 0xe8a3a0, lobell: 0xc97f86, pleura: 0x9fc4d8,
    fluid: 0x3f86ad, ribs: 0xeadfc8, cartilage: 0xf4f8fa, spine: 0xd6c8ab, windpipe: 0xe9c3b4, rings: 0xf4f8fa, bronchi: 0xf6e3b8,
    mains: 0xe3b97a, relaxed: 0xa8635a, contracted: 0xe0342b, heart: 0x9c3b3f, air: 0x4aa3ff, wall: 0xb86f6c, alveolus: 0xf0c4b8,
    poor: 0x2f56c8, rich: 0xe01f2d, followed: 0xffd23f, oxygen: 0xffffff, carbon: 0x2b2f36, alveolar: 0xffb347, pleural: 0x7fd1ff,
    line: 0xf4f6f8, stand: 0x59626b};

const plus = (a, b, k = 1) => a.map((x, i) => x + b[i] * k);

/**
 * A surface through rows of points.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Array} rows Each as long as the others: [[x, y, z], ...]
 * @param {boolean} closed Whether the end of a row goes on to its beginning.
 * @returns {Object} BufferGeometry
 */
const loft = (THREE, rows, closed) => {
    const wide = rows[0].length;
    const corners = [];
    for (let r = 0; r < rows.length - 1; r++) {
        for (let k = 0; k < (closed ? wide : wide - 1); k++) {
            const [a, b] = [r * wide + k, r * wide + (k + 1) % wide];
            corners.push(a, a + wide, b, b, a + wide, b + wide);
        }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows.flat(2)), 3));
    geometry.setIndex(corners);
    geometry.computeVertexNormals();
    return geometry;
};

const heading = (k) => k / ROUND * 2 * Math.PI;
const turned = (k) => ((k % ROUND) + ROUND) % ROUND;

/** The middles of the air spaces: the small airway that comes from above is the second; round them others, cut by the rim. */
const SITES = [[0, 0], ...[90, 30, -30, -90, -150, 150].map((a) => a * Math.PI / 180)
    .map((a) => [APART * Math.cos(a), APART * Math.sin(a)])];

/** Air spaces that are open to each other, not only side by side (no capillary goes through this wall). */
const OPEN = [[1, 0]];

/**
 * How far an air space reaches: up to the middle of the wall between it and the next, less a part of the wall.
 *
 * @param {number} site
 * @param {number} less (m)
 * @returns {number[]} One for each direction
 */
const reach = (site, less) => {
    const [x, y] = SITES[site];
    const sharp = Array.from({length: ROUND}, (_, k) => {
        const [c, s] = [Math.cos(heading(k)), Math.sin(heading(k))];
        const walls = SITES.filter((_, i) => i !== site).map(([a, b]) => {
            const [dx, dy, far] = [a - x, b - y, Math.hypot(a - x, b - y)];
            const toward = (dx * c + dy * s) / far;
            return toward > 1e-6 ? (far / 2 - less) / toward : Infinity;
        });
        // The rim of the picture.
        const along = x * c + y * s;
        const rim = RIM - 0.012;
        return Math.min(...walls, -along + Math.sqrt(along * along + rim * rim - x * x - y * y));
    });
    // Rounded corners.
    return [0, 1, 2, 3].reduce((r) => r.map((_, k) => (r[turned(k - 2)] + r[turned(k - 1)] + r[k] + r[turned(k + 1)]
        + r[turned(k + 2)]) / 5), sharp).map((r, k) => Math.min(r, sharp[k]));
};

/**
 * The alveoli: foam, cut open. Between two of them is one wall that belongs to both.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} shape The kit's shapes.
 * @returns {Object} {wall, spaces} BufferGeometries lists
 */
const foam = (THREE, shape) => {
    const edges = SITES.map((_, i) => reach(i, WALL / 2));
    const facing = (a, b) => turned(Math.round(Math.atan2(SITES[b][1] - SITES[a][1], SITES[b][0] - SITES[a][0])
        / 2 / Math.PI * ROUND));
    // How deep the edge lies: 0 at the cut, lower where the wall has a gap.
    const dips = SITES.map(() => new Array(ROUND).fill(0));
    OPEN.forEach(([a, b]) => [[a, b], [b, a]].forEach(([one, other]) => {
        for (let k = -GAP; k <= GAP; k++) {
            dips[one][turned(facing(one, other) + k)] = 0.055 * Math.cos(k / GAP * Math.PI / 2);
        }
    }));
    const point = (i, k, share, z) => [SITES[i][0] + edges[i][k] * share * Math.cos(heading(k)),
        SITES[i][1] + edges[i][k] * share * Math.sin(heading(k)), z];
    const spaces = SITES.map((_, i) => loft(THREE, Array.from({length: ROWS + 1}, (_, r) => {
        const share = Math.cos(r / ROWS * Math.PI / 2);
        return Array.from({length: ROUND}, (_, k) => point(i, k, share,
            -dips[i][k] - (DEEP - dips[i][k]) * Math.sin(r / ROWS * Math.PI / 2)));
    }), true));
    // The floor of each gap, from one space to the other.
    const floors = OPEN.map(([a, b]) => loft(THREE, [[a, b, 1], [b, a, -1]].map(([one, other, way]) => Array.from(
        {length: 2 * GAP + 1}, (_, n) => {
            const k = turned(facing(one, other) + way * (n - GAP));
            return point(one, k, 1, -dips[one][k]);
        })), false));
    // The cut face: one outline for all spaces that are open to each other.
    const ring = (i, from, count) => Array.from({length: count}, (_, n) => point(i, turned(from + n), 1, 0).slice(0, 2));
    const others = OPEN.map(([, b]) => [facing(1, b), ring(b, facing(b, 1) + GAP, ROUND - 2 * GAP + 1)])
        .sort((p, q) => p[0] - q[0]);
    const joined = others.flatMap(([at, points], n) => {
        const next = others[(n + 1) % others.length][0];
        return [...points, ...ring(1, at + GAP, (turned(next - at) || ROUND) - 2 * GAP + 1)];
    });
    const holes = [joined, ...[2, 3, 4, 5, 6].map((i) => ring(i, 0, ROUND))];
    const circle = Array.from({length: 96}, (_, k) => [RIM * Math.cos(k / 48 * Math.PI), RIM * Math.sin(k / 48 * Math.PI)]);
    return {wall: [shape.plate(circle, 0.004, {holes, at: [0, 0, -0.004]})], spaces: [...spaces, ...floors]};
};

/**
 * A capillary's way: in from the rim between two alveoli, on between one of them and the middle one, out between two others.
 *
 * @param {number} from Where it comes in (degrees round the middle).
 * @returns {Array} [[x, y, z], ...]
 */
const vessel = (from) => {
    // The middle of the walls round the middle alveolus.
    const middle = reach(0, 0);
    const spot = (r, degrees) => [r * Math.cos(degrees * Math.PI / 180), r * Math.sin(degrees * Math.PI / 180), FRONT];
    const straight = [RIM + 0.05, RIM - 0.03, 0.2, 0.165, 0.135];
    return [...straight.map((r) => spot(r, from)),
        ...[0, 15, 30, 45, 60].map((a) => spot(middle[turned(Math.round((from - a) / 360 * ROUND))], from - a)),
        ...[...straight].reverse().map((r) => spot(r, from - TURN))];
};

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent The group it is drawn in.
 * @param {Object} options.kit
 * @param {Object} [options.words] What is written on the graphs.
 * @returns {Promise<Object>} {nodes, tags, draw(state, v), dispose()}
 */
export const create = async(THREE, {parent, kit, words = {}}) => {
    const scan = await kit.load('breathing.glb');
    const {shape} = kit;
    const nodes = {};
    const moving = [];
    const node = (id, ...meshes) => {
        nodes[id] = new THREE.Group();
        meshes.filter(Boolean).forEach((mesh) => nodes[id].add(mesh));
        parent.add(nodes[id]);
        return nodes[id];
    };
    const plain = (id) => kit.paint(COLOURS[id], {rough: 0.6});
    const scanned = (id, look) => {
        const mesh = scan.getObjectByName(id);
        mesh.material = look;
        moving.push(mesh);
        return mesh;
    };
    // A part of the chest: its frame is the body's, in m.
    const inside = (id, ...meshes) => {
        const made = node(id, ...meshes);
        made.scale.setScalar(SCALE);
        made.position.set(...plus(CHEST, BODY, -SCALE));
        return made;
    };
    inside('ribs', scanned('ribs', plain('ribs')));
    inside('spine', scanned('spine', plain('spine')));
    const windpipe = scanned('trachea', plain('windpipe'));
    inside('trachea', windpipe, scanned('rings', plain('rings')));
    inside('bronchusr', scanned('bronchusr', plain('mains')));
    inside('bronchusl', scanned('bronchusl', plain('mains')));
    inside('tree', scanned('treer', plain('bronchi')), scanned('treel', plain('bronchi')));
    ['loberu', 'loberm', 'loberl', 'lobelu', 'lobell'].forEach((id) => inside(id, scanned(id, plain(id))));
    const skin = kit.paint(COLOURS.pleura, {both: true, rough: 0.5});
    const fluid = kit.paint(COLOURS.fluid, {rough: 0.4});
    inside('pleura', scanned('pleurar', skin), scanned('pleural', skin), scanned('fluidr', fluid), scanned('fluidl', fluid));
    const muscle = scanned('diaphragm', plain('relaxed'));
    inside('diaphragm', muscle);
    inside('heart', scanned('heart', plain('heart')));
    inside('lungfront', ...['ru', 'rm', 'rl', 'lu', 'll'].map((id) => scanned(`lobe${id}front`, plain(`lobe${id}`))));
    const muscle2 = scanned('diaphragmfront', plain('relaxed'));
    inside('front', scanned('ribsfront', plain('ribs')), scanned('cartilagefront', plain('cartilage')),
        scanned('sternumfront', plain('ribs')), muscle2);

    // The air that flows, above the windpipe.
    const stream = kit.arrow(kit.paint(COLOURS.air, {light: true}), 0.011);
    stream.userData.plain = true;
    const mouth = [CHEST[0], CHEST[1] + (1.395 - BODY[1]) * SCALE + 0.02, (0.082 - BODY[2]) * SCALE + CHEST[2]];
    node('air', stream);
    // The windpipe slides down as one breathes in, and the arrow with it: how far its upper end goes in each key shape.
    const {position} = windpipe.geometry.attributes;
    const upper = Array.from({length: position.count}, (_, i) => i)
        .reduce((a, b) => (position.getY(b) > position.getY(a) ? b : a), 0);
    const slides = Object.entries(windpipe.morphTargetDictionary).map(([name, i]) =>
        [name, windpipe.geometry.morphAttributes.position[i].getY(upper) * SCALE]);

    // The close-up.
    const {wall, spaces} = foam(THREE, shape);
    const close = (id, ...meshes) => {
        node(id, ...meshes).position.set(...CLOSE);
    };
    // A small airway comes in from above, behind the rim.
    const airway = shape.lathe([[0.03, 0], [0.034, 0], [0.034, 0.075], [0.03, 0.075], [0.03, 0]], [0, RIM - 0.02, -0.035], null,
        {sides: 32, sharp: true});
    const hoop = shape.tube(Array.from({length: 48}, (_, k) => [RIM * Math.cos(k / 24 * Math.PI),
        RIM * Math.sin(k / 24 * Math.PI), 0]), 0.006, {sides: 8, steps: 96, closed: true});
    close('alveoli', kit.piece(wall, plain('wall')),
        kit.piece([...spaces, airway], kit.paint(COLOURS.alveolus, {both: true, rough: 0.7})),
        kit.piece([hoop], plain('stand')));
    // From a place in the lung to the close-up.
    const thread = kit.piece([shape.tube([plus(plus(plus(CHEST, [0.105, 1.18, 0.093], SCALE), BODY, -SCALE), CLOSE, -1),
        [-0.4, -0.12, 0.05], [-RIM, 0.05, 0.004]], 0.0016, {sides: 6, steps: 24})], kit.paint(COLOURS.line, {light: true}));
    thread.userData.plain = true;
    nodes.alveoli.add(thread);

    const ways = ENTRIES.map((from) => new THREE.CatmullRomCurve3(vessel(from).map((p) => new THREE.Vector3(...p))));
    const [poor, rich, tint] = [COLOURS.poor, COLOURS.rich, 0].map((c) => new THREE.Color(c));
    const {arrives, air: most} = GAS.oxygen;
    const red = (oxygen) => tint.copy(poor).lerp(rich, Math.min(1, Math.max(0, (oxygen - arrives) / (most - arrives))));
    // The blood is beside the air on the way between two places; before that it is what arrives, afterwards what leaves.
    const FINE = 400;
    const far = (u) => Math.hypot(...ways[0].getPointAt(u).toArray().slice(0, 2));
    const first = Array.from({length: FINE}, (_, i) => i / FINE).find((u) => far(u) < BESIDE[0]);
    const last = 1 - Array.from({length: FINE}, (_, i) => i / FINE).find((u) => far(1 - u) < BESIDE[1]);
    const place = (capillary, along) => ways[capillary].getPointAt(first + (last - first) * along);
    // A piece of a vessel, coloured by the oxygen in it.
    const pipe = (capillary, [from, to], radius, steps, sides) => {
        const points = Array.from({length: steps + 1}, (_, i) => ways[capillary].getPointAt(from + (to - from) * i / steps));
        const made = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, radius, sides, false);
        const shades = new Float32Array(made.attributes.position.count * 3);
        for (let i = 0; i <= steps; i++) {
            const along = Math.max(0, (from + (to - from) * i / steps - first) / (last - first));
            red(blood(along * GAS.stay).oxygen);
            for (let k = 0; k <= sides; k++) {
                shades.set([tint.r, tint.g, tint.b], (i * (sides + 1) + k) * 3);
            }
        }
        made.setAttribute('color', new THREE.BufferAttribute(shades, 3));
        return made;
    };
    close('capillary', kit.piece(ways.map((_, i) => pipe(i, [first, last], VESSEL, 52, 10)),
        kit.paint(0xffffff, {vertex: true, clear: 0.45, rough: 0.4})),
        kit.piece(ways.flatMap((_, i) => [pipe(i, [0, first + 0.004], LARGER, 8, 12), pipe(i, [last - 0.004, 1], LARGER, 6, 12)]),
            kit.paint(0xffffff, {vertex: true, rough: 0.45, both: true})));

    // Red cells, one behind the other: flat, hollow on both sides.
    const disc = shape.lathe([[0, -0.2], [0.35, -0.24], [0.7, -0.38], [0.92, -0.3], [1, 0], [0.92, 0.3], [0.7, 0.38], [0.35, 0.24],
        [0, 0.2]].map((p) => p.map((x) => x * CELL)), null, [Math.PI / 2, 0, 0], {sides: 11});
    const cells = kit.swarm(CELLS * CAPILLARIES, disc, kit.paint(0xffffff, {rough: 0.45}));
    const followed = kit.mesh(shape.tube(Array.from({length: 24}, (_, k) => [0.0155 * Math.cos(k / 12 * Math.PI),
        0.0155 * Math.sin(k / 12 * Math.PI), 0.02]), 0.0022, {sides: 8, steps: 48, closed: true}),
        kit.paint(COLOURS.followed, {light: true}));
    followed.userData.plain = true;
    close('cells', cells, followed);

    // Molecules: oxygen has two atoms, carbon dioxide three in a row.
    const balls = (list) => list.map(([x, r]) => shape.ball(r, [x, 0, 0], 7));
    const join = (list) => kit.piece(list, plain('oxygen')).geometry;
    const gases = {
        oxygen: kit.swarm(CROSSINGS.oxygen.length,
            join(balls([[-0.0035, 0.0045], [0.0035, 0.0045]])), kit.paint(COLOURS.oxygen, {rough: 0.35})),
        carbon: kit.swarm(CROSSINGS.carbon.length, join(balls([[-0.006, 0.0038], [0, 0.0045], [0.006, 0.0038]])),
            kit.paint(COLOURS.carbon, {rough: 0.35})),
    };
    close('oxygen', gases.oxygen);
    close('carbon', gases.carbon);
    // Both gases cross on both sides of each capillary: every alveolus gives oxygen and takes carbon dioxide.
    const drawGas = (id, list) => list.forEach((share, i) => {
        const {capillary, side, along} = CROSSINGS[id][i];
        const at = place(capillary, along);
        const ahead = ways[capillary].getTangentAt(first + (last - first) * along);
        const off = side * AWAY * (1 - share) / 2;
        const size = MOLECULE * Math.min(1, (1 - Math.abs(share)) * 6);
        gases[id].put(i, at.x + ahead.y * off, at.y - ahead.x * off, FRONT + 0.012, size);
    });

    // The graphs: one round from left to right. Quiet and deep breaths have pressures of different sizes: a board for each.
    const {wide, tall} = GRAPH;
    const level = (x, [low, high]) => (x - low) / (high - low);
    const boards = {
        volume: createDiagram(THREE, kit, {wide, tall, large: GRAPH.large, across: {word: words.breath, marks: []},
            up: {word: words.volume, marks: [0, 1.2, 2.4, 6].map((x) => [level(x, LITRES), String(x)])}}),
    };
    const pressures = PRESSURES.map((range, deep) => createDiagram(THREE, kit, {wide, tall, large: GRAPH.large,
        across: {word: words.breath, marks: []}, up: {word: words.pressure,
            marks: [0, -4].map((x) => [level(x, range), String(x).replace('-', '\u2212')])},
        notes: [[deep ? 0.72 : 0.26, 0.96, words.alveoli, 0.52, GRAPH.word],
            [0.7, 0.09, words.around, 0.6, GRAPH.word]]}));
    const ribbon = (board, colour) => {
        const geometry = loft(THREE, [0, 1].map(() => new Array(POINTS).fill([0, 0, 0.003])), false);
        const mesh = kit.mesh(geometry, kit.paint(COLOURS[colour], {light: true, both: true}));
        mesh.userData.plain = true;
        mesh.frustumCulled = false;
        board.group.add(mesh);
        return (values) => {
            const spots = values.map((y, i) => board.spot(i / (POINTS - 1), y));
            spots.forEach((p, i) => {
                const [a, b] = [spots[Math.max(0, i - 1)], spots[Math.min(POINTS - 1, i + 1)]];
                const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
                [1, -1].forEach((side, r) => geometry.attributes.position.setXYZ(r * POINTS + i,
                    p[0] - (b[1] - a[1]) / long * 0.0024 * side, p[1] + (b[0] - a[0]) / long * 0.0024 * side, 0.003));
            });
            geometry.attributes.position.needsUpdate = true;
        };
    };
    const curves = {volume: ribbon(boards.volume, 'line'), alveolar: pressures.map((board) => ribbon(board, 'alveolar')),
        pleural: pressures.map((board) => ribbon(board, 'pleural'))};
    const squares = pressures.map((board) => {
        // The pressure outside, all along.
        const outside = kit.mesh(shape.box(wide, 0.0015, 0.002, [board.spot(0.5, 0.8)[0], board.spot(0, 0.8)[1], 0]),
            kit.paint(0x7a848e, {light: true}));
        // Its second dot: the pressure round the lungs, a square one.
        const square = kit.mesh(shape.box(0.019, 0.019, 0.006), kit.paint(COLOURS.pleural, {light: true}));
        [outside, square].forEach((mesh) => {
            mesh.userData.plain = true;
            board.group.add(mesh);
        });
        return square;
    });
    [...Object.entries(boards), ...pressures.map((board) => ['pressure', board])].forEach(([id, {group}]) => {
        // Both in one leaning plane, so that the upper one never stands before the other.
        group.position.set(GRAPH.x, GRAPH.y - GRAPH.down[id] * Math.cos(GRAPH.lean),
            GRAPH.z + GRAPH.down[id] * Math.sin(GRAPH.lean));
        group.rotation.x = -GRAPH.lean;
    });
    node('volumegraph', boards.volume.group);
    node('pressuregraph', ...pressures.map(({group}) => group));

    const stand = kit.piece([shape.rod(0.2, 0.02, [CHEST[0], 0.01, -0.1]), shape.rod(0.016, 0.62, [CHEST[0], 0.32, -0.19]),
        shape.rod(0.15, 0.02, [CLOSE[0], 0.01, 0]),
        shape.rod(0.013, CLOSE[1] - RIM, [CLOSE[0], (CLOSE[1] - RIM) / 2, 0])], plain('stand'));
    parent.add(stand);

    const muscles = [plain('relaxed'), plain('contracted')];
    let drawn = '';
    const drawCurves = (v) => {
        if (drawn === `${v.breaths}|${v.depth}`) {
            return;
        }
        drawn = `${v.breaths}|${v.depth}`;
        const values = Array.from({length: POINTS}, (_, i) => air(i / (POINTS - 1) * real(v), v));
        curves.volume(values.map((a) => level(a.volume / 1000, LITRES)));
        curves.alveolar[v.depth](values.map((a) => level(a.alveolar, PRESSURES[v.depth])));
        curves.pleural[v.depth](values.map((a) => level(a.pleural, PRESSURES[v.depth])));
    };

    return {
        nodes,
        tags: {
            ribs: {at: [-0.86, 1.2, 0.1], to: [-0.128, 1.219, 0.09]},
            trachea: {at: [-0.5, 1.48, 0.1], to: [-0.012, 1.36, 0.095]},
            loberu: {at: [-0.86, 1.32, 0.1], to: [-0.07, 1.29, 0.092]},
            loberm: {at: [-0.88, 1.06, 0.1], to: [-0.09, 1.235, 0.092]},
            loberl: {at: [-0.88, 0.92, 0.1], to: [-0.09, 1.19, 0.092]},
            lobelu: {at: [-0.02, 1.62, 0.1], to: [0.07, 1.29, 0.092]},
            lobell: {at: [-0.36, 0.44, 0.1], to: [0.09, 1.19, 0.092]},
            pleura: {at: [-0.86, 0.78, 0.1], to: [-0.116, 1.17, 0.0915]},
            diaphragm: {at: [-0.36, 0.55, 0.14], to: [-0.05, 1.165, 0.092]},
            alveoli: {at: [0.88, 1.53, 0.1], to: [0.2, 0.09, -0.03]},
            capillary: {at: [0.95, 1.12, 0.12], to: [0.145, -0.006, 0.01]},
            cells: {at: [1, 1.38, 0.12], to: [0.09, 0.05, 0.01]},
        },
        draw(s, v) {
            const gone = {down: s.lower / LOWEST, ribs: (s.volume - 2400) / FULLEST};
            moving.forEach(({morphTargetInfluences: shares, morphTargetDictionary: names}) => {
                if (shares && 'down' in names) {
                    shares[names.down] = gone.down;
                }
                if (shares && 'ribs' in names) {
                    shares[names.ribs] = gone.ribs;
                }
            });
            [muscle, muscle2].forEach((mesh) => {
                mesh.material = muscles[s.contracted ? 1 : 0];
            });
            // As long as the air is fast: longest in the fastest breath there is.
            const fast = 0.03 + (s.still ? 0 : Math.min(1, Math.sqrt(Math.abs(s.flow) / 4300)) * 0.14);
            const low = plus(mouth, [0, slides.reduce((sum, [name, far]) => sum + far * gone[name], 0), 0]);
            const high = plus(low, [0, fast, 0]);
            // (Where it isn't shown it stands as always, so that the same moment is the same picture.)
            stream.set(...(s.flow > 0 || s.still ? [high, low] : [low, high]));
            stream.visible = !s.still;
            cells.shown(s.cells.length * CAPILLARIES);
            s.cells.forEach((cell, i) => ways.forEach((_, capillary) => {
                const at = place(capillary, cell.along);
                cells.put(i * CAPILLARIES + capillary, at.x, at.y, at.z, 1, red(cell.oxygen).getHex());
            }));
            // Only where the readouts follow one (and where it isn't shown it stands as always).
            followed.visible = !!s.cell && s.cell.along < 1;
            followed.position.copy(place(0, s.cell ? Math.min(1, s.cell.along) : 1));
            drawGas('oxygen', s.oxygen);
            drawGas('carbon', s.carbon);
            drawCurves(v);
            boards.volume.dot(s.at, level(s.volume / 1000, LITRES));
            pressures.forEach((board, depth) => {
                board.group.visible = depth === v.depth;
                board.dot(s.at, level(s.alveolar, PRESSURES[depth]));
                const [x, y] = board.spot(s.at, level(s.pleural, PRESSURES[depth]));
                squares[depth].position.set(x, y, 0.006);
            });
        },
        dispose() {
            [...Object.values(boards), ...pressures].forEach((board) => board.dispose());
        },
    };
};
