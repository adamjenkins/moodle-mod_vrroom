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
 * Figures face the right way in every beat of a cut scene (cutscene.js), the Overseer's check for the cut-scene editor:
 * at the end of each move, everyone moved faces within 10° of what the move's face asks (a way, the way they go, turned
 * round, or towards a place or a person), and a person never turns faster than the guards' turn (360° a second). Checked
 * on the airport throw-out in the three stand-in rooms of the replay, and on a scene with no doors made of the v2 beats
 * (a person of the room walks up, points, speaks; the visitor turns to them and goes where they point).
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/cutscene_facing.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createCutScene, registerScene, validateScript, THROWN_OUT, doorwayPlan, yawTowards, angleTo, figuresOf}
    from '../../runtime/builtin/amd/src/cutscene.js';
import {SCENARIOS, STEP, trace} from './support/cutscene-trace.mjs';
import {english} from './support/lang-en.mjs';
import {register} from '../../runtime/builtin/amd/src/actions.js';

/** @var {number} How far off a figure may face from what its move asks (degrees). */
const TOLERANCE = 10;

/** @var {number} The most a person turns between two frames (degrees): 360° a second. */
const TURN_PER_FRAME = 360 * STEP / 1000 + 0.01;

const room = JSON.parse(readFileSync(new URL('../../environments/builtin/environments.json', import.meta.url))).rooms.airport;
const yawOf = (dir) => yawTowards([0, 0, 0], dir);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);
const off = (a, b) => Math.abs(angleTo(a, b));

test('airport throw-out: every figure faces the way its move asks at the end of each move, in each room', async() => {
    // The stand-in airport of the replay: the visitor at [3.7, 0, 1.8], the doors' middle, the forecourt.
    const plan = doorwayPlan([0, 1.2, 11.95], room.spawns[0].position);
    const from = [3.7, 0, 1.8];
    const hall = (() => {
        const d = [plan.doorway[0] - from[0], 0, plan.doorway[2] - from[2]];
        const n = Math.hypot(d[0], d[2]);
        return [d[0] / n, 0, d[2] / n];
    })();
    const dirs = {hall: hall, out: plan.out};
    const want = (face) => {
        if (typeof face === 'string') {
            return yawOf(dirs[face]);
        }
        if (face.back) {
            return yawOf(dirs[face.back]) + 180;
        }
        return yawOf(dirs[face.turn || face.going]);
    };
    for (const name of Object.keys(SCENARIOS)) {
        const {frames} = await trace(createCutScene, name);
        const at = (t) => frames.filter((f) => f.t <= t).pop();
        THROWN_OUT.moves.forEach((m, i) => {
            const f = at(m.to - STEP);
            if (m.who === 'visitor') {
                assert.ok(off(f.self[3], want(m.face)) <= TOLERANCE,
                    `${name}: moves[${i}] the visitor faces ${f.self[3]}°, not ${want(m.face)}° at ${f.t} ms`);
            } else {
                f.guards.forEach(([id, , , , facing]) => assert.ok(off(facing - 180, want(m.face)) <= TOLERANCE,
                    `${name}: moves[${i}] ${id} faces ${facing - 180}°, not ${want(m.face)}° at ${f.t} ms`));
            }
        });
        for (let k = 1; k < frames.length; k++) {
            frames[k].guards.forEach(([id, , , , facing], j) => {
                const before = frames[k - 1].guards[j];
                if (before && before[0] === id) {
                    assert.ok(off(before[4], facing) <= TURN_PER_FRAME, `${name}: ${id} turns ${off(before[4], facing)}° `
                        + `in one frame at ${frames[k].t} ms`);
                }
            });
        }
    }
});

/**
 * A scene with no doors, of the v2 beats: in a stand-in fire station, the officer (a person of the room) comes up beside
 * the visitor facing them, points at the helmet's pegs and says so; the visitor turns to the officer, walks to the pegs
 * looking where they go, nods, then turns back to the officer. Filmed from two placed views, one following the visitor.
 */
