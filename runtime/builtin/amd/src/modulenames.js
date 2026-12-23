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
 * The names of the modules that a room's data chooses: a character plugin's (its brain or its reader) and a simulation's.
 * The loader would take any address, so a name is checked, all of it, before it is asked for: only these plugins' own
 * modules, by their Moodle names.
 *
 * @module     vrroomruntime_builtin/modulenames
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

const BRAIN_MODULE = /^vrroomcharacter_[a-z][a-z0-9_]*\/[a-z0-9_-]+$/;

const SIM_NAME = /^[a-z][a-z0-9]{0,29}$/;

/**
 * Whether a name is a character plugin's module.
 *
 * @param {*} name
 * @returns {boolean}
 */
export const isBrainModule = (name) => typeof name === 'string' && BRAIN_MODULE.test(name);

/**
 * The module of a simulation plugin (vrroomsim_<name>/sim).
 *
 * @param {*} name The simulation's name.
 * @returns {string} '' when it is not a simulation's name.
 */
export const simModule = (name) => (typeof name === 'string' && SIM_NAME.test(name) ? `vrroomsim_${name}/sim` : '');
