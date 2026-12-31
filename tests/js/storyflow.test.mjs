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
 * The Story tab's pure parts (DESIGN-story-editor.md stage 1): the airport's story as a flow (editor_storyflow), the
 * condition picker's rows (editor_conditions) and the room clock (editor_clock), and that reading a story changes
 * nothing in it, for every room and graph fixture of the repository.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/storyflow.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const {storyFlow, linksOf, describeCondition, namesOf, endingOf, layoutFlow, nodeWords, wrapLabel, BACKGROUND} =
    await import('mod_vrroom/editor_storyflow-lazy');
const {fromCondition, toCondition, fromList, toList, endingsOf, atoms, registerAtom} =
    await import('mod_vrroom/editor_conditions-lazy');
const {timeNameOf, renameTime, setTime, setDeadline, removeTime, usesOfTime, sortTimes} =
    await import('mod_vrroom/editor_clock-lazy');

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const airport = () => read('../fixtures/story/airport-cm1146.json');
const t = (key, params) => key + (params ? JSON.stringify(params) : '');
const has = (flow, from, to, why) => flow.edges.some((e) => e.from.kind === from[0] && e.from.id === from[1] &&
    e.to.kind === to[0] && e.to.id === to[1] && e.why === why);

test('the airport as a flow: its clock, people, tasks, house rules, rules and screens, and how they lead on', () => {
    const flow = storyFlow(airport());
    const ids = (kind) => flow.nodes.filter((n) => n.kind === kind).map((n) => n.id);
    assert.deepEqual(ids('time'), ['boarding', 'departure'], 'the clock by time');
    assert.ok(ids('person').includes('c-airport-checkin-agent'));
    assert.deepEqual(ids('houserule'), ['hr-security', 'hr-checkin-first', 'hr-no-return']);
    assert.deepEqual(ids('rule'), ['boardingcall', 'missed', 'boarded']);
    assert.ok(ids('screen').includes('gate7'));
    // Check-in's ending completes the check-in task and clears "check in first".
    assert.ok(has(flow, ['person', 'c-airport-checkin-agent'], ['objective', 'talk-checkin-agent-checked-in'], 'completes'));
    assert.ok(has(flow, ['person', 'c-airport-checkin-agent'], ['houserule', 'hr-checkin-first'], 'until'));
    // The officer opens by whether the student checked in; no return is in force once security is cleared.
    assert.ok(has(flow, ['person', 'c-airport-checkin-agent'], ['person', 'c-airport-security-officer'], 'opens'));
    assert.ok(has(flow, ['houserule', 'hr-security'], ['houserule', 'hr-no-return'], 'from'));
    // The boarding call comes at boarding; boarding comes after showing the pass; boarding ends the attempt.
    assert.ok(has(flow, ['time', 'boarding'], ['rule', 'boardingcall'], 'when'));
    assert.ok(has(flow, ['objective', 'ready'], ['objective', 'board'], 'after'));
    assert.ok(has(flow, ['objective', 'board'], ['rule', 'boarded'], 'when'));
    assert.ok(has(flow, ['time', 'departure'], ['screen', 'gate7'], 'shows'));
    const {needs} = linksOf(flow, {kind: 'objective', id: 'board'});
    assert.deepEqual(needs.map((e) => e.from.id), ['ready']);
    // Every box has a place, columns left to right.
    const layout = layoutFlow(flow);
    assert.equal(layout.boxes.size, flow.nodes.length);
    assert.ok(layout.boxes.get('time:boarding').x < layout.boxes.get('person:c-airport-checkin-agent').x);
});

