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
 * A quarter of the block is cut away. x: to the right (east; in the story of 1980 north), z: to the visitor.
 *
 * @module     vrroomsim_phenomena/volcano/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {CONE, STORE, WIDER, BREAKS, BULGE, bubbles, conduit, ground} from 'vrroomsim_phenomena/volcano/model';

/** @var {number} Metres of the exhibit for a km, and how high the foot of the cone is (m). */
const M = 0.05;
const FOOT = 0.8;

/** @var {Object} The block (km): how far it reaches to each side, to the back and to the front, how deep; where the cut runs. */
const BLOCK = {wide: 8.4, deep: 6.4, front: 3.8, down: 14.7, cut: 0.6};

/** @var {number} How far the rock ends below the land that covers it (km), so that only one of them is seen. */
const SKIN = 0.06;

/** @var {Object} The close-up of the conduit (m). */
const CLOSE = {x: -0.66, z: 0.06, wide: 0.17, from: 0.16, to: 0.98};

const COLOURS = {foot: 0x7c8466, slope: 0x8d8378, top: 0x9c958d, rock: 0x6b625b, body: 0x9a8a76, lava: 0x4a4644, ash: 0xc4b293,
    mud: 0x7a5f45, dike: 0x33302f, magma: 0xe8702a, store: 0xc9501f, crystal: 0xf6e3c3, plug: 0x55504c, bubble: 0xfff1d6,
    broken: 0x8f8a86, glow: 0xffa447, puff: [0x5d5854, 0x8c8783, 0xc3c0bb], flow: [0x6f655c, 0x9a8f83], deposit: 0xcbb99a,
    blast: 0x7d7772, slide: 0x57483b, lahar: 0x5a4331, boulder: 0x2f2925, dome: 0x5b5350, frame: 0x3b4148, ring: 0xffd54a,
    north: 0xf4f1e8, speck: 0x6a6663};

/**
 * A number from 0 to 1 that is always the same for the same i and k.
 *
 * @param {number} i
 * @param {number} k
 * @returns {number}
 */
const chance = (i, k) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
};
const mix = (a, b, t) => a + (b - a) * t;

/** @var {Object[]} The layers in the cut: at what share of the cone's height, on which side, from, to, how thick (km), what. */
const LAYERS = [0.16, 0.3, 0.45, 0.58, 0.72, 0.86, 0.95].flatMap((share, k) => [-1, 2].flatMap((side) => [0, 1, 2].map((n) => {
    const i = k * 9 + side * 3 + n + 3;
    const from = 0.35 + n * 1.7 + chance(i, 1) * 0.9;
    return {share: share + chance(i, 2) * 0.05, side: side, from: from, to: Math.min(5.8, from + 0.9 + chance(i, 3) * 1.5),
        thick: 0.07 + chance(i, 4) * 0.13, kind: ['lava', 'ash', 'mud'][Math.floor(chance(i, 5) * 3)]};
})));

