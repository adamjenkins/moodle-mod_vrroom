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
 * Muscle: the Checks of its fact sheet (dev-docs phenomena/facts/22-muscle.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_muscle.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {ACTIN, CROWNS, STROKE, bundle, headAt, lattice, pose, progress, stage, zones} from '../../sim/phenomena/amd/src/muscle/model.js';

const {model, start} = await phenomenon('muscle');

/** The state at a named moment. */
const at = (id, values = {}) => {
    const v = Object.assign({}, start, values);
    return model.state(model.moments(v)[id], v);
};

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);

/** Lengths over the whole slider, and moments over a whole run. */
const LENGTHS = Array.from({length: 67}, (_, i) => 2.54 + i / 100);
const RUN = Array.from({length: 401}, (_, i) => i / 400);

check('C1', 'the A band is 1.60 at every length', () => {
    LENGTHS.forEach((l) => assert.equal(zones(l).a, 1.6));
    RUN.forEach((turn) => assert.equal(model.state(turn, start).zones.a, 1.6));
});

check('C2', 'the I band is 1.40 at 3.00 and 1.04 at 2.64', () => {
    near(zones(3).i, 1.4, 1e-9);
    near(zones(2.64).i, 1.04, 1e-9);
});

check('C3', 'the H zone is 0.46 at 3.00, 0.10 at 2.64, gone at 2.54', () => {
    near(zones(3).h, 0.46, 1e-9);
    near(zones(2.64).h, 0.1, 1e-9);
    near(zones(2.54).h, 0, 1e-9);
});

check('C4', 'sarcomere, I band and H zone lose the same', () => {
    LENGTHS.slice(1).forEach((l, i) => ['i', 'h'].forEach((id) => near(zones(l)[id] - zones(LENGTHS[i])[id], l - LENGTHS[i], 1e-9)));
});

check('C5', 'no filament changes its length', () => {
    RUN.forEach((turn) => {
        const s = model.state(turn, start);
        assert.equal(s.zones.thick, 1.6);
        near(s.length / 2 - s.zones.tip, 1.27, 1e-9);
    });
});

check('C6', 'H zone and both overlaps make the A band; with heads 0.57 at 3.00, 0.70 from 2.74 down', () => {
    LENGTHS.forEach((l) => near(zones(l).h + 2 * zones(l).overlap, 1.6, 1e-9));
    [[3, 0.57], [2.74, 0.7], [2.64, 0.7], [2.54, 0.7]].forEach(([l, w]) => near(zones(l).heads, w, 1e-9));
});

check('C7', 'from 3.00 to 2.64 each thin filament goes 0.18 towards the M-line', () => {
    near(zones(3).tip - zones(2.64).tip, 0.18, 1e-9);
    near(at('long').zones.tip - at('best').zones.tip, 0.18, 1e-6);
});

check('C8', 'the halves are mirror images', () => {
    RUN.filter((_, i) => i % 20 === 0).forEach((turn) => {
        const {heads} = model.state(turn, start);
        const half = heads.length / 2;
        for (let i = 0; i < half; i++) {
            near(heads[i].x, -heads[half + i].x, 1e-12);
            assert.equal(heads[i].along, heads[half + i].along);
        }
    });
});

check('C9', 'with little calcium no head is attached and nothing shortens', () => {
    RUN.forEach((turn) => {
        const s = model.state(turn, Object.assign({}, start, {calcium: 0}));
        assert.equal(s.attached, 0);
        assert.ok(s.heads.every((one) => !one.attached));
        assert.equal(s.length, start.length);
        const now = model.state(turn, start);
        assert.ok(now.calcium > 0 || !now.attached, `attached without calcium at ${turn}`);
    });
});

check('C10', 'without ATP no attached head lets go', () => {
    const v = Object.assign({}, start, {atp: 0});
    let before = model.state(0, v).heads;
    RUN.slice(1, -1).forEach((turn) => {
        const {heads, length} = model.state(turn, v);
        assert.ok(heads.every((one, i) => one.attached || !before[i].attached), `one let go at ${turn}`);
        assert.equal(length, start.length);
        before = heads;
    });
    assert.ok(before.filter((one) => one.attached).length > 200);
});

