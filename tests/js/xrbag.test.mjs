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
 * The student's notes during a talk: the bag as a card in the room for a headset (xrbag.js), the note a rule shows, which waits
 * for the end of a talk (notes.js), and the bag on the page opened at one note (panels.js createInventory()).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/xrbag.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/page.mjs';

const noop = () => undefined;
const drawn = [];
const context = new Proxy({}, {get: (target, key) => (key === 'measureText' ? (text) => ({width: text.length * 16})
    : key === 'fillText' ? (text) => drawn.push(text) : target[key] || noop), set: () => true});
const make = document.createElement;
document.createElement = (tag) => (tag === 'canvas' ? {getContext: () => context, width: 0, height: 0}
    : Object.assign(make(tag), {scrollIntoView: noop}));
document.createElementNS = (ns, tag) => make(tag);
document.documentElement = {getAttribute: () => 'ltr'};

const THREE = await import('../../runtime/builtin/amd/src/three-lazy.js');
const {createXrBag, openInRoom, placeBag} = await import('../../runtime/builtin/amd/src/xrbag.js');
const {placeTalk} = await import('../../runtime/builtin/amd/src/xrtalk.js');
const {createNotes} = await import('../../runtime/builtin/amd/src/notes.js');
const {createInventory, fillItemList} = await import('../../runtime/builtin/amd/src/panels.js');
const {buildItems} = await import('../../runtime/builtin/amd/src/listview.js');

const LONG = Array.from({length: 120}, (one, i) => 'word' + i).join(' ');
const CARD = {id: 'card', name: 'Biscuit\'s card', text: 'Age: 4\nWeight: 12 kg', icon: 'card'};
const STORY = {id: 'story', name: 'What happened', text: LONG, icon: 'document'};
const SIZE = {width: 0.76, height: 0.5};

/**
 * A visitor with a headset on, and what they carry.
 *
 * @param {Object[]} items
 * @returns {Object}
 */
const wearing = (items) => {
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 1.6, 0);
    camera.updateMatrixWorld(true);
    const world = new THREE.Group();
    const at = {items: items, taken: null, camera: camera, world: world};
    at.bag = createXrBag(THREE, {parent: world, camera: camera, floor: () => 0, items: () => at.items, taken: () => at.taken,
        clear: () => true,
        words: () => ({title: 'Things you carry', empty: 'You carry nothing yet.', notes: 'Notes'})});
    at.actions = () => at.bag.getTargets().map((mesh) => mesh.userData.vrroomPanelAction).filter((action) => action !== 'panel');
    at.press = (action) => {
        const target = at.bag.getTargets().find((mesh) => mesh.userData.vrroomPanelAction === action);
        assert.ok(target, action + ' among ' + at.actions());
        assert.ok(at.bag.select(target));
    };
    at.middle = () => world.children[0].getWorldPosition(new THREE.Vector3());
    return at;
};

/**
 * The angle at the eye from which something is seen, to the left positive.
 *
 * @param {number[]} eye
 * @param {number[]} at
 * @returns {number}
 */
const angle = (eye, at) => Math.atan2(eye[0] - at[0], eye[2] - at[2]);

test('In a headset the bag is a card before the visitor: each thing with its text, page by page, closed by its cross', () => {
    const v = wearing([CARD, STORY]);
    assert.deepEqual(v.bag.getTargets(), [], 'nothing is in the way of a ray while it is closed');
    drawn.length = 0;
    v.bag.open();
    v.bag.update(0.2);
    assert.ok(['Biscuit\'s card', 'Age: 4', 'Weight: 12 kg'].every((text) => drawn.includes(text)), drawn.join(' | '));
    assert.deepEqual(v.actions(), ['close', 'next']);
    const place = v.middle();
    assert.ok(place.z < -1.7 && place.z > -2.41 && Math.abs(place.x) < 0.01, 'a step off, straight ahead');
    for (let i = 0; i < 9 && v.actions().includes('next'); i++) {
        v.press('next');
    }
    assert.ok(drawn.includes('What happened') && drawn.join(' ').includes('word119'), 'all of a long note can be read');
    v.press('back');
    v.press('close');
    assert.equal(v.bag.isOpen(), false);
    assert.deepEqual(v.bag.getTargets(), []);
});

