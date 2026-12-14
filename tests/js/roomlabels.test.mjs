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
 * Room labels that face the viewer (DESIGN-room-labels §3, §4): the 3D room draws each of scene.labels as a sprite
 * sized in the room at its position, in the viewer and the editor alike; the list view lists them under their own
 * heading; text with markup in it is drawn and listed as the letters it is. A room without labels is unchanged: the
 * same objects in the room and nothing new in the list (the golden case).
 *
 * Run from the repository root:
 * node --import ./tests/js/support/amd-names.mjs --test tests/js/roomlabels.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/** Every text drawn with fillText on a canvas, in order. */
const drawn = [];
/** Every element made, by tag name. */
const made = [];

/**
 * A canvas whose 2D context records the text drawn on it (each letter 20 px wide).
 *
 * @returns {Object}
 */
const fakeCanvas = () => {
    const none = () => undefined;
    const ctx = {
        font: '', fillStyle: '', strokeStyle: '', textBaseline: '', textAlign: '', lineWidth: 1,
        measureText: (text) => ({width: String(text).length * 20}),
        fillText: (text) => drawn.push(text),
        beginPath: none, moveTo: none, lineTo: none, arcTo: none, arc: none, closePath: none, fill: none, stroke: none,
        fillRect: none, clearRect: none, save: none, restore: none, translate: none, scale: none,
    };
    return {width: 300, height: 150, style: {}, getContext: () => ctx};
};

/**
 * A page element as far as the list view uses one: children, text, data attributes, before().
 *
 * @param {string} tag Its tag.
 * @returns {Object}
 */
const fakeElement = (tag) => {
    const element = {
        tagName: tag.toUpperCase(), className: '', dataset: {}, children: [], textContent: '', placed: [],
        append: (...nodes) => element.children.push(...nodes),
        before: (node) => element.placed.push(node),
        querySelector: () => null,
    };
    return element;
};

globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = {
    createElement: (tag) => {
        made.push(tag);
        return tag === 'canvas' ? fakeCanvas() : fakeElement(tag);
    },
    addEventListener: () => null,
    removeEventListener: () => null,
    visibilityState: 'visible',
};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {buildScene, roomLabelCapShare, roomLabelHeight, roomLabelsOf, ROOM_LABEL_LEAST_CAP_PX, ROOM_LABEL_MAX_GROWTH,
    ROOM_LABEL_SIZE, ROOM_LABEL_VIEW_PX} =
    await import('../../runtime/builtin/amd/src/scenebuilder.js');
const {buildLabels, roomLabelLists} = await import('../../runtime/builtin/amd/src/listview.js');

/** Text with markup and an entity in it: drawn and listed as these very letters. */
const MARKUP = '<b>&amp; Gate 7</b>';

/**
 * A small room: a box and a zone, with the given extra keys.
 *
 * @param {Object} extra Keys to add (labels).
 * @returns {Object} A scene document.
 */
const room = (extra = {}) => Object.assign({
    id: 'hall',
    environment: {type: 'preset'},
    props: [{id: 'desk', shape: 'box', size: [1.2, 0.9, 0.6], position: [0, 0.45, -2]}],
    zones: [{id: 'checkin', name: 'Check-in', center: [0, 1.5, -2], size: [3, 3, 3]}],
}, extra);

const TWO = [
    {id: 'checkin', text: 'Check-in', position: [0, 2.2, -2], size: 0.4},
    {id: 'gate7', text: MARKUP, position: [5, 2.5, 3], size: 0.25},
];

/**
 * The objects under a room's root, by name and type, and the room labels among them.
 *
 * @param {Object} handle The scene handle.
 * @returns {Object} {all: string[], labels: THREE.Sprite[]}
 */
const objectsOf = (handle) => {
    const all = [];
    const labels = [];
    handle.root.traverse((object) => {
        if (object.userData && object.userData.vrroomRoomLabel) {
            labels.push(object);
        } else {
            all.push(object.type + ':' + object.name);
        }
    });
    return {all, labels};
};

test('a room without labels builds the same objects as one with an empty list, and no label (golden)', async() => {
    for (const editor of [false, true]) {
        const plain = await buildScene(THREE, room(), {editor});
        const empty = await buildScene(THREE, room({labels: []}), {editor});
        const a = objectsOf(plain);
        const b = objectsOf(empty);
        assert.equal(a.labels.length, 0, 'no label without the key');
        assert.equal(b.labels.length, 0, 'no label for an empty list');
        assert.deepEqual(b.all, a.all, 'the same objects, editor: ' + editor);
        assert.equal(plain.labels.size, 0);
        plain.dispose();
        empty.dispose();
    }
});

