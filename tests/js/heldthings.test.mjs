// This file is part of Moodle - http://moodle.org/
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
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * The things one carries with care, in the room (vrroomruntime_builtin/heldthings), and what lies on them (lieswith).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/heldthings.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createHeldThings} = await import('../../runtime/builtin/amd/src/heldthings.js');
const {createLying, hiddenWith} = await import('../../runtime/builtin/amd/src/lieswith.js');

const TRAY = {id: 'tray', kind: 'grabbable', name: 'The tray', physics: {mass: 1}, rotation: [0, 90, 0], held: {level: true,
    fast: 0.9, tips: [{way: 'away', name: 'Pour'}]}};
const JAR = {id: 'jar', kind: 'model', name: 'The jar', held: {shield: {left: 'Hand to the left', right: 'Hand to the right'}}};

/**
 * A room with some things a metre before the visitor.
 *
 * @param {Object[]} items
 * @param {string[]} waits What its rules wait for.
 * @param {Object[]} [events] What was recorded before.
 * @returns {Object}
 */
const room = (items, waits, events = []) => {
    const it = {sent: [], ms: 0, holds: [], tipped: [], lean: 0, pose: null, eyes: new THREE.Vector3(0, 1.6, 0), locked: [],
        shown: [], hidden: new Set(), feet: {at: [0, 0, 0], yaw: 0, free: true}, running: false, resets: 0,
        paused: false};
    const root = new THREE.Group();
    const objects = new Map(items.map((item) => {
        const object = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial());
        object.position.set(0, 1.2, -0.8);
        root.add(object);
        return [item.id, object];
    }));
    it.things = createHeldThings(THREE, {graph: {rules: waits.map((id) => ({on: {id: id}}))}, scenes: [],
        objectOf: (id) => objects.get(id) || null, events: () => events, record: (event) => {
            it.sent.push(event);
            return 'recorded';
        }, locked: (id) => it.locked.includes(id), showLocked: (id) => it.shown.push(id), hidden: (id) => it.hidden.has(id),
        resets: () => it.resets, paused: () => it.paused, reduced: () => false, said: () => undefined,
        holds: () => it.holds, tip: (key, way) => {
            it.tipped.push([key, way]);
            return true;
        }, lean: (key, degrees) => {
            it.lean = degrees;
        }, pose: () => it.pose, rig: new THREE.Group(), eyes: () => it.eyes, feet: () => it.feet, running: () => it.running,
        now: () => it.ms});
    it.things.enter({id: 'hall', interactables: items});
    it.run = (seconds, each = () => undefined) => {
        for (let i = 0; i < Math.round(seconds * 20); i++) {
            it.ms += 50;
            each(0.05);
            it.things.update(0.05);
        }
    };
    // As it stood, leaning over so far.
    it.hold = (degrees, hand = null) => {
        const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), degrees * Math.PI / 180)
            .multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)));
        it.holds = [{key: 'tray', hand: hand, turn: turn, at: new THREE.Vector3(0, 1.2, -0.5)}];
    };
    return it;
};

test('Tilted in the hand, level again, and let go of; only what somebody waits for is recorded', () => {
    const it = room([TRAY], ['tray-tilted', 'tray-level']);
    it.hold(0);
    it.run(0.5);
    it.hold(50);
    it.run(1);
    assert.deepEqual(it.sent, ['tray-tilted'], 'nobody waits for the spilling');
    it.holds = [];
    it.run(0.1);
    assert.deepEqual(it.sent, ['tray-tilted', 'tray-level']);
});

test('On a screen, running is haste and makes it lean; walking, a ride and a jump are not', () => {
    const it = room([TRAY], ['tray-hasty']);
    it.hold(0);
    const go = (speed, free = true) => (dt) => {
        it.feet = {at: [0, 0, it.feet.at[2] - speed * dt], yaw: 0, free: free};
    };
    it.run(2, go(2.5));
    it.run(2, go(6, false));
    it.feet = {at: [0, 0, 50], yaw: 0, free: true};
    it.run(1);
    assert.deepEqual([it.sent, it.lean], [[], 0]);
    it.run(1.5, go(5));
    assert.deepEqual(it.sent, ['tray-hasty']);
    assert.ok(it.lean > 20, 'it leans over: ' + it.lean);
});

test('In a headset the hand that holds it counts, and running with the stick', () => {
    const hand = new THREE.Group();
    const it = room([TRAY], ['tray-hasty', 'tray-tipped-away']);
    it.pose = {eyes: [0, 1.6, 0], ahead: [0, -1], hands: []};
    it.hold(0, hand);
    it.run(1);
    it.hold(-40, hand);
    it.run(0.5);
    assert.deepEqual(it.sent, ['tray-tipped-away']);
    it.running = true;
    it.run(0.6);
    assert.deepEqual(it.sent, ['tray-tipped-away', 'tray-hasty']);
    assert.equal(it.lean, 0, 'nothing sways in a real hand');
});

test('The turn key for a way with a meaning tips it for a moment, and so does its button; the others turn it', () => {
    const it = room([TRAY], ['tray-tipped-away']);
    assert.deepEqual(it.things.shown(), []);
    it.hold(0);
    it.run(0.1);
    assert.equal(it.things.onTip('tray', 'left'), false);
    assert.equal(it.things.onTip('tray', 'away'), true);
    assert.deepEqual(it.things.shown(), [{id: 'tray', name: 'The tray', choices: [{id: 'tip:away', name: 'Pour'}]}]);
    it.things.choose('tray', 'tip:away');
    assert.deepEqual(it.tipped, [['tray', 'away'], ['tray', 'away']]);
    assert.deepEqual(it.sent, ['tray-tipped-away', 'tray-tipped-away']);
    it.locked = ['tray-tipped-away'];
    it.things.choose('tray', 'tip:away');
    assert.deepEqual([it.tipped.length, it.shown], [2, ['tray-tipped-away']]);
});

