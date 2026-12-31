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
 * Tests of the things of a room that hands work (vrroomruntime_builtin/worked, actionbar): what moves, what changes with it, what
 * is recorded, and the buttons beside it.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/worked.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/page.mjs';

const {createWorked, moverOf} = await import('../../runtime/builtin/amd/src/worked.js');
const {handledBy, handleSpec} = await import('../../runtime/builtin/amd/src/handlesteps.js');
const {thingOf} = await import('../../runtime/builtin/amd/src/guide.js');
const {createHolds} = await import('../../runtime/builtin/amd/src/handleholds.js');
const {createActionBar} = await import('../../runtime/builtin/amd/src/actionbar.js');
const {sceneryOf} = await import('../../runtime/builtin/amd/src/xrinput.js');
const {usesOf} = await import('../../runtime/builtin/amd/src/keytarget.js');
const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');

const stop = (id, at) => ({id: id, name: `The ${id}`, at: at});
const LEVER = {kind: 'turn', axis: 'x', from: 0, to: 90, stops: [stop('up', 0), stop('down', 90)]};
const PIPE = {kind: 'turn', axis: 'z', round: true, runs: 4, name: 'Turn the pipe'};
const near = (a, b) => a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1e-3, `${a}, not ${b}`));

/**
 * A room with things to work, and the record of an attempt.
 *
 * @param {Object[]} items The interactables, each a model with a box called Part on it.
 * @param {string[]} waits The ids a rule waits for.
 * @returns {Object}
 */
const room = (items, waits = []) => {
    const groups = new Map();
    const it = {ms: 0, resets: 0, events: [], sent: [], locked: [], refused: [], hidden: new Set(), said: [], began: [], groups: groups};
    const load = (item) => {
        const group = new THREE.Group();
        group.position.set(...(item.position || [0, 0, 0]));
        group.scale.set(...(item.scale || [1, 1, 1]));
        const model = new THREE.Group();
        const part = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2), new THREE.MeshStandardMaterial());
        part.name = 'Part';
        part.position.set(0, 1, 0);
        part.morphTargetDictionary = {belly: 0, rim: 1};
        part.morphTargetInfluences = [0, 0];
        model.add(part);
        group.add(model);
        group.userData.vrroomModel = {model: model, clips: []};
        group.updateMatrixWorld(true);
        groups.set(item.id, group);
    };
    items.forEach(load);
    const graph = {objectives: [], rules: waits.map((id) => ({id: `r-${id}`, on: {on: 'event', verb: 'interacted', id: id}}))};
    it.doc = {id: 'room', interactables: items.map((item) => ({kind: 'model', name: item.id, ...item}))};
    it.worked = createWorked(THREE, {graph: graph, scenes: [it.doc], objectOf: (id) => groups.get(id) || null,
        events: () => it.events, record: (id, scene) => {
            it.sent.push(id);
            it.events.push({verb: 'interacted', id: id, scene: scene});
            return 'recorded';
        }, used: (id) => it.events.some((event) => event.id === id), locked: (id) => it.locked.includes(id),
        showLocked: (id) => it.refused.push(id), hidden: (id) => it.hidden.has(id), resets: () => it.resets,
        reduced: () => false, said: (text) => it.said.push(text), began: (id) => it.began.push(id), now: () => it.ms});
    it.load = load;
    it.run = (seconds) => {
        for (let i = 0; i < Math.round(seconds * 20); i++) {
            it.ms += 50;
            it.worked.update(0.05);
        }
    };
    it.part = (id) => groups.get(id).children[0].children[0];
    it.worked.enter(it.doc);
    it.run(0.05);
    return it;
};

test('A click turns the lever and tells the rule, the next one turns it back', () => {
    const it = room([{id: 'lever', handle: {...LEVER, part: 'Part'}}], ['lever-at-down']);
    assert.equal(it.worked.click('lever'), true);
    it.run(1);
    assert.deepEqual(it.sent, ['lever', 'lever-at-down']);
    near(it.part('lever').quaternion.toArray(), [Math.SQRT1_2, 0, 0, Math.SQRT1_2]);
    near(it.part('lever').position.toArray(), [0, 1, 0]);
    it.worked.click('lever');
    it.run(1);
    assert.deepEqual(it.sent.slice(2), ['lever-at-up']);
    assert.deepEqual(it.said, ['The down', 'The up']);
    assert.equal(it.worked.click('nothing'), false);
    assert.deepEqual(it.began, ['lever', 'lever'], 'Enter goes on with it, wherever it leans now');
});