const HELMET = Object.freeze({
    title: 'Helmet on in the bay',
    needs: {cameras: [], doors: 0},
    marks: {pegs: {place: 'spot:helmet', offset: [0.8, 0]}, yard: {place: 'spawn:yard'}, desk: {place: 'roleplay:watch_desk:b'}},
    dirs: {topegs: {from: 'visitor', to: 'pegs'}},
    moves: [
        {who: 'visitor', from: 0, to: 2500, path: ['start'], face: {towards: 'c-officer'}},
        {who: 'c-officer', from: 0, to: 2500, over: 2000, path: ['post', {beside: 'visitor', dir: 'topegs', side: 1}],
            face: {towards: 'visitor'}},
        {who: 'visitor', from: 2500, to: 6000, path: ['start', 'pegs'], face: {going: 'topegs'}},
        {who: 'c-officer', from: 2500, to: 6000, path: [{beside: 'visitor', dir: 'topegs', side: 1}], face: {towards: 'pegs'}},
        {who: 'visitor', from: 6000, to: 9000, path: ['pegs'], face: {towards: 'c-officer'}},
    ],
    cues: [
        {at: 2000, who: 'c-officer', gesture: 'point', target: 'pegs'},
        {at: 2200, who: 'c-officer', say: {text: 'Helmet on in the bay, please.'}, when: 'after'},
        {at: 6200, who: 'visitor', gesture: 'nod'},
        {at: 9000, end: true, when: 'after'},
    ],
    shots: [
        {from: 0, to: 2500, view: {position: [-1, 1.7, -3], look: {who: 'visitor'}}},
        {from: 2500, to: 9000, view: {position: [-8, 1.8, 9], look: [-7, 1, 5]}},
    ],
});

/**
 * Play a script in a stand-in fire station (no doors, no cameras): the visitor at [-4, 0, 0] facing 0°, the officer
 * c-officer at [-2, 0, 3]. Records each frame: the visitor's feet and yaw, each person's place and yaw, the camera.
 *
 * @param {Object} script
 * @param {number} [eyes] The officer's eye height (m), when they are a figure of their own size.
 * @returns {Promise<Object>} {frames, events, landed}
 */
const play = async(script, eyes = 0) => {
    const THREE = {
        PerspectiveCamera: class {
            constructor() {
                const position = [0, 0, 0];
                this.position = {set: (x, y, z) => position.splice(0, 3, x, y, z), get: () => position.slice()};
                this.looking = null;
            }

            updateProjectionMatrix() {
                return undefined;
            }

            lookAt(x, y, z) {
                this.looking = [x, y, z];
            }

            updateMatrixWorld() {
                return undefined;
            }
        },
        Euler: class {
            constructor(x, y, z) {
                Object.assign(this, {x, y, z});
            }
        },
        Quaternion: class {
            setFromEuler(e) {
                Object.assign(this, {x: 0, y: Math.sin(e.y / 2), z: 0, w: Math.cos(e.y / 2)});
                return this;
            }
        },
    };
    const events = [];
    let self = null;
    const people = {};
    const avatar = (id) => ({
        id: id,
        act: (what) => events.push(['act', id, what]) && 0,
        gesture: (what, opts) => events.push(['gesture', id, what, opts.target || null]) && 1000,
        move: (what) => events.push(['dance', id, what]) && 1000,
        setGround: () => undefined,
        setPose: (pose) => {
            const q = pose.h;
            self = [q[0], q[1] - 1.6, q[2], 2 * Math.atan2(q[4], q[6]) * 180 / Math.PI];
        },
        update: () => undefined,
    });
    const officer = Object.assign(avatar('c-officer'), eyes ? {eyes: eyes} : {});
    globalThis.window = Object.assign(globalThis.window || {}, {addEventListener: () => undefined,
        removeEventListener: () => undefined});
    const realnow = Date.now;
    let now = 2000000;
    const started = now;
    Date.now = () => now;
    let landed = false;
    try {
        const scene = createCutScene(THREE, {
            camera: {fov: 70, aspect: 16 / 9, near: 0.05, far: 200},
            canvas: {addEventListener: () => undefined, removeEventListener: () => undefined},
            places: () => ({spawns: [{name: 'yard', position: [-5.3, 0, 7.4]}],
                spots: [{name: 'helmet', position: [-7.83, 1.93, 5.15]}],
                roleplay: [{name: 'watch_desk', a: {position: [4.1, 0, 2.7]}, b: {position: [4.1, 0, 5.3]}}]}),
            isXr: () => false,
            standing: () => ({position: [-4, 0, 0], yaw: 0}),
            spawnAt: () => null,
            nodeAt: () => null,
            door: () => events.push(['door']),
            lend: () => Promise.resolve(avatar('self')),
            giveBack: () => undefined,
            characters: {
                script: (id, at, facing) => {
                    people[id] = [at[0], at[1], at[2], facing - 180];
                },
                release: (id) => events.push(['release', id]),
                avatarOf: (id) => (id === 'c-officer' ? officer : null),
                placeOf: (id) => (id === 'c-officer' ? [-2, 0, 3] : null),
                facingOf: () => 180,
            },
            say: (text, at, who) => events.push(['say', text, who, at]),
            hush: () => undefined,
            finish: (land) => land(),
        });
        assert.deepEqual(registerScene('test-helmet', script), []);
        const rule = {enforcers: [], reset: {cutscene: 'test-helmet', line: ''}};
        assert.ok(scene.can(rule), 'a scene with no doors or cameras plays in a room without them');
        const done = scene.play(rule, null, () => {
            landed = true;
        });
        await Promise.resolve();
        await Promise.resolve();
        const frames = [];
        for (let t = 0; !landed && t <= 20000; t += STEP) {
            now = started + t;
            scene.update(t);
            const view = scene.camera();
            frames.push({t, self: self.slice(), people: JSON.parse(JSON.stringify(people)), camera: view.position.get(),
                look: view.looking});
        }
        await done;
        return {frames, events, landed};
    } finally {
        Date.now = realnow;
    }
};

