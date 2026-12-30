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
 * Tests of people who look like one of the room's own figures (vrroomruntime_builtin/figure, and characters, personfade and the
 * room editor with them): there at once and filled when the model has come, an ordinary avatar when it does not come, eyes and
 * top where the room says, the head on whoever it looks at, the jaw with the words, walking when it moves, still for somebody
 * who asks for less movement; and the editor keeps a figure through every change of clothes.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/figure.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test, beforeEach} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;
let calm = false;
window.matchMedia = () => ({matches: calm, addEventListener: noop});
const pen = new Proxy({}, {get: (o, key) => (key === 'measureText' ? (text) => ({width: text.length * 8}) : noop), set: () => true});
const element = () => ({className: '', style: {}, dataset: {}, classList: {add: noop, remove: noop, contains: () => true,
    toggle: noop}, setAttribute: noop, append: noop, appendChild: noop, prepend: noop, addEventListener: noop,
    removeEventListener: noop, remove: noop, querySelector: () => null, querySelectorAll: () => [], replaceChildren: noop,
    contains: () => false, focus: noop, getContext: () => pen,
    getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600})});
globalThis.document = globalThis.document || {addEventListener: noop, removeEventListener: noop, hidden: false};
document.createElement = element;

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createFigure, figureOf, clearFigures} = await import('../../runtime/builtin/amd/src/figure.js');
const {createCharacters, crownOf, headOf} = await import('../../runtime/builtin/amd/src/characters.js');
const {fadePerson} = await import('../../runtime/builtin/amd/src/personfade.js');
const {createPeopleLayer, peopleOf} = await import('mod_vrroom/editor_people-lazy');
const {figuresFor, restsFor, setClothes, setFigure, setLookPart, setRest, setSize} = await import('mod_vrroom/editor_characters-lazy');

const BARKER = {name: 'barker', eye: 0.8, height: 0.9, seat: null, url: '/barker.glb'};
const WADER = {name: 'wader', eye: 1.9, height: 2.2, seat: 0.7, url: '/wader.glb'};

/** A figure's model: one skin on a few bones, "rest" that never moves the head, "walk" and "sit". */
const model = () => {
    const bones = Object.fromEntries(['hips', 'head', 'jaw', 'eyel', 'tail1'].map((name) => {
        const bone = new THREE.Bone();
        bone.name = name;
        return [name, bone];
    }));
    bones.hips.add(bones.head, bones.tail1);
    bones.head.position.y = 0.8;
    bones.head.add(bones.jaw, bones.eyel);
    const geometry = new THREE.BoxGeometry(0.3, 0.9, 0.3);
    const corners = geometry.attributes.position.count;
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(corners * 4).fill(0), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(corners).fill([1, 0, 0, 0]).flat(), 4));
    const skin = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial());
    const scene = new THREE.Group();
    scene.add(bones.hips, skin);
    skin.bind(new THREE.Skeleton(Object.values(bones)));
    scene.userData.vrroom = {pace: 1, jaw: 0.5, seat: 0.4, follow: [['tail1']]};
    const still = (name) => new THREE.AnimationClip(name, 1,
        [new THREE.QuaternionKeyframeTrack('head.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])]);
    return {scene: scene, animations: [still('rest'), still('walk'), still('sit'), still('hello')]};
};
/** Somebody 3.6 m tall and 1.6 m wide to the hips, 0.6 m deep, a small head on top; the feet at 0. */
const giant = () => {
    const made = model();
    const skin = made.scene.children.find((o) => o.isSkinnedMesh);
    const corners = [];
    [[1.6, 0, 2.4, 0.6], [0.5, 2.4, 3.6, 0.5]].forEach(([wide, low, high, deep]) => {
        const box = new THREE.BoxGeometry(wide, high - low, deep).toNonIndexed().attributes.position;
        for (let i = 0; i < box.count; i++) {
            corners.push(box.getX(i), box.getY(i) + (low + high) / 2, box.getZ(i));
        }
    });
    const n = corners.length / 3;
    skin.geometry = new THREE.BufferGeometry();
    skin.geometry.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3));
    skin.geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(n * 4).fill(0), 4));
    skin.geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Array(n).fill([1, 0, 0, 0]).flat(), 4));
    return made;
};
const reads = [];
const loader = {loadAsync: (url) => {
    reads.push(url);
    return url.includes('gone') ? Promise.reject(new Error('404')) : Promise.resolve(url.includes('chair')
        ? {scene: new THREE.Group(), animations: []} : url.includes('giant') ? giant() : model());
}};
const lib = {nameLines: (name) => ({lines: [name], size: 30}), labelOpacity: () => 1};
/** An ordinary avatar that notes what it is told. */
const plain = () => {
    const told = [];
    const avatar = {group: new THREE.Group(), told: told};
    ['setPose', 'setGround', 'setTalking', 'lookAt', 'sit', 'update', 'dispose', 'setLook', 'gesture'].forEach((name) => {
        avatar[name] = (...args) => told.push([name, ...args]);
    });
    return avatar;
};
const make = (def, more = {}) => createFigure(THREE, def, {model: lib, name: 'Fox', seed: 'fox', ordinary: plain, loader: loader,
    ...more});
