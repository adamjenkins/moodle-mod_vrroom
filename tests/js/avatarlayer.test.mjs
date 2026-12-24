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
 * Tests of the avatar layer's raise-hand calls (vrroomruntime_builtin/live/avatars-lazy): setHandRaised() on a
 * person's avatar, kept for an avatar built later, the own state, and getPeerHeads() (the top of each
 * drawn head, a hat included).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/avatarlayer.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const canvases = [];

/** Prototype of the stand-in canvas gradients: their colour stops go to the log of their canvas. */
const GRADIENT = {
    addColorStop(...args) {
        this.log.push(['addColorStop', ...args]);
    },
};

/**
 * A stand-in 2D context that logs every call and every property set.
 *
 * @param {Array[]} log Where the calls go: [name, ...arguments].
 * @returns {Object}
 */
const context = (log) => new Proxy({}, {
    get: (target, key) => {
        if (key in target) {
            return target[key];
        }
        if (key === 'measureText') {
            return () => ({width: 10});
        }
        if (key === 'createRadialGradient' || key === 'createLinearGradient') {
            return (...args) => {
                log.push([key, ...args]);
                const gradient = Object.create(GRADIENT);
                Object.defineProperty(gradient, 'log', {value: log, enumerable: false});
                return gradient;
            };
        }
        return (...args) => {
            log.push([key, ...args]);
        };
    },
    set: (target, key, value) => {
        target[key] = value;
        log.push(['set', key, value]);
        return true;
    },
});

globalThis.document = {
    createElement: () => {
        const canvas = {width: 0, height: 0, log: []};
        canvas.getContext = () => context(canvas.log);
        canvases.push(canvas);
        return canvas;
    },
};


// The layer reads the clock from window.performance, as in a browser.
globalThis.window = globalThis;

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createAvatarLayer, glanceChoice, aloftAt, stepFlight, FLIGHT, holdPoints, HELD} = await import('../../runtime/builtin/amd/src/live/avatars-lazy.js');

/**
 * A stand-in live controller: events by type, one peer, joined.
 *
 * @param {Object[]} peers The peer list.
 * @returns {Object}
 */
const fakeLive = (peers) => {
    const handlers = {};
    return {
        handlers: handlers,
        on: (type, handler) => {
            handlers[type] = handler;
            return () => delete handlers[type];
        },
        isJoined: () => true,
        getPeers: () => peers,
        getPeerName: (id) => (peers.find((p) => p.peerid === id) || {}).name || '',
        sendPose: () => true,
        setLocalMode: () => null,
    };
};

test('somebody whose browser says nothing for a minute stands where they stood, until the server says they are gone', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const peers = [{peerid: 'p1', name: 'Ana', appearance: '', picture: '', assets: ''}];
    const live = fakeLive(peers);
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    try {
        let q = 0;
        const pass = (ms, talking) => {
            for (let t = 0; t < ms; t += 100) {
                at += 100;
                if (talking) {
                    live.handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at, h: [1, 1.6, -2, 0, 0, 0, 1], l: null, r: null,
                        sc: 'room1', m: '3d'}});
                }
                layer.update(0.1, at);
            }
        };
        pass(1500, true);
        const avatar = root.children.find((o) => o.visible);
        assert.ok(avatar, 'drawn');
        const stood = avatar.position.clone();
        for (const seconds of [5, 20, 40, 60]) {
            pass(seconds === 5 ? 5000 : 20000, false);
            assert.equal(avatar.visible, true, `in the picture after ${seconds} seconds and more`);
        }
        assert.ok(avatar.position.distanceTo(stood) < 0.05, `moved ${avatar.position.distanceTo(stood).toFixed(2)} m`);
        // The server's word: gone.
        peers.length = 0;
        live.handlers.peerleft({peerid: 'p1'});
        pass(3000, false);
        assert.ok(!avatar.visible || !avatar.parent, 'gone');
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});

