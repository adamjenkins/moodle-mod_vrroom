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
 * Tests of who drives a live room's shared actors (vrroomruntime_builtin/live/driver): the lowest peer id that is
 * driving now; a driver that leaves or whose tab goes to the background is replaced within STALE ms by the same rule in
 * every browser; and where a patrol carries on for the browser that takes over (characters resumeIndex).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/actordriver.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseDriver, STALE, SLOW_GRACE, INCUMBENT_STALE} from '../../runtime/builtin/amd/src/live/driver.js';
import {resumeIndex} from '../../runtime/builtin/amd/src/characters.js';

const NOW = 100000;
const view = (self, peers, extra = {}) => chooseDriver(Object.assign({self: self, hidden: false, backat: 0, peers: peers,
    now: NOW, joinedat: NOW - 10000}, extra));

test('the lowest peer id that is driving drives, the same in every browser', () => {
    // a drives and sends actors; b and c follow.
    assert.equal(view('a', [{peerid: 'b', actorsat: 0}, {peerid: 'c', actorsat: 0}]), 'a');
    assert.equal(view('b', [{peerid: 'a', actorsat: NOW - 100}, {peerid: 'c', actorsat: 0}]), 'a');
    assert.equal(view('c', [{peerid: 'a', actorsat: NOW - 100}, {peerid: 'b', actorsat: 0}]), 'a');
});

test('the driver leaves mid-walk and nobody else was driving: the next takes over, the others follow it', () => {
    // a has gone. b, the lowest left, drives at once.
    assert.equal(view('b', [{peerid: 'c', actorsat: 0}]), 'b');
    // c has not heard from b yet, so for one pose interval c drives its own copy too...
    assert.equal(view('c', [{peerid: 'b', actorsat: 0}]), 'c');
    // ...and follows b as soon as b's first actors arrive.
    assert.equal(view('c', [{peerid: 'b', actorsat: NOW - 50}]), 'b');
});

test('the driver\'s tab goes to the background: it stops driving, and the others replace it once it is quiet '
    + '(INCUMBENT_STALE ms without a word; at once when it says so)', () => {
    // a's own view: hidden, it does not drive; it follows b (stale or not, nobody else).
    assert.equal(view('a', [{peerid: 'b', actorsat: 0}], {hidden: true}), 'b');
    // b and c: a's last actors are fresh for a moment, and a pause of a's messages up to INCUMBENT_STALE is a stalled
    // frame (take4 round 8), not a driver gone...
    assert.equal(view('b', [{peerid: 'a', actorsat: NOW - STALE + 200}, {peerid: 'c', actorsat: 0}]), 'a');
    assert.equal(view('b', [{peerid: 'a', actorsat: NOW - STALE - 1}, {peerid: 'c', actorsat: 0}]), 'a');
    // ...then a is passed over and b drives; c follows b once b's actors arrive (a hidden tab says so, aw: at once).
    assert.equal(view('b', [{peerid: 'a', actorsat: NOW - INCUMBENT_STALE - 1}, {peerid: 'c', actorsat: 0}]), 'b');
    assert.equal(view('b', [{peerid: 'a', actorsat: 0}, {peerid: 'c', actorsat: 0}]), 'b');
    assert.equal(view('c', [{peerid: 'a', actorsat: NOW - INCUMBENT_STALE - 1}, {peerid: 'b', actorsat: NOW - 50}]), 'b');
    // a comes back: it follows b, which drives now, and does not take the room back by its lower id (a second hand-over,
    // from a world it has only just caught up with: stage 5, 2026-12-15); only once b stops does a drive again.
    assert.equal(view('a', [{peerid: 'b', actorsat: NOW - 50}], {backat: NOW - 200}), 'b');
    assert.equal(view('a', [{peerid: 'b', actorsat: NOW - 50}], {backat: NOW - STALE - 1}), 'b');
    assert.equal(view('a', [{peerid: 'b', actorsat: NOW - INCUMBENT_STALE - 1}], {backat: NOW - STALE - 1}), 'a');
    // Two driving at once (each before it heard the other): the lower id keeps it, the other gives way.
    assert.equal(view('a', [{peerid: 'b', actorsat: NOW - 30}], {driving: true}), 'a');
    assert.equal(view('b', [{peerid: 'a', actorsat: NOW - 30}], {driving: true}), 'a');
});

