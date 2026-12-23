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
 * The next room made ready ahead (nextroom.js), what tells which room it is (session.js movesTo(), characters.js endings()),
 * and the one gradient shader all rooms share (render.js).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/nextroom.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};
const {createSession} = await import('../../runtime/builtin/amd/src/session.js');
const {scriptedSource} = await import('../../runtime/builtin/amd/src/characters.js');
const {AGAIN, ENOUGH, LINGER, SETTLED, STILL, askFinished, certainEnd, createCalm, createDoors, createNextRoom, drawnWith,
    peopleIn} = await import('../../runtime/builtin/amd/src/nextroom.js');
const {gradientKey, holdShaders} = await import('../../runtime/builtin/amd/src/render.js');

const settle = () => new Promise((resolve) => setImmediate(resolve));
const made = (pieces = () => []) => {
    const log = [];
    const clock = {ms: 0};
    const waiting = {};
    const next = createNextRoom({
        now: () => clock.ms,
        build: (id, onerror) => {
            log.push('build ' + id);
            return new Promise((resolve, reject) => {
                waiting[id] = {onerror, reject,
                    come: () => resolve({id: id, ready: Promise.resolve(), dispose: () => log.push('dispose ' + id)})};
            });
        },
        prepare: (handle) => pieces(handle, log, clock),
        done: (taken) => log.push(taken ? 'going' : 'put away'),
    });
    return {next, log, clock, waiting};
};

test('a room that is certain is built once, however often it is asked for, and taken as it is', async() => {
    const {next, log, waiting} = made();
    next.want('lab');
    next.want('lab');
    waiting.lab.come();
    await settle();
    next.want('lab');
    assert.equal(next.id(), 'lab');
    const handle = await next.take('lab', () => null);
    assert.equal(handle.id, 'lab');
    assert.deepEqual(log, ['build lab', 'going']);
    assert.equal(next.id(), null);
});

test('going there before it is built waits for that one and builds no second', async() => {
    const {next, log, waiting} = made();
    next.want('lab');
    const going = next.take('lab', () => null);
    waiting.lab.come();
    assert.equal((await going).id, 'lab');
    assert.deepEqual(log, ['build lab', 'going']);
});

test('at most one room ahead: another one certain, or gone to, lets the first go', async() => {
    const {next, log, waiting} = made();
    next.want('lab');
    waiting.lab.come();
    await settle();
    next.want('yard');
    assert.deepEqual(log, ['build lab', 'put away', 'dispose lab', 'build yard']);
    assert.equal(await next.take('hall', () => null), null);
    waiting.yard.come();
    await settle();
    assert.equal(log.pop(), 'dispose yard');
});

test('a move that does not come: the room is let go after a while, not at once', async() => {
    const {next, log, clock, waiting} = made();
    next.want('lab');
    waiting.lab.come();
    await settle();
    next.want(null);
    clock.ms = LINGER * 1000 - 1;
    next.want(null);
    assert.equal(next.id(), 'lab');
    next.want('lab');
    next.want(null);
    clock.ms += LINGER * 1000 - 1;
    next.want(null);
    assert.equal(next.id(), 'lab');
    clock.ms += 1;
    next.want(null);
    assert.equal(next.id(), null);
    assert.equal(log.pop(), 'dispose lab');
});

test('a file that fails: nothing is said, the room is not taken nor tried again; once gone there it is said', async() => {
    const {next, log, waiting} = made();
    next.want('lab');
    waiting.lab.come();
    await settle();
    waiting.lab.onerror(new Error('gone'));
    assert.equal(log.pop(), 'dispose lab');
    next.want('lab');
    assert.equal(next.id(), null);
    assert.equal(await next.take('lab', () => null), null);
    const said = [];
    next.want('yard');
    const going = next.take('yard', (error) => said.push(error.message));
    waiting.yard.onerror(new Error('late'));
    waiting.yard.come();
    assert.equal((await going).id, 'yard');
    assert.deepEqual(said, ['late']);
    next.want('hall');
    waiting.hall.reject(new Error('no'));
    await settle();
    assert.equal(await next.take('hall', () => null), null);
});

