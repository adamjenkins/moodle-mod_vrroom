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
 * The Wankel engine: the Checks of its fact sheet (dev-docs phenomena/facts/04-wankel-engine.md), each by its number there.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/phenomena_wankel.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {built, check, phenomenon} from './support/phenomenon.mjs';
import {BURNS, DISPLACES, DOES, LEAST, OPEN, SIZE, SPARKS, volume} from '../../sim/phenomena/amd/src/wankel/model.js';
import {EXHAUST, GEARS, HALF, INTAKE, PLUGS, RAD, centre, covers, inside, side, wall, within}
    from '../../sim/phenomena/amd/src/wankel/shape.js';
import {COUNT, DUCT, STAY, STORIES, grains} from '../../sim/phenomena/amd/src/wankel/gas.js';
import {teeth} from '../../sim/phenomena/amd/src/wankel/scene.js';

const {model, start} = await phenomenon('wankel');

const near = (value, wanted, off, what = '') => assert.ok(Math.abs(value - wanted) <= off, `${what} ${value}, not ${wanted}`);
const at = (psi) => model.state(psi / 1080, start);
const moment = (id) => model.state(Math.round(model.moments(start)[id] * 1e6) / 1e6, start);
const SPEEDS = [2000, 2500, 3000, 3500, 4000];
/** How far the wall is from the shaft's axis in a direction. */
const reach = (x, y) => {
    let [t, off] = [Math.atan2(y, x) / RAD, 1];
    for (let i = 0; i < 60 && Math.abs(off) > 1e-9; i++) {
        off = ((Math.atan2(y, x) - Math.atan2(...wall(t).reverse())) / RAD % 360 + 540) % 360 - 180;
        t += off * 0.7;
    }
    return Math.hypot(...wall(t));
};
/** The marked chamber's area, from its drawn outline (mm2). */
const area = (shaft) => {
    const steps = Array.from({length: 1201}, (_, i) => i / 1200);
    const outline = [...steps.map((x) => inside(0, x, 0, shaft)), ...steps.reverse().map((x) => inside(0, x, 1, shaft))];
    return outline.reduce((sum, [x, y], i) => {
        const [a, b] = outline[(i + 1) % outline.length];
        return sum + a * y - x * b;
    }, 0) / 2;
};

check('C1', 'all three tips always touch the wall, in the picture too', async() => {
    const one = await built('wankel');
    const {Vector3} = one.THREE;
    for (let psi = 0; psi < 1080; psi += 7) {
        one.at(psi / 1080, {});
        [0, 120, 240].forEach((a) => {
            const tip = one.scene.nodes.rotor.localToWorld(new Vector3(SIZE.tip * Math.cos(a * RAD),
                SIZE.tip * Math.sin(a * RAD), 0));
            const {x, y} = one.scene.nodes.housing.worldToLocal(tip);
            const [p, q] = wall((psi + 90) / 3 + a);
            near(Math.hypot(x - p, y - q), 0, 0.001);
        });
    }
    one.scene.dispose();
});

check('C2', 'three turns of the shaft are one turn of the rotor, the same way round', async() => {
    const one = await built('wankel');
    let last = null;
    const turned = {rotor: 0, shaft: 0};
    for (let psi = 0; psi <= 1079.5; psi += 5) {
        one.at(psi / 1080, {});
        const now = {rotor: one.scene.nodes.rotor.rotation.z, shaft: one.scene.nodes.shaft.rotation.z};
        Object.keys(turned).forEach((id) => {
            turned[id] += last ? now[id] - last[id] : 0;
        });
        last = now;
    }
    near(turned.shaft / turned.rotor, 3, 1e-6);
    assert.ok(turned.rotor > 0);
    near(model.measure(at(1079.9), start).rotor, 360, 0.1);
    one.scene.dispose();
});

check('C3', 'the housing is 240 mm by 180 mm inside', () => {
    near(wall(0)[0], 120, 1e-9);
    near(wall(90)[1], 90, 1e-9);
});

check('C4', 'one chamber displaces 654.7 cm3', () => near(DISPLACES, 654.7, 0.05));

