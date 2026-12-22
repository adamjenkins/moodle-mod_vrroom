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
 * Tests of a character's gestures as someone else in the live room sees them: the real characters.js and live/worldsync.js
 * of two browsers, joined, whichever of the two drives the room. The one who asks the doorman sees him point; the other saw
 * him stand still, facing the one who asked, whenever their own browser was the driver (VR Assign, cm 1651, 2026-12-22):
 * the driver passed a gesture on to the others and never played it itself.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterpeers.test.mjs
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
let buttons = [];
const element = (tag = 'div') => {
    const made = {tag: tag, className: '', classList: {add: noop, remove: noop, toggle: noop, contains: () => false},
        setAttribute: noop, append: noop, appendChild: noop, prepend: noop, removeEventListener: noop, style: {}, dataset: {},
        querySelector: () => null, querySelectorAll: () => [], replaceChildren: noop, textContent: '', contains: () => false,
        focus: noop, offsetWidth: 100, offsetHeight: 50, click: noop,
        addEventListener: (name, act) => {
            if (name === 'click') {
                made.click = act;
            }
        },
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})};
    if (tag === 'button') {
        buttons.push(made);
    }
    return made;
};
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {createWorldSync, JOIN_WAIT} = await import('../../runtime/builtin/amd/src/live/worldsync.js');
const {encode, decode} = await import('../../runtime/builtin/amd/src/live/codec.js');
const {targetSteps} = await import('../../runtime/builtin/amd/src/live/avatarmotion-lazy.js');

const SCENE = {zones: [{id: 'door-cafe', name: 'The Café', center: [-20, 1.4, 0]},
    {id: 'door-post', name: 'The Post Office', center: [20, 1.4, 0]}],
characters: [{id: 'c-doorman', name: 'Doorman', place: {position: [0, 0, 0]}, dialogue: {start: 'a', lines: {
    a: {text: 'Yes?', gesture: 'wave', replies: [{text: 'The post office?', next: 'post'}]},
    post: {text: 'That way.', gesture: 'point', point: 'door-post', replies: [{text: 'And the café?', next: 'cafe'}]},
    cafe: {text: 'Over there.', gesture: 'point', point: 'door-cafe', replies: [{text: 'Thanks', end: 'Bye'}]}}}}]};
const FEET = {asker: [0, 0, 2], watcher: [1.5, 0, 2.5], second: [-1.5, 0, 2.5]};

/**
 * Browsers in one live room, at two frames a second as in the check: the asker's and the watcher's, and more if named.
 *
 * @param {string} driver Who drives the room, by name.
 * @param {string[]} [names] Everyone there (of FEET).
 * @param {Object} [thinks] Who each browser takes for the driver, where it differs: {<name>: driver}; may be changed.
 * @returns {Promise<Object>} {<name>: {c, played: [{name, options}]}, frames(ms), choose(label)}
 */