check('C11', 'the stages follow each other as listed, and a head lets go only when ATP binds', () => {
    [0, 0.21, 0.63, 0.98].forEach((waits) => {
        let before = 0;
        for (let turn = 0; turn < 25; turn += 0.01) {
            const now = stage(progress(turn, waits, start));
            assert.ok(now === before || now === (before + 1) % 6, `${before} to ${now} at ${turn}`);
            const holds = (n) => n >= 1 && n <= 3;
            if (holds(before) && !holds(now)) {
                assert.equal(now, 4);
                assert.ok(pose(progress(turn, waits, start), start).atp > 0.99, `let go without ATP at ${turn}`);
            }
            before = now;
        }
    });
});

check('C12', 'two thin filaments for each thick one, 26 nm from the nearest three', () => {
    const {thick, thin} = lattice(12);
    const away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    thin.forEach((one) => {
        const near3 = thick.map((t) => away(t, one)).sort((a, b) => a - b).slice(0, 3);
        near3.forEach((d) => near(d, 26, 0.05));
    });
    // Each thin one belongs by a third to three thick ones; away from the edge every thick one has six.
    const inner = thick.filter((t) => Math.hypot(...t) < 300);
    inner.forEach((t) => assert.equal(thin.filter((one) => away(t, one) < 27).length, 6));
    near(6 / 3, 2, 0);
    near(Math.min(...thick.slice(1).map((t) => away(t, thick[0]))), 45, 1e-9);
});

check('C13', 'no head is nearer to the M-line than 0.10, and none beyond the thick filament', () => {
    [-1, 1].forEach((side) => Array.from({length: CROWNS.count}, (_, i) => Math.abs(headAt(side, i))).forEach((x) => {
        assert.ok(x >= 0.1 && x <= 0.8);
    }));
    assert.equal(CROWNS.count * CROWNS.heads, 294);
});

test('each named moment shows what its name says', () => {
    assert.deepEqual([at('rest').calcium, at('rest').attached], [0, 0]);
    assert.ok(at('calcium').open > 0.99 && at('calcium').attached === 0);
    assert.ok(at('attach').attached > 0);
    ['attach', 'stroke', 'release', 'recocked'].forEach((id, i) => assert.equal(at(id).head.stage, [1, 2, 4, 5][i], id));
    near(at('long').length, 3, 1e-6);
    near(at('best').length, 2.64, 1e-6);
    near(at('closed').zones.h, 0, 1e-6);
    // In rigor every head beside a thin filament holds it.
    const {heads, zones: z, atp, attached} = at('rigor', {atp: 0});
    assert.deepEqual([atp, attached], [0, 2]);
    assert.ok(heads.every((one) => one.attached === Math.abs(one.x) >= z.tip));
    assert.deepEqual([at('relaxed').calcium, at('relaxed').attached, at('relaxed').atp], [0, 0, 1]);
    assert.ok(at('relaxed').heads.every((one) => !one.attached));
});

test('heads work out of step', () => {
    const {heads} = at('best');
    const stages = new Set(heads.filter((one) => one.side > 0).map((one) => one.stage));
    assert.equal(stages.size, 6);
});

/** Every setting: each hundredth of the length with both signals. */
const ALL = LENGTHS.flatMap((length) => [0, 1].flatMap((calcium) => [0, 1].map((atp) => ({length: Math.round(length * 100) / 100, calcium, atp}))));