check('C5', 'the drawn chamber grows and shrinks by as much, and between as the formula says', () => {
    const drawn = (psi) => area(psi + 90) * SIZE.deep / 1000;
    near(drawn(270) - drawn(0), 654.7, 0.5);
    [60, 135, 200, 400, 540, 700, 950].forEach((psi) => near(drawn(psi) - drawn(0), volume(psi) - LEAST, 0.5, psi));
});

check('C6', 'the gears have teeth and sizes as 2 to 3', () => {
    assert.equal(GEARS.fixed.teeth / GEARS.ring.teeth, 2 / 3);
    assert.equal(GEARS.fixed.r / GEARS.ring.r, 2 / 3);
    assert.equal(GEARS.ring.r - GEARS.fixed.r, SIZE.off);
});

check('C7', 'a chamber is smallest at 0 and 540, largest at 270 and 810', () => {
    [0, 540, 1080].forEach((psi) => near(volume(psi), 81.8, 0.05));
    [270, 810].forEach((psi) => near(volume(psi), 736.5, 0.1));
    near(volume(135), 409.2, 0.05);
    near((LEAST + DISPLACES) / LEAST, 9, 1e-9);
});

check('C8', 'one chamber fires in each turn of the shaft', () => {
    const fires = Array.from({length: 1080}, (_, psi) => at(psi).chambers.filter((c) => c.psi === 0).length);
    assert.deepEqual(fires.map((n, psi) => (n ? psi : -1)).filter((psi) => psi >= 0), [0, 360, 720]);
});

check('C9', 'the order of events', () => {
    const list = Object.values(model.moments(start)).map((x) => x * 1080);
    [0, 41, 90, 195, 270, 540, 572, 588, 810, 860, 1070].forEach((wanted, i) => near(list[i], wanted, 0.011));
    assert.equal(OPEN.back[0], 585);
    assert.equal(model.measure(at(580), start).intake, 1);
    assert.equal(model.measure(at(586), start).intake, 2);
});

check('C10', 'the rotor never touches the housing but with its tips', () => {
    for (let shaft = 0; shaft < 360; shaft += 3) {
        for (let along = 0.02; along < 0.985; along += 0.02) {
            const [x, y] = inside(0, along, 0, shaft);
            assert.ok(reach(x, y) - Math.hypot(x, y) > 0.05, `${shaft} ${along}`);
        }
    }
    near(90 - (side(0) + SIZE.off), 0.5, 1e-9);
});

test('the teeth of the two gears never cut into each other', () => {
    const [fixed, ring] = [teeth(GEARS.fixed, 1.5, 2.1, 0.46), teeth(GEARS.ring, 2.1, 1.5, 0.46, true)];
    for (let shaft = 0; shaft < 360; shaft += 1.3) {
        const [cx, cy] = centre(shaft);
        const [c, s] = [Math.cos(shaft / 3 * RAD), Math.sin(shaft / 3 * RAD)];
        fixed.forEach(([x, y]) => assert.ok(covers(ring, (x - cx) * c + (y - cy) * s, (y - cy) * c - (x - cx) * s),
            `shaft ${shaft}`));
        ring.forEach(([x, y]) => assert.ok(!covers(fixed, cx + x * c - y * s, cy + x * s + y * c), `shaft ${shaft}`));
    }
});

test('the drawn ports are open to a chamber just when the model says so', () => {
    const points = Object.fromEntries(Object.entries(INTAKE).map(([id, outline]) => [id, [...outline,
        ...Array.from({length: 1500}, (_, i) =>
        [i * 7.3 % 90 - 10, -30 - i * 3.1 % 65]).filter(([x, y]) => covers(outline, x, y))]]));
    for (let psi = 0.5; psi < 360; psi += 1) {
        const {chambers} = at(psi);
        const shaft = psi + 90;
        Object.entries(points).forEach(([id, list]) => {
            const seen = new Set(list.map(([x, y]) => within(x, y, shaft, 0.02)).filter((k) => k >= 0));
            assert.deepEqual([...seen], [0, 1, 2].filter((k) => chambers[k].open[id]), `${id} at ${psi}`);
        });
        // The exhaust port lies between a chamber's tips.
        const lies = [0, 1, 2].filter((k) => {
            const rear = ((shaft / 3 + 120 * k - EXHAUST[1]) % 360 + 540) % 360 - 180;
            const front = ((shaft / 3 + 120 * k + 120 - EXHAUST[0]) % 360 + 540) % 360 - 180;
            return rear < 0 && front > 0 && rear > -132;
        });
        assert.deepEqual(lies, [0, 1, 2].filter((k) => chambers[k].open.exhaust), `exhaust at ${psi}`);
    }
    // Where the sheet has it.
    [[-82, -75], [-62, -86]].forEach(([x, y], i) => assert.ok(Math.hypot(wall(EXHAUST[i])[0] - x, wall(EXHAUST[i])[1] - y) < 1));
    [[-18, 90.9], [31, 91.3]].forEach(([x, y], i) => assert.ok(Math.hypot(wall(PLUGS[i])[0] - x, wall(PLUGS[i])[1] - y) < 0.6));
});

