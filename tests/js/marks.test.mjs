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
 * Tests of the marks over a person's head (vrroomruntime_builtin/live/avatarmodel-lazy setMutedMark(), setTalkMark(),
 * setGroupMark(); the layer's, kept for an avatar built later) and of the layer's peerAt(ray).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/marks.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/** A page for the avatar's canvases: drawing on them does nothing. */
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

// The layer reads the clock from window.performance, as in a browser.
globalThis.window = globalThis.window || globalThis;

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createAvatar, MARKS, markColour} = await import('../../runtime/builtin/amd/src/live/avatarmodel-lazy.js');
const {createAvatarLayer} = await import('../../runtime/builtin/amd/src/live/avatars-lazy.js');

const still = {h: [0, 1.6, 0, 0, 0, 0, 1], l: null, r: null};

test('the marks over the head: shown side by side under the ring, hidden again, never clicked, never a ghost', () => {
    const a = createAvatar(THREE, null, {seed: 'marks'});
    try {
        a.setPose(still, '3d');
        const marks = a.group.getObjectByName('marks');
        const sprite = (which) => a.group.getObjectByName('mark-' + which);
        const shown = () => MARKS.order.filter((w) => sprite(w).visible);
        assert.deepEqual(shown(), [], 'none at first');
        a.setMutedMark('everyone');
        assert.deepEqual(shown(), ['muted']);
        assert.equal(sprite('muted').center.x, 0.5, 'alone: in the middle');
        a.setTalkMark(true);
        a.setGroupMark('#3D8BFD');
        assert.deepEqual(shown(), ['muted', 'talk', 'group']);
        // On screen from left to right (a larger centre draws the sprite further left), whichever way it is seen from.
        assert.ok(sprite('muted').center.x > sprite('talk').center.x && sprite('talk').center.x > sprite('group').center.x,
            'side by side');
        assert.ok(Math.abs(sprite('muted').center.x + sprite('group').center.x - 1) < 1e-9, 'centred');
        a.setPose(still, '3d');
        const ring = a.group.getObjectByName('ring');
        assert.ok(marks.position.y < ring.position.y, 'under the speaking ring, which goes above them');
        assert.ok(marks.position.y - 1.6 < 1, 'near the head');
        // Not a click target.
        const hits = [];
        MARKS.order.forEach((w) => sprite(w).raycast(new THREE.Raycaster(), hits));
        assert.equal(hits.length, 0);
        // Flying through walls the marks keep their own look.
        a.setFlyMode('noclip');
        a.setPose(still, '3d');
        assert.equal(sprite('talk').children.length, 0, 'no ghost depth pass');
        assert.equal(sprite('talk').material.opacity, 1);
        // Off one by one; an unknown kind or a bad colour is none.
        a.setTalkMark(false);
        assert.deepEqual(shown(), ['muted', 'group']);
        a.setMutedMark('loud');
        a.setGroupMark('red');
        assert.deepEqual(shown(), []);
        assert.equal(markColour('#AbCdEf'), '#abcdef');
        assert.equal(markColour('#abc'), null);
    } finally {
        a.dispose();
    }
});

test('a microphone its owner switched off shows no mark over the head (the name tag\'s dot shows it)', () => {
    const a = createAvatar(THREE, null, {seed: 'mic'});
    try {
        a.setPose(still, '3d');
        ['off', 'muted', 'on'].forEach((state) => {
            a.setMicState(state);
            a.setPose(still, '3d');
            assert.equal(a.group.getObjectByName('mark-muted').visible, false, 'mic ' + state + ': no muted mark');
        });
    } finally {
        a.dispose();
    }
});

