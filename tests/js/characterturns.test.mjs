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
 * Tests of taking turns with a character in a live room (vrroomruntime_builtin/characters and live/worldsync): two and
 * three browsers joined, each with its own characters and world sync, their messages through the codec. Whoever has waited
 * longest has the character as soon as it is free; a patrolling one walks up to them, and goes on its round when nobody
 * waits.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterturns.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
let made = [];
const element = (tag = 'div') => {
    const classes = new Set();
    const one = {tag: tag, className: '', style: {}, dataset: {}, attributes: {}, textContent: '',
        classList: {add: (name) => classes.add(name), remove: (name) => classes.delete(name),
            contains: (name) => classes.has(name),
            toggle: (name, on) => (on ? classes.add(name) : classes.delete(name))},
        setAttribute: (name, value) => {
            one.attributes[name] = value;
        },
        append: noop, appendChild: noop, prepend: noop, addEventListener: noop, removeEventListener: noop,
        querySelector: () => null, querySelectorAll: () => [], replaceChildren: noop, contains: () => false, focus: noop,
        offsetWidth: 100, offsetHeight: 50,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})};
    made.push(one);
    return one;
};
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;
globalThis.vrroomTestStrings = {characterturnwaiting: '{$a} is with someone else.', characterturnyours: '{$a} is with you now.'};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters, TALK_QUIET} = await import('../../runtime/builtin/amd/src/characters.js');
const {createWorldSync, JOIN_WAIT} = await import('../../runtime/builtin/amd/src/live/worldsync.js');
const {encode, decode} = await import('../../runtime/builtin/amd/src/live/codec.js');

const DIALOGUE = {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}};
const STANDS = {id: 'guide', name: 'Guide', place: {position: [0, 0, 0]}, dialogue: DIALOGUE};
// Its round goes from x 0 to x 10, with a pause long enough to be found at its first point.
const WALKS = {id: 'waiter', name: 'Waiter', place: {position: [0, 0, 0]}, dialogue: DIALOGUE,
    routine: {kind: 'patrol', points: [[0, 0, 0], [10, 0, 0]], pause: 2}};

/**
 * Browsers in one live room: ann, bob and cat (or fewer), a character before them.
 *
 * @param {Object} person The character.
 * @param {Object} [o] {names, driver, fps (a number, or by name)}
 * @returns {Promise<Object>} {pages: {<name>: {c, sync, said}}, feet, here (who is in the room), silent (whose messages are
 *     lost), room: {driver}, frames(seconds), talk(name), stop(name), has(name), waits(name), at()}
 */
