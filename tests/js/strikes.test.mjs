// This file is part of Moodle - https://moodle.org/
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
// along with Moodle.  If not, see <https://www.gnu.org/licenses/>.
/**
 * Lightning that strikes (vrroomruntime_builtin/strikes): when and where it does, the bolt's shape and light, the glow of what
 * was struck, what a rule calls, and what somebody who asks for less movement sees.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/strikes.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {GAP, SAFE, boltLight, boltLines, createDirector, createStrikes, glowLight, strikeEvent, timeOf} =
    await import('../../runtime/builtin/amd/src/strikes.js');

const PLACES = [{id: 'first-light', at: [10, 0, -50]}, {id: 'old-one', at: [0, 0, -30], draws: false, stays: true},
    {id: 'far-1', at: [-70, 0, -95], often: 4}, {id: 'far-2', at: [90, 0, -60], often: 4}];

/**
 * A director whose clock the test turns.
 *
 * @param {Object} [more] More of its env.
 * @param {Object} [strikes] The scene's strikes, over the usual ones.
 * @returns {Object} {d, struck, recorded, run(seconds), t, feet}
 */
const stormOf = (more = {}, strikes = {}) => {
    const sky = {struck: [], recorded: [], t: 0, feet: [[0, 0, 0]], storm: true};
    sky.d = createDirector({every: [7, 13], first: 6, places: PLACES, ...strikes}, {now: () => sky.t, storm: () => sky.storm,
        feet: () => sky.feet, spotOf: (place) => place.at, show: (place, how) => sky.struck.push([place.id, sky.t, how]),
        record: (id) => sky.recorded.push(id), ...more});
    sky.run = (seconds) => {
        for (const end = sky.t + seconds; sky.t < end - 1e-9;) {
            sky.t = Math.round((sky.t + 0.05) * 1000) / 1000;
            sky.d.update();
        }
    };
    return sky;
};

test('the first strike goes to the first place after its seconds; then one every 7 to 13, near and far mixed', () => {
    const sky = stormOf();
    sky.run(5.8);
    assert.deepEqual(sky.struck, []);
    sky.run(0.4);
    assert.equal(sky.struck.length, 1);
    assert.equal(sky.struck[0][0], 'first-light');
    sky.run(3000);
    sky.struck.slice(1).forEach(([, at], i) => {
        const gap = at - sky.struck[i][1];
        assert.ok(gap > 6.9 && gap < 13.1, `${gap} s`);
    });
    const share = (id) => sky.struck.filter(([one]) => one === id).length / sky.struck.length;
    assert.ok(Math.abs(share('far-1') - 4 / 9) < 0.1 && Math.abs(share('far-2') - 4 / 9) < 0.1, `${share('far-1')}`);
    assert.ok(share('first-light') > 0.04);
    assert.equal(share('old-one'), 0, 'it draws none');
});

test('none by themselves without a storm; the first of a storm a rule brings comes its seconds after', () => {
    const sky = stormOf();
    sky.storm = false;
    sky.run(100);
    assert.deepEqual(sky.struck, []);
    sky.storm = true;
    sky.run(7);
    assert.deepEqual(sky.struck.map(([id]) => id), ['first-light']);
});

test('a rule calls a strike, in any weather; two at once come one after the other', () => {
    const sky = stormOf();
    sky.storm = false;
    sky.d.strike('old-one');
    sky.d.strike('first-light');
    sky.d.strike('nobody');
    sky.run(5);
    assert.deepEqual(sky.struck.map(([id]) => id), ['old-one', 'first-light']);
    assert.ok(sky.struck[1][1] - sky.struck[0][1] >= GAP - 1e-6);
    assert.deepEqual(sky.recorded, ['old-one-Struck', 'first-light-Struck']);
    assert.equal(strikeEvent('old-one'), 'old-one-Struck');
});