test('raise hand: setHandRaised on a person, kept for an avatar built later; the own state; head tops', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const peers = [{peerid: 'p1', name: 'Ana', appearance: JSON.stringify({schema: 'vrroom-avatar/1', hat: 'tophat'}),
        picture: '', assets: ''}];
    const live = fakeLive(peers);
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    try {
        // Before the person's avatar exists: the wish is kept.
        layer.setHandRaised('p1', true);
        assert.equal(layer.isHandRaised('p1'), true);
        // Their poses arrive; the avatar is built and drawn.
        let q = 0;
        const step = (ms) => {
            for (let t = 0; t < ms; t += 33) {
                at += 33;
                live.handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at, h: [1, 1.6, -2, 0, 0, 0, 1], l: null, r: null,
                    sc: 'room1', m: '3d'}});
                layer.update(0.033, at);
            }
        };
        step(1500);
        const avatar = root.children.find((o) => o.visible);
        assert.ok(avatar, 'drawn');
        const hand = () => avatar.getObjectByName('righthand').parent.position.y;
        assert.ok(hand() > 1.8, 'built with the hand up: ' + hand().toFixed(2));
        // The head top: above the head, the top hat counted, at the person's place.
        const heads = layer.getPeerHeads();
        assert.equal(heads.size, 1);
        const top = heads.get('p1');
        assert.ok(Math.abs(top[0] - 1) < 0.05 && Math.abs(top[2] + 2) < 0.05, top.join(' '));
        assert.ok(top[1] > 1.6 + 0.2 && top[1] < 2.1, 'over the top hat: ' + top[1].toFixed(2));
        // Down again.
        layer.setHandRaised('p1', false);
        step(800);
        assert.equal(layer.isHandRaised('p1'), false);
        assert.ok(hand() < 1.3, 'lowered: ' + hand().toFixed(2));
        // The own one: only the state (no own avatar here); null and 'self' alike; bad ids ignored.
        layer.setHandRaised(null, true);
        assert.equal(layer.isHandRaised('self'), true);
        layer.setHandRaised('self', false);
        assert.equal(layer.isHandRaised(null), false);
        layer.setHandRaised('', true);
        layer.setHandRaised(42, true);
        assert.equal(layer.isHandRaised(''), false);
        // In another room the person is not listed.
        live.handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at + 33, h: [1, 1.6, -2, 0, 0, 0, 1], l: null, r: null,
            sc: 'room2', m: '3d'}});
        at += 33;
        layer.update(0.033, at);
        assert.equal(layer.getPeerHeads().size, 0);
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
    assert.equal(layer.getPeerHeads().size, 0, 'nothing after dispose');
});