test('the boxes say what a teacher needs: readable rules, an optional tag, the background in one box', () => {
    const doc = airport();
    const flow = storyFlow(doc);
    const names = namesOf(doc, flow.scene);
    const node = (kind, id) => flow.nodes.find((n) => n.kind === kind && n.id === id);
    // A rule is named by when it starts and what it does, not by its id.
    const call = nodeWords(node('rule', 'boardingcall'), names, t);
    assert.equal(call.label, 'storyruleat{"time":"boarding"}');
    assert.equal(call.sub, 'storydo_say');
    assert.match(nodeWords(node('rule', 'boarded'), names, t).label, /^storyruledone/);
    // An optional task carries a tag and loses "Optional:" from its name.
    const optional = flow.nodes.filter((n) => n.tag === 'optional');
    assert.ok(optional.length >= 4);
    optional.forEach((n) => assert.doesNotMatch(n.label, /^optional/i, n.label));
    assert.equal(node('objective', 'board').tag, undefined, 'boarding is required');
    // The people with one line and no links share one box; those left with the same name are told apart.
    const background = node('person', BACKGROUND);
    assert.ok(background, 'a background box');
    const members = background.members.map((m) => m.id);
    ['c-airport-traveller-1', 'c-airport-cleaner', 'c-airport-pilot', 'c-airport-security-officer-2']
        .forEach((id) => assert.ok(members.includes(id), id));
    assert.ok(!members.includes('c-airport-security-officer'), 'the officer who talks keeps a box');
    assert.equal(node('person', 'c-airport-traveller-1'), undefined);
    const travellers = flow.nodes.filter((n) => n.kind === 'person' && n.label === 'Traveller');
    assert.ok(travellers.length >= 2);
    travellers.forEach((n) => assert.ok(n.detail && n.detail.startsWith('“'), n.id));
    assert.equal(new Set(travellers.map((n) => n.detail)).size, travellers.length, 'each told apart');
    assert.match(nodeWords(background, names, t).label, /storybackground/);
    // Every arrow still has both its ends drawn.
    const layout = layoutFlow(flow);
    flow.edges.forEach((e) => assert.ok(layout.boxes.has(e.from.kind + ':' + e.from.id) &&
        layout.boxes.has(e.to.kind + ':' + e.to.id)));
    // The whole airport fits in about 1300 pixels.
    assert.ok(layout.width <= 1300, `${layout.width} wide`);
    // Labels wrap to two lines at most.
    assert.deepEqual(wrapLabel('Tell the check-in agent you are meeting someone', 24),
        ['Tell the check-in agent', 'you are meeting someone']);
    assert.equal(wrapLabel('Ask the security officer what is allowed through and why', 24).length, 2);
    assert.ok(wrapLabel('Ask the security officer what is allowed through and why', 24)[1].endsWith('…'));
});

test('a rule that waits for several tasks has an arrow from each and names them all', () => {
    const doc = airport();
    const rule = doc.graph.rules.find((r) => r.id === 'boarded');
    rule.on.and = ['ready'];
    const flow = storyFlow(doc);
    assert.ok(has(flow, ['objective', 'board'], ['rule', 'boarded'], 'when'));
    assert.ok(has(flow, ['objective', 'ready'], ['rule', 'boarded'], 'when'));
    const names = namesOf(doc, flow.scene);
    const {label} = nodeWords(flow.nodes.find((n) => n.kind === 'rule' && n.id === 'boarded'), names, t);
    assert.ok(label.includes(names.objective.get('board')) && label.includes(names.objective.get('ready')), label);
});

test('conditions in words, from the story\'s own names', () => {
    const doc = airport();
    const scene = doc.scenes[0];
    const names = namesOf(doc, scene);
    const chars = scene.characters;
    assert.equal(endingOf(chars, 'c-airport-checkin-agent-Checked_in').name, 'Checked in');
    assert.equal(describeCondition({time: 'boarding', is: 'before'}, names, chars, t), 'storycondbefore{"time":"boarding"}');
    assert.match(describeCondition({ending: 'c-airport-checkin-agent-Checked_in'}, names, chars, t), /Checked in/);
    assert.match(describeCondition({not: {objective: 'board'}}, names, chars, t), /storycondnot/);
    assert.equal(describeCondition({round: 2, is: 'from'}, names, chars, t), 'storycondround_from{"round":2}');
    assert.equal(describeCondition({round: 1, is: 'only'}, names, chars, t), 'storycondround_only{"round":1}');
});

test('the picker\'s rows: an atom, a not, all/any of atoms; anything deeper is left as it is', () => {
    const cases = [
        {ending: 'c-x-Done'},
        {not: {objective: 'a'}},
        {time: 'boarding', is: 'before'},
        {all: [{ending: 'c-x-Done'}, {not: {time: 'departure', is: 'after'}}]},
        {any: [{objective: 'a'}, {objective: 'b'}]},
        {round: 2, is: 'from'},
        {all: [{not: {round: 1, is: 'only'}}, {objective: 'a'}]},
    ];
    cases.forEach((c) => assert.deepEqual(toCondition(fromCondition(c)), c, JSON.stringify(c)));
    assert.equal(fromCondition({all: [{any: [{objective: 'a'}]}]}), null);
    assert.equal(fromCondition({not: {not: {objective: 'a'}}}), null);
    assert.deepEqual(fromCondition(null), {mode: 'all', rows: []});
    assert.equal(toCondition({mode: 'all', rows: [{key: 'ending', value: ''}]}), null, 'a row not chosen yet is no condition');
    // A house rule's list: one entry a row.
    const until = [{ending: 'c-x-Through'}, {cleared: 'roleplay:security:b'}];
    assert.deepEqual(toList(fromList(until)), until);
    // The endings the people have, and an atom another feature adds.
    assert.ok(endingsOf(airport().scenes[0]).some((e) => e.value === 'c-airport-checkin-agent-Checked_in'));
    // A person who talks with the AI offers goal and effort as conditions too.
    const ann = {characters: [{id: 'c-ann', name: 'Ann', ai: {enabled: true},
        dialogue: {start: 'a', lines: {a: {text: 'Hi', replies: [{text: 'Bye', end: 'goal'}]}}}}]};
    assert.deepEqual(endingsOf(ann).map((e) => e.value), ['c-ann-goal', 'c-ann-effort', 'c-ann-ask-again', 'c-ann-slower', 'c-ann-not-understood']);
    ann.characters[0].ai.enabled = false;
    assert.deepEqual(endingsOf(ann).map((e) => e.value), ['c-ann-goal']);
    registerAtom({key: 'has', label: 'Has an item', options: () => [{value: 'pass', label: 'Boarding pass'}]});
    assert.ok(atoms().some((a) => a.key === 'has'));
    assert.deepEqual(toCondition(fromCondition({has: 'pass'})), {has: 'pass'});
});

