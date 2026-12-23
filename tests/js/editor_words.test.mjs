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
 * What the check of the tasks says to a teacher: which task, rule, action and field, by the page's own words, never a place in the
 * data ("rules[0].actions[2].delay", seen on the site on 24 December 2026); and the number fields keep to what they take.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/editor_words.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate, PROBLEM_KEYS} from '../../runtime/builtin/amd/src/graph.js';
import {FIELDS, WORD_KEYS, numberWithin, problemInWords} from '../../amd/src/editor_words-lazy.js';

const read = (path) => readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const strings = Object.fromEntries([...read('lang/en/vrroom.php').matchAll(/^\$string\['([^']+)'\] = '((?:[^'\\]|\\.)*)';/gm)]
    .map(([, key, text]) => [key, text.replace(/\\'/g, "'")]));
const say = (graph) => validate(graph).map((problem) => problemInWords(problem, graph, strings));
const graphOf = (actions, objectives = []) => ({schema: 'vrroom-graph/1', objectives: objectives,
    rules: [{id: 'r', on: {on: 'start'}, actions: actions}]});

test('bug: a delay that is too long names the rule, the action and the field as the page does', () => {
    assert.deepEqual(say(graphOf([{do: 'finish'}, {do: 'show', target: 'a', delay: 20}])),
        ['Rule 1, Action 2, After (seconds, 0 to 10) must be a number of seconds from 0 to 10']);
});

test('a task is named by its title, a missing choice said as one', () => {
    const task = {id: 'o', type: 'interact', title: 'Find the key', points: -1, required: true, target: ''};
    const said = say(graphOf([{do: 'finish'}], [task]));
    assert.ok(said.includes('Objective 1 "Find the key", Points must be 0 or more'), said.join(' | '));
    assert.ok(said.includes('Objective 1 "Find the key", Object: nothing is chosen, or what was chosen is gone'), said.join(' | '));
});

test('no place in the data reaches the teacher, whatever is wrong', () => {
    const wrong = [-1, '', 'x y', 5000, {}, null];
    const keys = Object.keys(FIELDS);
    const actions = ['show', 'teleport', 'meter_add', 'scale', 'light', 'say', 'give', 'show_item', 'weather', 'turn', 'sound', 'nothing'];
    actions.forEach((what) => wrong.forEach((value) => {
        const action = Object.assign({}, Object.fromEntries(keys.map((key) => [key, value])), {do: what});
        const task = Object.assign({}, Object.fromEntries(keys.map((key) => [key, value])), {id: 'o', type: 'collect', hints: [{}]});
        say(graphOf([action], [task])).forEach((text) => assert.doesNotMatch(text, /[a-z]\[\d|\]\.|undefined|graphcheck_|\{\$a/, text));
    }));
});

test('every word is a string of the page, and the server uses the same', () => {
    assert.deepEqual([...WORD_KEYS, ...PROBLEM_KEYS].filter((key) => !strings[key]), []);
    const php = Object.fromEntries([...read('classes/local/editor/path_words.php').matchAll(/^        '([a-z_]+)' => '(logic[a-z]+)',$/gm)]
        .map(([, key, value]) => [key, value]));
    assert.deepEqual(php, FIELDS);
});

test('a number field takes no more than it may, and no less', () => {
    const field = (value, min, max) => numberWithin({value: value, min: min, max: max});
    assert.deepEqual([field('20', '0', '10'), field('-3', '0', '10'), field('7.5', '0', '10'), field('-20', '', '')], [10, 0, 7.5, -20]);
    assert.ok(Number.isNaN(field('', '0', '10')));
    const template = read('templates/editor_logic_field.mustache');
    assert.match(template, /\{\{#max\}\} max="\{\{max\}\}"\{\{\/max\}\}/);
});
