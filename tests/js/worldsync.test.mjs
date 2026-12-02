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
 * One world for everyone in a live room (live/worldsync.js and the codec's world message): only the authority is
 * believed, the first grab wins, intents count only from the holder, a teacher's reset, a holder gone quiet drops what
 * it holds, a newcomer follows before it drives, a hidden driver says so, and every message passes the codec.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorldSync, stateKeys, stateFromKeys, chunks, JOIN_WAIT, HOLD_TIMEOUT, FULL_MS, BODIES_PER_MESSAGE}
    from '../../runtime/builtin/amd/src/live/worldsync.js';
import {encode, decode, LIMITS} from '../../runtime/builtin/amd/src/live/codec.js';

/**
 * A stand-in for physics.js: bodies with holders and fills, recording what was done to them.
 *
 * @param {string[]} keys
 * @returns {Object}
 */
const fakePhysics = (keys) => {
    const bodies = new Map(keys.map((k) => [k, {key: k, holder: '', fills: 0, container: {capacity: 1},
        carry: true, object: {position: {x: 1, y: 2, z: 3}, quaternion: {x: 0, y: 0, z: 0, w: 1}}}]));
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
            bodies.forEach((b) => {
                const h = want.get(b.key) || '';
                if (b.holder === 'me' && h !== 'me') {
                    lost.push(b.key);
                }
                b.holder = h;
            });
            return lost;
        },
        changes: (full) => (full ? keys.map((k) => [k, 1, 2, 3, 0, 0, 0, 1, 1]) : []),
        apply: (list) => log.push(['apply', list.length]),
        state: () => ({plates: {}, fills: {}}),
        setState: (s) => log.push(['state', s]),
    };
};

/**
 * A stand-in for the live controller: who drives, who is in the room, what was sent (encoded by the codec).
 *
 * @param {Object} o {self, driver, peers, kinds}
 * @returns {Object}
 */
const fakeLive = (o) => ({
    sent: [],
    isJoined: () => true,
    sharesWorld: () => o.shares !== false,
    worldDriver: () => o.driver,
    selfId: () => o.self,
    peersIn: () => o.peers === undefined ? 1 : o.peers,
    peerKind: (peerid) => (o.kinds || {})[peerid] || 'attempt',
    sendWorld(message) {
        const text = encode('state', message);
        assert.notEqual(text, null, 'the codec takes it: ' + JSON.stringify(message));
        this.sent.push(decode('state', text));
    },
});

const sync = (physics, live, clock) => createWorldSync({physics: physics, live: () => live, sceneid: () => 'room1',
    now: () => clock.t});

test('the authority sends everything at once, in parts, then what changed and a heartbeat', () => {
    const keys = Array.from({length: 40}, (_, i) => 'rod#' + i);
    const physics = fakePhysics(keys);
    const live = fakeLive({self: 'a', driver: 'a', peers: 1});
    const clock = {t: 100000};
    const w = sync(physics, live, clock);
    clock.t += JOIN_WAIT + 1;
    w.update();
    const parts = Math.ceil(40 / BODIES_PER_MESSAGE);
    assert.equal(live.sent.length, parts);
    assert.deepEqual(live.sent.map((m) => m.pt), Array.from({length: parts}, (_, i) => [i, parts]));
    assert.ok(live.sent[0].s && live.sent[0].s['room:v'] === 0);
    assert.equal(live.sent.reduce((n, m) => n + (m.b ? m.b.length : 0), 0), 40);
    live.sent.length = 0;
    clock.t += 150;
    w.update();
    assert.equal(live.sent.length, 0, 'nothing moved: nothing sent');
    clock.t += 400;
    w.update();
    assert.equal(live.sent.length, 1, 'a heartbeat');
    clock.t += FULL_MS;
    w.update();
    assert.ok(live.sent[1].f === 1);
});

test('the first grab wins; intents of anyone else about it are ignored; the holder moves and drops it', () => {
    const physics = fakePhysics(['bucket']);
    const live = fakeLive({self: 'a', driver: 'a'});
    const clock = {t: 1e6};
    const w = sync(physics, live, clock);
    clock.t += JOIN_WAIT;
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'bucket']]});
    w.receive('c', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'bucket'], ['drop', 'bucket', 0, 0, 0],
        ['hold', 'bucket', 9, 9, 9, 0, 0, 0, 1]]});
    assert.equal(physics.get('bucket').holder, 'b');
    assert.deepEqual(physics.log.filter((l) => l[0] !== 'take'), []);
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['hold', 'bucket', 1, 1, 1, 0, 0, 0, 1], ['pour', 'bucket']]});
    w.receive('b', {t: 'w', sc: 'room1', n: 3, i: [['drop', 'bucket', 0, 2, 0]]});
    assert.deepEqual(physics.log.map((l) => l[0]), ['take', 'hold', 'pour', 'release']);
    // Another room's message is not for this one.
    w.receive('c', {t: 'w', sc: 'room2', n: 4, i: [['grab', 'bucket']]});
    assert.equal(physics.get('bucket').holder, '');
});

test('a holder gone quiet drops what it holds; a reset only from someone previewing', () => {
    const physics = fakePhysics(['ball']);
    const live = fakeLive({self: 'a', driver: 'a', kinds: {t: 'preview'}});
    const clock = {t: 1e6};
    let resets = 0;
    const w = createWorldSync({physics: physics, live: () => live, sceneid: () => 'room1', now: () => clock.t,
        onReset: () => resets++});
    clock.t += JOIN_WAIT;
    w.receive('b', {t: 'w', sc: 'room1', n: 1, i: [['grab', 'ball']]});
    clock.t += HOLD_TIMEOUT + 10;
    w.update();
    assert.equal(physics.get('ball').holder, '');
    w.receive('b', {t: 'w', sc: 'room1', n: 2, i: [['reset']]});
    assert.equal(resets, 0, 'a student cannot reset the room');
    w.receive('t', {t: 'w', sc: 'room1', n: 1, i: [['reset']]});
    assert.equal(resets, 1);
    assert.equal(w.version(), 1);
});