test('dance button: the move list, playing a move part way, a late arrival joining it, stopping, refusals', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const peers = [{peerid: 'p1', name: 'Ana', appearance: '', picture: '', assets: ''},
        {peerid: 'p2', name: 'Ben', appearance: '', picture: '', assets: ''}];
    const live = fakeLive(peers);
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    let q = 0;
    const step = (ms, ids) => {
        for (let t = 0; t < ms; t += 33) {
            at += 33;
            ids.forEach((id, i) => live.handlers.pose({peerid: id, pose: {q: ++q, ts: at, h: [i, 1.6, -2, 0, 0, 0, 1], l: null,
                r: null, sc: 'room1', m: '3d'}}));
            layer.update(0.033, at);
        }
    };
    try {
        // The list: the menu's order, the wave first, each with its label key, seated flag, hat flag and length.
        const list = layer.moveList();
        assert.equal(list[0].name, 'wave');
        assert.ok(list.some((m) => m.name === 'macarena' && m.ms === 7200 && !m.seated));
        assert.deepEqual(list[0].label, {key: 'move_wave', component: 'local_vravatar'});
        assert.equal(list.find((m) => m.name === 'hattip').hat, true);
        assert.deepEqual(layer.moveList(true).map((m) => m.name), ['wave']);
        assert.equal(list.some((m) => m.name === 'floss'), false);
        // p1 is drawn; a Macarena started 2 s ago plays from there.
        step(1200, ['p1']);
        assert.equal(layer.playMove('p1', 'macarena', 2000), 7200);
        assert.equal(layer.playingMove('p1'), 'macarena');
        step(300, ['p1']);
        // 2.3 s in the hands are on the shoulders (the fifth beat), not out in front as at the start.
        const avatar = root.children.find((o) => o.visible);
        const hand = avatar.getObjectByName('righthand').parent.position;
        assert.ok(hand.y > 1.15, 'right hand up at the shoulder: ' + hand.y.toFixed(2));
        // Stopped: it fades out within a quarter of a second.
        layer.stopMove('p1');
        assert.equal(layer.playingMove('p1'), '');
        step(400, ['p1']);
        // p2 arrives late, while their move is on: their avatar is built joining it part way.
        assert.equal(layer.playMove('p2', 'spin', 500), 2400);
        step(400, ['p1', 'p2']);
        assert.equal(layer.playingMove('p2'), 'spin');
        // Refused: an unknown name, one already over, a raised hand, a bad id.
        assert.equal(layer.playMove('p1', 'floss', 0), 0);
        assert.equal(layer.playMove('p1', 'jump', 5000), 0);
        layer.setHandRaised('p1', true);
        assert.equal(layer.playMove('p1', 'jump', 0), 0);
        layer.setHandRaised('p1', false);
        assert.equal(layer.playMove('', 'jump', 0), 0);
        // The own one: the state only.
        assert.equal(layer.playMove('self', 'twist', 0), 3900);
        assert.equal(layer.playingMove(null), 'twist');
        layer.stopMove(null);
        assert.equal(layer.playingMove('self'), '');
        layer.setHandRaised(null, true);
        assert.equal(layer.playMove(null, 'twist', 0), 0);
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});

