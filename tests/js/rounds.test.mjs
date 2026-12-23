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
 * Tests of the rounds of a room's people (vrroomruntime_builtin/rounds, and characters.js, which walks them): what is done at
 * each point, for how long and looking at what; a talk stops it and it goes on after; walkers give way to each other and to
 * two who talk; a live room's followers show the same; reduced motion; whoever nobody sees costs nothing.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/rounds.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {El} from './support/bubblepage.mjs';
import {readFileSync} from 'node:fs';
import {ACT, COARSE, SIGHT, STOP_STATE, actStep, asideOf, betweenThem, givesWay, inSight, inTheWay, isAct, isTaken, lookPoint,
    meet, nextAct, pauseAt, pausesAt, roundOf, roundTalk, sentState, stepsBetween} from '../../runtime/builtin/amd/src/rounds.js';
import {ROUND_ACTS} from '../../runtime/builtin/amd/src/roundmoves.js';
import {GESTURES} from '../../runtime/builtin/amd/src/actions.js';

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters, STATES} = await import('../../runtime/builtin/amd/src/characters.js');

const noop = () => undefined;
const TALK = {start: 'a', lines: {a: {text: 'Yes?', replies: [{text: 'Bye', end: 'Bye'}]}}};
const apart = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * Somebody on a round.
 *
 * @param {string} id
 * @param {number[][]} points
 * @param {Object} [routine] More of the routine.
 * @param {Object} [more] More of the character.
 * @returns {Object}
 */
const walker = (id, points, routine = {}, more = {}) => ({id: id, name: id, place: {position: points[0]}, dialogue: TALK,
    routine: {kind: 'patrol', points: points, pause: 2, ...routine}, ...more});

/**
 * A room, the visitor far off at [0, 0, 20] unless said otherwise.
 *
 * @param {Object[]} characters
 * @param {Object} [more] More of the characters' env.
 * @returns {Promise<Object>} {c, feet, sent (the last positions sent), did (by id: the gestures made), looks (by id), poses and
 *     draws (by id: how many), frames(seconds, each), one(id)}
 */
const roomOf = async(characters, more = {}) => {
    const room = {feet: [0, 0, 20], sent: null, did: {}, looks: {}, poses: {}, draws: {}, now: 1000};
    const camera = new THREE.PerspectiveCamera(70, 4 / 3);
    const createAvatar = (three, look, {seed}) => {
        Object.assign(room.did, {[seed]: []});
        Object.assign(room.poses, {[seed]: 0});
        Object.assign(room.draws, {[seed]: 0});
        return {group: new THREE.Group(), setPose: () => room.poses[seed]++, update: () => room.draws[seed]++, dispose: noop,
            setTalking: noop, stopPointing: noop, lookAt: (at) => (room.looks[seed] = at && at.slice()),
            gesture: (name) => room.did[seed].push({name: name, at: room.now}),
            stopGesture: () => room.did[seed].push({name: 'letgo', at: room.now})};
    };
    const c = createCharacters(THREE, {camera: camera, canvas: new El('canvas'), stage: new El('div'), position: () => room.feet,
        announce: noop, record: noop, isXr: () => false, onPosts: noop, findPath: () => null, drives: () => true,
        publish: (list) => (room.sent = list), loadModel: () => Promise.resolve({createAvatar: createAvatar}), ...more});
    room.camera = camera;
    c.setRoom(new THREE.Group(), {id: 's', characters: characters,
        interactables: [{id: 'lamp', name: 'Lamp', position: [0, 2, 3]}, {id: 'coin', name: 'Coin', position: [4, 0, 1]}]});
    await new Promise((resolve) => setTimeout(resolve, 5));
    room.c = c;
    room.one = (id) => c.state().find((q) => q.id === id);
    room.frames = (seconds, each = noop) => {
        for (let i = 0; i < Math.round(seconds * 20); i++) {
            room.now += 50;
            c.update(0.05, room.now);
            each();
        }
    };
    room.acts = (id) => room.did[id].filter((one) => one.name !== 'letgo').map((one) => one.name);
    return room;
};

