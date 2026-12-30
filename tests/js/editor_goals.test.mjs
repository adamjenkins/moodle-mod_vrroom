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
 * The goal list of a person's AI card (editor_goals-lazy.js, drawn by editor_characters-lazy.js): rows added, removed and made
 * optional, the most there may be, keys the form does not know, a talk's own list, and the old goal text.
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_goals.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {element} from './support/page.mjs';
import {STRINGS} from './support/lang-en.mjs';
import {forgetTalks, goalsOf, newGoalId, problemsOf, withGoals} from 'mod_vrroom/editor_goals-lazy';
import {createModel} from 'mod_vrroom/editor_model-lazy';
import {init} from 'mod_vrroom/editor_characters-lazy';

globalThis.vrroomTestStrings = STRINGS;
globalThis.CSS = {escape: (text) => text};

/**
 * An element of the stand-in page that also takes texts and options.
 *
 * @param {string} tag
 * @returns {Object}
 */
const make = (tag) => {
    const one = element(tag);
    one.append = (...all) => all.forEach((child) => one.appendChild(typeof child === 'string'
        ? Object.assign(element('#text'), {textContent: child}) : child));
    one.add = (option) => one.appendChild(option);
    one.querySelector = () => null;
    return one;
};
document.createElement = make;
document.createDocumentFragment = () => make('fragment');
globalThis.Option = function(text, value) {
    return Object.assign(make('option'), {textContent: text, value: value});
};

/**
 * Everything in an element, itself first.
 *
 * @param {Object} one
 * @returns {Object[]}
 */
const all = (one) => [one].concat(one.children.flatMap(all));

/** @var {Object} The field a brain with goal lists gives (host::editor_cards()). */
const GOALS = {name: 'goals', type: 'goals', label: 'Goals', help: 'What the student does.', max: 3, maxlength: 40, default: []};

/**
 * The people list of a room with one person.
 *
 * @param {Object} person What the person has besides an id, a name, a place and a conversation.
 * @param {Object[]} [fields] The brain's fields; none: this site has no brain.
 * @param {Object} [more] {scene, graph, deps}: what else the room, the tasks and the list's helpers have.
 * @returns {Promise<Object>}
 */
const editor = async(person, fields = [{name: 'enabled', type: 'checkbox', label: 'On', default: true}, GOALS],
    more = {}) => {
    const dialogue = {start: 'a', lines: {a: {text: 'Good morning.', replies: [{text: 'Hi', next: 'l2'}]}, l2: {text: 'You again!'}}};
    const model = createModel({scenes: [Object.assign({id: 's', environment: {type: 'pack', pack: 'p', room: 'r'}, characters: [
        Object.assign({id: 'c1', name: 'Mia', place: {position: [0, 0, 0], yaw: 0}, dialogue: dialogue}, person)]}, more.scene)],
    graph: more.graph || {}});
    const region = make('div');
    const said = [];
    region.querySelector = (what) => all(region).find((one) => `[data-key="${one.dataset.key}"]` === what) || null;
    document.activeElement = null;
    const list = init(region, model, {info: {brains: fields.length ? [{key: 'ai', label: 'AI', fields: fields}] : []}},
        Object.assign({announce: (text) => said.push(text)}, more.deps));
    for (let i = 0; i < 5; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
    }
    // Drawn once more here: what breaks says so (the list itself keeps quiet while the strings load).
    list.refresh();
    const keyed = (end) => all(region).filter((one) => String(one.dataset.key || '').endsWith(end));
    return {
        model: model, region: region, said: said,
        person: () => model.getDocument().scenes[0].characters[0],
        goals: () => (model.getDocument().scenes[0].characters[0].ai || {}).goals,
        texts: () => keyed('|text').filter((one) => one.dataset.key.includes('|goals|')),
        optional: () => keyed('|optional'),
        removes: () => keyed('|remove').filter((one) => one.dataset.key.includes('|goals|')),
        adds: () => keyed('|add').filter((one) => one.dataset.key.includes('|goals|')),
        key: (end) => keyed(end)[0],
        leads: () => keyed('|leads').find((one) => one.dataset.key.includes('|goals|')),
        shows: (text) => all(region).some((one) => one.textContent === text),
        write: (input, text) => {
            input.value = text;
            input.fire('change');
        },
    };
};

