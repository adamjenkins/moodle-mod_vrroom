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
import {aside, beam, disc, falls, lens, long, optics, outline, pupil} from '../../sim/phenomena/amd/src/eye/model.js';
import {ciliary, edge, floor, moving, ora, still} from '../../sim/phenomena/amd/src/eye/shape.js';

const {model, start} = await phenomenon('eye');

/** As the room rounds a moment (exhibit.js, SIM_ROUND). */
const rounded = (turn) => Math.round(turn * 1e6) / 1e6;

/** What the readouts say at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.measure(model.state(rounded(model.moments(v)[id]), v), v);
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
    const v = Object.assign({}, start, {near: 15});
    const states = Array.from({length: 30}, (_, i) => model.state(0.255 + i * 0.0034, v));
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
    [[1, 5.1], [100, 2.9], [10000, 2.2]].forEach(([light, wide]) => near(pupil(light, 0, 30), wide, 0.1));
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
    ALL.forEach((a) => {
        const {front, back} = lens(a);
        const sag = (h, {radius, conic}) => h * h / (radius * (1 + Math.sqrt(1 - (1 + conic) * h * h / (radius * radius))));
        const line = outline(a, 60);
        const wide = pupil(1, a) / 2;
        line.slice(0, 121).filter(([h]) => h <= wide).forEach(([h, z]) => near(z, front.at + sag(h, front), 0.03, `${h}`));
        line.slice(121).filter(([h]) => h <= wide).forEach(([h, z]) => near(z, back.at - sag(h, back), 0.03, `${h}`));
    });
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

test('every moment visibly changes what its title names, however near the object is', () => {
    [15, 25, 100].forEach((distance) => {
        const of = (id) => at(id, {near: distance});
        assert.ok(of('unfocused').object > of('far').object && of('unfocused').image > of('far').image);
        assert.ok(of('contracts').muscle > of('unfocused').muscle);
        assert.ok(of('sharp').lenspower > of('unfocused').lenspower + 1 && of('sharp').image < of('unfocused').image);
        near(of('far').pupil, 2.95, 0.01);
        near(of('bright').pupil, 2.15, 0.01);
        near(of('dim').pupil, 5.4, 0.01);
        assert.deepEqual([of('bright').object, of('dim').object], [0, 0], 'light and dark while looking far');
        assert.deepEqual([of('dim').spot, of('blindspot').spot], [0, 2]);
    });
});

test('with every setting each moment that is offered is true, rounded either way, and none is offered that is not', () => {
    const told = {
        far: (m) => m.object === 0 && m.muscle === 0 && m.zonules === 0 && m.image === 0,
        unfocused: (m) => m.object === 2 && m.muscle === 0 && m.image === 1,
        contracts: (m) => m.object === 2 && m.muscle === 1 && m.zonules === 1,
        sharp: (m, v) => m.image === 0 && m.muscle === 1 && Math.abs(m.eyepower - optics(100 / v.near, 0).power) < 0.01,
        bright: (m) => Math.abs(m.pupil - 2.15) < 0.01 && m.object === 0,
        dim: (m) => Math.abs(m.pupil - 5.4) < 0.01 && m.object === 0,
        blindspot: (m) => m.spot === 2,
    };
    for (let distance = 15; distance <= 100; distance += 5) {
        [0, 1, 2].forEach((light) => [0, 1].forEach((focus) => {
            const v = {near: distance, light, focus};
            const moments = model.moments(v);
            assert.deepEqual(['contracts', 'sharp', 'bright', 'dim'].map((id) => id in moments), [!!focus, !!focus, light < 2, light > 0]);
            Object.entries(moments).forEach(([id, turn]) => [-1e-6, 0, 1e-6].forEach((off) => {
                const m = model.measure(model.state(rounded(turn) + off, v), v);
                assert.ok(told[id](m, v), `${id} ${JSON.stringify([v, m])}`);
            }));
        }));
    }
});

test('an eye that cannot focus keeps the near thing blurred', () => {
    const v = Object.assign({}, start, {focus: 0});
    const {muscle, image} = model.measure(model.state(model.moments(start).sharp, v), v);
    assert.deepEqual([muscle, image], [0, 1]);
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

test('the edge of the lens is full and round: about 1.7 mm thick half a millimetre in, and nowhere sharply bent', () => {
    ALL.forEach((a) => {
        const line = outline(a, 200);
        const middle = (line.length - 1) / 2;
        const in05 = lens(a).width / 2 - 0.5;
        const at = (list) => list.reduce((best, p) => (Math.abs(p[0] - in05) < Math.abs(best[0] - in05) ? p : best));
        near(at(line.slice(middle))[1] - at(line.slice(0, middle))[1], 1.7, 0.08, `thick at ${a} D`);
        // The radius through three neighbours.
        const few = outline(a, 12);
        for (let i = 1; i < few.length - 1; i++) {
            const [p, q, r] = [few[i - 1], few[i], few[i + 1]];
            const [u, v, w] = [[p, q], [q, r], [p, r]].map(([m, n]) => Math.hypot(m[0] - n[0], m[1] - n[1]));
            const area = Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])) / 2;
            assert.ok(u * v * w / (4 * area) > 0.7, `${u * v * w / (4 * area)} mm at ${q} and ${a} D`);
        }
    });
});

test('focusing near narrows a wide pupil by 0.45 mm for each dioptre, but none below the 4 mm it was measured at', () => {
    near(pupil(1, 0) - pupil(1, 2), 0.9, 1e-9);
    near(pupil(1, 6), 4, 1e-9);
    [100, 10000].forEach((light) => assert.equal(pupil(light, 6), pupil(light, 0)));
    assert.ok(at('sharp', {light: 0}).pupil < at('unfocused', {light: 0}).pupil - 1);
});

test('before the cornea light comes 4.6 to 5.3 degrees steep from a thing at 25 cm, and bends more there than in the lens', () => {
    const steep = [-1, 0, 1].map((k) => Math.abs(Math.atan(beam(0, 4, 1, k * 1.45).steep) * 180 / Math.PI));
    near(Math.max(...steep), 5.3, 0.1);
    near(Math.min(...steep), 4.6, 0.1);
});

test('the light at the side comes in at 15.5 degrees, bends at the cornea to the same side, and ends on the disc', () => {
    const {spot} = model.state(model.moments(start).blindspot, start);
    const {points, steep} = aside(spot.right, spot.up, 0);
    near(Math.atan(Math.hypot(steep.x, steep.y)) * 180 / Math.PI, 15.5, 0.1);
    assert.ok(points[0].x > 0 && Math.abs(points[2].x) < 1e-9);
    points.slice(1).forEach((p, i) => assert.ok(p.x < points[i].x && p.y > points[i].y));
    near(points[4].x, disc().x, 0.05);
    near(points[4].y, disc().y, 0.05);
    assert.ok((points[0].x - points[1].x) / 0.55 < Math.abs(steep.x));
});

test('the coats: cornea 12 by 11 mm and joined to the sclera, which is thickest at the back; the retina ends where it was measured', () => {
    near(2 * edge(Math.PI / 2), 12, 1e-9);
    near(2 * edge(0), 11, 1e-9);
    [[1, 5.75], [-1, 6.5]].forEach(([side, way]) => {
        const {cornea, sclera, retina, choroid} = still(side);
        [0, 0.7, Math.PI / 2, Math.PI].forEach((from) => [0, 1].forEach((face) => {
            const [a, b] = [cornea[face](from), sclera[face ? 0 : 1](from)].map((list) => list[list.length - 1]);
            near(Math.hypot(a[0] - b[0], a[1] - b[1]), 0, 1e-6, 'join');
        }));
        const thick = ([front, back], i) => {
            const [a, b] = [front(Math.PI / 2)[i], back(Math.PI / 2)[i]];
            return Math.hypot(a[0] - b[0], a[1] - b[1]);
        };
        const last = sclera[0](0).length - 1;
        near(thick(sclera, 0), 0.94, 0.005);
        near(thick(choroid, 0), 0.29, 0.005);
        near(thick(retina, 0), 0.18, 0.005);
        near(Math.max(...Array.from({length: last}, (_, i) => thick(retina, i))), 0.32, 0.01);
        near(thick(retina, last), 0.08, 0.005);
        near(Math.min(...Array.from({length: last}, (_, i) => thick(sclera, i))), 0.42, 0.01);
        near((ora(Math.PI / 2, side) - 30) * Math.PI / 180 * 12, way, 0.01);
    });
});

test('the ciliary body: the ring is its innermost edge, it is thickest there and thin behind; the iris is thickest near the pupil', () => {
    [0, 4, 6.67].forEach((a) => {
        const s = {lens: lens(a), pupil: pupil(100, a)};
        const {body, iris, muscle} = moving(s, 1);
        const [out, inner] = body.map((of) => of(0));
        near(Math.min(...inner.map(([r]) => r)), lens(a).ring / 2, 1e-6);
        near(inner.find(([r]) => Math.abs(r - lens(a).ring / 2) < 1e-6)[1], ciliary(36, 0, lens(a).ring / 2)[1], 1e-6);
        assert.ok(Math.hypot(inner[12][0] - out[12][0], inner[12][1] - out[12][1]) < 0.2);
        const [under, over] = muscle.map((of) => of(0));
        const wide = under.map((p, i) => Math.hypot(p[0] - over[i][0], p[1] - over[i][1]));
        assert.ok(wide.slice(4).every((x, i, all) => !i || x < all[i - 1]), 'the muscle thins backward');
        const [front, back] = iris.map((of) => of(0));
        const thick = front.map(([, z], i) => back[i][1] - z);
        near(Math.max(...thick), 0.72, 0.005);
        near(thick[8], 0.42, 0.005);
    });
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
    // The open half has half of the fovea, up to the cut.
    near((of('fovea').max.z - of('disc').middle.z) / mm, 4.5, 0.1);
    near((of('disc').middle.y - of('fovea').middle.y) / mm, 0.8, 0.1);
    assert.ok(of('nerve').middle.z < -4 * mm && of('nerve').min.x < of('sclera').min.x);
    near(floor(0), 24, 0.01, 'from the front of the cornea to the bottom of the pit');
    assert.ok(of('iris').middle.x > of('lens').middle.x && of('iris').max.x < of('cornea').max.x);
    assert.ok(of('sclera').max.z < 1e-6 && taken(one.THREE, nodes.nearhalf.children[0]).min.z > -1e-6, 'the two halves');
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
    near(wide('lens', m.sharp, 'y', {near: 15}), 9.42 - 0.5, 0.01);
    near(wide('lens', m.far, 'x'), 3.767, 0.01);
    near(wide('lens', m.sharp, 'x', {near: 15}), 3.767 + 0.267, 0.01);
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

test('the larger image: upside down, three times the image in the eye, and as much blurred', async() => {
    const one = await built('eye');
    const m = model.moments(start);
    const copies = (swarm) => Array.from({length: swarm.count}, (_, i) => {
        const matrix = new one.THREE.Matrix4();
        swarm.getMatrixAt(i, matrix);
        return [1, -1].map((y) => new one.THREE.Vector3(0, y, 0).applyMatrix4(matrix));
    });
    one.at(m.sharp);
    const [, , sharp, blurred] = one.scene.nodes.closeup.children;
    assert.deepEqual([sharp.visible, blurred.visible], [true, false]);
    const {top, foot} = model.state(m.sharp, start).picture;
    const [[flame, base]] = copies(sharp);
    near(flame.y - base.y, (top - foot) * 0.036 * 3, 1e-6);
    one.at(m.unfocused);
    assert.deepEqual([sharp.visible, blurred.visible], [false, true]);
    const wide = copies(blurred).map(([p]) => p);
    const middle = wide.reduce((sum, p) => sum.add(p), new one.THREE.Vector3()).divideScalar(wide.length);
    const far = Math.max(...wide.map((p) => p.distanceTo(middle)));
    const blur = model.state(m.unfocused, start).picture.blur;
    assert.ok(blur > 0.2 && Math.abs(far / (blur / 2 * 0.036 * 3) - 1) < 0.1, `${far}`);
    one.scene.dispose();
});

test('the pupil is a hole: what is dark in it belongs to the near half; lines of light end on the break', async() => {
    const one = await built('eye');
    const {nodes} = one.at(0.05);
    const s = model.state(0.05, start);
    const box = taken(one.THREE, nodes.pupil);
    // Only a line round it: nothing of it near the axis.
    nodes.pupil.traverse((o) => {
        const p = o.isMesh && o.geometry.attributes.position;
        for (let i = 0; p && i < p.count; i++) {
            assert.ok(Math.hypot(p.getY(i) - 0.72, p.getZ(i)) > (s.pupil / 2 - 0.1) * 0.036);
        }
    });
    near((box.max.y - box.min.y) / 0.036, s.pupil, 0.02);
    const matrix = new one.THREE.Matrix4();
    const rays = nodes.rays.children[0];
    [0.36, 0.41].forEach((at, n) => [0, 1, 2].forEach((k) => {
        rays.getMatrixAt(k * 9 + (n ? 5 : 0), matrix);
        const tips = [-0.5, 0.5].map((y) => new one.THREE.Vector3(0, y, 0).applyMatrix4(matrix));
        assert.ok(tips.some((p) => Math.abs(p.x - at - 0.036 / 0.156 * (p.y - 0.72)) < 1e-6), `line ${k} at ${at}`);
    }));
    one.scene.dispose();
});

test('the line of the name "Ciliary body and muscle" ends in the red muscle, relaxed and contracted', () => {
    [0, 4, 6.67].forEach((a) => {
        const [under, over] = moving({lens: lens(a), pupil: 3}, 1).muscle.map((of) => of(Math.PI));
        const outline = [...under, ...over.reverse()];
        const inside = outline.reduce((odd, [r, z], i) => {
            const [q, w] = outline[(i + 1) % outline.length];
            return (z > 4.16) !== (w > 4.16) && 6.9 < r + (4.16 - z) / (w - z) * (q - r) ? !odd : odd;
        }, false);
        assert.ok(inside, `${a} D`);
    });
});

test('every half of the eye is closed, at rest and focused near, with its outside out', async() => {
    const one = await built('eye');
    ['far', 'sharp', 'dim'].forEach((id) => {
        const {nodes} = one.at(model.moments(start)[id], {near: 15});
        ['cornea', 'sclera', 'choroid', 'retina', 'vitreous', 'iris', 'pupil', 'aqueous', 'fovea', 'lens',
            'ciliary', 'zonules', 'nearhalf'].forEach((part) => {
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
