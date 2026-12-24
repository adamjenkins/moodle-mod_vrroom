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
 * The steam engine: the Checks of its fact sheet (dev-docs phenomena/facts/06-steam-engine.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_steam.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {VALVE, advance, cutoff, ends, events, loop, mean, ports, slide, travel}
    from '../../sim/phenomena/amd/src/steam/model.js';
import {AXIS, CRANK, SHAFT, STEM, UNIT} from '../../sim/phenomena/amd/src/steam/scene.js';

const {THREE: {Matrix4, Vector3}} = await built('steam');

const {model, start} = await phenomenon('steam');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const set = (values) => Object.assign({}, start, values);
const at = (id, values = {}) => {
    const v = set(values);
    const s = model.state(model.moments(v)[id], v);
    return Object.assign({s}, model.measure(s, v));
};
/** The states of one cycle. */
const cycle = (values = {}, steps = 3600) => Array.from({length: steps}, (_, i) => model.state(i / steps, set(values)));

const LAPS = Array.from({length: 12}, (_, i) => (i + 4) / 20);
const angles = Array.from({length: 3600}, (_, i) => i / 10);
const round = (deg) => ((deg % 360) + 360) % 360;

check('C1', 'at the head-end dead centre the valve is off its middle by lap and lead, the port open by the lead', () => {
    near(slide(0, 0.55), 0.63, 1e-9);
    near(model.state(0, start).ports.head.steam, 0.08, 1e-9);
});

check('C2', 'the eccentric is 129.05 degrees ahead of the crank, the way it turns', () => {
    [0, 1].forEach((direction) => cycle({direction}, 90).forEach((s, i, list) => {
        const way = Math.sign(list[1].crank - list[0].crank);
        near(way * (s.eccentric - s.crank), 129.05, 0.01);
        // It carries the valve: as far to the right as the eccentric is.
        near(Math.cos(s.eccentric * Math.PI / 180), s.valve, 1e-9);
    }));
    // Clockwise in the picture, from the left over the top.
    assert.ok(Math.sin(model.state(0.25, start).crank * Math.PI / 180) > 0.99);
});

check('C3', 'the order of events at each end', () => {
    LAPS.forEach((lap) => {
        const e = events(lap);
        [0, 180].forEach((dead) => {
            const list = [e.admission, 360, ...[e.greatest, e.cutoff, e.release, e.compression, e.admission].map((t) => t + 360)]
                .map((t) => t + dead);
            list.slice(1).forEach((t, i) => assert.ok(t > list[i], `lap ${lap}: ${list}`));
        });
    });
    // And as the ends go through it: steam in, expansion, exhaust, compression.
    ['head', 'crank'].forEach((id) => {
        const stages = cycle().map((s) => s.ends[id].stage);
        const changes = stages.filter((x, i) => x !== stages[(i + 3599) % 3600]);
        assert.equal(changes.length, 4);
        changes.forEach((x, i) => assert.equal(changes[(i + 1) % 4], (x + 1) % 4));
    });
});

check('C4', 'the crank angles of the events, half a turn later at the crank end', () => {
    // Read from the ports as they open and close.
    const when = (id, what, opens) => {
        const open = (t) => ports(slide(t, 0.55), 0.55)[id][what] > 0;
        let t = angles.find((x) => open(x) !== opens && open(x + 0.1) === opens);
        for (let k = 0.05; k > 1e-6; k /= 2) {
            t += open(t + k) === opens ? 0 : k;
        }
        return round(t);
    };
    [['head', 0], ['crank', 180]].forEach(([id, later]) => {
        [['steam', true, 354.32], ['steam', false, 107.58], ['exhaust', true, 146.69], ['exhaust', false, 315.21]]
            .forEach(([what, opens, wanted]) => near(when(id, what, opens), round(wanted + later), 0.05, `${id} ${what}`));
    });
});

check('C5', 'never both ports open to live steam', () => {
    LAPS.forEach((lap) => angles.forEach((t) => {
        const p = ports(slide(t, lap), lap);
        assert.ok(!(p.head.steam > 0 && p.crank.steam > 0));
    }));
});

check('C6', 'never one port open to live steam and to exhaust', () => {
    LAPS.forEach((lap) => angles.forEach((t) => Object.values(ports(slide(t, lap), lap)).forEach((p) => {
        assert.ok(!(p.steam > 0 && p.exhaust > 0));
    })));
});

check('C7', 'cut-off at 0.689 of the stroke at the head end, 0.613 at the crank end', () => {
    const cut = cutoff(0.55);
    near(cut.head, 0.689, 0.0005);
    near(cut.crank, 0.613, 0.0005);
    assert.ok(cut.head > cut.crank);
});

check('C8', 'the piston is past the middle when the crank is upright', () => {
    [[90, 0.542], [0, 0], [180, 1]].forEach(([t, wanted]) => near(travel(t), wanted, 0.0005));
});

check('C9', 'the port never opens fully to steam', () => {
    const most = Math.max(...cycle().map((s) => s.ports.head.steam));
    near(most, 0.45, 1e-4);
    assert.ok(most < 0.55);
    near(VALVE.port, 0.55, 1e-9);
});

check('C10', 'the way out stays at least as wide as a port', () => {
    const far = Math.max(...cycle().map((s) => s.valve));
    const free = VALVE.middle + VALVE.bridge - far - VALVE.exhaust;
    near(free, 0.55, 1e-4);
    assert.ok(free >= VALVE.port - 1e-9);
});

check('C11', '521 kPa at release, 379 kPa at the end of compression, below the live steam', () => {
    const e = events(0.55);
    near(ends(e.release - 1e-6, start).head.pressure, 521, 1);
    near(ends(e.admission - 1e-6, start).head.pressure, 379, 1);
    LAPS.forEach((lap) => ['head', 'crank'].forEach((id) => {
        const v = set({lap, pressure: 600});
        const most = Math.max(...angles.map((t) => ends(t, v)[id]).filter((x) => x.stage === 3).map((x) => x.pressure));
        assert.ok(most < 600, `lap ${lap}: ${most}`);
    }));
});

check('C12', 'without laps and lead, steam comes in for the full stroke', () => {
    const e = events(0, 0, 0);
    near(e.cutoff, 180, 1e-9);
    near(e.release, 180, 1e-9);
});

test('the table of what the lap does', () => {
    // Lap: cut-off, release, compression left to go, pressure at its end; head end and crank end.
    [[0, 0.999, 0.998, 1, 1, 0.009, 0.007, 129, 126], [0.4, 0.832, 0.78, 0.967, 0.954, 0.101, 0.074, 277, 235],
        [0.55, 0.689, 0.613, 0.93, 0.905, 0.166, 0.124, 379, 316], [0.75, 0.412, 0.334, 0.844, 0.794, 0.297, 0.231, 572, 479]]
        .forEach(([lap, ...wanted]) => {
            const e = events(lap);
            const crank = (t) => 1 - travel(t + 180);
            const v = set({lap});
            const got = [...[e.cutoff, e.release, e.compression].flatMap((t) => [travel(t), crank(t)]),
                ends(e.admission - 1e-6, v).head.pressure, ends(e.admission + 180 - 1e-6, v).crank.pressure];
            got.forEach((x, i) => near(x, wanted[i], i < 6 ? 0.0006 : 0.6, `lap ${lap}, column ${i}`));
        });
    near(advance(0.55), 39.05, 0.005);
});

test('the mean effective pressure is 494 kPa, by the formula and round the diagram', () => {
    near(mean(start), 494, 0.5);
    let area = 0;
    const list = cycle({}, 36000);
    list.forEach((s, i) => {
        const next = list[(i + 1) % list.length];
        area += (s.ends.head.pressure + next.ends.head.pressure) / 2 * (next.piston - s.piston);
    });
    near(area, 494, 0.5);
});

test('the connecting rod keeps its length', () => {
    cycle({}, 72).forEach((s) => {
        // In crank lengths: the crosshead's way from the crank's middle, by the piston and by the rod.
        const pin = [Math.cos(s.crank * Math.PI / 180), Math.sin(s.crank * Math.PI / 180)];
        near(Math.hypot(pin[0] - (-7 + 2 * s.piston), pin[1]), 6, 1e-9);
        near(pin[1] / 6, s.rise, 1e-9);
    });
});

test('each named moment shows what its name says, whatever the lap', () => {
    LAPS.forEach((lap) => {
        const o = (id) => at(id, {lap}).s;
        near(o('headdead').piston, 0, 1e-9);
        near(o('crankdead').piston, 1, 1e-9);
        near(o('greatest').valve, 1, 1e-9);
        // The others lie a little after what they name: so it has begun, and hardly more.
        const [CUT, SHUT, OUT, IN] = [1, 3, 2, 0];
        assert.equal(o('cutoff').ports.head.steam, 0);
        assert.equal(o('cutoff').ends.head.stage, CUT);
        assert.equal(o('backcutoff').ports.crank.steam, 0);
        assert.equal(o('backcutoff').ends.crank.stage, CUT);
        assert.equal(o('cushion').ports.crank.exhaust, 0);
        assert.equal(o('cushion').ends.crank.stage, SHUT);
        assert.equal(o('release').ends.head.stage, OUT);
        assert.ok(o('release').ports.head.exhaust > 0 && o('release').ports.head.exhaust < 0.04);
        assert.equal(o('admission').ends.crank.stage, IN);
        assert.ok(o('admission').ports.crank.steam > 0 && o('admission').ports.crank.steam < 0.04);
    });
});

test('the diagram of an end: the model pressure at each place of the piston, closed, and as large as the work done', () => {
    LAPS.forEach((lap) => ['head', 'crank'].forEach((id) => {
        const v = set({lap});
        const line = loop(id, v, 721);
        assert.ok(line.every(([x, p]) => x >= 0 && x <= 1 && p >= 100 && p <= 800));
        near(line[0][1], line[720][1], 1e-6);
        const area = line.slice(1).reduce((sum, [x, p], i) => sum + (x - line[i][0]) * (p + line[i][1]) / 2, 0);
        if (id === 'head') {
            near(area, mean(v), 2, `lap ${lap}`);
        }
    }));
});

const X = new Vector3();
const where = (node, place = [0, 0, 0]) => {
    node.updateWorldMatrix(true, false);
    return X.set(...place).applyMatrix4(node.matrixWorld).toArray();
};

test('in the picture the rods fit: crosshead, crank pin and eccentric are where the model has them', async() => {
    const one = await built('steam');
    const {nodes} = one.scene;
    [0, 1].forEach((direction) => [0.2, 0.55, 0.75].forEach((lap) => Array.from({length: 48}, (_, i) => i / 48).forEach((turn) => {
        const v = set({direction, lap});
        const s = model.state(turn, v);
        one.at(turn, v);
        const pin = where(nodes.crank, [CRANK, 0, 0]);
        const big = where(nodes.rod, [6 * CRANK, 0, 0]);
        pin.slice(0, 2).forEach((x, k) => near(big[k], x, 1e-9, `crank pin at ${turn}`));
        near(where(nodes.crosshead)[0] - where(nodes.piston)[0], STEM, 1e-9);
        near(where(nodes.piston)[0], AXIS[0] - CRANK + 2 * CRANK * s.piston, 1e-9);
        // The eccentric's middle is as far to the side as the valve, and the valve as its rod.
        near(where(nodes.eccentric, [UNIT, 0, 0])[0] - SHAFT, s.valve * UNIT, 1e-9);
        near(where(nodes.valve)[0], AXIS[0] + s.valve * UNIT, 1e-9);
        near(where(nodes.valverod)[0], where(nodes.valve)[0], 1e-9);
        // The flywheel is on the crank's shaft.
        near(nodes.flywheel.rotation.z, nodes.crank.rotation.z, 1e-12);
    })));
    one.scene.dispose();
});

check('C6', 'in the picture the steam has one colour in an end and its passage, and flows only through an open port', async() => {
    const one = await built('steam');
    const swarms = one.parent.children.filter((o) => o.isInstancedMesh);
    assert.equal(swarms.length, 2);
    const m = new Matrix4();
    // How many bits of a kind there are in the port of an end, at the valve's seat.
    const through = (kind, side) => Array.from({length: swarms[kind].count}, (_, i) => {
        swarms[kind].getMatrixAt(i, m);
        return X.setFromMatrixPosition(m).toArray();
    }).filter(([x, y]) => Math.abs(y - AXIS[1] - 0.13) < 0.012 && Math.sign(x - AXIS[0]) === side
        && Math.abs(x - AXIS[0]) > 0.03).length;
    LAPS.filter((_, i) => i % 3 === 0).forEach((lap) => Array.from({length: 90}, (_, i) => i / 90).forEach((turn) => {
        const v = set({lap});
        const s = model.state(turn, v);
        one.at(turn, v);
        [['head', -1], ['crank', 1]].forEach(([id, side]) => {
            const {steam, exhaust} = s.ports[id];
            assert.equal(through(0, side) > 0, steam > 0, `fresh, ${id} at ${turn}, lap ${lap}`);
            assert.equal(through(1, side) > 0, exhaust > 0, `used, ${id} at ${turn}, lap ${lap}`);
        });
    }));
    one.scene.dispose();
});

test('turned the other way, crank and piston go on from where they are', () => {
    [[0, 1], [1, 0], [0, 0], [1, 1]].forEach(([a, b]) => [0, 0.1, 0.5, 2.7, 9.99].forEach((turn) => {
        const [v, w] = [set({direction: a}), set({direction: b, lap: 0.2})];
        const [s, n] = [model.state(turn, v), model.state(model.rebase(turn, v, w), w)];
        near(Math.cos((s.crank - n.crank) * Math.PI / 180), 1, 1e-9);
        near(n.piston, s.piston, 1e-9);
    }));
});

test('with every lap offered the valve keeps the chest from the exhaust, and the moments keep their order', () => {
    const lap = model.PARAMS.find((p) => p.id === 'lap');
    assert.equal(lap.min, LAPS[0]);
    const count = Math.round((lap.max - lap.min) / lap.step);
    Array.from({length: count + 1}, (_, i) => lap.min + i * lap.step).forEach((own) => {
        const outer = VALVE.middle / 2 + VALVE.bridge + VALVE.port + own;
        cycle({lap: own}, 720).forEach((s) => {
            // Each foot's outer edge stays outside the exhaust port, by a good part of the bridge.
            assert.ok(outer - Math.abs(s.valve) > VALVE.middle / 2 + 0.1, `lap ${own}`);
        });
        const has = model.moments(set({lap: own}));
        const order = ['headdead', 'greatest', 'cutoff', 'cushion', 'release', 'admission', 'crankdead',
            'backcutoff'].map((id) => has[id]);
        order.slice(1).forEach((x, i) => assert.ok(x > order[i] + 1 / 360, `lap ${own}: ${order}`));
    });
});

test('the diagram has its corners where the steam is cut off and where compression begins', () => {
    LAPS.forEach((lap) => ['head', 'crank'].forEach((id) => {
        const v = set({lap});
        const off = id === 'head' ? 0 : 180;
        const line = loop(id, v, 121);
        assert.equal(line.length, 121);
        ['cutoff', 'compression'].forEach((what) => {
            const far = travel(events(lap)[what] + off);
            const pressure = what === 'cutoff' ? v.pressure : 117;
            assert.ok(line.some(([x, p]) => Math.abs(x - (off ? 1 - far : far)) < 1e-9 && Math.abs(p - pressure) < 1e-6),
                `${what}, lap ${lap}`);
        });
    }));
});

test('no grain of steam runs through the metal of the valve', async() => {
    const one = await built('steam');
    const swarms = one.parent.children.filter((o) => o.isInstancedMesh);
    const m = new Matrix4();
    const seat = AXIS[1] + 0.142;
    let over = 0;
    [0.2, 0.55, 0.75].forEach((lap) => Array.from({length: 120}, (_, i) => i / 120).forEach((turn) => {
        const v = set({lap});
        one.at(turn, v);
        const shift = model.state(turn, v).valve;
        const [from, to] = [VALVE.middle / 2 + VALVE.bridge - VALVE.exhaust, VALVE.middle / 2 + VALVE.bridge + VALVE.port + lap];
        swarms.forEach((swarm) => Array.from({length: swarm.count}, (_, i) => {
            swarm.getMatrixAt(i, m);
            const [x, y] = X.setFromMatrixPosition(m).toArray();
            if (y > seat && y < seat + 0.024) {
                over++;
                const place = Math.abs((x - AXIS[0]) / UNIT - shift);
                assert.ok(place < from + 1e-6 || place > to - 1e-6, `a grain in the foot at ${turn}, lap ${lap}`);
            }
            return null;
        }));
    }));
    assert.ok(over > 1000);
    one.scene.dispose();
});
