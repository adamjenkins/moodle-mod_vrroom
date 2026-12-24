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
/**
 * The checks of the engine's fact sheet (dev-docs phenomena/facts/01-inline-four-engine.md).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_engine.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {read} from '../../sim/phenomena/amd/src/sim.js';

const {model, start} = await phenomenon('engine');
const at = (angle, v = {}) => model.state(angle / 720, Object.assign({}, start, v));
const near = (a, b, most) => assert.ok(Math.abs(a - b) <= most, `${a}, not ${b}`);
const degrees = Array.from({length: 1440}, (_, i) => i / 2);

check('C1', 'the cylinders fire 1, 3, 4, 2, at 0, 180, 360 and 540', () => {
    const begins = [];
    degrees.forEach((angle) => at(angle).cylinders.forEach((c, i) => {
        const before = at((angle + 719.5) % 720).cylinders[i];
        if (c.stroke === 0 && before.stroke !== 0) {
            begins.push([i + 1, angle]);
        }
    }));
    assert.deepEqual(begins, [[1, 0], [3, 180], [4, 360], [2, 540]]);
});

check('C2', 'pistons 1 and 4 move together, and 2 and 3', () => degrees.forEach((angle) => {
    const [one, two, three, four] = at(angle).cylinders.map((c) => c.down);
    near(one, four, 0.001);
    near(two, three, 0.001);
}));

check('C3', 'how far down the piston is', () => {
    [[0, 0], [90, 48.54], [180, 83.6], [30, 7.25], [60, 25.92], [120, 67.72], [150, 79.65]]
        .forEach(([angle, down]) => near(at(angle).cylinders[0].down, down, 0.01));
});

check('C4', 'the four cylinders\' displacement', () => {
    const lowest = Math.max(...degrees.map((angle) => at(angle).cylinders[0].down));
    near(4 * Math.PI / 4 * model.SIZE.bore ** 2 * lowest / 1000, 1597.9, 0.1);
});

check('C5', 'the cams turn once while the crankshaft turns twice', () => {
    near(at(719.9).cam - at(0).cam, 360, 0.06);
    near(at(360).cam, 180, 1e-6);
});

/** The angles of a cylinder at which a valve is open. */
const open = (which) => degrees.filter((angle) => at(angle).cylinders[0][which] > 0);

check('C6', 'both valves are open for 10 degrees round the top', () => {
    const both = open('intake').filter((angle) => open('exhaust').includes(angle));
    near(both[0], 355, 0.51);
    near(both[both.length - 1], 365, 0.51);
});

check('C7', 'how long each valve is open', () => {
    near(open('exhaust').length / 2, 240, 0.51);
    near(open('intake').length / 2, 225, 0.51);
});

check('C8', 'one cylinder is in its power stroke at any time', () => degrees.forEach((angle) => assert.equal(
    at(angle).cylinders.filter((c) => c.stroke === 0).length, 1)));

check('C9', 'both valves are shut while the gas is pressed together and burns', () => degrees
    .filter((angle) => angle >= 580 || angle <= 125).forEach((angle) => {
        assert.equal(at(angle).cylinders[0].intake, 0);
        assert.equal(at(angle).cylinders[0].exhaust, 0);
    }));

check('C10', 'the spark comes before the top', () => [10, 30, 50].forEach((advance) => {
    const first = degrees.filter((angle) => angle > 360).find((angle) => at(angle, {advance}).cylinders[0].spark);
    assert.equal(first, 720 - advance);
    assert.ok(first < 720);
}));

test('the strokes of all four cylinders, as in the sheet\'s table', () => {
    const [power, exhaust, intake, compression] = [0, 1, 2, 3];
    assert.deepEqual([90, 270, 450, 630].map((angle) => at(angle).cylinders.map((c) => c.stroke)), [
        [power, exhaust, compression, intake], [exhaust, intake, power, compression],
        [intake, compression, exhaust, power], [compression, power, intake, exhaust]]);
});

test('the moments are those of the cylinder one follows, and the highest pressure is named only in the example', () => {
    const deg = (v) => Object.fromEntries(Object.entries(model.moments(Object.assign({}, start, v)))
        .map(([id, share]) => [id, Math.round(share * 720)]));
    assert.deepEqual(deg({}), {burn: 0, pressure: 10, blowdown: 125, bottom: 180, opens: 355, closed: 580, spark: 690});
    assert.deepEqual(deg({cylinder: 2, advance: 10}), {burn: 540, blowdown: 665, bottom: 0, opens: 175, closed: 400, spark: 530});
    assert.deepEqual(deg({cylinder: 3}).blowdown, 305);
    assert.deepEqual(deg({cylinder: 4}).closed, 220);
});

