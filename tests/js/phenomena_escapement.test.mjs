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
 * The pendulum clock: the Checks of its fact sheet (dev-docs phenomena/facts/11-clock-escapement.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_escapement.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {WALLS, built, check, contrast, phenomenon} from './support/phenomenon.mjs';
import {ARBOR, INNER, OUTER, PALLETS, PUSH, TEETH, TOOTH, needed, period, placed, times, tooth}
    from '../../sim/phenomena/amd/src/escapement/model.js';

const {read} = await import('../../sim/phenomena/amd/src/sim.js');
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createKit} = await import('../../sim/phenomena/amd/src/kit.js');
const {create} = await import('../../sim/phenomena/amd/src/escapement/scene.js');

const {model, start} = await phenomenon('escapement');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const DEG = Math.PI / 180;
/** A pendulum of exactly 2 s. */
const SECONDS = Object.assign({}, start, {length: needed(2)});
const cycle = (v = SECONDS, steps = 4000) => Array.from({length: steps + 1}, (_, i) => model.state(i / steps, v));
/** Each tooth's point as the pallets see it: distance from their axle, and direction with the pallets in the middle. */
const seen = (s) => s.teeth.map((tooth) => {
    const [x, y] = [Math.sin(tooth * DEG), Math.cos(tooth * DEG) - ARBOR];
    return [Math.hypot(x, y), Math.atan2(y, x) / DEG - s.angle];
});
/** How far a tooth's point is inside a pallet (above 0), or beside it (below 0). */
const inside = ([r, direction], {dead, leaves}, side) => {
    // The sloping face is straight; the pallet is on the side of it away from the wheel's top.
    const [[x, y], [x0, y0], [x1, y1]] = [[r, direction], dead, leaves]
        .map(([d, a]) => [d * Math.cos(a * DEG), d * Math.sin(a * DEG)]);
    const across = ((x - x0) * (y1 - y0) - (y - y0) * (x1 - x0)) / Math.hypot(x1 - x0, y1 - y0);
    // Which side of the line the body is on, from a place in it.
    const [bx, by] = [dead[0] * Math.cos((dead[1] + side * 5) * DEG), dead[0] * Math.sin((dead[1] + side * 5) * DEG)];
    const body = Math.sign((bx - x0) * (y1 - y0) - (by - y0) * (x1 - x0));
    return Math.min(OUTER - r, r - INNER, body * across);
};

check('C1', 'thirty teeth', () => {
    assert.equal(TEETH, 30);
    assert.equal(model.state(0, start).teeth.length, 30);
});

check('C2', 'the wheel turns once a minute, clockwise', () => {
    near(model.state(60 / model.real(SECONDS), SECONDS).wheel - model.state(0, SECONDS).wheel, 360, 1e-6);
    // Clockwise from the top is to the right.
    const [a, b] = [0, 1].map((turn) => model.state(turn, SECONDS).teeth[4]);
    assert.ok(Math.sin(b * DEG) > Math.sin(a * DEG) && Math.cos(a * DEG) > 0);
});

check('C3', 'six degrees a beat: a push and a fall', () => {
    near(PUSH, 3.46, 0.02);
    [0, 0.5].forEach((from) => {
        const [unlock, escape] = times(2);
        const wheel = (at) => model.state(from + at, SECONDS).wheel;
        near(wheel(escape - 1e-9) - wheel(unlock), 3.46, 0.02);
        near(wheel(0.499) - wheel(escape), 2.54, 0.02);
        near(wheel(0.5) - wheel(0), 6, 1e-9);
    });
});

check('C4', 'with a tooth at rest on a dead face the wheel stands', () => {
    const all = cycle();
    all.slice(1).forEach((s, i) => {
        if ([0, 3].includes(s.phase) && s.phase === all[i].phase) {
            assert.equal(s.wheel, all[i].wheel);
        }
    });
    assert.ok(all.filter((s) => s.phase % 3 === 0).length > 2000);
});

check('C5', 'the wheel never turns back', () => {
    [1.5, 2, 3].forEach((swing) => {
        const all = cycle(Object.assign({}, SECONDS, {swing}));
        all.slice(1).forEach((s, i) => assert.ok(s.wheel >= all[i].wheel - 1e-9));
    });
});

check('C6', "the pallets' axle is 1.4142 wheel radii above the wheel's", () => near(ARBOR, 1.4142, 0.00005));

