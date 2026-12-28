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
 * The editor's things students carry and show (editor_items-lazy.js, DESIGN-carry-and-show §5): ids made from names,
 * kept valid and unique; the list checked as room_items::check() checks it; where an item is used and an id changed
 * everywhere; the "Has an item" condition atom both ways; and the reply controls' changes.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_items.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ICONS, MAX_ITEMS, addItem, hasItemAtom, idProblem, itemId, itemOptions, itemProblems, itemsOf, itemsOfDoc,
    registerAtoms, removeItem, renameItem, replyChange, replyControls, setItemField, usesOf, whenValue,
} from '../../amd/src/editor_items-lazy.js';
import {validate} from '../../runtime/builtin/amd/src/graph.js';

const PASS = {id: 'boarding_pass', name: 'Boarding pass', text: 'Gate 7 at {time:boarding}.', icon: 'ticket'};
const KEY = {id: 'key', name: 'Key'};

/** An airport room: the gate agent's reply shows the pass, security starts on holding it, a house rule and a screen. */
const airport = () => ({
    schema: 'vrroom-editdoc/1',
    scenes: [{
        id: 'hall', name: 'Hall', items: [Object.assign({}, PASS), Object.assign({}, KEY)],
        characters: [
            {id: 'agent', name: 'Gate agent', dialogue: {start: 'a', lines: {a: {text: 'Pass please.', replies: [
                {text: 'Here it is.', end: 'Boarded', show: 'boarding_pass'},
                {text: 'I lost it.', end: 'Refused', when: {not: {has: 'boarding_pass'}}}]}}}},
            {id: 'officer', name: 'Security officer', dialogue: {start: [{when: {has: 'boarding_pass'}, line: 'a'},
                {line: 'b'}], lines: {a: {text: 'Through you go.'}, b: {text: 'Check in first.'}}}},
            {id: 'clerk', name: 'Clerk', dialogue: {start: 'a', lines: {a: {text: 'Hello.'}}}},
        ],
        houserules: [{id: 'gate', name: 'No boarding yet', zone: 'z', until: [{has: 'boarding_pass'}]},
            {id: 'other', name: 'Other', zone: 'z', until: [{ending: 'clerk-Done'}]}],
        screens: {board: [{when: {all: [{has: 'boarding_pass'}, {time: 'boarding', is: 'after'}]}, text: 'Board'},
            {text: 'Wait'}]},
    }],
    graph: {schema: 'vrroom-graph/1', objectives: [], rules: [
        {id: 'r1', on: {on: 'event', verb: 'interacted', type: 'object', id: 'clerk-Checked_in'}, once: true,
            actions: [{'do': 'give', item: 'boarding_pass'}]},
        {id: 'r2', on: {on: 'event', verb: 'showed', type: 'item', id: 'boarding_pass'}, once: true,
            actions: [{'do': 'say', text: 'Thanks.'}]},
        {id: 'r3', on: {on: 'start'}, once: true, actions: [{'do': 'show', target: 'x'}]},
        {id: 'r4', on: {on: 'start'}, once: true, actions: [{'do': 'take', item: 'key'}]},
    ]},
});

test('an id from a name: lower case, a-z 0-9 _, from a letter, at most 32 characters, not taken', () => {
    assert.equal(itemId('Boarding pass'), 'boarding_pass');
    assert.equal(itemId('  Carte d\'embarquement — Café '), 'carte_d_embarquement_cafe');
    assert.equal(itemId('3 coins'), 'item_3_coins');
    assert.equal(itemId(''), 'item');
    assert.equal(itemId('搭乗券'), 'item');
    assert.equal(itemId('Boarding pass', new Set(['boarding_pass', 'boarding_pass2'])), 'boarding_pass3');
    const long = itemId('A very long name for a thing to carry around the room');
    assert.ok(long.length <= 32);
    const taken = new Set([long]);
    const next = itemId('A very long name for a thing to carry around the room', taken);
    assert.ok(next.length <= 32 && next !== long && /2$/.test(next));
    [long, next, itemId('3 coins'), itemId('')].forEach((id) => assert.equal(idProblem(id), ''));
});

test('an id is refused when invalid or used by another item of the room', () => {
    assert.equal(idProblem('Boarding'), 'id');
    assert.equal(idProblem('1pass'), 'id');
    assert.equal(idProblem('a'.repeat(33)), 'id');
    assert.equal(idProblem('pass', new Set(['pass'])), 'duplicate');
    assert.equal(idProblem('pass', new Set(['key'])), '');
});

