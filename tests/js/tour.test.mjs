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
 * The guided tour (vrroomruntime_builtin/tour, tourride, tourbar) in a built-in room, the two-storey gallery, with its walls,
 * its stairs and the room's real controls: a guide with stops downstairs and upstairs.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/tour.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {element, page} from './support/page.mjs';

const noop = () => undefined;
globalThis.vrroomTestStrings = {touranswer: 'Answer'};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createWalk} = await import('../../runtime/builtin/amd/src/environment.js');
const {createCharacters, offThing} = await import('../../runtime/builtin/amd/src/characters.js');
const {createOpenBetween} = await import('../../runtime/builtin/amd/src/portals.js');
const {createShowing, createStand, createTourRide, createRail} = await import('../../runtime/builtin/amd/src/tourride.js');
const {barButtons} = await import('../../runtime/builtin/amd/src/tourbar.js');
const {runningPace, WALK} = await import('../../runtime/builtin/amd/src/tourwalk.js');
const {newGait, stepGait, footStep, walkLean} = await import('../../runtime/builtin/amd/src/live/avatarbody-lazy.js');
const {passes} = await import('../../runtime/builtin/amd/src/tourplaces.js');
const {nextTourStep, readingTime, startsTour, tourOf} = await import('../../runtime/builtin/amd/src/tour.js');

const ROOT = new URL('../../environments/builtin/', import.meta.url);
const gallery = JSON.parse(readFileSync(new URL('environments.json', ROOT))).rooms['twostorey-gallery'];
const load = (file) => new Promise((resolve, reject) => {
    const buf = readFileSync(new URL(gallery.file.replace(/room\.glb$/, file), ROOT));
    new THREE.GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', resolve, reject);
});
const mesh = createWalk(THREE, (await load('walk.glb')).scene);
const model = (await load('room.glb')).scene;
model.updateMatrixWorld(true);
const solids = [];
model.traverseVisible((node) => node.isMesh && solids.push(node));

// The pictures of cm 1149's tour, where they hang.
const PICTURES = [['kitchen', [-3.6, 1.6, -0.963]], ['hotel', [3.6, 1.6, -0.963]], ['post', [9.943, 5.2, 1]], ['library', [2.7, 5.2, -6.943]]]
    .map(([id, position]) => ({id: id, kind: 'image', name: id, position: position}));
const LINES = {
    hello: {text: 'Welcome!', replies: [{text: 'Show me round', next: 's1'}, {text: 'Not now', end: 'Later'}]},
    s1: {text: 'A kitchen.', gesture: 'point', point: 'kitchen', replies: [{text: 'Next', next: 's2'}]},
    s2: {text: 'What can you see?', gesture: 'point', point: 'hotel', replies: [{text: 'A suitcase.', next: 'yes'},
        {text: 'A bed.', next: 'no'}]},
    yes: {text: 'Yes!', replies: [{text: 'Next', next: 's3'}]},
    no: {text: 'Not quite.', replies: [{text: 'Look again', next: 's2'}]},
    s3: {text: 'A post office.', gesture: 'point', point: 'post', replies: [{text: 'Next', next: 's4'}]},
    s4: {text: 'A library.', gesture: 'point', point: 'library', replies: [{text: 'Thank you', end: 'Tour_done'}]},
};
const GUIDE = {id: 'anna', name: 'Anna', place: {position: [-9.2, 0, 2.7], yaw: 90}, dialogue: {start: 'hello', lines: LINES},
    tour: {along: 'taken', stops: [{line: 's1'}, {line: 's2'}, {line: 's3'}, {line: 's4'}]}};

/**
 * The gallery with a guide and one visitor before her.
 *
 * @param {Object} [change] along, lines (more or other lines), reduced, question (as the viewer's), stops, clock (what the
 *     search for places to stand measures its time by: a busy computer's runs away).
 * @returns {Promise<Object>}
 */
