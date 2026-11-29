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
 * The old name of the bundled three.js, kept so that plugins importing vrroomruntime_builtin/three
 * (mod_vrmakerspace 0.2.0) keep working. The library itself is vrroomruntime_builtin/three-lazy: Moodle
 * leaves "-lazy" modules out of core/first.js, which every page loads. This small module is in
 * first.js but only defined there; three-lazy is fetched when something imports it. Import
 * vrroomruntime_builtin/three-lazy in new code.
 *
 * @module     vrroomruntime_builtin/three
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */

export * from 'vrroomruntime_builtin/three-lazy';
