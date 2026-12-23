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
 * Tests for the animals of a room: they go about, each kind in its way, and rest when the visitor wants less motion,
 * while nobody else's animals stand still for it.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../../runtime/builtin/amd/src/three-lazy.js';
import * as beasts from '../../runtime/builtin/amd/src/live/creature-lazy.js';
import * as birds from '../../runtime/builtin/amd/src/live/bird-lazy.js';
import {STAND, STATES} from '../../runtime/builtin/amd/src/creatureways.js';
import {createCreatures} from '../../runtime/builtin/amd/src/creatures.js';
import {createWalk} from '../../runtime/builtin/amd/src/environment.js';

const DOC = {environment: {levels: [{y: 0}], creatures: [{name: 'tama', kind: 'cat', coat: 'tabby', home: [0, 0, 0],
    behaviour: {walk: 0.5, trot: 1.2, run: 3.5, chase: 1, flee: 2.5, rest: [2, 4]}}]}};
const HANDLE = {bounds: {min: [-6, 0, -6], max: [6, 3, 6]}, walk: null};

/**
 * A bare room of 12 by 12 m with one cat, a visitor in the corner, and a clock.
 *
 * @param {Object} env What differs: reduced, people, drives, publish.
 * @param {Object[]} [own] Animals the scene places itself, instead of the room's cat.
 * @returns {Promise<Object>} {creatures, run(seconds, each)}: each(the cat's group) after every frame
 */
