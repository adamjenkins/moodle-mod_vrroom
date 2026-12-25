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
 * The picture of the beating heart: drawn from model.js.
 *
 * Walls, vessels and muscles come from heart.glb with three key shapes (models/heart.md says from where); the valves, their chords
 * and the blood are drawn here, in mm, on the rings and between the muscles as they stand at the moment. No number a visitor reads
 * is worked out here.
 *
 * @module     vrroomsim_phenomena/heart/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {blood, state as stateAt} from 'vrroomsim_phenomena/heart/model';
import {PLACES} from 'vrroomsim_phenomena/heart/places';
import {CHORD, CHORDS, INFLOW, OUTFLOW, body, bodyCorners, bodySize, chordEnds, chordLine, inflow, outflow, rod, rodCorners, sheet}
    from 'vrroomsim_phenomena/heart/valves';

/** @var {string[]} The key shapes, in the order of the file. */
export const SHAPES = ['filled', 'emptied', 'opening'];

/** @var {Object} The meshes of heart.glb: their part and colour; the right atrium's venae cavae have their own. */
const MESHES = {
    wall: ['ventricles', 0xa8483e], la: ['leftatrium', 0xd58478], ra: ['rightatrium', 0x9a7f9d, 0x4a62b8],
    sept: ['septum', 0xc79a94], fib: ['rings', 0xe9dcb4], ao: ['aorta', 0xc9382e], pt: ['pulmonaryartery', 0x4a62b8],
    pap: ['muscles', 0xc46f55], art: ['coronaryarteries', 0xe02a1f], vein: ['cardiacveins', 0x3347a6],
    sinus: ['conduction', 0x6b5a1e], avnode: ['conduction', 0x6b5a1e], bundle: ['conduction', 0x6b5a1e],
    branches: ['conduction', 0x6b5a1e],
};

const COLOURS = {leaflet: 0xf4e8d2, chord: 0xfffaf0, rich: 0xe23a2e, poor: 0x3a4fb0, still: 0x6b5a1e, lit: 0xffe14a};

/** @var {Object} Which excitation lights which piece of the conduction system. */
const LIGHTS = {sinus: ['sinus'], avnode: ['avnode'], bundle: ['bundle'], branches: ['branches', 'purkinje']};

/** @var {number} How large a body of blood is drawn (mm, its radius). */
const DROP = 1.9;

const sub = (a, b) => a.map((x, i) => x - b[i]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);
const unit = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
};

/**
 * A point of the heart's own frame (mm) in the room (m).
 *
 * @param {number[]} p
 * @returns {number[]}
 */
export const room = (p) => p.map((x, i) => (x - PLACES.middle[i]) * PLACES.scale + (i === 1 ? PLACES.low : 0));

/**
 * How far along from one key shape to the next a share of the volume is.
 *
 * @param {number[]} table At 0, 0.1, ... 1 of the volume.
 * @param {number} share
 * @returns {number}
 */
const along = (table, share) => {
    const x = Math.min(1, Math.max(0, share)) * (table.length - 1);
    const i = Math.min(table.length - 2, Math.floor(x));
    return table[i] + (table[i + 1] - table[i]) * (x - i);
};

/**
 * How much of each key shape makes the heart of a moment: what is missing to 1 is the shape before the atria contract.
 *
 * @param {Object} s From the model's state().
 * @returns {number[]} filled, emptied, opening
 */
export const weights = (s) => {
    const last = 0.2021;
    if (s.phase < 2) {
        const k = along(PLACES.share.eject, s.empty);
        return [1 - k, k, 0];
    }
    if (s.phase === 2) {
        const k = Math.min(1, Math.max(0, (s.volume.la - 72.4) / 4.6));
        return [0, 1 - k, k];
    }
    if (s.phase < 5) {
        return [0, 0, 1 - along(PLACES.share.fill, (1 - s.empty) / (1 - last))];
    }
    return [along(PLACES.share.late, 1 - s.empty / last), 0, 0];
};

/**
 * Points as they stand with these weights.
 *
 * @param {Object} places {rest, filled, emptied, opening}
 * @param {number[]} w
 * @returns {number[][]}
 */
export const placed = (places, w) => places.rest.map((p, i) => p.map((x, k) => x
    + SHAPES.reduce((sum, shape, n) => sum + (w[n] ? w[n] * places[shape][i][k] : 0), 0)));

/**
 * The inner wall of an artery above its ring as it stands: the cusps hang on it, so it moves with the artery.
 *
 * @param {Object} [wall] {step, rest, filled, emptied, opening}, each {line, wide}
 * @param {number[]} w
 * @returns {Object|undefined} {step, line, wide}
 */
const wallAt = (wall, w) => {
    const now = (what) => wall.rest[what].map((row, i) => row.map((x, k) => x
        + SHAPES.reduce((sum, shape, n) => sum + w[n] * (wall[shape][what][i][k] - x), 0)));
    return wall && {step: wall.step, line: now('line'), wide: now('wide')};
};

/**
 * A valve's ring as it stands.
 *
 * @param {string} id
 * @param {number[]} w
 * @returns {Object} As valves.js wants it.
 */