test('A hand beside a jar that stands there: a free one, or a button while one is near', () => {
    const it = room([JAR], ['jar-shield-left', 'jar-shield-off']);
    it.pose = {eyes: [0, 1.6, 0], ahead: [0, -1], hands: [{at: [-0.2, 1.2, -0.8], holds: null, busy: true}]};
    it.run(1);
    assert.deepEqual(it.sent, [], 'it holds something else');
    it.pose.hands[0].busy = false;
    it.pose.hands[0].holds = new THREE.Group();
    it.run(1);
    assert.deepEqual(it.sent, ['jar-shield-left']);
    it.pose = null;
    it.eyes = new THREE.Vector3(0, 1.6, 4);
    it.run(0.1);
    assert.deepEqual(it.sent, ['jar-shield-left', 'jar-shield-off']);
    assert.deepEqual(it.things.shown(), []);
    it.eyes = new THREE.Vector3(0, 1.6, 0.4);
    it.run(0.1);
    it.things.choose('jar', 'shield:left');
    assert.deepEqual(it.things.shown()[0].choices.map((choice) => choice.on), [true, false]);
    it.hidden.add('jar');
    it.run(1);
    assert.deepEqual(it.sent.slice(2), ['jar-shield-left', 'jar-shield-off']);
});

test('When the room starts again nothing of it ends in the new round; then it can be done anew', () => {
    const it = room([TRAY, JAR], ['tray-tilted', 'tray-level', 'jar-shield-left', 'jar-shield-off']);
    it.eyes = new THREE.Vector3(0, 1.6, 0.4);
    const begin = () => {
        it.hold(0);
        it.run(0.5);
        it.hold(50);
        it.run(1);
        it.things.choose('jar', 'shield:left');
        assert.deepEqual(it.sent.splice(0), ['tray-tilted', 'jar-shield-left']);
    };
    begin();
    it.things.forget();
    it.holds = [];
    it.run(1);
    assert.deepEqual(it.sent, [], 'the viewer says so');
    begin();
    it.resets = 1;
    it.holds = [];
    it.run(1);
    assert.deepEqual(it.sent, [], 'a rule did it');
    begin();
    it.resets = 2;
    it.things.enter({id: 'hall', interactables: [TRAY, JAR]});
    assert.deepEqual(it.sent, [], 'and the first room is shown again at once');
    begin();
    it.things.reset();
    assert.deepEqual(it.sent, ['tray-level', 'jar-shield-off'], 'a headset put on is no new round');
});

test('In a cut scene, where the eyes are elsewhere, the hand stays beside it', () => {
    const it = room([JAR], ['jar-shield-left', 'jar-shield-off']);
    it.eyes = new THREE.Vector3(0, 1.6, 0.4);
    it.run(0.1);
    it.things.choose('jar', 'shield:left');
    it.paused = true;
    it.eyes = new THREE.Vector3(0, 1.6, 9);
    it.run(2);
    it.paused = false;
    it.eyes = new THREE.Vector3(0, 1.6, 0.4);
    it.run(1);
    assert.deepEqual(it.sent, ['jar-shield-left']);
});

test('What the page was left with is over', () => {
    const it = room([TRAY], ['tray-level'], [{verb: 'interacted', id: 'tray-spilt', scene: 'hall'}]);
    assert.deepEqual(it.sent, ['tray-level']);
});

test('A crab lies on its tray, however that is held and however small the room is, and is gone with it', () => {
    const root = new THREE.Group();
    root.scale.setScalar(0.1);
    root.rotation.y = 1;
    root.position.set(3, 1, 2);
    const [tray, crab] = [new THREE.Group(), new THREE.Group()];
    root.add(tray, crab);
    tray.position.set(1, 1, 1);
    tray.rotation.set(0, 0, Math.PI / 2);
    tray.scale.setScalar(2);
    const objects = {tray: tray, crab: crab};
    const doc = {interactables: [{id: 'tray'}, {id: 'crab', 'with': 'tray', position: [0.1, 0.03, 0], rotation: [0, 0, -90]},
        {id: 'lost', 'with': 'nothing'}]};
    const lying = createLying(THREE, {root: () => root, objectOf: (id) => objects[id] || null});
    lying.enter(doc);
    lying.update();
    const at = crab.position.toArray().map((v) => Math.round(v * 1000) / 1000);
    assert.deepEqual(at, [0.97, 1.1, 1]);
    assert.ok(Math.abs(crab.quaternion.angleTo(new THREE.Quaternion())) < 1e-6, 'its own turn undoes the tray\'s');
    assert.deepEqual([lying.on('crab'), lying.on('tray'), lying.on('lost'), lying.any()], ['tray', '', '', true]);
    assert.deepEqual(lying.hides(new Set(['tray'])), ['crab']);
    assert.deepEqual([...hiddenWith([doc], new Set(['tray', 'zone']))], ['tray', 'zone', 'crab']);
});

test('the stations of a hidden zone are hidden with it, and what lies on them', () => {
    const doc = {zones: [{id: 'cellar'}], interactables: [{id: 'chest', kind: 'model', zone: 'cellar'},
        {id: 'coin', kind: 'model', with: 'chest'}, {id: 'lamp', kind: 'model'}]};
    assert.deepEqual([...hiddenWith([doc], new Set(['cellar']))].sort(), ['cellar', 'chest', 'coin']);
    assert.deepEqual([...hiddenWith([doc], new Set())], []);
});
