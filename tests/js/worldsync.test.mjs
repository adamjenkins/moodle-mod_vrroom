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
import {createWorldSync, stateKeys, stateFromKeys, chunks, pack, JOIN_WAIT, HOLD_TIMEOUT, FULL_MS, SEND_MS,
    MESSAGES_PER_TURN, MAX_HELD, MOVE_REACH, LOST_GRACE} from '../../runtime/builtin/amd/src/live/worldsync.js';
import {chooseDriver, STALE} from '../../runtime/builtin/amd/src/live/driver.js';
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
 * A stand-in for the live controller with the real driver rule: o {self, others: [peer ids in the room], actorsat:
 * {peerid: ms}, kinds, selfkind, joinedat, shares, clock}.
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
        peersIn: () => o.others.length,
        peerKind: (peerid) => (o.kinds || {})[peerid] || 'attempt',
        setNotReady(on) {
            if (l.notready !== !!on) {
                l.notready = !!on;
                if (!on) {
                    l.backat = o.clock.t;
                }
            }
        },
        worldDriver: () => chooseDriver({self: o.self, hidden: l.notready, backat: l.backat, now: o.clock.t,
            joinedat: o.joinedat || 0, peers: o.others.map((p) => ({peerid: p, actorsat: (o.actorsat || {})[p] || 0}))}),
        sendWorld(message) {
            const text = encode('state', message);
            assert.notEqual(text, null, 'the codec takes it: ' + JSON.stringify(message).slice(0, 200));
            assert.ok(text.length <= LIMITS.world);
            l.sent.push(decode('state', text));
        },
    };
    return l;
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
    assert.ok(live.sent.some((m) => m.f === 1 && m.s), 'the full snapshot is marked');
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
    assert.ok(live.sent.slice(before).some((m) => m.f === 1), 'a full snapshot as soon as someone comes in');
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
