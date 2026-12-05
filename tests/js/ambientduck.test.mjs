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
 * The room's ambient sound ducks while a voice I can hear is speaking (environment.js duckLevel, voice.js
 * anyHeardSpeaking).
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/ambientduck.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {duckLevel} from '../../runtime/builtin/amd/src/environment.js';
import {createVoice} from '../../runtime/builtin/amd/src/live/voice.js';

test('ducked: half the level, down in 0.3 s; back to the full level over 1 s', () => {
    assert.deepEqual(duckLevel(0.4, true), {value: 0.2, seconds: 0.3});
    assert.deepEqual(duckLevel(0.4, false), {value: 0.4, seconds: 1});
});

test('only a voice I can hear ducks it: not one a teacher or a talk silenced, not one I muted', () => {
    // A real voice with three people; whether each speaks is stood in for (no audio in node).
    const voice = createVoice(null, {});
    voice.voices = new Map([['a', {}], ['b', {}], ['c', {}]]);
    const speaking = new Set();
    voice.isSpeaking = (peerid) => speaking.has(peerid);
    assert.equal(voice.anyHeardSpeaking(), false, 'nobody speaks');
    speaking.add('a');
    assert.equal(voice.anyHeardSpeaking(), true);
    voice.silencedpeers.add('a');
    assert.equal(voice.anyHeardSpeaking(), false, 'silenced (another group, or muted for everyone)');
    speaking.add('b');
    voice.mutedpeers.add('b');
    assert.equal(voice.anyHeardSpeaking(), false, 'muted for me');
    speaking.add('c');
    assert.equal(voice.anyHeardSpeaking(), true);
});