/** A pose as characters.js gives it: the head at eye height, facing a yaw (degrees; 0 looks along +z). */
const poseAt = (x, eye, z, yaw = 0) => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw * Math.PI / 180 + Math.PI, 0, 'YXZ'));
    return {h: [x, eye, z, q.x, q.y, q.z, q.w], l: null, r: null};
};
const root = (figure) => figure.group.children.find((o) => o.name !== 'label');
const bone = (figure, name) => root(figure).getObjectByName(name);
const near = (a, b, by = 1e-6) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

beforeEach(() => {
    calm = false;
    clearFigures();
    reads.length = 0;
});

test('a figure is found by the name the room gives it, never by an address', () => {
    const room = {figures: [BARKER]};
    assert.equal(figureOf({figure: 'barker'}, room), BARKER);
    assert.equal(figureOf({figure: '/barker.glb'}, room), null);
    assert.equal(figureOf({figure: 'fox'}, room), null);
    assert.equal(figureOf({costume: 'suit'}, room), null);
    assert.equal(figureOf({figure: 'barker'}, {}), null);
});

test('it is there at once with its name, stands with its feet on the floor when its model comes, and faces its yaw', async() => {
    const figure = make(BARKER);
    figure.setPose(poseAt(2, 0.8 + 3, 1, 90), '3d');
    const label = figure.group.getObjectByName('label');
    assert.ok(label, 'the name is there before the model');
    near(label.position.y, 3 + 0.9 + 0.2);
    assert.equal(label.material.depthWrite, false, 'no empty rectangle round the name in glass behind it');
    assert.equal(root(figure), undefined);
    assert.equal(await figure.ready, true);
    assert.deepEqual(root(figure).position.toArray().map((v) => Math.round(v * 1e6) / 1e6), [2, 3, 1]);
    const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(root(figure).quaternion);
    near(ahead.x, 1);
});

test('two people of one figure read its model once and have bones of their own', async() => {
    const [one, two] = [make(BARKER), make(BARKER)];
    await Promise.all([one.ready, two.ready]);
    assert.deepEqual(reads, ['/barker.glb']);
    assert.notEqual(bone(one, 'head'), bone(two, 'head'));
    const skins = [one, two].map((f) => {
        let skin = null;
        f.group.traverse((o) => {
            skin = o.isSkinnedMesh ? o : skin;
        });
        return skin;
    });
    assert.equal(skins[0].geometry, skins[1].geometry);
    assert.equal(skins[0].skeleton.bones[1], bone(one, 'head'));
});

/** A figure's model with a lighter one to be seen from afar: a node "far", the same corners, fewer triangles. */
const lighter = (name = 'far') => {
    const made = model();
    const skin = made.scene.children.find((o) => o.isSkinnedMesh);
    const geometry = new THREE.BufferGeometry();
    Object.entries(skin.geometry.attributes).forEach(([key, value]) => geometry.setAttribute(key, value));
    geometry.setIndex([0, 1, 2]);
    const far = new THREE.SkinnedMesh(geometry, skin.material);
    far.name = name;
    far.userData.name = 'far';
    made.scene.add(far);
    far.bind(skin.skeleton);
    return made;
};
/** The triangles a camera at a distance along z would be given of a figure (as three.js asks before it draws). */
const seenFrom = (figure, camera, z) => {
    camera.position.set(0, 1, z);
    camera.updateMatrixWorld(true);
    figure.group.updateMatrixWorld(true);
    let triangles = 0;
    const visit = (o) => {
        if (!o.visible) {
            return;
        }
        if (o.isLOD && o.autoUpdate) {
            o.update(camera);
        }
        triangles += o.isSkinnedMesh ? o.geometry.index.count / 3 : 0;
        o.children.forEach(visit);
    };
    visit(figure.group);
    return triangles;
};
const farLoader = (name) => ({loadAsync: () => Promise.resolve(lighter(name))});

