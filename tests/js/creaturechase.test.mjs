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
 * Tests for creaturechase: who chases a creature, and where it runs.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createChaseWatch, chooseRefuge, creatureInstances, createStallWatch, dropReached, givesWay, passStep, pathLeft,
    TOUCH, SAME_PLACE}
    from '../../runtime/builtin/amd/src/creaturechase.js';

const CAT = [0, 0, 0];

/**
 * Walk someone towards the cat at a speed, sampling every 100 ms.
 *
 * @param {Object} watch A chase watch.
 * @param {number} from Starting distance (m).
 * @param {number} speed m/s.
 * @param {number} ms How long.
 * @param {number} [y] Their floor.
 * @returns {Array|null} the last answer
 */
const approach = (watch, from, speed, ms, y = 0) => {
    let answer = null;
    for (let t = 0; t <= ms; t += 100) {
        answer = watch.see([{id: 'me', pos: [from - speed * t / 1000, y, 0]}], CAT, t);
    }
    return answer;
};

test('walking up quickly is a chase; strolling up is not', () => {
    assert.notEqual(approach(createChaseWatch({chase: 1, flee: 2.5}), 4, 1.5, 1200), null);
    assert.equal(approach(createChaseWatch({chase: 1, flee: 2.5}), 4, 0.6, 1500), null);
});

test('someone on another floor chases nobody', () => {
    assert.equal(approach(createChaseWatch({chase: 1, flee: 2.5}), 4, 1.5, 1200, 2.8), null);
});

test('staying close for more than four seconds is a chase', () => {
    const watch = createChaseWatch({chase: 1, flee: 2.5});
    let answer = null;
    for (let t = 0; t <= 4500; t += 100) {
        answer = watch.see([{id: 'me', pos: [2, 0, 0]}], CAT, t);
        if (t < 4000) {
            assert.equal(answer, null, `not yet at ${t} ms`);
        }
    }
    assert.deepEqual(answer, [2, 0, 0]);
});

test('a refuge whose path passes the chaser is never taken; one alone is taken', () => {
    const chaser = [2, 0, 0];
    const near = {end: [-6, 0, 0], points: [[0, 0, 0], [-6, 0, 0]], length: 6};
    const past = {end: [10, 0, 0], points: [[0, 0, 0], [2, 0, 0.5], [10, 0, 0]], length: 10};
    assert.equal(chooseRefuge([past], chaser, Math.random), null);
    assert.equal(chooseRefuge([near, past], chaser, Math.random), near);
});

test('the nearest refuge is never chosen; the rest about evenly', () => {
    const chaser = [0, 0, 5];
    const at = (x, length) => ({end: [x, 0, -5], points: [[0, 0, 0], [x, 0, -5]], length: length});
    const four = [at(1, 3), at(2, 6), at(3, 9), at(4, 12)];
    const counts = new Map(four.map((c) => [c, 0]));
    let seed = 7;
    const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 3000; i++) {
        const c = chooseRefuge(four, chaser, rnd);
        counts.set(c, counts.get(c) + 1);
    }
    assert.equal(counts.get(four[0]), 0, 'the nearest is dropped');
    four.slice(1).forEach((c) => assert.ok(Math.abs(counts.get(c) - 1000) < 120, `about a third: ${counts.get(c)}`));
    // Five or more: the nearest two are dropped.
    const six = [at(1, 3), at(2, 4), at(3, 9), at(4, 12), at(5, 15), at(6, 18)];
    const seen = new Set();
    for (let i = 0; i < 2000; i++) {
        seen.add(chooseRefuge(six, chaser, rnd));
    }
    assert.ok(!seen.has(six[0]) && !seen.has(six[1]));
    assert.equal(seen.size, 4);
});

test('a room has one cat by default; a teacher may choose 0 to 6, each with its own coat', () => {
    const cat = {name: 'cat', kind: 'cat', coat: 'ginger', home: [0, 0, 0], perches: []};
    assert.deepEqual(creatureInstances([cat], undefined).map((c) => [c.name, c.coat]), [['cat', 'ginger']]);
    assert.deepEqual(creatureInstances([cat], []), []);
    const six = creatureInstances([cat], Array.from({length: 7}, () => ({template: 'cat', coat: 'surprise'})));
    assert.deepEqual(six.map((c) => c.name), ['cat', 'cat-2', 'cat-3', 'cat-4', 'cat-5', 'cat-6']);
    assert.equal(new Set(six.map((c) => c.coat)).size, 6, 'surprise gives six different coats');
    assert.equal(six[0].coat, 'ginger', 'the first keeps the room\'s own coat');
    const chosen = creatureInstances([cat], [{template: 'cat', coat: 'black'}, {template: 'cat'}, {template: 'dog'}]);
    assert.deepEqual(chosen.map((c) => [c.name, c.coat]), [['cat', 'black'], ['cat-2', 'tabby']]);
});