test('the marks sit just above the name tag, as tall on screen as it from afar; the speaking ring goes above them', () => {
    const a = createAvatar(THREE, null, {seed: 'size', name: 'Ana'});
    try {
        a.setPose(still, '3d');
        a.setMutedMark('everyone');
        a.setPose(still, '3d');
        const group = a.group.getObjectByName('marks');
        const sprite = a.group.getObjectByName('mark-muted');
        const label = a.group.getObjectByName('label');
        const ring = a.group.getObjectByName('ring');
        const at = (distance) => {
            const camera = new THREE.PerspectiveCamera();
            camera.position.set(0, 1.9, -distance);
            camera.updateMatrixWorld(true);
            label.onBeforeRender(null, null, camera);
            sprite.onBeforeRender(null, null, camera);
            return {size: MARKS.size * group.scale.y, bottom: group.position.y - MARKS.size * group.scale.y / 2,
                tag: label.scale.y, tagtop: label.position.y + label.scale.y * (1 - label.center.y)};
        };
        const near = at(1.6);
        assert.ok(Math.abs(near.size - MARKS.size) < 1e-9, 'near: its own size');
        assert.ok(near.bottom > near.tagtop && near.bottom - near.tagtop < 0.03, 'just above the tag: '
            + (near.bottom - near.tagtop).toFixed(3));
        [6, 9].forEach((d) => {
            const far = at(d);
            assert.ok(far.size >= far.tag * 0.95, d + ' m: at least as tall as the tag (' + far.size.toFixed(2) + ' m, tag '
                + far.tag.toFixed(2) + ' m)');
            assert.ok(far.bottom > far.tagtop, d + ' m: still above the tag');
        });
        assert.ok(at(40).size <= MARKS.size * MARKS.most + 1e-9, 'capped');
        a.setSpeaking(1);
        at(1.6);
        assert.ok(ring.position.y > group.position.y + MARKS.size / 2, 'the speaking ring above the marks');
    } finally {
        a.dispose();
    }
});

test('the layer keeps a person\'s marks for their avatar built later; peerAt finds standing and seated people', () => {
    const real = globalThis.performance.now;
    let at = 1000;
    globalThis.performance.now = () => at;
    const handlers = {};
    const peers = [{peerid: 'p1', name: 'Ana', appearance: '', picture: '', assets: ''}];
    const live = {
        on: (type, handler) => {
            handlers[type] = handler;
            return () => delete handlers[type];
        },
        isJoined: () => true,
        getPeers: () => peers,
        getPeerName: () => 'Ana',
        sendPose: () => true,
        setLocalMode: () => null,
    };
    const root = new THREE.Group();
    const layer = createAvatarLayer(THREE, {live: live, camera: new THREE.PerspectiveCamera(), getRoomRoot: () => root,
        getSceneId: () => 'room1'});
    try {
        layer.setMutedMark('p1', 'mine');
        layer.setGroupMark('p1', '#20c997');
        layer.setTalkMark('', true);
        let q = 0;
        for (let t = 0; t < 1500; t += 33) {
            at += 33;
            handlers.pose({peerid: 'p1', pose: {q: ++q, ts: at, h: [1, 1.6, -2, 0, 0, 0, 1], l: null, r: null,
                sc: 'room1', m: '3d'}});
            layer.update(0.033, at);
        }
        const avatar = layer.avatarOf('p1');
        assert.ok(avatar, 'built');
        const visible = (which) => avatar.group.getObjectByName('mark-' + which).visible;
        assert.equal(visible('muted'), true, 'kept muted mark');
        assert.equal(visible('group'), true, 'kept group mark');
        assert.equal(visible('talk'), false);
        layer.setTalkMark('p1', true);
        assert.equal(visible('talk'), true, 'set on a built avatar');
        // Their own microphone off (their state's mic): the mark stays as set, none comes from it.
        layer.setMutedMark('p1', null);
        handlers.peerstate({peerid: 'p1', state: {mic: 'off', sc: 'room1', m: '3d'}});
        at += 33;
        layer.update(0.033, at);
        assert.equal(visible('muted'), false, 'own mic off: no mark');
        // A ray at the standing person's chest finds them; peerAt is not limited to seated people as pokeTarget is.
        root.updateMatrixWorld(true);
        const ray = new THREE.Ray(new THREE.Vector3(1, 1.3, 2), new THREE.Vector3(0, 0, -1));
        assert.equal(layer.peerAt(ray).peerid, 'p1');
        assert.equal(layer.pokeTarget(ray), null, 'standing: no poke');
        const miss = new THREE.Ray(new THREE.Vector3(3, 1.3, 2), new THREE.Vector3(0, 0, -1));
        assert.equal(layer.peerAt(miss), null);
    } finally {
        globalThis.performance.now = real;
        layer.dispose();
    }
});
