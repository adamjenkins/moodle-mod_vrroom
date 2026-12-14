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
 * The plugin's English strings for the node tests, read from lang/en/vrroom.php, and the client checks' problems in
 * those words: english(validate(graph)) is the list of messages, word for word what the PHP twin gives, so the shared
 * fixtures (tests/fixtures/graphvalidate) compare the same text on both sides.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {text} from '../../../runtime/builtin/amd/src/problems.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/**
 * lang/en/vrroom.php as id => text: each line $string['id'] = '...'; (single-quoted, \' and \\ escaped), a text
 * running over several lines included.
 *
 * @returns {Object<string, string>}
 */
const load = () => {
    const source = fs.readFileSync(path.join(here, '..', '..', '..', 'lang', 'en', 'vrroom.php'), 'utf8');
    const strings = {};
    const re = /^\$string\['([^']+)'\]\s*=\s*'((?:\\.|[^'\\])*)';/gm;
    let m;
    while ((m = re.exec(source))) {
        strings[m[1]] = m[2].replace(/\\(['\\])/g, '$1');
    }
    return strings;
};

/** @var {Object<string, string>} The English strings. */
export const STRINGS = Object.freeze(load());

/**
 * Problems in English.
 *
 * @param {Array<{key: string, a: *}>} problems
 * @returns {string[]}
 */
export const english = (problems) => problems.map((p) => text(p, STRINGS));
