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
 * The client checks' problems are lang strings: graph.js and cutscene.js return {key, a}, every key they can return is
 * in their PROBLEM_KEYS (what the editor prefetches) and in lang/en, no message is pushed as English text, and a
 * problem is filled the way Moodle's get_string() fills it.
 *
 * Run with `node --import ./tests/js/support/amd-names.mjs --test tests/js/check_problems.test.mjs`.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {PROBLEM_KEYS as GRAPH_KEYS} from '../../runtime/builtin/amd/src/graph.js';
import {PROBLEM_KEYS as CUTSCENE_KEYS} from '../../runtime/builtin/amd/src/cutscene.js';
import {fill, text} from '../../runtime/builtin/amd/src/problems.js';
import {STRINGS} from './support/lang-en.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = (name) => fs.readFileSync(path.join(here, '..', '..', 'runtime', 'builtin', 'amd', 'src', name), 'utf8')
    // Comments are not code.
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const CHECKS = [
    {file: 'graph.js', keys: GRAPH_KEYS, prefix: 'graphcheck_'},
    {file: 'cutscene.js', keys: CUTSCENE_KEYS, prefix: 'cutcheck_'},
];

for (const check of CHECKS) {
    test(`${check.file}: every problem key is listed, sorted, once, and in lang/en`, () => {
        assert.ok(check.keys.length > 10);
        assert.deepEqual([...check.keys], [...new Set(check.keys)].sort());
        check.keys.forEach((key) => assert.ok(STRINGS[key] !== undefined, `${key} is not in lang/en/vrroom.php`));
        const named = new Set();
        const re = new RegExp(`'(${check.prefix}[a-z0-9_]+)'`, 'g');
        let m;
        const code = source(check.file);
        while ((m = re.exec(code))) {
            named.add(m[1]);
        }
        assert.deepEqual([...named].sort(), [...check.keys], 'the keys in the code are the keys listed');
    });

    test(`${check.file}: no message is pushed as English text`, () => {
        const code = source(check.file);
        const pushed = code.match(/\b(errors|problems)\.push\(\s*['"`][^'"`]*[a-z]+ [a-z]+ [a-z]+/gi) || [];
        assert.deepEqual(pushed, []);
    });
}

test('fill() fills as get_string() does', () => {
    assert.equal(fill('{$a} must be at most 3', 'hints'), 'hints must be at most 3');
    assert.equal(fill('{$a->where} has {$a->n} of {$a->max}', {where: 'x', n: 2, max: 2.5}), 'x has 2 of 2.5');
    // Lists and objects are skipped; an unknown placeholder stays.
    assert.equal(fill('{$a->list} {$a->o} {$a->other}', {list: [1], o: {}}), '{$a->list} {$a->o} {$a->other}');
    // Replaced one after another, as str_replace() with lists does.
    assert.equal(fill('{$a->a}', {a: '{$a->b}', b: 'B'}), 'B');
    assert.equal(fill('plain', undefined), 'plain');
    assert.equal(text({key: 'nosuchkey', a: 1}, {}), 'nosuchkey');
});
