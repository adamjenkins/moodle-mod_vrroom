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
 * Tests of a guided tour for a whole live room (vrroomruntime_builtin/tour, tourcrew, tourgroup, tourride, characters,
 * live/worldsync): three or four browsers in a hall, each with its own characters, controls and ride, the messages through
 * the codec, the ways the room's own.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/tourlive.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element, page as dom} from './support/page.mjs';

const noop = () => undefined;
globalThis.vrroomTestStrings = {touranswer: 'Answer'};
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {createWorldSync, JOIN_WAIT} = await import('../../runtime/builtin/amd/src/live/worldsync.js');
const {encode, decode} = await import('../../runtime/builtin/amd/src/live/codec.js');
const {createShowing, createTourRide} = await import('../../runtime/builtin/amd/src/tourride.js');
const {barButtons} = await import('../../runtime/builtin/amd/src/tourbar.js');
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const POST = [-8, 0, 0];
const PICTURES = [['harbour', [-2, 1.6, -7]], ['market', [5, 1.6, -7]], ['mill', [12, 1.6, -7]]]
    .map(([id, position]) => ({id: id, kind: 'image', name: id, position: position}));
const LINES = {
    hello: {text: 'Welcome!', replies: [{text: 'Show me round', next: 's1'}, {text: 'Not now', end: 'Later'}]},
    s1: {text: 'The Harbour.', gesture: 'point', point: 'harbour', replies: [{text: 'Next', next: 's2'}, {text: 'Who?', next: 'who'}]},
    who: {text: 'Nobody knows.', replies: [{text: 'Back', next: 's1'}]},
    s2: {text: 'The Market.', gesture: 'point', point: 'market', replies: [{text: 'Next', next: 's3', when: {objective: 'q'}}]},
    s3: {text: 'The Mill.', gesture: 'point', point: 'mill', replies: [{text: 'Thank you', end: 'Tour_done'}]},
};
const off = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/**
 * The hall, with Anna and her tour, and ann, bob, cat (students) and tea (a teacher), or some of them.
 *
 * @param {Object} [o] {names, driver, along, step (s, a frame), late (names not there yet), lines (more or other lines), more
 *     (more characters), zones, houserules}
 * @returns {Promise<Object>}
 */