const room = async(change = {}) => {
    page.reset();
    const canvas = element('canvas');
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    let posts = [];
    const controls = attach(camera, canvas, {obstacles: () => solids, walkmesh: () => mesh, isRoom: () => true, eyeHeight: 1.6,
        posts: () => posts, bounds: gallery.bounds, walkclear: () => Number(gallery.walkclear) || 0});
    controls.teleport([-7.4, 0, 2.7], 90);
    const reachable = () => controls.findPathBetween([-7.4, 0, 2.7], [4, 3.6, -5.3]);
    for (let i = 0; i < 900 && !reachable(); i++) {
        controls.update(0.05);
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.ok(reachable(), 'the paths are there');
    let now = 1e6;
    let pointsuntil = 0;
    const did = [];
    const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop,
        stopPointing: () => {
            pointsuntil = 0;
        },
        isPointing: () => now < pointsuntil,
        gesture: (name, options) => {
            did.push(name + (options && options.target ? ' at' : ''));
            pointsuntil = name === 'point' && options.target ? now + 5680 : 0;
        }};
    const recorded = [];
    let bar = null;
    let fades = 0;
    const busy = {on: false};
    const lost = {on: false};
    const findPath = (from, to) => (lost.on ? null : controls.findPathBetween(from, to));
    const sight = createOpenBetween(THREE, () => solids, () => []);
    const showing = createShowing({canStand: (q) => controls.canStand(q), sight: sight,
        floor: (x, z, near) => controls.floorAt(x, z, near), now: change.clock || (() => now)});
    const ride = createTourRide({controls: controls, vector: (x, y, z) => new THREE.Vector3(x, y, z),
        findPath: findPath, canStand: (q) => controls.canStand(q),
        sight: sight, showing: showing, reduced: () => !!change.reduced, now: () => now,
        fade: (move) => {
            fades++;
            move();
            return true;
        }});
    const facts = {objectives: {}};
    const c = createCharacters(THREE, {camera: camera, canvas: canvas, stage: element(), position: () => controls.getPosition(),
        announce: noop, record: (id) => {
            recorded.push(id);
            if (change.record) {
                change.record(id, c);
            }
        }, isXr: () => false,
        onPosts: () => {
            posts = c.posts();
        },
        facts: () => ({objectives: facts.objectives, objective: () => false}),
        findPath: (from, to) => controls.findPathBetween(from, to), canStand: (q) => controls.canStand(q),
        loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        count: (...what) => {
            recorded.push(what.join(' '));
            if (change.record) {
                change.record(what[1], c);
            }
        },
        guidance: () => ({scenes: [], graph: {}, done: () => false, gone: () => false}),
        tour: {may: change.may || (() => true), busy: () => busy.on, ride: ride, showing: showing, question: change.question || (() => null), ask: change.ask || noop,
            ...(change.greet ? {greet: change.greet(controls, recorded)} : {}),
            onChange: (state) => {
                bar = state;
            }}});
    const {replies} = page.bubble();
    const lines = {...LINES, ...change.lines};
    c.setRoom(new THREE.Group(), {id: 'gallery', zones: [], interactables: PICTURES, ...change.scene,
        characters: [{...GUIDE, dialogue: {start: 'hello', lines: lines},
            tour: {along: change.along || 'taken', ...(change.ways ? {ways: change.ways} : {stops: change.stops || GUIDE.tour.stops}),
                ...change.how}}].concat(change.others || [])});
    await new Promise((resolve) => setTimeout(resolve, 0));
    const api = {c, lost, controls, did, ride, recorded, facts, busy, canvas, bar: () => bar, fades: () => fades,
        guide: () => c.state()[0], tour: () => c.tour.state(),
        labels: () => replies.children.map((b) => b.textContent.replace(/^\d+\. /, '')),
        choose: (label) => {
            const button = replies.children.find((b) => b.textContent.replace(/^\d+\. /, '') === label);
            assert.ok(button, label + ' among ' + api.labels().join(' | '));
            button.click();
        },
        key: (code, on = true) => (on ? canvas.fire('keydown', {code: code, repeat: false, preventDefault: noop})
            : canvas.fire('blur', {})),
        // The page stands still for so long, then goes on.
        stall: (seconds) => {
            now += seconds * 1000;
            controls.update(seconds);
            c.update(seconds, now);
        },
        run: (seconds, until = () => false, fps = 30) => {
            for (let i = 0; i < seconds * fps && !until(); i++) {
                now += 1000 / fps;
                controls.update(1 / fps);
                c.update(1 / fps, now);
            }
            return until();
        },
        start: () => {
            c.activate();
            api.choose('Show me round');
        }};
    return api;
};
const talkTo = (r, id) => {
    const [x, , z] = r.c.placeOf(id);
    const at = r.controls.getPosition();
    r.controls.setLook(Math.atan2(at[0] - x, at[2] - z) * 180 / Math.PI, 0);
    r.controls.update(0.001);
    r.c.activate();
};
const away = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

