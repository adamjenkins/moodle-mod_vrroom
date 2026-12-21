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
 * One world for everyone in a live room (live/worldsync.js with the real driver rule, live/driver.js, and the codec's
 * world message): only the authority is believed, a newcomer takes the room before it may drive (whatever its peer
 * id), an away driver is passed over, messages fit the codec and a turn's share, lists in parts arrive whole, holders
 * who leave or go quiet give things back, grabs and holds are within reach, characters and gestures only from their
 * talker, and every message passes the codec.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorldSync, stateKeys, stateFromKeys, dayFromKeys, DAY_EPOCH, chunks, pack, JOIN_WAIT, HOLD_TIMEOUT, FULL_MS, SEND_MS,
    MESSAGES_PER_TURN, MAX_HELD, MOVE_REACH, LOST_GRACE, LINK_WAIT, TALK_LEAVE}
    from '../../runtime/builtin/amd/src/live/worldsync.js';
import {chooseDriver, STALE} from '../../runtime/builtin/amd/src/live/driver.js';
import {afterLostTake, HELP_REACH} from '../../runtime/builtin/amd/src/heavy.js';
import {encode, decode, LIMITS} from '../../runtime/builtin/amd/src/live/codec.js';

/**
 * A stand-in for physics.js: bodies with holders and fills, recording what was done to them.
 *
 * @param {string[]} keys
 * @returns {Object}
 */
const fakePhysics = (keys) => {
    const bodies = new Map(keys.map((k) => [k, {key: k, holder: '', fills: 0, container: {capacity: 1},
        carry: true, object: {position: {x: 1, y: 1, z: 3}, quaternion: {x: 0, y: 0, z: 0, w: 1}}}]));
    const log = [];
    return {
        log: log,
        authority: true,
        setAuthority(on) {
            this.authority = on;
        },
        get: (k) => bodies.get(k) || null,
        take(k, who) {
            const b = bodies.get(k);
            if (!b || (b.holder && b.holder !== who)) {
                return false;
            }
            b.holder = who;
            log.push(['take', k, who]);
            return true;
        },
        hold: (k, p) => log.push(['hold', k, p]),
        release(k, how) {
            bodies.get(k).holder = '';
            log.push(['release', k, how]);
        },
        pour: (k) => {
            log.push(['pour', k]);
            return '';
        },
        setFills: (k, n) => log.push(['fills', k, n]),
        holds: () => Array.from(bodies.values()).filter((b) => b.holder).map((b) => [b.key, b.holder]),
        setHolds(list, self) {
            const lost = [];
            const want = new Map(list.map(([k, h]) => [k, h === self ? 'me' : h]));
            log.push(['holds', list.length]);
            bodies.forEach((b) => {
                const h = want.get(b.key) || '';
                if (b.holder === 'me' && h !== 'me') {
                    lost.push(b.key);
                }
                b.holder = h;
            });
            return lost;
        },
        moved: [],
        changes(full) {
            const out = full ? keys.map((k) => [k, 1, 2, 3, 0, 0, 0, 1, 1]) : this.moved;
            this.moved = [];
            return out;
        },
        apply: (list) => log.push(['apply', list.length]),
        state: () => ({plates: {}, fills: {}}),
        setState: (s) => log.push(['state', s]),
    };
};

/**
 * A stand-in for the live controller with the real driver rule: o {self, others: [peer ids in the room], unlinked:
 * [peer ids listed whose link or state has not arrived], actorsat: {peerid: ms}, kinds, selfkind, joinedat, shares,
 * clock}. Like the controller, back from not ready it follows for a moment only when someone else is listed.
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
        sharesWorld: () => o.shares !== false,
        selfId: () => o.self,
        selfKind: () => o.selfkind || 'attempt',
        joinedAt: () => o.joinedat || 0,
        peerIdsIn: () => o.others.slice(),
        unlinkedPeerIdsIn: () => (o.unlinked || []).slice(),
        peersIn: () => o.others.length,
        peerKind: (peerid) => (o.kinds || {})[peerid] || 'attempt',
        setNotReady(on) {
            if (l.notready !== !!on) {
                l.notready = !!on;
                if (!on) {
                    l.backat = o.others.length || (o.unlinked || []).length ? o.clock.t : 0;
                }
            }
        },
        drove: false,
        // As the controller: whether this browser drove at its last choice goes into the next one (driving).
        worldDriver: () => {
            const driver = chooseDriver({self: o.self, hidden: l.notready, backat: l.backat, now: o.clock.t,
                joinedat: o.joinedat || 0, peers: o.others.map((p) => ({peerid: p, actorsat: (o.actorsat || {})[p] || 0})),
                driving: l.drove});
            l.drove = driver === o.self;
            return driver;
        },
        sendWorld(message) {
            const text = encode('state', message);
            assert.notEqual(text, null, 'the codec takes it: ' + JSON.stringify(message).slice(0, 200));
            assert.ok(text.length <= LIMITS.world);
            l.sent.push(decode('state', text));
        },
    };
    return l;
};

/**
 * Deliver a world message, counting its sender as driving the way the controller does (live/controller onMessage): a
 * world message that is not intents shows its sender drives; aw says it stopped.
 *
 * @param {Object} os the pages' fakeLive options, by peer id
 * @param {Object} ws the pages' world syncs, by peer id
 * @param {string} from
 * @param {string} to
 * @param {Object} m
 * @param {Object} clock
 */
const deliver = (os, ws, from, to, m, clock) => {
    if (m.aw === 1) {
        os[to].actorsat[from] = 0;
    } else if (!m.i) {
        os[to].actorsat[from] = clock.t;
    }
    ws[to].receive(from, m);
};

const sync = (physics, live, clock, more = {}) => createWorldSync(Object.assign({physics: physics, live: () => live,
    sceneid: () => 'room1', now: () => clock.t, whereIs: () => [1, 0, 3]}, more));

/**
 * Run a sync's frames for a while.
 *
 * @param {Object} w
 * @param {Object} clock
 * @param {number} ms
 */
const run = (w, clock, ms) => {
    for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
        w.update();
    }
};

/**
 * Let a sync become ready and drive: the join wait, then the driver rule's moment of following.
 *
 * @param {Object} w
 * @param {Object} clock
 */
const settle = (w, clock) => run(w, clock, JOIN_WAIT + STALE + 100);

test('C1: a newcomer with the lowest peer id takes the room from its driver before it may drive', () => {
    const clock = {t: 1e6};
    // b has driven the room for a minute; a comes in (a < b).
    const o = {self: 'a', others: ['b'], actorsat: {b: clock.t}, joinedat: clock.t, clock: clock};
    const live = fakeLive(o);
    const physics = fakePhysics(['ball']);
    const w = sync(physics, live, clock);
    w.update();
    assert.equal(w.isAuthority(), false, 'new: not the authority');
    assert.equal(live.worldDriver(), 'b', 'and the shared rule names the real driver, not itself');
    w.receive('b', {t: 'w', sc: 'room1', n: 1, f: 1, s: {'room:v': 4, 'plate:tub': true}});
    assert.ok(physics.log.some((l) => l[0] === 'state'), "the driver's snapshot is taken");
    // It may drive later (it has the room), and then sends the room it was given, not a fresh one.
    o.actorsat.b = clock.t + STALE + 10;
    run(w, clock, STALE + 50);
    o.actorsat.b = 0;
    run(w, clock, STALE + 50);
    assert.equal(w.isAuthority(), true);
    assert.equal(w.version(), 4, "the room's version, not a reset to 0");
    // Someone who joins the live room long after their room loaded waits too.
    const o2 = {self: 'a', others: ['b'], actorsat: {b: clock.t}, joinedat: clock.t + 60000, clock: clock};
    const live2 = fakeLive(o2);
    const w2 = sync(fakePhysics(['ball']), live2, clock);
    clock.t += 60000;
    o2.actorsat.b = clock.t;
    assert.equal(w2.isAuthority(), false);
    assert.equal(live2.worldDriver(), 'b');
});

