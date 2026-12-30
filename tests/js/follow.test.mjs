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
 * Following a person (follow.js): walk GAP metres behind them along their way, face them once they stand still,
 * arrive beside them when too far.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/follow.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFollower, GAP} from '../../runtime/builtin/amd/src/follow.js';

test('a follower walks along the leader\'s way, GAP behind, round the corner rather than through it', () => {
    const f = createFollower();
    // The leader walks 6 m north, then 6 m east; the follower starts at the corner's foot.
    let now = 0;
    let last = null;
    for (let z = 0; z >= -6; z -= 0.5) {
        last = f.step([0, 0, z], [0, 0, 2], now += 100, false) || last;
    }
    for (let x = 0; x <= 6; x += 0.5) {
        last = f.step([x, 0, -6], [0, 0, 2], now += 600, false) || last;
    }
    assert.equal(last.do, 'walk');
    // GAP back from (6, -6) along the way is (3, -6): on the trail's east leg, not on the straight line to the follower.
    assert.ok(Math.abs(last.goal[0] - (6 - GAP)) < 0.5 && Math.abs(last.goal[2] + 6) < 0.01, JSON.stringify(last.goal));
});

test('close behind and the leader still: face them once; far away: arrive beside them', () => {
    const f = createFollower();
    assert.equal(f.step([0, 0, 0], [0, 0, 2], 0, false), null);
    assert.deepEqual(f.step([0, 0, 0], [0, 0, 2], 1500, false), {'do': 'face', at: [0, 0, 0]});
    assert.equal(f.step([0, 0, 0], [0, 0, 2], 3000, false), null, 'once');
    assert.deepEqual(f.step([40, 0, 0], [0, 0, 2], 3100, false), {'do': 'jump', near: [40, 0, 0]});
    assert.equal(f.step(null, [0, 0, 0], 3200, false), null);
});

test('following into another room: only where one could go oneself; a teacher takes one along through any door', async() => {
    const door = (id, to) => ({id: id, kind: 'portal', target: {scene: to}});
    const scenes = [{id: 'hall', interactables: [door('blue', 'lab'), door('red', 'vault'), door('side', 'vault')]},
        {id: 'lab', interactables: [door('back', 'hall')]}, {id: 'vault'}, {id: 'attic'}];
    // Loaded here, so that the other tests run without it.
    const {mayFollowTo} = await import('../../runtime/builtin/amd/src/follow.js');
    const facts = (locked, visited = ['hall'], teacher = false) => ({scenes: scenes, teacher: teacher,
        visited: (id) => visited.includes(id), locked: (id) => locked.includes(id)});
    assert.equal(mayFollowTo('lab', facts([])), true);
    assert.equal(mayFollowTo('lab', facts(['blue'])), false, 'its only door is locked');
    assert.equal(mayFollowTo('vault', facts(['red'])), true, 'another door is open');
    assert.equal(mayFollowTo('vault', facts(['red', 'side'])), false);
    assert.equal(mayFollowTo('lab', facts(['blue'], ['hall', 'lab'])), true, 'they were there before');
    assert.equal(mayFollowTo('lab', facts(['blue'], ['hall'], true)), true, 'a teacher leads');
    assert.equal(mayFollowTo('attic', facts(['blue'])), true, 'no door leads there: a rule does');
    assert.equal(mayFollowTo('nowhere', facts([])), true, 'the way out of the room itself says that there is none');
});

test('following somebody who is two rooms on: an open door behind a locked one is no way in', async() => {
    const {mayFollowTo} = await import('../../runtime/builtin/amd/src/follow.js');
    const door = (id, to) => ({id: id, kind: 'portal', target: {scene: to}});
    const scenes = [{id: 'hall', interactables: [door('red', 'vault')]},
        {id: 'vault', interactables: [door('inner', 'treasure'), door('out', 'hall')]},
        {id: 'treasure', interactables: [door('in', 'vault')]}];
    const to = (scene, locked, visited = ['hall']) => mayFollowTo(scene, {scenes: scenes, teacher: false,
        visited: (id) => visited.includes(id), locked: (id) => locked.includes(id)});
    assert.equal(to('treasure', ['red']), false);
    assert.equal(to('vault', ['red']), false, 'nor by the way back out of the treasure room');
    assert.equal(to('treasure', []), true, 'every door on the way is open: they are only quicker');
    assert.equal(to('treasure', ['inner']), false);
    assert.equal(to('treasure', ['red'], ['hall', 'vault']), true, 'past the red door already');
});
