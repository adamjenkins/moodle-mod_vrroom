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
 * Breathing: the Checks of its fact sheet (dev-docs phenomena/facts/16-breathing.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_breathing.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, phenomenon, solid} from './support/phenomenon.mjs';
import {CAPILLARIES, CROSSINGS, GAS, LUNGS, VOLUMES, air, blood, minute} from '../../sim/phenomena/amd/src/breathing/model.js';

const {model, start} = await phenomenon('breathing');

/** Every setting there is, and the turn at a share of its first breath (the deep one, where there is one). */
const settings = Array.from({length: 7}, (_, i) => 12 + i).flatMap((breaths) => [0, 1].map((depth) => ({breaths, depth})));
const when = (share, v = {}) => model.moments(Object.assign({}, start, v)).full / 0.4 * share;

/** What the readouts say at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.measure(model.state(model.moments(v)[id], v), v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

const QUIET = {breaths: 12, depth: 0};

/** A breath at 12 a minute goes in for 2 s and out for 3 s. */
const [IN, OUT] = [2, 3];

/** Every hundredth of a second of it, without its ends. */
const inward = Array.from({length: 199}, (_, i) => (i + 1) / 100);
const outward = Array.from({length: 299}, (_, i) => IN + (i + 1) / 100);

check('C1', '2,400 mL at rest, 2,900 mL at most', () => {
    near(air(0, QUIET).volume, 2400, 0.001);
    const most = Math.max(...[...inward, IN, ...outward].map((t) => air(t, QUIET).volume));
    near(most, 2900, 0.001);
    near(most - air(IN + OUT, QUIET).volume, 500, 0.001);
});

check('C2', 'no air flows at the start, at the turn and at the end', () => {
    [0, IN, IN + OUT].forEach((t) => near(air(t, QUIET).flow, 0, 1));
    // The flow is how fast the volume changes.
    [...inward, ...outward].forEach((t) => near(air(t, QUIET).flow,
        (air(t + 1e-4, QUIET).volume - air(t - 1e-4, QUIET).volume) / 2e-4, 0.1));
});

check('C3', 'pressure in the alveoli: below that outside while breathing in, above it while breathing out, the same at the ends', () => {
    assert.ok(inward.every((t) => air(t, QUIET).alveolar < 0));
    assert.ok(outward.every((t) => air(t, QUIET).alveolar > 0));
    [0, IN, IN + OUT].forEach((t) => near(air(t, QUIET).alveolar, 0, 1e-9));
});

check('C4', 'it is lowest, -1 mmHg, in the middle of breathing in', () => {
    const lowest = inward.reduce((best, t) => (air(t, QUIET).alveolar < air(best, QUIET).alveolar ? t : best));
    near(lowest, 1, 1e-9);
    near(air(lowest, QUIET).alveolar, -1, 0.001);
});

check('C5', 'the pressure round the lungs is always below that in them, and below that outside', () => {
    [0, ...inward, IN, ...outward, IN + OUT].map((t) => air(t, QUIET)).forEach((a) => {
        assert.ok(a.pleural < a.alveolar);
        assert.ok(a.pleural < 0);
    });
});

check('C6', 'after breathing in it is lower than at rest; lowest a little before; the pull of the lungs is strongest at the end', () => {
    near(air(0, QUIET).pleural, -4, 1e-9);
    assert.ok(air(IN, QUIET).pleural < -4);
    const all = [0, ...inward, IN, ...outward];
    const lowest = all.reduce((best, t) => (air(t, QUIET).pleural < air(best, QUIET).pleural ? t : best));
    assert.ok(lowest > 1 && lowest < IN, `lowest at ${lowest} s`);
    const pull = (t) => air(t, QUIET).alveolar - air(t, QUIET).pleural;
    assert.equal(all.reduce((best, t) => (pull(t) > pull(best) ? t : best)), IN);
});

check('C7', 'the diaphragm is lowest when the lungs are fullest, 2 cm down in a quiet breath', () => {
    const states = Array.from({length: 501}, (_, i) => model.state(i / 500, start));
    const [low, full] = ['lower', 'volume'].map((id) => states.reduce((best, s) => (s[id] > best[id] ? s : best)));
    assert.equal(low, full);
    near(low.lower, 2, 0.001);
    near(states[0].domes.right - low.domes.right, 2, 0.001);
});

check('C8', 'the right dome stands 1 cm higher than the left', () => {
    const {domes} = model.state(0, start);
    near(domes.right - domes.left, 1, 1e-9);
});

check('C9', 'three lobes right, two left; the right bronchus is the shorter', () => {
    assert.deepEqual([LUNGS.right.lobes, LUNGS.left.lobes], [3, 2]);
    assert.deepEqual([LUNGS.right.bronchus, LUNGS.left.bronchus], [2.5, 5]);
});

check('C10', '6,000 mL a minute, of which 4,200 mL reach the alveoli', () => {
    assert.deepEqual(minute(QUIET), {all: 6000, alveoli: 4200});
    near(at('rest').minute, 6, 1e-9);
    near(at('rest').reaching, 4.2, 1e-9);
});

check('C11', 'the blood is within 2 mmHg of the air after a quarter of a second', () => {
    near(blood(0).oxygen, 40, 1e-9);
    near(blood(0).carbon, 45, 1e-9);
    assert.ok(GAS.oxygen.air - blood(0.25).oxygen < 2);
    near(blood(GAS.stay).carbon, 40, 0.01);
});

check('C12', 'the four volumes make 6 L', () => {
    assert.deepEqual(VOLUMES, {residual: 1200, expiratory: 1200, tidal: 500, inspiratory: 3100});
    near(at('full', {depth: 1}).volume, 6, 1e-6);
});

check('C13', 'oxygen goes from the air to the blood, carbon dioxide from the blood to the air', () => {
    // -1 is in the air, 1 in the blood; one that has arrived starts again on its own side.
    const step = 0.001;
    for (let turn = 0; turn < 1; turn += 0.01) {
        const [a, b] = [model.state(turn, start), model.state(turn + step, start)];
        a.oxygen.forEach((x, i) => assert.ok(b.oxygen[i] > x || (x > 0.9 && b.oxygen[i] < -0.9)));
        a.carbon.forEach((x, i) => assert.ok(b.carbon[i] < x || (x < -0.9 && b.carbon[i] > 0.9)));
    }
});

test('each named moment shows what its name says, in every breath and at every rate of quiet breathing', () => {
    [12, 15, 18].forEach((breaths) => [0, 1, 7].forEach((turn) => {
        const v = {breaths, depth: 0};
        const is = (id) => model.measure(model.state(turn + model.moments(v)[id], v), v);
        assert.deepEqual([is('rest').air, is('rest').alveolar, is('rest').muscles], [0, 0, 0]);
        assert.deepEqual([is('contracts').air, is('contracts').alveolar, is('contracts').muscles], [1, 1, 1]);
        assert.deepEqual([is('flowsin').air, is('flowsin').alveolar], [1, 1]);
        near(is('full').volume, 2.9, 0.0001);
        assert.deepEqual([is('full').air, is('full').alveolar], [0, 0]);
        assert.deepEqual([is('flowsout').air, is('flowsout').alveolar, is('flowsout').muscles], [2, 2, 0]);
        near(is('cellarrives').cell, 40, 0.01);
        near(is('cellarrives').cellcarbon, 45, 0.01);
        near(is('exchanged').cell, 102.8, 0.1);
    }));
});

