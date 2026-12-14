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
    // The teacher drives (its world fresh); the students do not.
    const peers = (...ids) => ids.map(([peerid, kind]) => ({peerid, kind, actorsat: kind === 'preview' ? NOW - 100 : 0}));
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
 * Three browsers ticking every 100 ms: students a (driving) and b, and the teacher k joining at 0 and ready (the room's
 * state had) at 3 s. A browser that chooses itself sends its world heartbeat every 400 ms (the others' actorsat); the
 * teacher's state says it is ready (rd) from then on. Every browser's frames as given.
 *
 * @param {boolean} slow every browser's frames too slow
 * @returns {Object[]} per tick {now, drivers: the browsers choosing themselves, views}
 */
const simulate = (slow) => {
    const READY = 3000;
    const seen = {a: -100, b: -1e9, k: -1e9};
    const sent = {a: -1e9, b: -1e9, k: -1e9};
    const kinds = {a: 'attempt', b: 'attempt', k: 'preview'};
    const ticks = [];
    for (let now = 0; now <= 9000; now += 100) {
        const views = {};
        for (const self of ['a', 'b', 'k']) {
            const peers = ['a', 'b', 'k'].filter((id) => id !== self).map((id) => ({peerid: id, kind: kinds[id],
                actorsat: seen[id], ready: id === 'k' && now >= READY}));
            const late = self === 'k';
            views[self] = chooseDriver({self, selfkind: kinds[self], hidden: late && now < READY, backat: late ? READY : 0,
                now, joinedat: late ? 0 : -60000, slowsince: slow ? 1 : 0, driving: ticks.length
                    ? ticks[ticks.length - 1].views[self] === self : self === 'a', peers});
        }
        const drivers = Object.keys(views).filter((id) => views[id] === id);
        drivers.forEach((id) => {
            if (now - sent[id] >= 400) {
                sent[id] = now;
                seen[id] = now;
            }
        });
        ticks.push({now, drivers, views});
    }
    return ticks;
};

for (const slow of [false, true]) {
    test(`late teacher: never two drivers at once, and the teacher drives within a few seconds (frames ${slow ? 'slow'
        : 'fine'})`, () => {
        const ticks = simulate(slow);
        const two = ticks.filter((tick) => tick.drivers.length > 1).map((tick) => `${tick.now}: ${tick.drivers}`);
        assert.deepEqual(two, [], 'two drivers at once');
        const settled = ticks.find((tick) => ['a', 'b', 'k'].every((id) => tick.views[id] === 'k'));
        assert.ok(settled && settled.now <= 5000, `everyone on the teacher at ${settled ? settled.now : 'never'} ms`);
        assert.deepEqual(ticks[ticks.length - 1].drivers, ['k']);
    });
}
