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
 * In the follow view the room is drawn from the follow camera (viewer.js: drawfrom = selfview.camera()). Picks are
 * redirected by selfview (selfviewfollow.test.mjs); this file covers what is put on the screen over the room, or matched
 * to a click by its screen place: those are projected with the camera the room is drawn from, never the eye camera
 * (behaviour: a raised hand's marker clicked and the poke bubble placed, with real cameras; source guard after)
 * (2026-12-15: the raised-hand markers a presenter clicks, the poke bubble over a head, the person menu over a head, the
 * characters' bubbles and name tags, the next-station arrow, label hiding and sizing, and the test hooks screenOf and
 * clickPoint all used the eye camera).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

/** A stand-in for the page: enough elements for the raised hands' controls, their markers and the poke bubble. */
const nothing = new Proxy(function() {
    return undefined;
}, {get: (target, key) => (key === 'width' ? 10 : nothing), apply: () => nothing});
const element = () => {
    const classes = new Set();
    return {
        style: {}, dataset: {}, width: 0, height: 0, textContent: '', className: '',
        classList: {
            add: (...c) => c.forEach((x) => classes.add(x)),
            remove: (...c) => c.forEach((x) => classes.delete(x)),
            contains: (c) => classes.has(c),
            toggle: (c, on) => {
                const v = on === undefined ? !classes.has(c) : !!on;
                if (v) {
                    classes.add(c);
                } else {
                    classes.delete(c);
                }
                return v;
            },
        },
        setAttribute() {}, getAttribute: () => null, removeAttribute() {}, append() {}, appendChild() {},
        replaceChildren() {}, remove() {}, addEventListener() {}, removeEventListener() {}, focus() {}, click() {},
        querySelector: () => null, closest: () => null, contains: () => false,
        getContext: () => nothing,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
    };
};
globalThis.document = globalThis.document || {createElement: element};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createHands} = await import('../../runtime/builtin/amd/src/raisehand.js');
const {createPoke, SEND_MS} = await import('../../runtime/builtin/amd/src/poke.js');

/**
 * The visitor's eyes at the room's middle looking ahead (-z), and the follow view's camera a step behind and above,
 * looking the same way: a head between the two (z 2) is drawn by the follow camera but is behind the eyes.
 *
 * @returns {Object} {eye, follow}
 */
const cameras = () => {
    const eye = new THREE.PerspectiveCamera(60, 800 / 600, 0.05, 200);
    eye.position.set(0, 1.6, 0);
    eye.lookAt(0, 1.6, -5);
    const follow = new THREE.PerspectiveCamera(60, 800 / 600, 0.05, 200);
    follow.position.set(0, 2.4, 4.5);
    follow.lookAt(0, 1.6, -2);
    eye.updateMatrixWorld(true);
    follow.updateMatrixWorld(true);
    return {eye, follow};
};
const HEAD = [0, 1.6, 2];

test('in the follow view a presenter\'s click on a raised hand\'s marker where it is drawn gives that person the floor',
    () => {
    const {eye, follow} = cameras();
    const handlers = {};
    const floors = [];
    const live = {
        isJoined: () => true, carriesFloor: () => true, selfId: () => 'teacher', canPresent: () => false,
        getPeers: () => [{peerid: 'ana', name: 'Ana', connected: true}],
        setFloor: (record) => floors.push(record), setHand() {},
        on: (name, fn) => {
            handlers[name] = fn;
            return () => undefined;
        },
    };
    const scene = new THREE.Scene();
    const hands = createHands(THREE, {
        live: live, root: element(), stage: element(), camera: eye, viewCamera: () => follow, canvas: element(),
        avatars: () => ({getPeerHeads: () => new Map([['ana', HEAD]])}), seat: () => 0, hasStage: () => true,
        isXr: () => false, canPresent: () => true, announce() {}, scene: () => scene,
    });
    handlers.peerstate({peerid: 'ana', state: {hd: 1}});
    hands.update();
    const marker = scene.children.find((c) => c.name === 'vrroom-hand-ana');
    assert.ok(marker && marker.visible, 'the marker is up');
    const drawn = marker.position.clone().project(follow);
    assert.ok(drawn.z < 1 && Math.abs(drawn.x) < 1 && Math.abs(drawn.y) < 1, 'the follow camera draws it');
    assert.equal(hands.click({x: drawn.x, y: drawn.y}), true, 'the click where it is drawn takes it');
    assert.equal(floors.length, 1);
    assert.equal(floors[0].f, 'ana', 'Ana has the floor');
    hands.dispose();
});