const room = async(env, own) => {
    const root = new THREE.Group();
    const creatures = createCreatures(THREE, Object.assign({loader: {}, obstacles: () => [],
        loadModel: (bird) => Promise.resolve(bird ? birds : beasts), people: () => [{id: 'me', pos: [5.5, 0, 5.5]}]}, env));
    creatures.setRoom(root, own ? {environment: {levels: [{y: 0}]}, creatures: own} : DOC, HANDLE);
    for (let i = 0; i < 200 && !(creatures.list().length && creatures.path([0, 0, 0], [2, 0, 2])); i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(creatures.list().length, own ? own.length : 1, 'the animals are in the room');
    assert.ok(creatures.path([0, 0, 0], [2, 0, 2]), 'and has ways to go');
    let now = 0;
    return {creatures: creatures, run: (seconds, each) => {
        for (let t = 0; t < seconds; t += 0.05) {
            now += 50;
            creatures.update(0.05, now);
            each(root.children.find((o) => o.name.startsWith('creature-') && o.name !== 'creature-stand'));
        }
    }};
};

/**
 * The longest step a shown animal makes in one frame, and how many frames it moves in.
 *
 * @returns {Object} {see(group), steps, far}
 */
const watcher = () => {
    let last = null;
    const seen = {steps: 0, far: 0, see: (group) => {
        const at = group.position.clone();
        const d = last ? at.distanceTo(last) : 0;
        seen.steps += d > 1e-6 ? 1 : 0;
        seen.far = Math.max(seen.far, d);
        last = at;
    }};
    return seen;
};

test('an animal goes about when nothing speaks against it', async() => {
    const {run} = await room({});
    const seen = watcher();
    run(60, seen.see);
    assert.ok(seen.steps > 40, `it walked in ${seen.steps} frames`);
});

test('with less motion wanted, an animal rests where it is', async() => {
    const {run} = await room({reduced: () => true});
    const seen = watcher();
    run(120, seen.see);
    assert.equal(seen.steps, 0);
});

test('with less motion wanted, nobody chases an animal away', async() => {
    let x = 5;
    const {run} = await room({reduced: () => true, people: () => [{id: 'me', pos: [x, 0, 0]}]});
    const seen = watcher();
    run(8, (group) => {
        x = Math.max(0.6, x - 0.1);
        seen.see(group);
    });
    assert.equal(seen.steps, 0);
});

test('in a live room it still goes about for the others; whoever wants less motion sees it only where it rests', async() => {
    const sent = [];
    const {run} = await room({reduced: () => true, publish: (actors) => actors && sent.push(actors[0].slice(1, 4)),
        people: () => [{id: 'me', pos: [5.5, 0, 5.5]}, {id: 'peer0', pos: [-5.5, 0, 5.5]}]});
    const seen = watcher();
    run(120, seen.see);
    const moved = sent.filter((p, i) => i && Math.hypot(p[0] - sent[i - 1][0], p[2] - sent[i - 1][2]) > 1e-6).length;
    assert.ok(moved > 40, `the others were sent ${moved} steps`);
    assert.ok(seen.steps > 0 && seen.steps < 40, `shown in new places ${seen.steps} times, not in between`);
});

test('an animal another browser moves is shown only where it rests', async() => {
    const {creatures, run} = await room({reduced: () => true, drives: () => false});
    const seen = watcher();
    const walk = STATES.indexOf('walk');
    const sit = STATES.indexOf('sit');
    let x = 0;
    creatures.applyRemote([['tama', 0, 0, 0, 0, sit]]);
    run(2, () => undefined);
    run(4, (group) => {
        x += 0.025;
        creatures.applyRemote([['tama', x, 0, 0, 90, walk]]);
        seen.see(group);
    });
    assert.equal(seen.steps, 0, 'not on its way');
    creatures.applyRemote([['tama', x, 0, 0, 90, sit]]);
    run(3, seen.see);
    assert.equal(seen.steps, 1, 'then at once where it sits');
});

test('a dog runs from nobody: it looks up and is pleased, once for each meeting', async() => {
    let x = 5;
    const {creatures, run} = await room({people: () => [{id: 'me', pos: [x, 0, 0]}]},
        [{kind: 'dog', position: [0, 0, 0], coat: 'golden'}]);
    let wags = 0;
    let last = '';
    run(2, () => undefined);
    run(6, () => {
        const [dog] = creatures.list();
        x = Math.max(dog.position[0] + 1, x - 0.1);
        wags += dog.state === 'wag' && last !== 'wag' ? 1 : 0;
        last = dog.state;
        assert.notEqual(dog.state, 'run');
    });
    assert.equal(wags, 1);
});

test('a parrot sits on its stand, and goes to its other perch only through the air', async() => {
    const {creatures, run} = await room({}, [{kind: 'parrot', position: [0, 0, 0], perches: [[2, 0, 1]]}]);
    const seen = new Set();
    let lowest = 9;
    run(150, (group) => {
        const [parrot] = creatures.list();
        lowest = Math.min(lowest, group.position.y);
        if (parrot.perch) {
            seen.add(parrot.perch[0]);
        }
    });
    assert.deepEqual(Array.from(seen).sort(), [0, 2], 'both its perches');
    assert.ok(lowest > STAND - 0.05, `never on the floor (lowest ${lowest})`);
});

test('a small bird flies off when somebody comes close', async() => {
    const here = [5.5, 0, 5.5];
    const {creatures, run} = await room({people: () => [{id: 'me', pos: here}]}, [{kind: 'songbird', position: [0, 0, 0]}]);
    run(1, () => undefined);
    const [bird] = creatures.list();
    here[0] = bird.position[0] + 0.8;
    here[2] = bird.position[2];
    let highest = 0;
    run(4, (group) => {
        highest = Math.max(highest, group.position.y);
    });
    const [now] = creatures.list();
    assert.ok(highest > 0.2, `it was in the air (${highest})`);
    assert.ok(Math.hypot(now.position[0] - here[0], now.position[2] - here[2]) > 2, 'and is well away');
});

test('every kind lives for five minutes without leaving the room or the floor', async() => {
    const own = ['dog', 'parrot', 'songbird', 'hen', 'cat'].map((kind, i) => ({kind: kind, position: [i - 2, 0, i % 2]}));
    const {creatures, run} = await room({}, own);
    run(300, () => creatures.list().forEach((c) => {
        assert.ok(c.position.every(Number.isFinite), c.name);
        assert.ok(Math.abs(c.position[0]) <= 6 && Math.abs(c.position[2]) <= 6 && c.position[1] >= -0.01, c.name);
    }));
});

test('bug: an animal put where no floor is (a fountain) goes to the nearest floor, and two put in one place part', async() => {
    // The garden's fountain, from its start point (2026-12-24): the dog stood in the water, in the parrot's stand, for good.
    const ground = new THREE.Shape([[-6, -6], [6, -6], [6, 6], [-6, 6]].map(([x, z]) => new THREE.Vector2(x, z)));
    ground.holes.push(new THREE.Path().absarc(0, 0, 1.5, 0, Math.PI * 2));
    const paving = new THREE.Mesh(new THREE.ShapeGeometry(ground, 24), new THREE.MeshStandardMaterial());
    paving.rotation.x = -Math.PI / 2;
    paving.updateMatrixWorld(true);
    const root = new THREE.Group();
    const creatures = createCreatures(THREE, {loader: {}, obstacles: () => [],
        loadModel: (bird) => Promise.resolve(bird ? birds : beasts), people: () => [{id: 'me', pos: [5.5, 0, 5.5]}]});
    creatures.setRoom(root, {environment: {levels: [{y: 0}]}, creatures: [{kind: 'dog', position: [0, 0, 0]},
        {kind: 'parrot', position: [4, 0, 4]}, {kind: 'hen', position: [4, 0, 4]}, {kind: 'dog', position: [-4, 0, 3]}]}, {bounds: HANDLE.bounds, walk: createWalk(THREE, paving)});
    for (let i = 0; i < 300 && !(creatures.list().length && creatures.path([4, 0, 0], [4, 0, 2])); i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    creatures.update(0.05, 50);
    const [wet, parrot, hen, dry] = creatures.list().map((c) => c.position);
    const out = Math.hypot(wet[0], wet[2]);
    assert.ok(out > 1.5 && out < 2.5, `the dog stands beside the fountain: ${out.toFixed(2)} m from its middle`);
    assert.deepEqual([parrot[0], parrot[2]], [4, 4], 'the parrot stays on its stand');
    const apart = Math.hypot(hen[0] - 4, hen[2] - 4);
    assert.ok(apart >= 0.6 && apart < 1.5, `the hen beside the stand, not in it: ${apart.toFixed(2)} m`);
    assert.deepEqual(dry, [-4, 0, 3], 'an animal on free floor stays where it was put');
    let far = 0;
    for (let i = 2; i < 3600; i++) {
        creatures.update(0.05, i * 50);
        const at = creatures.list()[0].position;
        far = Math.max(far, Math.hypot(at[0] - wet[0], at[2] - wet[2]));
    }
    assert.ok(far > 1, `and it goes about: ${far.toFixed(1)} m`);
});

test('bug: an animal put on something solid stays there; in water, in the air or inside something it is moved', async() => {
    // The first cure of the fountain moved a cat from the table it was put on to the floor beside it (2026-12-24).
    const box = (name, [x, y, z], [w, h, d], material = name) => {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({name: material}));
        mesh.name = name;
        mesh.position.set(x, y, z);
        mesh.updateMatrixWorld(true);
        return mesh;
    };
    const things = [box('table', [-3, 0.72, -3], [1.4, 0.06, 1]), box('leg', [-3, 0.35, -3], [0.1, 0.7, 0.1]),
        box('basin', [3, 0.2, -3], [2, 0.4, 2]), box('pool', [3, 0.41, -3], [1.8, 0.02, 1.8], 'water'),
        box('cupboard', [-3, 1, 3], [1.2, 2, 1.2]), box('shelf', [-3, 0.9, 3], [1.1, 0.04, 1.1])];
    // A lamp over the table, its shade open below, as over the cafe's: the cat was taken to be in a cupboard and put on the
    // floor (seen on the site, 2026-12-24).
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.4, 0.3, 16, 1, true), new THREE.MeshStandardMaterial());
    shade.position.set(-2.75, 2.1, -3);
    shade.updateMatrixWorld(true);
    // An open bookcase against a wall (a shelf between two boards), and a table under a low sloping roof.
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial());
    roof.position.set(3, 1.9, 3);
    roof.rotation.x = Math.PI / 2 + 0.6;
    roof.updateMatrixWorld(true);
    things.push(shade, box('board', [0, 0.4, 4.5], [1, 0.04, 0.4]), box('board', [0, 1, 4.5], [1, 0.04, 0.4]),
        box('end', [-0.52, 0.6, 4.5], [0.04, 1.2, 0.4]), box('end', [0.52, 0.6, 4.5], [0.04, 1.2, 0.4]),
        box('back', [0, 0.6, 4.72], [1.08, 1.2, 0.04]), box('low', [3, 0.72, 3], [1, 0.06, 1]), roof);
    const root = new THREE.Group();
    const creatures = createCreatures(THREE, {loader: {}, obstacles: () => things,
        loadModel: (bird) => Promise.resolve(bird ? birds : beasts), people: () => [{id: 'me', pos: [-3, 0, -1.8]}]});
    creatures.setRoom(root, {environment: {levels: [{y: 0}]}, creatures: [{kind: 'cat', position: [-3, 0.75, -3]},
        {kind: 'dog', position: [3, 0.42, -3]}, {kind: 'dog', position: [0, 1.2, 0]},
        {kind: 'cat', position: [-3, 0.92, 3]}, {kind: 'cat', position: [0, 0.42, 4.5]},
        {kind: 'cat', position: [3, 0.75, 3]}]}, HANDLE);
    for (let i = 0; i < 300 && !(creatures.list().length && creatures.path([4, 0, 2], [4, 0, 4])); i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    creatures.update(0.05, 50);
    const [table, water, air, inside, shelf, low] = creatures.list().map((c) => c.position);
    assert.deepEqual(table, [-3, 0.75, -3], 'the cat is on the table');
    assert.deepEqual([shelf, low], [[0, 0.42, 4.5], [3, 0.75, 3]], 'on the open shelf, and under the sloping roof');
    assert.equal(water[1], 0, 'the dog is out of the water');
    assert.equal(air[1], 0, 'the dog in the air is on the floor');
    assert.equal(inside[1], 0, 'the cat is out of the cupboard');
    assert.ok(Math.abs(inside[0] + 3) > 0.6 || Math.abs(inside[2] - 3) > 0.6, `and beside it: ${inside}`);
    for (let i = 2; i < 6000; i++) {
        creatures.update(0.05, i * 50);
        assert.deepEqual(creatures.list()[0].position, [-3, 0.75, -3], 'it stays there, whoever comes near');
    }
});

