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
 * Tests of the live-room message codec and the transport interface
 * (vrroomruntime_builtin/live/codec and vrroomruntime_builtin/live/transport).
 *
 * Run from the repository root: node --test tests/js/live_codec.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {LIMITS, MAX_ACTORS, MAX_MESSAGE, encode, decode, normaliseQuat, isSceneId} from '../../runtime/builtin/amd/src/live/codec.js';
import {EVENTS, STATES, Emitter, Transport} from '../../runtime/builtin/amd/src/live/transport.js';

const DELTA = 1e-9;

/**
 * A valid pose message.
 *
 * @param {Object} [changes] Keys to replace.
 * @returns {Object}
 */
const pose = (changes = {}) => Object.assign({
    t: 'p',
    q: 42,
    ts: 1760000000000,
    sc: 'scene-1',
    m: 'vr',
    h: [1.23456, 1.6, -2.0004, 0, 0, 0, 1],
    l: [0.2, 1.1, -0.3, 0, 0.7071068, 0, 0.7071068],
    r: null,
}, changes);

/**
 * A valid state message.
 *
 * @param {Object} [changes] Keys to replace.
 * @returns {Object}
 */
const state = (changes = {}) => Object.assign({t: 's', m: '3d', sc: 'scene-1', mic: 'on'}, changes);

/**
 * Assert two number arrays are equal within a tolerance.
 *
 * @param {number[]} actual
 * @param {number[]} expected
 * @param {number} [delta]
 */
const near = (actual, expected, delta = DELTA) => {
    assert.equal(actual.length, expected.length);
    actual.forEach((value, i) => {
        assert.ok(Math.abs(value - expected[i]) <= delta, `index ${i}: ${value} != ${expected[i]}`);
    });
};

test('pose round trip keeps the known keys in order', () => {
    const text = encode('pose', Object.assign(pose(), {extra: 'dropped'}));
    assert.equal(typeof text, 'string');
    assert.deepEqual(Object.keys(JSON.parse(text)), ['t', 'q', 'ts', 'sc', 'm', 'h', 'l', 'r']);
    const message = decode('pose', text);
    assert.equal(message.t, 'p');
    assert.equal(message.q, 42);
    assert.equal(message.ts, 1760000000000);
    assert.equal(message.sc, 'scene-1');
    assert.equal(message.m, 'vr');
    assert.equal(message.r, null);
    near(message.h, [1.235, 1.6, -2, 0, 0, 0, 1]);
    near(message.l, [0.2, 1.1, -0.3, 0, 0.7071, 0, 0.7071], 1e-4);
});

test('pose positions are rounded to 3 and quaternions to 4 decimals on encode', () => {
    const wire = JSON.parse(encode('pose', pose({h: [0.12345, -0.0004, 999.9996, 0.123456, 0, 0, 0.992350]})));
    assert.equal(wire.h[0], 0.123);
    assert.equal(wire.h[1], 0);
    assert.ok(!Object.is(wire.h[1], -0), 'no negative zero');
    assert.equal(wire.h[2], 1000);
    // Quaternion normalised before rounding.
    const length = Math.sqrt(0.123456 * 0.123456 + 0.992350 * 0.992350);
    assert.equal(wire.h[3], Math.round(0.123456 / length * 10000) / 10000);
    assert.equal(wire.h[6], Math.round(0.992350 / length * 10000) / 10000);
});

test('quaternions are normalised on decode', () => {
    const text = JSON.stringify(pose({h: [0, 0, 0, 0, 0, 0, 0.5], l: [0, 0, 0, 1.01, 0, 0, 0]}));
    const message = decode('pose', text);
    near(message.h, [0, 0, 0, 0, 0, 0, 1]);
    near(message.l, [0, 0, 0, 1, 0, 0, 0]);
});