const hall = async(o = {}) => {
    const {names = ['ann', 'bob', 'tea'], along = 'taken', step = 1 / 20, late = []} = o;
    const starts = {ann: [-6, 0, 1], bob: [-7, 0, 2.5], cat: [-5, 0, 3], tea: [-6.5, 0, 0]};
    const r = {alone: new Set(), wearing: '', driver: o.driver || names[0], here: new Set(names.filter((name) => !late.includes(name))), pages: {}};
    let now = 1e6;
    const realnow = Date.now;
    Date.now = () => now;
    const inbox = new Map(names.map((name) => [name, []]));
    const wall = new THREE.Mesh(new THREE.BoxGeometry(40, 4, 0.3), new THREE.MeshBasicMaterial());
    wall.position.set(0, 2, -7.2);
    wall.updateMatrixWorld(true);
    const scene = {id: 'hall', zones: o.zones || [], houserules: o.houserules || [], interactables: PICTURES, characters: [{id: 'anna', name: 'Anna',
        place: {position: POST, yaw: 90}, dialogue: {start: 'hello', lines: {...LINES, ...o.lines}},
        tour: {along: along, stops: [{line: 's1'}, {line: 's2'}, {line: 's3'}]}}].concat(o.more || [])};
    r.at = (me) => r.pages[me].c.state()[0];
    r.feet = (me) => r.pages[me].controls.getPosition();
    for (const me of names) {
        dom.reset();
        const others = () => names.filter((name) => name !== me && r.here.has(name));
        const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
        const p = {rooms: [], tried: {}, closed: null, told: 0, asked: [], did: [], recorded: [], answers: {}, bar: null, actors: null, until: 0, follows: '', posts: []};
        r.pages[me] = p;
        p.canvas = element('canvas');
        const keyups = [];
        window.addEventListener = (type, fn) => (type === 'keyup' ? keyups.push(fn) : 0);
        p.key = (code, down) => {
            const e = {code: code, key: 'w', preventDefault: noop, stopPropagation: noop};
            return down ? p.canvas.fire('keydown', e) : keyups.forEach((fn) => fn(e));
        };
        p.controls = attach(camera, p.canvas, {obstacles: () => [wall], walkmesh: () => null, isRoom: () => true, eyeHeight: 1.6,
            posts: () => p.posts, bounds: {min: [-20, 0, -8], max: [20, 4, 10]}});
        p.controls.teleport(starts[me], 0);
        for (let i = 0; i < 600 && !p.controls.findPathBetween([-6, 0, 3], [12, 0, 3]); i++) {
            p.controls.update(0.05);
            await pause(4);
        }
        const canStand = (q) => p.controls.canStand(q);
        const showing = createShowing({canStand: canStand, sight: () => true, floor: () => 0, now: () => now});
        const ride = createTourRide({controls: p.controls, vector: (x, y, z) => new THREE.Vector3(x, y, z),
            findPath: (from, to) => p.controls.findPathBetween(from, to), canStand: canStand, sight: () => true, showing: showing,
            reduced: () => false, now: () => now, fade: (move) => {
                move();
                return true;
            },
            closed: (point) => !!p.closed && p.closed(point), refused: () => p.told++});
        p.ride = ride;
        const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop,
            stopPointing: () => {
                p.until = 0;
            },
            isPointing: () => now < p.until,
            gesture: (name, options) => {
                p.did.push(name + (options && options.target ? ' ' + options.target[0] : ''));
                p.until = name === 'point' && options.target ? now + 5680 : 0;
            }};
        p.c = createCharacters(THREE, {camera: camera, canvas: element('canvas'), stage: element(), position: () => p.controls.getPosition(),
            announce: noop, record: (id, room) => {
                p.recorded.push(id);
                p.rooms.push(room);
            }, isXr: () => false,
            onPosts: () => {
                p.posts = p.c.posts();
            },
            facts: () => ({objectives: new Set(Object.keys(p.answers))}),
            findPath: (from, to) => p.controls.findPathBetween(from, to), canStand: canStand, canLead: () => true,
            loadModel: () => Promise.resolve({createAvatar: () => avatar}), shared: () => !r.alone.has(me), drives: () => r.driver === me || r.alone.has(me),
            where: (peer) => (others().includes(peer) ? r.feet(peer) : null),
            everyone: () => others().map((id) => ({id: id, feet: r.feet(id)})),
            people: () => [r.feet(me)].concat(others().map((id) => r.feet(id))),
            guidance: () => ({scenes: [], graph: {}, done: () => false, gone: () => false}),
            publish: (list) => {
                p.actors = list;
            },
            onTalk: (id, on) => p.sync.talk(id, on), onGesture: (id, word) => p.sync.gesture(id, word), askLead: noop,
            tour: {may: () => true, busy: () => false, ride: ride, showing: showing,
                question: (id) => ({locked: false, answered: !!p.answers[id] || !!p.tried[id]}), title: (id) => 'Task ' + id,
                ask: (id) => p.asked.push(id),
                follow: (id) => {
                    p.follows = id;
                },
                stopFollow: () => {
                    p.follows = '';
                },
                follows: (id) => p.follows === id,
                onChange: (state) => {
                    p.bar = state;
                },
                group: {active: () => r.here.has(me) && !r.alone.has(me), drives: () => r.driver === me || r.alone.has(me), self: () => me, now: () => now,
                    people: () => [me].concat(r.blind ? others().filter((id) => id === 'tea') : others()).map((id) => ({id: id, teacher: id === 'tea', feet: r.feet(id)})),
                        send: (id, word) => p.sync.askTour(id, word), wearing: () => r.wearing === me}}});
        const {replies} = dom.bubble();
        p.replies = replies;
        p.shown = () => !p.bubble.classList.contains('d-none');
        p.bubble = replies.parent;
        p.labels = () => replies.children.map((b) => b.textContent.replace(/^\d+\. /, ''));
        p.choose = (label) => {
            const button = replies.children.find((b) => b.textContent.replace(/^\d+\. /, '') === label);
            assert.ok(button, `${me}: ${label} among ${p.labels().join(' | ')}`);
            button.click();
        };
        const live = {isJoined: () => true, sharesWorld: () => true, selfId: () => me, selfKind: () => 'attempt', joinedAt: () => 0,
            peerIdsIn: others, unlinkedPeerIdsIn: () => [], peersIn: () => others().length, peerKind: () => 'attempt',
            setNotReady: noop, worldDriver: () => r.driver,
            sendWorld: (m) => others().forEach((to) => inbox.get(to).push([me, decode('state', encode('state', m))]))};
        p.sync = createWorldSync({physics: null, characters: p.c, live: () => live, sceneid: () => 'hall', now: () => now,
            whereIs: (peer) => r.feet(peer)});
        p.c.setRoom(new THREE.Group(), scene);
    }
    await pause(0);
    r.run = async(seconds, until = () => false) => {
        for (let i = 0; i < seconds / step; i++) {
            now += step * 1000;
            names.filter((me) => r.here.has(me)).forEach((me) => {
                const p = r.pages[me];
                inbox.get(me).splice(0).forEach(([from, m]) => p.sync.receive(from, m));
                if (me !== r.driver && r.here.has(r.driver) && !r.alone.has(me)) {
                    p.c.applyRemote(r.pages[r.driver].actors);
                }
                p.controls.update(step);
                p.sync.update();
                p.c.update(step, now);
            });
            if (i % 8 === 0) {
                await pause(0);
            }
            if (until()) {
                return true;
            }
        }
        return false;
    };
    r.start = (me) => {
        const p = r.pages[me];
        p.controls.teleport([-6.6, 0, 0.4], 0);
        p.c.activate();
        p.choose('Show me round');
    };
    r.tour = (me) => r.pages[me].c.tour.state();
    r.stop = (me) => (r.tour(me) || {stop: null}).stop;
    r.enter = (me) => {
        inbox.get(me).length = 0;
        r.here.add(me);
        r.pages[me].sync.enterRoom();
        r.pages[me].c.setRoom(new THREE.Group(), scene);
    };
    r.end = () => {
        Date.now = realnow;
    };
    await r.run((JOIN_WAIT + 1000) / 1000);
    return r;
};