test('a deep breath takes the diaphragm down 5.5 cm', () => {
    near(at('full', {depth: 1}).diaphragm, 5.5, 0.001);
});

/** The picture, and its solids as they stand at a moment, in the body's own metres (x to the person's left, y up, z to the front). */
const picture = await built('breathing');
const LOBES = ['loberu', 'loberm', 'loberl', 'lobelu', 'lobell'];

/**
 * A mesh of the chest as it stands now.
 *
 * @param {string} id Its name in the file.
 * @returns {Object} {points: [[x, y, z], ...], faces: [[a, b, c], ...]}
 */
const body = (id) => {
    const mesh = picture.parent.getObjectByName(id);
    const {position, index} = {position: mesh.geometry.attributes.position, index: mesh.geometry.index};
    const spot = mesh.position.clone();
    const points = Array.from({length: position.count}, (_, i) => mesh.getVertexPosition(i, spot).toArray());
    return {points, faces: Array.from({length: index.count / 3}, (_, i) => [0, 1, 2].map((k) => index.getX(i * 3 + k)))};
};

const both = (id) => [body(id), body(`${id}front`)];
const reach = (points, axis) => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))];

/**
 * How a solid is met on the way from a point along an axis.
 *
 * @param {Object} solid {points, faces}
 * @param {number} axis
 * @returns {Function} (point) => how many faces lie ahead
 */
const ahead = ({points, faces}, axis) => {
    const [u, w] = [0, 1, 2].filter((k) => k !== axis);
    // The faces by where they lie across the way, in squares of 1 cm.
    const squares = new Map();
    const square = (x) => Math.floor(x * 100);
    faces.forEach((face) => {
        const corners = face.map((i) => points[i]);
        const [u0, u1, w0, w1] = [...reach(corners, u), ...reach(corners, w)].map(square);
        for (let i = u0; i <= u1; i++) {
            for (let j = w0; j <= w1; j++) {
                const key = `${i},${j}`;
                squares.set(key, [...(squares.get(key) || []), corners]);
            }
        }
    });
    return (p) => {
        // A hair beside the point, so that no edge is met.
        const [x, y] = [p[u] + 1.3e-7, p[w] + 1.7e-7];
        return (squares.get(`${square(x)},${square(y)}`) || []).filter(([a, b, c]) => {
            const whole = (b[u] - a[u]) * (c[w] - a[w]) - (c[u] - a[u]) * (b[w] - a[w]);
            if (Math.abs(whole) < 1e-15) {
                return false;
            }
            const s = ((x - a[u]) * (c[w] - a[w]) - (c[u] - a[u]) * (y - a[w])) / whole;
            const t = ((b[u] - a[u]) * (y - a[w]) - (x - a[u]) * (b[w] - a[w])) / whole;
            return s >= 0 && t >= 0 && s + t <= 1 && a[axis] + s * (b[axis] - a[axis]) + t * (c[axis] - a[axis]) > p[axis];
        }).length;
    };
};

test('no lung goes through a rib, the breastbone, the spine, the heart or the diaphragm, at any moment', () => {
    settings.filter((v) => v.breaths === 12).forEach((v) => {
        [0, ...Array.from({length: 8}, (_, i) => (i + 1) / 20)].forEach((at) => {
            picture.at(when(at, v), v);
            const hard = ['ribs', 'ribsfront', 'cartilagefront', 'sternumfront', 'spine', 'heart'].map((id) => [id, body(id)]);
            const under = both('diaphragm').map((half) => ahead(half, 1));
            LOBES.flatMap((id) => [id, `${id}front`]).forEach((id) => {
                const lobe = body(id);
                const through = ahead(lobe, 0);
                const box = [0, 1, 2].map((axis) => reach(lobe.points, axis));
                hard.forEach(([other, {points}]) => {
                    const inside = points.filter((p) => box.every(([a, b], k) => p[k] > a && p[k] < b) && through(p) % 2 === 1);
                    assert.equal(inside.length, 0, `${other} in ${id} at ${at}, depth ${v.depth}`);
                });
                assert.equal(lobe.points.filter((p) => under.some((count) => count(p) > 0)).length, 0,
                    `${id} below the diaphragm at ${at}, depth ${v.depth}`);
            });
        });
    });
});

test('no airway leaves its lung, except at the root', () => {
    [0, 1].forEach((depth) => [0, 0.1, 0.2, 0.3, 0.4].forEach((at) => {
        picture.at(when(at, {depth}), {depth});
        ['r', 'l'].forEach((side) => {
            const lobes = LOBES.filter((id) => id[4] === side).flatMap(both);
            const within = lobes.map((lobe) => ahead(lobe, 0));
            // Between two lobes a branch may cross the fissure: up to 4 mm from a lobe.
            const beside = (p) => lobes.some(({points}) => points.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.004));
            // The left root lies farther out, behind the heart: there lung lies farther to the side still, at most 1 cm away.
            const outer = lobes.map(({points, faces}) => ahead({points: points.map(([x, y, z]) => [Math.abs(x), y, z]), faces}, 0));
            const root = ([x, y, z]) => side === 'l' && x < 0.075 && outer.some((count) => count([x, y, z]) > 0)
                && lobes.some(({points}) => points.some((q) => Math.hypot(x - q[0], y - q[1], z - q[2]) < 0.011));
            const out = body(`tree${side}`).points.filter((p) => Math.abs(p[0]) > 0.068
                && !within.some((count) => count(p) % 2 === 1) && !beside(p) && !root(p));
            assert.deepEqual(out, [], `${side} at ${at}, depth ${depth}`);
        });
    }));
});

test('no airway ends in a fissure of the right lung', () => {
    [0, 1].forEach((depth) => [0, 0.2, 0.4].forEach((at) => {
        picture.at(when(at, {depth}), {depth});
        const within = LOBES.filter((id) => id[4] === 'r').flatMap(both).map((lobe) => ahead(lobe, 0));
        // This far from the root no branch crosses from one lobe to another.
        const out = body('treer').points.filter((p) => p[0] < -0.06 && !within.some((count) => count(p) % 2 === 1));
        assert.equal(out.length, 0, `${out.length} points, the first at ${out[0]}, at ${at}, depth ${depth}`);
    }));
});

test('the picture: right and left, three lobes and two, the heart to the left in the left lung’s notch', () => {
    picture.at(0);
    const middle = (id) => both(id).flatMap((half) => half.points).reduce((sum, p, _, all) => sum + p[0] / all.length, 0);
    // Seen from the front the person's right is on the visitor's left.
    ['loberu', 'loberm', 'loberl'].forEach((id) => assert.ok(middle(id) < -0.03, id));
    ['lobelu', 'lobell'].forEach((id) => assert.ok(middle(id) > 0.03, id));
    assert.equal(Object.keys(picture.scene.nodes).filter((id) => id.startsWith('lobe')).length, LUNGS.right.lobes + LUNGS.left.lobes);
    const heart = body('heart').points;
    const [right, left] = reach(heart, 0);
    assert.ok(left > -right * 1.5, `the heart reaches ${left} to the left, ${-right} to the right`);
    // At the heart's height, in front, the left lung keeps farther from the middle than higher up.
    const front = both('lobelu')[1].points;
    const edge = (low, high) => Math.min(...front.filter((p) => p[1] > low && p[1] < high && p[2] > 0.13).map((p) => p[0]));
    assert.ok(edge(1.19, 1.215) > edge(1.27, 1.295) + 0.015, `${edge(1.19, 1.215)} and ${edge(1.27, 1.295)}`);
    // The right main bronchus is the steeper one: 5 cm below the fork its pipe has gone less far to the side than the left one.
    const side = (id) => Math.min(...body(id).points.filter((p) => Math.abs(p[1] - 1.235) < 0.004).map((p) => Math.abs(p[0])));
    assert.ok(side('treer') < side('treel') * 0.75, `${side('treer')} and ${side('treel')}`);
});

