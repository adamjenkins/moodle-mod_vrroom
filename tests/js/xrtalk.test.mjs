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
 * Tests of talking with a room's people in a headset (vrroomruntime_builtin/xrtalk, xrcard; characters' rayTargets(),
 * selectRay(), speaking()): the panel says what the bubble says, and its replies are the bubble's.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrtalk.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element, page} from './support/page.mjs';

const noop = () => undefined;
const drawn = [];
const context = new Proxy({}, {get: (target, key) => (key === 'measureText' ? (text) => ({width: text.length * 16})
    : key === 'fillText' ? (text) => drawn.push(text) : target[key] || noop), set: () => true});
const make = document.createElement;
document.createElement = (tag) => (tag === 'canvas' ? {getContext: () => context, width: 0, height: 0} : make(tag));
document.documentElement = {getAttribute: () => 'ltr'};
window.getComputedStyle = () => ({backgroundColor: '#fff', color: '#111', borderTopColor: '#ccc'});

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createCharacters} = await import('../../runtime/builtin/amd/src/characters.js');
const {openWhenReady} = await import('../../runtime/builtin/amd/src/xrpanel.js');
const {createXrTalk, placeTalk} = await import('../../runtime/builtin/amd/src/xrtalk.js');
const {createXrInput} = await import('../../runtime/builtin/amd/src/xrinput.js');

const LONG = Array.from({length: 120}, (one, i) => 'word' + i).join(' ');
const LINES = {hello: {text: 'Good morning.', replies: [{text: 'Good morning!', next: 'more'}, {text: 'Bye.', end: 'Left'}]},
    more: {text: LONG, replies: [{text: 'I see.', end: 'Heard'}]}};
const person = (id, position, more = {}) => ({id: id, name: id, place: {position: position, yaw: 0},
    dialogue: {start: 'hello', lines: LINES}, ...more});

/**
 * A room with people, and a visitor with a headset on.
 *
 * @param {Object[]} people
 * @param {Object} [more] More of the characters' env.
 * @returns {Promise<Object>}
 */
const room = async(people, more = {}) => {
    page.reset();
    const camera = new THREE.PerspectiveCamera();
    const head = (x, z) => {
        camera.position.set(x, 1.6, z);
        camera.updateMatrixWorld(true);
    };
    head(0, 0);
    const recorded = [];
    const r = {talk: null};
    const xr = {on: true};
    const avatar = () => ({group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop,
        gesture: noop, stopPointing: noop, isPointing: () => false});
    const stage = element();
    const c = createCharacters(THREE, {camera: camera, canvas: element('canvas'), stage: stage, announce: noop,
        position: () => [camera.position.x, 0, camera.position.z], record: (id) => recorded.push(id), isXr: () => xr.on,
        captionWaits: () => !!r.talk && !!r.talk.hidesPassing && r.talk.hidesPassing(),
        facts: () => ({objectives: {}, objective: () => false}), loadModel: () => Promise.resolve({createAvatar: avatar}),
        loadBrain: () => assert.fail('no AI where nobody can type'), ...more});
    const root = new THREE.Group();
    c.setRoom(root, {id: 'r', zones: [], interactables: [], characters: people});
    await new Promise((resolve) => setTimeout(resolve, 0));
    const world = new THREE.Group();
    const wear = () => createXrTalk(THREE, {parent: world, camera: camera, floor: () => 0, talk: () => c.speaking(),
        passing: () => c.passing(), clear: () => true, reducedMotion: () => false});
    const api = {c, root, world, xr, wear, recorded, head, talk: wear(), now: 1e6, bubble: stage.querySelector('.vrroom-npc-bubble'),
        run: (seconds) => {
            for (let i = 0; i < seconds * 30; i++) {
                api.now += 1000 / 30;
                c.update(1 / 30, api.now);
                api.talk.update(1 / 30);
            }
        },
        // What the ray from the eyes toward a point meets first.
        point: (at) => new THREE.Raycaster(camera.position.clone(), new THREE.Vector3(...at).sub(camera.position).normalize())
            .intersectObjects(c.rayTargets().concat(api.talk.getTargets()), true).map((hit) => hit.object)[0] || null,
        press: (action) => {
            const target = api.talk.getTargets().find((mesh) => mesh.userData.vrroomPanelAction === action);
            assert.ok(target, action + ' among ' + api.actions());
            assert.ok(api.talk.select(target));
            api.run(0.2);
        },
        actions: () => api.talk.getTargets().map((mesh) => mesh.userData.vrroomPanelAction).filter((action) => action !== 'panel')};
    r.talk = api.talk;
    return api;
};