test('a rule lets a place draw, and the next one goes there in 3 to 6 seconds; or no longer', () => {
    const sky = stormOf();
    sky.run(20);
    const before = sky.t;
    sky.d.draw('old-one', true, true);
    sky.run(6.2);
    const [id, at] = sky.struck.find(([one]) => one === 'old-one');
    assert.equal(id, 'old-one');
    assert.ok(at - before >= 3 && at - before <= 6.1, `${at - before}`);
    sky.run(3000);
    assert.ok(sky.struck.filter(([one]) => one === 'old-one').length > 10);
    sky.d.draw('old-one', false, false);
    const had = sky.struck.length;
    sky.run(1000);
    assert.ok(!sky.struck.slice(had).some(([one]) => one === 'old-one'));
});

test('never more than one a second, whoever calls them', () => {
    const sky = stormOf({}, {every: [4, 4]});
    for (let i = 0; i < 30; i++) {
        sky.d.strike(i % 2 ? 'old-one' : 'far-1');
    }
    sky.run(120);
    assert.ok(sky.struck.length > 30);
    sky.struck.slice(1).forEach(([, at], i) => assert.ok(at - sky.struck[i][1] >= GAP - 1e-6));
    assert.ok(GAP >= 1);
});

test('nobody is struck: a place somebody stands at is passed over, and one a rule calls there only glows', () => {
    const sky = stormOf();
    sky.feet = [[0, 0, 0], [10, 0, -50 + SAFE - 0.5]];
    sky.run(2000);
    assert.ok(sky.struck.length > 100);
    assert.ok(!sky.struck.some(([id]) => id === 'first-light'));
    sky.d.strike('first-light');
    sky.run(3);
    const last = sky.struck.filter(([id]) => id === 'first-light');
    assert.deepEqual(last.map(([, , how]) => how.bolt), [false]);
    assert.ok(sky.recorded.includes('first-light-Struck'), 'the story goes on');
});

test('what was due while the page slept is not made up for, but what a rule called is', () => {
    const sky = stormOf();
    sky.run(7);
    sky.d.draw('old-one', true, true);
    // (None is due just then.)
    sky.t += 486;
    sky.d.update();
    sky.run(2);
    assert.deepEqual(sky.struck.map(([id]) => id), ['first-light', 'old-one']);
});

test('in a live room all go by the room\'s clock: the same strikes for everybody, whenever they came', () => {
    const [ana, ben] = [stormOf({shared: () => true}), stormOf({shared: () => true})];
    ana.t = 1766600000;
    ben.t = 1766600031.3;
    ana.run(300);
    ben.run(268.7);
    const late = ana.struck.filter(([, at]) => at > 1766600032).map(([id, at]) => [id, Math.round(at)]);
    assert.ok(late.length > 20);
    assert.deepEqual(ben.struck.filter(([, at]) => at > 1766600032).map(([id, at]) => [id, Math.round(at)]), late);
    // One that Ana's rule calls: Ben sees it, and it is no step of his own story.
    ben.d.seen('old-one');
    ben.run(2);
    assert.ok(ben.struck.some(([id]) => id === 'old-one'));
    assert.ok(!ben.recorded.includes('old-one-Struck'));
});

test('a bolt is branched, comes from the clouds down to its place and is another one each time', () => {
    const [one, two] = [boltLines([0, 60, 0], [3, 6, -20], 1), boltLines([0, 60, 0], [3, 6, -20], 2)];
    assert.ok(one.length >= 4 && one.length < 40, `${one.length} channels`);
    assert.deepEqual(one[0].points[0], [0, 60, 0]);
    assert.deepEqual(one[0].points.at(-1), [3, 6, -20]);
    one.slice(1).forEach((branch) => {
        assert.ok(one.some((other) => other !== branch && other.points.some((p) => p.join() === branch.points[0].join())),
            'a branch starts on another channel');
        assert.ok(branch.points.every((p) => p[1] > 5), 'and ends in the air');
        assert.ok(branch.wide < one[0].wide);
    });
    assert.notDeepEqual(one[0].points[10], two[0].points[10]);
    assert.deepEqual(boltLines([0, 60, 0], [3, 6, -20], 1), one, 'the same one for everybody');
});

