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
 * The rods table's driver (REVIEW-rods-readiness-2026-12-15, stage 1): a teacher previewing drives the room when there,
 * whoever has the lowest peer id (a student who rejoins cannot take the table from the kaiako); and the driver holds a
 * seated sender to a seated reach from the head (SEATED_GRAB_REACH), not the standing 4 m from the chest.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chooseDriver} from '../../runtime/builtin/amd/src/live/driver.js';
import {createWorldSync, JOIN_WAIT} from '../../runtime/builtin/amd/src/live/worldsync.js';
import {STALE} from '../../runtime/builtin/amd/src/live/driver.js';

const NOW = 100000;
const view = (self, selfkind, peers, extra = {}) => chooseDriver(Object.assign({self, selfkind, hidden: false, backat: 0,
    peers, now: NOW, joinedat: NOW - 10000}, extra));

test('a teacher previewing drives, whatever the peer ids; every browser agrees', () => {
    const peers = (...ids) => ids.map(([peerid, kind]) => ({peerid, kind, actorsat: NOW - 100}));
    // a and b are students, k (a higher id) is the kaiako previewing.
    assert.equal(view('a', 'attempt', peers(['b', 'attempt'], ['k', 'preview'])), 'k');
    assert.equal(view('b', 'attempt', peers(['a', 'attempt'], ['k', 'preview'])), 'k');
    assert.equal(view('k', 'preview', peers(['a', 'attempt'], ['b', 'attempt'])), 'k');
});

test('the teacher\'s tab gone quiet: the lowest student drives meanwhile', () => {
    assert.equal(view('a', 'attempt', [{peerid: 'k', kind: 'preview', actorsat: NOW - 5000}, {peerid: 'b', kind: 'attempt',
        actorsat: 0}]), 'a');
});

/**
 * A driver browser 'a' with a rod at (1, 1, 3) and a student 'b' whose feet and seat are given.
 *
 * @param {number[]} feet b's feet
 * @param {number[]|null} head b's head when seated, null standing
 * @returns {Object} {w, log}
 */
const driverWith = (feet, head) => {
    const clock = {t: 1e6};
    const body = {key: 'rod', holder: '', carry: true, object: {position: {x: 1, y: 1, z: 3},
        quaternion: {x: 0, y: 0, z: 0, w: 1}}};
    const log = [];
    const physics = {authority: true, setAuthority: () => undefined, get: (k) => (k === 'rod' ? body : null),
        take: (k, who) => {
            body.holder = who;
            log.push(['take', who]);
            return true;
        },
        hold: (k, p) => log.push(['hold', p.map((v) => Math.round(v * 100) / 100)]),
        release: () => undefined, holds: () => (body.holder ? [['rod', body.holder]] : []), setHolds: () => [],
        changes: () => [], apply: () => undefined, state: () => ({plates: {}, fills: {}}), setState: () => undefined};
    const live = {isJoined: () => true, sharesWorld: () => true, selfId: () => 'a', selfKind: () => 'attempt',
        joinedAt: () => clock.t - 60000, peerIdsIn: () => ['b'], unlinkedPeerIdsIn: () => [], peersIn: () => 1,
        peerKind: () => 'attempt', setNotReady: () => undefined, worldDriver: () => 'a', sendWorld: () => undefined};
    const w = createWorldSync({physics, live: () => live, sceneid: () => 'room1', now: () => clock.t,
        whereIs: (p) => (p === 'b' ? feet : null), seatedHead: (p) => (p === 'b' ? head : null)});
    for (let end = clock.t + JOIN_WAIT + STALE + 100; clock.t < end; clock.t += 20) {
        w.update();
    }
    return {w, log};
};

test('seated, a rod 2 m from the head is out of reach for the driver; standing, 4 m from the chest is not', () => {
    // Seated at a table: head at (1, 1.1, 5), the rod 2 m away.
    const seated = driverWith([1, 0, 5], [1, 1.1, 5]);
    seated.w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'rod']]});
    assert.deepEqual(seated.log, [], 'refused: beyond the seated reach');
    // The same place standing: within the 4 m from the chest.
    const standing = driverWith([1, 0, 5], null);
    standing.w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'rod']]});
    assert.deepEqual(standing.log, [['take', 'b']]);
});

test('seated, a held rod is kept within the seated reach of the head', () => {
    const near = driverWith([1, 0, 3.5], [1, 1.1, 3.5]);
    near.w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'rod'], ['hold', 'rod', 1, 1.1, 9, 0, 0, 0, 1]]});
    assert.deepEqual(near.log[0], ['take', 'b']);
    const [, held] = near.log[1];
    const d = Math.hypot(held[0] - 1, held[1] - 1.1, held[2] - 3.5);
    assert.ok(d <= 1.5 + 1e-6, 'held at ' + JSON.stringify(held) + ', ' + d.toFixed(2) + ' m from the head');
});

/**
 * Every browser's view at a moment: the teacher k joined at JOIN (late, after students a and b), had the room's state
 * at READY (not ready before: hidden), and drives from when it says so; a drove until then.
 *
 * @param {Object} o {now, slow: whether every browser's frames are too slow (headless, a weak machine), kdrovesat}
 * @returns {Object} {a, b, k} each browser's chosen driver
 */
const lateTeacher = (o) => {
    const JOIN = 0;
    const READY = 3000;
    const slowsince = o.slow ? 1 : 0;
    const fresh = (at) => (at !== null && at <= o.now ? o.now - 100 : 0);
    const actors = {a: o.kdrovesat !== null && o.now > o.kdrovesat + 2 * STALE ? 0 : o.now - 100, b: 0, k: fresh(o.kdrovesat)};
    const peer = (id, kind) => ({peerid: id, kind, actorsat: actors[id]});
    const ka = o.now >= READY;
    return {
        a: chooseDriver({self: 'a', selfkind: 'attempt', hidden: false, backat: 0, now: o.now, joinedat: -60000, slowsince,
            driving: true, peers: [peer('b', 'attempt'), peer('k', 'preview')]}),
        b: chooseDriver({self: 'b', selfkind: 'attempt', hidden: false, backat: 0, now: o.now, joinedat: -60000, slowsince,
            peers: [peer('a', 'attempt'), peer('k', 'preview')]}),
        k: chooseDriver({self: 'k', selfkind: 'preview', hidden: !ka, backat: READY, now: o.now, joinedat: JOIN, slowsince,
            peers: [peer('a', 'attempt'), peer('b', 'attempt')]}),
    };
};

for (const slow of [false, true]) {
    test(`a teacher joining after the students takes the driving within a few seconds (frames ${slow ? 'slow' : 'fine'})`,
        () => {
            // Before the room's state has come, the teacher follows a, as everyone does.
            assert.deepEqual(lateTeacher({now: 1000, slow, kdrovesat: null}), {a: 'a', b: 'a', k: 'a'});
            // Ready and settled (STALE after the state came): the teacher chooses itself.
            const at = 3000 + STALE;
            assert.equal(lateTeacher({now: at, slow, kdrovesat: null}).k, 'k');
            // Its actors arrive: every browser agrees on the teacher, a stops.
            assert.deepEqual(lateTeacher({now: at + 200, slow, kdrovesat: at}), {a: 'k', b: 'k', k: 'k'});
        });
}