const liveRoom = async(person, o = {}) => {
    const names = o.names || ['ann', 'bob', 'cat'];
    const feet = {ann: [0, 0, 1.2], bob: [3.4, 0, 0.5], cat: [-3.4, 0, 0.5], dan: [0, 0, 4], ...o.feet};
    const room = {driver: o.driver || 'ann'};
    const here = new Set(names);
    const silent = new Set();
    const pages = {};
    const inbox = new Map(names.map((name) => [name, []]));
    const actors = new Map();
    let now = 1e6;
    names.forEach((me) => {
        made = [];
        const others = () => names.filter((name) => name !== me && here.has(name));
        const page = {said: [], gestures: [], next: 0, frame: 1000 / (typeof o.fps === 'object' ? o.fps[me] : o.fps || 20)};
        const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop,
            gesture: (name) => page.gestures.push(name)};
        const drives = () => (page.thinks || room.driver) === me;
        page.c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element('canvas'), stage: element(),
            position: () => feet[me], announce: (text) => page.said.push(text), record: noop, isXr: () => false, onPosts: noop,
            findPath: o.findPath || ((from, to) => ({points: [from, to]})), loadModel: () => Promise.resolve({createAvatar: () => avatar}),
            shared: () => true, drives: drives, where: (peer) => (others().includes(peer) ? feet[peer] : null),
            everyone: () => others().map((id) => ({id: id, feet: feet[id]})),
            people: () => [feet[me]].concat(others().map((id) => feet[id])),
            publish: (list) => (list ? actors.set(me, list) : actors.delete(me)),
            onTalk: (id, on) => page.sync.talk(id, on), onGesture: (id, word) => page.sync.gesture(id, word)});
        page.sign = made.find((one) => one.dataset.region === 'vrroom-npc-waitsign');
        const live = {isJoined: () => true, sharesWorld: () => true, selfId: () => me, selfKind: () => 'attempt',
            joinedAt: () => 0, peerIdsIn: others, unlinkedPeerIdsIn: () => [], peersIn: () => others().length,
            peerKind: () => 'attempt', setNotReady: noop, worldDriver: () => page.thinks || room.driver,
            sendWorld: (m) => (silent.has(me) ? null : others().forEach((to) =>
                inbox.get(to).push([me, decode('state', encode('state', m))])))};
        page.sync = createWorldSync({physics: null, characters: page.c, live: () => live, sceneid: () => 'hall',
            now: () => now, whereIs: (peer) => feet[peer]});
        page.c.setRoom(new THREE.Group(), {characters: [person]});
        pages[me] = page;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const id = person.id;
    const api = {
        pages: pages, feet: feet, here: here, silent: silent, room: room,
        frames(seconds, each = noop) {
            for (const end = now + seconds * 1000; now < end;) {
                now += 10;
                names.filter((me) => here.has(me)).forEach((me) => {
                    const page = pages[me];
                    if (now < page.next) {
                        return;
                    }
                    const dt = (now - (page.last || now - page.frame)) / 1000;
                    page.last = now;
                    page.next = now + page.frame;
                    inbox.get(me).splice(0).forEach(([from, m]) => page.sync.receive(from, m));
                    if (room.driver !== me && actors.has(room.driver)) {
                        page.c.applyRemote(actors.get(room.driver));
                    }
                    page.c.update(dt, now);
                    page.sync.update();
                });
                each();
            }
        },
        // As Enter does it, from wherever they stand.
        talk(me) {
            const was = feet[me];
            const at = pages[me].c.placeOf(id);
            feet[me] = [at[0], at[1], at[2] + 1];
            pages[me].c.activate();
            feet[me] = was;
        },
        // Someone comes into the room, with nothing of it yet.
        enter(me) {
            here.add(me);
            inbox.get(me).length = 0;
            pages[me].sync.enterRoom();
            pages[me].c.setRoom(new THREE.Group(), {characters: [person]});
        },
        // A browser stands still (and hears nothing until it goes on).
        freeze: (me, seconds) => {
            pages[me].next = now + seconds * 1000;
        },
        stop: (me) => pages[me].c.close(),
        has: () => pages[room.driver].c.talkerOf(id).replace(/^me$/, room.driver),
        waits: (me) => pages[me].sign.classList.contains('d-none') === false,
        at: () => pages[room.driver].c.placeOf(id),
        away: (me) => {
            const at = pages[room.driver].c.placeOf(id);
            return Math.hypot(at[0] - feet[me][0], at[2] - feet[me][2]);
        },
    };
    api.frames((JOIN_WAIT + 1000) / 1000);
    return api;
};

/**
 * Wait until a patrolling character is back at the start of its round, so everyone reaches it.
 *
 * @param {Object} r The room.
 */
const atStart = (r) => {
    for (let i = 0; i < 600 && Math.hypot(r.at()[0], r.at()[2]) > 0.05; i++) {
        r.frames(0.1);
    }
    assert.ok(Math.hypot(r.at()[0], r.at()[2]) <= 0.05, 'at its first point');
};

const SPEEDS = [['20 frames a second', 20], ['2 frames a second', 2], ['one slow browser', {ann: 2, bob: 20, cat: 7}]];

SPEEDS.forEach(([speed, fps]) => ['ann', 'cat'].forEach((driver) => [STANDS, WALKS].forEach((person) =>
    test(`${person.name}: whoever waited longest is next (${speed}, ${driver} drives)`, async() => {
        const r = await liveRoom(person, {fps: fps, driver: driver});
        if (person.routine) {
            atStart(r);
        }
        ['ann', 'bob', 'cat'].forEach((me) => {
            r.talk(me);
            r.frames(1);
        });
        assert.equal(r.has(), 'ann', 'the first to start');
        assert.deepEqual(['ann', 'bob', 'cat'].map(r.waits), [false, true, true], 'the other two see the hourglass');
        r.frames(12);
        assert.equal(r.has(), 'ann', 'for as long as they talk');
        r.stop('ann');
        r.frames(1.5);
        assert.equal(r.has(), 'bob', 'before cat, who came later');
        assert.deepEqual(['ann', 'bob', 'cat'].map(r.waits), [false, false, true]);
        r.stop('bob');
        r.frames(1.5);
        assert.equal(r.has(), 'cat');
        assert.deepEqual(['ann', 'bob', 'cat'].map(r.waits), [false, false, false]);
    }))));