test('the nearer a bolt is to the eyes, the finer its bends, with the same bolt for everybody and few more triangles', () => {
    const [from, to] = [[0, 66, -15], [3, 6, -15]];
    const lines = (eye) => boltLines(from, to, 4, eye);
    const longest = (points, eye) => Math.max(...points.slice(1).map((p, i) => [Math.hypot(...p.map((v, k) => v - points[i][k])),
        Math.hypot(...p.map((v, k) => v - eye[k]))]).filter(([, far]) => far < 20).map(([long]) => long));
    const near = [0, 1.6, 0];
    const plain = boltLines(from, to, 4);
    assert.ok(longest(plain[0].points, near) > 1.5, 'one for no eyes in particular is coarse');
    assert.ok(longest(lines(near)[0].points, near) < 1.1, `${longest(lines(near)[0].points, near)} m`);
    // Every bend of the coarse one is there, whoever looks.
    [near, [40, 1.6, 0], [0, 1.6, 200]].forEach((eye) => lines(eye).forEach(({points, wide}, i) => {
        const all = new Set(points.map((p) => p.join()));
        assert.equal(wide, plain[i].wide);
        assert.ok(plain[i].points.every((p) => all.has(p.join())));
    }));
    assert.deepEqual(lines([0, 1.6, 200]), plain, 'far off nothing is added');
    const count = (all) => all.reduce((sum, {points}) => sum + 2 * (points.length - 1), 0);
    assert.ok(count(lines(near)) - count(plain) <= 300, `${count(lines(near))} against ${count(plain)}`);
    assert.ok(count(lines([3, 6, -9])) - count(plain) <= 300, 'nor from very near');
});

test('one bright stroke with a soft swell after the leader has felt its way down, then an afterglow; no flicker', () => {
    let rises = 0;
    let before = 0;
    let most = 0;
    for (let t = 0; t < 3; t += 1 / 60) {
        const {reach, light} = boltLight(t);
        assert.ok(reach >= 0 && reach <= 1 && light >= 0 && light <= 1);
        assert.ok(reach === 1 || light < 0.35, 'dim while it feels its way');
        assert.ok(light - before < 0.35, `a swell, not a step: ${light - before}`);
        rises += light > 0.5 && before <= 0.5 ? 1 : 0;
        most = Math.max(most, light);
        before = light;
    }
    assert.equal(rises, 1);
    assert.ok(most > 0.95);
    assert.equal(boltLight(3).light, 0);
    assert.ok(timeOf.stroke > 0.2 && timeOf.stroke < 1);
});

test('what was struck glows from the tip down to its foot and fades over seconds; one that stays keeps a weaker glow', () => {
    assert.equal(glowLight(0, false).light, 0);
    const down = [0.1, 0.3, 0.5].map((t) => glowLight(t, false).front);
    assert.ok(down[0] < down[1] && down[1] < down[2]);
    assert.equal(glowLight(0.7, false).front, 1);
    assert.ok(glowLight(3, false).light > 0.15 && glowLight(3, false).light < glowLight(0.7, false).light);
    assert.equal(glowLight(20, false).light, 0);
    assert.ok(glowLight(20, true).light > 0.2 && glowLight(20, true).light < 0.7);
    // Less movement: all of it together, slowly.
    assert.equal(glowLight(0.3, false, true).front, 1);
    assert.ok(glowLight(0.3, false, true).light < 0.2);
    assert.ok(glowLight(2.2, false, true).light > 0.6);
});

