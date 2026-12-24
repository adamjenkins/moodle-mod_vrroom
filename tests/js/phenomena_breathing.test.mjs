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
import {built, check, phenomenon, solid} from './support/phenomenon.mjs';
import {GAS, LUNGS, VOLUMES, air, blood, minute} from '../../sim/phenomena/amd/src/breathing/model.js';

const {model, start} = await phenomenon('breathing');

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
    near(model.state(0.4, {breaths: 12, depth: 1}).volume, 6000, 0.001);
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

test('each named moment shows what its name says, in every breath and at every rate', () => {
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
const settings = [12, 15, 18].flatMap((breaths) => [0, 1].map((depth) => ({breaths, depth})));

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
            picture.at(at, v);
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
        picture.at(at, {depth});
        ['r', 'l'].forEach((side) => {
            const lobes = LOBES.filter((id) => id[4] === side).flatMap(both);
            const within = lobes.map((lobe) => ahead(lobe, 0));
            // Between two lobes a branch may cross the fissure: up to 4 mm from a lobe.
            const beside = (p) => lobes.some(({points}) => points.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.004));
            const out = body(`tree${side}`).points.filter((p) => Math.abs(p[0]) > 0.068
                && !within.some((count) => count(p) % 2 === 1) && !beside(p));
            assert.deepEqual(out, [], `${side} at ${at}, depth ${depth}`);
        });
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
    // The right main bronchus is the steeper one.
    const slope = (id) => {
        const points = body(id).points.filter((p) => p[1] > 1.24);
        return (reach(points, 1)[1] - reach(points, 1)[0]) / Math.max(...points.map((p) => Math.abs(p[0])));
    };
    assert.ok(slope('bronchusr') > slope('bronchusl') * 1.2);
});

test('the picture: two domes, the right one 1 cm higher; they go down by 2 and by 5.5 cm and get flatter', () => {
    const domes = () => [-1, 1].map((side) => Math.max(...both('diaphragm').flatMap((half) => half.points)
        .filter((p) => p[0] * side > 0.03).map((p) => p[1])));
    const high = () => domes()[0] - reach(both('diaphragm').flatMap((half) => half.points), 1)[0];
    picture.at(0);
    const [rest, before] = [domes(), high()];
    near((rest[0] - rest[1]) * 100, 1, 0.15, 'right above left, cm');
    [[0, 2], [1, 5.5]].forEach(([depth, goes]) => {
        picture.at(0.4, {depth});
        domes().forEach((top, i) => near((rest[i] - top) * 100, goes, depth ? 0.8 : 0.3, `depth ${depth}, dome ${i}`));
        assert.ok(high() < before);
    });
});

test('the picture: from rest to full lungs the ribs swing as measured, and only up, outward and forward', () => {
    // How far the plane of a rib turns, from its points: the turn that carries it over (its axis goes through the head).
    const tops = {ribs: body('ribs'), front: body('sternumfront')};
    picture.at(0);
    const rest = {side: body('ribs').points, bone: body('sternumfront').points, tip: body('ribsfront').points};
    picture.at(0.4, {depth: 1});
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
        picture.at(at, v);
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
            picture.at(at, v);
            return arrow.visible ? Math.sign(arrow.children[1].getWorldPosition(arrow.position.clone()).y
                - arrow.getWorldPosition(arrow.position.clone()).y) : 0;
        };
        assert.deepEqual([up(0), up(0.2), up(0.4), up(0.7)], [0, -1, 0, 1]);
    });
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
            near(say('cellarrives', 1e-6).cell, 40, 0.1);
            near(say('cellarrives', 1e-6).cellcarbon, 45, 0.1);
            near(say('exchanged', 0).cell, 104, 2);
            // Before it comes there is no red cell to speak of.
            assert.equal(say('cellarrives', -0.01).cell, null);
        });
    }
});