check('C7', 'the dead faces are arcs round the pallets\u2019 axle, so the resting tooth stays on them', () => {
    [1.5, 2, 3].forEach((swing) => cycle(Object.assign({}, SECONDS, {swing})).filter((s) => s.phase % 3 === 0).forEach((s) => {
        const wanted = s.phase ? 0.9698 : 1.0302;
        const [from, to] = s.phase ? [-44.3, -41] : [-139, -135.7];
        assert.equal(seen(s).filter(([r, d]) => Math.abs(r - wanted) < 0.0001 && d > from && d < to).length, 1);
    }));
});

check('C8', 'tick and tock', () => {
    const all = cycle(SECONDS, 200000);
    const falls = all.map((s, i) => (i && s.phase % 3 === 2 && all[i - 1].phase % 3 === 1 ? i / 100000 : 0)).filter(Boolean);
    assert.equal(falls.length, 2);
    near(falls[0], 0.715, 0.0005);
    near(falls[1], 1.715, 0.0005);
});

check('C9', 'one thing after the other', () => {
    const order = cycle().map((s) => s.phase).filter((phase, i, all) => phase !== all[i - 1]);
    assert.deepEqual(order, [0, 1, 2, 3, 4, 5, 0]);
});

check('C10', 'pushed on the entry pallet the bob goes left, on the exit pallet right', () => {
    const all = cycle();
    all.slice(1).forEach((s, i) => {
        if (s.phase % 3 === 1) {
            assert.equal(Math.sign(s.angle - all[i].angle), s.phase === 1 ? -1 : 1);
            assert.equal(s.way, s.phase === 1 ? -1 : 1);
            assert.equal(s.contact, s.phase === 1 ? 'entry' : 'exit');
        }
    });
    // Entry is on the left.
    assert.ok(placed(PALLETS.entry.dead, 0)[0] < 0 && placed(PALLETS.exit.dead, 0)[0] > 0);
});

check('C11', 'the pendulum that takes two seconds', () => near(needed(2), 0.9936, 0.00005));

check('C12', 'a quarter as long, half the time', () => near(period(0.2484), 1, 0.0005));

check('C13', 'never two teeth on the pallets, and none inside them', () => {
    [1.5, 2, 3].forEach((swing) => cycle(Object.assign({}, SECONDS, {swing})).forEach((s) => {
        const deep = seen(s).flatMap((tooth) => [inside(tooth, PALLETS.entry, -1), inside(tooth, PALLETS.exit, 1)]);
        assert.ok(Math.max(...deep) < 0.0005, `${Math.max(...deep)} inside in phase ${s.phase}`);
        const touching = deep.filter((x) => x > -0.0005).length;
        // While one falls away and the next arrives, the first still is near.
        assert.ok(touching <= 1, `${touching} teeth in phase ${s.phase}`);
        assert.ok(s.contact === null || touching === 1, `${s.contact} is not touched in phase ${s.phase}`);
    }));
});

check('C14', 'with a swing of 1.25 degrees no tooth gets by', () => {
    [1, 1.25].forEach((swing) => {
        const v = Object.assign({}, SECONDS, {swing});
        [0, 0.3, 0.6, 5.4].forEach((turn) => assert.equal(model.state(turn, v).wheel, 0));
    });
});

test('the corners where the sheet has them', () => {
    [['entry', 'dead', -0.7376, -0.7192], ['entry', 'leaves', -0.6703, -0.7008], ['exit', 'dead', 0.6944, -0.677],
        ['exit', 'leaves', 0.7121, -0.7445]].forEach(([pallet, corner, x, y]) => {
        const at = placed(PALLETS[pallet][corner], 0);
        near(at[0], x, 0.0001);
        near(at[1] - ARBOR, y, 0.0001);
    });
});

test('each named moment shows what its name says', () => {
    [1.5, 2, 3].forEach((swing) => {
        const v = Object.assign({}, start, {swing});
        const phase = Object.fromEntries(Object.entries(model.moments(v)).map(([id, at]) =>
            [id, model.state(Math.round(at * 1e6) / 1e6, v).phase]));
        assert.deepEqual(phase, {right: 0, entryunlocks: 1, entrypush: 1, tick: 3, left: 3, exitunlocks: 4, exitpush: 4, tock: 0});
    });
    assert.equal(model.measure(model.state(0, start)).seconds, 1);
    assert.equal(model.measure(model.state(0, Object.assign({}, start, {length: 0.98}))).seconds, 0);
});

