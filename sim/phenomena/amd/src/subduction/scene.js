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
 * A subduction zone: the picture. One scale in all directions; only the volcanoes, and how the ground moves, are drawn too big.
 *
 * @module     vrroomsim_phenomena/subduction/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BOTTOM, CONTACT, CRUST, OCEANCRUST, SLAB, VOLCANO, drops, inSlab, pathTo, quakes, slabTop}
    from 'vrroomsim_phenomena/subduction/model';
import {chance, createStrips} from 'vrroomsim_phenomena/strip';

/** @var {number} Metres of the exhibit for a km, where the trench's floor is (m), and the cut face and the back (m). */
const M = 0.0031;
const LEVEL = 1.12;
const FACE = 0.2;
const BACK = -0.24;

/** @var {number} The block's sides (km from the trench). */
const LEFT = -140;
const RIGHT = 400;

/** @var {number} How far the sea reaches above the trench's floor, how deep the other plate reaches, where the coast is (km). */
const SEA = 9;
const PLATE = 55;
const COAST = 115;

/** @var {number} How many times too big the volcanoes are, and how far the ground is shown to move (km). */
const BIGGER = 3;
const HEAVE = 2.4;

const COLOURS = {ocean: 0x3f4a52, slab: 0x6f8088, crust: 0xc2a680, plate: 0x9a8a72, wedge: 0x8c5a44, below: 0x855646,
    sediment: 0xd9c79a, water: 0x3f86b5, land: 0x7d8a5c, seabed: 0x9c8d70, tick: 0xaeb9be, parcel: 0xf06bd6,
    locked: 0xe23b2e, slips: 0xfff176, drop: 0x7fd3ff, melt: 0xff8a1f, magma: 0xf0591e, contact: 0xffe14d,
    deep: 0xf4f6f8, own: 0x1c2126, cone: 0x6e645c, puff: 0xb3aeaa, arrow: 0xf4f6f8, stand: 0x3b4148};

const mix = (a, b, t) => a + (b - a) * t;

/**
 * What of an outline is on one side of a line.
 *
 * @param {number[][]} outline [[x, z], ...]
 * @param {number} axis 0: x, 1: z
 * @param {number} limit
 * @param {number} way 1: what is below the limit stays, -1: what is above
 * @returns {number[][]}
 */
const clip = (outline, axis, limit, way) => outline.flatMap((b, i) => {
    const a = outline[(i + outline.length - 1) % outline.length];
    const [from, to] = [a, b].map((q) => (q[axis] - limit) * way <= 0);
    const t = (limit - a[axis]) / (b[axis] - a[axis]);
    const cross = [mix(a[0], b[0], t), mix(a[1], b[1], t)];
    return [...(from === to ? [] : [cross]), ...(to ? [b] : [])];
});

/**
 * How high the ground of the other plate is.
 *
 * @param {number} x km from the trench
 * @param {Object} s {edge, coast (-1 to 1)}
 * @returns {number} km below the trench's floor (above it: less than 0)
 */
const landTop = (x, s) => {
    const still = x < COAST ? -SEA * Math.pow(x / COAST, 0.75) : -SEA - 0.9 * Math.min(1, (x - COAST) / 40);
    const hump = (middle, wide) => Math.exp(-Math.pow((x - middle) / wide, 2));
    return still - HEAVE * (s.edge * hump(32, 26) + s.coast * hump(COAST + 5, 26)) * Math.min(1, x / 8);
};