test('goals are added, one of them optional, and stored with ids of their own; an empty row is not', async() => {
    const e = await editor({});
    assert.equal(e.texts().length, 1);
    assert.equal(e.removes().length, 0, 'one row cannot be removed');
    assert.ok(e.shows('Goal 1'));
    assert.ok(!e.shows(STRINGS.editorgoalsrequired), 'nothing done yet, nothing wrong yet');

    e.write(e.texts()[0], '  Orders a drink ');
    assert.deepEqual(e.goals().map((g) => [Object.keys(g), g.text]), [[['id', 'text'], 'Orders a drink']]);
    assert.match(e.goals()[0].id, /^g[0-9a-f]{8}$/);
    assert.equal(e.person().ai.enabled, true, 'the card\'s first change stores the other defaults');

    e.adds()[0].click();
    assert.equal(e.texts().length, 2);
    assert.equal(document.activeElement, e.texts()[1], 'the new row has the focus');
    assert.equal(e.goals().length, 1, 'an empty row was stored');

    e.write(e.texts()[1], 'Says thanks');
    e.optional()[1].checked = true;
    e.optional()[1].fire('change');
    assert.deepEqual(e.goals().map((g) => [g.text, g.optional]), [['Orders a drink', undefined], ['Says thanks', true]]);
    assert.equal(e.optional()[1].attributes['aria-label'], 'Optional: Goal 2');
    e.optional()[1].checked = false;
    e.optional()[1].fire('change');
    assert.ok(!('optional' in e.goals()[1]));
});

test('no more goals than the most a list may have', async() => {
    const e = await editor({ai: {goals: [{id: 'g1', text: 'One'}, {id: 'g2', text: 'Two'}]}});
    assert.equal(e.adds()[0].disabled, false);
    e.adds()[0].click();
    assert.equal(e.adds()[0].disabled, true);
    e.adds()[0].click();
    assert.equal(e.texts().length, 3);
});

test('a goal removed: the one after it has the focus, then the last one; an undo brings it back', async() => {
    const e = await editor({ai: {goals: ['One', 'Two', 'Three'].map((text, i) => ({id: `g${i}`, text: text}))}});
    e.removes()[1].click();
    assert.deepEqual(e.goals().map((g) => g.text), ['One', 'Three']);
    assert.equal(document.activeElement.value, 'Three');
    e.removes()[1].click();
    assert.equal(document.activeElement.value, 'One');
    assert.equal(e.removes().length, 0);
    e.model.undo();
    assert.deepEqual(e.texts().map((one) => one.value), ['One', 'Three']);
});

test('all optional: said by the rows and aloud', async() => {
    const e = await editor({ai: {goals: [{id: 'g1', text: 'Waves'}]}});
    assert.ok(!e.shows(STRINGS.editorgoalsrequired));
    e.optional()[0].checked = true;
    e.optional()[0].fire('change');
    assert.ok(e.shows(STRINGS.editorgoalsrequired));
    assert.deepEqual(e.said, [STRINGS.editorgoalsrequired]);
    assert.match(e.texts()[0].attributes['aria-describedby'], /-required$/);
});

