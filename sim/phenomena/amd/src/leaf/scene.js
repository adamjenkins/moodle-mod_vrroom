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
 * The picture of a leaf at work: a block of leaf, a pore from outside, a chloroplast.
 *
 * @module     vrroomsim_phenomena/leaf/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {sheet} from 'vrroomsim_phenomena/diagram';
import {join} from 'vrroomsim_phenomena/kit';
import {FIXES, LEAVES, LIGHT, SPLITS, pore, stoma, way} from 'vrroomsim_phenomena/leaf/model';
import {BLOCK, CELLS, HOLE, LAYERS, LEVELS, PALISADE, SKIN, SMALL, SPONGY, STOMATA, VEIN, edges, guard, profile, slit, GUARD} from
    'vrroomsim_phenomena/leaf/shape';

const COLOURS = {skin: 0xb9c98f, wax: 0xe9e2b8, wall: 0xdcefb4, border: 0x5d6b3c, cell: 0x9fd07a, spongy: 0xb7d98c,
    chloroplast: 0x2f8f3a,
    guard: 0x7fc05a,
    xylem: 0x5a86c8,
    phloem: 0xd08a4a, outer: 0x4f9a4a, inner: 0x7dbb62, grana: 0x1f6f3a, enzyme: 0xa884d8, carbon: 0x30343a, oxygen: 0xe2574c,
    hydrogen: 0xf4f6f8, marked: 0xffd23f, potassium: 0xb07cff, water: 0x5fb4ff, sun: 0xffe14a, board: 0x1d232a, back: 0x8a939b,
    base: 0x3a424b, paper: '#f4f6f8'};

/** The three views: where, and how large a micrometre is. */
const LEAF = {x: -1.16, y: 0.62, z: -0.2, scale: 0.0029};
export const BEAN = {x: 0, y: 0.88, z: 0, scale: 0.0118};
const PLAST = {x: 0.8, y: 0.9, z: 0, across: 0.25, high: 0.125};

/** Chloroplasts drawn in each cell. */
const DRAWN = 30;

/** Points along a guard cell and round it. */
const [ALONG, ROUND] = [64, 16];

/** Ions and gases drawn at most. */
const [MANY, GASES] = [6, 6];

/** How long a molecule is on its way in the chloroplast, and how long one is that passes a pore (minutes). */
const WAY = 6;
const PASS = 8;

/** How long what goes the old way is still seen after that has changed (minutes). */
const FADE = 2;

/** The stacks of the chloroplast: their middles, how many discs; a disc's radius. */
const STACKS = [[-0.12, 0.012, 6], [0.01, 0.022, 6], [0.13, 0.012, 6], [-0.17, -0.035, 4], [-0.075, -0.05, 5], [0.12, -0.045, 5]];
const DISC = 0.025;

/** The cycle, and where the carbon that is fixed waits round it until the sugar leaves. */
const CYCLE = [0.02, -0.055];
const WAITS = [150, 30, 270].map((a) => a / 180 * Math.PI).map((a) => [CYCLE[0] + 0.045 * Math.cos(a), CYCLE[1]
    + 0.045 * Math.sin(a), 0.03]);

const mix = (a, b, share) => a.map((x, i) => x + (b[i] - x) * share);
const ease = (x) => {
    const s = Math.min(1, Math.max(0, x));
    return s * s * (3 - 2 * s);
};

/**
 * The molecules of one set: each atom's kind, where its oxygen comes from, and where it is.
 *
 * @param {number} t Minutes.
 * @returns {Array} [{kind, atoms: [{is: 'C'|'O'|'H', from: 'water'|'dioxide' (oxygen only)}, ...], at: [x, y, z], size}, ...];
 * size 0:
 *     not there
 */
export const molecules = (t) => {
    const oxygen = (from) => ({is: 'O', from});
    const [C, H] = [{is: 'C'}, {is: 'H'}];
    // Before a disc of one of the three upper stacks.
    const spots = STACKS.slice(0, 3).map(([x, y]) => [x, y, 0.012]);
    const cycle = [...CYCLE, 0.03];
    const list = [];
    SPLITS.forEach((when, k) => {
        const spot = spots[k % 3];
        [0, 1].forEach((j) => list.push({kind: 'water', atoms: [oxygen('water'), H, H], size: Number(t < when),
            at: mix([-0.342 + 0.042 * j, 0.15 - 0.045 * k, 0.03], [spot[0] + 0.03 * (j - 0.5), spot[1], spot[2]],
                ease((t - when + WAY) / WAY))}));
        list.push({kind: 'oxygen', atoms: [oxygen('water'), oxygen('water')], size: Number(t >= when),
            at: mix(spot, [-0.12 + 0.06 * k, 0.2, 0.03], ease((t - when) / WAY))});
    });
    FIXES.forEach((when, k) => {
        const parts = [C, oxygen('dioxide'), oxygen('dioxide')];
        list.push({kind: 'dioxide', atoms: parts, size: Number(t < when),
            at: mix([-0.14 + 0.066 * k, -0.2, 0.03], cycle, ease((t - when + WAY) / WAY))});
        list.push({kind: 'fixed', atoms: parts, size: Number(t >= when && t < LEAVES[Math.floor(k / 3)]),
            at: mix(cycle, WAITS[k % 3], ease((t - when) / 2))});
    });
    LEAVES.forEach((when, k) => {
        list.push({kind: 'sugar', atoms: [C, C, C, ...Array(3).fill(oxygen('dioxide')), ...Array(6).fill(H)],
            size: Number(t >= when),
            at: mix(cycle, [0.3, 0.01 - 0.09 * k, 0.03], ease((t - when) / WAY))});
        [0, 1, 2].forEach((j) => list.push({kind: 'made', atoms: [oxygen('dioxide'), H, H], size: Number(t >= when),
            at: mix(cycle, [0.26 + 0.05 * k, 0.2 - 0.045 * j, 0.03], ease((t - when) / WAY))}));
    });
    return list;
};

