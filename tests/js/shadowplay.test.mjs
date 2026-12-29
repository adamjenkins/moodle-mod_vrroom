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
 * The shadow play: what counts (vrroomruntime_builtin/shadowplay) and the room it is in (vrroomruntime_builtin/shadowroom).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/shadowplay.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCaster, fallsOn, handsWay, isLit, shadowBy, shadowEvents, shadowOf, thingWay}
    from '../../runtime/builtin/amd/src/shadowplay.js';
import {createShadowRoom} from '../../runtime/builtin/amd/src/shadowroom.js';

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

const SCENE = {id: 'attic', interactables: [{id: 'dog', kind: 'grabbable', name: 'The dog', physics: {mass: 1}}], shadow: {
    id: 'beam', lamp: [0, 1.5, 3], sheet: {position: [0, 1.5, -4], size: [5, 3]},
    hands: {one: 'Hold up a hand', two: 'Hold up both hands'},
    things: [{object: 'dog', near: 'Hold the dog near the lamp', far: 'Hold the dog near the sheet'}, {object: 'cat', near: 'x'}]}};
const ALL = ['beam-dog-near', 'beam-dog-far', 'beam-dog-off', 'beam-hands-one', 'beam-hands-two', 'beam-hands-off'];

test('A shadow play is read with its events; a thing that is not there casts none', () => {
    const spec = shadowOf(SCENE);
    assert.deepEqual(spec.casters.map((caster) => caster.id), ['dog', 'hands']);
    assert.equal(spec.near, 1.2);
    assert.deepEqual(spec.casters.flatMap((caster) => shadowEvents(spec, caster)).map((event) => event.id), ALL);
    assert.equal(shadowBy(SCENE, 'beam-hands-two').name, 'Hold up both hands');
    assert.equal(shadowBy(SCENE, 'beam-hands-three'), null);
    assert.equal(shadowOf({id: 'a'}), null);
});

test('The nearer to the lamp, the bigger the shadow; behind the lamp or the sheet there is none', () => {
    const lamp = [0, 0, 4];
    const wide = (z) => fallsOn(lamp, [0.1, 0, z])[0] - fallsOn(lamp, [-0.1, 0, z])[0];
    assert.ok(Math.abs(wide(2) - 0.4) < 1e-9);
    assert.ok(Math.abs(wide(3.5) - 1.6) < 1e-9);
    assert.deepEqual([fallsOn(lamp, [0, 0, 4.5]), fallsOn(lamp, [0, 0, -0.5])], [null, null]);
    assert.equal(fallsOn([0, 0, -4], [0.1, 0, -2])[0], 0.2, 'from behind the sheet');
    const beam = {lamp: lamp, size: [2, 2], near: 1.2};
    assert.deepEqual([isLit(beam, [0.4, 0, 2]), isLit(beam, [0.6, 0, 2])], [true, false]);
});

test('Near and far do not flicker, and a moment in the light is none', () => {
    const beam = {lamp: [0, 0, 4], size: [2, 2], near: 1.2};
    const way = (away, was) => thingWay(beam, [0, 0, 4 - away], was);
    assert.deepEqual([way(1.1, ''), way(1.25, ''), way(1.25, 'near'), way(1.3, 'near'), way(1.15, 'far'), way(1.1, 'far')],
        ['near', 'far', 'near', 'far', 'far', 'near']);
    const said = [];
    const caster = createCaster(['near', 'far'], (what) => said.push(what));
    const hold = (what, seconds) => Array.from({length: Math.round(seconds * 20)}).forEach(() => caster.step(what, 0.05));
    hold('near', 0.5);
    hold('', 1);
    assert.deepEqual(said, []);
    hold('near', 1);
    hold('', 0.3);
    hold('near', 1);
    hold('far', 1);
    hold('', 1);
    assert.deepEqual(said, ['near', 'far', 'off']);
});

test('One hand, or two that make one shadow', () => {
    const beam = {lamp: [0, 0, 4], size: [2, 2]};
    assert.equal(handsWay(beam, [[0, 0, 3], [0.2, 0, 3]]), 'two');
    assert.equal(handsWay(beam, [[0, 0, 2], [0.4, 0, 2]]), 'one', 'too far apart');
    assert.equal(handsWay(beam, [[0, 0, 3], [2, 0, 3]]), 'one');
    assert.equal(handsWay(beam, []), '');
});