test('it is made ready in small pieces: a long one takes a frame of its own, one that waits is asked again', async() => {
    let waits = 2;
    const {next, log, waiting} = made((handle, list, clock) => [
        () => list.push('light') && undefined,
        () => {
            list.push('long');
            clock.ms += 9;
        },
        () => {
            list.push('wait');
            waits--;
            return waits > 0 ? AGAIN : '';
        },
        () => list.push('shader') && ENOUGH, () => list.push('shader') && ENOUGH]);
    next.want('lab');
    next.step();
    waiting.lab.come();
    await settle();
    log.length = 0;
    next.step();
    assert.deepEqual(log, ['light', 'long']);
    assert.equal(next.ready(), false);
    next.step();
    assert.deepEqual(log, ['light', 'long', 'wait']);
    next.step();
    assert.deepEqual(log, ['light', 'long', 'wait', 'wait', 'shader']);
    next.step();
    next.step();
    assert.deepEqual(log, ['light', 'long', 'wait', 'wait', 'shader', 'shader']);
    assert.equal(next.ready(), true);
});

test('a conversation is certain only when every way on ends in the same move', () => {
    const moves = (id) => ({'kuba-Go': 'croton', 'kuba-Hurry': 'croton', 'kuba-Stay': null, 'kuba-Home': 'lab'})[id];
    assert.equal(certainEnd(['kuba-Go'], moves), 'croton');
    assert.equal(certainEnd(['kuba-Go', 'kuba-Hurry'], moves), 'croton');
    [['kuba-Go', 'kuba-Stay'], ['kuba-Go', 'kuba-Home'], ['kuba-Go', ''], [], null].forEach((endings) => {
        assert.equal(certainEnd(endings, moves), null);
    });
});

test('the ways on from the line said now', () => {
    const source = scriptedSource({start: 'a', lines: {a: {text: 'Well?', replies: [{text: 'Tell me.', next: 'b'},
        {text: 'Bye.', end: 'Bye'}]}, b: {text: 'We go.', replies: [{text: 'Right.', end: 'Go'}]}}});
    source.start();
    assert.deepEqual(source.endings(), ['', 'Bye']);
    source.choose(0);
    assert.deepEqual(source.endings(), ['Go']);
    source.choose(0);
    assert.deepEqual(source.endings(), []);
});

test('where an ending would move the visitor, by the rules as they stand; nothing is recorded', () => {
    const session = createSession({graph: {schema: 'vrroom-graph/1', objectives: [
        {id: 'ask', type: 'interact', target: 'kuba-Go', required: true}], rules: [
        {id: 'r', on: {on: 'objective_completed', objective: 'ask'}, actions: [{do: 'say', text: 'Off we go.'},
            {do: 'teleport', target: 'croton', delay: 5}]},
        {id: 'w', on: {on: 'event', verb: 'interacted', type: 'object', id: 'bell'},
            actions: [{do: 'teleport', character: 'okada', target: 'croton'}]}]},
    cmid: 1, attemptid: 0, contextid: 1, preview: true, scenes: [{id: 'hall'}]});
    session.active = true;
    const before = session.allEvents().length;
    assert.equal(session.movesTo('kuba-Go'), 'croton');
    assert.equal(session.movesTo('kuba-Stay'), null);
    assert.equal(session.movesTo('bell'), null, 'a person is moved, not the visitor');
    assert.equal(session.allEvents().length, before);
    assert.equal(session.late.move(), null);
    session.record('interacted', 'object', 'kuba-Go', 'hall');
    assert.equal(session.movesTo('kuba-Go'), null, 'it moves them once');
});

test('the nearest door come up to on this floor; not the one just come by', () => {
    const list = [{id: 'l', at: [0, 1, 2.5], scene: 'lab'}, {id: 'y', at: [2, 1, 0], scene: 'yard'},
        {id: 'a', at: [0.5, 5, 0], scene: 'attic'}];
    const doors = createDoors();
    assert.equal(doors.ahead(list, [0, 0, 5]), null, 'they came by the lab door');
    assert.equal(doors.ahead(list, [0, 0, 9]), null);
    assert.equal(doors.ahead(list, [0, 0, 5]), 'lab', 'and come back to it');
    assert.equal(doors.ahead(list, [0, 0, 0]), 'yard');
    doors.arrive();
    assert.equal(doors.ahead(list, [0, 0, 0]), null);
});

test('what a room is drawn with: each material once, its pictures once, no film', () => {
    const picture = {isTexture: true, image: {}};
    const film = {isTexture: true, isVideoTexture: true, image: {}};
    const wood = {uuid: 'wood', map: picture, roughnessMap: picture};
    const screen = {uuid: 'screen', map: film};
    const mesh = (material, more = {}) => ({isMesh: true, material, geometry: {attributes: {position: 1}}, ...more});
    const nodes = [mesh(wood), mesh(wood), mesh([wood, screen]), mesh(wood, {isInstancedMesh: true}), {isLight: true}];
    const {meshes, textures} = drawnWith([{traverse: (fn) => nodes.forEach(fn)}]);
    assert.deepEqual(meshes, [nodes[0], nodes[2], nodes[3]]);
    assert.deepEqual(textures, [picture]);
});