test('a round without stops is as it was; a point that is none does not move the others\' stops', () => {
    assert.deepEqual(roundOf({kind: 'patrol', points: [[0, 0, 0], [1, 0, 0]], pause: 4}),
        {points: [[0, 0, 0], [1, 0, 0]], stops: [null, null], pause: 4});
    assert.equal(roundOf({kind: 'stand'}), null);
    assert.equal(roundOf(undefined), null);
    const round = roundOf({kind: 'patrol', points: [[0, 0, 0], null, [1, 0, 0]],
        stops: [null, {do: 'wave'}, {do: 'wipe', pause: 0}]});
    assert.deepEqual(round.stops.map((stop) => stop && stop.act), [null, 'wipe']);
    assert.deepEqual([pauseAt(round, 0), pauseAt(round, 1)], [6, 0], 'its own pause, also none at all');
});

test('what can be done: the motions of a round and the gestures made at nobody', () => {
    Object.keys(ROUND_ACTS).concat('wave', 'nod', 'shake', 'shrug', 'beckon').forEach((id) => assert.ok(isAct(id), id));
    ['point', 'letgo', 'toString', '', null, 5].forEach((id) => assert.equal(isAct(id), false, String(id)));
    assert.equal(roundOf({kind: 'patrol', points: [[0, 0, 0], [1, 0, 0]], stops: [{do: 'wave'}]}).stops[0].ms, GESTURES.wave);
});

test('an act begins once they stand, is repeated with rests, and is let go of before they walk on', () => {
    const stop = {act: 'wipe', ms: 6000};
    const t = {acting: 0, again: 500, times: 0, until: 20000};
    assert.equal(actStep(t, stop, 0), '');
    assert.equal(actStep(t, stop, 500), 'start');
    Object.assign(t, {acting: 6500, again: nextAct(500, 6000), times: 1});
    assert.equal(actStep(t, stop, 3000), '');
    assert.equal(actStep(t, stop, 6500 + ACT.rest - 1), '', 'a rest');
    assert.ok(t.again > 6500 + ACT.rest);
    assert.equal(actStep(t, stop, t.again), 'start');
    assert.equal(actStep({...t, until: t.again + 5000}, stop, t.again), '', 'no second one that has no time');
    assert.equal(actStep({...t, times: 0, until: t.again + 5000}, stop, t.again), 'start', 'the first is worth it');
    assert.equal(actStep({...t, acting: 20000}, stop, 20000 - ACT.soft), 'end');
});

test('what they look at: a thing where it is, a low one no lower than the knees unless they bend to it, a zone, a point', () => {
    const scene = {interactables: [{id: 'lamp', position: [1, 2.2, 0]}, {id: 'coin', position: [1, 0, 0]}],
        zones: [{id: 'z', center: [3, 1, 3], size: [1, 2, 1]}]};
    const feet = [0, 0, 0];
    assert.deepEqual(lookPoint('lamp', scene, feet), [1, 2.2, 0]);
    assert.ok(lookPoint('coin', scene, feet)[1] > 0.5);
    assert.equal(lookPoint('coin', scene, feet, true)[1], 0);
    assert.deepEqual(lookPoint('z', scene, feet), [3, 1, 3]);
    assert.deepEqual(lookPoint([1, 2, 3], scene, feet), [1, 2, 3]);
    assert.equal(lookPoint('gone', scene, feet), null);
});