test('It opens at the note asked for, keeps to it when another thing is given, and says so when it is empty', () => {
    const v = wearing([STORY]);
    v.bag.open('story');
    v.items = [CARD, STORY];
    v.bag.refresh();
    assert.equal(v.bag.state().id, 'story');
    v.items = [CARD];
    v.bag.refresh();
    assert.equal(v.bag.state().id, 'card', 'the one taken back is gone from it');
    v.items = [];
    drawn.length = 0;
    v.bag.refresh();
    assert.ok(drawn.includes('You carry nothing yet.'));
    assert.deepEqual(v.actions(), ['close']);
});

test('Beside an open talk neither covers the other, nor the face of who speaks, at any distance', () => {
    [0.6, 1, 1.4, 2, 3.5].forEach((far) => [-1, 1].forEach((side) => {
        const from = {eye: [0, 1.6, 0], yaw: 0, floor: 0, head: [0, 1.6, -far]};
        const talk = placeTalk(from, SIZE, () => true, side);
        const half = Math.atan2(SIZE.width / 2, 2.4);
        const bag = placeBag({...from, taken: {head: from.head, at: talk.at, side: talk.side, half: half}}, SIZE);
        const [a, b] = [angle(from.eye, talk.at), angle(from.eye, bag.at)];
        assert.ok(Math.abs(a - b) > 2 * half, `apart at ${far} m`);
        assert.ok(Math.abs(b) > half, `the face is free at ${far} m`);
    }));
    // The question's panel, or a talk at the edge of the view: beside it, on the side one looks to.
    const bag = placeBag({eye: [0, 1.6, 0], yaw: 0, floor: 0, taken: {at: [1, 1.6, -1], side: 0, half: 0.3}}, SIZE);
    assert.ok(angle([0, 1.6, 0], bag.at) > angle([0, 1.6, 0], [1, 1.6, -1]) + 0.3 + Math.atan2(0.38, 2.4));
});

test('A talk that begins while the notes are open moves them aside; one that ends leaves them where they are', () => {
    const v = wearing([CARD]);
    v.bag.open();
    v.bag.update(0.2);
    const before = v.middle();
    const talk = placeTalk({eye: [0, 1.6, 0], yaw: 0, floor: 0, head: [0, 1.6, -1.4]}, SIZE);
    v.taken = {head: [0, 1.6, -1.4], at: talk.at, side: talk.side, half: 0.27};
    v.bag.update(0.2);
    const aside = v.middle();
    assert.ok(aside.distanceTo(before) > 0.3);
    v.taken = null;
    v.bag.update(0.2);
    assert.ok(v.middle().distanceTo(aside) < 1e-6);
    // Gone somewhere else, they come along.
    v.camera.position.set(4, 1.6, 0);
    v.camera.updateMatrixWorld(true);
    v.bag.update(0.2);
    assert.ok(Math.abs(v.middle().x - 4) < 0.01);
});

test('A note a rule shows waits until nobody talks; the last one asked for is shown, and none that was taken back', () => {
    const at = {free: false, held: ['card', 'story'], shown: []};
    const notes = createNotes({free: () => at.free, held: (id) => at.held.includes(id), open: (id) => at.shown.push(id)});
    notes.show('story');
    notes.show('card');
    notes.update();
    assert.deepEqual(at.shown, []);
    at.free = true;
    notes.update();
    notes.update();
    assert.deepEqual(at.shown, ['card']);
    at.free = false;
    notes.show('story');
    at.held = ['card'];
    at.free = true;
    notes.update();
    at.held = ['card', 'story'];
    notes.update();
    assert.deepEqual(at.shown, ['card']);
    at.free = false;
    notes.show('card');
    notes.forget();
    at.free = true;
    notes.update();
    assert.deepEqual(at.shown, ['card'], 'the room began again');
});

