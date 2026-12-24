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
 * Tests of the way of a thing that goes along a line (vrroomruntime_builtin/linecourse).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/linecourse.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {REST, createCourse} from '../../runtime/builtin/amd/src/linecourse.js';

const LINE = {points: [[0, 0, 0], [10, 0, 0], [10, 2, 10], [10, 2, 30]], stops: [{at: 0, name: 'Pier'}, {at: 2, name: 'Rock'},
    {at: 3, name: 'Island'}], speed: 2, goes: 'back'};
const far = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const near = (a, b, by = 1e-6) => assert.ok(far(a, b) < by, `${a} is not ${b}`);

test('it sets off from the point of a stop and arrives at the next, there and back', () => {
    const course = createCourse(LINE);
    assert.deepEqual(course.stops.map((stop) => stop.name), ['Pier', 'Rock', 'Island']);
    [[0, 1], [1, 2], [2, 1], [1, 0]].forEach(([from, to]) => {
        near(course.place(from, to, 0).at, course.stops[from].at);
        const end = course.place(from, to, course.legs(from, to));
        near(end.at, course.stops[to].at);
        assert.equal(end.done, true);
        assert.equal(course.place(from, to, course.legs(from, to) - 0.1).done, false);
    });
    assert.ok(Math.abs(course.legs(0, 1) - course.legs(1, 0)) < 1e-6);
});

test('it goes no faster than it may, sets off and stops gently, and never leaps', () => {
    [Infinity, 1].forEach((most) => {
        const course = createCourse({...LINE, speeds: [null, 4, null, null]}, most);
        const all = course.legs(0, 1);
        let [was, before] = [course.place(0, 1, 0).at, 0];
        let fastest = 0;
        for (let t = 0.05; t <= all; t += 0.05) {
            const {at} = course.place(0, 1, t);
            const v = far(at, was) / 0.05;
            fastest = Math.max(fastest, v);
            assert.ok(Math.abs(v - before) < 0.3, `from ${before} to ${v} m/s at ${t}`);
            [was, before] = [at, v];
        }
        assert.ok(before < 0.3, 'it is slow when it arrives');
        assert.ok(fastest <= Math.min(4, most) + 0.02 && fastest > Math.min(most, 2) - 0.1, String(fastest));
    });
});

test('corners are rounded, and it looks along its way', () => {
    const course = createCourse(LINE);
    const all = course.legs(0, 1);
    let nearest = Infinity;
    for (let t = 0; t <= all; t += 0.02) {
        nearest = Math.min(nearest, far(course.place(0, 1, t).at, [10, 0, 0]));
    }
    assert.ok(nearest > 0.2 && nearest < 1, String(nearest));
    near(course.place(0, 1, 2).ahead, [1, 0, 0]);
    near(course.place(1, 0, all - 2).ahead, [-1, 0, 0]);
});

test('which stop is next: there and back, round, and once', () => {
    const back = createCourse(LINE);
    assert.deepEqual([back.next(0, 1), back.next(1, 1), back.next(2, 1), back.next(1, -1), back.next(0, -1)],
        [{to: 1, way: 1}, {to: 2, way: 1}, {to: 1, way: -1}, {to: 0, way: -1}, {to: 1, way: 1}]);
    assert.equal(createCourse({...LINE, goes: 'once'}).next(2, 1), null);
    const round = createCourse({points: [[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]],
        stops: [{at: 2, name: 'Far'}], goes: 'round'});
    assert.deepEqual([round.next(0), round.next(1)], [{to: 1, way: 1}, {to: 0, way: 1}]);
    // On from the far side to the start: not back the way it came.
    near(round.place(1, 0, round.legs(1, 0) / 2).at, [0, 0, 10], 1);
    // A loop with one stop goes all the way round.
    const alone = createCourse({points: [[0, 0, 0], [10, 0, 0], [10, 0, 10]], goes: 'round'});
    assert.deepEqual(alone.next(0), {to: 0, way: 1});
    assert.ok(alone.legs(0, 0) > 15);
    near(alone.place(0, 0, alone.legs(0, 0)).at, [0, 0, 0]);
});

test('one that goes by itself is where the clock says, for everybody, and rests at each stop', () => {
    const course = createCourse(LINE);
    const there = course.legs(0, 1);
    assert.deepEqual(course.when(0), {stop: 0});
    assert.deepEqual(course.when(REST - 0.01), {stop: 0});
    assert.deepEqual([course.when(REST + 1).from, course.when(REST + 1).to], [0, 1]);
    assert.ok(Math.abs(course.when(REST + 1).seconds - 1) < 1e-9);
    assert.deepEqual(course.when(REST + there + 1), {stop: 1});
    assert.ok(Math.abs(course.period() - 4 * REST - 2 * there - 2 * course.legs(1, 2)) < 1e-9);
    assert.deepEqual(course.when(1000 * course.period() + 1), {stop: 0});
    // Late or early, it doesn't leap: the end of a trip is the start of the next.
    const at = (t) => {
        const now = course.when(t);
        return now.stop === undefined ? course.place(now.from, now.to, now.seconds).at : course.stops[now.stop].at;
    };
    for (let t = 0; t < 2 * course.period(); t += 0.1) {
        assert.ok(far(at(t), at(t + 0.1)) < 0.25, String(t));
    }
});