test('C2: a driver that is away (headset off, too slow) is passed over by the shared rule and follows', () => {
    const clock = {t: 1e6};
    const o = {self: 'a', others: ['b'], actorsat: {b: clock.t}, joinedat: clock.t - 60000, clock: clock};
    const live = fakeLive(o);
    const physics = fakePhysics(['ball']);
    const w = sync(physics, live, clock);
    settle(w, clock);
    assert.equal(w.isAuthority(), true, 'a (lowest id) drives');
    w.setAway(true);
    assert.deepEqual(live.sent.at(-1).aw, 1, 'it says so');
    assert.equal(live.notready, true, 'the controller passes it over (it also stops driving the cat)');
    assert.equal(live.worldDriver(), 'b');
    w.receive('b', {t: 'w', sc: 'room1', n: 9, b: [['ball', 5, 1, 5, 0, 0, 0, 1, 0]]});
    assert.ok(physics.log.some((l) => l[0] === 'apply'), 'and it shows what the new driver sends (not frozen)');
});

test('I1 and I5: long ids and many bodies fit the codec, at most a share of messages a turn, everything arrives', () => {
    const clock = {t: 1e6};
    const keys = Array.from({length: 60}, (_, i) => 'g-' + String(i).padStart(8, '0') + '-0849-4aa8-beb9-660d4ecb618e');
    const physics = fakePhysics(keys);
    keys.slice(0, 4).forEach((k, i) => physics.take(k, 'peer-' + 'x'.repeat(30) + i));
    const o = {self: 'a', others: Array.from({length: 4}, (_, i) => 'peer-' + 'x'.repeat(30) + i), clock: clock,
        joinedat: clock.t - 60000};
    const live = fakeLive(o);
    const w = sync(physics, live, clock, {whereIs: () => [1, 0, 3]});
    settle(w, clock);
    assert.equal(w.isAuthority(), true);
    // Turn by turn: never more than the share.
    const turns = [];
    for (let i = 0; i < 6; i++) {
        const before = live.sent.length;
        clock.t += SEND_MS;
        w.update();
        turns.push(live.sent.length - before);
    }
    assert.ok(turns.every((n) => n <= MESSAGES_PER_TURN), JSON.stringify(turns));
    const bodies = new Set(live.sent.flatMap((m) => (m.b || []).map((b) => b[0])));
    assert.equal(bodies.size, 60, 'every body arrived');
    // B: the full snapshot is marked on its last message, the one with its last body.
    const last = live.sent.findIndex((m) => m.f === 1);
    assert.ok(last >= 0 && Array.isArray(live.sent[last].b), 'the full snapshot is marked');
    assert.equal(new Set(live.sent.slice(0, last + 1).flatMap((m) => (m.b || []).map((b) => b[0]))).size, 60,
        'every body before the mark');
    // Holds arrive whole at a follower, even in parts.
    const fclock = {t: clock.t};
    const fo = {self: 'z', others: ['a'], actorsat: {a: fclock.t}, joinedat: fclock.t - 60000, clock: fclock};
    const follower = fakePhysics(keys);
    const f = sync(follower, fakeLive(fo), fclock);
    live.sent.forEach((m) => f.receive('a', m));
    const holds = follower.log.filter((l) => l[0] === 'holds');
    assert.ok(holds.length >= 1 && holds.every((l) => l[1] === 4), JSON.stringify(holds));
    // The packer itself: parts that each fit.
    const parts = pack((list) => JSON.stringify(list).length <= 20, ['aaaa', 'bbbb', 'cccc', 'dddd', 'eeee']);
    assert.deepEqual(parts, [['aaaa', 'bbbb'], ['cccc', 'dddd'], ['eeee']]);
});

test('I2: things held by someone who left are given back; a hold from before this authority times out', () => {
    const clock = {t: 1e6};
    const physics = fakePhysics(['ball', 'crate']);
    physics.take('ball', 'gone');
    physics.take('crate', 'b');
    const o = {self: 'a', others: ['b'], clock: clock, joinedat: clock.t - 60000};
    const w = sync(physics, fakeLive(o), clock);
    settle(w, clock);
    assert.equal(physics.get('ball').holder, '', 'the holder left: back at once');
    assert.equal(physics.get('crate').holder, 'b');
    run(w, clock, HOLD_TIMEOUT + 200);
    assert.equal(physics.get('crate').holder, '', 'b never said where it holds it: dropped');
});

test('I3: grabs within reach and at most two at once; holds kept near the holder; no fill verb', () => {
    const clock = {t: 1e6};
    const physics = fakePhysics(['a1', 'a2', 'a3', 'far']);
    physics.get('far').object.position = {x: 40, y: 1, z: 3};
    const o = {self: 'a', others: ['b'], clock: clock, joinedat: clock.t - 60000};
    const w = sync(physics, fakeLive(o), clock, {whereIs: (p) => (p === 'b' ? [1, 0, 3] : null)});
    settle(w, clock);
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'far'], ['grab', 'a1'], ['grab', 'a2'], ['grab', 'a3']]});
    assert.deepEqual(physics.holds(), [['a1', 'b'], ['a2', 'b']]);
    w.receive('c', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'a3']]});
    assert.equal(physics.get('a3').holder, '', 'someone whose place is not known grabs nothing');
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['hold', 'a1', 900, -999, 3, 0, 0, 0, 1]]});
    const p = physics.log.filter((l) => l[0] === 'hold').at(-1)[2];
    assert.ok(Math.hypot(p[0] - 1, p[1] - 1.2, p[2] - 3) <= MOVE_REACH + 1e-9, JSON.stringify(p));
    assert.equal(MAX_HELD, 2);
    const fill = decode('state', encode('state', {t: 'w', sc: 'room1', n: 3, i: [['fill', 'a1']]}));
    assert.equal(fill.i, undefined, 'the codec no longer has a fill verb');
});

test('M1 and M2: talk only to a character of the room, near it; gestures only from its talker', () => {
    const clock = {t: 1e6};
    const talkers = new Map();
    const characters = {
        knows: (id) => id === 'guide',
        placeOf: () => [2, 0, 3],
        talkerOf: (id) => talkers.get(id) || '',
        setTalker: (id, who, on) => (on ? talkers.set(id, who) : talkers.delete(id)),
        keepTalkers: () => null,
        sharedState: () => [['guide', 0, '']],
        applyShared: () => null,
    };
    const o = {self: 'a', others: ['b', 'c'], clock: clock, joinedat: clock.t - 60000};
    const live = fakeLive(o);
    const w = sync(fakePhysics([]), live, clock, {characters: characters,
        whereIs: (p) => (p === 'b' ? [1, 0, 3] : [30, 0, 3])});
    settle(w, clock);
    w.receive('c', {t: 'w', sc: 'room1', n: 1, i: [['talk', 'guide', 1]]});
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['talk', 'ghost', 1]]});
    assert.equal(talkers.size, 0, 'too far, or no such character');
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['talk', 'guide', 1]]});
    assert.equal(talkers.get('guide'), 'b');
    w.receive('c', {t: 'w', sc: 'room1', n: 2, i: [['set', 'gesture:guide', 'wave-1'], ['set', 'gesture:x', 'wave-2']]});
    w.receive('b', {t: 'w', sc: 'room1', n: 3, i: [['set', 'gesture:guide', 'nod-4']]});
    run(w, clock, SEND_MS + 20);
    const c = live.sent.filter((m) => m.c).map((m) => m.c[0][3]);
    assert.ok(c.includes('nod-4') && !c.includes('wave-1'), JSON.stringify(c));
});

