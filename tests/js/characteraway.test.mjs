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
 * Tests of a standing character that is away from its post in a live room (vrroomruntime_builtin/characters): the browser
 * that drives the room walks it, and says where it is with its poses; every other browser shows it there, and at its own post
 * again when that is over. Its poses go through the codec, and may be lost.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characteraway.test.mjs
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
const element = () => ({style: {}, dataset: {}, className: '', textContent: '', setAttribute: noop, append: noop, appendChild: noop,
    classList: {add: noop, remove: noop, toggle: noop, contains: () => false}, prepend: noop, addEventListener: noop,
    removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], replaceChildren: noop, focus: noop,
    offsetWidth: 100, offsetHeight: 50, getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800,
        bottom: 600})});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createCharacters, BACK_AFTER, STATES} = await import('../../runtime/builtin/amd/src/characters.js');
const {encode, decode} = await import('../../runtime/builtin/amd/src/live/codec.js');

const POST = {position: [0, 0, 0], yaw: 30};
const LINES = {start: 'a', lines: {a: {text: 'This way.', gesture: 'point', point: 'door', lead: true, replies: []}}};
const SCENE = {id: 'hall', zones: [{id: 'door', name: 'The door', center: [12, 1.2, 0], size: [1, 2.4, 2]}], interactables: [],
    characters: [{id: 'cook', name: 'Cook', place: {position: [0, 0, 9]}, dialogue: {start: 'a', lines: {a: {text: 'Hm.'}}},
        routine: {kind: 'patrol', points: [[0, 0, 9], [5, 0, 9]], pause: 1}},
    {id: 'doorman', name: 'Doorman', place: POST, leads: true, dialogue: LINES}]};
const off = (at) => Math.hypot(at[0] - POST.position[0], at[2] - POST.position[2]);

/**
 * Two browsers in the hall. Ann is led: she walks a step behind the doorman.
 *
 * @param {Object} [o] {fps, lost(n) → whether the driver's nth pose is lost, characters}
 * @returns {Promise<Object>}
 */
const hall = async(o = {}) => {
    const {fps = 30, lost = () => false} = o;
    let now = 1e6;
    const real = Date.now;
    Date.now = () => now;
    const r = {driver: 'ann', feet: {ann: [0, 0, 1.2], bob: [3, 0, 5]}, sent: {ann: [], bob: []}, pages: {}, poses: 0, follows: true,
        end: () => {
            Date.now = real;
        }};
    const names = Object.keys(r.feet);
    names.forEach((me) => {
        const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop,
            gesture: noop, stopPointing: noop, isPointing: () => false};
        r.pages[me] = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element(), stage: element(),
            position: () => r.feet[me], announce: noop, record: noop, isXr: () => false, onPosts: noop, canLead: () => true,
            findPath: (from, to) => ({points: [from, to], length: Math.hypot(to[0] - from[0], to[2] - from[2])}),
            canStand: () => true, loadModel: () => Promise.resolve({createAvatar: () => avatar}), drives: () => r.driver === me,
            guidance: () => ({scenes: [], graph: {}, done: () => false, gone: () => false}),
            publish: (list) => r.sent[me].push(list)});
        r.pages[me].setRoom(new THREE.Group(), SCENE);
        r.sent[me].length = 0;
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    r.at = (me) => r.pages[me].state().find((q) => q.id === 'doorman');
    r.run = (seconds, each = noop) => {
        for (let i = 0; i < seconds * fps; i++) {
            now += 1000 / fps;
            names.forEach((me) => r.pages[me].update(1 / fps, now));
            const list = r.sent[r.driver].at(-1);
            const pose = decode('pose', encode('pose', {t: 'p', q: ++r.poses, ts: Math.round(now), m: '3d', sc: 'hall', h: [0, 1.6, 0, 0, 0, 0, 1],
                l: null, r: null, ...(list ? {a: list} : {})}));
            assert.ok(pose, 'the codec takes it');
            names.filter((me) => me !== r.driver && !lost(r.poses)).forEach((me) => r.pages[me].applyRemote(pose.a));
            const guide = r.at('ann');
            if (r.follows && guide.lead) {
                r.feet.ann = guide.lead.step === 'home' ? [9, 0, 6] : [guide.at[0] - 1.5, 0, guide.at[2] + 0.5];
            }
            each();
        }
    };
    return r;
};

[30, 2].forEach((fps) => test(`the others see it walk off with someone, and stand at its post again after (${fps} frames a second)`,
    async() => {
        const r = await hall({fps: fps});
        r.pages.ann.activate();
        let farthest = 0;
        let apart = 0;
        // A guide's step in one frame is short (LEAD_STEP): at 2 frames a second the same walk takes minutes.
        r.run(fps > 10 ? 60 : 400, () => {
            farthest = Math.max(farthest, off(r.at('bob').at));
            apart = Math.max(apart, Math.hypot(r.at('bob').at[0] - r.at('ann').at[0], r.at('bob').at[2] - r.at('ann').at[2]));
        });
        assert.ok(farthest > 8, `bob saw it go ${farthest} m`);
        assert.ok(apart < (fps > 10 ? 0.8 : 2.5), `never far from where it is: ${apart} m`);
        assert.equal(r.at('ann').lead, null, 'over');
        ['ann', 'bob'].forEach((me) => assert.ok(off(r.at(me).at) < 0.05 && Math.abs(r.at(me).facing - POST.yaw) < 3,
            `${me} sees it at its post: ${JSON.stringify(r.at(me))}`));
        r.end();
    }));