test('a scene with no doors: the v2 beats validate, and the person is found as a figure', () => {
    assert.deepEqual(validateScript(HELMET), []);
    assert.deepEqual(figuresOf(HELMET), ['c-officer']);
    const bad = JSON.parse(JSON.stringify(HELMET));
    bad.shots.push({from: 9000, to: 9500, shot: 'outside'});
    bad.cues.push({at: 100, door: 'open'});
    bad.marks.out = {along: 1};
    const problems = english(validateScript(bad));
    assert.ok(problems.some((p) => p.includes('shots[2]')), 'a doorway shot needs doors');
    assert.ok(problems.some((p) => p.includes('door must be')), 'a door cue needs doors');
    assert.ok(problems.some((p) => p.includes('marks.out')), 'a doorway mark needs doors');
});

test('a scene with no doors: everyone faces the way each move asks, the person turns no faster than a guard', async() => {
    const {frames, events, landed} = await play(HELMET);
    assert.ok(landed, 'the scene ends and lands');
    const at = (t) => frames.filter((f) => f.t <= t).pop();
    const pegs = [-7.83 + 0.8, 0, 5.15];
    HELMET.moves.forEach((m, i) => {
        const f = at(m.to - STEP);
        const me = m.who === 'visitor' ? f.self : f.people[m.who];
        let want = null;
        if (m.face.towards) {
            const target = m.face.towards === 'visitor' ? f.self : (m.face.towards === 'pegs' ? pegs : f.people[m.face.towards]);
            want = yawTowards(me, target);
        } else {
            // Going towards the pegs: the way from where the visitor stood to them (they walk straight there).
            want = yawTowards([-4, 0, 0], pegs);
        }
        assert.ok(off(me[3], want) <= TOLERANCE, `moves[${i}] ${m.who} faces ${me[3].toFixed(1)}°, not ${want.toFixed(1)}° `
            + `at ${f.t} ms`);
    });
    for (let k = 1; k < frames.length; k++) {
        const a = frames[k - 1].people['c-officer'];
        const b = frames[k].people['c-officer'];
        if (a && b) {
            assert.ok(off(a[3], b[3]) <= TURN_PER_FRAME, `the officer turns ${off(a[3], b[3])}° in one frame at ${frames[k].t}`);
        }
    }
    // The officer ends beside the visitor at the pegs; the visitor stands at the pegs.
    const last = frames[frames.length - 1];
    assert.ok(Math.hypot(last.self[0] - pegs[0], last.self[2] - pegs[2]) < 0.01, 'the visitor reaches the pegs');
    const point = events.find((e) => e[0] === 'gesture' && e[1] === 'c-officer');
    assert.deepEqual(point && [point[2], point[3].map((v) => Math.round(v * 100) / 100)], ['point', [-7.03, 1.2, 5.15]],
        'the officer points at the pegs, at chest height');
    const said = events.find((e) => e[0] === 'say');
    assert.deepEqual(said && said.slice(1, 3), ['Helmet on in the bay, please.', 'c-officer'], 'the officer says the line');
    assert.ok(events.some((e) => e[0] === 'gesture' && e[1] === 'self' && e[2] === 'nod'), 'the visitor nods');
    assert.ok(events.some((e) => e[0] === 'release' && e[1] === 'c-officer'), 'the officer is given back at the end');
    assert.ok(!events.some((e) => e[0] === 'door'), 'no doors are touched');
    // The placed views: the first keeps the visitor's chest in frame, the second is fixed.
    const first = at(1000);
    assert.deepEqual(first.camera, [-1, 1.7, -3]);
    assert.deepEqual(first.look.map((v) => Math.round(v * 100) / 100), [-4, 1.2, 0]);
    assert.deepEqual(at(7000).camera, [-8, 1.8, 9]);
    assert.deepEqual(at(7000).look, [-7, 1, 5]);
});

