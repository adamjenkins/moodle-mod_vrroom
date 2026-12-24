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
 * A throw with and without air: the Checks of its fact sheet (dev-docs phenomena/facts/13-projectile.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_projectile.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {check, phenomenon} from './support/phenomenon.mjs';
import {BALL, G, ends, fly, slowing, terminal, vacuum} from '../../sim/phenomena/amd/src/projectile/model.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createKit} = await import('../../sim/phenomena/amd/src/kit.js');
const {create} = await import('../../sim/phenomena/amd/src/projectile/scene.js');

const {model, start} = await phenomenon('projectile');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const out = (values = {}, turn = 0) => {
    const v = Object.assign({}, start, values);
    return model.measure(model.state(turn, v), v);
};
/** As the room rounds a moment. */
const rounded = (turn) => Math.round(turn * 1e6) / 1e6;
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.state(rounded(model.moments(v)[id]), v);
};
/** The angle with the longest range, of those from 30 to 60 degrees. */
const best = (range) => {
    let [angle, far] = [0, 0];
    for (let a = 30; a <= 60; a += 0.25) {
        const r = range(a);
        [angle, far] = r > far ? [a, r] : [angle, far];
    }
    return angle;
};

check('C1', 'without air, 30 m/s at 45 degrees', () => {
    const o = out();
    near(o.freerange, 91.77, 0.01);
    near(o.freeheight, 22.94, 0.01);
    near(o.freetime, 4.326, 0.001);
});

check('C2', 'without air, 30 and 60 degrees go equally far', () => {
    [30, 60].forEach((angle) => near(out({angle}).freerange, 79.48, 0.01));
});

check('C3', 'without air, 45 degrees goes farthest', () => {
    [10, 30].forEach((speed) => assert.equal(best((a) => vacuum(speed, a).land.at[0]), 45));
});

check('C4', 'in air, 30 m/s at 45 degrees', () => {
    const o = out();
    near(o.airrange, 43.79, 43.79 * 0.005);
    near(o.airheight, 14.59, 14.59 * 0.005);
    near(o.airtime, 3.429, 3.429 * 0.005);
    // The top is past the middle.
    const {top} = ends(fly({speed: 30, angle: 45, k: slowing(BALL.mass)}));
    near(top.t, 1.58, 0.005);
    near(top.at[0], 24.9, 0.05);
});

check('C5', 'a published case (Tatum)', () => {
    const {top, land} = ends(fly({speed: 90.5, angle: 60, k: 0.0177, g: 9.8}));
    near(land.at[0], 79, 0.1);
    near(top.at[1], 62.4, 0.1);
    near(land.t, 7.1, 0.05);
});

check('C6', 'in air, straight up', () => {
    near(out({angle: 90}).airheight, 27.13, 0.01);
    near(out({angle: 90}).airrange, 0, 1e-9);
});

check('C7', 'in air, a long fall tends to 23.4 m/s, straight down', () => {
    const [, , vx, vy] = fly({speed: 30, angle: 45, k: slowing(BALL.mass), falls: 30}).pop();
    near(-vy, 23.4, 0.05);
    near(vx, 0, 0.001);
    near(terminal(slowing(BALL.mass)), 23.4, 0.05);
});

check('C8', 'in air, the best angle is below 45 degrees', () => {
    const angle = (speed) => best((a) => ends(fly({speed, angle: a, k: slowing(BALL.mass)})).land.at[0]);
    near(angle(30), 39.5, 0.5);
    [10, 20].forEach((speed) => assert.ok(angle(speed) < 45));
});

check('C9', 'in air, it comes down steeper than it went up, and falls for longer than it rose', () => {
    for (let angle = 10; angle <= 80; angle += 5) {
        const {top, land} = ends(fly({speed: 30, angle, k: slowing(BALL.mass)}));
        assert.ok(Math.atan2(-land.at[3], land.at[2]) * 180 / Math.PI > angle);
        assert.ok(land.t - top.t > top.t);
    }
    const {top, land} = ends(fly({speed: 30, angle: 30, k: slowing(BALL.mass)}));
    near(Math.atan2(-land.at[3], land.at[2]) * 180 / Math.PI, 44.4, 0.1);
    near(top.t, 1.18, 0.005);
    near(land.t - top.t, 1.35, 0.005);
});

check('C10', 'in air, it goes less far, less high and lands sooner', () => {
    for (let angle = 5; angle <= 90; angle += 5) {
        [5, 15, 30].forEach((speed) => {
            const o = out({angle, speed});
            assert.ok(angle === 90 || o.airrange < o.freerange);
            assert.ok(o.airheight < o.freeheight && o.airtime < o.freetime);
        });
    }
});