test('normaliseQuat', () => {
    near(normaliseQuat([0, 0, 0, 2]), [0, 0, 0, 1]);
    near(normaliseQuat([1, 1, 1, 1]), [0.5, 0.5, 0.5, 0.5]);
    assert.equal(normaliseQuat([0, 0, 0, 0]), null);
    assert.equal(normaliseQuat([0, 0, 1]), null);
    assert.equal(normaliseQuat([0, 0, NaN, 1]), null);
    assert.equal(normaliseQuat('1,0,0,0'), null);
});

test('isSceneId', () => {
    assert.ok(isSceneId('a'));
    assert.ok(isSceneId('0f8e-12ab'));
    assert.ok(isSceneId('a'.repeat(36)));
    assert.ok(!isSceneId(''));
    assert.ok(!isSceneId('a'.repeat(37)));
    // Same character set as scene_validator::ID_PATTERN (uppercase and underscore allowed).
    assert.ok(isSceneId('Scene'));
    assert.ok(isSceneId('scene_1'));
    assert.ok(!isSceneId('scene 1'));
    assert.ok(!isSceneId('scene.1'));
    assert.ok(!isSceneId('scène'));
    assert.ok(!isSceneId(12));
    assert.ok(!isSceneId(null));
});

test('invalid poses encode and decode to null', () => {
    const bad = [
        pose({t: 's'}),
        pose({q: -1}),
        pose({q: 2147483648}),
        pose({q: 1.5}),
        pose({ts: -5}),
        pose({ts: 1.5}),
        pose({sc: 'Bad id'}),
        pose({sc: ''}),
        pose({m: 'list'}),
        pose({m: 'xr'}),
        pose({h: null}),
        pose({h: [0, 0, 0, 0, 0, 1]}),
        pose({h: [NaN, 0, 0, 0, 0, 0, 1]}),
        pose({h: [Infinity, 0, 0, 0, 0, 0, 1]}),
        pose({h: [1000.001, 0, 0, 0, 0, 0, 1]}),
        pose({h: [0, -1000.5, 0, 0, 0, 0, 1]}),
        pose({h: [0, 0, 0, 0, 0, 0, 1.02]}),
        pose({h: [0, 0, 0, 0, 0, 0, 0]}),
        pose({h: [0, 0, '0', 0, 0, 0, 1]}),
        pose({l: [0, 0, 0]}),
        pose({r: [0, 0, 0, 0, 0, 0, 0]}),
        pose({l: 'none'}),
    ];
    bad.forEach((message, i) => {
        assert.equal(encode('pose', message), null, `encode case ${i}`);
        // JSON.stringify turns NaN/Infinity into null, which is invalid as well.
        assert.equal(decode('pose', JSON.stringify(message)), null, `decode case ${i}`);
    });
    assert.equal(encode('pose', null), null);
    assert.equal(encode('pose', [pose()]), null);
});

test('missing hands decode to null', () => {
    const message = pose();
    delete message.l;
    delete message.r;
    const decoded = decode('pose', JSON.stringify(message));
    assert.equal(decoded.l, null);
    assert.equal(decoded.r, null);
});

test('decode refuses non-strings, bad JSON, wrong channel and oversize data', () => {
    const good = encode('pose', pose());
    assert.notEqual(decode('pose', good), null);
    assert.equal(decode('state', good), null, 'pose on the state channel');
    assert.equal(decode('other', good), null);
    assert.equal(decode('pose', JSON.parse(good)), null, 'object instead of string');
    assert.equal(decode('pose', '{"t":"p",'), null);
    assert.equal(decode('pose', 'null'), null);
    assert.equal(decode('pose', '[1,2]'), null);
    const padded = JSON.stringify(Object.assign(pose(), {pad: 'x'.repeat(LIMITS.pose)}));
    assert.ok(padded.length > LIMITS.pose);
    assert.equal(decode('pose', padded), null, 'oversize');
    // Multi-byte characters count as bytes: 400 three-byte characters exceed 1024 bytes.
    const wide = JSON.stringify(Object.assign(pose(), {pad: '€'.repeat(400)}));
    assert.ok(wide.length <= LIMITS.pose);
    assert.equal(decode('pose', wide), null, 'oversize in bytes');
});

