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
 * The two-stroke engine: the Checks of its fact sheet (dev-docs phenomena/facts/03-two-stroke-engine.md), each by its number
 * there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_twostroke.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {bind} from '../../sim/phenomena/amd/src/sim.js';
import {ABOVE, BELOW, FLAME, OPEN, SIZE, advance, depth, isOpen} from '../../sim/phenomena/amd/src/twostroke/model.js';
import {BORE, CROWN, DECK, DOME, DUCT, GRAINS, HOLE, PISTON, PORT, grains,
    roof} from '../../sim/phenomena/amd/src/twostroke/gas.js';

const {model, start} = await phenomenon('twostroke');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const SPEEDS = Array.from({length: 25}, (_, i) => 600 + 100 * i);
const at = (angle, speed = start.speed) => model.state(angle / 360, {speed});
/** A moment as the room sets it: to a millionth of a turn. */
const moment = (id, speed = start.speed) => model.state(Math.round(model.moments({speed})[id] * 1e6) / 1e6, {speed});
/** The angles at which something begins and ends to be so, to a tenth of a degree. */
const span = (so) => {
    const list = Array.from({length: 3600}, (_, i) => so(at(i / 10 + 0.05)));
    return [list.findIndex((x, i) => x && !list[(i + 3599) % 3600]) / 10, list.findIndex((x, i) => !x
        && list[(i + 3599) % 3600]) / 10];
};

check('C1', 'one power stroke in every turn', () => {
    SPEEDS.forEach((speed) => {
        const list = Array.from({length: 720}, (_, i) => at(i, speed).above);
        assert.equal(list.filter((x, i) => x === ABOVE.expansion && list[(i + 719) % 720] !== ABOVE.expansion).length, 2);
        assert.equal(list.filter((x, i) => x === ABOVE.burning && list[(i + 719) % 720] !== ABOVE.burning).length, 2);
    });
});

check('C2', 'the order of events', () => {
    const list = Object.entries(model.moments({speed: 1800})).map(([id, turn]) => [id, turn * 360]);
    [0, 37, 50, 105, 120, 180, 220, 240, 255, 335].forEach((wanted, i) => near(list[i][1], wanted, 0.011, list[i][0]));
    SPEEDS.forEach((speed) => {
        const turns = Object.values(model.moments({speed}));
        turns.slice(1).forEach((x, i) => assert.ok(x > turns[i]));
    });
});

check('C3', 'the exhaust port is open for 150 degrees, the transfer ports for 120', () => {
    [['exhaust', 150], ['transfer', 120]].forEach(([id, wanted]) => {
        const [from, to] = span((s) => s.open[id]);
        near(to - from, wanted, 0.01);
    });
});

check('C4', 'the ports open as long before the bottom as they shut after it', () => {
    ['exhaust', 'transfer'].forEach((id) => assert.equal(OPEN[id][0] + OPEN[id][1], 360));
    [105, 120].forEach((angle) => near(depth(angle), depth(360 - angle), 1e-9));
});

check('C5', 'the rotary valve is open for 190 degrees', () => {
    const [from, to] = span((s) => s.open.inlet);
    near((to - from + 360) % 360, 190, 0.01);
    near(from, 220, 0.01);
});

check('C6', 'the piston displaces 160.9 cm3', () => {
    near(Math.PI * SIZE.bore ** 2 / 4 * (depth(180) - depth(0)) / 1000, 160.9, 0.05);
});

check('C7', 'how far the piston is below its top', () => {
    [[0, 0], [30, 4.24], [60, 15.22], [90, 28.78], [105, 35.12], [120, 40.62], [150, 48.23], [180, 50.8]].forEach(([angle,
        wanted]) =>
        near(depth(angle), wanted, 0.02, `at ${angle}`));
});

check('C8', 'the exhaust port is open whenever the transfer ports are', () => {
    for (let angle = 0; angle < 360; angle += 0.25) {
        assert.ok(!isOpen('transfer', angle) || isOpen('exhaust', angle));
    }
});

check('C9', 'the spark comes after the exhaust port shuts and before the top, earlier at higher speed', () => {
    [[600, 23], [1800, 25], [3000, 30]].forEach(([speed, wanted]) => near(advance(speed), wanted, 1e-9));
    SPEEDS.forEach((speed) => {
        const {angle} = moment('spark', speed);
        assert.ok(angle > 255 && angle < 360);
        near(angle, 360 - advance(speed), 0.02);
    });
});