check('C11', 'twenty times as heavy, the air changes less', () => {
    near(out({heavy: 20}).airrange, 86.3, 0.05);
});

check('C12', 'without air, the mass makes no difference', () => {
    const path = (heavy) => [0.1, 0.3, 0.6].map((turn) => {
        const s = model.state(turn, Object.assign({}, start, {air: 0, heavy}));
        return [s.held.x, s.held.y, s.free.x, s.free.y];
    });
    assert.deepEqual(path(1), path(20));
    path(1).forEach(([x, y, fx, fy]) => assert.deepEqual([x, y], [fx, fy]));
});

check('C13', 'without air, the speed along the ground stays the same', () => {
    const all = [0, 0.2, 0.4, 0.6].map((turn) => model.state(turn, start).free);
    all.forEach((ball) => near(ball.speed[0], 30 * Math.SQRT1_2, 1e-9));
    near((all[2].x - all[1].x) / (all[1].x - all[0].x), 1, 1e-9);
});

test('each named moment shows what its name says', () => {
    assert.deepEqual([at('launch').free.x, at('launch').held.x], [0, 0]);
    // At the top only the part upwards is gone; the weight is not.
    [['airtop', 'held'], ['freetop', 'free']].forEach(([id, which]) => {
        const ball = at(id)[which];
        near(ball.speed[1], 0, 1e-4);
        assert.ok(ball.speed[0] > 5 && ball.weight[1] < 0);
        near(ball.y, ball.height, 1e-3);
    });
    [['airland', 'held'], ['freeland', 'free']].forEach(([id, which]) => near(at(id)[which].y, 0, 1e-3));
    assert.deepEqual(Object.keys(model.moments(Object.assign({}, start, {air: 0}))).sort(), ['freeland', 'freetop', 'launch']);
});

test('drag is against the speed, and 1.65 times the weight at 30 m/s', () => {
    const {held} = model.state(0, start);
    near(Math.hypot(...held.drag) / (BALL.mass * G), 1.65, 0.005);
    near(held.drag[0] * held.speed[1] - held.drag[1] * held.speed[0], 0, 1e-9);
    assert.ok(held.drag[0] * held.speed[0] + held.drag[1] * held.speed[1] < 0);
});

test('at every landing the ball still flies, whatever the throw', () => {
    for (let angle = 5; angle <= 90; angle++) {
        for (let speed = 5; speed <= 30; speed++) {
            [1, 7, 20].forEach((heavy) => {
                const v = {angle, speed, heavy, air: 1};
                const [held, free] = [at('airland', v).held, at('freeland', v).free];
                // Without air it lands as fast as it was thrown; in air slower, and it is still held back.
                near(Math.hypot(...free.speed), speed, 1e-3, JSON.stringify(v));
                assert.ok(!held.down && Math.hypot(...held.speed) > 0.4 * speed && Math.hypot(...held.drag) > 0, JSON.stringify(v));
                assert.ok(held.speed[1] < 0 && free.speed[1] < 0);
            });
        }
    }
    near(Math.hypot(...at('airland').held.speed), 16.5, 0.05);
    near(Math.hypot(...at('freeland').free.speed), 30, 0.001);
});

test('without air for the second ball there are no numbers in air, and it flies as the first', () => {
    const none = ['airspeed', 'drag', 'airrange', 'airheight', 'airtime'];
    [5, 45, 90].forEach((angle) => [0, 0.3, 0.6].forEach((turn) => {
        const [off, on] = [out({angle, air: 0}, turn), out({angle, air: 1}, turn)];
        none.forEach((id) => assert.ok(off[id] === null && on[id] !== null, id));
        const s = model.state(turn, Object.assign({}, start, {angle, air: 0}));
        assert.deepEqual([s.held.x, s.held.y, s.held.trail], [s.free.x, s.free.y, s.free.trail]);
    }));
});

test('both balls have their weight all the time they fly', () => {
    [0, 0.1, 0.3, 0.5].forEach((turn) => {
        const {free, held} = model.state(turn, start);
        assert.deepEqual(free.weight, held.weight);
        assert.ok(free.weight[1] < 0);
        assert.deepEqual(free.drag.map(Math.abs), [0, 0]);
    });
});