export const ringAt = (id, w) => {
    const points = placed(PLACES.rings[id], w);
    const m = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
    const n = unit(points.reduce((sum, p, i) => {
        const c = cross(sub(p, m), sub(points[(i + 1) % points.length], m));
        return sum.map((x, k) => x + c[k]);
    }, [0, 0, 0]));
    const e = sub(points[0], m);
    const e0 = unit(sub(e, n.map((x) => x * dot(e, n))));
    return {points, m, n, e0, e1: cross(n, e0), cusps: PLACES.rings[id].cusps,
        wall: wallAt(PLACES.rings[id].wall, w)};
};

/**
 * All leaflets as they stand: their sheets by valve and name.
 *
 * @param {Object} s The model's state.
 * @param {number[]} w
 * @returns {Object} {valve: {ring, leaves: [{id, thick, points}]}}
 */
export const leaflets = (s, w) => Object.fromEntries(Object.entries(Object.assign({}, INFLOW, OUTFLOW)).map(([id, spec]) => {
    const ring = ringAt(id, w);
    const leaves = id in INFLOW ? inflow(spec, ring, w[2]) : outflow(spec, ring);
    return [id, {ring, leaves: leaves.map((leaf) => ({id: leaf.id, thick: leaf.thick, points: sheet(leaf, s.valve[id])}))}];
}));

/**
 * The chords as they stand, each main one with its two ends.
 *
 * @param {Object} valves From leaflets().
 * @param {number[]} w
 * @returns {Object[]} {valve, muscle, leaf, r, from, to}
 */
export const strings = (valves, w) => Object.entries(CHORDS).flatMap(([valve, list]) => list.flatMap(
    ([muscle, head, leaf, across, down, r]) => {
        const tips = placed(PLACES.tips[muscle], w);
        const {points} = valves[valve].leaves.find((l) => l.id === leaf);
        const from = tips[Math.min(head, tips.length - 1)];
        return chordEnds(points, across, down).map((to) => ({valve, muscle, leaf, r, from, to}));
    }));

/** How long each chord is: the middle of the ways it has to span while its valve is shut, and never stretched by over 4.5 %. */
export const lengths = () => spans().reduce((all, list) => all.map((x, i) => [Math.min(x[0], list[i]), Math.max(x[1], list[i])]),
    spans()[0].map((x) => [x, x])).map(([least, most]) => Math.max((least + most) / 2, most / 1.045));

/** The straight way from each chord's muscle to its leaflet, at some moments while the valves to the atria are shut. */
export const spans = () => [0, 20, 90, 137, 185, 250, 329].map((ms) => {
    const s = stateAt(ms / 909);
    const w = weights(s);
    return strings(leaflets(s, w), w).map((c) => Math.hypot(...sub(c.to, c.from)));
});

/**
 * A shape whose points are written anew at every moment.
 *
 * @param {Object} THREE
 * @param {number} points
 * @param {number[]} corners
 * @returns {Object} BufferGeometry
 */
const written = (THREE, points, corners) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(points * 3), 3));
    geometry.setIndex(corners);
    return geometry;
};

const redone = (geometry) => {
    geometry.attributes.position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
};

/**
 * Where a body of blood is on a way: the way's middle line, and beside it as far as there is room.
 *
 * @param {Object} way
 * @param {number[]} w
 * @param {number} share
 * @param {number} number
 * @returns {number[]}
 */