export const create = (THREE, {parent, kit}) => {
    const {paint, mesh, shape, piece, swarm, arrow} = kit;
    const node = () => {
        const group = new THREE.Group();
        parent.add(group);
        return group;
    };
    const nodes = Object.fromEntries(['cone', 'layers', 'sidevent', 'rock', 'store', 'conduit', 'closeup', 'bubbles',
        'pieces', 'column', 'umbrella', 'ash', 'flow', 'bulge', 'slide', 'blast', 'lahar', 'dome', 'lava', 'north']
        .map((id) => [id, node()]));
    const plain = (made) => {
        made.userData.plain = true;
        return made;
    };
    const at = (x, y, z) => [x * M, FOOT + y * M, z * M];
    const own = [];

    // A strip of quads that can change: pairs of points (metres), always facing one way; broken after every run of pairs.
    const strip = (count, material, facing, run = count) => {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(count * 6).map((_, i) => facing[i % 3]), 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 6).fill(1), 3));
        geometry.setIndex(Array.from({length: count - 1}, (_, i) => i).filter((i) => (i + 1) % run)
            .flatMap((i) => [0, 2, 1, 1, 2, 3].map((k) => i * 2 + k)));
        own.push(geometry);
        const made = plain(new THREE.Mesh(geometry, material));
        made.frustumCulled = false;
        made.pair = (i, a, b) => {
            geometry.attributes.position.setXYZ(i * 2, ...a);
            geometry.attributes.position.setXYZ(i * 2 + 1, ...b);
            geometry.attributes.position.needsUpdate = true;
        };
        made.tint = (i, colour) => {
            [0, 1].forEach((k) => geometry.attributes.color.setXYZ(i * 2 + k, colour.r, colour.g, colour.b));
            geometry.attributes.color.needsUpdate = true;
        };
        // How far it is drawn (the resting copy goes by the index alone).
        made.upTo = (share) => {
            geometry.index.count = Math.round(Math.min(1, Math.max(0, share)) * (count - 1)) * 6;
        };
        return made;
    };
    const flat = {vertex: true, both: true, rough: 0.9};

    // The ground: a grid that is finer near the vent, without the quarter that is cut away.
    const spread = (far, steps) => Array.from({length: steps + 1}, (_, i) => far * Math.pow(i / steps, 1.7));
    const xs = [...new Set([...spread(-BLOCK.wide, 44), ...spread(BLOCK.wide, 48), BLOCK.cut])].sort((a, b) => a - b);
    const zs = [...new Set([...spread(-BLOCK.deep, 30), ...spread(BLOCK.front, 26)])].sort((a, b) => a - b);
    const land = new THREE.BufferGeometry();
    land.setAttribute('position', new THREE.BufferAttribute(new Float32Array(xs.length * zs.length * 3), 3));
    const tints = new Float32Array(xs.length * zs.length * 3);
    const corners = [];
    zs.forEach((z, k) => xs.forEach((x, i) => {
        if (i + 1 < xs.length && k + 1 < zs.length && (x >= BLOCK.cut || z < 0)) {
            const a = k * xs.length + i;
            corners.push(a, a + xs.length, a + 1, a + 1, a + xs.length, a + xs.length + 1);
        }
    }));
    land.setAttribute('color', new THREE.BufferAttribute(tints, 3));
    land.setIndex(corners);
    own.push(land);
    nodes.cone.add(plain(new THREE.Mesh(land, paint(0xffffff, {vertex: true, rough: 0.95, both: true}))));

    // The two cut faces of the cone, and the layers in them: along x at z = 0, along z where the front is cut.
    const left = Array.from({length: 121}, (_, i) => mix(-BLOCK.wide, BLOCK.cut, 1 - Math.pow(1 - i / 120, 1.5)));
    const right = Array.from({length: 81}, (_, i) => BLOCK.front * Math.pow(i / 80, 1.5));
    const faces = [{along: left, place: (t) => [t, 0], facing: [0, 0, 1], off: [0, 0, 1]},
        {along: right, place: (t) => [BLOCK.cut, t], facing: [-1, 0, 0], off: [-1, 0, 0]}];
    const bodies = faces.map((face) => strip(face.along.length, paint(COLOURS.body, flat), face.facing));
    nodes.cone.add(...bodies);
    // Each kind on each face is one drawn piece.
    const beds = faces.flatMap((face, k) => ['lava', 'ash', 'mud'].flatMap((kind) => {
        const list = LAYERS.filter((bed) => (bed.side === 2) === (k === 1) && bed.kind === kind);
        const made = strip(list.length * 13, paint(COLOURS[kind], flat), face.facing, 13);
        nodes.layers.add(made);
        return list.map((bed, i) => Object.assign({made: made, first: i * 13, face: face}, bed));
    }));

    // The rock below, whole behind and to the right; the store and the conduit lie in its cut face.
    const {wide, deep, down, cut, front} = BLOCK;
    nodes.rock.add(piece([shape.box(2 * wide * M, down * M, deep * M, at(0, -down / 2 - SKIN, -deep / 2)),
        shape.box((wide - cut) * M, down * M, front * M, at((wide + cut) / 2, -down / 2 - SKIN, front / 2))],
    paint(COLOURS.rock, {rough: 0.95})));
    const half = (y) => {
        // Narrow at its top, widest in its middle, round at its foot.
        const share = (-STORE.top - y) / (STORE.bottom - STORE.top);
        return Math.min(mix(STORE.neck, STORE.radius, Math.min(1, share * 2)), Math.sqrt(Math.max(0, 1 - share)) * 2 * STORE.radius)
            * (0.9 + 0.1 * Math.sin(share * 19));
    };
    const depths = Array.from({length: 41}, (_, i) => mix(-STORE.top, -STORE.bottom, i / 40));
    const outline = [...depths.map((y) => [-half(y) * M, y * M]),
        ...depths.slice(0, -1).reverse().map((y) => [half(y) * M, y * M])];
    nodes.store.add(plain(mesh(shape.plate(outline, 0.003, {at: [0, FOOT, 0]}), paint(COLOURS.store, {rough: 0.5}))));
    // About a fifth of it is crystals.
    const crystals = Array.from({length: 150}, (_, i) => {
        const y = -mix(STORE.top + 0.15, STORE.bottom - 0.35, chance(i, 1));
        return shape.box(0.0032, 0.0052, 0.002, at((chance(i, 2) * 1.7 - 0.85) * half(y), y, 0.07), [0, 0, chance(i, 3) * 3]);
    });
    nodes.store.add(plain(piece(crystals, paint(COLOURS.crystal))));

    // The conduit, from the store to the vent, wider than it is; what is in it by its colours.
    const slices = 90;
    const pipe = strip(slices, paint(0xffffff, Object.assign({light: true}, flat)), [0, 0, 1]);
    nodes.conduit.add(pipe);
    // Its close-up: a panel beside the block, and two lines to where it looks.
    const {x: mid, wide: broad} = CLOSE;
    const tall = CLOSE.to - CLOSE.from;
    nodes.closeup.add(piece([shape.box(broad + 0.03, tall + 0.03, 0.02, [mid, (CLOSE.from + CLOSE.to) / 2, CLOSE.z - 0.018]),
        shape.box(0.05, CLOSE.from, 0.02, [mid, CLOSE.from / 2, CLOSE.z - 0.018]),
        shape.box(broad + 0.05, 0.02, 0.2, [mid, 0.01, CLOSE.z - 0.018])], paint(COLOURS.frame)));
    const lens = strip(slices, paint(0xffffff, Object.assign({light: true}, flat)), [0, 0, 1]);
    nodes.closeup.add(lens);
    const looks = strip(4, paint(COLOURS.north, Object.assign({light: true}, flat)), [0, 0, 1], 2);
    nodes.closeup.add(looks);
    const foam = plain(swarm(170, new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.bubble, {rough: 0.3})));
    const bits = plain(swarm(130, new THREE.TetrahedronGeometry(1), paint(0xffffff, {rough: 0.9})));
    nodes.bubbles.add(foam);
    nodes.pieces.add(bits);

    // A side vent on the slope at the left and one in front, and cracks filled with rock.
    const crack = (points) => points.slice(1).map((b, i) => {
        const a = points[i];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return shape.box(long * M, 0.0035, 0.002, at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.04),
            [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])]);
    });
    const still = {bulge: 0, slid: 0};
    const vents = [[-3, -0.35], [1.5, 2.9]];
    const mound = [[0.32, -0.1], [0.32, 0], [0.09, 0.13], [0.05, 0.1], [0, 0.1]].map(([r, y]) => [r * M, y * M]);
    nodes.sidevent.add(plain(piece([...crack([[0, -1.6], [-1.3, -0.5], [-3, ground(-3, -0.35, still) + 0.02]]),
        ...crack([[0, 0.1], [-0.7, 0.75], [-1.2, 1.1]]), ...crack([[0, -3.4], [-1.1, -2.1], [-1.9, -1.7]])], paint(COLOURS.dike))),
        plain(piece(vents.map(([x, z]) => shape.lathe(mound, at(x, ground(x, z, still), z), null, {sides: 20})),
            paint(COLOURS.lava))));

    // Ribbons on the ground: a way out from the vent, by its distance (km) from it.
    const ribbon = (material, way, span, broadness, steps = 70) => {
        const made = strip(steps, material, [0, 1, 0]);
        made.lay = (s, lift) => {
            for (let i = 0; i < steps; i++) {
                const d = mix(span[0], span[1], i / (steps - 1));
                const [[x, z], [x2, z2]] = [way(d), way(d + 0.05)];
                const long = Math.hypot(x2 - x, z2 - z);
                const side = [-(z2 - z) / long, (x2 - x) / long].map((q) => q * broadness(d));
                made.pair(i, ...[-1, 1].map((k) => [x + side[0] * k, z + side[1] * k])
                    .map(([a, b]) => at(a, ground(a, b, s) + lift, b)));
            }
        };
        return made;
    };
    const straight = (angle) => (d) => [d * Math.cos(angle * Math.PI / 180), d * Math.sin(angle * Math.PI / 180)];
    // In 1980 to the north, here on the right.
    const lanes = {own: [3, 20, 200], helens: [-9, 6, 20]};
    const beds2 = Object.fromEntries(Object.entries(lanes).map(([story, angles]) => [story, angles.map((angle) =>
        ribbon(paint(COLOURS.deposit, flat), straight(angle), [1.3, 8], (d) => 0.18 + d * 0.06))]));
    const puffs = plain(swarm(230, new THREE.IcosahedronGeometry(1, 1), paint(0xffffff, {rough: 1})));
    nodes.flow.add(...beds2.own, ...beds2.helens, puffs);
    const valley = (d) => [d * Math.cos(0.36) - 0.12 * Math.sin(d * 2.6), d * Math.sin(0.36) + 0.25 * Math.sin(d * 1.7)];
    const mud = ribbon(paint(COLOURS.lahar, {both: true, vertex: true, rough: 0.25}), valley, [1.6, 8], (d) => 0.11 + d * 0.012);
    const boulders = plain(swarm(46, new THREE.BoxGeometry(1, 0.8, 1.2), paint(COLOURS.boulder, {rough: 0.6})));
    nodes.lahar.add(mud, boulders);
    // From behind the cut to the front right.
    const bend = (d) => [d, -0.15 + 0.32 * Math.max(0, d - 0.8) + 0.1 * Math.sin(d * 2.2)];
    const crust = ribbon(paint(COLOURS.lava, flat), bend, [0.2, 5.5], () => 0.24);
    const heart = ribbon(paint(COLOURS.glow, Object.assign({light: true}, flat)), bend, [0.2, 5.5],
        (d) => 0.05 + 0.03 * Math.sin(d * 9));
    const tip = plain(mesh(shape.ball(0.24 * M, null, 14), paint(COLOURS.magma, {light: true})));
    tip.scale.y = 0.5;
    nodes.lava.add(crust, heart, tip);

    // The clouds.
    const cloud = (count) => plain(swarm(count, new THREE.IcosahedronGeometry(1, 1), paint(0xffffff, {rough: 1})));
    const plume = cloud(270);
    const roof = cloud(250);
    const side = cloud(150);
    nodes.column.add(plume);
    nodes.umbrella.add(roof);
    nodes.blast.add(side);
    const specks = plain(swarm(300, new THREE.TetrahedronGeometry(0.0045), paint(COLOURS.speck, {light: true})));
    nodes.ash.add(specks);
    const lumps = plain(swarm(110, new THREE.BoxGeometry(1, 0.8, 1.1), paint(COLOURS.slide, {rough: 1})));
    nodes.slide.add(lumps);

    // The bulge is so slight that a dashed ring says where it is.
    const hoop = strip(72, paint(COLOURS.ring, Object.assign({light: true}, flat)), [0, 1, 0], 3);
    nodes.bulge.add(hoop);

    // The dome: the half behind the cut, and its cut face.
    const skin = plain(mesh(new THREE.SphereGeometry(1, 28, 12, Math.PI, Math.PI, 0, Math.PI / 2),
        paint(COLOURS.dome, {rough: 1, both: true})));
    const disc = (r) => [...Array.from({length: 25}, (_, i) => [r * Math.cos(i * Math.PI / 24), r * Math.sin(i * Math.PI / 24)])];
    const inside = plain(mesh(shape.plate(disc(1), 0.01), paint(COLOURS.dome, {rough: 1})));
    const hot = plain(mesh(shape.plate(disc(0.72), 0.03), paint(COLOURS.magma, {light: true})));
    nodes.dome.add(skin, inside, hot);

    const compass = arrow(paint(COLOURS.north, {light: true}), 0.006);
    compass.traverse((o) => plain(o));
    nodes.north.add(compass);

    const colour = {a: new THREE.Color(), b: new THREE.Color()};
    const blend = (one, two, t) => colour.a.set(one).lerp(colour.b.set(two), Math.min(1, Math.max(0, t)));
    let shown = null;
    const reshape = (s) => {
        const now = `${s.helens} ${s.bulge} ${s.slid}`;
        if (shown === now) {
            return;
        }
        shown = now;
        zs.forEach((z, k) => xs.forEach((x, i) => {
            const y = ground(x, z, s);
            const n = k * xs.length + i;
            land.attributes.position.setXYZ(n, ...at(x, y, z));
            const tint = y < 1 ? blend(COLOURS.foot, COLOURS.slope, y) : blend(COLOURS.slope, COLOURS.top, y - 1);
            const speckle = 0.93 + 0.14 * chance(n, 1);
            tints.set([tint.r * speckle, tint.g * speckle, tint.b * speckle], n * 3);
        }));
        land.attributes.position.needsUpdate = true;
        land.attributes.color.needsUpdate = true;
        land.computeVertexNormals();
        faces.forEach((face, k) => face.along.forEach((t, i) => {
            const [x, z] = face.place(t);
            bodies[k].pair(i, at(x, -SKIN, z), at(x, ground(x, z, s), z));
        }));
        beds.forEach((bed) => {
            for (let i = 0; i < 13; i++) {
                const r = mix(bed.from, bed.to, i / 12);
                const [x, z] = bed.face.place(bed.side === 2 ? r : bed.side * r);
                const top = ground(x, z, s);
                const mean = ground(x, z, still) * (bed.share + 0.02 * Math.sin(r * 5 + bed.from));
                const thick = bed.thick * Math.sin(Math.PI * i / 12) / 2;
                const off = bed.face.off.map((q) => q * 0.0015);
                bed.made.pair(bed.first + i, ...[mean - thick, mean + thick].map((y) =>
                    at(x, Math.min(top, y), z).map((q, k) => q + off[k])));
            }
        });
        [...beds2.own, ...beds2.helens].forEach((bed) => bed.lay(s, 0.05));
        mud.lay(s, 0.08);
        crust.lay(s, 0.06);
        heart.lay(s, 0.09);
        for (let i = 0; i < 72; i++) {
            const a = (Math.floor(i / 3) * 15 + i % 3 * 4) * Math.PI / 180;
            hoop.pair(i, ...[0.76, 0.86].map((far) => {
                // Where the front is cut away the ring runs along the cut.
                const [x, z] = [BULGE.north + far * Math.cos(a), far * Math.sin(a)];
                const kept = z > 0 ? Math.max(x, cut) : x;
                return at(kept, ground(kept, z, s) + 0.05, z);
            }));
        }
    };

    // What is in the conduit at a height (km below the vent) and how it looks.
    const filling = (under, y, s, v, breaks) => {
        if (y > mix(-STORE.top, s.vent, s.risen) + 1e-6) {
            return blend(COLOURS.plug, COLOURS.plug, 0);
        }
        return breaks !== null && under < breaks ? blend(COLOURS.broken, COLOURS.puff[0], 0.3)
            : blend(COLOURS.magma, COLOURS.bubble, bubbles(under, v) * 0.55);
    };
    const fill = (s, v) => {
        const breaks = s.breaks;
        const seen = s.levels[1].from - 0.6;
        const high = (under) => CLOSE.to - under / -seen * tall;
        for (let i = 0; i < slices; i++) {
            const y = mix(-STORE.top - 0.05, s.vent, i / (slices - 1));
            const under = s.vent - y;
            const halfwide = Math.min(CONE.crater * 0.8, conduit(under) * WIDER);
            pipe.pair(i, at(halfwide, y, 0.05), at(-halfwide, y, 0.05));
            pipe.tint(i, filling(under, y, s, v, breaks));
            const deep = mix(-seen, 0, i / (slices - 1));
            lens.pair(i, [mid + broad / 2, high(deep), CLOSE.z], [mid - broad / 2, high(deep), CLOSE.z]);
            lens.tint(i, filling(deep, s.vent - deep, s, v, breaks));
        }
        [[0, CLOSE.to], [-seen, CLOSE.from]].forEach(([under, y], k) => {
            const end = at(-conduit(under) * WIDER, s.vent - under, 0.06);
            const start = [mid + broad / 2 + 0.015, y, CLOSE.z];
            looks.pair(k * 2, start, [start[0], start[1] + 0.003, start[2]]);
            looks.pair(k * 2 + 1, end, [end[0], end[1] + 0.003, end[2]]);
        });
        const top = mix(-STORE.top, s.vent, s.risen);
        const rise = s.share * 60;
        for (let i = 0; i < foam.instanceMatrix.count; i++) {
            const under = s.levels[1].from * -1 * (1 - (chance(i, 1) + rise / 6) % 1);
            const share = bubbles(under, v);
            const y = s.vent - under;
            const gone = y > top || share <= 0 || (breaks !== null && under < breaks);
            foam.put(i, mid + (chance(i, 2) - 0.5) * broad * 0.86, high(under), CLOSE.z + 0.002,
                gone ? 0 : (0.004 + 0.011 * Math.cbrt(share / BREAKS)) * (0.7 + 0.5 * chance(i, 3)));
        }
        for (let i = 0; i < bits.instanceMatrix.count; i++) {
            const under = (breaks || 0) * (1 - (chance(i, 1) + rise) % 1);
            bits.put(i, mid + (chance(i, 2) - 0.5) * broad * 0.88, high(under), CLOSE.z + 0.004,
                breaks === null || !s.foam ? 0 : 0.004 + 0.007 * chance(i, 3), chance(i, 4) < 0.35 ? COLOURS.glow : COLOURS.north);
        }
        nodes.bubbles.visible = s.bubbles > 0;
        nodes.pieces.visible = s.foam > 0 && breaks !== null;
    };

    const clouds = (s) => {
        const tops = COLOURS.puff;
        const high = s.column;
        const full = s.levels.length > 2 ? s.levels[5].to : 0;
        const lean = (h) => s.wind * 0.05 * h * h / (full || 1);
        for (let i = 0; i < plume.instanceMatrix.count; i++) {
            const h = Math.pow((chance(i, 1) + s.share * 9) % 1, 0.75) * full;
            const wide2 = (0.1 + 0.12 * h) * (s.peak ? 1.15 : 1);
            const a = chance(i, 2) * 2 * Math.PI + h * 0.8;
            const off = Math.sqrt(chance(i, 3)) * wide2 * 0.6;
            // It ends from below: what is up there still rises.
            const gone = h > high || h > 0.97 * full || h < (1 - s.ends) * full;
            const size = gone ? 0 : wide2 * (0.45 + 0.3 * chance(i, 4)) * M;
            plume.put(i, ...at(lean(h) + Math.cos(a) * off, s.vent + h, Math.sin(a) * off), size,
                h < 0.05 * full ? tops[0] : [tops[1], 0x9d9893, tops[1], 0xaaa6a1][i % 4]);
        }
        for (let i = 0; i < roof.instanceMatrix.count; i++) {
            const far = Math.sqrt(chance(i, 1)) * 0.36 * full * s.umbrella;
            const a = chance(i, 2) * 2 * Math.PI + s.share;
            const down2 = s.wind * 0.2 * full * s.umbrella * (0.4 + chance(i, 5));
            const y = s.vent + full * (0.965 + 0.025 * (chance(i, 3) - 0.5));
            roof.put(i, ...at(lean(full) + Math.cos(a) * far + down2, y, Math.sin(a) * far * 0.8),
                full * (0.03 + 0.02 * chance(i, 4)) * M * Math.sqrt(s.ends), i % 3 ? tops[2] : 0xb1ada8);
        }
        nodes.column.visible = high > 0;
        nodes.umbrella.visible = high > 0 && s.umbrella > 0;
        for (let i = 0; i < specks.instanceMatrix.count; i++) {
            const far = Math.sqrt(chance(i, 1)) * 0.34 * full * s.umbrella;
            const a = chance(i, 2) * 2 * Math.PI;
            const x = lean(full) + Math.cos(a) * far + s.wind * 0.2 * full * s.umbrella * (0.4 + chance(i, 5));
            const z = Math.sin(a) * far * 0.8;
            const fallen = (chance(i, 3) + s.share * 5) % 1;
            // Only over the block: beside it there is no ground it could fall on.
            const over = Math.abs(x) < wide && z > -deep && z < front && (x > cut || z < 0);
            const land2 = over ? ground(x, z, s) : 0;
            specks.put(i, ...at(x, mix(s.vent + full * 0.93, land2, fallen), z), over ? 1 : 0);
        }
        nodes.ash.visible = s.ash > 0;
    };

    const slopes = (s) => {
        const {helens} = s;
        const angles = helens ? lanes.helens : lanes.own;
        Object.entries(beds2).forEach(([story, list]) => list.forEach((bed) => {
            bed.visible = s.flow > 0 && (story === 'helens') === helens;
            bed.upTo((s.flow - 1.3) / 6.7);
        }));
        for (let i = 0; i < puffs.instanceMatrix.count; i++) {
            const angle = angles[i % 3] + (chance(i, 1) - 0.5) * 9;
            const d = 0.2 + ((chance(i, 2) + s.share * 14) % 1) * (s.flow - 0.2);
            const [x, z] = straight(angle)(d);
            const foot = ground(x, z, s);
            // Out of the column, down on to the slope, and along the ground.
            const y = d < 1.4 ? mix(foot, s.vent + 1.6, Math.pow(1 - d / 1.4, 0.7)) : foot;
            const low = i % 5 < 3;
            const size = (0.13 + 0.03 * d) * (low ? 1 : 1.25);
            puffs.put(i, ...at(x, y + (low ? 0.05 : 0.12 + chance(i, 3) * 0.1 * d), z), s.flowing ? size * M : 0,
                COLOURS.flow[low ? 0 : 1]);
        }
        puffs.visible = s.flowing;
        for (let i = 0; i < side.instanceMatrix.count; i++) {
            const out = Math.sqrt(chance(i, 1)) * s.blast;
            const a = (chance(i, 2) - 0.5) * 100;
            const [x, z] = straight(a)(0.6 + out * 7);
            const kept = Math.abs(x) < wide && z > -deep && z < front;
            side.put(i, ...at(x, ground(x, z, s) + 0.15 + chance(i, 3) * 0.7 * out, z),
                s.blasting && kept ? (0.2 + 0.45 * out) * M : 0, [COLOURS.blast, 0x928c86, COLOURS.blast, 0xa7a19b][i % 4]);
        }
        nodes.blast.visible = s.blasting && s.blast > 0;
        for (let i = 0; i < lumps.instanceMatrix.count; i++) {
            const a = (chance(i, 1) - 0.5) * 52;
            const from = 0.5 + chance(i, 2) * 1.3;
            const d = mix(from, 3.2 + chance(i, 3) * 4.4, 1 - Math.pow(1 - s.slid, 2));
            const [x, z] = straight(a)(d);
            lumps.put(i, ...at(x, ground(x, z, s) + 0.06, z), (0.12 + 0.16 * chance(i, 4)) * M);
        }
        nodes.slide.visible = s.slid > 0;
        nodes.bulge.visible = s.bulge > 0 && s.slid === 0;
        nodes.lahar.visible = s.lahar > 0;
        mud.upTo(s.lahar);
        for (let i = 0; i < boulders.instanceMatrix.count; i++) {
            const d = 1.6 + ((chance(i, 1) + s.share * 6) % 1) * 6.4 * s.lahar;
            const [x, z] = valley(d);
            const z2 = z + (chance(i, 2) - 0.5) * 0.18;
            boulders.put(i, ...at(x, ground(x, z2, s) + 0.1, z2), (0.04 + 0.05 * chance(i, 3)) * M);
        }
        nodes.lava.visible = s.lava > 0;
        crust.upTo(s.lava);
        heart.upTo(s.lava);
        const [tx, tz] = bend(mix(0.2, 5.5, s.lava));
        tip.position.set(...at(tx, ground(tx, tz, s) + 0.05, tz));
        nodes.dome.visible = s.dome > 0;
        const size = Math.max(1e-3, Math.cbrt(s.dome)) * 0.42;
        nodes.dome.position.set(...at(0, s.vent - 0.02, 0));
        nodes.dome.scale.set(size * M, size * 0.75 * M, size * M);
    };

    const tags = {
        cone: {at: [0.62, 1.12, 0.1], to: at(3, 0.75, 1.6)},
        layers: {at: [-0.26, 1.08, 0.12], to: at(-1.3, 1.1, 0)},
        sidevent: {at: [-0.32, 0.72, 0.16], to: at(-1.3, -0.5, 0.05)},
        conduit: {at: [-0.27, 0.56, 0.2], to: at(0, -3.4, 0.06)},
        store: {at: [-0.27, 0.3, 0.2], to: at(-0.3, -10, 0.06)},
        rock: {at: [-0.27, 0.12, 0.2], to: at(-2.4, -13, 0)},
        closeup: {at: [CLOSE.x - 0.06, 1.07, 0.1], to: [CLOSE.x, CLOSE.to, CLOSE.z]},
        bubbles: {at: [-0.88, 0.55, 0.14], to: [CLOSE.x - 0.04, 0.6, CLOSE.z]},
        pieces: {at: [-0.9, 0.86, 0.14], to: [CLOSE.x - 0.04, 0.9, CLOSE.z]},
        column: {at: [-0.34, 1.5, 0.1], to: [0, 1.4, 0]},
        umbrella: {at: [-0.5, 1.9, 0.1], to: [0, 1.8, 0]},
        ash: {at: [0.62, 1.42, 0.1], to: at(5, 8, 0)},
        flow: {at: [0.76, 1.02, 0.2], to: at(5.4, 0.3, 0.6)},
        bulge: {at: [0.34, 1.22, 0.1], to: at(1.2, 2, 0.8)},
        slide: {at: [0.7, 0.92, 0.25], to: at(6, 0.2, 1)},
        blast: {at: [0.4, 1.25, 0.1], to: at(4.4, 1, 0)},
        lahar: {at: [0.72, 0.74, 0.25], to: at(7, 0.1, 2.6)},
        dome: {at: [0.02, 1.2, 0.1], to: [0, 0.7, 0]},
        lava: {at: [0.3, 1.2, 0.1], to: at(2.4, 0.95, 0.4)},
        north: {at: [0.3, 0.7, 0.24], to: [0, 0, 0]},
    };

    return {
        nodes: nodes,
        tags: tags,
        handles: [],
        draw(state, v) {
            reshape(state);
            fill(state, v);
            clouds(state);
            slopes(state);
            // One looks from the south; in the story of 1980 from the east, for that eruption went north.
            const y = FOOT + 0.02;
            if (state.helens) {
                compass.set([0.2, y, 0.175], [0.38, y, 0.175]);
            } else {
                compass.set([0.385, y, 0.17], [0.385, y, 0.03]);
            }
            tags.north.to = [state.helens ? 0.3 : 0.385, y, state.helens ? 0.175 : 0.12];
            const full = state.levels.length > 2 ? state.levels[5].to : 0;
            tags.column.at[1] = FOOT + (state.vent + full * 0.5) * M;
            tags.column.to[1] = FOOT + (state.vent + full * 0.45) * M;
            tags.umbrella.at[1] = FOOT + (state.vent + full * 1.02) * M;
            tags.umbrella.to[1] = FOOT + (state.vent + full * 0.96) * M;
        },
        dispose() {
            own.forEach((geometry) => geometry.dispose());
        },
    };
};
