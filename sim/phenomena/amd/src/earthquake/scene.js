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
 * Earthquake waves through the Earth: the picture. Half the Earth, cut through its middle; the earthquake is at the top (0
 * degrees), distances run down both sides alike. Rays grow with the time; beads on them make the wave fronts.
 *
 * @module     vrroomsim_phenomena/earthquake/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {CORE, EARTH, INNER, SHADOWS, fan, pen} from 'vrroomsim_phenomena/earthquake/model';

/** @var {number} The globe's radius, and its middle (m). */
const R = 0.62;
const MIDDLE = [0, 1.13, 0.16];

/** @var {Object} The station's paper: how wide and high it is, and where (m). */
const PAPER = {wide: 1.16, high: 0.2, at: [0, 0.27, 0.36], lean: -0.7};

/** @var {number} How far the ground is shown to shake (m): far more than in truth. */
const SHAKE = 0.012;

/** @var {number} How close together the points of a drawn ray are (minutes). */
const PIECE = 0.25;

const COLOURS = {ground: 0x55707a, mantle: 0x6d5a52, outer: 0xb8692a, inner: 0x787c88,
    crust: 0x2f3a40, p: 0xc9f2ff, s: 0xff6fae, pdim: 0x7d959c, sdim: 0xa07586,
    creeping: 0x7fa9b8, quake: 0xff3b30, station: 0xf2c230, stand: 0x3b4148, paper: 0xf4f1e8, ink: 0x20262c};