check('C10', 'the exhaust port never opens to the crankcase', async() => {
    const one = await built('twostroke');
    for (let angle = 0; angle < 360; angle += 3) {
        one.at(angle / 360, {});
        const skirt = one.scene.nodes.piston.position.y - PISTON.skirt;
        assert.ok(skirt < PORT.exhaust[0] - 1, `at ${angle}: ${skirt}`);
        // And the crown is where the model has it: the port's upper edge is passed as it opens.
        near(one.scene.nodes.piston.position.y + PISTON.crown, CROWN - depth(angle), 1e-9);
    }
    one.scene.dispose();
});

test('each readout is true at every speed and angle', () => {
    SPEEDS.forEach((speed) => {
        for (let angle = 0.1; angle < 360; angle += 0.7) {
            const s = at(angle, speed);
            const o = model.measure(s);
            assert.equal(o.transfer, Number(s.down > depth(120)));
            assert.equal(o.exhaust, Number(s.down > depth(105)));
            const burns = angle > 360 - s.early || angle < FLAME - s.early;
            assert.equal(o.above === ABOVE.burning, burns);
            assert.equal(s.flame !== null, burns);
            if (o.above === ABOVE.expansion) {
                assert.ok(s.burnt && angle < 105 && !o.exhaust);
            } else if (o.above === ABOVE.compression) {
                assert.ok(!s.burnt && angle > 255 && !o.exhaust);
            } else if (!burns) {
                assert.equal(o.exhaust, 1);
            }
            if (o.below === BELOW.squeezed) {
                assert.ok(!o.inlet && !o.transfer && angle < 180);
            }
        }
    });
});

test('each named moment, as the room rounds it, shows what its name says, at every speed', () => {
    SPEEDS.forEach((speed) => {
        const m = (id) => Object.assign(moment(id, speed), {before: at(moment(id, speed).angle - 0.05, speed)});
        near(m('top').down, 0, 1e-3);
        near(m('bottom').down, 50.8, 1e-3);
        assert.equal(m('top').above, ABOVE.burning);
        assert.ok(m('burnt').burnt && m('burnt').before.flame !== null && grains(m('burnt')).every((g) => g.kind !== 'burning'
            && (g.kind === 'burnt') === g.above));
        [['inletshuts', 'inlet', false], ['exhaust', 'exhaust', true], ['transfer', 'transfer', true], ['inletopens', 'inlet',
            true],
            ['transfershuts', 'transfer', false], ['compression', 'exhaust', false]].forEach(([id, what, open]) => {
            assert.deepEqual([m(id).open[what], m(id).before.open[what]], [open, !open], id);
        });
        assert.ok(m('spark').spark && !m('spark').before.spark);
    });
});

test('grains go through the ports and the valve only while these are open, and never through the piston or a wall', () => {
    const last = new Map();
    const STEP = 0.25;
    const crossed = {transfer: 0, exhaust: 0, inlet: 0};
    for (let n = -1440; n <= 1440; n++) {
        const angle = ((n * STEP) % 360 + 360) % 360;
        const s = at(angle);
        const crown = CROWN - s.down;
        const seen = new Set();
        grains(s).forEach((g) => {
            const key = `${g.id} ${g.kind === 'burnt'} ${g.above || s.angle < 222 ? 'on' : 'in'}`;
            assert.ok(!seen.has(`${key}${g.at}`));
            seen.add(`${key}${g.at}`);
            const [x, y, z] = g.at;
            const r = Math.hypot(x, z);
            const what = `${g.kind} ${g.id} at ${angle}: ${g.at}`;
            if (g.above && r < BORE - 0.5) {
                assert.ok(y > crown && y < roof(r), what);
            }
            const was = last.get(key);
            last.set(key, g);
            if (!was || Math.hypot(...g.at.map((v, i) => v - was.at[i])) > 25) {
                return;
            }
            const [r0, z0] = [Math.hypot(was.at[0], was.at[2]), was.at[2]];
            if (y > DUCT.low + 14 && (r0 - BORE) * (r - BORE) < 0) {
                const id = r < r0 ? 'transfer' : 'exhaust';
                crossed[id]++;
                assert.ok(s.open[id], what);
                assert.ok(y > Math.max(crown, PORT[id][0]) - 0.6 && y < PORT[id][1] + 0.6, `${what}, crown ${crown}`);
                assert.ok(id === 'transfer' || x > 0, what);
            }
            // (Above, the passage behind goes farther back, too.)
            if ((z0 - HOLE.z) * (z - HOLE.z) < 0 && y < 0) {
                crossed.inlet++;
                assert.ok(s.open.inlet, what);
            }
        });
    }
    assert.ok(Object.values(crossed).every((x) => x > 200), JSON.stringify(crossed));
});

