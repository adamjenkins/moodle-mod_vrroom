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
 * The picture of a thin lens on an optical bench: an arrow, three rays from its tip, the image and a screen.
 *
 * Everything lies along x, the light going from left to right. Heights are drawn larger than distances, all of them alike, so
 * that rays still meet where they do.
 *
 * @module     vrroomsim_phenomena/lenses/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {ARROW, RADIUS, brightness, thickness} from 'vrroomsim_phenomena/lenses/model';

/** Metres for a centimetre: along the bench, and across it. */
const ALONG = 0.016;
const ACROSS = 0.064;

/** The height of the axis, the place of the lens, and the ends of the bench (cm from the lens). */
const AXIS = 1.15;
const LENS = 0.12;
const ENDS = [-75, 60];

/** Rays and images are drawn as far from the axis as this (m). */
const FITS = 0.5;

/** Where the rail is: behind the light, so that it hides none (m). */
const BACK = -0.12;

/** The screen's width (m), and how many points of light it has across. */
const WIDE = 0.44;
const DOTS = 128;

/** The lens is drawn so many times thicker than it is, or one could not tell its shape from the side. */
const THICK = 3;

/** The three rays: no colours of light, which a lens would bend differently; each has its number too. */
const RAYS = {parallel: ['ray1', 0x1fa39a], middle: ['ray2', 0xb8609f], focal: ['ray3', 0xe9dfc3], lower: ['ray4', 0x9ab36b]};
const ORANGE = 0xff9a1f;

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    const node = () => {
        const made = new THREE.Group();
        parent.add(made);
        return made;
    };
    const nodes = Object.fromEntries(['arrow', 'lens', 'rail', 'ray1', 'ray2', 'ray3', 'ray4', 'traced', 'image', 'screen', 'focus']
        .map((id) => [id, node()]));
    const x = (cm) => LENS + cm * ALONG;

    // The bench: a rail on two feet.
    const long = (ENDS[1] - ENDS[0]) * ALONG;
    nodes.rail.add(kit.piece([
        shape.box(long, 0.03, 0.08, [0, 0.52, BACK]),
        ...[-0.85, 0.85].flatMap((at) => [shape.box(0.05, 0.48, 0.05, [at, 0.27, BACK]),
            shape.box(0.08, 0.03, 0.4, [at, 0.015, BACK])]),
    ], kit.paint(0x5b6570, {metal: 0.5, rough: 0.45})));
    // The axis.
    nodes.rail.add(kit.mesh(shape.rod(0.0015, long, [0, AXIS, 0], [0, 0, Math.PI / 2], {sides: 8}),
        kit.paint(0x8a94a0, {light: true})));

    // An arrow one high, with a flag on one side: so one sees that a real image is turned, not only upside down.
    const pointed = (material) => {
        const group = new THREE.Group();
        group.add(kit.piece([
            shape.rod(0.065, 0.76, [0, 0.38, 0], null, {sides: 16}),
            shape.rod(0.17, 0.24, [0, 0.88, 0], null, {top: 0, sides: 20}),
            shape.box(0.07, 0.2, 0.28, [0, 0.5, 0.18]),
        ], material));
        return group;
    };
    // What stands on the rail: a foot and a post, behind the light, and an arm to what it holds.
    const post = (group, top) => group.add(kit.piece([
        shape.rod(0.007, top - 0.56, [0, (top + 0.56) / 2 - AXIS, BACK], null, {sides: 12}),
        shape.box(0.05, 0.03, 0.09, [0, 0.55 - AXIS, BACK]),
        shape.box(0.012, 0.012, -BACK + 0.007, [0, top - AXIS - 0.006, BACK / 2]),
    ], kit.paint(0x39424c, {metal: 0.4})));

    const arrow = pointed(kit.paint(ORANGE, {light: true}));
    arrow.scale.setScalar(ARROW * ACROSS);
    nodes.arrow.add(arrow);
    post(nodes.arrow, AXIS);

    // The lens: a new shape when its focal length changes.
    const glass = kit.paint(0xc4ecff, {clear: 0.5, rough: 0.08});
    let lens = null;
    let edge = null;
    let shown = null;
    const grind = (f) => {
        if (shown === f) {
            return;
        }
        shown = f;
        if (lens) {
            nodes.lens.remove(lens, edge);
            lens.geometry.dispose();
            edge.geometry.dispose();
        }
        const steps = Array.from({length: 17}, (_, i) => RADIUS * i / 16);
        const half = (r) => thickness(f, r) / 2 * ALONG * THICK;
        const outline = [...steps.map((r) => [r * ACROSS, -half(r)]),
            ...steps.slice().reverse().map((r) => [r * ACROSS, half(r)])];
        lens = kit.mesh(shape.lathe(outline, null, [0, 0, -Math.PI / 2]), glass);
        // Its outline, seen from the side: thicker or thinner in the middle.
        const side = outline.map(([r, x]) => [x, r, 0]);
        const round = side.concat(side.slice(1, -1).reverse().map(([x, y]) => [x, -y, 0]));
        edge = kit.piece(round.map((from, i) => {
            const to = round[(i + 1) % round.length];
            const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
            return shape.rod(0.0022, Math.hypot(dx, dy) + 0.002, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0],
                [0, 0, Math.atan2(-dx, dy)], {sides: 6});
        }), kit.paint(0xf2fbff, {light: true}));
        nodes.lens.add(lens, edge);
    };
    const rim = RADIUS * ACROSS;
    nodes.lens.position.set(LENS, AXIS, 0);
    post(nodes.lens, AXIS - rim);
    // The cover on the upper half, on the arrow's side.
    const cover = kit.mesh(shape.rod(rim, 0.006, null, null, {sides: 40}), kit.paint(0x20262c));
    cover.geometry.dispose();
    cover.geometry = new THREE.CylinderGeometry(rim, rim, 0.006, 40, 1, false, 0, Math.PI);
    cover.rotation.z = Math.PI / 2;
    // In the lens's middle, where the rays bend: none goes through it.
    cover.position.y = 0.004;
    nodes.lens.add(cover);

    // A line between two points: a rod one long, stretched; for a line that is only thought, one of dashes.
    const up = new THREE.Vector3(0, 1, 0);
    const way = new THREE.Vector3();
    const line = (group, material, dashes) => {
        const list = dashes ? Array.from({length: dashes}, (_, i) =>
            shape.rod(1, 0.5 / dashes, [0, (i + 0.5) / dashes, 0], null, {sides: 8}))
            : [shape.rod(1, 1, [0, 0.5, 0], null, {sides: 10})];
        const made = kit.piece(list, material);
        group.add(made);
        // Without points it is hidden, at one and the same place: the same moment is always the same picture.
        made.set = (from = [0, 0], to = from) => {
            way.set(x(to[0]) - x(from[0]), (to[1] - from[1]) * ACROSS, 0);
            const far = way.length();
            made.visible = far > 1e-4;
            made.position.set(x(from[0]), AXIS + from[1] * ACROSS, 0);
            made.quaternion.setFromUnitVectors(up, made.visible ? way.divideScalar(far) : up);
            made.scale.set(dashes ? 0.0026 : 0.003, Math.max(1e-4, far), dashes ? 0.0026 : 0.003);
        };
        return made;
    };
    const rays = Object.entries(RAYS).map(([id, [part, colour]], i) => {
        const material = kit.paint(colour, {light: true});
        const number = kit.plate(String(i + 1));
        if (number) {
            number.scale.multiplyScalar(0.75);
            nodes[part].add(number);
        }
        return {id, number, inward: line(nodes[part], material), out: line(nodes[part], material),
            back: line(nodes.traced, material, 28)};
    });

    const toward = line(nodes.traced, kit.paint(RAYS.focal[1], {light: true}), 14);

    // The image: as it is where light meets, paler where lines only seem to.
    // A real one is only an outline: on the screen the light itself is the image.
    const [bright, dim] = [0.9, 0.4].map((clear) => kit.paint(ORANGE, {clear, light: true}));
    const real = new THREE.Group();
    const flat = [[-0.09, 0], [-0.09, 0.72], [-0.24, 0.72], [0, 1], [0.24, 0.72], [0.09, 0.72], [0.09, 0]];
    const flag = [[0.09, 0.38], [0.34, 0.38], [0.34, 0.62], [0.09, 0.62]];
    const strokes = (points, closed) => points.slice(closed ? 0 : 1).map((to, i) => {
        const from = points[closed ? (i || points.length) - 1 : i];
        const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
        return shape.rod(0.026, Math.hypot(dx, dy) + 0.03, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0],
            [0, 0, Math.atan2(-dx, dy)], {sides: 8});
    });
    // Seen from the side, and seen along the bench, with the flag.
    const outline = kit.piece([...strokes(flat, true), ...[...strokes(flat, true), ...strokes(flag, false)]
        .map((one) => one.rotateY(-Math.PI / 2))], bright);
    real.add(outline);
    const virtual = pointed(kit.paint(0xa58bff, {clear: 0.85, light: true}));
    nodes.image.add(real, virtual);

    // The screen, thin enough to see the light on it from both sides, and that light.
    const wide = WIDE;
    nodes.screen.add(kit.mesh(shape.box(0.004, wide, wide), kit.paint(0xe9edf1, {clear: 0.45})));
    post(nodes.screen, AXIS - wide / 2);
    // How bright each of its points is, as a picture on it.
    const light = new Uint8Array(DOTS * DOTS * 4);
    const picture = new THREE.DataTexture(light, DOTS, DOTS);
    picture.magFilter = picture.minFilter = THREE.LinearFilter;
    picture.colorSpace = THREE.SRGBColorSpace;
    const glow = new THREE.MeshBasicMaterial({map: picture, transparent: true, depthWrite: false, side: THREE.DoubleSide});
    // Its first line is the lowest, its left the side of -z.
    const lit = kit.mesh(new THREE.PlaneGeometry(wide, wide).rotateY(-Math.PI / 2), glow, [-0.004, 0, 0]);
    nodes.screen.add(lit);
    let before = '';
    const shine = (s, v) => {
        const now = [s.drawn, s.spread, v.cover].join(' ');
        if (now === before) {
            return;
        }
        before = now;
        const cm = (i) => ((i + 0.5) / DOTS - 0.5) * wide / ACROSS;
        const all = brightness(s, v, Array.from({length: DOTS}, (_, i) => cm(i)));
        for (let i = 0; i < DOTS * DOTS; i++) {
            light.set([255, 154, 31, Math.round(255 * Math.min(1, all[i]))], i * 4);
        }
        picture.needsUpdate = true;
    };

    nodes.focus.position.y = AXIS;
    const foci = [-1, 1].map(() => {
        const made = kit.mesh(shape.ball(0.01, null, 16), kit.paint(0xffd43b, {light: true}));
        nodes.focus.add(made);
        return made;
    });

    return {
        nodes,
        tags: {
            arrow: {at: [-0.95, 1.62, 0], to: [0, ARROW * ACROSS, 0]},
            focus: {at: [-0.4, 1.62, 0]},
            lens: {at: [LENS, 1.62, 0], to: [0, rim, 0]},
            screen: {at: [0.75, 1.62, 0], to: [0, wide / 2, 0]},
        },
        draw(s, v) {
            nodes.arrow.position.set(x(-s.from), AXIS, 0);
            grind(s.f);
            cover.visible = !!v.cover;
            const far = Math.abs(s.f);
            nodes.focus.position.x = x(-far);
            foci[1].position.x = 2 * far * ALONG;

            rays.forEach((parts, i) => {
                const ray = s.rays.find((one) => one.id === parts.id);
                // To the end of the bench, or to where it leaves the picture.
                const on = (to) => {
                    const room = (FITS / ACROSS - Math.sign(ray.after * to) * ray.y) / Math.max(1e-9, Math.abs(ray.after));
                    const end = Math.sign(to) * Math.min(Math.abs(to), room);
                    return [[0, ray.y], [end, ray.y + ray.after * end]];
                };
                const through = ray && ray.through;
                parts.inward.set(...(ray && ray.meets ? [[-s.from, ARROW], [0, ray.y]] : []));
                if (parts.number) {
                    parts.number.visible = !!(ray && ray.meets);
                    // Beside each other; with a diverging lens on the arrow's side of the image.
                    const from = -(s.f > 0 ? [0.28, 0.55, 0.28, 0.42] : [0.6, 0.48, 0.8, 0.7])[i] * s.from;
                    parts.number.position.set(x(from), AXIS + (ray ? ray.y + ray.before * from : 0) * ACROSS, 0.01);
                }
                parts.out.set(...(through ? on(ENDS[1]) : []));
                parts.back.set(...(through && s.at !== null && s.at < 0 ? on(Math.max(s.at, ENDS[0])) : []));
            });

            const fits = s.at !== null && s.at >= ENDS[0] && s.at <= ENDS[1] && Math.abs(s.height) * ACROSS <= FITS;
            real.visible = fits && s.at > 0;
            virtual.visible = fits && s.at < 0;
            const high = fits ? s.height * ACROSS : 1;
            nodes.image.position.set(x(fits ? s.at : 0), AXIS, 0);
            [real, virtual].forEach((image) => image.scale.set(Math.abs(high), high, high));

            outline.material = v.cover ? dim : bright;
            // From the near focal point to an arrow nearer than it: ray 3 only seems to come from there.
            const behind = s.f > 0 && s.from < s.f && s.rays.find((ray) => ray.id === 'focal').meets;
            toward.set(...(behind ? [[-s.f, 0], [-s.from, ARROW]] : []));

            nodes.screen.position.set(x(s.screen), AXIS, 0);
            shine(s, v);
        },
        dispose() {
            picture.dispose();
            glow.dispose();
            Object.values(nodes).forEach((made) => parent.remove(made));
        },
    };
};
