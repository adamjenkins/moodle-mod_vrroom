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
 * Tests of people a rule sends somewhere on foot (vrroomruntime_builtin/onfoot, characters setState(), late after): they walk
 * there, leave by a door, come in by one or go on as another part, and what waits for them waits.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/onfoot.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';

globalThis.vrroomTestStrings = {...globalThis.vrroomTestStrings, persongone: '{$a} has gone.', personleaves: '{$a} leaves.',
    personcomes: '{$a} comes in.', personwalks: '{$a} walks to another place.', personwalksto: '{name} walks to: {place}.'};
const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {waysOf, FOOT} = await import('../../runtime/builtin/amd/src/onfoot.js');
const {createXrInput} = await import('../../runtime/builtin/amd/src/xrinput.js');
const {createLate, MAX_WALK_WAIT} = await import('../../runtime/builtin/amd/src/late.js');
const {onFootWords} = await import('../../runtime/builtin/amd/src/listpeople.js');

const noop = () => undefined;
const TALK = {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}};
const person = (id, at, more = {}) => ({id: id, name: id[0].toUpperCase() + id.slice(1), place: {position: at}, dialogue: TALK,
    ...more});

/**
 * A room, the visitor at [0, 0, 0] looking along -z.
 *
 * @param {Object[]} characters
 * @param {Object} [more] More of the characters' env.
 * @returns {Promise<Object>}
 */
const roomOf = async(characters, more = {}) => {
    document.activeElement = null;
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    camera.position.set(0, 1.6, 0);
    camera.lookAt(0, 1.4, -5);
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    const stage = new El('div');
    const room = {said: [], groups: {}, sat: {}, feet: [0, 0, 0], now: 1000};
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: stage, position: () => room.feet,
        announce: (text) => room.said.push(text), record: noop, isXr: () => false, onPosts: noop,
        loadModel: () => Promise.resolve({createAvatar: (three, look, {seed}) => ({group: (room.groups[seed] = new THREE.Group()),
            setPose: noop, update: noop, lookAt: noop, dispose: noop, setTalking: noop, stand: () => (room.sat[seed] = false),
            sit: () => (room.sat[seed] = true)})}), ...more});
    room.c = c;
    room.root = new THREE.Group();
    room.doc = {characters: characters, spawn: [{id: 's-1', position: [0, 0, 5], yaw: 0},
        {id: 's-2', position: [3, 0, -4], yaw: 90}],
        zones: [{id: 'z-door', name: 'the door', center: [-3, 1, -4], size: [2, 2, 2]}]};
    c.setRoom(room.root, room.doc);
    await new Promise((resolve) => setTimeout(resolve, 5));
    room.bubble = stage.querySelector('.vrroom-npc-bubble');
    room.open = () => !room.bubble.classList.contains('d-none');
    room.one = (id) => c.state().find((q) => q.id === id);
    room.at = (id) => room.one(id).at.map((v) => Math.round(v * 100) / 100);
    room.seen = (id) => room.groups[id].visible;
    // Frames of 50 ms, and what one of them saw: until fn() is true, at most so many seconds; the seconds it took.
    room.until = (fn, most = 60, each = noop) => {
        let s = 0;
        while (!fn() && s < most) {
            room.now += 50;
            c.update(0.05, room.now);
            s += 0.05;
            each();
        }
        return s;
    };
    room.do = (effects, hidden = [], places = {}) => c.setState(new Set(hidden), places, {},
        new Set(effects.filter((e) => e.do === 'teleport').map((e) => e.character)), waysOf(effects));
    return room;
};
const WALK = {do: 'teleport', character: 'kai', target: 's-2', walk: true};
const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

test('sent on foot: no jump, never faster than a walk, turned to where they go, and there as without the walk', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.do([WALK], [], {kai: 's-2'});
    assert.deepEqual(room.at('kai'), [0, 0, -2], 'the walk begins where they stand');
    assert.deepEqual(room.said, ['Kai walks to another place.'], 'a start point has no name to say');
    let last = room.at('kai');
    let steps = 0;
    const took = room.until(() => !room.c.isWalking('kai'), 60, () => {
        const now = room.one('kai');
        const step = far(now.at, last);
        assert.ok(step <= FOOT.fast * 0.05 + 0.01, `${step} m in a frame`);
        if (step > 0.02) {
            steps++;
            const way = Math.atan2(now.at[0] - last[0], now.at[2] - last[2]) * 180 / Math.PI;
            assert.ok(Math.abs(((way - now.facing + 540) % 360) - 180) <= FOOT.turned + 1, 'they do not slide sideways');
        }
        last = now.at.slice();
    });
    assert.ok(steps > 20 && took > 2 && took < 8, `${took} s`);
    assert.deepEqual(room.at('kai'), [3, 0, -4]);
    assert.equal(((room.one('kai').facing % 360) + 360) % 360, 270);
});