test('A ray meets the nearer of two people, and nobody out of earshot', async() => {
    const r = await room([person('anna', [0, 0, -2]), person('bob', [0, 0, -3.5]), person('far', [6, 0, 0])]);
    assert.equal(r.c.rayTargets().length, 2);
    assert.ok(r.c.selectRay(r.point([0, 1.2, -2])));
    r.run(0.2);
    assert.deepEqual(r.recorded, ['anna']);
    assert.equal(r.point([6, 1.2, 0]), null);
    assert.equal(r.c.selectRay(null), false);
});

test('The panel says what the bubble says; its replies are the bubble\'s, a long line has pages, and an ending closes it', async() => {
    const r = await room([person('anna', [0, 0, -2])]);
    r.c.selectRay(r.point([0, 1.2, -2]));
    drawn.length = 0;
    r.run(0.2);
    assert.ok(['anna', 'Good morning.', 'Good morning!', 'Bye.'].every((text) => drawn.includes(text)), drawn.join(' | '));
    assert.deepEqual(r.actions(), ['close', 'choice:0', 'choice:1']);
    r.press('choice:0');
    assert.deepEqual(r.actions(), ['close', 'next']);
    for (let i = 0; i < 9 && r.actions().includes('next'); i++) {
        r.press('next');
    }
    assert.ok(drawn.join(' ').includes('word119'), 'the whole line can be read');
    r.press('choice:0');
    assert.equal(r.talk.isOpen(), false);
    assert.equal(r.c.speaking(), null);
    assert.deepEqual(r.recorded, ['anna', 'anna-Heard']);
});

test('A talk with the AI that goes on as the headset is put on shows there how many goals are met, and the room\'s hint', async() => {
    const turn = {text: 'Good morning.', goals: {met: 2, total: 5}, hint: 'Ask what it costs.'};
    const r = await room([person('anna', [0, 0, -2], {brain: {name: 'ai', module: 'ai/source', config: {}}})],
        {loadBrain: () => Promise.resolve({createSource: () => ({start: () => Promise.resolve(turn), say: noop})})});
    r.xr.on = false;
    r.c.selectRay(r.point([0, 1.2, -2]));
    await new Promise((resolve) => setTimeout(resolve, 5));
    r.xr.on = true;
    drawn.length = 0;
    r.run(0.2);
    const {said} = r.talk.state();
    // The strings are not loaded here: the plain fallbacks.
    assert.deepEqual([said.text, said.goals, said.hint], ['Good morning.', '2 / 5', 'Ask what it costs.']);
    assert.ok(['2 / 5', 'Ask what it costs.'].every((text) => drawn.includes(text)), drawn.join(' | '));
});

test('The cross, and walking away with the headset\'s own steps, end the talk', async() => {
    const r = await room([person('anna', [0, 0, -2])]);
    r.c.selectRay(r.point([0, 1.2, -2]));
    r.run(0.2);
    r.press('close');
    assert.equal(r.talk.isOpen(), false);
    r.c.selectRay(r.point([0, 1.2, -2]));
    r.run(0.2);
    assert.ok(r.talk.isOpen());
    r.head(0, 6);
    r.run(0.3);
    assert.equal(r.talk.isOpen(), false);
});

test('A headset taken off in a talk: it goes on in the bubble; put on again, on the panel', async() => {
    const r = await room([person('anna', [0, 0, -2])]);
    r.c.selectRay(r.point([0, 1.2, -2]));
    r.run(0.2);
    r.press('choice:0');
    r.talk.dispose();
    assert.equal(r.world.children.length, 0);
    assert.ok(!r.bubble.classList.contains('d-none'));
    r.talk = r.wear();
    r.run(0.2);
    assert.deepEqual(r.actions(), ['close', 'next']);
});

