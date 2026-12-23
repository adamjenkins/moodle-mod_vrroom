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
 * The person menu's state (live/people.js): the buttons offered, the muted mark, messages, teachers' actions,
 * one-to-one talks, group talks at orbs and who hears whom; and the menu's items (personmenu.js).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/live_people.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPeople, hears, INVITE_MS} from '../../runtime/builtin/amd/src/live/people.js';
import {menuItems} from '../../runtime/builtin/amd/src/personmenu.js';
import {createPersonLive} from '../../runtime/builtin/amd/src/live/personlive.js';

const ROSTER = [
    {peerid: 's1', name: 'Sam', canmessage: true, messageurl: 'https://x/message/index.php?id=3'},
    {peerid: 's2', name: 'Kim', canmessage: true, messageurl: 'https://x/message/index.php?id=4'},
    {peerid: 't2', name: 'Ms Tanaka', moderate: true, canmessage: true, messageurl: 'https://x/message/index.php?id=5'},
    {peerid: 'b1', name: 'Blocked', blocked: true, canmessage: false},
];

/**
 * A visitor's people state.
 *
 * @param {string} self Own peer id.
 * @param {Object} [options] isModerator, teacherMute, oneToOne, carries.
 * @returns {Object}
 */
const people = (self, options = {}) => {
    const p = createPeople({
        selfId: () => self,
        isModerator: () => !!options.moderator,
        teacherMute: () => !!options.teacherMute,
        oneToOne: () => options.oneToOne !== false,
        carries: options.carries || (() => true),
    });
    p.setRoster(ROSTER.filter((peer) => peer.peerid !== self).concat(options.extra || []));
    return p;
};

test('actions: a student\'s buttons; message hidden for a person blocked in Moodle; nothing over oneself', () => {
    const p = people('me');
    assert.deepEqual(p.actionsFor('s1'), ['follow', 'message', 'moodlemessage', 'invite', 'clear', 'mute', 'report']);
    assert.deepEqual(p.actionsFor('b1'), ['follow', 'invite', 'clear', 'mute', 'report']);
    assert.deepEqual(p.actionsFor('me'), []);
    assert.deepEqual(p.actionsFor('nobody'), []);
    assert.deepEqual(p.roomActions(), []);
    // Nothing in the room's live features carries messages or talks: those buttons go.
    const old = people('me', {carries: (f) => f === 'follow1'});
    assert.deepEqual(old.actionsFor('s1'), ['follow', 'moodlemessage', 'clear', 'mute', 'report']);
});

test('teacher on teacher: never Remove; Mute for everyone only with "Teachers may mute other teachers"', () => {
    const off = people('t1', {moderator: true});
    assert.deepEqual(off.actionsFor('s1').slice(-2), ['silence', 'remove']);
    assert.ok(!off.actionsFor('t2').includes('silence'));
    assert.ok(!off.actionsFor('t2').includes('remove'));
    assert.deepEqual(off.roomActions(), ['bring', 'gather', 'release']);
    const on = people('t1', {moderator: true, teacherMute: true});
    assert.ok(on.actionsFor('t2').includes('silence'));
    assert.ok(!on.actionsFor('t2').includes('remove'));
});

test('a teacher\'s action: taken only from a moderator, once; another teacher is refused unless the setting allows', () => {
    const s = people('s2');
    assert.equal(s.acceptModerate('s1', {t: 'x', do: 'mute', to: 's2', n: 1}), null, 'a student cannot mute');
    const muted = s.acceptModerate('t2', {t: 'x', do: 'mute', to: 's2', n: 1});
    assert.equal(muted.self, true);
    assert.equal(s.isSilenced('s2'), true);
    assert.equal(s.silencedBy(), 't2');
    assert.equal(s.acceptModerate('t2', {t: 'x', do: 'unmute', to: 's2', n: 1}), null, 'the same counter twice');
    // Mesh path: a teacher's mute of another teacher, seen by a student, with the setting off and on.
    const t1 = {peerid: 't1', name: 'Mr Ito', moderate: true};
    const offroom = people('s2', {extra: [t1]});
    assert.equal(offroom.acceptModerate('t1', {t: 'x', do: 'mute', to: 't2', n: 1}), null);
    assert.equal(offroom.isSilenced('t2'), false);
    assert.equal(offroom.acceptModerate('t1', {t: 'x', do: 'remove', to: 't2', n: 2}), null);
    const onroom = people('s2', {extra: [t1], teacherMute: true});
    assert.ok(onroom.acceptModerate('t1', {t: 'x', do: 'mute', to: 't2', n: 1}));
    assert.equal(onroom.isSilenced('t2'), true);
    assert.equal(onroom.acceptModerate('t1', {t: 'x', do: 'remove', to: 't2', n: 2}), null, 'remove never');
    // The muted teacher unmutes themselves: everyone takes it.
    assert.ok(onroom.acceptModerate('t2', {t: 'x', do: 'unmute', to: 't2', n: 7}));
    assert.equal(onroom.isSilenced('t2'), false);
    // A student's self-unmute is no teacher's action.
    assert.equal(onroom.acceptModerate('s1', {t: 'x', do: 'unmute', to: 's1', n: 8}), null);
    // A teacher is not brought or gathered by another.
    const teacher = people('t1', {moderator: true});
    assert.equal(teacher.acceptModerate('t2', {t: 'x', do: 'bring', sc: 'a', at: [0, 0, 0], n: 1}), null);
});