test('glances: not everyone at once (each person by their own chance and wait), the same choice every time', () => {
    // The rule by itself: over 200 people, near a talker about three in four look, far away about a third; a walker
    // close by, about three in five; the waits spread over 0.2 to 2.2 s; asked again, the same answer.
    const share = (distance, talking) => {
        const all = [...Array(200).keys()].map((k) => glanceChoice('p' + k, 'talker', 1, distance, talking));
        return {go: all.filter((c) => c.go).length / all.length, waits: all.map((c) => c.wait)};
    };
    const near = share(1, true);
    const far = share(8, true);
    const walker = share(2, false);
    assert.ok(near.go > 0.6 && near.go < 0.85, 'near: ' + near.go);
    assert.ok(far.go > 0.22 && far.go < 0.48, 'far: ' + far.go);
    assert.ok(walker.go > 0.47 && walker.go < 0.73, 'walker: ' + walker.go);
    assert.ok(Math.min(...near.waits) >= 200 && Math.max(...near.waits) <= 2200);
    assert.ok(Math.max(...near.waits) - Math.min(...near.waits) > 1500, 'the waits spread');
    assert.deepEqual(glanceChoice('p7', 'talker', 3, 2, true), glanceChoice('p7', 'talker', 3, 2, true));
    // A new round is a new chance: someone who did not look may look the next time.
    const rounds = [...Array(10).keys()].map((r) => glanceChoice('p1', 'talker', r, 3, true).go);
    assert.ok(rounds.includes(true) && rounds.includes(false), rounds.join(' '));

    // In the layer: twelve people standing still in a ring 2 to 5 m round someone who starts talking. Their heads turn
    // to the talker over time, not together, and not everyone's at first.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const ring = [...Array(12).keys()].map((k) => ({peerid: 'r' + k, name: 'R' + k, appearance: '', picture: '', assets: ''}));
    const peers = [{peerid: 'talker', name: 'T', appearance: '', picture: '', assets: ''}].concat(ring);
    const live = fakeLive(peers);
    let talking = false;
    live.getVoice = () => ({getLevel: (id) => (talking && id === 'talker' ? 0.5 : 0), setPeerPose: () => null});
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    const place = (k) => {
        const angle = k / 12 * Math.PI * 2;
        const r = 2 + (k % 4);
        return [Math.sin(angle) * r, 1.6, Math.cos(angle) * r];
    };
    // Each faces the middle (yaw towards the talker at the origin), but a little aside, so a glance turns the head.
    const facing = (k) => {
        const p = place(k);
        const yaw = Math.atan2(p[0], p[2]) + 0.5;
        return [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
    };
    let q = 0;
    const turned = new Map();
    const step = (ms) => {
        for (let t = 0; t < ms; t += 33) {
            at += 33;
            q++;
            live.handlers.pose({peerid: 'talker', pose: {q: q, ts: at, h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null, sc: 'room1', m: '3d'}});
            ring.forEach((p, k) => {
                live.handlers.pose({peerid: p.peerid, pose: {q: q, ts: at, h: place(k).concat(facing(k)), l: null, r: null,
                    sc: 'room1', m: '3d'}});
            });
            layer.update(0.033, at);
        }
    };
    try {
        step(3000);
        // How far (radians) a head looks away from the talker at the origin.
        const off = (head) => {
            const at3 = head.getWorldPosition(new THREE.Vector3());
            const ahead = new THREE.Vector3(0, 0, -1).applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
            return ahead.angleTo(new THREE.Vector3(-at3.x, 1.6 - at3.y, -at3.z));
        };
        const rest = new Map();
        root.updateMatrixWorld(true);
        root.children.forEach((o) => {
            const head = o.getObjectByName('head');
            const p = head ? head.getWorldPosition(new THREE.Vector3()) : null;
            if (head && Math.hypot(p.x, p.z) > 1) {
                rest.set(o, off(head));
            }
        });
        assert.equal(rest.size, 12, 'the ring drawn');
        talking = true;
        const began = at;
        const seen = [];
        for (let n = 0; n < 12; n++) {
            step(250);
            // A head that has turned towards the talker counts as having glanced (once, the first time).
            root.updateMatrixWorld(true);
            rest.forEach((before, o) => {
                if (!turned.has(o) && off(o.getObjectByName('head')) < before - 0.2) {
                    turned.set(o, at - began);
                }
            });
            seen.push(turned.size);
        }
        const times = [...turned.values()];
        // Not all, not none; spread over more than a second; never most of them in one quarter second.
        assert.ok(turned.size >= 3 && turned.size <= 11, 'glanced: ' + turned.size + ' of ' + rest.size + ' (' + seen.join(' ') + ')');
        assert.ok(Math.max(...times) - Math.min(...times) >= 1000, 'spread: ' + times.join(' '));
        const most = Math.max(...seen.map((v, k) => v - (k ? seen[k - 1] : 0)));
        assert.ok(most <= Math.ceil(turned.size / 2), 'at most half in a quarter second: ' + seen.join(' '));
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});

test('flying peers: aloft over a walk floor, over none, in a flat room; taking off and landing wait FLIGHT.dwell', () => {
    // A walk mesh with a floor at 0 everywhere and a gallery at 4 m over x > 10 (floorAt: nearest within 1 m).
    const floors = (x) => (x > 10 ? [0, 4] : [0]);
    const floorAt = (x, z, near) => {
        const best = floors(x).reduce((b, y) => (b === null || Math.abs(y - near) < Math.abs(b - near) ? y : b), null);
        return Math.abs(best - near) <= 1 ? best : null;
    };
    // Standing, and a tall person in a headset: on the floor.
    assert.deepEqual(aloftAt(floorAt, [0, 1.6, 0], false), {aloft: false, near: 0, below: 0, found: true});
    assert.equal(aloftAt(floorAt, [0, 2.0, 0], false).aloft, false);
    // Hovering 0.9 m up: the floor is near, but they are aloft.
    assert.equal(aloftAt(floorAt, [0, 2.5, 0], true).aloft, true);
    // High up: aloft, the floor found below for the shadow; over the gallery, the gallery.
    assert.deepEqual(aloftAt(floorAt, [0, 12.3, 0], false), {aloft: true, near: null, below: 0, found: true});
    assert.equal(aloftAt(floorAt, [12, 9, 0], true).below, 4);
    // Standing on the gallery: not aloft.
    assert.equal(aloftAt(floorAt, [12, 5.6, 0], true).aloft, false);
    // Over no floor at all (outside the walls): aloft once the room is known to have a walk floor.
    const none = () => null;
    assert.deepEqual(aloftAt(none, [0, 1.6, 0], true), {aloft: true, near: null, below: null, found: false});
    // A flat room (no walk mesh, no floor ever found): by the head's height, the floor at 0 under a flier.
    assert.equal(aloftAt(none, [0, 1.6, 0], false).aloft, false);
    assert.deepEqual(aloftAt(none, [0, FLIGHT.high + 0.1, 0], false), {aloft: true, near: null, below: 0, found: false});
    assert.deepEqual(aloftAt(none, [0, FLIGHT.low - 0.1, 0], false), {aloft: true, near: null, below: null, found: false});
    assert.equal(aloftAt(null, [0, 6, 0], false).aloft, true);
    // Dwell: a blip shorter than FLIGHT.dwell changes nothing; a steady state does, both ways.
    const state = {flying: false, since: 0};
    assert.equal(stepFlight(state, true, 1000), false);
    assert.equal(stepFlight(state, false, 1200), false);
    assert.equal(stepFlight(state, true, 1400), false);
    assert.equal(stepFlight(state, true, 1400 + FLIGHT.dwell - 1), false);
    assert.equal(stepFlight(state, true, 1400 + FLIGHT.dwell), true);
    assert.equal(stepFlight(state, false, 3000), true);
    assert.equal(stepFlight(state, false, 3000 + FLIGHT.dwell), false);
});

test('carrying a log with another: the hands close on the person\'s own grip, either side of it along the log, carried low, with no second name tag', () => {
    // A 2 m log, turned a quarter (its own x runs along the room's -Z), its near end in front of p1, who faces it
    // (owner's picture, 2026-12-15: the helper reached at air 2 m away, at the log's middle). The grip is the near end
    // (85 % of the half length from the middle), in the log's own frame.
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const live = fakeLive([{peerid: 'p1', name: 'Aiko', appearance: '', picture: '', assets: ''}]);
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    try {
        let q = 0;
        const step = (ms) => {
            for (let t = 0; t < ms; t += 33) {
                at += 33;
                live.handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at, h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null,
                    sc: 'room1', m: '3d'}});
                layer.update(0.033, at);
            }
        };
        step(1000);
        const avatar = root.children.find((o) => o.visible);
        const log = new THREE.Mesh(new THREE.BoxGeometry(2, 0.16, 0.16));
        log.position.set(0, 1.0, -1.3);
        log.rotation.y = Math.PI / 2;
        root.add(log);
        const grip = {at: [-0.85, 0, 0], along: [1, 0, 0]};
        layer.setHeld('p1', [{key: 'log', object: log, hand: null, grip: grip}]);
        step(800);
        const hands = () => ['lefthand', 'righthand'].map((n) => avatar.getObjectByName(n).parent.getWorldPosition(new THREE.Vector3()));
        const on = (want, what) => hands().forEach((h, i) => assert.ok(h.distanceTo(want[i]) < 0.12, `${what}: the ` +
            `${i ? 'right' : 'left'} hand ${h.distanceTo(want[i]).toFixed(3)} m off (at ${h.toArray().map((v) => v.toFixed(2))})`));
        // In the room the grip is at (0, 1, -0.45) and the log points straight ahead: its end carried, a hand either side
        // of it (HELD.across, 7 cm), not 0.4 m on along it, out of reach.
        on([new THREE.Vector3(-0.07, 1, -0.45), new THREE.Vector3(0.07, 1, -0.45)], 'the log ahead');
        // Turned across the body (the log's middle to the right), the hands HELD.grip (0.2 m) either side along it.
        log.rotation.y = 0;
        log.position.set(0.85, 1.0, -0.45);
        step(800);
        on([new THREE.Vector3(-0.2, 1, -0.45), new THREE.Vector3(0.2, 1, -0.45)], 'the log across');
        // Carried low, as a heavy log is (MAVR Overseer, 2026-12-15, carry7: "a heavy log is carried low, at hip or waist
        // height with arms nearly straight down"): the grip 0.65 m under the eyes and 0.25 m ahead. The hands go down to
        // it, HELD.front (0.2 m) ahead of the head at least, not pushed out to arm's length.
        log.position.set(0.85, 0.95, -0.25);
        step(800);
        on([new THREE.Vector3(-0.2, 0.95, -0.25), new THREE.Vector3(0.2, 0.95, -0.25)], 'the log carried low');
        // No name over a piece several carry: each holder's own tag is just over it (carry7: the small tags repeated them).
        const tags = () => root.children.filter((o) => o.name === 'vrroom-nametag' && o.visible !== false);
        assert.equal(tags().length, 0, 'no name tag over a log carried with a grip');
        // A bad grip is no grip: the log is held as any wide thing (both hands, across it), with its holder's name over it.
        layer.setHeld('p1', [{key: 'log', object: log, hand: null, grip: {at: [0, 0], along: [0, 0, 0]}}]);
        step(100);
        assert.equal(tags().length, 1, 'the holder\'s name over a thing held without a grip');
        // Exactly: a log across the body 0.22 m ahead is held where it is (HELD.front 0.2), not pushed out to 0.3 m.
        const low = holdPoints([{at: [0, 0.95, -0.22], half: 1, grip: {at: [0, 0.95, -0.22], along: [1, 0, 0]}}],
            [0, 1.6, 0], 0);
        low.forEach((h, i) => assert.ok(Math.abs(h[2] + 0.22) < 1e-9 && Math.abs(h[1] - 0.95) < 1e-9,
            `held low and close: the ${i ? 'right' : 'left'} hand at ${h.map((v) => v.toFixed(3))}, not 0.22 m ahead`));
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});