test('what the marked chamber does is true at every angle and speed', () => {
    const names = Object.fromEntries(Object.entries(DOES).map(([id, i]) => [i, id]));
    SPEEDS.forEach((speed) => {
        for (let psi = 0.2; psi < 1080; psi += 0.9) {
            const s = model.state(psi / 1080, {speed});
            const o = model.measure(s, {speed});
            const does = names[o.does];
            const grows = volume(psi + 0.01) > volume(psi);
            const [, burning, , , out, both] = [0, psi > 1070 || psi < 150, 0, 0, o.exhaust === 1, o.exhaust === 1
                && o.intake > 0];
            assert.equal(['burning', 'begins'].includes(does), burning);
            assert.equal(does === 'begins', psi > 1070);
            assert.equal(does === 'both', both);
            assert.equal(['blowdown', 'exhaust', 'late', 'again', 'both'].includes(does), out);
            assert.equal(['both', 'intake', 'filling'].includes(does), o.intake > 0);
            if (['burning', 'expansion', 'blowdown', 'late', 'again', 'intake'].includes(does)) {
                assert.ok(grows, `${does} at ${psi}`);
            } else if (['exhaust', 'filling', 'compression', 'begins'].includes(does)) {
                assert.ok(!grows, `${does} at ${psi}`);
            }
            near(o.volume, volume(psi), 1e-9);
            near(o.rotor * 3, o.shaft, 1e-9);
            near(o.rotorspeed * 3, speed, 1e-9);
        }
    });
});

test('each named moment, as the room rounds it, shows what its name says', () => {
    const own = (id) => grains(moment(id)).filter((g) => g.chamber === 0 && g.inner);
    const share = (id, kind) => own(id).filter((g) => g.kind === kind).length / COUNT;
    // The burnt gas that stays behind.
    const left = STAY / COUNT;
    near(moment('top').chambers[0].volume, LEAST, 0.01);
    assert.ok(share('top', 'burning') > 0 && share('top', 'fresh') > 0.6);
    near(share('half', 'burnt') - left, 0.5 * (1 - left), 0.02);
    assert.ok(share('burnt', 'burnt') > 0.9 && share('burnt', 'fresh') < 0.06);
    assert.ok(share('spark', 'burning') > 0);
    assert.equal(share('exhaust', 'burnt'), 1);
    assert.ok(share('large', 'burnt') > 0.4 && share('large', 'fresh') === 0);
    assert.ok(share('small', 'burnt') < 0.25 && share('small', 'fresh') === 0);
    assert.ok(share('exhaustshuts', 'burnt') === left && share('exhaustshuts', 'fresh') > 0);
    assert.ok(share('full', 'fresh') > 0.7);
    near(share('intakeshuts', 'fresh'), 1 - left, 1e-9);
    assert.ok(share('spark', 'fresh') > 0.85);
    [['exhaust', 'exhaust', true], ['intake', 'front', true], ['exhaustshuts', 'exhaust', false], ['intakeshuts', 'front', false]]
        .forEach(([id, what, open]) => {
            const s = moment(id);
            assert.deepEqual([s.chambers[0].open[what], at(s.psi - 0.05).chambers[0].open[what]], [open, !open], id);
        });
});