test('without walk, for a visitor who wants no motion, or without a way out of sight: at once or soon, no walk', async() => {
    const plain = await roomOf([person('kai', [0, 0, -2])]);
    plain.do([{...WALK, walk: undefined}], [], {kai: 's-2'});
    assert.deepEqual(plain.at('kai'), [3, 0, -4]);
    const still = await roomOf([person('kai', [0, 0, -2])], {reduced: () => true});
    still.do([WALK], [], {kai: 's-2'});
    assert.deepEqual([still.at('kai'), still.c.isWalking('kai')], [[3, 0, -4], false]);
    // No way: seen, they change place after a while; unseen, in the next frame.
    const none = {findPath: () => null};
    const seen = await roomOf([person('kai', [0, 0, -2])], none);
    seen.do([WALK], [], {kai: 's-2'});
    const took = seen.until(() => !seen.c.isWalking('kai'));
    assert.ok(Math.abs(took - FOOT.unseen) < 0.2, `${took} s`);
    const behind = await roomOf([person('kai', [2, 0, 8])], none);
    behind.do([{...WALK, target: 's-1'}], [], {kai: 's-1'});
    assert.ok(behind.until(() => !behind.c.isWalking('kai')) < 0.2);
    assert.deepEqual(behind.at('kai'), [0, 0, 5]);
});

test('round the furniture: they keep to the way that is found', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])], {findPath: (from, to) => ({points: [from, [0, 0, -6], to]})});
    room.do([WALK], [], {kai: 's-2'});
    let deepest = 0;
    room.until(() => !room.c.isWalking('kai'), 60, () => {
        deepest = Math.min(deepest, room.one('kai').at[2]);
    });
    assert.ok(deepest < -5.9);
    assert.deepEqual(room.at('kai'), [3, 0, -4]);
});

test('leaving by a door: seen until they are in it, then gone, and not spoken to any more', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.c.click({x: 0, y: 0});
    assert.equal(room.open(), true);
    room.said.length = 0;
    room.do([{do: 'hide', target: 'kai', by: 'z-door'}], ['kai']);
    assert.deepEqual([room.open(), room.seen('kai'), room.c.isWalking('kai')], [false, true, true]);
    assert.deepEqual(room.said, ['Kai leaves.']);
    room.c.click({x: 0, y: 0});
    assert.equal(room.open(), false);
    let last = null;
    room.until(() => !room.seen('kai'), 60, () => {
        last = room.seen('kai') ? room.one('kai').at.slice() : last;
    });
    room.until(() => !room.c.isWalking('kai'), 0.2);
    assert.ok(far(last, [-3, 0, -4]) < 0.15, `last seen at ${last}`);
    assert.deepEqual([room.at('kai'), room.c.isWalking('kai')], [[0, 0, -2], false], 'their post is as it was');
    room.do([], []);
    assert.deepEqual([room.seen('kai'), room.at('kai')], [true, [0, 0, -2]], 'shown again, they are at their post');
});

test('coming in by a door: first seen in it, then to their place, also to one given in the same rule', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.do([], ['kai']);
    room.said.length = 0;
    room.do([{do: 'show', target: 'kai', by: 'z-door'}]);
    assert.deepEqual([room.seen('kai'), room.at('kai'), room.said], [true, [-3, 0, -4], ['Kai comes in.']]);
    room.until(() => !room.c.isWalking('kai'));
    assert.deepEqual(room.at('kai'), [0, 0, -2]);
    room.do([], ['kai']);
    room.do([{do: 'show', target: 'kai', by: 'z-door'}, {do: 'teleport', character: 'kai', target: 's-2'}], [], {kai: 's-2'});
    assert.deepEqual(room.at('kai'), [-3, 0, -4]);
    room.until(() => !room.c.isWalking('kai'));
    assert.deepEqual(room.at('kai'), [3, 0, -4]);
});

