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
 * "Lead the way" (vrroomruntime_builtin/lead, characters.js): a character walks a visitor to a place in a room with a wall
 * between, with the room's real controls and paths; and up the stairs of a built-in room.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/lead.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const noop = () => undefined;
globalThis.self = globalThis;
globalThis.window = globalThis;
window.addEventListener = noop;
window.removeEventListener = noop;
window.matchMedia = () => ({matches: false, addEventListener: noop, removeEventListener: noop});

/** A page element that keeps its children and its listeners. */
const element = (tag = 'div') => {
    const classes = new Set();
    const listeners = {};
    const one = {tag: tag, style: {}, dataset: {}, attributes: {}, textContent: '', children: [], offsetWidth: 100, offsetHeight: 50,
        classList: {add: (...names) => names.forEach((n) => classes.add(n)), remove: (...names) => names.forEach((n) => classes.delete(n)),
            contains: (n) => classes.has(n), toggle: (n, on) => (on ? classes.add(n) : classes.delete(n))},
        setAttribute: (name, value) => {
            one.attributes[name] = value;
        },
        append: (...all) => one.children.push(...all), prepend: noop, remove: noop, contains: () => false,
        appendChild: (child) => one.children.push(child),
        replaceChildren: (...all) => {
            one.children = all;
        },
        addEventListener: (type, fn) => {
            (listeners[type] = listeners[type] || []).push(fn);
        },
        removeEventListener: noop, fire: (type, e) => (listeners[type] || []).forEach((fn) => fn(e)),
        click: () => one.fire('click', {preventDefault: noop}),
        querySelector: (what) => one.querySelectorAll(what)[0] || null,
        querySelectorAll: (what) => one.children.filter((child) => child.tag === what),
        focus: noop, setPointerCapture: noop, releasePointerCapture: noop,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})};
    return one;
};
globalThis.document = {addEventListener: noop, removeEventListener: noop, hidden: false, createElement: (tag) => {
    const one = element(tag);
    made.push(one);
    return one;
}};
let made = [];
globalThis.vrroomTestStrings = {personfollow: 'Follow {$a}', directions: 'Where is…?', directionsask: 'What are you looking for?',
    directionsnone: 'Never mind.', directionstake: 'Can you take me there?', directionsway: 'This way.', directionsanswer: '{name}: {words}.', placeahead: 'ahead'};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {attach} = await import('../../runtime/builtin/amd/src/controls.js');
