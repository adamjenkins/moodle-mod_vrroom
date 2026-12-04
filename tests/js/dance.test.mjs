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
 * Tests of dancing (vrroomruntime_builtin/dance, and the dn key of live/codec): the menu read from VR Avatar's list,
 * which peer moves are played, and what travels.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/dance.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {listMoves, shouldPlay, plainLabel, buttonState, menuNote, PEER_GAP} from '../../runtime/builtin/amd/src/dance.js';
import {MOVES} from '../../runtime/builtin/amd/src/live/avatarmotion-lazy.js';
import {encode, decode} from '../../runtime/builtin/amd/src/live/codec.js';

test('the menu is VR Avatar\'s list, in its order; seated only the wave', () => {
    const all = listMoves(null, MOVES, false);
    assert.deepEqual(all.map((m) => m.name), Object.keys(MOVES));
    assert.equal(all[0].name, 'wave');
    assert.deepEqual(all[0].label, {key: 'move_wave', component: 'local_vravatar'});
    assert.deepEqual(listMoves(null, MOVES, true).map((m) => m.name), ['wave']);
    // A layer's own list is taken as it is.
    const layer = {moveList: (seated) => [{name: seated ? 'a' : 'b'}]};
    assert.deepEqual(listMoves(layer, MOVES, true), [{name: 'a'}]);
});

test('every move has this plugin\'s fallback label', () => {
    const lang = readFileSync(new URL('../../runtime/builtin/lang/en/vrroomruntime_builtin.php', import.meta.url), 'utf8');
    Object.keys(MOVES).forEach((name) => assert.match(lang, new RegExp(`\\$string\\['dancemove_${name}'\\]`), name));
    assert.equal(plainLabel('spin'), 'Spin');
});

test('a peer\'s move is played once, not over, not too soon after the last, not unknown', () => {
    const dn = {m: 'spin', s: 1000, n: 1};
    assert.equal(shouldPlay(null, dn, 0, 2400, 5000), true);
    assert.equal(shouldPlay(null, dn, 1000, 2400, 5000), true, 'a late arrival joins part way');
    assert.equal(shouldPlay(null, dn, 2400, 2400, 5000), false, 'over');
    assert.equal(shouldPlay(null, dn, 0, 0, 5000), false, 'unknown move');
    assert.equal(shouldPlay({n: 1, at: 0}, dn, 0, 2400, 5000), false, 'the same record');
    assert.equal(shouldPlay({n: 0, at: 5000 - PEER_GAP + 1}, dn, 0, 2400, 5000), false, 'too soon');
    assert.equal(shouldPlay({n: 0, at: 5000 - PEER_GAP}, dn, 0, 2400, 5000), true);
});

test('the dance travels in the state (dn), bad ones left out', () => {
    const base = {t: 's', m: '3d', sc: 'scene1', mic: 'off'};
    const s = decode('state', encode('state', Object.assign({dn: {m: 'macarena', s: 1764400000000, n: 2}}, base)));
    assert.deepEqual(s.dn, {m: 'macarena', s: 1764400000000, n: 2});
    for (const bad of [{m: 'Bad', s: 1, n: 1}, {m: 'spin', s: 0, n: 1}, {m: 'spin', s: 1, n: 1.5}, {m: 'spin', n: 1}, 'x']) {
        const d = decode('state', encode('state', Object.assign({dn: bad}, base)));
        assert.ok(d, JSON.stringify(bad));
        assert.equal('dn' in d, false, JSON.stringify(bad));
    }
});

test('the toolbar button: "Dance" opening the moves, "Stop dancing" and pressed while a move plays', () => {
    const strings = {dance: 'Dance', stop: 'Stop dancing'};
    assert.deepEqual(buttonState(false, strings), {label: 'Dance', pressed: false, haspopup: true});
    assert.deepEqual(buttonState(true, strings), {label: 'Stop dancing', pressed: true, haspopup: false});
    // Before the strings load the button has no name yet, never "undefined".
    assert.equal(buttonState(false, {}).label, '');
});

test('the menu says why it offers fewer moves, or none: seated, a hand raised, too soon, none; nothing when it has all', () => {
    const all = Object.keys(MOVES).length;
    const seated = listMoves(null, MOVES, true).map((m) => m.name);
    const now = (o) => Object.assign({seated: false, handup: false, waiting: false, names: Object.keys(MOVES), all: all}, o);
    assert.equal(menuNote(now({seated: true, names: seated})), 'dancenoteseated', 'seated: only the wave');
    assert.equal(menuNote(now({seated: true, names: ['wave', 'nod']})), 'dancenoteseatedsome');
    assert.equal(menuNote(now({seated: true})), '', 'seated with every move: nothing to explain');
    assert.equal(menuNote(now({})), '');
    assert.equal(menuNote(now({names: Object.keys(MOVES).filter((n) => n !== 'hattip')})), '', 'no hat: not explained');
    assert.equal(menuNote(now({handup: true, names: []})), 'dancehand', 'a hand raised comes first');
    assert.equal(menuNote(now({handup: true, waiting: true, names: []})), 'dancehand');
    assert.equal(menuNote(now({waiting: true})), 'dancewait');
    assert.equal(menuNote(now({names: []})), 'dancenone');
    const lang = readFileSync(new URL('../../runtime/builtin/lang/en/vrroomruntime_builtin.php', import.meta.url), 'utf8');
    ['dancenoteseated', 'dancenoteseatedsome', 'dancehand', 'dancewait', 'dancenone', 'dancecannot'].forEach((key) =>
        assert.match(lang, new RegExp(`\\$string\\['${key}'\\]`), key));
});