/**
 * Run cats along straight paths with passStep() at 60 frames a second, as creatures.js does (the owner's report
 * 2026-11-29: cats running away kept running into each other). A stalled fleeing cat is sent to its next refuge.
 *
 * @param {Object[]} cats [{pos, path: [[x, y, z]], index, fleeing, refuges?: [[x, y, z]]}]
 * @param {Function} free (p) → whether the floor there is free.
 * @param {number} seconds How long at most.
 * @returns {Object} {arrived: [seconds or null], touching (longest run, s), closest (m), hows (counts)}
 */
const simulate = (cats, free, seconds) => {
    const dt = 1 / 60;
    const speed = 3.5;
    const arrived = cats.map(() => null);
    const hows = {};
    let touching = 0;
    let longest = 0;
    let closest = Infinity;
    cats.forEach((c) => {
        c.stall = createStallWatch();
        c.yaw = 0;
        c.moving = true;
    });
    for (let t = 0; t < seconds; t += dt) {
        cats.forEach((c, k) => {
            if (!c.path.length) {
                c.moving = false;
                return;
            }
            dropReached(c.path, c.pos);
            const others = cats.filter((o) => o !== c).map((o) => ({pos: o.pos, index: o.index, fleeing: o.fleeing,
                moving: o.moving, heading: [-Math.sin(o.yaw), -Math.cos(o.yaw)]}));
            const res = passStep({pos: c.pos, index: c.index, fleeing: c.fleeing}, others, c.path[0], speed * dt, free);
            hows[res.how] = (hows[res.how] || 0) + 1;
            let to = res.to;
            if (res.how === 'go' || res.how === 'follow') {
                // Along the path, through its points.
                let left = Math.hypot(res.to[0] - c.pos[0], res.to[2] - c.pos[2]);
                to = c.pos.slice();
                while (left > 1e-9 && c.path.length) {
                    const n = c.path[0];
                    const d = Math.hypot(n[0] - to[0], n[2] - to[2]);
                    if (d <= left) {
                        to = n.slice();
                        c.path.shift();
                        left -= d;
                    } else {
                        to = [to[0] + (n[0] - to[0]) * left / d, to[1], to[2] + (n[2] - to[2]) * left / d];
                        left = 0;
                    }
                }
            }
            const dx = to[0] - c.pos[0];
            const dz = to[2] - c.pos[2];
            if (Math.hypot(dx, dz) > 1e-6) {
                c.yaw = Math.atan2(-dx, -dz);
            }
            c.pos = to;
            if (free.heightAt) {
                c.pos = [to[0], free.heightAt(to), to[2]];
            }
            if (!c.path.length && arrived[k] === null) {
                arrived[k] = t;
            }
            if (c.path.length && c.stall.see(pathLeft(c.pos, c.path), t * 1000, true)) {
                c.stall.reset();
                const next = (c.refuges || []).shift();
                if (next) {
                    c.path = [next];
                }
            }
        });
        let near = false;
        for (let i = 0; i < cats.length; i++) {
            for (let j = i + 1; j < cats.length; j++) {
                const d = Math.hypot(cats[i].pos[0] - cats[j].pos[0], cats[i].pos[1] - cats[j].pos[1],
                    cats[i].pos[2] - cats[j].pos[2]);
                closest = Math.min(closest, d);
                near = near || d < TOUCH - 0.01;
            }
        }
        touching = near ? touching + dt : 0;
        longest = Math.max(longest, touching);
        if (arrived.every((a) => a !== null)) {
            break;
        }
    }
    return {arrived, touching: longest, closest, hows};
};

const cat = (index, pos, path, fleeing = true, refuges = []) => ({index, pos, path, fleeing, refuges});