test('of two whose ways meet the later in the list waits; one behind the other does not', () => {
    const one = {order: 0, x: 0, y: 0, z: 0, vx: 1.1, vz: 0};
    const two = {order: 1, x: 1.5, y: 0, z: 1.5, vx: 0, vz: -1.1};
    assert.ok(meet(one, two));
    assert.equal(givesWay(one, [one, two]), false);
    assert.equal(givesWay(two, [one, two]), true);
    assert.equal(givesWay(two, [{...one, y: 3}]), false, 'on another floor');
    assert.equal(givesWay({...two, x: 1, z: 0, vx: 1.1, vz: 0}, [one]), false, 'the same way at the same pace');
    assert.equal(givesWay(two, [{...one, vx: 0}]), false, 'whoever stands is gone round instead');
});

test('whoever stands in the way is gone round, not who stands beside it or at its end', () => {
    const path = [[4, 0, 0]];
    assert.equal(inTheWay([0, 0, 0], path, [1.5, 0, 0.2]), true);
    assert.equal(inTheWay([0, 0, 0], path, [1.5, 0, 0.6]), false);
    assert.equal(inTheWay([0, 0, 0], path, [3.5, 0, 0]), false, 'too far off yet');
    assert.equal(inTheWay([3, 0, 0], path, [4, 0, 0.2]), false);
    assert.equal(isTaken([3, 0, 0], path, [4, 0, 0.2]), true);
    assert.equal(isTaken([1, 0, 0], path, [4, 0, 0.2]), false, 'not there yet');
});

test('nobody goes between two who talk: behind the nearer one, else they wait; who stands between them walks out', () => {
    const talk = [[0, 0, -1], [0, 0, 1]];
    const at = [-1, 0, 0.4];
    const path = [[3, 0, 0.4]];
    assert.equal(betweenThem(at, path, talk), 0);
    assert.equal(betweenThem([-3, 0, 0.4], path, talk), -1, 'not yet');
    assert.equal(betweenThem(at, [[3, 0, 6]], talk), -1, 'past them');
    assert.equal(betweenThem([0.1, 0, 0], path, talk), -1);
    const round = roundTalk(at, path[0], talk, () => true);
    assert.ok(round.some((p) => p[2] > 1.8), 'behind the back of the one at z 1: ' + round);
    assert.deepEqual(round[round.length - 1], path[0]);
    let from = at;
    round.forEach((p) => {
        for (let k = 0; k <= 1; k += 0.05) {
            const here = from.map((v, axis) => v + (p[axis] - v) * k);
            assert.ok(apart(here, talk[1]) > 0.8, 'a visitor there would stop them: ' + here);
            assert.equal(betweenThem(here, [p], talk), -1);
        }
        from = p;
    });
    assert.ok(roundTalk(at, path[0], talk, (p) => p[2] < 1.2).some((p) => p[2] < -1.8), 'no room there: round the other');
    assert.equal(roundTalk(at, path[0], talk, (p) => Math.abs(p[2]) < 1.2), null);
});

test('a way round a talk tries only the bow itself; the rest is the room\'s own way, unless that goes back between them', () => {
    const talk = [[0, 0, -1], [0, 0, 1]];
    let tried = 0;
    const free = () => ++tried > 0;
    const way = roundTalk([-1, 0, 0.4], [30, 0, 0.4], talk, free, () => [[5, 0, 3], [30, 0, 0.4]]);
    assert.deepEqual(way.slice(-2), [[5, 0, 3], [30, 0, 0.4]]);
    assert.ok(tried < 20, `${tried} places tried`);
    assert.equal(roundTalk([-1, 0, 0.4], [30, 0, 0.4], talk, () => true, () => [[-3, 0, 3], [-3, 0, 0], [30, 0, 0]]), null);
});

test('a step aside that ends between two who talk, or goes through there, is none', () => {
    const talk = [[0, 0, -1], [0, 0, 1]];
    assert.equal(stepsBetween([-0.8, 0, 0], [-0.2, 0, 0], talk), true);
    assert.equal(stepsBetween([-0.4, 0, 0], [0.5, 0, 0], talk), true);
    assert.equal(stepsBetween([-0.8, 0, 0], [-1.4, 0, 0], talk), false);
    assert.equal(stepsBetween([-0.8, 3, 0], [-0.2, 3, 0], talk), false, 'on another floor');
});

