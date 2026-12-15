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
 * Tests of house rules (2026-12-13): the rule's status from the attempt's events (houserules.js), the strikes with their
 * debounce, warnings and reset, the step back, the let-through message (live/codec.js), the keep-out spheres of a
 * fly-only room (controls.js), the cut scene's geometry (cutscene.js) and the editor's copy of a room's example rule
 * (editor_houserules).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/houserules.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tapeLine, DEBOUNCE_MS, rulesOf, ruleStatus, nextStrike, stepBack, nearestEnforcer, createHouseRules}
    from '../../runtime/builtin/amd/src/houserules.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';
import {pushOutOfSpheres} from '../../runtime/builtin/amd/src/controls.js';
import {yawTowards, placesFit, doorwayPlan, lerp, cameraOf, cameraSet, createCutScene, BEATS, dollyAt, DOLLY}
    from '../../runtime/builtin/amd/src/cutscene.js';
import {addExample, clearersOf, barrierFor, forgetZone, groupsOf, withMissing} from '../../amd/src/editor_houserules-lazy.js';

const RULE = {id: 'hr1', name: 'Security', zone: 'z1', until: [{ending: 'c1-ok'}, {objective: 'o1'}],
    enforcers: ['c1', 'c2'], roles: ['roleplay:checkin:a'], strikes: 3, warnings: ['Stop!', 'Last warning.'],
    reset: {show: 'fade', landing: 's1', line: ''}};

const ev = (verb, type, id) => ({verb: verb, type: type, id: id});

test('rulesOf fills in the defaults and leaves out a rule without an id or zone', () => {
    const rules = rulesOf({houserules: [{id: 'a', zone: 'z', strikes: 9}, {zone: 'z'}, {id: 'b'}]});
    assert.equal(rules.length, 1);
    assert.equal(rules[0].strikes, 3);
    assert.deepEqual(rules[0].reset, {show: 'fade', landing: '', cutscene: '', cameras: '', line: ''});
    assert.deepEqual(rulesOf(null), []);
});

test('strikes count walk-ins until the rule is cleared; any reset starts every rule again', () => {
    const [rule] = rulesOf({houserules: [RULE]});
    assert.deepEqual(ruleStatus(rule, [ev('entered', 'rule', 'hr1'), ev('entered', 'rule', 'hr1')], new Set()),
        {strikes: 2, cleared: false, resets: 0});
    // Let through by the role-play place: later walk-ins are no strikes.
    assert.deepEqual(ruleStatus(rule, [ev('entered', 'rule', 'hr1'), ev('interacted', 'rule', 'hr1'),
        ev('entered', 'rule', 'hr1')], new Set()), {strikes: 1, cleared: true, resets: 0});
    // The conversation's ending clears it, and so does the task; a reset takes the ending away again.
    assert.equal(ruleStatus(rule, [ev('interacted', 'object', 'c1-ok')], new Set()).cleared, true);
    assert.equal(ruleStatus(rule, [], new Set(['o1'])).cleared, true);
    assert.deepEqual(ruleStatus(rule, [ev('interacted', 'object', 'c1-ok'), ev('entered', 'rule', 'hr1'),
        ev('reset', 'rule', 'other')], new Set()), {strikes: 0, cleared: false, resets: 0});
    assert.equal(ruleStatus(rule, [ev('reset', 'rule', 'hr1')], new Set()).resets, 1);
});

test('the last strike brings the reset; each one before it its warning', () => {
    const [rule] = rulesOf({houserules: [RULE]});
    assert.deepEqual(nextStrike(rule, {strikes: 0}), {number: 1, reset: false, warning: 'Stop!'});
    assert.deepEqual(nextStrike(rule, {strikes: 1}), {number: 2, reset: false, warning: 'Last warning.'});
    assert.equal(nextStrike(rule, {strikes: 2}).reset, true);
});

test('the step back faces away from the zone', () => {
    // Standing south of the zone (larger z): facing +z, yaw 180 (forward is (-sin yaw, -cos yaw)).
    const back = stepBack({center: [0, 1, 0]}, [0, 0, 5]);
    assert.deepEqual(back.position, [0, 0, 5]);
    assert.equal(Math.abs(back.yaw), 180);
    assert.equal(stepBack({center: [0, 1, 0]}, [5, 0, 0]).yaw, -90);
});

test('the nearest enforcer the room has says the warning', () => {
    const places = {c1: [10, 0, 0], c2: [2, 0, 0]};
    assert.equal(nearestEnforcer(RULE, (id) => places[id] || null, [0, 0, 0]), 'c2');
    assert.equal(nearestEnforcer(RULE, () => null, [0, 0, 0]), '');
});

test('a walk-in strikes, warns and steps back; within the debounce it only steps back; the last strike resets', () => {
    const events = [];
    const said = [];
    const backs = [];
    const resets = [];
    let now = 100000;
    let feet = [0, 0, 5];
    const rules = createHouseRules({
        rules: () => rulesOf({houserules: [RULE]}),
        events: () => events,
        completed: () => new Set(),
        zone: () => ({id: 'z1', center: [0, 1, 0], size: [2, 2, 2]}),
        inside: (zone, p) => Math.abs(p[0]) < 1 && Math.abs(p[2]) < 1,
        feet: () => feet,
        record: (verb, id) => events.push(ev(verb, 'rule', id)),
        placeOf: () => null,
        warn: (rule, text) => said.push(text),
        back: (place) => backs.push(place),
        reset: (rule) => resets.push(rule.id),
        now: () => now,
        busy: () => false,
    });
    rules.update();
    feet = [0, 0, 0];
    assert.equal(rules.entered('elsewhere'), false);
    assert.equal(rules.entered('z1'), true);
    assert.deepEqual(said, ['Stop!']);
    assert.deepEqual(backs[0].position, [0, 0, 5]);
    // The same step on the line: no new strike.
    now += DEBOUNCE_MS - 1;
    rules.entered('z1');
    assert.equal(events.length, 1);
    assert.equal(backs.length, 2);
    now += DEBOUNCE_MS;
    rules.entered('z1');
    now += DEBOUNCE_MS;
    rules.entered('z1');
    assert.deepEqual(events.map((e) => e.verb), ['entered', 'entered', 'entered', 'reset']);
    assert.deepEqual(resets, ['hr1']);
    assert.deepEqual(rules.status('hr1'), {strikes: 0, cleared: false, resets: 1});
});

test('a let-through travels to one person with the rules it clears, and a bad one is refused', () => {
    const message = {t: 'r', 'do': 'clear', to: 'peer-2', r: ['hr1'], n: 4};
    const data = encode('state', message);
    assert.ok(data);
    assert.deepEqual(decode('state', data), message);
    assert.equal(decode('state', JSON.stringify(Object.assign({}, message, {r: []}))), null);
    assert.equal(decode('state', JSON.stringify(Object.assign({}, message, {r: ['bad id!']}))), null);
    assert.equal(decode('state', JSON.stringify(Object.assign({}, message, {'do': 'send'}))), null);
});

test('a flier is kept out of keep-out spheres', () => {
    const out = pushOutOfSpheres([0.5, 0, 0], [{position: [0, 0, 0], radius: 1.6}]);
    assert.equal(out.pushed, true);
    assert.deepEqual(out.point.map((v) => Math.round(v * 1000) / 1000), [1.6, 0, 0]);
    assert.deepEqual(out.away, [1, 0, 0]);
    assert.equal(pushOutOfSpheres([5, 0, 0], [{position: [0, 0, 0], radius: 1.6}]).pushed, false);
    assert.equal(pushOutOfSpheres([0, 0, 0], [{position: [0, 0, 0], radius: 1}]).point[1], 1);
});