test('the room clock: names from words, a rename reaches every use, a used time cannot go', () => {
    assert.equal(timeNameOf('Boarding call'), 'boarding_call');
    assert.equal(timeNameOf('9 lives'), 'lives');
    assert.equal(timeNameOf('!!'), '');
    const doc = airport();
    const scene = doc.scenes[0];
    const before = usesOfTime(doc, 'boarding');
    assert.ok(before >= 3, `boarding is used ${before} times`);
    assert.equal(renameTime(doc, scene, 'boarding', 'departure'), false, 'taken');
    assert.equal(renameTime(doc, scene, 'boarding', 'boarding_call'), true);
    assert.equal(usesOfTime(doc, 'boarding'), 0);
    assert.equal(usesOfTime(doc, 'boarding_call'), before);
    assert.equal(doc.graph.rules.find((r) => r.id === 'boardingcall').on.time, 'boarding_call');
    assert.ok(JSON.stringify(scene).includes('{time:boarding_call}'));
    assert.deepEqual(Object.keys(scene.clock.times), ['boarding_call', 'departure'], 'in its place');
    // And back: the document is as it was.
    renameTime(doc, scene, 'boarding_call', 'boarding');
    assert.deepEqual(doc, airport());
    assert.equal(removeTime(doc, scene, 'boarding'), false, 'used');
    assert.equal(setTime(scene, 'late', 30), true);
    setDeadline(scene, 'late', true);
    assert.deepEqual(scene.clock.deadlines, ['departure', 'late']);
    assert.equal(removeTime(doc, scene, 'late'), true);
    assert.deepEqual(scene.clock.deadlines, ['departure']);
    // A clock left with no time goes, so a room without one stays without one.
    const bare = {scenes: [{id: 's'}], graph: {}};
    setTime(bare.scenes[0], 'one', 5);
    removeTime(bare, bare.scenes[0], 'one');
    assert.deepEqual(bare.scenes[0], {id: 's'});
    assert.deepEqual(sortTimes([{name: 'b', minutes: 1}, {name: 'a', minutes: 2}], {key: 'name', dir: -1}).map((r) => r.name),
        ['b', 'a']);
});

/**
 * Freeze a value and everything in it.
 *
 * @param {*} value
 * @returns {*}
 */
const deepFreeze = (value) => {
    if (value && typeof value === 'object') {
        Object.values(value).forEach(deepFreeze);
        Object.freeze(value);
    }
    return value;
};

test('reading a story changes nothing in it: every room, graph and story fixture, frozen, through the flow', () => {
    const dirs = ['../fixtures/rooms-2026-12-13/', '../fixtures/graph/', '../fixtures/graphvalidate/', '../fixtures/story/'];
    let count = 0;
    dirs.forEach((dir) => readdirSync(new URL(dir, import.meta.url)).filter((f) => f.endsWith('.json')).forEach((f) => {
        const raw = read(dir + f);
        const doc = {
            scenes: (raw.scenes || []).map((s) => (s && s.scene ? s.scene : s)),
            graph: raw.graph || {},
        };
        const copy = JSON.parse(JSON.stringify(doc));
        deepFreeze(doc);
        const flow = storyFlow(doc);
        layoutFlow(flow);
        flow.nodes.forEach((n) => linksOf(flow, n));
        assert.deepEqual(doc, copy, f);
        count++;
    }));
    assert.ok(count > 60, `${count} fixtures`);
});