test('they step aside to the right, else to the left, else not', () => {
    assert.ok(asideOf([0, 0, 0], 0, 0.6, () => true)[0] > 0.59);
    assert.ok(asideOf([0, 0, 0], 0, 0.6, (p) => p[0] < 0)[0] < -0.59);
    assert.equal(asideOf([0, 0, 0], 0, 0.6, () => false), null);
});

test('the state sent says at which point something is done, within what an older browser takes', () => {
    const round = {...roundOf({kind: 'patrol', points: [[0, 0, 0], [5, 0, 0]], stops: [null, {do: 'reach'}]}), here: 1};
    assert.equal(sentState(STATES.pausing, STATES.pausing, round), STOP_STATE + 1);
    assert.equal(sentState(STATES.pausing, STATES.pausing, {...round, here: 0}), STATES.pausing);
    assert.equal(sentState(STATES.walking, STATES.pausing, round), STATES.walking);
    assert.equal(pausesAt(STOP_STATE + 1, STATES.pausing, round.points, [0, 0, 0]), 1);
    assert.equal(pausesAt(STATES.pausing, STATES.pausing, round.points, [4.8, 0, 0]), 1);
    assert.equal(pausesAt(STATES.walking, STATES.pausing, round.points, [4.8, 0, 0]), -1);
    assert.equal(pausesAt(9, STATES.pausing, round.points, [0, 0, 0]), -1);
    assert.ok(!Object.values(STATES).includes(STOP_STATE));
});

test('worth drawing: in the picture, however far off, or right beside the visitor', () => {
    const middle = {x: 0, y: 0, z: 0.9};
    assert.equal(inSight(10, middle), true);
    assert.equal(inSight(SIGHT.far + 10, middle), true);
    assert.equal(inSight(10, {...middle, z: 1.1}), false);
    assert.equal(inSight(10, {...middle, x: 2}), false);
    assert.equal(inSight(2, {x: 9, y: 9, z: 2}), true);
});

test('at a point they turn to the thing, look at it and do what they do, for as long as the point says; then they walk on',
    async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]], {stops: [{do: 'reach', look: 'lamp', pause: 14}]})]);
    room.frames(3);
    const at = room.one('theano');
    assert.ok(Math.abs(at.facing) <= 2, 'to the lamp at +z: ' + at.facing);
    assert.deepEqual(room.looks.theano, [0, 2, 3]);
    assert.deepEqual(room.acts('theano'), ['reach']);
    assert.equal(room.sent[0][5], STOP_STATE);
    room.frames(10.5);
    assert.ok(apart(room.one('theano').at, [0, 0, 0]) < 0.01, 'its own pause, not the round\'s 2 s');
    room.frames(3);
    assert.ok(room.one('theano').at[0] > 1);
    assert.equal(room.looks.theano, null, 'the eyes are ahead');
    assert.equal(room.sent[0][5], STATES.walking);
});

test('talked to in the middle of it: the act ends, they turn to the visitor and stay for the whole talk, then go on', async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]], {stops: [{do: 'wipe', look: 'lamp', pause: 8}]})]);
    room.frames(3);
    assert.deepEqual(room.acts('theano'), ['wipe']);
    room.feet = [0, 0, -1.8];
    assert.ok(room.c.activate());
    room.frames(3);
    assert.equal(room.did.theano[1].name, 'letgo');
    assert.ok(Math.abs(Math.abs(room.one('theano').facing) - 180) < 10, 'turned to the visitor');
    assert.equal(room.one('theano').patrol.state, STATES.still);
    room.frames(30);
    assert.ok(apart(room.one('theano').at, [0, 0, 0]) < 0.01, 'still there');
    room.c.close();
    room.feet = [0, 0, 20];
    room.frames(4);
    assert.ok(room.one('theano').at[0] > 1, 'on the way they were on');
});

