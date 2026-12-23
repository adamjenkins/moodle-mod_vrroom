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
 * Tests of poking an avatar (vrroomruntime_builtin/poke, live/avatarmotion-lazy pokeRegion()/pokeFrame(),
 * live/avatarmodel-lazy poke()): the part hit, the flinch and its settling, the five-poke bubble and talking first.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/poke.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {POKE, pokeRegion, pokeWeight, pokeFrame} from '../../runtime/builtin/amd/src/live/avatarmotion-lazy.js';
import {createAvatar} from '../../runtime/builtin/amd/src/live/avatarmodel-lazy.js';
import {createPoke, pokeCounter, isRepeat, shouldPlayPoke, REPEAT_MS, SEND_MS, POKE as COUNTS}
    from '../../runtime/builtin/amd/src/poke.js';

/** A page for the avatar's canvases (its face, name tag): drawing on them does nothing. */
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' ? 10 : nothing), apply: () => nothing});
const canvasContext = () => new Proxy({}, {
    get: (target, key) => (key in target ? target[key] : nothing),
    set: (target, key, value) => {
        target[key] = value;
        return true;
    },
});
globalThis.document = globalThis.document || {
    createElement: () => ({width: 0, height: 0, getContext: canvasContext}),
};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

// A seated body in its own frame (facing -Z, x to its right): left side 0, right side 1.
const JOINTS = {
    head: [0, 0.62, 0], headradius: 0.12, neck: [0, 0.42, 0], hips: [0, -0.25, 0],
    shoulders: [[-0.17, 0.36, 0], [0.17, 0.36, 0]], elbows: [[-0.22, 0.1, -0.05], [0.22, 0.1, -0.05]],
    wrists: [[-0.18, -0.05, -0.25], [0.18, -0.05, -0.25]], knees: [[-0.1, -0.3, -0.45], [0.1, -0.3, -0.45]],
    ankles: [[-0.1, -0.75, -0.45], [0.1, -0.75, -0.45]],
};

test('the part a poke hits is the one nearest the point', () => {
    assert.deepEqual(pokeRegion([0.02, 0.66, -0.1], JOINTS), {part: 'head', side: -1});
    assert.deepEqual(pokeRegion([0, 0.9, 0], JOINTS), {part: 'head', side: -1}, 'over the head (a hat)');
    assert.deepEqual(pokeRegion([0.17, 0.38, -0.08], JOINTS), {part: 'shoulder', side: 1});
    assert.deepEqual(pokeRegion([-0.17, 0.38, 0.08], JOINTS), {part: 'shoulder', side: 0}, 'from behind');
    assert.deepEqual(pokeRegion([0, 0.15, -0.13], JOINTS), {part: 'chest', side: -1});
    assert.deepEqual(pokeRegion([0, 0.1, 0.13], JOINTS), {part: 'chest', side: -1}, 'the back');
    assert.deepEqual(pokeRegion([-0.21, 0.02, -0.16], JOINTS), {part: 'arm', side: 0}, 'the left forearm');
    assert.deepEqual(pokeRegion([0.25, 0.18, -0.03], JOINTS), {part: 'arm', side: 1}, 'the right upper arm');
    assert.deepEqual(pokeRegion([0.1, -0.28, -0.5], JOINTS), {part: 'leg', side: 1}, 'the right knee');
});

test('a flinch rises quickly, settles back to nothing by POKE.settle, and changes speed smoothly', () => {
    assert.equal(pokeWeight(0), 0);
    assert.ok(pokeWeight(POKE.rise) > 0.99);
    assert.equal(pokeWeight(POKE.settle), 0);
    assert.equal(pokeWeight(POKE.settle + 500), 0);
    // A trunk 0.6 m tall, poked three times in quick succession: the head's path, at 60 fps.
    const dt = 1000 / 60;
    const pokes = [0, 300, 520].map((at) => ({part: 'chest', side: -1, push: [0, 0, 1], at: at}));
    const ys = [];
    for (let t = 0; t <= 2000; t += dt) {
        ys.push(0.6 * Math.sin(pokeFrame(pokes, t).lean));
    }
    let worst = 0;
    for (let i = 2; i < ys.length; i++) {
        worst = Math.max(worst, Math.abs(ys[i] - 2 * ys[i - 1] + ys[i - 2]) / (dt / 1000) ** 2);
    }
    assert.ok(worst < 500, 'the head changes speed at ' + Math.round(worst) + ' m/s²');
    assert.equal(pokeFrame(pokes, 520 + POKE.settle).lean, 0, 'back where it was');
});