test('a talk intent for a patrolling character reaches setTalker (it stays for its talker; the waiter of cm 1143)', () => {
    const clock = {t: 1e6};
    const talkers = new Map();
    // guide stands; waiter patrols: knows() is the shared facing (standing and sitting only), talkable() any character.
    const characters = {
        knows: (id) => id === 'guide',
        talkable: (id) => id === 'guide' || id === 'waiter',
        placeOf: () => [2, 0, 3],
        talkerOf: (id) => talkers.get(id) || '',
        setTalker: (id, who, on) => (on ? talkers.set(id, who) : talkers.delete(id)),
        keepTalkers: () => null,
        sharedState: () => [['guide', 0, '']],
        applyShared: () => null,
    };
    const o = {self: 'a', others: ['b'], clock: clock, joinedat: clock.t - 60000};
    const w = sync(fakePhysics([]), fakeLive(o), clock, {characters: characters,
        whereIs: (p) => (p === 'b' ? [1, 0, 3] : null)});
    settle(w, clock);
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['talk', 'waiter', 1]]});
    assert.equal(talkers.get('waiter'), 'b');
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['talk', 'waiter', 0]]});
    assert.equal(talkers.has('waiter'), false);
});

test('M3: a thing just taken is not lost to a holds list sent before the grab arrived; later it is', () => {
    const clock = {t: 1e6};
    const physics = fakePhysics(['rod']);
    const lost = [];
    const o = {self: 'b', others: ['a'], actorsat: {a: clock.t}, clock: clock, joinedat: clock.t - 60000};
    const w = sync(physics, fakeLive(o), clock, {onLost: (k, h) => lost.push([k, h])});
    assert.equal(w.take('rod'), true);
    w.receive('a', {t: 'w', sc: 'room1', n: 1, h: []});
    assert.deepEqual(lost, []);
    assert.equal(physics.get('rod').holder, 'me');
    clock.t += LOST_GRACE + 10;
    o.actorsat.a = clock.t;
    w.receive('a', {t: 'w', sc: 'room1', n: 2, h: []});
    assert.deepEqual(lost, [['rod', '']], 'nobody has it: given up, told plainly');
    assert.equal(physics.get('rod').holder, '');
    w.take('rod');
    w.receive('a', {t: 'w', sc: 'room1', n: 3, h: [['rod', 'c']]});
    assert.deepEqual(lost.at(-1), ['rod', 'c']);
});

test('M4 and M8: a new room starts at its own version; a newcomer gets everything at once', () => {
    const clock = {t: 1e6};
    const o = {self: 'a', others: [], clock: clock, joinedat: clock.t - 60000};
    const live = fakeLive(o);
    const resets = [];
    const w = sync(fakePhysics(['ball']), live, clock, {onReset: () => resets.push(1)});
    settle(w, clock);
    w.reset();
    assert.equal(w.version(), 1);
    w.enterRoom();
    assert.equal(w.version(), 0);
    run(w, clock, JOIN_WAIT + FULL_MS / 2);
    const before = live.sent.length;
    o.others.push('b');
    clock.t += SEND_MS;
    w.update();
    assert.ok(live.sent.slice(before).some((m) => m.s), 'a full snapshot starts as soon as someone comes in');
    for (let i = 0; i < 3; i++) {
        clock.t += SEND_MS;
        w.update();
    }
    assert.ok(live.sent.slice(before).some((m) => m.f === 1), 'and is marked complete once its body has gone');
    // A follower's first version is the room's, not a reset.
    const fo = {self: 'z', others: ['a'], actorsat: {a: clock.t}, clock: clock, joinedat: clock.t - 60000};
    const f = sync(fakePhysics(['ball']), fakeLive(fo), clock, {onReset: () => resets.push(2)});
    f.receive('a', {t: 'w', sc: 'room1', n: 1, f: 1, s: {'room:v': 7}});
    assert.deepEqual(resets, [1]);
    f.receive('a', {t: 'w', sc: 'room1', n: 2, s: {'room:v': 8}});
    assert.deepEqual(resets, [1, 2]);
});

test('the first grab wins; intents of others about it are ignored; a reset only from someone previewing', () => {
    const clock = {t: 1e6};
    const physics = fakePhysics(['bucket']);
    const o = {self: 'a', others: ['b', 'c', 't'], kinds: {t: 'preview'}, clock: clock, joinedat: clock.t - 60000};
    const resets = [];
    const w = sync(physics, fakeLive(o), clock, {onReset: () => resets.push(1)});
    settle(w, clock);
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'bucket']]});
    w.receive('c', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'bucket'], ['drop', 'bucket', 0, 0, 0],
        ['hold', 'bucket', 9, 9, 9, 0, 0, 0, 1]]});
    assert.equal(physics.get('bucket').holder, 'b');
    assert.deepEqual(physics.log.filter((l) => l[0] !== 'take'), []);
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['hold', 'bucket', 1, 1, 1, 0, 0, 0, 1], ['pour', 'bucket']]});
    w.receive('b', {t: 'w', sc: 'room1', n: 3, i: [['drop', 'bucket', 0, 2, 0]]});
    assert.deepEqual(physics.log.map((l) => l[0]), ['take', 'hold', 'pour', 'release']);
    w.receive('c', {t: 'w', sc: 'room2', n: 4, i: [['grab', 'bucket']]});
    assert.equal(physics.get('bucket').holder, '', "another room's message is not for this one");
    w.receive('b', {t: 'w', sc: 'room1', n: 5, i: [['reset']]});
    assert.deepEqual(resets, [], 'a student cannot reset the room');
    w.receive('t', {t: 'w', sc: 'room1', n: 1, i: [['reset']]});
    assert.deepEqual(resets, [1]);
});

test('the world message: bounds, types and counts are enforced by the codec', () => {
    const ok = {t: 'w', sc: 'room1', n: 7, b: [['rod#12', 1.23456, 0.5, -2, 0, 0, 0, 1.001, 1]]};
    const back = decode('state', encode('state', ok));
    assert.deepEqual(back.b, [['rod#12', 1.235, 0.5, -2, 0, 0, 0, 1, 1]], 'rounded and normalised');
    const bad = {t: 'w', sc: 'room1', n: 7, b: [['x', NaN, 0, 0, 0, 0, 0, 1, 0], ['y', 1e9, 0, 0, 0, 0, 0, 1, 0],
        ['../z', 0, 0, 0, 0, 0, 0, 1, 0]], i: [['grab'], ['drop', 'a', 99, 0, 0], ['eat', 'a'], ['set', 'nokind', 1],
        ['talk', 'npc', 2]], s: {'plate:x': {}, 'room:v': 1e12}, h: [['a', '<script>']], c: [['npc', 999, '', '']]};
    assert.deepEqual(decode('state', encode('state', bad)), {t: 'w', sc: 'room1', n: 7, h: []});
    assert.equal(decode('state', JSON.stringify({t: 'w', sc: 'room1', n: -1})), null);
    assert.equal(decode('state', 'x'.repeat(LIMITS.world + 1)), null);
    assert.equal(decode('state', JSON.stringify({t: 's', m: '3d', sc: '', mic: 'off', pad: 'x'.repeat(600)})), null);
});

test('M7: the shared state keys go both ways, with no prototype; lists split into chunks', () => {
    const keys = stateKeys({plates: {tub: 1}, fills: {'bucket#2': 1}}, 3);
    assert.deepEqual(keys, {'room:v': 3, 'plate:tub': true, 'fill:bucket#2': 1});
    const back = stateFromKeys(keys);
    assert.deepEqual({...back.plates}, {tub: 1});
    assert.deepEqual({...back.fills}, {'bucket#2': 1});
    assert.equal(back.plates.constructor, undefined, 'a plate called "constructor" is not pressed');
    assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});

test("a piece the room used up is part of the room's shared state, so everyone in a live room sees it gone", () => {
    // Read in the code on 2026-12-14 (DESIGN-shared-state §1): remove_object hid a piece only in the browser whose rules
    // used it; the driver's shared state named plates and fills only, so the others still saw the log in the fire pit.
    const keys = stateKeys({plates: {}, fills: {}, used: {'log#2': 1}}, 1);
    assert.equal(keys['used:log#2'], true, 'the driver says the piece is used up');
    const back = stateFromKeys(keys);
    assert.deepEqual({...(back.used || {})}, {'log#2': 1}, 'and a follower reads it back');
});

