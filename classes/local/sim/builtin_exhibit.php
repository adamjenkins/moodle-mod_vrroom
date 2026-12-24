<?php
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

namespace mod_vrroom\local\sim;

/**
 * A simulation module that brings its own exhibit, which a room can carry with no package (contract C1 in
 * dev-docs/mavr/BUILD-houserules-space-showcase-2026-12-13.md): a room's manifest names it in "exhibits".
 *
 * @package    mod_vrroom
 * @copyright  2026 Adam Jenkins <adam@wisecat.net>
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
interface builtin_exhibit {
    /**
     * The exhibit, as a package's exhibit block would give it after checking.
     *
     * @return array {size: [w, h, d] (m), box: {centre, size}, readouts: [{id, unit, output, range, show}],
     *     and optionally title, summary, about, clock, reverse, drives, layers: [{id, title, xray, default}], parts: [{node,
     *     title, text, layer}], cut: {planes: [{axis, min, max}], keep, cap}, moments: [{id, title}] (sim.js moments() has
     *     when each is)}
     */
    public function exhibit(): array;
}