test('a flinch goes away from the push, and stays a flinch however many pokes come at once', () => {
    const at = POKE.rise;
    const one = (part, side, push) => pokeFrame([{part: part, side: side, push: push, at: 0}], at);
    assert.ok(one('chest', -1, [0, 0, 1]).lean > 0.07, 'pushed in the chest from the front, it leans back');
    assert.ok(one('chest', -1, [0, 0, -1]).lean < -0.07, 'pushed from behind, forwards');
    assert.ok(one('shoulder', 1, [0, 0, 1]).turn < -0.1, 'the right shoulder pushed back turns the chest to the right');
    assert.ok(one('shoulder', 0, [0, 0, 1]).turn > 0.1, 'the left one to the left');
    const head = one('head', -1, [1, 0, 0]);
    assert.ok(head.head.roll < -0.1, 'the head pushed from its left tips over to its right');
    assert.ok(one('head', -1, [0, 0, 1]).head.pitch > 0.1, 'from the front, back');
    const arm = one('arm', 0, [0, 0, 1]);
    assert.ok(arm.hands[0][2] > 0.04 && arm.hands[1][2] === 0, 'only the poked hand moves, the way it was pushed');
    const many = pokeFrame(Array.from({length: 20}, () => ({part: 'chest', side: -1, push: [0, 0, 1], at: 0})), at);
    assert.ok(many.lean <= POKE.lean && many.lean > 0.9 * POKE.lean);
});

test('an avatar flinches where it is poked and settles back to just where it was', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const a = createAvatar(THREE, null, {seed: 'pk'});
    try {
        const pose = {h: [0, 1.28, 0, 0, 0, 0, 1], l: null, r: null};
        a.setPose({h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null}, '3d');
        // Standing (a scripted character) it is poked too: the head, and the body hanging from it, give.
        assert.equal(a.poke([0, 1.3, -0.2], [0, 0, 1]).part, 'chest', 'standing: poked in the chest');
        a.sit({position: [0, 0.46, 0], yaw: 0});
        for (let i = 0; i < 200; i++) {
            at += 1000 / 60;
            a.setPose(pose, '3d');
        }
        const head = () => a.group.getObjectByName('head').position.toArray();
        const rest = head();
        // From in front of the seated avatar (it faces the way the seat's yaw puts it), into the chest.
        const chest = a.poke([0, rest[1] - 0.35, -0.3], [0, 0, 1]) || a.poke([0, rest[1] - 0.35, 0.3], [0, 0, -1]);
        assert.ok(chest, 'seated: poked');
        assert.equal(chest.part, 'chest');
        const path = [];
        for (let t = 0; t <= POKE.settle + 200; t += 1000 / 60) {
            at += 1000 / 60;
            a.setPose(pose, '3d');
            path.push(head());
        }
        const moved = Math.max(...path.map((p) => Math.hypot(p[0] - rest[0], p[1] - rest[1], p[2] - rest[2])));
        assert.ok(moved > 0.05 && moved < 0.25, 'the head moves ' + moved.toFixed(3) + ' m with the trunk');
        const back = path[path.length - 1];
        assert.ok(Math.hypot(back[0] - rest[0], back[1] - rest[1], back[2] - rest[2]) < 1e-3, 'and comes back');
        // A poke given in the avatar's own frame (from another browser) picks the same part.
        assert.deepEqual(a.pokeLocal(chest.at, chest.d, 0), {part: 'chest', side: -1});
    } finally {
        globalThis.performance.now = real;
        a.dispose();
    }
});

test('five pokes in a row bring the bubble; four do not; a pause starts the count again', () => {
    const c = pokeCounter();
    const hits = [0, 500, 1000, 1500].map((t) => c.hit(t, 0.5));
    assert.deepEqual(hits.map((h) => h.bubble), [-1, -1, -1, -1]);
    const fifth = c.hit(2000, 0.5);
    assert.equal(fifth.count, COUNTS.count);
    assert.ok(fifth.bubble >= 0 && fifth.bubble < COUNTS.messages);
    assert.equal(c.hit(2500, 0.5).count, 1, 'the bubble starts the count again');
    const d = pokeCounter();
    [0, 1000, 2000, 3000].forEach((t) => d.hit(t, 0.5));
    assert.equal(d.hit(3000 + COUNTS.within + 1, 0.5).count, 1, 'a long pause: the count starts again');
});

test('the bubble never says the same thing twice running', () => {
    const c = pokeCounter();
    let last = -1;
    let t = 0;
    const seen = new Set();
    for (let i = 0; i < 200; i++) {
        let shown = -1;
        for (let k = 0; k < COUNTS.count; k++) {
            t += 400;
            shown = c.hit(t, (i * 0.37) % 1).bubble;
        }
        assert.notEqual(shown, last, 'bubble ' + i);
        seen.add(shown);
        last = shown;
    }
    assert.equal(seen.size, COUNTS.messages, 'all ten are used');
});

test('a scripted character talks first: only a quick second click with its bubble open is a poke', () => {
    assert.equal(isRepeat(null, 'anna', 1000, true), false, 'the first click talks');
    assert.equal(isRepeat({id: 'anna', at: 1000}, 'anna', 1000 + REPEAT_MS, true), true);
    assert.equal(isRepeat({id: 'anna', at: 1000}, 'anna', 1000 + REPEAT_MS + 1, true), false, 'too slow: talks');
    assert.equal(isRepeat({id: 'anna', at: 1000}, 'anna', 1300, false), false, 'its bubble closed: talks');
    assert.equal(isRepeat({id: 'anna', at: 1000}, 'ben', 1300, true), false, 'another character: talks');
});