test('the end of its way is lost on the network: it is at its post all the same', async() => {
    let from = Infinity;
    const r = await hall({lost: (n) => n > from && n < from + 60});
    r.pages.ann.activate();
    r.run(60, () => {
        if (from === Infinity && (r.at('ann').lead || {}).step === 'home' && off(r.at('ann').at) < 1.5) {
            from = r.poses;
        }
    });
    assert.ok(from < Infinity, 'the last metre was lost');
    assert.ok(off(r.at('bob').at) < 0.03, JSON.stringify(r.at('bob')));
    r.end();
});

test('a browser with nobody away says so once, and is not taken for the driver for ever', async() => {
    const r = await hall();
    SCENE.characters[0].routine.kind = 'stand';
    r.pages.ann.setRoom(new THREE.Group(), SCENE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    r.sent.ann.length = 0;
    r.run(1);
    assert.deepEqual(r.sent.ann, [], 'nothing to send, nothing sent');
    r.pages.ann.activate();
    r.run(60);
    assert.ok(r.sent.ann.length > 100);
    assert.equal(r.sent.ann.at(-1), null, 'the last word: nothing any more');
    assert.equal(r.sent.ann.filter((list) => list === null).length, 1);
    assert.deepEqual(r.sent.bob, [], 'bob never drove');
    SCENE.characters[0].routine.kind = 'patrol';
    r.end();
});

test('the one on its way with someone is sent first, before those on their rounds', async() => {
    const r = await hall();
    assert.equal(r.pages.ann.guides(), 0);
    r.pages.ann.activate();
    r.run(5);
    const list = r.sent.ann.at(-1);
    assert.deepEqual(list.map((a) => a[0]), ['np1', 'np0'], 'the doorman, then the cook on the round');
    assert.equal(list[0][5], STATES.walking);
    assert.equal(r.pages.ann.guides(), 1);
    r.end();
});

test('the driver changes on the way: the next one takes it home from where it is, and the last one follows', async() => {
    const r = await hall();
    r.pages.ann.activate();
    r.run(8);
    const there = off(r.at('bob').at);
    assert.ok(there > 3, `away: ${there}`);
    r.driver = 'bob';
    let jumped = 0;
    let last = r.at('bob').at;
    r.run(40, () => {
        jumped = Math.max(jumped, Math.hypot(r.at('bob').at[0] - last[0], r.at('bob').at[2] - last[2]));
        last = r.at('bob').at;
    });
    assert.ok(jumped < 0.3, `it walks, it does not jump: ${jumped} m in a frame`);
    ['ann', 'bob'].forEach((me) => assert.ok(off(r.at(me).at) < 0.05, `${me}: ${JSON.stringify(r.at(me))}`));
    assert.equal(r.sent.ann.at(-1), null, 'ann no longer sends');
    assert.equal(r.sent.bob.at(-1).some((a) => a[0] === 'np1'), false, 'and bob only while it was away');
    r.end();
});

test('a pose missing now and then does not send it home', async() => {
    const r = await hall({lost: (n) => n % 3 === 0});
    r.pages.ann.activate();
    r.run(4);
    r.pages.bob.applyRemote([]);
    r.run(BACK_AFTER / 2000);
    assert.ok(off(r.at('bob').at) > 1.5, 'still away');
    r.end();
});

/**
 * Bob's page alone, shown the cook's round by the poses of a driver.
 *
 * @returns {Promise<Object>} {c, clock, state, drive(on), pose(x)}
 */
const watching = async() => {
    const clock = {now: 1e6, real: Date.now};
    Date.now = () => clock.now;
    let drives = false;
    const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop};
    const c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element(), stage: element(),
        position: () => [40, 0, 40], announce: noop, record: noop, isXr: () => false, onPosts: noop, people: () => [],
        findPath: (from, to) => ({points: [from, to]}), loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        drives: () => drives});
    c.setRoom(new THREE.Group(), SCENE);
    await new Promise((resolve) => setTimeout(resolve, 0));
    return {c: c, clock: clock, x: () => c.state().find((q) => q.id === 'cook').at[0],
        drive: (on) => {
            drives = on;
        },
        pose: (x, st = STATES.walking) => c.applyRemote([['np0', x, 0, 9, 90, st]])};
};

test('poses that come in a bunch (a slow page) do not throw a walking character metres ahead', async() => {
    const w = await watching();
    let most = 0;
    // Both pages slow, as on the test site: the driver's poses are most of a metre apart, and come together.
    for (let i = 0; i < 40; i++) {
        const at = i * 1.1;
        [0.7, 0].forEach((ago, k) => {
            w.clock.now += k ? 60 : 0;
            w.pose(at - ago * 1.1);
        });
        // Its next frame comes a while after them.
        w.clock.now += 300;
        w.c.update(1, w.clock.now);
        most = Math.max(most, Math.abs(w.x() - at));
        w.clock.now += 640;
    }
    Date.now = w.clock.real;
    assert.ok(most < 1.2, `${most} m from where it is`);
});

test('a browser that takes over at once, before it has shown where the others see it, goes on from there', async() => {
    const w = await watching();
    w.c.update(0.1, w.clock.now);
    w.pose(4);
    w.drive(true);
    w.clock.now += 100;
    w.c.update(0.1, w.clock.now);
    Date.now = w.clock.real;
    assert.ok(Math.abs(w.x() - 4) < 0.3, `at ${w.x()}, not at the start of its round`);
});
