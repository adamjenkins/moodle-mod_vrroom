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
 * Lightning joined to the story, the others and a reload (strikeroom.js), and in the editor (editor_strikes-lazy.js).
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import {createListStrikes, createStrikeRoom, isStoryStrike, strikesLeft} from '../../runtime/builtin/amd/src/strikeroom.js';
import {DAY_EPOCH, SHARED_INTENT} from '../../runtime/builtin/amd/src/live/worldsync.js';
import {applyStrike, settleStrikes, strikeTargets} from '../../amd/src/editor_strikes-lazy.js';

const graph = {objectives: [], rules: [
    {id: 'arm', on: {on: 'event', verb: 'interacted', type: 'object', id: 'arm'}, actions: [{'do': 'draw', target: 'old', next: true}]},
    {id: 'gate', on: {on: 'event', verb: 'interacted', type: 'object', id: 'old-Struck'}, actions: [{'do': 'show', target: 'x'}]},
]};

/** A room with a tree that is a node of its model, and one place that is nobody's story. */
const world = (change = {}) => {
    const root = new THREE.Group();
    const model = new THREE.Group();
    const tree = new THREE.Mesh(new THREE.BoxGeometry(1, 8, 1), new THREE.MeshBasicMaterial());
    tree.name = 'old_tree';
    tree.position.set(30, 4, 0);
    model.add(tree);
    root.add(model);
    const w = {root, tree, time: DAY_EPOCH + 1000, events: [], effects: [], shared: false, sent: [], weather: ''};
    w.env = {graph, standing: () => w.effects, events: () => w.events, serverNow: () => w.time, storm: () => w.weather === 'storm',
        record: (id) => w.events.push({verb: 'interacted', type: 'object', id}), feet: () => [[0, 0, 0]], floorAt: () => 0,
        reduced: () => false, thunder: () => () => null, isShared: () => w.shared, share: (key, value) => w.sent.push([key, value]),
        ...change};
    w.doc = {environment: {}, strikes: {places: [{id: 'far', at: [-40, 0, 0]}, {id: 'old', name: 'The Old One', node: 'old tree',
        draws: false, stays: true}]}};
    w.room = createStrikeRoom(THREE, w.env);
    w.enter = () => w.room.enter({root, environment: {model}, objectOf: () => null}, w.doc);
    w.run = (seconds) => {
        for (let t = 0; t < seconds; t += 0.1) {
            w.time += 0.1;
            w.room.update();
        }
    };
    w.bolts = () => root.children.filter((one) => one.name === 'vrroom-strike-bolt').length;
    return w;
};

test('a rule lets the tree draw, the strike comes and is recorded once', () => {
    const w = world();
    w.enter();
    w.room.run({'do': 'draw', target: 'old', on: true, next: true});
    w.run(2.5);
    assert.equal(w.events.length, 0);
    w.run(5);
    assert.deepEqual(w.events.map((one) => one.id), ['old-Struck']);
    w.room.run({'do': 'strike', target: 'old'});
    w.run(5);
    assert.equal(w.events.length, 1);
});

test('who leaves before the strike and comes back is owed it still; after it nothing comes again', () => {
    const w = world();
    w.effects = [{'do': 'draw', target: 'old', on: true, next: true}];
    w.enter();
    w.run(8);
    assert.deepEqual(w.events.map((one) => one.id), ['old-Struck']);
    w.room.leave();
    w.enter();
    w.run(8);
    assert.equal(w.events.length, 1);
    assert.equal(w.bolts(), 0);
    // Its glow stays.
    assert.ok(w.tree.children.some((one) => one.name === 'vrroom-strike-glow' && one.visible));
});

test('a strike that no rule waits for is not recorded', () => {
    const w = world();
    w.enter();
    w.room.run({'do': 'strike', target: 'far'});
    w.run(3);
    assert.equal(w.events.length, 0);
});

test('a live room: one calls it, the others see it and it is no step of theirs', () => {
    const [one, other, late] = [world(), world(), world()];
    [one, other, late].forEach((w) => {
        w.shared = true;
        w.enter();
    });
    one.room.run({'do': 'strike', target: 'old'});
    one.run(0.2);
    const [[key, value]] = one.sent;
    assert.equal(key, 'bolt:old');
    assert.ok(SHARED_INTENT.test(key));
    // The driver takes it, shows it and tells everybody.
    other.time = one.time;
    assert.equal(other.room.onShared(key, value), true);
    other.run(0.2);
    assert.equal(other.bolts(), 1);
    assert.deepEqual(other.room.sharedKeys(), {[key]: value});
    // The one who called it does not see it twice, and whoever comes later does not see it at all.
    one.room.onSharedState({[key]: value});
    one.run(1.5);
    assert.equal(one.bolts(), 1);
    late.time = one.time + 20;
    late.room.onSharedState({[key]: value});
    late.run(0.3);
    assert.equal(late.bolts(), 0);
    other.run(4);
    assert.equal(other.events.length, 0);
    assert.equal(other.room.onShared('madd:x', 1), false);
});