test('the same man, two parts: in every frame one of them is seen, never both, and the second goes on from there', async() => {
    const room = await roomOf([person('yard', [0, 0, -2]), person('ikeda', [3, 0, -4])]);
    room.do([], ['ikeda']);
    room.said.length = 0;
    const both = [{do: 'hide', target: 'yard'}, {do: 'show', target: 'ikeda', by: 'yard'}];
    room.do(both, ['yard']);
    assert.deepEqual([room.seen('yard'), room.seen('ikeda'), room.at('ikeda')], [false, true, [0, 0, -2]]);
    assert.deepEqual(room.said, [], 'nobody has gone or come');
    room.c.click({x: 0, y: 0});
    assert.equal(room.open(), true, 'on the way they are the second one, who can be talked to');
    room.c.close();
    room.until(() => !room.c.isWalking('ikeda'), 60, () => assert.equal(room.seen('yard') === room.seen('ikeda'), false));
    assert.deepEqual(room.at('ikeda'), [3, 0, -4]);
    // The first is on a walk himself: the second takes over where he is by now.
    const mid = await roomOf([person('yard', [0, 0, -2]), person('ikeda', [3, 0, -4])]);
    mid.do([], ['ikeda']);
    mid.do([{do: 'teleport', character: 'yard', target: 'z-door', walk: true}], ['ikeda'], {yard: 'z-door'});
    mid.until(() => false, 2);
    const there = mid.at('yard');
    assert.ok(there[0] < -0.3 && there[0] > -2.9);
    mid.do(both, ['yard'], {yard: 'z-door'});
    assert.deepEqual(mid.at('ikeda'), there);
});

test('talked to on the way they stop, turn to the visitor and go on after it; an open talk is finished first', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.c.click({x: 0, y: 0});
    room.do([WALK], [], {kai: 's-2'});
    room.until(() => false, 2);
    assert.deepEqual([room.open(), room.at('kai')], [true, [0, 0, -2]]);
    room.c.close();
    room.until(() => false, 1);
    const way = room.at('kai');
    assert.ok(way[0] > 0.2);
    room.c.click(new THREE.Vector3(way[0], 1.2, way[2]).project((() => {
        const camera = new THREE.PerspectiveCamera(70, 4 / 3);
        camera.position.set(0, 1.6, 0);
        camera.lookAt(0, 1.4, -5);
        camera.updateMatrixWorld();
        return camera;
    })()));
    assert.equal(room.open(), true);
    room.until(() => false, 2);
    assert.deepEqual(room.at('kai'), way);
    assert.ok(Math.abs(((room.one('kai').facing - Math.atan2(-way[0], -way[2]) * 180 / Math.PI + 540) % 360) - 180) < 5);
    room.c.close();
    room.until(() => !room.c.isWalking('kai'));
    assert.deepEqual(room.at('kai'), [3, 0, -4]);
});

test('cut short by another room, a cut scene or another rule: where the state has them, or on from where they are', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    const begin = () => {
        room.do([], [], {});
        room.do([WALK], [], {kai: 's-2'});
        room.until(() => false, 2);
        return room.at('kai');
    };
    begin();
    room.c.setRoom(room.root, room.doc);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual([room.at('kai'), room.c.isWalking('kai')], [[3, 0, -4], false]);
    begin();
    room.c.script('kai', [1, 0, 1], 0);
    room.c.release('kai');
    assert.deepEqual(room.at('kai'), [3, 0, -4]);
    const mid = begin();
    room.do([{...WALK, target: 'z-door'}], [], {kai: 'z-door'});
    assert.deepEqual(room.at('kai'), mid);
    assert.equal(room.said.pop(), 'Kai walks to: the door.');
    room.until(() => !room.c.isWalking('kai'));
    assert.deepEqual(room.at('kai'), [-3, 0, -4]);
    const again = begin();
    room.do([{do: 'hide', target: 'kai'}], ['kai'], {kai: 's-2'});
    assert.deepEqual([room.seen('kai'), again[0] > 0, room.at('kai')], [false, true, [3, 0, -4]]);
});

test('the visitor stands on their place: they wait beside it and nothing else waits, then take the last step', async() => {
    const room = await roomOf([person('kai', [0, 0, -4])]);
    room.feet = [3, 0, -4];
    room.do([WALK], [], {kai: 's-2'});
    room.until(() => !room.c.isWalking('kai'), 40);
    room.until(() => false, 8);
    assert.equal(room.c.isWalking('kai'), false);
    assert.ok(far(room.at('kai'), room.feet) > 0.7, `${room.at('kai')}`);
    room.feet = [0, 0, 0];
    room.until(() => far(room.at('kai'), [3, 0, -4]) < 0.01, 20);
    assert.deepEqual(room.at('kai'), [3, 0, -4]);
});