test('the picture: two domes, the right one 1 cm higher; they go down by 2 and by 5.5 cm and get flatter', () => {
    const points = () => both('diaphragm').flatMap((half) => half.points);
    picture.at(0);
    const still = points();
    // The top of each dome, the left one beside the heart.
    const tops = [(p) => p[0] < -0.04, (p) => p[0] > 0.082].map((there) => still.reduce((best, p, i) =>
        (there(p) && (best < 0 || p[1] > still[best][1]) ? i : best), -1));
    const domes = () => tops.map((i) => points()[i][1]);
    const high = () => domes()[0] - reach(points(), 1)[0];
    picture.at(0);
    const [rest, before] = [domes(), high()];
    const highest = (side) => Math.max(...points().filter((p) => p[0] * side > 0.03).map((p) => p[1]));
    near((highest(-1) - highest(1)) * 100, 1, 0.15, 'right above left, cm');
    [[0, 2], [1, 5.5]].forEach(([depth, goes]) => {
        picture.at(when(0.4, {depth}), {depth});
        domes().forEach((top, i) => near((rest[i] - top) * 100, goes, depth ? 0.6 : 0.3, `depth ${depth}, dome ${i}`));
        assert.ok(high() < before);
    });
});

test('the picture: from rest to full lungs the ribs swing as measured, and only up, outward and forward', () => {
    // How far the plane of a rib turns, from its points: the turn that carries it over (its axis goes through the head).
    const tops = {ribs: body('ribs'), front: body('sternumfront')};
    picture.at(0);
    const rest = {side: body('ribs').points, bone: body('sternumfront').points, tip: body('ribsfront').points};
    picture.at(when(0.4, {depth: 1}), {depth: 1});
    const full = {side: body('ribs').points, bone: body('sternumfront').points, tip: body('ribsfront').points};
    assert.ok(tops.ribs.points.length === rest.side.length);
    const mean = (a, b, k) => a.reduce((sum, p, i) => sum + (b[i][k] - p[k]) / a.length, 0);
    // The breastbone goes up and forward.
    assert.ok(mean(rest.bone, full.bone, 1) > 0.015 && mean(rest.bone, full.bone, 2) > 0.005);
    // The chest gets wider.
    const wide = (points) => reach(points, 0)[1] - reach(points, 0)[0];
    assert.ok(wide(full.side) > wide(rest.side) + 0.02);
    // No point of a rib in front sinks.
    rest.tip.forEach((p, i) => assert.ok(full.tip[i][1] > p[1] - 1e-4));
    // A third rib: 11 degrees up (pump handle) and 13 outward (bucket handle); measured on its points beside the spine line and in front.
    const third = rest.side.map((p, i) => [p, full.side[i]]).filter(([p]) => p[0] < -0.1 && p[1] > 1.27 && p[1] < 1.3 && p[2] > 0.08);
    const lift = third.reduce((sum, [p, q]) => sum + (q[1] - p[1]) / third.length, 0);
    // 0.095 m beside its head times the sine of 13 degrees, and 0.035 in front of it times that of 11.
    near(lift, 0.095 * Math.sin(13 * Math.PI / 180) + 0.035 * Math.sin(11 * Math.PI / 180), 0.005, 'lift of the third rib');
    // A quiet breath: in proportion to the air, 500 of 3,600 mL.
    picture.at(0.4, {depth: 0});
    near(mean(rest.bone, body('sternumfront').points, 1) / mean(rest.bone, full.bone, 1), 500 / 3600, 1e-3);
});

test('the picture: the windpipe’s cartilages are open at the back', () => {
    picture.at(0);
    // It leans: each centimetre by itself.
    [1.3, 1.32, 1.34, 1.36, 1.375].forEach((low) => {
        const [pipe, rings] = ['trachea', 'rings'].map((id) => body(id).points.filter((p) => p[1] >= low && p[1] < low + 0.012));
        const [back, front] = reach(pipe, 2);
        const [right, left] = reach(pipe, 0);
        const middle = (right + left) / 2;
        const near4 = (points, there) => points.filter((p) => Math.abs(p[0] - middle) < 0.004 && there(p[2])).length;
        assert.ok(near4(rings, (z) => z > (back + front) / 2) > 5, `in front at ${low}`);
        assert.equal(near4(rings, (z) => z < (back + front) / 2), 0, `at the back at ${low}`);
    });
});

test('the picture: what is drawn of the chest is closed, and no key shape turns it inside out', () => {
    [[0, {}], [0.4, {}], [0.4, {depth: 1}]].forEach(([at, v]) => {
        picture.at(when(at, v), v);
        [...LOBES.flatMap((id) => [id, `${id}front`]), 'ribs', 'ribsfront', 'diaphragm', 'diaphragmfront',
            'heart', 'trachea', 'rings', 'treer', 'treel'].forEach((id) => {
            const {open, volume} = solid(picture.parent.getObjectByName(id));
            assert.ok(open <= 4, `${id}: ${open} open edges at ${at}`);
            assert.ok(volume > 0, `${id} inside out at ${at}`);
        });
    });
});

test('the picture: oxygen goes from the air into the capillary, carbon dioxide out of it; the arrow follows the air', () => {
    const {nodes} = picture.scene;
    const spots = (id) => {
        const swarm = nodes[id].children[0];
        const matrix = nodes[id].matrix.clone();
        return Array.from({length: swarm.count}, (_, i) => {
            swarm.getMatrixAt(i, matrix);
            return matrix.elements.slice(12, 15);
        });
    };
    // The nearest point of the capillary's middle line lies on its mesh's rings of eleven points.
    const wall = nodes.capillary.children[0].geometry.attributes.position;
    const line = Array.from({length: wall.count / 11}, (_, r) => [0, 1].map((k) => Array.from({length: 10}, (_, i) =>
        wall.getComponent(r * 11 + i, k)).reduce((sum, x) => sum + x / 10, 0)));
    const off = ([x, y]) => Math.min(...line.map(([a, b]) => Math.hypot(a - x, b - y)));
    settings.forEach((v) => {
        for (let at = 0; at < 1; at += 0.02) {
            const now = model.state(at, v);
            picture.at(at, v);
            // -1 is the air, 1 the blood.
            ['oxygen', 'carbon'].forEach((id) => spots(id).map(off).forEach((far, i) => {
                assert.ok(now[id][i] < 0.85 || far < 0.007, `${id} ${i} is in the blood, but ${far} from it`);
                assert.ok(now[id][i] > -0.8 || far > 0.0165, `${id} ${i} is in the air, but only ${far} from the blood`);
            }));
        }
        const arrow = nodes.air.children[0];
        const up = (at) => {
            picture.at(when(at, v), v);
            return arrow.visible ? Math.sign(arrow.children[1].getWorldPosition(arrow.position.clone()).y
                - arrow.getWorldPosition(arrow.position.clone()).y) : 0;
        };
        assert.deepEqual([up(0), up(0.2), up(0.4), up(0.7)], [0, -1, 0, 1]);
    });
});