test('state round trip and validation', () => {
    assert.deepEqual(decode('state', encode('state', state())), state());
    assert.deepEqual(decode('state', encode('state', state({m: 'list', sc: '', mic: 'muted'}))),
        {t: 's', m: 'list', sc: '', mic: 'muted'});
    assert.deepEqual(Object.keys(JSON.parse(encode('state', Object.assign(state(), {x: 1})))), ['t', 'm', 'sc', 'mic']);
    [
        state({t: 'p'}),
        state({m: 'xr'}),
        state({mic: 'loud'}),
        state({sc: 'Scene!'}),
        state({sc: null}),
        state({sc: 'a'.repeat(37)}),
    ].forEach((message, i) => {
        assert.equal(encode('state', message), null, `encode case ${i}`);
        assert.equal(decode('state', JSON.stringify(message)), null, `decode case ${i}`);
    });
    assert.equal(encode('other', state()), null);
    assert.equal(decode('state', JSON.stringify(Object.assign(state(), {pad: 'x'.repeat(LIMITS.state)}))), null);
});

test('fly1 and poke1: how one flies, and the last poke, are kept when valid and left out otherwise', () => {
    const round = (extra) => decode('state', encode('state', Object.assign(state(), extra)));
    assert.equal(round({fm: 'fly'}).fm, 'fly');
    assert.equal(round({fm: 'noclip'}).fm, 'noclip');
    ['walk', 'through', '', 1, null].forEach((fm) => assert.equal(round({fm: fm}).fm, undefined, `fm ${fm}`));
    const pk = {p: 'peer-7', at: [0.123, 1.456, -0.2], d: [0, 0, -1], s: 1764900000000, n: 3, b: 2};
    assert.deepEqual(round({pk: pk}).pk, {p: 'peer-7', at: [0.12, 1.46, -0.2], d: [0, 0, -1], s: 1764900000000, n: 3,
        b: 2});
    assert.equal(round({pk: Object.assign({}, pk, {p: 'c:cook.sam', b: -1})}).pk.p, 'c:cook.sam');
    [
        {p: 'bad id!'},
        {p: 'c:'},
        {at: [0, 4, 0]},
        {at: [0, 1]},
        {d: [0, 0, -1.5]},
        {s: 0},
        {n: -1},
        {b: 10},
        {b: -2},
    ].forEach((bad, i) => assert.equal(round({pk: Object.assign({}, pk, bad)}).pk, undefined, `poke case ${i}`));
    // A state too large with every id at its longest loses the poke, then its last exhibit, never the whole state.
    const id = 'x'.repeat(64);
    const longest = Object.assign(state({sc: 'a'.repeat(36)}), {sl: {s: id, p: 999}, hd: true,
        qa: {f: id, q: 1, n: 2147483647, lo: id}, dn: {m: 'a'.repeat(24), s: 1764900000000, n: 2147483647},
        wg: {x: -9999.99, z: -9999.99}, fm: 'noclip', ex: [{i: id, n: 2147483647, t: [3599.99, -15.5, 1795850000000],
            l: 255, h: 2, m: 1}], pk: Object.assign({}, pk, {p: 'c:' + 'x'.repeat(64)})});
    const kept = JSON.parse(encode('state', longest));
    assert.equal(kept.pk, undefined);
    assert.equal(kept.fm, 'noclip');
    assert.equal(kept.hd, true);
});