test('a conversation\'s openings: read from the stored start, set back, and a plain start when none is left', async() => {
    const {normalise, saved, openingsOf, setOpenings, MAX_OPENINGS} = await import('mod_vrroom/editor_dialogue-lazy');
    const scene = airport().scenes[0];
    const officer = scene.characters.find((c) => c.id === 'c-airport-security-officer');
    const d = normalise(officer.dialogue, '');
    const {rules, otherwise} = openingsOf(d);
    assert.ok(rules.length >= 1, 'the officer opens by condition');
    rules.forEach((r) => assert.ok(r.when && d.lines[r.line]));
    // Set back as read: stored exactly as it was.
    assert.equal(setOpenings(d, rules, otherwise), true);
    assert.deepEqual(saved(d), officer.dialogue);
    // A rule needs a condition and a line of the conversation.
    assert.equal(setOpenings(d, [{when: null, line: otherwise}], otherwise), false);
    assert.equal(setOpenings(d, [{when: {objective: 'board'}, line: 'nosuchline'}], otherwise), false);
    assert.equal(setOpenings(d, Array(MAX_OPENINGS).fill({when: {objective: 'board'}, line: otherwise}), otherwise), false);
    // No rule left: the start is a line again.
    assert.equal(setOpenings(d, [], otherwise), true);
    assert.equal(saved(d).start, otherwise);
    // A person with a plain start gets openings.
    const agent = scene.characters.find((c) => c.id === 'c-airport-checkin-agent');
    const a = normalise(agent.dialogue, '');
    const first = openingsOf(a).otherwise;
    const other = Object.keys(a.lines).find((id) => id !== first);
    assert.equal(setOpenings(a, [{when: {time: 'boarding', is: 'after'}, line: other}], first), true);
    assert.deepEqual(saved(a).start, [{when: {time: 'boarding', is: 'after'}, line: other}, {line: first}]);
});

test('an atom registered with a label getter keeps it live (VR Assign\'s "Has an item" loads its words later)', () => {
    const words = {now: 'has'};
    registerAtom({key: 'livelabel', get label() {
        return words.now;
    }, options: () => []});
    words.now = 'Has an item';
    assert.equal(atoms(['livelabel'])[0].label, 'Has an item');
});

test('an atom whose label is a lang key has it loaded with the picker\'s words (not shown as "itemsconditionhas")', async() => {
    const {loadWords} = await import('mod_vrroom/editor_conditions-lazy');
    registerAtom({key: 'haskey', label: 'itemsconditionhas', options: () => []});
    const words = await loadWords();
    assert.ok(Object.prototype.hasOwnProperty.call(words, 'itemsconditionhas'), 'the label was asked for');
    assert.ok(Object.prototype.hasOwnProperty.call(words, 'storypickadd'), 'and the picker\'s own words');
});

test('a box\'s second line is cut with …, never mid-word without a mark', async() => {
    const {clip} = await import('mod_vrroom/editor_storyflow-lazy');
    assert.equal(clip('short', 10), 'short');
    assert.equal(clip('“Excuse me. Is that your suitcase?”', 20), '“Excuse me. Is that…');
    assert.ok(clip('x'.repeat(40), 30).length <= 30);
});

test('screens are named in words, not by their ids', async() => {
    const {screenName} = await import('mod_vrroom/editor_storyflow-lazy');
    assert.equal(screenName('gate7'), 'Gate 7');
    assert.equal(screenName('board_vr214_time'), 'Board VR214 time');
    assert.equal(screenName('gate_board_vr214_remarks'), 'Gate board VR214 remarks');
    const doc = airport();
    const flow = storyFlow(doc);
    const names = namesOf(doc, flow.scene);
    flow.nodes.filter((n) => n.kind === 'screen').forEach((n) =>
        assert.notEqual(nodeWords(n, names, t).label, n.id, n.id));
});

test('stage 3: the rules editor offers the clock\'s times; a house rule\'s from goes through the picker unchanged', async() => {
    const {clockTimesOf} = await import('mod_vrroom/editor_logic-lazy');
    const {FROM_ATOMS} = await import('mod_vrroom/editor_houserules-lazy');
    const doc = airport();
    assert.deepEqual(clockTimesOf(doc), ['boarding', 'departure'], 'in the order they come');
    assert.deepEqual(clockTimesOf({scenes: [{}]}), []);
    // The airport's "no going back out" is in force from security cleared: read into rows and back, as it was.
    const scene = doc.scenes[0];
    scene.houserules.filter((r) => Array.isArray(r.from) && r.from.length).forEach((r) => {
        const rows = fromList(r.from);
        assert.ok(rows, r.id);
        rows.rows.forEach((row) => assert.ok(FROM_ATOMS.includes(row.key), row.key));
        assert.deepEqual(toList(rows), r.from, r.id);
    });
    assert.ok(scene.houserules.some((r) => (r.from || []).length), 'the airport has a rule with from');
});

