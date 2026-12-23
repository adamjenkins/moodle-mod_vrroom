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
 * Tests of a line that is said to somebody of the room ("to"): speaker and listener look at each other for as long as it
 * lasts (vrroomruntime_builtin/characters).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/saidto.test.mjs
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
    return one;
};
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;
globalThis.vrroomTestStrings = {};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {waysOf} = await import('../../runtime/builtin/amd/src/onfoot.js');

const DIALOGUE = {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}};
const one = (id, position, more = {}) => ({id, name: id, place: {position}, dialogue: DIALOGUE, ...more});
// West stands left, Tesla right, the visitor before them (+z).
const PAIR = [one('west', [-1, 0, 0]), one('tesla', [1, 0, 0])];
const LINE = 'Will your motor run all night?';

/**
 * A room with people and one visitor.
 *
 * @param {Object[]} characters
 * @param {Object} [o] {feet, env, environment}
 * @returns {Promise<Object>} {c, feet, looks (id → the point looked at, or null), at (id → the post), frames(seconds),
 *     off(id, point) (how far, in degrees, somebody's body faces away from a point), sees(id, other)}
 */
const roomOf = async(characters, o = {}) => {
    const feet = o.feet || [0, 0, 2];
    const looks = {};
    let made = 0;
    let now = 1e6;
    const c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element('canvas'), stage: element(),
        position: () => feet, announce: noop, record: noop, isXr: () => false, onPosts: noop,
        findPath: (from, to) => ({points: [from, to]}),
        loadModel: () => Promise.resolve({createAvatar: () => {
            const {id} = characters[made++];
            looks[id] = null;
            return {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, dispose: noop, gesture: noop, sit: noop,
                lookAt: (point) => {
                    looks[id] = point;
                }};
        }}), ...o.env});
    c.setRoom(new THREE.Group(), {characters, environment: o.environment,
        zones: [{id: 'z-door', name: 'the door', center: [6, 1, 0], size: [1, 2, 1]}]});
    await new Promise((resolve) => setTimeout(resolve, 0));
    const at = Object.fromEntries(characters.map((p) => [p.id, p.place.position]));
    const api = {c, feet, looks, at,
        frames(seconds) {
            for (let t = 0; t < seconds - 0.001; t += 0.05) {
                now += 50;
                c.update(0.05, now);
            }
        },
        off(id, [x, , z]) {
            const want = Math.atan2(x - at[id][0], z - at[id][2]) * 180 / Math.PI;
            return Math.abs(((want - c.facingOf(id)) % 360 + 540) % 360 - 180);
        },
        sees: (id, other) => !!looks[id] && Math.hypot(looks[id][0] - at[other][0], looks[id][2] - at[other][2]) < 0.05};
    api.frames(0.2);
    return api;
};

test('speaker and listener turn to each other while a line is said to somebody; then both look at the student again', async() => {
    const room = await roomOf(PAIR);
    assert.equal(room.c.warn('west', LINE, '', 'tesla'), true);
    room.frames(1.5);
    assert.ok(room.off('west', room.at.tesla) < 10, `the speaker is ${room.off('west', room.at.tesla)} degrees off`);
    assert.ok(room.off('tesla', room.at.west) < 10, `the listener is ${room.off('tesla', room.at.west)} degrees off`);
    assert.ok(room.sees('west', 'tesla') && room.sees('tesla', 'west'));
    room.frames(15);
    ['west', 'tesla'].forEach((id) => {
        assert.ok(room.off(id, room.feet) < 10, `${id} is ${room.off(id, room.feet)} degrees off the student`);
        assert.ok(Math.hypot(room.looks[id][0], room.looks[id][2] - 2) < 0.05);
    });
});

test('without "to" the speaker looks at the student, as ever', async() => {
    const room = await roomOf(PAIR);
    room.c.warn('west', LINE, '');
    room.frames(1.5);
    assert.ok(room.off('west', room.feet) < 10);
    assert.ok(room.off('tesla', room.at.west) > 30);
});

test('the answer follows: neither turns to the student in between', async() => {
    const room = await roomOf(PAIR);
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(1.5);
    for (let k = 0; room.c.isBusy('west') && k < 400; k++) {
        room.frames(0.05);
    }
    room.frames(0.15);
    room.c.warn('tesla', 'It will.', '', 'west');
    room.frames(0.2);
    assert.ok(room.off('west', room.at.tesla) < 10 && room.off('tesla', room.at.west) < 10);
    room.frames(1);
    assert.ok(room.sees('west', 'tesla') && room.sees('tesla', 'west'));
});

test('who was not looking at the student stands as before', async() => {
    const room = await roomOf(PAIR, {feet: [0, 0, 4]});
    const was = ['west', 'tesla'].map((id) => room.c.facingOf(id));
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(1.5);
    assert.ok(room.off('tesla', room.at.west) < 10);
    room.feet[2] = 60;
    room.frames(20);
    ['west', 'tesla'].forEach((id, i) => {
        const off = Math.abs(((room.c.facingOf(id) - was[i]) % 360 + 540) % 360 - 180);
        assert.ok(off < 1, `${id} is ${off} degrees off their post`);
        assert.equal(room.looks[id], null);
    });
});