const room = (more = {}) => {
    const parent = new THREE.Group();
    const tree = new THREE.Mesh(new THREE.ConeGeometry(1, 6, 8), new THREE.MeshBasicMaterial());
    tree.name = 'tree';
    tree.position.set(10, 3, -50);
    const other = tree.clone();
    other.position.x = 30;
    parent.add(tree, other);
    parent.updateMatrixWorld(true);
    const it = {parent, tree, other, t: 0, reduced: false, claps: [], recorded: [], feet: [[0, 0, 0]]};
    it.s = createStrikes(THREE, {every: [7, 13], first: 6, places: [{id: 'tree', node: 'tree', glow: '#eafcff', stays: true},
        {id: 'plain', at: [-70, 0, -95]}]}, {parent, now: () => it.t, storm: () => false, feet: () => it.feet,
        objectOf: (place) => (place.node === 'tree' ? tree : null), reduced: () => it.reduced, floorAt: () => 0,
        thunder: (far) => it.claps.push([it.t, far]), record: (id) => it.recorded.push(id), hasStruck: () => false, ...more});
    it.run = (seconds) => {
        for (const end = it.t + seconds; it.t < end - 1e-9;) {
            it.t += 0.05;
            it.s.update();
        }
    };
    it.lit = () => {
        const names = [];
        parent.traverse((o) => o.name.startsWith('vrroom-strike') && o.visible && names.push(o.name));
        return [...new Set(names)].sort();
    };
    return it;
};

test('in the room: a bolt to the tip of the tree, its glow and light on the ground; the other tree stays dark', () => {
    const it = room();
    assert.deepEqual(it.lit(), []);
    it.s.strike('tree');
    it.run(0.2);
    assert.deepEqual(it.lit(), ['vrroom-strike-bolt'], 'the leader alone');
    assert.deepEqual(it.recorded, []);
    it.run(0.8);
    assert.deepEqual(it.lit(), ['vrroom-strike-bolt', 'vrroom-strike-glow', 'vrroom-strike-ground']);
    assert.deepEqual(it.recorded, ['tree-Struck'], 'as it strikes');
    const glows = [];
    it.parent.traverse((o) => o.name === 'vrroom-strike-glow' && glows.push(o));
    assert.equal(glows.length, 1);
    assert.equal(glows[0].geometry, it.tree.geometry, 'the tree\'s own form, no second model');
    it.parent.updateMatrixWorld(true);
    assert.deepEqual(glows[0].matrixWorld.elements.map((v) => Math.round(v * 1000)),
        it.tree.matrixWorld.elements.map((v) => Math.round(v * 1000)));
    it.run(20);
    assert.deepEqual(it.lit(), ['vrroom-strike-glow'], 'its glow stays');
    assert.equal(it.claps.length, 1);
    assert.ok(it.claps[0][1] > 50 && it.claps[0][1] < 52);
    it.s.dispose();
    assert.equal(it.parent.children.length, 2);
    assert.equal(it.tree.children.length, 0);
});

test('thunder comes later from further off', () => {
    const it = room();
    it.s.strike('plain');
    it.run(5);
    const [[at, far]] = it.claps;
    assert.ok(Math.abs(far - Math.hypot(70, 95)) < 1);
    assert.ok(Math.abs(at - timeOf.stroke - far / 340) < 0.16, `${at}`);
});

test('less movement: no bolt, the glow alone, and the story goes on', () => {
    const it = room();
    it.reduced = true;
    it.s.strike('tree');
    it.run(1.5);
    assert.deepEqual(it.lit(), ['vrroom-strike-glow', 'vrroom-strike-ground']);
    assert.deepEqual(it.recorded, ['tree-Struck']);
});

test('one that was struck before glows from the start when its glow stays', () => {
    const it = room({hasStruck: (id) => id === 'tree-Struck'});
    it.run(0.1);
    assert.deepEqual(it.lit(), ['vrroom-strike-glow']);
    assert.deepEqual(it.recorded, []);
});