test('stage 4: the airport\'s screens read into rows and store back unchanged; empty fields fall back to the room', async() => {
    const {entriesOf, setEntries, setField, editableFields, MAX_LINES} = await import('mod_vrroom/editor_screens-lazy');
    const doc = airport();
    const scene = doc.scenes[0];
    const before = JSON.parse(JSON.stringify(scene.screens));
    const copy = {screens: {}};
    Object.keys(before).forEach((name) => {
        const {rules, otherwise} = entriesOf(before[name]);
        setEntries(copy, name, rules, otherwise);
    });
    assert.deepEqual(copy.screens, before);
    assert.equal(entriesOf(before.gate7).rules.length, 2);
    // Stopping the last changed screen drops the key.
    const one = {screens: {gate7: before.gate7}};
    setEntries(one, 'gate7', [], null);
    assert.equal(one.screens, undefined);
    // Fields: an empty box is the room's own; lines are cut at six, trailing blanks dropped.
    const fields = {text: 'On time'};
    setField(fields, 'text', '  ');
    assert.deepEqual(fields, {});
    setField(fields, 'lines', 'a\nb\nc\nd\ne\nf\ng\n\n');
    assert.equal(fields.lines.length, MAX_LINES);
    setField(fields, 'lines', '\n');
    assert.equal(fields.lines, undefined);
    assert.deepEqual(editableFields({layout: 'sheet'}), ['title', 'lines']);
    assert.deepEqual(editableFields({layout: 'cell'}), ['text', 'color']);
});

test('stage 4 fix: the preview writes clock times as minutes; Insert a clock time puts the code at the cursor', async() => {
    const {previewText, insertTime} = await import('mod_vrroom/editor_screens-lazy');
    const words = {minutes: '{$a} min', never: 'no time limit'};
    const times = {boarding: 8, departure: 12, late: null};
    assert.equal(previewText('Departs {time:departure}  Boarding {time:boarding}', times, words), 'Departs 12 min  Boarding 8 min');
    assert.equal(previewText('{time:late}', times, words), 'no time limit');
    assert.equal(previewText('{time:other} stays', times, words), '{time:other} stays');
    const box = {value: 'Departs  today', selectionStart: 8, selectionEnd: 8};
    insertTime(box, 'departure');
    assert.equal(box.value, 'Departs {time:departure} today');
    const empty = {value: 'Gate'};
    insertTime(empty, 'boarding');
    assert.equal(empty.value, 'Gate{time:boarding}');
});

test('bug: removing a person takes them out of the house rules too (else the room cannot be saved)', async() => {
    const {removePerson} = await import('mod_vrroom/editor_characters-lazy');
    // The airport room's own example people and house rules, as a new activity in that room has them.
    const scene = {
        characters: [{id: 'c-airport-security', name: 'Security officer'}, {id: 'c-airport-guard-2', name: 'Security guard'}],
        houserules: [
            {id: 'hr-security', enforcers: ['c-airport-security', 'c-airport-guard-2'],
                until: [{ending: 'c-airport-guard-2-Waved_through'}, {ending: 'c-airport-security-Through_security'},
                    {cleared: 'roleplay:security:b'}]},
            {id: 'hr-no-return', enforcers: ['c-airport-guard-2'], until: []},
        ],
    };
    assert.equal(removePerson(scene, 'c-airport-guard-2'), true);
    assert.deepEqual(scene.characters.map((c) => c.id), ['c-airport-security']);
    // The server refuses a house rule whose enforcer is not a person of the room (scene_validator).
    assert.deepEqual(scene.houserules.map((r) => r.enforcers), [['c-airport-security'], []]);
    // An ending of someone no longer there can never be reached: it is no longer waited for.
    assert.deepEqual(scene.houserules[0].until, [{ending: 'c-airport-security-Through_security'},
        {cleared: 'roleplay:security:b'}]);
    // A person whose id begins like another's leaves the other's endings alone.
    const two = {characters: [{id: 'c-a'}, {id: 'c-a-2'}], houserules: [{id: 'h', enforcers: [], until: [{ending: 'c-a-2-End'}]}]};
    removePerson(two, 'c-a');
    assert.deepEqual(two.houserules[0].until, [{ending: 'c-a-2-End'}]);
});

test('bug: what a teacher types in a new screen entry is kept when its condition is then picked', async() => {
    const {pendingEntry} = await import('mod_vrroom/editor_screens-lazy');
    // Two entries being added; the panel draws a row for each and keeps its handlers until the next draw.
    const extra = [{}, {}];
    const first = pendingEntry(extra, 0);
    const second = pendingEntry(extra, 1);
    first.setFields({text: 'Gate closed', color: '#ff7b6b'});
    second.setFields({text: 'On time'});
    assert.deepEqual(first.picked({time: 'departure', is: 'after'}),
        {when: {time: 'departure', is: 'after'}, fields: {text: 'Gate closed', color: '#ff7b6b'}});
    // The first one left the list; the second, picked through the handlers drawn before, is still itself.
    assert.deepEqual(second.picked({time: 'boarding', is: 'before'}),
        {when: {time: 'boarding', is: 'before'}, fields: {text: 'On time'}});
    assert.deepEqual(extra, []);
});