test('What nobody waits for is not recorded, but for the thing itself, once', () => {
    const it = room([{id: 'lever', handle: LEVER}]);
    it.worked.click('lever');
    it.run(1);
    it.worked.click('lever');
    it.run(1);
    assert.deepEqual(it.sent, ['lever']);
});

test('A hand moves it, in either hand another', () => {
    const it = room([{id: 'a', position: [0, 0, 0], handle: {...LEVER, part: 'Part', kind: 'slide', to: 0.5,
        stops: [stop('in', 0), stop('out', 0.5)]}}, {id: 'b', position: [1, 0, 0], scale: [2, 2, 2],
        handle: {...LEVER, part: 'Part', kind: 'slide', to: 0.5, stops: [stop('in', 0), stop('out', 0.5)]}}],
    ['a-at-out', 'b-at-out']);
    const holds = createHolds(THREE, {machines: it.worked.machines});
    const hand = (x, y) => ({place: new THREE.Vector3(x, y, 0), turn: new THREE.Quaternion(), most: Infinity, pinch: false});
    const away = new THREE.Ray(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, 1, 0));
    assert.equal(holds.take('xr0', away, [], hand(0, 1)), true);
    assert.equal(holds.take('xr1', away, [], hand(1, 2)), true);
    holds.move('xr0', away, hand(0.3, 1));
    holds.move('xr1', away, hand(1.5, 2));
    it.run(0.05);
    // Half a metre is half a metre, however large its thing is drawn.
    assert.equal(it.worked.state('a').value, 0.6);
    assert.equal(it.worked.state('b').value, 1);
    near(it.part('b').getWorldPosition(new THREE.Vector3()).toArray(), [1.5, 2, 0]);
    holds.drop('xr0');
    holds.drop('xr1');
    it.run(1);
    assert.deepEqual(it.sent.filter((id) => id !== 'a' && id !== 'b').sort(), ['a-at-out', 'b-at-out']);
});

test('A whole thing turns about its hinge, a ring grows across its axis', () => {
    const group = new THREE.Group();
    const model = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
    model.position.set(0.5, 0, 0);
    group.add(model);
    const read = (handle) => Object.assign(handleSpec({id: 'x', kind: 'grabbable', handle: handle}), {scale: 1});
    const door = moverOf(THREE, read({kind: 'turn', axis: 'y', hinge: [1, 0, 0], from: 0, to: 90, stops: [stop('open', 90)]}),
        group);
    door.pose(90);
    near(model.position.toArray(), [1, 0, 0.5]);
    door.pose(0);
    near(model.position.toArray(), [0.5, 0, 0]);
    const ring = moverOf(THREE, read({kind: 'ring', axis: 'y', from: 0.1, to: 0.3, stops: [stop('wide', 0.3)]}), group);
    ring.pose(0.2);
    near(model.scale.toArray(), [2, 1, 2]);
    near(model.position.toArray(), [1, 0, 0]);
});

test('What is tied to handles changes with them: a shape, and a size two of them share', () => {
    const it = room([{id: 'jar'}, {id: 'one', handle: {...LEVER, moves: [{object: 'jar', morph: 'belly', from: 0, to: 1},
        {object: 'jar', from: 1, to: [2, 1, 2]}]}}, {id: 'two', handle: {...LEVER, moves: [{object: 'jar', from: 1, to: 3}]}}]);
    it.worked.click('one');
    it.run(1);
    assert.deepEqual(it.part('jar').morphTargetInfluences, [1, 0]);
    near(it.groups.get('jar').children[0].scale.toArray(), [2, 1, 2]);
    it.worked.click('two');
    it.run(1);
    near(it.groups.get('jar').children[0].scale.toArray(), [6, 3, 6]);
    // Its model is loaded anew: it is given its shape again.
    it.load({id: 'jar'});
    it.run(0.05);
    assert.deepEqual(it.part('jar').morphTargetInfluences, [1, 0]);
    near(it.groups.get('jar').children[0].scale.toArray(), [6, 3, 6]);
});