test('with every setting a moment shows what its title says, and as long as its title stands', () => {
    const says = {
        rest: (s) => s.calcium === 0 && s.attached === 0,
        calcium: (s) => s.open > 0.99 && s.attached === 0,
        attach: (s) => s.head.stage === 1 && s.attached === 1,
        stroke: (s) => s.head.stage === 2 && s.near[1].swing > 0.5,
        release: (s) => s.head.stage === 4 && s.near[1].atp > 0.99 && s.near[1].hold < 0.01,
        recocked: (s) => [5, 0].includes(s.head.stage) && s.near[1].swing < 0.01,
        'long': (s) => Math.abs(s.length - 3) < 0.005,
        best: (s) => Math.abs(s.length - 2.64) < 0.005,
        closed: (s) => s.zones.h < 0.001 && Math.abs(s.length - 2.54) < 0.001,
        relaxed: (s) => s.calcium === 0 && s.attached === 0,
        rigor: (s) => s.atp === 0 && s.attached === 2,
    };
    ALL.forEach((v) => {
        const [found, lasts] = [model.moments(v), model.lasts(v)];
        Object.entries(found).forEach(([id, turn]) => [0, 0.5, 0.99].forEach((k) => {
            const s = model.state(Math.round((turn + k * (lasts[id] || 0)) * 1e6) / 1e6 + 1e-9, v);
            assert.ok(says[id](s), `${id} at ${k} with ${JSON.stringify(v)}: ${s.length}, head ${s.head.stage}, ${s.attached}`);
        }));
        // None that changes nothing: no sliding is promised where nothing slides, no length the run began with or below.
        const slides = v.calcium && v.atp;
        assert.equal('closed' in found, Boolean(slides && v.length > 2.54));
        assert.equal('long' in found, Boolean(slides && v.length > 3));
        assert.equal('best' in found, Boolean(slides && v.length > 2.64));
        assert.equal('rigor' in found, Boolean(v.calcium && !v.atp));
    });
});

test('one pace for all settings: 4 seconds for a cycle, 22 nm in it, a stroke of 8.8 nm between 4 and 12', () => {
    assert.ok(STROKE >= 4 && STROKE <= 12);
    [3.2, 3, 2.7].forEach((length) => {
        const v = {length, calcium: 1, atp: 1};
        const [a, b] = [model.moments(v).stroke, model.moments(v).recocked];
        const [one, two] = [a, b].map((turn) => model.state(turn, v).slid);
        const seconds = (b - a) / model.rate(v);
        near((two - one) / seconds, 5.5, 1e-6);
    });
    // The whole way is far more than one stroke, and the readout says how many.
    const out = model.measure(at('closed'));
    near(out.slid, 330, 0.01);
    near(out.strokes, 37.5, 0.01);
});

test('a head goes with the bead it holds, and takes hold only where a bead is', () => {
    const v = Object.assign({}, start);
    let before = null;
    for (let turn = 0; turn < 0.95; turn += 0.0003) {
        const s = model.state(turn, v);
        s.near.forEach((one, i) => {
            if (one.attached) {
                const off = (one.base + one.tip - s.bead) / ACTIN.bead;
                near(off, Math.round(off), 1e-6, `bead at ${turn}`);
                // It never holds beyond its reach: a stroke and a bead's width.
                assert.ok(Math.abs(one.tip) <= STROKE / 2 + ACTIN.bead / 2 + STROKE + 1e-6, `${one.tip}`);
                if (before && before[i].attached && one.p - before[i].p < 0.4) {
                    assert.ok(one.tip <= before[i].tip + 1e-9, 'held, it goes towards the M-line');
                }
            }
        });
        before = s.near;
    }
});

test('heads hold only thin filaments of their own half, and only while calcium keeps the sites open', () => {
    [{}, {length: 2.9}, {length: 2.54}, {atp: 0}].forEach((values) => RUN.slice(0, -1).forEach((turn) => {
        const s = model.state(turn, Object.assign({}, start, values));
        s.heads.filter((one) => one.attached).forEach((one) => {
            assert.ok(Math.abs(one.x) >= s.zones.tip - 1e-9);
            assert.ok(s.calcium > 0, `held at ${turn} without calcium`);
        });
        assert.equal(s.attached > 0, s.heads.some((one) => one.attached));
    }));
});