test('two labels are two sprites at their positions, as high as their size, facing the viewer behind walls', async() => {
    for (const editor of [false, true]) {
        const plain = await buildScene(THREE, room(), {editor});
        const handle = await buildScene(THREE, room({labels: TWO}), {editor});
        const before = objectsOf(plain);
        const after = objectsOf(handle);
        assert.deepEqual(after.all, before.all, 'the room\'s other objects are unchanged, editor: ' + editor);
        assert.equal(after.labels.length, 2);
        TWO.forEach((label) => {
            const sprite = after.labels.find((s) => s.userData.vrroomRoomLabel.id === label.id);
            assert.ok(sprite, label.id + ' is drawn');
            assert.ok(sprite.isSprite, 'a sprite always faces the viewer');
            assert.deepEqual(sprite.position.toArray(), label.position);
            assert.equal(sprite.scale.y, label.size, 'as high as its size in metres');
            // The picture is 128 px high; each letter 20 px in the fake, plus 40 px either side.
            const width = String(label.text).length * 20 + 80;
            assert.ok(Math.abs(sprite.scale.x - label.size * width / 128) < 1e-9, 'as wide as its text');
            assert.equal(sprite.material.sizeAttenuation, true, 'sized in the room');
            assert.equal(sprite.material.depthTest, true, 'a wall hides it');
            assert.deepEqual(sprite.userData.vrroomRoomLabel, {id: label.id});
            assert.equal(handle.labels.get(label.id).sprite, sprite);
        });
        plain.dispose();
        handle.dispose();
    }
});

test('text with markup is drawn as its letters, never read as HTML', async() => {
    drawn.length = 0;
    const handle = await buildScene(THREE, room({labels: [TWO[1]]}), {});
    assert.ok(drawn.includes(MARKUP), 'fillText got the text as it is: ' + JSON.stringify(drawn));
    assert.ok(!drawn.includes('& Gate 7'), 'not decoded');
    handle.dispose();
});

test('a label without text or position is not drawn; the size defaults and is kept within its range', () => {
    const list = roomLabelsOf({labels: [
        {id: 'a', text: 'A', position: [0, 1, 0]},
        {id: 'b', text: '', position: [0, 1, 0]},
        {id: 'c', text: '   ', position: [0, 1, 0]},
        {id: 'd', text: 'D', position: [0, 1]},
        {id: 'e', text: 'E', position: [0, 'x', 0]},
        {id: 'f', text: 'F', position: [0, 1, 0], size: 99},
        {id: 'g', text: 'G', position: [0, 1, 0], size: 0.001},
        {id: 'a', text: 'Again', position: [0, 1, 0]},
        null,
    ]});
    assert.deepEqual(list.map((l) => l.id), ['a', 'f', 'g']);
    assert.equal(list[0].size, ROOM_LABEL_SIZE);
    assert.equal(list[1].size, 3);
    assert.equal(list[2].size, 0.05);
    assert.deepEqual(roomLabelsOf({}), []);
    assert.deepEqual(roomLabelsOf(null), []);
});

test('a label added, changed and removed by the editor\'s calls', async() => {
    const handle = await buildScene(THREE, room(), {editor: true});
    await handle.addOrUpdate('label', {id: 'new', text: 'Café', position: [1, 2, 3], size: 0.5});
    assert.equal(objectsOf(handle).labels.length, 1);
    await handle.addOrUpdate('label', {id: 'new', text: 'Café', position: [4, 2, 3], size: 0.5});
    const labels = objectsOf(handle).labels;
    assert.equal(labels.length, 1, 'changed in place, not drawn twice');
    assert.deepEqual(labels[0].position.toArray(), [4, 2, 3]);
    handle.remove('label', 'new');
    assert.equal(objectsOf(handle).labels.length, 0);
    assert.equal(handle.labels.size, 0);
    handle.dispose();
});

/**
 * The list view's body, with its progress panel.
 *
 * @returns {Object} {listview, progress}
 */