test('the list is checked as the server checks it', () => {
    assert.deepEqual(itemProblems([PASS, KEY]), []);
    assert.deepEqual(itemProblems([PASS, Object.assign({}, PASS)]), [{index: 1, problem: 'duplicate'}]);
    assert.deepEqual(itemProblems([{id: 'x', name: ' '}, {id: 'y', name: 'Y', text: 'a'.repeat(401), icon: 'hat'}]),
        [{index: 0, problem: 'name'}, {index: 1, problem: 'text'}, {index: 1, problem: 'icon'}]);
    assert.deepEqual(itemProblems(Array.from({length: MAX_ITEMS + 1}, (_, i) => ({id: `i${i}`, name: 'I'}))),
        [{index: -1, problem: 'list'}]);
    assert.deepEqual(itemProblems('nope'), [{index: -1, problem: 'list'}]);
});

test('a room\'s items, an activity\'s (first room wins), and as options', () => {
    assert.deepEqual(itemsOf({items: [PASS, {id: 'bad id', name: 'x'}, KEY]}),
        [PASS, {id: 'key', name: 'Key', text: '', icon: 'other'}]);
    const doc = {scenes: [{items: [KEY]}, {items: [{id: 'key', name: 'Other key'}, PASS]}]};
    assert.deepEqual(itemsOfDoc(doc).map((i) => i.name), ['Key', 'Boarding pass']);
    assert.deepEqual(itemOptions(doc), [{value: 'key', label: 'Key'}, {value: 'boarding_pass', label: 'Boarding pass'}]);
    assert.deepEqual(itemOptions([KEY]), [{value: 'key', label: 'Key'}]);
    assert.deepEqual(itemOptions(null), []);
});

test('adding, editing and removing keep the list valid', () => {
    const scene = {};
    assert.equal(addItem(scene, 'Boarding pass'), 'boarding_pass');
    assert.equal(addItem(scene, 'Boarding pass'), 'boarding_pass2');
    assert.equal(addItem(scene, '  '), 'item');
    const item = scene.items[0];
    assert.equal(setItemField(item, 'name', ''), false);
    assert.equal(setItemField(item, 'name', 'x'.repeat(80)), true);
    assert.equal(item.name.length, 60);
    setItemField(item, 'text', 'y'.repeat(500));
    assert.equal(item.text.length, 400);
    setItemField(item, 'text', '  ');
    assert.equal(item.text, undefined);
    assert.equal(setItemField(item, 'icon', 'hat'), false);
    setItemField(item, 'icon', 'ticket');
    assert.equal(item.icon, 'ticket');
    assert.deepEqual(itemProblems(scene.items), []);
    scene.items.forEach((i) => assert.ok(ICONS.includes(i.icon)));
    assert.equal(removeItem(scene, 'boarding_pass2'), true);
    assert.equal(removeItem(scene, 'nothing'), false);
    removeItem(scene, 'boarding_pass');
    removeItem(scene, 'item');
    assert.equal(scene.items, undefined);
    const full = {items: Array.from({length: MAX_ITEMS}, (_, i) => ({id: `i${i}`, name: 'I'}))};
    assert.equal(addItem(full, 'One more'), null);
});

test('where an item is used: rules, conversations, house rules and screens', () => {
    const doc = airport();
    assert.deepEqual(usesOf(doc, doc.scenes[0], 'boarding_pass'), [
        {kind: 'rule', label: '1'}, {kind: 'rule', label: '2'},
        {kind: 'person', label: 'Gate agent'}, {kind: 'person', label: 'Security officer'},
        {kind: 'houserule', label: 'No boarding yet'}, {kind: 'screen', label: 'board'}]);
    assert.deepEqual(usesOf(doc, doc.scenes[0], 'key'), [{kind: 'rule', label: '4'}]);
    assert.deepEqual(usesOf(doc, doc.scenes[0], 'coin'), []);
});