test('a live room shares one day: the driver sends where its day counts from, through the codec; others take it', () => {
    const start = DAY_EPOCH + 30000000;
    assert.deepEqual(stateKeys({}, 2, start), {'room:v': 2, 'room:day': 30000000});
    assert.equal(dayFromKeys(stateKeys({}, 2, start)), start);
    // No day cycle, or a second the codec could not carry: nothing sent.
    assert.deepEqual(stateKeys({}, 2, null), {'room:v': 2});
    assert.deepEqual(stateKeys({}, 2, DAY_EPOCH - 5), {'room:v': 2});
    assert.equal(dayFromKeys({'room:v': 2}), null);
    const clock = {t: 1e6};
    const o = {self: 'a', others: ['z'], clock: clock, joinedat: clock.t - 60000};
    const live = fakeLive(o);
    const w = sync(fakePhysics(['log']), live, clock, {dayStart: () => start});
    settle(w, clock);
    const sent = live.sent.filter((m) => m.s && m.s['room:day'] !== undefined);
    assert.ok(sent.length, 'the driver sends its day start');
    // A follower whose own attempt started later takes the room's.
    const taken = [];
    const fo = {self: 'z', others: ['a'], actorsat: {a: clock.t}, clock: clock, joinedat: clock.t - 60000};
    const f = sync(fakePhysics(['log']), fakeLive(fo), clock, {dayStart: () => start + 500, onDayStart: (d) => taken.push(d)});
    f.receive('a', sent[sent.length - 1]);
    assert.deepEqual(taken, [start]);
});

test("a newcomer who drives takes the room's day from those already there, so nobody's sky jumps back", () => {
    // Seen with two browsers on the campground (2026-12-14): the later one (lower peer id) drove at once and sent its own
    // attempt's day, and the sky of the one already there jumped back from night to dusk.
    const start = DAY_EPOCH + 30000000;
    const clock = {t: 1e6};
    // a came in a second ago and drives (a < z); its own attempt's day counts from 500 s later than the room's.
    const o = {self: 'a', others: ['z'], clock: clock, joinedat: clock.t - 1000};
    const live = fakeLive(o);
    let mine = start + 500;
    const w = sync(fakePhysics(['log']), live, clock, {dayStart: () => mine, onDayStart: (d) => {
        mine = d;
    }});
    settle(w, clock);
    assert.equal(w.isAuthority(), true);
    // z has been in the live room for ten minutes, on the room's day.
    const zo = {self: 'z', others: ['a'], actorsat: {a: clock.t}, clock: clock, joinedat: clock.t - 600000};
    const zlive = fakeLive(zo);
    const taken = [];
    let zday = start;
    const f = sync(fakePhysics(['log']), zlive, clock, {dayStart: () => zday, onDayStart: (d) => {
        taken.push(d);
        zday = d;
    }});
    f.receive('a', live.sent.filter((m) => m.s && m.s['room:day'] !== undefined).pop());
    assert.deepEqual(taken, [], "the one already there keeps the room's day");
    const claim = zlive.sent.filter((m) => Array.isArray(m.i)).pop();
    assert.ok(claim, 'and tells the driver its day');
    w.receive('z', claim);
    assert.equal(mine, start, "the driver takes the room's day");
    run(w, clock, 3000);
    const next = live.sent.filter((m) => m.s && m.s['room:day'] !== undefined).pop();
    assert.equal(dayFromKeys(next.s), start, 'and sends it');
    f.receive('a', next);
    assert.equal(zday, start, 'which the one already there keeps');
    // A newcomer who does not drive takes the room's day as before (the test above).
});

test('the built-in mesh carries world messages, so a live room on it shares one world', async() => {
    const {createMeshTransport} = await import('../../runtime/builtin/amd/src/live/mesh.js');
    const mesh = createMeshTransport({}, {});
    assert.equal(mesh.hasFeature('world1'), true);
});

/**
 * A stand-in for characters.js: one character, 'guide', at [2, 0, 3], with the driver's talker record (keepTalkers as
 * the real one: a predicate or a set) and what a follower was told.
 *
 * @param {Array[]} [shared] sharedState()
 * @returns {Object}
 */
const fakeCharacters = (shared = [['guide', 0, '']]) => {
    const talkers = new Map();
    const applied = [];
    return {
        talkers: talkers,
        applied: applied,
        knows: (id) => id === 'guide',
        placeOf: () => [2, 0, 3],
        talkerOf: (id) => talkers.get(id) || '',
        setTalker(id, who, on) {
            if (on && !talkers.has(id)) {
                talkers.set(id, who);
            } else if (!on && talkers.get(id) === who) {
                talkers.delete(id);
            }
        },
        keepTalkers(keep) {
            const stays = typeof keep === 'function' ? keep : (who) => keep.has(who);
            talkers.forEach((who, id) => {
                if (who !== 'me' && !stays(who, id)) {
                    talkers.delete(id);
                }
            });
        },
        sharedState: () => shared,
        applyShared: (list, self) => applied.push([list, self]),
    };
};

test('A: a newcomer keeps waiting while the roster lists someone whose link has not arrived, up to LINK_WAIT', () => {
    const clock = {t: 1e6};
    // b drives the room, but its link to the newcomer a (a < b) takes longer than the join wait.
    const o = {self: 'a', others: [], unlinked: ['b'], joinedat: clock.t, clock: clock};
    const live = fakeLive(o);
    const w = sync(fakePhysics(['ball']), live, clock);
    run(w, clock, JOIN_WAIT + STALE + 500);
    assert.equal(w.isAuthority(), false, 'b may be the driver: a does not drive its fresh room');
    assert.equal(live.notready, true);
    // The link and b's state arrive, then its full snapshot.
    o.unlinked = [];
    o.others = ['b'];
    o.actorsat = {b: clock.t};
    w.receive('b', {t: 'w', sc: 'room1', n: 1, s: {'room:v': 5}, h: []});
    w.update();
    assert.equal(live.notready, true, 'the state alone is not the whole room');
    w.receive('b', {t: 'w', sc: 'room1', n: 2, b: [['ball', 1, 1, 1, 0, 0, 0, 1, 0]], f: 1});
    w.update();
    assert.equal(live.notready, false, 'the room has arrived whole');
    o.actorsat.b = 0;
    run(w, clock, STALE + 100);
    assert.equal(w.isAuthority(), true);
    assert.equal(w.version(), 5, "it drives the room it was given, at the room's version");
    // A link that never comes: the wait ends after LINK_WAIT.
    const o2 = {self: 'a', others: [], unlinked: ['b'], joinedat: clock.t, clock: clock};
    const live2 = fakeLive(o2);
    const w2 = sync(fakePhysics(['ball']), live2, clock);
    run(w2, clock, LINK_WAIT - 100);
    assert.equal(w2.isAuthority(), false);
    run(w2, clock, 200 + STALE + 100);
    assert.equal(w2.isAuthority(), true, 'bounded by the mesh link timeout');
    // Once it has driven this room, someone new in the roster does not make it wait again.
    o2.unlinked = ['c'];
    w2.update();
    assert.equal(w2.isAuthority(), true, 'a browser that drove the room is exempt');
    assert.equal(live2.notready, false);
});

