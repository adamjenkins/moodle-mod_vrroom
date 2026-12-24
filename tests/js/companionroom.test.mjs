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
 * Somebody who walks with the visitor, in a room (vrroomruntime_builtin/characters): they come along from room to room, can be
 * talked to at any time, stand by in others' talks, wait where a rule leaves them, are nobody's obstacle, and in a live room are
 * the visitor's own.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/companionroom.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
globalThis.vrroomTestStrings = {...globalThis.vrroomTestStrings, personjoins: '{$a} walks with you.'};
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');

const settled = () => new Promise((resolve) => setTimeout(resolve, 5));
const TALK = {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}};
const person = (id, at, more = {}) => ({id: id, name: id[0].toUpperCase() + id.slice(1), place: {position: at}, dialogue: TALK,
    ...more});
const ROOMS = () => [
    {id: 'road', characters: [person('ada', [6, 0, -6]), person('harrand', [2, 0, -5])], spawn: [{id: 'start', position: [0, 0, 0], yaw: 0}],
        zones: []},
    {id: 'inn', characters: [person('host', [-4, 0, -4])], spawn: [{id: 'door', position: [0, 0, 0], yaw: 0}],
        zones: [{id: 'hearth', center: [5, 1, 5], size: [2, 2, 2]}]},
];

/**
 * A visitor's page with the activity's rooms.
 *
 * @param {Object} [more] More of the characters' env.
 * @param {Object[]} [rooms]
 * @returns {Object} {c, enter(id), rules(places, ways), walk(seconds, vx, vz), of(id), feet, said, told, talking()}
 */
const pageOf = (more = {}, rooms = ROOMS()) => {
    document.activeElement = null;
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    const stage = new El('div');
    const page = {said: [], told: [], groups: {}, feet: [0, 0, 0], now: 1000, places: {}, looks: {}, heads: {}};
    const look = (yaw = camera.rotation.y) => {
        camera.rotation.y = yaw;
        camera.position.set(page.feet[0], 1.6, page.feet[2]);
        camera.updateMatrixWorld();
    };
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => page.feet,
        announce: (text) => page.said.push(text), record: () => undefined, isXr: () => false, onPosts: () => undefined,
        rooms: () => rooms, onTalk: (id, on) => page.told.push([id, on]),
        loadModel: () => Promise.resolve({createAvatar: (three, looks, {seed}) => ({group: (page.groups[seed] = new THREE.Group()),
            setPose: ({h}) => (page.heads[seed] = h), update: () => undefined, lookAt: (at) => (page.looks[seed] = at), dispose: () => undefined})}),
        ...more});
    page.c = c;
    page.look = look;
    page.enter = async(id, at = [0, 0, 0]) => {
        page.feet = at;
        look();
        c.setRoom(new THREE.Group(), rooms.find((room) => room.id === id));
        await settled();
        page.walk(0.1);
    };
    page.rules = (places, ways = {}) => {
        page.places = places;
        c.setState(new Set(), places, {}, new Set(), ways);
    };
    page.walk = (seconds, vx = 0, vz = 0) => {
        for (let t = 0; t < seconds; t += 0.05) {
            page.feet = [page.feet[0] + vx * 0.05, 0, page.feet[2] + vz * 0.05];
            look();
            page.now += 50;
            c.update(0.05, page.now);
        }
    };
    page.of = (id) => c.state().find((one) => one.id === id);
    page.gap = (id) => Math.hypot(page.of(id).at[0] - page.feet[0], page.of(id).at[2] - page.feet[2]);
    page.bubble = stage.querySelector('.vrroom-npc-bubble');
    page.talking = () => (page.bubble.classList.contains('d-none') ? '' : page.bubble.querySelector('.vrroom-npc-name').textContent);
    return page;
};
const WITH = {harrand: '@visitor'};

