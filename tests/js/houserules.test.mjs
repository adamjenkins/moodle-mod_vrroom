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
import {DEBOUNCE_MS, rulesOf, ruleStatus, nextStrike, stepBack, nearestEnforcer, createHouseRules}
    from '../../runtime/builtin/amd/src/houserules.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';
import {pushOutOfSpheres} from '../../runtime/builtin/amd/src/controls.js';
import {yawTowards, placesFit, doorwayPlan, lerp, cameraOf, createCutScene, BEATS}
    from '../../runtime/builtin/amd/src/cutscene.js';
import {addExample, clearersOf} from '../../amd/src/editor_houserules-lazy.js';

const RULE = {id: 'hr1', name: 'Security', zone: 'z1', until: [{ending: 'c1-ok'}, {objective: 'o1'}],
    enforcers: ['c1', 'c2'], roles: ['roleplay:checkin:a'], strikes: 3, warnings: ['Stop!', 'Last warning.'],
    reset: {show: 'fade', landing: 's1', line: ''}};

const ev = (verb, type, id) => ({verb: verb, type: type, id: id});

test('rulesOf fills in the defaults and leaves out a rule without an id or zone', () => {
    const rules = rulesOf({houserules: [{id: 'a', zone: 'z', strikes: 9}, {zone: 'z'}, {id: 'b'}]});
    assert.equal(rules.length, 1);
    assert.equal(rules[0].strikes, 3);
    assert.deepEqual(rules[0].reset, {show: 'fade', landing: '', cutscene: '', line: ''});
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
    const vector = () => ({set() {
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
            /** Nothing to do. */
            lookAt() {
                return undefined;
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