test('at each moment the readouts say what its name says', () => {
    // (Rounded as the room does it.)
    const said = (id) => read(model, Math.round(model.moments(start)[id] * 1e6) / 1e6, start);
    assert.deepEqual([said('blowdown').exhaust, said('blowdown').intake], [1, 0]);
    assert.deepEqual([said('opens').exhaust, said('opens').intake], [1, 1]);
    assert.equal(said('pressure').pressure, 21.1);
    assert.deepEqual([said('closed').exhaust, said('closed').intake], [0, 0]);
    assert.deepEqual([said('burn').stroke1, said('burn').piston], [0, 0]);
    assert.equal(said('bottom').piston, 83.6);
});

test('the picture: the pins, rods, pistons, cams and valves meet, and turn clockwise seen from the front', async() => {
    const one = await built('engine');
    const {SCALE, ACROSS, HIGH} = await import('../../sim/phenomena/amd/src/engine/scene.js');
    const place = (o, p = [0, 0, 0]) => o.localToWorld(new one.THREE.Vector3(...p));
    degrees.filter((_, i) => i % 45 === 0).forEach((angle) => {
        const {nodes, moving} = one.at(angle / 720);
        const s = at(angle);
        s.cylinders.forEach((c, i) => {
            const crank = place(nodes.crankshaft, moving.pins[i]);
            near(crank.y - HIGH.crank, model.SIZE.crank * Math.cos(c.angle * Math.PI / 180) * SCALE, 1e-6);
            const big = place(moving.rods[i]);
            assert.ok(big.distanceTo(crank) < 1e-6, 'the rod is on its pin');
            const small = place(moving.rods[i], [0, model.SIZE.rod, 0]);
            assert.ok(small.distanceTo(place(nodes[`piston${i + 1}`])) < 1e-6, 'the rod holds the piston');
            near(small.z, 0, 1e-6);
            near(small.x - place(nodes.crankshaft).x, ACROSS[i] * SCALE, 1e-6);
        });
    });
    // The front, with cylinder 1, is to the left. Seen from there the top goes to the right: towards the visitor.
    one.at(0);
    const before = place(one.scene.nodes.crankshaft, one.scene.moving.pins[0]).z;
    one.at(10 / 720);
    assert.ok(place(one.scene.nodes.crankshaft, one.scene.moving.pins[0]).z > before);
    assert.ok(ACROSS[0] < ACROSS[3]);
    one.scene.dispose();
});

test('the picture: a cam is as far out over its valve as the valve is open, and no piston meets a valve', async() => {
    const one = await built('engine');
    const {CAM} = await import('../../sim/phenomena/amd/src/engine/scene.js');
    ['intake', 'exhaust'].forEach((which) => {
        const outline = model.camOutline(which, CAM.base, 720);
        degrees.filter((_, i) => i % 10 === 0).forEach((angle) => {
            const scene = one.at(angle / 720);
            at(angle).cylinders.forEach((c, i) => {
                const turned = scene.moving.cams[which](i);
                const down = Math.max(...outline.map(([x, y]) => -(x * Math.sin(turned) + y * Math.cos(turned))));
                near(down - CAM.base, c[which], 0.05);
                assert.ok(scene.moving.gap(i) > 1, `the piston is ${scene.moving.gap(i)} mm from a valve`);
            });
        });
    });
    one.scene.dispose();
});

test('gas is on fire only while the flame crosses, and has cooled when the exhaust valves open', async() => {
    const one = await built('engine');
    const hue = (angle, v = {}) => {
        const {nodes} = one.at(angle / 720, v);
        const [gas, flame] = nodes.gas.children;
        return {colour: gas.material.color.getHex(), flame: flame.visible, fire: flame.material.color.getHex()};
    };
    [10, 30, 50].forEach((advance) => {
        const crossed = model.FLAME - advance;
        [0.5, 10, 30, 60, 100].map((more) => crossed + more).filter((angle) => angle >= 0 && angle < 180).forEach((angle) => {
            const {colour, flame, fire} = hue(angle, {advance});
            assert.equal(flame, false, `a flame at ${angle}`);
            assert.notEqual(colour, fire, `the colour of fire at ${angle}, spark ${advance} before the top`);
        });
        assert.equal(hue(crossed - 1, {advance}).flame, true);
    });
    const [fresh, late] = [hue(600).colour, hue(130).colour];
    assert.notEqual(hue(40).colour, late, 'hot is not cooler');
    assert.equal(hue(300).colour, late);
    assert.notEqual(fresh, late);
    one.scene.dispose();
});