test('what a head carries: ADP and phosphate, then ADP, nothing, ATP, and split again', () => {
    const carries = (a) => ['adp', 'pi', 'atp'].map((id) => Math.round(pose(1 + a, start)[id]));
    assert.deepEqual([0.1, 0.35, 0.53, 0.65, 0.75, 0.9].map(carries), [[1, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0], [0, 0, 1], [1, 1, 0]]);
    assert.equal(pose(0.6999, Object.assign({}, start, {atp: 0})).atp, 0);
});

test('the picture: filaments keep their length, both halves mirror, the bars are as long as the readouts say', async() => {
    const one = await built('muscle');
    const box = (node) => new one.THREE.Box3().setFromObject(node);
    const {nodes} = one.scene;
    const v = Object.assign({}, start);
    ['rest', 'long', 'best', 'closed'].forEach((id) => {
        const s = at(id);
        one.at(model.moments(v)[id], {});
        one.parent.updateMatrixWorld(true);
        const thin = nodes.thin.children.map((side) => box(side.children[0]));
        thin.forEach((b) => near(b.max.x - b.min.x, 1.27 * 0.5, 1e-6));
        near(thin[0].min.x, -thin[1].max.x, 1e-6);
        // Their free ends stand where the H zone begins.
        near(thin[1].min.x, s.zones.h / 4, 1e-6);
        const thick = box(nodes.thick);
        near(thick.max.x - thick.min.x, 0.8, 1e-6);
        const line = (node, k) => node.children[k * 3];
        near(line(nodes.sarcomere, 0).scale.x, s.length * 0.5, 1e-6);
        near(line(nodes.aband, 0).scale.x, 0.8, 1e-6);
        near(line(nodes.overlap, 1).scale.x, s.zones.overlap * 0.5, 1e-6);
        assert.equal(line(nodes.hzone, 0).visible, s.zones.h > 0.004);
        ['sarcomere', 'aband'].forEach((name) => assert.ok(nodes[name].children.every((part) => part.visible), `${name} has a gap`));
    });
    const {thick, thin} = bundle();
    assert.deepEqual([thick.length, thin.length], [7, 24]);
    one.scene.dispose();
});

test('ATP set to none: the readout says what is so at the time, running out and then none; else present', () => {
    LENGTHS.forEach((length) => {
        const v = {length, calcium: 1, atp: 0};
        const said = (id) => model.measure(model.state(model.moments(v)[id], v)).atp;
        assert.deepEqual([said('rest'), said('calcium'), said('attach'), said('rigor')], [2, 2, 0, 0], `at ${length}`);
    });
    // None is said from the first head on, and never before one of them begins.
    const v = Object.assign({}, start, {atp: 0});
    RUN.slice(0, -1).forEach((turn) => {
        const s = model.state(turn, v);
        assert.ok(s.atp !== 1 && (s.atp === 0 || !s.attached), `${s.atp} at ${turn}`);
        assert.equal(model.state(turn, start).atp, 1);
    });
});

test('what the heads have done is not counted back while the sarcomere is pulled long again', () => {
    [3.2, 2.9, 2.55].forEach((length) => {
        const v = Object.assign({}, start, {length});
        let before = 0;
        let shown = 0;
        RUN.slice(0, -1).forEach((turn) => {
            const {slid} = model.state(turn, v);
            if (model.shows(v, turn).includes('slid')) {
                assert.ok(slid >= before - 1e-9, `${before} to ${slid} at ${turn}`);
                assert.ok(model.shows(v, turn).includes('strokes'));
                shown++;
            }
            before = slid;
        });
        assert.ok(shown > 100);
    });
});

test('nothing is called sliding where nothing slides', () => {
    [{atp: 0}, {calcium: 0}, {length: 2.54}].forEach((values) => {
        const v = Object.assign({}, start, values);
        RUN.forEach((turn) => assert.equal(model.measure(model.state(turn, v)).sliding, 0, `${JSON.stringify(values)} at ${turn}`));
    });
    const seen = RUN.map((turn) => model.measure(model.state(turn, start)).sliding);
    assert.deepEqual(seen.filter((x, i) => x !== seen[i - 1]), [0, 1, 0, 2, 0]);
});