test('its materials are made ready at the start and used again: no shader is built while lightning strikes', () => {
    const ready = [];
    // A shader for a form with normals is another one than for a form without.
    const normals = new Map();
    const it = room({compile: (group) => group.traverse((one) => {
        if (one.isMesh) {
            ready.push(one.material);
            normals.set(one.material, Boolean(one.geometry.getAttribute('normal')));
        }
    })});
    assert.equal(ready.length, 3, 'a bolt, a glow, a light on the ground');
    let dropped = 0;
    ready.forEach((material) => material.addEventListener('dispose', () => dropped++));
    const used = new Set();
    for (const id of ['tree', 'plain', 'tree']) {
        it.s.strike(id);
        for (let k = 0; k < 24; k++) {
            it.run(0.5);
            it.parent.traverse((one) => {
                if (one.name.startsWith('vrroom-strike')) {
                    used.add(one.material);
                    assert.equal(Boolean(one.geometry.getAttribute('normal')), normals.get(one.material), one.name);
                }
            });
        }
    }
    assert.deepEqual([...used].filter((material) => !ready.includes(material)).length, 0);
    assert.equal(dropped, 0);
    it.s.dispose();
    assert.equal(dropped, 3);
});

test('a bolt comes from the clouds: far off it begins above the picture too', () => {
    const it = room();
    it.s.strike('plain');
    it.run(0.2);
    let top = 0;
    it.parent.traverse((one) => {
        if (one.name === 'vrroom-strike-bolt') {
            one.geometry.computeBoundingBox();
            top = one.geometry.boundingBox.max.y;
        }
    });
    assert.ok(top / Math.hypot(70, 95) > 0.8, `${top}`);
});

test('alone, every visit has other strikes; the first of them still goes to the first place', () => {
    const visit = (start) => {
        const sky = stormOf();
        sky.t = start;
        sky.run(100);
        return sky.struck.map(([id, at]) => `${id} ${Math.round((at - start) * 10)}`);
    };
    const [one, two, three] = [visit(1000), visit(1017), visit(1300)];
    assert.deepEqual([one, two, three].map((strikes) => strikes[0].split(' ')[0]), Array(3).fill('first-light'));
    assert.equal(new Set([one, two, three].map((strikes) => strikes.slice(1).join())).size, 3);
});

test('the first one is not lost to a room that is still loading', () => {
    const sky = stormOf();
    sky.run(3);
    // The page stood still for as long as shaders were built.
    sky.t += 8;
    sky.run(1);
    assert.deepEqual(sky.struck.map(([id]) => id), ['first-light']);
    // Its model comes late.
    let there = false;
    const other = stormOf({spotOf: (place) => (there || place.id !== 'first-light' ? place.at : null)});
    other.run(9);
    assert.deepEqual(other.struck, []);
    there = true;
    other.run(0.5);
    assert.deepEqual(other.struck.map(([id]) => id), ['first-light']);
});

test('in a live room somebody whose page stood still for three seconds sees the strike all the same', () => {
    const [ana, ben] = [stormOf({shared: () => true}), stormOf({shared: () => true})];
    [ana, ben].forEach((sky) => {
        sky.t = 1766600000;
        sky.run(1);
    });
    const at = (() => {
        ana.run(40);
        return ana.struck.find(([, when]) => when > 1766600008);
    })();
    ben.run(at[1] - 0.5 - ben.t);
    const before = ben.struck.length;
    ben.t += 3;
    ben.run(0.2);
    assert.deepEqual(ben.struck.slice(before).map(([id]) => id), [at[0]]);
});

test('strikes told by somebody else, however many, keep neither one\'s own story nor the storm waiting', () => {
    const sky = stormOf({shared: () => true}, {every: [7, 13]});
    sky.t = 1000;
    for (let i = 0; i < 1350; i++) {
        sky.d.seen(['far-1', 'far-2'][i % 2]);
    }
    sky.run(0.1);
    sky.d.strike('old-one');
    sky.run(4);
    assert.ok(sky.recorded.includes('old-one-Struck'), 'one\'s own comes next');
    const had = sky.struck.length;
    for (let t = 0; t < 60; t++) {
        for (let i = 0; i < 45; i++) {
            sky.d.seen('far-1');
        }
        sky.run(1);
    }
    assert.ok(sky.recorded.length >= 5, 'the storm goes on');
    assert.ok(sky.struck.length > had);
    sky.run(3);
    const quiet = sky.struck.length;
    sky.run(4);
    assert.ok(sky.struck.length - quiet <= 1, 'nothing is left over of what was told');
});