test('the picture: the arrow of the air stays just above the windpipe, wherever that slides', () => {
    const arrow = picture.scene.nodes.air.children[0];
    const lowest = () => {
        let low = Infinity;
        picture.parent.updateMatrixWorld(true);
        arrow.traverse((part) => {
            const points = part.geometry?.attributes.position;
            const spot = part.position.clone();
            for (let i = 0; points && i < points.count; i++) {
                low = Math.min(low, part.localToWorld(spot.fromBufferAttribute(points, i)).y);
            }
        });
        return low;
    };
    // At the pipe's scale in the scene; in mm of the body.
    const gap = (at, v) => {
        picture.at(when(at, v), v);
        const pipe = picture.parent.getObjectByName('trachea');
        const top = pipe.position.clone();
        const spot = top.clone();
        top.y = -Infinity;
        for (let i = 0; i < pipe.geometry.attributes.position.count; i++) {
            pipe.getVertexPosition(i, spot);
            pipe.localToWorld(spot);
            top.y = Math.max(top.y, spot.y);
        }
        return lowest() - top.y;
    };
    const gaps = [0, 1].flatMap((depth) => [0.05, 0.1, 0.2, 0.3, 0.35].map((at) => gap(at, {depth}) * 1000));
    assert.ok(Math.min(...gaps) > 0 && Math.max(...gaps) - Math.min(...gaps) < 2,
        `mm above the windpipe: ${gaps.map((x) => x.toFixed(1)).join(', ')}`);
});

test('the readouts at the moments hold with every setting, also rounded', () => {
    for (let breaths = 12; breaths <= 18; breaths++) {
        [0, 1].forEach((depth) => {
            const v = {breaths, depth};
            const say = (id, off) => model.measure(model.state(Math.round(model.moments(v)[id] * 1e6) / 1e6 + off, v), v);
            [-4e-7, 0, 4e-7].forEach((off) => {
                assert.deepEqual([say('rest', off + 1).air, say('rest', off + 1).muscles, say('rest', off + 1).alveolar], [0, 0, 0]);
                assert.deepEqual([say('contracts', off).muscles, say('contracts', off).alveolar], [1, 1]);
                assert.deepEqual([say('flowsin', off).air, say('flowsin', off).alveolar], [1, 1]);
                assert.deepEqual([say('full', off).air, say('full', off).alveolar], [0, 0]);
                assert.deepEqual([say('flowsout', off).air, say('flowsout', off).muscles, say('flowsout', off).alveolar], [2, 0, 2]);
            });
            if (depth) {
                return;
            }
            near(say('cellarrives', 1e-6).cell, 40, 0.1);
            near(say('cellarrives', 1e-6).cellcarbon, 45, 0.1);
            near(say('exchanged', 0).cell, 104, 2);
            // Before it comes there is no red cell to speak of.
            assert.equal(say('cellarrives', -0.01).cell, null);
        });
    }
});

/** The middles of the air spaces of the close-up: the end of the airway, five round about, and the middle one (scene.js). */
const SPACES = [[0, 0], ...[90, 30, -30, -90, -150, 150].map((a) => [0.185 * Math.cos(a / 180 * Math.PI),
    0.185 * Math.sin(a / 180 * Math.PI)])];

/** Where the bodies of a swarm are. */
const swarmed = (id) => {
    const swarm = picture.scene.nodes[id].children[0];
    const matrix = picture.parent.matrix.clone();
    return Array.from({length: swarm.count}, (_, i) => {
        swarm.getMatrixAt(i, matrix);
        return matrix.elements.slice(12, 15);
    });
};

check('C14', 'both gases cross in every alveolus, on both sides of each capillary, and none after a third of the way', () => {
    settings.forEach((v) => {
        const met = {oxygen: SPACES.map(() => new Set()), carbon: SPACES.map(() => new Set())};
        for (let at = 0; at < 1; at += 0.01) {
            const now = model.state(at, v);
            picture.at(at, v);
            ['oxygen', 'carbon'].forEach((id) => swarmed(id).forEach(([x, y], i) => {
                // Those that are in the air: the space whose middle is nearest.
                if (now[id][i] < -0.6) {
                    const far = SPACES.map(([a, b]) => Math.hypot(a - x, b - y));
                    met[id][far.indexOf(Math.min(...far))].add(i);
                }
            }));
        }
        Object.entries(met).forEach(([id, spaces]) => spaces.forEach((some, i) => assert.ok(some.size > 0, `no ${id} in space ${i}`)));
    });
    ['oxygen', 'carbon'].forEach((id) => {
        assert.ok(CROSSINGS[id].every(({along}) => along > 0 && along <= 1 / 3));
        assert.equal(new Set(CROSSINGS[id].map(({capillary, side}) => `${capillary}|${side}`)).size, CAPILLARIES * 2);
        // Most of them near the beginning.
        assert.ok(CROSSINGS[id].filter(({along}) => along < 1 / 6).length > CROSSINGS[id].length / 2);
    });
});

check('C15', 'a deep breath is taken once, then come four quiet ones; no gas pressure and no figure for a minute with it', () => {
    for (let breaths = 12; breaths <= 18; breaths++) {
        const [quiet, deep] = [0, 1].map((depth) => ({breaths, depth}));
        const round = 1 / model.rate(deep);
        const all = Array.from({length: 6001}, (_, i) => air(i / 6000 * round, deep));
        const tops = all.filter((a, i) => i > 0 && i < 6000 && a.volume >= all[i - 1].volume && a.volume > all[i + 1].volume);
        assert.deepEqual(tops.map((a) => Math.round(a.volume / 100)), [60, 29, 29, 29, 29]);
        // The quiet ones are the same as without it, second for second.
        near(round, model.real(deep), 1e-9);
        const long = 60 / breaths;
        for (let t = 0.05; t < long; t += 0.1) {
            near(air(round - long + t, deep).volume, air(t, quiet).volume, 1e-6);
            near(air(round - long + t, deep).alveolar, air(t, quiet).alveolar, 1e-9);
        }
        for (let at = 0; at < 1; at += 0.01) {
            const out = model.measure(model.state(at, deep), deep);
            assert.deepEqual([out.cell, out.cellcarbon, out.minute, out.reaching], [null, null, null, null]);
        }
        assert.deepEqual(Object.keys(model.moments(deep)), ['rest', 'contracts', 'flowsin', 'full', 'flowsout']);
    }
});

test('with every setting, at every moment: each readout is true of the picture’s own numbers', () => {
    settings.forEach((v) => {
        const steps = 2000;
        const second = 1 / steps / model.rate(v);
        const said = Array.from({length: steps + 1}, (_, i) => model.measure(model.state(i / steps, v), v));
        said.slice(0, -1).forEach((out, i) => {
            const grows = (said[i + 1].volume - out.volume) * 1000 / second;
            // Words and numbers: air flows in while the volume grows, and the pressure is below that outside just then.
            assert.ok(out.air !== 1 || grows > -1, `flows in at ${i}, ${grows}`);
            assert.ok(out.air !== 2 || grows < 1, `flows out at ${i}, ${grows}`);
            assert.equal(out.alveolar, out.air, 'below while it flows in, above while it flows out');
            assert.ok(out.air !== 1 || out.muscles === 1 || said[(i + 1) % steps].muscles === 1,
                `flows in with the muscles relaxed at ${i}`);
            assert.ok(out.air !== 2 || out.muscles === 0 || said[i + 1].muscles === 0, `flows out with them contracted at ${i}`);
            assert.ok(out.volume >= 2.4 - 1e-9 && out.volume <= 6 + 1e-9);
            // 2 cm for 500 mL, 5.5 cm for 3,600.
            assert.ok(out.diaphragm >= 0 && out.diaphragm <= (v.depth ? 5.5 : 2) + 1e-9);
        });
        if (!v.depth) {
            const flows = said.slice(0, -1).reduce((sum, out, i) => sum + Math.max(0, said[i + 1].volume - out.volume), 0);
            near(flows * v.breaths, said[0].minute, 1e-3);
            near(said[0].reaching, said[0].minute - v.breaths * 0.15, 1e-9);
        }
    });
});