test('B: a newcomer counts the room as had only on the mark of the last message of a full snapshot', () => {
    const clock = {t: 1e6};
    const keys = Array.from({length: 200}, (_, i) => 'g-' + String(i).padStart(8, '0') + '-0849-4aa8-beb9-660d4ecb618e');
    const o = {self: 'a', others: ['z'], clock: clock, joinedat: clock.t - 60000};
    const live = fakeLive(o);
    const w = sync(fakePhysics(keys), live, clock);
    settle(w, clock);
    for (let i = 0; i < 12; i++) {
        clock.t += SEND_MS;
        w.update();
    }
    const last = live.sent.findIndex((m) => m.f === 1);
    assert.ok(last > 2, 'the mark comes after the state, the holds and many bodies');
    const snapshot = live.sent.slice(0, last + 1);
    assert.equal(new Set(snapshot.flatMap((m) => (m.b || []).map((b) => b[0]))).size, 200);
    // The follower: not ready through every message before the mark, ready with it.
    const fclock = {t: clock.t};
    const fo = {self: 'z', others: ['a'], actorsat: {a: fclock.t}, joinedat: fclock.t, clock: fclock};
    const flive = fakeLive(fo);
    const f = sync(fakePhysics(keys), flive, fclock);
    f.update();
    snapshot.slice(0, -1).forEach((m) => {
        f.receive('a', m);
        f.update();
        assert.equal(flive.notready, true);
    });
    f.receive('a', snapshot.at(-1));
    f.update();
    assert.equal(flive.notready, false);
    // A mark heard without the state before it (the tail of a snapshot begun before this browser could hear it).
    const g = fakeLive(Object.assign({}, fo, {self: 'y'}));
    const gs = sync(fakePhysics(keys), g, fclock);
    gs.update();
    gs.receive('a', snapshot.at(-1));
    gs.update();
    assert.equal(g.notready, true);
});

test('C: a live room with characters and no physical things shares whom they face', () => {
    const clock = {t: 1e6};
    const o = {self: 'a', others: ['z'], clock: clock, joinedat: clock.t - 60000};
    const live = fakeLive(o);
    // No physics at all (a room without physical things), and the driver's characters face it.
    const w = sync(null, live, clock, {characters: fakeCharacters([['guide', 30, 'me']])});
    settle(w, clock);
    assert.equal(w.isAuthority(), true);
    for (let i = 0; i < 4; i++) {
        clock.t += SEND_MS;
        w.update();
    }
    const c = live.sent.filter((m) => m.c);
    assert.ok(c.length >= 1, 'the driver sends the characters');
    assert.deepEqual(c[0].c, [['guide', 30, 'a', '']], "'me' goes out as the driver's peer id");
    assert.ok(live.sent.some((m) => m.f === 1), 'its full snapshot is complete with no bodies');
    // The follower (with a physics that has no bodies loaded) takes it, and is ready after it.
    const fclock = {t: clock.t};
    const fo = {self: 'z', others: ['a'], actorsat: {a: fclock.t}, joinedat: fclock.t, clock: fclock};
    const flive = fakeLive(fo);
    const characters = fakeCharacters();
    const f = sync(fakePhysics([]), flive, fclock, {characters: characters});
    f.update();
    live.sent.forEach((m) => f.receive('a', m));
    f.update();
    assert.deepEqual(characters.applied[0], [[['guide', 30, 'a', '']], 'z']);
    assert.equal(flive.notready, false);
});

test('D: a holder whose link is down keeps the thing for HOLD_TIMEOUT; one in another room gives it back at once', () => {
    const clock = {t: 1e6};
    const physics = fakePhysics(['ball', 'crate']);
    const o = {self: 'a', others: ['b', 'c'], clock: clock, joinedat: clock.t - 60000};
    const w = sync(physics, fakeLive(o), clock);
    settle(w, clock);
    assert.equal(w.isAuthority(), true);
    // c's link goes down for a moment while it holds the crate; the ball's holder is in another room.
    physics.take('crate', 'c');
    physics.take('ball', 'elsewhere');
    o.others = ['b'];
    o.unlinked = ['c'];
    clock.t += SEND_MS;
    w.update();
    assert.equal(physics.get('ball').holder, '', 'in another room (not listed here): back at once');
    assert.equal(physics.get('crate').holder, 'c', 'a link down for a moment: kept');
    run(w, clock, HOLD_TIMEOUT + 200);
    assert.equal(physics.get('crate').holder, '', 'still silent after HOLD_TIMEOUT: dropped');
});

test('F: a talker says so again when the authority changes, and a new authority takes its own talk', () => {
    const clock = {t: 1e6};
    const o = {self: 'z', others: ['a', 'b'], actorsat: {a: clock.t, b: clock.t}, clock: clock, joinedat: clock.t - 60000};
    const live = fakeLive(o);
    const characters = fakeCharacters();
    const w = sync(fakePhysics([]), live, clock, {characters: characters});
    w.update();
    w.talk('guide', true);
    const talks = () => live.sent.filter((m) => (m.i || []).some((i) => i[0] === 'talk' && i[1] === 'guide' && i[2] === 1));
    assert.equal(talks().length, 1);
    clock.t += 100;
    o.actorsat.b = clock.t;
    w.update();
    assert.equal(talks().length, 1, 'same authority: not again at once');
    // a goes quiet: b is the authority now, and is told.
    clock.t += STALE + 10;
    o.actorsat.b = clock.t;
    assert.equal(live.worldDriver(), 'b');
    w.update();
    assert.equal(talks().length, 2);
    // This browser itself takes over: its own talk is the record's.
    o.others = [];
    o.unlinked = [];
    run(w, clock, STALE + 100);
    assert.equal(w.isAuthority(), true);
    assert.equal(characters.talkerOf('guide'), 'me');
});

test('01 M2: a talker who walks away or leaves loses the character; one whose link is down keeps it', () => {
    const clock = {t: 1e6};
    const characters = fakeCharacters();
    let bfeet = [1, 0, 3];
    const o = {self: 'a', others: ['b'], unlinked: [], clock: clock, joinedat: clock.t - 60000};
    const w = sync(fakePhysics([]), fakeLive(o), clock, {characters: characters, whereIs: (p) => (p === 'b' ? bfeet : null)});
    settle(w, clock);
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['talk', 'guide', 1]]});
    assert.equal(characters.talkerOf('guide'), 'b');
    // Within TALK_LEAVE: kept.
    bfeet = [2 + TALK_LEAVE - 0.5, 0, 3];
    clock.t += SEND_MS;
    w.update();
    assert.equal(characters.talkerOf('guide'), 'b');
    // Walked away: lost.
    bfeet = [2 + TALK_LEAVE + 1, 0, 3];
    clock.t += SEND_MS;
    w.update();
    assert.equal(characters.talkerOf('guide'), '');
    // Back near, talking again; the link drops for a moment: kept; gone from the roster: lost.
    bfeet = [1, 0, 3];
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['talk', 'guide', 1]]});
    o.others = [];
    o.unlinked = ['b'];
    clock.t += SEND_MS;
    w.update();
    assert.equal(characters.talkerOf('guide'), 'b');
    o.unlinked = [];
    clock.t += SEND_MS;
    w.update();
    assert.equal(characters.talkerOf('guide'), '');
});

test('a gesture is sent once: not again in the next change, nor in a full snapshot for a late joiner', () => {
    const clock = {t: 1e6};
    const characters = fakeCharacters();
    const o = {self: 'a', others: ['b'], clock: clock, joinedat: clock.t - 60000};
    const live = fakeLive(o);
    const w = sync(fakePhysics([]), live, clock, {characters: characters, whereIs: () => [1, 0, 3]});
    settle(w, clock);
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['talk', 'guide', 1]]});
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['set', 'gesture:guide', 'nod-4']]});
    run(w, clock, FULL_MS * 2);
    const nods = live.sent.filter((m) => (m.c || []).some((c) => c[3] === 'nod-4'));
    assert.equal(nods.length, 1, JSON.stringify(live.sent.filter((m) => m.c)));
    assert.ok(live.sent.filter((m) => m.c).at(-1).c.every((c) => c[3] === ''));
});

test('G: alone in the live room, a visitor drives its room at once', () => {
    const clock = {t: 1e6};
    const o = {self: 'z', others: [], unlinked: [], clock: clock, joinedat: clock.t};
    const live = fakeLive(o);
    const w = sync(fakePhysics(['ball']), live, clock);
    w.enterRoom();
    w.update();
    assert.equal(w.isAuthority(), true, 'no join wait');
    assert.equal(live.notready, false);
    assert.equal(live.worldDriver(), 'z', 'and no moment of following');
});