const listPage = () => {
    const progress = fakeElement('div');
    const listview = fakeElement('div');
    listview.querySelector = (selector) => (selector === '[data-region="vrroom-list-progress"]' ? progress : null);
    return {listview, progress};
};

test('the list view of a room without labels shows nothing new (golden)', () => {
    for (const scenes of [[room()], [room({labels: []})], [room(), room({id: 'gate'})]]) {
        const {listview, progress} = listPage();
        made.length = 0;
        assert.equal(buildLabels(listview, scenes, scenes.length > 1), null);
        assert.equal(listview.children.length, 0);
        assert.equal(progress.placed.length, 0);
        assert.deepEqual(made, [], 'no element made');
    }
    assert.deepEqual(roomLabelLists([room()]), []);
});

test('the list view lists a room\'s labels under their own heading, their text as text', () => {
    const {listview, progress} = listPage();
    const box = buildLabels(listview, [room({labels: TWO})], false);
    assert.ok(box);
    assert.deepEqual(progress.placed, [box], 'before the progress panel');
    assert.equal(box.tagName, 'SECTION');
    assert.equal(box.dataset.region, 'vrroom-list-labels');
    const [heading, list] = box.children;
    assert.equal(heading.tagName, 'H3', 'under their own heading');
    assert.equal(list.tagName, 'UL');
    assert.deepEqual(list.children.map((li) => li.textContent), ['Check-in', MARKUP], 'the text as it is');
    assert.deepEqual(list.children.map((li) => li.dataset.label), ['checkin', 'gate7']);
    list.children.forEach((li) => assert.ok(!('innerHTML' in li), 'never set as HTML'));
});

test('in several rooms each room\'s labels are under its name; a room without labels is left out', () => {
    const {listview} = listPage();
    const scenes = [room({name: 'Hall', labels: [TWO[0]]}), room({id: 'empty', name: 'Empty'}),
        room({id: 'gate', name: 'Gate', labels: [TWO[1]]})];
    const box = buildLabels(listview, scenes, true);
    const tags = box.children.map((c) => c.tagName);
    assert.deepEqual(tags, ['H3', 'H4', 'UL', 'H4', 'UL']);
    assert.deepEqual(box.children.filter((c) => c.tagName === 'UL').map((ul) => ul.dataset.scene), ['hall', 'gate']);
    assert.equal(box.children[4].children[0].textContent, MARKUP);
});

// The capital letters' height on screen (px) of a sprite as this camera draws it into a view ROOM_LABEL_VIEW_PX high:
// the sprite's top and bottom edges projected (three.js Vector3.project), times its letters' share of its height.
const lettersPx = (THREE, camera, sprite, capshare) => {
    const at = new THREE.Vector3();
    sprite.getWorldPosition(at);
    const scale = new THREE.Vector3();
    sprite.getWorldScale(scale);
    const top = at.clone().add(new THREE.Vector3(0, scale.y / 2, 0)).project(camera);
    const bottom = at.clone().add(new THREE.Vector3(0, -scale.y / 2, 0)).project(camera);
    return (top.y - bottom.y) / 2 * ROOM_LABEL_VIEW_PX * capshare;
};

test('a label keeps its size while its letters are big enough on screen (inert), then grows to keep them 14 px', () => {
    const size = 0.45;
    const capshare = roomLabelCapShare(72);
    const tanhalf = Math.tan(30 * Math.PI / 180);
    // Where its letters are exactly ROOM_LABEL_LEAST_CAP_PX high at its own size.
    const clamp = size * ROOM_LABEL_VIEW_PX * capshare / (ROOM_LABEL_LEAST_CAP_PX * 2 * tanhalf);
    for (const d of [0, 0.5, 3, 7.2, clamp * 0.999]) {
        assert.equal(roomLabelHeight(size, d, tanhalf, capshare), size, 'exactly its size at ' + d + ' m');
    }
    for (const d of [NaN, -4, Infinity, undefined]) {
        assert.equal(roomLabelHeight(size, d, tanhalf, capshare), size, 'a distance that is not one leaves it its size: ' + d);
    }
    for (const t of [NaN, 0, -1, Infinity]) {
        assert.equal(roomLabelHeight(size, 22, t, capshare), size, 'no perspective field of view: its size (' + t + ')');
    }
    // Farther, its letters are 14 px in a 720 px high view: height * capshare / (2 d tan) * 720 = 14.
    const far = roomLabelHeight(size, 22, tanhalf, capshare);
    assert.ok(far > size);
    assert.ok(Math.abs(far * capshare / (2 * 22 * tanhalf) * ROOM_LABEL_VIEW_PX - ROOM_LABEL_LEAST_CAP_PX) < 1e-9);
    // A wider view needs a bigger label for the same letters.
    assert.ok(roomLabelHeight(size, 22, Math.tan(35 * Math.PI / 180), capshare) > far);
    // It never grows past three times its size.
    assert.equal(roomLabelHeight(size, 1000, tanhalf, capshare), size * ROOM_LABEL_MAX_GROWTH);
});

