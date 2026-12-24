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
 * The picture of two balls thrown together, one with air and one without: a field in small, the balls, their trails and arrows.
 *
 * @module     vrroomsim_phenomena/projectile/scene
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {DOTS, MARK} from 'vrroomsim_phenomena/projectile/model';

/** Metres here for one metre of the field, up and along alike; where the throw begins, and the field's height. */
const SMALL = 0.0225;
const LEFT = -1.05;
const FIELD = 0.6;

/** The two balls fly side by side: the one in air in front. */
const LANES = {free: -0.04, air: 0.04};
const COLOURS = {free: 0x9d92ff, air: 0xe07b1a};

/** A ball's radius here, and the arrows: m for one m/s, and m for the ball's own weight. */
const BALL = 0.017;
const SPEED = 0.006;
const WEIGHT = 0.1;

/** Arrows are drawn as if so much nearer (m): at a landing they point into the ground, and are seen all the same. */
const NEARER = 0.3;
/** The weight is drawn so far beside the ball's middle (m): there it doesn't hide the downward part of the velocity. */
const ASIDE = 0.024;
/** The metres stand so far below the field's edge (m). */
const SIGNS = 0.18;
/** An arrow shorter than this has no name beside it (m). */
const NAMED = 0.02;

export const create = (THREE, {parent, kit, words = {}}) => {
    const {shape} = kit;
    const nodes = Object.fromEntries(['field', 'launcher', 'freeball', 'airball', 'freetrail', 'airtrail', 'speed', 'forces']
        .map((id) => {
            const made = new THREE.Group();
            parent.add(made);
            return [id, made];
        }));
    const place = ([x, y], lane) => [LEFT + x * SMALL, FIELD + BALL + y * SMALL, lane];

    // The field: a table with grass, and a line across it every ten metres. Where the throw begins it is open for the launcher.
    const [from, to, open] = [-1.15, 1.15, LEFT + 0.03];
    nodes.field.add(kit.piece([shape.box(to - open, 0.05, 0.4, [(open + to) / 2, FIELD - 0.0275, 0]),
        shape.box(0.015, 0.05, 0.4, [from + 0.0075, FIELD - 0.0275, 0]),
        ...[-1, 1].map((side) => shape.box(open - from, 0.05, 0.04, [(from + open) / 2, FIELD - 0.0275, 0.18 * side]))],
    kit.paint(0x5f8f4e, {rough: 0.9})),
        kit.piece([-0.95, 0.95].flatMap((x) => [-0.15, 0.15].map((z) => shape.box(0.05, FIELD - 0.058, 0.05,
            [x, (FIELD - 0.058) / 2, z]))), kit.paint(0x5b6570, {metal: 0.4, rough: 0.5})),
        kit.piece([...Array.from({length: 9}, (_, i) => shape.box(0.004, 0.003, 0.4,
            [LEFT + (i + 1) * 10 * SMALL, FIELD - 0.0015, 0])),
            ...[-1, 1].map((side) => shape.box(0.004, 0.003, 0.04, [LEFT, FIELD - 0.0015, 0.18 * side]))],
            kit.paint(0xf4f6f0)));
    [0, 20, 40, 60, 80].forEach((metres) => {
        const sign = kit.plate(`${metres} m`);
        if (sign) {
            // In front and below the edge: there no name of a force comes in the way, not even at a landing.
            sign.position.set(LEFT + metres * SMALL, FIELD - SIGNS, 0.21);
            nodes.field.add(sign);
        }
    });
    nodes.field.add(kit.piece([0, 20, 40, 60, 80].map((metres) => shape.box(0.004, SIGNS - 0.02, 0.003,
        [LEFT + metres * SMALL, FIELD - 0.006 - (SIGNS - 0.02) / 2, 0.202])), kit.paint(0xf4f6f0)));

    // The ground reaches up to the tubes, however they lean: a ball that comes down near them lies on it.
    const lid = kit.mesh(shape.box(1, 0.02, 0.32), kit.paint(0x5f8f4e, {rough: 0.9}));
    nodes.field.add(lid);

    // The launcher: two short tubes that lean together; their mouths are where the throw begins.
    const tubes = new THREE.Group();
    tubes.add(kit.piece(Object.values(LANES).map((z) => shape.pipe(BALL * 1.05, BALL * 1.4, 0.07, [0, -0.035, z], null, 32)),
        kit.paint(0x39424c, {metal: 0.5, rough: 0.4})));
    nodes.launcher.add(tubes);
    tubes.position.set(LEFT, FIELD + BALL, 0);

    const own = [];
    const nearer = (colour) => {
        const made = kit.paint(colour, {light: true}).clone();
        made.onBeforeCompile = (shader) => {
            shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
                vec4 nearer = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + ${NEARER.toFixed(3)}, -0.15), 1.0);
                gl_Position.z = nearer.z / nearer.w * gl_Position.w;`);
        };
        made.customProgramCacheKey = () => 'vrroom-projectile-nearer';
        own.push(made);
        return made;
    };

    const balls = Object.fromEntries(['free', 'air'].map((id) => {
        // Told apart by more than their colour: round marks on the one trail, square ones on the other.
        const paint = kit.paint(COLOURS[id], {rough: 0.5});
        const ball = kit.mesh(shape.ball(BALL, null, 28), paint);
        nodes[`${id}ball`].add(ball);
        const trail = nodes[`${id}trail`];
        const dots = kit.swarm(DOTS, shape.ball(0.0032, null, 8), kit.paint(COLOURS[id], {light: true}));
        const marks = kit.swarm(26, id === 'free' ? shape.ball(0.01, null, 14) : shape.box(0.014, 0.014, 0.014), paint);
        trail.add(dots, marks);
        const shown = nearer(COLOURS[id]);
        return [id, {dots, marks, arrow: kit.arrow(shown, 0.004), along: kit.arrow(shown, 0.002), up: kit.arrow(shown, 0.002)}];
    }));
    Object.values(balls).forEach((ball) => nodes.speed.add(ball.arrow, ball.along, ball.up));
    const [yellow, red] = [0xf2c53d, 0xd13c6a].map(nearer);
    const forces = Object.fromEntries([['free', yellow, words.weight], ['air', yellow, words.weight], ['drag', red, words.drag]]
        .map(([id, paint, name]) => {
            const [arrow, sign] = [kit.arrow(paint, 0.005), name ? kit.plate(name, NEARER) : null];
            nodes.forces.add(arrow);
            if (sign) {
                nodes.forces.add(sign);
            }
            return [id, {arrow, sign}];
        }));
    const force = ({arrow, sign}, at, [fx, fy], [side, up]) => {
        point(arrow, at, [at[0] + fx, at[1] + fy, at[2]]);
        if (sign) {
            sign.visible = Math.hypot(fx, fy) > NAMED;
            // Beyond its point and a little to the side: no name covers its arrow or that of the other ball.
            sign.position.set(...(sign.visible ? [at[0] + fx + side, at[1] + fy + up, at[2]] : [0, 0, 0]));
        }
    };
    // An arrow without length is hidden, always in the same place: the same moment is always the same picture.
    const point = (arrow, from, to) => {
        if (!arrow.set(from, to).visible) {
            arrow.set([0, 0, 0], [0, 1, 0]).visible = false;
        }
    };
    const each = Math.round(MARK / 0.05);

    return {
        nodes,
        tags: {
            airball: {at: [0.1, 1.84, 0.07], to: [0, BALL, 0]},
            freeball: {at: [0.95, 1.84, -0.07], to: [0, BALL, 0]},
            launcher: {at: [LEFT + 0.05, 1.05, 0], to: [LEFT, FIELD + 0.05, 0]},
        },
        draw(s, v) {
            tubes.rotation.z = (v.angle - 90) * Math.PI / 180;
            const edge = LEFT + BALL * 1.4 * Math.sin(v.angle * Math.PI / 180) + 0.001;
            lid.scale.x = open - edge;
            lid.position.set((open + edge) / 2, FIELD - 0.0125, 0);
            [['free', s.free], ['air', s.held]].forEach(([id, ball]) => {
                const lane = LANES[id];
                const at = place([ball.x, ball.y], lane);
                nodes[`${id}ball`].position.set(...at);
                const {dots, marks, arrow, along, up} = balls[id];
                dots.shown(ball.trail.length);
                marks.shown(Math.floor((ball.trail.length - 1) / each) + 1);
                ball.trail.forEach((point, i) => {
                    dots.put(i, ...place(point, lane));
                    if (i % each === 0) {
                        marks.put(i / each, ...place(point, lane));
                    }
                });
                const [vx, vy] = ball.speed.map((x) => x * SPEED);
                point(arrow, at, [at[0] + vx, at[1] + vy, lane]);
                point(along, at, [at[0] + vx, at[1], lane]);
                point(up, at, [at[0], at[1] + vy, lane]);
            });
            // The forces, in weights of the ball; on the ground there is nothing to show.
            const {free, held} = s;
            const inweights = (ball, one) => one.map((x) => (ball.down ? 0 : x * WEIGHT / Math.abs(ball.weight[1])));
            const at = place([held.x, held.y], LANES.air + BALL + 0.006);
            const drag = inweights(held, held.drag);
            const [mine, other] = [[at[0] - ASIDE, at[1], at[2]],
                place([free.x, free.y], LANES.free + BALL + 0.006).map((x, i) => (i ? x : x - ASIDE))];
            force(forces.air, mine, inweights(held, held.weight), [-0.09, -0.045]);
            force(forces.free, other, inweights(free, free.weight), [-0.09, -0.045]);
            // Beyond its point, but never as low as the name of the weight.
            force(forces.drag, at, drag, [Math.min(0, -ASIDE - drag[0]) - 0.16, Math.max(0, -0.06 - drag[1])]);
            // Two arrows side by side have one name together; nor does the second one cover what belongs to the ball in air.
            const second = forces.free.sign;
            const near = ([x, y], wide, high = 0.09) => Math.abs(x - second.position.x) < wide
                && Math.abs(y - second.position.y) < high;
            const by = ({sign}, wide) => sign && sign.visible && near(sign.position.toArray(), wide);
            const [vx, vy] = held.speed.map((x) => x * SPEED / 2);
            if (second && second.visible && (by(forces.air, 0.2) || by(forces.drag, 0.26)
                || (!held.down && near([at[0] + vx, at[1] + vy], 0.13 + Math.abs(vx), 0.08 + Math.abs(vy))))) {
                second.visible = false;
                second.position.set(0, 0, 0);
            }
        },
        dispose() {
            own.forEach((made) => made.dispose());
            Object.values(nodes).forEach((made) => parent.remove(made));
        },
    };
};