['tea', 'ann'].forEach((driver) => test(`a teacher starts the tour: the class goes along, sees and hears each stop, and is done (${driver}'s `
    + 'browser drives)', async() => {
    const r = await hall({driver: driver});
    r.start('tea');
    assert.ok(await r.run(4, () => r.tour('ann') && r.tour('bob')), 'both go along');
    assert.equal(r.tour('tea'), null, 'the teacher is not taken');
    assert.deepEqual(barButtons(r.pages.tea.bar), ['pause', 'end'], 'nothing to skip on the way');
    assert.deepEqual(barButtons(r.pages.ann.bar), ['pause', 'leave']);
    for (const [stop, x] of [[0, -2], [1, 5], [2, 12]]) {
        assert.ok(await r.run(60, () => ['ann', 'bob'].every((me) => r.stop(me) === stop && r.tour(me).step !== 'go')), `at stop ${stop}`);
        ['ann', 'bob'].forEach((me) => r.pages[me].answers.q = stop === 1);
        assert.ok(await r.run(8, () => ['ann', 'bob'].every((me) => r.pages[me].ride.settled())), `there: ${stop}`);
        ['ann', 'bob'].forEach((me) => assert.ok(off(r.feet(me), [x, 0, -7]) < 5, `${me} is before picture ${stop}: ${r.feet(me)}`));
        assert.ok(off(r.feet('ann'), r.feet('bob')) >= 0.69, 'each on a place of their own');
        assert.deepEqual(barButtons(r.pages.tea.bar), ['pause', 'next', 'end']);
        ['ann', 'bob', 'tea'].forEach((me) => assert.ok(off(r.at(me).at, r.at(driver).at) < 0.3, me + ' sees her where she is'));
    }
    assert.ok(await r.run(60, () => !r.tour('ann') && !r.tour('bob')), 'over');
    ['ann', 'bob'].forEach((me) => assert.deepEqual(r.pages[me].recorded, ['anna-Tour_done'], me + ' has done it'));
    assert.ok(!r.pages.tea.recorded.includes('anna-Tour_done'));
    ['ann', 'bob', 'tea'].forEach((me) => assert.deepEqual(r.pages[me].did.filter((what) => what.startsWith('point')),
        ['point -2', 'point 5', 'point 12'], me + ' saw her point each out, once'));
    await r.run(40);
    ['ann', 'bob', 'tea'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, `${me} sees her home: ${r.at(me).at}`));
    assert.equal(r.pages.ann.bar, null);
    r.end();
}));

test('with a teacher there a student\'s "Show me round" is only talk', async() => {
    const r = await hall();
    r.start('ann');
    await r.run(3);
    assert.equal(r.tour('ann'), null);
    assert.deepEqual(r.pages.ann.labels(), ['Next', 'Who?'], 'the conversation goes on as one');
    assert.ok(off(r.at('ann').at, POST) < 0.1);
    r.end();
});

test('with no teacher the one who starts it goes alone', async() => {
    const r = await hall({names: ['ann', 'bob', 'cat'], driver: 'cat'});
    r.start('bob');
    assert.ok(await r.run(40, () => r.tour('bob') && r.tour('bob').step === 'say'));
    assert.deepEqual([r.tour('ann'), r.tour('cat')], [null, null]);
    assert.deepEqual(barButtons(r.pages.bob.bar), ['pause', 'next', 'end']);
    assert.equal(r.pages.ann.bar, null);
    r.pages.bob.choose('Next');
    await r.run(1);
    assert.equal(r.stop('bob'), 1, 'and moves it on');
    r.end();
});

test('a question: Answer for each, nobody but the teacher moves on, and the class goes when all have answered', async() => {
    const r = await hall();
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 1 && r.tour('ann').step === 'wait'));
    await r.run(3);
    assert.deepEqual(r.pages.ann.labels(), ['Answer']);
    assert.deepEqual(r.pages.tea.bar.waits, [0, 2]);
    // A tap on the guide is her line again, for one another browser walks her for too: not the talk she begins with.
    const at = r.at('bob').at;
    r.pages.bob.controls.teleport([at[0], 0, at[2] + 1.2], 0);
    r.pages.bob.c.close();
    r.pages.bob.c.activate();
    assert.deepEqual(r.pages.bob.labels(), ['Answer']);
    r.pages.tea.controls.teleport([at[0] + 1, 0, at[2] + 1.5], 0);
    const talks = r.pages.tea.recorded.length;
    r.pages.tea.c.activate();
    assert.equal(r.pages.tea.recorded.length, talks, 'nor does the teacher begin a new talk with her');
    r.pages.ann.answers.q = true;
    await r.run(3);
    assert.deepEqual(r.pages.tea.bar.waits, [1, 2]);
    assert.deepEqual(r.pages.ann.labels(), [], 'nothing more for ann to do');
    r.pages.ann.c.tour.skip();
    await r.run(1);
    assert.equal(r.stop('bob'), 1);
    r.pages.bob.answers.q = true;
    assert.ok(await r.run(4, () => r.stop('bob') === 2 && r.stop('ann') === 2), 'on');
    r.end();
});