test('A locked one does not move and says so', () => {
    const it = room([{id: 'lever', handle: LEVER}], ['lever-at-down']);
    it.locked = ['lever-at-down'];
    const holds = createHolds(THREE, {machines: it.worked.machines});
    assert.equal(holds.take('p', new THREE.Ray(new THREE.Vector3(0, 1, 2), new THREE.Vector3(0, 0, -1))), false);
    assert.equal(it.worked.click('lever'), true);
    it.run(1);
    assert.deepEqual(it.refused, ['lever-at-down']);
    assert.equal(it.worked.state('lever').value, 0);
    assert.deepEqual(it.sent, []);
});

test('It stands where it was left: after a reload, and on coming back to the room', () => {
    const it = room([{id: 'lever', handle: LEVER}, {id: 'loose', handle: LEVER}], ['lever-at-down']);
    it.worked.click('lever');
    it.worked.click('loose');
    it.run(1);
    it.worked.enter({id: 'other', interactables: []});
    assert.equal(it.worked.state('lever'), null);
    it.worked.enter(it.doc);
    assert.equal(it.worked.state('lever').stands, 'down');
    assert.equal(it.worked.state('loose').stands, 'down');

    const again = room([{id: 'lever', handle: LEVER}], ['lever-at-down']);
    again.events = [{verb: 'interacted', id: 'lever-at-down', scene: 'room'}, {verb: 'interacted', id: 'lever-at-up', scene: 'x'}];
    again.worked.enter({id: 'other', interactables: []});
    again.worked.reset();
    again.worked.enter(again.doc);
    assert.equal(again.worked.state('lever').stands, 'down');
    assert.deepEqual(again.sent, []);
});

test('Hidden and shown again, and when the room starts anew, it stands at its start without a word', () => {
    const it = room([{id: 'lever', handle: LEVER}], ['lever-at-down']);
    it.worked.click('lever');
    it.run(1);
    it.sent.length = 0;
    it.hidden.add('lever');
    it.run(1);
    it.hidden.clear();
    it.run(1);
    assert.equal(it.worked.state('lever').value, 0);
    it.worked.click('lever');
    it.run(1);
    it.sent.length = 0;
    it.resets = 1;
    it.run(1);
    assert.equal(it.worked.state('lever').value, 0);
    assert.deepEqual(it.sent, []);
});

test('A pipe that turns has stopped when one leaves the room', () => {
    const it = room([{id: 'pipe', handle: PIPE}], ['pipe-stopped']);
    it.worked.click('pipe');
    it.run(1);
    it.worked.enter({id: 'other', interactables: []});
    assert.deepEqual(it.sent, ['pipe', 'pipe-turning', 'pipe-stopped']);
    assert.equal(it.events[2].scene, 'room');
});

test('A pipe that turns as the room starts again never stops in the new round', () => {
    const it = room([{id: 'pipe', handle: {...PIPE, runs: 1}}], ['pipe-stopped']);
    const anew = (round) => {
        it.resets = round;
        it.events = [];
    };
    it.worked.click('pipe');
    anew(1);
    it.worked.enter({id: 'other', interactables: []});
    assert.deepEqual(it.sent, ['pipe', 'pipe-turning'], 'the first room is shown at once');
    it.worked.enter(it.doc);
    it.run(0.5);
    it.worked.click('pipe');
    it.sent.length = 0;
    it.run(0.9);
    anew(2);
    it.run(3);
    assert.deepEqual(it.sent, [], 'a rule starts it again a moment before it stops');
});

test('Under a hand it glows, and has its own material again afterwards', () => {
    const it = room([{id: 'lever', handle: {...LEVER, part: 'Part'}}]);
    const part = it.part('lever');
    const before = part.material;
    const holds = createHolds(THREE, {machines: it.worked.machines});
    holds.point('mouse', new THREE.Ray(new THREE.Vector3(0, 1, 2), new THREE.Vector3(0, 0, -1)));
    assert.notEqual(part.material, before);
    assert.ok(part.material.emissive.r > 0);
    assert.equal(before.emissive.r, 0);
    holds.point('mouse', null);
    assert.equal(part.material, before);
});

