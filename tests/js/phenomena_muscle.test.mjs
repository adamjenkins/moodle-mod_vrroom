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
import {check, phenomenon} from './support/phenomenon.mjs';
import {CROWNS, headAt, lattice, progress, stage, zones} from '../../sim/phenomena/amd/src/muscle/model.js';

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
        for (let turn = 0; turn < 0.99; turn += 0.0005) {
            const now = stage(progress(turn, waits, start));
            assert.ok(now === before || now === (before + 1) % 6, `${before} to ${now} at ${turn}`);
            const holds = (n) => n >= 1 && n <= 3;
            if (holds(before) && !holds(now)) {
                assert.equal(now, 4);
                assert.equal(model.state(turn, start).atp, 1, `let go without ATP at ${turn}`);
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
    const {heads, zones: z, atp} = at('rigor');
    assert.equal(atp, 0);
    assert.ok(heads.every((one) => one.attached === Math.abs(one.x) >= z.tip));
    assert.deepEqual([at('relaxed').calcium, at('relaxed').attached, at('relaxed').atp], [0, 0, 1]);
});

test('heads work out of step', () => {
    const {heads} = at('best');
    const stages = new Set(heads.filter((one) => one.side > 0).map((one) => one.stage));
    assert.equal(stages.size, 6);
});