test('actors1: valid actors are kept, rounded; bad ones are left out; six cats fit in a pose', () => {
    const cat = (k, x) => [k, x + 0.123456, 0, -1.987654, 45, 6];
    const sent = decode('pose', encode('pose', pose({a: [cat('cat', 1), cat('cat-2', 2), ['Bad Key', 0, 0, 0, 0, 0],
        ['cat-3', 2000, 0, 0, 0, 0], ['cat-4', 0, 0, 0, 0.5, 0], ['cat-5', 0, 0, 0, 0, 99]]})));
    assert.deepEqual(sent.a, [['cat', 1.12, 0, -1.99, 45, 6], ['cat-2', 2.12, 0, -1.99, 45, 6]]);
    // None valid: no a.
    assert.equal('a' in decode('pose', encode('pose', pose({a: [['Bad Key', 0, 0, 0, 0, 0]]}))), false);
    // Too many: no a.
    const many = Array.from({length: MAX_ACTORS + 1}, (v, i) => cat('cat-' + i, i));
    assert.equal('a' in decode('pose', encode('pose', pose({a: many}))), false);
    // Six cats with long keys and large coordinates still fit in a pose's 1024 bytes.
    const six = Array.from({length: 6}, (v, i) => ['home-kitchen-cat-' + i, -999.99, 999.99, -999.99, -180, 31]);
    assert.notEqual(encode('pose', pose({a: six})), null);
});

test('limits', () => {
    assert.equal(LIMITS.pose, 1024);
    assert.equal(LIMITS.state, 512);
    assert.equal(LIMITS.maxcoord, 1000);
    assert.ok(Object.isFrozen(LIMITS));
    // The largest possible pose stays within its limit.
    const big = [-999.999, -999.999, -999.999, -0.5, -0.5, -0.5, -0.5];
    const text = encode('pose', pose({q: 2147483647, ts: Number.MAX_SAFE_INTEGER, sc: 'a'.repeat(36), h: big, l: big, r: big}));
    assert.equal(typeof text, 'string');
    assert.ok(text.length <= LIMITS.pose);
});

test('Emitter on, unsubscribe and emit', () => {
    const emitter = new Emitter();
    const seen = [];
    const off = emitter.on('peerjoined', (detail) => seen.push(['a', detail]));
    emitter.on('peerjoined', (detail) => seen.push(['b', detail]));
    emitter.on('other', () => seen.push(['other']));
    emitter.emit('peerjoined', 1);
    off();
    off();
    emitter.emit('peerjoined', 2);
    emitter.emit('nobody', 3);
    assert.deepEqual(seen, [['a', 1], ['b', 1], ['b', 2]]);
    emitter.clear();
    emitter.emit('peerjoined', 4);
    emitter.emit('other', 5);
    assert.equal(seen.length, 3);
    assert.throws(() => emitter.on('x', null), TypeError);
});

test('a throwing listener does not stop the others', (t) => {
    const reported = [];
    t.mock.method(console, 'error', (error) => reported.push(error));
    const emitter = new Emitter();
    const seen = [];
    emitter.on('state', () => {
        throw new Error('boom');
    });
    emitter.on('state', (detail) => seen.push(detail));
    assert.doesNotThrow(() => emitter.emit('state', {state: 'joined', reason: ''}));
    assert.deepEqual(seen, [{state: 'joined', reason: ''}]);
    assert.equal(reported.length, 1);
    assert.equal(reported[0].message, 'boom');
});

test('a listener removed during emit still runs for that emit, not afterwards', () => {
    const emitter = new Emitter();
    const seen = [];
    let offb = null;
    emitter.on('message', () => {
        seen.push('a');
        offb();
    });
    offb = emitter.on('message', () => seen.push('b'));
    emitter.emit('message', null);
    emitter.emit('message', null);
    assert.deepEqual(seen, ['a', 'b', 'a']);
});