test('somebody a rule sends to the visitor walks over, comes along, and is there in the next room', async() => {
    const page = pageOf();
    await page.enter('road');
    page.walk(1, 0, 0);
    assert.deepEqual(page.of('harrand').at, [2, 0, -5]);
    page.rules(WITH);
    assert.deepEqual(page.said.slice(-1), ['Harrand walks with you.']);
    page.walk(0.3);
    assert.ok(page.gap('harrand') > 3.5, 'they walk: they are not there at once');
    page.walk(6);
    assert.ok(page.gap('harrand') < 3, page.gap('harrand'));
    page.walk(10, 0, 1.4);
    assert.ok(page.gap('harrand') < 3.5, page.gap('harrand'));
    await page.enter('inn');
    assert.ok(page.gap('harrand') < 2.5 && page.groups.harrand.visible);
    page.walk(8, 1.4, 0);
    assert.ok(page.gap('harrand') < 3.5, page.gap('harrand'));
    // Ada stayed.
    assert.equal(page.of('ada'), undefined);
});

test('left at a place they wait there, in whichever room that is, and go home when a rule sends them', async() => {
    const page = pageOf();
    await page.enter('inn');
    page.rules(WITH);
    await settled();
    page.walk(1);
    assert.ok(page.gap('harrand') < 3, 'who joins from another room is there');
    page.rules({harrand: 'hearth'});
    assert.deepEqual(page.of('harrand').at, [5, 0, 5]);
    page.walk(5, -1.4, 0);
    assert.deepEqual(page.of('harrand').at, [5, 0, 5]);
    await page.enter('road');
    assert.equal(page.of('harrand').hidden, true);
    assert.equal(page.groups.harrand.visible, false);
    await page.enter('inn');
    assert.deepEqual([page.of('harrand').at, page.of('harrand').hidden], [[5, 0, 5], false]);
    page.rules({harrand: '@home'});
    assert.equal(page.of('harrand').hidden, true, 'home is on the road');
    await page.enter('road');
    assert.deepEqual([page.of('harrand').at, page.of('harrand').hidden], [[2, 0, -5], false]);
});

test('one who walks along from the start is at the visitor\'s side as the first room opens', async() => {
    const rooms = ROOMS();
    rooms[0].characters[1].routine = {kind: 'companion'};
    const page = pageOf({}, rooms);
    await page.enter('road', [20, 0, 20]);
    assert.ok(page.gap('harrand') < 2.5, page.gap('harrand'));
});

test('until there is a place at the visitor\'s side they are not to be seen nor talked to, rather than where the visitor stands', async() => {
    let ready = false;
    const rooms = ROOMS();
    rooms[0].characters[1].routine = {kind: 'companion'};
    // The ways of a room are worked out in its first seconds.
    const page = pageOf({canStand: () => ready}, rooms);
    await page.enter('road', [20, 0, 20]);
    page.walk(2);
    assert.ok(page.heads.harrand[1] < -100, `drawn at ${page.heads.harrand}`);
    page.c.activate(true);
    assert.equal(page.talking(), '');
    ready = true;
    page.walk(0.5);
    assert.ok(page.gap('harrand') < 2.5 && page.groups.harrand.visible);
    assert.ok(Math.abs(page.heads.harrand[1] - 1.5) < 1, `drawn at ${page.heads.harrand}`);
    page.c.activate(true);
    assert.equal(page.talking(), 'Harrand');
});

test('they are in nobody\'s way, turn to the visitor who talks to them, and stand by while the visitor talks to somebody else', async() => {
    const page = pageOf();
    await page.enter('road');
    page.rules(WITH);
    page.walk(6);
    assert.equal(page.c.posts().length, 1, 'Ada only');
    page.c.activate(true);
    assert.equal(page.talking(), 'Harrand');
    page.walk(3);
    const {at, facing} = page.of('harrand');
    const to = Math.atan2(page.feet[0] - at[0], page.feet[2] - at[2]) * 180 / Math.PI;
    assert.ok(Math.abs((((to - facing) % 360) + 540) % 360 - 180) < 8, 'they face the visitor');
    page.c.close();
    page.feet = [6, 0, -4.4];
    page.walk(8);
    page.c.close();
    page.c.click({x: 0, y: 0});
    assert.equal(page.talking(), 'Ada');
    const before = page.of('harrand').at;
    page.walk(3);
    assert.deepEqual(page.of('harrand').at, before);
    assert.deepEqual(page.looks.harrand.map((v) => Math.round(v)), [6, 2, -6]);
});

