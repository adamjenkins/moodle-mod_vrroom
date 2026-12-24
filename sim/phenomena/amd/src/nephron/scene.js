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
 * The picture of a nephron: its tubule from the filter to the papilla, the blood beside it, and what leaves on the way.
 *
 * @module     vrroomsim_phenomena/nephron/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {BLOOD, PARTS, THICK, drops, fluid, place, surroundings} from 'vrroomsim_phenomena/nephron/model';

/** Where cortex and medulla meet, and metres for the whole depth of the medulla. */
const BORDER = 1.12;
const DEEP = 0.97;

/** The glomerulus: its middle; its radius and the capsule's (m). */
const TUFT = [0, 1.2946, 0];
const BALL = 0.095;
const CAPSULE = 0.13;

/** Metres for a micrometre across; the tubule's inner diameters in micrometres, and how thick its wall is drawn. */
const WIDE = 0.0011;
const INNER = {pct: 37, descending: 26, ascending: 26, dct: 20, connecting: 24, duct: 47};
const WALL = {pct: 0.008, descending: 0.003, ascending: 0.007, dct: 0.007, connecting: 0.007, duct: 0.008};
const VESSEL = 0.011;

/** Sides of the fluid's thread. */
const CORE = 12;

/** The middles of the loop and of the vasa recta's loop, and half their widths (m). */
const LOOP = [0.019, 0.139];
const RECTA = [0.32, 0.05];
const DUCT = 0.52;

/** How many of each are drawn. */
const COUNT = {beads: 40, cells: 36, salt: 52, glucose: 16, filtrate: 30, channels: 48, crossing: 12};

/** The blood's colour where it comes, and in the vein. */
const RED = 0xc8323a;
const VIOLET = 0x6d4a9c;

/** The colours of the least and of the most concentrated, and between. */
const AMBER = [[50, 0xfffce8], [100, 0xfff0a0], [300, 0xf6cf55], [700, 0xd98a1f], [1200, 0x7d3c0c]];

const part = (x) => x - Math.floor(x);

/**
 * Where along a part one of the steps of its tube is: closer together at a loop's bottom, so that it is round.
 *
 * @param {string} id
 * @param {number} t 0 to 1, in even steps.
 * @returns {number} 0 to 1
 */