test('the teacher pauses all; a student only their own ride, and is with the group again after; asides hold nobody', async() => {
    const r = await hall();
    r.start('tea');
    await r.run(4);
    r.pages.tea.c.tour.pause();
    await r.run(1.5);
    const [her, ann] = [r.at('bob').at, r.feet('ann')];
    await r.run(4);
    assert.ok(off(her, r.at('bob').at) < 0.05 && off(ann, r.feet('ann')) < 0.05, 'all stand');
    r.pages.tea.c.tour.goOn();
    await r.run(1);
    r.pages.ann.c.tour.pause();
    const stood = r.feet('ann');
    assert.deepEqual(barButtons(r.pages.ann.bar), ['goon', 'leave']);
    assert.ok(await r.run(40, () => r.tour('bob').step === 'say'), 'the others go on');
    assert.ok(off(stood, r.feet('ann')) < 0.3);
    r.pages.bob.choose('Who?');
    r.pages.ann.c.tour.goOn();
    await r.run(4);
    assert.ok(off(r.feet('ann'), r.at('ann').at) < 5, `with the group: ${off(r.feet('ann'), r.at('ann').at)} m`);
    assert.ok(await r.run(60, () => r.stop('ann') === 1 && r.stop('bob') === 1), 'on, aside or not');
    r.end();
});

test('one who comes in late is with the group where it is, and moves nobody', async() => {
    const r = await hall({names: ['ann', 'bob', 'tea', 'cat'], late: ['cat']});
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 1 && r.tour('ann').step === 'wait'));
    await r.run(5);
    const before = ['ann', 'bob'].map(r.feet);
    r.enter('cat');
    assert.ok(await r.run(12, () => r.tour('cat') && r.pages.cat.ride.settled() && r.tour('cat').step !== 'go'), 'cat is there');
    await r.run(3);
    assert.equal(r.stop('cat'), 1, 'not at the beginning');
    assert.ok(off(r.feet('cat'), [5, 0, -7]) < 6, `before the picture: ${r.feet('cat')}`);
    ['ann', 'bob'].forEach((me, i) => assert.ok(off(r.feet(me), before[i]) < 0.1, me + ' stays where she stood'));
    ['ann', 'bob'].forEach((me) => assert.ok(off(r.feet('cat'), r.feet(me)) >= 0.69, 'not on ' + me));
    assert.deepEqual(r.pages.tea.bar.waits, [0, 3]);
    r.end();
});

['go', 'say', 'wait'].forEach((step) => test(`the driver leaves (${step}): another browser walks her on, and nobody starts again`, async() => {
    const r = await hall({names: ['ann', 'bob', 'tea', 'cat'], driver: 'cat'});
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 1 && r.tour('ann').step === step));
    await r.run(step === 'go' ? 1.5 : 0.5);
    const at = r.at('ann').at;
    r.here.delete('cat');
    r.driver = 'ann';
    let jump = 0;
    let last = at;
    await r.run(5, () => {
        jump = Math.max(jump, off(r.at('bob').at, last));
        last = r.at('bob').at;
        return false;
    });
    assert.ok(jump < 0.5, `she does not jump: ${jump} m`);
    assert.ok(r.tour('ann') && r.tour('bob') && r.stop('bob') === 1, 'still on it');
    ['ann', 'bob'].forEach((me) => {
        r.pages[me].answers.q = true;
    });
    assert.ok(await r.run(120, () => !r.tour('ann') && !r.tour('bob')), 'to its end');
    ['ann', 'bob'].forEach((me) => assert.deepEqual(r.pages[me].recorded, ['anna-Tour_done'], me));
    await r.run(40);
    ['ann', 'bob', 'tea'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, `${me} sees her home`));
    r.end();
}));

test('one who leaves the tour is let go and may come back; the teacher ends it for all, with nothing recorded', async() => {
    const r = await hall();
    r.start('tea');
    await r.run(5);
    r.pages.ann.c.tour.leave();
    await r.run(2);
    assert.equal(r.tour('ann'), null);
    assert.equal(r.pages.ann.ride.riding(), false);
    assert.deepEqual(barButtons(r.pages.ann.bar), ['follow']);
    assert.ok(r.tour('bob'), 'bob goes on');
    r.pages.ann.c.tour.back();
    await r.run(2);
    assert.ok(r.tour('ann') && r.pages.ann.ride.riding(), 'ann again');
    r.pages.tea.c.tour.leave();
    await r.run(2);
    assert.deepEqual([r.tour('ann'), r.tour('bob')], [null, null]);
    assert.deepEqual([r.pages.ann.recorded, r.pages.bob.recorded], [[], []]);
    r.end();
});

