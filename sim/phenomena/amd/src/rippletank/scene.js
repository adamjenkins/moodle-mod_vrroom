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
 * The picture of a ripple tank, 3.5 times as large as it is: the water, the two dippers, the lines that stay, a chosen place.
 *
 * @module     vrroomsim_phenomena/rippletank/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {NEAR, TANK, curve, height} from 'vrroomsim_phenomena/rippletank/model';

/** One cm of the tank here (m), the water's height, and the height of a ripple of 1. */
const CM = 0.035;
const LEVEL = 0.9;
const HIGH = 0.022;

/** The water's middle in the tank, cm. */
const [ACROSS, ALONG] = [(TANK.left + TANK.right) / 2, (TANK.back + TANK.front) / 2];
const WIDE = TANK.right - TANK.left;

/** Squares of the water's shape along each side; its colour is reckoned for every point that one sees. */
const SQUARES = 160;

/** The lines that stay: how wide, from point to point and how high over the water (cm, cm, m), and how many pieces at most. */
const LINE = {wide: 0.14, step: 0.4, over: 0.04, pieces: 3000};
/** The lines keep so far away from the dippers and the space between them (cm). */
const CLEAR = 0.7;
/** Marks on the two ways, one for each ripple. */
const MARKS = 60;

export const create = (THREE, {parent, kit}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['tank', 'water', 'dippers', 'calm', 'strong', 'place', 'ways'].map((id) => {
        const made = new THREE.Group();
        parent.add(made);
        return [id, made];
    }));
    const x = (cm) => (cm - ACROSS) * CM;
    const z = (cm) => (cm - ALONG) * CM;
    const steel = kit.paint(0x5b6570, {metal: 0.4, rough: 0.5});
    const side = WIDE * CM;

    nodes.tank.add(kit.piece([-1, 1].flatMap((k) => [
        shape.box(0.03, 0.09, side + 0.06, [k * (side / 2 + 0.015), LEVEL - 0.02, 0]),
        shape.box(side, 0.09, 0.03, [0, LEVEL - 0.02, k * (side / 2 + 0.015)]),
        ...[-1, 1].map((m) => shape.box(0.05, LEVEL - 0.065, 0.05, [k * side / 2, (LEVEL - 0.065) / 2, m * side / 2])),
    ]), steel), kit.piece([shape.box(side, 0.01, side, [0, LEVEL - 0.06, 0])], kit.paint(0x22303c)));

    // The water: the graphics card reckons how high it is at each point, as swing() and height() do in the model.
    const net = new THREE.PlaneGeometry(side, side, SQUARES, SQUARES).rotateX(-Math.PI / 2);
    // The picture is only white; with one the resting form shows the water as it is, and doesn't copy it as a flat sheet.
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.needsUpdate = true;
    const skin = new THREE.MeshBasicMaterial({map: white});
    const now = {
        ripple: {value: new THREE.Vector2()},
        dippers: {value: [new THREE.Vector2(), new THREE.Vector2()]},
        middle: {value: new THREE.Vector2(ACROSS, ALONG)},
    };
    skin.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, now);
        const height = `
            uniform vec2 ripple;
            uniform vec2 dippers[2];
            uniform vec2 middle;
            varying vec2 vPlace;
            float rippled(vec2 place) {
                float high = 0.0;
                for (int i = 0; i < 2; i++) {
                    float r = distance(place, vec2(dippers[i].x, 0.0));
                    high += dippers[i].y * sqrt(${NEAR.toFixed(3)} / max(r, ${NEAR.toFixed(3)})) * cos(ripple.x * r - ripple.y);
                }
                return high;
            }`;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>${height}`)
            .replace('#include <begin_vertex>', `#include <begin_vertex>
                vPlace = position.xz / ${CM} + middle;
                transformed.y += ${HIGH} * rippled(vPlace);`);
        // Full light or dark from 0.45 on: far from the dippers the ripples are low.
        shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>${height}`)
            .replace('#include <color_fragment>', `
                vec3 shade = mix(vec3(0.07, 0.23, 0.36), vec3(0.84, 0.94, 0.98), clamp(0.5 + rippled(vPlace) / 0.9, 0.0, 1.0));
                diffuseColor.rgb = pow(shade, vec3(2.2));`);
    };
    const water = kit.mesh(net, skin);
    water.position.y = LEVEL;
    water.frustumCulled = false;
    nodes.water.add(water);

    // The dippers: a ball on a rod each, from a bar above.
    const balls = [0, 1].map(() => {
        const one = kit.piece([shape.ball(0.013, null, 20), shape.rod(0.004, 0.2, [0, 0.1, 0], null, {sides: 10})],
            kit.paint(0xe07b1a, {rough: 0.4}));
        nodes.dippers.add(one);
        return one;
    });
    nodes.dippers.add(kit.piece([shape.box(side + 0.1, 0.03, 0.04, [0, LEVEL + 0.24, z(0)]),
        ...[-1, 1].map((k) => shape.box(0.03, 0.3, 0.04, [k * (side / 2 + 0.045), LEVEL + 0.105, z(0)]))], steel));

    // The lines that stay, flat bands over the water: strong ones unbroken, calm ones in dashes.
    const over = LEVEL + LINE.over;
    const band = (node, colour, dashed) => {
        const points = new Float32Array(LINE.pieces * 18);
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
        const made = kit.mesh(geometry, kit.paint(colour, {light: true, both: true}));
        made.frustumCulled = false;
        made.userData.plain = true;
        node.add(made);
        let before = '';
        return (differences, apart) => {
            const key = [apart, ...differences].join(' ');
            if (key === before) {
                return;
            }
            before = key;
            let n = 0;
            differences.forEach((difference) => {
                const list = curve(difference, apart, LINE.step);
                list.slice(1).forEach((to, i) => {
                    const from = list[i];
                    const free = [from, to].every((at) => Math.hypot(...at) > apart / 2 + CLEAR);
                    if (!free || n === LINE.pieces || (dashed && i % 3 === 2)) {
                        return;
                    }
                    // Across the piece, half the band's width.
                    const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
                    const half = LINE.wide / 2 / Math.hypot(dx, dz);
                    const corner = (at, k) => [x(at[0] - k * dz * half), over, z(at[1] + k * dx * half)];
                    const [a, b, c, d] = [corner(from, 1), corner(from, -1), corner(to, 1), corner(to, -1)];
                    points.set([...a, ...c, ...b, ...b, ...c, ...d], 18 * n++);
                });
            });
            points.fill(0, 18 * n);
            geometry.setDrawRange(0, 6 * n);
            geometry.attributes.position.needsUpdate = true;
        };
    };
    const calm = band(nodes.calm, 0xffffff, true);
    const strong = band(nodes.strong, 0xffa53d, false);

    // The chosen place, and the ways to it from the dippers with a mark for each whole ripple.
    const pin = kit.piece([shape.rod(0.004, 0.16, [0, 0.08, 0], null, {sides: 10}), shape.ball(0.016, [0, 0.165, 0], 20)],
        kit.paint(0xe0447c, {rough: 0.4}));
    const float = kit.mesh(shape.rod(0.02, 0.008, null, null, {sides: 24}), kit.paint(0xe0447c, {rough: 0.4}));
    nodes.place.add(pin, float);
    const ways = [0, 1].map(() => {
        const paint = kit.paint(0xf6d04d, {light: true});
        const rod = kit.mesh(shape.rod(0.0028, 1, [0, 0.5, 0], null, {sides: 8}), paint);
        const marks = kit.swarm(MARKS, shape.ball(0.008, null, 8), paint);
        nodes.ways.add(rod, marks);
        return {rod, marks};
    });
    const up = new THREE.Vector3(0, 1, 0);

    return {
        nodes,
        tags: {
            dippers: {at: [0.45, 1.36, z(0)], to: [0.3, LEVEL + 0.25, z(0)]},
            place: {at: [0.62, 1.3, 0.35], to: [0, 0.17, 0]},
            water: {at: [-0.8, 1.2, 0.35], to: [-0.5, LEVEL, 0.35]},
        },
        draw(s, v) {
            const cos = Math.cos(s.phase);
            now.ripple.value.set(s.k, s.phase);
            now.dippers.value.forEach((dipper, i) => dipper.set(...(s.dippers[i] ? [s.dippers[i].x, s.dippers[i].way] : [0, 0])));

            balls.forEach((ball, i) => {
                const dipper = s.dippers[i];
                ball.visible = !!dipper;
                ball.position.set(x(dipper ? dipper.x : 0), LEVEL + 0.008 + (dipper ? dipper.way * HIGH * cos : 0), z(0));
            });
            calm(v.marked > 0 ? s.lines.calm : [], v.apart);
            strong(v.marked > 1 ? s.lines.strong : [], v.apart);

            const [px, pz] = [x(s.point.x), z(s.point.z)];
            nodes.place.position.set(px, LEVEL, pz);
            float.position.y = HIGH * height(s.point.x, s.point.z, s);
            ways.forEach(({rod, marks}, i) => {
                const dipper = s.dippers[i];
                const from = new THREE.Vector3(x(dipper ? dipper.x : 0), over + 0.012, z(0));
                const way = new THREE.Vector3(px, over + 0.012, pz).sub(from);
                const long = way.length();
                rod.visible = marks.visible = !!dipper && long > 1e-6;
                rod.position.copy(from);
                rod.scale.y = rod.visible ? long : 1;
                rod.quaternion.setFromUnitVectors(up, rod.visible ? way.clone().divideScalar(long) : up);
                const count = rod.visible ? Math.min(MARKS, Math.floor(s.point.ways[i] / s.length + 1e-9)) : 0;
                for (let n = 0; n < count; n++) {
                    const at = from.clone().addScaledVector(way, (n + 1) * s.length / s.point.ways[i]);
                    marks.put(n, at.x, at.y, at.z);
                }
                marks.shown(count);
            });
        },
        dispose() {
            white.dispose();
            skin.dispose();
            Object.values(nodes).forEach((made) => parent.remove(made));
        },
    };
};