test('Somebody a rule has hidden is no aim for the ray, and cannot be talked to; shown again, they are', async() => {
    const r = await room([person('anna', [0, 0, -2]), person('bob', [0, 0, -3.5])]);
    const [anna] = r.c.rayTargets();
    r.c.setState(new Set(['anna']), {});
    r.run(0.1);
    assert.equal(r.c.rayTargets().length, 1, 'only Bob is there');
    // The ray had met her in the frame before.
    assert.equal(r.c.selectRay(anna), false);
    r.run(0.2);
    assert.deepEqual([r.recorded, r.talk.isOpen()], [[], false]);
    assert.ok(r.c.selectRay(r.point([0, 1.2, -2])), 'Bob, who stands behind her');
    r.run(0.2);
    assert.deepEqual(r.recorded, ['bob']);
    r.c.setState(new Set([]), {});
    assert.equal(r.c.rayTargets().length, 2);
});

test('What the ray meets is no part of the room: a seat behind somebody is still found by a click, also when they have gone', async() => {
    const r = await room([person('anna', [0, 0, -2])]);
    assert.ok(r.point([0, 1.2, -2]), 'the ray meets her');
    const click = new THREE.Raycaster(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(0, -0.4, -2).normalize());
    assert.deepEqual(click.intersectObject(r.root, true).map((hit) => hit.object.name), []);
});

test('Somebody who is hidden in the middle of a talk takes the panel with them', async() => {
    const r = await room([person('anna', [0, 0, -2])]);
    r.c.selectRay(r.point([0, 1.2, -2]));
    r.run(0.2);
    assert.ok(r.talk.isOpen());
    r.c.setState(new Set(['anna']), {});
    r.run(0.2);
    assert.equal(r.talk.isOpen(), false);
    assert.equal(r.c.speaking(), null);
});

test('An AI person talks by the script there', async() => {
    const r = await room([person('anna', [0, 0, -2], {brain: {module: 'vrroomcharacter_ai/brain'}})]);
    r.c.selectRay(r.point([0, 1.2, -2]));
    r.run(0.2);
    assert.deepEqual(r.actions(), ['close', 'choice:0', 'choice:1']);
});

test('What the room says is a strip in the view for its time, before a line in passing', async() => {
    const r = await room([person('anna', [0, 0, -2])]);
    r.talk.say('This is locked.', 1);
    r.run(0.2);
    assert.equal(r.talk.state().passing, 'This is locked.');
    assert.ok(drawn.includes('This is locked.'));
    r.run(1.2);
    assert.equal(r.talk.state().passing, '');
    // Left to itself: as long as it takes to read.
    r.talk.say('Ms Okada: Look at the screen, everyone. This man changed how we build things.');
    r.run(3.8);
    assert.ok(r.talk.state().passing, 'still there after 3.8 s');
    r.run(12);
    assert.equal(r.talk.state().passing, '');
    // The next line stands under the first until that has been read; a third waits; the same one twice is said once.
    r.talk.say('One.', 2, {story: true});
    r.run(1);
    r.talk.say('Two.', 2, {story: true});
    r.talk.say('Two.', 2, {story: true});
    r.talk.say('Three.', 2, {story: true});
    r.run(0.5);
    assert.equal(r.talk.state().passing, 'One.\nTwo.');
    r.run(1);
    assert.equal(r.talk.state().passing, 'Two.\nThree.');
    // What answers the visitor does not wait.
    r.talk.say('This is locked.', 1);
    r.run(0.2);
    assert.equal(r.talk.state().passing, 'Two.\nThis is locked.');
    r.run(6);
    assert.equal(r.talk.state().passing, '');
    // One that is spoken stays until the voice has ended.
    let speaks = true;
    r.talk.say('Sit down.', 1, {story: true, holds: () => speaks});
    r.run(3);
    assert.equal(r.talk.state().passing, 'Sit down.');
    speaks = false;
    r.run(0.3);
    assert.equal(r.talk.state().passing, '');
});

test('A question chosen before the panels are there opens when they are, the last one chosen; none in the page; a failure is said', async() => {
    let made = null;
    let ready = null;
    let there = true;
    const opened = [];
    const failed = [];
    const open = openWhenReady({panels: () => made, make: () => new Promise((resolve) => {
        ready = resolve;
    }), wanted: () => there, failed: () => failed.push('said')});
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    open((panel) => opened.push(panel + ' first'));
    open((panel) => opened.push(panel + ' second'));
    ready('panel');
    await settle();
    assert.deepEqual([opened, failed], [['panel second'], []]);
    open((panel) => opened.push(panel + ' off'));
    there = false;
    ready('panel');
    await settle();
    assert.equal(opened.length, 1, 'the headset is off');
    there = true;
    open(() => opened.push('never'));
    ready(null);
    await settle();
    assert.deepEqual([opened.length, failed], [1, ['said']]);
    made = 'panel';
    open((panel) => opened.push(panel + ' at once'));
    assert.equal(opened[1], 'panel at once');
});