/** A stand-in for the page, enough for the bubble. */
const fakeDocument = () => {
    const element = () => ({
        className: '', textContent: '', style: {}, dataset: {}, parentNode: null,
        classList: {add() {}, remove() {}},
        setAttribute() {}, appendChild() {}, remove() {},
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
    });
    return {createElement: element, stage: element()};
};

test('with the room\'s "Avatars react to pokes" off nothing is poked, nothing sent, others\' pokes not played', () => {
    const doc = fakeDocument();
    const realdoc = globalThis.document;
    globalThis.document = doc;
    try {
        const sent = [];
        const handlers = {};
        const live = {setPoke: (pk) => sent.push(pk), carries: () => true, localTime: (p, s) => s,
            on: (name, fn) => {
                handlers[name] = fn;
                return () => undefined;
            }};
        let poked = 0;
        const avatar = {poke: () => {
            poked++;
            return {part: 'chest', side: -1, at: [0, 0.1, -0.15], d: [0, 0, 1]};
        }, pokeLocal: () => {
            poked++;
            return {part: 'chest', side: -1};
        }, group: {parent: {}}};
        let t = 10000;
        const make = (allowed, reduced = false) => createPoke({THREE: THREE, camera: new THREE.PerspectiveCamera(),
            stage: doc.stage, canvas: doc.stage, live: live, allowed: allowed, reduced: () => reduced,
            avatars: () => ({pokeTarget: () => ({peerid: 'p2', avatar: avatar, point: [0, 1, 0]}), avatarOf: () => avatar}),
            character: () => avatar, now: () => t, random: () => 0.5});
        const off = make(false);
        assert.equal(off.click({x: 0, y: 0}), false, 'a click on a person falls through');
        assert.equal(off.pokeCharacter('anna', avatar, [0, 1, 0], [0, 0, 1]), false);
        handlers.peerstate({peerid: 'p3', state: {pk: {p: 'p2', at: [0, 0.1, -0.15], d: [0, 0, 1], s: t, n: 1, b: -1}}});
        assert.equal(poked, 0);
        assert.deepEqual(sent, []);
        off.dispose();

        const on = make(true);
        assert.equal(on.click({x: 0, y: 0}), true);
        assert.equal(poked, 1);
        const pk = sent[0];
        assert.equal(pk.p, 'p2');
        assert.deepEqual(pk.at, [0, 0.1, -0.15]);
        assert.deepEqual(pk.d, [0, 0, 1]);
        assert.equal(pk.b, -1);
        assert.ok(Number.isInteger(pk.n) && pk.n >= 0 && pk.s > 0);
        t += 100;
        assert.equal(on.click({x: 0, y: 0}), true, 'too soon: taken, not played or sent');
        assert.equal(sent.length, 1);
        t += SEND_MS;
        assert.equal(on.pokeCharacter('anna', avatar, [0, 1, 0], [0, 0, 1]), true);
        assert.equal(sent[1].p, 'c:anna');
        // Others' pokes: played once each, not with reduced motion.
        const before = poked;
        const record = {p: 'c:anna', at: [0, 0.1, -0.15], d: [0, 0, 1], s: t, n: 7, b: 3};
        handlers.peerstate({peerid: 'p3', state: {pk: record}});
        handlers.peerstate({peerid: 'p3', state: {pk: record}});
        assert.equal(poked, before + 1);
        assert.equal(on.state().bubble.target, 'c:anna');
        on.dispose();
        const still = make(true, true);
        handlers.peerstate({peerid: 'p4', state: {pk: Object.assign({}, record, {n: 8})}});
        assert.equal(poked, before + 1, 'reduced motion: others\' pokes are not played');
        still.dispose();
    } finally {
        globalThis.document = realdoc;
    }
    assert.equal(shouldPlayPoke(null, {at: [0, 0, 0], d: [0, 0, 1], n: 1}, 1500, 0), false, 'too old');
});

test('the pokes of somebody I muted are not shown to me', () => {
    const doc = fakeDocument();
    const realdoc = globalThis.document;
    globalThis.document = doc;
    try {
        const handlers = {};
        const live = {setPoke: () => undefined, carries: () => true, localTime: (p, s) => s, on: (name, fn) => {
            handlers[name] = fn;
            return () => undefined;
        }};
        let played = 0;
        const avatar = {pokeLocal: () => {
            played++;
            return {part: 'chest', side: -1};
        }, group: {parent: {}}};
        const poke = createPoke({THREE: THREE, camera: new THREE.PerspectiveCamera(), stage: doc.stage, canvas: doc.stage,
            live: live, allowed: true, reduced: () => false, hidden: (id) => id === 'muted', avatars: () => null,
            character: () => avatar, now: () => 10000, random: () => 0.5});
        const state = {pk: {p: 'c:anna', at: [0, 0.1, -0.15], d: [0, 0, 1], s: 10000, n: 1, b: 3}};
        handlers.peerstate({peerid: 'muted', state: state});
        assert.equal(played, 0);
        assert.equal(poke.state().bubble, null, 'nor the bubble');
        handlers.peerstate({peerid: 'other', state: state});
        assert.equal(played, 1);
        poke.dispose();
    } finally {
        globalThis.document = realdoc;
    }
});
