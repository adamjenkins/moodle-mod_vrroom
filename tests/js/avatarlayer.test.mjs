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
const {createAvatarLayer} = await import('../../runtime/builtin/amd/src/live/avatars-lazy.js');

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