test('a talk\'s own goals stand under its line, are never mixed with the others, and keep what the form does not know', async() => {
    const goals = [{id: 'g1', text: 'Asks the way', extra: {n: 1}}, {id: 'g2', text: 'Tells what was seen', opening: 'l2', mark: 7},
        {id: 'g3', text: 'Says goodbye', optional: true}];
    const e = await editor({ai: {goals: goals, closing: [{text: 'Under the mat.', opening: 'l2'}], voice: 'x'}});
    assert.ok(e.shows('When the talk opens with "You again!"'));
    assert.deepEqual(e.texts().map((one) => one.value), ['Asks the way', 'Says goodbye', 'Tells what was seen']);
    e.write(e.texts()[2], 'Tells who was seen');
    e.write(e.texts()[0], 'Asks the way out');
    assert.deepEqual(e.goals().map(({id, text, optional, opening, extra, mark}) => [id, text, optional, opening, extra, mark]), [
        ['g1', 'Asks the way out', undefined, undefined, {n: 1}, undefined],
        ['g3', 'Says goodbye', true, undefined, undefined, undefined],
        ['g2', 'Tells who was seen', undefined, 'l2', undefined, 7]]);
    e.adds()[1].click();
    e.write(e.texts()[3], 'Asks when');
    assert.equal(e.goals()[3].opening, 'l2');
    assert.deepEqual(e.person().ai.closing, [{text: 'Under the mat.', opening: 'l2'}]);
    assert.equal(e.person().ai.voice, 'x');
});

test('the line of a talk removed takes its goals and its last line with it', async() => {
    const e = await editor({ai: {goals: [{id: 'g1', text: 'Asks'}, {id: 'g2', text: 'Tells', opening: 'l2'}],
        closing: [{text: 'Bye.'}, {text: 'Under the mat.', opening: 'l2'}]}});
    e.key('|l2|removeline').click();
    assert.deepEqual(e.goals(), [{id: 'g1', text: 'Asks'}]);
    assert.deepEqual(e.person().ai.closing, [{text: 'Bye.'}]);
});

test('an old goal text stands in the first row, and becomes a list only with a change in the rows', async() => {
    const e = await editor({goal: 'Asks for\nthe key', ai: {enabled: true}});
    assert.equal(e.key('c1|goal'), undefined, 'the old field shows beside the list');
    assert.ok(e.key('c1|persona'));
    assert.equal(e.texts()[0].value, 'Asks for the key');
    e.key('|enabled').checked = false;
    e.key('|enabled').fire('change');
    assert.deepEqual(e.person().ai, {enabled: false}, 'another field made it a list');
    assert.equal(e.texts()[0].value, 'Asks for the key');
    e.adds()[0].click();
    assert.equal(e.goals(), undefined);
    e.write(e.texts()[1], 'Says thanks');
    assert.deepEqual(e.goals().map((g) => g.text), ['Asks for the key', 'Says thanks']);
    assert.equal(e.person().goal, 'Asks for\nthe key', 'what the old field held stays');
});

test('an old goal text too long for one goal: its first sentence stands in the row, and nothing is said to be wrong', async() => {
    const first = 'Orders a hot drink politely.';
    const long = `${first} ${'Then pays for it and says thank you. '.repeat(6)}`;
    const e = await editor({goal: long, ai: {enabled: true}});
    assert.equal(e.texts()[0].value, first);
    assert.ok(!e.shows(STRINGS.editorgoallong.replace('{$a}', '120')), 'too long, before anything is touched');
    assert.equal(e.goals(), undefined, 'nothing is stored before a change');
    const words = await editor({goal: 'orders a drink and '.repeat(20), ai: {enabled: true}});
    assert.ok(words.texts()[0].value.length <= 120 && /(orders|a|drink|and)$/.test(words.texts()[0].value), 'cut between words');
});

test('the last goal emptied: no list is stored, and the form says one is needed', async() => {
    const e = await editor({ai: {enabled: true, goals: [{id: 'g1', text: 'Asks'}]}});
    e.write(e.texts()[0], '');
    assert.deepEqual(e.person().ai, {enabled: true});
    assert.equal(e.texts()[0].value, '');
    assert.ok(e.shows(STRINGS.editorgoalsrequired));
});