test('a teacher\'s own mute shows on their own page: the mark and the Unmute for everyone button (run 2026-12-05)', () => {
    // personlive.moderate() records its own action with acceptModerate(selfId(), ...); the roster holds only others.
    const t = people('t1', {moderator: true});
    t.acceptModerate('t1', {t: 'x', 'do': 'mute', to: 's1', n: 1});
    assert.equal(t.mutedMarkFor('s1'), 'everyone');
    assert.ok(t.actionsFor('s1').includes('unsilence'));
    t.acceptModerate('t1', {t: 'x', 'do': 'unmute', to: 's1', n: 2});
    assert.equal(t.mutedMarkFor('s1'), null);
    // A student's page never takes its own "teacher action".
    const s = people('s2');
    s.acceptModerate('s2', {t: 'x', 'do': 'mute', to: 's1', n: 1});
    assert.equal(s.mutedMarkFor('s1'), null);
});

/**
 * One page's live side (personlive.js) over a fake controller: what it broadcasts is handed to the other pages.
 *
 * @param {string} self Own peer id.
 * @param {Object[]} roster The others: {peerid, moderate}.
 * @param {boolean} moderator Whether this page may moderate.
 * @param {Object[]} sent Where broadcasts go: {from, message}.
 * @returns {Object} The page's person live.
 */
const livePage = (self, roster, moderator, sent) => {
    const voice = {setPeerSilenced: () => undefined, setPeerClear: () => undefined, setPeerMuted: () => undefined,
        isPeerMuted: () => false, getMicState: () => 'off', disableMic: () => undefined};
    const transport = {getPeers: () => roster, send: () => undefined,
        broadcast: (type, message) => sent.push({from: self, message: message})};
    return createPersonLive({config: {canmoderate: moderator}, selfId: () => self, carries: () => true, joined: true,
        transport: transport, voice: voice, getPeers: () => roster, emit: () => undefined, sendState: () => undefined});
};

test('a teacher mutes then unmutes from their page: the mark comes and goes on their page and a student\'s (run 2026-12-05)', () => {
    // Every own action once went in with n -1, so the unmute after a mute was dropped as a repeat on the teacher's page.
    const sent = [];
    const teacher = livePage('t1', [{peerid: 's1', moderate: false}, {peerid: 's2', moderate: false}], true, sent);
    const student = livePage('s2', [{peerid: 's1', moderate: false}, {peerid: 't1', moderate: true}], false, sent);
    teacher.roster();
    student.roster();
    const deliver = () => sent.splice(0).forEach(({from, message}) => student.onMessage(from, message));
    teacher.moderate('mute', 's1');
    deliver();
    assert.equal(teacher.people.mutedMarkFor('s1'), 'everyone');
    assert.equal(student.people.mutedMarkFor('s1'), 'everyone');
    teacher.moderate('unmute', 's1');
    deliver();
    assert.equal(teacher.people.mutedMarkFor('s1'), null, 'the mark clears on the teacher\'s page');
    assert.equal(student.people.mutedMarkFor('s1'), null, 'the mark clears on a student\'s page');
    teacher.moderate('mute', 's1');
    deliver();
    assert.equal(teacher.people.mutedMarkFor('s1'), 'everyone', 'and comes back on a second mute');
});