/** The scene, with plates as large as those of the kit (Node draws no letters): at most 27 of their 72 lines for a letter. */
const built = async () => {
    const plates = [];
    const kit = Object.assign({}, createKit(THREE), {plate: (text) => {
        const made = new THREE.Object3D();
        plates.push({text, made, wide: 0.05 * (text.length * 27 + 40) / 72});
        return made;
    }});
    const parent = new THREE.Group();
    const made = await create(THREE, {parent, kit, words: {weight: 'Weight', drag: 'Air resistance'}});
    return {made, parent, plates};
};
/** Throws of all kinds, at their moments and all along. */
const throws = (each) => [5, 20, 45, 70, 90].forEach((angle) => [5, 15, 30].forEach((speed) => [1, 5, 20].forEach((heavy) =>
    [0, 1].forEach((air) => {
        const v = Object.assign({}, start, {angle, speed, heavy, air});
        Object.values(model.moments(v)).concat(Array.from({length: 40}, (_, i) => i / 40)).forEach((turn) =>
            each(model.state(rounded(turn), v), v, JSON.stringify({angle, speed, heavy, air, turn})));
    }))));
const box = (node) => new THREE.Box3().setFromObject(node);

test('no name of a force covers another one, the metres or the velocity, wherever the throw goes', async () => {
    const {made, parent, plates} = await built();
    // Seen from in front, sitting and standing: how large each plate looks, on the plane of the balls.
    const seen = ({x, y, z}, eye, wide = 0, high = 0) => {
        const k = 2.6 / (2.6 - z);
        return [x * k - wide * k / 2, x * k + wide * k / 2, eye + (y - eye - high / 2) * k, eye + (y - eye + high / 2) * k];
    };
    const apart = (a, b) => a[1] <= b[0] || b[1] <= a[0] || a[3] <= b[2] || b[3] <= a[2];
    throws((s, v, what) => {
        made.draw(s, v);
        parent.updateMatrixWorld(true);
        const shown = plates.filter((plate) => plate.made.visible);
        const names = shown.filter(({text}) => !text.endsWith(' m'));
        assert.ok([s.free, s.held].every((ball) => ball.down) || names.some(({text}) => text === 'Weight'), what);
        const speeds = made.nodes.speed.children.filter((arrow) => arrow.visible);
        [1.2, 1.45, 1.7].forEach((eye) => {
            const at = shown.map((plate) => seen(plate.made.position, eye, plate.wide, 0.05));
            shown.forEach((one, i) => shown.slice(i + 1).forEach((other, k) =>
                assert.ok(apart(at[i], at[i + 1 + k]), `${one.text} and ${other.text}: ${what}, eye ${eye}`)));
            // The arrow of each ball's velocity itself: its point is seen.
            const mine = plates.filter(({text}) => !text.endsWith(' m'));
            [[0, 0], [0, 3], [1, 0], [1, 3], [2, 3]].forEach(([name, arrow]) => {
                const [plate, shaft] = [mine[name], made.nodes.speed.children[arrow]];
                if (plate.made.visible && speeds.includes(shaft)) {
                    const {min, max} = box(shaft);
                    const ball = [s.free, s.held][arrow ? 1 : 0];
                    const tip = {x: max.x, y: ball.speed[1] < 0 ? min.y : max.y, z: max.z};
                    const place = seen(plate.made.position, eye, plate.wide, 0.05);
                    assert.ok(apart(place, seen(tip, eye)), `${plate.text} on a point: ${what}`);
                }
            });
        });
    });
    made.dispose();
});

test('the arrow of the weight does not hide the downward part of the velocity', async () => {
    const {made, parent} = await built();
    throws((s, v, what) => {
        made.draw(s, v);
        parent.updateMatrixWorld(true);
        const weights = made.nodes.forces.children.filter((node) => !(node.constructor === THREE.Object3D)).slice(0, 2);
        weights.forEach((weight, i) => {
            const down = made.nodes.speed.children[3 * i + 2];
            if (weight.visible && down.visible) {
                const [a, b] = [box(weight), box(down)];
                assert.ok(a.max.x < b.min.x, `${i ? 'air' : 'free'} ${what}`);
            }
        });
    });
    made.dispose();
});

test('a ball that has come down lies on the ground, or in the mouth it came from', async () => {
    const {made, parent} = await built();
    const ray = new THREE.Raycaster();
    const radius = 0.017;
    for (let angle = 5; angle <= 90; angle++) {
        for (let speed = 5; speed <= 30; speed++) {
            const v = Object.assign({}, start, {angle, speed});
            const s = model.state(rounded(model.moments(v).freeland), v);
            made.draw(s, v);
            parent.updateMatrixWorld(true);
            const ball = made.nodes.freeball.position;
            const mouth = Math.hypot(ball.x + 1.05, 0) < 1.4 * radius * Math.sin(angle * Math.PI / 180) + 0.001;
            ray.set(ball.clone(), new THREE.Vector3(0, -1, 0));
            const [hit] = ray.intersectObject(made.nodes.field, true);
            assert.ok(mouth || (hit && hit.distance > radius - 0.002 && hit.distance < radius + 0.004),
                `${angle} degrees, ${speed} m/s: ${hit && hit.distance}`);
        }
    }
    made.dispose();
});