test('grains stay in their chamber and pass the walls only through open ports', () => {
    assert.ok(STORIES.every((story) => story.door && story.leaves < OPEN.exhaust[1] && story.enters > OPEN.front[0]));
    assert.ok(STORIES.some((story) => story.which === 'back'));
    STORIES.forEach(({which, door, enters, leaves}) => {
        assert.ok(covers(INTAKE[which], ...door) && enters > OPEN[which][0] && enters < OPEN[which][1]);
        assert.equal(within(...door, enters + 90, 1), 0);
        assert.ok(leaves > OPEN.exhaust[0]);
    });
    const last = new Map();
    for (let n = 0; n <= 2160; n++) {
        const s = at(n / 2 % 1080);
        const seen = grains(s);
        seen.forEach((g) => {
            const [x, y, z] = g.at;
            const what = `${g.kind} ${g.id} at ${s.psi}: ${g.at}`;
            if (g.inner) {
                assert.ok(reach(x, y) - Math.hypot(x, y) > -1e-3 && Math.abs(z) <= HALF, what);
                // (In the hollow it may be below the side's edge.)
                const k = within(x, y, s.shaft, -6.1);
                assert.ok(k === g.chamber || Math.hypot(x - wall(s.shaft / 3 + 120 * k)[0],
                    y - wall(s.shaft / 3 + 120 * k)[1]) < 12, what);
            } else {
                assert.ok(reach(x, y) - Math.hypot(x, y) < 1e-3 ? z >= DUCT.z[0] : Math.abs(z) >= HALF, what);
            }
            const was = last.get(g.id);
            if (was && was.n === n - 1) {
                assert.ok(Math.hypot(...g.at.map((v, i) => v - was.at[i])) < 9, `${what}, before ${was.at}`);
                assert.ok(was.kind === g.kind || ['fresh burning', 'burning burnt'].includes(`${was.kind} ${g.kind}`), what);
            }
            last.set(g.id, {n, ...g});
        });
        // Shut, a chamber neither gains nor loses.
        s.chambers.forEach(({psi}, k) => {
            if (psi > 862 || psi < 194) {
                assert.equal(seen.filter((g) => g.chamber === k).length, COUNT);
            }
        });
    }
});

/** The marked chamber's grains that are not the last round's, with how far along it they are (0 its rear end, 1 its front end). */
const charge = (psi) => {
    const s = at(psi);
    return grains(s).filter((g) => g.chamber === 0 && g.id % COUNT >= STAY).map((g) => Object.assign(g,
        {along: STORIES[g.id].at[0]}));
};

test('the flame reaches the middle first, then the front end, the rear end last, and its corners last of all', () => {
    // When each is burnt, seen from outside.
    const when = new Map();
    for (let psi = 1068; psi < 1080 + 160; psi += 0.5) {
        charge(psi % 1080).filter((g) => g.kind === 'burnt' && !when.has(g.id)).forEach((g) => when.set(g.id, [psi - 1080, g.along,
            Math.abs(STORIES[g.id].z)]));
    }
    const mean = (wanted) => {
        const list = [...when.values()].filter(([, ...p]) => wanted(...p)).map(([psi]) => psi);
        assert.ok(list.length > 3);
        return list.reduce((a, b) => a + b, 0) / list.length;
    };
    const [middle, front, rear] = [mean((a) => a > 0.4 && a < 0.65), mean((a) => a > 0.8), mean((a) => a < 0.2)];
    assert.ok(middle < front - 15 && front < rear - 8, `middle ${middle}, front ${front}, rear ${rear}`);
    const last = [...when.values()].sort(([a], [b]) => b - a).slice(0, 2);
    assert.ok(last.every(([, along, deep]) => along < 0.2 && deep > 15), JSON.stringify(last));
    assert.equal(when.size, COUNT - STAY);
});

test('as much is burnt by each angle as was measured, and the last grain, the readout and the bar end together', () => {
    [[0, 0.04], [20, 0.23], [30, 0.39], [45, 0.56], [60, 0.75], [78, 0.9], [90, 0.93]].forEach(([psi, wanted]) => near(
        charge(psi).filter((g) => g.kind === 'burnt').length / (COUNT - STAY), wanted, 0.035, `burnt at ${psi}`));
    for (let psi = 0.25; psi < 1080; psi += 0.5) {
        const s = at(psi);
        const burning = charge(psi).some((g) => g.kind === 'burning');
        assert.equal(burning, [DOES.burning, DOES.begins].includes(model.measure(s, start).does), `at ${psi}`);
        assert.equal(burning, psi > 1080 + BURNS[0] || psi < BURNS[1], `at ${psi}`);
    }
});

