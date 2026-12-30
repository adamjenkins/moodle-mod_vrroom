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
 * How a talk ends in the list view: with the title its maker gave the ending, and never with the ending's id.
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/endingtitle.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import './support/smallpage.mjs';

const {scriptedSource} = await import('../../runtime/builtin/amd/src/characters.js');
const {endedText} = await import('../../runtime/builtin/amd/src/listview.js');
const {normalise} = await import('../../amd/src/editor_dialogue-lazy.js');

const DIALOGUE = {start: 'a', lines: {a: {text: 'Well?', replies: [{text: 'Bye.', end: 'left_early2'},
    {text: 'Thank you.', end: 'told_all', title: 'You told her everything'}]}}};
const said = (choice) => {
    const source = scriptedSource(DIALOGUE);
    source.start();
    return endedText(source.choose(choice), 'It has ended.', 'It has ended: {$a}');
};

test('an ending without a title only ends; one with a title says it', () => {
    assert.equal(said(0), 'It has ended.');
    assert.equal(said(1), 'It has ended: You told her everything');
});

test('the editor keeps the title of an ending, and drops one from a reply that goes on', () => {
    const replies = normalise(DIALOGUE).lines.a.replies;
    assert.deepEqual(replies.map((reply) => reply.title), [undefined, 'You told her everything']);
    const on = normalise({start: 'a', lines: {a: {text: 'Well?', replies: [{text: 'On.', next: 'a', title: 'No ending'}]}}});
    assert.equal(on.lines.a.replies[0].title, undefined);
});