/**
 * Animals of the scene's own in a room, once they are there and have ways to go.
 *
 * @param {Object[]} own The animals.
 * @param {Object} env What differs: drives, publish.
 * @param {Object} handle The room: {bounds, walk}.
 * @param {number[][]} way A way that exists: [from, to].
 * @returns {Promise<Object>} {creatures, at() → the first animal's place as drawn}
 */
const placed = async(own, env, handle, way) => {
    const root = new THREE.Group();
    const creatures = createCreatures(THREE, Object.assign({loader: {}, obstacles: () => [],
        loadModel: (bird) => Promise.resolve(bird ? birds : beasts), people: () => [{id: 'me', pos: [5.5, 0, 5.5]}]}, env));
    creatures.setRoom(root, {environment: {levels: [{y: 0}]}, creatures: own}, handle);
    for (let i = 0; i < 300 && !(creatures.list().length && creatures.path(...way)); i++) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.ok(creatures.path(...way), 'the animals have ways to go');
    return {creatures: creatures, at: () => root.children.find((o) => o.name.startsWith('creature-')
        && o.name !== 'creature-stand').position.toArray()};
};

for (const top of [3, 0]) {
    test('bug: in a live room everybody sees a bird as high as its driver does, bounds up to ' + top + ' m', async() => {
        // Most rooms' bounds are flat: the followers showed a parrot on the floor inside its stand.
        const handle = {bounds: {min: [-6, 0, -6], max: [6, top, 6]}, walk: null};
        const way = [[0, 0, 0], [2, 0, 2]];
        const own = [{kind: 'parrot', position: [0, 0, 0], perches: [[3, 0, 3]]}];
        let sent = null;
        const driver = await placed(own, {publish: (list) => {
            sent = list || sent;
        }}, handle, way);
        const other = await placed(own, {drives: () => false}, handle, way);
        let off = 0;
        for (let i = 1; i < 4000; i++) {
            driver.creatures.update(0.05, i * 50);
            if (sent) {
                other.creatures.applyRemote(sent);
            }
            other.creatures.update(0.05, i * 50);
            off = i > 40 ? Math.max(off, Math.abs(driver.at()[1] - other.at()[1])) : 0;
        }
        assert.ok(driver.at()[1] > 1, 'the driver sees it up on a stand: ' + driver.at()[1].toFixed(2));
        assert.ok(off < 0.4, 'the others see it within the lag of a flight: ' + off.toFixed(2) + ' m off');
        // Whatever arrives, nobody is shown an animal outside the room or far above it.
        const name = other.creatures.list()[0].name;
        other.creatures.applyRemote([[name, 99, 1e6, -99, 0, 0]]);
        other.creatures.update(0.05, 300000);
        assert.ok(other.at()[1] < 20 && other.at()[0] <= 6 && other.at()[2] >= -6, other.at().join());
    });
}