test('the gesture of the line they say when talked to is not let go of with the act', async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]], {stops: [{do: 'wipe', pause: 8}]},
        {dialogue: {start: 'a', lines: {a: {text: 'Good morning!', gesture: 'wave'}}}})]);
    room.frames(3);
    room.feet = [0, 0, -1.8];
    assert.ok(room.c.activate());
    room.frames(1);
    assert.deepEqual(room.did.theano.map((one) => one.name), ['wipe', 'letgo', 'wave']);
});

test('two whose ways cross do not walk through each other, and both get where they go', async() => {
    const room = await roomOf([walker('a', [[-4, 0, 0], [4, 0, 0]]), walker('b', [[0, 0, -4], [0, 0, 4]])]);
    let least = 9;
    const reached = {a: false, b: false};
    room.frames(20, () => {
        const [a, b] = room.c.state();
        least = Math.min(least, apart(a.at, b.at));
        reached.a = reached.a || a.at[0] > 3.9;
        reached.b = reached.b || b.at[2] > 3.9;
    });
    assert.ok(least > 0.45, `never nearer than ${least} m`);
    assert.deepEqual(reached, {a: true, b: true});
});

test('two who come towards each other on one line get past each other', async() => {
    const room = await roomOf([walker('a', [[-4, 0, 0], [4, 0, 0]]), walker('b', [[4, 0, 0], [-4, 0, 0]])]);
    const reached = {a: false, b: false};
    room.frames(25, () => {
        const [a, b] = room.c.state();
        reached.a = reached.a || a.at[0] > 2.7;
        reached.b = reached.b || b.at[0] < -2.7;
    });
    assert.deepEqual(reached, {a: true, b: true});
});

test('a walker does not go between the visitor and the one they talk to', async() => {
    const room = await roomOf([{id: 'guide', name: 'guide', place: {position: [0, 0, 0]}, dialogue: TALK},
        walker('b', [[-4, 0, 1], [4, 0, 1]])], {canStand: () => true});
    room.feet = [0, 0, 2];
    assert.ok(room.c.activate());
    let between = false;
    room.frames(14, () => {
        const {at} = room.one('b');
        between = between || (Math.abs(at[0]) < 0.1 && at[2] > 0.2 && at[2] < 1.8);
    });
    assert.equal(between, false);
    assert.ok(room.one('b').at[0] > 1, 'gone round them: ' + room.one('b').at);
});

test('a talk with no way round it is not searched again and again', async() => {
    let tried = 0;
    const room = await roomOf([{id: 'guide', name: 'guide', place: {position: [0, 0, 0]}, dialogue: TALK},
        walker('b', [[-4, 0, 1], [4, 0, 1]])], {canStand: (p) => {
        tried++;
        return Math.abs(p[2] - 1) < 1.5;
    }});
    room.feet = [0, 0, 2];
    assert.ok(room.c.activate());
    room.frames(10);
    tried = 0;
    room.frames(16);
    assert.ok(tried > 0 && tried < 80, `${tried} places tried in 16 s`);
    assert.ok(room.one('b').at[0] < -0.3, 'they wait');
    room.c.close();
    room.feet = [0, 0, 20];
    room.frames(6);
    assert.ok(room.one('b').at[0] > 1, 'and go on after it');
});

test('somebody who waits for a visitor on the way to them does not talk yet: others walk through there', async() => {
    const room = await roomOf([walker('a', [[0, 0, 0], [0.5, 0, 0]], {pause: 100}), walker('b', [[-4, 0, 6], [4, 0, 6]])],
        {live: () => true, shared: () => true, where: (who) => (who === 'peer' ? [0, 0, 12] : null)});
    room.frames(0.1);
    room.frames(9, () => room.c.setTalker('a', 'peer', true));
    assert.ok(room.one('b').at[0] > 1, 'past: ' + room.one('b').at);
});