export const create = (THREE, {parent, kit}) => {
    const {paint, mesh, shape, piece, swarm} = kit;
    const place = (r, angle) => [r / EARTH * R * Math.sin(angle * Math.PI / 180), r / EARTH * R * Math.cos(angle * Math.PI / 180)];
    const node = (at) => {
        const group = new THREE.Group();
        if (at) {
            group.position.set(...at);
        }
        parent.add(group);
        return group;
    };
    const globe = () => node(MIDDLE);

    // A flat ring or a piece of one, from angle to angle.
    const band = (inner, outer, from, to, thick, z) => {
        const steps = Math.ceil((to - from) / 3);
        const arc = (r) => Array.from({length: steps + 1}, (_, i) => place(r, from + (to - from) * i / steps));
        return shape.plate([...arc(outer).reverse(), ...arc(inner)], thick, {at: [0, 0, z]});
    };
    const ring = (inner, outer) => [band(inner, outer, 0, 180, 0.01, -0.01), band(inner, outer, 180, 360, 0.01, -0.01)];

    const nodes = {crust: globe(), mantle: globe(), outercore: globe(), innercore: globe(), pwaves: globe(), swaves: globe(),
        quake: globe(), station: node(), pshadow: globe(), sshadow: globe(), record: node(PAPER.at)};

    // The back half of the globe, its rim and marks every 30 degrees.
    nodes.crust.add(mesh(new THREE.SphereGeometry(R, 48, 32, Math.PI, Math.PI), paint(COLOURS.ground, {rough: 0.8})),
        piece([...ring(EARTH * 0.992, EARTH * 1.002), ...Array.from({length: 12}, (_, i) =>
            band(EARTH * 1.002, EARTH * 1.03, i * 30 - 0.4, i * 30 + 0.4, 0.01, -0.01))], paint(COLOURS.crust)));
    nodes.mantle.add(piece(ring(CORE, EARTH * 0.992), paint(COLOURS.mantle, {rough: 0.9})));
    nodes.outercore.add(piece(ring(INNER, CORE), paint(COLOURS.outer, {rough: 0.5})));
    nodes.innercore.add(mesh(shape.rod(INNER / EARTH * R, 0.01, [0, 0, -0.005], [Math.PI / 2, 0, 0], {sides: 48}),
        paint(COLOURS.inner, {rough: 0.5})));
    const foot = piece([shape.box(1.3, 0.06, 0.62, [0, 0.03, 0.02]), shape.box(0.16, 0.46, 0.1, [0, 0.28, -0.1]),
        shape.box(PAPER.wide + 0.04, 0.2, 0.05, [0, 0.13, PAPER.at[2] - 0.06])], paint(COLOURS.stand));
    parent.add(foot);
    nodes.record.rotation.x = PAPER.lean;

    /**
     * Rays as flat ribbons on the cut face, on both sides; those of early times first, so that they can grow.
     *
     * @param {Object[]} rays
     * @param {number} wide m
     * @param {Object} material
     * @param {number} z
     * @returns {Object} A mesh with upTo(minutes)
     */
    const ribbons = (rays, wide, material, z) => {
        const pieces = rays.flatMap((ray) => {
            const last = ray.points[ray.points.length - 1];
            const points = ray.points.filter((q, i) => i === 0 || q === last
                || Math.floor(q.t / PIECE) > Math.floor(ray.points[i - 1].t / PIECE));
            return points.slice(1).flatMap((b, i) => [1, -1].map((side) => [side, points[i], b]));
        }).sort((one, two) => one[1].t - two[1].t);
        const position = new Float32Array(pieces.length * 12);
        const normal = new Float32Array(pieces.length * 12);
        const corners = new Uint32Array(pieces.length * 6);
        pieces.forEach(([side, a, b], i) => {
            const [from, to] = [place(a.r, side * a.angle), place(b.r, side * b.angle)];
            const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
            const [x, y] = [-(to[1] - from[1]) / long * wide / 2, (to[0] - from[0]) / long * wide / 2];
            position.set([from[0] + x, from[1] + y, z, from[0] - x, from[1] - y, z,
                to[0] - x, to[1] - y, z, to[0] + x, to[1] + y, z],
                i * 12);
            normal.set([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], i * 12);
            corners.set([0, 1, 2, 0, 2, 3].map((k) => i * 4 + k), i * 6);
        });
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
        geometry.setIndex(new THREE.BufferAttribute(corners, 1));
        const made = mesh(geometry, material);
        made.userData.plain = true;
        made.upTo = (minutes) => {
            const after = pieces.findIndex((q) => q[1].t > minutes);
            // (Not the draw range: the copy that stands for a resting exhibit goes by the index alone.)
            geometry.index.count = (after < 0 ? pieces.length : after) * 6;
        };
        return made;
    };
    const flat = (colour) => paint(colour, {light: true, both: true});
    const drawn = {p: ribbons(fan().p, 0.0022, flat(COLOURS.p), 0.004), s: ribbons(fan().s, 0.0022, flat(COLOURS.s), 0.003),
        creeping: ribbons(fan().creeping, 0.0022, flat(COLOURS.creeping), 0.005)};
    const beads = (count, colour) => {
        const made = swarm(count * 2, new THREE.IcosahedronGeometry(0.0075, 1), paint(colour, {light: true}));
        made.userData.plain = true;
        return made;
    };
    const fronts = {p: beads(fan().p.length, COLOURS.p), s: beads(fan().s.length, COLOURS.s),
        creeping: beads(fan().creeping.length, COLOURS.creeping)};
    nodes.pwaves.add(drawn.p, drawn.creeping, fronts.p, fronts.creeping);
    nodes.swaves.add(drawn.s, fronts.s);

    // The earthquake at the top; the station on its post.
    nodes.quake.add(mesh(new THREE.IcosahedronGeometry(0.02, 1), paint(COLOURS.quake, {light: true}), [0, R, 0.004]));
    const post = piece([shape.rod(0.005, 0.05, [0, 0.025, 0]), shape.rod(0.001, 0.045, [0, 0.07, 0], null, {top: 0.026, sides: 4})],
        paint(COLOURS.station));
    nodes.station.add(post);

    // Where no direct wave comes: a band outside the rim, on both sides alike.
    const shade = (from, to, inner, colour) => piece([[from, Math.min(to, 180)], [360 - Math.min(to, 180), 360 - from]]
        .map(([a, b]) => band(EARTH * inner, EARTH * (inner + 0.045), a, b, 0.012, -0.012)), paint(colour, {light: true}));
    const shades = {p: shade(...SHADOWS.p, 1.045, COLOURS.p), s: shade(...SHADOWS.s, 1.1, COLOURS.s)};
    nodes.pshadow.add(shades.p);
    nodes.sshadow.add(shades.s);

    // The paper, a mark every five minutes, and the pen's line.
    const across = (minutes, run) => (minutes / run - 0.5) * PAPER.wide;
    nodes.record.add(mesh(shape.box(PAPER.wide + 0.04, PAPER.high + 0.04, 0.02, [0, 0, -0.012]), paint(COLOURS.stand)),
        mesh(shape.box(PAPER.wide, PAPER.high, 0.004), paint(COLOURS.paper)),
        piece(Array.from({length: 7}, (_, i) => shape.box(0.003, i % 2 ? 0.014 : 0.024, 0.002,
            [(i / 6 - 0.5) * (PAPER.wide - 0.006), -PAPER.high / 2 + 0.014, 0.003])), paint(COLOURS.ink)));
    const points = 600;
    const line = new THREE.BufferGeometry();
    line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points * 6), 3));
    line.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(points * 6).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    line.setIndex(new THREE.BufferAttribute(new Uint32Array((points - 1) * 6).map((_, i) =>
        Math.floor(i / 6) * 2 + [0, 1, 2, 2, 1, 3][i % 6]), 1));
    const ink = mesh(line, flat(COLOURS.ink));
    ink.frustumCulled = false;
    const writer = mesh(shape.ball(0.007, null, 12), paint(COLOURS.quake, {light: true}));
    [ink, writer].forEach((o) => {
        o.userData.plain = true;
        nodes.record.add(o);
    });
    let written = null;
    const write = (state) => {
        if (written !== state.station) {
            written = state.station;
            for (let i = 0; i < points; i++) {
                const t = i / (points - 1) * state.run;
                const y = pen(t, state.record) * PAPER.high * 0.4;
                // Equally thick where it is steep.
                const next = pen((i + 1) / (points - 1) * state.run, state.record) * PAPER.high * 0.4;
                const thick = 0.0012 * Math.hypot(1, (next - y) / (PAPER.wide / (points - 1)));
                [thick, -thick].forEach((up, k) => line.attributes.position.setXYZ(i * 2 + k, across(t, state.run), y + up, 0.005));
            }
            line.attributes.position.needsUpdate = true;
        }
        line.index.count = Math.max(0, Math.floor(state.minutes / state.run * (points - 1))) * 6;
        writer.position.set(across(state.minutes, state.run), pen(state.minutes, state.record) * PAPER.high * 0.4, 0.008);
    };

    const turned = [nodes.pwaves, nodes.swaves, nodes.quake, nodes.pshadow, nodes.sshadow];
    const front = (made, list, shake, across90) => {
        list.forEach((q, i) => [1, -1].forEach((side, k) => {
            if (!q) {
                made.put(i * 2 + k, 0, 0, 0, 0);
                return;
            }
            const [x, y] = place(q.r, side * q.angle);
            const way = (q.angle + q.way + across90) * Math.PI / 180;
            made.put(i * 2 + k, x + side * Math.sin(way) * shake, y + Math.cos(way) * shake, 0.01);
        }));
        made.shown(list.length * 2);
    };

    return {
        nodes: nodes,
        tags: {
            mantle: {at: [-0.86, 1.36, 0.2], to: [-0.4, 0.2, 0.01]},
            outercore: {at: [-0.86, 1.13, 0.2], to: [-0.22, 0, 0.01]},
            innercore: {at: [-0.86, 0.9, 0.2], to: [-0.06, -0.03, 0.01]},
            crust: {at: [-0.72, 1.62, 0.2], to: [-0.38, 0.49, 0.01]},
            quake: {at: [0.3, 1.86, 0.2], to: [0, R, 0.01]},
            station: {at: [0.9, 1.6, 0.2], to: [0, 0.07, 0]},
            record: {at: [0.86, 0.36, 0.42], to: [0.56, 0.06, 0.01]},
            pshadow: {at: [0.92, 0.72, 0.2], to: place(EARTH * 1.07, 122).concat(0)},
            sshadow: {at: [0.86, 0.52, 0.2], to: place(EARTH * 1.12, 146).concat(0)},
        },
        handles: [],
        draw(state) {
            turned.forEach((group) => {
                group.rotation.z = -state.place * Math.PI / 180;
            });
            ['p', 's', 'creeping'].forEach((wave) => {
                drawn[wave].visible = state.shows[wave] && state.rays;
                drawn[wave].upTo(state.minutes);
                fronts[wave].visible = state.shows[wave] && state.fronts;
                // P shakes the ground along its way, S across it.
                front(fronts[wave], state[wave], state.shake * SHAKE, wave === 's' ? 90 : 0);
            });
            // They are marked all the time, and light up once all waves are through.
            Object.entries(shades).forEach(([wave, band]) => {
                band.material = paint(state.shadows && state.shows[wave] ? COLOURS[wave] : COLOURS[`${wave}dim`], {light: true});
            });
            const [x, y] = place(EARTH, state.station + state.place);
            nodes.station.position.set(MIDDLE[0] + x, MIDDLE[1] + y, MIDDLE[2]);
            nodes.station.rotation.z = -(state.station + state.place) * Math.PI / 180;
            write(state);
        },
        dispose() {
            line.dispose();
        },
    };
};