/** Where the atoms of a molecule are, from its middle. */
const FORMS = {
    water: [[0, 0, 0], [-0.01, -0.008, 0], [0.01, -0.008, 0]], oxygen: [[-0.008, 0, 0], [0.008, 0, 0]],
    dioxide: [[0, 0, 0], [-0.017, 0, 0], [0.017, 0, 0]],
    // Taken up by the cycle: the carbon with its two oxygens.
    fixed: [[0, 0, 0], [-0.013, 0.009, 0], [0.013, 0.009, 0]],
    // Glyceraldehyde: CHO, CHOH, CH2OH; first the three carbons, then an oxygen of each, then the hydrogens.
    sugar: [[-0.02, 0, 0], [0, 0.006, 0], [0.02, 0, 0], [-0.027, 0.0175, 0], [0, 0.025, 0], [0.036, 0.011, 0],
        [-0.033, -0.007, 0], [0, -0.007, 0.009], [0.0125, 0.031, 0], [0.013, -0.013, 0], [0.028, -0.013, 0], [0.048, 0.005, 0]],
};
FORMS.made = FORMS.water;
const SIZES = {C: 0.0095, O: 0.0095, H: 0.0058};

/**
 * Where the chloroplasts lie in a cell: along its wall, always the same.
 *
 * @param {number} n How many.
 * @param {number} r How far from the cell's axis.
 * @param {number} high Over which height.
 * @returns {number[][]}
 */
const spread = (n, r, high) => Array.from({length: n}, (_, i) => {
    const a = i * 2.39996;
    return [r * Math.cos(a), high * ((i + 0.5) / n - 0.5), r * Math.sin(a)];
});

