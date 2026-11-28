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
 * Tests of raised hands and the floor (vrroomruntime_builtin/raisehand, and the hd and qa keys of live/codec): the
 * rule every browser applies for who has the floor, which presenter's record wins, and what travels.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/raisehand.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {floorOf, newerQa} from '../../runtime/builtin/amd/src/raisehand.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';

const here = new Set(['teacher', 'ana', 'ben']);
const isHere = (p) => here.has(p);

test('the floor: named by the presenter, questions open, the hand up, both still in the room', () => {
    const qa = {f: 'ana', q: 0, n: 2, from: 'teacher'};
    assert.equal(floorOf(qa, () => true, isHere), 'ana');
    // Every way it ends: hand lowered, questions closed, nobody named, the person or the presenter gone.
    assert.equal(floorOf(qa, () => false, isHere), null);
    assert.equal(floorOf(Object.assign({}, qa, {q: 1}), () => true, isHere), null);
    assert.equal(floorOf(Object.assign({}, qa, {f: ''}), () => true, isHere), null);
    assert.equal(floorOf(Object.assign({}, qa, {f: 'zoe'}), () => true, isHere), null);
    assert.equal(floorOf(Object.assign({}, qa, {from: 'gone'}), () => true, isHere), null);
    assert.equal(floorOf(null, () => true, isHere), null);
});

test('two presenters: the higher counter wins, then the higher peer id', () => {
    assert.ok(newerQa({n: 3, from: 'a'}, {n: 2, from: 'z'}));
    assert.ok(!newerQa({n: 2, from: 'z'}, {n: 3, from: 'a'}));
    assert.ok(newerQa({n: 3, from: 'b'}, {n: 3, from: 'a'}));
    assert.ok(newerQa({n: 0, from: 'a'}, null));
});

test('a raised hand and a presenter\'s record travel in the state; bad ones are left out', () => {
    const state = (extra) => Object.assign({t: 's', m: '3d', sc: 'scene1', mic: 'off'}, extra);
    const d = decode('state', encode('state', state({hd: true, qa: {f: 'ana', q: 1, n: 7, lo: 'ben'}})));
    assert.equal(d.hd, true);
    assert.deepEqual(d.qa, {f: 'ana', q: 1, n: 7, lo: 'ben'});
    for (const bad of [{f: 'two words', q: 0, n: 1}, {f: '', q: 3, n: 1}, {f: '', q: 0, n: 1.5}, null]) {
        assert.equal('qa' in decode('state', encode('state', state({qa: bad}))), false, JSON.stringify(bad));
    }
    assert.equal('hd' in decode('state', encode('state', state({hd: 'yes'}))), false);
});