test('Transport base methods throw', () => {
    const transport = new Transport();
    assert.ok(transport instanceof Emitter);
    assert.throws(() => transport.kind, /Not implemented/);
    assert.throws(() => transport.capabilities, /Not implemented/);
    [
        () => transport.join(),
        () => transport.leave(),
        () => transport.leaveOnUnload(),
        () => transport.getSelf(),
        () => transport.getPeers(),
        () => transport.broadcast('pose', {}),
        () => transport.send('a', 'state', {}),
        () => transport.setLocalAudio(null),
        () => transport.getRemoteStream('a'),
        () => transport.dispose(),
    ].forEach((fn) => assert.throws(fn, /Not implemented/));
    // The emitter part works on the base class.
    const seen = [];
    transport.on('state', (detail) => seen.push(detail.state));
    transport.emit('state', {state: 'idle', reason: ''});
    assert.deepEqual(seen, ['idle']);
});

test('event and state lists', () => {
    assert.deepEqual(Array.from(EVENTS), ['state', 'peerjoined', 'peerupdated', 'peerleft', 'message', 'track', 'trackended',
        'video', 'voice']);
    assert.deepEqual(Array.from(STATES), ['idle', 'joining', 'joined', 'reconnecting', 'left', 'failed']);
    assert.ok(Object.isFrozen(EVENTS));
    assert.ok(Object.isFrozen(STATES));
});

test('a transport carries no optional feature by default and its voice needs no service', () => {
    const transport = new Transport();
    assert.equal(transport.hasFeature('hands1'), false);
    assert.deepEqual(transport.getVoiceState(), {configured: true, available: null});
});

test('follow1: whom one follows (fl) and whom one told to stop (nf, at most 8, no repeats)', () => {
    const base = {t: 's', m: '3d', sc: 'scene1', mic: 'on'};
    assert.deepEqual(JSON.parse(encode('state', {...base, fl: 'peer-1', nf: ['a', 'a', 'b']})),
        {...base, fl: 'peer-1', nf: ['a', 'b']});
    const dropped = JSON.parse(encode('state', {...base, fl: 'bad id', nf: Array.from({length: 9}, (v, i) => 'p' + i)}));
    assert.equal(dropped.fl, undefined);
    assert.equal(dropped.nf, undefined);
    assert.equal(JSON.parse(encode('state', {...base, nf: [1]})).nf, undefined);
});

test('message1: a message to one person is trimmed, cleaned and at most 280 characters; anything else is dropped', () => {
    assert.deepEqual(JSON.parse(encode('state', {t: 'm', to: 'p1', x: '  hello\u0007 there ', n: 4})),
        {t: 'm', to: 'p1', x: 'hello  there', n: 4});
    // 280 two-byte characters (560 bytes, over the state limit) still travel; 281 do not.
    assert.ok(decode('state', JSON.stringify({t: 'm', to: 'p1', x: 'é'.repeat(MAX_MESSAGE), n: 1})));
    assert.equal(decode('state', JSON.stringify({t: 'm', to: 'p1', x: 'é'.repeat(MAX_MESSAGE + 1), n: 1})), null);
    [{x: '   '}, {to: ''}, {to: 'a b'}, {n: -1}, {x: 5}].forEach((bad, i) =>
        assert.equal(encode('state', Object.assign({t: 'm', to: 'p1', x: 'hi', n: 1}, bad)), null, `message case ${i}`));
});

test('moderate1: a teacher\'s action names a person only for mute, unmute and remove; bring carries the place', () => {
    assert.deepEqual(JSON.parse(encode('state', {t: 'x', do: 'mute', to: 'p1', n: 1})), {t: 'x', do: 'mute', n: 1, to: 'p1'});
    assert.deepEqual(JSON.parse(encode('state', {t: 'x', do: 'bring', sc: 'hall', at: [1.234, 0, -2], n: 2})),
        {t: 'x', do: 'bring', n: 2, sc: 'hall', at: [1.23, 0, -2]});
    assert.deepEqual(JSON.parse(encode('state', {t: 'x', do: 'follow', sc: 'hall', n: 3})),
        {t: 'x', do: 'follow', n: 3, sc: 'hall'});
    [{do: 'mute', n: 1}, {do: 'remove', n: 1}, {do: 'bring', to: 'p1', sc: 'hall', at: [0, 0, 0], n: 1},
        {do: 'bring', sc: 'hall', n: 1}, {do: 'bring', sc: 'hall', at: [0, 0, 5000], n: 1}, {do: 'kick', to: 'p1', n: 1},
        {do: 'follow', n: 1}].forEach((bad, i) =>
        assert.equal(encode('state', Object.assign({t: 'x'}, bad)), null, `moderate case ${i}`));
});

