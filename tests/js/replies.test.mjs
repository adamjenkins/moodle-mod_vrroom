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
 * Tests of a conversation's replies as their conditions change while its line stands (vrroomruntime_builtin/replies,
 * characters, places): a reply that waits for a task appears in the open bubble once the task is done, and goes when its
 * condition stops holding, without moving the focus. They were worked out once, when the line was said (2026-12-22).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/replies.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

const noop = () => undefined;
globalThis.window = globalThis;
window.addEventListener = window.addEventListener || noop;
window.removeEventListener = window.removeEventListener || noop;

/** A page element with children, enough for a bubble: taking one out of the page takes its focus, as a browser does. */
class El {
    constructor(tag) {
        Object.assign(this, {tag: tag, kids: [], parent: null, dataset: {}, style: {}, attributes: {}, words: '', on: {},
            offsetWidth: 100, offsetHeight: 50, className: ''});
        const classes = new Set();
        this.classList = {add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c),
            toggle: (c, on) => (on ? classes.add(c) : classes.delete(c))};
    }
    get textContent() {
        return this.words + this.kids.map((k) => (k instanceof El ? k.textContent : k)).join('');
    }
    set textContent(value) {
        this.kids = [];
        this.words = String(value);
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
    }
    remove() {
        if (this.parent) {
            this.parent.kids = this.parent.kids.filter((k) => k !== this);
            this.parent = null;
        }
        if (document.activeElement === this) {
            document.activeElement = null;
        }
    }
    insertBefore(kid, before) {
        kid.remove();
        this.kids.splice(before ? this.kids.indexOf(before) : this.kids.length, 0, kid);
        kid.parent = this;
    }
    appendChild(kid) {
        this.insertBefore(kid, null);
    }
    append(...kids) {
        kids.forEach((kid) => this.insertBefore(kid, null));
    }
    prepend() {
        return null;
    }
    replaceChildren(...kids) {
        this.kids.slice().forEach((kid) => kid.remove());
        this.append(...kids);
    }
    querySelectorAll(tag) {
        return this.kids.flatMap((k) => (k.tag === tag ? [k] : []).concat(k.querySelectorAll(tag)));
    }
    querySelector(tag) {
        return this.querySelectorAll(tag)[0] || null;
    }
    addEventListener(name, act) {
        this.on[name] = act;
    }
    removeEventListener() {
        return null;
    }
    click() {
        this.on.click();
    }
    focus() {
        document.activeElement = this;
    }
    getBoundingClientRect() {
        return {left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600};
    }
}
globalThis.document = {addEventListener: noop, removeEventListener: noop, hidden: false, activeElement: null,
    createElement: (tag) => new El(tag)};
globalThis.vrroomTestStrings = {characterreplyadded: 'New answer: {$a}', characterreplygone: 'No longer an answer: {$a}'};

const THREE = await import('../../runtime/builtin/amd/src/three.js');
const {createCharacters, scriptedSource} = await import('../../runtime/builtin/amd/src/characters.js');
const {withDirections} = await import('../../runtime/builtin/amd/src/places.js');

const TOUR = {start: 's1', lines: {
    s1: {text: 'This is The Harbour.', replies: [{text: 'Next', next: 's2', when: {objective: 'q1'}},
        {text: 'Who painted it?', next: 'who'}, {text: 'Any clue?', next: 'who', when: {not: {objective: 'q1'}}}]},
    who: {text: 'Nobody knows.', replies: [{text: 'Back', next: 's1'}]},
    s2: {text: 'The Mill.', replies: [{text: 'Thanks', end: 'Done'}]}}};

/**
 * The 3D room with Anna, whose first line has a reply that waits for a task, and one offered until then.
 *
 * @returns {Promise<Object>} {c, done (the tasks done), stage, buttons(), words(), news(), frames(ms), records}
 */
const gallery = async() => {
    document.activeElement = null;
    const done = new Set();
    const stage = new El('div');
    const records = [];
    const said = [];
    const avatar = {group: new THREE.Group(), setPose: noop, update: noop, setTalking: noop, lookAt: noop};
    const c = createCharacters(THREE, {camera: new THREE.PerspectiveCamera(), canvas: new El('canvas'), stage: stage,
        position: () => [0, 0, 1.5], announce: (text) => said.push(text), record: (id) => records.push(id), isXr: () => false,
        onPosts: noop, loadModel: () => Promise.resolve({createAvatar: () => avatar}),
        facts: () => ({used: new Set(), objectives: done, activities: new Set(), rules: new Set(), items: new Set()})});
    c.setRoom(new THREE.Group(), {characters: [{id: 'anna', name: 'Anna', place: {position: [0, 0, 0]}, dialogue: TOUR}]});
    await new Promise((resolve) => setTimeout(resolve, 0));
    let now = 1000;
    const group = () => stage.kids[0].kids.find((k) => k.className === 'vrroom-npc-replies');
    const room = {c: c, done: done, records: records, said: said,
        buttons: () => group().querySelectorAll('button'),
        words: () => room.buttons().map((b) => b.textContent),
        line: () => stage.kids[0].kids.find((k) => k.className === 'vrroom-npc-text').textContent,
        news: () => stage.kids[0].kids.filter((k) => k.className === 'visually-hidden').map((k) => k.textContent).join(''),
        frames: (ms) => {
            for (const end = now + ms; now < end;) {
                now += 50;
                c.update(0.05, now);
            }
        }};
    c.activate();
    room.frames(100);
    return room;
};