[30, 2].forEach((fps) => test(`Taken along, the visitor is carried to each stop, up the stairs too, and the tour ends (${fps} frames a `
    + 'second)', async() => {
    const r = await room();
    r.start();
    assert.equal(r.bar().aboard, true);
    const seen = [];
    let gap = 0;
    const step = () => {
        const state = r.tour();
        if (state && state.step === 'go') {
            gap = Math.max(gap, away(r.guide().at, r.controls.getPosition()));
        }
        return false;
    };
    for (const [stop, height] of [['s1', 0], ['s2', 0], ['s3', 3.6], ['s4', 3.6]]) {
        assert.ok(r.run(900, () => step() || (r.tour() || {}).step === 'say' && r.tour().line === stop, fps), 'at ' + stop);
        assert.ok(r.run(120, () => step() || r.ride.settled(), fps), 'there: ' + stop);
        assert.equal(r.tour().line, stop, 'she has not gone on before one could look');
        const me = r.controls.getPosition();
        seen.push(me);
        assert.ok(Math.abs(me[1] - height) < 0.3, `${stop}: at height ${me[1]}`);
        assert.ok(away(me, r.guide().at) < 4, `${stop}: ${away(me, r.guide().at)} m from her`);
        assert.ok(r.controls.canStand(me), stop + ': where one can stand');
        const [, shown] = PICTURES.map((one) => [one.id, one.position]).find(([id]) => id === LINES[stop].point);
        const seenpast = passes(me, shown, r.guide().at);
        assert.ok(seenpast > 0.6, `${stop}: she hides the picture: ${seenpast} m beside the view of it`);
        assert.ok(Math.hypot(me[0] - shown[0], me[2] - shown[2]) < 3.2, stop + ': near enough to see it');
        if (stop === 's2') {
            r.run(20, step, fps);
            assert.equal(r.tour().line, 's2', 'a line with a choice waits');
            r.choose('A bed.');
            r.choose('Look again');
            assert.equal(r.tour().stop, 1);
            r.choose('A suitcase.');
            assert.equal(r.tour().line, 'yes');
        }
    }
    assert.ok(gap < (fps > 10 ? 4.5 : 8), 'never far behind: ' + gap);
    assert.ok(r.run(60, () => !r.tour(), fps));
    assert.deepEqual(r.recorded.filter((id) => id !== 'anna'), ['anna-Tour_done']);
    assert.equal(r.bar(), null);
    assert.equal(r.controls.isMounted(), false);
    assert.equal(r.did.filter((what) => what === 'point at').length, 5, 'each thing pointed out, one twice');
    r.run(300, () => !r.guide().lead, fps);
    assert.ok(away(r.guide().at, GUIDE.place.position) < 0.3, 'and home');
}));

