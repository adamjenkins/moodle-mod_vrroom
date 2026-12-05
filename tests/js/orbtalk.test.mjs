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
 * Group talks at orbs (orbtalk.js) over a real personlive and people, and the group panel's order (grouppanel.js).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/orbtalk.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOrbTalk, leaveReason, orbList, touchAction, WALK_AWAY} from '../../runtime/builtin/amd/src/orbtalk.js';
import {panelLines} from '../../runtime/builtin/amd/src/grouppanel.js';
import {createPersonLive} from '../../runtime/builtin/amd/src/live/personlive.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';

const ORBS = [{id: 'o1', kind: 'orb', label: 'Group A', position: [0, 1.2, 0], colour: '#d9534f'},
    {id: 'o2', kind: 'orb', label: 'Group B', position: [10, 1.2, 0]}];

/**
 * One visitor's page: personlive over a fake controller, and orbtalk over it with a stand-in panel and toasts.
 *
 * @param {string} self Own peer id.
 * @param {Object[]} roster The others: {peerid, moderate}.
 * @param {boolean} teacher Whether this page may moderate.
 * @returns {Object} {orbtalk, persons, toasts, panel, at, sent}
 */
const page = (self, roster, teacher) => {
    const sent = [];
    const voice = {setPeerSilenced: () => undefined, setPeerClear: () => undefined, setPeerMuted: () => undefined,
        isPeerMuted: () => false, getMicState: () => 'off', disableMic: () => undefined};
    const transport = {getPeers: () => roster, send: (to, channel, message) => sent.push({to, message}),
        broadcast: () => undefined};
    let states = 0;
    const persons = createPersonLive({config: {canmoderate: teacher}, selfId: () => self, carries: () => true,
        joined: true, transport: transport, voice: voice, getPeers: () => roster, emit: () => undefined,
        sendState: () => {
            states++;
        }});
    persons.roster();
    const toasts = [];
    const panel = {open: false, state: null, news: [], show(state) {
        this.open = true;
        this.state = state;
    }, hide() {
        this.open = false;
        this.state = null;
    }, isOpen() {
        return this.open;
    }, highlight(text) {
        this.news.push(text);
    }};
    const where = {scene: 'hall', at: [0, 0, 1]};
    const orbtalk = createOrbTalk({persons: persons, str: (key, a) => (a === undefined ? key
        : `${key}:${typeof a === 'object' ? JSON.stringify(a) : a}`), toast: (text, actions) => toasts.push({text, actions}),
        panel: panel, sceneid: () => where.scene, orbs: () => ORBS, position: () => where.at, teacher: () => teacher,
        joined: () => true, selfId: () => self, selfName: () => `name-${self}`, name: (peerid) => `name-${peerid}`,
        isTeacher: (peerid) => !!(roster.find((p) => p.peerid === peerid) || {}).moderate,
        speaking: (peerid) => peerid === 's2', colourOf: (orb) => (orb && orb.colour) || '#3d8bfd'});
    return {orbtalk, persons, toasts, panel, where, sent, states: () => states};
};

test('touching an orb: a student is asked, a teacher joins at once, one\'s own orb asks to leave', () => {
    assert.equal(touchAction(null, 'hall', 'o1', false), 'askjoin');
    assert.equal(touchAction(null, 'hall', 'o1', true), 'join');
    assert.equal(touchAction({sc: 'hall', go: 'o1'}, 'hall', 'o1', false), 'askleave');
    assert.equal(touchAction({sc: 'hall', go: 'o1'}, 'hall', 'o2', true), 'join', 'a teacher hops');
    assert.equal(touchAction({sc: 'yard', go: 'o1'}, 'hall', 'o1', false), 'askjoin', 'the same id in another room');
});

test('a student joins with Join, is in the group, sends state, and Cancel does nothing', () => {
    const s = page('s1', [{peerid: 's2', moderate: false}, {peerid: 't1', moderate: true}], false);
    s.orbtalk.touch(ORBS[0]);
    assert.equal(s.toasts[0].text, 'orbjoinask:Group A');
    assert.deepEqual(s.toasts[0].actions.map((a) => a.label), ['orbjoin', 'orbcancel']);
    s.toasts[0].actions[1].run();
    assert.equal(s.persons.people.ownGroup(), null, 'Cancel leaves it as it was');
    const before = s.states();
    s.toasts[0].actions[0].run();
    assert.deepEqual(s.persons.people.ownGroup(), {sc: 'hall', go: 'o1'});
    assert.ok(s.states() > before, 'the new group goes out in my state');
    assert.equal(s.panel.open, true);
    assert.equal(s.panel.state.label, 'Group A');
    assert.equal(s.panel.state.colour, '#d9534f');
    // Touching it again asks to leave; Leave leaves and closes the panel.
    s.orbtalk.touch(ORBS[0]);
    assert.equal(s.toasts.at(-1).text, 'orbleaveask:Group A');
    s.toasts.at(-1).actions[0].run();
    assert.equal(s.persons.people.ownGroup(), null);
    assert.equal(s.panel.open, false);
    assert.equal(s.toasts.at(-1).text, 'orbleft:Group A');
});