test('on their own feet: nobody is carried, and the guide waits for the last of them, but not for ever', async() => {
    const r = await hall({along: 'own'});
    r.start('tea');
    await r.run(10);
    assert.ok(r.tour('ann') && !r.pages.ann.ride.riding());
    assert.ok(off(r.at('ann').at, r.feet('ann')) < 7.5, `she waits: ${off(r.at('ann').at, r.feet('ann'))} m`);
    const at = r.at('ann').at;
    await r.run(6);
    assert.ok(off(r.at('ann').at, at) < 0.3, 'still');
    assert.ok(await r.run(60, () => r.tour('ann').step !== 'go'), 'and goes on in the end');
    r.end();
});

test('at three frames a second too', async() => {
    const r = await hall({step: 1 / 3});
    r.start('tea');
    ['ann', 'bob'].forEach((me) => {
        r.pages[me].answers.q = true;
    });
    assert.ok(await r.run(8, () => !!r.tour('bob')));
    assert.ok(await r.run(400, () => !r.tour('ann') && !r.tour('bob')), 'to its end');
    ['ann', 'bob'].forEach((me) => assert.deepEqual(r.pages[me].recorded, ['anna-Tour_done'], me));
    r.end();
});

test('one who left a tour goes along on the next', async() => {
    const r = await hall();
    r.start('tea');
    await r.run(4);
    r.pages.ann.c.tour.leave();
    await r.run(1);
    r.pages.tea.c.tour.leave();
    await r.run(30);
    r.start('tea');
    assert.ok(await r.run(5, () => r.tour('ann') && r.tour('bob')), 'both');
    r.end();
});

test('an answer that reaches the next driver before its first frame does not end the tour', async() => {
    const r = await hall({names: ['ann', 'bob', 'tea', 'cat'], driver: 'cat'});
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 1 && r.tour('ann').step === 'wait'));
    r.here.delete('cat');
    r.driver = 'tea';
    r.pages.tea.sync.receive('bob', {t: 'w', sc: 'hall', n: 99999, i: [['set', 'tour:anna', 'answered-1']]});
    await r.run(3);
    assert.ok(r.tour('ann') && r.tour('bob'), 'still on it');
    r.end();
});

['ann', 'bob'].forEach((me) => test(`leaving the live room on a tour (${me}, ann drives): on that page the guide goes home and can be asked `
    + 'again', async() => {
    const r = await hall();
    r.start('tea');
    await r.run(8);
    assert.ok(off(r.at(me).at, POST) > 2);
    r.alone.add(me);
    r.driver = me === 'ann' ? 'bob' : 'ann';
    await r.run(40);
    assert.equal(r.tour(me), null);
    assert.ok(off(r.at(me).at, POST) < 0.1, `home: ${r.at(me).at}`);
    r.pages[me].controls.teleport([-6.6, 0, 0.4], 0);
    r.pages[me].c.activate();
    assert.ok(r.pages[me].shown() && r.pages[me].labels().includes('Show me round'), 'she answers again');
    r.end();
}));

test('after the driver has gone nobody waits for one who left the tour', async() => {
    const r = await hall({names: ['ann', 'bob', 'tea', 'cat'], driver: 'cat'});
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('bob') === 1 && r.tour('bob').step === 'wait'));
    r.pages.ann.c.tour.leave();
    await r.run(1);
    r.here.delete('cat');
    r.driver = 'bob';
    await r.run(3);
    r.pages.bob.answers.q = true;
    assert.ok(await r.run(5, () => r.stop('bob') === 2), 'on at once');
    r.end();
});

test('a new tour can start while she is still on her way home, and she comes back to her own post after', async() => {
    const r = await hall();
    r.start('tea');
    await r.run(10);
    r.pages.tea.c.tour.leave();
    await r.run(1);
    const at = r.at('tea').at;
    assert.ok(off(at, POST) > 2);
    r.pages.tea.controls.teleport([at[0], 0, at[2] + 1.2], 0);
    r.pages.tea.c.activate();
    r.pages.tea.choose('Show me round');
    assert.ok(await r.run(5, () => r.tour('ann') && r.tour('bob')), 'off again');
    r.pages.tea.c.tour.leave();
    await r.run(40);
    ['ann', 'bob', 'tea'].forEach((me) => assert.ok(off(r.at(me).at, POST) < 0.1, me));
    r.end();
});

test('when no tour comes of it (nobody drives who knows one) the talk goes on instead of closing', async() => {
    const r = await hall({driver: 'ann'});
    r.pages.ann.c.tour.asked = noop;
    r.start('tea');
    await r.run(6);
    assert.equal(r.tour('ann'), null);
    assert.ok(r.pages.tea.shown());
    assert.deepEqual(r.pages.tea.labels(), ['Next', 'Who?']);
    r.end();
});