test('a follower believes only the authority, and is told when someone else has what it took', () => {
    const physics = fakePhysics(['rod']);
    const live = fakeLive({self: 'b', driver: 'a'});
    const clock = {t: 1e6};
    const lost = [];
    const w = createWorldSync({physics: physics, live: () => live, sceneid: () => 'room1', now: () => clock.t,
        onLost: (k, h) => lost.push([k, h])});
    assert.equal(w.isAuthority(), false);
    // Taken here at once, the grab sent.
    assert.equal(w.take('rod'), true);
    assert.deepEqual(live.sent[0].i, [['grab', 'rod']]);
    // Someone who is not the authority says otherwise: ignored.
    w.receive('c', {t: 'w', sc: 'room1', n: 1, h: [['rod', 'c']], b: [['rod', 5, 5, 5, 0, 0, 0, 1, 0]]});
    assert.equal(physics.get('rod').holder, 'me');
    // The authority gave it to c.
    w.receive('a', {t: 'w', sc: 'room1', n: 2, h: [['rod', 'c']]});
    assert.deepEqual(lost, [['rod', 'c']]);
    // A full snapshot's state reaches physics.
    w.receive('a', {t: 'w', sc: 'room1', n: 3, f: 1, s: {'room:v': 0, 'plate:tub': true, 'fill:tub': 2}});
    assert.deepEqual(physics.log.find((l) => l[0] === 'state')[1], {plates: {tub: 1}, fills: {tub: 2}});
});

test('a newcomer follows before it drives; a hidden driver says so and stops', () => {
    const physics = fakePhysics(['ball']);
    const o = {self: 'a', driver: 'a', peers: 1};
    const live = fakeLive(o);
    const clock = {t: 1e6};
    const w = sync(physics, live, clock);
    assert.equal(w.isAuthority(), false, 'the lowest id, but new: it waits for the room as it is');
    clock.t += JOIN_WAIT;
    assert.equal(w.isAuthority(), true, 'nobody sent it the room: it drives after the wait');
    // Another newcomer gets the driver's snapshot first, then may take over at once.
    const o2 = {self: 'a', driver: 'b', peers: 1};
    const w2 = sync(fakePhysics(['ball']), fakeLive(o2), clock);
    w2.receive('b', {t: 'w', sc: 'room1', n: 1, f: 1, s: {'room:v': 0}});
    o2.driver = 'a';
    assert.equal(w2.isAuthority(), true);
    w.setAway(true);
    assert.equal(w.isAuthority(), false);
    assert.deepEqual(live.sent.pop(), {t: 'w', sc: 'room1', n: live.sent.length + 1, aw: 1});
    // Alone in the room, or on an old companion: its own authority.
    const alone = sync(fakePhysics([]), fakeLive({self: 'a', driver: 'b', shares: false}), clock);
    assert.equal(alone.isAuthority(), true);
    assert.equal(alone.isShared(), false);
});

test('the world message: bounds, types and counts are enforced by the codec', () => {
    const ok = {t: 'w', sc: 'room1', n: 7, b: [['rod#12', 1.23456, 0.5, -2, 0, 0, 0, 2, 1]]};
    const back = decode('state', encode('state', ok));
    assert.deepEqual(back.b, [['rod#12', 1.235, 0.5, -2, 0, 0, 0, 1, 1]], 'rounded and normalised');
    const bad = {t: 'w', sc: 'room1', n: 7, b: [['x', NaN, 0, 0, 0, 0, 0, 1, 0], ['y', 1e9, 0, 0, 0, 0, 0, 1, 0],
        ['../z', 0, 0, 0, 0, 0, 0, 1, 0]], i: [['grab'], ['drop', 'a', 99, 0, 0], ['eat', 'a'], ['set', 'nokind', 1],
        ['talk', 'npc', 2]], s: {'plate:x': {}, 'room:v': 1e12}, h: [['a', '<script>']], c: [['npc', 999, '', '']]};
    const cleaned = decode('state', encode('state', bad));
    assert.deepEqual(cleaned, {t: 'w', sc: 'room1', n: 7, h: []});
    assert.equal(decode('state', JSON.stringify({t: 'w', sc: 'room1', n: -1})), null);
    // A plain state stays at most 512 bytes; a world message may be 1800.
    const big = {t: 'w', sc: 'room1', n: 1, b: Array.from({length: 18}, (_, i) => ['rod#' + i, 100.123, 100.123, 100.123,
        0.1234, 0.2345, 0.3456, 0.9, 0])};
    const text = encode('state', big);
    assert.ok(text && text.length > LIMITS.state && text.length <= LIMITS.world, String(text && text.length));
    assert.equal(decode('state', 'x'.repeat(LIMITS.world + 1)), null);
    assert.equal(decode('state', JSON.stringify({t: 's', m: '3d', sc: '', mic: 'off', pad: 'x'.repeat(600)})), null);
});

test('the shared state keys go both ways; lists split into chunks', () => {
    const keys = stateKeys({plates: {tub: 1}, fills: {'bucket#2': 1}}, 3);
    assert.deepEqual(keys, {'room:v': 3, 'plate:tub': true, 'fill:bucket#2': 1});
    assert.deepEqual(stateFromKeys(keys), {plates: {tub: 1}, fills: {'bucket#2': 1}});
    assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
});
