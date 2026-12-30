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
 * Things a student carries and shows, in the room (inventory.js, DESIGN-carry-and-show §4): the items of the rooms, the
 * items held (the server's list wins while it is fresh), what changed between two states (given and taken back), the
 * replies of a conversation offered by when and show, the item a show reply records, and the room it is recorded in.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/inventory.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {itemsOf, heldItems, itemChanges, itemName, heldList, replyOffered, offeredReplies, showSceneOf, iconPath,
    ICON_PATHS, DEFAULT_ICON} from 'vrroomruntime_builtin/inventory';
import {scriptedSource} from 'vrroomruntime_builtin/characters';
import {itemChangeTexts} from 'vrroomruntime_builtin/announcer';
import {evaluate} from 'vrroomruntime_builtin/graph';

/** Two rooms of an airport: the pass is declared in both (the first room's wins), the hall has a coin too. */
const SCENES = [
    {id: 'checkin', items: [
        {id: 'boarding_pass', name: 'Boarding pass', text: 'Gate 7, boarding at {time:boarding}.', icon: 'ticket'},
        {id: 'Bad id', name: 'Left out'},
        {id: 'no_name'},
    ]},
    {id: 'hall', items: [
        {id: 'boarding_pass', name: 'Another pass', icon: 'card'},
        {id: 'coin', name: 'Coin', icon: 'doubloon'},
    ]},
    {id: 'gate'},
];

test('the items of the rooms: the first room wins an id, malformed entries are left out, the icon is filled in', () => {
    const defs = itemsOf(SCENES);
    assert.deepEqual(Array.from(defs.keys()), ['boarding_pass', 'coin']);
    assert.deepEqual(defs.get('boarding_pass'),
        {id: 'boarding_pass', name: 'Boarding pass', text: 'Gate 7, boarding at {time:boarding}.', icon: 'ticket'});
    assert.deepEqual(defs.get('coin'), {id: 'coin', name: 'Coin', text: '', icon: DEFAULT_ICON});
    assert.equal(itemsOf([{id: 'plain'}]).size, 0);
    assert.equal(itemsOf(null).size, 0);
    // Every icon of room_items::ICONS has a picture; an unknown one gets the default's.
    ['ticket', 'card', 'key', 'document', 'badge', 'coin', 'map', 'bag', 'phone', 'other'].forEach((icon) => {
        assert.equal(typeof ICON_PATHS[icon], 'string', icon);
        assert.equal(iconPath(icon), ICON_PATHS[icon]);
    });
    assert.equal(iconPath('doubloon'), ICON_PATHS.other);
    assert.equal(iconPath('constructor'), ICON_PATHS.other);
});

test('the items held: the server\'s list while it is fresh, else the browser\'s own evaluation', () => {
    const local = {items: ['coin', 'boarding_pass']};
    const server = {items: ['boarding_pass']};
    assert.deepEqual(heldItems(local, server, true), ['boarding_pass']);
    // A local event newer than the server's state: the browser's own evaluation for the moment, sorted.
    assert.deepEqual(heldItems(local, server, false), ['boarding_pass', 'coin']);
    // A server state without items (an older server): the local list.
    assert.deepEqual(heldItems(local, {hidden: []}, true), ['boarding_pass', 'coin']);
    // A fresh server state that holds nothing wins over a local give (the browser never grants).
    assert.deepEqual(heldItems(local, {items: []}, true), []);
    assert.deepEqual(heldItems(null, null, false), []);
    assert.deepEqual(heldItems({items: ['b', 'a', 'b', 7]}, null, false), ['a', 'b']);
});

test('what changed: the items given and the items taken back, nothing when the same', () => {
    assert.deepEqual(itemChanges([], ['boarding_pass']), {given: ['boarding_pass'], taken: []});
    assert.deepEqual(itemChanges(['boarding_pass'], []), {given: [], taken: ['boarding_pass']});
    assert.deepEqual(itemChanges(['boarding_pass', 'coin'], ['coin', 'key']), {given: ['key'], taken: ['boarding_pass']});
    assert.deepEqual(itemChanges(['coin'], ['coin']), {given: [], taken: []});
    assert.deepEqual(itemChanges(undefined, null), {given: [], taken: []});
});

test('the words for a change are asked only when something changed', async() => {
    assert.deepEqual(await itemChangeTexts(['coin'], ['coin'], itemsOf(SCENES)), []);
    assert.deepEqual(await itemChangeTexts(null, [], itemsOf(SCENES)), []);
    // The node tests' core/str gives no words: nothing empty is said.
    assert.deepEqual(await itemChangeTexts([], ['coin'], itemsOf(SCENES)), []);
    // A room can leave out what is taken back (the graph's quiet_take); what is given is said all the same.
    globalThis.vrroomTestStrings = {itemgiven: 'given', itemtaken: 'taken'};
    assert.deepEqual(await itemChangeTexts(['coin'], ['key'], itemsOf(SCENES)), ['given', 'taken']);
    assert.deepEqual(await itemChangeTexts(['coin'], ['key'], itemsOf(SCENES), true), ['given']);
    delete globalThis.vrroomTestStrings;
});

test('the items held, to show: in the held order, the text filled, an undeclared id named by its words', () => {
    const defs = itemsOf(SCENES);
    assert.equal(itemName(defs, 'boarding_pass'), 'Boarding pass');
    assert.equal(itemName(defs, 'lost_key'), 'lost key');
    const list = heldList(['boarding_pass', 'lost_key'], defs, (t) => t.replace('{time:boarding}', '12:08'));
    assert.deepEqual(list, [
        {id: 'boarding_pass', name: 'Boarding pass', text: 'Gate 7, boarding at 12:08.', icon: 'ticket'},
        {id: 'lost_key', name: 'lost key', text: '', icon: DEFAULT_ICON},
    ]);
    assert.equal(heldList(['boarding_pass'], defs)[0].text, 'Gate 7, boarding at {time:boarding}.');
});

test('a reply is offered while its when holds and while the item it shows is held', () => {
    const holding = {items: new Set(['boarding_pass']), objectives: ['checkin']};
    const empty = {items: []};
    assert.equal(replyOffered({text: 'Hello', next: 'a'}, empty), true);
    assert.equal(replyOffered({text: 'Here it is.', show: 'boarding_pass', next: 'a'}, holding), true);
    assert.equal(replyOffered({text: 'Here it is.', show: 'boarding_pass', next: 'a'}, empty), false);
    assert.equal(replyOffered({text: 'Done', when: {objective: 'checkin'}, end: 'x'}, holding), true);
    assert.equal(replyOffered({text: 'Done', when: {objective: 'checkin'}, end: 'x'}, empty), false);
    // Both: the when and the item.
    const both = {text: 'Both', when: {objective: 'checkin'}, show: 'boarding_pass', end: 'x'};
    assert.equal(replyOffered(both, holding), true);
    assert.equal(replyOffered(both, {items: ['boarding_pass']}), false);
    assert.equal(replyOffered(both, {objectives: ['checkin']}), false);
    // A show that is not an id is never offered; nor is no reply.
    assert.equal(replyOffered({text: 'Odd', show: 5, end: 'x'}, holding), false);
    assert.equal(replyOffered(null, holding), false);
    const replies = [{text: 'a', next: 'x'}, {text: 'b', show: 'coin', next: 'x'}, {text: 'c', when: {has: 'boarding_pass'},
        next: 'x'}];
    assert.deepEqual(offeredReplies(replies, holding).map((e) => e.index), [0, 2]);
    assert.deepEqual(offeredReplies(replies, {items: ['coin']}).map((e) => e.index), [0, 1]);
    assert.deepEqual(offeredReplies(undefined, holding), []);
});

/** The gate agent: "Your boarding pass, please." with a show reply, a reply by condition and a plain one. */
const GATE = {start: 'ask', lines: {
    ask: {text: 'Your boarding pass, please.', replies: [
        {text: 'Here it is.', show: 'boarding_pass', next: 'thanks'},
        {text: 'I checked in online.', when: {objective: 'checkin'}, end: 'Online'},
        {text: 'I lost it.', end: 'Lost'},
    ]},
    thanks: {text: 'Thank you. Show it again?', replies: [
        {text: 'Sure.', show: 'boarding_pass', end: 'Shown_twice'},
        {text: 'No.', end: 'Boarded'},
    ]},
}};

test('a conversation offers only the replies that hold, and a show reply records the item before going on', () => {
    let facts = {items: ['boarding_pass']};
    const shown = [];
    const source = scriptedSource(GATE, {facts: () => facts, show: (id) => {
        shown.push(id);
        // A rule on "showed item" takes the pass back (DESIGN-carry-and-show §2).
        facts = {items: []};
    }});
    const first = source.start();
    assert.deepEqual(first.replies, ['Here it is.', 'I lost it.']);
    assert.deepEqual(first.shows, ['boarding_pass', '']);
    assert.equal(first.shown, undefined);
    // The first reply offered is the show reply: the item is recorded, then the next line is read with the new facts.
    const next = source.choose(0);
    assert.deepEqual(shown, ['boarding_pass']);
    assert.equal(next.shown, 'boarding_pass');
    assert.equal(next.text, 'Thank you. Show it again?');
    assert.deepEqual(next.replies, ['No.']);
    assert.equal(next.shows, undefined);
    // choose() counts the replies offered: the only one is "No.".
    assert.deepEqual(source.choose(0), {text: '', gesture: '', replies: [], ending: 'Boarded'});
    assert.equal(source.choose(0), null);
});

test('a show reply that ends the conversation records the item, then the ending', () => {
    const facts = {items: ['boarding_pass'], objectives: ['checkin']};
    const calls = [];
    const source = scriptedSource(GATE, {facts: () => facts, show: (id) => calls.push('show ' + id)});
    assert.deepEqual(source.start().replies, ['Here it is.', 'I checked in online.', 'I lost it.']);
    source.choose(0);
    const end = source.choose(0);
    assert.deepEqual(calls, ['show boarding_pass', 'show boarding_pass']);
    assert.deepEqual(end, {text: '', gesture: '', replies: [], ending: 'Shown_twice', shown: 'boarding_pass'});
});

test('with nothing held the show reply is not offered, and a conversation without items is as before', () => {
    const source = scriptedSource(GATE, {facts: () => ({items: []})});
    const first = source.start();
    assert.deepEqual(first, {text: 'Your boarding pass, please.', gesture: '', replies: ['I lost it.'], ending: ''});
    assert.deepEqual(source.choose(0), {text: '', gesture: '', replies: [], ending: 'Lost'});
    // No facts at all: no item is held, no when holds.
    const bare = scriptedSource(GATE);
    assert.deepEqual(bare.start().replies, ['I lost it.']);
});

test('a showed item is recorded in the room that declares it', () => {
    assert.equal(showSceneOf('coin', 'hall', SCENES), 'hall');
    // The gate declares no items: the first room that declares the pass.
    assert.equal(showSceneOf('boarding_pass', 'gate', SCENES), 'checkin');
    assert.equal(showSceneOf('boarding_pass', 'hall', SCENES), 'hall');
    // An item no room declares: the current room (the server refuses it).
    assert.equal(showSceneOf('lost_key', 'gate', SCENES), 'gate');
    assert.equal(showSceneOf('lost_key', null, []), null);
});

test('the browser\'s own evaluation gives and takes as the server does, and its list is what heldItems() shows', () => {
    const graph = {schema: 'vrroom-graph/1', objectives: [], rules: [
        {id: 'give', on: {on: 'event', verb: 'interacted', type: 'object', id: 'agent-Checked_in'},
            actions: [{do: 'give', item: 'boarding_pass'}]},
        {id: 'take', on: {on: 'event', verb: 'showed', type: 'item', id: 'boarding_pass'}, once: false,
            actions: [{do: 'take', item: 'boarding_pass'}]},
    ]};
    const given = evaluate(graph, [{verb: 'interacted', type: 'object', id: 'agent-Checked_in', scene: 'checkin', fraction: null}]);
    assert.deepEqual(heldItems(given, null, false), ['boarding_pass']);
    const taken = evaluate(graph, [{verb: 'interacted', type: 'object', id: 'agent-Checked_in', scene: 'checkin', fraction: null},
        {verb: 'showed', type: 'item', id: 'boarding_pass', scene: 'checkin', fraction: null}]);
    assert.deepEqual(heldItems(taken, null, false), []);
    assert.deepEqual(itemChanges(heldItems(given, null, false), heldItems(taken, null, false)),
        {given: [], taken: ['boarding_pass']});
});

test('notes come after the other things, each in the order they were given', () => {
    const defs = itemsOf([{items: [{id: 'n_wren', name: 'The wren', note: true}, {id: 'lamp', name: 'Lamp'},
        {id: 'n_finch', name: 'The finch', note: true}, {id: 'key', name: 'Key', note: false}]}]);
    const list = heldList(['n_wren', 'lamp', 'n_finch', 'key'], defs);
    assert.deepEqual(list.map((item) => [item.id, item.note]),
        [['lamp', undefined], ['key', undefined], ['n_wren', true], ['n_finch', true]]);
});