test('I5: the mesh takes world messages and ordinary states in their own shares, above what a driver sends', async() => {
    const {Link, MAX_WORLD_PER_SECOND, MAX_PLAIN_STATE_PER_SECOND} =
        await import('../../runtime/builtin/amd/src/live/mesh.js');
    const link = {worldtimes: [], plaintimes: []};
    const accept = (now, world) => Link.prototype.acceptKind.call(link, now, world);
    let worlds = 0;
    for (let i = 0; i < 100; i++) {
        worlds += accept(1000 + i, true) ? 1 : 0;
    }
    assert.equal(worlds, MAX_WORLD_PER_SECOND, 'a flood of world messages is cut at its share');
    let plain = 0;
    for (let i = 0; i < 100; i++) {
        plain += accept(1100 + i, false) ? 1 : 0;
    }
    assert.equal(plain, MAX_PLAIN_STATE_PER_SECOND, 'ordinary states still get theirs');
    assert.equal(accept(2100, true), true, 'a second later the share is back');
    // A driver stays under both the mesh's share and a companion's sustained 30 a second.
    assert.ok(MESSAGES_PER_TURN * 1000 / SEND_MS < Math.min(MAX_WORLD_PER_SECOND, 30));
});

test('two learners grab the same heavy log 0.5 s apart: one holds it, the other helps at the other grip', () => {
    const clock = {t: 1e6};
    // a drives the room (in it longer); b came later. Both pages hold the log for two (physics.needs 2).
    const pa = fakePhysics(['log']);
    const pb = fakePhysics(['log']);
    const oa = {self: 'a', others: ['b'], actorsat: {b: clock.t}, clock: clock, joinedat: clock.t - 120000};
    const ob = {self: 'b', others: ['a'], actorsat: {a: clock.t}, clock: clock, joinedat: clock.t - 60000};
    const la = fakeLive(oa);
    const lb = fakeLive(ob);
    const lostb = [];
    const losta = [];
    const wa = sync(pa, la, clock, {onLost: (k, h) => losta.push([k, h])});
    const wb = sync(pb, lb, clock, {onLost: (k, h) => lostb.push([k, h])});
    // Each frame: both run, and what each sent reaches the other.
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            wa.update();
            wb.update();
            // A sender counts as driving as the controller counts it (deliver()).
            la.sent.splice(0).forEach((m) => deliver({b: ob}, {b: wb}, 'a', 'b', m, clock));
            lb.sent.splice(0).forEach((m) => deliver({a: oa}, {a: wa}, 'b', 'a', m, clock));
        }
    };
    frames(JOIN_WAIT + STALE + 200);
    assert.equal(wa.isAuthority(), true);
    // a grabs it; 0.5 s later b grabs it too, before a's word has reached b's page.
    assert.equal(wa.take('log'), true);
    clock.t += 500;
    pb.get('log').holder = '';
    assert.equal(wb.take('log'), true, 'b\'s page has not heard yet: its take goes ahead');
    frames(HOLD_TIMEOUT + 1000);
    // One holder: a's.
    assert.equal(pa.get('log').holder, 'me');
    assert.deepEqual(losta, []);
    assert.equal(pb.get('log').holder, 'a');
    assert.deepEqual(lostb, [['log', 'a']], 'b is told a has it');
    // b, still beside it, becomes the helper (the viewer's onLost: afterLostTake), not "Leo has it".
    assert.equal(afterLostTake({needs: 2, live: true, holder: 'a', distance: 1}), 'help');
    // Out of reach, or a piece for one, or alone: simply lost.
    assert.equal(afterLostTake({needs: 2, live: true, holder: 'a', distance: HELP_REACH + 1}), 'lost');
    assert.equal(afterLostTake({needs: 1, live: true, holder: 'a', distance: 1}), 'lost');
    assert.equal(afterLostTake({needs: 2, live: false, holder: 'a', distance: 1}), 'lost');
    assert.equal(afterLostTake({needs: 2, live: true, holder: '', distance: 1}), 'lost', 'nobody has it: not a helper');
});

test('three in the room, the driver watching: two grab the same heavy log in the same moment; one holds it', () => {
    const clock = {t: 1e6};
    const ids = ['a', 'b', 'c'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    const lost = {a: [], b: [], c: []};
    ids.forEach((id, i) => {
        os[id] = {self: id, others: ids.filter((x) => x !== id), actorsat: {}, clock: clock, joinedat: clock.t - 100000 + i * 1000};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log']);
        ws[id] = sync(ps[id], ls[id], clock, {onLost: (k, h) => lost[id].push([k, h])});
    });
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ids.forEach((id) => ws[id].update());
            ids.forEach((id) => ls[id].sent.splice(0).forEach((m) => ids.filter((x) => x !== id)
                .forEach((to) => deliver(os, ws, id, to, m, clock))));
        }
    };
    frames(JOIN_WAIT + STALE + 200);
    assert.equal(ws.a.isAuthority(), true, 'a (in longest) drives');
    // b and c grab it in the same frame.
    assert.equal(ws.b.take('log'), true);
    assert.equal(ws.c.take('log'), true);
    frames(HOLD_TIMEOUT + 2000);
    const holders = ids.map((id) => [id, ps[id].get('log').holder]);
    const mine = holders.filter(([, h]) => h === 'me').map(([id]) => id);
    assert.equal(mine.length, 1, 'exactly one holds it: ' + JSON.stringify(holders) + ' lost ' + JSON.stringify(lost));
    const loser = mine[0] === 'b' ? 'c' : 'b';
    assert.deepEqual(lost[loser], [['log', mine[0]]], 'the other is told who has it');
    assert.equal(ps.a.get('log').holder, mine[0], 'the driver agrees');
});

test('three in the room, the driver watching: a holder who keeps still keeps what they hold past HOLD_TIMEOUT', () => {
    // The settle walk (2026-12-15): a held heavy log that did not move vanished about 2 s after the take; the Overseer:
    // a one-person hold kept still (a rod held over the table) must not vanish either. worldsync does not know a piece
    // is heavy: the same hold, kept still, three times HOLD_TIMEOUT.
    const clock = {t: 1e6};
    const ids = ['a', 'b', 'c'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    const lost = {a: [], b: [], c: []};
    ids.forEach((id, i) => {
        os[id] = {self: id, others: ids.filter((x) => x !== id), actorsat: {}, clock: clock, joinedat: clock.t - 100000 + i * 1000};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log', 'rod']);
        ws[id] = sync(ps[id], ls[id], clock, {onLost: (k, h) => lost[id].push([k, h])});
    });
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ids.forEach((id) => ws[id].update());
            ids.forEach((id) => ls[id].sent.splice(0).forEach((m) => ids.filter((x) => x !== id)
                .forEach((to) => deliver(os, ws, id, to, m, clock))));
        }
    };
    frames(JOIN_WAIT + STALE + 200);
    assert.equal(ws.a.isAuthority(), true, 'a (in longest) drives');
    assert.equal(ws.b.take('log'), true);
    assert.equal(ws.c.take('rod'), true);
    frames(HOLD_TIMEOUT * 3);
    assert.equal(ps.a.get('log').holder, 'b', 'the driver still has b holding the log');
    assert.equal(ps.a.get('rod').holder, 'c', 'the driver still has c holding the rod');
    assert.equal(ps.b.get('log').holder, 'me');
    assert.equal(ps.c.get('rod').holder, 'me');
    assert.deepEqual([lost.b, lost.c], [[], []]);
});