/** Every length has the same angles; so: every swing there is, all round. */
const SWINGS = Array.from({length: 7}, (_, i) => 1.5 + i * 0.25);

test('the teeth lean forward: the point is ahead of both feet, the front the steeper side', () => {
    const [front, point, back] = tooth(0);
    assert.ok(point[1] > front[1] && front[1] > back[1]);
    // Their slants to the radius, from where they are.
    const slant = ([r, clock]) => Math.atan2(r * Math.sin(-clock * DEG), 1 - r * Math.cos(clock * DEG)) / DEG;
    near(slant(front), 10, 0.5);
    near(slant(back), 20, 0.5);
    assert.equal(TOOTH.front, 10);
    // And forward is the way the wheel turns.
    assert.ok(model.state(0.3, start).teeth[0] > model.state(0, start).teeth[0]);
});

test('no part of any tooth is ever inside a pallet', () => {
    SWINGS.forEach((swing) => cycle(Object.assign({}, SECONDS, {swing}), 1500).forEach((s) => {
        let deep = -1;
        s.teeth.forEach((one) => {
            const [a, b, c] = tooth(one).map(([r, clock]) => [r * Math.sin(clock * DEG), r * Math.cos(clock * DEG) - ARBOR]);
            [[a, b], [c, b]].forEach(([from, to]) => {
                for (let k = 0; k <= 12; k++) {
                    const [x, y] = [0, 1].map((n) => from[n] + (to[n] - from[n]) * k / 12);
                    const place = [Math.hypot(x, y), Math.atan2(y, x) / DEG - s.angle];
                    // A pallet's body ends 7 degrees behind its face.
                    [[PALLETS.entry, -1], [PALLETS.exit, 1]].forEach(([pallet, side]) => {
                        if (side * (place[1] - pallet.dead[1]) < 7) {
                            deep = Math.max(deep, inside(place, pallet, side));
                        }
                    });
                }
            });
        });
        // In wheel radii: less than a fiftieth of a millimetre of the wheel as drawn.
        assert.ok(deep < 0.0001, `${deep} at ${s.angle} of ${swing}, phase ${s.phase}`);
    }));
});

test('while it is pushed, a tooth\u2019s point lies on the straight face', () => {
    SWINGS.forEach((swing) => cycle(Object.assign({}, SECONDS, {swing}), 1500).filter((s) => s.phase % 3 === 1).forEach((s) => {
        const {dead, leaves} = PALLETS[s.contact];
        const [[x, y], [x1, y1]] = [placed(dead, s.angle), placed(leaves, s.angle)];
        const off = s.teeth.map((one) => {
            const [px, py] = [Math.sin(one * DEG) - x, Math.cos(one * DEG) - y];
            const along = (px * (x1 - x) + py * (y1 - y)) / Math.hypot(x1 - x, y1 - y) ** 2;
            return along > -0.02 && along < 1.02 ? Math.abs(px * (y1 - y) - py * (x1 - x)) / Math.hypot(x1 - x, y1 - y) : 1;
        });
        assert.ok(Math.min(...off) < 0.0002, `${Math.min(...off)} at ${s.angle}`);
    }));
});

test('at tick and tock a tooth has just been stopped, and the wheel stands from then on', () => {
    SWINGS.forEach((swing) => ['tick', 'tock'].forEach((id, i) => {
        const v = Object.assign({}, start, {swing});
        const turn = Math.round(model.moments(v)[id] * 1e6) / 1e6;
        const [before, now, after] = [-0.001, 0, 0.05].map((more) => model.state(turn + more, v));
        assert.ok(before.wheel < now.wheel && before.contact === null);
        assert.equal(now.contact, i ? 'entry' : 'exit');
        assert.equal(after.wheel, now.wheel);
    }));
});