test('A button holds it there until it is pressed again, whatever is seen', () => {
    const said = [];
    const caster = createCaster(['near'], (what) => said.push(what));
    caster.choose('near');
    caster.step('', 5);
    assert.deepEqual([said, caster.way(), caster.chosen()], [['near'], 'near', 'near']);
    caster.choose('near');
    assert.deepEqual([said, caster.way()], [['near', 'off'], '']);
    caster.restore('near');
    caster.clear();
    assert.deepEqual(said, ['near', 'off']);
});

/**
 * The room, with a dog to carry.
 *
 * @param {string[]} waits What its rules wait for.
 * @param {Object[]} [events] What was recorded before.
 * @returns {Object}
 */
const attic = (waits = ALL, events = []) => {
    const it = {sent: [], said: [], ms: 0, held: true, hidden: false, paused: false, resets: 0, hands: [], locked: [], shown: []};
    const root = new THREE.Group();
    const above = new THREE.Group();
    above.add(root);
    it.dog = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.01), new THREE.MeshBasicMaterial());
    root.add(it.dog);
    it.eyes = new THREE.Vector3(0, 1.6, 2);
    it.above = above;
    it.play = createShadowRoom(THREE, {graph: {rules: waits.map((id) => ({on: {id: id}}))}, scenes: [SCENE], events: () => events,
        record: (event) => {
            it.sent.push(event);
            return 'recorded';
        }, locked: (id) => it.locked.includes(id), showLocked: (id) => it.shown.push(id), hidden: () => it.hidden,
        resets: () => it.resets, said: (text) => it.said.push(text), objectOf: () => it.dog,
        holds: () => (it.held ? [{key: 'dog'}] : []), heldObject: () => it.dog,
        pose: () => ({hands: it.hands}), root: () => root, eyes: () => it.eyes, paused: () => it.paused, now: () => it.ms});
    it.play.enter(SCENE);
    it.at = (place, seconds = 1) => {
        it.dog.position.set(...place);
        for (let i = 0; i < seconds * 20; i++) {
            it.ms += 50;
            it.play.update(0.05);
        }
    };
    it.heard = () => it.sent.splice(0);
    it.on = () => it.play.shown().filter((one) => one.on).map((one) => one.id);
    return it;
};

test('A cut-out carried into the light: near, far, and out of it', () => {
    const it = attic();
    it.at([0, 1.5, 2.5]);
    it.at([0, 1.5, 0]);
    it.held = false;
    it.at([0, 1.5, 0]);
    assert.deepEqual(it.heard(), ['beam-dog-near', 'beam-dog-far'], 'put down in the light it is in it still');
    it.at([4, 1.5, 2]);
    assert.deepEqual(it.heard(), ['beam-dog-off']);
    it.at([0, 1.5, 2.5]);
    assert.deepEqual(it.heard(), [], 'what only stands there was not held there');
});

test('Two hands are a hand too where only that has a name', () => {
    const said = [];
    const one = createCaster(['one'], (what) => said.push(what));
    one.step('one', 1);
    one.step('two', 1);
    one.step('two', 1);
    assert.deepEqual(said, ['one']);
    const two = createCaster(['two'], (what) => said.push(what));
    two.step('one', 2);
    assert.deepEqual(said, ['one'], 'one hand is not two');
});

test('When the room starts again the light is empty, without a word; a cut scene changes nothing', () => {
    const it = attic();
    it.at([0, 1.5, 2.5]);
    assert.deepEqual(it.heard(), ['beam-dog-near']);
    it.play.forget();
    it.held = false;
    it.at([4, 1.5, 2]);
    assert.deepEqual(it.heard(), [], 'the viewer says so');
    it.held = true;
    it.at([0, 1.5, 2.5]);
    assert.deepEqual(it.heard(), ['beam-dog-near']);
    it.resets = 1;
    it.held = false;
    it.at([4, 1.5, 2]);
    assert.deepEqual(it.heard(), [], 'a rule did it');
    it.play.choose('dog:near');
    assert.deepEqual(it.heard(), ['beam-dog-near']);
    it.resets = 2;
    it.play.enter(SCENE);
    assert.deepEqual(it.heard(), [], 'and the first room is shown again at once');
    it.play.update(0.05);
    it.play.choose('dog:near');
    it.paused = true;
    it.eyes.set(0, 1.6, 40);
    it.at([4, 1.5, 2]);
    it.paused = false;
    it.eyes.set(0, 1.6, 2);
    it.at([4, 1.5, 2]);
    assert.deepEqual(it.heard(), ['beam-dog-near'], 'what a button holds there stays while a cut scene looks elsewhere');
});