test('a grab whose message is lost on the way is sent again: the driver ends up with the taker holding it', () => {
    // A grab went once (worldsync take()); lost on the way (a receiver over its share of the second drops it, live/mesh
    // MAX_WORLD_PER_SECOND), the taker kept the piece LOST_GRACE ms, then lost it without a word: the helper's hands
    // came off with it (settle walk, 2026-12-15, 3 of 8 rounds). Until the driver's holds name it, the taker says so again.
    const clock = {t: 1e6};
    const ids = ['a', 'b'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    const lost = {a: [], b: []};
    ids.forEach((id, i) => {
        os[id] = {self: id, others: ids.filter((x) => x !== id), actorsat: {}, clock: clock, joinedat: clock.t - 100000 + i * 1000};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log']);
        ws[id] = sync(ps[id], ls[id], clock, {onLost: (k, h) => lost[id].push([k, h])});
    });
    let droppedgrab = false;
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ids.forEach((id) => ws[id].update());
            ids.forEach((id) => ls[id].sent.splice(0).forEach((m) => {
                if (id === 'b' && !droppedgrab && Array.isArray(m.i) && m.i.some((x) => x[0] === 'grab')) {
                    droppedgrab = true;
                    return;
                }
                ids.filter((x) => x !== id).forEach((to) => deliver(os, ws, id, to, m, clock));
            }));
        }
    };
    frames(JOIN_WAIT + STALE + 200);
    assert.equal(ws.a.isAuthority(), true);
    assert.equal(ws.b.take('log'), true);
    frames(LOST_GRACE + HOLD_TIMEOUT + 1000);
    assert.ok(droppedgrab, 'the first grab was lost on the way');
    assert.equal(ps.a.get('log').holder, 'b', 'the driver has b holding it');
    assert.equal(ps.b.get('log').holder, 'me', 'b still holds it');
    assert.deepEqual(lost.b, [], 'b never lost it');
});

/**
 * Two in a room, a driving and b holding the log: a's frames run all along; b's frames stop for stallms (a frame
 * stall, a quick tab switch) while b's keep-alive timer (keepAlive(), every 500 ms from the viewer) runs unless
 * silent; then b's frames run again for a moment.
 *
 * @param {number} stallms
 * @param {boolean} silent b sends nothing at all meanwhile (gone)
 * @returns {Object} {driver: who the driver has holding it, b: b's own holder}
 */
const stalled = (stallms, silent) => {
    const clock = {t: 1e6};
    const ids = ['a', 'b'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    ids.forEach((id, i) => {
        os[id] = {self: id, others: ids.filter((x) => x !== id), actorsat: {}, clock: clock, joinedat: clock.t - 100000 + i * 1000};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log']);
        ws[id] = sync(ps[id], ls[id], clock);
    });
    const frames = (ms, bruns) => {
        let tick = 0;
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ws.a.update();
            if (bruns) {
                ws.b.update();
            } else if (!silent && (tick += 20) >= 500 && typeof ws.b.keepAlive === 'function') {
                tick = 0;
                ws.b.keepAlive();
            }
            ids.forEach((id) => ls[id].sent.splice(0).forEach((m) => ids.filter((x) => x !== id)
                .forEach((to) => deliver(os, ws, id, to, m, clock))));
        }
    };
    frames(JOIN_WAIT + STALE + 200, true);
    assert.equal(ws.b.take('log'), true);
    frames(500, true);
    assert.equal(ps.a.get('log').holder, 'b');
    frames(stallms, false);
    const driver = ps.a.get('log').holder;
    frames(300, true);
    return {driver: driver, b: ps.b.get('log').holder};
};

test('a holder whose frames stop for 3 s (a stall, a quick tab switch) keeps what they hold: the keep-alive timer', () => {
    // The settle walk (2026-12-15, round 7): the driver heard no holds from a carrier for 2 s and took the log away;
    // the Overseer: a frame stall or a quick tab switch must not take a carried piece away.
    assert.deepEqual(stalled(3000, false), {driver: 'b', b: 'me'});
});

test('a holder silent for 6 s (gone, a tab left long) loses what they held, so others are not blocked', () => {
    assert.equal(stalled(6000, true).driver, '');
});

/**
 * Two pages: b in the room and driving, a (a lower id) joining joinat ms later; b takes the log takeat ms after a joined
 * and walks off with it. Peers count as driving only as the controller counts them (their world messages arrive).
 *
 * @param {number} takeat
 * @returns {Object} {flips: {a, b} after the take, drivers: what each page names, holders: {a, b}, holdsAtDriver}
 */
const joinAndTake = (takeat) => {
    const clock = {t: 1e6};
    const ids = ['b', 'a'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    ids.forEach((id) => {
        os[id] = {self: id, others: [], actorsat: {}, clock: clock, joinedat: clock.t};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log']);
        ws[id] = sync(ps[id], ls[id], clock);
    });
    const here = new Set(['b']);
    const flips = {a: [], b: []};
    const was = {a: null, b: null};
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ids.filter((id) => here.has(id)).forEach((id) => {
                ws[id].update();
                const now = ws[id].isAuthority();
                if (was[id] !== null && now !== was[id]) {
                    flips[id].push(now);
                }
                was[id] = now;
            });
            ids.filter((id) => here.has(id)).forEach((id) => ls[id].sent.splice(0).forEach((m) => ids
                .filter((x) => x !== id && here.has(x)).forEach((to) => {
                    if (m.aw === 1) {
                        os[to].actorsat[id] = 0;
                    } else if (!m.i) {
                        os[to].actorsat[id] = clock.t;
                    }
                    ws[to].receive(id, m);
                })));
        }
    };
    frames(3000);
    // a joins: both list each other.
    here.add('a');
    os.a.joinedat = clock.t;
    os.a.others = ['b'];
    os.b.others = ['a'];
    frames(takeat);
    const took = ws.b.take('log');
    const before = {a: flips.a.length, b: flips.b.length};
    frames(500);
    for (let k = 0; k < 20; k++) {
        ps.b.get('log').object.position.x += 0.1;
        frames(100);
    }
    frames(LOST_GRACE + HOLD_TIMEOUT);
    const drivers = {a: ls.a.worldDriver(), b: ls.b.worldDriver()};
    const driver = drivers.a;
    return {took: took, flips: {a: flips.a.slice(before.a), b: flips.b.slice(before.b)}, drivers: drivers,
        holders: {a: ps.a.get('log').holder, b: ps.b.get('log').holder},
        heard: driver === 'a' ? ps.a.log.filter((e) => e[0] === 'hold').length : -1};
};

test('a page joins while another drives: wherever in the join a take falls, the room keeps one driver and its holder', () => {
    // Stage 5 (VR Companion, 2026-12-15, campground cm 1292, 2 of 3 runs): soon after both joined, each page's authority
    // flipped; the page that ended up driving had the log still on the woodpile, so the carrier's log snapped back.
    const bad = [];
    for (let takeat = 0; takeat <= JOIN_WAIT + 2000; takeat += 100) {
        const r = joinAndTake(takeat);
        const ok = r.took && r.drivers.a === r.drivers.b && !r.flips.a.length && !r.flips.b.length
            && r.holders.b === 'me' && r.holders.a === 'b';
        if (!ok) {
            bad.push(Object.assign({takeat: takeat}, r));
        }
    }
    assert.equal(JSON.stringify(bad.slice(0, 2)), '[]', bad.length + ' of the take moments went wrong');
});

test('a driver that gives the room up while carrying keeps what it carries: the new driver is told by its grabs', () => {
    // b drives and carries the log; a, whose id is lower, drove too, not having heard b (a late link); once they hear
    // each other the lower id keeps the room. a's world never had b's hold: b says it again (grabs with its holds).
    const clock = {t: 1e6};
    const ids = ['b', 'a'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    const lost = {a: [], b: []};
    ids.forEach((id) => {
        os[id] = {self: id, others: ids.filter((x) => x !== id), actorsat: {}, clock: clock, joinedat: clock.t - 100000};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log']);
        ws[id] = sync(ps[id], ls[id], clock, {onLost: (k, h) => lost[id].push([k, h])});
    });
    let linked = false;
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ids.forEach((id) => ws[id].update());
            ids.forEach((id) => ls[id].sent.splice(0).forEach((m) => {
                if (linked) {
                    ids.filter((x) => x !== id).forEach((to) => deliver(os, ws, id, to, m, clock));
                }
            }));
        }
    };
    frames(JOIN_WAIT + LINK_WAIT + 500);
    assert.equal(ws.a.isAuthority(), true);
    assert.equal(ws.b.isAuthority(), true, 'not linked yet: each drives its own');
    assert.equal(ws.b.take('log'), true);
    frames(300);
    linked = true;
    frames(LOST_GRACE + HOLD_TIMEOUT + 1000);
    assert.equal(ws.a.isAuthority(), true, 'the lower id keeps the room');
    assert.equal(ws.b.isAuthority(), false);
    assert.equal(ps.a.get('log').holder, 'b', 'the new driver has b holding it');
    assert.equal(ps.b.get('log').holder, 'me');
    assert.deepEqual(lost.b, [], 'b never lost it');
});