test('an action added to the library plays from a cut scene; one the library lacks is refused', async() => {
    const salute = Object.assign({}, HELMET, {cues: HELMET.cues.map((c) => (c.gesture === 'point' ?
        Object.assign({}, c, {gesture: 'salute'}) : c))});
    const context = {characters: ['c-officer']};
    assert.ok(english(validateScript(salute, context)).some((e) => e.startsWith('cues[0]')), 'not known yet');
    const remove = register('salute', {ms: 900, needs: ['target'], motion: () => undefined});
    try {
        assert.deepEqual(english(validateScript(salute, context)), english(validateScript(HELMET, context)));
        const {events} = await play(salute);
        assert.ok(JSON.stringify(events).includes('salute'), JSON.stringify(events));
    } finally {
        remove();
    }
});

test('in the room a cut scene with an action the library lacks plays without that cue', async() => {
    const later = Object.assign({}, HELMET, {cues: HELMET.cues.map((c) => (c.gesture === 'point' ?
        Object.assign({}, c, {gesture: 'moonjump'}) : c))});
    assert.ok(validateScript(later).length > 0, 'the editor still refuses it');
    const {events} = await play(later);
    assert.ok(!JSON.stringify(events).includes('moonjump'));
    assert.ok(events.some((e) => e[0] === 'gesture' && e[1] === 'self' && e[2] === 'nod'), 'the rest plays: the visitor nods');
});

test('somebody small or tall is looked at and pointed at where their own chest is', async() => {
    const script = JSON.parse(JSON.stringify(HELMET));
    script.shots[0].view.look = {who: 'c-officer'};
    script.cues.push({at: 6400, who: 'visitor', gesture: 'point', target: 'c-officer'});
    assert.deepEqual(validateScript(script), []);
    for (const [eyes, chest] of [[0, 1.2], [0.8, 0.6], [3.2, 2.4]]) {
        const {frames, events} = await play(script, eyes);
        const look = frames.find((f) => f.t >= 1000).look;
        assert.ok(Math.abs(look[1] - chest) < 1e-9, `eyes at ${eyes || 1.6} m: looked at ${look[1]} m, not ${chest}`);
        const pointed = events.find((e) => e[0] === 'gesture' && e[1] === 'self' && e[2] === 'point');
        assert.ok(Math.abs(pointed[3][1] - chest) < 1e-9, `eyes at ${eyes || 1.6} m: pointed at ${pointed[3][1]} m`);
        // A place of the room is still pointed at as before.
        near(events.find((e) => e[1] === 'c-officer' && e[2] === 'point')[3][1], 1.2);
    }
});

test('a guard twice as tall is in the picture up to the eyes, and the picture without one is as it was', async() => {
    const lens = Math.tan(35 * Math.PI / 180);
    // How high above the floor the picture reaches where the guard stands (the camera's own tilt is small).
    const reach = (f, at) => {
        const flat = Math.hypot(f.look[0] - f.camera[0], f.look[2] - f.camera[2]);
        const far = Math.hypot(at[0] - f.camera[0], at[2] - f.camera[2]);
        const tilt = Math.atan2(f.look[1] - f.camera[1], flat);
        return f.camera[1] + far * Math.tan(tilt + Math.atan(lens));
    };
    const usual = await trace(createCutScene, 'plain');
    const same = await trace(createCutScene, 'plain', 'airport-thrown-out', {guard1: 1.6});
    assert.deepEqual(same.frames.map((f) => [f.camera, f.look]), usual.frames.map((f) => [f.camera, f.look]));
    const {frames} = await trace(createCutScene, 'airport', 'airport-thrown-out', {guard1: 3.2, guard2: 3.2});
    const shove = THROWN_OUT.shots.find((sh) => sh.shot === 'shove');
    const seen = frames.filter((f) => f.t >= shove.from && f.t < shove.to);
    assert.ok(seen.length > 0);
    seen.forEach((f) => f.guards.forEach(([id, ...at]) => assert.ok(reach(f, at) > 3.3,
        `${id}'s head is cut off at ${f.t} ms: the picture ends at ${reach(f, at).toFixed(2)} m`)));
});