test('waysOf: a coming keeps its door when the same rule says where to', () => {
    assert.deepEqual(waysOf([{do: 'show', target: 'a', by: 'd'}, {do: 'teleport', character: 'a', target: 's'}, WALK,
        {do: 'hide', target: 'b'}, {do: 'teleport', target: 's'}]), {a: {by: 'd'}, kai: {walk: true}});
});

/**
 * Late with a clock of its own.
 *
 * @param {string[]} [walkers] Who is on a walk as soon as a rule sends them; it ends when walking is cleared.
 * @returns {Object} {late, did, walking (Set), tick(s)}
 */
const lateOf = (walkers = []) => {
    const all = {did: [], walking: new Set(), timers: [], now: 0};
    all.late = createLate((effects) => {
        all.did.push(...effects.map((e) => e.target));
        effects.filter((e) => e.by && walkers.includes(e.target)).forEach((e) => all.walking.add(e.target));
    }, {
        set: (fn, ms) => all.timers[all.timers.push({fn: fn, at: all.now + ms}) - 1],
        clear: (timer) => (all.timers = all.timers.filter((t) => t !== timer))});
    all.tick = (s) => {
        all.now += s * 1000;
        all.timers.filter((t) => t.at <= all.now).forEach((t) => {
            if (all.timers.includes(t)) {
                all.timers.splice(all.timers.indexOf(t), 1);
                t.fn();
            }
        });
        all.late.arrived();
    };
    if (walkers.length) {
        all.late.walks((id) => all.walking.has(id));
    }
    return all;
};
const SEEN = {hidden: new Set(), items: [], people: {}};

test('after: waits until the walk is over, or never began, at most so long; at once where nobody is shown walking', () => {
    const after = {do: 'teleport', target: 's-1', after: 'kai'};
    const none = lateOf();
    assert.deepEqual(none.late.keep([after], SEEN), [after], 'the list view does not wait');
    const one = lateOf();
    one.late.walks((id) => one.walking.has(id));
    one.walking.add('kai');
    assert.deepEqual(one.late.keep([{do: 'hide', target: 'kai', by: 'd'}, after], SEEN).length, 1);
    one.tick(3);
    assert.deepEqual([one.did, one.late.move()], [[], 's-1']);
    one.walking.clear();
    one.tick(0.1);
    assert.deepEqual(one.did, ['s-1']);
    one.walking.add('kai');
    one.late.keep([after], SEEN);
    one.tick(MAX_WALK_WAIT + 0.1);
    assert.deepEqual(one.did, ['s-1', 's-1'], 'whatever holds them up, it is done');
});

test('after a walk that itself waits: only when that one has begun and is over', () => {
    const all = lateOf();
    all.late.walks((id) => all.walking.has(id));
    all.late.keep([{do: 'show', target: 'kai', by: 'd', delay: 3}, {do: 'say', target: 'hello', after: 'kai'}], SEEN);
    all.tick(1);
    assert.deepEqual(all.did, []);
    all.walking.add('kai');
    all.tick(2.1);
    assert.deepEqual(all.did, ['kai']);
    all.tick(18);
    assert.deepEqual(all.did, ['kai'], 'its time counts from the beginning of the walk');
    all.walking.clear();
    all.tick(0.1);
    assert.deepEqual(all.did, ['kai', 'hello']);
});

test('a change of parts that waits is one change; and back to the first part again', async() => {
    const all = lateOf();
    const gone = [];
    all.late = createLate((effects) => gone.push(effects.map((e) => e.target)), {set: (fn, ms) => all.timers[all.timers.push(
        {fn: fn, at: all.now + ms}) - 1], clear: (timer) => (all.timers = all.timers.filter((t) => t !== timer))});
    all.late.keep([{do: 'hide', target: 'yard', delay: 3}, {do: 'show', target: 'ikeda', by: 'yard', delay: 3},
        {do: 'say', target: 'hello', delay: 4}], SEEN);
    all.tick(3);
    all.tick(1);
    assert.deepEqual(gone, [['yard', 'ikeda'], ['hello']]);
    const room = await roomOf([person('yard', [0, 0, -2]), person('ikeda', [3, 0, -4])]);
    room.do([], ['ikeda']);
    room.do([{do: 'hide', target: 'yard'}, {do: 'show', target: 'ikeda', by: 'yard'}], ['yard']);
    room.until(() => !room.c.isWalking('ikeda'));
    room.do([{do: 'hide', target: 'ikeda'}, {do: 'show', target: 'yard', by: 'ikeda'}], ['ikeda']);
    assert.deepEqual([room.at('yard'), room.seen('yard'), room.seen('ikeda')], [[3, 0, -4], true, false]);
    room.until(() => !room.c.isWalking('yard'));
    assert.deepEqual(room.at('yard'), [0, 0, -2]);
});

