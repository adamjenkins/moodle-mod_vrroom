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
 * Tests of a character pointing something out to the visitor it talks to (vrroomruntime_builtin/characters): the body
 * stays half turned while the arm is out, the look follows the visitor, and the point ends early when another line
 * starts, the bubble closes or the visitor goes round behind (the owner, 2026-12-22: "turn his face back towards the
 * user while he's still pointing").
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/characterpointtalk.test.mjs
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
const {gestureLength, pointSteps, POINT_OUT} = await import('../../runtime/builtin/amd/src/live/avatarmotion-lazy.js');

const DIALOGUE = {start: 'a', lines: {
    a: {text: 'Yes?', replies: [{text: 'The post office?', next: 'post'}]},
    post: {text: 'That way.', gesture: 'point', point: 'door-post', replies: [{text: 'And the café?', next: 'cafe'},
        {text: 'I see', next: 'plain'}]},
    cafe: {text: 'Over there.', gesture: 'point', point: 'door-cafe', replies: [{text: 'Thanks', end: 'Bye'}]},
    plain: {text: 'Good.', replies: [{text: 'Bye', end: 'Bye'}]},
}};

/**
 * A doorman at the origin asked for the post office (to +x) by a visitor two metres in front of him (+z), with an avatar
 * that keeps what it is told and times a point as the real one does.
 *
 * @returns {Promise<Object>} {c, told, visitor, frames(ms), choose(label)}
 */
const asked = async() => {
    buttons = [];
    let now = 0;
    const told = {gesture: null, start: 0, look: null, stops: 0};
    const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop,
        lookAt: (p) => {
            told.look = p;
        },
        gesture: (name, options) => {
            told.gesture = {name: name, options: options};
            told.start = now;
            return gestureLength(name, options);
        },
        isPointing: () => !!told.gesture && pointSteps(now - told.start, !!told.gesture.options.listener).held,
        stopPointing: () => {
            told.stops += told.gesture ? 1 : 0;
            told.gesture = null;
        }};
    const visitor = [0, 0, 2];
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 2);
    camera.updateMatrixWorld(true);
    const c = createCharacters(THREE, {camera: camera, canvas: element('canvas'), stage: element(),
        position: () => visitor, announce: noop, record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => Promise.resolve({createAvatar: () => avatar}), findPath: () => null});
    c.setRoom(new THREE.Group(), {zones: [{id: 'door-post', center: [20, 1.4, 0]}, {id: 'door-cafe', center: [-20, 1.4, 0]}],
        characters: [{id: 'doorman', name: 'Doorman', place: {position: [0, 0, 0]}, dialogue: DIALOGUE}]});
    await new Promise((resolve) => setTimeout(resolve, 0));
    const room = {c: c, told: told, visitor: visitor,
        frames: (ms) => {
            for (const end = now + ms; now < end;) {
                now += 50;
                c.update(0.05, now);
            }
        },
        choose: (label) => buttons.filter((b) => b.textContent.endsWith(label)).pop().click()};
    room.frames(2000);
    assert.ok(c.click({x: 0, y: 0}), 'the click talks to him');
    room.choose('The post office?');
    return room;
};
const facing = (room) => room.c.facingOf('doorman');

test('he stays half turned to the post office while the arm is out, looking at the visitor wherever they walk', async() => {
    const room = await asked();
    assert.equal(room.told.gesture.options.listener, true);
    room.frames(1500);
    assert.ok(Math.abs(facing(room) - 45) < 1, `half way to the door: ${facing(room)}°`);
    room.visitor[0] = -1;
    room.frames(100);
    assert.equal(room.told.look[0], -1, 'the look follows the visitor');
    room.frames(POINT_OUT.look + POINT_OUT.back);
    assert.ok(Math.abs(facing(room) - 45) < 1, 'still turned as he looks back');
    room.frames(5000);
    assert.ok(Math.abs(facing(room) - Math.atan2(-1, 2) * 180 / Math.PI) < 2, `then back to the visitor: ${facing(room)}°`);
});

test('asked for the next place while he still points, he turns to that one from the visitor', async() => {
    const room = await asked();
    room.frames(1500);
    room.choose('And the café?');
    assert.deepEqual(room.told.gesture.options.target, [-20, 1.4, 0]);
    assert.equal(room.told.gesture.options.side, 1, 'the arm on the café\'s side');
    room.frames(1000);
    assert.ok(Math.abs(facing(room) + 45) < 1, `half way to the café from the visitor: ${facing(room)}°`);
});

test('a line with no point, a closed bubble and a visitor gone round behind each end the point', async() => {
    const ends = {
        'a plain line': (room) => room.choose('I see'),
        'the bubble closed': (room) => room.c.close(),
        'gone round behind': (room) => {
            room.visitor[0] = -1.5;
            room.visitor[2] = -1.5;
            room.frames(100);
        },
    };
    for (const [what, act] of Object.entries(ends)) {
        const room = await asked();
        room.frames(1500);
        assert.equal(room.told.stops, 0, what);
        act(room);
        assert.equal(room.told.stops, 1, what + ': the arm comes down');
    }
});