test('a station is struck in its middle, at its foot', () => {
    const w = world();
    w.doc.zones = [{id: 'hill', center: [20, 3, 5], size: [4, 4, 4]}];
    w.doc.strikes.places = [{id: 'hill-strike', thing: 'hill'}];
    w.enter();
    w.room.run({'do': 'strike', target: 'hill-strike'});
    w.run(1);
    const ground = w.root.children.find((one) => one.name === 'vrroom-strike-ground');
    assert.deepEqual(ground.position.toArray(), [20, 1, 5]);
});

test('what is left to do after a reload: the last word on who draws, and strikes still owed', () => {
    const effects = [{'do': 'draw', target: 'a', on: true, next: true}, {'do': 'draw', target: 'a', on: false, next: false},
        {'do': 'strike', target: 'b'}, {'do': 'strike', target: 'c'}, {'do': 'show', target: 'd'}];
    assert.deepEqual(strikesLeft(effects, (id) => id === 'b'),
        [{'do': 'draw', target: 'a', on: false, next: false}, {'do': 'strike', target: 'b'}]);
});

test('the list view says the strikes of the story and no others', () => {
    let time = 100;
    const [said, events] = [[], []];
    const list = createListStrikes([{id: 'room', strikes: world().doc.strikes}], {graph, standing: () => [], events: () => events,
        record: (id, scene) => events.push({verb: 'interacted', id, scene}), now: () => time, storm: () => true,
        say: (name) => said.push(name)});
    const run = (seconds) => {
        for (let t = 0; t < seconds; t += 0.5) {
            time += 0.5;
            list.update();
        }
    };
    run(60);
    assert.deepEqual(said, []);
    list.run({'do': 'draw', target: 'old', on: true, next: true});
    run(7);
    assert.equal(said[0], 'The Old One');
    assert.deepEqual(events, [{verb: 'interacted', id: 'old-Struck', scene: 'room'}]);
    assert.equal(isStoryStrike(graph, 'far'), false);
    assert.equal(createListStrikes([{id: 'room'}], {graph, standing: () => [], events: () => []}), null);
});

test('the editor: a thing is marked, renamed, unmarked and deleted', () => {
    const doc = {scenes: [{id: 'r', interactables: [{id: 'm1', name: 'Oak'}], strikes: {every: [5, 9], places: [{id: 'n', node: 'x'}]}}]};
    const [scene] = doc.scenes;
    const [oak] = scene.interactables;
    assert.equal(applyStrike(scene, oak, 'glow', '#ff0000'), false);
    assert.ok(applyStrike(scene, oak, 'on', true));
    assert.ok(applyStrike(scene, oak, 'often', '40'));
    assert.ok(applyStrike(scene, oak, 'stays', true));
    assert.ok(applyStrike(scene, oak, 'rule', true));
    assert.deepEqual(scene.strikes.places[1], {id: 'strike-m1', thing: 'm1', name: 'Oak', often: 10, stays: true, draws: false});
    assert.deepEqual(strikeTargets(scene, '{$a}: struck')[1], {value: 'strike-m1-Struck', label: 'Oak: struck'});
    const renamed = structuredClone(doc);
    renamed.scenes[0].interactables[0].name = 'Ash';
    settleStrikes(doc, renamed);
    assert.equal(renamed.scenes[0].strikes.places[1].name, 'Ash');
    const gone = structuredClone(renamed);
    gone.scenes[0].interactables = [];
    settleStrikes(renamed, gone);
    assert.deepEqual(gone.scenes[0].strikes.places.map((one) => one.id), ['n']);
    applyStrike(scene, oak, 'on', false);
    assert.equal(scene.strikes.places.length, 1);
    // What the room brought keeps its times.
    assert.deepEqual(scene.strikes.every, [5, 9]);
});

test('many strikes of one place told at once are one to see, and one\'s own story goes on', () => {
    const w = world();
    w.shared = true;
    w.enter();
    const now = () => Math.floor(w.time) - DAY_EPOCH;
    for (let i = 0; i < 600; i++) {
        w.room.onShared('bolt:old', now() + i % 2);
    }
    w.room.run({'do': 'strike', target: 'old'});
    w.run(4);
    assert.deepEqual(w.events.map((one) => one.id), ['old-Struck']);
    const shown = w.room.state().length;
    w.run(6);
    assert.equal(w.bolts(), 0, 'nothing is left over of what was told');
    assert.ok(shown <= 3);
});
