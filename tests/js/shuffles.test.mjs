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
 * What comes in a random order: the orders are the server's, a visit shows them, and the room editor writes them.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/shuffles.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deal, shufflesOf} from 'vrroomruntime_builtin/shuffles';
import {validate} from 'vrroomruntime_builtin/graph';
import {describe} from 'vrroomruntime_builtin/previewstate';
import * as editor from 'mod_vrroom/editor_shuffles-lazy';
import {fromCondition, toCondition} from 'mod_vrroom/editor_conditions-lazy';

globalThis.window = Object.assign(globalThis.window || {}, {setInterval: () => 0, clearInterval: () => null,
    setTimeout: () => 0, clearTimeout: () => null, addEventListener: () => null, removeEventListener: () => null});
globalThis.document = globalThis.document || {addEventListener: () => null, removeEventListener: () => null,
    visibilityState: 'visible'};
const {createSession} = await import('vrroomruntime_builtin/session');

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const PLACES = ['mill', 'bridge', 'tower'];
const graph = (extra = {}) => ({schema: 'vrroom-graph/1',
    objectives: PLACES.map((id) => ({id: `to-${id}`, type: 'visit_zone', title: `To the ${id}`, zone: id, points: 1,
        required: true})),
    shuffles: [{id: 'race', name: 'The race', cards: PLACES.map((id) => ({id, task: `to-${id}`, shows: [`sign-${id}`],
        words: {clue: `The ${id}!`}, things: {goes: `spot-${id}`}})), ...extra}],
    rules: [{id: 'r', on: {on: 'card_done', shuffle: 'race'}, actions: [{'do': 'say', text: '{card:race.next.clue}'}]},
        {id: 'again', on: {on: 'event', verb: 'interacted', type: 'object', id: 'bell'}, once: false,
            actions: [{'do': 'start_again', target: 'gate'}]}]});

test('the orders are those of the server (tests/local/graph/shuffles_test.php reads the same file)', () => {
    const {cases} = JSON.parse(read('tests/fixtures/shuffles/orders.json'));
    assert.ok(cases.length > 20);
    cases.forEach(({seed, round, cards, order, take, first, last}) => {
        const one = shufflesOf({shuffles: [{id: 'race', take, first, last,
            cards: Array.from({length: cards}, (_, i) => ({id: `c${i + 1}`, words: {a: 'b'}}))}]}).get('race');
        assert.deepEqual(deal(one, seed, round), order);
    });
});

test('a visit: one task after another, texts about the next card, another order when the room starts again', () => {
    const session = createSession({graph: graph(), cmid: 1, attemptid: 0, contextid: 1, preview: true, seeds: {own: 5, shared: 5}});
    session.active = true;
    const order = deal(shufflesOf(graph()).get('race'), 5, 1);
    const said = [];
    session.on((message) => said.push(...(message.effects || []).map((e) => e.text).filter(Boolean)));
    const state = () => session.getState();
    const open = () => PLACES.filter((id) => !state().hidden.has(`to-${id}`));
    assert.deepEqual(open(), [order[0]]);
    assert.equal(session.fill('{card:race.next.clue} {card:race.1.goes}'), `The ${order[0]}! spot-${order[0]}`);
    session.record('entered', 'zone', order[0], 'room');
    assert.deepEqual(said, [`The ${order[1]}!`]);
    assert.equal(session.conditionFacts().shuffles.race.next, order[1]);
    session.record('interacted', 'object', 'bell', 'room');
    const second = session.conditionFacts().shuffles.race;
    assert.deepEqual(second.done, []);
    assert.notDeepEqual(second.order, order);
});

test('a visit in which only some of the cards come has only their tasks', () => {
    const session = createSession({graph: graph({take: 2}), cmid: 1, attemptid: 0, contextid: 1, preview: true,
        seeds: {own: 5, shared: 5}});
    const {order} = session.conditionFacts().shuffles.race;
    assert.equal(order.length, 2);
    assert.deepEqual(session.getState().objectives.map((o) => o.id).sort(), order.map((id) => `to-${id}`).sort());
});