test('two cats meeting head-on in a corridor step aside and pass', () => {
    const corridor = (p) => Math.abs(p[2]) <= 0.5 && Math.abs(p[0]) <= 4;
    const r = simulate([cat(0, [-3, 0, 0], [[3, 0, 0]]), cat(1, [3, 0, 0], [[-3, 0, 0]])], corridor, 10);
    // 6 m at 3.5 m/s is 1.7 s: passing costs them under a second each.
    assert.ok(r.arrived.every((a) => a !== null && a < 2.7), JSON.stringify(r));
    assert.ok(r.touching <= 0.25, JSON.stringify(r));
    assert.ok(r.hows.side > 0, 'they stepped aside');
});

test('head-on in a doorway one cat wide: the one that gives way backs out and the other comes through', () => {
    // A wall at x = 0 with an opening 0.4 m wide; open floor either side.
    const room = (p) => Math.abs(p[0]) <= 4 && Math.abs(p[2]) <= 3 && (Math.abs(p[0]) > 0.2 || Math.abs(p[2]) <= 0.2);
    const r = simulate([cat(0, [-1.5, 0, 0], [[0, 0, 0], [3, 0, 0]]), cat(1, [1.5, 0, 0], [[0, 0, 0], [-3, 0, 0]])], room, 10);
    assert.ok(r.arrived.every((a) => a !== null && a < 5), JSON.stringify(r));
    assert.ok(r.touching <= 0.25, JSON.stringify(r));
    assert.ok(givesWay({index: 1, fleeing: true}, {index: 0, fleeing: true}), 'the higher index gives way');
    assert.ok(givesWay({index: 0, fleeing: false}, {index: 1, fleeing: true}), 'a calm cat gives way to a fleeing one');
});

test('two cats fleeing at once never choose the same refuge when another is left', () => {
    const candidates = [[5, 0, 5], [-5, 0, 5], [5, 0, -5], [-5, 0, -5]].map((end, k) => ({end, points: [[0, 0, 0], end],
        length: 7 + k}));
    for (let seed = 0; seed < 200; seed++) {
        let x = seed;
        const rnd = () => {
            x = (x * 9301 + 49297) % 233280;
            return x / 233280;
        };
        const first = chooseRefuge(candidates, [3, 0, 0], rnd);
        const second = chooseRefuge(candidates, [3, 0, 0], rnd, [first.end]);
        assert.ok(Math.hypot(first.end[0] - second.end[0], first.end[2] - second.end[2]) >= SAME_PLACE);
    }
    // With only the taken one left, it is still taken (better than none).
    assert.deepEqual(chooseRefuge(candidates.slice(0, 1), [3, 0, 0], Math.random, [[5, 0, 5]]).end, [5, 0, 5]);
});

test('three cats through one doorway go single file', () => {
    const room = (p) => Math.abs(p[0]) <= 4 && Math.abs(p[2]) <= 3 && (Math.abs(p[0]) > 0.2 || Math.abs(p[2]) <= 0.2);
    const r = simulate([0, 1, 2].map((k) => cat(k, [-2, 0, k - 1], [[-0.4, 0, 0], [0.4, 0, 0], [3, 0, k - 1]])), room, 10);
    assert.ok(r.arrived.every((a) => a !== null && a < 4), JSON.stringify(r));
    assert.ok(r.touching <= 0.25, JSON.stringify(r));
});

test('six cats chased at once each reach a refuge of their own without standing in each other', () => {
    const room = (p) => Math.abs(p[0]) <= 6 && Math.abs(p[2]) <= 6;
    const ends = [[5, 0, 5], [-5, 0, 5], [5, 0, -5], [-5, 0, -5], [0, 0, 5.5], [0, 0, -5.5], [5.5, 0, 0], [-5.5, 0, 0]];
    const candidates = ends.map((end) => ({end, points: [[0, 0, 0], end], length: Math.hypot(end[0], end[2])}));
    let x = 7;
    const rnd = () => {
        x = (x * 9301 + 49297) % 233280;
        return x / 233280;
    };
    const taken = [];
    const cats = [0, 1, 2, 3, 4, 5].map((k) => {
        const pos = [-0.5 + 0.5 * (k % 3), 0, -0.25 + 0.5 * Math.floor(k / 3)];
        const pick = chooseRefuge(candidates, [3, 0, 0.3], rnd, taken);
        taken.push(pick.end);
        return cat(k, pos, [pick.end.slice()], true, ends.filter((e) => !taken.includes(e)));
    });
    const distinct = new Set(taken.map((e) => e.join(',')));
    assert.equal(distinct.size, 6, 'six different refuges');
    const r = simulate(cats, room, 10);
    // The farthest refuge is 6 m away: 1.7 s at a run.
    assert.ok(r.arrived.every((a) => a !== null && a < 4), JSON.stringify(r));
    assert.ok(r.touching <= 0.25, JSON.stringify(r));
});

