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
 * The eye: the Checks of its fact sheet (dev-docs phenomena/facts/17-eye.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_eye.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon, solid} from './support/phenomenon.mjs';
import {beam, disc, falls, lens, long, optics, outline, pupil} from '../../sim/phenomena/amd/src/eye/model.js';

const {model, start} = await phenomenon('eye');

/** What the readouts say at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.measure(model.state(model.moments(v)[id], v), v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

/** Focused for 0 to 10 dioptres. */
const ALL = Array.from({length: 41}, (_, i) => i / 4);

const falling = (list) => list.every((x, i) => !i || x < list[i - 1]);

check('C1', 'the eye is 24 mm long however it is focused', () => {
    ALL.forEach((a) => near(long(a), 24, 0.005));
});

check('C2', 'the whole eye has 60.6 D looking far and 65.5 D at 25 cm', () => {
    near(optics(0, 0).power, 60.6, 0.1);
    near(optics(4, 4).power, 65.5, 0.1);
});

check('C3', 'focused for the distance of the thing, the image is on the retina', () => {
    ALL.forEach((a) => assert.ok(Math.abs(optics(a, a).behind) < 0.03, `${optics(a, a).behind} mm at ${a} D`));
});

check('C4', 'a resting eye has the image of a thing at 25 cm 1.54 mm behind the retina', () => {
    near(optics(0, 4).behind, 1.54, 0.02);
});

check('C5', 'focusing nearer: the ring and the lens narrower, the fibres slacker, the lens thicker and rounder on both faces', () => {
    const v = Object.assign({}, start, {near: 10});
    const states = Array.from({length: 30}, (_, i) => model.state(0.285 + i * 0.0038, v));
    [(s) => s.lens.ring, (s) => s.lens.width, (s) => s.tension, (s) => -s.lens.thick, (s) => s.lens.front.radius,
        (s) => s.lens.back.radius].forEach((of) => assert.ok(falling(states.map(of))));
});

check('C6', 'looking far the front of the lens is flatter than its back', () => {
    near(lens(0).front.radius, 12, 0.005);
    near(lens(0).back.radius, 5.22, 0.005);
});

check('C7', 'the cornea has 42.3 D, more than the lens looking far', () => {
    near(optics(0, 0).cornea, 42.3, 0.2);
    near(optics(0, 0).lens, 22.7, 0.1);
});

check('C8', 'the optic disc is 4.5 mm to the side of the nose and 0.8 mm above the fovea; a left eye is the mirror image', () => {
    // The nose is to the left of a person's right eye, and to the right of their left eye.
    assert.deepEqual(disc('right'), {x: -4.5, y: 0.8});
    assert.deepEqual(disc('left'), {x: 4.5, y: 0.8});
});

check('C9', 'the pupil is 5.1 mm wide in dim light, 2.9 mm at 100 and 2.2 mm at 10,000 cd/m2, and never beyond 2 to 8', () => {
    [[1, 5.1], [100, 2.9], [10000, 2.2]].forEach(([light, wide]) => near(pupil(light), wide, 0.1));
    for (let p = -6; p <= 8; p++) {
        assert.ok(pupil(10 ** p) >= 2 && pupil(10 ** p) <= 8);
    }
});

check('C10', 'the image is upside down', () => {
    assert.ok(falls(0, 5).y < 0);
    assert.ok(falls(0, -5).y > 0);
});

check('C11', 'the ring is wider than the lens, and the gap falls from 1.21 mm to 1.09 mm at 8 D', () => {
    ALL.forEach((a) => assert.ok(lens(a).ring > lens(a).width));
    assert.ok(falling(ALL.map((a) => lens(a).gap)));
    near(lens(0).gap, 1.21, 0.005);
    near(lens(8).gap, 1.09, 0.005);
});

check('C12', 'the two faces of the lens never cross', () => {
    ALL.forEach((a) => {
        const line = outline(a);
        const rim = line.findIndex(([h]) => Math.abs(h - lens(a).width / 2) < 1e-9);
        assert.equal(rim, (line.length - 1) / 2, 'the rim is the widest point, in the middle of the line');
        for (let i = 0; i < rim; i++) {
            const [front, back] = [line[i], line[line.length - 1 - i]];
            near(front[0], back[0], 1e-9);
            assert.ok(front[1] < back[1], `crossed ${front[0]} mm out at ${a} D`);
            assert.ok(line[i + 1][0] > front[0], `the line turns back at ${a} D`);
        }
    });
});

test('the lens is bent outward everywhere, and its faces follow the formula as far as the pupil is wide in dim light', () => {
    ALL.forEach((a) => {
        const line = outline(a);
        for (let i = 1; i < line.length - 1; i++) {
            const [p, q, r] = [line[i - 1], line[i], line[i + 1]];
            const bend = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
            assert.ok(bend > -1e-9, `hollow ${q[0]} mm out at ${a} D`);
        }
    });
    assert.ok(pupil(1) / 2 < 2.6);
});

test('the image height of a tree 1 m wide 10 m away is 1.65 mm', () => {
    near(Math.abs(falls(Math.atan(0.1) * 180 / Math.PI, 0).x), 1.65, 0.005);
});

