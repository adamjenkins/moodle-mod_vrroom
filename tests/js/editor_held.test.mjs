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
 * Things in the hand and gestures in the room editor (mod_vrroom/editor_held-lazy): the fields, what a change of one takes along,
 * what lies on what, and what tasks and rules are offered.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_held.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {applyGesture, applyHeld, carriers, gestureFields, HELD_STRINGS, heldFields, heldTargets, placeOff, placeOn, settleHeld,
    takeOff} from '../../amd/src/editor_held-lazy.js';
import {graphReferences, keepInside, moveStation} from '../../amd/src/editor_layout-lazy.js';
import {createModel} from '../../amd/src/editor_model-lazy.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

globalThis.window = globalThis;

const lang = readFileSync(new URL('../../lang/en/vrroom.php', import.meta.url), 'utf8');
const STR = Object.fromEntries(HELD_STRINGS.map((key) => {
    const found = lang.match(new RegExp(`\\$string\\['${key}'\\] = '(.*)';`));
    assert.ok(found, 'no string ' + key);
    return [key, found[1]];
}));
const WORDS = {tilted: '{$a}: tilted', level: '{$a}: level', spilt: '{$a}: spilt', hasty: '{$a}: hasty', shieldoff: '{$a}: no hand',
    over: '{$a}: over'};
const kitchen = () => ({id: 'kitchen', zones: [{id: 'mirror', name: 'Mirror', center: [0, 1, 0], size: [2, 2, 2]}],
    props: [{id: 'table', name: 'Table', position: [2, 0.5, 0], rotation: [0, 0, 0]}], interactables: [
        {id: 'tray', kind: 'grabbable', name: 'Tray', position: [1, 1, 1], rotation: [0, 90, 0], physics: {mass: 1}},
        {id: 'crab', kind: 'model', name: 'Crab', position: [1, 1.1, 0.8], rotation: [0, 0, 0]},
        {id: 'jar', kind: 'model', name: 'Jar', position: [3, 0, 0]}]});
const made = (id, ...changes) => {
    const scene = kitchen();
    const object = scene.interactables.find((item) => item.id === id);
    const change = (path, raw) => applyHeld(scene, object, path, raw, STR);
    changes.forEach(([path, raw]) => assert.equal(change(path, raw), true, path));
    return {scene, object, change};
};
const make = {
    option: (value, label, selected) => {
        assert.equal(typeof label, 'string', value);
        return {value, label, selected};
    },
    field: (id, label, path, type, extra) => {
        assert.equal(typeof label, 'string', path);
        assert.ok(!label.includes('undefined'), label);
        return {id, label, path, type, ...extra};
    },
};
// What a person sees of a turn: where its axes point.
const points = ({rotation}) => new THREE.Vector3(1, 2, 3).applyEuler(new THREE.Euler(...rotation.map((v) => v * Math.PI / 180)));

test('Kept level and not hurried: with the usual numbers until others are given', () => {
    const {object, change} = made('tray', ['level', true], ['fast', true]);
    assert.deepEqual(object.held, {level: true, fast: 0.9});
    change('spilt', '60');
    assert.deepEqual(object.held.level, {tilted: 20, spilt: 60});
    assert.equal(change('tilted', '60'), false, 'spilt before it is tilted');
    assert.equal(change('tilted', '4'), false);
    assert.equal(change('fastfrom', '9'), false);
    assert.equal(object.held.fast, 0.9);
    change('spilt', '40');
    assert.equal(object.held.level, true);
    change('name.spilt', ' Spill it ');
    change('name.hasty', 'Hurry');
    change('level', false);
    assert.deepEqual(object.held, {fast: 0.9, names: {hasty: 'Hurry'}});
    change('fast', false);
    assert.equal(object.held, undefined);
});

test('The ways to tip it: each once, with a name that follows it until one is given', () => {
    const {object, change} = made('tray', ['tipadd', ''], ['tipadd', '']);
    assert.deepEqual(object.held.tips, [{way: 'away', name: 'Tip it away'}, {way: 'back', name: 'Tip it back'}]);
    assert.equal(change('tip.1.way', 'away'), false);
    change('tip.1.way', 'raised');
    change('tip.0.name', 'Nod');
    change('tip.0.way', 'lowered');
    assert.deepEqual(object.held.tips, [{way: 'lowered', name: 'Nod'}, {way: 'raised', name: 'Raise it'}]);
    assert.equal(change('tip.0.name', ' '), false);
    change('tipremove.0', '');
    change('tipremove.0', '');
    assert.equal(object.held, undefined);
});

test('What only stands there can be shielded, and has a word on its button', () => {
    const {object, change} = made('jar', ['shield.left', 'Hand to its left'], ['button', 'Catch the crab']);
    assert.deepEqual([object.held, object.button], [{shield: {left: 'Hand to its left'}}, 'Catch the crab']);
    assert.equal(change('level', true), false);
    change('shield.left', '');
    change('button', '');
    assert.deepEqual([object.held, object.button], [undefined, undefined]);
});

