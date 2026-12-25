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
 * A subduction zone: the picture. One scale in all directions; only the volcanoes, and how ground and sea move, are drawn too big.
 *
 * There are two sizes: the whole block, and the trench and the coast almost three times larger, for the earthquake.
 *
 * @module     vrroomsim_phenomena/subduction/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BOTTOM, COAST, CONTACT, CRUST, OCEANCRUST, SEA, SLAB, VOLCANO, WATER, drops, ground, inSlab, lift, measure, pathTo, quakes,
    slabTop, wave} from 'vrroomsim_phenomena/subduction/model';
import {chance, createStrips} from 'vrroomsim_phenomena/strip';

/** @var {number} Where the trench's floor is (m), and the cut face and the back (m). */
const LEVEL = 1.12;
const FACE = 0.2;
const BACK = -0.24;

/** @var {Object[]} The two sizes: metres for a km; the block's sides and foot (km). */
const VIEWS = [{m: 0.0031, left: -140, right: 400, foot: BOTTOM}, {m: 0.0085, left: -45, right: 162, foot: 72}];

/** @var {number} How deep the other plate reaches (km). A design choice. */
const PLATE = 55;

/** @var {number} How many times too big the volcanoes are. */
const BIGGER = 3;

const COLOURS = {ocean: 0x3f4a52, slab: 0x6f8088, crust: 0xc2a680, plate: 0x9a8a72, wedge: 0x8c5a44, below: 0x855646,
    sediment: 0xd9c79a, water: 0x3f86b5, land: 0x7d8a5c, seabed: 0x9c8d70, tick: 0xaeb9be, parcel: 0xf06bd6,
    locked: 0xe23b2e, slips: 0xfff176, drop: 0x7fd3ff, melt: 0xff8a1f, magma: 0xf0591e, contact: 0xffe14d,
    level: 0x0f4f86, runs: 0xeafaff,
    deep: 0xf4f6f8, own: 0x1c2126, cone: 0x6e645c, puff: 0xb3aeaa, arrow: 0xf4f6f8, stand: 0x3b4148};

/** @var {string[][]} The names at each stage: what one should look at; more at once would lie over each other. */
const NAMES = [['oceanplate', 'overplate', 'mantle', 'trench', 'sea', 'parcel'], ['water', 'parcel', 'mantle'],
    ['melt', 'water', 'parcel'], ['magma', 'melt'], ['volcanoes', 'magma'], ['quakes', 'parcel'],
    ['contact', 'push', 'heave', 'ago', 'trench'], ['contact', 'push', 'heave', 'before'], ['sea', 'before'], ['sea', 'before'],
    ['sea', 'before']];

/** @var {number[]} Where a name is that isn't said now (m): with the end of its line far below the floor. */
const AWAY = [0, -60, 0];

/** @var {string[]} The parts. */
const PARTS = ['oceanplate', 'oceancrust', 'overplate', 'mantle', 'trench', 'sediment', 'sea', 'contact', 'parcel', 'water', 'melt',
    'magma', 'volcanoes', 'quakes', 'motion', 'push', 'heave', 'ago', 'before'];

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