test('bug: an animal placed in a yard lower than the room\'s floors goes about there, and comes back when it has been in the house', async() => {
    // The house at 0 (a level), the yard 0.45 m lower (none), a ramp between them.
    const flat = (x0, x1, y0, y1) => new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position',
        new THREE.Float32BufferAttribute([x0, y0, -5, x0, y0, 5, x1, y1, 5, x0, y0, -5, x1, y1, 5, x1, y1, -5], 3)));
    const ground = new THREE.Group();
    ground.add(flat(-6, -1, 0, 0), flat(-1, 1, 0, -0.45), flat(1, 9, -0.45, -0.45));
    const handle = {bounds: {min: [-6, 0, -5], max: [9, 0, 5]}, walk: createWalk(THREE, ground)};
    const yard = await placed([{kind: 'dog', position: [5, -0.45, 0]}], {people: () => []}, handle,
        [[5, -0.45, 0], [-4, 0, 0]]);
    let outdoors = 0;
    let moved = 0;
    let last = yard.at();
    for (let i = 1; i < 6000; i++) {
        yard.creatures.update(0.05, i * 50);
        const at = yard.at();
        // In the second half of five minutes: it has been in the house by then.
        outdoors += i > 3000 && at[1] < -0.4 ? 1 : 0;
        moved += Math.hypot(at[0] - last[0], at[2] - last[2]);
        last = at;
    }
    assert.ok(outdoors > 600, 'in the yard for ' + outdoors + ' of the last 3000 frames');
    assert.ok(moved > 5, 'it goes about: ' + moved.toFixed(1) + ' m');
});

