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
 * The old name of the room editor's entry module, kept so that plugins calling mod_vrroom/editor_app (for example
 * assignsubmission_vrtour's tour editor) keep working. The editor itself is mod_vrroom/editor_app-lazy and its
 * editor_*-lazy modules: Moodle leaves "-lazy" modules out of core/first.js, which every page loads. This small
 * module is in first.js but only defined there; the editor is fetched when something calls it. Call
 * mod_vrroom/editor_app-lazy in new code.
 *
 * @module     mod_vrroom/editor_app
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export * from 'mod_vrroom/editor_app-lazy';