export const create = (THREE, {parent, kit}) => {
    const {paint, mesh, shape, piece, swarm, arrow} = kit;
    const {strip, dispose} = createStrips(THREE);
    const nodes = Object.fromEntries(['oceanplate', 'oceancrust', 'overplate', 'mantle', 'trench', 'sediment', 'sea', 'contact',
        'parcel', 'water', 'melt', 'magma', 'volcanoes', 'quakes', 'motion'].map((id) => {
        const group = new THREE.Group();
        parent.add(group);
        return [id, group];
    }));
    const at = (x, z, off = 0) => [(x - (LEFT + RIGHT) / 2) * M, LEVEL - z * M, FACE + off];
    const back = (x, z) => [...at(x, z).slice(0, 2), BACK];
    const plain = (made) => {
        made.userData.plain = true;
        return made;
    };
    const flat = {both: true, rough: 0.9};
    const shine = {both: true, light: true};

    // Bodies of rock, from the cut face to the back. Nothing is left open between them.
    const rock = (outline, colour) => {
        const kept = clip(clip(clip(outline, 0, LEFT, -1), 0, RIGHT, 1), 1, BOTTOM, 1);
        return plain(mesh(shape.plate(kept.map(([x, z]) => at(x, z).slice(0, 2)), FACE - BACK, {at: [0, 0, BACK]}),
            paint(colour, {rough: 0.95})));
    };
    const line = (from, to, under, steps = 90) => Array.from({length: steps + 1}, (_, i) => inSlab(mix(from, to, i / steps), under))
        .map((q) => [q.x, q.z]);
    const [start, end] = [-160, pathTo(BOTTOM) + 160];
    const layer = (top, foot) => [...line(start, end, top), ...line(start, end, foot).reverse()];
    const above = (from, to) => Array.from({length: 61}, (_, i) => inSlab(mix(pathTo(from), pathTo(to), i / 60)))
        .map((q) => [q.x, q.z]);
    nodes.oceancrust.add(rock(layer(0, OCEANCRUST), COLOURS.ocean));
    nodes.oceanplate.add(rock(layer(OCEANCRUST, SLAB), COLOURS.slab));
    nodes.mantle.add(rock([...above(PLATE, BOTTOM), [RIGHT, BOTTOM], [RIGHT, PLATE]], COLOURS.wedge),
        rock([...line(start, end, SLAB), [LEFT - 40, end], [LEFT - 40, SLAB]], COLOURS.below));
    nodes.overplate.add(rock([...above(CRUST, PLATE), [RIGHT, PLATE], [RIGHT, CRUST]], COLOURS.plate));

    // The other plate's crust: its top moves in the earthquake.
    const steps = 90;
    const along = Array.from({length: steps}, (_, i) => RIGHT * Math.pow(i / (steps - 1), 1.35));
    const front = strip(steps, paint(COLOURS.crust, flat), [0, 0, 1]);
    const top = strip(steps, paint(0xffffff, Object.assign({vertex: true}, flat)), [0, 1, 0]);
    const side = strip(2, paint(COLOURS.crust, flat), [1, 0, 0]);
    nodes.overplate.add(front, top, side);
    const [green, bed] = [new THREE.Color(COLOURS.land), new THREE.Color(COLOURS.seabed)];
    along.forEach((x, i) => top.tint(i, x < COAST ? bed : green));

    // The sea: its front, and its top with the wave.
    const waves = 120;
    const over = Array.from({length: waves}, (_, i) => mix(LEFT, COAST + 6, i / (waves - 1)));
    const wet = {clear: 0.45, rough: 0.2, both: true};
    const seaFront = strip(waves, paint(COLOURS.water, wet), [0, 0, 1]);
    const seaTop = strip(waves, paint(COLOURS.water, wet), [0, 1, 0]);
    const seaEnd = strip(2, paint(COLOURS.water, wet), [-1, 0, 0]);
    nodes.sea.add(seaFront, seaTop, seaEnd);
    // The bottom of the trench as a line across the block, and the scraped-off sediment in its corner.
    nodes.trench.add(plain(mesh(shape.box(0.007, 0.004, FACE - BACK, [at(0, 0)[0], LEVEL + 0.002, (FACE + BACK) / 2]),
        paint(COLOURS.own))));
    const scraped = [[1, 0.1], ...Array.from({length: 9}, (_, i) => [2 + i * 4, slabTop(2 + i * 4) - 0.2]),
        ...Array.from({length: 9}, (_, i) => [36 - i * 4, landTop(36 - i * 4, {edge: 0, coast: 0}) + 0.6])];
    nodes.sediment.add(plain(mesh(shape.plate(scraped.map(([x, z]) => at(x, z).slice(0, 2)), 0.0015, {at: [0, 0, FACE]}),
        paint(COLOURS.sediment))));

    // Marks on the sinking crust, evenly spaced along the whole way, so that one sees it move; and the parcel one follows.
    const way = pathTo(BOTTOM);
    const count = Math.round(way / 45);
    const early = Math.ceil(160 / (way / count));
    const ticks = strip((count + early) * 2, paint(COLOURS.tick, shine), [0, 0, 1], 2);
    nodes.oceancrust.add(ticks);
    const parcel = strip(7, paint(COLOURS.parcel, shine), [0, 0, 1]);
    nodes.parcel.add(parcel);

    // The contact between the plates, as far down as it can lock.
    const touch = strip(40, paint(COLOURS.locked, shine), [0, 0, 1]);
    Array.from({length: 40}, (_, i) => pathTo(CONTACT) * i / 39).forEach((path, i) => {
        const [a, b] = [inSlab(path, 0.9), inSlab(path, -1.1)];
        touch.pair(i, at(a.x, a.z, 0.003), at(b.x, b.z, 0.003));
    });
    nodes.contact.add(touch);

    // Water, melt and magma: small bodies in the rock, never a stream or a pool.
    const wetdrops = plain(swarm(120, new THREE.OctahedronGeometry(0.0034), paint(COLOURS.drop, {light: true})));
    nodes.water.add(wetdrops);
    const melted = drops();
    const beads = plain(swarm(melted.length, new THREE.IcosahedronGeometry(0.0042, 1), paint(COLOURS.melt, {light: true})));
    nodes.melt.add(beads);
    const blobs = plain(swarm(46, new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.magma, {light: true})));
    nodes.magma.add(blobs);

    // The volcanoes: a line of them, parallel to the trench; the first is cut open.
    const profile = [[6, 0], [4, 0.75], [2.2, 1.45], [1, 2.05], [0.3, 2.5], [0, 2.4]]
        .map(([r, y]) => [r * BIGGER * M, y * BIGGER * M]);
    const [vx, vy] = at(VOLCANO, landTop(VOLCANO, {edge: 0, coast: 0}));
    const cones = [0, 1, 2].map((i) => {
        const body = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28, i ? 0 : Math.PI / 2,
            i ? 2 * Math.PI : Math.PI);
        return body.translate(vx + [0, 0.012, -0.01][i], vy - 0.001, FACE - i * 0.165);
    });
    nodes.volcanoes.add(plain(piece(cones, paint(COLOURS.cone, flat))), plain(mesh(shape.plate(
        [...profile.map(([r, y]) => [vx + r, vy + y]), ...profile.slice(0, -1).reverse().map(([r, y]) => [vx - r, vy + y])], 0.001,
        {at: [0, 0, FACE]}), paint(COLOURS.cone))));
    const pipe = strip(2, paint(COLOURS.magma, shine), [0, 0, 1]);
    pipe.pair(0, [vx + 0.002, vy - 0.045, FACE + 0.003], [vx - 0.002, vy - 0.045, FACE + 0.003]);
    pipe.pair(1, [vx + 0.002, vy + 2.4 * BIGGER * M, FACE + 0.003], [vx - 0.002, vy + 2.4 * BIGGER * M, FACE + 0.003]);
    const plume = plain(swarm(70, new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.puff, {rough: 1})));
    nodes.volcanoes.add(pipe, plume);

    // Earthquakes, told apart by their shapes: balls between the plates, diamonds inside the slab, cubes in the other plate's crust.
    const shocks = quakes();
    const kinds = {contact: [new THREE.IcosahedronGeometry(0.0042, 1), COLOURS.contact],
        slab: [new THREE.OctahedronGeometry(0.0062), COLOURS.deep],
        crust: [new THREE.BoxGeometry(0.0066, 0.0066, 0.0066), COLOURS.own]};
    const marks = Object.fromEntries(Object.entries(kinds).map(([where, [body, colour]]) => {
        const list = shocks.filter((q) => q.where === where);
        const made = plain(swarm(list.length, body, paint(colour, {light: true})));
        nodes.quakes.add(made);
        return [where, {list, made}];
    }));
    // The one that happens now.
    const flash = plain(mesh(new THREE.TorusGeometry(1, 0.09, 8, 40), paint(COLOURS.slips, {light: true})));
    nodes.quakes.add(flash);

    const pushes = [arrow(paint(COLOURS.arrow, {light: true}), 0.006), arrow(paint(COLOURS.arrow, {light: true}), 0.006)];
    pushes.forEach((one) => one.traverse(plain));
    nodes.motion.add(...pushes);
    pushes[0].set(at(-128, 45, 0.012), at(-78, 45, 0.012));
    const [from, to] = [inSlab(pathTo(190), 50), inSlab(pathTo(190) + 50, 50)];
    pushes[1].set(at(from.x, from.z, 0.012), at(to.x, to.z, 0.012));

    // The stand.
    parent.add(piece([shape.box(1.5, 0.05, 0.4, [0, 0.025, (FACE + BACK) / 2]),
        shape.box(0.5, 0.16, 0.2, [0, 0.12, (FACE + BACK) / 2])],
        paint(COLOURS.stand)));

    const ground = (s) => {
        along.forEach((x, i) => {
            const y = landTop(x, s);
            const foot = Math.min(CRUST, slabTop(x));
            front.pair(i, at(x, foot, 0.0004), at(x, Math.min(y, foot), 0.0004));
            top.pair(i, at(x, Math.min(y, foot)), back(x, Math.min(y, foot)));
        });
        side.pair(0, at(RIGHT, CRUST), at(RIGHT, landTop(RIGHT, s)));
        side.pair(1, back(RIGHT, CRUST), back(RIGHT, landTop(RIGHT, s)));
        // The wave starts over the edge that springs up, and runs both ways.
        const gone = s.quake * 210;
        const swell = (x) => (s.quake > 0 ? 2.6 * (1 - s.quake * 0.6) * [-1, 1].reduce((sum, w) =>
            sum + Math.exp(-Math.pow((x - 32 - w * gone) / 13, 2)) / 2, 0) : 0);
        over.forEach((x, i) => {
            const floor = x < 0 ? Math.min(0, plateTop(x)) : landTop(x, s);
            // Where the land stands out of the sea, its edge is hidden under it.
            const level = floor > -SEA - swell(x) ? -SEA - swell(x) : floor + 0.5;
            seaFront.pair(i, at(x, Math.max(floor, level), 0.0002), at(x, level, 0.0002));
            seaTop.pair(i, at(x, level), back(x, level));
        });
        seaEnd.pair(0, at(LEFT, plateTop(LEFT)), at(LEFT, -SEA));
        seaEnd.pair(1, back(LEFT, plateTop(LEFT)), back(LEFT, -SEA));
    };
    // How deep the ocean plate lies before the trench.
    const early2 = Array.from({length: 81}, (_, i) => inSlab(-160 + i * 2));
    const plateTop = (x) => {
        const i = Math.max(1, early2.findIndex((q) => q.x >= x));
        const [a, b] = [early2[i - 1], early2[i]];
        return x >= 0 ? 0 : mix(a.z, b.z, (x - a.x) / (b.x - a.x));
    };

    const inside = (s) => {
        for (let i = 0; i < count + early; i++) {
            const path = ((s.path / (way / count)) % 1 + i - early) * way / count;
            [-0.9, 0.9].forEach((off, k) => {
                const [a, b] = [inSlab(path + off, 0.4), inSlab(path + off, OCEANCRUST - 0.4)];
                const kept = a.x > LEFT && a.z < BOTTOM - 5;
                ticks.pair(i * 2 + k, ...(kept ? [at(a.x, a.z, 0.0012), at(b.x, b.z, 0.0012)] : [at(0, 0), at(0, 0)]));
            });
        }
        for (let i = 0; i < 7; i++) {
            const [a, b] = [0, OCEANCRUST].map((under) => inSlab(Math.min(way - 8, s.path) + (i - 3) * 2.4, under));
            parcel.pair(i, at(a.x, a.z, 0.002), at(b.x, b.z, 0.002));
        }
        // Water comes out of the slab wherever the parcel has passed, and rises a little into the wedge.
        const low = Math.min(118, s.parcel.z);
        for (let i = 0; i < wetdrops.instanceMatrix.count; i++) {
            const z = 65 + chance(i, 1) * 53;
            const from = inSlab(pathTo(z));
            const up = ((chance(i, 2) + s.share * 14) % 1) * 24;
            wetdrops.put(i, ...at(from.x + (chance(i, 3) - 0.5) * 3, from.z - 1.5 - up, 0.003), s.water > 0 && z <= low ? 1 : 0);
        }
        melted.forEach((q, i) => beads.put(i, ...at(q.x, q.z, 0.004), i < s.melt * melted.length ? 0.7 + 0.6 * chance(i, 4) : 0));
        // Magma rises from there to the foot of the crust and into it, and gathers in several small bodies.
        for (let i = 0; i < blobs.instanceMatrix.count; i++) {
            if (i < 22) {
                const t = (chance(i, 1) + s.share * 9) % 1;
                const seen = s.risen > 0 && t <= s.risen;
                blobs.put(i, ...at(VOLCANO + (chance(i, 2) - 0.5) * 12 * (1 - t), mix(62, CRUST - 2, t), 0.003), seen ? 0.0042 : 0);
            } else {
                const [x, z] = [VOLCANO + (chance(i, 1) - 0.5) * 30, 5 + chance(i, 2) * 24];
                const wide = 1 - z / 60;
                blobs.put(i, ...at(VOLCANO + (x - VOLCANO) * (1.3 - wide), z, 0.002),
                    i - 22 < s.stored * 24 ? 0.004 + 0.004 * chance(i, 3) : 0);
            }
        }
        nodes.water.visible = s.water > 0;
        nodes.melt.visible = s.melt > 0;
        nodes.magma.visible = s.risen > 0;
        pipe.visible = s.erupting;
        plume.visible = s.erupting;
        for (let i = 0; i < plume.instanceMatrix.count; i++) {
            const h = (chance(i, 1) + s.share * 30) % 1;
            const wide = 0.006 + h * 0.035;
            const a = chance(i, 2) * 6.283;
            plume.put(i, vx + Math.cos(a) * wide * 0.6, vy + 2.4 * BIGGER * M + h * 0.13, FACE + Math.sin(a) * wide * 0.6,
                0.006 + h * 0.016);
        }
    };

    const shaking = (s) => {
        const hit = s.quake > 0;
        Object.entries(marks).forEach(([where, {list, made}]) => list.forEach((q, i) =>
            made.put(i, ...at(q.x, q.z, 0.005), where === 'contact' && hit ? 1.7 : 1)));
        touch.material = paint(hit ? COLOURS.slips : COLOURS.locked, shine);
        const deep = marks.slab.list.reduce((best, q) => (Math.abs(q.z - s.parcel.z) < Math.abs(best.z - s.parcel.z) ? q : best));
        const now = hit ? inSlab(pathTo(26)) : deep;
        flash.visible = hit || s.deepquake;
        flash.position.set(...at(now.x, now.z, 0.008));
        const wide = hit ? 0.02 + 0.06 * s.quake : 0.03;
        flash.scale.set(wide, wide, 0.02);
    };

    const tags = {
        oceanplate: {at: [-1, 0.86, 0.2], to: at(-40, 70)},
        oceancrust: {at: [-1, 1.13, 0.2], to: at(-132, -1)},
        overplate: {at: [0.62, 1.3, 0.1], to: at(330, 20)},
        mantle: {at: [0.62, 0.6, 0.26], to: at(300, 150)},
        trench: {at: [-0.36, 1.36, 0.1], to: at(0, 0, -0.12)},
        sediment: {at: [-0.12, 1.42, 0.12], to: at(20, 0)},
        sea: {at: [-0.66, 1.28, 0.1], to: at(-90, -SEA, -0.1)},
        contact: {at: [-0.42, 0.58, 0.24], to: at(70, slabTop(70))},
        parcel: {at: [0, 0, 0.26], to: [0, 0, 0]},
        water: {at: [0.36, 0.72, 0.28], to: at(188, 96)},
        melt: {at: [0.42, 0.86, 0.28], to: at(186, 78)},
        magma: {at: [0.4, 1, 0.28], to: at(186, 22)},
        volcanoes: {at: [0.3, 1.38, 0.1], to: [vx, vy + 0.02, 0]},
        quakes: {at: [-0.08, 0.38, 0.24], to: at(250, 190)},
        motion: {at: [-1.02, 1, 0.2], to: at(-128, 45)},
    };

    return {
        nodes: nodes,
        tags: tags,
        handles: [],
        draw(state) {
            ground(state);
            inside(state);
            shaking(state);
            const {x, z} = inSlab(Math.min(way - 8, state.path), OCEANCRUST);
            tags.parcel.to = at(x, z, 0.002);
            tags.parcel.at = at(x - 24, z + 46, 0.05);
        },
        dispose: dispose,
    };
};