test('holding: which hand takes what, a wide thing in both, setHeld reaches the hand and lets go; dropped when taken out of the room', () => {
    // Facing -Z (yaw 0): +X is the right.
    assert.deepEqual(holdPoints([{at: [0.3, 1, -0.5], half: 0}], [0, 1.6, 0], 0), [null, [0.3, 1, -0.5]]);
    assert.deepEqual(holdPoints([{at: [-0.3, 1, -0.5], half: 0}], [0, 1.6, 0], 0), [[-0.3, 1, -0.5], null]);
    // In the middle: the right hand.
    assert.deepEqual(holdPoints([{at: [0, 1, -0.5], half: 0}], [0, 1.6, 0], 0), [null, [0, 1, -0.5]]);
    // Facing +Z (half a turn), the same thing at +X is on the left.
    assert.equal(holdPoints([{at: [0.3, 1, 0.5], half: 0}], [0, 1.6, 0], Math.PI)[1], null);
    // Wide: both hands, one on each side.
    const wide = holdPoints([{at: [0, 1, -0.5], half: 0.3}], [0, 1.6, 0], 0);
    assert.ok(Math.abs(wide[0][0] + 0.3) < 1e-9 && Math.abs(wide[1][0] - 0.3) < 1e-9);
    // Two: the one further left in the left hand, whatever the order given; a third is ignored.
    const two = holdPoints([{at: [0.2, 1, -0.5], half: 0}, {at: [-0.1, 1, -0.5], half: 0}, {at: [9, 9, 9], half: 0}],
        [0, 1.6, 0], 0);
    assert.deepEqual(two, [[-0.1, 1, -0.5], [0.2, 1, -0.5]]);
    assert.deepEqual(holdPoints([], [0, 1.6, 0], 0), [null, null]);
    assert.deepEqual(holdPoints(null, [0, 1.6, 0], 0), [null, null]);
    assert.equal(HELD.max, 2);

    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const peers = [{peerid: 'p1', name: 'Ana', appearance: '', picture: '', assets: ''}];
    const live = fakeLive(peers);
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    try {
        let q = 0;
        const step = (ms) => {
            for (let t = 0; t < ms; t += 33) {
                at += 33;
                live.handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at, h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null,
                    sc: 'room1', m: '3d'}});
                layer.update(0.033, at);
            }
        };
        step(1000);
        const avatar = root.children.find((o) => o.visible);
        const hand = () => avatar.getObjectByName('righthand').parent.getWorldPosition(new THREE.Vector3());
        const resting = hand();
        // A small thing in front, a little to the right, held at chest height.
        const thing = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1));
        thing.position.set(0.15, 1.1, -0.45);
        root.add(thing);
        layer.setHeld('p1', [{key: 'cup', object: thing, hand: null}]);
        step(600);
        assert.ok(hand().distanceTo(thing.position) < 0.12, 'reached: ' + hand().distanceTo(thing.position).toFixed(3));
        assert.ok(avatar.getObjectByName('lefthand').parent.getWorldPosition(new THREE.Vector3()).y < 1.1, 'left hand rests');
        // Taken out of the room without a setHeld(): the hand goes back.
        root.remove(thing);
        step(600);
        assert.ok(hand().distanceTo(resting) < 0.08, 'let go: ' + hand().distanceTo(resting).toFixed(3));
        // A wide tray: both hands.
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.4));
        tray.position.set(0, 1.0, -0.45);
        root.add(tray);
        layer.setHeld('p1', [{key: 'tray', object: tray, hand: null}]);
        step(600);
        const left = avatar.getObjectByName('lefthand').parent.getWorldPosition(new THREE.Vector3());
        assert.ok(left.x < -0.15 && hand().x > 0.15 && Math.abs(left.y - 1.0) < 0.12, 'both hands on the sides');
        // setRoom forgets it; so does setHeld([]) and the peer leaving (nothing kept).
        layer.setHeld('p1', []);
        step(600);
        assert.ok(hand().distanceTo(resting) < 0.08, 'put down');
        layer.setHeld('p1', [{key: 'tray', object: tray, hand: null}]);
        layer.setRoom(root, 'room1');
        step(600);
        assert.ok(hand().distanceTo(resting) < 0.08, 'forgotten on setRoom');
        // Bad input changes nothing.
        layer.setHeld('', [{object: tray}]);
        layer.setHeld('p1', [{key: 'x', object: {}}]);
        layer.setHeld('p1', 'tray');
        step(100);
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});