test('the lines on the way to the next stop are said to the class, and nobody is shown a button that does nothing', async() => {
    const r = await hall({lines: {s1: {text: 'The Harbour.', gesture: 'point', point: 'harbour', replies: [{text: 'Next', next: 'm1'}]},
        m1: {text: 'Now to the market.', replies: [{text: 'Go on', next: 's2'}]}}});
    r.start('tea');
    assert.ok(await r.run(40, () => r.tour('ann') && r.tour('ann').line === 's1' && r.tour('ann').step === 'say'));
    assert.deepEqual(r.pages.ann.labels(), []);
    assert.ok(await r.run(20, () => r.tour('ann').line === 'm1' && r.tour('bob').line === 'm1'), 'both hear it');
    assert.equal(r.stop('ann'), 0);
    assert.deepEqual(r.pages.bob.labels(), []);
    assert.ok(await r.run(20, () => r.stop('ann') === 1));
    r.end();
});

test('a student in a headset is not taken along, held up, or marked as done; the class does not wait for them', async() => {
    const r = await hall();
    r.wearing = 'ann';
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('bob') === 1 && r.tour('bob').step === 'wait'));
    assert.equal(r.tour('ann'), null);
    assert.equal(r.pages.ann.ride.riding(), false);
    r.pages.bob.answers.q = true;
    assert.ok(await r.run(5, () => r.stop('bob') === 2));
    r.wearing = '';
    assert.deepEqual(barButtons(r.pages.ann.bar), ['follow'], 'and may follow when it is off');
    await r.run(60);
    assert.deepEqual(r.pages.ann.recorded, []);
    r.end();
});

test('two who come in late one after the other do not stand on each other', async() => {
    const r = await hall({names: ['ann', 'bob', 'tea', 'cat'], late: ['ann', 'cat'], driver: 'bob'});
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('bob') === 1 && r.tour('bob').step === 'wait'));
    for (const me of ['cat', 'ann']) {
        r.enter(me);
        assert.ok(await r.run(14, () => r.tour(me) && r.tour(me).step !== 'go' && r.pages[me].ride.settled()), me);
        await r.run(2);
    }
    [['ann', 'bob'], ['ann', 'cat'], ['bob', 'cat']].forEach(([a, b]) => assert.ok(off(r.feet(a), r.feet(b)) >= 0.45,
        `${a} and ${b}: ${off(r.feet(a), r.feet(b))} m`));
    r.end();
});

test('whoever drives next keeps their own line and its Answer', async() => {
    const r = await hall({names: ['ann', 'bob', 'tea', 'cat'], driver: 'cat'});
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 1 && r.tour('ann').step === 'wait'));
    r.here.delete('cat');
    r.driver = 'ann';
    await r.run(2);
    assert.ok(r.pages.ann.shown());
    assert.deepEqual(r.pages.ann.labels(), ['Answer']);
    r.end();
});

test('a tour that starts leaves everybody else\'s talks alone, in the browser that drives too', async() => {
    const ben = {id: 'ben', name: 'Ben', place: {position: [0, 0, 6]}, dialogue: {start: 'a', lines: {a: {text: 'Tea?',
        replies: [{text: 'Please', end: 'Tea'}]}}}};
    const r = await hall({names: ['ann', 'bob', 'cat'], driver: 'cat', more: [ben]});
    r.pages.cat.controls.teleport([0, 0, 7.3], 0);
    r.pages.cat.c.activate();
    assert.deepEqual(r.pages.cat.labels(), ['Please']);
    r.start('bob');
    assert.ok(await r.run(5, () => !!r.tour('bob')));
    assert.ok(r.pages.cat.shown());
    assert.deepEqual(r.pages.cat.labels(), ['Please']);
    r.end();
});

test('the end is recorded only for one who has nothing left to answer, at any stop', async() => {
    const r = await hall();
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 1 && r.tour('ann').step === 'wait'));
    r.pages.ann.answers.q = true;
    r.pages.tea.c.tour.skip();
    assert.ok(await r.run(120, () => !r.tour('ann') && !r.tour('bob')));
    assert.deepEqual([r.pages.ann.recorded, r.pages.bob.recorded], [['anna-Tour_done'], []]);
    // Bob is told what for, and has it as soon as he answers.
    assert.equal(r.pages.ann.bar, null);
    assert.equal(r.pages.bob.bar.owes, 'Task q');
    assert.deepEqual(barButtons(r.pages.bob.bar), ['answer', 'close']);
    r.pages.bob.c.tour.answer();
    assert.deepEqual(r.pages.bob.asked, ['q']);
    // Into another room: the line goes with him, and still does what it says.
    r.pages.bob.c.setRoom(new THREE.Group(), {id: 'yard', zones: [], interactables: [], characters: []});
    assert.equal(r.pages.bob.bar.owes, 'Task q');
    r.pages.bob.c.tour.answer();
    assert.deepEqual(r.pages.bob.asked, ['q', 'q']);
    r.pages.bob.c.tour.dismiss();
    assert.equal(r.pages.bob.bar, null, 'out of the way');
    r.pages.bob.answers.q = true;
    await r.run(2);
    assert.deepEqual(r.pages.bob.recorded, ['anna-Tour_done']);
    assert.equal(r.pages.bob.rooms.at(-1), 'hall', 'in the room of the tour');
    r.end();
});