test('changing an id changes every use of it, and the graph still validates', () => {
    const doc = airport();
    assert.equal(renameItem(doc, doc.scenes[0], 'boarding_pass', 'key'), false);
    assert.equal(renameItem(doc, doc.scenes[0], 'boarding_pass', 'Bad'), false);
    assert.equal(renameItem(doc, doc.scenes[0], 'boarding_pass', 'pass'), true);
    assert.deepEqual(usesOf(doc, doc.scenes[0], 'boarding_pass'), []);
    assert.equal(usesOf(doc, doc.scenes[0], 'pass').length, 6);
    assert.equal(doc.graph.rules[0].actions[0].item, 'pass');
    assert.equal(doc.graph.rules[1].on.id, 'pass');
    assert.equal(doc.scenes[0].characters[0].dialogue.lines.a.replies[0].show, 'pass');
    assert.deepEqual(doc.scenes[0].characters[1].dialogue.start[0].when, {has: 'pass'});
    assert.deepEqual(validate(doc.graph), []);

    // Another room still declares the old id: the activity's rules mean that room's item and are left alone.
    const two = airport();
    two.scenes.push({id: 'plane', items: [Object.assign({}, PASS)]});
    renameItem(two, two.scenes[0], 'boarding_pass', 'pass');
    assert.equal(two.graph.rules[0].actions[0].item, 'boarding_pass');
    assert.equal(two.scenes[0].characters[0].dialogue.lines.a.replies[0].show, 'pass');
});

test('a rule that shows an item uses it, and follows its new id', () => {
    const doc = airport();
    doc.graph.rules.push({id: 'r5', on: {on: 'start'}, once: true, actions: [{'do': 'show_item', item: 'key'}]});
    assert.deepEqual(usesOf(doc, doc.scenes[0], 'key'), [{kind: 'rule', label: '4'}, {kind: 'rule', label: '5'}]);
    assert.equal(renameItem(doc, doc.scenes[0], 'key', 'locker_key'), true);
    assert.equal(doc.graph.rules[4].actions[0].item, 'locker_key');
    assert.deepEqual(validate(doc.graph), []);
});

test('"Has an item": the registry\'s shape, and condition and choice both ways', () => {
    assert.equal(hasItemAtom.key, 'has');
    assert.equal(typeof hasItemAtom.label, 'string');
    assert.deepEqual(hasItemAtom.options(airport()).map((o) => o.value), ['boarding_pass', 'key']);
    assert.deepEqual(hasItemAtom.options(airport().scenes[0]).map((o) => o.label), ['Boarding pass', 'Key']);
    ['boarding_pass', 'key'].forEach((id) => {
        assert.equal(hasItemAtom.fromCondition(hasItemAtom.toCondition(id)), id);
    });
    assert.deepEqual(hasItemAtom.toCondition('key'), {has: 'key'});
    assert.equal(hasItemAtom.toCondition('Bad id'), null);
    assert.equal(hasItemAtom.fromCondition({ending: 'a-B'}), null);
    assert.equal(hasItemAtom.fromCondition({has: 'key', extra: 1}), null);
    assert.equal(hasItemAtom.fromCondition(null), null);
    const registered = [];
    registerAtoms((atom) => registered.push(atom));
    assert.deepEqual(registered, [hasItemAtom]);
});

test('a reply\'s show and when: a new reply each time, the old one left as it was', () => {
    const reply = {text: 'Here it is.', end: 'Boarded'};
    const shown = replyChange(reply, 'show', 'boarding_pass');
    assert.deepEqual(shown, {text: 'Here it is.', end: 'Boarded', show: 'boarding_pass'});
    assert.deepEqual(reply, {text: 'Here it is.', end: 'Boarded'});
    assert.deepEqual(replyChange(shown, 'show', ''), reply);
    const when = replyChange(reply, 'when', {has: 'key'});
    assert.deepEqual(when.when, {has: 'key'});
    assert.deepEqual(replyChange(when, 'when', null), reply);
    assert.deepEqual(replyChange(when, 'when', {}), reply);
    assert.equal(whenValue(undefined), '');
    assert.equal(whenValue({has: 'key'}), 'has:key');
    assert.equal(whenValue({not: {has: 'key'}}), 'other');
});

/** A small stand-in for the browser's document: elements with children, options, values and change listeners. */
const fakeDocument = () => {
    const make = (tag) => {
        const node = {tagName: tag.toUpperCase(), children: [], dataset: {}, listeners: {}, className: '', textContent: '',
            value: '', selected: false, attributes: {},
            append: (...kids) => {
                node.children.push(...kids);
                if (tag === 'select') {
                    const chosen = node.children.find((k) => k.selected) || node.children[0];
                    node.value = chosen ? chosen.value : '';
                }
            },
            setAttribute: (k, v) => {
                node.attributes[k] = v;
            },
            addEventListener: (type, fn) => {
                node.listeners[type] = fn;
            },
            fire: (type) => node.listeners[type](),
        };
        return node;
    };
    return {createElement: make};
};