test('from afar the lighter mesh is drawn instead of the full one, by its own height and with slack; never both', async() => {
    const [full, light] = [12, 1];
    // The name as it is, and as the loader makes it when the mesh is called so as well.
    for (const name of ['far', 'far_1']) {
        clearFigures();
        const small = make(BARKER, {loader: farLoader(name)});
        const tall = make(WADER, {loader: farLoader(name)});
        await Promise.all([small.ready, tall.ready]);
        small.setPose(poseAt(0, BARKER.eye, 0), '3d');
        tall.setPose(poseAt(0, WADER.eye, 0), '3d');
        const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
        const small7 = 0.9 * 7;
        assert.equal(seenFrom(small, camera, 1), full);
        assert.equal(seenFrom(small, camera, small7 - 0.2), full);
        assert.equal(seenFrom(small, camera, small7 + 0.2), light);
        assert.equal(seenFrom(small, camera, small7 - 0.2), light, 'a small step back does not change it again');
        assert.equal(seenFrom(small, camera, 0.9 * 6 - 0.2), full);
        assert.equal(seenFrom(tall, camera, small7 + 0.2), full, 'somebody tall is seen from further off');
        assert.equal(seenFrom(tall, camera, 2.2 * 7 + 0.2), light);
        // A view that brings it nearer without going there (a cut scene's long lens).
        const lens = new THREE.PerspectiveCamera(15, 1, 0.1, 100);
        assert.equal(seenFrom(tall, lens, 2.2 * 7 + 0.2), full);
    }
});

test('both meshes hang on the same bones, and a click meets the full one', async() => {
    const figure = make(BARKER, {loader: farLoader('far')});
    await figure.ready;
    figure.setPose(poseAt(0, BARKER.eye, 0), '3d');
    const skins = [];
    figure.group.traverse((o) => o.isSkinnedMesh && skins.push(o));
    assert.equal(skins.length, 2);
    assert.equal(skins[0].skeleton === skins[1].skeleton, true);
    assert.equal(skins[0].skeleton.bones.includes(bone(figure, 'head')), true);
    clearFigures();
    const without = make(BARKER);
    await without.ready;
    without.setPose(poseAt(0, BARKER.eye, 0), '3d');
    const corners = (f) => Array.from(f.shape().geometry.attributes.position.array);
    assert.deepEqual(corners(figure), corners(without));
});

test('a figure without a lighter mesh is drawn as ever, however far', async() => {
    const figure = make(BARKER);
    await figure.ready;
    figure.setPose(poseAt(0, BARKER.eye, 0), '3d');
    const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 100);
    assert.deepEqual([1, 8, 80].map((z) => seenFrom(figure, camera, z)), [12, 12, 12]);
    let lods = 0;
    figure.group.traverse((o) => {
        lods += o.isLOD ? 1 : 0;
    });
    assert.equal(lods, 0);
});

test('the pictures on a figure stay sharp at a flat angle, on its lighter mesh too', async() => {
    const gltf = lighter();
    const [colours, relief] = [new THREE.Texture(), new THREE.Texture()];
    gltf.scene.traverse((o) => {
        if (o.isSkinnedMesh) {
            Object.assign(o.material, {map: colours, normalMap: relief});
        }
    });
    const versions = [colours.version, relief.version];
    const figure = make(BARKER, {loader: {loadAsync: () => Promise.resolve(gltf)}});
    await figure.ready;
    assert.deepEqual([colours.anisotropy, relief.anisotropy], [4, 4]);
    assert.deepEqual([colours.version, relief.version], versions, 'set before they go to the graphics card, not sent again');
    figure.dispose();
});

test('a model that does not come, or is no figure, leaves an ordinary avatar, told what the figure was told', async() => {
    for (const url of ['/gone.glb', '/chair.glb']) {
        let avatar = null;
        const came = [];
        const figure = make({...BARKER, url: url}, {ordinary: () => (avatar = plain()), onReady: (is) => came.push(is)});
        const pose = poseAt(0, 0.8, 0);
        figure.setGround(0);
        figure.setTalking(true);
        figure.setPose(pose, '3d');
        assert.equal(await figure.ready, false);
        assert.deepEqual(came, [false]);
        assert.equal(avatar.group.parent, figure.group);
        assert.deepEqual(avatar.told.filter(([name]) => name !== 'update'), [['setGround', 0], ['setTalking', true],
            ['setPose', pose, '3d']]);
        figure.gesture('wave');
        assert.equal(avatar.told.at(-1)[0], 'gesture');
        assert.equal(figure.eyes, null, 'a cut scene stands it at an avatar\'s height');
        figure.dispose();
        assert.equal(avatar.told.at(-1)[0], 'dispose');
    }
});

test('one taken away before its model comes stays away', async() => {
    const figure = make({...BARKER, url: '/gone.glb'}, {ordinary: () => assert.fail('no avatar for nobody')});
    figure.dispose();
    await figure.ready;
});

