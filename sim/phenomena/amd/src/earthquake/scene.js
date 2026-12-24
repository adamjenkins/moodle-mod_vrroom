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
const PIECE = 0.15;

/** @var {number} How long a dash of an S path is, and the gap after it (minutes). */
const DASH = 0.3;

/** @var {number} How wide paths are drawn, and the one that comes to the station (m). */
const WIDE = 0.0042;
const CHOSEN = 0.01;

const COLOURS = {ground: 0x55707a, mantle: 0x6d5a52, outer: 0xb8692a, inner: 0x787c88,
    crust: 0x2f3a40, p: 0xc9f2ff, s: 0xff6fae, shade: 0x8b948d, shadow: 0x14181c,
    faint: 0x7fa9b8, quake: 0xff3b30, station: 0xf2c230, stand: 0x3b4148, paper: 0xf4f1e8, ink: 0x20262c};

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
        piece(ring(EARTH * 0.992, EARTH * 1.002), paint(COLOURS.crust)));
    // Counted from the earthquake: they turn with it.
    const marks = piece(Array.from({length: 12}, (_, i) =>
        band(EARTH * 1.002, EARTH * 1.03, i * 30 - 0.4, i * 30 + 0.4, 0.01, -0.01)), paint(COLOURS.crust));
    nodes.crust.add(marks);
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
     * @param {number[]} [sides] 1: right, -1: left
     * @returns {Object} A mesh with upTo(minutes)
     */
    const ribbons = (rays, wide, material, z, sides = [1, -1]) => {
        const pieces = rays.flatMap((ray) => {
            // S is dashed: one needn't tell the waves by their colours.
            const seen = (q) => ray.wave === 'p' || Math.floor(q.t / DASH) % 2 === 0;
            const last = ray.points[ray.points.length - 1];
            const points = ray.points.filter((q, i) => i === 0 || q === last
                || Math.floor(q.t / PIECE) > Math.floor(ray.points[i - 1].t / PIECE));
            return points.slice(1).map((b, i) => [points[i], b]).filter(([from]) => seen(from))
                .flatMap(([from, to]) => sides.map((side) => [side, from, to]));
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
    const drawn = {p: ribbons(fan().p, WIDE, flat(COLOURS.p), 0.004), s: ribbons(fan().s, WIDE, flat(COLOURS.s), 0.005),
        faint: ribbons(fan().faint, WIDE * 0.7, flat(COLOURS.faint), 0.003)};
    const beads = (count, colour, body = new THREE.IcosahedronGeometry(0.0085, 1)) => {
        const made = swarm(count * 2, body, paint(colour, {light: true}));
        made.userData.plain = true;
        return made;
    };
    const fronts = {p: beads(fan().p.length, COLOURS.p),
        s: beads(fan().s.length, COLOURS.s, new THREE.BoxGeometry(0.014, 0.014, 0.014)),
        faint: beads(fan().faint.length, COLOURS.faint)};
    nodes.pwaves.add(drawn.p, drawn.faint, fronts.p, fronts.faint);
    nodes.swaves.add(drawn.s, fronts.s);

    // The paths that come to the station, drawn stronger; made anew when it moves.
    const chosen = {p: null, s: null};
    let led = null;
    const lead = (state) => {
        if (led !== state.station) {
            led = state.station;
            Object.entries({p: nodes.pwaves, s: nodes.swaves}).forEach(([wave, group]) => {
                if (chosen[wave]) {
                    group.remove(chosen[wave]);
                    chosen[wave].geometry.dispose();
                }
                const ray = state.path[wave];
                chosen[wave] = ray ? ribbons([ray], CHOSEN, flat(COLOURS[wave]), 0.007, [ray.side || 1]) : null;
                if (ray) {
                    group.add(chosen[wave]);
                }
            });
        }
        Object.entries(chosen).filter(([, made]) => made).forEach(([wave, made]) => {
            made.visible = state.shows[wave];
            made.upTo(state.minutes);
        });
    };

    // The earthquake at the top; the station on its post.
    nodes.quake.add(mesh(new THREE.IcosahedronGeometry(0.02, 1), paint(COLOURS.quake, {light: true}), [0, R, 0.004]));
    const post = piece([shape.rod(0.005, 0.05, [0, 0.025, 0]), shape.rod(0.001, 0.045, [0, 0.07, 0], null, {top: 0.026, sides: 4})],
        paint(COLOURS.station));
    nodes.station.add(post);

    // Where no direct wave comes: a band outside the rim, on both sides alike.
    // Dark, as a shadow is, with an edge in the colour of the wave that is missing (dashed for S).
    const sector = (from, to, inner, outer, z, material) => piece([[from, to], [360 - to, 360 - from]]
        .map(([a, b]) => band(EARTH * inner, EARTH * outer, a, b, 0.012, z)), material);
    const shades = {p: sector(...SHADOWS.p, 1.045, 1.1, -0.012, paint(COLOURS.shade, {light: true})),
        s: sector(...SHADOWS.s, 1.125, 1.18, -0.012, paint(COLOURS.shade, {light: true}))};
    nodes.pshadow.add(shades.p, sector(...SHADOWS.p, 1.1, 1.112, -0.011, flat(COLOURS.p)));
    nodes.sshadow.add(shades.s, piece(Array.from({length: 38}, (_, i) => SHADOWS.s[0] + i * 4).filter((a) => a + 2 <= 256)
        .map((a) => band(EARTH * 1.18, EARTH * 1.192, a, a + 2, 0.012, -0.011)), flat(COLOURS.s)));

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
        const now = `${state.writes.p} ${state.writes.s}`;
        if (written !== now) {
            written = now;
            for (let i = 0; i < points; i++) {
                const t = i / (points - 1) * state.run;
                const y = pen(t, state.writes) * PAPER.high * 0.4;
                // Equally thick where it is steep.
                const next = pen((i + 1) / (points - 1) * state.run, state.writes) * PAPER.high * 0.4;
                const thick = 0.0012 * Math.hypot(1, (next - y) / (PAPER.wide / (points - 1)));
                [thick, -thick].forEach((up, k) => line.attributes.position.setXYZ(i * 2 + k, across(t, state.run), y + up, 0.005));
            }
            line.attributes.position.needsUpdate = true;
        }
        line.index.count = Math.max(0, Math.floor(state.minutes / state.run * (points - 1))) * 6;
        writer.position.set(across(state.minutes, state.run), pen(state.minutes, state.writes) * PAPER.high * 0.4, 0.008);
    };

    const turned = [marks, nodes.pwaves, nodes.swaves, nodes.quake, nodes.pshadow, nodes.sshadow];
    // Names of what goes round with the earthquake's place and the station: outside the rim, on the side that is freer.
    const tags = {
        mantle: {at: [-1.04, 1.36, 0.2], to: [-0.4, 0.2, 0.01]},
        outercore: {at: [-1.04, 1.13, 0.2], to: [-0.22, 0, 0.01]},
        innercore: {at: [-1.04, 0.9, 0.2], to: [-0.06, -0.03, 0.01]},
        crust: {at: [-0.78, 1.62, 0.2], to: [-0.38, 0.49, 0.01]},
        quake: {at: [0, 0, 0.2], to: [0, R, 0.01]},
        station: {at: [0, 0, 0.2], to: [0, 0.07, 0]},
        record: {at: [0.86, 0.3, 0.42], to: [0.56, 0.06, 0.01]},
        pshadow: {at: [0, 0, 0.2], to: [0, 0, 0]},
        sshadow: {at: [0, 0, 0.2], to: [0, 0, 0]},
    };
    const name = (tag, angles, far, turn, on = null) => {
        const free = (angle) => {
            const [x, y] = place(1, angle + turn);
            return 2 * Math.min(y, 0) * EARTH + x * EARTH;
        };
        const angle = angles.reduce((best, a) => (free(a) > free(best) + 1e-9 ? a : best));
        const [x, y] = place(EARTH, angle + turn);
        tag.at[0] = MIDDLE[0] + x * far + Math.sign(x) * 0.08;
        tag.at[1] = Math.max(0.5, MIDDLE[1] + y * far);
        if (on) {
            const [toX, toY] = place(EARTH * on, angle);
            tag.to[0] = toX;
            tag.to[1] = toY;
        }
    };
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
        tags: tags,
        handles: [],
        draw(state) {
            turned.forEach((group) => {
                group.rotation.z = -state.place * Math.PI / 180;
            });
            ['p', 's', 'faint'].forEach((wave) => {
                drawn[wave].visible = state.shows[wave] && state.rays;
                drawn[wave].upTo(state.minutes);
                fronts[wave].visible = state.shows[wave] && state.fronts;
                // P shakes the ground along its way, S across it.
                front(fronts[wave], state[wave], state.shake * SHAKE, wave === 's' ? 90 : 0);
            });
            // They are marked all the time, and get dark once all waves are through.
            Object.entries(shades).forEach(([wave, band]) => {
                band.material = paint(state.shadows && state.shows[wave] ? COLOURS.shadow : COLOURS.shade, {light: true});
            });
            const [x, y] = place(EARTH, state.station + state.place);
            nodes.station.position.set(MIDDLE[0] + x, MIDDLE[1] + y, MIDDLE[2]);
            nodes.station.rotation.z = -(state.station + state.place) * Math.PI / 180;
            lead(state);
            // The crust's name on the side that is further from the earthquake's.
            const apart = (angle) => Math.abs((angle - state.place + 540) % 360 - 180);
            const rim = apart(-50) >= 50 ? -50 : 50;
            tags.crust.at[0] = Math.sign(rim) * 0.78;
            tags.crust.to[0] = Math.sign(rim) * 0.38;
            name(tags.quake, [0], 1.16, state.place);
            name(tags.station, [state.station], 1.3, state.place);
            // Not where the station's name is.
            const free = Math.abs(state.station - 112) < 15 ? 130 : 112;
            name(tags.pshadow, [free, -free], 1.36, state.place, 1.07);
            name(tags.sshadow, [144, -144], 1.4, state.place, 1.15);
            write(state);
        },
        dispose() {
            line.dispose();
            Object.values(chosen).filter(Boolean).forEach((made) => made.geometry.dispose());
        },
    };
};