const find = (node, action) => {
    if (node.dataset && node.dataset.action === action) {
        return node;
    }
    for (const child of node.children || []) {
        const found = find(child, action);
        if (found) {
            return found;
        }
    }
    return null;
};

test('the reply controls: the room\'s items offered, each change gives the whole new reply', () => {
    globalThis.document = fakeDocument();
    try {
        const scene = airport().scenes[0];
        const changes = [];
        const reply = {text: 'Here it is.', end: 'Boarded'};
        const root = replyControls(reply, (next) => changes.push(next), {story: scene});
        const show = find(root, 'vrroom-items-reply-show');
        const when = find(root, 'vrroom-items-reply-when');
        assert.deepEqual(show.children.map((o) => o.value), ['', 'boarding_pass', 'key']);
        assert.deepEqual(when.children.map((o) => o.value), ['', 'has:boarding_pass', 'has:key']);
        assert.equal(show.value, '');
        show.value = 'boarding_pass';
        show.fire('change');
        when.value = 'has:key';
        when.fire('change');
        when.value = '';
        when.fire('change');
        assert.deepEqual(changes, [{text: 'Here it is.', end: 'Boarded', show: 'boarding_pass'},
            {text: 'Here it is.', end: 'Boarded', when: {has: 'key'}}, {text: 'Here it is.', end: 'Boarded'}]);

        // A condition the small select cannot show is kept, and choosing it again changes nothing.
        const other = {text: 'I lost it.', end: 'Refused', when: {not: {has: 'boarding_pass'}}, show: 'gone'};
        const changes2 = [];
        const root2 = replyControls(other, (next) => changes2.push(next), {story: scene});
        const when2 = find(root2, 'vrroom-items-reply-when');
        const show2 = find(root2, 'vrroom-items-reply-show');
        assert.equal(when2.value, 'other');
        assert.equal(show2.value, 'gone');
        when2.fire('change');
        assert.deepEqual(changes2, []);

        // The shared picker, when given, takes the "Shown only if..." place.
        const changes3 = [];
        const picker = (current, onWhen) => {
            const node = document.createElement('div');
            node.dataset.action = 'picker';
            node.current = current;
            node.pick = onWhen;
            return node;
        };
        const root3 = replyControls(other, (next) => changes3.push(next), {story: scene, conditionPicker: picker});
        const mounted = find(root3, 'picker');
        assert.deepEqual(mounted.current, {not: {has: 'boarding_pass'}});
        assert.equal(find(root3, 'vrroom-items-reply-when'), null);
        mounted.pick({has: 'key'});
        assert.deepEqual(changes3[0].when, {has: 'key'});
    } finally {
        delete globalThis.document;
    }
});

test('an item kept when the room starts again is in use, and follows its new id; a note is yes or nothing', () => {
    const doc = airport();
    doc.graph.rules.push({id: 'r5', on: {on: 'event', verb: 'interacted', type: 'object', id: 'bell'},
        actions: [{'do': 'start_again', target: 's', keep: {items: ['key', 'boarding_pass'], tasks: 'all'}}]});
    assert.deepEqual(usesOf(doc, doc.scenes[0], 'key'), [{kind: 'rule', label: '4'}, {kind: 'rule', label: '5'}]);
    assert.equal(renameItem(doc, doc.scenes[0], 'key', 'locker_key'), true);
    assert.deepEqual(doc.graph.rules[4].actions[0].keep, {items: ['locker_key', 'boarding_pass'], tasks: 'all'});
    assert.deepEqual(validate(doc.graph), []);
    const item = {id: 'wren', name: 'The wren'};
    assert.equal(setItemField(item, 'note', true), true);
    assert.deepEqual(item, {id: 'wren', name: 'The wren', note: true});
    assert.deepEqual(itemProblems([item]), []);
    assert.equal(setItemField(item, 'note', false), true);
    assert.deepEqual(item, {id: 'wren', name: 'The wren'});
    assert.deepEqual(itemProblems([{...item, note: 'yes'}]), [{index: 0, problem: 'note'}]);
});