test('of the models nobody looks like any more the last eight are kept, the others leave the memory', async() => {
    const freed = [];
    const read = {loadAsync: async(url) => {
        const gltf = await loader.loadAsync(url);
        gltf.scene.traverse((o) => o.isSkinnedMesh && [o.geometry, o.material].forEach((x) => x.addEventListener('dispose',
            () => freed.push(url))));
        return gltf;
    }};
    const look = async(n) => {
        const figure = make({...BARKER, url: `/room${n}.glb`}, {loader: read});
        await figure.ready;
        return figure;
    };
    const stays = await look(0);
    for (let n = 1; n <= 10; n++) {
        (await look(n)).dispose();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(freed, ['/room1.glb', '/room1.glb', '/room2.glb', '/room2.glb']);
    // One come back to is not read again, unless it has left.
    reads.length = 0;
    (await look(3)).dispose();
    (await look(1)).dispose();
    assert.deepEqual(reads, ['/room1.glb']);
    assert.ok(!freed.includes('/room0.glb'), 'somebody still looks like it');
    stays.dispose();
    stays.dispose();
});

test('the head looks at somebody, to a neck\'s limit, and does not turn further frame after frame in a still movement', async() => {
    const figure = make(BARKER);
    figure.setPose(poseAt(0, 0.8, 0), '3d');
    await figure.ready;
    const aside = () => new THREE.Euler().setFromQuaternion(bone(figure, 'head').quaternion, 'YXZ');
    figure.lookAt([1, 0.8, 2]);
    for (let t = 0; t < 4000; t += 50) {
        figure.update(t);
    }
    near(aside().y, Math.atan2(1, 2), 0.01);
    figure.lookAt([2, 3, 0.1]);
    for (let t = 4000; t < 9000; t += 50) {
        figure.update(t);
    }
    near(aside().y, 0.96, 0.01);
    assert.ok(aside().x < -0.4, 'up at somebody taller');
});

test('the jaw opens with the words and shuts after them', async() => {
    const figure = make(BARKER);
    figure.setPose(poseAt(0, 0.8, 0), '3d');
    await figure.ready;
    const widest = (from) => {
        let most = 0;
        for (let t = from; t < from + 2000; t += 40) {
            figure.update(t);
            most = Math.max(most, 2 * Math.asin(bone(figure, 'jaw').quaternion.x));
        }
        return most;
    };
    near(widest(0), 0);
    figure.setTalking(true);
    assert.ok(widest(2000) > 0.2);
    figure.setTalking(false);
    near(widest(4000), 0);
    figure.setSpeaking(1);
    near(widest(6000), 0.5, 0.01);
});

test('for somebody who asks for less movement it neither blinks, swings, nods nor greets, and its mouth is open while it speaks', async() => {
    calm = true;
    const figure = make(BARKER);
    await figure.ready;
    figure.setTalking(true);
    figure.gesture('nod');
    for (let t = 0; t < 9000; t += 40) {
        figure.setPose(poseAt(0, 0.8, 0, t / 10), '3d');
        figure.update(t);
        assert.equal(bone(figure, 'eyel').scale.y, 1);
        near(bone(figure, 'tail1').quaternion.w, 1);
        near(2 * Math.asin(bone(figure, 'jaw').quaternion.x), 0.6 ** 0.6 * 0.5);
        near(bone(figure, 'head').quaternion.w, 1);
    }
    figure.setTalking(false);
    figure.update(9000);
    near(bone(figure, 'jaw').quaternion.x, 0);
});

test('a soft voice opens the mouth wide enough to see, silence shuts it, a loud one opens it all the way', async() => {
    const figure = make(BARKER);
    figure.setPose(poseAt(0, 0.8, 0), '3d');
    await figure.ready;
    const open = (level) => {
        figure.setSpeaking(level);
        figure.update(open.now += 16);
        return 2 * Math.asin(bone(figure, 'jaw').quaternion.x) / 0.5;
    };
    open.now = 0;
    near(open(0.2), 0.2 ** 0.6);
    near(open(1), 1);
    near(open(0), 0);
});

test('one that can sit sits with the seat of its movement on the seat; one that cannot stays standing', async() => {
    const wader = make(WADER);
    wader.sit({position: [0, 0.5, 0], yaw: 0});
    wader.setPose(poseAt(0, 0.5 + WADER.seat, 0), '3d');
    await wader.ready;
    near(root(wader).position.y, 0.5 - 0.4);
    const barker = make(BARKER);
    barker.sit({position: [0, 0.5, 0], yaw: 0});
    assert.equal(barker.isSeated(), false);
});

test('one with a resting movement of its own keeps it while it stands, talks and greets, and walks as ever', async() => {
    const giver = {loadAsync: async() => {
        const made = model();
        // Both arms up: here the hips turned right round, so that it can be told from the others.
        const held = [new THREE.QuaternionKeyframeTrack('hips.quaternion', [0, 1], [0, 1, 0, 0, 0, 1, 0, 0])];
        const free = [new THREE.QuaternionKeyframeTrack('hips.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])];
        made.animations = ['rest', 'walk', 'talk', 'hello', 'hold']
            .map((name) => new THREE.AnimationClip(name, 1, name === 'hold' ? held : free));
        return made;
    }};
    const holds = (figure) => Math.abs(bone(figure, 'hips').quaternion.y) > 0.99;
    const at = async(look) => {
        clearFigures();
        const figure = make(figureOf(look, {figures: [BARKER]}), {loader: giver});
        figure.setPose(poseAt(0, 0.8, 0));
        await figure.ready;
        let now = 0;
        const run = (ms) => {
            for (let i = 0; i < ms / 50; i++) {
                figure.update(now += 50);
            }
        };
        run(500);
        return {figure: figure, run: run, move: (metres) => {
            for (let i = 1; i <= 20; i++) {
                figure.setPose(poseAt(metres * i / 20, 0.8, 0));
                figure.update(now += 50);
            }
        }};
    };
    const {figure, run, move} = await at({figure: 'barker', rest: 'hold'});
    assert.ok(holds(figure), 'standing');
    figure.setTalking(true);
    run(500);
    assert.ok(holds(figure), 'talking');
    figure.setTalking(false);
    figure.gesture('wave');
    run(400);
    assert.ok(holds(figure), 'greeting');
    move(1);
    assert.equal(holds(figure), false, 'walking');
    run(1000);
    assert.ok(holds(figure), 'back at its place');
    assert.equal(holds((await at({figure: 'barker'})).figure), false, 'without one: as before');
    assert.equal(holds((await at({figure: 'barker', rest: 'kneel'})).figure), false, 'one the model has not: rest');
});

test('the editor offers the resting movements the figure names, and one that is chosen though it names it no more', () => {
    const def = {figures: [{...BARKER, rests: ['hold', 'lean']}, WADER]};
    assert.deepEqual(restsFor({look: {figure: 'barker'}}, def), ['hold', 'lean']);
    assert.deepEqual(restsFor({look: {figure: 'barker', rest: 'kneel'}}, def), ['hold', 'lean', 'kneel']);
    assert.deepEqual(restsFor({look: {figure: 'wader'}}, def), []);
    assert.deepEqual(restsFor({look: {rest: 'hold'}}, def), [], 'only a figure has one');
    const c = {look: {costume: 'suit', figure: 'barker'}};
    setRest(c, 'hold');
    setClothes(c, 'pilot');
    assert.deepEqual(c.look, {costume: 'pilot', figure: 'barker', rest: 'hold'});
    setFigure(c, 'wader');
    assert.equal('rest' in c.look, false, 'another figure, other movements');
    setRest(c, 'hold');
    setRest(c, '');
    assert.deepEqual(c.look, {costume: 'pilot', figure: 'wader'});
});

test('a person\'s size is kept with other clothes and another figure; a grown-up\'s is not stored', () => {
    const c = {look: {costume: 'suit', figure: 'barker'}};
    setSize(c, '70');
    setClothes(c, 'pilot');
    setFigure(c, '');
    assert.deepEqual(c.look, {costume: 'pilot', size: 0.7});
    setLookPart(c, 'hair', 'bob', {});
    assert.equal(c.look.size, 0.7);
    setSize(c, 20);
    assert.equal(c.look.size, 0.5);
    setSize(c, 100);
    assert.equal('size' in c.look, false);
});

test('what a figure cannot do does nothing; a wave is its greeting and a nod its head', async() => {
    const figure = make(BARKER);
    figure.setPose(poseAt(0, 0.8, 0), '3d');
    await figure.ready;
    assert.equal(figure.act('armhold', {}), 0);
    assert.equal(figure.actTravel(), 0);
    assert.equal(figure.gesture('shrug'), 0);
    assert.equal(figure.gesture('wave'), 1000);
    assert.equal(figure.gesture('nod'), 1100);
    assert.equal(figure.isPointing(), false);
    assert.ok(figure.gesture('point', {target: [1, 1, 1]}) > 0);
    assert.equal(figure.isPointing(), true);
    figure.stopPointing();
    assert.equal(figure.isPointing(), false);
    ['stopAct', 'stopMove', 'setMood', 'setFull', 'setAttention', 'setLook'].forEach((name) => figure[name](null));
});

test('a model that comes while its person fades in fades along, and is itself again at the end', async() => {
    const figure = make(BARKER);
    figure.setPose(poseAt(0, 0.8, 0), '3d');
    const fade = fadePerson(figure.group, true, 1);
    fade.step(0.5);
    await figure.ready;
    let skin = null;
    figure.group.traverse((o) => {
        skin = o.isSkinnedMesh ? o : skin;
    });
    const own = skin.material;
    fade.join();
    near(skin.material.opacity, 0.5);
    assert.equal(fade.step(0.6), true);
    assert.equal(skin.material, own);
});

test('eyes and top are the figure\'s, 0.9 m or 2.2 m, standing and seated; everybody else\'s as before', () => {
    near(headOf({at: [0, 1, 0], seated: false, figure: BARKER}), 1.8);
    near(crownOf({at: [0, 1, 0], seated: false, figure: BARKER}), 1.9);
    near(crownOf({at: [0, 0, 0], seated: false, figure: WADER}), 2.2);
    near(headOf({at: [0, 0.5, 0], seated: true, figure: WADER}), 1.2);
    near(headOf({at: [0, 0, 0], seated: false, figure: null}), 1.6);
    near(crownOf({at: [0, 0, 0], seated: false}), 1.8);
});

test('a room\'s person: a figure posed at its own height, beside a seat it cannot sit on; an avatar\'s height when it fails', async() => {
    const made = [];
    const setRoom = async(person, figures) => {
        const characters = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element(), stage: element(),
            position: () => [9, 0, 9], announce: noop, record: noop, isXr: () => false, onPosts: noop,
            loadModel: () => Promise.resolve({...lib, createAvatar: () => {
                made.push(plain());
                return made.at(-1);
            }})});
        THREE.GLTFLoader.prototype.loadAsync = loader.loadAsync;
        const group = new THREE.Group();
        characters.setRoom(group, {id: 'r', characters: [person], environment: {figures: figures,
            seats: [{name: 's1', position: [0, 0.5, 0], yaw: 0, approach: [0, 0, 1]}]}});
        for (let i = 0; i < 8; i++) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        return {avatar: characters.avatarOf('fox'), group: group};
    };
    const fox = {id: 'fox', name: 'Fox', look: {costume: 'suit', figure: 'barker'}, place: {spot: 'seat:s1'}};
    const {avatar} = await setRoom(fox, [BARKER]);
    assert.equal(made.length, 0);
    assert.deepEqual(root(avatar).position.toArray().map((v) => Math.round(v * 1e6) / 1e6), [0, 0, 1]);
    // Its file is gone: an ordinary avatar in the person's clothes, its eyes at an avatar's height.
    await setRoom(fox, [{...BARKER, url: '/gone.glb'}]);
    assert.equal(made.length, 1);
    assert.deepEqual(made[0].told.find(([name]) => name === 'setLook'), ['setLook', {costume: 'suit'}]);
    near(made[0].told.filter(([name]) => name === 'setPose').at(-1)[1].h[1], 1.6);
    // The room does not have it: the same, at once.
    await setRoom(fox, []);
    assert.equal(made.length, 2);
});

test('a figure walks its round at its own pace, bounded, and an avatar as before; its steps go with the way it makes', async() => {
    THREE.GLTFLoader.prototype.loadAsync = loader.loadAsync;
    const paced = {'/slow.glb': 0.42, '/stiller.glb': 0.05, '/fast.glb': 3};
    const walked = async(url) => {
        let actors = null;
        const lent = {loadAsync: async(from) => {
            const gltf = await loader.loadAsync(from);
            gltf.scene.userData.vrroom.pace = paced[from];
            return gltf;
        }};
        THREE.GLTFLoader.prototype.loadAsync = lent.loadAsync;
        const characters = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: element(), stage: element(),
            position: () => [20, 0, 20], announce: noop, record: noop, isXr: () => false, onPosts: noop, findPath: () => null,
            drives: () => true, people: () => [], publish: (list) => {
                actors = list;
            }, loadModel: () => Promise.resolve({...lib, createAvatar: plain})});
        characters.setRoom(new THREE.Group(), {id: 'r', characters: [{id: 'fox', name: 'Fox', look: url ? {figure: 'barker'} : {},
            place: {position: [0, 0, 0]}, routine: {kind: 'patrol', points: [[0, 0, 0], [40, 0, 0]], pause: 1}}],
        environment: {figures: [{...BARKER, url: url}]}});
        for (let i = 0; i < 8; i++) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        let now = 0;
        const go = (seconds) => {
            for (let i = 0; i < seconds * 10; i++) {
                characters.update(0.1, now += 100);
            }
            return actors[0][1];
        };
        const from = go(4);
        return (go(5) - from) / 5;
    };
    near(await walked('/slow.glb'), 0.42, 0.02);
    near(await walked('/stiller.glb'), 0.3, 0.02);
    near(await walked('/fast.glb'), 1.6, 0.05);
    near(await walked(''), 1.1, 0.05);
    THREE.GLTFLoader.prototype.loadAsync = loader.loadAsync;
});

