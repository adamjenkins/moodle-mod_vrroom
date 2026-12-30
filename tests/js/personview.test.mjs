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
 * The person menu's room side (personview.js) over a small stand-in page: what a visitor is told in the room.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/personview.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';

/**
 * A stand-in element: children, class names, text, and the few calls the menu makes.
 *
 * @param {string} tag Tag name.
 * @returns {Object}
 */
const element = (tag) => {
    const el = {
        tagName: tag.toUpperCase(), className: '', children: [], parent: null, attributes: {}, style: {}, type: '',
        listeners: {}, dataset: {},
        appendChild(child) {
            child.parent = el;
            el.children.push(child);
            return child;
        },
        append(...nodes) {
            nodes.forEach((node) => el.appendChild(node));
        },
        remove() {
            if (el.parent) {
                el.parent.children = el.parent.children.filter((c) => c !== el);
                el.parent = null;
            }
        },
        setAttribute(name, value) {
            el.attributes[name] = String(value);
        },
        getAttribute: (name) => el.attributes[name] ?? null,
        addEventListener(type, fn) {
            el.listeners[type] = (el.listeners[type] || []).concat([fn]);
        },
        removeEventListener: () => undefined,
        getBoundingClientRect: () => ({left: 0, top: 0, width: 800, height: 600}),
        contains: (node) => node === el || el.children.some((c) => c.contains(node)),
        focus: () => undefined,
        querySelectorAll(selector) {
            const name = selector.replace(/^\./, '');
            const found = [];
            const walk = (node) => node.children.forEach((c) => {
                if (c.className.split(' ').includes(name)) {
                    found.push(c);
                }
                walk(c);
            });
            walk(el);
            return found;
        },
        get textContent() {
            return (el.text || '') + el.children.map((c) => c.textContent).join('');
        },
        set textContent(value) {
            el.text = String(value);
            el.children = [];
        },
    };
    return el;
};

globalThis.document = {createElement: element, addEventListener: () => undefined, removeEventListener: () => undefined,
    activeElement: null, contains: () => false, documentElement: element('html')};
// Timers never fire here: a toast stays, nothing runs later.
globalThis.window = {setTimeout: () => 0, clearTimeout: () => undefined, setInterval: () => 0, clearInterval: () => undefined,
    matchMedia: () => ({matches: false})};

const {createPersonView} = await import('../../runtime/builtin/amd/src/personview.js');
const {createPersonLive} = await import('../../runtime/builtin/amd/src/live/personlive.js');

/** three.js, as far as the person view uses it when nobody points at anyone. */
class Vector {
    /**
     * A vector.
     */
    constructor() {
        this.x = 0;
        this.y = 0;
        this.z = 0;
    }
}
const THREE = {Vector3: Vector, Vector2: Vector, Raycaster: class {
    /**
     * A ray caster.
     */
    constructor() {
        this.ray = {};
    }
}};

/**
 * A visitor's room with the person view, over a live controller that only passes events on.
 *
 * @param {Object} [extra] More person view options.
 * @returns {Object} {stage, emit, controller, view}
 */
const room = (extra = {}) => {
    const listeners = new Map();
    const controller = {
        config: {canmoderate: false}, joined: true, selfId: () => 'me', carries: () => true, transport: null,
        voice: {setPeerSilenced: () => undefined, setPeerClear: () => undefined, setPeerMuted: () => undefined,
            isPeerMuted: () => false, isPeerSilenced: () => false, isPeerClear: () => false, getMicState: () => 'off',
            disableMic: () => undefined},
        getPeers: () => [], getPeerName: () => '', sendState: () => undefined,
        on(type, fn) {
            listeners.set(type, (listeners.get(type) || []).concat([fn]));
            return () => listeners.set(type, listeners.get(type).filter((f) => f !== fn));
        },
        emit(type, detail) {
            (listeners.get(type) || []).forEach((fn) => fn(detail || {}));
        },
    };
    controller.persons = createPersonLive(controller);
    const stage = element('div');
    const view = createPersonView(THREE, {stage: stage, canvas: element('canvas'), camera: {}, live: controller, config: {},
        controls: {}, avatars: () => null, sceneid: () => 's1', peerFeet: () => null, goTo: () => undefined,
        travel: (fn) => fn(), orbColour: () => null, ...extra});
    return {stage: stage, emit: (type, detail) => controller.emit(type, detail), controller: controller, view: view};
};