const {createWalk, WALK_STEP} = await import('../../runtime/builtin/amd/src/environment.js');
const {createNav} = await import('../../runtime/builtin/amd/src/nav.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {LEAD, createLeadFollow, gapTo, nextStep, paceWith, wayTo} = await import('../../runtime/builtin/amd/src/lead.js');

const DOOR = {id: 'door-cafe', name: 'The Corner Café', center: [-12, 1.2, -6], size: [2, 2.4, 3]};
const DIALOGUE = {start: 'a', lines: {a: {text: 'Hello.', replies: [{text: 'Bye.', end: 'Bye'}]}}};
const DOORMAN = {id: 'doorman', name: 'Doorman', place: {position: [8, 0, 0], yaw: 20}, directions: true, leads: true,
    dialogue: DIALOGUE};

/**
 * A yard 40 m long with a wall across it, open at one end, a doorman on one side and a café door on the other.
 *
 * @param {Object} [change] More or other keys of the doorman; scene: more of the room; can: whether characters may lead here;
 *     met: the house rules this visitor has met.
 * @returns {Promise<Object>}
 */
const yard = async(change = {}) => {
    const {can = true, scene = {}, met = [], ...keys} = change;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 9), new THREE.MeshBasicMaterial());
    wall.position.set(0, 1.5, -3.5);
    wall.updateMatrixWorld(true);
    const solids = [wall];
    const canvas = element('canvas');
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 500);
    let posts = [];
    const controls = attach(camera, canvas, {obstacles: () => solids, walkmesh: () => null, isRoom: () => true, eyeHeight: 1.6,
        posts: () => posts, bounds: {min: [-20, 0, -8], max: [20, 4, 8]}});
    controls.teleport([8, 0, 1.6], 0);
    for (let i = 0; i < 400 && !controls.findPathBetween([8, 0, 2], [-8, 0, 2]); i++) {
        controls.update(0.05);
        await new Promise((resolve) => setTimeout(resolve, 5));
    }
    assert.ok(controls.findPathBetween([8, 0, 2], [-8, 0, 2]), 'the paths are there');
    const did = [];
    let pointsuntil = 0;
    let now = 1e6;
    const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop,
        stopPointing: () => {
            pointsuntil = 0;
        },
        isPointing: () => now < pointsuntil,
        gesture: (name, options) => {
            did.push([name, options && options.target ? 'at' : '']);
            pointsuntil = name === 'point' && options.target ? now + 5680 : 0;
        }};
    made = [];
    const person = {...DOORMAN, ...keys};
    const c = createCharacters(THREE, {camera: camera, canvas: canvas, stage: element(), position: () => controls.getPosition(),
        announce: noop, record: noop, isXr: () => false,
        onPosts: () => {
            posts = c.posts();
        },
        findPath: (from, to) => controls.findPathBetween(from, to), canStand: (p) => controls.canStand(p), canLead: () => can,
        ruleHolds: (id) => !met.includes(id),
        loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        guidance: () => ({scenes: [], graph: {}, done: () => false, gone: () => false}),
        follow: (id) => follow.start(id)});
    const follow = createLeadFollow({controls: controls, placeOf: (id) => c.placeOf(id), leads: (id) => c.leadsMe(id)});
    const replies = made.filter((one) => /replies/.test(one.className || ''))[0];
    c.setRoom(new THREE.Group(), {id: 'yard', zones: [DOOR], interactables: [], characters: [person], ...scene});
    await new Promise((resolve) => setTimeout(resolve, 0));
    const api = {c, controls, did, follow, canvas, person: () => c.state()[0],
        labels: () => replies.children.map((b) => b.textContent.replace(/^\d+\. /, '')),
        choose: (label) => {
            const button = replies.children.find((b) => b.textContent.replace(/^\d+\. /, '') === label);
            assert.ok(button, label + ' among ' + api.labels().join(' | '));
            button.click();
        },
        run: (seconds, each = noop, fps = 30) => {
            for (let i = 0; i < seconds * fps; i++) {
                now += 1000 / fps;
                follow.tick(now);
                controls.update(1 / fps);
                c.update(1 / fps, now);
                each(api);
            }
        },
        ask: () => {
            c.activate();
            api.choose('Where is…?');
            api.choose('The Corner Café');
            api.choose('Can you take me there?');
        }};
    return api;
};
const away = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);
const door = {target: DOOR.center, size: DOOR.size, floor: 0};

test('Asked to, the doorman walks a visitor who follows round the wall to the café door, points it out and goes back', async() => {
    const y = await yard();
    y.ask();
    assert.deepEqual(y.labels(), ['Follow Doorman']);
    y.choose('Follow Doorman');
    let nearest = Infinity;
    let through = false;
    y.run(30, () => {
        const {at} = y.person();
        nearest = Math.min(nearest, gapTo(at, door));
        through = through || (Math.abs(at[0]) < 0.2 && at[2] < 1);
        assert.ok(gapTo(y.controls.getPosition(), door) > 0.5, 'nobody is taken into the café');
    });
    assert.ok(!through, 'round the wall, not through it');
    assert.ok(nearest > 0.6 && nearest < 2, 'in front of the door, not in it: ' + nearest);
    assert.ok(gapTo(y.controls.getPosition(), door) < 5, 'the visitor is there');
    assert.deepEqual(y.did.filter(([name]) => name === 'point'), [['point', 'at'], ['point', 'at']], 'told, then shown');
    y.run(30);
    const home = y.person();
    assert.ok(away(home.at, [8, 0, 0]) < 0.3 && Math.abs(home.facing - 20) < 2, 'back at its post: ' + JSON.stringify(home));
    assert.equal(home.lead, null);
    assert.equal(y.follow.following(), '');
});

test('A visitor who stops is waited for and beckoned, one who comes on is led on, one who never comes is given up', async() => {
    const y = await yard();
    y.ask();
    y.run(8);
    assert.equal(y.person().lead.step, 'wait');
    const there = y.person().at;
    assert.ok(away(there, y.controls.getPosition()) < LEAD.behind + 1);
    assert.equal(y.did[y.did.length - 1][0], 'beckon');
    assert.deepEqual(y.controls.getPosition().map((v) => Math.round(v * 10) / 10), [8, 0, 1.6], 'nobody is moved unasked');
    y.controls.teleport([there[0] + 2, 0, there[2] + 1], 0);
    y.run(1);
    assert.equal(y.person().lead.step, 'go');
    y.run(LEAD.patience + 12);
    y.run(20);
    assert.equal(y.person().lead, null, 'home again');
});

