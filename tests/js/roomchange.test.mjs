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
 * Changing room in a live room that shares one world (live/worldsync.js with the real driver rule): a browser that
 * drove the room it leaves says so; in the new room it neither drives nor sends anything until that room has loaded,
 * whatever its peer id and however long the load takes; what the authority sent before then does not count; and a
 * roster member whose link never came up stops holding everyone's room entries after LINK_WAIT.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorldSync, unlinkedIn, JOIN_WAIT, LINK_WAIT, FULL_MS} from '../../runtime/builtin/amd/src/live/worldsync.js';
import {chooseDriver, STALE} from '../../runtime/builtin/amd/src/live/driver.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';

/**
 * A stand-in for physics.js with one ball, recording what the authority's messages did to it.
 *
 * @returns {Object}
 */
const fakePhysics = () => {
    const log = [];
    return {
        log: log,
        setAuthority: () => null,
        get: () => null,
        holds: () => [],
        setHolds: (list) => {
            log.push(['holds', list.length]);
            return [];
        },
        changes: (full) => (full ? [['ball', 1, 2, 3, 0, 0, 0, 1, 1]] : []),
        apply: (list) => log.push(['apply', list.length]),
        state: () => ({plates: {}, fills: {}}),
        setState: (s) => log.push(['state', s]),
        release: () => null,
    };
};

/**
 * A stand-in for the live controller with the real driver rule and the others room by room: o {self, rooms: {sceneid:
 * [peer ids]}, actorsat: {peerid: ms}, joinedat, clock}.
 *
 * @param {Object} o
 * @returns {Object}
 */
const fakeLive = (o) => {
    const l = {
        sent: [],
        notready: false,
        backat: 0,
        isJoined: () => true,
        sharesWorld: () => true,
        selfId: () => o.self,
        selfKind: () => 'attempt',
        joinedAt: () => o.joinedat,
        peerIdsIn: (sc) => (o.rooms[sc] || []).slice(),
        unlinkedPeerIdsIn: () => [],
        peersIn: (sc) => (o.rooms[sc] || []).length,
        peerKind: () => 'attempt',
        setNotReady(on) {
            if (l.notready !== !!on) {
                l.notready = !!on;
                l.backat = on ? 0 : o.clock.t;
            }
        },
        worldDriver: (sc) => chooseDriver({self: o.self, hidden: l.notready, backat: l.backat, now: o.clock.t,
            joinedat: o.joinedat, peers: (o.rooms[sc] || []).map((p) => ({peerid: p, actorsat: o.actorsat[p] || 0}))}),
        sendWorld: (message) => l.sent.push(decode('state', encode('state', message))),
    };
    return l;
};

/**
 * Run frames for a while; b, when it drives, keeps saying so.
 *
 * @param {Object} w
 * @param {Object} o
 * @param {number} ms
 * @param {boolean} bdrives
 */
const run = (w, o, ms, bdrives) => {
    for (let end = o.clock.t + ms; o.clock.t < end; o.clock.t += 20) {
        if (bdrives) {
            o.actorsat.b = o.clock.t;
        }
        w.update();
    }
};

/**
 * A browser 'a' that drives room1 alone, and b (a < b) driving room2.
 *
 * @returns {Object} {o, live, physics, w, state}
 */
const setup = () => {
    const clock = {t: 1e6};
    const o = {self: 'a', rooms: {room1: [], room2: ['b']}, actorsat: {b: clock.t}, joinedat: clock.t - 60000,
        clock: clock, scene: 'room1', loaded: true};
    o.live = fakeLive(o);
    const physics = fakePhysics();
    const w = createWorldSync({physics: physics, live: () => o.live, sceneid: () => o.scene, now: () => clock.t,
        whereIs: () => [1, 0, 3], loaded: () => o.loaded});
    run(w, o, 200, true);
    assert.equal(w.isAuthority(), true, 'alone in room1: a drives it');
    return {o: o, live: o.live, physics: physics, w: w};
};

/**
 * Go to room2 as the viewer does: leave (while still in room1), the room changes, enter; the new room loads later.
 *
 * @param {Object} s setup()
 */
const goToRoom2 = (s) => {
    s.w.leaveRoom();
    s.o.scene = 'room2';
    s.o.loaded = false;
    s.o.rooms.room1 = [];
    s.w.enterRoom();
};

