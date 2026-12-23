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
 * Every source file of ours says what it belongs to, whose it is and under which licence (a reviewer of the plugins
 * directory found one that didn't, 24 December 2026); what is not ours is named in the plugin's thirdpartylibs.xml.
 *
 * Run from the repository root: node --import ./tests/js/support/amd-names.mjs --test tests/js/file_headers.test.mjs
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Every file of the plugin by its path from the root, without what is generated or installed. */
const files = [];
const walk = (dir) => readdirSync(ROOT + dir, {withFileTypes: true}).forEach((entry) => {
    const path = dir + entry.name;
    if (entry.isDirectory()) {
        if (!['.git', 'node_modules', 'vendor'].includes(entry.name) && !path.endsWith('amd/build')) {
            walk(`${path}/`);
        }
    } else {
        files.push(path);
    }
});
walk('');

const xml = existsSync(`${ROOT}thirdpartylibs.xml`) ? readFileSync(`${ROOT}thirdpartylibs.xml`, 'utf8') : '';
const libraries = [...xml.matchAll(/<library>([\s\S]*?)<\/library>/g)].map(([, library]) => library);
const locations = [...xml.matchAll(/<location>([^<]+)<\/location>/g)].map(([, location]) => location);
const listed = (path) => locations.some((location) => path === location || path.startsWith(`${location}/`));

test('every PHP and JavaScript file has the banner, the copyright and the licence', () => {
    const wrong = [];
    const sources = files.filter((path) => /\.(php|js|mjs)$/.test(path));
    assert.ok(sources.length > 500, `only ${sources.length} files found`);
    sources.forEach((path) => {
        const text = readFileSync(ROOT + path, 'utf8');
        const adapted = path === 'runtime/builtin/amd/src/mozlightmap.js';
        if (listed(path) && !adapted) {
            return;
        }
        const missing = [['banner', /^(<\?php\s+)?\/\/ This file is part of Moodle - https?:\/\/moodle\.org\/$/m],
            ['@copyright', /@copyright\s+\S/], ['@license', /@license\s+\S/]].filter(([, what]) => !what.test(text));
        if (missing.length) {
            wrong.push(`${path}: ${missing.map(([name]) => name).join(', ')}`);
        }
    });
    assert.deepEqual(wrong, []);
});

test('the plugin names its third-party files in one list at its root, and all of them are there', () => {
    assert.ok(libraries.length > 0, 'no thirdpartylibs.xml at the root');
    assert.deepEqual(locations.filter((location) => !existsSync(ROOT + location)), []);
    assert.equal(new Set(locations).size, locations.length, 'a place named twice');
    libraries.forEach((library) => ['location', 'name', 'version', 'license', 'repository', 'copyright'].forEach((what) =>
        assert.match(library, new RegExp(`<${what}>[^<]+</${what}>`), `${what} of ${library.slice(0, 90)}`)));
    // A second list in a sub-plugin would show the same library twice in the administration.
    assert.deepEqual(files.filter((path) => path.endsWith('/thirdpartylibs.xml')), []);
});

test('nothing in a thirdparty directory, and no bundle of another project, is left out of the list', () => {
    const foreign = files.filter((path) => /(^|\/)thirdparty\//.test(path) || (/\/amd\/src\/.*\.js$/.test(path)
        && /GENERATED FILE - do not edit\. Rebuild/.test(readFileSync(ROOT + path, 'utf8').slice(0, 800))));
    assert.ok(foreign.length >= 3, foreign.join());
    assert.deepEqual(foreign.filter((path) => !listed(path)), []);
});