test('removed by a teacher: told in the room, not only in the live panel (run 2026-12-05)', () => {
    const {stage, emit} = room();
    emit('state', {state: 'left', reason: 'left'});
    assert.equal(stage.querySelectorAll('.vrroom-person-toast').length, 0, 'leaving oneself says nothing in the room');
    emit('state', {state: 'left', reason: 'removed'});
    const toasts = stage.querySelectorAll('.vrroom-person-toast').map((el) => el.textContent);
    // The test page has no language strings, so the toast reads as its string's name.
    assert.deepEqual(toasts, ['liveremoved']);
});

/**
 * A room where the pointer hovers over Aiko: a layer whose ray finds her 5 m away, the hover's timers run by hand.
 *
 * @param {Object} [extra] More person view options (nearer).
 * @returns {Object} {stage, hover(), tick(), menus()}
 */
const hoverRoom = (extra = {}) => {
    const timeouts = [];
    const intervals = [];
    const saved = Object.assign({}, globalThis.window);
    const capture = () => Object.assign(globalThis.window, {setTimeout: (fn) => timeouts.push(fn),
        setInterval: (fn) => intervals.push(fn)});
    capture();
    const controller = {
        config: {canmoderate: false}, joined: true, selfId: () => 'me', carries: () => true, transport: null,
        voice: {setPeerSilenced: () => undefined, setPeerClear: () => undefined, setPeerMuted: () => undefined,
            isPeerMuted: () => false, isPeerSilenced: () => false, isPeerClear: () => false, getMicState: () => 'off',
            disableMic: () => undefined},
        getPeers: () => [], getPeerName: () => 'Aiko', sendState: () => undefined, on: () => () => undefined,
    };
    controller.persons = createPersonLive(controller);
    controller.persons.people.setRoster([{peerid: 'aiko', name: 'Aiko'}]);
    const stage = element('div');
    const canvas = element('canvas');
    const hit = {peerid: 'aiko', point: {x: 0, y: 1.5, z: -5}};
    const three = Object.assign({}, THREE, {Raycaster: class {
        /**
         * A ray caster whose ray starts at the eye, 5 m from Aiko.
         */
        constructor() {
            this.ray = {origin: {distanceTo: () => 5}};
        }

        /**
         * Aimed by the camera: nothing to do here.
         */
        setFromCamera() {
            return undefined;
        }
    }});
    createPersonView(three, Object.assign({stage: stage, canvas: canvas, camera: {updateMatrixWorld: () => undefined},
        live: controller, config: {}, controls: {}, avatars: () => ({peerAt: () => hit}), sceneid: () => 's1',
        peerFeet: () => null, goTo: () => undefined, travel: (fn) => fn(), orbColour: () => null}, extra));
    Object.assign(globalThis.window, saved);
    let at = Date.now();
    return {
        stage: stage,
        hover() {
            // Past HOVER_EVERY since the last look: the move is looked at.
            const realnow = Date.now;
            at += 1000;
            Date.now = () => at;
            capture();
            canvas.listeners.pointermove.forEach((fn) => fn({pointerType: 'mouse', buttons: 0, clientX: 400, clientY: 300}));
            timeouts.splice(0).forEach((fn) => fn());
            Object.assign(globalThis.window, saved);
            Date.now = realnow;
        },
        tick: () => intervals.forEach((fn) => fn()),
        menus: () => stage.querySelectorAll('vrroom-person-menu').filter((m) => !m.className.split(' ').includes('d-none')),
    };
};

/**
 * A speech bubble on the stage, open or closed, as characters.js and poke.js put theirs.
 *
 * @param {Object} stage The stage.
 * @param {string} className vrroom-npc-bubble or vrroom-poke-bubble.
 * @returns {Object} The bubble.
 */
const bubbleOn = (stage, className) => {
    const bubble = element('div');
    bubble.className = className;
    stage.appendChild(bubble);
    return bubble;
};