test('fresh grains taken in are kept or lost, and burnt gas stays behind as measured, at three speeds', () => {
    [[600, 0.56], [1800, 0.63], [3000, 0.65]].forEach(([speed, wanted]) => {
        const above = (angle, kind) => grains(at(angle, speed)).filter((g) => g.above && (!kind || g.kind === kind));
        // When the exhaust port has shut and what went out has left the duct.
        const [fresh, burnt] = ['fresh', 'burnt'].map((kind) => above(300, kind).length);
        near(fresh / (fresh + burnt), wanted, 0.01, `share at ${speed}`);
        // Every one is counted as it passes the exhaust port.
        const lost = new Set();
        const late = new Set();
        const out = new Set();
        for (let angle = 100; angle < 270; angle += 0.25) {
            above(angle).filter((g) => g.at[0] > BORE).forEach((g) => {
                (g.kind === 'fresh' ? lost : out).add(g.id);
                if (g.kind === 'fresh' && angle > 241.5 && angle < 255 && g.at[0] < BORE + 6) {
                    late.add(g.id);
                }
            });
        }
        assert.ok(lost.size >= 30 && lost.size <= 35, `${lost.size} lost`);
        assert.ok(late.size >= 5, `${late.size} of them late`);
        assert.equal(fresh + lost.size, 150);
        // What was fresh and kept is burnt and goes out in the next turn: the cylinder holds as much as before.
        assert.equal(out.size, fresh);
        assert.equal(above(100, 'burnt').length, fresh + burnt);
        assert.equal(model.measure(at(300, speed), {speed}).filling, 100 * wanted);
        assert.equal(model.measure(at(180, speed), {speed}).filling, null);
    });
    // Below: all are there again when the valve shuts.
    assert.equal(grains(at(100)).filter((g) => !g.above).length, GRAINS.all + GRAINS.below);
    // They do not jump at the turn's end.
    const [a, b] = [359.99, 0].map((angle) => grains(at(angle)));
    assert.equal(a.length, b.length);
    a.forEach((g) => assert.ok(b.some((h) => h.id === g.id && h.above === g.above && Math.hypot(...h.at.map((v,
        i) => v - g.at[i])) < 0.2),
        `${g.id} ${g.at}`));
});

test('the drawn transfer passage ends where its port does, below the edge of the exhaust port', async() => {
    const one = await built('twostroke');
    one.at(0.5, {});
    const {Box3} = one.THREE;
    const {transfer, cylinder} = one.scene.nodes;
    const top = cylinder.worldToLocal(new Box3().setFromObject(transfer).max).y;
    near(top, CROWN - depth(120), 1.5);
    assert.ok(top < CROWN - depth(105) - 4);
    one.scene.dispose();
});

test('no readout says that all is shut, or only one thing open, while something else is open', () => {
    const texts = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
    const said = (id, i) => texts.match(new RegExp(`value_twostroke_${id}_${i}'\\] = '(.*)';`))[1];
    for (let angle = 0.5; angle < 360; angle += 1) {
        const o = model.measure(at(angle), start);
        const open = o.exhaust + o.transfer + o.inlet;
        ['above', 'below'].forEach((id) => {
            const text = said(id, o[id]);
            assert.ok(!/^all shut/i.test(text) || open === 0, `${text}, at ${angle}`);
            assert.ok(!/^only /i.test(text) || open === 1, `${text}, at ${angle}`);
        });
    }
});