test('one who leads the way and stands in a corridor is walked past in one go, not a step every few seconds', async() => {
    const room = await roomOf([walker('b', [[-3, 0, 0], [5, 0, 0]]), walker('a', [[0, 0, 0], [0, 0, 9]],
        {pause: 100})], {canStand: () => false, live: () => true});
    room.c.setState(new Set(['a']), {});
    // (Hidden here, they still count as in the way in a live room, as one who leads somebody does.)
    let slow = 0;
    let last = room.one('b').at[0];
    room.frames(14, () => {
        const x = room.one('b').at[0];
        slow += x === last ? 0.05 : 0;
        last = x;
    });
    assert.ok(slow < 8, `stood for ${slow} s`);
    assert.ok(last > 3, 'past them: ' + last);
});

test('a visitor who stays in a corridor: the walker turns round, and does not stand before them for ever', async() => {
    const room = await roomOf([walker('b', [[-4, 0, 0], [4, 0, 0]])], {canStand: () => false});
    room.feet = [1, 0, 0];
    let least = 9;
    let turned = false;
    room.frames(30, () => {
        const x = room.one('b').at[0];
        least = Math.min(least, 1 - x);
        turned = turned || (least < 1 && x < -3.5);
    });
    assert.ok(least > 0.6, 'not through them');
    assert.ok(turned, 'back at the first point: ' + room.one('b').at);
});

test('whom a cut scene has put in the way is gone round as somebody who stands', async() => {
    for (const order of [['film', 'b'], ['b', 'film']]) {
        const of = {film: walker('film', [[0, 0, 5], [0, 0, 9]], {pause: 0.05}), b: walker('b', [[-4, 0, 0], [4, 0, 0]])};
        const room = await roomOf(order.map((id) => of[id]));
        room.frames(1);
        assert.equal(room.one('film').patrol.state, STATES.walking);
        room.c.script('film', [0, 0, 0], 0);
        let least = 9;
        room.frames(9, () => {
            least = Math.min(least, apart(room.one('b').at, [0, 0, 0]));
        });
        assert.ok(least > 0.45, `${order}: ${least} m`);
        assert.ok(room.one('b').at[0] > 1);
    }
});

test('talked to from behind during a pause with nothing to look at, they turn back to their work after it', async() => {
    const room = await roomOf([walker('theano', [[0, 0, -3], [0, 0, 0]], {stops: [{pause: 0}, {do: 'wipe', pause: 30}]})]);
    room.frames(5);
    assert.deepEqual([room.one('theano').at[2], room.one('theano').facing], [0, 0]);
    room.feet = [0, 0, -1.8];
    assert.ok(room.c.activate());
    room.frames(5);
    assert.ok(Math.abs(room.one('theano').facing) > 170);
    room.c.close();
    room.feet = [0, 0, 20];
    room.frames(3);
    const off = Math.abs(((room.one('theano').facing % 360) + 540) % 360 - 180);
    assert.ok(off < 2, 'to the table: ' + off);
    assert.equal(room.one('theano').at[2], 0);
});

test('somebody they look at who is hidden is looked at no more, and again once they are back', async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]], {stops: [{do: 'wave', look: 'b', pause: 60}]}),
        {id: 'b', name: 'b', place: {position: [-4, 0, 0]}}]);
    room.frames(3);
    assert.equal(room.looks.theano[0], -4);
    room.c.setState(new Set(['b']), {});
    room.frames(1);
    assert.equal(room.looks.theano, null);
    room.c.setState(new Set(), {});
    room.frames(1);
    assert.equal(room.looks.theano[0], -4);
});