const SIZE = {width: 0.6, height: 0.5};
const EYE = [0, 1.6, 0];
const at = (more) => ({eye: EYE, yaw: 0, floor: 0, unasked: false, ...more});
/** How far a panel's nearer edge stands from the head, seen from the eyes (radians), and how far away it is (m). */
const seen = (put, head, scale = 1) => {
    const [a, b] = [Math.atan2(put[0], -put[2]), Math.atan2(head[0], -head[2])];
    const far = Math.hypot(put[0], put[2]);
    return {gap: Math.abs(a - b) - Math.atan2(SIZE.width / 2 * scale, far) - Math.atan2(0.15, Math.hypot(head[0], head[2])), far: far, right: a > b};
};

test('The panel stands beside the head, never over the face, out of the visitor\'s face and not too far to read', () => {
    [[0, 1.5, -0.6], [0, 1.5, -1.2], [1, 1.2, -2], [0, 1.6, -4.4], [2, 1.5, 0.5]].forEach((head) => {
        const put = placeTalk(at({head: head}), SIZE);
        const {gap, far, right} = seen(put.at, head, put.scale);
        assert.ok(gap > 0 && far >= 1.8 - 1e-9 && far <= 2.4 + 1e-9, `${head}: gap ${gap}, ${far} m`);
        assert.ok(Math.abs(put.scale * SIZE.width / far - SIZE.width / 2.4) < 1e-9, 'as wide in the view from near as from far');
        assert.ok(right || head[2] > 0, 'on the right when there is room');
    });
});

test('The letters of a talk and of a line in passing are between 1.15 and 1.4 degrees high in the view', async() => {
    const r = await room([person('anna', [0, 0, -4])]);
    r.c.selectRay(r.point([0, 1.2, -4]));
    r.talk.say('This is locked.', 5);
    r.run(0.2);
    const letters = (name, width) => {
        const card = r.world.children.find((group) => group.name === name);
        const {parameters} = card.children[0].geometry;
        return 34 * parameters.width / width * card.scale.x / card.position.distanceTo(new THREE.Vector3(...EYE)) * 180 / Math.PI;
    };
    [letters('vrroom-xr-talk', 640), letters('vrroom-xr-passing', 760)].forEach((high) => {
        assert.ok(high >= 1.15 && high <= 1.4, String(high));
    });
});

test('A wall on the right: on the left; walls on both sides: near; and it stays on its side', () => {
    const head = [0, 1.5, -2];
    const left = placeTalk(at({head: head}), SIZE, (from, to) => to[0] < 0);
    assert.equal(left.side, -1);
    assert.ok(left.at[0] < 0);
    assert.equal(placeTalk(at({head: head}), SIZE, () => true, -1).side, -1);
    assert.ok(Math.abs(seen(placeTalk(at({head: head}), SIZE, () => false).at, head).far - 0.8) < 1e-9);
});

test('Somebody behind the visitor who says a line unasked is read at the edge of the view; a tall panel stays off the floor', () => {
    const put = placeTalk(at({head: [1, 1.6, 3], unasked: true}), SIZE);
    assert.ok(put.at[2] < 0 && put.at[0] > 0, String(put.at));
    const tall = placeTalk(at({eye: [0, 1, 0], head: [0, 1, -2]}), {width: 0.6, height: 1.4});
    assert.ok(tall.scale > 0.5 && tall.at[1] - 0.7 * tall.scale >= 0.35 - 1e-9, JSON.stringify(tall));
});