test('drawn: Gate 7 from 17.7 m has 14 px letters at 1280x720 in the editor (60°) and the room (70°); near, its size', async() => {
    // The trial's spots (DESIGN-room-labels §9): gate7-far 17.7 m on the floor, eye 1.6 m, the label 3 m up.
    const label = {id: 'gate', text: 'Gate 7', position: [0, 3, 0], size: 0.5};
    const handle = await buildScene(THREE, room({labels: [label]}), {editor: false});
    const sprite = handle.labels.get('gate').sprite;
    const aspect = sprite.scale.x / sprite.scale.y;
    const capshare = roomLabelCapShare(72);
    const draw = (camera, z) => {
        camera.position.set(0, 1.6, z);
        camera.lookAt(0, 3, 0);
        camera.updateMatrixWorld(true);
        sprite.onBeforeRender(null, null, camera);
        return lettersPx(THREE, camera, sprite, capshare);
    };
    for (const fov of [60, 70]) {
        const camera = new THREE.PerspectiveCamera(fov, 1280 / 720, 0.05, 500);
        const px = draw(camera, 17.7);
        assert.ok(px >= ROOM_LABEL_LEAST_CAP_PX - 0.1 && px < ROOM_LABEL_LEAST_CAP_PX + 0.5,
            `${fov}°: its letters are ${px.toFixed(2)} px at 17.7 m`);
        assert.ok(Math.abs(sprite.scale.x / sprite.scale.y - aspect) < 1e-9, 'its proportions are kept');
        const world = new THREE.Vector3();
        sprite.getWorldScale(world);
        assert.ok(Math.abs(world.y - sprite.scale.y) < 1e-9, 'this frame\'s matrix already has the new height');
        draw(camera, 6);
        assert.equal(sprite.scale.y, 0.5, `${fov}°: near (6 m), exactly its size again`);
    }
    // The 3x cap: very far, three times its size.
    draw(new THREE.PerspectiveCamera(60, 1280 / 720, 0.05, 5000), 400);
    assert.equal(sprite.scale.y, 1.5);
    // Zoomed in (a narrower view), the letters are already big enough: no growth.
    const zoomed = new THREE.PerspectiveCamera(10, 1280 / 720, 0.05, 500);
    draw(zoomed, 17.7);
    assert.equal(sprite.scale.y, 0.5, 'a 10° view needs no growth at 17.7 m');
    // An orthographic view (the editor's plan): its size.
    const plan = new THREE.OrthographicCamera(-20, 20, 12, -12, 0.1, 500);
    draw(plan, 17.7);
    assert.equal(sprite.scale.y, 0.5, 'orthographic: its size');
    // A room drawn at a tenth of its size (AR): the same letters as the full room seen from 10 times as far.
    const camera = new THREE.PerspectiveCamera(60, 1280 / 720, 0.01, 500);
    draw(camera, 17.7);
    const full = sprite.scale.y;
    handle.root.scale.set(0.1, 0.1, 0.1);
    handle.root.updateMatrixWorld(true);
    camera.position.set(0, 0.16, 1.77);
    camera.lookAt(0, 0.3, 0);
    camera.updateMatrixWorld(true);
    sprite.onBeforeRender(null, null, camera);
    assert.ok(Math.abs(sprite.scale.y - full) < 1e-6, 'measured in the room\'s units');
    handle.dispose();
});

test('a long text with a smaller font grows more, so its smaller letters still reach 14 px', () => {
    const tanhalf = Math.tan(30 * Math.PI / 180);
    // 10 m away, both grown and under the 3x cap: half the font, twice the height.
    const big = roomLabelHeight(0.5, 10, tanhalf, roomLabelCapShare(72));
    const small = roomLabelHeight(0.5, 10, tanhalf, roomLabelCapShare(36));
    assert.ok(big > 0.5 && small < 1.5);
    assert.ok(Math.abs(small - 2 * big) < 1e-9);
});

