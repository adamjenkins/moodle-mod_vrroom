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
 * The moves of rules that wait a few seconds (moves.js).
 *
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/moves.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validate} from '../../runtime/builtin/amd/src/graph.js';
import {createMoves} from '../../runtime/builtin/amd/src/moves.js';

const made = () => {
    const gone = [];
    const timers = new Map();
    let next = 1;
    const moves = createMoves((target) => gone.push(target), {
        set: (fn, ms) => {
            timers.set(next, {fn, ms});
            return next++;
        },
        clear: (id) => timers.delete(id),
    });
    return {moves, gone, timers, ring: () => Array.from(timers.values()).forEach((t) => t.fn())};
};

test('a move without a delay is made at once', () => {
    const {moves, gone, timers} = made();
    moves.ask('croton', undefined);
    assert.deepEqual(gone, ['croton']);
    assert.equal(timers.size, 0);
    assert.equal(moves.waiting(), null);
});

test('a move with a delay waits its seconds, then goes once', () => {
    const {moves, gone, timers, ring} = made();
    moves.ask('croton', 3);
    assert.deepEqual(gone, []);
    assert.equal(moves.waiting(), 'croton');
    assert.equal(Array.from(timers.values())[0].ms, 3000);
    ring();
    assert.deepEqual(gone, ['croton']);
    assert.equal(moves.waiting(), null);
});

test('leaving the room makes the waiting move at once, and only once', () => {
    const {moves, gone, timers} = made();
    moves.ask('croton', 3);
    moves.now();
    moves.now();
    assert.deepEqual(gone, ['croton']);
    assert.equal(timers.size, 0);
});

test('a later move takes the place of the one that waits; a closed view goes nowhere', () => {
    const {moves, gone, timers, ring} = made();
    moves.ask('croton', 3);
    moves.ask('lab', 5);
    assert.equal(timers.size, 1);
    moves.dispose();
    ring();
    assert.deepEqual(gone, []);
});

test('a delay and a size\'s time are 0 to 10 seconds', () => {
    const errors = (action) => validate({schema: 'vrroom-graph/1', objectives: [],
        rules: [{id: 'r', on: {on: 'start'}, actions: [action]}]}).length;
    [0, 2.5, 10].forEach((n) => {
        assert.equal(errors({do: 'teleport', target: 's', delay: n}), 0);
        assert.equal(errors({do: 'scale', object: 'o', value: 1, over: n}), 0);
    });
    [-1, 11, '3', null].forEach((n) => {
        assert.equal(errors({do: 'teleport', target: 's', delay: n}), 1);
        assert.equal(errors({do: 'scale', object: 'o', value: 1, over: n}), 1);
    });
});