test('the texts: what they say about numbers is what is drawn and reckoned', () => {
    const lang = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
    const say = (key) => lang.match(new RegExp(`'${key}'\\] = '(.*)';`))[1];
    // Numbers of quiet breathing are said to be that.
    ['oxygen', 'carbon', 'cells'].forEach((id) => assert.match(say(`parttext_breathing_${id}`), /[Ii]n quiet breathing/, id));
    assert.match(say('parttext_breathing_cells'), /[Hh]aemoglobin/);
    assert.match(say('parttext_breathing_ribs'), /muscles between them/);
    assert.match(say('parttext_breathing_trachea'), /150 mL/);
    assert.match(say('parttext_breathing_trachea'), /When one breathes in, it slides down a little\./);
    assert.match(say('parttext_breathing_bronchusl'), /coloured piece ends shortly before/);
    assert.match(say('parttext_breathing_front'), /ribs 8, 9 and 10/);
    assert.match(say('parttext_breathing_air'), /16 to 17% oxygen/);
    assert.match(say('word_breathing_pressure'), /mmHg/);
    const about = say('about_breathing');
    assert.match(about, /great vessels/);
    // The drawn lungs' own volume, in L.
    const drawn = (share, v) => {
        picture.at(when(share, v), v);
        return LOBES.flatMap((id) => [id, `${id}front`])
            .reduce((sum, id) => sum + solid(picture.parent.getObjectByName(id)).volume, 0) * 1000;
    };
    const [, rest, full] = about.match(/about ([\d.]+) L at rest and ([\d.]+) L in a deep breath/);
    near(drawn(0, {}), Number(rest), 0.06, 'drawn at rest');
    near(drawn(0.4, {depth: 1}), Number(full), 0.06, 'drawn in a deep breath');
});

check('C16', 'the heart rests on the diaphragm all through a quiet and a deep breath', () => {
    // Columns of 8 mm: the lowest of the heart, the highest of the diaphragm.
    const columns = (points, better) => {
        const map = new Map();
        points.forEach((p) => {
            const key = `${Math.floor(p[0] / 0.008)},${Math.floor(p[2] / 0.008)}`;
            map.set(key, map.has(key) ? better(map.get(key), p[1]) : p[1]);
        });
        return map;
    };
    const gaps = () => {
        const [low, top] = [columns(body('heart').points, Math.min), columns(both('diaphragm').flatMap((h) => h.points), Math.max)];
        return new Map([...low].filter(([key]) => top.has(key)).map(([key, y]) => [key, (y - top.get(key)) * 100]));
    };
    [0, 1].forEach((depth) => {
        picture.at(0, {depth});
        const lies = [...gaps()].filter(([, gap]) => gap < 0.7).map(([key]) => key);
        assert.ok(lies.length > 15, `it lies on it at ${lies.length} places`);
        for (let share = 0; share < 1; share += 0.05) {
            picture.at(when(share, {depth}), {depth});
            const now = gaps();
            const found = lies.map((key) => now.get(key)).filter((gap) => gap !== undefined).sort((a, b) => a - b);
            const middle = found[Math.floor(found.length / 2)];
            assert.ok(middle > -0.5 && middle < 1, `${middle} cm between them at ${share}, depth ${depth}`);
        }
    });
});

