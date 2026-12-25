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
 * A stratovolcano and its eruption: the picture. All of it true to scale but the conduit, which is drawn wider, and the close-up.
 *
 * There are two sizes: the whole of it, and the mountain four times larger, where what goes on beyond the frame ends with a sign
 * of how far it goes. A quarter of the block is cut away (a layer puts it back). x: to the right, z: to the visitor. In the
 * visitor's own eruption one looks from the south (x is east), in the story of 1980 from the west (north is on the left).
 *
 * @module     vrroomsim_phenomena/volcano/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {CONE, STORE, WIDER, BREAKS, BULGE, CRYPTO, DOMES, SCAR, SLIDE, VALLEYS, bubbles, conduit, firstBubbles, ground}
    from 'vrroomsim_phenomena/volcano/model';
import {chance, createStrips} from 'vrroomsim_phenomena/strip';

/** @var {number} How high the foot of the cone is (m). */
const FOOT = 0.8;

/**
 * The two sizes: metres for a km, and the block (km): to each side, to the back, to the front, how deep; how high the frame is (m);
 * the close-up of the conduit (m).
 *
 * @var {Object[]}
 */
const VIEWS = [
    {m: 0.05, wide: 8.4, deep: 6.4, front: 3.8, down: 14.7, roof: 9, close: {x: 0.66, z: 0.06, wide: 0.17, from: 0.16, to: 0.98}},
    {m: 0.2, wide: 4.6, deep: 2.6, front: 1.95, down: 3.5, roof: 2.15, close: {x: 0.66, z: 0.1, wide: 0.17, from: 0.16, to: 0.74}},
];

/** @var {number[]} Where the cut runs (km): in the own eruption, in the story of 1980. */
const CUTS = [0.6, -1.3];

/** @var {number} How far the rock ends below the land that covers it (km), so that only one of them is seen. */
const SKIN = 0.06;

const COLOURS = {foot: 0x7c8466, slope: 0x8d8378, top: 0x9c958d, wall: 0x5e5048, rock: 0x6b625b, body: 0x9a8a76, lava: 0x4a4644,
    ash: 0xc4b293, mud: 0x7a5f45, dike: 0x33302f, magma: 0xe8702a, store: 0xc9501f, crystal: 0x2b2430, plug: 0x55504c,
    bubble: 0xfff1d6, broken: 0x8f8a86, glow: 0xffa447, gas: 0xd6ecff, puff: [0x5d5854, 0x8c8783, 0xc3c0bb],
    flow: [0x6f655c, 0x9a8f83], deposit: 0xcbb99a, blast: 0x7d7772, slide: 0x6d5a48, lahar: 0x5a4331, boulder: 0x2f2925,
    dome: 0x5b5350, frame: 0x3b4148, ring: 0xffd54a, north: 0xf4f1e8, speck: 0x6a6663};

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

/** @var {Object[]} The layers in the cut: at what share of the cone's height, on which face, from, to, how thick (km), what. */
const LAYERS = [0.16, 0.3, 0.45, 0.58, 0.72, 0.86, 0.95].flatMap((share, k) => [0, 1].flatMap((face) => [0, 1, 2].map((n) => {
    const i = k * 9 + (face ? 6 : -3) + n + 3;
    const from = 0.35 + n * 1.7 + chance(i, 1) * 0.9;
    return {share: share + chance(i, 2) * 0.05, face: face, from: from, to: Math.min(5.8, from + 0.9 + chance(i, 3) * 1.5),
        thick: 0.07 + chance(i, 4) * 0.13, kind: ['lava', 'ash', 'mud'][Math.floor(chance(i, 5) * 3)]};
})));

// Ways on the ground, by the share of the way: [x, z] (km). In 1980 north is on the left and east at the back.
const straight = (angle, from, to, left) => (t) => {
    const d = mix(from, to, t);
    const a = angle * Math.PI / 180;
    return left ? [-d * Math.cos(a), -d * Math.sin(a)] : [d * Math.cos(a), d * Math.sin(a)];
};
const from80 = (way) => (t) => way(t).map((q) => -q);
const LANES = [[3, 20, 200], [-7, 4, 15]];
const valley = (t) => {
    const d = mix(1.6, 8, t);
    return [d * Math.cos(0.36) - 0.12 * Math.sin(d * 2.6), d * Math.sin(0.36) + 0.25 * Math.sin(d * 1.7)];
};
// From behind the cut to the front right.
const bend = (t) => {
    const d = mix(0.2, 5.5, t);
    return [d, -0.15 + 0.32 * Math.max(0, d - 0.8) + 0.1 * Math.sin(d * 2.2)];
};

/** @var {Object} The names at each step: what one should look at; more at once would lie over each other. */
const NAMES = {stored: ['store', 'conduit'], bubbles: ['conduit', 'bubbles'], bulge: ['bulge', 'crypto'],
    slides: ['slide', 'outline', 'crypto'],
    blast: ['blast', 'outline'], foam: ['pieces', 'bubbles'], cloud: ['column', 'umbrella'], column: ['column', 'pieces'],
    umbrella: ['umbrella', 'ash'], flows: ['flow', 'column'], again: ['column', 'umbrella'], lahar: ['lahar'],
    dome: ['dome', 'outline'],
    lava: ['lava']};

/** @var {number[]} Where a name is that isn't said now (m): with the end of its line far below the floor. */
const AWAY = [0, -60, 0];

/** @var {string[]} The parts. */
const PARTS = ['cone', 'layers', 'sidevent', 'rock', 'store', 'conduit', 'closeup', 'bubbles', 'pieces', 'column', 'umbrella',
    'ash', 'flow', 'bulge', 'crypto', 'slide', 'outline', 'blast', 'lahar', 'dome', 'lava', 'north', 'front'];