test('a line in a cut scene stands over the head of the one who says it, however small or tall they are', async() => {
    const topOf = async(def, id) => {
        const made = [];
        const camera = new THREE.PerspectiveCamera(70, 800 / 600, 0.1, 100);
        camera.position.set(0, 1.6, 12);
        camera.updateMatrixWorld(true);
        const create = document.createElement;
        document.createElement = (...args) => {
            made.push(Object.assign(create(...args), {offsetWidth: 200, offsetHeight: 60}));
            return made.at(-1);
        };
        const characters = createCharacters(THREE, {camera: camera, canvas: element(), stage: element(),
            position: () => [9, 0, 9], announce: noop, record: noop, isXr: () => false, onPosts: noop,
            loadModel: () => Promise.resolve({...lib, createAvatar: plain})});
        THREE.GLTFLoader.prototype.loadAsync = loader.loadAsync;
        characters.setRoom(new THREE.Group(), {id: 'r', environment: {figures: [def]}, characters: [{id: 'fox', name: 'Fox',
            look: {figure: def.name}, place: {position: [3, 0, 0]}}]});
        characters.say('Fox', 'This way, please.', [0, 0, 0], id);
        characters.update(0.016, 16);
        document.createElement = create;
        const tops = made.map((one) => parseFloat(one.style.top)).filter(Number.isFinite);
        characters.dispose();
        return Math.min(...tops);
    };
    const usual = await topOf(BARKER, null);
    assert.ok(Number.isFinite(usual));
    assert.ok(await topOf(BARKER, 'fox') > usual + 20, 'a small one\'s stands lower');
    assert.ok(await topOf(WADER, 'fox') < usual - 5, 'a tall one\'s stands higher');
});

