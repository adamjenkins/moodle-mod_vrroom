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
 * A check's problem in words. The client checks (graph.js validate(), cutscene.js validateScript()) return problems
 * as {key, a}: a mod_vrroom lang string id, the same one the PHP twin uses for the same message, and its value. Here a
 * problem becomes text from strings already loaded (the editor prefetches the checks' PROBLEM_KEYS, so no id is ever
 * shown while strings load), filled the way Moodle's get_string() fills them, so both sides give the same words.
 *
 * Dependency-free ES module (no imports), so that grunt (AMD build) and node --test both load it.
 *
 * @module     vrroomruntime_builtin/problems
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

/**
 * Fill a lang string's placeholders as Moodle's string manager does (string_manager_standard::get_string()): an
 * object's own properties replace {$a->name} one after another, skipping lists and objects; any other value replaces
 * {$a}; undefined and null leave the text as it is.
 *
 * @param {string} text The lang string.
 * @param {*} a Its value.
 * @returns {string}
 */
export const fill = (text, a) => {
    let out = String(text);
    if (a === undefined || a === null) {
        return out;
    }
    if (typeof a === 'object' && !Array.isArray(a)) {
        Object.keys(a).forEach((name) => {
            const value = a[name];
            if (/^\d+$/.test(name) || (value !== null && typeof value === 'object')) {
                return;
            }
            out = out.split('{$a->' + name + '}').join(value === null || value === undefined ? '' : String(value));
        });
        return out;
    }
    return out.split('{$a}').join(String(a));
};

/**
 * A problem in words.
 *
 * @param {{key: string, a: *}} problem The problem.
 * @param {Object<string, string>} strings Lang strings by id (mod_vrroom).
 * @returns {string} the text; the id itself only when its string was not loaded (never in the editor, which prefetches)
 */
export const text = (problem, strings) => {
    const raw = strings[problem.key];
    return raw === undefined ? String(problem.key) : fill(raw, problem.a);
};