test('a driver whose take the new driver never heard keeps it after the room changes hands, however old the take', () => {
    // Stage 5 batch 2 (VR Companion, 2026-12-15, campground cm 1292): Leo, driving, took a log; the room passed to
    // Aiko, whose world had not heard of the take; Leo's own page dropped it the moment her first holds came (he drove
    // when he took it, so no grab had gone, and his grace had run from the take). Here: b drives and takes the log
    // while a is still loading (a loading page takes nothing the driver sends); a has loaded; b's tab is hidden 2.5 s
    // after its take, before its next full snapshot reaches a; a takes over; b's keep-alive still fires about once a
    // second, and b comes back 7 s later to follow a.
    const clock = {t: 1e6};
    const ids = ['b', 'a'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    const lost = {a: [], b: []};
    let aloaded = false;
    ids.forEach((id, i) => {
        os[id] = {self: id, others: [], actorsat: {}, clock: clock, joinedat: clock.t - 100000 + i};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log']);
        ws[id] = sync(ps[id], ls[id], clock, Object.assign({onLost: (k, h) => lost[id].push([k, h])},
            id === 'a' ? {loaded: () => aloaded} : {}));
    });
    const hidden = new Set(['a']);
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ids.filter((id) => !hidden.has(id)).forEach((id) => ws[id].update());
            ids.forEach((id) => ls[id].sent.splice(0).forEach((m) => ids.filter((x) => x !== id && !(x === 'a'
                && hidden.has('a'))).forEach((to) => deliver(os, ws, id, to, m, clock))));
        }
    };
    frames(2000);
    assert.equal(ws.b.isAuthority(), true, 'b, alone, drives');
    // a comes in, still loading its room.
    hidden.delete('a');
    os.a.joinedat = clock.t;
    os.a.others = ['b'];
    os.b.others = ['a'];
    frames(500);
    assert.equal(ws.b.take('log'), true);
    frames(2000);
    aloaded = true;
    // Its next full snapshot has not reached a yet when b's tab is hidden.
    frames(40);
    ws.b.setAway(true);
    ls.b.sent.splice(0).forEach((m) => deliver(os, ws, 'b', 'a', m, clock));
    hidden.add('b');
    // Hidden for 7 s (a, just loaded, waits out its join before it drives).
    for (let k = 0; k < 7; k++) {
        frames(1000);
        ws.b.keepAlive();
    }
    assert.equal(ws.a.isAuthority(), true, 'a took over');
    hidden.delete('b');
    ws.b.setAway(false);
    frames(LOST_GRACE + HOLD_TIMEOUT + 1000);
    assert.equal(ws.b.isAuthority(), false, 'b follows a');
    assert.deepEqual(lost.b, [], 'b never lost it');
    assert.equal(ps.b.get('log').holder, 'me');
    assert.equal(ps.a.get('log').holder, 'b', 'the new driver has b holding it');
});

test('a put-down survives the driver handing the room over: the release is not lost, nobody holds it after', () => {
    // VR Companion's b6 (2026-12-15, campground cm 1292, main 458aa2d): Leo, following, put the log down; his page kept
    // it held by him ("me") and Aiko's by Leo, and the put never took. A follower's release went once, and the driver
    // drops intents it gets when it is not the authority (its tab hidden, too slow, mid hand-over), while its last
    // holds, still naming the follower, took the thing back into the follower's hands on its own page.
    const clock = {t: 1e6};
    const ids = ['a', 'b'];
    const os = {};
    const ls = {};
    const ps = {};
    const ws = {};
    ids.forEach((id, i) => {
        os[id] = {self: id, others: [], actorsat: {}, clock: clock, joinedat: clock.t - 100000 + i};
        ls[id] = fakeLive(os[id]);
        ps[id] = fakePhysics(['log']);
        ws[id] = sync(ps[id], ls[id], clock);
    });
    const here = new Set(['a']);
    const held = [];
    const frames = (ms) => {
        for (let end = clock.t + ms; clock.t < end; clock.t += 20) {
            ids.filter((id) => here.has(id)).forEach((id) => ws[id].update());
            ids.forEach((id) => ls[id].sent.splice(0).forEach((m) => {
                if (id === 'a' && m.h) {
                    held.push(m);
                }
                ids.filter((x) => x !== id && here.has(x)).forEach((to) => deliver(os, ws, id, to, m, clock));
            }));
        }
    };
    frames(2000);
    here.add('b');
    os.b.joinedat = clock.t;
    os.a.others = ['b'];
    os.b.others = ['a'];
    frames(JOIN_WAIT + LINK_WAIT + 500);
    assert.equal(ws.a.isAuthority(), true, 'a drives');
    // b picks the log up; a names b.
    assert.equal(ws.b.take('log'), true);
    frames(1000);
    assert.equal(ps.a.get('log').holder, 'b');
    const named = held.filter((m) => JSON.stringify(m.h).includes('"b"')).pop();
    assert.ok(named, 'a has sent holds naming b');
    // b puts it down; a's holds sent a moment before (still naming b) arrive at b after; then a's tab is hidden and b's
    // put reaches a only then.
    ws.b.release('log', {put: [2, 0, 3]});
    const put = ls.b.sent.splice(0);
    deliver(os, ws, 'a', 'b', named, clock);
    ws.a.setAway(true);
    ls.a.sent.splice(0).forEach((m) => deliver(os, ws, 'a', 'b', m, clock));
    here.delete('a');
    put.forEach((m) => deliver(os, ws, 'b', 'a', m, clock));
    // b drives now; a comes back a few seconds later and follows.
    frames(3000);
    assert.equal(ws.b.isAuthority(), true, 'b took over');
    assert.equal(ps.b.get('log').holder, '', 'nobody holds it on b\'s page: the put took');
    here.add('a');
    ws.a.setAway(false);
    frames(LOST_GRACE + HOLD_TIMEOUT + 2000);
    assert.equal(ws.a.isAuthority(), false, 'a follows b');
    assert.equal(ps.a.get('log').holder, '', 'nobody holds it on a\'s page');
    assert.equal(ps.b.get('log').holder, '');
});

test('a put from the holder is kept as the holder worked it out, not squared to the room again by the driver', () => {
    const clock = {t: 1e6};
    const physics = fakePhysics(['rod']);
    const o = {self: 'a', others: ['b'], clock: clock, joinedat: clock.t - 60000};
    const w = sync(physics, fakeLive(o), clock);
    settle(w, clock);
    assert.equal(w.isAuthority(), true);
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'rod']]});
    assert.equal(physics.get('rod').holder, 'b');
    // Slid to 30 degrees and let go: b sends where it rests, turned so.
    const s = Math.sin(Math.PI / 12);
    const c = Math.cos(Math.PI / 12);
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['put', 'rod', 1, 0.755, 3, 0, s, 0, c]]});
    const last = physics.log[physics.log.length - 1];
    assert.equal(last[0], 'release');
    assert.deepEqual(last[2], {keep: true}, 'kept as it is: ' + JSON.stringify(last));
    assert.deepEqual(physics.log[physics.log.length - 2], ['hold', 'rod', [1, 0.755, 3]]);
});