test('The reply a ray points at is lit up, that one only, and not once the ray has gone', async() => {
    const r = await room([person('anna', [0, 0, -2])]);
    r.c.selectRay(r.point([0, 1.2, -2]));
    r.run(0.2);
    const button = (action) => r.talk.getTargets().find((mesh) => mesh.userData.vrroomPanelAction === action);
    const lit = () => {
        const found = [];
        r.world.traverse((mesh) => mesh.visible && mesh.userData.vrroomPanelLit && found.push(mesh.userData.vrroomPanelLit));
        return found;
    };
    const aim = (...meshes) => r.talk.point && r.talk.point(meshes);
    assert.deepEqual(lit(), []);
    aim(button('choice:1'));
    assert.deepEqual(lit(), ['choice:1']);
    assert.ok(!r.talk.getTargets().some((mesh) => mesh.userData.vrroomPanelLit), 'the light itself is no aim');
    aim(button('choice:0'), new THREE.Object3D());
    assert.deepEqual(lit(), ['choice:0']);
    aim(button('panel'));
    assert.deepEqual(lit(), [], 'the text is not to be pressed');
    aim(button('choice:0'));
    r.press('choice:0');
    assert.deepEqual(lit(), [], 'nothing of the last line stays lit');
});

/**
 * A hand of a visitor in a headset among people, with the real ray (xrinput.js).
 *
 * @param {Object} r room()
 * @param {Object[]} [things] What else can be pointed at.
 * @param {Object} [more] More of the ray's options.
 * @returns {Object} {aim(point) (what it points at now), pull(), dispose()}
 */
const hand = (r, things = [], more = {}) => {
    const controllers = [new THREE.Group(), new THREE.Group()];
    let pointed = [];
    const input = createXrInput(THREE, {xr: {getController: (i) => controllers[i], getControllerGrip: () => new THREE.Group(),
        getHand: () => new THREE.Group(), getCamera: () => new THREE.PerspectiveCamera()}}, new THREE.Group(), {
        getTargets: () => r.c.rayTargets().concat(r.talk.getTargets(), things), getBlockers: () => [], teleportAllowed: () => false,
        onSelect: (object) => r.talk.select(object) || r.c.selectRay(object), onPoint: (objects) => {
            pointed = objects;
            if (r.c.point) {
                r.c.point(objects);
            }
        }, ...more});
    controllers[0].position.set(0, 1.2, 0);
    controllers[0].dispatchEvent({type: 'connected', data: {targetRayMode: 'tracked-pointer', handedness: 'right'}});
    return {aim: (point) => {
        // (lookAt() of a thing that is no camera turns its +z there; the ray is its -z.)
        controllers[0].lookAt(new THREE.Vector3(0, 2.4, 0).sub(new THREE.Vector3(...point)));
        input.update(1 / 72);
        return pointed[0] || null;
    }, pull: () => controllers[0].dispatchEvent({type: 'select'}), dispose: () => input.dispose()};
};

test('bug: the ray takes whom it is held at, not somebody nearer whom it only brushes', async() => {
    // Leonardo sits between the visitor and Kuba, a metre from him, a little to the right.
    const people = [person('leonardo', [0.25, 0, -1.2]), person('kuba', [0, 0, -2.2])];
    const talkedTo = async(point, who = people) => {
        const r = await room(who);
        const right = hand(r);
        right.aim(point);
        right.pull();
        r.run(0.2);
        right.dispose();
        return r.recorded;
    };
    assert.deepEqual(await talkedTo([0, 1.2, -2.2]), ['kuba']);
    assert.deepEqual(await talkedTo([0.25, 1.2, -1.2]), ['leonardo']);
    assert.deepEqual(await talkedTo([0.12, 1.2, -1.2]), ['leonardo'], 'met himself, though Kuba stands behind');
    assert.deepEqual(await talkedTo([0, 1.2, -1.2], [people[0]]), ['leonardo'], 'beside him, and nobody else there');
    assert.deepEqual(await talkedTo([-1, 1.2, -1.2]), []);
});