test('the muted mark: shown only when I muted them (to me) or a teacher muted them (to everyone, them too)', () => {
    const s = people('s2');
    // A microphone switched off by its owner: no mark (the name tag's dot shows it).
    assert.equal(s.mutedMarkFor('s1'), null);
    s.setMuted('s1', true);
    assert.equal(s.mutedMarkFor('s1'), 'mine');
    const other = people('t2');
    assert.equal(other.mutedMarkFor('s1'), null, 'my mute is mine: nobody else sees it');
    s.acceptModerate('t2', {t: 'x', do: 'mute', to: 's1', n: 1});
    assert.equal(s.mutedMarkFor('s1'), 'everyone');
    const target = people('s1');
    target.acceptModerate('t2', {t: 'x', do: 'mute', to: 's1', n: 1});
    assert.equal(target.mutedMarkFor('s1'), 'everyone', 'the muted person sees it over themselves');
    s.forget('s1');
    assert.equal(s.mutedMarkFor('s1'), null, 'mutes last the visit only');
});

test('messages: to me only, never from someone blocked or muted, a burst of 3 then one a second', () => {
    const s = people('s2');
    const m = (n) => ({t: 'm', to: 's2', x: 'hi', n: n});
    assert.equal(s.acceptMessage('s1', {t: 'm', to: 'other', x: 'hi', n: 1}, 0), false);
    assert.equal(s.acceptMessage('b1', m(1), 0), false);
    assert.deepEqual([1, 2, 3, 4].map((n) => s.acceptMessage('s1', m(n), 0)), [true, true, true, false]);
    assert.equal(s.acceptMessage('s1', m(5), 1000), true);
    s.setMuted('s1', true);
    assert.equal(s.acceptMessage('s1', m(6), 9000), false);
});

test('one-to-one talk: invite, accept, decline, end, the invitation lapsing, the setting off and Bring ending it', () => {
    const a = people('s1');
    const b = people('s2');
    // Invite and decline.
    assert.equal(a.invite('s2', 0), true);
    assert.equal(b.acceptTalk('s1', {t: 'o', do: 'invite', to: 's2', n: 1}, 0), 'invited');
    assert.equal(b.answer('s1', false, 100), true);
    assert.equal(a.acceptTalk('s2', {t: 'o', do: 'decline', to: 's1', n: 1}, 100), 'declined');
    assert.equal(a.partner(), null);
    // Invite and accept: each names the other (ot) and the talk exists once both states say so.
    a.invite('s2', 1000);
    b.acceptTalk('s1', {t: 'o', do: 'invite', to: 's2', n: 2}, 1000);
    assert.equal(b.answer('s1', true, 2000), true);
    assert.equal(a.acceptTalk('s2', {t: 'o', do: 'accept', to: 's1', n: 2}, 2000), 'accepted');
    assert.equal(a.ownTalk(), 's2');
    assert.equal(b.ownTalk(), 's1');
    a.onState('s2', {t: 's', sc: 'r', ot: 's1'});
    b.onState('s1', {t: 's', sc: 'r', ot: 's2'});
    assert.equal(a.partner(), 's2');
    assert.equal(a.talkMarkFor('s1'), true);
    assert.equal(a.talkMarkFor('s2'), true);
    assert.ok(a.actionsFor('s2').includes('endtalk'));
    assert.ok(!a.actionsFor('t2').includes('invite'), 'one talk at a time');
    // End.
    assert.equal(b.endTalk(), 's1');
    assert.equal(a.acceptTalk('s2', {t: 'o', do: 'end', to: 's1', n: 3}, 3000), 'ended');
    assert.equal(a.partner(), null);
    // An invitation lapses after a minute.
    a.invite('s2', 10000);
    b.acceptTalk('s1', {t: 'o', do: 'invite', to: 's2', n: 4}, 10000);
    assert.equal(b.answer('s1', true, 10000 + INVITE_MS + 1), false);
    assert.equal(a.acceptTalk('s2', {t: 'o', do: 'accept', to: 's1', n: 4}, 10000 + INVITE_MS + 1), null);
    // The activity's setting off: no button, no invitation taken.
    const off = people('s2', {oneToOne: false});
    assert.ok(!off.actionsFor('s1').includes('invite'));
    assert.equal(off.acceptTalk('s1', {t: 'o', do: 'invite', to: 's2', n: 1}, 0), null);
    assert.equal(off.invite('s1', 0), false);
    // Bring everyone here ends it.
    const c = people('s1');
    c.invite('s2', 0);
    c.acceptTalk('s2', {t: 'o', do: 'accept', to: 's1', n: 1}, 0);
    assert.equal(c.ownTalk(), 's2');
    c.acceptModerate('t2', {t: 'x', do: 'bring', sc: 'r', at: [0, 0, 0], n: 1});
    assert.equal(c.ownTalk(), null);
});