test('the wheel as it is drawn never stands inside a pallet', async () => {
    const parent = new THREE.Group();
    const made = await create(THREE, {parent, kit: createKit(THREE), words: {}});
    const wheel = made.nodes.wheel;
    // The front of the wheel, in triangles; one wheel radius is as long as its farthest point.
    const at = wheel.children[0].geometry.toNonIndexed().attributes.position;
    const corner = (i) => [at.getX(i), at.getY(i), at.getZ(i)];
    const all = Array.from({length: at.count / 3}, (_, i) => [0, 1, 2].map((k) => corner(3 * i + k)))
        .filter((t) => t.every((p) => p[2] > 0.005));
    const radius = Math.max(...all.flat().map(([x, y]) => Math.hypot(x, y)));
    const holds = ([x, y]) => all.some(([a, b, c]) => {
        const side = (p, q) => (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]);
        const [u, v, w] = [side(a, b), side(b, c), side(c, a)];
        return (u > 0 && v > 0 && w > 0) || (u < 0 && v < 0 && w < 0);
    });
    // Places in the pallets, a hair inside their faces.
    const spots = [[PALLETS.entry, -1], [PALLETS.exit, 1]].flatMap(([{dead, leaves}, side]) =>
        [0.05, 0.2, 0.5, 0.8, 0.95].flatMap((k) => [0.1, 0.6, 1.5, 3].map((more) =>
            [dead[0] + (leaves[0] - dead[0]) * k, dead[1] + (leaves[1] - dead[1]) * k + side * more])));
    [1.5, 2, 3].forEach((swing) => {
        const v = Object.assign({}, start, {swing});
        for (let turn = 0; turn < 1; turn += 0.02) {
            const s = model.state(turn, v);
            made.draw(s, v);
            const back = -wheel.rotation.z;
            spots.forEach(([r, direction]) => {
                const [x, y] = placed([r, direction], s.angle).map((d) => d * radius);
                const place = [x * Math.cos(back) - y * Math.sin(back), x * Math.sin(back) + y * Math.cos(back)];
                assert.ok(!holds(place), `the wheel is in a pallet at ${turn}, swing ${swing}`);
            });
        }
    });
    made.dispose();
});

test('at the two pushes the pendulum is in the middle, as the room reads it', () => {
    [0.5, 0.994, 1.5].forEach((length) => [1.5, 2, 3].forEach((swing) => ['entrypush', 'exitpush'].forEach((id) => {
        const v = Object.assign({}, start, {length, swing});
        [0, 1, 7, 200].forEach((n) => assert.equal(read(model, Math.round((n + model.moments(v)[id]) * 1e6) / 1e6, v).side, 1, id));
    })));
});

test('in the large views no tooth comes or goes in sight, only behind the ring', async () => {
    const parent = new THREE.Group();
    const made = await create(THREE, {parent, kit: createKit(THREE), words: {}});
    const views = made.nodes.near.children.filter((node) => node.scale.x === 3);
    assert.equal(views.length, 2);
    // How far a tooth's points are from the disc's middle.
    const reach = (one, x) => {
        const at = one.geometry.attributes.position;
        return Array.from({length: at.count}, (_, i) => {
            const p = new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(one.matrixWorld);
            return Math.hypot(p.x - x, p.y - 1.52);
        });
    };
    [1.5, 3].forEach((swing) => {
        const v = Object.assign({}, start, {swing});
        let before = null;
        let jumps = 0;
        for (let turn = 0; turn < 3; turn += 0.002) {
            made.draw(model.state(turn, v), v);
            parent.updateMatrixWorld(true);
            // The piece of rim doesn't turn.
            const now = views.map((view, k) => view.children.filter((o) => o.isMesh && o.rotation.z).map((one) =>
                [one.rotation.z, reach(one, k ? 0.62 : -0.62)]));
            // Which mesh a tooth is drawn with doesn't matter: one that has no other in its place before or after has come or gone.
            const alone = (these, those) => these.filter(([angle]) => !those.some(([other]) => Math.abs(angle - other) < 0.1));
            now.forEach((teeth, k) => {
                const changed = before ? alone(teeth, before[k]).concat(alone(before[k], teeth)) : [];
                jumps += changed.length;
                changed.flatMap(([, far]) => far).forEach((d) =>
                    assert.ok(d > 0.184 && d < 0.221, `${d} m from the middle at ${turn}`));
            });
            before = now;
        }
        assert.ok(jumps > 0);
    });
    made.dispose();
});

test('what is thin can be told from a light wall and from a dark one', async() => {
    const one = await built('escapement');
    [one.scene.nodes.pendulum.children[0]].forEach(({material}) => WALLS.forEach((wall) =>
        assert.ok(contrast(material.color.getHex(), wall) > 2.5, `${material.color.getHexString()} on ${wall.toString(16)}`)));
    one.scene.dispose();
});