test('stage 6: a person off a seat gets a typed place and facing; people within half a metre are flagged', async() => {
    const {setPlaceNumber, crowdedWith} = await import('mod_vrroom/editor_characters-lazy');
    // The gate agent as the airport has them: typed, not aimed with the view.
    const gate = {id: 'g', name: 'Gate agent', place: {position: [1.014, 0, 9.462], yaw: 0}};
    assert.equal(setPlaceNumber(gate, 'x', '-6.5'), true);
    assert.equal(setPlaceNumber(gate, 'z', '-9,3'), true);
    assert.equal(setPlaceNumber(gate, 'yaw', '370'), true);
    assert.deepEqual(gate.place, {position: [-6.5, 0, -9.3], yaw: 10});
    assert.equal(setPlaceNumber(gate, 'x', ''), false);
    assert.equal(setPlaceNumber(gate, 'x', 'abc'), false);
    // Typing a place takes a seated person off their seat.
    const seated = {id: 's', place: {spot: 'seat:a', position: [1, 0.45, 1], yaw: 90}};
    setPlaceNumber(seated, 'y', '0');
    assert.deepEqual(seated.place, {position: [1, 0, 1], yaw: 90});
    // The rebuild's trap: three people on the same "Here" spot.
    const here = (id) => ({id: id, name: id, place: {position: [1.014, 0, 9.462], yaw: 0}});
    const people = [here('a'), here('b'), here('c'), {id: 'up', name: 'up', place: {position: [1.2, 3.8, 9.4], yaw: 0}}];
    assert.deepEqual(crowdedWith(people, people[0]).map((o) => o.id), ['b', 'c']);
    assert.deepEqual(crowdedWith(people, people[3]), [], 'a floor above is not crowded');
    people[1].place.position = [1.6, 0, 9.462];
    assert.deepEqual(crowdedWith(people, people[1]), [], '0.59 m apart is fine');
});

test('bug: choosing a person\'s clothes keeps their avatar; changing a part gives a costume-only person an avatar', async() => {
    const {setClothes, setLookPart} = await import('mod_vrroom/editor_characters-lazy');
    // The airport's gate agent: a whole avatar design, wearing ground staff clothes.
    const avatar = {schema: 'vrroom-avatar/1', outfit: 'groundstaff', hair: 'short', haircolor: 'black', skin: 'brown'};
    const gate = {id: 'g', look: {avatar: Object.assign({}, avatar)}};
    setClothes(gate, 'pilot');
    assert.deepEqual(gate.look, {avatar: Object.assign({}, avatar, {outfit: 'pilot'})});
    // A costume-only person stays costume-only when only the clothes change.
    const plain = {id: 'p', look: {costume: 'barista'}};
    setClothes(plain, 'hoodie');
    assert.deepEqual(plain.look, {costume: 'hoodie'});
    // Pick the avatar, then the clothes: a part turns them into a design in the same clothes, then clothes keep it.
    const defaults = {schema: 'vrroom-avatar/1', hair: 'none', skin: 'match', outfit: 'none'};
    setLookPart(plain, 'hair', 'bun', defaults);
    assert.deepEqual(plain.look, {avatar: {schema: 'vrroom-avatar/1', hair: 'bun', skin: 'match', outfit: 'hoodie'}});
    setLookPart(plain, 'glasses', true, defaults);
    setClothes(plain, 'suit');
    assert.deepEqual(plain.look.avatar, {schema: 'vrroom-avatar/1', hair: 'bun', skin: 'match', outfit: 'suit', glasses: true});
});

test('bug: a person in clothes of the avatar wardrobe beyond the work costumes (the airport\'s sari) can be given them', async() => {
    const {clothesFor} = await import('mod_vrroom/editor_characters-lazy');
    const avatar = {parts: [], defaults: {}, outfits: [{value: 'none', label: 'No costume'}, {value: 'pilot', label: 'Pilot'},
        {value: 'sari', label: 'Sari'}, {value: 'kilt', label: 'Kilt'}]};
    const traveller = {id: 't4', look: {avatar: {schema: 'vrroom-avatar/1', outfit: 'sari'}}};
    const values = clothesFor(traveller, avatar).map((o) => o.value);
    assert.ok(values.includes('sari'), values.join(' '));
    assert.ok(values.includes('kilt'));
    assert.deepEqual(clothesFor(traveller, avatar).find((o) => o.value === 'sari').label, 'Sari');
    // Clothes not offered stay offered for the one wearing them (never shown as another's and lost on the next change).
    const odd = {id: 'o', look: {costume: 'astronaut'}};
    assert.ok(clothesFor(odd, null).map((o) => o.value).includes('astronaut'));
});

