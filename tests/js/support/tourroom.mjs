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
 * The room the tests of the guided tour share: a built-in room, the two-storey gallery, with its walls, its stairs and the
 * room's real controls, and a guide with stops downstairs and upstairs.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {element, page} from './page.mjs';

const noop = () => undefined;
globalThis.vrroomTestStrings = {touranswer: 'Answer', personfollow: 'Follow {$a}', directions: 'Where is…?', directionstake: 'Can you take me there?',
    directionsask: 'What?', directionsnone: 'Never mind.', directionsway: 'This way.', directionsanswer: '{name}: {words}.'};

const THREE = await import('../../../runtime/builtin/amd/src/three-lazy.js');
const {attach} = await import('../../../runtime/builtin/amd/src/controls.js');
const {createWalk} = await import('../../../runtime/builtin/amd/src/environment.js');
const {createCharacters, offThing} = await import('../../../runtime/builtin/amd/src/characters.js');
const {createOpenBetween} = await import('../../../runtime/builtin/amd/src/portals.js');
const {createShowing, createStand, createTourRide, createRail} = await import('../../../runtime/builtin/amd/src/tourride.js');
const {barButtons} = await import('../../../runtime/builtin/amd/src/tourbar.js');
const {createLeadFollow} = await import('../../../runtime/builtin/amd/src/lead.js');
const {runningPace, WALK} = await import('../../../runtime/builtin/amd/src/tourwalk.js');
const {newGait, stepGait, footStep, treadOver, walkLean} = await import('../../../runtime/builtin/amd/src/live/avatarbody-lazy.js');
const {passes} = await import('../../../runtime/builtin/amd/src/tourplaces.js');
const {nextTourStep, readingTime, startsTour, tourOf} = await import('../../../runtime/builtin/amd/src/tour.js');

const ROOT = new URL('../../../environments/builtin/', import.meta.url);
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
        setGround: (y) => {
            avatar.ground = y;
        },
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
    const live = {on: false};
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
        findPath: change.findPath || ((from, to) => controls.findPathBetween(from, to)), canStand: (q) => controls.canStand(q),
        loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        count: (...what) => {
            recorded.push(what.join(' '));
            if (change.record) {
                change.record(what[1], c);
            }
        },
        guidance: () => ({scenes: [], graph: {}, done: () => false, gone: () => false}),
        follow: (id) => follow.start(id),
        floorAt: (x, z, y) => controls.floorAt(x, z, y), groundAt: change.groundAt || ((x, z, y) => mesh.heightAt(x, z, y, 0.6)), live: () => live.on,
        tour: {may: change.may || (() => true), busy: () => busy.on, ride: ride, showing: showing, question: change.question || (() => null), ask: change.ask || noop,
            ...(change.greet ? {greet: change.greet(controls, recorded)} : {}),
            onChange: (state) => {
                bar = state;
            }}});
    const follow = createLeadFollow({controls: controls, placeOf: (id) => c.placeOf(id), leads: (id) => c.leadsMe(id)});
    const {replies} = page.bubble();
    const lines = {...LINES, ...change.lines};
    c.setRoom(new THREE.Group(), {id: 'gallery', zones: [], interactables: PICTURES, ...change.scene,
        characters: [{...GUIDE, ...change.guide, dialogue: {start: 'hello', lines: lines},
            tour: {along: change.along || 'taken', ...(change.ways ? {ways: change.ways} : {stops: change.stops || GUIDE.tour.stops}),
                ...change.how}}].concat(change.others || [])});
    await new Promise((resolve) => setTimeout(resolve, 0));
    const api = {c, avatar, lost, live, controls, did, ride, recorded, facts, busy, canvas, bar: () => bar, fades: () => fades,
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
                follow.tick(now);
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

export {
    GUIDE, LINES, PICTURES, THREE, WALK, away, barButtons, createRail, createStand, footStep, mesh, newGait, nextTourStep,
    offThing, passes, readingTime, room, runningPace, startsTour, stepGait, talkTo, tourOf, treadOver,
    walkLean
};