test('onetoone1: invitations, answers and ends to one person, and the partner one names (ot)', () => {
    ['invite', 'accept', 'decline', 'end'].forEach((what) =>
        assert.deepEqual(JSON.parse(encode('state', {t: 'o', do: what, to: 'p1', n: 7})), {t: 'o', do: what, to: 'p1', n: 7}));
    assert.equal(encode('state', {t: 'o', do: 'join', to: 'p1', n: 1}), null);
    assert.equal(encode('state', {t: 'o', do: 'invite', n: 1}), null);
    const base = {t: 's', m: '3d', sc: 'scene1', mic: 'on'};
    assert.equal(JSON.parse(encode('state', {...base, ot: 'p2'})).ot, 'p2');
    assert.equal(JSON.parse(encode('state', {...base, ot: 'p 2'})).ot, undefined);
});

test('a teacher\'s readiness to drive (rd) goes through a state message; anything but true is left out', () => {
    const base = {t: 's', m: '3d', sc: 'room1', mic: 'off'};
    assert.equal(decode('state', encode('state', Object.assign({}, base, {rd: true}))).rd, true);
    assert.equal(decode('state', encode('state', Object.assign({}, base, {rd: 'yes'}))).rd, undefined);
});

test('the role a person holds (rl) goes through a state message; a bad id is left out', () => {
    const base = {t: 's', m: '3d', sc: 'room1', mic: 'off'};
    assert.equal(decode('state', encode('state', Object.assign({}, base, {rl: 'fire_keeper'}))).rl, 'fire_keeper');
    assert.equal(decode('state', encode('state', Object.assign({}, base, {rl: 'a b<'}))).rl, undefined);
    assert.equal(decode('state', encode('state', Object.assign({}, base, {rl: ''}))).rl, undefined);
});

test('the piece a helper\'s hands are on (hc) goes through a state message; a bad key is left out', () => {
    const base = {t: 's', m: '3d', sc: 'room1', mic: 'off'};
    assert.equal(decode('state', encode('state', Object.assign({}, base, {hc: 'logs#0'}))).hc, 'logs#0');
    assert.equal(decode('state', encode('state', Object.assign({}, base, {hc: 'logs'}))).hc, 'logs');
    ['logs#x', 'a b', '', 5, null].forEach((hc) => {
        assert.equal(decode('state', encode('state', Object.assign({}, base, {hc}))).hc, undefined, String(hc));
    });
});

test("a torch in a pose: its place, its way and which one it is; a bad one is left out, and it goes first when all is too long", () => {
    const lamp = [1.23456, 1.1, -2, 0, 0, -1.0004, 3];
    assert.deepEqual(decode('pose', encode('pose', pose({lt: lamp}))).lt, [1.235, 1.1, -2, 0, 0, -1, 3]);
    assert.equal(decode('pose', encode('pose', pose())).lt, undefined);
    [[1, 2, 3], [1, 1, 1, 0, 0, 0, 0], [1, 1, 1, 0, 0, -1, 64], [1, 1, 1, 0, 0, -1, 0.5], [2000, 1, 1, 0, 0, -1, 0], 'x'].forEach((bad) =>
        assert.equal(decode('pose', encode('pose', pose({lt: bad}))).lt, undefined, JSON.stringify(bad)));
});
