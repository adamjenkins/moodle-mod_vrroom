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
 * Mitosis: the Checks of its fact sheet (dev-docs phenomena/facts/23-mitosis.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_mitosis.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';

const {model, start} = await phenomenon('mitosis');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const FEW = Object.assign({}, start, {all: 0});
/** The whole run in seconds of the truth, and the turn of a named moment. */
const RUN = model.real(start);
const at = (id, v = start) => model.moments(v)[id] + 1e-9;
/** The state so many seconds after a named moment. */
const after = (id, seconds, v = start) => model.state(at(id, v) + seconds / RUN, v);
const seconds = (from, to) => (at(to) - at(from)) * RUN;
const out = (s, v = start) => model.measure(s, v);
/** The whole run in small steps. */
const film = (v = start, steps = 1120) => Array.from({length: steps}, (_, i) => model.state(i / steps, v));
const distance = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const pairs = (s) => s.chromatids.filter((c) => !c.sister).map((c, i) => [c, s.chromatids[2 * i + 1]]);
const long = (line) => line.slice(1).reduce((sum, p, i) => sum + distance(p, line[i]), 0);
/** How far the cell reaches at a place along the spindle. */
const inside = (s, [x, y, z], room = 0) => Math.abs(x) < s.cell.half && Math.hypot(y, z) + room <= s.cell.at(x);

check('C1', 'the phases follow each other in their order', () => {
    const seen = film().map((s) => out(s).phase).filter((p, i, all) => p !== all[i - 1]);
    assert.deepEqual(seen, [0, 1, 2, 3, 4, 5, 6]);
});

check('C2', '46 chromosomes, 92 from anaphase on, 46 for each cell', () => {
    film().forEach((s) => {
        const {phase, count, each, drawn} = out(s);
        assert.equal(count, phase < 4 ? 46 : 92);
        assert.equal(drawn, count, 'as many are drawn');
        assert.equal(each, phase < 4 ? null : 46);
        // Drawn as one chromosome are two chromatids until then.
        assert.equal(s.chromatids.length, 92);
    });
    const end = after('twocells', 0);
    [-1, 1].forEach((side) => assert.equal(end.chromatids.filter((c) => Math.sign(c.kinetochore[0]) === side).length, 46));
});

check('C3', 'two chromatids each before anaphase, one after', () => {
    film().forEach((s) => assert.equal(out(s).chromatids, out(s).phase < 4 ? 2 : 1));
});

check('C4', 'of each pair one sister goes to each pole, so each cell gets the same set', () => {
    [start, FEW].forEach((v) => {
        const end = after('twocells', 0, v);
        pairs(end).forEach(([a, b]) => {
            assert.equal(a.id, b.id);
            assert.ok(a.kinetochore[0] * b.kinetochore[0] < 0);
        });
        const set = (side) => end.chromatids.filter((c) => c.kinetochore[0] * side > 0).map((c) => c.id).sort();
        assert.deepEqual(set(1), set(-1));
        assert.equal(new Set(set(1)).size, v.all ? 46 : 6);
    });
});

check('C5', 'on the plate the kinetochores are near the middle, each sister towards its own pole', () => {
    [start, FEW].forEach((v) => [at('plate', v), at('anaphase', v) - 1e-6].forEach((turn) => {
        const s = model.state(turn, v);
        pairs(s).forEach((pair) => {
            near((pair[0].kinetochore[0] + pair[1].kinetochore[0]) / 2, 0, 0.7);
            assert.equal(pair[0].pole, -pair[1].pole);
            pair.forEach((c) => {
                const sister = pair.find((one) => one !== c);
                assert.ok((c.kinetochore[0] - sister.kinetochore[0]) * c.pole > 0);
                assert.ok(c.attached);
            });
        });
        // A disc, not a line.
        const reach = (i) => Math.max(...s.chromatids.map((c) => Math.abs(c.kinetochore[i])));
        assert.ok(reach(1) > 1 && reach(2) > 1);
    }));
});

check('C6', '20 minutes from the envelope\'s breakdown to anaphase', () => near(seconds('breakdown', 'anaphase') / 60, 20, 0.01));

check('C7', 'the poles move apart 30 to 50 s after the chromatids began', () => {
    const list = Array.from({length: 200}, (_, s) => after('anaphase', s).apart);
    const begins = list.findIndex((p) => p > 14.001);
    assert.ok(begins >= 30 && begins <= 50, `after ${begins} s`);
    near(seconds('anaphase', 'apart'), begins, 1.5);
});

check('C8', 'the two sets are 3.4, 7.25 and 11.1 µm apart after 50, 125 and 200 s', () => {
    [[50, 3.4], [125, 7.25], [200, 11.1]].forEach(([s, wanted]) => {
        const then = after('anaphase', s);
        near(out(then).pair, wanted, 0.01);
        pairs(then).forEach(([a, b]) => near(Math.abs(a.kinetochore[0] - b.kinetochore[0]), wanted, 0.01));
    });
});

check('C9', 'the poles are 14 µm apart in metaphase, 21 in late anaphase, and never come nearer in anaphase', () => {
    near(out(after('plate', 0)).poles, 14, 1e-6);
    near(out(after('anaphase', 200)).poles, 21, 1e-6);
    const list = Array.from({length: 260}, (_, s) => after('anaphase', s).apart);
    list.slice(1).forEach((p, i) => assert.ok(p >= list[i]));
    film().forEach((s) => near(out(s).poles, distance(...s.poles), 1e-6, 'as drawn'));
});

check('C10', 'no envelope between its breakdown and telophase, two at the end', () => {
    film().forEach((s) => {
        const {phase, envelope} = out(s);
        assert.equal(s.nuclei.length, [1, 1, 0, 2, 2][envelope]);
        if (phase === 3 || phase === 4 || (phase === 2 && s.t > 1)) {
            assert.equal(envelope, 2);
        }
    });
    assert.equal(after('twocells', 0).nuclei.length, 2);
    after('twocells', 0).nuclei.forEach((n) => assert.equal(n.whole, 1));
    assert.equal(after('g2', 0).nuclei.length, 1);
});

check('C11', 'in anaphase A each kinetochore comes nearer to its pole', () => {
    let before = null;
    for (let s = 0; s <= 200; s += 5) {
        const now = after('anaphase', s);
        const far = now.chromatids.map((c) => distance(c.kinetochore, now.poles[c.pole < 0 ? 0 : 1]));
        if (before) {
            far.forEach((d, i) => assert.ok(d < before[i], `${now.chromatids[i].id} at ${s} s: ${d} after ${before[i]}`));
        }
        before = far;
    }
});

check('C12', 'the furrow is where the plate was, begins 90 s after anaphase, and no set passes its pole', () => {
    near(seconds('anaphase', 'furrow'), 90, 0.5);
    const round = (s) => s.cell.at(0) / Math.max(...[0.3, 0.5, 0.6].map((k) => s.cell.at(k * s.cell.half)));
    for (let s = 0; s < 90; s += 10) {
        assert.ok(after('anaphase', s).cell.at(0) > after('anaphase', s).cell.at(3), `no furrow at ${s} s`);
    }
    assert.ok(round(after('furrow', 120)) < 1 && round(after('twocells', 0)) < 0.1);
    film().filter((s) => s.pair).forEach((s) => assert.ok(s.pair < s.apart));
});

check('C13', 'four centrioles, two at each pole, at right angles', () => {
    film().forEach((s) => {
        assert.equal(s.centrioles.length, 4);
        [-1, 1].forEach((pole, k) => {
            const two = s.centrioles.filter((c) => c.pole === pole);
            assert.equal(two.length, 2);
            two.forEach((c) => assert.deepEqual(c.at, s.poles[k]));
            near(two[0].way.reduce((sum, x, i) => sum + x * two[1].way[i], 0), 0, 1e-9);
        });
    });
});

check('C14', 'the chromosome is 1.8 times as wide as a chromatid', () => {
    const s = after('plate', 0);
    pairs(s).forEach(([a, b]) => {
        near(a.wide, 0.68, 1e-6);
        const both = distance(a.line[a.mid], b.line[b.mid]) + a.wide;
        near(both / a.wide, 1.8, 0.02);
        near(both, 1.23, 0.01);
        near(distance(a.kinetochore, b.kinetochore), 1.1, 0.01);
    });
});

test('chromosome 1 shortens from 13.4 to 7.3 µm, and its two arms are of nearly the same length', () => {
    const one = (s) => s.chromatids.find((c) => c.name === '1');
    const whole = (c) => long(c.line) + c.wide;
    near(whole(one(after('breakdown', 0))), 13.4, 0.1);
    near(whole(one(after('plate', 0))), 7.3, 0.05);
    const {line, mid} = one(after('plate', 0));
    near(long(line.slice(0, mid + 1)) / long(line), 0.5, 0.02);
});

test('the kinetochore leads to the pole, the arms trail', () => {
    after('anaphase', 150).chromatids.forEach((c) => [c.line[0], c.line[c.line.length - 1]].forEach((end) => {
        assert.ok(end[0] * c.pole < c.kinetochore[0] * c.pole, c.id);
    }));
});

test('sisters never pass through each other, and their ends stay close as long as the arms reach', () => {
    const ends = (s) => pairs(s).map(([a, b]) => {
        const middle = (a.kinetochore[0] + b.kinetochore[0]) / 2;
        [a, b].forEach((c) => c.line.forEach((p) => assert.ok((p[0] - middle) * c.pole > 0.27, `${c.id} at ${s.t}`)));
        return [a.name, [0, a.line.length - 1].map((n) => Math.abs(a.line[n][0] - b.line[n][0]))];
    });
    [start, FEW].forEach((v) => {
        for (let s = 0; s <= 240; s += 4) {
            const list = ends(after('anaphase', s, v)).filter(([name]) => name === '1');
            if (s >= 40 && s <= 200) {
                list.forEach(([, two]) => two.forEach((d) => assert.ok(d > 0.5 && d < 2.6, `chromosome 1's ends ${d} apart at ${s} s`)));
            }
        }
    });
});

test('on the plate no chromosome runs through another', () => {
    [start, FEW].forEach((v) => {
        const all = after('plate', 0, v).chromatids;
        all.forEach((a, i) => all.slice(0, i).filter((b) => b.id !== a.id).forEach((b) => a.line.forEach((p) => b.line.forEach((q) => {
            assert.ok(distance(p, q) > 0.62, `${a.id} and ${b.id}: ${distance(p, q)}`);
        }))));
    });
});

test('small chromosomes lie towards the middle of the plate, large ones towards its edge', () => {
    const list = after('plate', 0).chromatids.filter((c) => !c.sister);
    const off = (some) => some.reduce((sum, c) => sum + Math.hypot(c.kinetochore[1], c.kinetochore[2]), 0) / some.length;
    const small = off(list.filter((c) => ['19', '20', '21', '22'].includes(c.name)));
    assert.ok(small < 2 && off(list.filter((c) => ['1', '2', '3', '4'].includes(c.name))) > 4, `${small}`);
});

test('microtubules are left in the bridge at the end', () => {
    film().filter((s) => s.t > 28).forEach((s) => {
        assert.ok(s.spindle.overlap.length > 0);
        s.spindle.overlap.forEach(({line}) => {
            assert.ok(line[0][0] * line[8][0] < 0 && long(line) < 5, 'only the middle part');
            line.forEach((p) => assert.ok(Math.abs(p[0]) < 2.4));
        });
    });
});

test('the two of a kind do not lie side by side on the plate', () => {
    const s = after('plate', 0);
    s.chromatids.filter((c) => !c.sister && !c.copy).forEach((a) => {
        const b = s.chromatids.find((c) => !c.sister && c.copy && c.name === a.name);
        assert.ok(distance(a.kinetochore, b.kinetochore) > 1.3, `${a.name}: ${distance(a.kinetochore, b.kinetochore)}`);
    });
});

test('nothing lies outside the cell, and in a whole nucleus are all its chromosomes', () => {
    [start, FEW].forEach((v) => film(v, 224).forEach((s) => {
        s.nuclei.forEach((n) => s.chromatids.filter((c) => s.nuclei.length < 2 || c.pole * n.at[0] > 0).forEach((c) => c.line.forEach((p) => {
            const [x, r] = [Math.abs(p[0] - n.at[0]) / n.axes[0], Math.hypot(p[1], p[2]) / n.axes[1]];
            assert.ok(x ** n.edge + r ** n.edge < 1, `${c.id} at ${s.t} outside its envelope`);
        })));
        // Two new ones, each on its own side.
        s.nuclei.filter(() => s.nuclei.length > 1).forEach((n) => assert.ok(Math.abs(n.at[0]) > n.axes[0]
            && n.axes[1] < s.cell.at(n.at[0])));
        s.chromatids.forEach((c) => c.line.forEach((p) => assert.ok(inside(s, p, c.wide / 2), `${c.id} at ${s.t}`)));
        s.spindle.overlap.concat(s.spindle.astral).forEach(({line}) => line.forEach((p) => assert.ok(inside(s, p), `a microtubule at ${s.t}`)));
        s.nuclei.filter((n) => n.whole === 1).forEach((n) => {
            assert.ok(s.cell.at(n.at[0]) > n.axes[1]);
            assert.equal(n.axes[0], n.axes[1]);

        });
    }));
});

test('the cell keeps its volume', () => {
    const volume = ({cell}) => Array.from({length: 2000}, (_, i) => cell.at(((i + 0.5) / 1000 - 1) * cell.half) ** 2).reduce((a, b) => a + b, 0) * cell.half;
    const first = volume(model.state(0, start));
    film(start, 56).forEach((s) => near(volume(s) / first, 1, 0.01));
});

test('microtubules from both poles overlap in the middle, and none runs from pole to pole', () => {
    ['plate', 'anaphase', 'furrow'].forEach((id) => {
        const s = after(id, 0);
        s.spindle.overlap.forEach(({pole, line}) => {
            const end = line[line.length - 1][0] * -pole;
            assert.ok(end > 0.9 && end < 2.5, `${id}: ends ${end} beyond the middle`);
        });
    });
    const past = (s) => Math.max(...s.spindle.overlap.map(({pole, line}) => line[line.length - 1][0] * -pole));
    assert.ok(past(after('anaphase', 200)) < past(after('anaphase', 0)), 'they slide apart');
});

test('a fibre comes to a kinetochore only when the envelope is gone', () => {
    film().forEach((s) => {
        const {held, envelope} = out(s);
        assert.ok(held === 0 || envelope === 2 || envelope === 3);
        // The sisters face their poles once both have one.
        if (s.t < 20) {
            pairs(s).filter(([a, b]) => a.attached && b.attached).forEach(([a, b]) =>
                assert.ok((a.kinetochore[0] - b.kinetochore[0]) * a.pole > 0));
        }
    });
    assert.equal(out(after('attached', 0)).held, 1);
    assert.equal(out(after('attached', -1)).held, 0);
    assert.equal(out(after('facing', 0)).held, 92);
    assert.equal(out(after('facing', -1)).held, 91);
});

test('it runs forty times faster than in reality', () => near(model.real(start) * model.rate(start), 40, 1e-9));

test('the picture has room for all its points, and the clock jumps nowhere', async() => {
    const one = await built('mitosis');
    [{}, {all: 0}].forEach((v) => film(Object.assign({}, start, v), 56).forEach((s, i) => {
        one.at(i / 56, v);
        one.parent.traverse((o) => {
            if (o.isMesh && o.geometry.index) {
                const {index, attributes, drawRange} = o.geometry;
                const count = Math.min(index.count, drawRange.count);
                for (let k = 0; k < count; k++) {
                    assert.ok(index.getX(k) < attributes.position.count, 'more rings than there is room for');
                }
            }
        });
    }));
    // From one second of the exhibit's clock to a 25th later no chromatid moves far.
    let before = null;
    film(start, 2100).forEach((s) => {
        if (before) {
            s.chromatids.forEach((c, i) => assert.ok(distance(c.kinetochore, before.chromatids[i].kinetochore) < 0.35,
                `${c.id} at ${s.t}: ${distance(c.kinetochore, before.chromatids[i].kinetochore)}`));
        }
        before = s;
    });
});