test('On the page the bag opens at the note a rule shows, with the keyboard on it, and closes as always', () => {
    const [root, stage] = [element(), element()];
    const session = {hasItems: () => true, getItems: () => [STORY, CARD]};
    const elsewhere = {on: false, toggled: 0};
    const inventory = createInventory(root, stage, session, {inRoom: () => {
        elsewhere.toggled += elsewhere.on ? 1 : 0;
        return elsewhere.on;
    }});
    inventory.show('card');
    assert.equal(inventory.isOpen(), true);
    const note = document.activeElement;
    assert.equal(note.dataset.item, 'card');
    assert.ok(note.classList.contains('vrroom-item-shown'));
    inventory.open(false);
    assert.equal(inventory.isOpen(), false);
    inventory.open(true);
    assert.ok(!note.classList.contains('vrroom-item-shown'), 'opened by hand, no note stands out');
    inventory.open(false);
    // Where the page's bag cannot be seen, its button opens the card in the room.
    elsewhere.on = true;
    inventory.key({code: 'KeyI', preventDefault: noop});
    assert.deepEqual([inventory.isOpen(), elsewhere.toggled], [false, 1]);
});

test('bug: in the list view a note that a rule gives and shows at once is read out whole, after what was given', async() => {
    const [root, live, listview] = [element(), element(), element()];
    globalThis.vrroomTestStrings = {itemgiven: 'You now have: Biscuit\'s card'};
    root.querySelector = (selector) => (selector.includes('"vrroom-live"') ? live : null);
    const said = [];
    const at = {items: []};
    const session = {hasItems: () => true, getItems: () => at.items, getItemDefs: () => [STORY, CARD], isTakeQuiet: () => false};
    const view = buildItems(root, listview, session);
    const settled = () => new Promise((resolve) => setTimeout(resolve, 160)).then(() => said.push(live.textContent));
    at.items = [CARD];
    view.change({previous: {items: []}, state: {items: ['card']}});
    view.show('card');
    await settled();
    assert.ok(said[0].includes('Weight: 12 kg'), `the note's text in "${said[0]}"`);
    assert.ok(said[0].startsWith('You now have: '), `and first what was given: "${said[0]}"`);
    // A note shown by itself is read out at once.
    view.show('card');
    await settled();
    assert.equal(said[1], 'Biscuit\'s card: Age: 4\nWeight: 12 kg');
});

test('bug: in a headset the notes open beside an announcement that is still there, not through it', () => {
    const where = {at: [0, 1.5, -1], half: 0.4};
    const panels = {isOpen: () => true, isMessage: () => true, where: () => where};
    assert.equal(openInRoom(null, panels), where);
    assert.equal(openInRoom({where: () => null}, Object.assign({}, panels, {isMessage: () => false})), where, 'a question');
    const talk = {at: [1, 1.5, 0], side: 1};
    assert.equal(openInRoom({where: () => talk}, panels), talk, 'a talk before all');
    assert.equal(openInRoom(null, Object.assign({}, panels, {isOpen: () => false})), null);
    assert.equal(openInRoom(null, null), null);
});

test('bug: a note shown keeps its mark and the keyboard when something is given meanwhile', () => {
    const [root, stage] = [element(), element()];
    const at = {items: [CARD]};
    const inventory = createInventory(root, stage, {hasItems: () => true, getItems: () => at.items}, {});
    inventory.show('card');
    const before = document.activeElement;
    at.items = [CARD, STORY];
    inventory.update();
    const note = document.activeElement;
    assert.equal(note.dataset.item, 'card');
    assert.notEqual(note, before, 'the note drawn now');
    assert.ok(note.classList.contains('vrroom-item-shown'));
});

test('Notes stand under a heading of their own, on the card in a headset and in the list', () => {
    const wren = {id: 'n_wren', name: 'The wren', text: 'It sings at eleven.', icon: 'document', note: true};
    const v = wearing([CARD, wren]);
    drawn.length = 0;
    v.bag.open();
    v.bag.update(0.2);
    assert.ok(!drawn.includes('Notes'), 'a card that is no note');
    v.press('next');
    v.bag.update(0.2);
    assert.ok(drawn.includes('Notes') && drawn.includes('The wren'), drawn.join(' | '));

    const list = element('ul');
    fillItemList(list, [CARD, wren], 'Notes');
    assert.deepEqual(list.children.map((one) => one.dataset.item || one.dataset.region), ['card', 'vrroom-item-notes', 'n_wren']);
    assert.equal(list.children[1].children[0].textContent, 'Notes');
    fillItemList(list, [CARD], 'Notes');
    assert.equal(list.children.length, 1, 'no heading without a note');
});