test('a browser that has just come into the room passes nobody over yet; alone and hidden, nobody drives', () => {
    assert.equal(view('c', [{peerid: 'a', actorsat: 0}], {joinedat: NOW - 200}), 'a');
    assert.equal(view('a', [], {hidden: true}), '');
});

test('a slow browser lets a faster one drive, and drives itself only when nobody does: a room of slow ones never freezes', () => {
    const slow = {slowsince: NOW - 100};
    const longslow = {slowsince: NOW - SLOW_GRACE};
    // a (lowest) has turned slow and said so (aw: its actorsat 0); b is fast and drives; a follows b.
    assert.equal(view('b', [{peerid: 'a', actorsat: 0}]), 'b');
    assert.equal(view('a', [{peerid: 'b', actorsat: NOW - 100}], longslow), 'b');
    // Within the grace, nobody faster driving yet: a does not take the room back.
    assert.equal(view('a', [{peerid: 'b', actorsat: 0}], slow), 'b');
    // Both slow, nobody driving, the grace over: the lowest id drives, the same in both browsers (not both, not none).
    assert.equal(view('a', [{peerid: 'b', actorsat: 0}], longslow), 'a');
    assert.equal(view('b', [{peerid: 'a', actorsat: 0}], longslow), 'a');
    // Then a drives (its updates are fresh): b, slow, keeps following it.
    assert.equal(view('b', [{peerid: 'a', actorsat: NOW - 100}], longslow), 'a');
    // Alone and slow: this browser drives at once (nobody to wait for).
    assert.equal(view('a', [], slow), 'a');
    // A hidden tab never drives, slow or not.
    assert.equal(view('a', [{peerid: 'b', actorsat: 0}], Object.assign({hidden: true}, longslow)), 'b');
});

test('a patrol carries on toward the next point: after the one it stands at, else the one it faces', () => {
    const points = [[-3, 0, 4], [3, 0, 4], [3, 0, 8]];
    assert.equal(resumeIndex(points, [3, 0, 4.1], 0), 2);
    assert.equal(resumeIndex(points, [3, 0, 8], 0), 0);
    // Half way, facing +x (yaw 90): the point at +x.
    assert.equal(resumeIndex(points, [0, 0, 4], 90), 1);
    // Half way, facing -x (yaw -90): the point at -x.
    assert.equal(resumeIndex(points, [0, 0, 4], -90), 0);
});

test('a student driving keeps the room through a pause of its messages of about a second (a stalled frame): the follower '
    + 'with the lower id does not take it, so there are never two drivers', () => {
    // take4 round 8 (2026-12-15, campground cm 1292, take4-stack): on Aiko's page (c2193d) Leo's last driving word was
    // 1003 ms old while he carried the log; she took the room at once, Leo's page gave it up only when her first message
    // came 0.5 s later, and both were the authority meanwhile (VR Companion's b6: two authorities, and a put lost).
    const now = 5e6;
    const aiko = (age) => chooseDriver({self: 'c2193d', selfkind: '', hidden: false, backat: 0, now: now,
        joinedat: now - 20000, slowsince: 0, driving: false,
        peers: [{peerid: 'f80402', kind: '', actorsat: now - age, ready: false}]});
    assert.equal(aiko(1003), 'f80402', 'Leo keeps it after a 1 s pause');
    assert.equal(aiko(2000), 'f80402', 'and after 2 s');
    // Gone quiet for longer (its page closed without a word): the next one takes it.
    assert.equal(aiko(INCUMBENT_STALE + 100), 'c2193d');
    // A driver that says it stopped (aw: actorsat 0) is passed over at once, as before.
    assert.equal(chooseDriver({self: 'c2193d', selfkind: '', hidden: false, backat: 0, now: now, joinedat: now - 20000,
        slowsince: 0, driving: false, peers: [{peerid: 'f80402', kind: '', actorsat: 0, ready: false}]}), 'c2193d');
});