test('who sits turns the head, not the chair', async() => {
    const room = await roomOf([PAIR[0], one('tesla', [1, 0, 0], {place: {spot: 'seat:chair', position: [1, 0, 0]}})],
        {environment: {seats: [{name: 'chair', position: [1, 0.45, 0], yaw: 0, approach: [1, 0, 0.5]}]}});
    const was = room.c.facingOf('tesla');
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(1.5);
    assert.ok(room.sees('tesla', 'west'));
    assert.equal(room.c.facingOf('tesla'), was);
    assert.ok(room.off('west', room.at.tesla) < 10);
});

test('a line too far off for a bubble is read in a notice: they face each other as long as it is there', async() => {
    const room = await roomOf(PAIR, {feet: [0, 0, 40]});
    assert.equal(room.c.warn('west', LINE, '', 'tesla'), false);
    let there = true;
    room.c.address('west', 'tesla', () => there);
    room.frames(2);
    assert.ok(room.off('west', room.at.tesla) < 10 && room.off('tesla', room.at.west) < 10);
    there = false;
    room.frames(4);
    assert.deepEqual([room.looks.west, room.looks.tesla], [null, null]);
});

test('said to nobody of this room, or to themselves: as without "to"', async() => {
    for (const to of ['edison', 'west']) {
        const room = await roomOf(PAIR);
        room.c.warn('west', LINE, '', to);
        room.frames(1.5);
        assert.ok(room.off('west', room.feet) < 10, to);
    }
});

test('who is talking with the student goes on doing so, and the line is said as ever', async() => {
    const room = await roomOf(PAIR);
    // As Enter does it, before Tesla.
    room.feet.splice(0, 3, 1, 0, 1);
    room.c.activate();
    room.frames(1);
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(1.5);
    assert.ok(room.off('tesla', room.feet) < 10);
    assert.ok(room.off('west', room.feet) < 10);
});

test('who stands by looks at the one who speaks, with the head alone, and only from near', async() => {
    const room = await roomOf(PAIR.concat([one('lamme', [0, 0, -1.5]), one('far', [-9, 0, 0])]));
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(1.5);
    assert.ok(room.sees('lamme', 'west'));
    assert.ok(room.off('lamme', room.feet) < 25);
    assert.equal(room.looks.far, null);
});

test('with reduced motion they face each other at once', async() => {
    const room = await roomOf(PAIR, {env: {reduced: () => true}});
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(0.05);
    assert.ok(room.off('west', room.at.tesla) < 1 && room.off('tesla', room.at.west) < 1);
});

test('who walks a round stands still to listen, and walks on after it', async() => {
    const room = await roomOf([PAIR[0], one('tesla', [1, 0, 0], {routine: {kind: 'patrol', points: [[1, 0, 0], [20, 0, 0]], pause: 1}})],
        {feet: [0, 0, 4]});
    room.frames(3);
    const x = room.c.placeOf('tesla')[0];
    assert.ok(x > 1.2, 'on the round');
    room.at.tesla = room.c.placeOf('tesla');
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(1.5);
    assert.ok(Math.abs(room.c.placeOf('tesla')[0] - x) < 0.2, 'stands');
    assert.ok(room.off('tesla', room.at.west) < 10);
    room.frames(12);
    assert.ok(room.c.placeOf('tesla')[0] > x + 1, 'walks on');
});

test('nobody looks at the empty place of somebody who is hidden', async() => {
    const room = await roomOf(PAIR);
    room.c.setState(new Set(['tesla']), {});
    room.c.warn('west', LINE, '', 'tesla');
    room.frames(1.5);
    assert.ok(room.off('west', room.feet) < 10, `the speaker is ${room.off('west', room.feet)} degrees off the student`);
    assert.equal(room.sees('west', 'tesla'), false);
});

test('the listener is hidden, or walks out by the door, while the line is said: looked at until gone, no longer', async() => {
    for (const by of ['', 'z-door']) {
        const room = await roomOf(PAIR);
        room.c.warn('west', LINE.repeat(6), '', 'tesla');
        room.frames(1.5);
        assert.ok(room.sees('west', 'tesla'), by);
        room.c.setState(new Set(['tesla']), {}, {}, new Set(), by ? waysOf([{do: 'hide', target: 'tesla', by}]) : {});
        if (by) {
            room.frames(1);
            assert.ok(room.looks.west[0] > 1.2, 'follows them with the eyes on their way');
        }
        for (let k = 0; room.c.isLeaving('tesla') && k < 400; k++) {
            room.frames(0.05);
        }
        assert.equal(room.c.isLeaving('tesla'), false);
        room.frames(2.5);
        assert.ok(room.c.isBusy('west'), 'the line is still there');
        assert.ok(room.off('west', room.feet) < 10, `${by}: ${room.off('west', room.feet)} degrees off the student`);
        assert.ok(Math.hypot(room.looks.west[0], room.looks.west[2] - 2) < 0.05);
    }
});