test('a reply that waits for a task appears in the open bubble once the task is done, and can be given', async() => {
    const room = await gallery();
    assert.deepEqual(room.words(), ['1. Who painted it?', '2. Any clue?']);
    room.done.add('q1');
    room.frames(400);
    assert.deepEqual(room.words(), ['1. Next', '2. Who painted it?'], 'in the line\'s own order; the clue is gone');
    assert.equal(room.line(), 'This is The Harbour.', 'the line stands');
    room.buttons()[0].click();
    assert.equal(room.line(), 'The Mill.');
});

test('the focus stays on the reply it was on, which keeps its button and leads where it says', async() => {
    const room = await gallery();
    const who = room.buttons()[0];
    assert.equal(document.activeElement, who);
    room.done.add('q1');
    room.frames(400);
    assert.equal(document.activeElement, who, 'not moved');
    assert.equal(room.buttons()[1], who, 'the same button');
    who.click();
    assert.equal(room.line(), 'Nobody knows.', 'though it is the second reply now');
});

test('someone answering a question elsewhere on the page keeps the focus there', async() => {
    const room = await gallery();
    const answer = new El('textarea');
    answer.focus();
    room.done.add('q1');
    room.frames(400);
    assert.equal(document.activeElement, answer);
});

test('a reply that goes while it has the focus gives it to the first that is left', async() => {
    const room = await gallery();
    room.buttons()[1].focus();
    room.done.add('q1');
    room.frames(400);
    assert.equal(document.activeElement, room.buttons()[0]);
});

test('a condition that stops holding takes its reply away again', async() => {
    const room = await gallery();
    room.done.add('q1');
    room.frames(400);
    room.done.clear();
    room.frames(400);
    assert.deepEqual(room.words(), ['1. Who painted it?', '2. Any clue?']);
});

test('screen readers hear what came and went, apart from the room\'s own messages', async() => {
    const room = await gallery();
    assert.equal(room.news(), '');
    room.done.add('q1');
    room.frames(400);
    assert.equal(room.news(), 'New answer: Next No longer an answer: Any clue?');
    assert.deepEqual(room.said, ['Anna: This is The Harbour.'], 'the line is not said again, nor a task\'s message replaced');
    room.buttons()[0].click();
    assert.equal(room.news(), '', 'gone with the next line');
});

test('the source by itself, as the list view has it: what is new, once', () => {
    const done = new Set();
    const source = scriptedSource(TOUR, {facts: () => ({objectives: done})});
    source.start();
    assert.equal(source.refresh(), null, 'nothing changed');
    done.add('q1');
    assert.deepEqual(source.refresh(), {replies: ['Next', 'Who painted it?']});
    assert.equal(source.refresh(), null);
    assert.equal(source.choose(0).text, 'The Mill.');
    assert.equal(source.refresh(), null, 'a line with no conditions');
    source.choose(0);
    assert.equal(source.refresh(), null, 'over');
});

test('under a line of someone who gives directions too, and on the way back from the list of places', () => {
    const done = new Set();
    const places = [{id: 'door', name: 'The door', words: 'ahead'}];
    const words = {directions: 'Where is...?', directionsask: 'Where to?', directionsnone: 'Nowhere',
        directionsanswer: '{name}: {words}'};
    const source = withDirections(scriptedSource(TOUR, {facts: () => ({objectives: done})}), () => places, words);
    source.start();
    done.add('q1');
    assert.deepEqual(source.refresh().replies, ['Next', 'Who painted it?', 'Where is...?']);
    assert.equal(source.choose(2).text, 'Where to?');
    done.clear();
    assert.equal(source.refresh(), null, 'the places stay listed');
    assert.deepEqual(source.choose(1).replies, ['Who painted it?', 'Any clue?', 'Where is...?']);
    assert.equal(source.choose(0).text, 'Nobody knows.');
});