test('Enter comes to them last, after seats and doors, unless one looks at them; a tall one hears it from where they walk', async() => {
    const page = pageOf();
    await page.enter('road');
    page.rules(WITH);
    page.walk(6);
    // Turned away from them.
    page.look(Math.atan2(page.of('harrand').at[0] - page.feet[0], page.of('harrand').at[2] - page.feet[2]));
    assert.equal(page.c.activate(), false, 'something else may want it');
    assert.equal(page.talking(), '');
    page.feet = [page.feet[0], 0, page.feet[2] + 4];
    page.look(0);
    assert.ok(page.gap('harrand') > 4.5, page.gap('harrand'));
    assert.equal(page.c.activate(true), true);
    page.walk(1);
    assert.equal(page.talking(), 'Harrand', 'and it stays open');
});

test('in a live room each visitor has their own: nothing of it is sent, and what others do with theirs changes nothing', async() => {
    const live = {live: () => true, shared: () => true, where: () => [3, 0, -5]};
    const [ana, ben] = [pageOf({...live, drives: () => true}), pageOf({...live, drives: () => false})];
    await ana.enter('road');
    await ben.enter('road');
    ana.rules(WITH);
    ana.walk(6);
    // Ben has not met him: one Harrand, on the road.
    assert.deepEqual(ben.c.state().filter((one) => one.id === 'harrand').map((one) => one.at), [[2, 0, -5]]);
    ana.c.activate(true);
    assert.equal(ana.talking(), 'Harrand');
    assert.deepEqual(ana.told, []);
    // Ben talks to his, whom Ana's browser drives for him: he is looked at there, and hers stays with her.
    ana.c.setTalker('harrand', 'ben', true);
    ana.walk(0.5);
    assert.deepEqual(ana.c.sharedState().find(([id]) => id === 'harrand')[2], 'ben');
    assert.ok(ana.gap('harrand') < 3);
    assert.deepEqual(ana.c.talkPlaceOf('harrand'), [2, 0, -5]);
    // Both have him now: each sees one, beside themselves.
    ben.rules(WITH);
    ben.walk(6);
    [ana, ben].forEach((page) => {
        assert.equal(page.c.state().filter((one) => one.id === 'harrand').length, 1);
        assert.ok(page.gap('harrand') < 3);
    });
    ben.c.applyRemote([['np1', 9, 0, 9, 0, 1]]);
    ben.walk(1);
    assert.ok(ben.gap('harrand') < 3);
});


test('one who is hidden in the moment of arriving, or by the end of their own talk, is gone, and comes back to the visitor', async() => {
    let hide = false;
    const rooms = ROOMS();
    rooms[0].characters[1].dialogue = {start: 'a', lines: {a: {text: 'Well?', replies: [{text: 'Go', end: 'Gone'}]}}};
    const page = pageOf({record: (id) => hide && id === 'harrand-Gone' && gone(true),
        // Asked for in the middle of their step.
        canStand: () => {
            if (hide === 'step') {
                gone(true);
            }
            return true;
        }}, rooms);
    const gone = (is) => {
        hide = false;
        page.c.setState(new Set(is ? ['harrand'] : []), WITH, {}, new Set(), {});
    };
    await page.enter('road');
    page.rules(WITH);
    page.walk(0.3);
    hide = 'step';
    page.walk(6, 0, 1);
    assert.equal(hide, false, 'they were hidden on their way');
    assert.equal(page.of('harrand').hidden, true);
    gone(false);
    page.walk(8);
    assert.ok(page.gap('harrand') < 3.5, page.gap('harrand'));
    hide = 'talk';
    page.c.activate(true);
    assert.equal(page.talking(), 'Harrand');
    page.bubble.querySelector('.vrroom-npc-reply').click();
    assert.equal(page.of('harrand').hidden, true);
    assert.equal(page.talking(), '');
    page.walk(2);
});