/**
 * A second of the room's frames (dt 0.1): each label sized for this view as the renderer does, then declutter().
 *
 * @param {Object} handle The scene handle.
 * @param {Object} camera THREE.PerspectiveCamera.
 * @param {number} seconds How long.
 */
const frames = (handle, camera, seconds) => {
    for (let t = 0; t < seconds; t += 0.1) {
        handle.labels.forEach((record) => record.sprite.onBeforeRender(null, null, camera));
        handle.declutter(camera, 0.1, 720);
    }
};

/**
 * A camera at the student's eye in the airport's hall, looking down the room (1280×720, 70°).
 *
 * @returns {Object} THREE.PerspectiveCamera
 */
const hallCamera = () => {
    const camera = new THREE.PerspectiveCamera(70, 1280 / 720, 0.05, 500);
    camera.position.set(0, 1.6, 10);
    camera.lookAt(0, 1.6, 0);
    camera.updateMatrixWorld(true);
    return camera;
};

test('bug: two labels on one line of sight overlap on screen: the nearer is drawn, the farther fades out', async() => {
    // The airport frame (2026-12-15): "Metal detector" 6 m off covered "Gate 7" 18 m off, on one line of sight.
    const near = {id: 'detector', text: 'Metal detector', position: [0, 2.2, 4], size: 0.25};
    const far = {id: 'gate7', text: 'Gate 7', position: [0.3, 3.4, -8], size: 0.5};
    const handle = await buildScene(THREE, room({labels: [near, far]}), {editor: false});
    frames(handle, hallCamera(), 2);
    const opacity = (id) => (handle.labels.get(id).sprite.visible ? handle.labels.get(id).sprite.material.opacity : 0);
    assert.equal(opacity('detector'), 1, 'the nearer label is drawn');
    assert.ok(opacity('gate7') < 0.2, `the farther label fades out (opacity ${opacity('gate7').toFixed(2)})`);
    handle.dispose();
});

test('a faded label comes back only when it is clearly clear: no flicker at the edge, none in a headset', async() => {
    const near = {id: 'detector', text: 'Metal detector', position: [0, 2.2, 4], size: 0.25};
    const far = {id: 'gate7', text: 'Gate 7', position: [0.3, 3.4, -8], size: 0.5};
    const handle = await buildScene(THREE, room({labels: [near, far]}), {editor: false});
    const camera = hallCamera();
    const gate = handle.labels.get('gate7').sprite;
    const shown = () => (gate.visible ? gate.material.opacity : 0);
    frames(handle, camera, 2);
    // Edge: step the near label aside until their boxes only just stop meeting; the far one stays faded.
    const detector = handle.labels.get('detector').sprite;
    const box = (sprite) => {
        const p = sprite.getWorldPosition(new THREE.Vector3()).project(camera);
        const depth = -sprite.getWorldPosition(new THREE.Vector3()).applyMatrix4(camera.matrixWorldInverse).z;
        const e = camera.projectionMatrix.elements;
        return {x: p.x, w: sprite.scale.x * e[0] / depth};
    };
    const g = box(gate);
    let x = 0;
    while (Math.abs(box(detector).x - g.x) < (box(detector).w + g.w) / 2) {
        x -= 0.01;
        detector.position.x = x;
        detector.updateMatrixWorld(true);
    }
    const values = [];
    for (let i = 0; i < 20; i++) {
        frames(handle, camera, 0.1);
        values.push(shown());
    }
    assert.ok(values.every((v) => v < 0.2), 'just clear of the near one: still faded, no flicker');
    // Clearly clear: it comes back.
    detector.position.x = x - 2;
    detector.updateMatrixWorld(true);
    frames(handle, camera, 2);
    assert.ok(shown() > 0.95, `clearly clear: drawn again (${shown().toFixed(2)})`);
    // Faded again, then a headset: every room label is drawn as it is, with no work per frame (declutter(null)).
    detector.position.x = 0;
    detector.updateMatrixWorld(true);
    frames(handle, camera, 2);
    handle.declutter(null, 0.1);
    assert.ok(shown() === 1 && gate.visible, 'in a headset, the label is drawn');
    handle.dispose();
});