test('hovering a person opens their menu; not while a speech or poke bubble is open (recheck 1117, 1149)', () => {
    const plain = hoverRoom();
    plain.hover();
    assert.equal(plain.menus().length, 1, 'the control: a hover over Aiko opens her menu');

    for (const className of ['vrroom-npc-bubble', 'vrroom-poke-bubble']) {
        const r = hoverRoom();
        bubbleOn(r.stage, className);
        r.hover();
        assert.equal(r.menus().length, 0, 'no hover menu over an open ' + className);
    }

    // A hover menu already shown closes when a bubble opens (the click that started the talk).
    const r = hoverRoom();
    r.hover();
    assert.equal(r.menus().length, 1);
    bubbleOn(r.stage, 'vrroom-npc-bubble');
    r.tick();
    assert.equal(r.menus().length, 0, 'the hover menu gives way to the bubble');

    // A closed bubble (d-none) is no bubble.
    const c = hoverRoom();
    bubbleOn(c.stage, 'vrroom-npc-bubble d-none');
    c.hover();
    assert.equal(c.menus().length, 1);
});

test('hover picks only the nearest: a person behind a character is not picked (recheck 1149)', () => {
    let asked = null;
    const behind = hoverRoom({nearer: (ray, distance) => {
        asked = distance;
        return true;
    }});
    behind.hover();
    assert.equal(asked, 5, 'asked about the room between the eye and the person, 5 m');
    assert.equal(behind.menus().length, 0, 'Aiko behind the character: no menu');

    const clear = hoverRoom({nearer: () => false});
    clear.hover();
    assert.equal(clear.menus().length, 1, 'nothing nearer: her menu');
});

/**
 * Run with a clock of our own for the page's timers.
 *
 * @param {Function} fn fn(pass): pass(seconds) lets so much time go by.
 */
const withClock = (fn) => {
    const saved = Object.assign({}, globalThis.window);
    const realnow = Date.now;
    let now = 1000000;
    let timers = [];
    let next = 1;
    Date.now = () => now;
    Object.assign(globalThis.window, {
        setTimeout: (run, ms) => {
            timers.push({id: next, at: now + ms, run: run});
            return next++;
        },
        clearTimeout: (id) => {
            timers = timers.filter((t) => t.id !== id);
        },
    });
    try {
        fn((seconds) => {
            const end = now + seconds * 1000;
            for (;;) {
                const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
                if (!due) {
                    break;
                }
                now = due.at;
                timers = timers.filter((t) => t !== due);
                due.run();
            }
            now = end;
        });
    } finally {
        Date.now = realnow;
        Object.assign(globalThis.window, saved);
    }
};

/**
 * A room full of people who can write to me and invite me, with what is on the screen.
 *
 * @returns {Object} {emit, invite(from), shown() → the strings' names, buttons(i), say(from, text)}
 */
const busyRoom = () => {
    const {stage, emit, controller} = room();
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    controller.persons.people.setRoster(ids.map((id) => ({peerid: id, name: id})));
    const all = () => stage.querySelectorAll('.vrroom-person-toast');
    return {
        emit: emit,
        invite: (from) => controller.persons.onMessage(from, {t: 'o', 'do': 'invite', to: 'me', n: 1}),
        shown: () => all().map((el) => el.children[0].textContent),
        press: (i, button) => all()[i].children[button + 1].listeners.click.forEach((fn) => fn()),
        words: () => all().map((el) => el.textContent),
        say: (from) => emit('personmessage', {from: from, text: 'x'}),
    };
};

test('at most four notices: "is following you" gives way or is left out, a teacher\'s is there at once', () => {
    const {stage, emit} = room();
    const shown = () => stage.querySelectorAll('.vrroom-person-toast').map((el) => el.children[0].textContent);
    for (let i = 0; i < 30; i++) {
        emit('personfollow', {what: 'followed', from: 'p' + i});
    }
    assert.equal(shown().length, 4, 'a class that follows its teacher');
    emit('persontalk', {what: 'invited', from: 'p1'});
    emit('persontalk', {what: 'accepted', from: 'p1'});
    emit('persontalk', {what: 'declined', from: 'p2'});
    emit('persontalk', {what: 'ended', from: 'p3'});
    const four = ['personinvited', 'persontalking', 'persondeclined', 'persontalkended'];
    assert.deepEqual(shown(), four);
    emit('personfollow', {what: 'followed', from: 'p40'});
    assert.deepEqual(shown(), four, 'nothing goes for one more follower');
    emit('personmoderate', {do: 'follow', from: 't1'});
    assert.deepEqual(shown(), four.concat(['persongather']), 'and nothing goes for the teacher\'s');
});