test('relaxed, no head reaches for covered sites, whatever the length was', () => {
    LENGTHS.forEach((length) => {
        const v = Object.assign({}, start, {length});
        model.state(model.moments(v).relaxed, v).near.forEach((one, i) => assert.equal(one.hold, 0, `head ${i} at ${length}`));
    });
});

test('the picture: a head lies against the actin from attaching to letting go and not when it is free; red is attached only', async() => {
    const one = await built('muscle');
    const {nodes} = one.scene;
    const matrix = new one.THREE.Matrix4();
    const [actin] = nodes.actin.children;
    const scale = 0.009;
    // From a head's surface to the nearest bead's, in nm; 0 where they touch.
    const gap = (motor) => {
        const {position} = motor.geometry.attributes;
        let least = Infinity;
        for (let i = 0; i < actin.count; i++) {
            actin.getMatrixAt(i, matrix);
            const e = matrix.elements;
            if (e[0] > 0.99 && Math.abs(e[12] - motor.position.x) < 8 * scale) {
                for (let k = 0; k < position.count; k++) {
                    least = Math.min(least, Math.hypot(position.getX(k) + motor.position.x - e[12], position.getY(k) + motor.position.y
                        - e[13], position.getZ(k) + motor.position.z - e[14]) / scale - 2.75);
                }
            }
        }
        return Math.max(0, least);
    };
    for (const values of [{}, {atp: 0}, {length: 2.54}]) {
        const v = Object.assign({}, start, values);
        for (let turn = 0; turn < 0.5; turn += 0.0071) {
            const s = model.state(turn, v);
            one.at(turn, values);
            // The largest of the drawn pieces near a head's place is the one that holds.
            s.near.forEach((head, i) => {
                const x = 0.42 + (head.base + head.tip) * scale;
                const motor = nodes.myosin.children.find((o) => o.visible && o.geometry.attributes.position.count > 200
                    && !o.userData.plain && o.geometry.type === 'SphereGeometry' && Math.abs(o.position.x - x) < 1e-6);
                const d = gap(motor);
                assert.ok(head.attached ? d < 0.05 : head.hold > 0.5 || d > 0.5, `head ${i} at ${turn}: ${d} nm, ${head.attached}`);
                assert.equal(motor.material.color.getHex() === 0xff6f59, head.attached, `colour of head ${i} at ${turn}`);
            });
        }
    }
    one.scene.dispose();
});

test('the picture: the line of "Thick filament" ends on a thick one with no thin one before it, whatever the length', async() => {
    const one = await built('muscle');
    const [, y, z] = one.scene.tags.thick.to;
    const {thick, thin} = model.bundle();
    const at = ([a, b]) => [1.02 + a * 0.0025, b * 0.0025];
    const away = (p, q, c) => {
        const [dy, dz] = [q[0] - p[0], q[1] - p[1]];
        const t = Math.min(1, Math.max(0, ((c[0] - p[0]) * dy + (c[1] - p[1]) * dz) / (dy * dy + dz * dz)));
        return Math.hypot(p[0] + t * dy - c[0], p[1] + t * dz - c[1]);
    };
    assert.ok(thick.some((c) => Math.abs(Math.hypot(y - at(c)[0], z - at(c)[1]) - 7.5 * 0.0025) < 0.001), 'on its surface');
    // From the eyes of somebody who stands before it or bends to it; and from its name, so that the line itself is in sight.
    [one.scene.tags.thick.at.slice(1), [1.15, 2.7], [1.5, 2], [1.7, 1.2], [0.9, 2], [1.3, 1.5]].forEach((eye) => thin.forEach((c) =>
        assert.ok(away([y, z], eye, at(c)) > 4 * 0.0025, `from ${eye}`)));
    one.scene.dispose();
});