test('one who hesitates walks at half the pace, also in and out by a door', async() => {
    const time = async(effect, hidden, more = {}) => {
        const room = await roomOf([person('kai', [0, 0, -2])]);
        if (effect.do === 'show') {
            room.do([], ['kai']);
        }
        room.do([{...effect, ...more}], hidden, effect.do === 'teleport' ? {kai: 's-2'} : {});
        let fastest = 0;
        let last = room.one('kai').at.slice();
        const took = room.until(() => !room.c.isWalking('kai'), 60, () => {
            const {at} = room.one('kai');
            fastest = room.c.isWalking('kai') ? Math.max(fastest, far(at, last) / 0.05) : fastest;
            last = at.slice();
        });
        return [took, fastest];
    };
    for (const [effect, hidden] of [[WALK, []], [{do: 'hide', target: 'kai', by: 'z-door'}, ['kai']],
        [{do: 'show', target: 'kai', by: 'z-door'}, []]]) {
        const [took, fastest] = await time(effect, hidden);
        const [slowly, pace] = await time(effect, hidden, {slow: true});
        assert.ok(fastest > 1.1 && pace < 0.8 && slowly > took * 1.6, `${effect.do}: ${took} s, ${slowly} s, ${pace} m/s`);
    }
});

test('"after" waits for the last walk above it: the first line for her way out, the next one for her way in again', () => {
    const lines = {out: {do: 'hide', target: 'edith', by: 'd', delay: 8},
        in: {do: 'show', target: 'edith', by: 'd', after: 'edith'},
        turing: {do: 'show', target: 'turing', by: 'd', after: 'edith'}, say: {do: 'say', target: 'word', after: 'edith'}};
    // What is done, and who is hidden: before her way out, on it, after it, and after what follows.
    const run = (...order) => {
        const all = lateOf(['edith', 'turing']);
        all.late.keep(order.map((key) => lines[key]), {hidden: new Set(['turing']), items: [], people: {}});
        return [7.9, 0.2, 5].map((s) => {
            all.tick(s);
            return [all.did.splice(0), all.late.before('hidden', []).sort()];
        }).concat([1, 2].map(() => {
            all.walking.clear();
            all.tick(0.1);
            return [all.did.splice(0), all.late.before('hidden', []).sort()];
        }));
    };
    const first = [[[], ['turing']], [['edith'], ['edith', 'turing']], [[], ['edith', 'turing']]];
    assert.deepEqual(run('out', 'turing', 'in', 'say'), first.concat([[['turing', 'edith'], []], [['word'], []]]),
        'both wait for her way out, and come together');
    assert.deepEqual(run('out', 'in', 'turing', 'say'), first.concat([[['edith'], ['turing']], [['turing', 'word'], []]]),
        'he waits until she is in');
});

test('leaving some seconds after the rule: seen until then; the student leaves the room meanwhile, and they are gone', async() => {
    const all = lateOf();
    all.late.walks((id) => all.walking.has(id));
    const leave = {do: 'hide', target: 'kai', by: 'z-door', delay: 8};
    all.late.keep([leave, {do: 'say', target: 'word', after: 'kai'}], SEEN);
    all.tick(4);
    assert.deepEqual(all.late.before('hidden', ['kai']), []);
    all.late.now();
    assert.deepEqual([all.did, all.late.before('hidden', ['kai'])], [['kai'], ['kai']], 'and nobody hears the word');
    // In the room: nothing at first, then the walk; a room built anew (a reload, the way back) has them hidden.
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.do([]);
    assert.equal(room.c.isWalking('kai'), false);
    room.do([leave], ['kai']);
    assert.equal(room.c.isWalking('kai'), true);
    room.c.setRoom(room.root, room.doc);
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual([room.seen('kai'), room.c.isWalking('kai')], [false, false]);
});

test('two who come in by one door come one after the other, never inside each other', async() => {
    const room = await roomOf([person('edith', [0, 0, -2]), person('turing', [-1, 0, -2])]);
    room.do([], ['edith', 'turing']);
    room.do([{do: 'show', target: 'edith', by: 'z-door'}, {do: 'show', target: 'turing', by: 'z-door'}]);
    assert.deepEqual([room.seen('edith'), room.seen('turing')], [true, false]);
    let nearest = 9;
    const took = room.until(() => !room.c.isWalking('edith') && !room.c.isWalking('turing'), 60, () => {
        if (room.seen('edith') && room.seen('turing')) {
            nearest = Math.min(nearest, far(room.one('edith').at, room.one('turing').at));
        }
    });
    assert.ok(nearest > 0.6 && took < 10, `${nearest} m, ${took} s`);
    assert.deepEqual([room.at('edith'), room.at('turing')], [[0, 0, -2], [-1, 0, -2]]);
});