test('the hole of the rotary valve can be seen from the front while it is open, and only then', async() => {
    const one = await built('twostroke');
    const {Raycaster, Vector3} = one.THREE;
    const ray = new Raycaster();
    for (let angle = 5; angle < 360; angle += 10) {
        one.at(angle / 360, {});
        const {crankcase, crankshaft, valve, rod, piston, cylinder} = one.scene.nodes;
        const eye = new Vector3(-0.36, 1.2, 2);
        const seen = Array.from({length: 45}, (_, i) => [HOLE.inner + 1 + (i % 5) * 1.5, HOLE.middle - 13 + 3 * Math.floor(i / 5)])
            .filter(([r, a]) => {
                const to = crankcase.localToWorld(new Vector3(r * Math.cos(a * Math.PI / 180), r * Math.sin(a * Math.PI / 180),
                    HOLE.z - 2));
                ray.set(eye, to.clone().sub(eye).normalize());
                const [first] = ray.intersectObjects([crankcase, crankshaft, valve, rod, piston, cylinder], true);
                return first && first.distance > eye.distanceTo(to) - 0.008;
            }).length;
        // Beside its opening and shutting, where a part of it is free.
        if (angle > 230 || angle < 40) {
            assert.ok(seen > 8, `${seen} of 45 at ${angle}`);
        } else if (angle > 60 && angle < 210) {
            assert.equal(seen, 0, `at ${angle}`);
        }
    }
    one.scene.dispose();
});

test('only the flame burns: burnt behind it, fresh before it, and nothing burns before the spark or after it has crossed', () => {
    SPEEDS.forEach((speed) => [0.1, 0.3, 0.5, 0.7, 0.9].forEach((k) => {
        // Without the burnt gas that was there before.
        const list = grains(at((360 - advance(speed) + k * FLAME) % 360, speed)).filter((g) => g.above && g.id < 2000);
        const far = (g) => Math.hypot(g.at[0], g.at[1] - DECK - DOME + 2, g.at[2]);
        const [fresh, burnt] = ['fresh', 'burnt'].map((kind) => list.filter((g) => g.kind === kind).map(far));
        assert.ok(Math.max(0, ...burnt) < Math.min(Infinity, ...fresh));
    }));
    for (let angle = 40; angle < 330; angle += 1) {
        assert.ok(grains(at(angle, 3000)).every((g) => g.kind !== 'burning'));
    }
});

test('in the picture the rotary valve uncovers its hole just while the model has it open, and the rod keeps its length',
    async() => {
    const one = await built('twostroke');
    const {Raycaster, Vector3} = one.THREE;
    const ray = new Raycaster();
    for (let angle = 0.5; angle < 360; angle += 3) {
        one.at(angle / 360, {});
        const {valve, rod, piston, crankshaft} = one.scene.nodes;
        // Whether one can see through the disc anywhere in the hole.
        const free = Array.from({length: 61}, (_, i) => (HOLE.middle - HOLE.half + i / 2) * Math.PI / 180).some((a) => {
            const from = valve.parent.localToWorld(new Vector3(44 * Math.cos(a), 44 * Math.sin(a), HOLE.z + 20));
            ray.set(from, new Vector3(0, 0, -1));
            return ray.intersectObject(valve, true).length === 0;
        });
        if (Math.min(...[50, 220].map((x) => Math.abs(angle - x))) > 1) {
            assert.equal(free, isOpen('inlet', angle), `at ${angle}`);
        }
        const top = rod.localToWorld(new Vector3(0, SIZE.rod, 0));
        assert.ok(top.distanceTo(piston.getWorldPosition(new Vector3())) < 1e-6);
        const pin = crankshaft.localToWorld(new Vector3(0, SIZE.crank, 0));
        assert.ok(pin.distanceTo(rod.getWorldPosition(new Vector3())) < 1e-6);
        // Clockwise: after the top the pin goes to the right.
        assert.equal(rod.position.x > 0, angle < 180);
    }
    one.scene.dispose();
});

test('how much of the filling is fresh is only spoken of while it is known: never "None" while mixture flows in, nor at the spark',
    async() => {
    const module = bind('twostroke');
    const before = globalThis.window;
    globalThis.window = {require: (files, done) => done(model)};
    await module.reader().ready;
    globalThis.window = before;
    const said = (id) => (module.shows([start.speed], [model.moments(start)[id]]) || ['filling']).includes('filling');
    ['transfer', 'bottom', 'spark', 'top', 'exhaust'].forEach((id) => assert.equal(said(id), false, id));
    assert.equal(said('compression'), true);
});