test('A key of the visitor ends the following, and the character still leads', async() => {
    const y = await yard();
    y.ask();
    y.choose('Follow Doorman');
    y.run(5);
    const at = y.controls.getPosition();
    assert.ok(away(at, [8, 0, 1.6]) > 1);
    y.follow.stop();
    y.controls.stopWalk();
    const stopped = y.controls.getPosition();
    y.run(2);
    assert.ok(away(y.controls.getPosition(), stopped) < 0.1);
    assert.ok(y.person().lead);
});

test('Walking behind it, followed or by oneself, on a fast computer or a slow one, does not make it stop and start', async() => {
    for (const fps of [60, 4]) {
        const y = await yard();
        y.ask();
        y.choose('Follow Doorman');
        let waits = 0;
        let was = '';
        y.run(80, () => {
            const step = (y.person().lead || {}).step || '';
            waits += step === 'wait' && was !== 'wait' ? 1 : 0;
            was = step;
        }, fps);
        assert.ok(waits <= 1, fps + ' frames a second: waited ' + waits + ' times');
    }
});

test('On its way, and on its way home, it goes round a visitor who stands there, well clear of them', async() => {
    const y = await yard();
    y.ask();
    y.choose('Follow Doorman');
    let nearest = Infinity;
    y.run(60, () => {
        const p = y.person();
        if (p.lead && (p.lead.step === 'home' || away(p.at, [8, 0, 0]) > 1.5)) {
            nearest = Math.min(nearest, away(p.at, y.controls.getPosition()));
        }
    });
    assert.ok(nearest > 0.75, 'came within ' + nearest);
    assert.equal(y.person().lead, null, 'and is home');
});

test('A line of the character\'s own that points at a place offers to take the visitor there too', async() => {
    const y = await yard({dialogue: {start: 'a', lines: {a: {text: 'Hello.', replies: [{text: 'Where is the café?', next: 'cafe'}]},
        cafe: {text: 'Just along there.', gesture: 'point', point: 'door-cafe', replies: [{text: 'Thank you!', end: 'Bye'}]}}}});
    y.c.activate();
    y.choose('Where is the café?');
    assert.deepEqual(y.labels(), ['Thank you!', 'Can you take me there?', 'Where is…?']);
    y.choose('Can you take me there?');
    y.run(4);
    assert.ok(away(y.person().at, [8, 0, 0]) > 1);
});

test('One who is nearer the place than the character is not waited for', async() => {
    const y = await yard();
    y.ask();
    y.run(1);
    y.controls.teleport([-10, 0, 0], 0);
    y.run(1);
    assert.equal(y.person().lead.step, 'go');
    const steps = new Set();
    y.run(20, () => steps.add((y.person().lead || {}).step));
    assert.deepEqual([steps.has('show'), steps.has('wait')], [true, false], 'it comes after and points it out');
});

test('One that does not lead, sits, or is in a room where it may not, is not asked to; a line of its own then points', async() => {
    for (const change of [{leads: undefined}, {can: false}]) {
        const y = await yard({...change, dialogue: {start: 'a', lines: {a: {text: 'This way!', gesture: 'point', lead: true, point: 'door-cafe',
            replies: [{text: 'Bye.', end: 'Bye'}]}}}});
        y.c.activate();
        assert.deepEqual(y.did, [['point', 'at']]);
        assert.equal(y.person().lead, null);
        y.choose('Where is…?');
        y.choose('The Corner Café');
        assert.deepEqual(y.labels(), ['Bye.', 'Where is…?']);
    }
});

test('An author\'s line leads once its replies are done', async() => {
    const y = await yard({dialogue: {start: 'a', lines: {a: {text: 'Shall we?', gesture: 'point', lead: true, point: 'door-cafe',
        replies: [{text: 'Yes, please.', end: 'Bye'}]}}}});
    y.c.activate();
    y.run(3);
    assert.ok(away(y.person().at, [8, 0, 0]) < 0.1, 'still talking');
    y.choose('Yes, please.');
    y.run(2);
    assert.ok(away(y.person().at, [8, 0, 0]) > 1);
});

test('Nobody is led through another room\'s door, or where a house rule keeps people out', async() => {
    const gap = {id: 'gap', name: 'Staff only', center: [0, 1.2, 4], size: [2, 2.4, 8]};
    for (const more of [{houserules: [{zone: 'gap'}]}, {}]) {
        const y = await yard({scene: {zones: [DOOR, gap], ...more}});
        y.c.activate();
        y.choose('Where is…?');
        y.choose('The Corner Café');
        assert.equal(y.labels().includes('Can you take me there?'), !more.houserules);
    }
});