test('a teacher joins with one touch and hops to another orb in one step; the list counts each orb', () => {
    const t = page('t1', [{peerid: 's1', moderate: false}, {peerid: 's2', moderate: false}], true);
    t.persons.people.onState('s1', {t: 's', sc: 'hall', go: 'o1'});
    t.persons.people.onState('s2', {t: 's', sc: 'hall', go: 'o1'});
    t.orbtalk.list();
    assert.equal(t.toasts[0].text, 'orbsteacher');
    assert.deepEqual(t.toasts[0].actions.map((a) => a.label), ['orbcount:{"label":"Group A","count":2}',
        'orbcount:{"label":"Group B","count":0}']);
    t.toasts[0].actions[0].run();
    assert.deepEqual(t.persons.people.ownGroup(), {sc: 'hall', go: 'o1'});
    assert.equal(t.persons.people.hearsPeer('s1'), true);
    assert.deepEqual(t.panel.state.members.map((m) => [m.peerid, m.teacher, m.speaking, m.self]),
        [['t1', true, false, true], ['s1', false, false, false], ['s2', false, true, false]]);
    t.orbtalk.touch(ORBS[1]);
    assert.deepEqual(t.persons.people.ownGroup(), {sc: 'hall', go: 'o2'}, 'one touch hops');
    assert.equal(t.persons.people.hearsPeer('s1'), false, 'Group A is no longer heard');
    // A teacher far from the orb stays in (they may fly over the groups).
    t.where.at = [40, 3, 40];
    t.orbtalk.tick();
    assert.deepEqual(t.persons.people.ownGroup(), {sc: 'hall', go: 'o2'});
});

test('a student who walks away, or changes room, leaves the group; the walk-away says so', () => {
    assert.equal(leaveReason(null, 'hall', ORBS[0], [50, 0, 50], false), null);
    assert.equal(leaveReason({sc: 'hall', go: 'o1'}, 'hall', ORBS[0], [WALK_AWAY - 0.1, 0, 0], false), null);
    assert.equal(leaveReason({sc: 'hall', go: 'o1'}, 'hall', ORBS[0], [WALK_AWAY + 0.1, 0, 0], false), 'walked');
    assert.equal(leaveReason({sc: 'hall', go: 'o1'}, 'yard', null, [0, 0, 0], true), 'room');
    assert.equal(leaveReason({sc: 'hall', go: 'gone'}, 'hall', null, [0, 0, 0], true), 'gone');
    const s = page('s1', [{peerid: 't1', moderate: true}], false);
    s.orbtalk.join('o1');
    s.where.at = [9, 0, 0];
    s.orbtalk.tick();
    assert.equal(s.persons.people.ownGroup(), null);
    assert.equal(s.toasts.at(-1).text, 'orbwalkedaway:Group A');
    s.orbtalk.join('o1');
    const toasts = s.toasts.length;
    s.where.scene = 'yard';
    s.orbtalk.tick();
    assert.equal(s.persons.people.ownGroup(), null);
    assert.equal(s.toasts.length, toasts, 'a room change leaves quietly');
});

test('a group and a one-to-one talk never overlap: joining ends the talk and tells the partner', () => {
    const s = page('s1', [{peerid: 's2', moderate: false}], false);
    s.persons.people.invite('s2', 0);
    s.persons.people.acceptTalk('s2', {t: 'o', do: 'accept', to: 's1', n: 1}, 0);
    assert.equal(s.persons.people.ownTalk(), 's2');
    s.orbtalk.join('o1');
    assert.equal(s.persons.people.ownTalk(), null);
    assert.ok(s.sent.some(({to, message}) => to === 's2' && message.do === 'end'), 'end goes to the partner');
});

test('news: "X joined" lights the panel up; a teacher is named as one', () => {
    const s = page('s1', [{peerid: 's2', moderate: false}, {peerid: 't1', moderate: true}], false);
    s.orbtalk.news({what: 'joined', peerid: 's2'});
    assert.deepEqual(s.panel.news, [], 'nothing while I am in no group');
    s.orbtalk.join('o1');
    s.orbtalk.news({what: 'joined', peerid: 't1'});
    s.orbtalk.news({what: 'left', peerid: 's2'});
    assert.deepEqual(s.panel.news, ['groupjoined:groupnameteacher:name-t1', 'groupleft:name-s2']);
});

test('the panel lists me first, then the others by name; the teacher\'s list says when there are no orbs', () => {
    assert.deepEqual(panelLines([{name: 'Zoe'}, {name: 'Me', self: true}, {name: 'Ana'}]).map((m) => m.name),
        ['Me', 'Ana', 'Zoe']);
    assert.deepEqual(orbList([], new Map(), 'hall'), []);
    assert.deepEqual(orbList([{id: 'o1'}], new Map([['hall/o1', ['a', 'b']]]), 'hall'), [{id: 'o1', label: 'o1', count: 2}]);
});

test('the wire: a state carries its orb as go; a bad id is dropped', () => {
    const state = (go) => decode('state', encode('state', {t: 's', m: '3d', sc: 'hall', mic: 'on', go: go}));
    assert.equal(state('o1').go, 'o1');
    assert.equal(state('bad id with spaces').go, undefined, 'dropped, not passed on');
    assert.equal(state(undefined).go, undefined, 'no group: no key');
});