test('A place on a thing is the place in the room, and back again, as three.js turns things', () => {
    [[0, 90, 0], [30, 40, 50], [-120, 10, 170], [0, 0, 90], [15, -89, 5]].forEach((rotation) => {
        const below = {position: [1, 2, 3], rotation: rotation};
        const place = {position: [0.4, 1.1, -2], rotation: [20, -35, 80]};
        const on = placeOn(below, place);
        const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation.map((v) => v * Math.PI / 180)));
        const seen = new THREE.Vector3(...on.position).applyQuaternion(turn).add(new THREE.Vector3(1, 2, 3));
        assert.ok(seen.distanceTo(new THREE.Vector3(...place.position)) < 0.003, String(rotation));
        assert.ok(points(on).applyQuaternion(turn).distanceTo(points(place)) < 0.02, String(rotation));
        const off = placeOff(below, on);
        assert.ok(off.position.every((v, i) => Math.abs(v - place.position[i]) < 0.003));
        assert.ok(points(off).distanceTo(points(place)) < 0.03);
    });
});

test('It stays where it is seen when it is laid on a thing, laid on another, and taken off', () => {
    const {object, change} = made('crab', ['on', 'tray']);
    assert.deepEqual([object.with, object.position, object.rotation], ['tray', [0.2, 0.1, 0], [0, -90, 0]]);
    assert.equal(change('on', 'nothing'), false);
    change('on', 'table');
    assert.deepEqual([object.with, object.position, object.rotation], ['table', [-1, 0.6, 0.8], [0, 0, 0]]);
    change('on', '');
    assert.deepEqual([object.with, object.position], [undefined, [1, 1.1, 0.8]]);
});

test('Nothing lies on what lies on something, on itself, or when something else moves it', () => {
    const {scene, object} = made('crab', ['on', 'tray']);
    const [tray, , jar] = scene.interactables;
    assert.deepEqual(carriers(scene, jar).map((thing) => thing.id), ['tray', 'table']);
    assert.deepEqual(carriers(scene, tray), []);
    assert.equal(applyHeld(scene, tray, 'on', 'table', STR), false);
    assert.equal(keepInside('interactable', object, {min: [5, 5, 5], max: [6, 6, 6]}), false, 'it is where the tray is');
    object.zone = 'mirror';
    moveStation(scene, 'mirror', [1, 0, 0], null);
    assert.deepEqual(object.position, [0.2, 0.1, 0]);
});

test('When the tray is deleted, or in a 360 degree photo, the crab stays where it was seen', () => {
    const {scene} = made('crab', ['on', 'tray']);
    const model = createModel({scenes: [JSON.parse(JSON.stringify(scene))]});
    model.transact('delete', (draft) => {
        draft.scenes[0].interactables.shift();
    });
    const [crab] = model.getDocument().scenes[0].interactables;
    assert.deepEqual([crab.with, crab.position, crab.rotation], [undefined, [1, 1.1, 0.8], [0, 0, 0]]);
    scene.interactables[0].held = {level: true};
    scene.interactables[0].handle = {kind: 'turn', axis: 'z', round: true};
    takeOff(scene);
    assert.deepEqual([scene.interactables[1].position, scene.interactables[0].held], [[1, 1.1, 0.8], undefined]);
    assert.equal(scene.interactables[0].handle, undefined, 'the server refuses a handle in a photo');
});

test('What can no longer be carried is not tilted; a gesture whose place is gone counts everywhere', () => {
    const {scene, object} = made('tray', ['level', true], ['tipadd', ''], ['shield.right', 'Hand to its right'],
        ['name.spilt', 'x']);
    applyGesture(scene, 'add', '', STR, () => 'g-1');
    applyGesture(scene, '0.zone', 'mirror', STR);
    const before = JSON.parse(JSON.stringify({scenes: [scene]}));
    delete object.physics;
    scene.zones = [];
    settleHeld(before, {scenes: [scene]});
    assert.deepEqual(object.held, {shield: {right: 'Hand to its right'}});
    assert.deepEqual(scene.gestures, [{id: 'g-1', is: 'ducked', name: 'Get down'}]);
});

test('A room gets gestures, with names that follow what one does until others are given', () => {
    const scene = kitchen();
    let n = 0;
    const change = (path, raw) => applyGesture(scene, path, raw, STR, (prefix) => `${prefix}-${++n}`);
    change('add');
    change('add');
    assert.deepEqual(scene.gestures, [{id: 'g-1', is: 'ducked', name: 'Get down'},
        {id: 'g-2', is: 'leaned-left', name: 'Lean to the left'}]);
    change('1.is', 'leaned-right');
    change('0.name', 'Bow');
    change('0.is', 'ducked');
    change('0.after', 'Stand up');
    change('0.for', '1');
    change('0.ease', '0.8');
    assert.deepEqual(scene.gestures, [{id: 'g-1', is: 'ducked', name: 'Bow', after: 'Stand up', 'for': 1, ease: 0.8},
        {id: 'g-2', is: 'leaned-right', name: 'Lean to the right'}]);
    [['0.is', 'flown'], ['0.name', ''], ['0.zone', 'nowhere'], ['0.for', '0'], ['0.ease', '2'], ['5.name', 'x'], ['0.id', 'x']]
        .forEach(([path, raw]) => assert.equal(change(path, raw), false, path));
    change('0.for', '0.25');
    change('0.ease', '1');
    assert.deepEqual(Object.keys(scene.gestures[0]), ['id', 'is', 'name', 'after']);
    change('remove.0');
    change('remove.0');
    assert.equal(scene.gestures, undefined);
});