test('a part whose own place is a seat: they walk to it, and sit down there', async() => {
    const room = await roomOf([person('ando', [0, 0, -2]), person('table', [0, 0, 0], {place: {spot: 'seat:chair'}})]);
    room.doc.environment = {seats: [{name: 'chair', position: [2, 0.5, -4], yaw: 0, approach: [2, 0, -3.5]}]};
    room.c.setRoom(room.root, room.doc);
    await new Promise((resolve) => setTimeout(resolve, 5));
    room.do([], ['table']);
    room.do([{do: 'hide', target: 'ando'}, {do: 'show', target: 'table', by: 'ando'}], ['ando']);
    assert.deepEqual([room.at('table'), room.sat.table], [[0, 0, -2], false]);
    room.until(() => !room.c.isWalking('table'), 60, () => room.c.isWalking('table') && assert.equal(room.sat.table, false));
    assert.deepEqual([room.at('table'), room.sat.table], [[2, 0.5, -4], true]);
});

test('the list says who walks, leaves and comes in, and nothing of the same man\'s other part', () => {
    const words = {walks: '{name} walks to another place.', walksto: '{name} walks to: {place}.', leaves: '{name} leaves.',
        comes: '{name} comes in.'};
    const scenes = [{characters: [{id: 'kai', name: 'Kai'}, {id: 'kai-2', name: 'Kai'}], spawn: [],
        zones: [{id: 'z-door', name: 'the door'}, {id: 'z-rule', name: 'No food'}], houserules: [{zone: 'z-rule'}]}];
    const say = (...effects) => {
        const {words: said, told} = onFootWords(scenes, effects, words);
        return [said, [...told]];
    };
    assert.deepEqual(say({...WALK, target: 'z-door'}), [['Kai walks to: the door.'], []]);
    assert.deepEqual(say({...WALK, target: 'z-rule'}), [['Kai walks to another place.'], []]);
    assert.deepEqual(say({do: 'hide', target: 'kai', by: 'z-door'}), [['Kai leaves.'], ['kai']]);
    assert.deepEqual(say({do: 'show', target: 'kai', by: 's-1'}), [['Kai comes in.'], ['kai']]);
    assert.deepEqual(say({do: 'hide', target: 'kai'}, {do: 'show', target: 'kai-2', by: 'kai'}), [[], ['kai-2', 'kai']]);
});

// What VR Companion's reading of this feature found (2026-12-23).

const LEAVE = {do: 'hide', target: 'kai', by: 'z-door'};
const text = (room) => (room.open() ? room.bubble.querySelector('.vrroom-npc-text').textContent : '');

test('a line said as they leave is seen and heard, whether it comes just before or after', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    room.do([LEAVE], ['kai']);
    assert.equal(room.c.warn('kai', 'See you there.', ''), true);
    assert.deepEqual([text(room), room.c.distanceOf('kai')], ['See you there.', 2]);
    assert.equal(room.c.isLeaving('kai'), true);
    room.until(() => false, 1);
    assert.ok(room.at('kai')[0] < -0.3, 'they walk as they speak');
    room.until(() => !room.c.isWalking('kai'));
    assert.deepEqual([room.open(), room.seen('kai'), room.c.distanceOf('kai'), room.c.isLeaving('kai')],
        [false, false, null, false]);
    assert.equal(room.c.warn('kai', 'Too late.', ''), false);
    const before = await roomOf([person('kai', [0, 0, -2])]);
    before.c.warn('kai', 'See you there.', '');
    before.do([LEAVE], ['kai']);
    assert.equal(text(before), 'See you there.');
});

test('a voice longer than the line stands to be read: they wait before the door until it has ended', async() => {
    let voice = true;
    const room = await roomOf([person('kai', [0, 0, -2])], {heard: (id) => id === 'kai' && voice});
    room.do([LEAVE], ['kai']);
    room.c.warn('kai', 'Go!', '');
    room.until(() => false, 18);
    assert.equal(room.c.isWalking('kai'), true, 'still there: he speaks');
    voice = false;
    const took = room.until(() => !room.c.isWalking('kai'), 10);
    assert.ok(took < 4, `${took} s`);
});