test('a follower in a live room shows the same act at the same point, and a state it does not know as standing', async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]], {stops: [null, {do: 'work', look: 'coin'}]})],
        {drives: () => false, live: () => true});
    const send = (x, st, seconds) => room.frames(seconds, () => room.c.applyRemote([['np0', x, 0, 0, 90, st]]));
    send(3, STATES.walking, 1);
    assert.deepEqual(room.acts('theano'), []);
    send(6, STOP_STATE + 1, 2);
    assert.deepEqual(room.acts('theano'), ['work']);
    assert.equal(room.looks.theano[0], 4);
    send(6, STATES.still, 0.5);
    assert.equal(room.did.theano[1].name, 'letgo', 'talked to there');
    send(6, 29, 1);
    assert.deepEqual(room.acts('theano'), ['work']);
});

test('a follower begins no act the driver has no time for', async() => {
    const people = [walker('theano', [[0, 0, 0], [6, 0, 0]], {stops: [null, {do: 'look', pause: 12}]})];
    const room = await roomOf(people, {drives: () => false, live: () => true});
    const send = (x, st, seconds) => room.frames(seconds, () => room.c.applyRemote([['np0', x, 0, 0, 90, st]]));
    send(5, STATES.walking, 0.5);
    send(6, STOP_STATE + 1, 12);
    assert.deepEqual(room.acts('theano'), ['look']);
    send(5, STATES.walking, 1);
    send(6, STOP_STATE + 1, 2);
    assert.deepEqual(room.acts('theano'), ['look', 'look'], 'at the next time there');
});

test('no motion wanted from the middle of a talk on: they stay for it, and go to their own place after', async() => {
    let calm = false;
    const room = await roomOf([walker('theano', [[8, 0, 0], [14, 0, 0]], {pause: 20}, {place: {position: [0, 0, 0]}})],
        {reduced: () => calm});
    room.frames(9);
    const {at} = room.one('theano');
    assert.ok(at[0] > 7);
    room.feet = [at[0], 0, 1.8];
    assert.ok(room.c.activate());
    calm = true;
    room.frames(2);
    assert.deepEqual(room.one('theano').at, at);
    room.c.close();
    room.frames(0.1);
    assert.deepEqual(room.one('theano').at, [0, 0, 0]);
});

test('no motion wanted in a live room: a cut scene takes them from where the round has them, and gives them back there',
    async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]])], {reduced: () => true, live: () => true});
    room.frames(4.5);
    const x = room.sent[0][1];
    assert.ok(x > 1 && x < 5);
    room.c.script('theano', [0, 0, 9], 0);
    room.frames(0.5);
    room.c.release('theano');
    room.frames(0.05);
    assert.ok(Math.abs(room.sent[0][1] - x) < 0.1, `${room.sent[0][1]}, not ${x}`);
});

test('no motion wanted, alone: they stand at their own place and do nothing', async() => {
    const room = await roomOf([walker('theano', [[2, 0, 0], [6, 0, 0]], {stops: [{do: 'reach'}]}, {place: {position: [0, 0, 0]}})],
        {reduced: () => true});
    room.frames(15);
    assert.deepEqual(room.one('theano').at, [0, 0, 0]);
    assert.deepEqual(room.did.theano, []);
});

test('no motion wanted, in a live room: shown at a point, never between two, while the others get the walk', async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]], {stops: [{do: 'reach'}]})],
        {reduced: () => true, live: () => true});
    const shown = new Set();
    let between = false;
    room.frames(12, () => {
        shown.add(room.one('theano').at[0]);
        between = between || (room.sent[0][1] > 1 && room.sent[0][1] < 5);
    });
    assert.deepEqual(Array.from(shown).sort(), [0, 6]);
    assert.ok(between, 'the round goes on for the others');
    assert.deepEqual(room.did.theano, []);
});