test('a rider sits on the seat that goes along with them, their wave goes on, and they stand up when they get off', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const live = fakeLive([{peerid: 'p1', name: 'Ana', appearance: '', picture: '', assets: ''}]);
    const root = new THREE.Group();
    let seat = null;
    const asked = [];
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1', rideSeat: (id, head) => {
            asked.push([id, head]);
            return seat;
        }});
    let q = 0;
    let z = 0;
    const step = (ms, eyes, speed, rides) => {
        for (let t = 0; t < ms; t += 33) {
            at += 33;
            z -= speed * 0.033;
            seat = rides ? {position: [0, eyes - 0.8, z], yaw: 0, ground: 0} : null;
            live.handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at, h: [0, eyes, z, 0, 0, 0, 1], l: null, r: null,
                sc: 'room1', m: '3d'}});
            layer.update(0.033, at);
        }
        root.updateMatrixWorld(true);
    };
    const leg = () => new THREE.Box3().setFromObject(root.children.find((o) => o.visible).getObjectByName('leftleg'));
    const forwards = () => leg().max.z - leg().min.z;
    try {
        step(1500, 1.2, 0, true);
        assert.equal(asked.at(-1)[0], 'p1');
        assert.ok(forwards() > 0.4, `the thighs lie forwards: ${forwards()}`);
        assert.ok(layer.playMove('p1', 'wave', 0) > 0);
        const started = leg().max.z;
        step(700, 1.2, 2, true);
        assert.ok(leg().max.z < started - 0.8, `the body goes along: ${started} to ${leg().max.z}`);
        assert.equal(layer.playingMove('p1'), 'wave');
        step(1500, 1.6, 0, false);
        assert.ok(forwards() < 0.4, `they stand: ${forwards()}`);
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});