test('stage 6: a room prop is named as a person reads it', async() => {
    const {propLabel} = await import('mod_vrroom/editor_inspector-lazy');
    assert.equal(propLabel('suitcase'), 'Suitcase');
    assert.equal(propLabel('coffee_cup'), 'Coffee cup');
});

test('stage 6: a walker\'s patrol points are typed', async() => {
    const {setPatrolPoint} = await import('mod_vrroom/editor_characters-lazy');
    // The airport's cleaner, from a point aimed with the view to the original's points.
    const cleaner = {id: 'c', routine: {kind: 'patrol', points: [[1.01, 0, 9.46], [1.01, 0, 9.46]], pause: 8}};
    const first = cleaner.routine.points[0];
    assert.equal(setPatrolPoint(cleaner, 0, 'x', '-3.5'), true);
    assert.equal(setPatrolPoint(cleaner, 1, 'z', '4,25'), true);
    assert.deepEqual(cleaner.routine.points, [[-3.5, 0, 9.46], [1.01, 0, 4.25]]);
    assert.deepEqual(first, [1.01, 0, 9.46], 'the old point is not changed in place');
    assert.equal(setPatrolPoint(cleaner, 0, 'y', '2'), false, 'height follows the floor');
    assert.equal(setPatrolPoint(cleaner, 5, 'x', '2'), false);
    assert.equal(setPatrolPoint(cleaner, 0, 'x', ''), false);
});

test('weather action: clear always, then the weathers the document\'s rooms have', async() => {
    const {weathersOf, MAX_WEATHER_FADE} = await import('mod_vrroom/editor_logic-lazy');
    const presets = {'vrroom/campsite': {weathers: ['rain', 'snow', 'autumn']}, 'vrroom/airport': {weathers: []}};
    const room = (r) => ({environment: {type: 'pack', pack: 'vrroom', room: r}});
    assert.deepEqual(weathersOf({scenes: [room('airport')]}, presets), ['clear']);
    assert.deepEqual(weathersOf({scenes: [room('campsite'), room('airport')]}, presets), ['clear', 'rain', 'snow', 'autumn']);
    assert.deepEqual(weathersOf({scenes: [{environment: {type: 'preset'}}]}, presets), ['clear']);
    assert.equal(MAX_WEATHER_FADE, 120);
});

test('keyboard: a list item is read by its name field, else its heading or summary', async() => {
    const {nameOf} = await import('mod_vrroom/editor_keyboard-lazy');
    const field = {value: ' Gate agent '};
    const item = (over) => Object.assign({dataset: {}, querySelector: () => null, textContent: ''}, over);
    assert.equal(nameOf(item({querySelector: (sel) => (sel.startsWith('input') ? field : null)})), 'Gate agent');
    assert.equal(nameOf(item({querySelector: (sel) => (sel.startsWith('input') ? null : {textContent: '  Gate 7\n board '})})),
        'Gate 7 board');
    assert.equal(nameOf(item({dataset: {rovingName: 'Named'}})), 'Named');
});

test('bug: the logic editor offers the together task and trigger (DESIGN-shared-state stage 4)', async() => {
    const {TASK_TYPES, TRIGGER_TYPES} = await import('mod_vrroom/editor_logic-lazy');
    assert.ok(TASK_TYPES.includes('together'), TASK_TYPES.join(' '));
    assert.ok(TRIGGER_TYPES.includes('together'), TRIGGER_TYPES.join(' '));
});

test('bug: a thing too heavy for one can be given the people it takes to carry (physics.needs 2-4)', async() => {
    const {applyPhysics} = await import('mod_vrroom/editor_inspector-lazy');
    const {everyGrip} = await import('../../runtime/builtin/amd/src/physics.js');
    const cup = {id: 'cup', physics: {}};
    const told = () => [everyGrip({props: [cup]}, 'cup'), everyGrip({props: [cup]}, 'mug')];
    applyPhysics({}, cup, 'every_grip', true);
    assert.deepEqual([cup.physics, told()], [{'every_grip': true}, [true, false]]);
    applyPhysics({}, cup, 'every_grip', false);
    assert.deepEqual([cup.physics, told()], [{}, [false, false]]);
    const scene = {};
    const log = {id: 'logs', physics: {mass: 2}};
    assert.equal(applyPhysics(scene, log, 'needs', '2'), true);
    assert.equal(log.physics.needs, 2);
    assert.equal(applyPhysics(scene, log, 'needs', '5'), false);
    assert.equal(log.physics.needs, 2);
    // One person is the default: nothing stored.
    assert.equal(applyPhysics(scene, log, 'needs', '1'), true);
    assert.equal('needs' in log.physics, false);
    // Only a thing that can be carried needs hands: carry off or fixed drops it.
    applyPhysics(scene, log, 'needs', '3');
    applyPhysics(scene, log, 'carry', false);
    assert.equal('needs' in log.physics, false);
    applyPhysics(scene, log, 'carry', true);
    applyPhysics(scene, log, 'needs', '3');
    applyPhysics(scene, log, 'body', 'fixed');
    assert.equal('needs' in log.physics, false);
});