test('who hears whom: one-to-one talks, two orbs, an outsider, a teacher hopping in, and mutes', () => {
    // Ana and Ben talk one to one; Cai and Dee are at orb Red; Eve is alone at orb Blue; Fay is in neither; the teacher
    // Tom is in neither, then joins Red. A teacher's mute and one listener's own mute still apply.
    const ot = {Ana: 'Ben', Ben: 'Ana'};
    const go = {Cai: 'hall/red', Dee: 'hall/red', Eve: 'hall/blue'};
    const room = {talkOf: (p) => ot[p] || null, groupOf: (p) => go[p] || null};
    const everyone = ['Ana', 'Ben', 'Cai', 'Dee', 'Eve', 'Fay', 'Tom'];
    const matrix = (options) => Object.fromEntries(everyone.map((listener) =>
        [listener, everyone.filter((speaker) => hears(room, listener, speaker, options && options(listener))).join(' ')]));
    assert.deepEqual(matrix(), {
        Ana: 'Ben', Ben: 'Ana',
        Cai: 'Dee', Dee: 'Cai',
        Eve: '',
        Fay: 'Tom', Tom: 'Fay',
    });
    go.Tom = 'hall/red';
    assert.deepEqual(matrix(), {
        Ana: 'Ben', Ben: 'Ana',
        Cai: 'Dee Tom', Dee: 'Cai Tom', Tom: 'Cai Dee',
        Eve: '',
        Fay: '',
    });
    // Tom hops to Blue in one step.
    go.Tom = 'hall/blue';
    assert.deepEqual(matrix(), {
        Ana: 'Ben', Ben: 'Ana',
        Cai: 'Dee', Dee: 'Cai',
        Eve: 'Tom', Tom: 'Eve',
        Fay: '',
    });
    // A teacher muted Dee for everyone; Cai muted Eve for herself (and Tom still hears Eve).
    const silenced = new Set(['Dee']);
    assert.deepEqual(matrix((listener) => ({silenced: silenced, muted: new Set(listener === 'Cai' ? ['Eve'] : [])})), {
        Ana: 'Ben', Ben: 'Ana',
        Cai: '', Dee: 'Cai',
        Eve: 'Tom', Tom: 'Eve',
        Fay: '',
    });
    // Ben names Ana but Ana has not (yet) named him: no talk, both in the room's sound with Fay.
    delete ot.Ana;
    assert.equal(matrix().Fay, 'Ana Ben');
});

test('group talk: join, leave, hop in one step, a talk and a group never overlap, Bring ends it, the members list', () => {
    const t = people('t1', {moderator: true});
    t.onState('s1', {t: 's', sc: 'hall', go: 'red'});
    t.onState('s2', {t: 's', sc: 'hall', go: 'red'});
    t.onState('t2', {t: 's', sc: 'hall', go: 'blue'});
    assert.deepEqual(t.groupMembers(), []);
    assert.deepEqual(Object.fromEntries(t.groupsInRoom()), {'hall/red': ['s1', 's2'], 'hall/blue': ['t2']});
    t.setGroup({sc: 'hall', go: 'red'});
    assert.deepEqual(t.groupMembers(), ['s1', 's2']);
    assert.equal(t.hearsPeer('s1'), true);
    assert.equal(t.hearsPeer('t2'), false);
    assert.equal(t.isClear('s2'), true);
    // Hop to Blue: one call, Red is left.
    t.setGroup({sc: 'hall', go: 'blue'});
    assert.deepEqual(t.groupMembers(), ['t2']);
    assert.equal(t.hearsPeer('s1'), false);
    // Someone leaves Blue (state without go), then the room.
    t.onState('t2', {t: 's', sc: 'hall'});
    assert.deepEqual(t.groupMembers(), []);
    t.setGroup(null);
    assert.equal(t.ownGroup(), null);
    // Joining a group ends a one-to-one talk, and accepting a talk leaves the group.
    const s = people('s1');
    s.invite('s2', 0);
    s.acceptTalk('s2', {t: 'o', do: 'accept', to: 's1', n: 1}, 0);
    assert.equal(s.setGroup({sc: 'hall', go: 'red'}), 's2', 'the partner to send end to');
    assert.equal(s.ownTalk(), null);
    s.acceptTalk('s2', {t: 'o', do: 'invite', to: 's1', n: 2}, 10);
    s.answer('s2', true, 20);
    assert.equal(s.ownGroup(), null);
    // Bring everyone here ends a group talk.
    s.setGroup({sc: 'hall', go: 'red'});
    s.acceptModerate('t2', {t: 'x', do: 'bring', sc: 'hall', at: [0, 0, 0], n: 1});
    assert.equal(s.ownGroup(), null);
});