export const create = (THREE, {parent, kit, words = {}}) => {
    const {paint, mesh, shape, piece, swarm, arrow} = kit;
    const {strip, dispose} = createStrips(THREE);
    const nodes = Object.fromEntries(PARTS.map((id) => {
        const group = new THREE.Group();
        parent.add(group);
        return [id, group];
    }));
    const plain = (made) => {
        made.userData.plain = true;
        return made;
    };
    const flat = {both: true, rough: 0.9};
    const shine = {both: true, light: true};
    const signs = [];

    /**
     * All of it at one size.
     *
     * @param {Object} V One of VIEWS
     * @returns {Object} {show(on), draw(state) → where the names are}
     */
    const stage = (V) => {
        const {m, left, right, foot} = V;
        const g = Object.fromEntries(PARTS.map((id) => {
            const group = new THREE.Group();
            nodes[id].add(group);
            return [id, group];
        }));
        const at = (x, z, off = 0) => [(x - (left + right) / 2) * m, LEVEL - z * m, FACE + off];
        const back = (x, z) => [...at(x, z).slice(0, 2), BACK];
        const inside = (x, z) => x >= left && x <= right && z <= foot;
        const top = (x, s) => ground(x) - lift(x, s);
        const rest = {strain: 0};

        // Bodies of rock, from the cut face to the back. Nothing is left open between them.
        const rock = (outline, colour) => {
            const kept = clip(clip(clip(outline, 0, left, -1), 0, right, 1), 1, foot, 1);
            return kept.length < 3 ? [] : [plain(mesh(shape.plate(kept.map(([x, z]) => at(x, z).slice(0, 2)), FACE - BACK,
                {at: [0, 0, BACK]}), paint(colour, {rough: 0.95})))];
        };
        const line = (from, to, under, steps = 90) => Array.from({length: steps + 1}, (_, i) =>
            inSlab(mix(from, to, i / steps), under)).map((q) => [q.x, q.z]);
        const [start, end] = [-160, pathTo(BOTTOM) + 160];
        const layer = (from, to) => [...line(start, end, from, 180), ...line(start, end, to, 180).reverse()];
        const above = (from, to) => Array.from({length: 61}, (_, i) => inSlab(mix(pathTo(from), pathTo(to), i / 60)))
            .map((q) => [q.x, q.z]);
        g.oceancrust.add(...rock(layer(0, OCEANCRUST), COLOURS.ocean));
        g.oceanplate.add(...rock(layer(OCEANCRUST, SLAB), COLOURS.slab));
        g.mantle.add(...rock([...above(PLATE, BOTTOM), [500, BOTTOM], [500, PLATE]], COLOURS.wedge),
            ...rock([...line(start, end, SLAB), [-200, end], [-200, SLAB]], COLOURS.below));
        g.overplate.add(...rock([...above(CRUST, PLATE), [500, PLATE], [500, CRUST]], COLOURS.plate));

        // The other plate's crust: its top moves in the earthquake.
        const steps = 110;
        const along = Array.from({length: steps}, (_, i) => right * Math.pow(i / (steps - 1), 1.35));
        const face = strip(steps, paint(COLOURS.crust, flat), [0, 0, 1]);
        const cover = strip(steps, paint(0xffffff, Object.assign({vertex: true}, flat)), [0, 1, 0]);
        const side = strip(2, paint(COLOURS.crust, flat), [1, 0, 0]);
        g.overplate.add(face, cover, side);
        const [green, bed] = [new THREE.Color(COLOURS.land), new THREE.Color(COLOURS.seabed)];
        along.forEach((x, i) => cover.tint(i, x < COAST ? bed : green));

        // The sea: its front, and its top with the wave.
        const waves = 160;
        const over = Array.from({length: waves}, (_, i) => mix(left, Math.min(right, COAST + 8), i / (waves - 1)));
        const wet = {clear: 0.45, rough: 0.2, both: true};
        const seaFront = strip(waves, paint(COLOURS.water, wet), [0, 0, 1]);
        const seaTop = strip(waves, paint(COLOURS.water, wet), [0, 1, 0]);
        const seaEnd = strip(2, paint(COLOURS.water, wet), [-1, 0, 0]);
        // The sea's level at the cut, as a line: so one sees the wave.
        const seaLine = strip(waves, paint(COLOURS.level, shine), [0, 0, 1]);
        g.sea.add(seaFront, seaTop, seaEnd, seaLine);
        // The bottom of the trench as a line across the block, and a thin wedge of scraped-off sediment.
        g.trench.add(plain(mesh(shape.box(0.007, 0.004, FACE - BACK, [at(0, 0)[0], LEVEL + 0.002, (FACE + BACK) / 2]),
            paint(COLOURS.own))));
        const heap = strip(15, paint(COLOURS.sediment, flat), [0, 0, 1]);
        g.sediment.add(heap);
        // Where the ground was, as a dashed line: when the plates locked, and just before the slip.
        const ghost = (node) => {
            const made = strip(steps, paint(COLOURS.arrow, shine), [0, 0, 1], 3);
            node.add(made);
            return (strain) => along.forEach((x, i) => {
                const y = top(x, {strain: strain});
                made.pair(i, at(x, y, 0.004), at(x, y - 0.0032 / m, 0.004));
            });
        };
        const [ago, before] = [ghost(g.ago), ghost(g.before)];
        ago(0);

        // Marks on the sinking crust, evenly spaced along the whole way, so that one sees it move; and the parcel one follows.
        const way = pathTo(BOTTOM);
        const count = Math.round(way / 45);
        const early = Math.ceil(160 / (way / count));
        const ticks = strip((count + early) * 2, paint(COLOURS.tick, shine), [0, 0, 1], 2);
        g.oceancrust.add(ticks);
        const parcel = strip(7, paint(COLOURS.parcel, shine), [0, 0, 1]);
        g.parcel.add(parcel);

        // The contact between the plates: it locks down to 40 km, and less and less down to where that ends.
        const touch = strip(40, paint(0xffffff, Object.assign({vertex: true}, shine)), [0, 0, 1]);
        const locks = Array.from({length: 40}, (_, i) => pathTo(CONTACT) * i / 39);
        locks.forEach((path, i) => {
            const [a, b] = [inSlab(path, 0.9), inSlab(path, -1.1)];
            touch.pair(i, at(a.x, a.z, 0.003), at(b.x, b.z, 0.003));
        });
        g.contact.add(touch);

        // Water, melt and magma: small bodies in the rock, never a stream or a pool.
        const wetdrops = plain(swarm(110, new THREE.OctahedronGeometry(0.0034), paint(COLOURS.drop, {light: true})));
        g.water.add(wetdrops);
        const melted = drops();
        const beads = plain(swarm(melted.length, new THREE.IcosahedronGeometry(0.0042, 1), paint(COLOURS.melt, {light: true})));
        g.melt.add(beads);
        const blobs = plain(swarm(46, new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.magma, {light: true})));
        g.magma.add(blobs);

        // The volcanoes: a line of them, parallel to the trench; the first is cut open. They stand beyond the near view.
        const profile = [[6, 0], [4, 0.75], [2.2, 1.45], [1, 2.05], [0.3, 2.5], [0, 2.4]]
            .map(([r, y]) => [r * BIGGER * m, y * BIGGER * m]);
        const [vx, vy] = at(VOLCANO, top(VOLCANO, rest));
        const pipe = strip(2, paint(COLOURS.magma, shine), [0, 0, 1]);
        const plume = plain(swarm(70, new THREE.IcosahedronGeometry(1, 1), paint(COLOURS.puff, {rough: 1})));
        if (VOLCANO < right) {
            const cones = [0, 1, 2].map((i) => {
                const body = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 28, i ? 0 : Math.PI / 2,
                    i ? 2 * Math.PI : Math.PI);
                return body.translate(vx + [0, 0.012, -0.01][i], vy - 0.001, FACE - i * 0.165);
            });
            g.volcanoes.add(plain(piece(cones, paint(COLOURS.cone, flat))), plain(mesh(shape.plate([...profile.map(([r, y]) =>
                [vx + r, vy + y]), ...profile.slice(0, -1).reverse().map(([r, y]) => [vx - r, vy + y])], 0.001,
            {at: [0, 0, FACE]}), paint(COLOURS.cone))), pipe, plume);
            const tip = vy + 2.4 * BIGGER * m;
            pipe.pair(0, [vx + 0.002, vy - 0.045, FACE + 0.003], [vx - 0.002, vy - 0.045, FACE + 0.003]);
            pipe.pair(1, [vx + 0.002, tip, FACE + 0.003], [vx - 0.002, tip, FACE + 0.003]);
        }

        // Earthquakes told apart by shape: balls between the plates, diamonds inside the slab, cubes in the other plate's crust.
        const shocks = quakes().filter((q) => inside(q.x, q.z));
        const kinds = {contact: [new THREE.IcosahedronGeometry(0.0042, 1), COLOURS.contact],
            slab: [new THREE.OctahedronGeometry(0.0062), COLOURS.deep],
            crust: [new THREE.BoxGeometry(0.0066, 0.0066, 0.0066), COLOURS.own]};
        const marks = Object.fromEntries(Object.entries(kinds).map(([where, [body, colour]]) => {
            const list = shocks.filter((q) => q.where === where);
            const made = plain(swarm(list.length, body, paint(colour, {light: true})));
            g.quakes.add(made);
            return [where, {list, made}];
        }));
        // The one that happens now.
        const flash = plain(mesh(new THREE.TorusGeometry(1, 0.09, 8, 40), paint(COLOURS.slips, {light: true})));
        g.quakes.add(flash);

        const white = paint(COLOURS.arrow, {light: true});
        const [first, second, push] = [0, 1, 2].map(() => arrow(white, 0.006));
        [first, second, push].forEach((one) => one.traverse(plain));
        const long = 0.15 / m;
        const deep = m > 0.005 ? 6 : pathTo(190);
        g.motion.add(first, second);
        first.set(at(left + 0.04 / m, 45, 0.012), at(left + 0.04 / m + long, 45, 0.012));
        const [from, to] = [inSlab(deep, 45), inSlab(deep + long, 45)];
        second.set(at(from.x, from.z, 0.012), at(to.x, to.z, 0.012));
        g.push.add(push);
        // Up or down, at the edge and at the coast: in the rock under the ground. How long they are means nothing.
        const upright = [['edge', 36, -1], ['coast', 150, 1]].map(([id, x, way]) => {
            const one = arrow(white, 0.006);
            one.traverse(plain);
            one.userData.at = id;
            g.heave.add(one);
            return {one, x, way};
        });
        const tall = Math.min(0.055, 9.5 * m);

        // What is drawn too big has to say so.
        const sign = words.heave ? kit.plate(words.heave) : null;
        if (sign) {
            sign.userData.plain = true;
            sign.position.set(0, LEVEL + SEA * m + 0.34, BACK);
            parent.add(sign);
            signs.push(sign);
        }

        // The stand.
        const under = LEVEL - foot * m;
        const stand = piece([shape.box(1.5, 0.05, 0.4, [0, 0.025, (FACE + BACK) / 2]),
            shape.box(0.5, under - 0.04, 0.2, [0, under / 2 + 0.015, (FACE + BACK) / 2])], paint(COLOURS.stand));
        parent.add(stand);

        const surface = (s) => {
            along.forEach((x, i) => {
                const below = Math.min(CRUST, slabTop(x));
                const y = Math.min(top(x, s), below);
                face.pair(i, at(x, below, 0.0004), at(x, y, 0.0004));
                cover.pair(i, at(x, y), back(x, y));
            });
            side.pair(0, at(right, CRUST), at(right, top(right, s)));
            side.pair(1, back(right, CRUST), back(right, top(right, s)));
            for (let i = 0; i < 15; i++) {
                const x = i + 0.5;
                const y = Math.min(top(x, s), slabTop(x));
                heap.pair(i, at(x, y + Math.min(2 * Math.sin(Math.PI * i / 14), slabTop(x) - y), 0.0016), at(x, y, 0.0016));
            }
            over.forEach((x, i) => {
                const floor = x < 0 ? Math.min(0, slabTop(x)) : top(x, s);
                const sea = -SEA - (s.minutes === null ? 0 : wave(x, s.minutes, s.sprung));
                // Where the land stands out of the sea, its edge is hidden under it.
                const level = floor > sea ? sea : floor + 0.5;
                seaFront.pair(i, at(x, Math.max(floor, level), 0.0002), at(x, level, 0.0002));
                seaTop.pair(i, at(x, level), back(x, level));
                const [line, thick] = [Math.min(floor, sea), floor > sea ? (s.minutes === null ? 0.004 : 0.007) / m : 0];
                seaLine.pair(i, at(x, line, 0.003), at(x, line + thick, 0.003));
            });
            // Light while the wave runs: then it is what one should look at.
            seaLine.material.color.set(s.minutes === null ? COLOURS.level : COLOURS.runs);
            seaEnd.pair(0, at(left, Math.min(0, slabTop(left))), at(left, -SEA));
            seaEnd.pair(1, back(left, Math.min(0, slabTop(left))), back(left, -SEA));
            g.before.visible = s.minutes !== null;
            g.ago.visible = s.quake && s.minutes === null;
            if (g.before.visible) {
                before(s.sprung);
            }
            g.heave.visible = s.quake && (s.minutes === null || s.slipping);
            upright.forEach(({one, x, way}) => {
                one.userData.way = s.slipping ? -way : way;
                const high = top(x, s) + 0.008 / m;
                const span = [high + tall / m, high].map((y) => at(x, y, 0.014));
                one.set(...(one.userData.way > 0 ? span : span.reverse()));
            });
            g.push.visible = s.quake && (s.minutes === null || s.slipping);
            // Pushed landwards while the plates are locked, back towards the trench in the slip.
            const ends = [58, 58 + long * 0.55].map((x) => at(x, 7, 0.014));
            push.set(...(s.slipping ? ends.reverse() : ends));
        };

        const plate = (s) => {
            for (let i = 0; i < count + early; i++) {
                const path = ((s.path / (way / count)) % 1 + i - early) * way / count;
                const kept = [-0.9, 0.9].every((off) => [0.4, OCEANCRUST - 0.4].every((deeper) => {
                    const {x, z} = inSlab(path + off, deeper);
                    return inside(x, z + 5);
                }));
                [-0.9, 0.9].forEach((off, k) => {
                    const [a, b] = [inSlab(path + off, 0.4), inSlab(path + off, OCEANCRUST - 0.4)];
                    ticks.pair(i * 2 + k, ...(kept ? [at(a.x, a.z, 0.0012), at(b.x, b.z, 0.0012)] : [at(0, 0), at(0, 0)]));
                });
            }
            for (let i = 0; i < 7; i++) {
                const [a, b] = [0, OCEANCRUST].map((q) => inSlab(Math.min(way - 8, s.path) + (i - 3) * 2.4, q));
                parcel.pair(i, at(a.x, a.z, 0.002), at(b.x, b.z, 0.002));
            }
            g.parcel.visible = !s.quake;
        };

        const melting = (s) => {
            // Water comes out of the plate where the parcel has passed. Under the hot rock it crosses to the melt; where the rock
            // is cold, nearer to the trench, it only goes a little way.
            const low = mix(...WATER, s.water);
            for (let i = 0; i < wetdrops.instanceMatrix.count; i++) {
                const z = mix(...WATER, chance(i, 1));
                const {x} = inSlab(pathTo(z));
                const high = x > 184 ? z - (60 + (x - 185) * 65 / 55) - 9 : 16;
                const up = (chance(i, 2) + s.seconds * 0.12) % 1 * high;
                // What doesn't reach the melt gets less on the second half of its way, and none is left in the end.
                wetdrops.put(i, ...at(x, z - 1.5 - up, 0.003),
                    // eslint-disable-next-line no-nested-ternary
                    s.water > 0 && z <= low && inside(x, z) ? (x > 184 ? 1 : Math.min(1, 2 - 2 * up / high)) : 0);
            }
            melted.forEach((q, i) => beads.put(i, ...at(q.x, q.z, 0.004),
                i < s.melt * melted.length && inside(q.x, q.z) ? 0.7 + 0.6 * chance(i, 4) : 0));
            // Magma rises to the foot of the crust and into it, and gathers in several small bodies.
            for (let i = 0; i < blobs.instanceMatrix.count; i++) {
                if (i < 18) {
                    const t = (chance(i, 1) + s.seconds * 0.15) % 1;
                    blobs.put(i, ...at(VOLCANO + (chance(i, 2) - 0.5) * 7, mix(40, CRUST - 4, t), 0.005),
                        s.risen > 0 && t <= s.risen && VOLCANO < right ? 0.0042 : 0);
                } else {
                    const [x, z] = [(chance(i, 1) - 0.5) * 30, 5 + chance(i, 2) * 24];
                    blobs.put(i, ...at(VOLCANO + x * (0.3 + z / 60), z, 0.002),
                        i - 18 < s.stored * 28 && VOLCANO < right ? 0.004 + 0.004 * chance(i, 3) : 0);
                }
            }
            g.water.visible = s.water > 0;
            g.melt.visible = s.melt > 0;
            g.magma.visible = s.risen > 0;
            pipe.visible = s.erupting;
            plume.visible = s.erupting;
            for (let i = 0; i < plume.instanceMatrix.count; i++) {
                const h = (chance(i, 1) + s.seconds * 0.5) % 1;
                const broad = 0.006 + h * 0.035;
                const a = chance(i, 2) * 6.283;
                plume.put(i, vx + Math.cos(a) * broad * 0.6, vy + 2.4 * BIGGER * m + h * 0.13, FACE + Math.sin(a) * broad * 0.6,
                    0.006 + h * 0.016);
            }
        };

        const shaking = (s) => {
            Object.entries(marks).forEach(([where, {list, made}]) => list.forEach((q, i) =>
                made.put(i, ...at(q.x, q.z, 0.005), where === 'contact' && s.slipping ? 1.7 : 1)));
            const [full, none] = [new THREE.Color(s.slipping ? COLOURS.slips : COLOURS.locked), new THREE.Color(COLOURS.plate)];
            locks.forEach((path, i) => touch.tint(i, full.clone().lerp(none, Math.min(1, Math.max(0, inSlab(path).z - 40) / 20))));
            const off = (q) => Math.abs(q.z - s.parcel.z);
            const below = marks.slab.list.reduce((best, q) => (off(q) < off(best) ? q : best));
            const now = s.quake ? inSlab(pathTo(26)) : below;
            flash.visible = s.slipping || s.inside;
            flash.position.set(...at(now.x, now.z, 0.008));
            const wide = s.quake ? 0.02 + 0.03 * (s.minutes || 0) : 0.03;
            flash.scale.set(wide, wide, 0.02);
        };

        // Where the names hang and where their lines end (m).
        const names = (s) => { // eslint-disable-line complexity
            const by = (to2, x, y, z = 0.08) => ({to: to2, at: [to2[0] + x, to2[1] + y, to2[2] + z]});
            const near = m > 0.005;
            const {x, z} = inSlab(Math.min(way - 8, s.path), OCEANCRUST);
            const swell = near ? 60 : 30;
            return {
                oceanplate: by(at(left + 60, 70), 0, -0.14),
                overplate: by(at(320, CRUST), 0, 0.2),
                mantle: by(at(300, 170), 0, -0.1),
                trench: by(at(0, 0, near ? 0 : -0.1), near ? 0.08 : -0.12, near ? 0.32 : 0.3, 0),
                sea: by(at(s.quake && s.minutes !== null ? swell : (left - 20) / 2, -SEA, -0.1), s.quake ? 0.12 : -0.1, 0.18, 0),
                contact: by(at(near ? 88 : 70, slabTop(near ? 88 : 70)), -0.21, near ? -0.2 : -0.32),
                push: by(at(near ? 66 : 84, 7, 0.014), 0.36, near ? -0.08 : -0.1),
                before: by(at(42, top(42, {strain: s.sprung}), 0.004), near ? -0.3 : -0.42, near ? 0.24 : 0.14, 0.02),
                ago: by(at(near ? 75 : 150, top(near ? 75 : 150, rest), 0.004), near ? 0.12 : 0.2, near ? 0.22 : 0.26, 0.02),
                heave: by(at(150, top(150, s) + 0.03 / m, 0.014), near ? 0.12 : 0.34, near ? -0.2 : 0.06, 0.05),
                parcel: by(at(x, z, 0.002), -0.1, -0.12, 0.05),
                water: by(at(174, 80), -0.3, -0.2),
                melt: by(at(205, 84), 0.3, 0.02),
                magma: by(at(190, 20), 0.34, 0.06),
                volcanoes: by([vx, vy + 0.015, FACE], 0.3, 0.16, 0),
                quakes: by(at(262, 200), 0.24, 0.1),
            };
        };

        return {
            show(on, s) {
                Object.values(g).concat(stand).forEach((group) => {
                    group.visible = on;
                });
                if (sign) {
                    sign.visible = on && s.quake;
                }
            },
            draw(s) {
                surface(s);
                plate(s);
                melting(s);
                shaking(s);
                return names(s);
            },
        };
    };

    const stages = VIEWS.map(stage);
    const all = [...new Set(NAMES.flat())];
    const tags = Object.fromEntries(all.map((id) => [id, {at: [0, 1, 0], to: [0, 1, 0]}]));

    return {
        nodes: nodes,
        tags: tags,
        handles: [],
        draw(state, v) {
            stages.forEach((one, i) => one.show(i === state.view, state));
            const places = stages[state.view].draw(state);
            const said = NAMES[measure(state, v).stage];
            all.forEach((id) => ['at', 'to'].forEach((end) =>
                tags[id][end].splice(0, 3, ...(said.includes(id) ? places[id][end] : AWAY))));
        },
        dispose() {
            signs.forEach((one) => {
                one.material.map.dispose();
                one.material.dispose();
            });
            dispose();
        },
    };
};