test('a line longer than the way: they wait before the door until it is said, and only then step through', async() => {
    const room = await roomOf([person('kai', [-3, 0, -2.6])]);
    const long = 'I have to tell you something before I go through there. '.repeat(5);
    room.do([LEAVE], ['kai']);
    room.c.warn('kai', long, '');
    room.until(() => false, 6);
    assert.deepEqual([room.seen('kai'), text(room)], [true, long]);
    const gap = far(room.one('kai').at, [-3, 0, -4]);
    assert.ok(gap > FOOT.step && gap < 1.1, `${gap} m from the door`);
    assert.ok(room.until(() => !room.c.isWalking('kai'), 60) < 40);
    assert.equal(room.seen('kai'), false);
});

test('the visitor who walks up to somebody on a walk goes after them, as after one on a round', async() => {
    const ways = [];
    const room = await roomOf([person('kai', [0, 0, -9])], {walking: () => false, findPath: (from, to) => ({points: [from, to]}),
        walkTo: (to) => ways.push(to)});
    room.c.click({x: 0, y: 0});
    assert.equal(ways.length, 1);
    room.do([{...WALK, target: 'z-door'}], [], {kai: 'z-door'});
    room.until(() => ways.length > 1, 4);
    assert.ok(ways.length > 1 && ways[1][0] < ways[0][0], `${JSON.stringify(ways)}`);
    assert.equal(room.said.some((one) => one.includes('far')), false);
});

test('called out on the way: arrived, they turn to the visitor while they speak, and then the way they stand there', async() => {
    const room = await roomOf([person('kai', [2, 0, -2])]);
    room.do([WALK], [], {kai: 's-2'});
    room.until(() => false, 1);
    room.c.warn('kai', 'I am coming, I am coming.', '');
    room.until(() => !room.c.isWalking('kai'));
    room.c.close();
    room.until(() => false, 3);
    assert.ok(Math.abs(((room.one('kai').facing - 270 + 540) % 360) - 180) < 1, `${room.one('kai').facing}`);
});

test('no motion wanted: the going is still said; and one who waits in the door is not there yet', async() => {
    const still = await roomOf([person('kai', [0, 0, -2])], {reduced: () => true});
    still.c.click({x: 0, y: 0});
    still.said.length = 0;
    still.do([LEAVE], ['kai']);
    assert.deepEqual([still.said, still.seen('kai')], [['Kai leaves.'], false]);
    const room = await roomOf([person('edith', [0, 0, -2]), person('turing', [-1, 0, -2])]);
    room.do([], ['edith', 'turing']);
    room.do([{do: 'show', target: 'edith', by: 'z-door'}, {do: 'show', target: 'turing', by: 'z-door'}]);
    assert.deepEqual([room.c.warn('turing', 'Hello.', ''), room.c.distanceOf('turing')], [false, null]);
});

test('before the room is seen a walk waits for it, in a start rule too, and what comes after it waits as well', () => {
    const come = {do: 'show', target: 'kai', by: 'd'};
    const word = {do: 'say', target: 'word', after: 'kai'};
    // A rule on entering: the view says that its room is not seen yet.
    const all = lateOf(['kai']);
    let unseen = true;
    all.late.holds(() => unseen);
    assert.deepEqual(all.late.keep([come, word, {do: 'light', target: 'lamp'}], {hidden: new Set(['kai']), items: [], people: {}})
        .map((e) => e.target), ['lamp']);
    all.tick(30);
    assert.deepEqual([all.did, all.late.before('hidden', [])], [[], ['kai']]);
    unseen = false;
    all.late.begin();
    all.tick(0.1);
    assert.deepEqual(all.did, ['kai']);
    all.walking.clear();
    all.tick(0.1);
    assert.deepEqual(all.did, ['kai', 'word']);
    // The start: made before any view says that it shows people walking.
    const start = lateOf();
    const leave = {do: 'hide', target: 'kai', by: 'd', delay: 3};
    assert.deepEqual(start.late.keep([leave, word], SEEN, true), []);
    start.late.walks((id) => start.walking.has(id));
    start.late.begin();
    start.tick(2.9);
    assert.deepEqual(start.did, []);
    start.tick(0.2);
    assert.deepEqual(start.did, ['kai', 'word'], 'nobody was shown walking here: at once after it');
});

test('the 3D view is closed: what waits for a walk is done, and nothing waits for one any more', () => {
    const word = {do: 'say', target: 'word', after: 'kai'};
    const all = lateOf(['kai']);
    all.walking.add('kai');
    all.late.keep([word], SEEN);
    all.late.walks(null);
    assert.deepEqual(all.did, ['word']);
    assert.deepEqual(all.late.keep([word], SEEN), [word]);
});