SPEEDS.forEach(([speed, fps]) => test(`a patrolling character walks up to who waited, then on with its round (${speed})`,
    async() => {
        const r = await liveRoom(WALKS, {names: ['ann', 'bob'], fps: fps});
        atStart(r);
        r.talk('ann');
        r.frames(1);
        r.talk('bob');
        r.frames(8);
        assert.ok(r.away('bob') > 3.3, 'it stays with ann');
        r.stop('ann');
        let nearest = Infinity;
        r.frames(6, () => {
            nearest = Math.min(nearest, r.away('bob'));
        });
        assert.ok(Math.abs(r.away('bob') - 1.3) < 0.05, `beside bob: ${r.away('bob')} m`);
        assert.ok(nearest > 1.25, `never into them: ${nearest} m`);
        const seen = r.pages.bob.c.placeOf('waiter');
        assert.ok(Math.hypot(seen[0] - r.at()[0], seen[2] - r.at()[2]) < 0.1, 'and in bob\'s own browser');
        const there = r.at();
        r.frames(10);
        assert.deepEqual(r.at(), there, 'it stays while they talk');
        r.stop('bob');
        r.feet.bob = [3, 0, 8];
        // The furthest it gets: it may just be passing here again.
        let gone = 0;
        r.frames(12, () => {
            gone = Math.max(gone, Math.hypot(r.at()[0] - there[0], r.at()[2] - there[2]));
        });
        assert.ok(gone > 1, 'nobody waits: on with its round');
    }));

test('it does not walk away from someone else who waits', async() => {
    const r = await liveRoom(WALKS);
    atStart(r);
    ['ann', 'bob', 'cat'].forEach((me) => {
        r.talk(me);
        r.frames(1);
    });
    r.stop('ann');
    r.frames(6);
    assert.ok(r.away('bob') < 3, `nearer to bob: ${r.away('bob')} m`);
    assert.ok(r.away('cat') < 4.3, `cat still in reach: ${r.away('cat')} m`);
    assert.equal(r.waits('cat'), true);
    r.stop('bob');
    r.frames(6);
    assert.ok(Math.abs(r.away('cat') - 1.3) < 0.05, `then beside cat: ${r.away('cat')} m`);
});

test('with no way to who waited it stays, and talks from there', async() => {
    const r = await liveRoom(WALKS, {names: ['ann', 'bob'], findPath: () => null});
    atStart(r);
    r.talk('ann');
    r.frames(1);
    r.talk('bob');
    r.frames(1);
    const there = r.at();
    r.stop('ann');
    r.frames(5);
    assert.equal(r.has(), 'bob');
    assert.deepEqual(r.at(), there, 'not through the counter');
});

[STANDS, WALKS].forEach((person) => {
    test(`${person.name}: someone waiting who walks off, or leaves the live room, is passed over`, async() => {
        const r = await liveRoom(person);
        if (person.routine) {
            atStart(r);
        }
        ['ann', 'bob', 'cat'].forEach((me) => {
            r.talk(me);
            r.frames(1);
        });
        r.feet.bob = [9, 0, 9];
        r.frames(1);
        assert.deepEqual(r.pages.ann.c.waitersOf(person.id), ['cat'], 'bob walked off');
        r.feet.bob = [3.4, 0, 0.5];
        r.talk('bob');
        r.frames(1);
        assert.deepEqual(r.pages.ann.c.waitersOf(person.id), ['cat', 'bob'], 'back, behind cat');
        r.here.delete('cat');
        r.stop('ann');
        r.frames(1);
        assert.equal(r.has(), 'bob', 'cat left the live room');
    });

    test(`${person.name}: a talker who leaves the live room, or goes quiet, gives way`, async() => {
        const r = await liveRoom(person, {driver: 'cat'});
        if (person.routine) {
            atStart(r);
        }
        ['ann', 'bob', 'cat'].forEach((me) => {
            r.talk(me);
            r.frames(1);
        });
        // Still in the roster, but nothing comes from it any more (its tab hidden, its link down).
        r.silent.add('ann');
        r.frames(TALK_QUIET + 1.5);
        assert.equal(r.has(), 'bob', 'ann went quiet');
        r.silent.delete('ann');
        r.frames(3);
        assert.equal(r.has(), 'bob', 'ann, back, does not take it again');
        assert.equal(r.waits('ann'), true, 'and sees that she waits');
        r.here.delete('bob');
        r.frames(1);
        assert.equal(r.has(), 'cat', 'bob left');
    });

    test(`${person.name}: another browser takes over the driving, and the order stays`, async() => {
        const r = await liveRoom(person, {driver: 'ann'});
        if (person.routine) {
            atStart(r);
        }
        // Not in the order of their names, and the driver among those who wait.
        ['cat', 'ann', 'bob'].forEach((me) => {
            r.talk(me);
            r.frames(1);
        });
        ['bob', 'cat'].forEach((driver) => {
            r.room.driver = driver;
            r.frames(3);
            assert.equal(r.has(), 'cat');
            assert.deepEqual(r.pages[driver].c.waitersOf(person.id).map((who) => who.replace(/^me$/, driver)), ['ann', 'bob']);
        });
        // The driver itself leaves while it has the character.
        r.here.delete('cat');
        r.room.driver = 'bob';
        r.frames(1);
        assert.equal(r.has(), 'ann', 'the longest waiting, not the new driver');
        assert.deepEqual(['ann', 'bob'].map(r.waits), [false, true]);
    });
});