test('bug: in a live room everybody sees the word that the parrot says', async() => {
    // A canvas to write the word on; only its being there matters.
    const pen = new Proxy({}, {get: (target, key) => (key === 'measureText' ? () => ({width: 40}) : () => undefined), set: () => true});
    globalThis.document = Object.assign({}, globalThis.document, {createElement: () => ({getContext: () => pen, width: 0, height: 0})});
    const own = [{kind: 'parrot', position: [0, 0, 0], says: ['One', 'Two', 'Three']}];
    let sent = null;
    let near = false;
    const driver = await placed(own, {publish: (list) => {
        sent = list || sent;
    }, people: () => [{id: 'me', pos: near ? [1, 0, 1] : [60, 0, 60]}]}, HANDLE, [[0, 0, 0], [2, 0, 2]]);
    const other = await placed(own, {drives: () => false, people: () => [{id: 'you', pos: [1, 0, 1]}]}, HANDLE,
        [[0, 0, 0], [2, 0, 2]]);
    const heard = [];
    let last = '';
    for (let i = 1; i < 40000; i++) {
        near = i > 8000;
        driver.creatures.update(0.05, i * 50);
        other.creatures.applyRemote(sent);
        other.creatures.update(0.05, i * 50);
        const [mine, theirs] = [driver, other].map((one) => one.creatures.list()[0].word);
        if (near && theirs && mine && theirs !== last) {
            heard.push([mine, theirs]);
        }
        last = theirs;
    }
    assert.ok(heard.length > 3, 'it spoke: ' + heard.length);
    assert.deepEqual(heard.filter(([mine, theirs]) => mine !== theirs), []);
    assert.equal(new Set(heard.map(([mine]) => mine)).size, 3, 'each of its words');
});