test('Bare hands in the light, and none that carry something', () => {
    const it = attic();
    it.held = false;
    const hand = (x) => {
        const grip = new THREE.Group();
        grip.position.set(x, 1.5, 2.3);
        return {at: [x, 1.5, 2.3], side: '', grip: grip, joints: null, busy: false};
    };
    it.hands = [hand(0)];
    it.at([5, 0, 0]);
    it.hands = [hand(-0.05), hand(0.05)];
    it.at([5, 0, 0]);
    it.hands[0].busy = true;
    it.hands[1].busy = true;
    it.at([5, 0, 0]);
    assert.deepEqual(it.heard(), ['beam-hands-one', 'beam-hands-two', 'beam-hands-off']);
});

test('Buttons near the light do the same; away from it there are none', () => {
    const it = attic(['beam-dog-far', 'beam-hands-two', 'beam-hands-off']);
    it.held = false;
    it.at([5, 0, 0], 0.1);
    assert.deepEqual(it.play.shown().map((one) => one.id), ['dog:near', 'dog:far', 'hands:one', 'hands:two']);
    it.play.choose('dog:far');
    it.at([5, 0, 0]);
    it.play.choose('hands:two');
    it.at([5, 0, 0]);
    assert.deepEqual([it.on(), it.said], [['dog:far', 'hands:two'], ['Hold the dog near the sheet', 'Hold up both hands']]);
    assert.deepEqual(it.heard(), ['beam-dog-far', 'beam-hands-two']);
    it.play.choose('hands:two');
    assert.deepEqual(it.heard(), ['beam-hands-off']);
    it.locked = ['beam-dog-far'];
    it.play.choose('dog:near');
    it.play.choose('dog:far');
    assert.deepEqual([it.shown, it.on()], [['beam-dog-far'], ['dog:near']]);
    it.hidden = true;
    it.at([5, 0, 0]);
    assert.deepEqual(it.play.shown().map((one) => one.id), ['hands:one', 'hands:two']);
    it.eyes.set(20, 1.6, 0);
    it.at([5, 0, 0], 0.1);
    assert.deepEqual(it.play.shown(), []);
});

test('What buttons hold up together, things and hands, each has its own place on the sheet', () => {
    const it = attic();
    it.held = false;
    it.play.choose('dog:near');
    it.play.choose('hands:one');
    it.at([5, 0, 0], 0.1);
    const group = it.above.getObjectByName('vrroom-shadows');
    const hand = group.children.find((mesh) => mesh.isInstancedMesh);
    const dog = group.children.find((mesh) => mesh !== hand);
    const places = [new THREE.Vector3().setFromMatrixPosition(dog.matrixWorld)];
    const matrix = new THREE.Matrix4();
    hand.getMatrixAt(0, matrix);
    places.push(new THREE.Vector3().setFromMatrixPosition(matrix));
    const [a, b] = places.map((place) => fallsOn([0, 0, 7], [place.x, place.y - 1.5, place.z + 4])[0]);
    assert.ok(Math.abs(a - b) > 1, `${a.toFixed(2)} and ${b.toFixed(2)} on a sheet five metres wide`);
});

test('What the page was left with is out of the light; the view leaves nothing behind', () => {
    const it = attic(ALL, [{verb: 'interacted', id: 'beam-dog-near', scene: 'attic'}]);
    assert.deepEqual(it.heard(), ['beam-dog-off']);
    it.at([0, 1.5, 2.5], 0.2);
    assert.ok(it.above.getObjectByName('vrroom-shadows').children.length > 0);
    it.play.dispose();
    assert.equal(it.above.getObjectByName('vrroom-shadows'), undefined);
});