test('the driver changes while the character walks up to who waited: the next one brings it there', async() => {
    const r = await liveRoom(WALKS);
    atStart(r);
    ['ann', 'bob'].forEach((me) => {
        r.talk(me);
        r.frames(1);
    });
    r.stop('ann');
    r.frames(0.6);
    assert.ok(r.away('bob') > 2, 'still on its way');
    r.room.driver = 'cat';
    r.frames(6);
    assert.ok(Math.abs(r.away('bob') - 1.3) < 0.05, `beside bob: ${r.away('bob')} m`);
});

test('a screen reader hears the wait with the line, and the turn when it comes', async() => {
    const r = await liveRoom(STANDS, {names: ['ann', 'bob']});
    r.talk('ann');
    r.frames(1);
    r.talk('bob');
    r.frames(1);
    assert.deepEqual(r.pages.ann.said, ['Guide: Yes?']);
    assert.equal(r.pages.bob.said.length, 1, 'one message, or the second would replace the first');
    assert.equal(r.pages.bob.said[0], 'Guide: Yes? Guide is with someone else.');
    assert.equal(r.pages.bob.sign.attributes['aria-label'], 'Guide is with someone else.');
    r.stop('ann');
    r.frames(1);
    assert.deepEqual(r.pages.bob.said.slice(1), ['Guide is with you now.']);
});

[STANDS, WALKS].forEach((person) => [0.2, 0.7, 1.2, 1.7].forEach((later) =>
    test(`${person.name}: someone who comes in and drives at once keeps the order (${later} s on)`, async() => {
        const r = await liveRoom(person, {names: ['dan', 'ann', 'bob', 'cat'], driver: 'ann'});
        r.here.delete('dan');
        if (person.routine) {
            atStart(r);
        }
        ['ann', 'bob', 'cat'].forEach((me) => {
            r.talk(me);
            r.frames(1.3);
        });
        r.frames(later);
        r.enter('dan');
        r.frames(0.3);
        r.room.driver = 'dan';
        r.frames(4);
        assert.equal(r.has(), 'ann', 'still ann\'s');
        assert.deepEqual(r.pages.dan.c.waitersOf(person.id), ['bob', 'cat']);
        assert.equal(r.pages.ann.said.length, 1, 'and ann heard nothing of it');
        r.stop('ann');
        r.frames(1.5);
        assert.equal(r.has(), 'bob');
    })));

test('a driver whose browser stood still does not take the character back', async() => {
    const r = await liveRoom(STANDS);
    ['ann', 'bob', 'cat'].forEach((me) => {
        r.talk(me);
        r.frames(1);
    });
    // The others go on without ann; ann, awake again, still takes herself for the driver.
    r.freeze('ann', 9);
    r.pages.ann.thinks = 'ann';
    r.room.driver = 'bob';
    r.frames(8.5);
    assert.equal(r.has(), 'bob');
    r.room.driver = 'ann';
    r.frames(3);
    assert.equal(r.has(), 'bob', 'bob keeps it');
    assert.deepEqual(r.pages.ann.c.waitersOf('guide'), ['cat', 'me'], 'and ann is behind cat');
    assert.deepEqual(r.pages.bob.said.slice(1), ['Guide is with you now.'], 'said once');
});