export const step = (id, t) => {
    if (['descending', 'vasadown'].includes(id)) {
        return Math.sin(t * Math.PI / 2);
    }
    return ['ascending', 'vasaup'].includes(id) ? 1 - Math.cos(t * Math.PI / 2) : t;
};

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['cortex', 'medulla', 'capsule', 'pct', 'descending', 'ascending', 'macula', 'dct',
        'connecting',
        'duct', 'channels', 'fluid', 'afferent', 'glomerulus', 'efferent', 'peritubular', 'vasa', 'vein', 'water', 'salt',
        'glucose'].map((id) => {
        const made = new THREE.Group();
        parent.add(made);
        return [id, made];
    }));
    const high = (depth) => BORDER - DEEP * depth;
    const point = (x, y, z = 0) => new THREE.Vector3(x, y, z);
    const amber = AMBER.map(([at, colour]) => [at, new THREE.Color(colour)]);
    const tint = (value, into) => {
        const osmolarity = Math.min(Math.max(value, 50), 1200);
        const i = Math.max(1, amber.findIndex(([at]) => osmolarity <= at + 1e-9));
        const [[from, a], [to, b]] = [amber[i - 1], amber[i]];
        return into.lerpColors(a, b, Math.max(0, (osmolarity - from) / (to - from)));
    };

    // The ways of the fluid and of the blood, each part as a function from 0 to 1.
    const curve = (list) => {
        const line = new THREE.CatmullRomCurve3(list.map((one) => point(...one)));
        const spots = line.getSpacedPoints(160);
        return (k) => {
            const at = Math.min(Math.max(k, 0), 1) * 160;
            const i = Math.min(159, Math.floor(at));
            return spots[i].clone().lerp(spots[i + 1], at - i);
        };
    };
    // Down one side of a loop and up the other: at the depth the model says, round at the bottom.
    const limb = ([middle, half], side, from, to, z = 0) => (k) => {
        const depth = from + (to - from) * Math.min(Math.max(k, 0), 1);
        const over = Math.max(0, depth - 1 + half / DEEP) * DEEP / half;
        return point(middle + side * half * Math.sqrt(Math.max(0, 1 - over * over)), high(depth), z);
    };
    const [x0, y0] = TUFT;
    const coil = Array.from({length: 41}, (_, i) => {
        const t = i / 40;
        const angle = t * 2 * Math.PI * 4.5;
        return [-0.33 + 0.1 * Math.cos(angle) * (1 + 0.25 * Math.sin(7 * t)), 1.5 - 0.24 * t + 0.022 * Math.sin(angle * 1.6),
            0.085 * Math.sin(angle)];
    });
    const turns = Array.from({length: 17}, (_, i) => {
        const t = i / 16;
        const angle = Math.PI + t * 2 * Math.PI * 2;
        return [0.3 + 0.055 * Math.cos(angle) + 0.03 * t, 1.48 + 0.08 * t, 0.06 + 0.05 * Math.sin(angle)];
    });
    const fibre = (n) => {
        // Round the ball in loops, from where the blood comes in to where it goes out.
        const a = n * 2.4;
        return [x0 + BALL * 0.82 * Math.cos(a) * Math.cos(n * 1.13), y0 + BALL * 0.82 * Math.sin(n * 1.13 + 0.6),
            BALL * 0.82 * Math.sin(a)
            * Math.cos(n * 1.13)];
    };
    // Both arterioles pass the macula densa and touch it.
    const [comes, goes] = [[x0 + 0.112, y0 + 0.036, 0], [x0 + 0.112, y0 - 0.036, 0]];
    const ways = {
        capsule: curve([[x0 - 0.05, y0 + 0.05, 0.085], [x0 - 0.1, y0 + 0.04, 0.05], [x0 - CAPSULE, y0 + 0.02, 0]]),
        pct: curve([[x0 - CAPSULE, y0 + 0.02, 0], [-0.18, 1.4, 0], ...coil, [-0.27, 1.19, 0], [LOOP[0] - LOOP[1] - 0.03, 1.165, 0],
            [LOOP[0] - LOOP[1], BORDER, 0]]),
        descending: limb(LOOP, -1, 0, 1),
        ascending: limb(LOOP, 1, 1, -0.18),
        dct: curve([[LOOP[0] + LOOP[1], high(-0.18), 0], [0.165, 1.39, 0.01], [0.19, 1.46, 0.03],
            ...turns, [0.4, high(-0.45), 0.02]]),
        connecting: curve([[0.4, high(-0.45), 0.02], [0.44, 1.585, 0], [0.49, 1.56, 0], [DUCT, high(-0.4), 0]]),
        duct: (k) => point(DUCT, high(-0.4 + 1.4 * Math.min(Math.max(k, 0), 1))),
        afferent: curve([[0.1, 1.8, -0.1], [0.1, 1.6, -0.1], [0.12, 1.42, -0.07],
            [0.137, y0 + 0.045, -0.014], comes]),
        glomerulus: curve([comes, ...Array.from({length: 22}, (_, i) => fibre(i + 1)), goes]),
        efferent: curve([goes, [0.132, y0 - 0.052, -0.03], [0.165, 1.2, -0.068],
            [0.215, 1.165, -0.08], [RECTA[0] - RECTA[1], BORDER, -0.06]]),
        vasadown: limb(RECTA, -1, 0, 1, -0.06),
        vasaup: limb(RECTA, 1, 1, 0, -0.06),
        vein: curve([[RECTA[0] + RECTA[1], BORDER, -0.06], [0.385, 1.3, -0.12], [0.4, 1.6, -0.14], [0.4, 1.8, -0.14]]),
    };
    const line = (id, count) => Array.from({length: count + 1}, (_, i) => ways[id](step(id, i / count)).toArray());

    // Cortex and medulla behind it all, in the colours of what is around the tubules: the same scale as the fluid's.
    const slab = (from, to, sides, steps) => {
        const made = new THREE.PlaneGeometry(1, 1, 1, steps);
        const spots = made.attributes.position;
        made.userData.depths = Array.from({length: spots.count}, (_, i) => to + (from - to) * (spots.getY(i) + 0.5));
        made.userData.depths.forEach((depth, i) => {
            const [left, right] = sides(Math.max(0, depth));
            spots.setXYZ(i, left + (right - left) * (spots.getX(i) + 0.5), high(depth), -0.24);
        });
        made.setAttribute('color', new THREE.BufferAttribute(new Float32Array(spots.count * 3), 3));
        return made;
    };
    // Materials that the kit doesn't make.
    const own = [];
    const coloured = (settings) => {
        own.push(new THREE.MeshStandardMaterial(Object.assign({vertexColors: true, roughness: 0.8}, settings)));
        return own.at(-1);
    };
    const behind = coloured({side: THREE.DoubleSide});
    // The papilla is narrower on the left: the duct ends inside it.
    const grounds = [slab(-0.72, 0, () => [-0.63, 0.73], 1), slab(0, 1.12, (d) => [-0.63 + 0.25 * d, 0.73 - 0.07 * d], 24)];
    const paintGround = (adh) => {
        const colour = new THREE.Color();
        grounds.forEach((made) => {
            const {color} = made.attributes;
            // Below the tip as at the tip.
            made.userData.depths.forEach((d, i) => tint(surroundings(Math.min(1, d), adh), colour).toArray(color.array, i * 3));
            color.needsUpdate = true;
        });
    };
    nodes.cortex.add(kit.mesh(grounds[0], behind));
    nodes.medulla.add(kit.mesh(grounds[1], behind),
        kit.piece([shape.box(1.36, 0.006, 0.006, [0.05, BORDER, -0.235])], kit.paint(0x33404b)));

    // A tube along a way, each ring of points at its place; r: its radius there. Its points are in rows of sides + 1.
    const sweep = (id, r, count, sides) => {
        const [positions, normals, index] = [[], [], []];
        const side = new THREE.Vector3();
        const other = new THREE.Vector3();
        const out = new THREE.Vector3();
        for (let i = 0; i <= count; i++) {
            const k = step(id, i / count);
            const at = ways[id](k);
            const along = ways[id](k + 0.004).sub(ways[id](k - 0.004)).normalize();
            if (!i) {
                side.set(Math.abs(along.x) < 0.7 ? 1 : 0, Math.abs(along.x) < 0.7 ? 0 : 1, 0);
            }
            side.addScaledVector(along, -side.dot(along)).normalize();
            other.crossVectors(along, side);
            for (let j = 0; j <= sides; j++) {
                const angle = 2 * Math.PI * j / sides;
                out.copy(side).multiplyScalar(Math.cos(angle)).addScaledVector(other, Math.sin(angle));
                normals.push(out.x, out.y, out.z);
                positions.push(at.x + out.x * r(k), at.y + out.y * r(k), at.z + out.z * r(k));
                if (i && j) {
                    const [a, b] = [(i - 1) * (sides + 1) + j - 1, i * (sides + 1) + j - 1];
                    index.push(a, a + 1, b, b, a + 1, b + 1);
                }
            }
        }
        const made = new THREE.BufferGeometry();
        made.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        made.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
        made.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(positions.length / 3 * 2), 2));
        made.setIndex(index);
        return made;
    };

    // The tubule: its wall is open towards whoever looks (only its far side is drawn), so nothing lies over the fluid's colour.
    const wall = new THREE.MeshStandardMaterial({color: 0xf1e3dc, roughness: 0.7, side: THREE.BackSide});
    own.push(wall);
    const inner = (id) => INNER[id] / 2 * WIDE;
    const steps = {pct: 150, descending: 60, ascending: 60, dct: 60, connecting: 14, duct: 40};
    // In the ascending limb thin at the bottom, thick from the border of the outer medulla on.
    const {from: deep, to: top} = PARTS.find((one) => one.id === 'ascending');
    const thickness = (id, k) => (id === 'ascending' && deep + (top - deep) * k > THICK ? WALL.descending : WALL[id]);
    Object.keys(INNER).forEach((id) => {
        nodes[id].add(kit.mesh(sweep(id, (k) => inner(id) + thickness(id, k), steps[id], 14), wall));
    });
    nodes.capsule.add(kit.mesh(shape.ball(CAPSULE, TUFT, 32), kit.paint(0xe8d9cf, {clear: 0.26})));
    const ids = Object.keys(INNER);
    const cores = ids.map((id) => sweep(id, () => inner(id), steps[id], CORE));
    const drawn = {list: null, adh: null};
    const core = kit.mesh(cores[0], coloured({roughness: 0.5}));
    // One drawn piece: each point keeps its part and how far along it is.
    const spots = [];
    const [positions, normals, index] = [[], [], []];
    cores.forEach((one, n) => {
        const first = positions.length / 3;
        positions.push(...one.attributes.position.array);
        normals.push(...one.attributes.normal.array);
        index.push(...Array.from(one.index.array, (i) => i + first));
        for (let i = 0; i < one.attributes.position.count; i++) {
            spots.push([ids[n], step(ids[n], Math.floor(i / (CORE + 1)) / steps[ids[n]])]);
        }
    });
    const joined = new THREE.BufferGeometry();
    joined.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    joined.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    joined.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(positions.length), 3));
    joined.setIndex(index);
    core.geometry = kit.mesh(joined, core.material).geometry;
    nodes.fluid.add(core);
    const paintFluid = (adh) => {
        const colour = new THREE.Color();
        const {color} = joined.attributes;
        spots.forEach(([id, k], i) => {
            const n = PARTS.findIndex((one) => one.id === id);
            const {from, to} = PARTS[n];
            const here = {id, index: n, k, depth: from + (to - from) * k};
            tint(fluid(here, adh).osmolarity, colour).toArray(color.array, i * 3);
        });
        color.needsUpdate = true;
    };

    // What the colours mean: a scale with its numbers, clear of the medulla, so that no number is read as that place's.
    const scale = new THREE.PlaneGeometry(0.035, 0.44, 1, 22);
    const marks = scale.attributes.position;
    const shades = new Float32Array(marks.count * 3);
    for (let i = 0; i < marks.count; i++) {
        tint(1200 - (marks.getY(i) / 0.44 + 0.5) * 1150, new THREE.Color()).toArray(shades, i * 3);
        marks.setXYZ(i, marks.getX(i) + 0.785, marks.getY(i) + 0.5, 0);
    }
    scale.setAttribute('color', new THREE.BufferAttribute(shades, 3));
    const legend = kit.mesh(scale, behind);
    legend.userData.plain = true;
    nodes.fluid.add(legend);
    [[50, 0.72, 0.89], [300, 0.624, 0.89], [1200, 0.28, 0.89]].forEach(([value, y, x]) => {
        const text = kit.plate(`${value} mOsm/L`);
        if (text) {
            text.scale.multiplyScalar(0.7);
            text.position.set(x, y, 0);
            nodes.fluid.add(text);
        }
    });

    // The flow: beads that go with the fluid, and the bright ball round what is followed.
    // Arrow heads before the thread, on the side of whoever looks; none in the capsule.
    const beads = kit.swarm(COUNT.beads, shape.rod(0.8, 2.4, null, null, {top: 0, sides: 14}), kit.paint(0xe3c4ff, {light: true}));
    const [up, ahead, facing] = [point(0, 1), point(0, 0), new THREE.Quaternion()];
    const [pose, size] = [new THREE.Matrix4(), point(0, 0)];
    const mark = kit.mesh(shape.ball(0.036, null, 20), kit.paint(0xffffff, {clear: 0.42, light: true}));
    mark.userData.plain = true;
    nodes.fluid.add(beads, mark);

    // The macula densa: a thicker patch of the wall, towards the glomerulus.
    nodes.macula.add(kit.mesh(shape.ball(1, null, 14).scale(0.01, 0.034, 0.02).translate(LOOP[0] + LOOP[1] - 0.021, y0, 0),
        kit.paint(0x1f8f7f)));

    // The blood's vessels.
    const red = kit.paint(RED, {clear: 0.5});
    const vessel = (id, r = VESSEL, count = 24) => shape.tube(line(id, count), r, {sides: 8, steps: count});
    nodes.afferent.add(kit.mesh(vessel('afferent'), red));
    nodes.efferent.add(kit.mesh(vessel('efferent'), red));
    nodes.glomerulus.add(kit.mesh(vessel('glomerulus', 0.006, 190), kit.paint(RED)));
    // Along the vasa recta the blood changes little by little, from red to the vein's colour.
    const [first, last, between] = [new THREE.Color(RED), new THREE.Color(VIOLET), new THREE.Color()];
    const recta = ['vasadown', 'vasaup'].map((id, n) => {
        const made = vessel(id, 0.008, 50);
        const {count} = made.attributes.position;
        const colours = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            between.lerpColors(first, last, (n + Math.floor(i / 9) / 50) / 2).toArray(colours, i * 3);
        }
        made.setAttribute('color', new THREE.BufferAttribute(colours, 3));
        return kit.mesh(made, coloured({roughness: 0.6, transparent: true, opacity: 0.6, depthWrite: false}));
    });
    nodes.vasa.add(...recta);
    nodes.vein.add(kit.mesh(vessel('vein'), kit.paint(VIOLET, {clear: 0.5})));
    // The capillaries round the coils: from the efferent arteriole, behind and between the turns, on to the vein.
    const fine = (list) => shape.tube(list, 0.005, {sides: 6, steps: list.length * 6});
    nodes.peritubular.add(kit.piece([
        fine([[0.165, 1.2, -0.06], [0, 1.19, -0.16], [-0.22, 1.22, -0.14], [-0.45, 1.3, -0.08], [-0.47, 1.42, 0.02],
            [-0.33, 1.56, -0.05],
            [-0.12, 1.65, -0.13], [0.2, 1.68, -0.16], [0.4, 1.66, -0.14]]),
        fine([[-0.22, 1.22, -0.14], [-0.33, 1.34, -0.13], [-0.3, 1.5, -0.13], [-0.12, 1.65, -0.13]]),
        fine([[-0.45, 1.3, -0.08], [-0.33, 1.34, 0], [-0.33, 1.44, 0], [-0.33, 1.56, -0.05]]),
        fine([[0.165, 1.2, -0.06], [0.28, 1.36, -0.05], [0.31, 1.52, -0.02], [0.4, 1.6, -0.14]]),
    ], kit.paint(0xb04a5a)));
    const cells = kit.swarm(COUNT.cells, shape.ball(1, null, 10), kit.paint(0xff6a5e));
    nodes.glomerulus.add(cells);

    // What leaves: water as drops, salt as grains with corners, glucose as six-sided pieces.
    const water = kit.swarm(100, shape.ball(0.0085, null, 10), kit.paint(0x3aa0ff));
    // What never leaves: at the duct's end it drips out as urine, in the colour that it has there.
    const urine = kit.swarm(12, shape.ball(0.0095, null, 10), kit.paint(0xffffff));
    nodes.water.add(water);
    nodes.fluid.add(urine);
    const salt = kit.swarm(COUNT.salt, shape.box(0.014, 0.014, 0.014), kit.paint(0xffffff));
    nodes.salt.add(salt);
    const glucose = kit.swarm(COUNT.glucose, shape.rod(0.011, 0.009, null, [Math.PI / 2, 0, 0], {sides: 6}), kit.paint(0x49b265));
    nodes.glucose.add(glucose);
    // Through the walls of the vasa recta: going down water out and salt in, going up the reverse.
    const crossing = {water: kit.swarm(COUNT.crossing, shape.ball(0.006, null, 8), kit.paint(0x3aa0ff)),
        salt: kit.swarm(COUNT.crossing, shape.box(0.01, 0.01, 0.01), kit.paint(0xffffff))};
    nodes.vasa.add(crossing.water, crossing.salt);
    const filtrate = kit.swarm(COUNT.filtrate, shape.ball(0.006, null, 8), kit.paint(AMBER[1][1]));
    nodes.capsule.add(filtrate);

    // The channels that ADH puts through the wall of the connecting tubule and the collecting duct.
    const ring = shape.pipe(0.005, 0.0095, 0.012, null, [0, 0, Math.PI / 2], 12);
    const channels = kit.swarm(COUNT.channels, ring, kit.paint(0x1f6fd6));
    nodes.channels.add(channels);

    // The way out through the wall at a place: to one side and a little to the front, each its own.
    const outward = (id, k, n) => {
        const at = ways[id](k);
        const along = ways[id](Math.min(1, k + 0.01)).sub(ways[id](Math.max(0, k - 0.01))).normalize();
        const angle = n * 2.399;
        const way = point(Math.cos(angle), Math.sin(angle), 0.55);
        way.addScaledVector(along, -way.dot(along)).normalize();
        return {at, way, r: inner(id) + WALL[id]};
    };
    const leaving = (made, i, spot, k, reach) => {
        const far = spot.r * (0.5 + 0.7 * k) + reach * k;
        const size = Math.min(1, k * 6, (1 - k) * 4);
        made.put(i, spot.at.x + spot.way.x * far, spot.at.y + spot.way.y * far, spot.at.z + spot.way.z * far, size);
    };
    const salty = [['pct', 14], ['ascending', 22], ['dct', 8], ['connecting', 3],
        ['duct', 5]].flatMap(([id, count]) => Array.from({length: count}, (_, i) =>
        outward(id, (i + 0.5) / count, i)));
    // Most of the glucose leaves early.
    const sweet = Array.from({length: COUNT.glucose}, (_, i) => outward('pct', 0.95 * ((i + 0.5) / COUNT.glucose) ** 1.6, i + 5));
    const gates = [...Array.from({length: 8}, (_, i) => ['connecting', (i + 0.5) / 8]), ...Array.from({length: 40}, (_, i) =>
        ['duct', (i + 0.5) / 40])].map(([id, k], i) => {
        const {at, r} = outward(id, k, i);
        const middle = r - WALL[id] / 2;
        return [at.x + (i % 2 ? middle : -middle), at.y, at.z];
    });
    // In an order that spreads the first few over the whole way.
    const spread = gates.map((one, i) => [part(i * 0.6180339887), one]).sort((a, b) => a[0] - b[0]).map((one) => one[1]);
    spread.forEach((one, i) => channels.put(i, ...one));
    // Its name goes to one that is there with the least ADH too.
    const named = spread.slice(0, COUNT.channels / 4).filter(([x]) => x > DUCT)
        .sort((a, b) => Math.abs(a[1] - 1) - Math.abs(b[1] - 1))[0];

    const tags = {
        cortex: {at: [-0.58, 1.8, -0.1], to: [-0.5, 1.7, -0.24]},
        medulla: {at: [-0.56, 0.7, -0.1], to: [-0.45, 0.7, -0.24]},
        capsule: {at: [-0.05, 1.49, 0.12], to: [x0 - 0.05, y0 + 0.12, 0]},
        glomerulus: {at: [0.02, 1.09, 0.15], to: [x0, y0 - 0.08, 0.05]},
        pct: {at: [-0.45, 1.62, 0.1], to: ways.pct(0.108).toArray()},
        descending: {at: [-0.36, 0.86, 0.08], to: ways.descending(0.27).toArray()},
        ascending: {at: [0.02, 0.56, 0.12], to: ways.ascending(0.35).toArray()},
        macula: {at: [0.3, 1.27, 0.14], to: [LOOP[0] + LOOP[1] - 0.02, y0, 0.02]},
        dct: {at: [0.34, 1.37, 0.14], to: [0.31, 1.46, 0.1]},
        connecting: {at: [0.62, 1.68, 0.02], to: ways.connecting(0.4).toArray()},
        duct: {at: [0.68, 1.3, 0.05], to: ways.duct(0.16).toArray()},
        channels: {at: [0.7, 0.98, 0.05], to: named},
        fluid: {at: [-0.3, 0.3, 0.08], to: ways.descending(0.86).toArray()},
        afferent: {at: [0.1, 1.86, 0], to: ways.afferent(0.2).toArray()},
        efferent: {at: [0.34, 1.19, 0.12], to: ways.efferent(0.6).toArray()},
        peritubular: {at: [-0.28, 1.79, 0], to: [-0.33, 1.56, -0.05]},
        vasa: {at: [0.3, 0.36, 0.08], to: ways.vasadown(0.72).toArray()},
        vein: {at: [0.44, 1.8, 0], to: ways.vein(0.8).toArray()},
        water: {at: [-0.36, 0.98, 0.08], to: [0, 0, 0]},
        salt: {at: [0.02, 0.82, 0.12], to: [0, 0, 0]},
        glucose: {at: [-0.57, 1.36, 0.12], to: [0, 0, 0]},
    };
    const matrix = new THREE.Matrix4();
    const whereIs = (made, i) => {
        made.getMatrixAt(i, matrix);
        return [matrix.elements[12], matrix.elements[13], matrix.elements[14]];
    };

    return {nodes, tags, ways, dispose: () => own.forEach((one) => one.dispose()), draw: (s, v) => {
        if (drawn.adh !== v.adh) {
            drawn.adh = v.adh;
            paintFluid(v.adh);
            paintGround(v.adh);
            drawn.list = drops(v.adh).map((one, i) => outward(one.id, one.k, i));
            channels.shown(Math.round(COUNT.channels * v.adh));
            water.shown(drawn.list.length);
            urine.shown(100 - drawn.list.length);
            tint(s.urine.osmolarity, drawn.urine = new THREE.Color());
        }
        for (let i = 0; i < COUNT.beads; i++) {
            const {id, k} = place(PARTS, part(s.flows.fluid + i / COUNT.beads));
            const at = ways[id](k);
            ahead.copy(ways[id](k + 0.01)).sub(ways[id](k - 0.01)).normalize();
            facing.setFromUnitVectors(up, ahead);
            at.z += inner(id === 'capsule' ? 'pct' : id) * 1.3;
            beads.setMatrixAt(i, pose.compose(at, facing, size.setScalar(id === 'capsule' ? 0 : inner(id))));
        }
        beads.instanceMatrix.needsUpdate = true;
        for (let i = 0; i < COUNT.cells; i++) {
            const {id, k} = place(BLOOD, part(s.flows.blood + i / COUNT.cells));
            const at = ways[id](k);
            cells.put(i, at.x, at.y, at.z, id === 'glomerulus' ? 0.0085 : 0.0095);
        }
        const followed = s.blood || s.here;
        mark.position.copy(ways[followed.id](followed.k));
        // What leaves goes out through the wall again and again; one drop takes a twentieth of the run, whole times in it.
        const time = s.at * 20;
        drawn.list.forEach((spot, i) => leaving(water, i, spot, part(time + i * 0.6180339887), 0.05));
        salty.forEach((spot, i) => leaving(salt, i, spot, part(time + i * 0.7548776662), 0.045));
        sweet.forEach((spot, i) => leaving(glucose, i, spot, part(time + i * 0.5698402910), 0.05));
        for (let i = 0; i < urine.count; i++) {
            const k = part(time / 2 + i / urine.count);
            const {x, y} = ways.duct(1);
            urine.put(i, x + 0.012 * Math.sin(i * 2.4), y - 0.1 * k, 0.012 * Math.cos(i * 2.4),
                Math.min(1, k * 6, (1 - k) * 5), drawn.urine);
        }
        for (let i = 0; i < COUNT.crossing; i++) {
            const down = i < COUNT.crossing / 2;
            const at = ways[down ? 'vasadown' : 'vasaup'](0.1 + 0.75 * (i % (COUNT.crossing / 2)) / (COUNT.crossing / 2));
            const k = part(time + i * 0.6180339887);
            const go = (made, out, lift) => made.put(i, at.x + (down ? -1 : 1) * (0.008 + 0.035 * (out ? k : 1 - k)),
                at.y + lift, at.z + 0.01, Math.min(1, k * 5, (1 - k) * 5));
            go(crossing.water, down, 0.02);
            go(crossing.salt, !down, -0.02);
        }
        for (let i = 0; i < COUNT.filtrate; i++) {
            const k = part(time + i * 0.6180339887);
            const up = 1 - 2 * (i + 0.5) / COUNT.filtrate;
            const round = Math.sqrt(1 - up * up);
            const r = BALL * 0.95 + (CAPSULE - BALL) * 0.8 * k;
            filtrate.put(i, x0 + r * round * Math.cos(i * 2.4), y0 + r * up, r * round * Math.sin(i * 2.4),
                Math.min(1, k * 5, (1 - k) * 5));
        }
        tags.water.to = whereIs(water, 70);
        tags.salt.to = whereIs(salt, 14 + 13);
        tags.glucose.to = whereIs(glucose, 4);
    }};
};