test('The name of the one the trigger would talk to is bigger, theirs only, and not once the ray has gone', async() => {
    const names = [];
    const avatar = () => {
        const group = new THREE.Group();
        const label = new THREE.Object3D();
        label.name = 'label';
        group.add(label);
        names.push(label);
        return {group: group, setPose: noop, update: noop, setTalking: noop, lookAt: noop, dispose: noop, gesture: noop,
            stopPointing: noop, isPointing: () => false};
    };
    const r = await room([person('leonardo', [0.25, 0, -1.2]), person('kuba', [0, 0, -2.2])],
        {loadModel: () => Promise.resolve({createAvatar: avatar})});
    const right = hand(r);
    const sizes = () => names.map((label) => label.scale.x > 1.1);
    right.aim([0, 1.2, -2.2]);
    assert.deepEqual(sizes(), [false, true]);
    const once = names[1].scale.x;
    right.aim([0, 1.2, -2.2]);
    assert.equal(names[1].scale.x, once, 'it does not go on growing');
    right.aim([0.25, 1.2, -1.2]);
    assert.deepEqual(sizes(), [true, false]);
    // The avatar has given it another size meanwhile (names grow with the distance): that one stays.
    names[0].scale.set(1.05, 1.05, 1);
    right.aim([-1, 1.2, -1.2]);
    assert.deepEqual(names.map((label) => label.scale.x), [1.05, 1]);
    right.dispose();
});

test('bug: a reply on the panel is taken though the ray brushes somebody who sits before it; not through themselves', async() => {
    // Kuba's panel is open, and the hand is held at its second reply.
    const held = async(...others) => {
        const r = await room([person('kuba', [0, 0, -2]), ...others]);
        const right = hand(r);
        r.c.selectRay(r.c.rayTargets()[0]);
        r.run(0.2);
        const reply = r.talk.getTargets().find((mesh) => mesh.userData.vrroomPanelAction === 'choice:1');
        const at = reply.getWorldPosition(new THREE.Vector3());
        return {r, right, reply, at, met: right.aim(at.toArray())};
    };
    const {at} = await held();
    // Leonardo half way to it, so far beside the line.
    const l = Math.hypot(at.x, at.z);
    const leonardo = (off) => person('leonardo', [at.x / 2 - at.z / l * off, 0, at.z / 2 + at.x / l * off]);
    assert.equal((await held(leonardo(0.05))).met.name, 'vrroom-raybody', 'he himself is before it');
    const {r, right, reply, met} = await held(leonardo(0.24));
    right.pull();
    r.run(0.2);
    assert.deepEqual(r.recorded, ['kuba', 'kuba-Left']);
    assert.equal(met, reply);
    assert.equal(r.talk.isOpen(), false, 'the reply ended the talk');
});

test('bug: a door or a thing the ray really meets goes before somebody it only brushes, a piece of scenery and the wall do not', async() => {
    const met = async(off, usable, blocks = false, walled = false) => {
        const r = await room([person('leonardo', [off, 0, -1.5])]);
        const thing = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 0.1), new THREE.MeshBasicMaterial());
        thing.position.set(0, 1, -3);
        thing.updateMatrixWorld(true);
        const wall = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 0.1), new THREE.MeshBasicMaterial());
        wall.position.set(0, 1, -2.4);
        wall.updateMatrixWorld(true);
        let taken = null;
        const right = hand(r, blocks ? [] : [thing], {usable: (object) => usable && object === thing,
            getBlockers: () => (blocks ? [thing] : []).concat(walled ? [wall] : []), onSelect: (object) => {
                taken = object;
            }});
        const shown = right.aim([0, 1.2, -3]);
        right.pull();
        right.dispose();
        assert.equal(shown, taken, 'the dot is on what the trigger takes');
        return taken === thing ? 'thing' : taken.name;
    };
    assert.equal(await met(0.24, true), 'thing');
    assert.equal(await met(0.05, true), 'vrroom-raybody', 'he himself is before it');
    assert.equal(await met(0.24, false), 'vrroom-raybody', 'scenery');
    assert.equal(await met(0.24, true, true), 'vrroom-raybody', 'the room itself');
    assert.equal(await met(0.24, true, false, true), 'vrroom-raybody', 'a thing behind the wall');
});

test('Two people say a line while the room says something: in the headset the second line waits and is read too', async() => {
    const r = await room([person('anna', [-1, 0, -2]), person('bob', [1, 0, -2])]);
    r.talk.say('The last train leaves in ten minutes, from the platform behind the old station.', 12, {story: true});
    r.c.warn('anna', 'Look at the clock!', '');
    r.c.warn('bob', 'I have the tickets.', '');
    let seen = 0;
    for (let i = 0; i < 40; i++) {
        r.run(0.5);
        seen += r.talk.state().passing.includes('I have the tickets.') ? 0.5 : 0;
    }
    assert.ok(seen >= 3, `bob's line stood there for ${seen} s`);
});