test('a cut scene, or a warning, on the driver\'s screen does not change whose turn it is', async() => {
    const r = await liveRoom(STANDS, {driver: 'cat', feet: {bob: [0.8, 0, 0]}});
    r.frames(1);
    [() => r.pages.cat.c.script('guide', [8, 0, 8], 0), () => r.pages.cat.c.warn('guide', 'Not in here.')].forEach((begin) => {
        begin();
        r.talk('ann');
        r.frames(1);
        r.talk('bob');
        r.frames(7);
        assert.equal(r.has(), 'ann');
        assert.deepEqual(['ann', 'bob'].map(r.waits), [false, true]);
        r.pages.cat.c.release('guide');
        ['ann', 'bob', 'cat'].forEach(r.stop);
        r.frames(1);
    });
});

test('a long way round does not take the character out of the reach of who it goes to', async() => {
    // Bob is 2 m off behind a long counter: the way round leads 6 m away from him.
    const r = await liveRoom(WALKS, {names: ['ann', 'bob'], feet: {bob: [0, 0, -2]},
        findPath: (from, to) => ({points: to[2] < -1 ? [from, [6, 0, 0], [6, 0, -2], to] : [from, to]})});
    atStart(r);
    r.talk('ann');
    r.frames(1);
    r.talk('bob');
    r.frames(1);
    r.stop('ann');
    r.frames(9);
    assert.equal(r.has(), 'bob', 'bob still has it');
    assert.ok(Math.abs(r.away('bob') - 2) < 0.1, `from where it is: ${r.away('bob')} m`);
});

test('who waited closes the talk on the way: the character finds a new way to its round', async() => {
    const ways = [];
    const r = await liveRoom(WALKS, {names: ['ann', 'bob'], findPath: (from, to) => {
        ways.push([from.slice(), to.slice()]);
        return {points: [from, to]};
    }});
    atStart(r);
    // Stopped in the middle of a leg.
    r.frames(3.5);
    const mid = r.at();
    assert.ok(mid[0] > 0.5, `under way: ${mid[0]}`);
    r.feet.ann = [mid[0], 0, 1.2];
    r.feet.bob = [mid[0], 0, -3.5];
    r.talk('ann');
    r.frames(1);
    r.talk('bob');
    r.frames(1);
    r.stop('ann');
    r.frames(1.2);
    assert.ok(r.at()[2] < -0.5, 'on its way to bob');
    ways.length = 0;
    r.stop('bob');
    r.frames(0.3);
    assert.equal(ways.length > 0, true, 'asked for a way');
    assert.ok(ways[0][0][2] < -0.5 && ways[0][1][0] === 10, `from where it is, to its next point: ${JSON.stringify(ways[0])}`);
});

test('someone in its way before a corner: it waits for them, without turning to and fro', async() => {
    const r = await liveRoom(WALKS, {driver: 'cat', feet: {bob: [2.5, 0, -2.5], cat: [2, 0, 0]},
        findPath: (from, to) => ({points: to[2] < -1 && from[2] > -0.1 ? [from, [2.5, 0, 0], to] : [from, to]})});
    r.feet.cat = [0, 0, 9];
    atStart(r);
    r.talk('ann');
    r.frames(1);
    r.talk('bob');
    r.frames(1);
    r.feet.cat = [1.8, 0, 0];
    r.stop('ann');
    let nearest = Infinity;
    r.frames(6, () => {
        nearest = Math.min(nearest, r.away('cat'));
    });
    assert.ok(nearest > 0.7, `kept off: ${nearest} m`);
});

test('a waiting driver\'s own gestures are not made to the one who has the character', async() => {
    const waves = {...STANDS, dialogue: {start: 'a', lines: {a: {text: 'Yes?', gesture: 'wave', replies: []}}}};
    const r = await liveRoom(waves, {driver: 'bob'});
    r.talk('ann');
    r.frames(1);
    r.talk('bob');
    r.frames(1);
    assert.deepEqual([r.pages.ann.gestures, r.pages.cat.gestures], [['wave'], ['wave']], 'ann\'s only');
});