test('nobody sees them: not posed, not drawn, no act, and where they should be when they are seen again', async() => {
    let sees = true;
    const people = [walker('theano', [[0, 0, 0], [6, 0, 0]], {pause: 1, stops: [{do: 'reach'}, {do: 'wipe'}]})];
    const room = await roomOf(people, {sees: () => sees});
    const seen = await roomOf(people, {sees: () => true});
    room.frames(0.5);
    seen.frames(0.5);
    sees = false;
    room.frames(0.05);
    seen.frames(0.05);
    const before = [room.poses.theano, room.draws.theano, room.acts('theano').length];
    room.frames(4);
    seen.frames(4);
    assert.deepEqual([room.poses.theano, room.draws.theano, room.acts('theano').length], before);
    assert.ok(apart(room.one('theano').at, seen.one('theano').at) < COARSE * 1.1 * 2 + 0.05);
    sees = true;
    room.frames(0.05);
    assert.ok(room.poses.theano > before[0] && room.draws.theano > before[1]);
});

test('bug: the visitor turns to where somebody was last drawn, and they have walked on: no double stands there', async() => {
    let sees = () => true;
    const room = await roomOf([walker('theano', [[0, 0, 0], [9, 0, 0]], {pause: 0.1})], {sees: (at) => sees(at)});
    const until = (x) => {
        for (let i = 0; i < 400 && room.one('theano').at[0] < x; i++) {
            room.frames(0.05);
        }
    };
    until(1);
    const drawn = room.one('theano').at[0];
    sees = () => false;
    until(5);
    const before = room.poses.theano;
    sees = (at) => Math.abs(at[0] - drawn) < 0.5;
    room.frames(0.1);
    assert.ok(room.one('theano').at[0] >= 5, 'they are not in the picture themselves');
    assert.ok(room.poses.theano > before, 'drawn where they are, not where they were');
});

test('far off but in the picture: moved in every frame, and only the avatar\'s own frames are fewer', async() => {
    const room = await roomOf([walker('theano', [[0, 0, -40], [9, 0, -40]], {pause: 0.05})],
        {sees: (at) => inSight(apart(at, [0, 0, 0]), {x: 0, y: 0, z: 0.9})});
    room.frames(1);
    const before = [room.poses.theano, room.draws.theano];
    let {at} = room.one('theano');
    room.frames(3, () => {
        const now = room.one('theano').at;
        assert.ok(now[0] > at[0] && now[0] - at[0] < 0.08, 'on, without a jump');
        at = now;
    });
    assert.ok(room.poses.theano - before[0] >= 60);
    assert.equal(room.draws.theano - before[1], 60 / SIGHT.every);
    room.camera.position.set(0, 1.6, -30);
    room.camera.updateMatrixWorld();
    const near = room.draws.theano;
    room.frames(1);
    assert.equal(room.draws.theano - near, 20, 'nearer, in every frame');
});

test('the driver of a live room walks on whom it does not see itself, frame by frame, and does not draw them', async() => {
    const room = await roomOf([walker('theano', [[0, 0, 0], [6, 0, 0]], {pause: 1})], {sees: () => false, live: () => true});
    room.frames(2);
    const draws = room.draws.theano;
    const x = room.sent[0][1];
    room.frames(0.05);
    assert.ok(room.sent[0][1] > x, 'on in every frame');
    assert.equal(room.draws.theano, draws);
});

test('what decides about the rounds draws nothing', () => {
    const source = readFileSync(new URL('../../runtime/builtin/amd/src/rounds.js', import.meta.url), 'utf8');
    assert.doesNotMatch(source, /from 'vrroomruntime_builtin\/three/);
});

test('bug: the room asks inSight() of the rounds, not its own function of that name (whether the page shows the stage)', () => {
    const source = readFileSync(new URL('../../runtime/builtin/amd/src/viewer.js', import.meta.url), 'utf8');
    const name = /import \{inSight(?: as (\w+))?\} from 'vrroomruntime_builtin\/rounds'/.exec(source)[1] || 'inSight';
    assert.ok(source.includes('return ' + name + '(far, '));
    assert.doesNotMatch(source, new RegExp('const ' + name + ' = '));
});