test('The view never jumps nor whips round: not at a stop, on the stairs, at a corner, or after the page stood still', async() => {
    const r = await room();
    r.start();
    let was = {at: r.controls.getPosition(), yaw: r.controls.getLook().yaw};
    const worst = {step: 0, turn: 0, climb: 0};
    const look = () => {
        const at = r.controls.getPosition();
        const {yaw} = r.controls.getLook();
        const turn = Math.abs(((yaw - was.yaw + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) * 180 / Math.PI;
        worst.step = Math.max(worst.step, Math.hypot(at[0] - was.at[0], at[2] - was.at[2]));
        worst.climb = Math.max(worst.climb, Math.abs(at[1] - was.at[1]));
        worst.turn = Math.max(worst.turn, turn);
        was = {at: at, yaw: yaw};
    };
    let frames = 0;
    let longest = 0;
    let began = performance.now();
    r.run(400, () => {
        longest = Math.max(longest, performance.now() - began);
        began = performance.now();
        look();
        frames++;
        if (frames % 97 === 0) {
            r.stall(1);
            look();
        }
        if (r.tour() && r.tour().line === 's2' && r.tour().step === 'say' && r.labels().includes('A suitcase.')) {
            r.choose('A suitcase.');
        }
        return !r.tour();
    });
    assert.equal(r.tour(), null, 'to the end');
    process.stdout.write(`# longest frame ${Math.round(longest)} ms\n`);
    assert.ok(worst.step < 0.45, `a step of ${worst.step} m in one frame`);
    assert.ok(worst.climb < 0.25, `up ${worst.climb} m in one frame`);
    assert.ok(worst.turn < 8, `a turn of ${worst.turn} degrees in one frame`);
});

test('A push steps off, looking and turning do not; Follow is offered again, and carries on from there', async() => {
    const r = await room();
    r.start();
    r.run(2);
    const yaw = r.controls.getLook().yaw;
    r.key('KeyA');
    r.run(1);
    r.key('KeyA', false);
    assert.ok(Math.abs(r.controls.getLook().yaw - yaw) > 0.5, 'the turn keys turn');
    assert.equal(r.tour().aboard, true);
    const turned = r.controls.getLook().yaw;
    r.run(2);
    assert.ok(Math.abs(r.controls.getLook().yaw - turned) < 1e-6, 'and the view is theirs from then on');
    r.key('KeyW');
    r.run(0.2);
    assert.equal(r.tour().aboard, true, 'a touch is no push');
    r.run(0.6);
    r.key('KeyW', false);
    assert.equal(r.tour().aboard, false);
    assert.equal(r.controls.isMounted(), false);
    assert.deepEqual(barButtons(r.bar()), ['pause', 'follow', 'leave']);
    r.c.tour.back();
    r.run(1);
    assert.equal(r.tour().aboard, true);
});

test('On again while she climbs the stairs, the visitor is carried up to her, not put there', async() => {
    const r = await room();
    r.start();
    assert.ok(r.run(200, () => {
        if (r.tour().line === 's2' && r.tour().step === 'say' && r.labels().includes('A suitcase.')) {
            r.choose('A suitcase.');
        }
        return r.tour().stop === 2 && r.guide().at[1] < 0.1 && r.controls.getPosition()[2] > 3.5;
    }));
    r.c.tour.stepOff();
    assert.ok(r.run(30, () => r.guide().at[1] > 1));
    // The paths are being worked out anew for a second, as they are while she walks.
    r.lost.on = true;
    r.c.tour.back();
    let was = r.controls.getPosition();
    let seconds = 0;
    let most = 0;
    r.run(8, () => {
        const at = r.controls.getPosition();
        most = Math.max(most, away(at, was));
        was = at;
        seconds += 1 / 30;
        r.lost.on = seconds < 1;
        return false;
    });
    assert.equal(r.fades(), 0);
    assert.ok(most < 0.45, `a step of ${most} m in one frame`);
    assert.ok(was[1] > 0.5, 'up the stairs');
});

test('One who must stay stays: a push, Home and a floor click do nothing; Pause does', async() => {
    const r = await room({along: 'stay'});
    r.start();
    r.run(1);
    r.key('KeyW');
    r.run(2);
    r.key('KeyW', false);
    assert.equal(r.tour().aboard, true);
    assert.equal(r.c.tour.stepOff(), false);
    r.controls.click({x: 0, y: -0.5});
    r.run(0.5);
    assert.equal(r.tour().aboard, true);
    assert.deepEqual(barButtons(r.bar()), ['pause']);
    r.c.tour.pause();
    r.run(2);
    const [me, her] = [r.controls.getPosition(), r.guide().at];
    r.run(3);
    assert.ok(away(me, r.controls.getPosition()) < 0.01 && away(her, r.guide().at) < 0.01, 'nothing moves');
    assert.deepEqual(barButtons(r.bar()), ['goon']);
    r.c.tour.goOn();
    // About a metre is left of her way, more or less by when she set off: on she goes, and gets there.
    assert.ok(r.run(5, () => r.tour().step === 'say'), 'on to the picture');
    assert.ok(away(her, r.guide().at) > 0.3, 'she walked there');
});

test('The room moves the visitor: the ride is over, and one who must stay is on it again at the next stop', async() => {
    const r = await room({along: 'stay'});
    r.start();
    r.run(2);
    r.controls.teleport([-5, 0, 6.2], 0);
    r.run(0.2);
    assert.equal(r.tour().aboard, false);
    assert.ok(r.run(120, () => r.tour().stop === 1));
    r.run(1);
    assert.equal(r.tour().aboard, true, JSON.stringify([r.tour(), r.bar(), r.controls.isMounted()]));
});

test('On their own, the guide waits for the visitor as long as they like, and never vanishes', async() => {
    const r = await room({along: 'own'});
    r.start();
    assert.deepEqual(barButtons(r.bar()), ['pause', 'follow', 'leave']);
    r.run(90);
    assert.equal(r.tour().step, 'go');
    assert.ok(away(r.guide().at, r.controls.getPosition()) < 7);
    assert.equal(r.did.filter((what) => what === 'beckon').length, 1);
    assert.ok(away(r.controls.getPosition(), [-7.4, 0, 2.7]) < 0.05, 'nobody is moved');
    r.controls.teleport([r.guide().at[0] + 1, 0, r.guide().at[2] + 1], 0);
    r.run(1.5);
    assert.ok(r.guide());
});

test('A visitor who walks behind her at an ordinary pace has her a few steps ahead, not off and waiting', async() => {
    const r = await room({along: 'own'});
    r.start();
    let most = 0;
    // 1.4 m a second along the way to her, up to a step and a half from her.
    const come = () => {
        const [me, her] = [r.controls.getPosition(), r.guide().at];
        const gap = away(me, her);
        const way = gap > 1.5 ? r.controls.findPathBetween(me, her) : null;
        if (way && way.points.length > 1) {
            const to = way.points.find((q) => away(q, me) > 0.06) || her;
            const t = Math.min(1, 1.4 / 30 / away(me, to));
            r.controls.stepBack(me.map((v, i) => v + (to[i] - v) * t));
        }
        most = Math.max(most, gap);
        return r.tour().stop === 1 && r.tour().step === 'say';
    };
    assert.ok(r.run(120, come));
    assert.ok(most < 4.5, 'at most ' + most + ' m apart');
    assert.equal(r.did.filter((what) => what === 'beckon').length, 0);
});

test('Begun at a stop from the editor, it goes there first, once its guide is in the room', async() => {
    const r = await room();
    const [data] = [{...GUIDE}];
    assert.equal(r.c.tour.begin(data, 'gone'), false);
    assert.equal(r.c.tour.begin(data, 's2'), true);
    r.run(0.1);
    assert.deepEqual([r.tour().stop, r.tour().line, r.tour().aboard], [1, 's2', true]);
    assert.ok(r.run(120, () => r.tour().step === 'say'));
});

test('A talk with somebody else on the way: the guide keeps quiet as long as it lasts, then says her line again', async() => {
    const bob = {id: 'bob', name: 'Bob', place: {position: [-7.4, 0, 1.2], yaw: 0}, dialogue: {start: 'a',
        lines: {a: {text: 'Hello.', replies: [{text: 'Hello, Bob', end: 'Greeted'}]}}}};
    const r = await room({others: [bob]});
    r.start();
    assert.ok(r.run(900, () => (r.tour() || {}).step === 'say' && r.tour().line === 's1'));
    r.choose('Next');
    assert.ok(r.run(900, () => (r.tour() || {}).step === 'say' && r.tour().line === 's2'));
    assert.ok(r.labels().includes('A suitcase.'));
    // Bob is beside the visitor here.
    r.c.script('bob', [r.controls.getPosition()[0], 0, r.controls.getPosition()[2] + 1], 0);
    talkTo(r, 'bob');
    assert.deepEqual(r.labels(), ['Hello, Bob']);
    r.run(4);
    assert.deepEqual(r.labels(), ['Hello, Bob'], 'the guide does not take the bubble');
    r.choose('Hello, Bob');
    r.run(2);
    assert.deepEqual(r.labels(), ['A suitcase.', 'A bed.'], 'her line again');
    assert.equal(r.tour().line, 's2');
});

test('A reply that counts does so on a tour too', async() => {
    const r = await room({lines: {s1: {...LINES.s1, replies: [{text: 'Next', next: 's2'},
        {text: 'Slower, please.', next: 'slow', counts: 'slower'}]}, slow: {text: 'A - kitchen.', replies: [{text: 'Back', next: 's1'}]}}});
    r.start();
    assert.ok(r.run(900, () => (r.tour() || {}).step === 'say' && r.tour().line === 's1'));
    r.choose('Slower, please.');
    assert.equal(r.tour().line, 'slow');
    assert.deepEqual(r.recorded, ['anna', 'anna slower s1']);
});

test('The bubble keeps off the picture it is about', () => {
    const stage = {width: 900, height: 640};
    const size = {width: 340, height: 160};
    const picture = {left: 320, top: 190, right: 640, bottom: 450};
    const face = {left: 700, top: 250, right: 790, bottom: 340};
    const at = offThing({left: 600, top: 330}, size, stage, picture, [face]);
    const box = {left: at.left - 170, right: at.left + 170, top: at.top - 160, bottom: at.top};
    const meets = (q) => box.left < q.right && q.left < box.right && box.top < q.bottom && q.top < box.bottom;
    assert.ok(!meets(picture) && !meets(face), JSON.stringify(box));
    assert.ok(box.left >= 0 && box.right <= 900 && box.top >= 0 && box.bottom <= 640);
    const clear = {left: 170, top: 180};
    assert.deepEqual(offThing(clear, size, stage, picture, []), clear, 'one that is off it stays');
});

test('Leave ends it at once: on one\'s feet, nothing recorded, the guide goes home', async() => {
    const r = await room();
    r.start();
    r.run(4);
    r.c.tour.leave();
    assert.equal(r.controls.isMounted(), false);
    assert.equal(r.bar(), null);
    r.run(60, () => !r.guide().lead);
    assert.ok(away(r.guide().at, GUIDE.place.position) < 0.3);
    assert.deepEqual(r.recorded, ['anna']);
});

['taken', 'own', 'stay'].forEach((along) => ['anna-Tour_done', 'thanks'].forEach((by) =>
    test(`An answer sets off a rule that hides the guide: the walk is over, without a fault (${along}, ${by})`, async() => {
        const counts = by === 'thanks';
        const r = await room({along: along, stops: counts ? [{line: 's1'}, {line: 's2'}] : [{line: 's1'}],
            record: (id, c) => id === by && c.setState(new Set(['anna']), {}, {}, new Set(), {}),
            lines: {s1: {...LINES.s1, replies: [{text: 'Thank you', ...(counts ? {next: 's2', counts: by} : {end: 'Tour_done'})}]}}});
        r.start();
        assert.ok(r.run(900, () => r.labels().includes('Thank you')), 'the line');
        r.choose('Thank you');
        assert.equal(r.guide().hidden, true);
        assert.equal(r.c.tour.state(), null);
        assert.equal(r.bar(), null);
        assert.equal(r.controls.isMounted(), false);
        r.run(3);
        // Shown again, she is there to talk to.
        r.c.setState(new Set(), {}, {}, new Set(), {});
        r.run(60, () => !r.guide().lead);
        assert.ok(away(r.guide().at, GUIDE.place.position) < 0.3);
    })));

test('A stop waits for a question: Answer opens it, one answer given offers to go on, a locked one is not waited for', async() => {
    const lines = {s1: {text: 'What is it?', gesture: 'point', point: 'kitchen',
        replies: [{text: 'Next', next: 's2', when: {objective: 'q1'}}]}};
    const state = {answered: false, locked: false};
    const asked = [];
    const r = await room({lines: lines, question: (id) => (id === 'q1' ? state : null), ask: (id) => asked.push(id)});
    r.start();
    assert.ok(r.run(120, () => r.tour().step === 'wait'));
    r.run(30);
    assert.equal(r.tour().line, 's1');
    assert.deepEqual(r.labels(), ['Answer']);
    r.choose('Answer');
    assert.deepEqual(asked, ['q1']);
    state.answered = true;
    r.run(1);
    assert.deepEqual(r.labels(), ['Answer', 'Next'], 'wrong, perhaps: they may try again or go on');
    r.choose('Next');
    assert.equal(r.tour().stop, 1);
    const locked = await room({lines: lines, question: () => ({answered: false, locked: true})});
    locked.start();
    assert.ok(locked.run(120, () => locked.tour().stop === 1), 'goes on without it');
});

test('A zone nobody may enter is not on the way: the guide speaks from where she is', async() => {
    const r = await room({scene: {zones: [{id: 'staff', name: 'Staff', center: [0, 1.5, 0], size: [2, 3, 20]}],
        houserules: [{zone: 'staff'}]}});
    r.start();
    assert.ok(r.run(120, () => r.tour().stop === 1 && r.tour().step === 'say'));
    assert.ok(r.guide().at[0] < -1 && r.controls.getPosition()[0] < -1);
    assert.equal(r.tour().stuck, true);
});

test('With reduced motion nobody glides: a fade to each stop', async() => {
    const r = await room({reduced: true});
    r.start();
    const before = r.controls.getPosition();
    let moved = 0;
    assert.ok(r.run(120, () => {
        moved = Math.max(moved, r.fades() ? 0 : away(before, r.controls.getPosition()));
        return r.tour().step === 'say' && r.fades() > 0;
    }));
    r.run(0.2);
    assert.equal(moved, 0);
    assert.ok(away(r.controls.getPosition(), r.guide().at) < 3);
});

test('An open panel holds everything; a headset puts the visitor on their feet and pauses', async() => {
    const r = await room();
    r.start();
    r.run(2);
    r.busy.on = true;
    const her = r.guide().at;
    r.run(5);
    assert.ok(away(her, r.guide().at) < 0.01);
    r.busy.on = false;
    r.c.tour.headset();
    assert.equal(r.controls.isMounted(), false);
    assert.deepEqual([r.tour().paused, r.tour().aboard], [true, false]);
    r.c.tour.goOn();
    r.c.tour.back();
    assert.equal(r.tour().aboard, true);
});

test('Only a reply of the opening starts it: "Back" from an aside does not', () => {
    assert.equal(startsTour(GUIDE, 's1', 'hello'), true);
    assert.equal(startsTour({...GUIDE, dialogue: {start: 'hello', lines: {...LINES, no: {text: '', replies: [{text: 'Back', next: 's1'}]}}}},
        's1', 'no'), false);
    assert.equal(startsTour(GUIDE, 's2', 'hello'), false);
    assert.equal(tourOf({...GUIDE, tour: {along: 'taken', stops: [{line: 'gone'}]}}), null);
    assert.equal(tourOf({...GUIDE, tour: {along: 'by balloon', stops: [{line: 's1'}]}}).along, 'own');
});

test('A line is up long enough to read, never less than the pointing', () => {
    assert.ok(readingTime('Hi.', true) >= 5680);
    assert.equal(readingTime('a'.repeat(120), false), 13000);
    assert.equal(readingTime('\u3042'.repeat(40), false), 13000);
    const state = {stop: 0, step: 'say', read: 0};
    assert.equal(nextTourStep(state, {dt: 900, arrived: true, timed: true, reading: 1000, held: false}), '');
    assert.equal(nextTourStep(state, {dt: 200, arrived: true, timed: true, reading: 1000, held: false}), 'next');
});

test('The bar says what one can do', () => {
    const state = {along: 'taken', paused: false, aboard: true, stuck: false, follows: false};
    assert.deepEqual(barButtons(state), ['pause', 'leave']);
    assert.deepEqual(barButtons({...state, along: 'stay'}), ['pause']);
    assert.deepEqual(barButtons({...state, along: 'stay', stuck: true}), ['pause', 'leave']);
    assert.deepEqual(barButtons({...state, along: 'own', aboard: false, follows: true}), ['pause', 'leave']);
    const rail = createRail([[0, 0, 0], [2, 0, 0], [2, 0, 2]]);
    assert.deepEqual([rail.length(), rail.at(3)], [4, [2, 0, 1]]);
});

[30, 3].forEach((fps) => test(`On a busy computer the guide sets off as soon as on a quick one (${fps} frames a second)`, async() => {
    // Every look at the clock finds it far on: the search for where to stand gets one spot done a frame.
    let ms = 0;
    const r = await room({clock: () => {
        ms += 50;
        return ms;
    }});
    r.start();
    const from = r.guide().at;
    assert.ok(r.run(3, () => away(r.guide().at, from) > 0.3, fps), 'on her way within 3 s');
    assert.ok(r.run(400, () => r.tour().step === 'say', fps), 'and there');
    assert.ok(r.run(60, () => r.ride.settled(), fps));
    const [me, shown] = [r.controls.getPosition(), PICTURES[0].position];
    assert.ok(Math.hypot(me[0] - shown[0], me[2] - shown[2]) < 5, 'before the picture');
}));

// Two languages: the first reply starts one way, the second the other.
const TWO = {
    hello: {text: 'English or Japanese?', replies: [{text: 'English', next: 's1'}, {text: 'Japanese', next: 'j1'},
        {text: 'Not now', end: 'Later'}]},
    j1: {text: 'Hotel (ja).', gesture: 'point', point: 'hotel', replies: [{text: 'Next (ja)', next: 'j2'}]},
    j2: {text: 'Kitchen (ja).', gesture: 'point', point: 'kitchen', replies: [{text: 'Thanks (ja)', end: 'Tour_done'}]},
};
const WAYS = [{stops: GUIDE.tour.stops}, {stops: [{line: 'j1'}, {line: 'j2'}]}];
const holding = (controls, recorded) => {
    const stand = createStand(controls, (x, y, z) => new THREE.Vector3(x, y, z));
    return {recorded: (id) => recorded.includes(id), hold: (on) => stand.hold(on)};
};

test('A tour with two ways: the reply chosen starts its own, with its own stops, to its end', async() => {
    const data = {...GUIDE, dialogue: {start: 'hello', lines: {...LINES, ...TWO}}, tour: {along: 'taken', ways: WAYS}};
    assert.deepEqual([tourOf(data).stops.length, tourOf(data, 1).stops.length, tourOf(data, 2)], [4, 2, null]);
    assert.deepEqual(['s1', 'j1', 'j2'].map((to) => startsTour(data, to, 'hello')), [true, true, false]);
    assert.equal(startsTour(data, 'j1', 's2'), false, 'from the other way');
    const r = await room({lines: TWO, ways: WAYS});
    r.c.activate();
    r.choose('Japanese');
    assert.equal(r.bar().of, 2);
    assert.ok(r.run(900, () => (r.tour() || {}).step === 'say'));
    assert.equal(r.tour().line, 'j1');
    assert.ok(r.run(900, () => !r.tour()));
    assert.deepEqual(r.recorded.filter((id) => id !== 'anna'), ['anna-Tour_done']);
});

test('A guide who runs is much sooner there, slower on the stairs, and the visitor is never far behind nor jerked', async() => {
    const times = [];
    for (const how of [{}, {pace: 'run'}]) {
        const r = await room({how: how});
        r.start();
        let clock = 0;
        let most = 0;
        let climbing = 0;
        let gap = 0;
        let seen = 0;
        let going = 0;
        let me = r.controls.getPosition();
        let her = r.guide().at;
        assert.ok(r.run(900, () => {
            clock += 1 / 30;
            const [now, at] = [r.controls.getPosition(), r.guide().at];
            const speed = Math.hypot(at[0] - her[0], at[2] - her[2]) * 30;
            most = Math.max(most, speed);
            if (Math.abs(at[1] - her[1]) * 30 > 0.8) {
                climbing = Math.max(climbing, speed);
            }
            assert.ok(away(now, me) * 30 < 6.5, 'the ride: ' + away(now, me) * 30);
            gap = Math.max(gap, away(now, at));
            if ((r.tour() || {}).step === 'go') {
                const want = Math.atan2(now[0] - at[0], now[2] - at[2]) * 180 / Math.PI;
                const aside = Math.abs(((want - r.controls.getYaw() + 540) % 360 + 360) % 360 - 180);
                going++;
                seen += aside < 45 ? 1 : 0;
            }
            [me, her] = [now, at];
            if ((r.tour() || {}).line === 's2' && r.tour().step === 'say' && r.labels().includes('A suitcase.')) {
                r.choose('A suitcase.');
            }
            return (r.tour() || {}).step === 'say' && r.tour().line === 's4';
        }));
        times.push(clock);
        if (how.pace) {
            assert.ok(most > 2.4 && most < 3.7, 'she runs: ' + most);
            assert.ok(climbing < 2.4, 'on the stairs: ' + climbing);
            assert.ok(gap < 6, 'behind her: ' + gap);
            assert.ok(seen / going > 0.6, 'in the view: ' + seen / going);
        } else {
            assert.ok(most < 2, 'she walks: ' + most);
        }
    }
    assert.ok(times[1] < times[0], times.join(' and '));
    assert.equal(runningPace([0, 0, 0], [[20, 0, 0]]), WALK.run);
    assert.ok(runningPace([0, 0, 0], [[0.5, 0, 0]]) < 2, 'the last steps');
    assert.equal(runningPace([0, 0, 0], [[4, 2, 0], [20, 2, 0]]), WALK.stairs);
});

test('One who runs steps longer, lifts the feet higher and leans further; nobody else does', () => {
    const at = (runs, speed) => {
        const gait = Object.assign(newGait(), {runs: runs});
        let lift = 0;
        for (let i = 0; i < 180; i++) {
            stepGait(gait, [0, 1.6, -speed * i / 60], 0, i * 1000 / 60);
            lift = i > 90 ? Math.max(lift, footStep(gait, 0).lift) : 0;
        }
        return {step: gait.step, lift: lift, lean: walkLean(gait), run: gait.run};
    };
    const [walks, runs, slow] = [at(false, 3.2), at(true, 3.2), at(true, 1.2)];
    assert.deepEqual([walks.run, runs.run, slow.run], [0, 1, 0]);
    assert.ok(runs.step > walks.step && runs.lift > walks.lift * 1.8 && runs.lean > walks.lean * 2);
    assert.deepEqual(slow, at(false, 1.2));
});

test('It begins by itself: the question stays until it is answered, and the visitor stands but looks round', async() => {
    const r = await room({lines: TWO, ways: WAYS, along: 'stay', how: {begins: 'arrival'}, greet: holding});
    const from = r.controls.getPosition();
    r.run(1);
    assert.deepEqual(r.labels(), ['English', 'Japanese', 'Not now'], 'nobody clicked');
    assert.equal(r.c.tour.asks(), true);
    r.key('KeyW');
    r.run(1);
    r.key('KeyW', false);
    assert.ok(away(from, r.controls.getPosition()) < 0.01, 'no step');
    assert.equal(r.c.tour.stepOff(), false, 'nor Home');
    const yaw = r.controls.getYaw();
    r.key('ArrowLeft');
    r.run(0.5);
    r.key('ArrowLeft', false);
    assert.notEqual(r.controls.getYaw(), yaw, 'looking round');
    const {close} = page.bubble();
    assert.equal(close.classList.contains('d-none'), true, 'no cross');
    close.click();
    r.run(0.2);
    assert.equal(r.labels().length, 3, 'the cross does not close it');
    r.controls.teleport([-6.4, 0, 2.7], 90);
    r.run(0.2);
    assert.equal(r.controls.isMounted(), true, 'moved by the room, held again');
    r.choose('Japanese');
    assert.equal(r.c.tour.asks(), false);
    assert.equal(r.bar().aboard, true, 'the ride has the visitor now');
    assert.ok(r.run(900, () => (r.tour() || {}).step === 'say'));
    assert.equal(close.classList.contains('d-none'), false, 'and the cross is back');
    assert.ok(r.run(900, () => !r.tour()));
    r.run(5);
    assert.equal(r.controls.isMounted(), false);
    assert.equal(r.c.tour.asks(), false, 'once');
});

test('An answer without a tour lets the visitor go; a finished tour, or a closed attempt, asks nobody', async() => {
    const how = {lines: TWO, ways: WAYS, along: 'stay', how: {begins: 'arrival'}};
    const r = await room({...how, greet: holding});
    r.run(1);
    r.choose('Not now');
    r.run(1);
    assert.deepEqual([r.c.tour.asks(), r.controls.isMounted()], [false, false]);
    for (const more of [{recorded: (id) => id === 'anna-Tour_done'}, {closed: () => true}]) {
        const quiet = await room({...how, greet: (...env) => ({...holding(...env), ...more})});
        quiet.run(2);
        assert.deepEqual([quiet.c.tour.asks(), quiet.controls.isMounted(), quiet.c.isTalking()], [false, false, false]);
    }
});

test('Where no tour can run (a headset) the question is asked all the same, and any answer lets the visitor go', async() => {
    const r = await room({lines: TWO, ways: WAYS, along: 'stay', how: {begins: 'arrival'}, may: () => false,
        greet: (...env) => ({...holding(...env), may: () => true})});
    r.run(1);
    assert.equal(r.c.tour.asks(), true);
    assert.equal(r.c.speaking().unasked, true, 'its panel comes into the view, wherever the guide stands');
    r.choose('Japanese');
    assert.equal(r.tour(), null);
    r.run(0.2);
    assert.deepEqual([r.c.tour.asks(), r.controls.isMounted(), r.labels()[0]], [false, false, 'Next (ja)']);
});

test('A tour one may leave only opens the talk, once: it can be closed, and nobody is held', async() => {
    const r = await room({how: {begins: 'arrival'}, greet: holding});
    r.run(1);
    assert.deepEqual([r.c.isTalking(), r.c.tour.asks(), r.controls.isMounted()], [true, false, false]);
    page.bubble().close.click();
    r.run(2);
    assert.equal(r.c.isTalking(), false);
});