test('the cut scene: yaws, places a room needs, and the way out through the doors', () => {
    assert.equal(yawTowards([0, 0, 0], [0, 0, -1]), 0);
    assert.equal(yawTowards([0, 0, 0], [-1, 0, 0]), 90);
    assert.deepEqual(lerp([0, 0, 0], [2, 0, 2], 2), [2, 0, 2]);
    // The room's places as environments.json has them: lists of named entries.
    const places = {cameras: [{name: 'hall_security', position: [1, 2, 9], look: [3, 1, 2]},
        {name: 'doors_outside', position: [3, 1, 16], look: [0, 1, 12]}], doors: [{name: 'front', clip: 'door:front'}]};
    assert.equal(placesFit('airport-thrown-out', places), true);
    assert.deepEqual(cameraOf(places, 'doors_outside').look, [0, 1, 12]);
    assert.equal(cameraOf(places, 'nowhere'), null);
    assert.equal(placesFit('airport-thrown-out', Object.assign({}, places, {cameras: places.cameras.slice(1)})), false);
    assert.equal(placesFit('airport-thrown-out', Object.assign({}, places, {doors: []})), false);
    assert.equal(placesFit('nowhere', places), false);
    // Doors at z 12, the forecourt at z 13.6: out is +z, inside is 1.2 m behind the doors.
    const plan = doorwayPlan([0, 1.2, 12], [0, 0, 13.6]);
    assert.deepEqual(plan.out, [0, 0, 1]);
    assert.deepEqual(plan.inside, [0, 0, 10.8]);
    assert.equal(plan.outside[2] > 12, true);
    assert.equal(plan.doorway[1], 0);
});

test("the editor copies a room's example rule with what it needs, and only the people the room has", () => {
    const scene = {zones: [], spawn: [], interactables: [], characters: [{id: 'c1', name: 'Officer'}]};
    const example = {rule: Object.assign({}, RULE, {enforcers: ['c1', 'c2']}), zone: {id: 'z1', name: 'Airside'},
        spawn: {id: 's1', position: [0, 0, 5]}, interactables: [{id: 'h1', name: 'Helmet'}]};
    assert.equal(addExample(scene, example), true);
    assert.deepEqual(scene.houserules[0].enforcers, ['c1']);
    assert.deepEqual(scene.zones.map((z) => z.id), ['z1']);
    assert.deepEqual(scene.spawn.map((s) => s.id), ['s1']);
    assert.deepEqual(scene.interactables.map((i) => i.id), ['h1']);
    assert.equal(addExample(scene, example), false);
    assert.equal(scene.zones.length, 1);
    // What can clear a rule: the people's endings, the things to use, the role-play places.
    scene.characters[0].dialogue = {start: 'a', lines: {a: {text: 'Hi', replies: [{text: 'Ok', end: 'Checked_in'}]}}};
    const keys = clearersOf(scene, [{spot: 'roleplay:checkin:a', label: 'checkin (a)'}, {spot: 'seat:x'}])
        .map((c) => c.key);
    assert.deepEqual(keys, ['ending:c1-Checked_in', 'object:h1', 'cleared:roleplay:checkin:a']);
});

/**
 * A stand-in for the three.js the cut scene uses: a camera it can aim, and rotations it only passes on.
 *
 * @returns {Object}
 */
const fakeThree = () => {
    const vector = () => ({x: 0, y: 0, z: 0, set(x, y, z) {
        Object.assign(this, {x: x, y: y, z: z});
        return this;
    }});
    return {
        PerspectiveCamera: class {
            /** A camera with a position it can set and aim. */
            constructor() {
                this.position = vector();
            }
            /** Nothing to do. */
            updateProjectionMatrix() {
                return undefined;
            }
            /**
             * Aim (kept, for the tests to read).
             *
             * @param {number} x
             * @param {number} y
             * @param {number} z
             */
            lookAt(x, y, z) {
                this.look = [x, y, z];
            }
            /** Nothing to do. */
            updateMatrixWorld() {
                return undefined;
            }
        },
        Quaternion: class {
            /** A rotation of 0. */
            constructor() {
                Object.assign(this, {x: 0, y: 0, z: 0, w: 1});
            }
            /** @returns {Object} itself */
            setFromEuler() {
                return this;
            }
        },
        Euler: class {},
    };
};