test('four invitations and a message: two invitations at most, and the message is there', () => withClock((pass) => {
    const {invite, shown, say, emit, press} = busyRoom();
    ['a', 'b', 'c', 'd'].forEach(invite);
    assert.deepEqual(shown(), ['personinvited', 'personinvited']);
    say('e');
    emit('persontalk', {what: 'accepted', from: 'f'});
    assert.deepEqual(shown(), ['personinvited', 'personinvited', 'personmessagefrom', 'persontalking']);
    // A place among the invitations comes free: the next one has it.
    press(0, 1);
    assert.deepEqual(shown(), ['personinvited', 'personmessagefrom', 'persontalking', 'personinvited']);
    pass(12);
    assert.deepEqual(shown(), ['personinvited'], 'the fourth had waited');
}));

test('an invitation that is over by the time a place is free is not shown', () => withClock((pass) => {
    const {invite, shown, press} = busyRoom();
    ['a', 'b', 'c'].forEach(invite);
    // With a now: the others' invitations are gone.
    press(0, 0);
    pass(12);
    assert.deepEqual(shown(), []);
}));

test('six people write within twelve seconds: every message is seen, none is pushed out', () => withClock((pass) => {
    const {shown, say} = busyRoom();
    ['a', 'b', 'c', 'd', 'e', 'f'].forEach((id) => {
        say(id);
        pass(1);
    });
    assert.equal(shown().length, 4, 'the first four');
    pass(6);
    assert.equal(shown().length, 4, 'the first one\'s twelve seconds are over: the fifth has its place');
    pass(11.5);
    assert.equal(shown().length, 2, 'the last two, for their own twelve seconds');
    pass(2);
    assert.equal(shown().length, 0);
}));

test('one person who writes line after line has one place, and every line is there', () => withClock(() => {
    const {shown, words, say} = busyRoom();
    say('b');
    for (let i = 0; i < 5; i++) {
        say('a');
    }
    say('c');
    assert.equal(shown().length, 3);
    assert.equal(words()[1], 'personmessagefrom'.repeat(5) + 'personreply');
}));

test('somebody who writes without a pause does not keep the others from being read', () => withClock((pass) => {
    const {shown, words, say} = busyRoom();
    ['a', 'b', 'c', 'd'].forEach(say);
    say('e');
    for (let i = 0; i < 11; i++) {
        pass(1);
        ['a', 'b', 'c', 'd'].forEach(say);
    }
    assert.equal(shown().length, 4, 'the fifth waits');
    pass(1.5);
    // Everybody's lines had their twelve seconds; the fifth has a place, whatever the four go on writing.
    ['a', 'b', 'c', 'd'].forEach(say);
    assert.ok(words().includes('personmessagefrompersonreply'), 'one line only: the fifth\'s');
}));

test('a second invitation from the same person is the same notice', () => {
    const {stage, emit} = room();
    emit('persontalk', {what: 'invited', from: 'p1'});
    emit('persontalk', {what: 'invited', from: 'p1'});
    emit('persontalk', {what: 'invited', from: 'p2'});
    assert.equal(stage.querySelectorAll('.vrroom-person-toast').length, 2);
});

test('following somebody: at a door still locked for me I stop and am told; the follower goes in once it is open', () => {
    const went = [];
    let open = false;
    const {stage, controller, view} = room({goTo: (scene) => went.push(scene), mayFollowTo: () => open});
    const {people} = controller.persons;
    people.setRoster([{peerid: 'aiko', name: 'Aiko'}]);
    controller.getPeerState = () => ({sc: 's2'});
    people.setFollowing('aiko');
    view.tick(1000);
    assert.deepEqual(went, []);
    assert.equal(people.getFollowing(), null);
    assert.deepEqual(stage.querySelectorAll('.vrroom-person-toast').map((el) => el.textContent), ['personfollowlocked']);
    open = true;
    people.setFollowing('aiko');
    view.tick(2000);
    assert.deepEqual(went, ['s2']);
});