export const create = (THREE, {parent, kit, words = {}}) => {
    const {paint, mesh, shape, piece, swarm, arrow} = kit;
    const nodes = Object.fromEntries(PARTS.map((id) => {
        const group = new THREE.Group();
        parent.add(group);
        return [id, group];
    }));
    const plain = (made) => {
        made.traverse((o) => {
            o.userData.plain = true;
        });
        return made;
    };
    const {strip, dispose} = createStrips(THREE);
    const own = [];
    const flat = {vertex: true, both: true, rough: 0.9};
    const bright = Object.assign({light: true}, flat);
    const colour = {a: new THREE.Color(), b: new THREE.Color()};
    const blend = (one, two, t) => colour.a.set(one).lerp(colour.b.set(two), clamp(t, 0, 1));
    const matrix = new THREE.Matrix4();
    const cloud = (count) => plain(swarm(count, new THREE.IcosahedronGeometry(1, 1), paint(0xffffff, {rough: 1})));

    /**
     * All of it at one size.
     *
     * @param {Object} V One of VIEWS
     * @returns {Object} {groups, tags(s), draw(s, v)}
     */
    const stage = (V) => {
        const {m, wide, deep, down, front, close} = V;
        const at = (x, y, z) => [x * m, FOOT + y * m, z * m];
        const g = Object.fromEntries(PARTS.map((id) => {
            const group = new THREE.Group();
            nodes[id].add(group);
            return [id, group];
        }));
        const land = (x, z, s) => (s.helens ? ground(-x, -z, s) : ground(-z, x, s));
        const inside = (x, z) => Math.abs(x) <= wide && z >= -deep && z <= front;
        const kept = (x, z, helens) => z <= 0 || (helens ? x <= CUTS[1] : x >= CUTS[0]);
        const still = {bulge: 0, slid: 0, helens: false};
        // One thing for each story, of which one is shown.
        const both = (id, make) => {
            const pair = [false, true].map((helens) => {
                const made = make(helens, helens ? CUTS[1] : CUTS[0], helens ? -1 : 1);
                g[id].add(made);
                return made;
            });
            return pair;
        };
        const pick = (pair, helens) => pair.forEach((made, i) => {
            made.visible = Boolean(i) === helens;
        });

        // The ground: a grid that is finer near the vent; the quarter in front of the cut is a layer of its own.
        const spread = (far, steps) => Array.from({length: steps + 1}, (_, i) => far * Math.pow(i / steps, 1.7));
        const xs = [...new Set([...spread(-wide, 50), ...spread(wide, 50), ...CUTS])].sort((a, b) => a - b);
        const zs = [...new Set([...spread(-deep, 32), ...spread(front, 28)])].sort((a, b) => a - b);
        const skin = {position: new THREE.BufferAttribute(new Float32Array(xs.length * zs.length * 3), 3),
            color: new THREE.BufferAttribute(new Float32Array(xs.length * zs.length * 3), 3)};
        const grid = (which) => {
            const corners = [];
            zs.slice(1).forEach((z, k) => xs.slice(1).forEach((x, i) => {
                if (which((x + xs[i]) / 2, (z + zs[k]) / 2)) {
                    const a = k * xs.length + i;
                    corners.push(a, a + xs.length, a + 1, a + 1, a + xs.length, a + xs.length + 1);
                }
            }));
            const geometry = new THREE.BufferGeometry();
            Object.entries(skin).forEach(([name, list]) => geometry.setAttribute(name, list));
            geometry.setIndex(corners);
            own.push(geometry);
            return geometry;
        };
        const whole = grid(() => true);
        whole.computeVertexNormals();
        skin.normal = whole.attributes.normal;
        const cover = paint(0xffffff, {vertex: true, rough: 0.95, both: true});
        const lands = both('cone', (helens) => plain(new THREE.Mesh(grid((x, z) => kept(x, z, helens)), cover)));
        const quarters = both('front', (helens, cut) => {
            const [from, to] = helens ? [cut, wide] : [-wide, cut];
            const group = new THREE.Group();
            group.add(plain(new THREE.Mesh(grid((x, z) => !kept(x, z, helens)), cover)), plain(mesh(shape.box((to - from) * m,
                (down - SKIN) * m, front * m, at((from + to) / 2, -(down + SKIN) / 2, front / 2)),
            paint(COLOURS.rock, {rough: 0.95}))));
            return group;
        });

        // The cut faces of the cone and the layers in them: along x at z = 0, along z where the front is cut.
        const faces = [0, 1].map((k) => {
            const count = k ? 81 : 121;
            const made = strip(count, paint(COLOURS.body, flat), [0, 0, 1]);
            g.cone.add(made);
            return {made: made, count: count};
        });
        const beds = [0, 1].flatMap((face) => ['lava', 'ash', 'mud'].flatMap((kind) => {
            const list = LAYERS.filter((bed) => bed.face === face && bed.kind === kind);
            const made = strip(list.length * 13, paint(COLOURS[kind], flat), [0, 0, 1], 13);
            g.layers.add(made);
            return list.map((bed, i) => Object.assign({made: made, first: i * 13}, bed));
        }));
        // The sides of the block, and those of its front quarter.
        const EDGE = 25;
        const skirt = strip(4 * EDGE, paint(COLOURS.body, flat), [0, 0, 1], EDGE);
        g.cone.add(skirt);
        const apron = strip(2 * EDGE, paint(COLOURS.body, flat), [0, 0, 1], EDGE);
        g.front.add(apron);

        // The rock below, whole behind and beside the cut; the store and the conduit lie in its cut face.
        const rocks = both('rock', (helens, cut) => {
            const [from, to] = helens ? [-wide, cut] : [cut, wide];
            return piece([shape.box(2 * wide * m, (down - SKIN) * m, deep * m, at(0, -(down + SKIN) / 2, -deep / 2)),
                shape.box((to - from) * m, (down - SKIN) * m, front * m, at((from + to) / 2, -(down + SKIN) / 2, front / 2))],
            paint(COLOURS.rock, {rough: 0.95}));
        });
        if (down > STORE.bottom) {
            const half = (y) => {
                // Narrow at its top, widest in its middle, round at its foot.
                const share = (-STORE.top - y) / (STORE.bottom - STORE.top);
                return Math.min(mix(STORE.neck, STORE.radius, Math.min(1, share * 2)),
                    Math.sqrt(Math.max(0, 1 - share)) * 2 * STORE.radius) * (0.9 + 0.1 * Math.sin(share * 19));
            };
            const depths = Array.from({length: 41}, (_, i) => mix(-STORE.top, -STORE.bottom, i / 40));
            const outline = [...depths.map((y) => [-half(y) * m, y * m]),
                ...depths.slice(0, -1).reverse().map((y) => [half(y) * m, y * m])];
            g.store.add(plain(mesh(shape.plate(outline, 0.003, {at: [0, FOOT, 0]}), paint(COLOURS.store, {rough: 0.5}))));
            // About a fifth of it is crystals: dark and angular, unlike the round bubbles.
            g.store.add(plain(piece(Array.from({length: 150}, (_, i) => {
                const y = -mix(STORE.top + 0.15, STORE.bottom - 0.35, chance(i, 1));
                return shape.box(0.0032, 0.0052, 0.002, at((chance(i, 2) * 1.7 - 0.85) * half(y), y, 0.07),
                    [0, 0, chance(i, 3) * 3]);
            }), paint(COLOURS.crystal))));
        }
        // With very much gas there are bubbles in the store already.
        const early = plain(swarm(40, new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.bubble, {rough: 0.3})));
        if (down > STORE.bottom) {
            g.store.add(early);
        }

        // The conduit, from the store (or the frame's end) to the vent, wider than it is; what is in it by its colours.
        const slices = 90;
        const low = Math.max(-STORE.top - 0.05, -down);
        const pipe = strip(slices, paint(0xffffff, bright), [0, 0, 1]);
        const riders = plain(swarm(26, new THREE.BoxGeometry(0.7, 1, 0.4), paint(COLOURS.crystal)));
        g.conduit.add(pipe, riders);
        // Its close-up: a panel in front of the cut, and two lines to where it looks.
        const broad = close.wide;
        const tall = close.to - close.from;
        const panel = new THREE.Group();
        panel.add(plain(piece([shape.box(broad + 0.03, tall + 0.03, 0.02, [0, (close.from + close.to) / 2, close.z - 0.018]),
            shape.box(0.05, close.from, 0.02, [0, close.from / 2, close.z - 0.018]),
            shape.box(broad + 0.05, 0.02, 0.2, [0, 0.01, close.z - 0.018])], paint(COLOURS.frame))));
        const lens = strip(slices, paint(0xffffff, bright), [0, 0, 1]);
        const gems = plain(swarm(44, new THREE.BoxGeometry(0.7, 1, 0.4), paint(COLOURS.crystal)));
        panel.add(lens, gems);
        const looks = strip(4, paint(COLOURS.north, bright), [0, 0, 1], 2);
        g.closeup.add(panel, looks);
        const foam = plain(swarm(170, new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.bubble, {rough: 0.3})));
        const wisps = plain(swarm(70, new THREE.IcosahedronGeometry(1, 0), paint(COLOURS.gas, {light: true})));
        g.bubbles.add(foam, wisps);
        const bits = plain(swarm(130, new THREE.TetrahedronGeometry(1), paint(0xffffff, {rough: 0.9})));
        g.pieces.add(bits);

        // A side vent on the slope and one in front, and cracks filled with rock.
        const mound = [[0.32, -0.1], [0.32, 0], [0.09, 0.13], [0.05, 0.1], [0, 0.1]].map(([r, y]) => [r * m, y * m]);
        const sides = both('sidevent', (helens, cut, side) => {
            const crack = (points) => points.slice(1).map((b, i) => {
                const a = points[i];
                return shape.box(Math.hypot(b[0] - a[0], b[1] - a[1]) * m, 0.0035, 0.002, at(side * (a[0] + b[0]) / 2,
                    (a[1] + b[1]) / 2, 0.02 / m * 0.1), [0, 0, side * Math.atan2(b[1] - a[1], b[0] - a[0])]);
            });
            const group = new THREE.Group();
            group.add(plain(piece([...crack([[0, -1.6], [-1.3, -0.5], [-3, ground(3, 0.35, still) + 0.02]]),
                ...crack([[0, 0.1], [-0.7, 0.75], [-1.2, 1.1]]), ...crack([[0, -3.4], [-1.1, -2.1], [-1.9, -1.7]])],
            paint(COLOURS.dike))), plain(piece([[-3, -0.35], [2, 1.45]].map(([x, z]) =>
                shape.lathe(mound, at(side * x, ground(x, z, still), z), null, {sides: 20})), paint(COLOURS.wall))));
            return group;
        });

        // What lies on the ground, by the share (0 to 1) of its way: a sheet with a rough surface and edges that go into the
        // ground. Beyond the block there is none.
        const slideway = from80(SLIDE);
        const slidehalf = (t) => 0.6 + 0.85 * t;
        // It piled up below: thicker at its lower end.
        const slidethick = (t) => 0.07 + 0.2 * t;
        const middles = Array.from({length: 50}, (_, i) => [i / 49, ...slideway(i / 49)]);
        // How high the rubble of the slide lies at a place (km): later flows run over it.
        const heap = (x, z) => Math.max(0, ...middles.map(([t, a, b]) =>
            1.35 * slidethick(t) * Math.min(1, 3.4 * (1 - Math.hypot(x - a, z - b) / slidehalf(t)))));
        const sheet = (material, way, half, thick,
            {rows = 60, cols = 9, uneven = 0.12, rough = 0.8, over = 0, torn = false, round = false} = {}) => {
            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3));
            geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rows * cols * 3).map((_, n) =>
                0.72 + 0.28 * chance(Math.floor(n / 3), 7)), 3));
            geometry.setIndex(Array.from({length: rows - 1}, (_, i) => Array.from({length: cols - 1}, (__, k) => {
                const a = i * cols + k;
                return [a, a + cols, a + 1, a + 1, a + cols, a + cols + 1];
            })).flat(2));
            own.push(geometry);
            const made = plain(new THREE.Mesh(geometry, material));
            made.frustumCulled = false;
            made.lay = (s) => {
                const {position} = geometry.attributes;
                let last = 0;
                for (let i = 0; i < rows; i++) {
                    const t = i / (rows - 1);
                    const [x, z] = way(t);
                    const [[x0, z0], [x2, z2]] = [way(t - 0.02), way(t + 0.02)];
                    const long = Math.hypot(x2 - x0, z2 - z0) || 1;
                    // The first row beyond the edge is drawn at the edge.
                    last = inside(x, z) || (i > 0 && last === i - 1 && inside(...way((i - 1) / (rows - 1)))) ? i : last;
                    for (let k = 0; k < cols; k++) {
                        if (last !== i) {
                            const n = last * cols + k;
                            position.setXYZ(i * cols + k, position.getX(n), position.getY(n), position.getZ(n));
                            continue;
                        }
                        const across = k / (cols - 1) * 2 - 1;
                        const edge = 1 + uneven * (Math.sin(t * 31 + (across > 0 ? 2 : 0))
                            + (chance(i, across > 0 ? 21 : 22) - 0.5) * rough);
                        const far = half(t) * across * edge;
                        const a = clamp(x + (z2 - z0) / long * far, -wide, wide);
                        const b = clamp(z - (x2 - x0) / long * far, -deep, front);
                        const thin = (round ? 1 - across * across : Math.min(1, 3 * (1 - Math.abs(across))))
                            * (torn && t < 0.13 * chance(k, 31) ? 0 : 1);
                        const body = thin * (thick(t) * (1 - rough / 2 + rough * chance(i * cols + k, 3)) + over);
                        const under = s.slid && made !== debris ? heap(a, b) : 0;
                        position.setXYZ(i * cols + k, ...at(a, land(a, b, s) + under + (body || -0.03), b));
                    }
                }
                position.needsUpdate = true;
                geometry.computeVertexNormals();
            };
            made.upTo = (share) => {
                geometry.index.count = Math.round(clamp(share, 0, 1) * (rows - 1)) * (cols - 1) * 6;
            };
            return made;
        };
        const lanes = LANES.map((angles, k) => angles.map((angle) =>
            sheet(paint(COLOURS.deposit, flat), straight(angle, 1.3, 8, k === 1), (t) => 0.26 + t * 0.4, () => 0.06)));
        const puffs = cloud(330);
        const veil = plain(swarm(110, new THREE.IcosahedronGeometry(1, 1), paint(0xffffff, {rough: 1, clear: 0.28})));
        g.flow.add(...lanes.flat(), puffs, veil);
        const wet = paint(COLOURS.lahar, {both: true, vertex: true, rough: 0.25});
        // Smooth ribbons that begin narrow, wind as a valley does and widen downhill.
        const smooth = {rows: 110, cols: 9, uneven: 0.05, rough: 0.12, round: true};
        const winds = (way, far, bends) => (t) => {
            const [[x0, z0], [x, z], [x2, z2]] = [way(t - 0.02), way(t), way(t + 0.02)];
            const long = Math.hypot(x2 - x0, z2 - z0) || 1;
            const off = far * Math.sin(t * bends) * (0.7 + 0.3 * Math.sin(t * bends * 0.37 + 1));
            return [x + (z2 - z0) / long * off, z - (x2 - x0) / long * off];
        };
        const narrow = (t) => Math.min(1, 0.12 + t * 5);
        const channels = [winds(valley, 0.1, 24), ...VALLEYS.map((one) =>
            winds(from80(one.way), one.largest ? 0.2 : 0.11, one.largest ? 26 : 19))];
        // Half as wide as the mud is, and how deep it is in the middle (km).
        const mudbeds = [{half: (t) => (0.12 + t * 0.2) * narrow(t), deep: 0.14},
            ...VALLEYS.map(({largest}) => ({half: (t) => (largest ? 0.12 + 0.3 * t : 0.08 + 0.2 * t) * narrow(t),
                deep: largest ? 0.15 : 0.05}))];
        const muds = mudbeds.map((bed, i) => sheet(wet, channels[i], bed.half, () => 0.05,
            Object.assign({over: bed.deep - 0.05}, smooth)));
        const boulders = plain(swarm(45, new THREE.BoxGeometry(1, 0.8, 1.2), paint(COLOURS.boulder, {rough: 0.6})));
        g.lahar.add(...muds, boulders);
        const crust = sheet(paint(COLOURS.lava, flat), bend, () => 0.24, () => 0.08);
        const heart = sheet(paint(COLOURS.glow, bright), bend, (t) => 0.06 + 0.03 * Math.sin(t * 48), () => 0.13, {cols: 5});
        const tip = plain(mesh(shape.ball(0.24 * m, null, 14), paint(COLOURS.magma, {light: true})));
        tip.scale.y = 0.5;
        g.lava.add(crust, heart, tip);
        // The slide of 1980: one mass of rubble.
        const debris = sheet(paint(COLOURS.slide, {vertex: true, both: true, rough: 1}), slideway, slidehalf, slidethick,
            {rows: 64, cols: 17, uneven: 0.16, torn: true});
        g.slide.add(debris);

        // The clouds.
        const plume = cloud(270);
        const roof = cloud(250);
        const side80 = cloud(190);
        g.column.add(plume);
        g.umbrella.add(roof);
        g.blast.add(side80);
        const specks = plain(swarm(300, new THREE.TetrahedronGeometry(0.0045), paint(COLOURS.speck, {light: true})));
        g.ash.add(specks);

        // The bulge is so slight that a dashed ring says where it is; the magma under it, cut through, and its way there.
        const hoop = strip(72, paint(COLOURS.ring, bright), [0, 1, 0], 3);
        g.bulge.add(hoop);
        const behind = (material, foot = Math.PI) =>
            plain(mesh(new THREE.SphereGeometry(1, 28, 14, Math.PI, Math.PI, 0, foot), material));
        const hidden = new THREE.Group();
        const cap = strip(33, paint(COLOURS.magma, bright), [0, 0, 1]);
        hidden.add(behind(paint(COLOURS.store, {rough: 0.6, both: true})));
        const neck = strip(16, paint(COLOURS.magma, bright), [0, 0, 1]);
        g.crypto.add(hidden, cap, neck);

        // What the mountain was before it slid, as a thin line, and the rim of the crater all round.
        const LINE = 90;
        const line = strip(2 * LINE, paint(COLOURS.north, bright), [0, 0, 1], LINE);
        g.outline.add(line);

        // The dome: the half behind the cut and its cut face; the other half goes with the front quarter.
        const stone = paint(COLOURS.dome, {rough: 1, both: true});
        const disc = (r) => Array.from({length: 25}, (_, i) => [r * Math.cos(i * Math.PI / 24), r * Math.sin(i * Math.PI / 24)]);
        const dome = new THREE.Group();
        dome.add(behind(stone, Math.PI / 2), plain(mesh(shape.plate(disc(1), 0.01), stone)),
            plain(mesh(shape.plate(disc(0.72), 0.03), paint(COLOURS.magma, {light: true}))));
        g.dome.add(dome);
        const domefront = plain(mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI, 0, Math.PI / 2), stone));
        g.front.add(domefront);

        const [compass, east] = [0, 1].map(() => plain(arrow(paint(COLOURS.north, {light: true}), 0.006)));
        const eastword = words.east ? kit.plate(words.east) : null;
        g.north.add(compass, east);
        if (eastword) {
            eastword.userData.plain = true;
            g.north.add(eastword);
        }

        // Signs where something goes on beyond the frame: an arrow and how far it goes.
        const signs = {};
        const sign = (id, on, text, from, to, side = 1) => {
            if (!signs[id]) {
                signs[id] = {arrow: plain(arrow(paint(COLOURS.ring, {light: true}), 0.007)), plates: {}};
                signs[id].arrow.name = `sign-${id}`;
                g[id].add(signs[id].arrow);
            }
            const one = signs[id];
            Object.values(one.plates).forEach((made) => {
                made.visible = false;
            });
            if (!on) {
                one.arrow.visible = false;
                return;
            }
            one.arrow.set(from, to);
            if (!(text in one.plates)) {
                const made = kit.plate(text);
                if (made) {
                    made.userData.plain = true;
                    g[id].add(made);
                    one.plates[text] = made;
                }
            }
            if (one.plates[text]) {
                one.plates[text].visible = true;
                one.plates[text].position.set(to[0] + (to[1] < from[1] ? 0.2 * side : 0.02), to[1] + 0.05, to[2] + 0.02);
            }
        };
        const says = (id, n) => (words[id] || id).replace('{n}', String(n));

        let shown = null;
        const reshape = (s) => {
            const now = `${s.helens} ${s.bulge} ${s.slid}`;
            if (shown === now) {
                return;
            }
            shown = now;
            const {helens} = s;
            const cut = helens ? CUTS[1] : CUTS[0];
            [lands, quarters, rocks, sides].forEach((pair) => pick(pair, helens));
            zs.forEach((z, k) => xs.forEach((x, i) => {
                const y = land(x, z, s);
                const n = k * xs.length + i;
                skin.position.setXYZ(n, ...at(x, y, z));
                const tint = y < 1 ? blend(COLOURS.foot, COLOURS.slope, y) : blend(COLOURS.slope, COLOURS.top, y - 1);
                // The walls of the new crater are fresh and dark.
                const lost = s.slid ? land(x, z, {helens: true, bulge: 0, slid: 0}) - y : 0;
                tint.lerp(colour.b.set(COLOURS.wall), clamp(lost * 6, 0, 0.85) * s.slid);
                const speckle = 0.93 + 0.14 * chance(n, 1);
                skin.color.setXYZ(n, tint.r * speckle, tint.g * speckle, tint.b * speckle);
            }));
            whole.computeVertexNormals();
            Object.values(skin).forEach((list) => {
                list.needsUpdate = true;
            });
            // Bands go to the right, or on the second face so that their outside is outside.
            faces.forEach(({made, count}, k) => {
                for (let i = 0; i < count; i++) {
                    const t = i / (count - 1);
                    const [x, z] = k ? [cut, front * Math.pow(helens ? 1 - t : t, 1.5)]
                        : [helens ? mix(cut, wide, Math.pow(t, 1.3)) : mix(cut, -wide, Math.pow(1 - t, 1.3)), 0];
                    made.pair(i, at(x, -SKIN, z), at(x, land(x, z, s), z));
                    made.facing(i, k ? [helens ? 1 : -1, 0, 0] : [0, 0, 1]);
                }
            });
            beds.forEach((bed) => {
                for (let i = 0; i < 13; i++) {
                    const r = helens === (bed.face === 1) || (!helens && bed.face === 0) ? mix(bed.to, bed.from, i / 12)
                        : mix(bed.from, bed.to, i / 12);
                    const [x, z] = bed.face ? [cut, Math.min(front, r)] : [clamp(helens ? r : -r, -wide, wide), 0];
                    const top = land(x, z, s);
                    const mean = land(x, z, still) * (bed.share + 0.02 * Math.sin(r * 5 + bed.from));
                    const share = (r - bed.from) / (bed.to - bed.from);
                    const thick = bed.thick * Math.sin(Math.PI * share) / 2;
                    const off = bed.face ? [helens ? 0.0015 : -0.0015, 0, 0] : [0, 0, 0.0015];
                    bed.made.pair(bed.first + i, ...[mean - thick, mean + thick].map((y) =>
                        at(x, Math.min(top, y), z).map((q, k) => q + off[k])));
                    bed.made.facing(bed.first + i, bed.face ? [helens ? 1 : -1, 0, 0] : [0, 0, 1]);
                }
            });
            // Round the block: front, right, back, left.
            const [near, far] = helens ? [-wide, cut] : [cut, wide];
            const walls = [[near, front, far, front, 0, 1], [wide, helens ? 0 : front, wide, -deep, 1, 0],
                [wide, -deep, -wide, -deep, 0, -1],
                [-wide, -deep, -wide, helens ? front : 0, -1, 0]];
            const rest = helens ? [[cut, front, wide, front, 0, 1], [wide, front, wide, 0, 1, 0]]
                : [[-wide, front, cut, front, 0, 1], [-wide, 0, -wide, front, -1, 0]];
            [[skirt, walls], [apron, rest]].forEach(([made, list]) => list.forEach(([x, z, x2, z2, nx, nz], k) => {
                for (let i = 0; i < EDGE; i++) {
                    const [a, b] = [mix(x, x2, i / (EDGE - 1)), mix(z, z2, i / (EDGE - 1))];
                    made.pair(k * EDGE + i, at(a, -SKIN, b), at(a, land(a, b, s), b));
                    made.facing(k * EDGE + i, [nx, 0, nz]);
                }
            }));
            [...lanes.flat(), ...muds, crust, heart].forEach((one) => one.lay(s));
            if (!helens) {
                return;
            }
            debris.lay(s);
            for (let i = 0; i < 72; i++) {
                const a = (Math.floor(i / 3) * 15 + i % 3 * 4) * Math.PI / 180;
                hoop.pair(i, ...[0.76, 0.86].map((r) => {
                    // Where the front is cut away the ring runs along the cut.
                    const [x, z] = [-BULGE.north + r * Math.cos(a), r * Math.sin(a)];
                    const near2 = z > 0 ? Math.min(x, cut) : x;
                    return at(near2, land(near2, z, s) + 0.05, z);
                }));
            }
            const before = {helens: true, bulge: 140, slid: 0};
            const thin = 0.0022 / m;
            for (let i = 0; i < LINE; i++) {
                const x = mix(-2.6, 1.3, i / (LINE - 1));
                const y = land(x, 0, before);
                line.pair(i, at(x, y, 0.006 / m), at(x, y + 2 * thin, 0.006 / m));
                // The rim, from one side of the mouth round to the other.
                const a = mix(-0.8, 0.8, i / (LINE - 1)) * Math.PI;
                const [rx, rz] = [-(SCAR.north + SCAR.south) / 2 + (SCAR.north - SCAR.south) / 2 * Math.cos(a),
                    SCAR.east * Math.sin(a)];
                const ry = land(rx, rz, {helens: true, bulge: 0, slid: 1});
                line.pair(LINE + i, at(rx, ry, rz), at(rx, ry + 2 * thin, rz));
            }
        };

        // What is in the conduit at a height (km below the vent) and how it looks.
        const filling = (under, y, s, v) => {
            if (y > s.magma + 1e-6 || (s.set && under < 1.2)) {
                return blend(COLOURS.plug, COLOURS.plug, 0);
            }
            return s.breaks !== null && under < s.breaks ? blend(COLOURS.broken, COLOURS.puff[0], 0.3)
                : blend(COLOURS.magma, COLOURS.bubble, bubbles(under, v, s.quiet) * 0.55);
        };
        const fill = (s, v) => { // eslint-disable-line complexity
            const {breaks} = s;
            const open = s.helens ? 1 : -1;
            const first = -s.levels[1].from;
            const seen = first + 0.6;
            const high = (under) => close.to - under / seen * tall;
            [panel, foam, wisps, bits].forEach((made) => {
                made.position.x = open * close.x;
            });
            for (let i = 0; i < slices; i++) {
                const y = mix(low, s.vent, i / (slices - 1));
                const under = s.vent - y;
                const halfwide = Math.min(CONE.crater * 0.8, conduit(under) * WIDER);
                pipe.pair(i, at(halfwide, y, 0.0025 / m), at(-halfwide, y, 0.0025 / m));
                pipe.tint(i, filling(under, y, s, v));
                const depth = mix(seen, 0, i / (slices - 1));
                lens.pair(i, [broad / 2, high(depth), close.z], [-broad / 2, high(depth), close.z]);
                lens.tint(i, filling(depth, s.vent - depth, s, v));
            }
            [[0, close.to], [seen, close.from]].forEach(([under, y], k) => {
                const end = at(open * conduit(under) * WIDER, Math.max(low, s.vent - under), 0.003 / m);
                const start = [open * (close.x - broad / 2 - 0.015), y, close.z];
                looks.pair(k * 2, start, [start[0], start[1] + 0.003, start[2]]);
                looks.pair(k * 2 + 1, end, [end[0], end[1] + 0.003, end[2]]);
            });
            for (let i = 0; i < early.instanceMatrix.count; i++) {
                const y = -mix(STORE.top + 0.1, STORE.bottom - 0.5, chance(i, 1));
                early.put(i, ...at((chance(i, 2) - 0.5) * STORE.neck * 1.5, y, 0.09),
                    down > STORE.bottom && y > s.vent - firstBubbles(v.gas) && !s.helens ? 0.0022 : 0);
            }
            const top = s.magma;
            const rise = s.share * 60;
            // Solid or in pieces near the vent: no crystals or bubbles are drawn there.
            const melt = (under) => s.vent - under <= top && !(breaks !== null && under < breaks) && !(s.set && under < 1.2);
            for (let i = 0; i < riders.instanceMatrix.count; i++) {
                const y = mix(low, s.vent, (chance(i, 1) + rise / 12) % 1);
                const half = conduit(s.vent - y) * WIDER * 0.7;
                riders.put(i, ...at((chance(i, 2) * 2 - 1) * half, y, 0.004 / m), melt(s.vent - y) ? 0.002 + 0.01 * m : 0);
            }
            for (let i = 0; i < gems.instanceMatrix.count; i++) {
                const under = seen * (1 - (chance(i, 1) + rise / 6) % 1);
                gems.put(i, (chance(i, 2) - 0.5) * broad * 0.88, high(under), close.z + 0.003,
                    melt(under) ? 0.006 + 0.004 * chance(i, 3) : 0);
            }
            for (let i = 0; i < foam.instanceMatrix.count; i++) {
                const under = first * (1 - (chance(i, 1) + rise / 6) % 1);
                const share = bubbles(under, v, s.quiet);
                // Where the gas gets out there are fewer, and near the vent they are pressed flat.
                const gone = !melt(under) || share <= 0 || (s.quiet && chance(i, 9) > share * 2.6);
                const size = gone ? 0 : (0.004 + 0.011 * Math.cbrt(share / BREAKS)) * (0.7 + 0.5 * chance(i, 3));
                const pressed = s.quiet ? 1 - 0.65 * Math.pow(1 - under / first, 2) : 1;
                matrix.makeScale(size, size * pressed, size)
                    .setPosition((chance(i, 2) - 0.5) * broad * 0.86, high(under), close.z + 0.002);
                foam.setMatrixAt(i, matrix);
            }
            foam.instanceMatrix.needsUpdate = true;
            for (let i = 0; i < wisps.instanceMatrix.count; i++) {
                // Through the walls, and some out at the vent.
                const out = (chance(i, 1) + rise * 0.8) % 1;
                const under = first * chance(i, 2) * 0.6;
                const up = i % 3 === 0;
                const x = up ? (chance(i, 3) - 0.5) * broad : (i % 2 ? 1 : -1) * (broad / 2 - 0.01 + out * 0.075);
                wisps.put(i, x, up ? close.to + 0.02 + out * 0.09 : high(under) + out * 0.03, close.z + 0.012,
                    s.quiet && s.risen > 0.5 && (up ? s.risen === 1 : melt(under)) ? 0.0065 * (1 - 0.7 * out) : 0);
            }
            for (let i = 0; i < bits.instanceMatrix.count; i++) {
                const under = (breaks || 0) * (1 - (chance(i, 1) + rise) % 1);
                bits.put(i, (chance(i, 2) - 0.5) * broad * 0.88, high(under), close.z + 0.004,
                    breaks === null ? 0 : 0.004 + 0.007 * chance(i, 3), chance(i, 4) < 0.35 ? COLOURS.glow : COLOURS.north);
            }
            g.bubbles.visible = s.bubbles > 0;
            g.pieces.visible = breaks !== null;
            sign('conduit', down < STORE.top, says('down', `${STORE.top}-${STORE.bottom}`), at(0, -down - 0.02, 0.05),
                at(0, -down - 0.5, 0.05), open);
        };

        // Where the wind blows a cloud: [x, z].
        const drift = (s, far) => (s.helens ? [-s.drift.north * far, -s.drift.east * far]
            : [s.drift.east * far, -s.drift.north * far]);
        const seen = (place) => place[1] <= V.roof && Math.abs(place[0]) <= Math.max(wide * m, 0.95);
        const clouds = (s) => { // eslint-disable-line complexity
            const tops = COLOURS.puff;
            const full = s.levels.length > 2 ? s.levels[s.levels.length - 1].to : 0;
            const high = s.column;
            const lean = (h) => s.wind * (s.helens ? 0.03 : 0.05) * h * h / (full || 1);
            for (let i = 0; i < plume.instanceMatrix.count; i++) {
                // Near by only the part in the frame is drawn, with as many bodies.
                const part = Math.min(1, ((V.roof - FOOT) / m - s.vent) / (full || 1));
                const h = Math.pow((chance(i, 1) + s.share * 9) % 1, 0.75) * full * part;
                // Above the cloud its middle shoots on, and narrows.
                const over = clamp((h / (full || 1) - 0.72) / 0.28, 0, 1);
                const wide2 = (0.1 + 0.12 * h) * Math.sqrt(1 - over * over);
                const a = chance(i, 2) * 2 * Math.PI + h * 0.8;
                const off = Math.sqrt(chance(i, 3)) * wide2 * 0.6;
                // It ends from below: what is up there still rises.
                const gone = h > high || h > 0.97 * full || h < (1 - s.ends) * full;
                const [dx, dz] = drift(s, lean(h));
                const place = at(dx + Math.cos(a) * off, s.vent + h, dz + Math.sin(a) * off);
                plume.put(i, ...place, gone || !seen(place) ? 0 : (0.05 + wide2 * (0.45 + 0.3 * chance(i, 4))) * m,
                    h < 0.05 * full ? tops[0] : [tops[1], 0x9d9893, tops[1], 0xaaa6a1][i % 4]);
            }
            const reach = (s.helens ? 0.27 : 0.36) * full * s.umbrella;
            const blown = (i) => lean(0.7 * full) + s.wind * (s.helens ? 0.1 : 0.2) * full * s.umbrella * (0.4 + chance(i, 5));
            for (let i = 0; i < roof.instanceMatrix.count; i++) {
                const far = Math.sqrt(chance(i, 1)) * reach;
                const a = chance(i, 2) * 2 * Math.PI + s.share;
                const [dx, dz] = drift(s, blown(i));
                const place = at(dx + Math.cos(a) * far, s.vent + full * (0.7 + 0.09 * (chance(i, 3) - 0.5)),
                    dz + Math.sin(a) * far * 0.8);
                roof.put(i, ...place, seen(place) ? full * (0.03 + 0.02 * chance(i, 4)) * m * Math.sqrt(s.ends) : 0,
                    i % 3 ? tops[2] : 0xb1ada8);
            }
            g.column.visible = high > 0;
            g.umbrella.visible = high > 0 && s.umbrella > 0 && seen(at(0, s.vent + full * 0.7, 0));
            for (let i = 0; i < specks.instanceMatrix.count; i++) {
                const far = Math.sqrt(chance(i, 1)) * reach * 0.95;
                const a = chance(i, 2) * 2 * Math.PI;
                const [dx, dz] = drift(s, blown(i));
                const fallen = (chance(i, 3) + s.share * 5) % 1;
                let [x, z] = [dx + Math.cos(a) * far, dz + Math.sin(a) * far * 0.8];
                let from = s.vent + full * 0.66;
                if (s.helens && s.flowing) {
                    // Out of the clouds over the flows, and off with the wind.
                    const [ox, oz] = drift(s, 0.4 + 2.4 * fallen);
                    x = -1 - 6.5 * chance(i, 1) + ox;
                    z = (chance(i, 2) - 0.5) * 1.5 + oz;
                    from = 2.6;
                }
                // Only over the block: beside it there is no ground it could fall on.
                const over = inside(x, z) && kept(x, z, s.helens);
                const place = at(x, mix(from, over ? land(x, z, s) : 0, fallen), z);
                specks.put(i, ...place, over && seen(place) ? 1 : 0);
            }
            g.ash.visible = s.ash > 0;
            // eslint-disable-next-line no-nested-ternary
            const text = s.helens ? {cloud: 'up24', again: 'up19'}[s.step] || 'up17' : s.step === 'umbrella' ? 'cloud' : 'up';
            const more = high > 0 && FOOT + (s.vent + high) * m > V.roof;
            sign('column', more, says(text, Math.round(text === 'cloud' ? high * 0.7 : high)),
                [0.06, V.roof - 0.02, 0.1], [0.06, V.roof + 0.09, 0.1]);
        };

        const slopes = (s) => { // eslint-disable-line complexity
            const {helens} = s;
            lanes.forEach((list, k) => list.forEach((bed) => {
                bed.visible = s.flow > 0 && Boolean(k) === helens;
                bed.upTo((s.flow - 1.3) / 6.7);
            }));
            const spread = helens ? 18 : 8;
            for (let i = 0; i < puffs.instanceMatrix.count; i++) {
                const angle = LANES[Number(helens)][i % 3] + (chance(i, 1) - 0.5) * spread;
                const reached = Math.min(s.flow, helens ? wide + 0.4 : wide * 1.2);
                const d = 0.2 + ((chance(i, 2) + s.share * 14) % 1) * (Math.max(0.2, reached) - 0.2);
                const [x, z] = straight(angle, 0, 8, helens)(d / 8);
                const foot = inside(x, z) ? land(x, z, s) + (helens ? heap(x, z) : 0) : 0;
                // Out of the column, down on to the slope, and along the ground: a low carpet that rolls.
                const falls = d < 1.4 ? Math.pow(1 - d / 1.4, 0.7) : 0;
                const size = (0.17 + 0.035 * d) * (0.75 + 0.5 * chance(i, 3)) * (s.flowing && inside(x, z) ? m : 0);
                puffs.put(i, 0, 0, 0, 0, i % 3 ? COLOURS.flow[0] : 0x82786e);
                matrix.makeScale(size, size * (falls ? 0.8 : 0.55), size)
                    .setPosition(...at(x, mix(foot + 0.05, s.vent + (helens ? 0.25 : 1.6), falls), z));
                puffs.setMatrixAt(i, matrix);
            }
            // Over it a thin cloud of ash, which the wind takes.
            for (let i = 0; i < veil.instanceMatrix.count; i++) {
                const d = 1 + ((chance(i, 1) + s.share * 14) % 1) * Math.max(0, Math.min(s.flow, wide + 0.4) - 1);
                const [x0, z0] = straight(LANES[Number(helens)][i % 3] + (chance(i, 2) - 0.5) * spread, 0, 8, helens)(d / 8);
                const up = (helens ? 1.5 : 0.35) * chance(i, 3);
                const [dx, dz] = drift(s, up * 0.8);
                const [x, z] = [x0 + dx, z0 + dz];
                veil.put(i, ...at(x, (inside(x0, z0) ? land(x0, z0, s) : 0) + 0.2 + up, z),
                    s.flowing && inside(x, z) ? (0.22 + 0.25 * chance(i, 4) + up * 0.1) * m : 0, 0xb5aa9d);
            }
            veil.visible = s.flowing;
            puffs.visible = s.flowing;
            sign('flow', s.flowing && wide < 8, says('flow', 8), at(helens ? -wide : wide, 0.9, helens ? front : 0.3),
                at((helens ? -1 : 1) * (wide + 0.45), 0.9, helens ? front : 0.3));
            for (let i = 0; i < side80.instanceMatrix.count; i++) {
                const out = Math.sqrt(chance(i, 1)) * s.blast;
                // To the north, half the way round.
                const [x, z] = straight((chance(i, 2) - 0.5) * 180, 0.7, Math.min(8.4, wide + 0.8), true)(out);
                const over = inside(x, z) && kept(x, z, true);
                side80.put(i, ...at(x, (over ? land(x, z, s) : 0) + 0.15 + chance(i, 3) * 0.7 * out, z),
                    s.blasting && over ? (0.18 + 0.5 * out) * m : 0, [COLOURS.blast, 0x928c86, COLOURS.blast, 0xa7a19b][i % 4]);
            }
            g.blast.visible = s.blasting && s.blast > 0;
            sign('blast', g.blast.visible, says('far', 28), at(-wide, 0.6, front), at(-wide - 0.1 / m, 0.6, front));
            debris.upTo(s.slid);
            g.slide.visible = s.slid > 0;
            sign('slide', s.slid > 0.5 && s.step === 'slides', says('far', 23), at(-wide, 0.9, 1), at(-wide - 0.1 / m, 0.9, 1));
            g.outline.visible = s.slid > 0;
            g.bulge.visible = s.bulge > 0 && s.slid === 0;
            g.crypto.visible = s.crypto > 0;
            hidden.position.set(...at(-CRYPTO.north, CRYPTO.up, 0));
            const ball = Math.max(1e-3, Math.cbrt(s.crypto)) * CRYPTO.radius;
            hidden.scale.setScalar(ball * m);
            hidden.visible = s.slid === 0;
            // The slide took a part of it along: what is left ends at the new ground, broken open.
            for (let i = 0; i < 33; i++) {
                const x = Math.cos(i / 32 * Math.PI) * ball;
                const high = Math.sqrt(Math.max(0, ball * ball - x * x));
                const surface = s.slid ? land(x - CRYPTO.north, 0, s) + 0.03 : 100;
                cap.pair(i, ...[-high, high].map((y) => at(x - CRYPTO.north, Math.min(CRYPTO.up + y, surface), 0.004 / m)));
            }
            // Its way there grows with it, ends at the new ground as it does, and gets thin with it in the blast.
            const end = CRYPTO.north * (s.slid ? 1 : Math.min(1, s.crypto * 3));
            const half = 0.07 * (s.slid ? Math.cbrt(s.crypto) : 1);
            for (let i = 0; i < 16; i++) {
                const north = end * i / 15;
                const y = mix(1.12, CRYPTO.up, north / CRYPTO.north);
                const high = Math.min(y + half, s.slid ? land(-north, 0, s) + 0.03 : 100);
                neck.pair(i, at(-north, Math.min(high, y - half), 0.003 / m), at(-north, high, 0.003 / m));
            }
            // Mud: one valley in the own eruption, several in 1980.
            const grown = [helens ? 0 : s.lahar, ...VALLEYS.map((_, k) => (helens ? s.lahars[k].grown : 0))];
            muds.forEach((mud, k) => {
                mud.visible = grown[k] > 0;
                mud.upTo(grown[k]);
            });
            g.lahar.visible = grown.some((x) => x > 0);
            for (let i = 0; i < boulders.instanceMatrix.count; i++) {
                const k = helens ? 1 + i % VALLEYS.length : 0;
                const t = (chance(i, 1) + s.share * 6) % 1 * grown[k];
                const [x, z0] = channels[k](t);
                const z = z0 + (chance(i, 2) - 0.5) * Math.min(0.14, mudbeds[k].half(t));
                // Each in the mud of its own valley.
                boulders.put(i, ...at(x, land(x, z, s) + (helens ? heap(x, z) : 0) + mudbeds[k].deep * 0.8, z),
                    grown[k] && inside(x, z) ? (0.02 + 0.035 * chance(i, 3)) * m : 0);
            }
            const [ox] = from80(VALLEYS[0].way)(1);
            sign('lahar', helens && s.step === 'lahar', says('more', 80), at(Math.max(-wide, ox), 0.6, front),
                at(Math.max(-wide, ox), 0.6, front + 0.1 / m));
            g.lava.visible = s.lava > 0;
            crust.upTo(s.lava);
            heart.upTo(s.lava);
            const [tx, tz] = bend(s.lava);
            tip.position.set(...at(tx, land(tx, tz, s) + 0.05, tz));
            tip.visible = inside(tx, tz);
            const size = helens ? DOMES.helens : DOMES.own;
            const large = Math.max(1e-3, Math.cbrt(s.dome)) * m;
            [dome, domefront].forEach((made) => {
                made.visible = s.dome > 0;
                made.position.set(...at(0, s.vent - 0.01, 0));
                made.scale.set(size.wide / 2 * large, size.high * large, size.wide / 2 * large);
            });
            g.dome.visible = s.dome > 0;
            // Where north is: behind in the own eruption, on the left in 1980.
            const side = helens ? -1 : 1;
            const [nx, nz] = [side * wide * 0.92, front * 0.92];
            const ny = FOOT + (land(nx, nz, s) + 0.12) * m + 0.012;
            if (helens) {
                // On the floor in front of the block, where nothing stands in the way of them.
                compass.set([0.06, 0.03, 0.58], [-0.14, 0.03, 0.58]);
                east.set([0.06, 0.03, 0.58], [0.06, 0.03, 0.4]);
                if (eastword) {
                    eastword.position.set(0.16, 0.06, 0.42);
                }
            } else {
                compass.set([nx * m, ny, nz * m], [nx * m, ny, nz * m - 0.15]);
            }
            east.visible = helens;
            if (eastword) {
                eastword.visible = helens;
            }
        };

        // Where the names hang (m) and where their lines end.
        const names = (s) => {
            const {helens} = s;
            const open = helens ? 1 : -1;
            const full = s.levels.length > 2 ? s.levels[s.levels.length - 1].to : 0;
            const km = (x, y, z = 0) => at(clamp(x, -wide * 0.9, wide * 0.9),
                Math.min(y, (V.roof - FOOT) / m - 0.3), clamp(z, -deep, front));
            const by = (to, x, y, z = 0.1) => ({to: to, at: [to[0] + x, to[1] + y, to[2] + z]});
            const [ax, az] = drift(s, 0.35 * full);
            const slope = (x, z) => km(x, inside(x, z) ? land(x, z, s) + 0.2 : 0.3, z);
            const big = from80(VALLEYS[0].way)(0.72);
            return {
                store: by(at(open * 0.3, -10, 0.07), open * 0.24, 0.04, 0.16),
                conduit: by(at(open * 0.1, m > 0.1 ? -1.2 : -3.2, 0.06), open * 0.24, -0.03, 0.16),
                bubbles: {to: [open * (close.x + 0.04), 0.36, close.z], at: [open * (close.x + 0.24), 0.36, close.z + 0.05]},
                pieces: {to: [open * (close.x + 0.04), close.to - 0.05, close.z],
                    at: [open * (close.x + 0.25), close.to - 0.05, close.z + 0.05]},
                column: by(km(0, s.vent + full * 0.35), -0.3, 0.02),
                umbrella: by(km(0, s.vent + full * 0.7), open * 0.42, 0.13),
                ash: by(at(ax, s.vent + full * 0.35, az), helens ? -0.3 : 0.3, 0.05),
                flow: by(slope(helens ? -5 : 5.4, helens ? -0.3 : 0.9), helens ? -0.2 : 0.12, helens ? 0.42 : 0.24),
                bulge: by(slope(-1.9, -0.3), -0.24, 0.2),
                crypto: by(at(-CRYPTO.north, CRYPTO.up, 0.005 / m), 0.42, 0.14, 0.12),
                slide: by(slope(-4.8, 0), -0.05, 0.24),
                outline: by(at(0, CONE.height + 0.02, 0), 0.24, 0.12, 0.04),
                blast: by(slope(-4, -0.5), -0.05, 0.4),
                lahar: helens ? by(slope(...big), 0.02, 0.13, 0.12) : by(slope(...valley(0.75)), 0.12, 0.14),
                dome: by(at(0, s.vent + 0.15, 0.03 / m), 0.27, 0.2, 0.06),
                lava: by(slope(...bend(0.45)), 0.14, 0.26),
                north: {to: [compass.position.x, compass.position.y, compass.position.z],
                    at: [compass.position.x + (helens ? -0.12 : 0.02), compass.position.y + (helens ? 0.06 : -0.09),
                        compass.position.z + (helens ? 0.02 : 0.06)]},
            };
        };

        return {
            show(on) {
                Object.values(g).forEach((group) => {
                    group.visible = on;
                });
            },
            draw(s, v) {
                reshape(s);
                fill(s, v);
                clouds(s);
                slopes(s);
                return names(s);
            },
            dispose() {
                if (eastword) {
                    eastword.material.map.dispose();
                    eastword.material.dispose();
                }
                Object.values(signs).forEach((one) => Object.values(one.plates).forEach((made) => {
                    made.material.map.dispose();
                    made.material.dispose();
                }));
            },
        };
    };

    const stages = VIEWS.map(stage);
    const tags = Object.fromEntries(['store', 'conduit', 'bubbles', 'pieces', 'column', 'umbrella', 'ash',
        'flow', 'bulge', 'crypto', 'slide',
        'outline', 'blast', 'lahar', 'dome', 'lava', 'north'].map((id) => [id, {at: [0, 1, 0], to: [0, 1, 0]}]));

    return {
        nodes: nodes,
        tags: tags,
        handles: [],
        draw(state, v) {
            stages.forEach((one, i) => one.show(i === state.view));
            const said = ['north', ...NAMES[state.step]];
            Object.entries(stages[state.view].draw(state, v)).forEach(([id, place]) => {
                ['at', 'to'].forEach((end) => tags[id][end].splice(0, 3, ...(said.includes(id) ? place[end] : AWAY)));
            });
        },
        dispose() {
            own.forEach((geometry) => geometry.dispose());
            stages.forEach((one) => one.dispose());
            dispose();
        },
    };
};