test('the crank angle is counted from the power stroke of the cylinder one follows', () => {
    [1, 2, 3, 4].forEach((cylinder) => {
        const v = Object.assign({}, start, {cylinder});
        const said = Object.fromEntries(Object.entries(model.moments(v)).map(([id, turn]) => [id, read(model, turn, v).angle]));
        assert.deepEqual(said, {burn: 0, pressure: 10, blowdown: 125, bottom: 180, opens: 355, closed: 580, spark: 690});
    });
});

test('a pressure is said for the example only, and is highest where the moment says', () => {
    assert.ok(model.shows(start).includes('pressure'));
    [{speed: 1600}, {advance: 25}].forEach((v) => {
        const set = Object.assign({}, start, v);
        assert.equal(read(model, 0.01, set).pressure, null);
        assert.ok(!model.shows(set).includes('pressure') && !('pressure' in model.moments(set)));
    });
    const top = degrees.reduce((best, a) => (model.pressure(a) > model.pressure(best) ? a : best), 0);
    assert.equal(top, 10);
    // Before and after the join of two cycles it is the same.
    near(model.pressure(719.99), model.pressure(0), 0.05);
});

test('a spring is a coil of thin wire from the head to the plate at its valve\'s top, shorter while the valve is open', async() => {
    const one = await built('engine');
    const seen = (angle) => {
        const [stem, spring] = one.at(angle / 720).nodes.intakevalves.children;
        const [m, v] = [new one.THREE.Matrix4(), new one.THREE.Matrix4()];
        spring.getMatrixAt(0, m);
        stem.getMatrixAt(0, v);
        const points = spring.geometry.attributes.position;
        const at = Array.from({length: points.count}, (_, i) => new one.THREE.Vector3().fromBufferAttribute(points, i).applyMatrix4(m));
        const up = at.map((p) => p.y - (v.elements[13] + (angle === 467.5 ? 8 : 0)));
        // The wire's own height, on the first ring of its tube.
        const ring = up.slice(0, 7);
        return {from: Math.min(...up), to: Math.max(...up), wire: Math.max(...ring) - Math.min(...ring)};
    };
    // Over the valve's seat (mm): the plate's lower side is at 79, and 8 lower when the valve is open widest.
    const [shut, open] = [seen(100), seen(467.5)];
    near(shut.from, 52, 2);
    near(shut.to, 78, 2);
    near(open.from, 52, 2);
    near(open.to, 70, 2);
    [shut, open].forEach(({wire}) => assert.ok(wire > 1 && wire < 3.5, `the wire is ${wire} mm thick`));
    one.scene.dispose();
});

test('the flame comes as far as in the example whose pressure is shown', async() => {
    const one = await built('engine');
    [[710, 0.65], [0, 0.86], [10, 0.96]].forEach(([angle, far]) => {
        const flame = one.at(angle / 720).nodes.gas.children[1];
        near(flame.scale.x, far, 0.015);
        assert.equal(flame.visible, true);
    });
    one.scene.dispose();
});

test('the engine that is not open lets nothing of its inside be seen from the front, back or above', async() => {
    const {THREE, scene: {nodes}} = await built('engine');
    Object.values(nodes).forEach((n) => n.updateWorldMatrix(true, true));
    const casing = new THREE.Box3().setFromObject(nodes.block);
    const [middle, size] = [casing.getCenter(new THREE.Vector3()), casing.getSize(new THREE.Vector3())];
    const ray = new THREE.Raycaster();
    const leaks = [];
    for (let i = 1; i < 60; i++) {
        for (let k = 1; k < 40; k++) {
            // From before it and a little above, as one stands: at a place inside, at the crankcase's height.
            const to = new THREE.Vector3(casing.min.x + size.x * i / 60, casing.min.y + size.y * 0.95 * k / 40, middle.z);
            [1, -1].forEach((side) => {
                const from = new THREE.Vector3(to.x, to.y + 0.7, middle.z + side * 2);
                ray.set(from, to.clone().sub(from).normalize());
                ray.far = from.distanceTo(to);
                if (!ray.intersectObjects([nodes.block, nodes.head], true).length) {
                    leaks.push([to.x, to.y, side].map((v) => Math.round(v * 100) / 100));
                }
            });
        }
    }
    assert.deepEqual(leaks.slice(0, 5), []);
});