test("the airport cut scene closes a warning still open, says the line by the student, and closes it at the end", async() => {
    const calls = [];
    const actor = () => ({act: () => 0, update: () => undefined, setPose: () => undefined, setGround: () => undefined});
    const places = {cameras: [{name: 'hall_security', position: [1, 2.4, 9], look: [3.8, 1, 2]},
        {name: 'doors_outside', position: [3.6, 1.7, 16.5], look: [0, 0.9, 12.6]}],
    doors: [{name: 'front', clip: 'door:front', nodes: ['l', 'r'], duration: 1.2}]};
    const env = {
        camera: {fov: 60, aspect: 1.5, near: 0.1, far: 100},
        canvas: {addEventListener: () => undefined, removeEventListener: () => undefined},
        places: () => places, isXr: () => false,
        standing: () => ({position: [2.5, 0, 1.2], yaw: 180}),
        spawnAt: () => [0, 0, 14.6],
        nodeAt: (n) => (n === 'l' ? [-0.8, 1, 12] : [0.8, 1, 12]),
        door: () => undefined,
        lend: () => Promise.resolve(actor()), giveBack: () => calls.push('giveback'),
        characters: {script: () => true, release: () => true, avatarOf: () => actor(), placeOf: () => [3.8, 0, 2.7]},
        hush: () => calls.push('hush'),
        say: (text, at) => calls.push(['say', text, at]),
        finish: (land) => {
            calls.push('finish');
            land();
        },
    };
    const realnow = Date.now;
    const hadwindow = 'window' in globalThis;
    globalThis.window = globalThis.window || {addEventListener: () => undefined, removeEventListener: () => undefined};
    let now = 1000000;
    Date.now = () => now;
    try {
        const scene = createCutScene(fakeThree(), env);
        const rule = {id: 'hr', enforcers: ['g1', 'g2'],
            reset: {show: 'cutscene', cutscene: 'airport-thrown-out', landing: 'forecourt', line: 'Oh, again.'}};
        assert.ok(scene.can(rule));
        const done = scene.play(rule, 'forecourt', () => calls.push('land'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        assert.equal(calls[0], 'hush', 'a warning bubble still open closes as the scene starts');
        for (let t = 0; t <= BEATS.end; t += 100) {
            now = 1000000 + t;
            scene.update(t);
        }
        await done;
        const said = calls.find((c) => Array.isArray(c) && c[0] === 'say');
        assert.ok(said, 'the line is said');
        assert.equal(said[1], 'Oh, again.');
        assert.ok(Array.isArray(said[2]) && said[2].length === 3, 'said where the student stands, for the bubble');
        assert.ok(Math.hypot(said[2][0], said[2][2] - 14.6) < 3, 'that is on the forecourt, outside the doors');
        const last = calls.lastIndexOf('hush');
        assert.ok(last > calls.indexOf(said) && last < calls.indexOf('finish'), 'the line closes before the last fade');
    } finally {
        Date.now = realnow;
        if (!hadwindow) {
            delete globalThis.window;
        }
    }
});

test("the airport cut scene walks the student out held by both guards, who shove them out; every shot sees all three", async() => {
    const DOORZ = 12;
    let now = 1000000;
    const acts = [];
    const actor = (name) => {
        const a = {name: name, at: null, action: null,
            act(what, options = {}) {
                acts.push({who: name, what: what, options: options, t: now - 1000000});
                a.action = {what: what, start: now};
                return 1000;
            },
            actTravel: () => (a.action && a.action.what === 'stumble' ? Math.min(1, (now - a.action.start) / 850) : 0),
            update: () => undefined, setGround: () => undefined,
            setPose(pose) {
                a.at = [pose.h[0], pose.h[1] - 1.6, pose.h[2]];
            }};
        return a;
    };
    const student = actor('student');
    const guards = {g1: actor('g1'), g2: actor('g2')};
    const placed = {};
    // The hall's named camera looks through a departures board; the building's front (z = DOORZ) is a wall but for
    // its doorway (|x| < 0.8).
    const hallcam = [1, 2.4, 9];
    // The room's own shots: one for the shove on the forecourt, 32° off the way out; one for the walk, badly placed.
    const SHOVECAM = [1.27, 2.0, 14.43];
    const WALKCAM = [-3, 1.7, 9];
    // A rail for the walk camera, ahead of the walk's end and backing away towards the doors.
    const RAIL = [[1.258, 1.8, 9.23], [0.223, 1.8, 11.5]];
    // A queue-barrier post 1 m high just ahead of where the student stands, a little to one side of the way out.
    const POST = [2.1, 7.6];
    const post = (a, b) => {
        const dx = b[0] - a[0];
        const dz = b[2] - a[2];
        const u = Math.max(0, Math.min(1, ((POST[0] - a[0]) * dx + (POST[1] - a[2]) * dz) / (dx * dx + dz * dz || 1)));
        return Math.hypot(a[0] + dx * u - POST[0], a[2] + dz * u - POST[1]) < 0.06 && a[1] + (b[1] - a[1]) * u < 1.0;
    };
    const blocked = (a, b) => {
        if (a[0] === hallcam[0] && a[1] === hallcam[1] && a[2] === hallcam[2]) {
            return true;
        }
        if (post(a, b)) {
            return true;
        }
        // The room's walk camera was put behind a wall: it sees nothing.
        if (a[0] === WALKCAM[0] && a[1] === WALKCAM[1] && a[2] === WALKCAM[2]) {
            return true;
        }
        if ((a[2] - DOORZ) * (b[2] - DOORZ) >= 0) {
            return false;
        }
        const k = (DOORZ - a[2]) / (b[2] - a[2]);
        return Math.abs(a[0] + (b[0] - a[0]) * k) >= 0.8;
    };
    const places = {cameras: [{name: 'hall_security', position: hallcam, look: [3.8, 1, 2]},
        {name: 'doors_outside', position: [3.6, 1.7, 16.5], look: [0, 0.9, 12.6]},
        {name: 'cutscene_shove', position: SHOVECAM, look: [0, 1, 12.4]},
        {name: 'cutscene_walk_1', position: RAIL[0], look: [1.7, 1, 8.3]},
        {name: 'cutscene_walk_1_end', position: RAIL[1], look: [1.7, 1, 8.3]},
        {name: 'cutscene_walk_2', position: WALKCAM, look: [2, 1, 7]}],
    doors: [{name: 'front', clip: 'door:front', nodes: ['l', 'r'], duration: 1.2}]};
    const env = {
        camera: {fov: 60, aspect: 1.5, near: 0.1, far: 100},
        canvas: {addEventListener: () => undefined, removeEventListener: () => undefined},
        places: () => places, isXr: () => false,
        standing: () => ({position: [2.5, 0, 6.5], yaw: 0}),
        spawnAt: () => [0, 0, 14.6],
        nodeAt: (n) => (n === 'l' ? [-0.8, 1, DOORZ] : [0.8, 1, DOORZ]),
        door: () => undefined,
        blocked: blocked,
        lend: () => Promise.resolve(student), giveBack: () => undefined,
        characters: {script: (id, at) => {
            placed[id] = at.slice();
            return true;
        }, release: () => true, avatarOf: (id) => guards[id], placeOf: (id) => (id === 'g1' ? [4, 0, 3] : [1, 0, 3])},
        hush: () => undefined, say: () => undefined,
        finish: (land) => land(),
    };
    const realnow = Date.now;
    const hadwindow = 'window' in globalThis;
    globalThis.window = globalThis.window || {addEventListener: () => undefined, removeEventListener: () => undefined};
    Date.now = () => now;
    try {
        assert.ok(BEATS.end >= 10000 && BEATS.end <= 12000, 'the scene lasts 10 to 12 s');
        const scene = createCutScene(fakeThree(), env);
        const rule = {id: 'hr', enforcers: ['g1', 'g2'],
            reset: {show: 'cutscene', cutscene: 'airport-thrown-out', landing: 'forecourt', line: ''}};
        const done = scene.play(rule, 'forecourt', () => undefined);
        await new Promise((resolve) => setTimeout(resolve, 0));
        const chest = (p) => [p[0], p[1] + 1.2, p[2]];
        const unseen = [];
        let shoveat = null;
        let goneback = null;
        let railed = false;
        const track = [];
        for (let t = 0; t < BEATS.end; t += 50) {
            now = 1000000 + t;
            scene.update(t);
            const cam = scene.camera().position;
            const eye = [cam.x, cam.y, cam.z];
            track.push({t: t, student: student.at.slice()});
            assert.ok(eye.every(Number.isFinite), 'the camera is placed');
            const at = (c) => Math.hypot(eye[0] - c[0], eye[1] - c[1], eye[2] - c[2]) < 1e-6;
            if (at(WALKCAM)) {
                unseen.push(`${t} ms: filmed from the walk camera that sees nothing`);
            }
            // On the rail: never nearer the student than 1.6 m, and once it has left its start no further than 2.2 m.
            const ax = RAIL[1][0] - RAIL[0][0];
            const az = RAIL[1][2] - RAIL[0][2];
            const onrail = Math.abs((eye[0] - RAIL[0][0]) * az - (eye[2] - RAIL[0][2]) * ax) < 1e-6
                && Math.abs(eye[1] - RAIL[0][1]) < 1e-6;
            if (onrail) {
                railed = true;
                const away = Math.hypot(eye[0] - student.at[0], eye[2] - student.at[2]);
                const moved = Math.hypot(eye[0] - RAIL[0][0], eye[2] - RAIL[0][2]) > 1e-6;
                if (away < 1.6 - 1e-6 || (moved && away > 2.2)) {
                    unseen.push(`${t} ms: the rail camera ${away.toFixed(2)} m from the student`);
                }
            }
            if (t >= BEATS.shove - 300 && t < BEATS.back && !at(SHOVECAM)) {
                unseen.push(`${t} ms: the shove not filmed from the room's own shove camera`);
            }
            if (blocked(eye, chest(student.at))) {
                unseen.push(`${t} ms: the student`);
            }
            // While they are in the hall, nothing stands across the student's body: the post is below the chest, so
            // the lines to the waist, and either side of it, are the ones it can cut.
            if (t < BEATS.hall) {
                // No guard right by the lens, filling the frame.
                Object.keys(guards).filter((id) => placed[id] && Math.hypot(placed[id][0] - eye[0], placed[id][2] - eye[2]) < 1.6)
                    .forEach((id) => unseen.push(`${t} ms: ${id} by the lens`));
                const dx = student.at[0] - eye[0];
                const dz = student.at[2] - eye[2];
                const l = Math.hypot(dx, dz) || 1;
                [0, 0.2, -0.2].forEach((k) => {
                    const waist = [student.at[0] - dz / l * k, student.at[1] + 0.9, student.at[2] + dx / l * k];
                    if (post(eye, waist)) {
                        unseen.push(`${t} ms: the post across the student`);
                    }
                });
            }
            const shove = acts.find((a) => a.what === 'shove');
            if (shove && shoveat === null) {
                shoveat = student.at.slice();
            }
            // The guards are seen from when they hold the student until they turn back inside.
            const holding = acts.find((a) => a.what === 'heldwalk');
            const back = shove && t > shove.t + 900;
            if (back && goneback === null) {
                goneback = t;
            }
            // Coming up from their posts, too: a guard must not walk across the shot in front of the student.
            if ((holding || t < BEATS.grab) && !back) {
                Object.keys(guards).forEach((id) => {
                    if (placed[id] && blocked(eye, chest(placed[id]))) {
                        unseen.push(`${t} ms: ${id}`);
                    }
                    // Seen from above: the guard within a body's width of the line to the student, and before them.
                    const g = placed[id];
                    const dx = student.at[0] - eye[0];
                    const dz = student.at[2] - eye[2];
                    const u = ((g[0] - eye[0]) * dx + (g[2] - eye[2]) * dz) / (dx * dx + dz * dz);
                    if (u > 0 && u < 1 && Math.hypot(eye[0] + dx * u - g[0], eye[2] + dz * u - g[2]) < 0.35) {
                        unseen.push(`${t} ms: the student behind ${id}`);
                    }
                });
            }
        }
        now = 1000000 + BEATS.end + 100;
        scene.update(0);
        await done;
        const held = acts.find((a) => a.who === 'student' && a.what === 'heldwalk');
        assert.ok(held, 'the student is walked out held by the arms');
        assert.deepEqual((held.options.by || []).map((g) => g && g.name).sort(), ['g1', 'g2'], 'by both guards');
        const shoves = acts.filter((a) => a.what === 'shove');
        assert.deepEqual(shoves.map((a) => a.who).sort(), ['g1', 'g2'], 'both guards shove');
        shoves.forEach((a) => assert.equal(a.options.target, student, 'they shove the student'));
        const stumble = acts.find((a) => a.who === 'student' && a.what === 'stumble');
        assert.ok(stumble, 'the student stumbles');
        assert.ok(stumble.t - shoves[0].t >= 250 && stumble.t - shoves[0].t <= 400, 'as the shove lands');
        const walked = (from, to) => {
            const a = track.find((f) => f.t >= from).student;
            const b = track.find((f) => f.t >= to).student;
            return Math.hypot(b[0] - a[0], b[2] - a[2]);
        };
        assert.ok(walked(held.t, held.t + 1500) > 0.8, 'they walk, in the hall');
        const last = track[track.length - 1].student;
        assert.ok(last[2] > DOORZ + 0.5, 'the student ends outside');
        assert.ok(last[2] - shoveat[2] > 0.8, 'stumbled on out from where the shove came');
        Object.keys(guards).forEach((id) => assert.ok(placed[id][2] < DOORZ, `${id} goes back inside`));
        assert.deepEqual(unseen, [], 'every shot sees them');
        assert.ok(railed, 'the walk is filmed from the rail');
    } finally {
        Date.now = realnow;
        if (!hadwindow) {
            delete globalThis.window;
        }
    }
});

test("adding the airport example to a scene whose officer has two endings: either ending lets the student through", () => {
    const officer = {id: 'c-airport-security', name: 'Security officer', dialogue: {start: 'a', lines: {
        a: {text: 'Hello.', replies: [{text: 'Through.', next: 'b'}, {text: 'Not the detector.', next: 'c'}]},
        b: {text: 'All clear.', replies: [{text: 'Thanks.', end: 'Through_security'}]},
        c: {text: 'A hand search, then.', replies: [{text: 'OK.', end: 'Hand_search'}]},
    }}};
    // A second person whose id starts like the officer's: their ending is not the officer's.
    const colleague = {id: 'c-airport-security-officer', name: 'Colleague', dialogue: {start: 'a', lines: {
        a: {text: 'Trays here.', replies: [{text: 'OK.', end: 'Trays'}]}}}};
    const scene = {characters: [officer, colleague]};
    addExample(scene, {rule: {id: 'hr-security', name: 'Security', zone: 'airside',
        until: [{ending: 'c-airport-security-Through_security'}, {cleared: 'roleplay:security:b'}],
        enforcers: ['c-airport-security'], roles: [], warnings: [], reset: {show: 'fade'}},
    zone: {id: 'airside'}, spawn: null, interactables: []});
    const until = scene.houserules[0].until;
    assert.ok(until.some((c) => c.ending === 'c-airport-security-Through_security'));
    assert.ok(until.some((c) => c.ending === 'c-airport-security-Hand_search'), 'the hand search ending clears it too');
    assert.ok(until.some((c) => c.cleared === 'roleplay:security:b'));
    assert.ok(!until.some((c) => c.ending === 'c-airport-security-officer-Trays'), 'not another person\'s ending');
    assert.equal(until.length, 3, 'each once');
});

test("adding an example rule leaves out the person's endings that mean failure (refused, no passport, not flying)", () => {
    const officer = {id: 'c-sec', name: 'Officer', dialogue: {start: 'a', lines: {
        a: {text: 'Hello.', replies: [{text: 'Yes.', end: 'Through_security'}, {text: 'Search me.', end: 'Hand_search'},
            {text: 'No.', end: 'Refused'}, {text: 'Lost it.', end: 'No_passport'}, {text: 'Bye.', end: 'Not_flying'},
            {text: 'Hm.', end: 'Turned_away'}, {text: 'Argh.', end: 'Failed_check'}]},
    }}};
    const scene = {characters: [officer]};
    addExample(scene, {rule: {id: 'hr-x', name: 'X', zone: 'z', until: [{ending: 'c-sec-Through_security'}],
        enforcers: [], roles: [], warnings: [], reset: {show: 'fade'}}, zone: {id: 'z'}, spawn: null, interactables: []});
    const ends = scene.houserules[0].until.map((c) => c.ending).sort();
    assert.deepEqual(ends, ['c-sec-Hand_search', 'c-sec-Through_security']);
});

test("a \"No entry until...\" block is a slab zone across the way and a house rule on it, with the usual defaults", () => {
    const made = barrierFor({zone: 'z-7', rule: 'hr-7', name: 'No entry', warning: 'Not yet.', centre: [2, 0, -3],
        landing: 'spawn-main'});
    assert.deepEqual(made.zone, {id: 'z-7', name: 'No entry', center: [2, 1.25, -3], size: [3, 2.5, 0.6]});
    assert.deepEqual(made.rule, {id: 'hr-7', name: 'No entry', zone: 'z-7', until: [], enforcers: [], roles: [],
        strikes: 3, warnings: ['Not yet.', 'Not yet.'], reset: {show: 'fade', landing: 'spawn-main', line: ''},
        tape: false});
    // No start point: the reset lands at the room's start.
    assert.equal(barrierFor({zone: 'z', rule: 'r', name: 'n', warning: 'w', centre: [0, 0, 0], landing: ''}).rule.reset
        .landing, undefined);
});

test("the activity's tasks can let them through a house rule", () => {
    const list = clearersOf({characters: [], interactables: []}, [],
        [{id: 'o-1', type: 'visit_zone', title: 'Find the library'}, {id: 'o-2', type: 'interact', title: ''}]);
    const tasks = list.filter((c) => c.kind === 'objective');
    assert.deepEqual(tasks.map((c) => c.condition), [{objective: 'o-1'}, {objective: 'o-2'}]);
    assert.equal(tasks[0].label, 'Find the library');
    assert.ok(tasks[1].label.length > 0, 'an untitled task still has a label');
});

test("a rule waiting on a task stops the student until the task is done, then lets them through", () => {
    const rule = rulesOf({houserules: [{id: 'hr-b', name: 'No entry', zone: 'z-b', until: [{objective: 'o-1'}]}]})[0];
    assert.equal(ruleStatus(rule, [], new Set()).cleared, false);
    assert.equal(ruleStatus(rule, [], new Set(['o-2'])).cleared, false, 'another task does not');
    assert.equal(ruleStatus(rule, [], new Set(['o-1'])).cleared, true);
});

test("a block's tape runs along its long side at waist height", () => {
    assert.deepEqual(tapeLine({center: [2, 1.25, -3], size: [3, 2.5, 0.6]}),
        {position: [2, 1, -3], length: 3, axis: 'x'});
    assert.deepEqual(tapeLine({center: [0, 1.5, 0], size: [0.5, 3, 4]}), {position: [0, 1, 0], length: 4, axis: 'z'});
});

test("deleting a zone takes the house rules on it with it, so the room stays valid", () => {
    const scene = {zones: [{id: 'z-1'}], houserules: [{id: 'hr-1', zone: 'z-1'}, {id: 'hr-2', zone: 'z-2'}]};
    assert.equal(forgetZone(scene, 'z-1'), 1);
    assert.deepEqual(scene.houserules.map((r) => r.id), ['hr-2']);
});

test("a dolly camera keeps its distance from the visitor along its rail, clamped to its ends", () => {
    const start = [0, 1.8, 0];
    const end = [0, 1.8, 4];
    assert.deepEqual(dollyAt(start, end, [0, 0, -5], DOLLY), start, 'far off: at the start');
    const mid = dollyAt(start, end, [0, 0, 0.5], DOLLY);
    assert.ok(Math.abs(Math.hypot(mid[0], mid[2] - 0.5) - DOLLY) < 1e-9, 'coming up: 1.8 m away');
    assert.ok(mid[2] > 0.5, 'backing away from them');
    assert.deepEqual(dollyAt(start, end, [0, 0, 3.5], DOLLY), end, 'past the end: at the end');
});

test('every string the house rules panel asks for is in the language file', async() => {
    const {readFile} = await import('node:fs/promises');
    const src = await readFile(new URL('../../amd/src/editor_houserules-lazy.js', import.meta.url), 'utf8');
    const lang = await readFile(new URL('../../lang/en/vrroom.php', import.meta.url), 'utf8');
    const list = src.match(/const STRINGS = \[([^\]]*)\]/)[1].match(/'([a-z_]+)'/g).map((s) => s.slice(1, -1));
    assert.ok(list.length > 20);
    const missing = list.filter((key) => !lang.includes(`$string['${key}'] =`));
    assert.deepEqual(missing, []);
});

test('after a warning the step back turns the student to the guard who said it, or keeps their heading', () => {
    const run = (places, heading) => {
        const events = [];
        const backs = [];
        let feet = [0, 0, 5];
        const rules = createHouseRules({
            rules: () => rulesOf({houserules: [RULE]}),
            events: () => events,
            completed: () => new Set(),
            zone: () => ({id: 'z1', center: [0, 1, 0], size: [2, 2, 2]}),
            inside: (zone, p) => Math.abs(p[0]) < 1 && Math.abs(p[2]) < 1,
            feet: () => feet,
            heading: () => heading,
            record: (verb, id) => events.push({type: 'rule', verb: verb, id: id}),
            placeOf: (id) => places[id] || null,
            warn: () => null,
            back: (place) => backs.push(place),
            reset: () => null,
            now: () => 100000,
            busy: () => false,
        });
        rules.update();
        feet = [0, 0, 0];
        rules.entered('z1');
        return backs[0];
    };
    // The guard c2 stands east of where the student is stepped back to ([0, 0, 5]): facing +x is yaw -90.
    const guard = run({c2: [4, 0, 5]}, 30);
    assert.deepEqual(guard.position, [0, 0, 5]);
    const off = ((guard.yaw - -90) % 360 + 540) % 360 - 180;
    assert.ok(Math.abs(off) <= 10, `yaw ${guard.yaw} points at the guard`);
    assert.equal(guard.turn, true);
    // No enforcer in the room: the student keeps the heading they had.
    assert.equal(run({}, 30).yaw, 30);
});

test('an avatar whose update throws never stops the cut scene: no frame throws, it plays through and lands', async() => {
    const calls = [];
    const actor = () => ({act: () => 0, update: () => undefined, setPose: () => undefined, setGround: () => undefined});
    const broken = () => Object.assign(actor(), {update: () => {
        throw new Error('a broken item');
    }});
    const places = {cameras: [{name: 'hall_security', position: [1, 2.4, 9], look: [3.8, 1, 2]},
        {name: 'doors_outside', position: [3.6, 1.7, 16.5], look: [0, 0.9, 12.6]}],
    doors: [{name: 'front', clip: 'door:front', nodes: ['l', 'r'], duration: 1.2}]};
    const env = {
        camera: {fov: 60, aspect: 1.5, near: 0.1, far: 100},
        canvas: {addEventListener: () => undefined, removeEventListener: () => undefined},
        places: () => places, isXr: () => false,
        standing: () => ({position: [2.5, 0, 1.2], yaw: 180}),
        spawnAt: () => [0, 0, 14.6],
        nodeAt: (n) => (n === 'l' ? [-0.8, 1, 12] : [0.8, 1, 12]),
        door: () => undefined,
        lend: () => Promise.resolve(broken()), giveBack: () => undefined,
        characters: {script: () => true, release: () => true, avatarOf: () => actor(), placeOf: () => [3.8, 0, 2.7]},
        hush: () => undefined, say: () => undefined,
        finish: (land) => land(),
    };
    const realnow = Date.now;
    const hadwindow = 'window' in globalThis;
    globalThis.window = globalThis.window || {addEventListener: () => undefined, removeEventListener: () => undefined};
    let now = 1000000;
    Date.now = () => now;
    try {
        const scene = createCutScene(fakeThree(), env);
        const rule = {id: 'hr', enforcers: ['g1', 'g2'],
            reset: {show: 'cutscene', cutscene: 'airport-thrown-out', landing: 'forecourt', line: ''}};
        const done = scene.play(rule, 'forecourt', () => calls.push('land'));
        await new Promise((resolve) => setTimeout(resolve, 0));
        let threw = 0;
        for (let t = 0; t <= BEATS.end; t += 100) {
            now = 1000000 + t;
            try {
                scene.update(t);
            } catch (e) {
                threw++;
            }
        }
        assert.equal(threw, 0, 'no frame of the scene throws');
        await done;
        assert.deepEqual(calls, ['land']);
    } finally {
        Date.now = realnow;
        if (!hadwindow) {
            delete globalThis.window;
        }
    }
});

test('the guard who says a warning turns to the student in about 0.4 s, and back to his post once the bubble closes', async() => {
    const {warnFacing} = await import('../../runtime/builtin/amd/src/characters.js');
    // The guard at [2.5, 0, 2.9] faces yaw 180 (-z; an item's rotation y, 0 faces +z); the student stands behind him at
    // [2.5, 0, 6.5]: facing them is yaw 0.
    let facing = 180;
    const home = 180;
    const want = 0;
    let t = 0;
    for (; t < 0.4; t += 1 / 60) {
        facing = warnFacing(facing, want, home, true, 1 / 60).facing;
    }
    const off = (f, w) => Math.abs(((f - w) % 360 + 540) % 360 - 180);
    assert.ok(off(facing, want) < 10, `faces the student after 0.4 s (${facing})`);
    // The bubble closes: back to the post, and done.
    let done = false;
    for (t = 0; t < 1 && !done; t += 1 / 60) {
        ({facing, done} = warnFacing(facing, want, home, false, 1 / 60));
    }
    assert.ok(done, 'back at the post within a second');
    assert.equal(facing, home);
});

test('a rule waiting on a course activity lets the student through once the server says they completed it', () => {
    const rule = rulesOf({houserules: [{id: 'hr1', name: 'No entry', zone: 'z1', until: [{activity: 1201}]}]})[0];
    assert.equal(ruleStatus(rule, [], new Set(), new Set()).cleared, false);
    assert.equal(ruleStatus(rule, [], new Set(), new Set([77])).cleared, false, 'another activity does not count');
    assert.equal(ruleStatus(rule, [], new Set(), new Set([1201])).cleared, true);
    // A task id that happens to be the same text is not the activity.
    assert.equal(ruleStatus(rule, [], new Set(['1201']), new Set()).cleared, false);
});

test('the until list offers the course activities with completion, after the activity\'s own tasks', () => {
    const list = clearersOf({characters: [], interactables: []}, [], [{id: 'hc-visit-info', title: 'Visit the board'}],
        'Task {$a}', [{cmid: 1201, name: 'Safety quiz'}, {cmid: 1202, name: 'Read the rules'}], '{$a} (completed)');
    assert.deepEqual(list.map((c) => c.key), ['objective:hc-visit-info', 'activity:1201', 'activity:1202']);
    assert.deepEqual(list[1].condition, {activity: 1201});
    assert.equal(list[1].label, 'Safety quiz (completed)');
    // An activity the rule waits on that the course no longer has is still listed, to untick.
    const shown = withMissing(list, {until: [{activity: 1201}, {activity: 9}]}, 'Gone');
    assert.deepEqual(shown.slice(3).map((c) => [c.key, c.label]), [['activity:9', 'Gone']]);
});

test('the until list names things as a teacher reads them: no raw ids, role-play sides by their role', () => {
    const scene = {
        characters: [{id: 'agent', name: 'Check-in agent', dialogue: {lines: {l1: {replies: [{end: 'checked_in'}]}}}}],
        interactables: [{id: 'sign-1', name: 'Check-in desk sign'}],
    };
    const spots = [
        {spot: 'roleplay:security:b', label: 'security (b)', pair: 'security', side: 'b', role: 'Security officer'},
        {spot: 'roleplay:cafe_bar:a', label: 'cafe_bar (a)', pair: 'cafe_bar', side: 'a', role: ''},
    ];
    const words = {ending: '{$a->who}: conversation ends with "{$a->end}"', roleplay: 'Role-play at {$a->place}: {$a->role}',
        roleplayside: 'Role-play at {$a->place}, side {$a->side}'};
    const labels = clearersOf(scene, spots, [], 'Task {$a}', [], '{$a}', words).map((c) => c.label);
    assert.deepEqual(labels, ['Check-in agent: conversation ends with "Checked in"', 'Check-in desk sign',
        'Role-play at Security: Security officer', 'Role-play at Cafe bar, side A']);
});

test('the until list comes in groups under headings, a long group folded behind "Show all"', () => {
    const list = clearersOf({characters: [], interactables: Array.from({length: 8}, (_, i) => ({id: `t${i}`, name: `Thing ${i}`}))},
        [], [{id: 'task1', title: 'Visit the board'}], 'Task {$a}', [{cmid: 5, name: 'Quiz'}], '{$a}');
    const heads = {objective: 'Tasks in this room', activity: 'Other activities in this course', ending: 'Conversation endings',
        object: 'Things used', cleared: 'Role-play spots'};
    const groups = groupsOf(list, heads, new Set(['object:t7']));
    assert.deepEqual(groups.map((g) => g.heading), ['Tasks in this room', 'Other activities in this course', 'Things used']);
    const things = groups[2];
    // Six shown, and any ticked one past them; the rest behind "Show all".
    assert.deepEqual(things.shown.map((c) => c.key), ['object:t0', 'object:t1', 'object:t2', 'object:t3', 'object:t4',
        'object:t5', 'object:t7']);
    assert.deepEqual(things.folded.map((c) => c.key), ['object:t6']);
    assert.equal(groups[0].folded.length, 0);
});

/**
 * Play the airport cut scene frame by frame and list what turns wrongly: a snap (over 25° in a sixtieth of a second, at
 * any frame rate), anyone walking not facing where they go (within 20°), a guard holding the student facing another way
 * than the student, a figure standing still at the doors turning.
 *
 * @param {number[]} steps Milliseconds between frames, repeated to the end.
 * @returns {Promise<string[]>} The first of each kind, naming who and when.
 */
const turnsInTheAirportScene = async(steps) => {
    const DOORZ = 12;
    let now = 1000000;
    // World yaw (degrees, 0 = facing -Z, as yawTowards) of a pose's head quaternion: the avatar faces -Z at rotation 0.
    const yawOfQuat = (x, y, z, w) => {
        const fx = -(2 * (x * z + w * y));
        const fz = -(1 - 2 * (x * x + y * y));
        return Math.atan2(-fx, -fz) * 180 / Math.PI;
    };
    const actor = (name) => {
        const a = {name: name, at: null, yaw: null, action: null,
            act(what) {
                a.action = {what: what, start: now};
                return 1000;
            },
            actTravel: () => (a.action && a.action.what === 'stumble' ? Math.min(1, (now - a.action.start) / 850) : 0),
            update: () => undefined, setGround: () => undefined,
            setPose(pose) {
                a.at = [pose.h[0], pose.h[1] - 1.6, pose.h[2]];
                a.yaw = yawOfQuat(pose.h[3], pose.h[4], pose.h[5], pose.h[6]);
            }};
        return a;
    };
    const student = actor('student');
    // The characters as characters.js keeps them: facing is an item's rotation y (0 faces +Z), so the world yaw
    // (0 faces -Z) is half a turn more; each starts at its post facing the hall.
    const guards = {g1: {at: [4, 0, 3], facing: 0}, g2: {at: [1, 0, 3], facing: 0}};
    const places = {cameras: [], doors: [{name: 'front', clip: 'door:front', nodes: ['l', 'r'], duration: 1.2}]};
    const env = {
        camera: {fov: 60, aspect: 1.5, near: 0.1, far: 100},
        canvas: {addEventListener: () => undefined, removeEventListener: () => undefined},
        places: () => places, isXr: () => false,
        standing: () => ({position: [2.5, 0, 6.5], yaw: 0}),
        spawnAt: () => [0, 0, 14.6],
        nodeAt: (n) => (n === 'l' ? [-0.8, 1, DOORZ] : [0.8, 1, DOORZ]),
        door: () => undefined, blocked: () => false,
        lend: () => Promise.resolve(student), giveBack: () => undefined,
        characters: {
            script: (id, at, facing) => {
                guards[id].at = at.slice();
                guards[id].facing = facing;
                return true;
            },
            release: () => true, avatarOf: (id) => actor(id), placeOf: (id) => guards[id].at.slice(),
            facingOf: (id) => guards[id].facing},
        hush: () => undefined, say: () => undefined,
        finish: (land) => land(),
    };
    const world = (facing) => ((facing + 180 + 540) % 360) - 180;
    const turn = (a, b) => Math.abs(((b - a + 540) % 360) - 180);
    const realnow = Date.now;
    const hadwindow = 'window' in globalThis;
    globalThis.window = globalThis.window || {addEventListener: () => undefined, removeEventListener: () => undefined};
    Date.now = () => now;
    const wrong = [];
    try {
        // A THREE whose rotations are real about the vertical (all a pose here turns about).
        const three = Object.assign(fakeThree(), {
            Euler: class {
                /**
                 * @param {number} x
                 * @param {number} y About the vertical, radians.
                 */
                constructor(x, y) {
                    this.y = y;
                }
            },
            Quaternion: class {
                /** A rotation of 0. */
                constructor() {
                    Object.assign(this, {x: 0, y: 0, z: 0, w: 1});
                }
                /**
                 * @param {Object} e An Euler of the turn about the vertical.
                 * @returns {Object} itself
                 */
                setFromEuler(e) {
                    Object.assign(this, {x: 0, y: Math.sin(e.y / 2), z: 0, w: Math.cos(e.y / 2)});
                    return this;
                }
            }});
        const scene = createCutScene(three, env);
        const rule = {id: 'hr', enforcers: ['g1', 'g2'],
            reset: {show: 'cutscene', cutscene: 'airport-thrown-out', landing: 'forecourt', line: ''}};
        const done = scene.play(rule, 'forecourt', () => undefined);
        await new Promise((resolve) => setTimeout(resolve, 0));
        let last = null;
        for (let t = 0, k = 0; t < BEATS.end; t += steps[k++ % steps.length]) {
            now = 1000000 + t;
            scene.update(t);
            const yaws = {student: student.yaw, g1: world(guards.g1.facing), g2: world(guards.g2.facing)};
            const ats = {student: student.at.slice(), g1: guards.g1.at.slice(), g2: guards.g2.at.slice()};
            if (last) {
                Object.keys(yaws).forEach((who) => {
                    const d = turn(last.yaws[who], yaws[who]);
                    const moved = Math.hypot(ats[who][0] - last.ats[who][0], ats[who][2] - last.ats[who][2]);
                    const most = 25 * Math.max(1, (t - last.t) / (1000 / 60));
                    if (d > most) {
                        wrong.push(`${Math.round(t)} ms: ${who} turns ${d.toFixed(0)}° in one frame`);
                    } else if (d > 0.5 && moved < 1e-9 && t >= BEATS.shove - 300 && t < BEATS.back) {
                        wrong.push(`${Math.round(t)} ms: ${who} stands still but turns ${d.toFixed(1)}°`);
                    }
                    // Walking (the held walk, from just after the grab to the stop at the doors), facing where they go;
                    // not the jump from the hall to the doors at the cut between those shots.
                    if (moved > 0.005 && moved < 0.3 && t >= BEATS.grab + 300 && t < BEATS.shove - 300) {
                        const going = yawTowards(last.ats[who], ats[who]);
                        if (turn(going, yaws[who]) > 20) {
                            wrong.push(`${Math.round(t)} ms: ${who} walks towards ${going.toFixed(0)}° facing `
                                + `${yaws[who].toFixed(0)}°`);
                        }
                    }
                });
            }
            // Holding the student's arms and walking them out, the guards face the way the student faces.
            if (t >= BEATS.grab + 200 && t < BEATS.back) {
                ['g1', 'g2'].forEach((who) => {
                    if (turn(yaws[who], student.yaw) > 30) {
                        wrong.push(`${Math.round(t)} ms: ${who} faces ${yaws[who].toFixed(0)}°, the student `
                            + `${student.yaw.toFixed(0)}°`);
                    }
                });
            }
            last = {yaws: yaws, ats: ats, t: t};
        }
        // The last frame at the end, wherever the steps stopped short of it.
        now = 1000000 + BEATS.end;
        scene.update(BEATS.end);
        await done;
    } finally {
        Date.now = realnow;
        if (!hadwindow) {
            delete globalThis.window;
        }
    }
    // One line per who and kind, with the first time it happens, so the failure names them.
    const firsts = [];
    wrong.forEach((w) => {
        const key = w.replace(/^\d+ ms: /, '').replace(/[-\d.]+°/g, '');
        if (!firsts.some((f) => f.key === key)) {
            firsts.push({key: key, line: w});
        }
    });
    return firsts.map((f) => f.line);
};

test('the airport cut scene at 60 fps: no snap turns, the guards face the way they walk the student out, '
    + 'and nobody standing at the doors turns', async() => {
    assert.deepEqual(await turnsInTheAirportScene([1000 / 60]), []);
});

test('the airport cut scene at an uneven 12-25 fps (a slow machine): the same', async() => {
    assert.deepEqual(await turnsInTheAirportScene([83, 40, 61, 47, 79, 52, 44, 70]), []);
});

test('a role-play spot is named by the room\'s own label for the place when it has one', () => {
    const spots = [{spot: 'roleplay:checkin:b', pair: 'checkin', side: 'b', role: 'Check-in agent', place: 'Check-in desk'}];
    const words = {roleplay: 'Role-play at {$a->place}: the {$a->role}\'s side'};
    assert.deepEqual(clearersOf({}, spots, [], 'Task {$a}', [], '{$a}', words).map((c) => c.label),
        ['Role-play at Check-in desk: the Check-in agent\'s side']);
});

test('a rule\'s camera set: its own cameras first, else the unprefixed ones; the dolly follows the set\'s walk', () => {
    const cam = (name, x) => ({name: name, position: [x, 1.8, 0], look: [0, 1, 0]});
    const places = {cameras: [cam('cutscene_grab', 1), cam('cutscene_shove', 2), cam('cutscene_walk_1', 3),
        cam('cutscene_walk_1_end', 4), cam('cutscene_walk_2', 5),
        cam('cutscene_checkin_grab', 11), cam('cutscene_checkin_walk_1', 13)]};
    const plain = cameraSet(places, '');
    assert.deepEqual([plain.grab.position[0], plain.shove.position[0], plain.walkend.position[0]], [1, 2, 4]);
    assert.deepEqual(plain.walk.map((c) => c.position[0]), [3, 5]);
    const checkin = cameraSet(places, 'checkin');
    // The set's grab; no checkin shove, so the forecourt's.
    assert.deepEqual([checkin.grab.position[0], checkin.shove.position[0]], [11, 2]);
    // The set has a walk camera: its walk only, and no dolly end of another set's.
    assert.deepEqual(checkin.walk.map((c) => c.position[0]), [13]);
    assert.equal(checkin.walkend, null);
    // A set the room lacks is the unprefixed cameras.
    assert.deepEqual(cameraSet(places, 'nowhere'), plain);
    assert.equal(rulesOf({zones: [{id: 'z1'}], houserules: [Object.assign({}, RULE,
        {reset: {show: 'cutscene', cutscene: 'airport-thrown-out', cameras: 'checkin'}})]})[0].reset.cameras, 'checkin');
});

test('a zone the room put the visitor in (Home, a jump, a teleport) is no strike; walking in again afterwards is', () => {
    // The bug (IDEAS 2026-12-15, room-labels-trial/home-probe-2026-12-15): Home to a start point inside airside was a
    // strike with the guard's warning, and three of them ended the attempt; the student had crossed nothing.
    const events = [];
    const said = [];
    const backs = [];
    let feet = [0, 0, 5];
    let placed = null;
    const rules = createHouseRules({
        rules: () => rulesOf({houserules: [RULE]}),
        events: () => events,
        completed: () => new Set(),
        zone: () => ({id: 'z1', center: [0, 1, 0], size: [2, 2, 2]}),
        inside: (zone, p) => Math.abs(p[0]) < 1 && Math.abs(p[2]) < 1,
        feet: () => feet,
        record: (verb, id) => events.push(ev(verb, 'rule', id)),
        placeOf: () => null,
        warn: (rule, text) => said.push(text),
        back: (place) => backs.push(place),
        reset: () => undefined,
        now: () => 100000,
        busy: () => false,
        placed: () => placed,
    });
    rules.update();
    // Home: the room puts the visitor inside the zone.
    placed = [0, 0, 0];
    feet = [0, 0, 0];
    rules.update();
    assert.equal(rules.entered('z1'), true, 'still not a visit of the zone');
    assert.deepEqual(events, [], 'no strike for where the room put them');
    assert.deepEqual(said, [], 'no warning');
    assert.deepEqual(backs, [], 'not stepped back');
    // Steps inside the zone are not a walk-in; walking out and in again is, as for anyone.
    feet = [0, 0, 3];
    rules.update();
    feet = [0, 0, 0];
    rules.update();
    assert.equal(rules.entered('z1'), true);
    assert.deepEqual(events.map((e) => e.verb), ['entered'], 'walking back in is a strike');
    assert.deepEqual(said, ['Stop!']);
});

test("after Home into a closed zone, the visitor's own move (a pointer teleport, a clicked floor) is a strike even a step away", () => {
    // Own moves always count (overseer, 2026-12-15): the room's placement excuses only the place the room chose.
    // moved() is how the viewer says the visitor moved themselves; on the code before it the call does nothing and
    // the room's placement still excused them (the guard lets this test show that failure, not a missing method).
    const events = [];
    const said = [];
    let feet = [0, 0, 5];
    let placed = null;
    const rules = createHouseRules({
        rules: () => rulesOf({houserules: [RULE]}),
        events: () => events,
        completed: () => new Set(),
        zone: () => ({id: 'z1', center: [0, 1, 0], size: [2, 2, 2]}),
        inside: (zone, p) => Math.abs(p[0]) < 1 && Math.abs(p[2]) < 1,
        feet: () => feet,
        record: (verb, id) => events.push(ev(verb, 'rule', id)),
        placeOf: () => null,
        warn: (rule, text) => said.push(text),
        back: () => undefined,
        reset: () => undefined,
        now: () => 100000,
        busy: () => false,
        placed: () => placed,
    });
    rules.update();
    placed = [0, 0, 0];
    feet = [0, 0, 0];
    rules.update();
    assert.equal(rules.entered('z1'), true);
    assert.deepEqual(events, [], 'Home itself is no strike');
    // A pointer teleport 0.3 m further in: the viewer says it was the visitor's own move.
    feet = [0.3, 0, 0];
    if (typeof rules.moved === 'function') {
        rules.moved();
    }
    rules.update();
    assert.equal(rules.entered('z1'), true);
    assert.deepEqual(events.map((e) => e.verb), ['entered'], 'their own move is a strike');
    assert.deepEqual(said, ['Stop!']);
});

/**
 * A house-rules env of one zone z1 (|x| < 1, |z| < 1) whose step back works like the viewer's: back() moves the
 * visitor behind a fade, and a back() asked for while a fade runs is dropped (viewer.js fadeAround()).
 *
 * @param {Object[]} rules The scene's house rules.
 * @param {Object[]} events The attempt's events.
 * @returns {Object} {rules (createHouseRules()), env, backs, fade(on), feet(p), frames(n)}
 */
const fadingRoom = (rules, events) => {
    const state = {feet: [0, 0, 5], fade: false, now: 100000, backs: []};
    const env = {
        rules: () => rulesOf({houserules: rules}),
        events: () => events,
        completed: () => new Set(),
        zone: (id) => ({id: id, center: [0, 1, 0], size: [2, 2, 2]}),
        inside: (zone, p) => Math.abs(p[0]) < 1 && Math.abs(p[2]) < 1,
        feet: () => state.feet,
        record: (verb, id) => events.push(ev(verb, 'rule', id)),
        placeOf: () => null,
        warn: () => null,
        back: (place) => {
            state.backs.push(place);
            if (!state.fade) {
                // The fade runs and moves them (the test ends it with fade(false)).
                state.fade = true;
                state.feet = place.position.slice();
            }
        },
        reset: () => null,
        now: () => state.now,
        busy: () => state.fade,
    };
    const hr = createHouseRules(env);
    return {
        hr: hr,
        state: state,
        frames(n) {
            for (let i = 0; i < n; i++) {
                state.now += 16;
                hr.update();
            }
        },
    };
};

test('a step back swallowed by a fade still running is done again once it ends: a student who walks straight back in '
    + 'is not let through (the owner, cm 1320, 2026-12-15)', () => {
    const room = fadingRoom([RULE], []);
    room.frames(2);
    // Walks in: a strike, and the step back starts its fade (the move is done).
    room.state.feet = [0, 0, 0.9];
    assert.equal(room.hr.entered('z1'), true);
    assert.equal(room.state.backs.length, 1);
    // Still in that fade, the student (Shift held, still facing in) is back in the zone: the viewer's back() is dropped.
    room.state.feet = [0, 0, 0.8];
    assert.equal(room.hr.entered('z1'), true);
    assert.equal(room.state.backs.length, 2);
    assert.deepEqual(room.state.feet, [0, 0, 0.8], 'the dropped step back left them inside');
    // The fade ends; they stand inside the zone. The viewer sees no new crossing, so only update() can act.
    room.state.fade = false;
    room.frames(3);
    assert.equal(room.state.backs.length, 3, 'stepped back again once the fade was over');
    assert.ok(!(Math.abs(room.state.feet[0]) < 1 && Math.abs(room.state.feet[2]) < 1), 'out of the zone');
    // One strike only: the step back belongs to the same entry.
    assert.equal(room.hr.status('hr1').strikes, 1);
});

test('a rule that comes into force around a student already standing in its zone does not push them (hr-no-return)', () => {
    const events = [];
    const norule = {id: 'hr-no-return', name: 'No return', zone: 'z1', from: [{rule: 'hr1'}], until: [], strikes: 3,
        warnings: ['No going back.'], reset: {show: 'fade', landing: '', line: ''}};
    const first = Object.assign({}, RULE, {zone: 'z9'});
    const room = fadingRoom([first, norule], events);
    room.state.feet = [0, 0, 0];
    room.frames(2);
    // hr1 is cleared (by its role-play), so hr-no-return comes into force around the student.
    events.push(ev('interacted', 'rule', 'hr1'));
    room.frames(20);
    assert.equal(room.state.backs.length, 0);
    assert.deepEqual(room.state.feet, [0, 0, 0]);
});

test('a jump that lands in a closed zone while its own fade still runs (a clicked floor beyond the scanner) is stepped '
    + 'back once that fade ends', () => {
    const room = fadingRoom([RULE], []);
    room.frames(2);
    // The jump's fade is running; its move set them down inside the zone, and the viewer sees the crossing.
    room.state.fade = true;
    room.state.feet = [0, 0, -0.5];
    assert.equal(room.hr.entered('z1'), true);
    assert.equal(room.state.backs.length, 1);
    assert.deepEqual(room.state.feet, [0, 0, -0.5], 'the step back was dropped under the jump\'s fade');
    room.frames(5);
    assert.equal(room.state.backs.length, 1, 'nothing while the fade runs');
    room.state.fade = false;
    room.frames(2);
    assert.equal(room.state.backs.length, 2, 'stepped back once the jump\'s fade was over');
    assert.ok(!(Math.abs(room.state.feet[0]) < 1 && Math.abs(room.state.feet[2]) < 1), 'out of the zone');
    assert.equal(room.hr.status('hr1').strikes, 1);
});

test('after a step back that worked, walking in again is a new crossing with the usual strike rules', () => {
    const room = fadingRoom([RULE], []);
    room.frames(2);
    room.state.feet = [0, 0, 0.9];
    room.hr.entered('z1');
    room.state.fade = false;
    room.frames(3);
    assert.equal(room.state.backs.length, 1, 'the step back worked: nothing more');
    room.state.now += DEBOUNCE_MS + 1;
    room.state.feet = [0, 0, 0.9];
    room.hr.entered('z1');
    assert.equal(room.hr.status('hr1').strikes, 2);
});

test('a reset whose landing was dropped (the last strike came by a headset jump, under its fade) still leaves the '
    + 'student outside the zone', () => {
    const events = [];
    const room = fadingRoom([RULE], events);
    room.frames(2);
    // Two strikes already (a reset of their own: the landing would be the move).
    events.push(ev('entered', 'rule', 'hr1'), ev('entered', 'rule', 'hr1'));
    // The jump's fade runs; it set them down inside; the third strike is the reset, whose landing fade is dropped.
    room.state.fade = true;
    room.state.feet = [0, 0, -0.5];
    assert.equal(room.hr.entered('z1'), true);
    assert.deepEqual(events.slice(-2).map((e) => e.verb), ['entered', 'reset']);
    room.state.fade = false;
    room.frames(2);
    assert.equal(room.state.backs.length, 1, 'stepped out once nothing moved them');
    assert.ok(!(Math.abs(room.state.feet[0]) < 1 && Math.abs(room.state.feet[2]) < 1), 'out of the zone');
    assert.equal(room.hr.status('hr1').strikes, 0, 'no strike: the reset started the rule again');
});

/**
 * The owner's sequence (cm 1320, 2026-12-15: "I just tried to go through. I was stopped. And then I tried to go through
 * a second time, and it let me straight through"): walk in, be stepped back (the fade completes), walk straight in
 * again at a walking pace. The viewer's step back is a teleport, and every teleport marks where the room put the
 * visitor (viewer.js controls.teleport → markPlaced; the headset's moveHeadTo marks it too).
 *
 * @param {number} pause Milliseconds between the step back and the second walk-in.
 * @returns {Object} {events, backs, said}
 */
const ownerSequence = (pause) => {
    const events = [];
    const backs = [];
    const said = [];
    let feet = [0, 0, 5];
    let placed = null;
    let now = 100000;
    const rules = createHouseRules({
        rules: () => rulesOf({houserules: [RULE]}),
        events: () => events,
        completed: () => new Set(),
        zone: () => ({id: 'z1', center: [0, 1, 0], size: [2, 2, 2]}),
        inside: (zone, p) => Math.abs(p[0]) < 1 && Math.abs(p[2]) < 1,
        feet: () => feet,
        record: (verb, id) => events.push(ev(verb, 'rule', id)),
        placeOf: () => null,
        warn: (rule, text) => said.push(text),
        back: (place) => {
            // The fade completes: the teleport moves them and marks the place.
            backs.push(place);
            feet = place.position.slice();
            placed = place.position.slice();
        },
        reset: () => undefined,
        now: () => now,
        busy: () => false,
        placed: () => placed,
    });
    const walk = (z) => {
        now += 100;
        feet = [0, 0, z];
        rules.update();
    };
    // Walks up to the line and in: stopped.
    [3, 2, 1.4, 1.1].forEach(walk);
    feet = [0, 0, 0.95];
    assert.equal(rules.entered('z1'), true);
    assert.equal(backs.length, 1, 'the first walk-in is stepped back');
    assert.ok(feet[2] >= 1, 'out of the zone');
    for (let t = 0; t < pause; t += 100) {
        now += 100;
        rules.update();
    }
    // Straight in again at a walking pace (0.25 m a frame), from where the step back put them.
    walk(feet[2] - 0.2);
    feet = [0, 0, 0.95];
    rules.entered('z1');
    return {events: events, backs: backs, said: said};
};

test('walking straight in again after a step back is stepped back again: the step back is not a place the room put '
    + 'them in the zone (the owner, cm 1320)', () => {
    const soon = ownerSequence(500);
    assert.equal(soon.backs.length, 2, 'stepped back the second time, half a second after the first');
    const later = ownerSequence(4000);
    assert.equal(later.backs.length, 2, 'stepped back the second time, four seconds after the first');
    assert.deepEqual(later.events.map((e) => e.verb), ['entered', 'entered'], 'a second strike after the debounce');
    assert.deepEqual(later.said, ['Stop!', 'Last warning.']);
});