test('Its buttons: of what one looks at, else of what was worked last while one stands by it', () => {
    const it = room([{id: 'lever', handle: LEVER}, {id: 'pipe', position: [9, 0, 0], handle: PIPE}]);
    const here = new THREE.Vector3(0, 1.6, 1);
    assert.equal(it.worked.shown(null, here), null);
    assert.deepEqual(it.worked.shown('pipe', here).choices, [{id: '', name: 'Turn the pipe', on: false}]);
    it.worked.click('lever');
    assert.deepEqual(it.worked.shown(null, here).choices.map((choice) => choice.on), [false, true]);
    assert.equal(it.worked.shown(null, new THREE.Vector3(9, 1.6, 0)), null);

    const bar = element();
    bar.className = 'd-none';
    const pressed = [];
    const actions = createActionBar(bar, (kind, id, choice) => {
        pressed.push([kind, id, choice]);
        it.worked.choose(id, choice);
    });
    const shown = () => [Object.assign(it.worked.shown('lever', here), {kind: 'handle'})];
    actions.show(shown());
    assert.equal(bar.classList.contains('d-none'), false);
    const buttons = bar.children.filter((child) => child.tag === 'button');
    assert.deepEqual(buttons.map((button) => button.textContent), ['The up', 'The down']);
    assert.deepEqual(buttons.map((button) => button.attributes['aria-pressed']), ['false', 'true']);
    actions.show(shown());
    assert.equal(bar.children.filter((child) => child.tag === 'button')[0], buttons[0], 'the keyboard stays on its button');
    buttons[0].click();
    actions.show(shown());
    assert.deepEqual(buttons.map((button) => button.attributes['aria-pressed']), ['true', 'false']);
    assert.equal(actions.press(2), true, 'the key 2');
    assert.equal(actions.press(3), false);
    actions.show([]);
    assert.equal(bar.classList.contains('d-none'), true);
    assert.equal(actions.press(1), false);
    assert.deepEqual(pressed, [['handle', 'lever', 'up'], ['handle', 'lever', 'down']]);
});

test('The bar has the buttons of several things one after the other, and lights one up that is done in a moment', () => {
    const bar = element();
    const pressed = [];
    const actions = createActionBar(bar, (...what) => pressed.push(what));
    actions.show([{kind: 'held', id: 'cross', name: 'The puppet', choices: [{id: 'tip:away', name: 'Nod'}]},
        {kind: 'move', id: '', name: '', choices: [{id: 'duck', name: 'Get down'}]}]);
    const buttons = bar.children.filter((child) => child.tag === 'button');
    assert.deepEqual(bar.children.map((child) => child.textContent), ['The puppet', 'Nod', 'Get down']);
    assert.deepEqual(buttons.map((button) => [button.dataset.key, button.attributes['aria-pressed']]), [['1', undefined],
        ['2', undefined]]);
    actions.press(1);
    assert.equal(buttons[0].dataset.on, 'true');
    buttons[1].click();
    assert.deepEqual(pressed, [['held', 'cross', 'tip:away'], ['move', '', 'duck']]);
});

test('The way to a task leads to the thing whose handle it names', () => {
    const lever = {id: 'lever', kind: 'model', name: 'The lever', handle: LEVER};
    const pipe = {id: 'pipe', kind: 'model', name: 'The pipe', handle: PIPE};
    const zone = {id: 'yard', name: 'Yard'};
    assert.equal(thingOf('lever-at-down', [zone, pipe, lever]), lever);
    assert.equal(thingOf('pipe-turning', [zone, pipe, lever]), pipe);
    assert.equal(thingOf('lever-at-sideways', [zone, pipe, lever]), null);
    assert.equal(handledBy([lever], 'lever-at-down').name, 'The down');
    assert.equal(handledBy([pipe], 'pipe-stopped').name, 'Turn the pipe');
});

test('A model with a handle is not scenery, and a task that names a stop marks it', () => {
    const lever = {id: 'lever', kind: 'model', handle: LEVER};
    const lamp = {id: 'lamp', kind: 'model'};
    assert.deepEqual(sceneryOf({interactables: [lever, lamp]}, {}), ['lamp']);
    assert.deepEqual(sceneryOf({interactables: [{...lamp, tool: {}}, {...lamp, struck: {}}]}, {}), [], 'nor are tools and their things');
    const uses = usesOf({objectives: [{id: 'o', type: 'interact', target: 'lever-at-down'}]},
        {objectives: [{id: 'o', status: 'available'}], hidden: new Set()});
    assert.equal(uses.isWanted(lever), true);
    assert.equal(uses.isWanted(lamp), false);
    assert.equal(uses.isIdle(lever), false);
    assert.equal(uses.isIdle(lamp), true);
});