test('a brain without a goal list keeps the old goal field', async() => {
    const e = await editor({goal: 'Asks'}, [{name: 'enabled', type: 'checkbox', label: 'On', default: true}]);
    assert.equal(e.key('c1|goal').value, 'Asks');
});

test('what the server refuses, and lists that are none', () => {
    assert.deepEqual(problemsOf([{text: 'Asks'}, {text: ' asks '}, {text: 'x'.repeat(41)}, {text: ''}], 40),
        {required: false, rows: ['', 'twice', 'long', '']});
    assert.deepEqual(goalsOf(undefined, ''), []);
    assert.deepEqual(withGoals('x', 'l2', [{id: 'g1', text: 'Asks', opening: 'l2'}]), [{id: 'g1', text: 'Asks', opening: 'l2'}]);
    assert.notEqual(newGoalId(), newGoalId());
    const c = {ai: {goals: [{id: 'g1', text: 'Asks', opening: 'l2'}]}, look: {}};
    forgetTalks(c, ['l2']);
    assert.deepEqual(c, {ai: {}, look: {}}, 'an empty list is no list');
});

test('the lines that lead to a goal: one a line, kept with the goal, only so many; no field where the brain knows none', async() => {
    const fields = [{...GOALS, leads: 2, leadlength: 20}];
    const goals = [{id: 'g1', text: 'Asks if he is OK', leads: ['My hands are shaking.']}];
    const e = await editor({ai: {enabled: true, goals: goals}}, fields);
    assert.equal(e.leads().value, 'My hands are shaking.');
    e.write(e.leads(), ' Look at me. \n\nI feel terrible.\nOne too many');
    assert.deepEqual(e.goals(), [{id: 'g1', text: 'Asks if he is OK', leads: ['Look at me.', 'I feel terrible.']}]);
    e.write(e.leads(), ' ');
    assert.deepEqual(e.goals(), [{id: 'g1', text: 'Asks if he is OK'}]);
    const without = await editor({ai: {enabled: true, goals: goals}});
    assert.equal(without.leads(), undefined);
    without.write(without.texts()[0], 'Asks how he is');
    assert.deepEqual(without.goals()[0].leads, ['My hands are shaking.'], 'kept all the same');
});

test('a goal\'s right answer, which has no field, is kept', async() => {
    const goals = [{id: 'g1', text: 'Says how often', right: 'twice a day'}];
    const e = await editor({ai: {enabled: true, goals: goals}});
    e.write(e.texts()[0], 'Says when');
    assert.deepEqual(e.goals()[0], {id: 'g1', text: 'Says when', right: 'twice a day'});
});

test('bug: Tab after a change goes to the next field: the list is drawn again once that one has the focus', async() => {
    const e = await editor({ai: {goals: [{id: 'g1', text: 'Asks'}]}});
    const next = e.key('|g1|optional');
    document.activeElement = null;
    e.region.fire('change');
    e.write(e.texts()[0], 'Asks when');
    assert.equal(e.goals()[0].text, 'Asks when');
    assert.equal(e.key('|g1|optional') === next, true, 'the next field is gone before it has the focus');
    document.activeElement = next;
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(e.key('|g1|optional') === next, false, 'the list was not drawn again');
    assert.equal(document.activeElement === e.key('|g1|optional'), true);
});

test('bug: a help icon keeps the focus when what was typed before it draws the list again', async() => {
    const WANTS = {name: 'wants', type: 'wants', label: 'Wants', help: 'What they are after.', maxlength: 50};
    const e = await editor({ai: {goals: [{id: 'g1', text: 'Asks'}]}}, [GOALS, WANTS]);
    for (const [field, help] of [['c1|persona', 'c1|persona|help'], ['c1|ai|wants|', 'c1|ai|wants|help']]) {
        const place = e.key(help);
        const icon = make('a');
        icon.closest = () => place;
        place.append(icon);
        document.activeElement = icon;
        e.write(e.key(field), 'Something');
        assert.notEqual(document.activeElement === icon, true, 'the list was not drawn again');
        assert.equal((document.activeElement || {dataset: {}}).dataset.key, e.key(help).dataset.key);
    }
});