test('bug: one who stands behind a house rule leads those who have met it, and nobody else (the gate agent of the airport, '
    + '2026-12-23)', async() => {
    const airside = {id: 'airside', name: 'Airside', center: [8, 1.2, 0], size: [6, 2.4, 6]};
    const scene = {zones: [DOOR, airside], houserules: [{id: 'security', zone: 'airside'}, {id: 'checkin', zone: 'airside'}]};
    for (const [met, may] of [[['security', 'checkin'], true], [['checkin'], false], [[], false]]) {
        const y = await yard({scene: scene, met: met});
        y.c.activate();
        y.choose('Where is…?');
        y.choose('The Corner Café');
        assert.equal(y.labels().includes('Can you take me there?'), may, `met: ${met}`);
        if (may) {
            y.choose('Can you take me there?');
            y.run(3);
            assert.ok(away(y.person().at, [8, 0, 0]) > 1, 'and off they go');
        }
    }
});

test('A film has the character from its post, and gives it back there', async() => {
    const y = await yard();
    y.ask();
    y.run(3);
    assert.ok(away(y.person().at, [8, 0, 0]) > 1);
    y.c.script('doorman', [1, 0, 5], 0);
    y.run(1);
    y.c.release('doorman');
    assert.deepEqual(y.person().at, [8, 0, 0]);
    assert.equal(y.person().lead, null);
});

test('Its pace is the visitor\'s and a little more, from a stroll to a brisk walk', () => {
    assert.equal(paceWith(0, LEAD.apart), LEAD.slow);
    assert.ok(paceWith(2, 3) > 2 && paceWith(2, 4) < 2);
    assert.equal(paceWith(5, 2), LEAD.fast);
    assert.equal(paceWith(0, 9, true), LEAD.after);
    assert.ok(LEAD.fast > 2.5, 'ahead of one who walks (controls.js WALK)');
});

test('Someone who left, or is far too far away, is not led any more', () => {
    const lead = {step: 'go', waited: 0, closest: null};
    assert.equal(nextStep({...lead}, {gap: null, ahead: false, arrived: false, shown: false, dt: 0.1}), 'home');
    assert.equal(nextStep({...lead}, {gap: 40, ahead: false, arrived: false, shown: false, dt: 0.1}), 'home');
    assert.equal(nextStep({...lead}, {gap: 40, ahead: true, arrived: false, shown: false, dt: 0.1}), 'go');
});

test('The way to a place upstairs goes by the stairs; a place nobody can reach has none', async() => {
    const root = new URL('../../environments/builtin/', import.meta.url);
    const gallery = JSON.parse(readFileSync(new URL('environments.json', root))).rooms['twostorey-gallery'];
    const load = (file) => new Promise((resolve, reject) => {
        const buf = readFileSync(new URL(gallery.file.replace(/room\.glb$/, file), root));
        new THREE.GLTFLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', resolve, reject);
    });
    const walk = createWalk(THREE, (await load('walk.glb')).scene);
    const nav = createNav(THREE, {obstacles: () => [], posts: () => [], walkmesh: () => walk, bounds: () => gallery.bounds,
        step: WALK_STEP, rays: () => [0.5, 1.1], walkclear: () => Number(gallery.walkclear) || 0, isRoom: () => true});
    for (let i = 0; i < 600 && !nav.isReady(); i++) {
        nav.ensure();
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    const start = gallery.start.position.map(Number);
    const up = [];
    for (let x = gallery.bounds.min[0] + 1; x < gallery.bounds.max[0]; x += 1) {
        for (let z = gallery.bounds.min[2] + 1; z < gallery.bounds.max[2]; z += 1) {
            const y = walk.heightAt(x, z, 4, 1.5);
            if (y !== null && nav.findPath(start, [x, y, z])) {
                up.push([x, y, z]);
            }
        }
    }
    assert.ok(up.length, 'there is an upper floor');
    const [x, y, z] = up[Math.floor(up.length / 2)];
    const find = (from, to) => nav.findPath(from, to);
    const way = wayTo(start, {target: [x, y + 1.5, z], size: null, floor: y}, find, () => true);
    assert.ok(way && Math.abs(way[way.length - 1][1] - y) < 0.5, 'ends upstairs');
    assert.equal(wayTo(start, {target: [500, 0, 500], size: null, floor: 0}, find, () => true), null);
});