check('C17', 'the horizontal fissure is level with the 4th rib cartilage in front; the middle lobe lies beside the heart', () => {
    picture.at(0);
    const [upper, middle] = ['loberu', 'loberm'].map((id) => both(id).flatMap((half) => half.points));
    // In front, toward the middle. That cartilage meets the breastbone at 1.230 m in this body.
    const front = (points) => points.filter((p) => p[0] > -0.05 && p[2] > 0.15).map((p) => p[1]);
    near(Math.min(...front(upper)), 1.23, 0.012, 'the upper lobe ends at');
    near(Math.max(...front(middle)), 1.23, 0.012, 'the middle lobe begins at');
    // What of the right lung is nearest to the heart's right border, below that height.
    const nearest = (points, p) => Math.min(...points.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
    const border = body('heart').points.filter((p) => p[0] < -0.026 && p[1] > 1.185 && p[1] < 1.222 && p[2] > 0.1);
    assert.ok(border.length > 10);
    const beside = border.filter((p) => nearest(middle, p) < nearest(upper, p) && nearest(middle, p) < 0.025);
    assert.ok(beside.length > border.length * 0.9, `${beside.length} of ${border.length}`);
});

/**
 * How far a point is from a face.
 *
 * @param {number[]} p
 * @param {Array} corners Three points
 * @returns {number}
 */
const toFace = (p, [a, b, c]) => {
    const less = (u, w) => u.map((x, k) => x - w[k]);
    const dot = (u, w) => u.reduce((sum, x, k) => sum + x * w[k], 0);
    const line = (from, to) => {
        const [way, off] = [less(to, from), less(p, from)];
        const share = Math.min(1, Math.max(0, dot(way, off) / (dot(way, way) || 1)));
        return Math.hypot(...less(off, way.map((x) => x * share)));
    };
    const [u, w, off] = [less(b, a), less(c, a), less(p, a)];
    const [uu, uw, ww, pu, pw] = [dot(u, u), dot(u, w), dot(w, w), dot(off, u), dot(off, w)];
    const whole = uu * ww - uw * uw;
    const [i, j] = [(ww * pu - uw * pw) / whole, (uu * pw - uw * pu) / whole];
    return i >= 0 && j >= 0 && i + j <= 1 ? Math.hypot(...off.map((x, k) => x - i * u[k] - j * w[k]))
        : Math.min(line(a, b), line(b, c), line(c, a));
};

/** The numbers of the points that hang together, by where they are. */
const solids = ({points, faces}) => {
    const spots = new Map();
    const same = points.map((p) => {
        const key = p.map((x) => Math.round(x * 1e5)).join();
        return spots.get(key) ?? spots.set(key, spots.size).get(key);
    });
    const group = Array.from({length: spots.size}, (_, i) => i);
    const top = (i) => {
        while (group[i] !== i) {
            i = group[i];
        }
        return i;
    };
    faces.forEach((face) => face.forEach((i) => {
        group[top(same[i])] = top(same[face[0]]);
    }));
    return same.map(top);
};

const CAGE = ['ribs', 'ribsfront', 'cartilagefront', 'sternumfront'];

check('C19', 'the edge of the diaphragm stays fastened to the breastbone’s tip, the rib cartilages and the ribs', () => {
    picture.at(0);
    const dome = () => both('diaphragm').flatMap((half) => half.points);
    const still = dome();
    // The lowest place of its wall in each direction, from one side round the front to the other (every 5 degrees).
    const [round, far] = [(p) => Math.atan2(p[0], p[2] - 0.06) / Math.PI * 180, (p) => Math.hypot(p[0], p[2] - 0.06)];
    const edge = Array.from({length: 45}, (_, i) => i * 5 - 110).map((angle) => {
        const there = still.map((p, i) => i).filter((i) => Math.abs(round(still[i]) - angle) < 4
            && (Math.abs(angle) > 20 || still[i][2] > 0.185));
        const outside = Math.max(...there.map((i) => far(still[i])));
        return there.filter((i) => far(still[i]) > outside - 0.035).reduce((low, i) => (still[i][1] < still[low][1] ? i : low));
    });
    const gaps = () => {
        const faces = CAGE.map(body).flatMap(({points, faces: all}) => all.map((face) => face.map((i) => points[i])));
        const now = dome();
        return edge.map((i) => {
            const p = now[i];
            const close = faces.filter((corners) => corners.some((q) => Math.abs(q[0] - p[0]) < 0.1 && Math.abs(q[1] - p[1]) < 0.1
                && Math.abs(q[2] - p[2]) < 0.1));
            return Math.min(1, ...close.map((corners) => toFace(p, corners))) * 100;
        });
    };
    const rest = gaps();
    rest.forEach((gap, i) => assert.ok(gap < 1.5, `at rest ${gap.toFixed(2)} cm at ${i * 5 - 110} degrees`));
    [0, 1].forEach((depth) => {
        for (let share = 0.05; share < 1; share += 0.05) {
            picture.at(when(share, {depth}), {depth});
            gaps().forEach((gap, i) => assert.ok(gap < 1.5 && Math.abs(gap - rest[i]) < 0.6,
                `${gap.toFixed(2)} cm, at rest ${rest[i].toFixed(2)}, at ${i * 5 - 110} degrees, share ${share.toFixed(2)}, depth ${depth}`));
        }
    });
});

check('C20', 'ribs 1 to 10 have a cartilage in front, those of ribs 8, 9 and 10 join the one above; ribs 11 and 12 have none', () => {
    [[0, 0], [0.4, 0], [0.4, 1]].forEach(([share, depth]) => {
        picture.at(when(share, {depth}), {depth});
        const [ribs, cartilage] = ['ribsfront', 'cartilagefront'].map(body);
        const [rib, piece] = [ribs, cartilage].map(solids);
        [-1, 1].forEach((side) => {
            const touch = (points) => new Set(cartilage.points.map((q, i) => i).filter((i) => points.some((p) =>
                Math.hypot(...p.map((x, k) => x - cartilage.points[i][k])) < 0.006)).map((i) => piece[i]));
            // The front ends of the ribs, from the top: the solids by how high they reach.
            const all = [...new Set(rib)].map((n) => ribs.points.filter((_, i) => rib[i] === n))
                .filter((points) => points[0][0] * side > 0 && points.length > 12)
                .sort((a, b) => reach(b, 1)[1] - reach(a, 1)[1]);
            const ends = all.map((points) => {
                const front = reach(points, 2)[1];
                return points.filter((p) => p[2] > front - 0.008);
            });
            assert.ok(ends.length >= 10, `${ends.length} ribs`);
            const own = ends.map(touch);
            own.slice(0, 10).forEach((some, i) => assert.ok(some.size > 0, `rib ${i + 1}, side ${side}: no cartilage`));
            own.slice(10).forEach((some, i) => assert.equal(some.size, 0, `rib ${i + 11}`));
            // Rib 8, 9, 10: their cartilage touches that of the rib above.
            [7, 8, 9].forEach((i) => {
                const mine = cartilage.points.filter((_, k) => own[i].has(piece[k]));
                assert.ok([...own[i - 1]].some((n) => touch(mine).has(n)), `cartilage ${i + 1} joins none, side ${side}`);
            });
        });
    });
});

test('the picture: no piece of airway stands alone in the cut face, its stem hidden behind it', () => {
    picture.at(0);
    ['r', 'l'].forEach((side) => {
        const tree = body(`tree${side}`);
        const inside = LOBES.filter((id) => id[4] === side).map((id) => ahead(body(id), 0));
        const hidden = (p) => inside.some((count) => count(p) % 2 === 1);
        // What stands out in front of the cut (9.2 cm), taken together where it touches.
        const faces = tree.faces.filter((face) => face.some((i) => tree.points[i][2] > 0.0925));
        const part = solids({points: tree.points, faces});
        const groups = [...new Set(faces.map((face) => part[face[0]]))].map((n) => {
            const own = faces.filter((face) => part[face[0]] === n);
            const points = [...new Set(own.flat())].map((i) => tree.points[i]);
            // Where it goes through the cut.
            const foot = own.flatMap((face) => face.flatMap((i, k) => {
                const [a, b] = [tree.points[i], tree.points[face[(k + 1) % 3]]];
                const share = (0.092 - a[2]) / (b[2] - a[2]);
                return share > 0 && share < 1 ? [[0, 1].map((x) => a[x] + share * (b[x] - a[x])).concat(0.0915)] : [];
            }));
            return {points, foot};
        });
        const seen = groups.filter(({foot}) => foot.some((p) => !hidden(p)));
        let more = true;
        while (more) {
            const next = groups.filter((g) => !seen.includes(g) && seen.some((h) => h.points.some((p) => g.points.some((q) =>
                Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.003))));
            seen.push(...next);
            more = next.length > 0;
        }
        const alone = groups.filter((g) => !seen.includes(g) && reach(g.points, 2)[1] > 0.094);
        assert.deepEqual(alone.map(({points}) => points[0].map((x) => x.toFixed(3)).join(' ')), [], side);
    });
});

check('C18', 'the main bronchi that can be chosen are 2.5 and 5 cm long', () => {
    picture.at(0);
    Object.entries({bronchusr: 0.025, bronchusl: 0.05}).forEach(([id, wanted]) => {
        const {points} = body(id);
        const mean = (list) => [0, 1, 2].map((k) => list.reduce((sum, p) => sum + p[k] / list.length, 0));
        const root = mean(points.filter((p) => Math.abs(p[0]) < 0.004));
        const far = points.map((p) => [Math.hypot(...p.map((x, k) => x - root[k])), p]).sort((a, b) => b[0] - a[0]);
        const end = mean(far.filter(([d]) => d > far[0][0] - 0.004).map(([, p]) => p));
        near(Math.hypot(...end.map((x, k) => x - root[k])), wanted, 0.006, id);
    });
});

check('C21', 'the windpipe gets at most 0.6 cm longer in a breath, and the main bronchi keep their length', () => {
    // The points at both ends are chosen at rest and followed through the breath.
    picture.at(0);
    const ends = (id) => {
        const {points} = body(id);
        const pick = (wanted) => points.map((p, i) => [p, i]).filter(([p]) => wanted(p)).map(([, i]) => i);
        if (id === 'trachea') {
            const [low, high] = reach(points, 1);
            return [pick((p) => p[1] > high - 0.003), pick((p) => p[1] < low + 0.003)];
        }
        const root = pick((p) => Math.abs(p[0]) < 0.004);
        const middle = [0, 1, 2].map((k) => root.reduce((sum, i) => sum + points[i][k] / root.length, 0));
        const far = (p) => Math.hypot(...p.map((x, k) => x - middle[k]));
        const most = Math.max(...points.map(far));
        return [root, pick((p) => far(p) > most - 0.004)];
    };
    const followed = new Map(['trachea', 'bronchusr', 'bronchusl'].map((id) => [id, ends(id)]));
    const long = (id) => {
        const {points} = body(id);
        const [a, b] = followed.get(id).map((list) => [0, 1, 2].map((k) => list.reduce((sum, i) => sum + points[i][k] / list.length, 0)));
        return Math.hypot(...a.map((x, k) => x - b[k]));
    };
    const rest = new Map([...followed.keys()].map((id) => [id, long(id)]));
    const wrong = [];
    [0, 1].forEach((depth) => [0.1, 0.2, 0.3, 0.4].forEach((share) => {
        picture.at(when(share, {depth}), {depth});
        rest.forEach((before, id) => {
            const more = long(id) - before;
            if (id === 'trachea' ? more < -0.0005 || more > 0.006 : Math.abs(more) > 0.0015) {
                wrong.push(`${id} ${(before * 100).toFixed(2)} to ${((before + more) * 100).toFixed(2)} cm at ${share}, depth ${depth}`);
            }
        });
    }));
    assert.deepEqual(wrong, []);
});

check('C22', 'the whole windpipe slides down with the fork, and the angle between the main bronchi stays', () => {
    picture.at(0);
    const mean = (points, list) => [0, 1, 2].map((k) => list.reduce((sum, i) => sum + points[i][k] / list.length, 0));
    const pick = (points, wanted) => points.map((p, i) => [p, i]).filter(([p]) => wanted(p)).map(([, i]) => i);
    const pipe = body('trachea').points;
    const [low, high] = reach(pipe, 1);
    const [top, fork] = [pick(pipe, (p) => p[1] > high - 0.003), pick(pipe, (p) => p[1] < low + 0.003)];
    // Both ends of a pipe: what lies farthest from the fork, and what lies farthest from there.
    // The right pipe is short and wide, so only the change of the angle between them is worth reading, not the angle.
    const ends = ['bronchusr', 'bronchusl'].map((id) => {
        const {points} = body(id);
        const away = (from) => {
            const far = (p) => Math.hypot(...p.map((x, k) => x - from[k]));
            const most = Math.max(...points.map(far));
            return pick(points, (p) => far(p) > most - 0.006);
        };
        const end = away(mean(pipe, fork));
        return [id, away(mean(points, end)), end];
    });
    const now = () => {
        const [a, b] = ends.map(([id, root, end]) => {
            const {points} = body(id);
            const [from, to] = [mean(points, root), mean(points, end)];
            const way = to.map((x, k) => x - from[k]);
            return way.map((x) => x / Math.hypot(...way));
        });
        const {points} = body('trachea');
        return {top: mean(points, top)[1] * 1000, fork: mean(points, fork)[1] * 1000,
            angle: Math.acos(a.reduce((sum, x, k) => sum + x * b[k], 0)) * 180 / Math.PI};
    };
    const rest = now();
    const wrong = [];
    [[0, 4, 6.5, 1.7, 3.5], [1, 10, 15, 5, 10]].forEach(([depth, least, most, leastTop, mostTop]) => {
        [0.1, 0.2, 0.3, 0.4].forEach((share) => {
            picture.at(when(share, {depth}), {depth});
            const {top: up, fork: down, angle} = now();
            const [slid, sunk, turned] = [rest.top - up, rest.fork - down, angle - rest.angle];
            const full = share === 0.4;
            if (Math.abs(turned) > 3 || slid < 0 || sunk < slid
                || (full && (sunk < least || sunk > most || slid < leastTop || slid > mostTop))) {
                wrong.push(`depth ${depth}, ${share}: upper end ${slid.toFixed(1)} mm down, fork ${sunk.toFixed(1)}, `
                    + `angle between the bronchi ${turned.toFixed(1)} degrees`);
            }
        });
    });
    assert.deepEqual(wrong, []);
});

test('the picture: the bases of the lungs stay on the diaphragm in a deep breath', () => {
    const above = (id) => {
        const under = both('diaphragm').flatMap(({points}) => points);
        const {points} = body(id);
        return points.map((p) => {
            const near = under.filter((q) => Math.hypot(p[0] - q[0], p[2] - q[2]) < 0.006).map((q) => q[1]);
            return near.length ? p[1] - Math.max(...near) : NaN;
        });
    };
    const middle = (list) => list.filter(Number.isFinite).sort((a, b) => a - b)[Math.floor(list.filter(Number.isFinite).length / 2)];
    ['loberl', 'loberlfront', 'lobell', 'lobellfront'].forEach((id) => {
        picture.at(0);
        const rest = above(id);
        const base = rest.map((gap, i) => [gap, i]).filter(([gap]) => gap > -0.002 && gap < 0.009).map(([, i]) => i);
        assert.ok(base.length > 50, id);
        picture.at(when(0.4, {depth: 1}), {depth: 1});
        const full = above(id);
        const [before, now] = [rest, full].map((list) => middle(base.map((i) => list[i])));
        assert.ok(now < before + 0.004, `${id}: ${(before * 100).toFixed(2)} cm at rest, ${(now * 100).toFixed(2)} cm with full lungs`);
    });
});

test('the picture: nothing is torn, folded or swollen in a deep breath', () => {
    const soft = ['diaphragm', 'diaphragmfront', 'bronchusr', 'bronchusl', 'treer', 'treel', 'trachea', 'rings', 'heart'];
    picture.at(0);
    const rest = new Map(soft.map((id) => [id, body(id)]));
    picture.at(when(0.4, {depth: 1}), {depth: 1});
    const minus = (a, b) => a.map((x, k) => x - b[k]);
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    soft.forEach((id) => {
        const [before, {points}] = [rest.get(id), body(id)];
        let [turned, all, long] = [0, 0, []];
        before.faces.forEach(([a, b, c]) => {
            const [m, n] = [before.points, points].map((p) => cross(minus(p[b], p[a]), minus(p[c], p[a])));
            const [big, now] = [Math.hypot(...m), Math.hypot(...n)];
            all += big;
            turned += m.reduce((sum, x, k) => sum + x * n[k], 0) < 0 ? big : 0;
            const edge = (p) => Math.hypot(...minus(p[b], p[a]));
            if (edge(before.points) > 0.001) {
                long.push(edge(points) / edge(before.points));
            }
            assert.ok(Number.isFinite(now));
        });
        // In front the diaphragm slopes down to its edge at rest and up to it with full lungs: a little of it tips over by that.
        assert.ok(turned / all < ({diaphragm: 0.004, diaphragmfront: 0.02}[id] ?? 0.002), `${id}: ${(turned / all * 100).toFixed(2)}% of it turned over`);
        // Pipes and the heart keep their shape; the diaphragm gets shorter from top to bottom, and its front is drawn out (the text
        // says so): hardly any of it to more than twice its length.
        long = long.sort((a, b) => a - b);
        const most = long[Math.floor((long.length - 1) * (id.startsWith('diaphragm') ? 0.98 : 1))];
        assert.ok(most < (id.startsWith('diaphragm') ? 2.1 : 1.75), `${id}: a part is drawn out ${most.toFixed(2)} times`);
        assert.ok(id.startsWith('diaphragm') || long[Math.floor(long.length * 0.02)] > 0.6, `${id} shrinks to ${long[0]}`);
    });
});

test('the picture: the blue sheet behind the cut never comes in front of a cut face', () => {
    // The cut faces: those that lie flat at 9.2 cm at rest.
    picture.at(0);
    const cut = new Map(LOBES.map((id) => {
        const {points, faces} = body(id);
        return [id, faces.filter((face) => face.every((i) => Math.abs(points[i][2] - 0.092) < 1e-5))];
    }));
    assert.ok([...cut.values()].every((faces) => faces.length > 0));
    [0, 1].forEach((depth) => [0, 0.2, 0.4].forEach((share) => {
        picture.at(when(share, {depth}), {depth});
        [['fluidr', ['loberu', 'loberm', 'loberl']], ['fluidl', ['lobelu', 'lobell']]].forEach(([sheet, lobes]) => {
            const {points, faces} = body(sheet);
            const solids = lobes.map((id) => ahead({points: body(id).points, faces: cut.get(id)}, 2));
            const seen = faces.filter((face) => {
                const spots = [[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4]].map((w) => [0, 1, 2].map((k) =>
                    face.reduce((sum, i, n) => sum + points[i][k] * w[n], 0) / w.reduce((a, b) => a + b, 0)));
                // In front of a lobe's cut face: it doesn't lie ahead, but does from 2 cm farther back.
                return spots.some((p) => solids.some((count) => count(p) === 0 && count([p[0], p[1], p[2] - 0.02]) > 0));
            });
            assert.equal(seen.length, 0, `${sheet} at ${share}, depth ${depth}: ${seen.length} faces`);
        });
    }));
});

/** The words a visitor reads, and a page that notes what is written (letters 0.57 of their height wide, as in system fonts). */
const ENGLISH = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
const said = (kind) => Object.fromEntries([...ENGLISH.matchAll(new RegExp(`\\['${kind}_breathing_(\\w+)'\\] = '(.*)';`, 'g'))]
    .map((m) => [m[1], m[2]]));
const writing = async(run) => {
    const make = globalThis.document?.createElement;
    const had = !!globalThis.document;
    const notes = [];
    const pen = () => {
        const g = {font: '', roundRect() {}, fillRect() {}, beginPath() {}, fill() {}, save() {}, restore() {}, translate() {},
            rotate() {}, setTransform() {}, scale() {},
            measureText: (text) => ({width: text.length * 0.57 * Number(g.font.match(/(\d+)px/)[1])}),
            fillText: (text) => notes.push({text, high: Number(g.font.match(/(\d+)px/)[1])})};
        return g;
    };
    globalThis.document = globalThis.document || {};
    globalThis.document.createElement = (tag) => (tag === 'canvas' ? {getContext: pen} : make?.call(globalThis.document, tag));
    try {
        return {made: await run(), notes};
    } finally {
        if (had) {
            globalThis.document.createElement = make;
        } else {
            delete globalThis.document;
        }
    }
};

test('the names cover neither the graphs nor the close-up, nor each other, from 2.5 m, in front and 30 degrees aside', async() => {
    const {THREE, parent, scene, kit} = picture;
    const {made: tags} = await writing(() => kit.tags(parent, scene.nodes, scene.tags, said('part')));
    // As at first: without the front of the chest.
    const front = ['front', 'lungfront', 'heart'].map((id) => scene.nodes[id]);
    front.forEach((node) => {
        node.visible = false;
    });
    [0, 1].forEach((depth) => [-30, 0, 30].forEach((aside) => {
        picture.at(when(0.4, {depth}), {depth});
        const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.01, 50);
        camera.position.set(2.5 * Math.sin(aside * Math.PI / 180), 1.6, 2.5 * Math.cos(aside * Math.PI / 180));
        camera.lookAt(0, 1, 0);
        camera.updateMatrixWorld(true);
        // Twice: how large a name is written goes by which others are shown.
        tags.show(true, {eye: camera.position});
        tags.show(true, {eye: camera.position});
        const plates = [];
        parent.traverseVisible((o) => o.isSprite && plates.push(o));
        assert.ok(plates.length > 8, `${plates.length} names are shown`);
        const seen = (v) => v.clone().applyMatrix4(camera.matrixWorldInverse);
        const boxes = plates.map((plate) => {
            const at = seen(plate.getWorldPosition(new THREE.Vector3()));
            return {x: at.x / -at.z, y: at.y / -at.z, w: plate.scale.x / 2 / -at.z, h: plate.scale.y / 2 / -at.z,
                name: plate.position.toArray().map((v) => v.toFixed(2)).join(' ')};
        });
        boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(Math.abs(a.x - b.x) > a.w + b.w - 0.002
            || Math.abs(a.y - b.y) > a.h + b.h - 0.002, `the names at ${a.name} and ${b.name} from ${aside} degrees`)));
        // The upper graph hides nothing of the lower one: a corner of that is never behind it.
        const upper = new THREE.Box3().setFromObject(scene.nodes.volumegraph);
        const lower = new THREE.Box3().setFromObject(scene.nodes.pressuregraph);
        const [bottom, top] = [new THREE.Vector3(0.5, upper.min.y, upper.max.z), new THREE.Vector3(0.5, lower.max.y, lower.min.z)]
            .map(seen);
        assert.ok(top.y / -top.z < bottom.y / -bottom.z + 0.012, `the graphs one before the other from ${aside} degrees`);
        ['alveoli', 'capillary', 'volumegraph', 'pressuregraph'].forEach((id) => scene.nodes[id].traverseVisible((mesh) => {
            // (The thread from the lung to the close-up may pass behind a name.)
            if (!mesh.isMesh || (id === 'alveoli' && mesh.userData.plain)) {
                return;
            }
            const {index, attributes: {position: p}} = mesh.geometry;
            const corner = (i) => {
                const v = seen(mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(p, i)));
                return [v.x / -v.z, v.y / -v.z];
            };
            const spots = Array.from({length: p.count}, (_, i) => corner(i));
            const cover = boxes.find((b) => {
                const inside = ([x, y]) => Math.abs(x - b.x) < b.w && Math.abs(y - b.y) < b.h;
                if (spots.some(inside)) {
                    return true;
                }
                // Large faces have few corners: points across each.
                for (let i = 0; index && i < index.count; i += 3) {
                    const [o, q, r] = [0, 1, 2].map((k) => spots[index.getX(i + k)]);
                    if (Math.hypot(q[0] - o[0], q[1] - o[1]) + Math.hypot(r[0] - o[0], r[1] - o[1]) > 0.04) {
                        for (let u = 0; u <= 12; u++) {
                            for (let w = 0; w <= 12 - u; w++) {
                                if (inside([0, 1].map((k) => o[k] + (q[k] - o[k]) * u / 12 + (r[k] - o[k]) * w / 12))) {
                                    return true;
                                }
                            }
                        }
                    }
                }
                return false;
            });
            assert.ok(!cover, `the name at ${cover?.name} covers the ${id} from ${aside} degrees`);
        }));
    }));
    front.forEach((node) => {
        node.visible = true;
    });
    tags.dispose();
});

test('what stands at the axes of the graphs can be read from the ring on the floor', async() => {
    const words = said('word');
    const {notes} = await writing(() => built('breathing').then(async({THREE, kit}) => {
        const {create} = await import('../../sim/phenomena/amd/src/breathing/scene.js');
        return create(THREE, {parent: new THREE.Group(), kit, words});
    }));
    // From 2.05 m, eyes at 1.6 m, on a screen 720 points high that shows 60 to 70 degrees: 10 points are 3.6 cm.
    ['breath', 'volume', 'pressure', 'alveoli', 'around'].forEach((id) => {
        const sizes = notes.filter(({text}) => text === words[id]).map(({high}) => high / 1600);
        assert.ok(sizes.length > 0 && Math.min(...sizes) >= 0.034, `${words[id]}: ${sizes.map((x) => (x * 100).toFixed(1))} cm`);
    });
});