test('a walk that gets no nearer for half a second is noticed, back and forth too; one that gets on is not', () => {
    const w = createStallWatch();
    assert.equal(w.see(3, 0, true), false);
    assert.equal(w.see(2.99, 300, true), false);
    assert.equal(w.see(2.98, 520, true), true);
    w.reset();
    // Back and forth: it moves all the time but gets no nearer.
    assert.equal(w.see(3, 0, true), false);
    assert.equal(w.see(3.2, 200, true), false);
    assert.equal(w.see(2.97, 400, true), false);
    assert.equal(w.see(3.1, 550, true), true);
    w.reset();
    assert.equal(w.see(3, 0, true), false);
    assert.equal(w.see(2.8, 400, true), false);
    assert.equal(w.see(2.6, 800, true), false);
    assert.equal(w.see(2.6, 900, false), false);
    assert.equal(pathLeft([0, 0, 0], [[3, 0, 4], [3, 0, 6]]), 7);
});

/**
 * A stair flight 0.6 m wide rising 2.8 m over 4 m (z from 2 to -2), with landings 1.5 m wide at either end, as the
 * home kitchen's hall stairs (the owner's report: cats caught on the stairs).
 *
 * @param {number[]} p [x, y, z]
 * @returns {boolean}
 */
const flight = (p) => (Math.abs(p[2]) <= 2 ? Math.abs(p[0]) <= 0.3 : Math.abs(p[0]) <= 0.75 && Math.abs(p[2]) <= 3.5);
flight.heightAt = (p) => Math.max(0, Math.min(2.8, (2 - p[2]) * 0.7));

test('two cats meeting head-on on a 0.6 m stair flight both get where they are going', () => {
    // Each, should it stall, gives up the stair and goes back where it came from, then tries again.
    const up = cat(0, [0, 0, 3], [[0, 0, 2], [0, 2.8, -2], [0, 2.8, -3]], true);
    const down = cat(1, [0, 2.8, -3], [[0, 2.8, -2], [0, 0, 2], [0, 0, 3]], true);
    up.refuges = [[0, 0, 3.2], [0, 2.8, -3]];
    down.refuges = [[0, 2.8, -3.2], [0, 0, 3]];
    const r = simulate([up, down], flight, 15);
    assert.ok(r.arrived.every((a) => a !== null && a < 10), JSON.stringify(r));
    assert.ok(r.touching <= 0.25, JSON.stringify(r));
});

test('three cats up a 0.6 m stair flight together go single file and all get to the top', () => {
    const cats = [0, 1, 2].map((k) => cat(k, [-0.5 + 0.5 * k, 0, 3 + 0.3 * k], [[0, 0, 2], [0, 2.8, -2], [-0.5 + 0.5 * k, 2.8, -3]]));
    const r = simulate(cats, flight, 15);
    assert.ok(r.arrived.every((a) => a !== null && a < 6), JSON.stringify(r));
    assert.ok(r.touching <= 0.25, JSON.stringify(r));
});

test('a scene places animals of its own in any room, each with a coat of its kind', () => {
    const list = creatureInstances(undefined, [{kind: 'dog', position: [1, 0, 2], coat: 'surprise'},
        {kind: 'dog', position: [2, 0, 2]}, {kind: 'parrot', position: [0, 0, 0], perches: [[3, 0, 0]], says: ['Hello']},
        {kind: 'cow', position: [0, 0, 0]}, {kind: 'hen'}, {kind: 'hen', position: [1, 0, 1], coat: 'tabby'}]);
    assert.deepEqual(list.map((c) => [c.name, c.kind, c.coat]), [['dog', 'dog', 'shiba'], ['dog-2', 'dog', 'golden'],
        ['parrot', 'parrot', 'scarlet'], ['hen', 'hen', 'brown']]);
    const parrot = list[2];
    assert.equal(parrot.perches.length, 2, 'a perch where it was put, and the further one');
    assert.deepEqual(parrot.home, parrot.perches[0].at);
    assert.ok(parrot.home[1] > 1, 'it sits on its stand, not on the floor');
    assert.deepEqual(parrot.says, ['Hello']);
});