const onWay = (way, w, share, number) => {
    const x = Math.min(0.9999, Math.max(0, share)) * (way.length - 1);
    const i = Math.floor(x);
    const [a, b] = [way[i], way[i + 1]];
    const dir = unit(sub(b, a));
    const one = unit(cross(dir, Math.abs(dir[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]));
    const two = cross(dir, one);
    const turn = number * 2.39996;
    const far = Math.sqrt((number * 0.618034) % 1) * Math.max(0, w[i] + (w[i + 1] - w[i]) * (x - i) - DROP);
    return a.map((p, k) => p + (b[k] - p) * (x - i) + (one[k] * Math.cos(turn) + two[k] * Math.sin(turn)) * far);
};

/**
 * Build the heart.
 *
 * @param {Object} THREE three.js namespace.
 * @param {Object} options
 * @param {Object} options.parent
 * @param {Object} options.kit
 * @returns {Promise<Object>} See the contract in sim.js.
 */
export const create = async(THREE, {parent, kit}) => {
    const model = await kit.load('heart.glb');
    const nodes = {};
    const node = (id) => {
        if (!nodes[id]) {
            nodes[id] = new THREE.Group();
            parent.add(nodes[id]);
        }
        return nodes[id];
    };
    const moving = [];
    const lights = {};
    // (The file also holds the four hollow spaces, named space...: what the tests measure. They are not drawn.)
    model.updateMatrixWorld(true);
    // Its own material: a cut or a see-through layer changes it.
    const skin = (colour) => new THREE.MeshStandardMaterial({color: colour, roughness: 0.55, metalness: 0});
    Object.entries(MESHES).forEach(([name, [part, colour, last]]) => {
        const mesh = model.getObjectByName(name);
        mesh.material = skin(colour);
        if (last) {
            // One closed shape in two colours (so that a cut through it shows no gap): the triangles of the veins come last.
            mesh.geometry.addGroup(0, PLACES.cava, 0);
            mesh.geometry.addGroup(PLACES.cava, mesh.geometry.index.count - PLACES.cava, 1);
            mesh.material = [mesh.material, skin(last)];
        }
        node(part).add(mesh);
        moving.push(mesh);
        if (part === 'conduction') {
            lights[name] = mesh;
        }
    });

    // The valves and the blood are reckoned in mm.
    const inside = (id) => {
        const group = new THREE.Group();
        group.scale.setScalar(PLACES.scale);
        group.position.set(...room([0, 0, 0]));
        node(id).add(group);
        return group;
    };
    const rest = stateAt(700 / 909);
    const first = leaflets(rest, weights(rest));
    const skins = Object.fromEntries(Object.entries(first).map(([id, {leaves}]) => {
        const corners = [];
        let points = 0;
        leaves.forEach((leaf) => {
            corners.push(...bodyCorners(leaf.points.length, points));
            points += bodySize(leaf.points.length);
        });
        const geometry = written(THREE, points, corners);
        inside(`${id}valve`).add(kit.mesh(geometry, kit.paint(COLOURS.leaflet, {rough: 0.5})));
        return [id, geometry];
    }));
    const long = lengths();
    const each = (CHORD.steps + 1) * CHORD.round;
    const cords = written(THREE, long.length * each, long.flatMap((x, i) => rodCorners(i * each)));
    inside('chords').add(kit.mesh(cords, kit.paint(COLOURS.chord, {rough: 0.5})));

    const most = 170;
    const streams = {left: COLOURS.rich, right: COLOURS.poor};
    Object.entries(streams).forEach(([side, colour]) => {
        const swarm = kit.swarm(most, kit.shape.ball(DROP, null, 8), kit.paint(colour, {rough: 0.35}));
        swarm.userData.plain = true;
        inside('blood').add(swarm);
        streams[side] = swarm;
    });

    // The names' lines. Valves and chords move by centimetres here, so their line holds on to one point of the part itself:
    // the one that is nearest to the line's end at the start.
    const tags = Object.fromEntries(Object.entries(PLACES.names).map(([id, [at, to]]) => [id, {at: room(at), to: room(to)}]));
    const held = {};
    const hold = (id, places) => {
        if (held[id] === undefined) {
            const far = places.map((p) => Math.hypot(...sub(p, PLACES.names[id][1])));
            held[id] = far.indexOf(Math.min(...far));
        }
        tags[id].to = room(places[held[id]]);
    };

    const draw = (s) => {
        const w = weights(s);
        moving.forEach((mesh) => w.forEach((x, i) => {
            mesh.morphTargetInfluences[i] = x;
        }));
        const valves = leaflets(s, w);
        Object.entries(skins).forEach(([id, geometry]) => {
            let at = 0;
            valves[id].leaves.forEach((leaf) => {
                body(leaf.points, leaf.thick, geometry.attributes.position.array, at);
                at += bodySize(leaf.points.length);
            });
            redone(geometry);
            hold(`${id}valve`, valves[id].leaves.flatMap((leaf) => leaf.points.flat()));
        });
        const middles = [];
        strings(valves, w).forEach((c, i) => {
            const aside = sub(c.from, valves[c.valve].ring.m);
            const line = chordLine(c.from, c.to, long[i], aside);
            middles.push(line[Math.floor(line.length / 2)]);
            rod(line, c.r, cords.attributes.position.array, i * each);
        });
        redone(cords);
        hold('chords', middles);
        Object.entries(lights).forEach(([name, mesh]) => {
            const on = LIGHTS[name].some((id) => s.signal[id] > 0 && s.signal[id] < 1);
            mesh.material.color.set(on ? COLOURS.lit : COLOURS.still);
            mesh.material.emissive.set(on ? COLOURS.lit : 0);
        });
        const now = blood(s.turn);
        const ways = Object.fromEntries(Object.entries(PLACES.ways).map(([id, list]) => [id, list.map((way) => placed(way, w))]));
        Object.entries(streams).forEach(([side, swarm]) => {
            const [vein, chamber, artery] = side === 'left' ? ['lungs', 'left', 'aorta'] : ['body', 'right', 'trunk'];
            now[side].slice(0, most).forEach(([number, place, share], i) => {
                const [id, part] = [[vein, share / 2.5], [vein, 0.4 + share * 0.6], [chamber, share], [artery, share]][place];
                const pick = number % ways[id].length;
                swarm.put(i, ...onWay(ways[id][pick], PLACES.ways[id][pick].wide, part, number));
            });
            swarm.shown(now[side].length);
        });
    };

    return {
        nodes, draw, model, tags,
        dispose() {
            moving.forEach((mesh) => {
                mesh.geometry.dispose();
                [mesh.material].flat().forEach((m) => m.dispose());
            });
        },
    };
};