test('a student who paused their own tour may go on with it when a teacher has come in', async() => {
    const r = await hall({names: ['ann', 'bob', 'tea'], late: ['tea']});
    r.start('ann');
    await r.run(4);
    r.pages.ann.c.tour.pause();
    await r.run(1);
    r.enter('tea');
    await r.run(3);
    assert.equal(barButtons(r.pages.ann.bar)[0], 'goon');
    r.pages.ann.c.tour.goOn();
    const at = r.at('ann').at;
    assert.ok(await r.run(4, () => off(r.at('ann').at, at) > 0.5), 'on they go');
    r.end();
});

test('the keyboard: an aside keeps it in the bubble; the group moving on does not take it from an answer being typed', async() => {
    const r = await hall();
    r.start('tea');
    assert.ok(await r.run(40, () => r.tour('ann') && r.tour('ann').step === 'say'));
    const who = r.pages.ann.replies.children.find((b) => /Who/.test(b.textContent));
    who.focus();
    who.click();
    assert.ok(r.pages.ann.replies.contains(document.activeElement), 'on Back');
    const field = element('textarea');
    field.focus();
    r.pages.tea.c.tour.skip();
    await r.run(1);
    assert.equal(document.activeElement, field);
    r.end();
});

test('a finish that is told twice is recorded once; another tour has its own', async() => {
    const r = await hall();
    ['ann', 'bob'].forEach((me) => r.pages[me].answers.q = true);
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 2 && r.tour('ann').step === 'say' && r.pages.ann.ride.settled()));
    // The driver as it stood at the last stop, told again after the end.
    const was = r.pages.ann.c.tour.keys();
    const {tour} = r.pages.bob.c;
    assert.ok(await r.run(60, () => !r.tour('bob')));
    assert.equal(r.pages.bob.recorded.length, 1);
    tour.apply(was);
    await r.run(0.05);
    tour.apply({});
    await r.run(3);
    assert.equal(r.pages.bob.recorded.length, 1, 'once');
    r.end();
});

['ann', 'bob', 'tea'].forEach((driver) => test(`a house rule holds for the one it is in force for (${driver} drives): let down before `
    + 'its zone, the others go on in, and on again with them after', async() => {
    const zone = {id: 'z', name: 'Market', center: [2.2, 1.5, 1], size: [5, 3, 22]};
    const inside = (point) => Math.abs(point[0] - 2.2) <= 2.5;
    const r = await hall({driver: driver, zones: [zone], houserules: [{id: 'hr', name: 'Not yet', zone: 'z', until: [{objective: 'x'}],
        strikes: 3, warnings: ['Stop']}]});
    ['ann', 'bob'].forEach((me) => r.pages[me].answers.q = true);
    r.pages.ann.closed = inside;
    r.start('tea');
    let deepest = -Infinity;
    const watch = (until) => () => {
        deepest = Math.max(deepest, r.feet('ann')[0]);
        return until();
    };
    assert.ok(await r.run(90, watch(() => r.stop('bob') === 1 && r.tour('bob').step !== 'go' && r.pages.bob.ride.settled())));
    assert.ok(inside(r.feet('bob')), 'bob goes in');
    assert.ok(deepest < -0.3 && deepest > -3, `ann is let down before it: ${deepest}`);
    assert.equal(r.pages.ann.told, 1, 'and told why, once');
    assert.equal(r.pages.ann.ride.riding(), false);
    assert.ok(barButtons(r.pages.ann.bar).includes('follow'));
    // Hers is lifted while they are in there.
    r.pages.ann.closed = null;
    assert.ok(await r.run(60, () => r.stop('ann') === 2 && r.tour('ann').step !== 'go' && r.pages.ann.ride.riding()
        && r.pages.ann.ride.settled()), 'on with the others');
    r.end();
}));

test('a wrong answer leaves Answer in the bar, and the next tour does not take the finish away', async() => {
    const r = await hall();
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('bob') === 1 && r.tour('bob').step === 'wait'));
    ['ann', 'bob'].forEach((me) => r.pages[me].tried.q = true);
    assert.ok(await r.run(120, () => !r.tour('bob') && r.pages.bob.bar && typeof r.pages.bob.bar.owes === 'string'));
    assert.deepEqual(barButtons(r.pages.bob.bar), ['answer', 'close'], 'another try');
    await r.run(20);
    r.start('tea');
    assert.ok(await r.run(5, () => !!r.tour('bob')));
    r.pages.tea.c.tour.leave();
    await r.run(1);
    assert.equal(r.pages.bob.bar.owes, 'Task q', 'there again');
    r.pages.bob.answers.q = true;
    await r.run(1);
    assert.deepEqual(r.pages.bob.recorded, ['anna-Tour_done']);
    r.end();
});