test('the editor draws a figure, says when its model does not come, and leaves the others alone', async() => {
    THREE.GLTFLoader.prototype.loadAsync = loader.loadAsync;
    const broken = [];
    const layer = createPeopleLayer(THREE, {loadModel: () => Promise.resolve({...lib, createAvatar: plain}),
        onBroken: (name, figure) => broken.push([name, figure])});
    const scene = {characters: [{id: 'a', name: 'Fox', look: {figure: 'barker'}, place: {position: [0, 0, 0]}},
        {id: 'b', name: 'Stone', look: {figure: 'lost'}, place: {position: [1, 0, 0]}},
        {id: 'c', name: 'Ann', look: {}, place: {position: [2, 0, 0]}}]};
    const figures = [BARKER, {...BARKER, name: 'lost', url: '/gone.glb'}];
    assert.deepEqual(peopleOf(scene, [], figures).map((p) => p.figure && p.figure.name), ['barker', 'lost', null]);
    await layer.sync(scene, [], figures);
    for (let i = 0; i < 8; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    assert.deepEqual(broken, [['Stone', 'lost']]);
    layer.dispose();
});

test('the editor keeps a figure through clothes and avatar parts, and takes it away only when asked', () => {
    const c = {look: {costume: 'suit', figure: 'barker'}};
    setClothes(c, 'pilot');
    assert.deepEqual(c.look, {costume: 'pilot', figure: 'barker'});
    setLookPart(c, 'hair', 'bun', {hair: 'none'});
    assert.equal(c.look.figure, 'barker');
    assert.equal(c.look.avatar.hair, 'bun');
    setClothes(c, 'suit');
    assert.equal(c.look.figure, 'barker');
    setFigure(c, 'wader');
    assert.equal(c.look.figure, 'wader');
    setFigure(c, '');
    assert.equal('figure' in c.look, false);
    assert.equal(c.look.avatar.outfit, 'suit', 'the clothes stay');
});

test('a person\'s figures to choose from: the room\'s, and their own when the room has it no more', () => {
    const def = {figures: [BARKER, WADER]};
    assert.deepEqual(figuresFor({look: {}}, def), {names: ['barker', 'wader'], gone: false});
    assert.deepEqual(figuresFor({look: {figure: 'fox'}}, def), {names: ['barker', 'wader', 'fox'], gone: true});
    assert.deepEqual(figuresFor({look: {figure: 'fox'}}, null), {names: ['fox'], gone: true});
    assert.deepEqual(figuresFor({}, null), {names: [], gone: false});
});

/**
 * A room with one giant (yaw degrees) at the origin and a camera 3 m before it at 1.6 m.
 *
 * @param {number} yaw
 * @param {Object} [env] More of what the characters are given.
 * @returns {Promise<Object>} {characters, camera, talks (ids), to(x, y): the view's point where a point of the room is, group}
 */
const giantRoom = async(yaw, env = {}) => {
    const talks = [];
    const camera = new THREE.PerspectiveCamera(70, 4 / 3, 0.05, 100);
    camera.position.set(0, 1.6, 3);
    camera.updateMatrixWorld(true);
    const characters = createCharacters(THREE, {camera: camera, canvas: element(), stage: element(), position: () => [0, 0, 3],
        announce: noop, record: noop, isXr: () => false, onPosts: noop, onTalk: (id, on) => talks.push([id, on]),
        loadModel: () => Promise.resolve({...lib, createAvatar: plain}), ...env});
    THREE.GLTFLoader.prototype.loadAsync = loader.loadAsync;
    const group = new THREE.Group();
    characters.setRoom(group, {id: 'r', characters: [{id: 'bo', name: 'Bo', look: {figure: 'giant'},
        place: {position: [0, 0, 0], yaw: yaw},
        dialogue: {start: 'a', lines: {a: {text: 'Hm?', replies: [{text: 'Hello', end: 'Bye'}]}}}}],
        environment: {figures: [{name: 'giant', eye: 3.4, height: 3.6, seat: null, url: '/giant.glb'}]}});
    for (let i = 0; i < 8; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    characters.update(0.05, 50);
    return {characters: characters, camera: camera, talks: talks, group: group,
        to: (x, y, z = 0) => new THREE.Vector3(x, y, z).project(camera)};
};

test('a click anywhere on somebody 1.6 m wide is one on them, and one beside them is not', async() => {
    for (const [yaw, x, y, meets] of [[0, 0.7, 1.2, true], [0, -0.7, 0.4, true], [0, 0, 3.3, true], [0, 0.95, 1.2, false],
        [0, 0.7, 3, false], [90, 0.7, 1.2, false], [90, 0.25, 1.2, true]]) {
        const room = await giantRoom(yaw);
        assert.equal(!!room.characters.click(room.to(x, y)), meets, `turned ${yaw}, at ${x}, ${y}`);
        assert.equal(room.talks.length > 0, meets);
    }
});

test('a headset\'s ray meets all of somebody 1.6 m wide, and only them', async() => {
    const {characters} = await giantRoom(0);
    const targets = characters.rayTargets();
    assert.equal(targets.length, 1);
    const meets = (x, y) => new THREE.Raycaster(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1))
        .intersectObjects(targets, false).length > 0;
    assert.deepEqual([meets(0.75, 1), meets(-0.75, 2), meets(0, 3.4), meets(0.9, 1), meets(0.7, 3)],
        [true, true, true, false, false]);
    const ray = new THREE.Ray(new THREE.Vector3(0.7, 1, 3), new THREE.Vector3(0, 0, -1));
    assert.ok(characters.distanceAlong(ray) < 3.1, 'whoever stands behind them is not picked there');
});

test('a talk with somebody much taller waits for the view to have looked up to them', async() => {
    let turning = false;
    const asked = [];
    const room = await giantRoom(0, {lookUp: (at) => {
        asked.push(at);
        turning = true;
        return true;
    }, turning: () => turning, walking: () => false, lookBack: () => asked.push('back')});
    room.characters.click(room.to(0, 1.2));
    assert.deepEqual(asked, [[0, 3.4, 0]]);
    assert.equal(room.characters.isAsking(), false, 'the words would slide under the mouse');
    room.characters.update(0.05, 100);
    assert.equal(room.characters.isAsking(), false);
    turning = false;
    room.characters.update(0.05, 150);
    assert.equal(room.characters.isAsking(), true);
    room.characters.close();
    assert.equal(asked.at(-1), 'back');
});

test('a visitor who walks up to somebody much taller stops further off, so that their face is in the picture', async() => {
    const stops = [];
    let feet = [0, 0, 12];
    const room = await giantRoom(0, {position: () => feet, findPath: (from, to) => ({points: [from, to]}), canStand: () => true,
        walkTo: (to) => stops.push(to), walking: () => true, turning: () => false});
    room.characters.click(room.to(0, 1.2));
    assert.equal(stops.length, 1);
    const off = Math.hypot(stops[0][0], stops[0][2]);
    // The eyes are 3.4 m up, the visitor's 1.6: 30 degrees or so, not 47 as from 1.7 m.
    assert.ok(off > 2.7 && off < 3.6, `${off} m`);
    feet = [0, 0, 3];
});

test('a bubble keeps off the head of somebody who carries it far in front of their feet', async() => {
    // Turned to the right, the head 1.2 m before the feet; one who carries it above them for comparison.
    const boxes = [];
    for (const before of [0, -1.2]) {
        const room = await giantRoom(90);
        let head = null;
        room.group.traverse((o) => {
            head = o.name === 'head' ? o : head;
        });
        // The model faces -z.
        head.position.z = before;
        room.group.updateMatrixWorld(true);
        const where = head.getWorldPosition(new THREE.Vector3());
        room.characters.click(room.to(0, 1.2));
        room.characters.update(0.001, 51);
        const seen = where.clone().setY(3.4).project(room.camera);
        const x = (seen.x + 1) / 2 * 800;
        const {bubble, head: spoken} = room.characters.speaking();
        const at = parseFloat(bubble.style.left);
        assert.ok(Math.abs(at - x) < 80, `the head is seen at ${x}, the bubble stands over ${at}`);
        assert.ok(Math.hypot(spoken[0] - where.x, spoken[2] - where.z) < 0.05, `in a headset too: ${spoken}`);
        boxes.push(at);
    }
    assert.ok(Math.abs(boxes[0] - boxes[1]) > 50, `${boxes}`);
});

test('a model with a point far too high or nowhere takes no more than the shape of the tallest figure', async() => {
    for (const y of [20000, Infinity, NaN]) {
        const odd = giant();
        odd.scene.children.find((o) => o.isSkinnedMesh).geometry.attributes.position.setY(0, y);
        const figure = make({...WADER, name: 'odd', url: `/odd${y}.glb`}, {loader: {loadAsync: () => Promise.resolve(odd)}});
        await figure.ready;
        figure.setPose(poseAt(0, 1.9, 0));
        const corners = figure.shape().geometry.attributes.position.count;
        assert.ok(corners > 0 && corners <= 36 * 60, `${y}: ${corners} corners`);
        figure.dispose();
    }
});