/**
 * Build it.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent Where it is drawn.
 * @param {Object} options.kit The toolbox (kit.js).
 * @param {Object} [options.words] What is written.
 * @returns {Object} {nodes, tags, draw(state), dispose()}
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
        own.push(object);
        parent.add(object);
    };

    // The block of leaf, in micrometres.
    const leaf = (id, ...inner) => {
        const made = node(id, ...inner);
        made.position.set(LEAF.x, LEAF.y, LEAF.z);
        made.scale.setScalar(LEAF.scale);
    };
    // Round a pore everything ends at the same hole.
    const hole = ([x, z], from = 0, to = 2 * Math.PI, n = 24) => Array.from({length: n + 1}, (_, i) => from + (to - from) * i / n)
        .map((a) => [x + HOLE[0] * Math.cos(a), -z + HOLE[1] * Math.sin(a)]);
    const tiles = (level, high, pores) => {
        const [dx, dz] = [BLOCK.wide / SKIN.across, BLOCK.deep / SKIN.deep];
        return Array.from({length: SKIN.across * SKIN.deep}, (_, n) => {
            const [i, k] = [n % SKIN.across, Math.floor(n / SKIN.across)];
            const [[x0, x1], [z0, z1]] = [[i * dx, (i + 1) * dx], [k * dz, (k + 1) * dz]];
            // Against the clock, seen from above; a corner where a pore lies is cut out.
            const outline = [[x0, z1, 1, 1], [x1, z1, -1, 1], [x1, z0, -1, -1], [x0, z0, 1, -1]].flatMap(([x, z, right, up], c) => {
                const own = [x + right * SKIN.gap, -z + up * SKIN.gap];
                const at = pores.find(([a, b]) => Math.hypot(a - x, b - z) < 1);
                if (!at) {
                    return [own];
                }
                const [ends, side] = [[Math.asin(SKIN.gap / HOLE[1]), Math.acos(SKIN.gap / HOLE[0])], [right, up]];
                const cut = Array.from({length: 9}, (__, j) => ends[0] + (ends[1] - ends[0]) * j / 8)
                    .map((a) => [x + side[0] * HOLE[0] * Math.cos(a), -z + side[1] * HOLE[1] * Math.sin(a)]);
                return c % 2 ? cut : cut.reverse();
            });
            return shape.plate(outline, high, {turn: [-Math.PI / 2, 0, 0], at: [0, level - high / 2, 0]});
        });
    };
    const wax = (level, high, pores) => shape.plate([[0, -BLOCK.deep], [BLOCK.wide, -BLOCK.deep], [BLOCK.wide, 0], [0, 0]], high,
        {holes: pores.map((at) => hole(at).slice(0, -1).reverse()), turn: [-Math.PI / 2, 0, 0], at: [0, level, 0]});
    const skin = kit.paint(COLOURS.skin, {rough: 0.6});
    leaf('upper', kit.piece(tiles(LEVELS.upper, LAYERS.upper, STOMATA.upper), skin));
    leaf('lower', kit.piece(tiles(LEVELS.lower, LAYERS.lower, STOMATA.lower), skin));
    leaf('cuticle', kit.piece([wax(LEVELS.top + 0.2, 2.4, STOMATA.upper), wax(-1.4, 1.2, STOMATA.lower)], kit.paint(COLOURS.wax,
        {rough: 0.25})));
    // The cells inside, as if of glass, with their chloroplasts.
    const upright = (x, y, z) => shape.lathe(profile(PALISADE.r, PALISADE.high, PALISADE.cap, PALISADE.r), [x, y, z], null,
        {sides: 24});
    const lobed = (x, y, z, turn) => {
        const made = shape.lathe(profile(SPONGY.r, SPONGY.high, SPONGY.edge, SPONGY.edge), null, null, {sides: 40});
        const p = made.attributes.position;
        for (let i = 0; i < p.count; i++) {
            const k = 1 + SPONGY.lobe * Math.cos(5 * (Math.atan2(p.getZ(i), p.getX(i)) + turn));
            p.setXYZ(i, p.getX(i) * k + x, p.getY(i) + y, p.getZ(i) * k + z);
        }
        made.computeVertexNormals();
        return made;
    };
    const places = {
        palisade: LEVELS.palisade.flatMap((y, k) => CELLS.palisade[k].map(([x, z]) => [x, y, z])),
        spongy: LEVELS.spongy.flatMap((y, k) => CELLS.spongy[k].map(([x, z]) => [x, y, z])),
    };
    leaf('palisade', kit.piece(places.palisade.map((at) => upright(...at)), kit.paint(COLOURS.cell, {clear: 0.34, rough: 0.4})),
        // Each cell's outline above and below, so that one tells them apart.
        plain(kit.piece(places.palisade.flatMap(([x, y, z]) => [-1, 1].map((k) => new THREE.TorusGeometry(PALISADE.r - 0.3, 0.45, 3,
            20).rotateX(Math.PI / 2).translate(x, y + k * (PALISADE.high / 2 - PALISADE.cap), z))), kit.paint(COLOURS.wall,
            {rough: 0.6}))));
    leaf('spongy', kit.piece(places.spongy.map((at, i) => lobed(...at, i * 0.7)), kit.paint(COLOURS.spongy, {clear: 0.42,
        rough: 0.4})));
    const green = [...places.palisade.flatMap((at) => spread(DRAWN, PALISADE.r - 3.4, PALISADE.high - 14).map((p) => mix(at, at, 0)
        .map((x, i) => x + p[i]))), ...places.spongy.flatMap((at) => spread(DRAWN, SPONGY.r * 0.9 - 4, SPONGY.high - 7).map((p) =>
        at.map((x, i) => x + p[i])))];
    const plasts = kit.swarm(green.length, shape.ball(2.5, null, 6).scale(1, 1, 0.5), kit.paint(COLOURS.chloroplast,
        {rough: 0.6}));
    green.forEach((at, i) => plasts.put(i, ...at));
    leaf('chloroplasts', plain(plasts));
    // The vein runs into the depth: vessels above, sieve tubes below.
    const vessel = (x, y, r) => shape.pipe(r * 0.72, r, BLOCK.deep - 1, [VEIN.x + x, LEVELS.vein + y, BLOCK.deep / 2],
        [Math.PI / 2, 0, 0], 20);
    leaf('xylem', kit.piece([[-9, 5, 4.6], [1, 6, 5], [10.5, 5, 4], [-4, 14, 3.6], [5, 14.6, 3.6]].map((one) => vessel(...one)),
        kit.paint(COLOURS.xylem, {rough: 0.5})));
    leaf('phloem', kit.piece([[-9, -5, 3], [-2, -4.5, 2.8], [5, -5, 3], [11, -5.5, 2.4], [-5.5, -11, 3], [1.5, -11.5, 3], [8,
        -11.5, 2.6]]
        .map((one) => vessel(...one)), kit.paint(COLOURS.phloem, {rough: 0.5})));

    // The pore of the bean, seen from outside: its cells change their shape.
    const flex = (points, faces, material) => {
        const made = new THREE.BufferGeometry();
        ['position', 'normal'].forEach((id) => made.setAttribute(id, new THREE.BufferAttribute(new Float32Array(points * 3), 3)));
        made.setIndex(faces);
        return plain(kit.mesh(made, material));
    };
    const quads = (rows, columns, base, turned) => Array.from({length: rows}, (_, i) => Array.from({length: columns}, (__, j) => {
        const [a, b] = [base + i * (columns + 1) + j, base + (i + 1) * (columns + 1) + j];
        return turned ? [a, b, a + 1, b, b + 1, a + 1] : [a, a + 1, b, b, a + 1, b + 1];
    })).flat(2);
    // Along a cell, close together where the pore ends and where the cell does.
    const along = (i, n, [inner, outer]) => {
        const u = 2 * i / n - 1;
        const past = (1 - Math.cos((Math.abs(u) - 0.5) * 2 * Math.PI)) / 2;
        return Math.sign(u) * (Math.abs(u) <= 0.5 ? inner * Math.sin(Math.abs(u) * Math.PI) : inner + (outer - inner) * past) / 2;
    };
    /**
     * Guard cells that change their shape, two for each pore, and the skin round them up to a fixed edge.
     *
     * @param {number} count How many pores.
     * @param {number} n Points along a cell.
     * @param {number} m Points round it.
     * @param {Object} how
     * @param {Function} how.put (pore, x, y, z): where a point is; y across the pore, z out of the leaf.
     * @param {Function} how.flipped (pore): whether that is a mirror's picture.
     * @param {Function} how.edge (x's share from -1 to 1, side, x): the fixed edge.
     * @param {Object[]} how.paints [guard cells, skin]
     * @returns {Object} {cells, skirt, set(w, long: [pore, stoma], wide)}
     */
    const supple = (count, n, m, {put, flipped, edge, paints}) => {
        const [size, ring] = [(n + 1) * (m + 1), 2 * (n + 1)];
        const both = Array.from({length: 2 * count}, (_, i) => [Math.floor(i / 2), i % 2 ? -1 : 1]);
        const cells = flex(2 * count * size, both.flatMap(([p, side], k) => quads(n, m, k * size, (side < 0) !== flipped(p))),
            paints[0]);
        const skirt = flex(2 * count * ring, both.flatMap(([p, side], k) => quads(1, n, k * ring, (side < 0) !== flipped(p))),
            paints[1]);
        [cells, skirt].forEach((one) => {
            one.frustumCulled = false;
        });
        return {cells, skirt, set(w, long, wide) {
            const [body, around] = [cells, skirt].map((one) => one.geometry.attributes.position);
            const shine = cells.geometry.attributes.normal;
            // How steep an edge is, over a stretch: where the pore ends, the light falls on a smooth cell.
            const steep = (x, which, stretch) => {
                const [a, b] = [Math.max(-long[1] / 2, x - stretch), Math.min(long[1] / 2, x + stretch)];
                return (edges(b, w, long, wide)[which] - edges(a, w, long, wide)[which]) / (b - a);
            };
            both.forEach(([p, side], k) => {
                for (let i = 0; i <= n; i++) {
                    const x = along(i, n, long);
                    const [low, high] = edges(x, w, long, wide);
                    const [middle, half] = [(low + high) / 2, (high - low) / 2];
                    const [inner, outer] = [steep(x, 0, long[0] / 4), steep(x, 1, long[1] / 400)];
                    const zero = put(p, 0, 0, 0);
                    for (let j = 0; j <= m; j++) {
                        const a = j / m * 2 * Math.PI;
                        const up = [-((inner + outer) / 2 * Math.cos(a) + (outer - inner) / 2), side * Math.cos(a), Math.sin(a)];
                        const far = Math.hypot(...up);
                        shine.setXYZ(k * size + i * (m + 1) + j, ...put(p, ...up).map((c, n) => (c - zero[n]) / far));
                        body.setXYZ(k * size + i * (m + 1) + j, ...put(p, x, side * (middle + half * Math.cos(a)),
                            half * Math.sin(a)));
                    }
                    around.setXYZ(k * ring + i, ...put(p, x, side * high, 0));
                    around.setXYZ(k * ring + n + 1 + i, ...put(p, ...edge(2 * i / n - 1, side, x), 0));
                }
            });
            body.needsUpdate = true;
            around.needsUpdate = true;
            shine.needsUpdate = true;
            skirt.geometry.computeVertexNormals();
        }};
    };
    const solidgreen = kit.paint(COLOURS.guard, {rough: 0.6});
    const flat = kit.paint(COLOURS.skin, {rough: 0.6, both: true});
    // The edge of the bean's picture: a rectangle.
    const rect = (u, side) => [u * 28, side * (Math.abs(u) === 1 ? 0 : 27)];
    const bean = supple(1, ALONG, ROUND, {put: (p, x, y, z) => [x, y, z], flipped: () => false, edge: rect,
        paints: [kit.paint(COLOURS.guard, {clear: 0.42, rough: 0.45}), skin]});
    // Where one neighbour ends and the next begins: from the guard cells to the edge.
    const borders = [[0, 1], [ALONG, 1], [Math.round(ALONG * 0.42), 1], [Math.round(ALONG * 0.6), -1]];
    const lines = flex(4 * borders.length, borders.flatMap((_, k) => quads(1, 1, 4 * k, false)), kit.paint(COLOURS.border,
        {rough: 0.8, both: true}));
    lines.frustumCulled = false;
    [['guard', bean.cells], ['neighbours', bean.skirt, lines]].forEach(([id, ...inner]) => {
        const made = node(id, ...inner);
        made.position.set(BEAN.x, BEAN.y, BEAN.z);
        made.scale.setScalar(BEAN.scale);
    });
    // The pores of the block, all four in one piece: they open with the bean's.
    const spots = [...STOMATA.lower.map((at) => [at, -1]), ...STOMATA.upper.map((at) => [at, 1])];
    const pores = supple(spots.length, 20, 8, {put: (p, x, y, z) => {
        const [[a, b], up] = spots[p];
        return [a + x, (up > 0 ? LEVELS.top : 0) + up * (z - SMALL.cell / 2), b + y];
    }, flipped: (p) => spots[p][1] > 0, edge: (u, side, x) => [x / SMALL.stoma * 2 * HOLE[0], side * HOLE[1] * Math.sqrt(1 - (2 * x
        / SMALL.stoma) ** 2)], paints: [solidgreen, flat]});
    leaf('stomata', pores.cells, pores.skirt);
    let formed = null;
    const form = (w) => {
        if (formed === w) {
            return;
        }
        formed = w;
        const long = [pore(w), stoma(w)];
        bean.set(w, long, GUARD);
        pores.set(slit(w), [SMALL.pore, SMALL.stoma], SMALL.cell);
        const p = lines.geometry.attributes.position;
        borders.forEach(([i, side], k) => {
            const x = along(i, ALONG, long);
            const [from, to] = [[x, side * guard(x, w)[1]], rect(2 * i / ALONG - 1, side)];
            const far = Math.hypot(to[0] - from[0], to[1] - from[1]);
            const [a, b] = [-(to[1] - from[1]) / far * 0.22, (to[0] - from[0]) / far * 0.22];
            [from, to].forEach(([c, d], n) => [1, -1].forEach((s, m) => p.setXYZ(4 * k + 2 * n + m, c + s * a, d + s * b, 0.12)));
        });
        p.needsUpdate = true;
        lines.geometry.computeVertexNormals();
    };
    /**
     * A small molecule as a ball model, as those of the chloroplast.
     *
     * @param {string} kind Its form.
     * @param {string[]} atoms Its atoms.
     * @param {number} k How large against those.
     * @returns {Object} BufferGeometry, coloured
     */
    const ballmodel = (kind, atoms, k) => {
        const tint = {C: COLOURS.carbon, O: COLOURS.oxygen, H: COLOURS.hydrogen};
        return join(THREE, atoms.map((is, i) => {
            const ball = shape.ball(SIZES[is] * k, FORMS[kind][i].map((x) => x * k), 7);
            const {r, g, b} = new THREE.Color(tint[is]);
            const count = ball.attributes.position.count;
            ball.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({length: count},
                () => [r, g, b]).flat()), 3));
            return ball;
        }));
    };
    const models = {dioxide: ['C', 'O', 'O'], oxygen: ['O', 'O'], water: ['O', 'H', 'H']};
    const model = (id, k = 0.5) => ballmodel(id, models[id], k);
    const coloured = kit.paint(0xffffff, {vertex: true, rough: 0.5});
    // A hydrogen ion is a plus, a potassium ion a cube on its edge: neither looks like an atom of a molecule.
    const plus = () => join(THREE, [shape.box(0.014, 0.0045, 0.0045), shape.box(0.0045, 0.014, 0.0045)]);
    const small = {
        hydrogen: plain(kit.swarm(MANY, plus(), paper(COLOURS.hydrogen))),
        potassium: plain(kit.swarm(3 * MANY, shape.box(0.014, 0.014, 0.014).rotateZ(Math.PI / 4), kit.paint(COLOURS.potassium,
            {light: true, clear: 1}))),
        water: plain(kit.swarm(MANY, model('water'), coloured)),
    };
    // Inside the guard cells it is drawn after their glass: it has the same colour there as outside and in the key.
    small.potassium.renderOrder = 1;
    node('ions', ...Object.values(small));
    const gas = {
        dioxide: plain(kit.swarm(5 * GASES, model('dioxide'), coloured)),
        oxygen: plain(kit.swarm(5 * GASES, model('oxygen'), coloured)),
        vapour: plain(kit.swarm(5 * GASES, model('water'), coloured)),
    };
    node('gases', ...Object.values(gas));

    // The chloroplast: the half behind the cut.
    const {across, high} = PLAST;
    const place = (id, ...inner) => node(id, ...inner).position.set(PLAST.x, PLAST.y, PLAST.z);
    const shell = (k) => new THREE.SphereGeometry(1, 40, 20, Math.PI, Math.PI).scale(across * k, high * k - (1 - k) * 0.12,
        high * k);
    const rim = (a, b) => {
        const oval = (k, way) => Array.from({length: 48}, (_, i) => {
            const u = way * i / 48 * 2 * Math.PI;
            return [across * k * Math.cos(u), (high * k - (1 - k) * 0.12) * Math.sin(u)];
        });
        return shape.plate(oval(a, 1), 0.002, {holes: [oval(b, -1)], at: [0, 0, -0.001]});
    };
    place('envelope', kit.piece([shell(1), rim(1, 0.972)], kit.paint(COLOURS.outer, {rough: 0.6, both: true})),
        kit.piece([shell(0.95), rim(0.95, 0.922)], kit.paint(COLOURS.inner, {rough: 0.6, both: true})));
    place('grana', kit.piece(STACKS.flatMap(([x, y, n]) => Array.from({length: n}, (_, i) => shape.rod(DISC, 0.0066, [x,
        y + (i - n / 2) * 0.0105,
        -0.025], null, {sides: 28}))), kit.paint(COLOURS.grana, {rough: 0.5})));
    const turn = [Math.PI * 0.15, Math.PI * 1.85];
    const arc = Array.from({length: 17}, (_, i) => turn[0] + (turn[1] - turn[0]) * i / 16).map((a) => [0.02 + 0.03 * Math.cos(a),
        -0.055
        + 0.03 * Math.sin(a), 0]);
    place('rubisco', kit.piece([[-0.006, 0.004], [0.006, 0.004], [-0.006, -0.007], [0.006, -0.007]].map(([x,
        y]) => shape.ball(0.0085, [0.02 + x,
        -0.055 + y, 0], 12)), kit.paint(COLOURS.enzyme, {rough: 0.5})), plain(kit.piece([shape.tube(arc, 0.0022, {sides: 8,
            steps: 40}),
        shape.rod(0.007, 0.016, [...arc.at(-1).slice(0, 2), 0], [0, 0, 0.45], {top: 0, sides: 10})], paper(COLOURS.hydrogen))));
    const total = molecules(0).reduce((sum, one) => sum + one.atoms.length, 0);
    const atoms = plain(kit.swarm(total, shape.ball(1, null, 10), kit.paint(0xffffff, {rough: 0.5})));
    // A marked atom has a ring as well.
    const rings = plain(kit.swarm(24, new THREE.TorusGeometry(0.0135, 0.0019, 6, 18), paper(COLOURS.marked)));
    place('atoms', atoms, rings);

    // The light: rays from above, on the block and on the chloroplast.
    const rays = [...[0.15, 0.4, 0.65].map((x) => [LEAF.x + x, 1.3, -0.02]), ...[-0.12, 0.01, 0.13].map((x) => [PLAST.x + x,
        1.27, 0.0])];
    node('sun', plain(kit.piece(rays.flatMap(([x, y, z]) => [shape.rod(0.003, 0.08, [x, y + 0.02, z], null, {sides: 8}),
        shape.rod(0.011, 0.028, [x,
        y - 0.032, z], [Math.PI, 0, 0], {top: 0, sides: 12})]), paper(COLOURS.sun))));

    // Boards behind the two enlarged views, their names, and what the small bodies are.
    const boards = [[BEAN.x, BEAN.y, 0.7, 0.68], [PLAST.x + 0.01, PLAST.y, 0.88, 0.56]];
    free(kit.piece(boards.map(([x, y, w, h]) => shape.box(w, h, 0.012, [x, y, -0.19])), kit.paint(COLOURS.board, {rough: 0.9})));
    free(kit.piece(boards.map(([x, y, w, h]) => shape.box(w, h, 0.004, [x, y, -0.198])),
        kit.paint(COLOURS.back, {rough: 0.9})));
    const write = (wide, tall, list, at) => {
        const made = sheet(THREE, wide, tall, list.filter((one) => one.text));
        if (made) {
            made.position.set(...at);
            written.push(made);
            free(made);
        }
    };
    // Under each view how long a round number of micrometres is there, then its name.
    [['block', LEAF.x + 0.35, 0.515, 0.2, 50 * LEAF.scale], ['stoma', BEAN.x, 0.505, 0.02, 10 * BEAN.scale], ['chloroplast',
        PLAST.x, 0.585, 0.02, PLAST.across / 2.5]].forEach(([id, x, y, z, long]) => {
        free(plain(kit.piece([shape.box(long, 0.004, 0.004), ...[-1, 1].map((k) => shape.box(0.004, 0.016, 0.004, [k * long / 2, 0,
            0]))].map((one) => one.translate(x - 0.055, y, z)), paper(COLOURS.hydrogen))));
        write(0.14, 0.05, [{text: words[`long${id}`], at: [0, 0], size: 0.026}], [x - 0.055 + long / 2 + 0.065, y, z]);
        write(0.62, 0.06, [{text: words[id], at: [0, 0], size: 0.03}], [x, y - 0.05, z]);
    });
    const told = [['carbondioxide', model('dioxide', 0.8)], ['oxygen', model('oxygen', 0.8)], ['water', model('water', 0.8)],
        ['potassium', shape.box(0.014, 0.014, 0.014).rotateZ(Math.PI / 4), COLOURS.potassium],
        ['hydrogen', plus(), COLOURS.hydrogen], ['marked', new THREE.TorusGeometry(0.0135, 0.0019, 6, 18), COLOURS.marked]];
    const spot = (i) => [-1.02 + 0.74 * (i % 3), 0.32 - 0.075 * Math.floor(i / 3)];
    const key = new THREE.Group();
    told.forEach(([, body, colour], i) => {
        key.add(kit.mesh(body, colour ? paper(colour) : coloured, [...spot(i), 0.24]));
    });
    key.add(kit.mesh(shape.box(2.2, 0.17, 0.012, [0, 0.283, 0.22]), kit.paint(COLOURS.board, {rough: 0.9})));
    free(plain(key));
    write(2.2, 0.17, told.map(([id], i) => ({text: words[id], at: [spot(i)[0] + 0.27, spot(i)[1] - 0.283], size: 0.03})), [0,
        0.283, 0.229]);
    free(kit.piece([shape.box(2.4, 0.04, 0.6, [0, 0.02, 0]), shape.box(0.03, 0.2, 0.03, [-0.9, 0.12, 0.19]), shape.box(0.03, 0.2,
        0.03,
        [0.9, 0.12, 0.19]), ...boards.map(([x, y, , h]) => shape.rod(0.011, y - h / 2, [x, (y - h / 2) / 2, -0.19])),
    ...[-1.1, -0.52].map((x) => shape.rod(0.009, LEAF.y - 0.005, [x, (LEAF.y - 0.005) / 2, -0.02]))], kit.paint(COLOURS.base,
        {rough: 0.7})));

    const at = (x, y, z) => [BEAN.x + x * BEAN.scale, BEAN.y + y * BEAN.scale, BEAN.z + z * BEAN.scale];
    const lanes = [[-9, 1], [0, 1], [9, 1], [-9, -1], [0, -1], [9, -1]];
    /**
     * Ions or water crossing the outer side of the guard cells, as many as the flow is strong.
     *
     * @param {Object} swarm
     * @param {number} first Its first body.
     * @param {number} flow Above 0 inward, below 0 outward.
     * @param {Object} s
     * @param {number} aside How far beside the lane.
     */
    const cross = (swarm, first, flow, s, aside) => lanes.forEach(([x, side], i) => {
        const gone = (s.t / 5 + i * 0.37) % 1;
        const share = flow > 0 ? 1 - gone : gone;
        const [low, outer] = guard(x + aside, s.w);
        const y = (low + outer) / 2 + ((outer - low) / 2 + 5) * share;
        const strong = flow ? Math.min(1, Math.max(0, Math.abs(flow) * MANY - i + 0.5)) : 0;
        swarm.put(first + i, ...at(x + aside, side * y, 9), strong * Math.min(1, gone * 6, (1 - gone) * 6));
    });

    const tags = {
        cuticle: {at: [-1.02, 1.24, 0.1], to: [20, LEVELS.top + 2, 128]}, upper: {at: [-0.62, 1.24, 0.1], to: [150,
            LEVELS.upper, 131]},
        palisade: {at: [-1.2, 1.0, 0.22], to: [30, LEVELS.palisade[1], 126]}, chloroplasts: {at: [-1.2, 0.86, 0.25], to: [44,
            LEVELS.palisade[0], 125]},
        spongy: {at: [-1.2, 0.68, 0.25], to: [40, LEVELS.spongy[0], 125]}, lower: {at: [-1.1, 0.55, 0.25], to: [30,
            LEVELS.lower, 131]},
        xylem: {at: [-0.36, 0.78, 0.22], to: [VEIN.x + 6, LEVELS.vein + 6, 131]}, phloem: {at: [-0.4, 0.66, 0.22],
            to: [VEIN.x + 6,
            LEVELS.vein - 6, 131]},
        stomata: {at: [-0.5, 0.55, 0.25], to: [96, 0, 104]},
        guard: {at: [-0.2, 1.14, 0.12], to: [-8, 14, 7]}, neighbours: {at: [0.26, 1.14, 0.12], to: [20, 21, 0]},
        ions: {at: [0.3, 0.62, 0.15], to: [BEAN.x + 0.1, BEAN.y - 0.2, 0.1]}, gases: {at: [-0.22, 0.62, 0.15], to: [BEAN.x,
            BEAN.y, 0.05]},
        envelope: {at: [1.12, 1.06, 0.1], to: [0.19, 0.075, 0]}, grana: {at: [0.55, 1.06, 0.1], to: [-0.13, 0.03, 0.01]},
        rubisco: {at: [0.98, 0.72, 0.12], to: [0.03, -0.06, 0.01]}, atoms: {at: [0.55, 0.7, 0.12], to: [-0.14, -0.2, 0.03]},
        sun: {at: [-0.3, 1.36, 0.05], to: [LEAF.x + 0.65, 1.33, -0.02]},
    };

    return {
        nodes,
        tags,
        draw(s) {
            form(s.w);
            cross(small.hydrogen, 0, s.flows.hydrogen, s, -2.6);
            cross(small.potassium, 0, s.flows.potassium, s, 0);
            cross(small.water, 0, s.flows.water, s, 2.6);
            // Potassium that is in the cells: the more, the wider the pore.
            for (let i = 0; i < 2 * MANY; i++) {
                const side = i % 2 ? 1 : -1;
                const x = -14 + 28 * Math.floor(i / 2) / (MANY - 1);
                const [low, outer] = guard(x, s.w);
                small.potassium.put(MANY + i, ...at(x, side * (low + outer) / 2, 0), Math.min(1, Math.max(0,
                    0.15 + s.share * 2 * MANY - ((i * 5)
                    % 12) + 1)));
                if (i === 5) {
                    // One that is always there: the line of their name ends at it.
                    tags.ions.to = at(x, side * (low + outer) / 2, 0);
                }
            }
            // Gases through the pores of the bean and of the block: in light as many as the pore is wide, in the dark one, the
            // other way; water vapour always goes out. What is still on its way when that changes fades.
            [['dioxide', FIXES[0]], ['oxygen', SPLITS[0]], ['vapour', 0]].forEach(([id, from], kind) => {
                for (let i = 0; i < GASES; i++) {
                    const gone = (s.t / PASS + (i + kind / 3) / GASES) % 1;
                    const began = s.t - gone * PASS;
                    const day = id === 'vapour' || (began >= from && began < LIGHT[1]);
                    const out = (id === 'vapour' ? 1 : way(id, began)) > 0 ? gone : 1 - gone;
                    const over = id === 'vapour' ? 0 : s.t - (day ? LIGHT[1] : from);
                    const old = over > 0 && (day || began < from) ? Math.max(0, 1 - over / FADE) : 1;
                    const size = old * Math.min(1, Math.max(0, day ? s.w / 12.5 * GASES - i : 1 - i), gone * 6, (1 - gone) * 6);
                    const x = (kind - 1) * 4.6 + (i % 2) * 1.2 - 0.6;
                    gas[id].put(i, ...at(x + (kind - 1) * Math.max(0, out - 0.4) * 9,
                        (out - 0.4) * 6 * (i % 2 ? 1 : -1) * Math.max(0, out - 0.4), -12 + 30 * out), size);
                    spots.forEach(([[px, pz], up], k) => {
                        const y = up > 0 ? LEVELS.top - 20 + 45 * out : 20 - 45 * out;
                        gas[id].put(GASES * (k + 1) + i, LEAF.x + (px + (kind - 1) * (2.4 + 9 * Math.max(0, out - 0.5)))
                            * LEAF.scale, LEAF.y + y * LEAF.scale, LEAF.z + pz * LEAF.scale, size * 0.62);
                    });
                }
            });
            // One set of molecules.
            let [n, m] = [0, 0];
            // The line of their name ends at the one nearest to this place.
            let least = Infinity;
            molecules(s.t).forEach((one) => one.atoms.forEach((atom, i) => {
                const p = one.at.map((x, k) => x + FORMS[one.kind][i][k]);
                atoms.put(n++, ...p, one.size * SIZES[atom.is], {C: COLOURS.carbon, H: COLOURS.hydrogen,
                    O: COLOURS.oxygen}[atom.is]);
                const far = one.size ? Math.hypot(p[0] + 0.14, p[1] + 0.2, p[2] - 0.03) : Infinity;
                if (far < least) {
                    [least, tags.atoms.to] = [far, p];
                }
                if (one.size && atom.from === ['water', 'dioxide'][s.tag]) {
                    rings.put(m++, ...p);
                }
            }));
            rings.shown(m);
            nodes.sun.children[0].visible = s.lit;
        },
        dispose() {
            written.forEach((one) => one.userData.release());
            [...Object.values(nodes), ...own].forEach((o) => parent.remove(o));
        },
    };
};