test('the shader of the rooms\' light is kept from room to room', () => {
    const source = readFileSync(new URL('../../runtime/builtin/amd/src/render.js', import.meta.url), 'utf8');
    const make = source.slice(source.indexOf('const gradientEnvironment'), source.indexOf('const buildEnvironmentMap'));
    assert.ok(make.length > 100);
    assert.ok(!/\.dispose\(\)/.test(make), 'it is thrown away after each room');
});

test('the people of a room', () => {
    const kuba = {userData: {vrroomCharacter: 'kuba'}};
    assert.deepEqual(peopleIn({traverse: (fn) => [{userData: {}}, kuba, {}].forEach(fn)}), [kuba]);
});

test('a shader whose last user goes with the old room is there for the next, and three.js lets it go', () => {
    const [people, lamp, own] = ['people', 'lamp', 'own'].map((name) => ({cacheKey: name, usedTimes: 1}));
    const keeper = {};
    const kept = new Map([['own', own]]);
    holdShaders({info: {programs: [people, lamp, own]}, properties: {get: (m) => (m === keeper ? {programs: kept} : {})}}, keeper);
    // Each counts once more, as the keeper's: three.js counts them down again as the keeper is disposed of.
    assert.deepEqual([people, lamp, own].map((p) => p.usedTimes), [2, 2, 1]);
    assert.deepEqual(Array.from(kept.values()), [own, people, lamp]);
});

test('finished shaders are asked for one a frame, and no more once asking halts the page', () => {
    const clock = {ms: 0};
    const asked = [];
    const program = (name, ready, takes) => ({isReady: () => ready.now, getUniforms: () => {
        asked.push(name);
        clock.ms += takes;
    }});
    const [yes, later] = [{now: true}, {now: false}];
    const piece = askFinished([program('a', later, 1), program('b', yes, 1), program('c', yes, 400), program('d', yes, 1)],
        () => clock.ms);
    assert.equal(piece(), AGAIN);
    assert.deepEqual(asked, ['b']);
    assert.equal(piece(), ENOUGH);
    assert.deepEqual(asked, ['b', 'c']);
    const waits = askFinished([program('a', later, 1)], () => clock.ms);
    assert.equal(waits(), AGAIN);
    later.now = true;
    assert.equal(waits(), ENOUGH);
});

test('a light map made ahead is used only for a room with the same light', () => {
    const lab = {sky: '#aabbcc', env: {sky: '#ffffff'}, preset: 'lab'};
    assert.equal(gradientKey(lab), gradientKey({sky: '#aabbcc', env: {sky: '#ffffff'}}));
    assert.notEqual(gradientKey(lab), gradientKey({sky: '#aabbcc'}));
    assert.notEqual(gradientKey(lab), gradientKey({env: lab.env}));
    assert.equal(gradientKey(null), gradientKey({}));
});

test('no room is begun in the first steps in a room, nor in an open talk; then once they stand still or stay', () => {
    const calm = createCalm();
    // Walking at 1 m/s from the moment they come in.
    let at = 0;
    const walk = (seconds, talking = false) => {
        let now = null;
        for (let i = 0; i < seconds * 10; i++) {
            at += 0.1;
            now = calm.step(0.1, [at, 0, 0], talking);
        }
        return now;
    };
    const stand = (seconds, talking = false) => {
        let now = null;
        for (let i = 0; i < seconds * 10; i++) {
            now = calm.step(0.1, [at + (i % 2) * 0.05, 0, 0], talking);
        }
        return now;
    };
    assert.equal(walk(5), false);
    assert.equal(stand(1), false);
    assert.equal(stand(STILL), true, 'a head that sways stands still');
    assert.equal(stand(5, true), false, 'a talk is open');
    assert.equal(walk(1), false);
    assert.equal(walk(SETTLED), true);
    calm.arrive();
    assert.equal(walk(5), false, 'the first steps in the next room');
});

test('a room wanted at a bad moment is begun at the next good one; one begun already is kept', async() => {
    const {next, log, waiting} = made();
    next.want('lab', false);
    assert.deepEqual(log, []);
    next.want('lab', true);
    waiting.lab.come();
    await settle();
    next.want('lab', false);
    next.want('yard', false);
    assert.equal(next.id(), 'lab');
    assert.deepEqual(log, ['build lab']);
});