test('a finish waits for what stands on a line between two stops, too', async() => {
    const r = await hall({lines: {s2: {text: 'The Market.', gesture: 'point', point: 'market', replies: [{text: 'Go on', next: 'm'}]},
        m: {text: 'And now?', replies: [{text: 'Next', next: 's3', when: {objective: 'q'}}]}}});
    r.start('tea');
    assert.ok(await r.run(200, () => !r.tour('bob') && r.pages.bob.bar && typeof r.pages.bob.bar.owes === 'string'));
    assert.deepEqual(r.pages.bob.recorded, [], 'the server would refuse it');
    r.pages.bob.answers.q = true;
    await r.run(1);
    assert.deepEqual(r.pages.bob.recorded, ['anna-Tour_done']);
    r.end();
});

test('left outside with a key held: they stay there, nobody waits for their answer, and they go on once it is open', async() => {
    const r = await hall({along: 'stay', zones: [{id: 'z', name: 'Market', center: [2.2, 1.5, 1], size: [5, 3, 22]}],
        houserules: [{id: 'hr', name: 'Not yet', zone: 'z', until: [{objective: 'x'}], strikes: 3, warnings: ['Stop']}]});
    const {ann, bob} = r.pages;
    ann.closed = (point) => Math.abs(point[0] - 2.2) <= 2.5;
    r.start('tea');
    assert.ok(await r.run(60, () => r.stop('ann') === 0 && r.tour('ann').step !== 'go'));
    ann.key('KeyW', true);
    assert.ok(await r.run(60, () => r.stop('bob') === 1 && r.tour('bob').step === 'wait'));
    assert.equal(ann.closed(r.feet('ann')), false, `outside: ${r.feet('ann')}`);
    ann.key('KeyW', false);
    bob.answers.q = true;
    assert.ok(await r.run(8, () => r.stop('bob') === 2), 'on, though ann has not answered');
    ann.closed = null;
    assert.ok(await r.run(10, () => ann.ride.riding()), 'open to her: on again');
    r.end();
});

test('taken on again after a closed place, one may still go off by themselves (Home)', async() => {
    const r = await hall({zones: [{id: 'z', name: 'Market', center: [2.2, 1.5, 1], size: [5, 3, 22]}],
        houserules: [{id: 'hr', name: 'Not yet', zone: 'z', until: [{objective: 'x'}], strikes: 3, warnings: ['Stop']}]});
    const {ann, bob} = r.pages;
    [ann, bob].forEach((p) => p.answers.q = true);
    ann.closed = (point) => Math.abs(point[0] - 2.2) <= 2.5;
    r.start('tea');
    assert.ok(await r.run(90, () => ann.told === 1));
    ann.closed = null;
    assert.ok(await r.run(20, () => ann.ride.riding()));
    ann.c.tour.stepOff();
    await r.run(3);
    assert.equal(ann.ride.riding(), false);
    r.end();
});

test('bug: two whose browsers do not see each other as the group arrives end up side by side, not in one another (cm 1149, '
    + '2026-12-23)', async() => {
    const r = await hall({driver: 'tea'});
    r.start('tea');
    assert.ok(await r.run(30, () => r.stop('ann') === 0));
    r.blind = true;
    assert.ok(await r.run(60, () => ['ann', 'bob'].every((me) => r.tour(me) && r.tour(me).step === 'say')));
    await r.run(1);
    r.blind = false;
    await r.run(3);
    assert.equal(r.stop('ann'), 0);
    assert.ok(off(r.feet('ann'), r.feet('bob')) >= 0.45, `${off(r.feet('ann'), r.feet('bob'))} m apart`);
    r.end();
});

['ann', 'bob'].forEach((who) => test(`a guide a rule hides from one student alone (${who === 'ann' ? 'whose browser drives' : 'another drives'}): `
    + 'the class\'s tour goes on, and that student keeps the bar, is taken along and still gets the question', async() => {
    const r = await hall();
    const p = r.pages[who];
    r.start('tea');
    assert.ok(await r.run(120, () => r.stop('ann') === 0 && r.tour('ann').step === 'say' && r.tour('bob').step === 'say'));
    p.c.setState(new Set(['anna']), {});
    await r.run(1);
    assert.ok(r.tour('ann') && r.tour('bob'), 'nobody is off the tour');
    assert.ok(p.bar, 'the bar stays');
    assert.ok(p.c.speaking(), 'and a headset still shows the guide\'s line');
    assert.ok(await r.run(120, () => r.stop('ann') === 1 && r.stop('bob') === 1 && r.tour(who).step === 'wait'), 'on to the next stop');
    assert.ok(off(r.feet(who), r.at('tea').at) < 5, 'taken along');
    await r.run(3);
    assert.deepEqual(p.labels(), ['Answer']);
    r.pages.ann.answers.q = true;
    r.pages.bob.answers.q = true;
    assert.ok(await r.run(8, () => r.stop('ann') === 2 && r.stop('bob') === 2), 'the class does not wait');
    r.end();
}));