test('what a person wants: a box for every talk and one for a talk of its own; no field where the brain knows none', async() => {
    const WANTS = {name: 'wants', type: 'wants', label: 'Wants', help: 'What they are after.', maxlength: 50, default: []};
    const goals = [{id: 'g1', text: 'Asks'}, {id: 'g2', text: 'Tells', opening: 'l2'}];
    const e = await editor({ai: {goals: goals}}, [GOALS, WANTS]);
    assert.equal(e.key('c1|ai|wants|').maxLength, 50);
    e.write(e.key('c1|ai|wants|'), ' To go home. ');
    assert.deepEqual(e.person().ai.wants, [{text: 'To go home.'}]);
    e.write(e.key('c1|ai|wants|l2'), 'A coffee.');
    assert.deepEqual(e.person().ai.wants, [{text: 'To go home.'}, {text: 'A coffee.', opening: 'l2'}]);
    assert.equal(e.key('c1|ai|wants|l2').attributes['aria-label'], 'Wants: When the talk opens with "You again!"');
    assert.deepEqual(e.goals(), goals);
    e.write(e.key('c1|ai|wants|'), '');
    assert.deepEqual(e.person().ai.wants, [{text: 'A coffee.', opening: 'l2'}]);
    e.write(e.key('c1|ai|wants|l2'), ' ');
    assert.ok(!('wants' in e.person().ai), 'an empty list is no list');

    const wants = [{text: 'To go home.'}];
    const without = await editor({ai: {goals: goals, wants: wants}});
    assert.equal(without.key('c1|ai|wants|'), undefined);
    without.write(without.texts()[0], 'Asks when');
    assert.deepEqual(without.person().ai.wants, wants, 'kept all the same');
});

test('the card of somebody who talks, of somebody silent, and of a walker with something to do at each point', async() => {
    const e = await editor({routine: {kind: 'patrol', points: [[0, 0, 0], [1, 0, 1]], pause: 4}});
    assert.equal(e.key('c1|talks').checked, true);
    assert.equal(e.key('c1|passing'), undefined);
    e.write(e.key('c1|stop|1|do'), 'reach');
    e.write(e.key('c1|stop|1|pause'), '9');
    assert.deepEqual(e.person().routine.stops, [null, {do: 'reach', pause: 9}]);
    assert.equal(e.key('c1|stop|1|do').attributes['aria-label'], 'Point 2: Does');
    e.key('c1|point|0').click();
    assert.deepEqual(e.person().routine.stops, [{do: 'reach', pause: 9}]);

    e.key('c1|talks').checked = false;
    e.key('c1|talks').fire('change');
    assert.equal('dialogue' in e.person(), false);
    ['c1|line', 'c1|summary', 'c1|directions', 'c1|leads', 'c1|guide'].forEach((key) => assert.equal(e.key(key), undefined, key));
    e.write(e.key('c1|passing'), '  I must go! ');
    assert.equal(e.person().passing, 'I must go!');

    // The AI falls back on a conversation: switched on, there is one again.
    e.key('c1|ai|enabled').checked = true;
    e.key('c1|ai|enabled').fire('change');
    assert.equal(e.person().ai.enabled, true);
    assert.equal(e.person().dialogue.lines.a.text, STRINGS.editorcharacterdefaultline);
    assert.equal('passing' in e.person(), false);
    assert.equal(e.key('c1|talks').disabled, true);
});

/**
 * Take the tick of "Talks with visitors" away.
 *
 * @param {Object} e The people list (editor()).
 */
const silence = (e) => {
    e.key('c1|talks').checked = false;
    e.key('c1|talks').fire('change');
};

/** @var {Object} A conversation with an ending. */
const CHECKIN = {start: 'a', lines: {a: {text: 'Hello', replies: [{text: 'Here', end: 'Checked_in'}]}}};