test('the leading plug sparks first, the trailing one 15 degrees later, never both together', async() => {
    const one = await built('wankel');
    const seen = [[], []];
    for (let psi = 340.25; psi < 380; psi += 0.5) {
        one.at(psi / 1080, {});
        const flashes = one.scene.nodes.plugs.children.filter((o) => o.userData.plain && o.visible);
        assert.ok(flashes.length < 2, `both at ${psi}`);
        flashes.forEach((o) => {
            o.geometry.computeBoundingBox();
            // The leading plug is on the left: the rotor turns that way on top.
            const bounds = o.geometry.boundingBox;
            seen[bounds.min.x + bounds.max.x < 0 ? 0 : 1].push(psi);
        });
    }
    near(seen[1][0] - seen[0][0], 15, 0.01);
    assert.ok(seen[0][0] < 360 + BURNS[0]);
    one.scene.dispose();
});

test('no mixture near the trailing plug burns before that plug has sparked', () => {
    const [lead, trail] = PLUGS.map(wall);
    let first = 0;
    for (let psi = -10; psi < 30; psi += 0.25) {
        const lit = charge((psi + 1080) % 1080).filter((g) => g.kind !== 'fresh' && Math.hypot(g.at[0] - trail[0],
            g.at[1] - trail[1])
            < Math.hypot(g.at[0] - lead[0], g.at[1] - lead[1]));
        assert.ok(psi >= SPARKS[1] || !lit.length, `${lit.length} at ${psi}`);
        first += lit.length;
    }
    assert.ok(first > 0);
});

test('the readout names the power stroke while the burning gas pushes', () => {
    const texts = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
    const said = (psi) => texts.match(new RegExp(`value_wankel_does_${model.measure(at(psi), start).does}'\\] = '(.*)';`))[1];
    [1, 30, 149, 170].forEach((psi) => assert.match(said(psi), /^Power/, `at ${psi}`));
    assert.match(said(1075), /begins to burn/);
});

test('no readout says "smallest" where the chamber is clearly larger', () => {
    const texts = readFileSync(new URL('../../sim/phenomena/lang/en/vrroomsim_phenomena.php', import.meta.url), 'utf8');
    for (let psi = 0.5; psi < 1080; psi += 1) {
        const o = model.measure(at(psi), start);
        const said = texts.match(new RegExp(`value_wankel_does_${o.does}'\\] = '(.*)';`))[1];
        assert.ok(!/smallest/i.test(said) || o.volume < LEAST * 1.05, `${said}, at ${psi}: ${o.volume}`);
    }
});

test('no grain lies in the rotor', () => {
    for (let psi = 0.5; psi < 360; psi += 1.5) {
        const s = at(psi);
        grains(s).filter((g) => g.inner && Math.abs(g.at[2]) > 29).forEach((g) => assert.ok(within(g.at[0], g.at[1], s.shaft) >= 0,
            `${g.id} at ${psi}`));
    }
});

test('the names of the tip seal and the rotor point to a tip and to the rotor, on their own side, all the way round', async() => {
    const one = await built('wankel');
    const {Vector3} = one.THREE;
    for (let psi = 0; psi < 1080; psi += 15) {
        one.at(psi / 1080, {});
        const {tags, nodes} = one.scene;
        const [seal, rotor] = ['seals', 'rotor'].map((id) => nodes.housing.worldToLocal(nodes[id].localToWorld(
            new Vector3(...tags[id].to))));
        const tips = [0, 120, 240].map((a) => nodes.housing.worldToLocal(nodes.rotor.localToWorld(
            new Vector3(SIZE.tip * Math.cos(a * RAD), SIZE.tip * Math.sin(a * RAD), HALF))));
        assert.ok(Math.min(...tips.map((tip) => tip.distanceTo(seal))) < 5, `seal at ${psi}`);
        assert.ok(within(rotor.x, rotor.y, at(psi).shaft) < 0, `rotor at ${psi}`);
        assert.ok(seal.x > -20 && rotor.x < 50, `${seal.x} ${rotor.x} at ${psi}`);
    }
    one.scene.dispose();
});