test('a headset\'s ray meets them where they are seen on the way, takes one they only walk past, and nobody once gone', async() => {
    const room = await roomOf([person('kai', [-1.5, 0, -1.5]), person('leo', [0, 0, -3])], {isXr: () => true});
    const bodies = () => room.c.rayTargets().map((body) => new THREE.Vector3().setFromMatrixPosition(body.matrixWorld));
    const controllers = [new THREE.Group(), new THREE.Group()];
    let pointed = [];
    const input = createXrInput(THREE, {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => new THREE.PerspectiveCamera()}}, new THREE.Group(), {
        getTargets: () => room.c.rayTargets(), getBlockers: () => [], teleportAllowed: () => false, onPoint: (objects) => {
            pointed = objects;
        }});
    controllers[0].position.set(0, 1.2, 0);
    controllers[0].dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right'}});
    // Kai walks across the line to Leo, at whom the hand is held all the time.
    room.do([WALK], [], {kai: 's-2'});
    const met = [];
    const [his] = room.c.rayTargets();
    room.until(() => !room.c.isWalking('kai'), 60, () => {
        const at = room.one('kai').at;
        const near = bodies().map((body) => Math.hypot(body.x - at[0], body.z - at[2]));
        // (Further than 4 m off nobody is talked to.)
        assert.ok(Math.min(...near) < 0.01 || Math.hypot(at[0], at[2]) > 4, `the body for the ray goes along: ${near} from him at ${at}`);
        input.update(0.05);
        const kai = pointed[0] === his;
        const off = Math.abs(at[0]);
        assert.equal(kai, at[2] > -3 && off <= 0.18, `Kai ${off.toFixed(2)} m from the line`);
        met.push(kai);
    });
    assert.ok(met.includes(true) && met.includes(false), 'he did cross it');
    assert.equal(met[met.length - 1], false);
    room.feet = [2, 0, -2];
    assert.equal(bodies().length, 2);
    room.do([{do: 'hide', target: 'kai', by: 'z-door'}], ['kai'], {kai: 's-2'});
    room.until(() => !room.c.isWalking('kai'));
    room.until(() => false, 1);
    assert.equal(bodies().length, 1, 'gone through the door: no aim any more');
    input.dispose();
});

// What the film of week 12's front door showed (2026-12-23).

test('the door opens in the same moment: no way yet, and a moment later there is one: they walk out', async() => {
    let shut = true;
    const room = await roomOf([person('kai', [0, 0, -2])], {findPath: (from, to) => (shut ? null : {points: [from, to]})});
    room.do([LEAVE], ['kai']);
    room.until(() => false, 0.1);
    shut = false;
    let steps = 0;
    let last = room.one('kai').at.slice();
    const took = room.until(() => !room.c.isWalking('kai'), 20, () => {
        const now = room.one('kai').at;
        steps += room.seen('kai') && far(now, last) > 0.02 ? 1 : 0;
        last = now.slice();
    });
    assert.ok(steps > 20 && took < 5, `${steps} steps, ${took} s`);
});

test('"after" waits for what somebody says, too, and then for what they say or where they go next', async() => {
    const room = await roomOf([person('kai', [0, 0, -2])]);
    assert.equal(room.c.isBusy('kai'), false);
    room.c.warn('kai', 'Could you help us with something?', '');
    room.until(() => false, 0.1);
    assert.deepEqual([room.c.isBusy('kai'), room.c.isWalking('kai')], [true, false]);
    const took = room.until(() => !room.c.isBusy('kai'), 30);
    assert.ok(took > 2 && took < 15, `${took} s`);
    room.do([WALK], [], {kai: 's-2'});
    assert.equal(room.c.isBusy('kai'), true);
    // Two lines of a talk between two people, and a walk after them.
    const all = lateOf();
    all.late.walks((id) => all.walking.has(id));
    const say = (who, target) => ({do: 'say', target: who, text: target});
    const kept = all.late.keep([say('kuba', 'a'), {...say('edith', 'b'), after: 'kuba'}, {...say('kuba', 'c'), after: 'edith'},
        {do: 'hide', target: 'edith', by: 'd', after: 'kuba'}], SEEN);
    assert.equal(kept.length, 1);
    const next = (who) => {
        all.walking = new Set([who]);
        all.tick(1);
        return all.did.splice(0);
    };
    assert.deepEqual([next('kuba'), next('edith'), next('kuba'), next('')], [[], ['edith'], ['kuba'], ['edith']]);
});