test('bug: somebody whose conversation a task or a rule needs goes on talking, and the teacher is told what needs it', async() => {
    const talk = (id) => ({on: {on: 'event', verb: 'interacted', type: 'object', id: id}, actions: [{do: 'finish'}]});
    const task = (target) => ({id: 't', type: 'interact', title: 'Get your pass', target: target});
    const cases = [
        [{objectives: [task('c1-Checked_in')], rules: []}, 'objective'],
        [{objectives: [task('c1')], rules: []}, 'objective'],
        [{objectives: [], rules: [talk('c1')]}, 'rule'],
        [{objectives: [], rules: [talk('c1-Checked_in')]}, 'rule'],
    ];
    for (const [graph, type] of cases) {
        const told = [];
        const e = await editor({dialogue: CHECKIN}, [], {graph: graph,
            deps: {tellTalkUses: (refs, name) => told.push([refs.map((ref) => ref.type), name])}});
        silence(e);
        assert.deepEqual(e.person().dialogue, CHECKIN);
        assert.equal(e.key('c1|talks').checked, true, 'the tick is back');
        assert.deepEqual(told, [[[type], 'Mia']]);
    }
    // A rule that only shows, hides or moves them needs no conversation, nor does a task with somebody else.
    const e = await editor({dialogue: CHECKIN}, [], {graph: {objectives: [task('c1-2-End')],
        rules: [{on: {on: 'start'}, actions: [{do: 'show', target: 'c1'}, {do: 'teleport', character: 'c1', target: 's'}]}]}});
    silence(e);
    assert.equal('dialogue' in e.person(), false);
});

test('bug: no house rule waits for an ending of somebody who no longer talks; they may still say its warnings', async() => {
    const e = await editor({dialogue: CHECKIN}, [], {scene: {houserules: [{id: 'h', enforcers: ['c1'],
        until: [{ending: 'c1-Checked_in'}, {cleared: 'roleplay:security:b'}]}]}});
    silence(e);
    assert.deepEqual(e.model.getDocument().scenes[0].houserules, [{id: 'h', enforcers: ['c1'],
        until: [{cleared: 'roleplay:security:b'}]}]);
});

test('the task of their own tour goes with the tour of somebody who no longer talks', async() => {
    const forgot = [];
    const e = await editor({dialogue: CHECKIN, tour: {along: 'own', stops: [{line: 'a'}]}}, [], {
        graph: {objectives: [{id: 't', type: 'interact', title: 'Take the tour', target: 'c1-Checked_in'}], rules: []},
        deps: {forgetTask: (graph, id) => forgot.push(id)}});
    silence(e);
    assert.equal('tour' in e.person(), false);
    assert.deepEqual(e.model.getDocument().graph.objectives, []);
    assert.deepEqual(forgot, ['t']);
});

test('bug: somebody with an AI this site does not have can be made silent', async() => {
    const e = await editor({ai: {enabled: true}}, []);
    assert.equal(e.key('c1|talks').checked, true);
    assert.equal(e.key('c1|talks').disabled, false, 'no card here switches the AI off');
    silence(e);
    assert.equal('dialogue' in e.person(), false);
    assert.equal(e.person().ai.enabled, false);
    assert.equal(e.key('c1|talks').checked, false);
    assert.ok(e.key('c1|passing'));
});

test('bug: picking what a walker looks at asks for that, not for a point on the floor', async() => {
    const e = await editor({routine: {kind: 'patrol', points: [[0, 0, 0], [1, 0, 1]], pause: 4}}, [],
        {deps: {view: {pickPoint: () => Promise.resolve([1, 2, 3])}}});
    e.write(e.key('c1|stop|1|look'), 'pick');
    assert.deepEqual(e.said, [STRINGS.editorstoplookhint]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(e.person().routine.stops, [null, {look: [1, 2, 3]}]);
});