const liveRoom = async(driver, names = ['asker', 'watcher'], thinks = {}) => {
    buttons = [];
    let now = 1e6;
    const pages = {};
    const queue = [];
    names.forEach((me, i) => {
        const others = names.filter((name) => name !== me);
        const page = {played: [], start: 0};
        const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop,
            gesture: (name, options) => {
                page.played.push({name: name, options: options});
                page.start = now;
                return 1000;
            },
            isPointing: () => {
                const last = page.played[page.played.length - 1];
                return !!last && !!last.options.target && targetSteps(last.name, now - page.start, true).held;
            },
            stopPointing: noop};
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(FEET[me][0], 1.6, FEET[me][2]);
        camera.lookAt(0, 1.6, 0);
        camera.updateMatrixWorld(true);
        page.c = createCharacters(THREE, {camera: camera, canvas: element('canvas'), stage: element(),
            position: () => FEET[me], announce: noop, record: noop, isXr: () => false, onPosts: noop, findPath: () => null,
            loadModel: () => Promise.resolve({createAvatar: () => avatar}), shared: () => true, drives: () => (thinks[me] || driver) === me,
            where: (peer) => (others.includes(peer) ? FEET[peer] : null),
            everyone: () => others.map((id) => ({id: id, feet: FEET[id]})),
            onTalk: (id, on) => page.sync.talk(id, on), onGesture: (id, word) => page.sync.gesture(id, word)});
        const live = {isJoined: () => true, sharesWorld: () => true, selfId: () => me, selfKind: () => 'attempt',
            joinedAt: () => 0, peerIdsIn: () => others, unlinkedPeerIdsIn: () => [],
            peersIn: () => others.length,
            peerKind: () => 'attempt', setNotReady: noop, worldDriver: () => thinks[me] || driver,
            sendWorld: (m) => others.forEach((to) => queue.push([to, me, decode('state', encode('state', m))]))};
        // Each browser picks its own number to count its gestures from; a fixed one here, so no test is left to luck.
        const real = Math.random;
        Math.random = () => (i + 1) / 10;
        page.sync = createWorldSync({physics: null, characters: page.c, live: () => live, sceneid: () => 'street',
            now: () => now, whereIs: (peer) => FEET[peer]});
        Math.random = real;
        page.c.setRoom(new THREE.Group(), SCENE);
        pages[me] = page;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const made = Object.assign(pages, {
        frames: (ms) => {
            for (const end = now + ms; now < end;) {
                now += 500;
                names.forEach((me) => {
                    queue.splice(0).forEach(([to, from, m]) => pages[to].sync.receive(from, m));
                    pages[me].c.update(0.5, now);
                    pages[me].sync.update();
                });
            }
        },
        choose: (label) => buttons.filter((b) => b.textContent.endsWith(label)).pop().click(),
    });
    made.frames(JOIN_WAIT + 3000);
    return made;
};

['asker', 'watcher'].forEach((driver) => test(`the other person sees what the one who asks sees, the ${driver}'s browser driving`,
    async() => {
        const room = await liveRoom(driver);
        assert.ok(room.asker.c.click({x: 0, y: 0}), 'the asker talks to him');
        room.frames(2000);
        const seen = () => room.watcher.played.map((g) => g.name + (g.options.target ? ' ' + g.options.target[0] : ''));
        assert.deepEqual(seen(), ['wave'], 'the wave');
        for (const [ask, x, turned] of [['The post office?', 20, 25], ['And the café?', -20, -25]]) {
            room.choose(ask);
            room.frames(2000);
            const last = room.watcher.played[room.watcher.played.length - 1];
            assert.deepEqual([last.name, last.options.target], ['point', [x, 1.4, 0]], ask);
            assert.equal(last.options.listener, true, 'made to the one who asked');
            ['asker', 'watcher'].forEach((me) => assert.ok(Math.abs(room[me].c.facingOf('c-doorman') - turned) < 1,
                `${ask} turned to it in the ${me}'s browser: ${room[me].c.facingOf('c-doorman')}°`));
        }
        assert.deepEqual(room.asker.played.map((g) => g.name), ['wave', 'point', 'point'], 'and once each for the asker');
        assert.equal(room.watcher.played.length, 3, 'once each for the watcher');
    }));

['asker', 'watcher'].forEach((driver) => test(`one student's first gesture, then another's: a third person sees both, the ${driver}'s `
    + 'browser driving', async() => {
    const room = await liveRoom(driver, ['asker', 'second', 'watcher']);
    assert.ok(room.asker.c.click({x: 0, y: 0}));
    room.frames(2000);
    assert.deepEqual(room.watcher.played.map((g) => g.name), ['wave'], 'the first one\'s wave');
    room.asker.c.close();
    room.frames(2000);
    assert.ok(room.second.c.click({x: 0, y: 0}));
    room.frames(2000);
    assert.deepEqual(room.watcher.played.map((g) => g.name), ['wave', 'wave'], 'and the second one\'s');
}));

[['each takes itself for the driver', {asker: 'asker', watcher: 'watcher'}],
    ['each takes the other for the driver', {asker: 'watcher', watcher: 'asker'}]].forEach(([what, gap]) =>
    test(`a gesture made while the driver changes hands is seen all the same: ${what}`, async() => {
        // Two slow browsers disagreed for 3.7 s (VR Assign's log, cm 1651, 2026-12-22): what was sent then was not taken.
        const thinks = {};
        const room = await liveRoom('watcher', ['asker', 'watcher'], thinks);
        room.asker.c.click({x: 0, y: 0});
        room.frames(2000);
        Object.assign(thinks, gap);
        room.choose('The post office?');
        room.frames(2000);
        Object.assign(thinks, {asker: 'asker', watcher: 'asker'});
        room.frames(4000);
        const seen = room.watcher.played.map((g) => g.name + (g.options.target ? ' ' + g.options.target[0] : ''));
        assert.deepEqual(seen, ['wave', 'point 20'], 'once, at the post office');
        assert.equal(room.asker.played.length, 2, 'and once each for the asker');
    }));

test('a gesture is taken only from the one the character talks to', async() => {
    const room = await liveRoom('watcher', ['asker', 'second', 'watcher'], {});
    room.asker.c.click({x: 0, y: 0});
    room.frames(2000);
    room.second.sync.gesture('c-doorman', 'nod');
    room.frames(2000);
    assert.deepEqual(room.watcher.played.map((g) => g.name), ['wave']);
});