test('C1: a driver that changes room says so for the room it leaves, and does not drive the new one while it loads',
    () => {
    const s = setup();
    const before = s.live.sent.length;
    goToRoom2(s);
    const aw = s.live.sent.slice(before);
    assert.deepEqual(aw.map((m) => [m.sc, m.aw]), [['room1', 1]], 'one aw, for the room it drove');
    // Its models (and the physics engine) take a long time: longer than any wait. b drives room2 meanwhile.
    const mark = s.live.sent.length;
    run(s.w, s.o, LINK_WAIT + JOIN_WAIT, true);
    assert.equal(s.w.isAuthority(), false, 'a (the lowest id) does not take room2 over while it loads');
    assert.equal(s.live.notready, true, 'the shared rule passes it over');
    assert.equal(s.live.worldDriver('room2'), 'b');
    // Even with b gone quiet, a still loading does not drive.
    run(s.w, s.o, STALE * 3, false);
    assert.equal(s.w.isAuthority(), false);
    assert.deepEqual(s.live.sent.slice(mark).filter((m) => m.sc === 'room2'), [], 'nothing sent for room2');
    // Loaded at last, it waits for b's snapshot before it may drive.
    s.o.loaded = true;
    run(s.w, s.o, JOIN_WAIT / 2, true);
    assert.equal(s.live.notready, true, 'loaded, but not had the room yet');
    assert.deepEqual(s.live.sent.slice(mark).filter((m) => m.sc === 'room2'), []);
});

test('C1: a browser that did not drive the room it leaves sends no aw', () => {
    const s = setup();
    s.o.rooms.room1 = ['0'];
    s.o.actorsat['0'] = s.o.clock.t;
    s.o.live.worldDriver = () => '0';
    const before = s.live.sent.length;
    goToRoom2(s);
    assert.deepEqual(s.live.sent.slice(before), []);
});

test('C1: a snapshot received before the room has loaded does not count; the next one after it does', () => {
    const s = setup();
    goToRoom2(s);
    run(s.w, s.o, 100, true);
    // b's full snapshot (sent because a came in) arrives while a's room is still loading.
    s.w.receive('b', {t: 'w', sc: 'room2', n: 1, s: {'room:v': 4, 'plate:tub': true}, h: []});
    s.w.receive('b', {t: 'w', sc: 'room2', n: 2, b: [['ball', 5, 1, 5, 0, 0, 0, 1, 0]], f: 1});
    assert.deepEqual(s.physics.log, [], 'nothing applied to a world that is not there');
    run(s.w, s.o, 100, true);
    assert.equal(s.live.notready, true);
    // The load takes longer than the join wait; then the wait starts again, and the snapshot before it is not had.
    run(s.w, s.o, JOIN_WAIT * 2, true);
    s.o.loaded = true;
    run(s.w, s.o, JOIN_WAIT - 200, true);
    assert.equal(s.live.notready, true, 'the snapshot heard while loading does not count');
    // b's next full snapshot (every FULL_MS) is taken whole.
    // Two full snapshots and a margin fit in the wait, so a late or long one still comes before this browser may drive.
    assert.ok(JOIN_WAIT >= 2 * FULL_MS + 500);
    s.w.receive('b', {t: 'w', sc: 'room2', n: 3, s: {'room:v': 4, 'plate:tub': true}, h: []});
    s.w.receive('b', {t: 'w', sc: 'room2', n: 4, b: [['ball', 5, 1, 5, 0, 0, 0, 1, 0]], f: 1});
    s.o.actorsat.b = s.o.clock.t;
    s.w.update();
    assert.equal(s.live.notready, false, 'the room has arrived whole');
    assert.deepEqual(s.physics.log.map((l) => l[0]), ['holds', 'state', 'apply']);
    assert.equal(s.w.version(), 4);
});

test('I1: a roster member whose link never came up stops counting after LINK_WAIT; one in this room with a link down '
    + 'still counts', () => {
    const t = 1e6;
    const peer = {peerid: 'b', connected: false};
    assert.equal(unlinkedIn(peer, null, t - 1000, 'room1', t), true, 'just listed: it may be in this room');
    assert.equal(unlinkedIn(peer, null, t - LINK_WAIT - 1, 'room1', t), false, 'never linked for LINK_WAIT: not waited for');
    assert.equal(unlinkedIn(peer, null, 0, 'room1', t), true, 'first seen not known: counted');
    assert.equal(unlinkedIn(peer, {sc: 'room1'}, t - LINK_WAIT * 10, 'room1', t), true, 'its link went down here');
    assert.equal(unlinkedIn(peer, {sc: 'room2'}, t - 1000, 'room1', t), false, 'in another room');
    assert.equal(unlinkedIn({peerid: 'b', connected: true}, {sc: 'room1'}, t, 'room1', t), false, 'linked');
    assert.equal(unlinkedIn({peerid: 'b'}, null, t - 1000, 'room1', t), true, 'connected, its first state not come');
});
