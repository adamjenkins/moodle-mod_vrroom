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
 * Module resolve hook for the node tests (registered by amd-names.mjs): Moodle module names of this
 * plugin and its built-in viewer become their source files; Moodle's core modules become a stand-in.
 *
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const ROOT = new URL('../../../', import.meta.url);
const PREFIXES = [
    ['vrroomruntime_builtin/', 'runtime/builtin/amd/src/'],
    ['mod_vrroom/', 'amd/src/'],
    ['vrroomsim_numbers/', 'sim/numbers/amd/src/'],
    ['vrroomsim_phenomena/', 'sim/phenomena/amd/src/'],
];

/**
 * A stand-in for a Moodle core module: a default export and the string functions, all doing nothing. A test that needs a
 * string sets it in globalThis.vrroomTestStrings ({key: text, with {$a}}); one that answers a call to a core module's
 * default export (Ajax.call) sets the function in globalThis.vrroomTestCore ({name: function}).
 * It can be made with new, too (core/pending), and resolved.
 */
const CORE_STUB = `const none = () => undefined;
const strings = (key, component, a) => Promise.resolve(((globalThis.vrroomTestStrings || {})[key] || '').replace('{$a}', a));
export const setUserPreference = () => Promise.resolve();
class Core {
    resolve() {}
}
export default new Proxy(Core, {get: (target, name) => (name === 'prototype' ? target.prototype
    : (globalThis.vrroomTestCore || {})[name] || none)});
export const getString = strings;
export const get_string = strings;
export const getStrings = (list) => Promise.resolve(list.map((one) => (globalThis.vrroomTestStrings || {})[one.key] || ''));
export const get_strings = (list) => Promise.resolve(list.map((one) => (globalThis.vrroomTestStrings || {})[one.key] || ''));`;

/**
 * Map a Moodle module name of this plugin to its source file.
 *
 * @param {string} specifier What the module imports.
 * @param {Object} context Node's resolve context.
 * @param {Function} next Node's next resolver.
 * @returns {Promise<Object>}
 */
export const resolve = async(specifier, context, next) => {
    if (/^core(_[a-z]+)?\//.test(specifier)) {
        // Moodle's own modules are not here: a stand-in that loads, for code that only uses them when called.
        return {url: 'data:text/javascript,' + encodeURIComponent(CORE_STUB), shortCircuit: true};
    }
    for (const [prefix, dir] of PREFIXES) {
        if (specifier.startsWith(prefix)) {
            return {url: new URL(dir + specifier.slice(prefix.length) + '.js', ROOT).href, shortCircuit: true};
        }
    }
    return next(specifier, context);
};