test('follow: a person following me is heard clearly, and stopping them (nf) stops my following', () => {
    const s = people('s2');
    assert.deepEqual(s.onState('s1', {t: 's', sc: 'r', fl: 's2'}), {followed: true, unfollowed: false, stop: false});
    assert.deepEqual(s.getFollowers(), ['s1']);
    assert.equal(s.isClear('s1'), true);
    assert.deepEqual(s.onState('s1', {t: 's', sc: 'r'}), {followed: false, unfollowed: true, stop: false});
    s.setFollowing('s1');
    assert.equal(s.actionsFor('s1')[0], 'unfollow');
    assert.deepEqual(s.onState('s1', {t: 's', sc: 'r', nf: ['s2']}), {followed: false, unfollowed: false, stop: true});
    assert.equal(s.getFollowing(), null);
});

test('the menu\'s items: a label per action, toggles marked pressed, unknown actions left out', () => {
    const str = (key, a) => `${key}:${a}`;
    assert.deepEqual(menuItems(['follow', 'unmute', 'endtalk', 'bogus'], 'Sam', str), [
        {action: 'follow', label: 'personfollow:Sam', pressed: false},
        {action: 'unmute', label: 'personunmute:Sam', pressed: true},
        {action: 'endtalk', label: 'personendtalk:Sam', pressed: true},
    ]);
});

test('invitations: one notice, a repeat only after 10 s, and it can be accepted all the same', () => {
    const p = people('me');
    const invite = (from, at) => p.acceptTalk(from, {t: 'o', do: 'invite', to: 'me', n: at}, at);
    const said = [];
    for (let i = 0; i < 20; i++) {
        said.push(invite('s1', 1000 + i * 50));
    }
    assert.equal(said.filter((what) => what === 'invited').length, 1, 'twenty in a second: one notice');
    assert.equal(invite('s2', 1500), 'invited', 'somebody else is another notice');
    assert.equal(invite('s1', 10999), null);
    assert.equal(invite('s1', 11000), 'invited', '10 s after the last one shown');
    // Out of the room and in again is no way round it.
    p.forget('s1');
    p.setRoster(ROSTER);
    assert.equal(invite('s1', 12000), null);
    assert.equal(p.answer('s1', true, 12500), true, 'an invitation without a new notice is still open');
    assert.equal(p.ownTalk(), 's1');
});

test('"is following you": once a minute for each person, never from one muted or blocked; who follows stays true', () => {
    const p = people('me');
    const follow = (from, on, at) => p.onState(from, Object.assign({t: 's', sc: 'r'}, on ? {fl: 'me'} : {}), at).followed;
    let told = 0;
    for (let i = 0; i < 20; i++) {
        told += follow('s1', true, 1000 + i * 50) ? 1 : 0;
        assert.deepEqual(p.getFollowers(), ['s1']);
        follow('s1', false, 1025 + i * 50);
        assert.deepEqual(p.getFollowers(), []);
    }
    assert.equal(told, 1, 'twenty times on and off in a second: one notice');
    assert.equal(follow('s2', true, 1500), true, 'somebody else is another notice');
    assert.equal(follow('s1', true, 60999), false);
    follow('s1', false, 61000);
    assert.equal(follow('s1', true, 61001), true, 'a minute after the last one shown');
    assert.equal(follow('b1', true, 61002), false, 'blocked in Moodle');
    p.setMuted('t2', true);
    assert.equal(follow('t2', true, 61003), false, 'muted by me');
    assert.deepEqual(p.getFollowers().sort(), ['b1', 's1', 's2', 't2']);
});