test('in the follow view the poke bubble stands over the head where it is drawn', () => {
    const {eye, follow} = cameras();
    const stage = element();
    let bubble = null;
    stage.appendChild = (el) => {
        bubble = el;
    };
    let t = 10000;
    const avatar = {
        poke: () => ({part: 'head', side: -1, at: [0, 0.1, 0], d: [0, 0, 1]}),
        group: {parent: {}},
        headTopWorldPosition: (v) => v.set(HEAD[0], HEAD[1], HEAD[2]),
    };
    const poke = createPoke({THREE: THREE, camera: eye, viewCamera: () => follow, stage: stage, canvas: stage,
        live: null, allowed: true, reduced: () => false, avatars: () => null, character: () => avatar, now: () => t,
        random: () => 0.5});
    for (let i = 0; i < 20 && !poke.state().bubble; i++) {
        t += SEND_MS + 1;
        poke.pokeCharacter('anna', avatar, HEAD, [0, 0, -1]);
    }
    assert.ok(poke.state().bubble, 'the bubble is up');
    poke.update();
    const top = new THREE.Vector3(HEAD[0], HEAD[1] + 0.12, HEAD[2]).project(follow);
    assert.equal(bubble.style.visibility, '', 'shown, not hidden as behind the eyes');
    assert.ok(Math.abs(parseFloat(bubble.style.left) - (top.x + 1) / 2 * 800) < 1, `left ${bubble.style.left}`);
    assert.ok(Math.abs(parseFloat(bubble.style.top) - (1 - top.y) / 2 * 600) < 1, `top ${bubble.style.top}`);
    poke.dispose();
});

const src = (name) => readFileSync(new URL(`../../runtime/builtin/amd/src/${name}`, import.meta.url), 'utf8');

test('nothing over the room is projected from the eye camera: raised hands, the poke bubble, the person menu, the viewer',
    () => {
    for (const name of ['raisehand.js', 'poke.js', 'personview.js', 'viewer.js']) {
        const s = src(name);
        const eye = s.match(/\.project\((env\.|options\.)?camera\)/g) || [];
        assert.deepEqual(eye, [], `${name} projects from the eye camera`);
        assert.equal(/setFromMatrixColumn\(env\.camera\.matrixWorld/.test(s), false, `${name} takes an axis of the eye camera`);
    }
});

test('the viewer hands the drawn camera to raised hands, the poke, the person menu, the characters and the room\'s labels, '
    + 'and uses it in the hooks', () => {
    const s = src('viewer.js');
    assert.match(s, /const viewCamera = \(\) => \(!xrmode && selfview && selfview\.active\(\) \? selfview\.camera\(\) : camera\);/,
        'in a headset the eye camera, whatever selfview says');
    assert.equal((s.match(/viewCamera: \(\) => viewCamera\(\)/g) || []).length, 3, 'raisehand, poke and the person menu');
    assert.match(s, /view: \(\) => \(cutsceneview \? cutsceneview\(\) : null\) \|\| viewCamera\(\),/,
        'the characters\' bubbles and name tags: a cut scene\'s camera, else the drawn one');
    assert.match(s, /declutter\(xrmode \? null : viewCamera\(\)/);
    assert.match(s, /makeWay\(viewCamera\(\)/);
    const hooks = s.slice(s.indexOf('screenOf: (point) => {'), s.indexOf('clickPoint: (point) => {') + 400);
    assert.equal((hooks.match(/\.project\(viewCamera\(\)\)/g) || []).length, 2, 'screenOf and clickPoint');
});

test('raised hands and the poke fall back to the eye camera when no drawn camera is given', () => {
    assert.match(src('raisehand.js'),
        /const view = \(\) => \(typeof env\.viewCamera === 'function' && env\.viewCamera\(\)\) \|\| env\.camera;/);
    assert.match(src('poke.js'), /\.project\(\(typeof env\.viewCamera === 'function' && env\.viewCamera\(\)\) \|\| env\.camera\)/);
});