test('stage 4 group tasks: a together task and a heavy carry say the people they need', async() => {
    const {groupOf, nodeWords} = await import('mod_vrroom/editor_storyflow-lazy');
    const needs = new Map([['logs', 2]]);
    assert.deepEqual(groupOf({type: 'together', objects: ['logs'], zones: ['fire_ring'], people: 2}, needs), {together: 2});
    // Without people: as many as its things, at least 2.
    assert.deepEqual(groupOf({type: 'together', objects: ['a', 'b', 'c']}, needs), {together: 3});
    assert.deepEqual(groupOf({type: 'together', zones: ['z']}, needs), {together: 2});
    assert.deepEqual(groupOf({type: 'collect', targets: ['logs#2']}, needs), {heavy: 2});
    assert.equal(groupOf({type: 'collect', targets: ['cup']}, needs), null);
    const t = (key, a) => `${key}:${a && a.people}`;
    assert.equal(nodeWords({kind: 'objective', id: 'x', label: 'Lift', group: {together: 2}}, {}, t).sub, 'storytasktogether:2');
    assert.equal(nodeWords({kind: 'rule', id: 'r', label: 'r', on: {on: 'together', objects: ['a', 'b', 'c']}, actions: []},
        {objective: new Map()}, t).label, 'storyruletogether:3');
});

test('dismissed story problems: a warning or note by its key leaves the list, an error never does', async() => {
    const {dismissKey, splitDismissed} = await import('mod_vrroom/editor_story-lazy');
    const nested = {code: 'zone_nested', severity: 'warning', message: 'm', refs: [{kind: 'zone', id: 'security_lane'},
        {kind: 'zone', id: 'landside'}]};
    const stuck = {code: 'task_unreachable', severity: 'error', message: 'e', refs: [{kind: 'objective', id: 'board'}]};
    const note = {code: 'group_heavy', severity: 'notice', message: 'n', refs: [{kind: 'objective', id: 'stack'}]};
    assert.equal(dismissKey(nested), 'zone_nested zone:security_lane,zone:landside');
    const keys = new Set([dismissKey(nested), dismissKey(stuck)]);
    const {shown, dismissed} = splitDismissed([nested, stuck, note], keys);
    assert.deepEqual(shown.map((p) => p.code), ['task_unreachable', 'group_heavy']);
    assert.deepEqual(dismissed.map((p) => p.code), ['zone_nested']);
    // The same warning on other zones is a new problem: it shows.
    const other = Object.assign({}, nested, {refs: [{kind: 'zone', id: 'gate'}, {kind: 'zone', id: 'landside'}]});
    assert.equal(splitDismissed([other], keys).shown.length, 1);
});

test('the Story tab loads every word its flow can ask for', () => {
    const source = (name) => readFileSync(new URL(`../../amd/src/${name}-lazy.js`, import.meta.url), 'utf8');
    const flow = source('editor_storyflow');
    const actions = [...flow.match(/ACTION_WORDS = \[([^\]]+)\]/)[1].matchAll(/'([a-z_]+)'/g)].map((m) => `storydo_${m[1]}`);
    const asked = [...flow.matchAll(/'(story[a-z_]+[a-z])'/g)].map((m) => m[1]);
    const loaded = new Set([...source('editor_story').match(/KEYS = \[([^\]]+)\]/)[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]));
    assert.ok(actions.length > 20 && asked.length > 20);
    assert.deepEqual([...new Set(actions.concat(asked))].filter((key) => !loaded.has(key)), []);
});

test('a random order and its cards are named, not called by their ids', () => {
    const names = namesOf({graph: {objectives: [{id: 'to-mill', title: 'Run to the mill'}],
        shuffles: [{id: 'race', name: 'The chase', cards: [{id: 'mill', task: 'to-mill'}]}]}}, null);
    assert.equal(describeCondition({shuffle: 'race', card: 'mill', is: 'next'}, names, [], t),
        'storycondcard_next{"shuffle":"The chase","card":"Run to the mill"}');
    assert.equal(nodeWords({kind: 'rule', id: 'r', label: 'r', on: {on: 'card_done', shuffle: 'race'}, actions: []}, names, t).label,
        'storyrulecard{"shuffle":"The chase"}');
});