test('the preview panel says a condition on a card in words', () => {
    const words = {condcardnext: 'the card {a} next', condcardplace: 'the card {card} in place {place}',
        condshuffleover: 'every card of {a} done'};
    assert.equal(describe({shuffle: 'race', card: 'mill', is: 'next'}, {}, words), 'the card mill next');
    assert.equal(describe({shuffle: 'race', card: 'mill', place: 2}, {}, words), 'the card mill in place 2');
    assert.equal(describe({shuffle: 'race', is: 'over'}, {}, words), 'every card of race done');
});

test('the room editor builds an order that is valid: a card per task, a clue on every card', () => {
    const doc = {graph: {...graph(), shuffles: undefined, rules: []}, scenes: []};
    const order = editor.addShuffle(doc.graph);
    editor.addCard(doc.graph, order);
    assert.deepEqual(order.cards.map((card) => card.task), ['to-mill', 'to-bridge', 'to-tower']);
    assert.equal(editor.addKey(order, 'text', ''), 'clue');
    order.cards.forEach((card) => editor.setValue(card, 'clue', 'text', card.id));
    assert.equal(editor.addKey(order, 'number', 0), 'number');
    editor.setValue(order.cards[1], 'number', 'number', '2.5');
    assert.equal(order.cards[1].things.number, 2.5);
    doc.graph.rules = [{id: 'r', on: {on: 'card_done', shuffle: 'order'},
        actions: [{'do': 'say', text: '{card:order.next.clue}'}]}];
    assert.deepEqual(validate(doc.graph), []);

    assert.equal(editor.renameKey(doc, order, 'clue', 'Two words'), false);
    assert.equal(editor.renameKey(doc, order, 'clue', 'number'), false);
    assert.equal(editor.renameKey(doc, order, 'clue', 'hint'), true);
    assert.equal(doc.graph.rules[0].actions[0].text, '{card:order.next.hint}');
    assert.deepEqual(validate(doc.graph), []);
    assert.equal(editor.isUsed(doc, 'order'), true);
    assert.equal(editor.isUsed({graph: {rules: []}, scenes: []}, 'order'), false);

    order.first = 'card1';
    order.take = 2;
    editor.removeCard(order, 0);
    assert.deepEqual([order.first, order.take, order.cards.length], [undefined, undefined, 2]);
    editor.forgetCardTask(doc.graph, 'to-tower');
    assert.equal(order.cards[1].task, undefined);
});

test('a condition on a card goes through the picker unchanged', () => {
    [{shuffle: 'race', card: 'mill', is: 'next'}, {shuffle: 'race', card: 'mill', is: 'drawn'},
        {shuffle: 'race', card: 'mill', place: 3},
        {shuffle: 'race', is: 'over'}, {not: {shuffle: 'race', card: 'mill', is: 'done'}}].forEach((when) => {
        const read = fromCondition(when);
        assert.ok(read, JSON.stringify(when));
        assert.deepEqual(toCondition(read), when);
    });
});

test('every word the section and the choices ask for is in the lang file', () => {
    const have = new Set([...read('lang/en/vrroom.php').matchAll(/^\$string\['([^']+)'\]/gm)].map((m) => m[1]));
    const asked = [...read('amd/src/editor_shuffles-lazy.js').match(/const STRINGS = \[([\s\S]*?)\];/)[1].matchAll(/'([a-z_]+)'/g)]
        .map((m) => m[1]).concat(editor.cardAtom.label, editor.cardAtom.isLabel, editor.cardAtom.is.slice(0, 4).map((is) => is[1]),
            'shuffleref_next', 'shuffleref_here', 'storypickcardover');
    assert.deepEqual(asked.flat().filter((key) => !have.has(key)), []);
});