test('each named moment shows what its name says', () => {
    assert.deepEqual([at('far').object, at('far').muscle, at('far').zonules, at('far').image], [0, 0, 0, 0]);
    assert.deepEqual([at('unfocused').object, at('unfocused').muscle, at('unfocused').image], [2, 0, 1]);
    assert.deepEqual([at('contracts').muscle, at('contracts').zonules], [1, 1]);
    assert.deepEqual([at('sharp').muscle, at('sharp').image], [1, 0]);
    assert.ok(at('bright').pupil < at('dim').pupil);
    assert.equal(at('blindspot').spot, 2);
});

test('an eye that cannot focus keeps the near thing blurred', () => {
    assert.deepEqual([at('sharp', {focus: 0}).muscle, at('sharp', {focus: 0}).image], [0, 1]);
});

test('the spot is seen, vanishes on the disc and is seen again, on the side of the temple', () => {
    const spots = Array.from({length: 60}, (_, i) => model.state(0.881 + i * 0.00198, start).spot);
    assert.ok(spots.every((s) => s.right > 0));
    assert.deepEqual(spots.map((s) => s.seen).filter((x, i, all) => !i || x !== all[i - 1]), [true, false, true]);
});

test('the lines of light meet on the retina when the eye is focused, and cross before nowhere else', () => {
    ALL.forEach((a) => {
        const [low, , high] = [-1, 0, 1].map((k) => beam(a, a, 1, k).points);
        near(low[4][1], high[4][1], 0.02, `${a} D`);
        [0, 1, 2, 3].forEach((i) => assert.ok(low[i][1] < high[i][1]));
    });
    // 5 degrees up falls 1.44 mm below: 16.50 mm times the tangent.
    near(beam(0, 0, 1, 0).points[4][1], -1.44, 0.02);
});

/** The places a part takes in the exhibit: {min, max, middle}. */
const taken = (THREE, node) => {
    const box = new THREE.Box3().setFromObject(node);
    return {min: box.min, max: box.max, middle: box.getCenter(new THREE.Vector3())};
};

test('the picture: a right eye looking right, the disc and the nerve on the side of the nose, away from the visitor', async() => {
    const one = await built('eye');
    const {nodes} = one.at(0.05);
    const of = (id) => taken(one.THREE, nodes[id]);
    // Looking to +x with up +y, a person has their right at +z and their nose at -z.
    const mm = (of('sclera').max.y - of('sclera').min.y) / 24;
    assert.ok(of('cornea').middle.x > of('lens').middle.x && of('lens').middle.x > of('retina').min.x);
    near((of('fovea').middle.z - of('disc').middle.z) / mm, 4.5, 0.1);
    near((of('disc').middle.y - of('fovea').middle.y) / mm, 0.8, 0.1);
    assert.ok(of('nerve').middle.z < -4 * mm && of('nerve').min.x < of('sclera').min.x);
    near((of('cornea').max.x - of('fovea').max.x) / mm, 24, 0.15, 'length');
    assert.ok(of('iris').middle.x > of('lens').middle.x && of('iris').max.x < of('cornea').max.x);
    assert.ok(of('sclera').max.z < 1e-6 && of('nearhalf').min.z > -1e-6, 'the two halves');
    one.scene.dispose();
});

test('the picture moves as the numbers say, and is upside down on the retina', async() => {
    const one = await built('eye');
    const wide = (id, turn, axis = 'y', values = {}) => {
        const box = taken(one.THREE, one.at(turn, values).nodes[id]);
        return (box.max[axis] - box.min[axis]) / 0.036;
    };
    const m = model.moments(start);
    near(wide('lens', m.far), 9.42, 0.01);
    near(wide('lens', m.sharp, 'y', {near: 10}), 9.42 - 0.75, 0.01);
    near(wide('lens', m.far, 'x'), 3.767, 0.01);
    near(wide('lens', m.sharp, 'x', {near: 10}), 3.767 + 0.4, 0.01);
    one.at(m.sharp);
    // The candle's flame is its top: of its colours the orange one. In the image it is below.
    const [sharp] = one.scene.nodes.image.children;
    const matrix = new one.THREE.Matrix4();
    sharp.getMatrixAt(0, matrix);
    const flame = new one.THREE.Vector3(0, 1, 0).applyMatrix4(matrix);
    const foot = new one.THREE.Vector3(0, -1, 0).applyMatrix4(matrix);
    assert.ok(flame.y < foot.y, 'upside down');
    one.scene.dispose();
});

test('every half of the eye is closed, at rest and focused near, with its outside out', async() => {
    const one = await built('eye');
    ['far', 'sharp', 'dim'].forEach((id) => {
        const {nodes} = one.at(model.moments(start)[id], {near: 10});
        ['cornea', 'sclera', 'choroid', 'retina', 'vitreous', 'iris', 'lens', 'ciliary', 'zonules', 'nearhalf'].forEach((part) => {
            nodes[part].traverse((o) => {
                if (o.isMesh) {
                    const {open, volume} = solid(o);
                    assert.equal(open, 0, `${part} has ${open} open edges at ${id}`);
                    assert.ok(volume > 0, `${part} is inside out`);
                }
            });
        });
    });
    one.scene.dispose();
});