test('A hand is held out to something of the room; what a gesture of another kind has goes', () => {
    const scene = kitchen();
    const change = (path, raw) => applyGesture(scene, path, raw, STR, () => 'g-1');
    change('add');
    change('0.after', 'Stand up');
    change('0.for', '1');
    change('0.is', 'toward');
    assert.deepEqual(scene.gestures, [{id: 'g-1', is: 'toward', name: 'Hold a hand out towards something', 'for': 1,
        at: 'mirror'}]);
    assert.deepEqual([change('0.at', 'nowhere'), change('0.at', 'crab')], [false, true]);
    const paths = () => gestureFields(scene, STR, make).map((field) => field.path);
    assert.deepEqual(paths(), ['gesture.title', 'gesture.0', 'gesture.0.is', 'gesture.0.name', 'gesture.0.at', 'gesture.0.zone',
        'gesture.0.for', 'gesture.0.ease']);
    assert.deepEqual(heldTargets(scene, WORDS), [{value: 'g-1', label: 'Hold a hand out towards something'}]);
    assert.equal(graphReferences({scenes: [scene], graph: {objectives: [{type: 'interact', target: 'g-1'}]}},
        new Set(['crab'])).length, 1, 'the task needs what the hand is held out to');
    const before = JSON.parse(JSON.stringify({scenes: [scene]}));
    scene.interactables = scene.interactables.filter((item) => item.id !== 'crab');
    settleHeld(before, {scenes: [scene]});
    assert.equal(scene.gestures, undefined);
    change('add');
    change('0.is', 'wave');
    assert.equal(change('0.for', '1'), false, 'a wave has a time of its own');
    assert.deepEqual(scene.gestures, [{id: 'g-1', is: 'wave', name: 'Wave'}]);
    assert.equal(applyGesture({gestures: [{id: 'a', is: 'wave', name: 'Wave'}]}, '0.is', 'toward', STR), false, 'to nothing');
});

test('Tasks and rules are offered all of it, and need the thing and the gesture', () => {
    const {scene} = made('tray', ['level', true], ['tipadd', ''], ['name.spilt', 'Spill it'], ['shield.left', 'Shield it']);
    scene.gestures = [{id: 'duck', is: 'ducked', name: 'Get down', after: 'Stand up'},
        {id: 'lean', is: 'leaned-left', name: 'Lean'}];
    assert.deepEqual(heldTargets(scene, WORDS).map((one) => `${one.value} ${one.label}`), ['tray-tilted Tray: tilted',
        'tray-level Tray: level', 'tray-spilt Tray: Spill it', 'tray-tipped-away Tray: Tip it away',
        'tray-shield-left Tray: Shield it', 'tray-shield-off Tray: no hand', 'duck Get down', 'duck-over Stand up', 'lean Lean', 'lean-over Lean: over']);
    const uses = (id, target) => graphReferences({scenes: [scene], graph: {objectives: [{type: 'interact', target: target}]}},
        new Set([id])).length;
    assert.deepEqual([uses('tray', 'tray-spilt'), uses('duck', 'duck-over'), uses('duck', 'lean-over')], [1, 1, 0]);
});

test('Every field has its words, and an id of its own', () => {
    const everything = made('tray', ['level', true], ['fast', true], ['tipadd', ''], ['tipadd', '']);
    applyGesture(everything.scene, 'add', '', STR, () => 'g-1');
    [heldFields(everything.scene, everything.object, STR, make), gestureFields(everything.scene, STR, make)].forEach((fields) => {
        assert.equal(new Set(fields.map((field) => field.id)).size, fields.length);
        fields.flatMap((field) => field.buttons || []).forEach((button) => assert.ok(button.label && button.title
            && /^(held|gesture)\./.test(button.name)));
    });
    const paths = (id) => {
        const {scene, object} = made(id);
        return heldFields(scene, object, STR, make).map((field) => field.path);
    };
    assert.deepEqual(paths('jar'), ['held.title', 'held.button', 'held.on', 'held.shield.left', 'held.shield.right']);
    assert.deepEqual(paths('tray'), ['held.title', 'held.button', 'held.level', 'held.fast', 'held.shield.left',
        'held.shield.right', 'held.tips']);
    assert.deepEqual(gestureFields(kitchen(), STR, make).map((field) => field.path), ['gesture.title']);
});
